import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5174 --strictPort',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      VITE_USE_FIREBASE_EMULATORS: 'true',
      VITE_FIREBASE_API_KEY: 'demo-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-cp-growth-hub-e2e.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-cp-growth-hub-e2e',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:demo-e2e',
      VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9101',
      VITE_FIREBASE_FIRESTORE_EMULATOR_HOST: '127.0.0.1',
      VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: '8090',
    },
  },
});
