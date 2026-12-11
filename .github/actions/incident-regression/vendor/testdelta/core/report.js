const DESCRIPTIONS = {
    PROVEN: "The changed tests fail before the patch and pass after it.",
    WEAK: "The changed tests pass without the production patch; they do not prove the change.",
    BROKEN: "The changed tests fail both before and after the patch.",
    REGRESSION: "The changed tests pass before the patch but fail after it.",
};
function mark(exitCode, expectedPass) {
    const passed = exitCode === 0;
    return passed === expectedPass ? "✓" : "✗";
}
function failureDetails(label, exitCode, stdout, stderr) {
    if (exitCode === 0)
        return [];
    const output = (stderr || stdout).trim().split(/\r?\n/).slice(-8);
    return output.length > 0 ? ["", `${label} output:`, ...output.map((line) => `  ${line}`)] : [];
}
export function formatReport(report) {
    const lines = [
        "",
        `testdelta ${report.verdict}`,
        DESCRIPTIONS[report.verdict],
        "",
        `${mark(report.before.exitCode, false)} before  exit ${report.before.exitCode}  ${report.before.durationMs}ms`,
        `${mark(report.after.exitCode, true)} after   exit ${report.after.exitCode}  ${report.after.durationMs}ms`,
        "",
        `tests   ${report.testFiles.join(", ")}`,
        `command ${report.command}`,
        `base    ${report.mergeBase.slice(0, 12)}`,
        ...failureDetails("before", report.before.exitCode, report.before.stdout, report.before.stderr),
        ...failureDetails("after", report.after.exitCode, report.after.stdout, report.after.stderr),
        "",
    ];
    return lines.join("\n");
}
export function exitCodeFor(verdict) {
    return { PROVEN: 0, WEAK: 2, BROKEN: 3, REGRESSION: 4 }[verdict];
}
//# sourceMappingURL=report.js.map