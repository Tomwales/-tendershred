/**
 * Paddle webhook handling: signature verification and event → plan mapping.
 *
 * Paddle Billing signs every delivery with
 *   Paddle-Signature: ts=<unix seconds>;h1=<hex hmac>
 * where the HMAC-SHA256 is taken over the exact bytes `${ts}:${rawBody}` with the
 * notification destination's secret. Nothing here touches the network or the
 * store, so it is all directly testable.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

/** Paddle recommends rejecting anything older than a few minutes. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export const HANDLED_EVENTS = [
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.canceled",
  "subscription.past_due",
  "transaction.completed",
] as const;

export type HandledEvent = (typeof HANDLED_EVENTS)[number];

export type SignatureCheck = { ok: true } | { ok: false; reason: string };

function splitSignatureHeader(header: string): { ts: string | null; h1: string[] } {
  let ts: string | null = null;
  const h1: string[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "ts") ts = value;
    else if (key === "h1") h1.push(value);
  }
  return { ts, h1 };
}

/**
 * Verify a `Paddle-Signature` header against the raw request body.
 * Fails closed: no secret, no header, a stale timestamp or a bad digest all
 * return `ok: false`.
 */
export function verifyPaddleSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  nowMs: number = Date.now(),
): SignatureCheck {
  if (!secret) return { ok: false, reason: "PADDLE_WEBHOOK_SECRET is not set" };
  if (!header) return { ok: false, reason: "Paddle-Signature header is missing" };

  const { ts, h1 } = splitSignatureHeader(header);
  if (!ts) return { ok: false, reason: "Paddle-Signature header has no ts" };
  if (h1.length === 0) return { ok: false, reason: "Paddle-Signature header has no h1" };

  const timestamp = Number(ts);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return { ok: false, reason: "Paddle-Signature ts is not a unix timestamp" };
  }
  const skewSeconds = Math.abs(nowMs / 1000 - timestamp);
  if (skewSeconds > SIGNATURE_TOLERANCE_SECONDS) {
    return { ok: false, reason: "Paddle-Signature timestamp is outside the tolerance window" };
  }

  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  for (const candidate of h1) {
    const given = Buffer.from(candidate, "hex");
    if (given.length === expected.length && timingSafeEqual(given, expected)) return { ok: true };
  }
  return { ok: false, reason: "Paddle-Signature digest does not match the body" };
}

/** Build the header Paddle would send. Used by the tests. */
export function signPaddlePayload(
  rawBody: string,
  secret: string,
  tsSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const digest = createHmac("sha256", secret).update(`${tsSeconds}:${rawBody}`).digest("hex");
  return `ts=${tsSeconds};h1=${digest}`;
}

/** Statuses that mean the account is paying for (or trialling) a subscription plan. */
export const ACTIVE_STATUSES = new Set(["active", "trialing"]);

export interface BillingEventRecord {
  /** Account id from the checkout's custom data, when Paddle echoed it back. */
  userId: string | null;
  subscriptionId: string | null;
  customerId: string | null;
  priceId: string | null;
  /** Paddle's own status word, or "active" for a completed transaction. */
  status: string;
  active: boolean;
  currentPeriodEnd: string | null;
}

export interface MappedEvent {
  eventId: string;
  eventType: string;
  /**
   * What the event buys: `plan` is a subscription payment, `credit` is the
   * one-time Single Tender Pack.
   */
  kind: "plan" | "credit";
  /** Paddle transaction id, the idempotency key for a credit grant. */
  transactionId: string | null;
  /** Credits to grant (the line-item quantity); 0 for a plan event. */
  quantity: number;
  record: BillingEventRecord;
}

type Json = Record<string, unknown>;

function asObject(value: unknown): Json {
  return typeof value === "object" && value !== null ? (value as Json) : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function firstPriceId(data: Json): string | null {
  const items = Array.isArray(data.items) ? data.items : [];
  for (const item of items) {
    const price = asObject(asObject(item).price);
    const id = asString(price.id);
    if (id) return id;
  }
  return null;
}

function periodEnd(data: Json): string | null {
  const period = asObject(data.current_billing_period);
  return asString(period.ends_at);
}

/**
 * How many credits a one-time payment bought: the quantity of the line items on
 * the credit price, falling back to every line item when the configured price id
 * is unknown to us, a completed payment must never grant nothing.
 */
export function creditQuantity(data: Json, creditPriceId: string | null): number {
  const items = Array.isArray(data.items) ? data.items : [];
  let matching = 0;
  let total = 0;
  for (const item of items) {
    const entry = asObject(item);
    const raw = Number(entry.quantity);
    const quantity = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
    total += quantity;
    if (creditPriceId !== null && asString(asObject(entry.price).id) === creditPriceId) {
      matching += quantity;
    }
  }
  if (matching > 0) return matching;
  return total > 0 ? total : 1;
}

export interface MapOptions {
  /** The one-time $49 price, from PADDLE_CREDIT_PRICE_ID. */
  creditPriceId?: string | null;
}

/**
 * Turn a Paddle event into the state we store. Returns null for event types we
 * do not act on, so the route can acknowledge and move on.
 */
export function mapPaddleEvent(payload: unknown, options: MapOptions = {}): MappedEvent | null {
  const root = asObject(payload);
  const eventType = asString(root.event_type);
  if (!eventType) return null;
  if (!(HANDLED_EVENTS as readonly string[]).includes(eventType)) return null;

  const data = asObject(root.data);
  const customData = asObject(data.custom_data);
  const userId = asString(customData.userId) ?? asString(customData.user_id);

  const eventId =
    asString(root.event_id) ?? asString(root.notification_id) ?? `${eventType}:${asString(data.id) ?? "unknown"}`;

  if (eventType.startsWith("subscription.")) {
    const subscriptionId = asString(data.id);
    if (!subscriptionId) return null;
    const rawStatus = asString(data.status) ?? "unknown";
    const canceled = eventType === "subscription.canceled";
    // A failed renewal is a non-active status: plan limits apply until a later
    // subscription.updated / subscription.activated shows the plan active again.
    const pastDue = eventType === "subscription.past_due";
    const status = canceled ? "canceled" : pastDue ? "past_due" : rawStatus;
    return {
      eventId,
      eventType,
      kind: "plan",
      transactionId: null,
      quantity: 0,
      record: {
        userId,
        subscriptionId,
        customerId: asString(data.customer_id),
        priceId: firstPriceId(data),
        status,
        active: !canceled && ACTIVE_STATUSES.has(status),
        currentPeriodEnd: periodEnd(data),
      },
    };
  }

  // transaction.completed, a paid checkout. It carries the subscription id for
  // recurring items and the custom data from the checkout, which is how a first
  // payment gets tied to an account before any subscription event arrives.
  if (asString(data.status) && asString(data.status) !== "completed") return null;

  const subscriptionId = asString(data.subscription_id);
  const priceId = firstPriceId(data);
  const creditPriceId = options.creditPriceId ?? null;
  // The idempotency key for a credit grant: Paddle's transaction id. The event
  // id is a stable last resort; the notification id never is, because a replay
  // is delivered under a new one, keying on it granted a second credit for one
  // payment.
  const transactionId = asString(data.id) ?? asString(root.event_id);

  // A completed payment with no subscription is a one-time purchase, and the
  // only one on sale is the Single Tender Pack, so it becomes credits rather
  // than a plan. A configured credit price is honoured either way.
  if (subscriptionId === null || (creditPriceId !== null && priceId === creditPriceId)) {
    return {
      eventId,
      eventType,
      kind: "credit",
      transactionId,
      quantity: creditQuantity(data, creditPriceId),
      record: {
        userId,
        subscriptionId: null,
        customerId: asString(data.customer_id),
        priceId,
        status: "completed",
        active: false,
        currentPeriodEnd: null,
      },
    };
  }

  return {
    eventId,
    eventType,
    kind: "plan",
    transactionId,
    quantity: 0,
    record: {
      userId,
      subscriptionId,
      customerId: asString(data.customer_id),
      priceId,
      status: "active",
      active: true,
      currentPeriodEnd: periodEnd(data),
    },
  };
}
