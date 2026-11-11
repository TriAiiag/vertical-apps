#!/usr/bin/env node

/**
 * Daily, read-only GitHub repository watch.
 *
 * - Uses only the per-run GITHUB_TOKEN and GitHub REST GET endpoints.
 * - Writes its report to GITHUB_STEP_SUMMARY and stdout only.
 * - Makes no repository, issue, PR, deployment, database, or application writes.
 */

import { appendFile } from "node:fs/promises";

const API_ROOT = "https://api.github.com";
const LOOKBACK_HOURS = 30;
const MAX_PAGES = 4;
const WATCHED_PULL_REQUESTS = [142, 143, 148, 150, 159, 161, 163];
const WATCHED_ISSUES = [103, 152, 162, 158, 160];
const WATCHED_THREADS = [...new Set([...WATCHED_ISSUES, ...WATCHED_PULL_REQUESTS])];

const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;
const runUrl = process.env.GITHUB_RUN_URL ?? "";
const summaryPath = process.env.GITHUB_STEP_SUMMARY;

if (!token) throw new Error("GITHUB_TOKEN is required; refusing unauthenticated monitoring.");
if (!repository || !/^[^/]+\\/[^/]+$/.test(repository)) {
  throw new Error("GITHUB_REPOSITORY must be in owner/repository form.");
}

const [owner, repo] = repository.split("/");
const repoApiRoot = `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
const now = new Date();
const since = new Date(now.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000);
const sinceParam = encodeURIComponent(since.toISOString());
const failures = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiGet(path) {
  const url = new URL(`${repoApiRoot}${path}`);
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  if (url.origin !== API_ROOT || (url.pathname !== repoPath && !url.pathname.startsWith(`${repoPath}/`))) {
    throw new Error(`Blocked unexpected API path: ${path}`);
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, {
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
      await sleep(delay);
      continue;
    }

    throw new Error(`GET ${url.pathname} returned HTTP ${response.status}: ${responseText.slice(0, 240)}`);
  }

  throw new Error(`GET ${url.pathname} exhausted retry budget.`);
}

async function apiGetAll(path) {
  const rows = [];
  let truncated = false;

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const pageRows = await apiGet(`${path}${separator}per_page=100&page=${page}`);
    if (!Array.isArray(pageRows)) throw new Error(`Expected an array from ${path}.`);
    rows.push(...pageRows);
    if (pageRows.length < 100) return { rows, truncated: false };
  }

  truncated = true;
  return { rows, truncated };
}

async function capture(label, task) {
  try {
    return await task();
  } catch (error) {
    failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function shortSha(value) {
  return typeof value === "string" ? value.slice(0, 8) : "n/a";
}

function safeCell(value) {
  return String(value ?? "—").replaceAll("|", "\\\\|").replace(/[\\r\\n]+/g, " ");
}

function excerpt(value, max = 220) {
  return String(value ?? "")
    .replace(/[`*_>#]/g, "")
    .replace(/\\s+/g, " ")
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

function checkSummary(checks) {
  if (!checks || !Array.isArray(checks.check_runs) || checks.check_runs.length === 0) {
    return { label: "UNKNOWN — no check runs returned", failures: [], skipped: 0, pending: 0, unknown: true };
  }

  const counts = new Map();
  for (const check of checks.check_runs) {
    const state = check.status === "completed" ? (check.conclusion ?? "unknown") : (check.status ?? "unknown");
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }

  const order = ["failure", "timed_out", "startup_failure", "action_required", "cancelled", "stale", "in_progress", "queued", "skipped", "neutral", "success", "unknown"];
  const label = order
    .filter((state) => counts.has(state))
    .map((state) => `${state.toUpperCase()} ${counts.get(state)}`)
    .join(" · ");
  const failuresForChecks = checks.check_runs
    .filter((check) => check.status !== "completed" || (check.conclusion && !["success", "neutral"].includes(check.conclusion)))
    .map((check) => `${check.name}: ${check.status === "completed" ? check.conclusion : check.status}`);

  return {
    label,
    failures: failuresForChecks,
    skipped: counts.get("skipped") ?? 0,
    pending: (counts.get("in_progress") ?? 0) + (counts.get("queued") ?? 0),
    unknown: false,
  };
}

const repositoryInfo = await capture("repository metadata", () => apiGet(""));
const defaultBranch = repositoryInfo?.default_branch ?? "main";
const [commitsResult, openPullsResult, mainCommit] = await Promise.all([
  capture(`recent ${defaultBranch} commits`, () => apiGetAll(`/commits?sha=${encodeURIComponent(defaultBranch)}&since=${sinceParam}`)),
  capture("open pull request index", () => apiGet("/pulls?state=open&sort=updated&direction=desc&per_page=100")),
  capture(`latest ${defaultBranch} commit`, () => apiGet(`/commits/${encodeURIComponent(defaultBranch)}`)),
]);

const mainSha = mainCommit?.sha;
const mainChecks = mainSha
  ? await capture(`checks for ${defaultBranch}@${shortSha(mainSha)}`, () => apiGet(`/commits/${encodeURIComponent(mainSha)}/check-runs?per_page=100`))
  : null;

const prResults = await Promise.all(WATCHED_PULL_REQUESTS.map(async (number) => {
  const pr = await capture(`PR #${number} metadata`, () => apiGet(`/pulls/${number}`));
  if (!pr?.head?.sha) return { number, pr, checks: null };
  const checks = await capture(`PR #${number} checks`, () => apiGet(`/commits/${encodeURIComponent(pr.head.sha)}/check-runs?per_page=100`));
  return { number, pr, checks };
}));

const threadResults = await Promise.all(WATCHED_THREADS.map(async (number) => {
  const [thread, commentsResult] = await Promise.all([
    capture(`thread #${number} metadata`, () => apiGet(`/issues/${number}`)),
    capture(`thread #${number} comments`, () => apiGetAll(`/issues/${number}/comments?since=${sinceParam}`)),
  ]);
  return { number, thread, comments: commentsResult?.rows ?? [], commentsTruncated: commentsResult?.truncated ?? false };
}));

const reviewResults = await Promise.all(WATCHED_PULL_REQUESTS.map(async (number) => {
  const result = await capture(`PR #${number} reviews`, () => apiGetAll(`/pulls/${number}/reviews`));
  return { number, reviews: (result?.rows ?? []).filter((review) => review.submitted_at && new Date(review.submitted_at) >= since), truncated: result?.truncated ?? false };
}));

const allComments = threadResults.flatMap(({ number, comments }) => comments.map((comment) => ({ number, ...comment })))
  .sort((a, b) => new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0));
const allReviews = reviewResults.flatMap(({ number, reviews }) => reviews.map((review) => ({ number, ...review })))
  .sort((a, b) => new Date(b.submitted_at ?? 0) - new Date(a.submitted_at ?? 0));
const allChecks = [
  { label: `${defaultBranch}@${shortSha(mainSha)}`, summary: checkSummary(mainChecks) },
  ...prResults.map(({ number, pr, checks }) => ({ label: `PR #${number}@${shortSha(pr?.head?.sha)}`, summary: checkSummary(checks) })),
];
const checkAlerts = allChecks.flatMap(({ label, summary }) => summary.failures.map((failure) => `${label}: ${failure}`));
const unknownCheckRefs = allChecks.filter(({ summary }) => summary.unknown).map(({ label }) => label);
const recentCommits = commitsResult?.rows ?? [];
const openPulls = openPullsResult ?? [];
const recentlyUpdatedOpenPulls = Array.isArray(openPulls)
  ? openPulls.filter((pr) => pr.updated_at && new Date(pr.updated_at) >= since).slice(0, 20)
  : [];

const report = [];
report.push(`# Daily repository watch — ${repository}`);
report.push("");
report.push(`**Generated:** ${ist(now.toISOString())}  `);
report.push(`**Default branch:** \`${defaultBranch}\` @ \`${mainSha ?? "unavailable"}\`  `);
report.push(`**Activity window:** ${ist(since.toISOString())} → ${ist(now.toISOString())} (${LOOKBACK_HOURS}h overlapping lookback)  `);
if (runUrl) report.push(`**Actions run:** ${runUrl}`);
report.push("");

report.push("## Attention");
if (failures.length > 0) {
  report.push(`- **DATA GAP / API ERROR (${failures.length})** — one or more observations could not be fetched; this report is incomplete.`);
  for (const failure of failures) report.push(`  - ${safeCell(failure)}`);
}
if (checkAlerts.length > 0) {
  report.push(`- **CHECKS NEED ATTENTION (${checkAlerts.length})**`);
  for (const alert of checkAlerts.slice(0, 30)) report.push(`  - ${safeCell(alert)}`);
}
if (unknownCheckRefs.length > 0) {
  report.push(`- **CHECK VISIBILITY UNKNOWN (${unknownCheckRefs.length})** — no check runs were returned for: ${unknownCheckRefs.map(safeCell).join(", ")}. Do not treat this as green.`);
}
if (failures.length === 0 && checkAlerts.length === 0 && unknownCheckRefs.length === 0) {
  report.push("- No API data gaps or failed/in-progress/cancelled/skipped checks were returned for the watched refs in this run. This is not a release-readiness verdict.");
}
report.push("");

report.push("## Main branch activity");
if (recentCommits.length === 0) report.push("- No commits returned for the activity window.");
for (const commit of recentCommits.slice(0, 20)) {
  const message = excerpt(commit.commit?.message?.split("\\n")[0] ?? "(no commit message)", 150);
  report.push(`- [\`${shortSha(commit.sha)}\`] (${commit.html_url ?? "#"}) ${safeCell(message)} — ${safeCell(commit.commit?.author?.date ?? "unknown date")}`);
}
if (commitsResult?.truncated) report.push("- Note: commit list reached the pagination cap; additional results may exist.");
const mainCheckSummary = checkSummary(mainChecks);
report.push(`- **Current main checks:** ${safeCell(mainCheckSummary.label)}`);
report.push("");

report.push("## Focus pull requests");
report.push("| PR | State | Draft | Head SHA | Checks | Updated | Files |");
report.push("|---:|---|:---:|---|---|---|---:|");
for (const { number, pr, checks } of prResults) {
  if (!pr) {
    report.push(`| #${number} | unavailable | — | — | UNKNOWN | — | — |`);
    continue;
  }
  const summary = checkSummary(checks);
  report.push(`| [#${number}](${pr.html_url}) | ${safeCell(pr.merged ? "merged" : pr.state)} | ${pr.draft ? "yes" : "no"} | \`${shortSha(pr.head?.sha)}\` | ${safeCell(summary.label)} | ${safeCell(ist(pr.updated_at))} | ${safeCell(pr.changed_files ?? "?")} |`);
}
report.push("");

report.push("## Other open PRs updated in the window");
if (recentlyUpdatedOpenPulls.length === 0) report.push("- No other recently updated open PRs returned.");
for (const pr of recentlyUpdatedOpenPulls) {
  if (WATCHED_PULL_REQUESTS.includes(pr.number)) continue;
  report.push(`- [#${pr.number} ${safeCell(excerpt(pr.title, 120))}](${pr.html_url}) — ${pr.draft ? "DRAFT" : "OPEN"}; head \`${shortSha(pr.head?.sha)}\`; updated ${safeCell(ist(pr.updated_at))}`);
}
report.push("");

report.push("## Governance and work-order thread activity");
for (const item of threadResults) {
  const thread = item.thread;
  if (!thread) continue;
  const type = thread.pull_request ? "PR" : "issue";
  const recentCount = item.comments.length;
  report.push(`- [#${item.number} ${safeCell(excerpt(thread.title, 110))}](${thread.html_url}) (${type}, ${thread.state}) — ${recentCount} new conversation comment(s) in window${item.commentsTruncated ? "; comment pagination capped" : ""}.`);
}
if (allComments.length > 0) {
  report.push("");
  report.push("### New conversation comments (newest first; excerpts)");
  for (const comment of allComments.slice(0, 30)) {
    report.push(`- #${comment.number} — **${safeCell(comment.user?.login ?? "unknown author")}**, ${safeCell(ist(comment.created_at))}: ${safeCell(excerpt(comment.body, 180))}`);
  }
  if (allComments.length > 30) report.push(`- ${allComments.length - 30} additional recent comments omitted from this compact summary.`);
}
if (allReviews.length > 0) {
  report.push("");
  report.push("### Formal PR reviews submitted in window");
  for (const review of allReviews.slice(0, 20)) {
    report.push(`- PR #${review.number} — **${safeCell(review.user?.login ?? "unknown reviewer")}**: ${safeCell(review.state)} at ${safeCell(ist(review.submitted_at))}${review.html_url ? ` ([review](${review.html_url}))` : ""}${review.body ? ` — ${safeCell(excerpt(review.body, 160))}` : ""}`);
  }
}
report.push("");

report.push("## Interpretation and limits");
report.push("- This is a read-only repository activity/CI snapshot, not a product, security, database, staging, production, or release certification.");
report.push("- `SKIPPED`, `NEUTRAL`, missing checks, pending checks, and unavailable API data are not counted as green.");
report.push("- The 30-hour rolling window intentionally overlaps daily runs to tolerate modest scheduler delays; comments may repeat across adjacent reports. It is not a durable cursor, so outages longer than the window can leave a gap.");
report.push("- Reports are written only to this GitHub Actions run's summary and log. No push, email, WhatsApp, issue comment, label, or PR notification is generated by this workflow.");
report.push("- Scheduled execution starts only after this workflow exists on the repository's default branch. A draft PR does not activate the schedule.");
report.push("");

const markdown = `${report.join("\\n")}\\n`;
console.log(markdown);
if (summaryPath) await appendFile(summaryPath, markdown, "utf8");

if (failures.length > 0) {
  console.error(`Repository watch incomplete: ${failures.length} API data gap(s).`);
  process.exitCode = 1;
}
