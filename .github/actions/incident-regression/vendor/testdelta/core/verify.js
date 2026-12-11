import { basename } from "node:path";
import { applyTestPatch, assertGitRepository, changedFiles, createWorktree, findMergeBase, removeWorktree, resolveRef, } from "./git.js";
import { detectTestCommand, loadConfig } from "./config.js";
import { runShell } from "./process.js";
import { selectTestFiles } from "./patterns.js";
function quoteArgument(value) {
    if (/^[A-Za-z0-9_./\\-]+$/.test(value))
        return value;
    if (process.platform === "win32")
        return `"${value.replaceAll('"', '\\"')}"`;
    return `'${value.replaceAll("'", "'\\''")}'`;
}
function expandCommand(template, testFiles) {
    const tests = testFiles.map(quoteArgument).join(" ");
    return template.includes("{tests}") ? template.replaceAll("{tests}", tests) : template;
}
function verdictFor(beforeExit, afterExit) {
    if (beforeExit !== 0 && afterExit === 0)
        return "PROVEN";
    if (beforeExit === 0 && afterExit === 0)
        return "WEAK";
    if (beforeExit !== 0 && afterExit !== 0)
        return "BROKEN";
    return "REGRESSION";
}
export async function verify(options) {
    await assertGitRepository(options.cwd);
    const config = await loadConfig(options.cwd);
    const baseRef = await resolveRef(options.base, options.cwd);
    const headRef = await resolveRef(options.head, options.cwd);
    const mergeBase = await findMergeBase(baseRef, headRef, options.cwd);
    const files = await changedFiles(mergeBase, headRef, options.cwd);
    const patterns = options.testPatterns ?? config.testPatterns;
    const testFiles = selectTestFiles(files, patterns);
    if (testFiles.length === 0) {
        throw new Error(`No added or modified test files matched: ${patterns.join(", ")}`);
    }
    const commandTemplate = options.command ?? config.command ?? (await detectTestCommand(options.cwd));
    if (!commandTemplate) {
        throw new Error("No test command found. Pass --command or run testdelta init.");
    }
    const command = expandCommand(commandTemplate, testFiles);
    const setupCommand = options.setupCommand ?? config.setupCommand;
    const timeoutMs = options.timeoutMs ?? config.timeoutMs;
    let beforeWorktree;
    let afterWorktree;
    try {
        beforeWorktree = await createWorktree(mergeBase, options.cwd, "before");
        afterWorktree = await createWorktree(headRef, options.cwd, "after");
        await applyTestPatch(mergeBase, headRef, testFiles, options.cwd, beforeWorktree);
        if (setupCommand) {
            const beforeSetup = await runShell(setupCommand, beforeWorktree, timeoutMs);
            if (beforeSetup.exitCode !== 0)
                throw new Error(`Setup failed in before worktree:\n${beforeSetup.stderr || beforeSetup.stdout}`);
            const afterSetup = await runShell(setupCommand, afterWorktree, timeoutMs);
            if (afterSetup.exitCode !== 0)
                throw new Error(`Setup failed in after worktree:\n${afterSetup.stderr || afterSetup.stdout}`);
        }
        const before = await runShell(command, beforeWorktree, timeoutMs);
        const after = await runShell(command, afterWorktree, timeoutMs);
        return {
            schemaVersion: 1,
            verdict: verdictFor(before.exitCode, after.exitCode),
            base: options.base,
            head: options.head,
            mergeBase,
            testFiles,
            command,
            before,
            after,
            generatedAt: new Date().toISOString(),
        };
    }
    finally {
        if (!options.keepWorktrees) {
            if (beforeWorktree)
                await removeWorktree(beforeWorktree, options.cwd);
            if (afterWorktree)
                await removeWorktree(afterWorktree, options.cwd);
        }
        else {
            if (beforeWorktree)
                process.stderr.write(`Kept before worktree: ${beforeWorktree}\n`);
            if (afterWorktree)
                process.stderr.write(`Kept after worktree: ${afterWorktree}\n`);
        }
    }
}
export function projectName(cwd) {
    return basename(cwd);
}
//# sourceMappingURL=verify.js.map