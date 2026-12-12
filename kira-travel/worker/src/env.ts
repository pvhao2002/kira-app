export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<import('./room').TripRoom>;
}

export type WorkerEnv = { Bindings: Env };
