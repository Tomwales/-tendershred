/**
 * Browser-side analytics helper.
 *
 * `track(name, props)` fires a keepalive POST at /api/analytics and forgets
 * about it: the response is ignored and every error is swallowed, so analytics
 * can never break a user action. It is a no-op during SSR.
 *
 * No advertising cookies: one first-party random id in local storage, and the
 * landing URL's utm_source / utm_medium / utm_campaign tokens, which are sent
 * once as a `utm` event ahead of the browser's first event and then removed.
 * Nothing here reads document text or filenames.
 */

import {
  MAX_ANON_ID_LENGTH,
  MAX_BODY_BYTES,
  MAX_PROP_LENGTH,
  validateAnalyticsPayload,
} from "./events";
import type { EventName, EventProps } from "./events";

const ANON_KEY = "tendershred_anon_id";
const UTM_KEY = "tendershred_utm";
const UTM_SENT_KEY = "tendershred_utm_sent";

const ANON_RE = /^[A-Za-z0-9_-]+$/;
const TOKEN_RE = /^[A-Za-z0-9._~-]+$/;

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

/**
 * Capture UTM tokens from the landing URL on the first visit. Runs when the
 * module loads in the browser (the landing page imports it), before any
 * navigation drops the query string.
 */
function captureUtm(): void {
  if (!hasWindow()) return;
  try {
    const storage = window.localStorage;
    if (storage.getItem(UTM_SENT_KEY) === "1") return;
    if (storage.getItem(UTM_KEY)) return;
    const params = new URLSearchParams(window.location.search);
    const picked: Record<string, string> = {};
    for (const key of ["source", "medium", "campaign"] as const) {
      const raw = params.get(`utm_${key}`);
      if (!raw) continue;
      const value = raw.trim().slice(0, MAX_PROP_LENGTH);
      if (value.length > 0 && TOKEN_RE.test(value)) picked[key] = value;
    }
    if (Object.keys(picked).length > 0) storage.setItem(UTM_KEY, JSON.stringify(picked));
  } catch {
    // Storage unavailable (private mode, blocked): analytics quietly stays off.
  }
}

captureUtm();

function anonId(): string | null {
  try {
    const storage = window.localStorage;
    const existing = storage.getItem(ANON_KEY);
    if (
      existing &&
      existing.length <= MAX_ANON_ID_LENGTH &&
      ANON_RE.test(existing)
    ) {
      return existing;
    }
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    storage.setItem(ANON_KEY, created);
    return created;
  } catch {
    return null;
  }
}

function send(payload: {
  name: EventName;
  anonId: string | null;
  props: EventProps;
}): void {
  try {
    const body = JSON.stringify(payload);
    if (body.length > MAX_BODY_BYTES) return;
    void fetch("/api/analytics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Fire and forget.
  }
}

/** Send the captured UTM tokens once, ahead of the browser's first event. */
function flushUtm(id: string | null): void {
  try {
    const storage = window.localStorage;
    const pending = storage.getItem(UTM_KEY);
    if (!pending) return;
    storage.removeItem(UTM_KEY);
    storage.setItem(UTM_SENT_KEY, "1");
    const check = validateAnalyticsPayload({ name: "utm", props: JSON.parse(pending) });
    if (check.ok) send({ name: "utm", anonId: id, props: check.event.props });
  } catch {
    // A malformed stored value is simply dropped.
  }
}

/**
 * Record one anonymous usage event. Fire and forget; never throws; no-op on
 * the server.
 */
export function track(name: EventName, props: EventProps = {}): void {
  if (!hasWindow()) return;
  const check = validateAnalyticsPayload({ name, props });
  if (!check.ok) return;
  const id = anonId();
  if (name !== "utm") flushUtm(id);
  send({ name: check.event.name, anonId: id, props: check.event.props });
}
