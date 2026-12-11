const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(process.env.GITHUB_WORKSPACE || process.cwd());
const modules = path.resolve(process.env.REGRESSION_NODE_MODULES || path.join(__dirname, 'runtime/node_modules'));
const output = path.resolve(process.argv[3] || process.env.RUNNER_TEMP || os.tmpdir());
const jest = path.join(modules, 'jest/bin/jest.js');
const patchproof = path.join(modules, '@jayadityavetsa/patchproof/dist/cli.cjs');
const runner = path.join(__dirname, 'jest-runner.cjs');
const existingSuite = 'apps/os-gateway/src/__tests__/checkout-pricing.test.ts';
const fixtures = [
    {
        key: 'checkout-price',
        base: '9dcbf1c89889f6c22d450658f7c10c0f91b7c6ba',
        file: 'apps/os-gateway/src/__tests__/checkout/canonical-price-regression.test.ts',
        expectedMatcher: 'toBe',
        expected: 10000,
        old: 7000,
    },
    {
        key: 'cod-persistence',
        base: 'dc55e6f6b05d6268ff44ef299c2303276a15b0ce',
        file: 'apps/os-gateway/src/__tests__/checkout/cod-persistence-regression.test.ts',
        expectedMatcher: 'toMatchObject',
        expected: {
            p_payment_method: 'COD',
            p_payment_status: 'COD_PENDING',
            p_idempotency_key: 'fixture-retry-key',
            p_razorpay_order_id: null,
        },
    },
];

function node(args, cwd = root) {
    return execFileSync(process.execPath, args, {
        cwd, env: { ...process.env, REGRESSION_NODE_MODULES: modules },
        encoding: 'utf8', timeout: 240000, maxBuffer: 8 * 1024 * 1024,
    });
}

function discover() {
    const gateway = path.join(root, 'apps/os-gateway');
    const config = { ...require(path.join(gateway, 'jest.config.js')), rootDir: gateway };
    // Use the locked runner without changing the project's discovery patterns.
    for (const transform of Object.values(config.transform || {})) {
        if (Array.isArray(transform) && transform[0] === 'ts-jest') transform[0] = path.join(modules, 'ts-jest');
    }
    const listing = node([jest, '--config', JSON.stringify(config), '--silent', '--maxWorkers=2',
        '--listTests', '--json'], gateway);
    fs.writeFileSync(path.join(output, 'gateway-discovery.json'), listing);
}

function prove(fixture) {
    const config = path.join(output, 'patchproof-' + fixture.key + '-config.json');
    const reportFile = path.join(output, 'patchproof-' + fixture.key + '-report.json');
    fs.writeFileSync(config, JSON.stringify({
        version: 1, adapter: 'javascript', projectRoot: '.',
        tests: { include: [fixture.file], support: [] },
        execution: {
            setup: [process.execPath, '--version'],
            targetedTest: [process.execPath, runner, '{worktree}', '{test_file}'],
            suite: [process.execPath, runner, '{worktree}', existingSuite],
            timeoutSeconds: 45,
        },
    }));
    node([patchproof, 'check', '--base', fixture.base, '--head', 'HEAD', '--config', config,
        '--yes', '--quiet', '--format', 'json', '--output', reportFile]);
    const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    assert.equal(report.aggregate, 'proven');
    assert.equal(report.tests.length, 1);
    const single = report.tests[0];
    assert.equal(single.status, 'proven');
    const old = JSON.parse(single.base.stdout);
    const fixed = JSON.parse(single.head.stdout);
    assert.deepEqual([old.numFailedTests, old.numPendingTests, fixed.numPassedTests, fixed.numPendingTests], [1, 0, 1, 0]);
    const failure = old.testResults[0].assertionResults[0].failureDetails[0].matcherResult;
    assert.equal(failure.name, fixture.expectedMatcher);
    assert.deepEqual(failure.expected, fixture.expected);
    if ('old' in fixture) assert.deepEqual(failure.actual, fixture.old);
    console.log(fixture.key + ' PROVEN with ' + fixture.expectedMatcher);
}

fs.mkdirSync(output, { recursive: true });
if (process.argv[2] === 'discover') discover();
else if (process.argv[2] === 'prove') fixtures.forEach(prove);
else throw new Error('Expected discover or prove');
