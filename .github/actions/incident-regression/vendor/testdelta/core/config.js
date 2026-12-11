import { access, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { defaultTestPatterns } from "./patterns.js";
const CONFIG_NAME = ".testdelta.json";
export async function loadConfig(cwd) {
    const defaults = {
        testPatterns: defaultTestPatterns(),
        timeoutMs: 120_000,
    };
    try {
        const raw = await readFile(join(cwd, CONFIG_NAME), "utf8");
        const parsed = JSON.parse(raw);
        return {
            ...defaults,
            ...parsed,
            testPatterns: parsed.testPatterns ?? defaults.testPatterns,
        };
    }
    catch (error) {
        const code = error.code;
        if (code === "ENOENT")
            return defaults;
        throw new Error(`Could not read ${CONFIG_NAME}: ${error.message}`);
    }
}
export async function detectTestCommand(cwd) {
    const exists = async (path) => {
        try {
            await access(join(cwd, path), constants.F_OK);
            return true;
        }
        catch {
            return false;
        }
    };
    if (await exists("package.json")) {
        const manifest = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
        if (manifest.scripts?.test) {
            if (await exists("pnpm-lock.yaml"))
                return "pnpm test -- {tests}";
            if (await exists("yarn.lock"))
                return "yarn test {tests}";
            return "npm test -- {tests}";
        }
    }
    if ((await exists("pyproject.toml")) || (await exists("pytest.ini")))
        return "pytest {tests}";
    if (await exists("go.mod"))
        return "go test ./...";
    if (await exists("Cargo.toml"))
        return "cargo test";
    return undefined;
}
export async function writeStarterConfig(cwd) {
    const path = join(cwd, CONFIG_NAME);
    const detectedCommand = await detectTestCommand(cwd);
    const config = {
        command: detectedCommand ?? "YOUR_TEST_COMMAND {tests}",
        testPatterns: defaultTestPatterns(),
        timeoutMs: 120_000,
    };
    await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, { flag: "wx" });
    return path;
}
//# sourceMappingURL=config.js.map