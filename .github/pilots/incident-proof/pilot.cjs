const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workspace = path.resolve(process.env.GITHUB_WORKSPACE || process.cwd());
const modules = path.resolve(process.env.PILOT_MODULES || path.join(__dirname, 'runtime/node_modules'));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'vertical-proof-'));
const history = path.join(temporary, 'history');
const patchproof = path.join(modules, '@jayadityavetsa/patchproof/dist/cli.cjs');
const jest = path.join(modules, 'jest/bin/jest.js');
const action = path.join(workspace, '.github/actions/incident-regression/index.mjs');
const env = {
    ...process.env, PILOT_MODULES: modules,
    PILOT_SCENARIOS: path.join(__dirname, 'scenarios.cjs'),
    GIT_AUTHOR_NAME: 'Vertical Apps proof pilot', GIT_AUTHOR_EMAIL: 'pilot@example.invalid',
    GIT_COMMITTER_NAME: 'Vertical Apps proof pilot', GIT_COMMITTER_EMAIL: 'pilot@example.invalid',
};
const cases = [
    ['pricing', '9dcbf1c89889f6c22d450658f7c10c0f91b7c6ba', 'd7c6d44290b8651b4eee819f59726c40f5178e17',
        'canonical checkout price survives the legacy team selector', [10000, 10000]],
    ['payment', 'dc55e6f6b05d6268ff44ef299c2303276a15b0ce', '818825668bc970a94c7e8b3f1b84b358bf0fbc85',
        'cash on delivery status and retry key reach the same persistence operation',
        ['fixture-order', 'COD', 'COD_PENDING', 'fixture-key']],
];
const existing = 'apps/os-gateway/src/__tests__/checkout-pricing.test.ts';
const outputs = [];

function run(program, args, cwd, options = {}) {
    const result = spawnSync(program, args, {
        cwd, env: { ...env, ...options.env }, encoding: 'utf8',
        timeout: 180000, maxBuffer: 8 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0 && !options.allowFailure) {
        throw new Error(program + ' exited ' + result.status + '\n' + result.stderr + result.stdout);
    }
    return result;
}

function git(...args) {
    return run('git', ['-c', 'core.hooksPath=' + path.join(temporary, 'no-hooks'), ...args], history).stdout.trim();
}

function proof(label, base, head, file) {
    const config = path.join(temporary, label + '.json');
    fs.writeFileSync(config, JSON.stringify({
        version: 1, adapter: 'javascript', projectRoot: '.',
        tests: { include: [file], support: [] },
        execution: {
            setup: [process.execPath, '--version'],
            targetedTest: [process.execPath, path.join(__dirname, 'jest-runner.cjs'), '{worktree}', '{test_file}'],
            suite: [process.execPath, path.join(__dirname, 'jest-runner.cjs'), '{worktree}', existing],
            timeoutSeconds: 30,
        },
    }));
    const result = run(process.execPath, [patchproof, 'check', '--base', base, '--head', head,
        '--config', config, '--yes', '--quiet', '--format', 'json', '--debug'], history, { allowFailure: true });
    let report;
    try { report = JSON.parse(result.stdout); }
    catch { throw new Error('PatchProof error for ' + label + '\n' + result.stderr + result.stdout); }
    outputs.push({ label, tool: 'PatchProof', exit: result.status, report });
    console.log(label + ' PatchProof ' + report.aggregate + ' (exit ' + result.status + ')');
    return report.aggregate;
}

function ourAction(label, repo, inputs, expected) {
    const output = path.join(temporary, label + '.out');
    const values = { GITHUB_WORKSPACE: repo, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: '' };
    for (const [key, value] of Object.entries(inputs)) values['INPUT_' + key.toUpperCase()] = value;
    const result = run(process.execPath, [action], repo, { env: values, allowFailure: true });
    const verdict = fs.readFileSync(output, 'utf8').trim().replace(/^result=/, '');
    if (verdict !== expected) throw new Error(result.stderr + result.stdout);
    outputs.push({ label, tool: 'TCL Action', exit: result.status, verdict, log: result.stdout.trim() });
    console.log(label + ' TCL Action ' + verdict);
}

function fixture(testFile, content) {
    const filename = path.join(history, testFile);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, content);
    git('add', '--', testFile);
}

try {
    run('git', ['clone', '--local', '--shared', '--no-checkout', '--', workspace, history], workspace);
    const pricing = cases[0];
    git('checkout', '--detach', pricing[2]);
    const original = proof('existing-pricing-suite', pricing[1], pricing[2], existing);
    if (original !== 'not_proven') process.exitCode = 1;
    for (const [kind, base, fix, title, expected] of cases) {
        git('checkout', '--detach', fix);
        const jestTest = 'apps/os-gateway/src/__tests__/checkout/pilot-' + kind + '.test.ts';
        const nodeTest = 'incident-pilot/' + kind + '.test.cjs';
        const body = "const scenario = require(process.env.PILOT_SCENARIOS)[" + JSON.stringify(kind) + "];\n";
        const declaredName = JSON.stringify(title);
        fixture(jestTest, body + 'test(' + declaredName + ', async () => {\n' +
            '  expect(await scenario(process.cwd())).toEqual(' + JSON.stringify(expected) + ');\n});\n');
        const marker = kind.toUpperCase() + '_INCIDENT_PROOF';
        fixture(nodeTest, "const test = require('node:test');\nconst assert = require('node:assert/strict');\n" +
            body + 'test(' + declaredName + ', async () => {\n' +
            '  assert.deepEqual(await scenario(process.cwd()), ' + JSON.stringify(expected) + ', ' +
            JSON.stringify(marker) + ');\n});\n');
        git('commit', '-qm', 'Attach both runners to the same historical reproduction');
        const head = git('rev-parse', 'HEAD');
        const patchproofVerdict = proof(kind, base, head, jestTest);
        const listing = path.join(temporary, kind + '-pilot-discovery.json');
        const config = { rootDir: history, testMatch: ['**/incident-pilot/*.test.cjs'] };
        fs.writeFileSync(listing, run(process.execPath, [jest, '--config', JSON.stringify(config),
            '--runInBand', '--listTests', '--json'], history).stdout);
        ourAction(kind, history, {
            'test-file': nodeTest, 'discovery-file': listing, base, 'test-name': title, assertion: marker,
        }, 'PROVEN');
        if (patchproofVerdict !== 'proven') process.exitCode = 1;
    }
    const gateway = path.join(workspace, 'apps/os-gateway');
    const normalConfig = require(path.join(gateway, 'jest.config.js'));
    for (const transformer of Object.values(normalConfig.transform || {})) {
        if (Array.isArray(transformer) && transformer[0] === 'ts-jest') transformer[0] = path.join(modules, 'ts-jest');
    }
    const listing = path.join(temporary, 'normal-jest-discovery.json');
    const config = { ...normalConfig, rootDir: gateway };
    fs.writeFileSync(listing, run(process.execPath, [jest, '--config', JSON.stringify(config),
        '--runInBand', '--listTests', '--json'], gateway).stdout);
    for (const name of [existing, 'apps/os-gateway/src/__tests__/checkout/payment-mirror.contract.test.ts']) {
        ourAction(path.basename(name), workspace, { mode: 'discovery', 'test-file': name, 'discovery-file': listing }, 'DISCOVERED');
    }
} finally {
    const resultPath = process.env.PILOT_OUTPUT || path.join(workspace, 'incident-proof-results.json');
    fs.writeFileSync(resultPath, JSON.stringify(outputs, null, 2) + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
        const lines = ['## Checkout and payment regression pilot', '',
            ...outputs.map(o => '- ' + o.label + ' · ' + o.tool + ' · ' + (o.verdict ?? o.report.aggregate))];
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }
}
