export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  DEV_BYPASS_ACCESS?: string;
  LEGACY_OWNER_EMAIL?: string;
}

export type WorkerEnv = { Bindings: Env; Variables: { ownerId: string } };
