#!/usr/bin/env node

/**
 * Deterministic unit tests for scripts/ops/repo-watch.mjs.
 *
 * - node:test + node:assert only (Node built-ins; no new dependencies).
 * - All GitHub API responses are mocked via an injected fetchImpl.
 * - No live API, database, application endpoint, or business cron is touched.
 * - Includes a GET-only / repo-scoped / no-write-path oracle for collect().
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  API_ROOT,
  LOOKBACK_HOURS,
  MAX_PAGES,
  WATCHED_PULL_REQUESTS,
  WATCHED_ISSUES,
  parseRepository,
  safeCell,
  excerpt,
  summarizeChecks,
  summarizeStatus,
  summarizeRuns,
  apiGet,
  apiGetAll,
  collect,
  buildReport,
  main,
} from "./repo-watch.mjs";

// ---------------------------------------------------------------------------
// test helpers
// ---------------------------------------------------------------------------

function makeResponse(status, body, headers = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => {
        const key = String(name).toLowerCase();
        return key in headers ? headers[key] : null;
      },
    },
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

/** Router: list of { match: RegExp, respond: (url) => {status, body, headers} } */
function makeRouter(routes) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const href = String(url);
    calls.push({ method: options.method ?? "GET", url: href, pathname: new URL(href).pathname });
    for (const route of routes) {
      if (route.match.test(href)) {
        const r = route.respond(href);
        return makeResponse(r.status ?? 200, r.body ?? {}, r.headers);
      }
    }
    return makeResponse(404, { message: "no route for " + href });
  };
  return { fetchImpl, calls };
}

/** Sequence: each fetch call consumes the next response; last one repeats. */
function makeSequence(responses) {
  const calls = [];
  let index = 0;
  const fetchImpl = async (url, options = {}) => {
    calls.push({ method: options.method ?? "GET", url: String(url) });
    const r = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return makeResponse(r.status, r.body ?? {}, r.headers);
  };
  return { fetchImpl, calls };
}

function recordingSleep() {
  const delays = [];
  return { delays, sleepImpl: (ms) => { delays.push(ms); } };
}

const CONN_BASE = { owner: "octo", repo: "widgets", token: "test-token" };
const REPO_ROOT = `${API_ROOT}/repos/octo/widgets`;

/** Full happy-path router with overridable fixtures. */
function fixtureRouter(overrides = {}) {
  const since = overrides.since ?? "2026-01-01T00:00:00.000Z";
  const mainSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const prSha = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const checkRuns = overrides.checkRuns ?? [
    { name: "unit", status: "completed", conclusion: "success" },
  ];
  const combinedStatus = overrides.combinedStatus ?? {
    state: "success", total_count: 1, sha: mainSha,
    statuses: [{ context: "ci/lint", state: "success" }],
  };
  const workflowRuns = overrides.workflowRuns ?? [
    { name: "CI", run_number: 10, event: "push", status: "completed", conclusion: "success",
      created_at: "2026-01-01T01:00:00Z", head_sha: mainSha, html_url: "https://github.com/octo/widgets/actions/runs/10" },
  ];
  const pr = overrides.pr ?? {
    number: 142, state: "open", draft: true, merged: false,
    head: { sha: prSha }, html_url: "https://github.com/octo/widgets/pull/142",
    updated_at: "2026-01-01T02:00:00Z", changed_files: 2, title: "watcher fix | pipe",
  };
  const issueComments = overrides.issueComments ?? [
    { number: 103, user: { login: "alice" }, created_at: "2026-01-01T03:00:00Z",
      html_url: "https://github.com/octo/widgets/issues/103#issuecomment-1",
      body: "ghp_TOPSECRET do not print me\r\nsecond line" },
  ];
  const reviews = overrides.reviews ?? [
    { number: 142, user: { login: "bob" }, state: "CHANGES_REQUESTED",
      submitted_at: "2026-01-01T03:30:00Z", html_url: "https://github.com/octo/widgets/pull/142#pullrequestreview-1",
      body: "SECRET_REVIEW_BODY" },
  ];
  const inlineComments = overrides.inlineComments ?? [
    { number: 142, user: { login: "carol" }, created_at: "2026-01-01T03:40:00Z", updated_at: "2026-01-01T03:40:00Z",
      path: "src/app.js", line: 42, html_url: "https://github.com/octo/widgets/pull/142#discussion_r1",
      body: "SECRET_INLINE_BODY" },
  ];
  const commits = overrides.commits ?? [
    { sha: mainSha, html_url: "https://github.com/octo/widgets/commit/aaa",
      commit: { message: "subject line\r\n\r\nbody with | pipe\r\nand more", author: { date: "2026-01-01T01:30:00Z" } } },
  ];

  return makeRouter([
    { match: /^https:\/\/api\.github\.com\/repos\/octo\/widgets$/, respond: () => ({ body: { default_branch: "main" } }) },
    { match: /\/commits\?/, respond: () => ({ body: commits }) },
    { match: /\/commits\/main$/, respond: () => ({ body: { sha: mainSha } }) },
    { match: /\/commits\/[^/]+\/check-runs/, respond: () => ({ body: { total_count: checkRuns.length, check_runs: checkRuns } }) },
    { match: /\/commits\/[^/]+\/status$/, respond: () => ({ body: combinedStatus }) },
    { match: /\/pulls\?/, respond: () => ({ body: overrides.openPulls ?? [] }) },
    { match: /\/actions\/runs\?/, respond: () => ({ body: { total_count: workflowRuns.length, workflow_runs: workflowRuns } }) },
    { match: /\/issues\/\d+$/, respond: (url) => {
      const n = Number(new URL(url).pathname.split("/").pop());
      return { body: { number: n, title: `thread ${n} title`, state: "open", html_url: `https://github.com/octo/widgets/issues/${n}` } };
    } },
    { match: /\/issues\/\d+\/comments\?/, respond: (url) => {
      const n = Number(new URL(url).pathname.split("/")[5]);
      return { body: n === 103 ? issueComments : [] };
    } },
    { match: /\/pulls\/\d+$/, respond: () => ({ body: pr }) },
    { match: /\/pulls\/\d+\/reviews\?/, respond: () => ({ body: reviews }) },
    { match: /\/pulls\/\d+\/comments\?/, respond: () => ({ body: inlineComments }) },
  ]);
}

// ---------------------------------------------------------------------------
// input validation (P0)
// ---------------------------------------------------------------------------

test("parseRepository accepts exactly owner/repository", () => {
  assert.deepEqual(parseRepository("octo/widgets"), { owner: "octo", repo: "widgets" });
});

test("parseRepository rejects invalid repository values", () => {
  for (const bad of ["", "octo", "octo/widgets/extra", "/widgets", "octo/", "a//b", null, undefined, 42, {}]) {
    assert.equal(parseRepository(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
});

test("parseRepository rejects extra path components (injection)", () => {
  assert.equal(parseRepository("octo/widgets/../../evil"), null);
});

// ---------------------------------------------------------------------------
// text / newline / Markdown table escaping (P1)
// ---------------------------------------------------------------------------

test("safeCell escapes pipes with exactly one backslash", () => {
  const out = safeCell("a|b");
  assert.equal(out, "a\\|b");
  assert.notEqual(out, "a\\\\|b");
});

test("safeCell collapses CR/LF runs (incl. Windows CRLF) to one space", () => {
  assert.equal(safeCell("a\r\nb"), "a b");
  assert.equal(safeCell("a\r\rb"), "a b");
  assert.equal(safeCell("a\n\n\nb"), "a b");
  assert.equal(safeCell("line1\r\nline2|pipe"), "line1 line2\\|pipe");
});

test("safeCell leaves tabs and backslashes to the renderer", () => {
  assert.equal(safeCell("a\tb"), "a\tb");
  assert.equal(safeCell("a\\b"), "a\\b");
});

test("safeCell renders nullish and numbers safely", () => {
  assert.equal(safeCell(null), "—");
  assert.equal(safeCell(undefined), "—");
  assert.equal(safeCell(42), "42");
});

test("excerpt collapses real whitespace (tabs, newlines) and caps length", () => {
  assert.equal(excerpt("a\tb"), "a b");
  assert.equal(excerpt("a\nb \t c"), "a b c");
  assert.equal(excerpt("*bold* _em_ > quote # head"), "bold em quote head");
  assert.equal(excerpt("x".repeat(300), 150).length, 150);
});

// ---------------------------------------------------------------------------
// fail-closed check classification (P1)
// ---------------------------------------------------------------------------

const NON_GREEN_CONCLUSIONS = [
  "neutral", "skipped", "action_required", "cancelled", "timed_out",
  "startup_failure", "stale", "failure", "something-unknown",
];

for (const conclusion of NON_GREEN_CONCLUSIONS) {
  test(`summarizeChecks treats completed/${conclusion} as needing attention`, () => {
    const summary = summarizeChecks([{ name: "ci", status: "completed", conclusion }]);
    assert.equal(summary.unknown, false);
    assert.equal(summary.attention.length, 1);
    assert.match(summary.attention[0], /ci: /);
    assert.match(summary.label, new RegExp(conclusion.toUpperCase().replace(/[-_]/g, "[-_ ]?"), "i"));
  });
}

test("summarizeChecks: only completed+success passes", () => {
  const summary = summarizeChecks([{ name: "ci", status: "completed", conclusion: "success" }]);
  assert.equal(summary.attention.length, 0);
  assert.match(summary.label, /SUCCESS 1/);
});

test("summarizeChecks: missing conclusion on completed check is visible", () => {
  const summary = summarizeChecks([{ name: "ci", status: "completed" }]);
  assert.equal(summary.attention.length, 1);
  assert.match(summary.attention[0], /missing conclusion/);
});

test("summarizeChecks: queued and in_progress stay visible", () => {
  const summary = summarizeChecks([
    { name: "a", status: "queued" },
    { name: "b", status: "in_progress" },
    { name: "c", status: undefined },
  ]);
  assert.equal(summary.attention.length, 3);
  assert.ok(summary.attention.some((a) => /a: queued/.test(a)));
  assert.ok(summary.attention.some((a) => /b: in_progress/.test(a)));
  assert.ok(summary.attention.some((a) => /c: missing status/.test(a)));
});

test("summarizeChecks: zero or malformed checks are UNKNOWN, never green", () => {
  for (const bad of [[], null, undefined]) {
    const summary = summarizeChecks(bad);
    assert.equal(summary.unknown, true);
    assert.match(summary.label, /UNKNOWN/);
    assert.equal(summary.attention.length, 0);
  }
});

test("summarizeChecks: mixed states keep neutral and skipped visible", () => {
  const summary = summarizeChecks([
    { name: "ok", status: "completed", conclusion: "success" },
    { name: "meh", status: "completed", conclusion: "neutral" },
    { name: "skip", status: "completed", conclusion: "skipped" },
  ]);
  assert.equal(summary.attention.length, 2);
  assert.match(summary.label, /SKIPPED 1/);
  assert.match(summary.label, /NEUTRAL 1/);
  assert.match(summary.label, /SUCCESS 1/);
});

// ---------------------------------------------------------------------------
// combined commit status classification (P1 coverage)
// ---------------------------------------------------------------------------

test("summarizeStatus: all-success combined state has no attention", () => {
  const summary = summarizeStatus({ state: "success", total_count: 2, statuses: [
    { context: "ci/a", state: "success" }, { context: "ci/b", state: "success" },
  ] });
  assert.equal(summary.attention.length, 0);
  assert.equal(summary.unknown, false);
});

test("summarizeStatus: non-success states and contexts are visible", () => {
  const summary = summarizeStatus({ state: "failure", total_count: 2, statuses: [
    { context: "ci/a", state: "failure" }, { context: "ci/b", state: "success" },
  ] });
  assert.ok(summary.attention.some((a) => /combined: failure/.test(a)));
  assert.ok(summary.attention.some((a) => /ci\/a: failure/.test(a)));
  const pending = summarizeStatus({ state: "pending", total_count: 1, statuses: [{ context: "ci/c", state: "pending" }] });
  assert.ok(pending.attention.some((a) => /combined: pending/.test(a)));
});

test("summarizeStatus: partial context list is flagged, not silently complete", () => {
  const summary = summarizeStatus({ state: "failure", total_count: 5, statuses: [
    { context: "ci/a", state: "failure" }, { context: "ci/b", state: "failure" },
  ] });
  assert.equal(summary.partial, true);
  assert.match(summary.label, /partial/);
});

test("summarizeStatus: zero contexts is a definitive none, not a green claim", () => {
  // Live-API verified: GitHub returns state "pending" (or "") with 0 contexts.
  for (const state of ["", "pending"]) {
    const summary = summarizeStatus({ state, total_count: 0, statuses: [] });
    assert.equal(summary.unknown, false, `state=${state}`);
    assert.equal(summary.attention.length, 0, `state=${state}`);
    assert.match(summary.label, /none/);
    assert.match(summary.label, /not a pass/);
  }
});

test("summarizeStatus: missing combined status is unknown", () => {
  for (const bad of [null, undefined]) {
    const summary = summarizeStatus(bad);
    assert.equal(summary.unknown, true);
    assert.match(summary.label, /UNKNOWN/);
  }
});

// ---------------------------------------------------------------------------
// Actions workflow run classification (P1 coverage)
// ---------------------------------------------------------------------------

test("summarizeRuns: only completed+success runs pass", () => {
  const summary = summarizeRuns([
    { name: "CI", run_number: 10, status: "completed", conclusion: "success" },
    { name: "CI", run_number: 11, status: "completed", conclusion: "failure" },
    { name: "Deploy", run_number: 3, status: "in_progress" },
    { name: "Weird", run_number: 4, status: "completed" },
  ]);
  assert.equal(summary.count, 4);
  assert.equal(summary.attention.length, 3);
  assert.ok(summary.attention.some((a) => /CI run #11: failure/.test(a)));
  assert.ok(summary.attention.some((a) => /Deploy run #3: in_progress/.test(a)));
  assert.ok(summary.attention.some((a) => /Weird run #4: missing conclusion/.test(a)));
});

test("summarizeRuns: empty window reports none", () => {
  const summary = summarizeRuns([]);
  assert.equal(summary.count, 0);
  assert.equal(summary.attention.length, 0);
  assert.match(summary.label, /none in window/);
});

// ---------------------------------------------------------------------------
// API client: retries, rate limits, path guard (P1)
// ---------------------------------------------------------------------------

test("apiGet retries a 5xx and then succeeds", async () => {
  const { fetchImpl, calls } = makeSequence([
    { status: 500, body: { message: "boom" } },
    { status: 200, body: { ok: 1 } },
  ]);
  const { delays, sleepImpl } = recordingSleep();
  const data = await apiGet({ ...CONN_BASE, fetchImpl, sleepImpl }, "/commits/main");
  assert.deepEqual(data, { ok: 1 });
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [1000]);
});

test("apiGet honors a numeric retry-after on 429", async () => {
  const { fetchImpl, calls } = makeSequence([
    { status: 429, body: { message: "rate limited" }, headers: { "retry-after": "2" } },
    { status: 200, body: { ok: 1 } },
  ]);
  const { delays, sleepImpl } = recordingSleep();
  await apiGet({ ...CONN_BASE, fetchImpl, sleepImpl }, "/commits/main");
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [2000]);
});

test("apiGet caps the retry-after delay at 5 seconds", async () => {
  const { fetchImpl } = makeSequence([
    { status: 429, body: {}, headers: { "retry-after": "60" } },
    { status: 200, body: { ok: 1 } },
  ]);
  const { delays, sleepImpl } = recordingSleep();
  await apiGet({ ...CONN_BASE, fetchImpl, sleepImpl }, "/commits/main");
  assert.deepEqual(delays, [5000]);
});

test("apiGet gives up after three retryable failures with an HTTP error", async () => {
  const { fetchImpl, calls } = makeSequence([{ status: 503, body: { message: "down" } }]);
  const { delays, sleepImpl } = recordingSleep();
  await assert.rejects(
    apiGet({ ...CONN_BASE, fetchImpl, sleepImpl }, "/commits/main"),
    /HTTP 503/,
  );
  assert.equal(calls.length, 3);
  assert.equal(delays.length, 2);
});

test("apiGet does not retry 403 or 404", async () => {
  for (const status of [403, 404]) {
    const { fetchImpl, calls } = makeSequence([{ status, body: { message: "nope" } }]);
    const { delays, sleepImpl } = recordingSleep();
    await assert.rejects(
      apiGet({ ...CONN_BASE, fetchImpl, sleepImpl }, "/issues/1"),
      new RegExp(`HTTP ${status}`),
    );
    assert.equal(calls.length, 1, `status ${status} should not be retried`);
    assert.equal(delays.length, 0);
  }
});

test("apiGet blocks paths outside the repository scope", async () => {
  const { fetchImpl, calls } = makeSequence([{ status: 200, body: { evil: true } }]);
  await assert.rejects(
    apiGet({ ...CONN_BASE, fetchImpl }, "/../../other/commits"),
    /Blocked unexpected API path/,
  );
  assert.equal(calls.length, 0);
});

// ---------------------------------------------------------------------------
// pagination and truncation visibility (P1)
// ---------------------------------------------------------------------------

function pagedRouter(pages, key = null) {
  return makeRouter([
    { match: /\/commits(\?|\/)/, respond: (url) => {
      const page = Number(new URL(url).searchParams.get("page") ?? "1");
      const rows = pages[Math.min(page - 1, pages.length - 1)] ?? [];
      return { body: key ? { [key]: rows } : rows };
    } },
  ]);
}

test("apiGetAll paginates until a short page and reports not truncated", async () => {
  const { fetchImpl, calls } = pagedRouter([
    Array.from({ length: 100 }, (_, i) => ({ i })),
    Array.from({ length: 100 }, (_, i) => ({ i: i + 100 })),
    Array.from({ length: 37 }, (_, i) => ({ i: i + 200 })),
  ]);
  const { rows, truncated } = await apiGetAll({ ...CONN_BASE, fetchImpl }, "/commits?sha=main");
  assert.equal(rows.length, 237);
  assert.equal(truncated, false);
  assert.equal(calls.length, 3);
});

test("apiGetAll flags truncation when the page cap is reached", async () => {
  const { fetchImpl, calls } = pagedRouter([Array.from({ length: 100 }, (_, i) => ({ i }))]);
  const { rows, truncated } = await apiGetAll({ ...CONN_BASE, fetchImpl }, "/commits?sha=main");
  assert.equal(rows.length, 100 * MAX_PAGES);
  assert.equal(truncated, true);
  assert.equal(calls.length, MAX_PAGES);
});

test("apiGetAll extracts keyed payloads and rejects malformed ones", async () => {
  const { fetchImpl } = pagedRouter([[{ name: "ci", status: "completed", conclusion: "success" }]], "check_runs");
  const { rows, truncated } = await apiGetAll({ ...CONN_BASE, fetchImpl }, "/commits/abc/check-runs", "check_runs");
  assert.equal(rows.length, 1);
  assert.equal(truncated, false);

  const bad = makeRouter([
    { match: /\/commits\//, respond: () => ({ body: { no_key_here: true } }) },
  ]);
  await assert.rejects(
    apiGetAll({ ...CONN_BASE, fetchImpl: bad.fetchImpl }, "/commits/abc/check-runs", "check_runs"),
    /Expected an array/,
  );
});

// ---------------------------------------------------------------------------
// collect(): GET-only / repo-scoped / no-write-path oracle (P1 + R341 §3)
// ---------------------------------------------------------------------------

test("collect is GET-only, repo-scoped, and touches no write/DB/business path", async () => {
  const { fetchImpl, calls } = fixtureRouter();
  const data = await collect({ ...CONN_BASE, fetchImpl, now: new Date("2026-01-02T06:00:00Z") });

  assert.ok(calls.length > 0, "expected API calls");
  for (const call of calls) {
    assert.equal(call.method, "GET", `non-GET method on ${call.url}`);
    assert.ok(call.url.startsWith(REPO_ROOT), `out-of-repo URL ${call.url}`);
    assert.ok(new URL(call.url).origin === API_ROOT, `wrong origin ${call.url}`);
    assert.doesNotMatch(call.pathname, /\/(deployments|merges|labels|assignees|milestones|releases|import|transfer|database)\b/, `forbidden path ${call.pathname}`);
  }
});

test("collect covers check-runs, statuses, actions runs, reviews, and inline comments", async () => {
  const { fetchImpl, calls } = fixtureRouter();
  await collect({ ...CONN_BASE, fetchImpl, now: new Date("2026-01-02T06:00:00Z") });
  const paths = calls.map((c) => c.pathname + new URL(c.url).search);

  assert.ok(paths.some((p) => /\/actions\/runs\?/.test(p)), "actions runs not fetched");
  for (const n of WATCHED_PULL_REQUESTS) {
    assert.ok(paths.some((p) => p === `/repos/octo/widgets/pulls/${n}`), `PR #${n} metadata not fetched`);
    assert.ok(paths.some((p) => p.startsWith(`/repos/octo/widgets/pulls/${n}/reviews`)), `PR #${n} reviews not fetched`);
    assert.ok(paths.some((p) => p.startsWith(`/repos/octo/widgets/pulls/${n}/comments`)), `PR #${n} inline comments not fetched`);
  }
  for (const n of WATCHED_ISSUES) {
    assert.ok(paths.some((p) => p.startsWith(`/repos/octo/widgets/issues/${n}/comments`)), `issue #${n} comments not fetched`);
  }
  assert.ok(paths.some((p) => /\/commits\/[^/]+\/check-runs/.test(p)), "check-runs not fetched");
  assert.ok(paths.some((p) => /\/commits\/[^/]+\/status$/.test(p)), "combined status not fetched");
});

test("collect records API failures as visible data gaps", async () => {
  const { fetchImpl, calls } = makeRouter([
    { match: /\/actions\/runs\?/, respond: () => ({ status: 500, body: { message: "boom" } }) },
    { match: /\/pulls\/\d+\/comments\?/, respond: () => ({ status: 404, body: { message: "missing" } }) },
    { match: /^https:\/\/api\.github\.com\/repos\/octo\/widgets$/, respond: () => ({ body: { default_branch: "main" } }) },
    { match: /\/commits\/main$/, respond: () => ({ body: { sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } }) },
    { match: /.*/, respond: () => ({ body: [] }) },
  ]);
  const { sleepImpl } = recordingSleep();
  const data = await collect({ ...CONN_BASE, fetchImpl, sleepImpl, now: new Date("2026-01-02T06:00:00Z") });
  assert.ok(data.failures.some((f) => /Actions workflow runs/.test(f)), "actions runs gap missing");
  assert.ok(data.failures.some((f) => /inline review comments/.test(f)), "inline comments gap missing");
  assert.deepEqual(data.workflowRuns, []);
});

test("collect surfaces pagination caps as truncation notes", async () => {
  const { fetchImpl } = makeRouter([
    { match: /\/issues\/103\/comments\?/, respond: () => ({ body: Array.from({ length: 100 }, (_, i) => ({ i })) }) },
    { match: /\/pulls\/\d+\/reviews\?/, respond: () => ({ body: Array.from({ length: 100 }, (_, i) => ({ i })) }) },
    { match: /^https:\/\/api\.github\.com\/repos\/octo\/widgets$/, respond: () => ({ body: { default_branch: "main" } }) },
    { match: /\/commits\/main$/, respond: () => ({ body: { sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } }) },
    { match: /.*/, respond: () => ({ body: [] }) },
  ]);
  const data = await collect({ ...CONN_BASE, fetchImpl, now: new Date("2026-01-02T06:00:00Z") });
  assert.ok(data.truncations.some((t) => /thread #103 comments pagination capped/.test(t)), JSON.stringify(data.truncations));
  assert.ok(data.truncations.some((t) => /PR #\d+ reviews pagination capped/.test(t)), JSON.stringify(data.truncations));
});

// ---------------------------------------------------------------------------
// buildReport(): metadata-only privacy, escaping, visibility (P1)
// ---------------------------------------------------------------------------

function reportFixture() {
  const mainSha = "aaaaaaaa";
  const prSha = "bbbbbbbb";
  return {
    asOf: "2026-01-02T06:00:00.000Z",
    since: "2026-01-01T00:00:00.000Z",
    repo: "octo/widgets",
    defaultBranch: "main",
    mainSha: mainSha,
    runUrl: "https://github.com/octo/widgets/actions/runs/99",
    failures: ["actions runs: GET /actions/runs returned HTTP 403"],
    truncations: ["PR #142 reviews pagination capped"],
    recentCommits: [
      { sha: "cccccccc", html_url: "https://github.com/octo/widgets/commit/ccc",
        commit: { message: "subject with | pipe\r\n\r\nSECRET_SECOND_LINE", author: { date: "2026-01-01T01:30:00Z" } } },
    ],
    openPulls: [],
    mainChecks: [{ name: "build", status: "completed", conclusion: "success" }],
    mainStatus: { state: "success", total_count: 1, statuses: [{ context: "ci/lint", state: "success" }] },
    workflowRuns: [
      { name: "CI", run_number: 10, event: "push", status: "completed", conclusion: "failure",
        created_at: "2026-01-01T05:00:00Z", head_sha: mainSha, html_url: "https://github.com/octo/widgets/actions/runs/10" },
    ],
    prResults: [
      { number: 142, pr: { state: "open", draft: true, merged: false, head: { sha: prSha },
          html_url: "https://github.com/octo/widgets/pull/142", updated_at: "2026-01-01T02:00:00Z",
          changed_files: 2, title: "fix | pipe" },
        checks: [{ name: "unit", status: "completed", conclusion: "neutral" }],
        status: { state: "failure", total_count: 1, statuses: [{ context: "ci/x", state: "failure" }] } },
      { number: 143, pr: null, checks: [], status: null },
    ],
    threadResults: [
      { number: 103, thread: { title: "control | tower", state: "open", html_url: "https://github.com/octo/widgets/issues/103" },
        comments: [{ user: { login: "alice" }, created_at: "2026-01-01T03:00:00Z",
          html_url: "https://github.com/octo/widgets/issues/103#issuecomment-1",
          body: "ghp_TOPSECRET\r\nsecond | line" }],
        commentsTruncated: true },
    ],
    reviewResults: [
      { number: 142, reviews: [{ user: { login: "bob" }, state: "CHANGES_REQUESTED",
        submitted_at: "2026-01-01T03:30:00Z", html_url: "https://github.com/octo/widgets/pull/142#pullrequestreview-1",
        body: "SECRET_REVIEW_BODY" }], truncated: true },
    ],
    inlineResults: [
      { number: 142, comments: [{ user: { login: "carol" }, created_at: "2026-01-01T03:40:00Z",
        path: "src/app.js", line: 42, html_url: "https://github.com/octo/widgets/pull/142#discussion_r1",
        body: "SECRET_INLINE_BODY" }], truncated: false },
    ],
  };
}

test("buildReport is metadata-only: no comment/review/inline bodies reach output", () => {
  const markdown = buildReport(reportFixture());
  assert.ok(!markdown.includes("ghp_TOPSECRET"), "issue comment body leaked");
  assert.ok(!markdown.includes("SECRET_REVIEW_BODY"), "review body leaked");
  assert.ok(!markdown.includes("SECRET_INLINE_BODY"), "inline comment body leaked");
  assert.ok(!markdown.includes("SECRET_SECOND_LINE"), "commit body second line leaked");
  assert.ok(markdown.includes("alice"), "comment author metadata missing");
  assert.ok(markdown.includes("bob"), "review author metadata missing");
  assert.ok(markdown.includes("carol"), "inline comment author metadata missing");
  assert.ok(markdown.includes("issuecomment-1"), "comment URL missing");
  assert.ok(markdown.includes("pullrequestreview-1"), "review URL missing");
  assert.ok(markdown.includes("discussion_r1"), "inline comment URL missing");
  assert.ok(markdown.includes("src/app.js"), "inline comment path missing");
});

test("buildReport escapes pipes with one backslash and uses real newlines", () => {
  const markdown = buildReport(reportFixture());
  assert.ok(markdown.includes("fix \\| pipe"), "PR title pipe not escaped with exactly one backslash");
  assert.ok(markdown.includes("control \\| tower"), "thread title pipe not escaped");
  assert.ok(markdown.includes("subject with \\| pipe"), "commit subject pipe not escaped");
  assert.ok(!markdown.includes("fix \\\\| pipe"), "pipe over-escaped");
  assert.ok(!markdown.includes("subject with \\\\|"), "commit pipe over-escaped");
  assert.ok(markdown.includes("\n"), "report must contain real newline characters");
  assert.ok(!markdown.includes("\\n"), "report must not contain literal backslash-n separators");
});

test("buildReport keeps neutral checks and zero-check refs visible, never green", () => {
  const markdown = buildReport(reportFixture());
  assert.ok(markdown.includes("CHECKS NEED ATTENTION"), "neutral check not flagged");
  assert.ok(/unit: neutral/.test(markdown), "neutral check detail missing");
  assert.ok(markdown.includes("CHECK VISIBILITY UNKNOWN"), "zero-check PR not marked UNKNOWN");
  assert.ok(/Do not treat this as green/.test(markdown), "unknown-checks warning missing");
});

test("buildReport surfaces statuses, actions runs, gaps and pagination caps", () => {
  const markdown = buildReport(reportFixture());
  assert.ok(markdown.includes("DATA GAP / API ERROR"), "API failure gap missing");
  assert.ok(markdown.includes("DATA GAP / PAGINATION CAP"), "pagination cap missing");
  assert.ok(markdown.includes("COMMIT STATUSES NEED ATTENTION"), "status alert missing");
  assert.ok(/ci\/x: failure/.test(markdown), "failing status context missing");
  assert.ok(markdown.includes("ACTIONS RUNS NEED ATTENTION"), "actions run alert missing");
  assert.ok(/CI run #10: failure/.test(markdown), "failing workflow run missing");
  assert.ok(/1 new conversation comment/.test(markdown), "thread comment count missing");
});

// ---------------------------------------------------------------------------
// main(): preflight gating and output contract
// ---------------------------------------------------------------------------

test("main throws without a token before any fetch", async () => {
  const { fetchImpl, calls } = fixtureRouter();
  await assert.rejects(
    main({ env: { GITHUB_REPOSITORY: "octo/widgets" }, fetchImpl }),
    /GITHUB_TOKEN is required/,
  );
  assert.equal(calls.length, 0);
});

test("main throws on malformed repository before any fetch", async () => {
  const { fetchImpl, calls } = fixtureRouter();
  await assert.rejects(
    main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "octo/widgets/extra" }, fetchImpl }),
    /owner\/repository/,
  );
  assert.equal(calls.length, 0);
});

test("main writes the report to stdout and the step summary file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "repo-watch-test-"));
  const summaryPath = join(dir, "summary.md");
  try {
    const result = await main({
      env: {
        GITHUB_TOKEN: "t",
        GITHUB_REPOSITORY: "octo/widgets",
        GITHUB_STEP_SUMMARY: summaryPath,
      },
      fetchImpl: fixtureRouter().fetchImpl,
      now: new Date("2026-01-02T06:00:00Z"),
    });
    assert.ok(result.markdown.startsWith("# Daily repository watch — octo/widgets"));
    const written = readFileSync(summaryPath, "utf8");
    assert.ok(written.includes("# Daily repository watch — octo/widgets"));
    assert.ok(written.endsWith("\n"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("main returns gap and truncation counts without touching process.exitCode", async () => {
  const { fetchImpl } = makeRouter([
    { match: /\/actions\/runs\?/, respond: () => ({ status: 500, body: { message: "boom" } }) },
    { match: /\/issues\/103\/comments\?/, respond: () => ({ body: Array.from({ length: 100 }, (_, i) => ({ i })) }) },
    { match: /^https:\/\/api\.github\.com\/repos\/octo\/widgets$/, respond: () => ({ body: { default_branch: "main" } }) },
    { match: /\/commits\/main$/, respond: () => ({ body: { sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } }) },
    { match: /.*/, respond: () => ({ body: [] }) },
  ]);
  const before = process.exitCode;
  const { sleepImpl } = recordingSleep();
  const result = await main({
    env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "octo/widgets" },
    fetchImpl,
    sleepImpl,
    now: new Date("2026-01-02T06:00:00Z"),
    write: async () => {},
  });
  assert.ok(result.gapCount >= 1);
  assert.ok(result.truncationCount >= 1);
  assert.equal(process.exitCode, before, "main must not set process.exitCode itself");
});
