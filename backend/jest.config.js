const { join } = require('node:path');

/** Settings both projects share. */
const base = {
  testEnvironment: 'node',
  moduleFileExtensions: ['js', 'json', 'ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: join(__dirname, 'tsconfig.json') }],
  },
};

module.exports = {
  // Two projects, one run: `pnpm test:cov` measures coverage across both and enforces the threshold once.
  projects: [
    {
      ...base,
      displayName: 'unit',
      rootDir: join(__dirname, 'src'),
      testRegex: '.*\\.spec\\.ts$',
    },
    {
      ...base,
      displayName: 'e2e',
      rootDir: __dirname,
      testRegex: 'test/.*\\.e2e-spec\\.ts$',
      setupFiles: ['<rootDir>/test/env.ts'],
      globalSetup: '<rootDir>/test/global-setup.ts',
    },
  ],

  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.ts', // starts the real server; the tests start their own
    '!src/database/data-source.ts', // entry point for the TypeORM CLI only
    '!src/database/seeds/run-seed.ts', // entry point for `pnpm seed` only; the seeds themselves are tested
    '!src/database/migrations/**', // generated schema changes, exercised by every e2e run
    '!**/*.spec.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov'],
  // The course requires at least 70 %. The run fails when any figure drops below it.
  coverageThreshold: {
    global: { statements: 70, branches: 70, functions: 70, lines: 70 },
  },
};
