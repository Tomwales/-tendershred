/**
 * Driver selection. One store instance per process.
 *
 * DATABASE_URL set  → PostgreSQL driver.
 * DATABASE_URL unset → embedded JSON-file driver.
 */

import { JsonStore } from "./json";
import { PgStore } from "./pg";
import type { DriverName, Store } from "./types";

let instance: Store | null = null;

export function getStore(): Store {
  if (instance) return instance;
  instance = process.env.DATABASE_URL ? new PgStore() : new JsonStore();
  return instance;
}

export function storeDriver(): DriverName {
  return getStore().driver;
}

/** Test helper: drop the cached instance so a new environment is picked up. */
export function resetStore(): void {
  instance = null;
}

export { JsonStore, PgStore };
export type * from "./types";
