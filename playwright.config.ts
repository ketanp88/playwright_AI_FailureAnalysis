import { defineConfig, devices } from '@playwright/test';
import executionSettings from './ExecutionSettings.json';

export default defineConfig({
  timeout: 15 * 60 * 1000,   // 10 minutes
  expect: {
    timeout: 60 * 1000,      // 1 minute for expect assertions
  },
  testDir: './tests',
  fullyParallel: false,
  
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: executionSettings["retryCount"],
  /* Opt out of parallel tests on CI. */
  workers: executionSettings["parallelExecutionCount"],
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ['html', { open: 'never', outputFolder: 'ExecutionResult'}],
    ['junit', { open: 'never', outputFile: './TestExecutionXML/TestExecutionResult.xml' }],
    ['./utilities/EmailReporter.ts']
  ],

  use: {
    headless: false,
    actionTimeout: 15 * 1000,
    navigationTimeout: 30 * 1000,
    screenshot: 'only-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'Chrome',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'Edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
    },
    {
      name: 'Firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'Safari',
      use: { ...devices['Desktop Safari'] },
    },
  ],
});
