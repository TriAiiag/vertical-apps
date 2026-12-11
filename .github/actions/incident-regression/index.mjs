import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { verify } from './vendor/testdelta/core/verify.js';

class Rejected extends Error {
    constructor(result, message) {
        super(message);
        this.result = result;
    }
}

function input(name) {
    return (process.env['INPUT_' + name.toUpperCase()] ?? '').trim();
}

function git(root, ...args) {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 30000 }).trim();
}

function comparable(file) {
    const absolute = path.resolve(file);
    return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}

function requireDiscovery(root, testFile, listing) {
    const expected = comparable(path.join(root, testFile));
    const discovered = JSON.parse(readFileSync(path.resolve(root, listing), 'utf8').replace(/^\ufeff/, ''));
    if (!Array.isArray(discovered) || discovered.some(file => typeof file !== 'string' || !file.trim())) {
        throw new Rejected('INVALID_DISCOVERY', 'Expected a JSON array of file paths from CI.');
    }
    if (!discovered.some(file => comparable(path.resolve(root, file)) === expected)) {
        throw new Rejected('CI_NOT_DISCOVERED', 'The normal CI discovery list excludes the named test file.');
    }
    // Verify the list describes a real, in-repository file even when it came from an earlier step.
    if (comparable(realpathSync(expected)) !== expected) {
        throw new Rejected('INVALID_DISCOVERY', 'The named test resolves through a link.');
    }
}

function summaryCount(output, label) {
    const matches = [...output.matchAll(new RegExp('^# ' + label + ' (\\d+)\\s*$', 'gm'))];
    return matches.length === 1 ? Number(matches[0][1]) : undefined;
}

function exactTest(output, name, result) {
    const lines = output.split(/\r?\n/);
    return lines.filter(line => /^(?:not )?ok \d+ - /.test(line)).length === 1
        && lines.includes('# Subtest: ' + name)
        && lines.includes(result + ' 1 - ' + name)
        && summaryCount(output, 'tests') === 1
        && ['skipped', 'cancelled', 'todo'].every(label => summaryCount(output, label) === 0);
}

function validateProof(report, name, expected) {
    const { before, after } = report;
    if (before.timedOut || after.timedOut) {
        throw new Rejected('RUN_TIMEOUT', 'A historical run timed out.');
    }
    if (after.exitCode !== 0 || summaryCount(after.stdout, 'pass') !== 1
        || summaryCount(after.stdout, 'fail') !== 0 || !exactTest(after.stdout, name, 'ok')) {
        throw new Rejected('FIXED_TEST_NOT_PASSED', 'The fixed side must execute and pass the named test exactly once.');
    }
    const error = before.stdout.match(/^  error: \|-\r?\n((?:^ {4}[^\r\n]*\r?\n)+)/m);
    const firstMessage = error?.[1].split(/\r?\n/, 1)[0].slice(4);
    // Node sets hookFailed, testTimeoutFailure, etc. for runner and lifecycle failures.
    if (before.exitCode !== 1 || !exactTest(before.stdout, name, 'not ok')
        || summaryCount(before.stdout, 'fail') !== 1 || summaryCount(before.stdout, 'pass') !== 0
        || !/^  failureType: 'testCodeFailure'\s*$/m.test(before.stdout)
        || !/^  code: 'ERR_ASSERTION'\s*$/m.test(before.stdout) || firstMessage !== expected) {
        throw new Rejected('OLD_ASSERTION_NOT_OBSERVED', 'The old side did not fail on the named test and expected assertion.');
    }
}

async function main() {
    const root = git(process.env.GITHUB_WORKSPACE || process.cwd(), 'rev-parse', '--show-toplevel');
    const mode = input('mode') || 'prove';
    const testFile = input('test-file');
    const listing = input('discovery-file');
    const allowedPath = mode === 'prove' ? /^[\w./-]+$/ : /^[\w./[\]-]+$/;
    if (!['prove', 'discovery'].includes(mode) || !listing || !allowedPath.test(testFile)
        || testFile.startsWith('/') || testFile.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Rejected('INVALID_INPUT', 'Specify a valid mode, CI discovery JSON file and exact repository test path.');
    }
    requireDiscovery(root, testFile, listing);
    if (mode === 'discovery') return 'DISCOVERED';

    const base = input('base').toLowerCase();
    const testName = input('test-name');
    const expected = input('assertion');
    if (!/^[a-f0-9]{40}$/.test(base) || !testName || !expected
        || /[\r\n]/.test(testName + expected) || testName === path.basename(testFile)
        || /^[./\\]|[/\\]/.test(testName)) {
        throw new Rejected('INVALID_INPUT', 'Proof needs the full old commit SHA, test name and one-line assertion message.');
    }
    const head = git(root, 'rev-parse', 'HEAD');
    if (git(root, 'merge-base', base, head) !== base) {
        throw new Rejected('INVALID_BASE', 'The old commit must be an ancestor of this checkout.');
    }
    let report;
    try {
        report = await verify({
            cwd: root, base, head, testPatterns: [testFile],
            command: 'node --test --test-reporter=tap {tests}',
            setupCommand: input('setup-command') || 'node --version',
            timeoutMs: 120000,
        });
    } catch (error) {
        if (error.message.startsWith('Setup failed in ')) {
            throw new Rejected('SETUP_FAILED', error.message);
        }
        throw error;
    }
    console.log('testdelta verdict ' + report.verdict + ' with exit codes ' +
        report.before.exitCode + ' and ' + report.after.exitCode);
    validateProof(report, testName, expected);
    return 'PROVEN';
}

function publish(result, message) {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'result=' + result + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Incident regression check\n\n**' + result + '**\n');
    }
    console.log(result + ' ' + message.replace(/[\r\n]+/g, ' '));
}

try {
    publish(await main(), 'Verification completed.');
} catch (error) {
    publish(error.result ?? 'VERIFICATION_ERROR', error.message);
    process.exitCode = 1;
}
