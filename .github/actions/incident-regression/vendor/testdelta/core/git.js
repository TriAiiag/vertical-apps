import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProcess } from "./process.js";
async function git(args, cwd, allowFailure = false) {
    return await runProcess("git", args, { cwd, allowFailure });
}
export async function assertGitRepository(cwd) {
    await git(["rev-parse", "--show-toplevel"], cwd);
}
export async function resolveRef(ref, cwd) {
    const result = await git(["rev-parse", "--verify", ref], cwd);
    return result.stdout.trim();
}
export async function findMergeBase(base, head, cwd) {
    const result = await git(["merge-base", base, head], cwd);
    return result.stdout.trim();
}
export async function changedFiles(base, head, cwd) {
    const result = await git(["diff", "--name-only", "--diff-filter=AM", "-z", base, head, "--"], cwd);
    return result.stdout.split("\0").filter(Boolean);
}
export async function createWorktree(ref, cwd, label) {
    const root = await mkdtemp(join(tmpdir(), `testdelta-${label}-`));
    await git(["worktree", "add", "--detach", root, ref], cwd);
    return root;
}
export async function applyTestPatch(base, head, testFiles, sourceRepo, targetWorktree) {
    const patch = await git(["diff", "--binary", base, head, "--", ...testFiles], sourceRepo);
    if (!patch.stdout.trim())
        throw new Error("The selected test files produced an empty patch.");
    await runProcess("git", ["apply", "--whitespace=nowarn", "-"], {
        cwd: targetWorktree,
        input: patch.stdout,
    });
}
export async function removeWorktree(path, cwd) {
    await git(["worktree", "remove", "--force", path], cwd, true);
    await rm(path, { recursive: true, force: true });
    await git(["worktree", "prune"], cwd, true);
}
//# sourceMappingURL=git.js.map