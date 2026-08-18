const { execSync } = require('child_process');
const fs = require('fs');

let pass = true;

console.log("=== JayeonOS Agent Pre-flight ===");

// 1. Oracle
try {
  const evalOutput = execSync('python .agents/evals/jayeon_evals.py', { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] });
  if (evalOutput.includes('43/43')) {
    console.log("[PASS] Oracle: 43/43");
  } else {
    console.log("[FAIL] Oracle: Score is not 43/43");
    pass = false;
  }
} catch (e) {
  console.log("[FAIL] Oracle: Evaluation script failed.");
  pass = false;
}

// 2. TypeScript
try {
  execSync('npm run typecheck', { cwd: 'apps/os-gateway', encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] });
  console.log("[PASS] TypeScript: os-gateway");
} catch (e) {
  console.log("[FAIL] TypeScript: os-gateway has type errors");
  pass = false;
}

// 3. Pending items
try {
  if (fs.existsSync('.agents/NEW_FINDINGS.md')) {
    const findings = fs.readFileSync('.agents/NEW_FINDINGS.md', 'utf-8');
    const pendingCount = (findings.match(/\[PENDING\]/g) || []).length;
    if (pendingCount > 0) {
      console.log(`[WARN] NEW_FINDINGS.md has ${pendingCount} pending items — review before starting`);
    } else {
      console.log("[PASS] No pending items in NEW_FINDINGS.md");
    }
  } else {
    console.log("[PASS] No NEW_FINDINGS.md found");
  }
} catch (e) {
  console.log("[FAIL] Could not read NEW_FINDINGS.md");
  pass = false;
}

// 4. Git status
try {
  const status = execSync('git status --porcelain', { encoding: 'utf-8' }).trim();
  if (status === '') {
    console.log("[PASS] Working tree is clean");
  } else {
    console.log("[WARN] Uncommitted changes present");
  }
} catch (e) {
  console.log("[FAIL] Could not get git status");
  pass = false;
}

console.log("");
if (pass) {
  console.log("✅ PRE-FLIGHT PASSED — safe to begin work");
} else {
  console.log("❌ PRE-FLIGHT FAILED — fix issues above before starting");
  process.exit(1);
}
