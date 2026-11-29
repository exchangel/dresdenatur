import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4180/dresdenatur/', viewport: { width: 390, height: 844 } },
  webServer: {
    command: 'npx vite preview --port 4180 --strictPort',
    url: 'http://localhost:4180/dresdenatur/',
    reuseExistingServer: false,
  },
});
