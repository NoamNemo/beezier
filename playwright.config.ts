import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', timeout: 40_000, fullyParallel: true, workers: process.env.CI ? 2 : 4, retries: process.env.CI ? 1 : 0, reporter: 'list',
  use: { baseURL: 'http://localhost:4173/', trace: 'off', actionTimeout: 8000 },
  webServer: { command: 'npx vite build && npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: !process.env.CI, timeout: 60_000 },
  projects: [{ name: 'phone', use: devices['Pixel 7'] }, { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
});
