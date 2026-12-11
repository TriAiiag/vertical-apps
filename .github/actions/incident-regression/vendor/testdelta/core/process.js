import { spawn } from "node:child_process";
export async function runProcess(executable, args, options) {
    const startedAt = Date.now();
    const env = { ...process.env };
    // A nested `node --test` must start as a fresh runner, not inherit the parent
    // runner's private worker marker (relevant when testdelta itself runs in CI tests).
    delete env.NODE_TEST_CONTEXT;
    return await new Promise((resolve, reject) => {
        const child = spawn(executable, args, {
            cwd: options.cwd,
            env,
            shell: false,
            stdio: "pipe",
            windowsHide: true,
        });
        let stdout = "";
        let stderr = "";
        let timedOut = false;
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk) => (stdout += chunk));
        child.stderr.on("data", (chunk) => (stderr += chunk));
        child.on("error", reject);
        const timer = options.timeoutMs
            ? setTimeout(() => {
                timedOut = true;
                child.kill("SIGTERM");
            }, options.timeoutMs)
            : undefined;
        child.on("close", (code) => {
            if (timer)
                clearTimeout(timer);
            const result = {
                command: [executable, ...args].join(" "),
                exitCode: timedOut ? 124 : (code ?? 1),
                durationMs: Date.now() - startedAt,
                stdout,
                stderr,
                timedOut,
            };
            if (!options.allowFailure && result.exitCode !== 0) {
                reject(new Error(`${result.command} failed (${result.exitCode})\n${stderr || stdout}`));
                return;
            }
            resolve(result);
        });
        if (options.input !== undefined)
            child.stdin.end(options.input);
        else
            child.stdin.end();
    });
}
export async function runShell(command, cwd, timeoutMs) {
    const shell = process.platform === "win32" ? process.env.ComSpec ?? "cmd.exe" : "/bin/sh";
    const args = process.platform === "win32" ? ["/d", "/s", "/c", command] : ["-c", command];
    const result = await runProcess(shell, args, { cwd, timeoutMs, allowFailure: true });
    return { ...result, command };
}
//# sourceMappingURL=process.js.map