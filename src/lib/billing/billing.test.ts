import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  paddleJsEnvironment,
  readPaddleConfig,
  resolvePaddleEnvironment,
} from "./config";
import {
  ACTIVE_STATUSES,
  HANDLED_EVENTS,
  SIGNATURE_TOLERANCE_SECONDS,
  mapPaddleEvent,
  signPaddlePayload,
  verifyPaddleSignature,
} from "./webhook";
import { JsonStore } from "~/lib/store/json";

const SECRET = "pdl_ntfset_test_secret";
const CREDIT_PRICE = "pri_credit_49";
const BODY = JSON.stringify({ event_id: "evt_1", event_type: "subscription.created" });

describe("readPaddleConfig", () => {
  test("is off with nothing set, and names what is missing", () => {
    const result = readPaddleConfig({});
    expect(result.config).toBeNull();
    expect(result.missing).toEqual([
      "PADDLE_CLIENT_TOKEN",
      "PADDLE_PRICE_ID",
      "PADDLE_WEBHOOK_SECRET",
    ]);
  });

  test("is off when a single value is missing", () => {
    const result = readPaddleConfig({
      PADDLE_CLIENT_TOKEN: "live_abc",
      PADDLE_PRICE_ID: "pri_123",
    });
    expect(result.config).toBeNull();
    expect(result.missing).toEqual(["PADDLE_WEBHOOK_SECRET"]);
  });

  test("reads the full set, trimming whitespace", () => {
    const result = readPaddleConfig({
      PADDLE_CLIENT_TOKEN: " live_abc ",
      PADDLE_PRICE_ID: "pri_01m91fb6zmm5gr6s26tkj208t8",
      PADDLE_WEBHOOK_SECRET: SECRET,
      PADDLE_ENV: "live",
    });
    expect(result.config).toEqual({
      clientToken: "live_abc",
      priceId: "pri_01m91fb6zmm5gr6s26tkj208t8",
      webhookSecret: SECRET,
      env: "live",
    });
    expect(paddleJsEnvironment("live")).toBe("production");
    expect(paddleJsEnvironment("sandbox")).toBe("sandbox");
  });

  test("resolves PADDLE_ENV, falling back to the token prefix", () => {
    expect(resolvePaddleEnvironment("sandbox", "live_abc")).toBe("sandbox");
    expect(resolvePaddleEnvironment("live", "test_abc")).toBe("live");
    expect(resolvePaddleEnvironment("", "live_abc")).toBe("live");
    expect(resolvePaddleEnvironment("", "test_abc")).toBe("sandbox");
    expect(resolvePaddleEnvironment("nonsense", "live_abc")).toBe("live");
  });
});

describe("verifyPaddleSignature", () => {
  const now = 1_760_000_000_000;
  const ts = Math.floor(now / 1000);

  test("accepts a correctly signed body", () => {
    const header = signPaddlePayload(BODY, SECRET, ts);
    expect(verifyPaddleSignature(BODY, header, SECRET, now)).toEqual({ ok: true });
  });

  test("rejects a body that was altered after signing", () => {
    const header = signPaddlePayload(BODY, SECRET, ts);
    const tampered = BODY.replace("evt_1", "evt_2");
    const result = verifyPaddleSignature(tampered, header, SECRET, now);
    expect(result.ok).toBe(false);
  });

  test("rejects the wrong secret", () => {
    const header = signPaddlePayload(BODY, "some_other_secret", ts);
    expect(verifyPaddleSignature(BODY, header, SECRET, now).ok).toBe(false);
  });

  test("rejects a stale timestamp", () => {
    const stale = ts - SIGNATURE_TOLERANCE_SECONDS - 10;
    const header = signPaddlePayload(BODY, SECRET, stale);
    expect(verifyPaddleSignature(BODY, header, SECRET, now).ok).toBe(false);
  });

  test("rejects a missing or malformed header, and an unset secret", () => {
    expect(verifyPaddleSignature(BODY, null, SECRET, now).ok).toBe(false);
    expect(verifyPaddleSignature(BODY, "garbage", SECRET, now).ok).toBe(false);
    expect(verifyPaddleSignature(BODY, "ts=abc;h1=deadbeef", SECRET, now).ok).toBe(false);
    expect(verifyPaddleSignature(BODY, signPaddlePayload(BODY, "", ts), "", now).ok).toBe(false);
  });
});

function subscriptionEvent(type: string, status: string, extra: Record<string, unknown> = {}) {
  return {
    event_id: `evt_${type}`,
    event_type: type,
    data: {
      id: "sub_01",
      status,
      customer_id: "ctm_01",
      items: [{ price: { id: "pri_01" } }],
      current_billing_period: { ends_at: "2027-01-04T00:00:00Z" },
      custom_data: { userId: "user_42" },
      ...extra,
    },
  };
}

describe("mapPaddleEvent", () => {
  test("handles the subscribed event types, including a failed renewal", () => {
    expect([...HANDLED_EVENTS]).toEqual([
      "subscription.created",
      "subscription.activated",
      "subscription.updated",
      "subscription.canceled",
      "subscription.past_due",
      "transaction.completed",
    ]);
  });

  test("subscription.past_due maps to a non-active past_due plan", () => {
    const mapped = mapPaddleEvent(subscriptionEvent("subscription.past_due", "past_due"));
    expect(mapped).not.toBeNull();
    expect(mapped?.record.status).toBe("past_due");
    expect(mapped?.record.active).toBe(false);
    expect(mapped?.record.subscriptionId).toBe("sub_01");
    // Even when Paddle's payload still says active, the event itself means past_due.
    const forced = mapPaddleEvent(subscriptionEvent("subscription.past_due", "active"));
    expect(forced?.record.status).toBe("past_due");
    expect(forced?.record.active).toBe(false);
  });

  test("subscription.created marks the Team plan active and keeps the account", () => {
    const mapped = mapPaddleEvent(subscriptionEvent("subscription.created", "active"));
    expect(mapped).not.toBeNull();
    expect(mapped?.record).toEqual({
      userId: "user_42",
      subscriptionId: "sub_01",
      customerId: "ctm_01",
      priceId: "pri_01",
      status: "active",
      active: true,
      currentPeriodEnd: "2027-01-04T00:00:00Z",
    });
  });

  test("trialing counts as active, past_due does not", () => {
    expect(mapPaddleEvent(subscriptionEvent("subscription.activated", "trialing"))?.record.active).toBe(
      true,
    );
    expect(mapPaddleEvent(subscriptionEvent("subscription.updated", "past_due"))?.record.active).toBe(
      false,
    );
    expect(ACTIVE_STATUSES.has("past_due")).toBe(false);
  });

  test("subscription.canceled turns the plan off even when Paddle still says active", () => {
    const mapped = mapPaddleEvent(subscriptionEvent("subscription.canceled", "active"));
    expect(mapped?.record.status).toBe("canceled");
    expect(mapped?.record.active).toBe(false);
  });

  test("transaction.completed activates the plan and carries the subscription id", () => {
    const mapped = mapPaddleEvent({
      event_id: "evt_txn",
      event_type: "transaction.completed",
      data: {
        id: "txn_01",
        status: "completed",
        subscription_id: "sub_01",
        customer_id: "ctm_01",
        items: [{ price: { id: "pri_01" } }],
        custom_data: { userId: "user_42" },
      },
    });
    expect(mapped?.record.active).toBe(true);
    expect(mapped?.record.status).toBe("active");
    expect(mapped?.record.subscriptionId).toBe("sub_01");
  });

  test("ignores event types it does not handle and non-completed transactions", () => {
    expect(mapPaddleEvent({ event_id: "e", event_type: "customer.created", data: {} })).toBeNull();
    expect(
      mapPaddleEvent({
        event_id: "e2",
        event_type: "transaction.completed",
        data: { id: "txn", status: "billed" },
      }),
    ).toBeNull();
    expect(mapPaddleEvent(null)).toBeNull();
  });

  test("a one-time transaction buys credits, never a plan", () => {
    const mapped = mapPaddleEvent(
      {
        event_id: "evt_credit",
        event_type: "transaction.completed",
        data: {
          id: "txn_credit",
          status: "completed",
          customer_id: "ctm_01",
          items: [{ quantity: 1, price: { id: CREDIT_PRICE } }],
          custom_data: { userId: "user_42" },
        },
      },
      { creditPriceId: CREDIT_PRICE },
    );
    expect(mapped?.kind).toBe("credit");
    expect(mapped?.transactionId).toBe("txn_credit");
    expect(mapped?.quantity).toBe(1);
    expect(mapped?.record.active).toBe(false);
    expect(mapped?.record.userId).toBe("user_42");
  });

  test("grants the line-item quantity the buyer paid for", () => {
    const mapped = mapPaddleEvent(
      {
        event_id: "evt_credit_3",
        event_type: "transaction.completed",
        data: {
          id: "txn_credit_3",
          status: "completed",
          items: [{ quantity: 3, price: { id: CREDIT_PRICE } }],
          custom_data: { userId: "user_42" },
        },
      },
      { creditPriceId: CREDIT_PRICE },
    );
    expect(mapped?.quantity).toBe(3);
  });

  test("still grants when the configured credit price is unknown", () => {
    const mapped = mapPaddleEvent(
      {
        event_id: "evt_credit_x",
        event_type: "transaction.completed",
        data: {
          id: "txn_credit_x",
          status: "completed",
          items: [{ quantity: 1, price: { id: "pri_some_other" } }],
          custom_data: { userId: "user_42" },
        },
      },
      { creditPriceId: null },
    );
    expect(mapped?.kind).toBe("credit");
    expect(mapped?.quantity).toBe(1);
  });

  test("a subscription payment is a plan, even on the credit price id", () => {
    const mapped = mapPaddleEvent(
      {
        event_id: "evt_sub_txn",
        event_type: "transaction.completed",
        data: {
          id: "txn_sub",
          status: "completed",
          subscription_id: "sub_01",
          items: [{ quantity: 1, price: { id: "pri_monthly" } }],
          custom_data: { userId: "user_42" },
        },
      },
      { creditPriceId: CREDIT_PRICE },
    );
    expect(mapped?.kind).toBe("plan");
    expect(mapped?.record.active).toBe(true);
    expect(mapped?.quantity).toBe(0);
  });
});

describe("store billing state", () => {
  let dir: string | null = null;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  test("records a plan, finds it by subscription, and ignores a replayed event", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "bidpilot-billing-"));
    const store = new JsonStore(path.join(dir, "store.json"));

    expect(await store.billing.find("user_1")).toBeNull();

    const created = await store.billing.upsert("user_1", {
      plan: "bid_pro",
      status: "active",
      active: true,
      subscriptionId: "sub_01",
      customerId: "ctm_01",
      priceId: "pri_01",
      currentPeriodEnd: "2027-01-04T00:00:00Z",
    });
    expect(created.active).toBe(true);

    const bySubscription = await store.billing.findBySubscription("sub_01");
    expect(bySubscription?.userId).toBe("user_1");

    // An update without the optional fields keeps what was stored.
    const updated = await store.billing.upsert("user_1", {
      plan: "bid_pro",
      status: "canceled",
      active: false,
    });
    expect(updated.active).toBe(false);
    expect(updated.subscriptionId).toBe("sub_01");
    expect(updated.currentPeriodEnd).toBe("2027-01-04T00:00:00Z");

    expect(await store.billing.claimEvent("evt_1")).toBe(true);
    expect(await store.billing.claimEvent("evt_1")).toBe(false);
    expect(await store.billing.claimEvent("evt_2")).toBe(true);
  });
});

describe("credit ledger", () => {
  let dir: string | null = null;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  async function freshStore(): Promise<JsonStore> {
    dir = await mkdtemp(path.join(tmpdir(), "tendershred-credits-"));
    const store = new JsonStore(path.join(dir, "store.json"));
    await store.init();
    return store;
  }

  test("an account starts at zero", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "a@example.com", passwordHash: "x" });
    expect(await store.credits.balance(user.id)).toBe(0);
    expect(await store.credits.balance("no-such-account")).toBe(0);
  });

  test("a paid transaction grants its quantity, once per transaction id", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "b@example.com", passwordHash: "x" });

    const first = await store.credits.grant(user.id, {
      transactionId: "txn_01",
      quantity: 1,
      priceId: CREDIT_PRICE,
    });
    expect(first).toEqual({ granted: true, quantity: 1, balance: 1 });

    // Paddle retries the same payment: no second credit.
    const replay = await store.credits.grant(user.id, {
      transactionId: "txn_01",
      quantity: 1,
      priceId: CREDIT_PRICE,
    });
    expect(replay).toEqual({ granted: false, quantity: 0, balance: 1 });
    expect(await store.credits.balance(user.id)).toBe(1);

    // A second payment does add one.
    await store.credits.grant(user.id, {
      transactionId: "txn_02",
      quantity: 2,
      priceId: CREDIT_PRICE,
    });
    expect(await store.credits.balance(user.id)).toBe(3);
  });

  test("spending takes one per shred and refuses at zero", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "c@example.com", passwordHash: "x" });

    expect(await store.credits.spend(user.id)).toEqual({ ok: false, balance: 0 });

    await store.credits.grant(user.id, {
      transactionId: "txn_03",
      quantity: 1,
      priceId: CREDIT_PRICE,
    });
    expect(await store.credits.spend(user.id)).toEqual({ ok: true, balance: 0 });
    // Spent, not expired: the second save is refused rather than going negative.
    expect(await store.credits.spend(user.id)).toEqual({ ok: false, balance: 0 });
    expect(await store.credits.balance(user.id)).toBe(0);
  });

  test("the balance survives a restart of the store", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "d@example.com", passwordHash: "x" });
    await store.credits.grant(user.id, {
      transactionId: "txn_04",
      quantity: 1,
      priceId: CREDIT_PRICE,
    });

    const reopened = new JsonStore(path.join(dir as string, "store.json"));
    expect(await reopened.credits.balance(user.id)).toBe(1);
  });
});
