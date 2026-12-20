import {defineConfig, devices} from '@playwright/test';

/**
 * E2E against the real dev stack: compose DB (seeded with e2e/seed.sql), the API on SL_API_INTERNAL_URL
 * (default :8092), and this app's production build. ac14 starts a second instance pointed at a dead API port.
 * Edge ships with Windows, so no browser download is needed; set PW_CHANNEL to change it.
 */
const channel = process.env.PW_CHANNEL ?? 'msedge';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {channel, trace: 'retain-on-failure'},
  projects: [
    {name: 'live', testIgnore: /ac14/, use: {...devices['Desktop Edge'], channel, baseURL: 'http://localhost:3100'}},
    {name: 'api-down', testMatch: /ac14/, use: {...devices['Desktop Edge'], channel, baseURL: 'http://localhost:3101'}}
  ],
  webServer: [
    {command: 'npx next start -p 3100', port: 3100, reuseExistingServer: true, timeout: 60_000},
    {command: 'npx next start -p 3101', port: 3101, reuseExistingServer: false, timeout: 60_000,
      env: {SL_API_INTERNAL_URL: 'http://127.0.0.1:9'}}
  ]
});
