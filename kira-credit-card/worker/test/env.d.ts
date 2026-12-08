import type { D1Migration } from 'cloudflare:test';

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      ASSETS: Fetcher;
      ACCESS_TEAM_DOMAIN: string;
      ACCESS_AUD: string;
      DEV_BYPASS_ACCESS?: string;
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
