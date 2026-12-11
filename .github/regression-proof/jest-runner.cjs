const { spawnSync } = require('node:child_process');
const path = require('node:path');

const modules = process.env.REGRESSION_NODE_MODULES;
const root = process.argv[2];
const test = process.argv[3];
const config = {
    rootDir: root,
    testEnvironment: 'node',
    testMatch: ['<rootDir>/apps/os-gateway/src/**/__tests__/**/*.test.ts'],
    // The normal gateway suite typechecks independently. This runner also
    // loads current test source against historical APIs and signatures.
    transform: {
        '^.+\\.tsx?$': [path.join(modules, 'ts-jest'), {
            diagnostics: false,
            tsconfig: { module: 'commonjs', target: 'es2022', esModuleInterop: true },
        }],
    },
    moduleNameMapper: {
        '^@/lib/supabase$': path.join(__dirname, 'historical-dependency.cjs'),
        '^@jayeone/shared-logic$': path.join(__dirname, 'historical-shared-logic.cjs'),
        '^@/(.*)$': '<rootDir>/apps/os-gateway/src/$1',
    },
};
const result = spawnSync(process.execPath, [
    path.join(modules, 'jest/bin/jest.js'), '--runInBand', '--silent', '--json',
    '--config', JSON.stringify(config), '--runTestsByPath', path.resolve(root, test),
], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 2;
