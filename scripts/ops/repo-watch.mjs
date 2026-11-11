#!/usr/bin/env node

/**
 * Daily, read-only GitHub repository watch.
 *
 * - Uses only the per-run GITHUB_TOKEN and GitHub REST GET endpoints.
 * - Writes its report to GITHUB_STEP_SUMMARY and stdout only.
 * - Makes no repository, issue, PR, deployment, database, or application writes.
 * - Reports conversation/review activity as metadata only; raw comment and
 *   review bodies never reach stdout or the Actions summary.
 *
 * Structure note: everything runs through exported, injectable functions
 * (fetch/sleep/write) so scripts/ops/repo-watch.test.mjs can exercise the
 * full behavior deterministically with mocked responses.
 */

import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const API_ROOT = "https://api.github.com";
export const LOOKBACK_HOURS = 30;
export const MAX_PAGES = 4;
export const WATCHED_PULL_REQUESTS = [142, 143, 148, 150, 159, 161, 163];
export const WATCHED_ISSUES = [103, 152, 162, 158, 160];
export const WATCHED_THREADS = [...new Set([...WATCHED_ISSUES, ...WATCHED_PULL_REQUESTS])];

/**
 * Explicit owner/repository validation (P0 fix): split on "/", require
 * exactly two non-empty components, reject extra path components. No regex
 * literal, so no delimiter-escaping ambiguity.
 */
export function parseRepository(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  const parts = value.split("/");
  if (parts.length !== 2 || parts[0].length === 0 || parts[1].length === 0) return null;
  return { owner: parts[0], repo: parts[1] };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Single GET against the repository API root, with bounded retry (429/5xx). */
export async function apiGet(conn, path) {
  const { owner, repo, token, fetchImpl = fetch, sleepImpl = defaultSleep } = conn;
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const url = new URL(`${API_ROOT}${repoPath}${path}`);
  if (url.origin !== API_ROOT || (url.pathname !== repoPath && !url.pathname.startsWith(`${repoPath}/`))) {
    throw new Error(`Blocked unexpected API path: ${path}`);
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "vertical-apps-daily-repo-watch",
      },
    });

    if (response.ok) return response.json();

    const responseText = await response.text();
    const retryable = response.status === 429 || [500, 502, 503, 504].includes(response.status);
    if (retryable && attempt < 2) {
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 5000)
        : 1000 * (attempt + 1);
      await sleepImpl(delay);
      continue;
    }

    throw new Error(`GET ${url.pathname} returned HTTP ${response.status}: ${responseText.slice(0, 240)}`);
  }

  throw new Error(`GET ${url.pathname} exhausted retry budget.`);
}

/** Paginated GET; returns { rows, truncated }. Truncation is a visible data gap. */
export async function apiGetAll(conn, path, key = null) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const payload = await apiGet(conn, `${path}${separator}per_page=100&page=${page}`);
    const pageRows = key === null ? payload : payload?.[key];
    if (!Array.isArray(pageRows)) {
      throw new Error(`Expected an array from ${path}${key === null ? "" : ` (key "${key}")`}.`);
    }
    rows.push(...pageRows);
    if (pageRows.length < 100) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

function shortSha(value) {
  return typeof value === "string" && value ? value.slice(0, 8) : "n/a";
}

/** Markdown table cell: exactly one backslash before pipes; real CR/LF collapsed. */
export function safeCell(value) {
  return String(value ?? "—").replaceAll("|", "\\|").replace(/[\r\n]+/g, " ");
}

/** Single-line excerpt: strips Markdown emphasis, collapses real whitespace. */
export function excerpt(value, max = 220) {
  return String(value ?? "")
    .replace(/[`*_>#]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function ist(value) {
  if (!value) return "unknown time";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown time";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date) + " IST";
}

/**
 * Fail-closed check-run classification (P1 fix): only status === "completed"
 * plus conclusion === "success" is a pass. neutral, skipped, action_required,
 * cancelled, timed_out, startup_failure, stale, unknown/missing conclusion,
 * queued and in_progress all stay visible in `attention`. Zero or malformed
 * input is UNKNOWN, never green.
 */
export function summarizeChecks(checkRuns) {
  if (!Array.isArray(checkRuns) || checkRuns.length === 0) {
    return { label: "UNKNOWN — no check runs returned", attention: [], counts: {}, unknown: true };
  }

  const counts = new Map();
  for (const check of checkRuns) {
    const state = check?.status === "completed"
      ? (typeof check?.conclusion === "string" && check.conclusion ? check.conclusion : "unknown")
      : (typeof check?.status === "string" && check.status ? check.status : "unknown");
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }

  const order = ["failure", "timed_out", "startup_failure", "action_required", "cancelled", "stale", "in_progress", "queued", "skipped", "neutral", "success", "unknown"];
  // Fail-closed: conclusions unknown to the predefined order (e.g. a novel
  // conclusion GitHub introduces later) are appended, never silently dropped.
  const ordered = order.filter((state) => counts.has(state));
  const extras = [...counts.keys()].filter((state) => !order.includes(state));
  const label = [...ordered, ...extras]
    .map((state) => `${state.toUpperCase()} ${counts.get(state)}`)
    .join(" · ");
  const attention = checkRuns
    .filter((check) => !(check?.status === "completed" && check?.conclusion === "success"))
    .map((check) => `${check?.name ?? "unnamed check"}: ${check?.status === "completed" ? (check?.conclusion ?? "missing conclusion") : (check?.status ?? "missing status")}`);

  return { label, attention, counts: Object.fromEntries(counts), unknown: false };
}

/** Combined commit-status classification. Non-success states stay visible. */
export function summarizeStatus(combined) {
  if (!combined || typeof combined !== "object") {
    return { label: "UNKNOWN — no combined status returned", attention: [], partial: false, unknown: true };
  }
  const statuses = Array.isArray(combined.statuses) ? combined.statuses : [];
  const totalCount = typeof combined.total_count === "number" ? combined.total_count : statuses.length;
  const partial = statuses.length < totalCount;

  if (totalCount === 0) {
    // Live-API verified (R342 smoke, 2026-11-11): GitHub returns
    // state "pending" with total_count 0 and no contexts for refs that have
    // no status contexts at all. Zero contexts is a definitive answer —
    // a known "none", not missing visibility and not a green claim.
    return { label: "none (0 contexts — not a pass)", attention: [], partial: false, unknown: false };
  }

  const state = typeof combined.state === "string" && combined.state ? combined.state : "unknown";
  const label = `${state.toUpperCase()} (${statuses.length} context${statuses.length === 1 ? "" : "s"}${partial ? `, partial — ${totalCount} total` : ""})`;
  const attention = statuses
    .filter((statusEntry) => statusEntry?.state !== "success")
    .map((statusEntry) => `${statusEntry?.context ?? "unnamed context"}: ${statusEntry?.state ?? "unknown"}`);
  if (state !== "success") attention.unshift(`combined: ${state}`);
  return { label, attention, partial, unknown: false };
}

/** Actions workflow-run classification. Only completed+success passes. */
export function summarizeRuns(runs) {
  const inWindow = Array.isArray(runs) ? runs : [];
  if (inWindow.length === 0) return { label: "none in window", attention: [], count: 0 };
  const attention = inWindow
    .filter((run) => !(run?.status === "completed" && run?.conclusion === "success"))
    .map((run) => `${run?.name ?? "unnamed workflow"} run #${run?.run_number ?? "?"}: ${run?.status === "completed" ? (run?.conclusion ?? "missing conclusion") : (run?.status ?? "unknown")}`);
  const latest = inWindow[0];
  const label = `${inWindow.length} run${inWindow.length === 1 ? "" : "s"} in window; latest ${latest?.name ?? "?"} #${latest?.run_number ?? "?"} ${latest?.status === "completed" ? (latest?.conclusion ?? "no conclusion") : (latest?.status ?? "unknown")}`;
  return { label, attention, count: inWindow.length };
}

function statusIsPartial(combined) {
  return Array.isArray(combined?.statuses)
    && typeof combined?.total_count === "number"
    && combined.statuses.length < combined.total_count;
}

/** Fetch every read-only source for the report. Never throws for one source. */
export async function collect(conn) {
  const { owner, repo, token, fetchImpl, sleepImpl } = conn;
  const now = conn.now ?? new Date();
  const since = new Date(now.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000);
  const sinceParam = encodeURIComponent(since.toISOString());
  const failures = [];
  const truncations = [];

  const capture = async (label, task) => {
    try {
      return await task();
    } catch (error) {
      failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };
  const noteTruncation = (label) => truncations.push(label);

  const repositoryInfo = await capture("repository metadata", () => apiGet(conn, ""));
  const defaultBranch = repositoryInfo?.default_branch ?? "main";

  const [commitsResult, openPullsResult, mainCommit] = await Promise.all([
    capture(`recent ${defaultBranch} commits`, () => apiGetAll(conn, `/commits?sha=${encodeURIComponent(defaultBranch)}&since=${sinceParam}`)),
    capture("open pull request index", () => apiGetAll(conn, "/pulls?state=open&sort=updated&direction=desc")),
    capture(`latest ${defaultBranch} commit`, () => apiGet(conn, `/commits/${encodeURIComponent(defaultBranch)}`)),
  ]);
  const mainSha = mainCommit?.sha;

  const fetchRefState = async (label, sha) => {
    if (!sha) return { checks: [], status: null };
    const checksResult = await capture(`${label} check-runs`, () => apiGetAll(conn, `/commits/${encodeURIComponent(sha)}/check-runs`, "check_runs"));
    const status = await capture(`${label} combined status`, () => apiGet(conn, `/commits/${encodeURIComponent(sha)}/status`));
    if (checksResult?.truncated) noteTruncation(`${label} check-runs pagination capped`);
    if (statusIsPartial(status)) noteTruncation(`${label} status contexts partial (${status.statuses.length}/${status.total_count})`);
    return { checks: checksResult?.rows ?? [], status };
  };

  const mainRefState = await fetchRefState(`${defaultBranch}@${shortSha(mainSha)}`, mainSha);

  const prResults = await Promise.all(WATCHED_PULL_REQUESTS.map(async (number) => {
    const pr = await capture(`PR #${number} metadata`, () => apiGet(conn, `/pulls/${number}`));
    const refState = pr?.head?.sha
      ? await fetchRefState(`PR #${number}`, pr.head.sha)
      : { checks: [], status: null };
    return { number, pr, ...refState };
  }));

  const threadResults = await Promise.all(WATCHED_THREADS.map(async (number) => {
    const [thread, commentsResult] = await Promise.all([
      capture(`thread #${number} metadata`, () => apiGet(conn, `/issues/${number}`)),
      capture(`thread #${number} comments`, () => apiGetAll(conn, `/issues/${number}/comments?since=${sinceParam}`)),
    ]);
    if (commentsResult?.truncated) noteTruncation(`thread #${number} comments pagination capped`);
    return { number, thread, comments: commentsResult?.rows ?? [], commentsTruncated: commentsResult?.truncated ?? false };
  }));

  const reviewResults = await Promise.all(WATCHED_PULL_REQUESTS.map(async (number) => {
    const result = await capture(`PR #${number} reviews`, () => apiGetAll(conn, `/pulls/${number}/reviews`));
    if (result?.truncated) noteTruncation(`PR #${number} reviews pagination capped`);
    return {
      number,
      reviews: (result?.rows ?? []).filter((review) => review.submitted_at && new Date(review.submitted_at) >= since),
      truncated: result?.truncated ?? false,
    };
  }));

  const inlineResults = await Promise.all(WATCHED_PULL_REQUESTS.map(async (number) => {
    const result = await capture(`PR #${number} inline review comments`, () => apiGetAll(conn, `/pulls/${number}/comments?since=${sinceParam}`));
    if (result?.truncated) noteTruncation(`PR #${number} inline review comments pagination capped`);
    return { number, comments: result?.rows ?? [], truncated: result?.truncated ?? false };
  }));

  const runsResult = await capture("Actions workflow runs", () => apiGetAll(conn, "/actions/runs", "workflow_runs"));
  if (runsResult?.truncated) noteTruncation("Actions workflow runs pagination capped");
  const workflowRuns = (runsResult?.rows ?? [])
    .filter((run) => run?.created_at && new Date(run.created_at) >= since)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (commitsResult?.truncated) noteTruncation(`recent ${defaultBranch} commits pagination capped`);
  if (openPullsResult?.truncated) noteTruncation("open pull request index pagination capped");

  return {
    asOf: now.toISOString(),
    since: since.toISOString(),
    repo: `${owner}/${repo}`,
    defaultBranch,
    mainSha,
    failures,
    truncations,
    recentCommits: commitsResult?.rows ?? [],
    openPulls: openPullsResult?.rows ?? [],
    mainChecks: mainRefState.checks,
    mainStatus: mainRefState.status,
    workflowRuns,
    prResults,
    threadResults,
    reviewResults,
    inlineResults,
  };
}

/** Pure report assembly: data in, Markdown out. Metadata-only for comments. */
export function buildReport(data) {
  const { defaultBranch, mainSha } = data;
  const since = new Date(data.since);
  const report = [];

  report.push(`# Daily repository watch — ${data.repo}`);
  report.push("");
  report.push(`**Generated:** ${ist(data.asOf)}  `);
  report.push(`**Default branch:** \`${defaultBranch}\` @ \`${mainSha ?? "unavailable"}\`  `);
  report.push(`**Activity window:** ${ist(data.since)} → ${ist(data.asOf)} (${LOOKBACK_HOURS}h overlapping lookback)  `);
  if (data.runUrl) report.push(`**Actions run:** ${data.runUrl}`);
  report.push("");

  // --- Attention: every gap, cap and non-green state, fail-closed ---
  const checkSummaries = [
    { label: `${defaultBranch}@${shortSha(mainSha)}`, runs: data.mainChecks },
    ...data.prResults.map(({ number, pr, checks }) => ({ label: `PR #${number}@${shortSha(pr?.head?.sha)}`, runs: checks })),
  ].map(({ label, runs }) => ({ label, summary: summarizeChecks(runs) }));
  const checkAlerts = checkSummaries.flatMap(({ label, summary }) => summary.attention.map((entry) => `${label}: ${entry}`));
  const unknownCheckRefs = checkSummaries.filter(({ summary }) => summary.unknown).map(({ label }) => label);

  const statusSummaries = [
    { label: `${defaultBranch}@${shortSha(mainSha)}`, combined: data.mainStatus },
    ...data.prResults.map(({ number, pr, status }) => ({ label: `PR #${number}@${shortSha(pr?.head?.sha)}`, combined: status })),
  ].map(({ label, combined }) => ({ label, summary: summarizeStatus(combined) }));
  const statusAlerts = statusSummaries.flatMap(({ label, summary }) => summary.attention.map((entry) => `${label}: ${entry}`));
  const unknownStatusRefs = statusSummaries.filter(({ summary }) => summary.unknown).map(({ label }) => label);

  const runsSummary = summarizeRuns(data.workflowRuns);

  report.push("## Attention");
  if (data.failures.length > 0) {
    report.push(`- **DATA GAP / API ERROR (${data.failures.length})** — one or more observations could not be fetched; this report is incomplete.`);
    for (const failure of data.failures) report.push(`  - ${safeCell(failure)}`);
  }
  if (data.truncations.length > 0) {
    report.push(`- **DATA GAP / PAGINATION CAP (${data.truncations.length})** — some collections hit the page cap and may be incomplete.`);
    for (const note of data.truncations) report.push(`  - ${safeCell(note)}`);
  }
  if (checkAlerts.length > 0) {
    report.push(`- **CHECKS NEED ATTENTION (${checkAlerts.length})**`);
    for (const alert of checkAlerts.slice(0, 30)) report.push(`  - ${safeCell(alert)}`);
  }
  if (unknownCheckRefs.length > 0) {
    report.push(`- **CHECK VISIBILITY UNKNOWN (${unknownCheckRefs.length})** — no check runs were returned for: ${unknownCheckRefs.map(safeCell).join(", ")}. Do not treat this as green.`);
  }
  if (statusAlerts.length > 0) {
    report.push(`- **COMMIT STATUSES NEED ATTENTION (${statusAlerts.length})**`);
    for (const alert of statusAlerts.slice(0, 30)) report.push(`  - ${safeCell(alert)}`);
  }
  if (unknownStatusRefs.length > 0) {
    report.push(`- **STATUS VISIBILITY UNKNOWN (${unknownStatusRefs.length})** — no combined status was returned for: ${unknownStatusRefs.map(safeCell).join(", ")}.`);
  }
  if (runsSummary.attention.length > 0) {
    report.push(`- **ACTIONS RUNS NEED ATTENTION (${runsSummary.attention.length})**`);
    for (const alert of runsSummary.attention.slice(0, 30)) report.push(`  - ${safeCell(alert)}`);
  }
  if (data.failures.length === 0 && data.truncations.length === 0 && checkAlerts.length === 0
    && unknownCheckRefs.length === 0 && statusAlerts.length === 0 && unknownStatusRefs.length === 0
    && runsSummary.attention.length === 0) {
    report.push("- No API data gaps, pagination caps, non-success checks or statuses, or non-success Actions runs were returned for the watched refs in this run. This is not a release-readiness verdict.");
  }
  report.push("");

  // --- Main branch activity ---
  report.push("## Main branch activity");
  if (data.recentCommits.length === 0) report.push("- No commits returned for the activity window.");
  for (const commit of data.recentCommits.slice(0, 20)) {
    const message = excerpt(commit.commit?.message?.split("\n")[0] ?? "(no commit message)", 150);
    report.push(`- [\`${shortSha(commit.sha)}\`](${commit.html_url ?? "#"}) ${safeCell(message)} — ${safeCell(commit.commit?.author?.date ?? "unknown date")}`);
  }
  report.push(`- **Current main checks:** ${safeCell(summarizeChecks(data.mainChecks).label)}`);
  report.push(`- **Current main commit statuses:** ${safeCell(summarizeStatus(data.mainStatus).label)}`);
  report.push(`- **Actions runs:** ${safeCell(runsSummary.label)}`);
  report.push("");

  // --- Focus pull requests ---
  report.push("## Focus pull requests");
  report.push("| PR | State | Draft | Head SHA | Checks | Statuses | Updated | Files |");
  report.push("|---:|---|:---:|---|---|---|---|---:|");
  for (const { number, pr, checks, status } of data.prResults) {
    if (!pr) {
      report.push(`| #${number} | unavailable | — | — | UNKNOWN | UNKNOWN | — | — |`);
      continue;
    }
    report.push(`| [#${number} ${safeCell(excerpt(pr.title, 60))}](${pr.html_url}) | ${safeCell(pr.merged ? "merged" : pr.state)} | ${pr.draft ? "yes" : "no"} | \`${shortSha(pr.head?.sha)}\` | ${safeCell(summarizeChecks(checks).label)} | ${safeCell(summarizeStatus(status).label)} | ${safeCell(ist(pr.updated_at))} | ${safeCell(pr.changed_files ?? "?")} |`);
  }
  report.push("");

  // --- Other open PRs updated in the window ---
  const recentlyUpdatedOpenPulls = Array.isArray(data.openPulls)
    ? data.openPulls.filter((pr) => pr?.updated_at && new Date(pr.updated_at) >= since).slice(0, 20)
    : [];
  report.push("## Other open PRs updated in the window");
  if (recentlyUpdatedOpenPulls.length === 0) report.push("- No other recently updated open PRs returned.");
  for (const pr of recentlyUpdatedOpenPulls) {
    if (WATCHED_PULL_REQUESTS.includes(pr.number)) continue;
    report.push(`- [#${pr.number} ${safeCell(excerpt(pr.title, 120))}](${pr.html_url}) — ${pr.draft ? "DRAFT" : "OPEN"}; head \`${shortSha(pr.head?.sha)}\`; updated ${safeCell(ist(pr.updated_at))}`);
  }
  report.push("");

  // --- Governance and work-order threads ---
  report.push("## Governance and work-order thread activity");
  for (const item of data.threadResults) {
    const thread = item.thread;
    if (!thread) continue;
    const type = thread.pull_request ? "PR" : "issue";
    report.push(`- [#${item.number} ${safeCell(excerpt(thread.title, 110))}](${thread.html_url}) (${type}, ${thread.state}) — ${item.comments.length} new conversation comment(s) in window${item.commentsTruncated ? "; comment pagination capped" : ""}.`);
  }
  report.push("");

  const allComments = data.threadResults.flatMap(({ number, comments }) => comments.map((comment) => ({ number, ...comment })))
    .sort((a, b) => new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0));
  if (allComments.length > 0) {
    report.push("### New conversation comments (newest first; metadata only)");
    for (const comment of allComments.slice(0, 30)) {
      report.push(`- #${comment.number} — **${safeCell(comment.user?.login ?? "unknown author")}**, ${safeCell(ist(comment.created_at))}${comment.html_url ? ` ([comment](${comment.html_url}))` : ""}`);
    }
    if (allComments.length > 30) report.push(`- ${allComments.length - 30} additional recent comments omitted from this compact summary.`);
    report.push("");
  }

  const allReviews = data.reviewResults.flatMap(({ number, reviews }) => reviews.map((review) => ({ number, ...review })))
    .sort((a, b) => new Date(b.submitted_at ?? 0) - new Date(a.submitted_at ?? 0));
  if (allReviews.length > 0) {
    report.push("### Formal PR reviews submitted in window (metadata only)");
    for (const review of allReviews.slice(0, 20)) {
      report.push(`- PR #${review.number} — **${safeCell(review.user?.login ?? "unknown reviewer")}**: ${safeCell(review.state)} at ${safeCell(ist(review.submitted_at))}${review.html_url ? ` ([review](${review.html_url}))` : ""}`);
    }
    report.push("");
  }

  const allInline = data.inlineResults.flatMap(({ number, comments }) => comments.map((comment) => ({ number, ...comment })))
    .sort((a, b) => new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0));
  if (allInline.length > 0) {
    report.push("### Inline review comments in window (metadata only)");
    for (const comment of allInline.slice(0, 30)) {
      report.push(`- PR #${comment.number} — **${safeCell(comment.user?.login ?? "unknown author")}**, ${safeCell(ist(comment.created_at ?? comment.updated_at))}${comment.path ? `, \`${safeCell(comment.path)}:${comment.line ?? comment.original_line ?? "?"}\`` : ""}${comment.html_url ? ` ([comment](${comment.html_url}))` : ""}`);
    }
    if (allInline.length > 30) report.push(`- ${allInline.length - 30} additional inline comments omitted from this compact summary.`);
    report.push("");
  }

  report.push("### Actions workflow runs in window");
  if (data.workflowRuns.length === 0) report.push("- No workflow runs returned for the activity window.");
  for (const run of data.workflowRuns.slice(0, 15)) {
    const state = run.status === "completed" ? (run.conclusion ?? "missing conclusion") : (run.status ?? "unknown");
    report.push(`- [\`${shortSha(run.head_sha)}\`] ${safeCell(run.name)} run #${safeCell(run.run_number)} — ${safeCell(run.event)} → ${safeCell(state)}, created ${safeCell(ist(run.created_at))}${run.html_url ? ` ([run](${run.html_url}))` : ""}`);
  }
  report.push("");

  // --- Interpretation and limits ---
  report.push("## Interpretation and limits");
  report.push("- This is a read-only repository activity/CI snapshot, not a product, security, database, staging, production, or release certification.");
  report.push("- Only completed checks with a `success` conclusion are treated as passes. `SKIPPED`, `NEUTRAL`, missing conclusions, pending checks, and unavailable API data are not green.");
  report.push("- Conversation comments, review bodies, and inline comment bodies are deliberately excluded (metadata only: author, timestamp, URL, counts) so user-authored text, personal data, or secrets never reach Actions logs.");
  report.push("- Observed sources: commit check-runs, combined commit statuses, Actions workflow runs, PR reviews, inline review comments, and issue/PR conversation comments.");
  report.push("- The 30-hour rolling window intentionally overlaps daily runs to tolerate modest scheduler delays; comments may repeat across adjacent reports. It is not a durable cursor, so outages longer than the window can leave a gap.");
  report.push("- Reports are written only to this GitHub Actions run's summary and log. No push, email, WhatsApp, issue comment, label, or PR notification is generated by this workflow.");
  report.push("- Scheduled execution starts only after this workflow exists on the repository's default branch. A draft PR does not activate the schedule.");
  report.push("");

  return `${report.join("\n")}\n`;
}

async function defaultWrite({ markdown, summaryPath }) {
  console.log(markdown);
  if (summaryPath) await appendFile(summaryPath, markdown, "utf8");
}

/** Entry point. Throws on missing/invalid env before any fetch. */
export async function main({ env = process.env, fetchImpl = fetch, sleepImpl = defaultSleep, now = new Date(), write = defaultWrite } = {}) {
  const token = env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required; refusing unauthenticated monitoring.");
  const parsed = parseRepository(env.GITHUB_REPOSITORY);
  if (!parsed) throw new Error("GITHUB_REPOSITORY must be in owner/repository form.");

  const conn = { owner: parsed.owner, repo: parsed.repo, token, fetchImpl, sleepImpl, now };
  const collected = await collect(conn);
  const data = { ...collected, runUrl: env.GITHUB_RUN_URL ?? "" };
  const markdown = buildReport(data);
  await write({ markdown, summaryPath: env.GITHUB_STEP_SUMMARY });
  return { markdown, gapCount: data.failures.length, truncationCount: data.truncations.length };
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const result = await main();
  if (result.gapCount > 0) {
    console.error(`Repository watch incomplete: ${result.gapCount} API data gap(s).`);
    process.exitCode = 1;
  }
}
