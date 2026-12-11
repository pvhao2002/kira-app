export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<import('./room').TripRoom>;
}

export type WorkerEnv = { Bindings: Env };
