const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = process.argv[2];
const test = process.argv[3];
const modules = process.env.PILOT_MODULES;
const config = {
    rootDir: root,
    testEnvironment: 'node',
    testMatch: ['<rootDir>/apps/os-gateway/src/**/__tests__/**/*.test.ts'],
    transform: {
        '^.+\\.tsx?$': [path.join(modules, 'ts-jest'), {
            diagnostics: false,
            tsconfig: { module: 'commonjs', target: 'es2022', esModuleInterop: true },
        }],
    },
    moduleNameMapper: {
        '^@/lib/supabase$': path.join(__dirname, 'supabase-stub.cjs'),
        '^@/(.*)$': '<rootDir>/apps/os-gateway/src/$1',
    },
};
const result = spawnSync(process.execPath, [
    path.join(modules, 'jest/bin/jest.js'),
    '--runInBand', '--json', '--config', JSON.stringify(config),
    '--runTestsByPath', path.resolve(root, test),
], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 2;
