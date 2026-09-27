const config = {
  displayName: 'os-gateway',
  testEnvironment: 'node',

  // Use ts-jest to transpile TypeScript test files
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: {
        // Override tsconfig for tests — allow synthetic imports and JSX
        jsx: 'react-jsx',
        esModuleInterop: true,
        module: 'commonjs',
        moduleResolution: 'node',
        resolveJsonModule: true,
        strict: true,
        rootDir: '.',
        ignoreDeprecations: '5.0',
        paths: {
          '@/*': ['./src/*'],
        },
      },
    }],
    // msw v2 internals: three closure members ship ESM-only builds that jest's
    // CJS runtime cannot parse (rettime .mjs; @open-draft/deferred-promise .mjs;
    // until-async ESM-in-.js). This filepath-anchored transform transpiles ONLY
    // those packages to CJS via ts-jest allowJs — repo .js files stay untouched.
    // (Verified 2026-09-15: outvariant / @mswjs/interceptors / @open-draft/until /
    //  eventemitter3 / headers-polyfill all load natively in jest CJS.)
    // #60 review fix 1: [/\\] separators — the pattern must match Windows
    // backslash paths as well as POSIX (a forward-slash-only key silently
    // stops matching on Windows and the ESM-only packages fail to parse).
    '^.*node_modules[/\\\\](rettime|@open-draft[/\\\\]deferred-promise|until-async)[/\\\\].*\\.m?js$': ['ts-jest', {
      tsconfig: {
        allowJs: true,
        checkJs: false,
        esModuleInterop: true,
        module: 'commonjs',
        moduleResolution: 'node',
        strict: false,
      },
    }],
  },

  // Default node_modules exclusion, EXCEPT the three msw-closure ESM packages
  // above. #60 review fix 1: [/\\] separators for cross-platform matching —
  // forward-slash-only patterns fail to match Windows backslash paths, which
  // would stop ignoring node_modules there (jest docs canonical form).
  transformIgnorePatterns: [
    '[/\\\\]node_modules[/\\\\](?!(rettime|@open-draft[/\\\\]deferred-promise|until-async)[/\\\\])',
  ],

  // Map the @/ path alias to src/
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@sentry/nextjs$': '<rootDir>/src/__tests__/__mocks__/sentry.ts',
    // Stub external packages that don't work in test env
    '^@jayeone/shared-logic$': '<rootDir>/src/__tests__/__mocks__/shared-logic.ts',
  },

  // Test file patterns
  testMatch: [
    '<rootDir>/src/**/__tests__/**/*.test.ts',
    '<rootDir>/src/**/__tests__/**/*.test.tsx',
  ],

  // Ignore paths
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.next/',
    '/__mocks__/',
  ],

  // Setup files — polyfill Web Crypto for Node.js test environment
  setupFiles: [
    '<rootDir>/src/__tests__/setup.ts',
  ],

  // Coverage configuration (dormant — activate with --coverage)
  collectCoverageFrom: [
    'src/lib/**/*.ts',
    'src/features/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/**/__mocks__/**',
  ],
  coverageThreshold: {
    global: {
      branches: 60,
      functions: 60,
      lines: 70,
      statements: 70,
    },
  },
};

module.exports = config;
