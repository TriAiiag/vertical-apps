const DEFAULT_TEST_PATTERNS = [
    "**/*.test.*",
    "**/*.spec.*",
    "**/test_*.py",
    "**/*_test.py",
    "**/*_test.go",
    "tests/**",
    "test/**",
    "__tests__/**",
];
export function defaultTestPatterns() {
    return [...DEFAULT_TEST_PATTERNS];
}
function escapeRegex(character) {
    return /[\\^$.*+?()[\]{}|]/.test(character) ? `\\${character}` : character;
}
export function globToRegex(glob) {
    const normalized = glob.replaceAll("\\", "/");
    let source = "^";
    for (let index = 0; index < normalized.length; index += 1) {
        const character = normalized[index] ?? "";
        const next = normalized[index + 1];
        if (character === "*" && next === "*") {
            const followedBySlash = normalized[index + 2] === "/";
            source += followedBySlash ? "(?:.*/)?" : ".*";
            index += followedBySlash ? 2 : 1;
        }
        else if (character === "*") {
            source += "[^/]*";
        }
        else if (character === "?") {
            source += "[^/]";
        }
        else {
            source += escapeRegex(character);
        }
    }
    return new RegExp(`${source}$`);
}
export function selectTestFiles(files, patterns) {
    const matchers = patterns.map(globToRegex);
    return files.filter((file) => matchers.some((matcher) => matcher.test(file.replaceAll("\\", "/"))));
}
//# sourceMappingURL=patterns.js.map