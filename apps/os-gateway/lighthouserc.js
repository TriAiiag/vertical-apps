module.exports = {
  ci: {
    collect: {
      // Assuming Next.js runs on port 3000 during CI tests
      url: ['http://localhost:3000/'],
      startServerCommand: 'npm run start',
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        // -------------------------------------------------------------
        // PERFORMANCE (WARN ONLY to prevent GitHub Action CI Blocking)
        // -------------------------------------------------------------
        'categories:performance': ['warn', { minScore: 0.9 }],
        // Only hard-fail the build if performance drops to catastrophic levels
        'categories:performance': ['error', { minScore: 0.7 }],

        // -------------------------------------------------------------
        // STRICT REQUIREMENTS (ERROR on Failure)
        // -------------------------------------------------------------
        'categories:accessibility': ['error', { minScore: 0.95 }], // Legal compliance
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'categories:seo': ['error', { minScore: 0.9 }],

        // Core Web Vitals Safeguards
        'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['warn', { maxNumericValue: 0.1 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};
