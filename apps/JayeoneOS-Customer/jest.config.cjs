/**
 * JayeoneOS-Customer SPA — jest configuration for the R346 truth-pass suite.
 *
 * ZERO new dependencies: jest 29, ts-jest, react, react-dom and lucide-react
 * are all resolved from the npm-workspace-hoisted root node_modules (verified
 * via require.resolve before adopting this config). Rendered-output tests
 * use react-dom/server renderToStaticMarkup — no jsdom, no
 * @testing-library, no new framework. This file + the `test` script are the
 * only additions to the SPA's tooling surface (disclosed in the R346
 * receipt per the Chair's cross-app test-strategy mandate).
 */
module.exports = {
  testEnvironment: 'node',
  displayName: 'JayeoneOS-Customer',
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          esModuleInterop: true,
          module: 'commonjs',
          moduleResolution: 'node',
          strict: true,
          target: 'ES2020',
          types: ['jest', 'node'],
          lib: ['ES2020', 'DOM'],
        },
      },
    ],
  },
  testMatch: ['<rootDir>/src/__tests__/**/*.test.ts', '<rootDir>/src/__tests__/**/*.test.tsx'],
};
