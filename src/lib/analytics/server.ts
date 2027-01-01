/**
 * Server-side event recording.
 *
 * The route handler and the webhook/save paths call `recordEvent`. It validates
 * against the same allowlist the browser route uses, then writes through the
 * store. Retention: events older than 90 days are purged on write, at most once
 * an hour per process (a cheap in-process guard), and `purgeOlderThan` is on
 * the store for the tests and for a manual sweep.
 *
 * Recording must never break the action that triggered it: a failure here is
 * logged and swallowed.
 */

import type { Store } from "~/lib/store/types";
import { readAnonId, validateAnalyticsPayload } from "./events";
import type { EventName, EventProps } from "./events";

/** Events are deleted after this many days. */
export const RETENTION_DAYS = 90;

/** The in-process purge guard: one purge per hour at most. */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000;

let lastPurgeAt = 0;

/** Test helper: forget when the last purge ran. */
export function resetPurgeGuard(): void {
  lastPurgeAt = 0;
}

export interface RecordEventInput {
  name: EventName;
  props?: EventProps;
  /** First-party browser id, when the event came from a browser. */
  anonId?: string | null;
  /** The signed-in account, resolved server-side from the session. */
  userId?: string | null;
}

/** Purge expired events if the hourly guard allows it. */
export async function maybePurge(store: Store): Promise<void> {
  const now = Date.now();
  if (now - lastPurgeAt < PURGE_INTERVAL_MS) return;
  lastPurgeAt = now;
  try {
    await store.analytics.purgeOlderThan(RETENTION_DAYS);
  } catch (error) {
    console.warn(
      `[analytics] retention purge failed: ${error instanceof Error ? error.message : "unknown"}`,
    );
  }
}

/**
 * Record one event. Returns true when a row was written, false when the input
 * was refused or the write failed (never throws).
 */
export async function recordEvent(store: Store, input: RecordEventInput): Promise<boolean> {
  try {
    const check = validateAnalyticsPayload({ name: input.name, props: input.props ?? {} });
    if (!check.ok) {
      console.warn(`[analytics] event refused: ${check.error}`);
      return false;
    }
    await maybePurge(store);
    const props = Object.keys(check.event.props).length > 0 ? check.event.props : null;
    await store.analytics.record({
      name: check.event.name,
      props,
      anonId: readAnonId(input.anonId),
      userId: input.userId ?? null,
    });
    return true;
  } catch (error) {
    console.warn(
      `[analytics] event not recorded: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return false;
  }
}
