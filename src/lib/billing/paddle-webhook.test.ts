/**
 * The Paddle webhook route, driven end to end: a real signed POST to the route
 * handler, applied to a throwaway JSON store.
 *
 * The case that matters is a repeat delivery of one payment. A replay is
 * delivered under a fresh notification id, so anything keyed on the
 * notification id grants twice for one transaction, which is what happened
 * live on txn_01m9v8zgq0cwah2xh3x537w1nv.
 */

import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Route } from "~/routes/api/webhooks/paddle";
import { getStore, resetStore } from "~/lib/store";
import { signPaddlePayload } from "./webhook";

const SECRET = "pdl_ntfset_test_secret";
const CREDIT_PRICE = "pri_01m9kg1at8jwg05x4pg4976sv1";
const TRANSACTION = "txn_01m9v8zgq0cwah2xh3x537w1nv";

const ENV_KEYS = [
  "DATABASE_URL",
  "BIDPILOT_DATA_DIR",
  "PADDLE_CLIENT_TOKEN",
  "PADDLE_PRICE_ID",
  "PADDLE_WEBHOOK_SECRET",
  "PADDLE_CREDIT_PRICE_ID",
  "PADDLE_SOLO_PRICE_ID",
  "PADDLE_API_KEY",
  "PADDLE_ENV",
] as const;

const saved: Record<string, string | undefined> = {};
let dir: string;

beforeAll(() => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  // Force the embedded store into a temp dir: the test must never touch the
  // real database.
  delete process.env.DATABASE_URL;
  process.env.PADDLE_CLIENT_TOKEN = "test_client_token";
  process.env.PADDLE_PRICE_ID = "pri_test_monthly";
  process.env.PADDLE_WEBHOOK_SECRET = SECRET;
  process.env.PADDLE_CREDIT_PRICE_ID = CREDIT_PRICE;
  delete process.env.PADDLE_SOLO_PRICE_ID;
  delete process.env.PADDLE_API_KEY;
  process.env.PADDLE_ENV = "sandbox";
});

afterAll(() => {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetStore();
});

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "paddle-webhook-"));
  process.env.BIDPILOT_DATA_DIR = dir;
  resetStore();
});

afterEach(async () => {
  resetStore();
  await rm(dir, { recursive: true, force: true });
});

function post(rawBody: string): Promise<Response> {
  const handler = (Route.options as unknown as {
    server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
  }).server.handlers.POST;
  return handler({
    request: new Request("http://localhost/api/webhooks/paddle", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "paddle-signature": signPaddlePayload(rawBody, SECRET),
      },
      body: rawBody,
    }),
  });
}

/** A transaction.completed notification for the $49 Single Tender Pack. */
function payload(userId: string, notificationId: string, eventId = "evt_01m9v8zgq0"): string {
  return JSON.stringify({
    event_id: eventId,
    notification_id: notificationId,
    event_type: "transaction.completed",
    occurred_at: "2026-12-14T22:10:26.000Z",
    data: {
      id: TRANSACTION,
      status: "completed",
      customer_id: "ctm_01m9v8zgq0",
      custom_data: { userId },
      items: [{ quantity: 1, price: { id: CREDIT_PRICE } }],
    },
  });
}

async function grantsOnDisk(): Promise<{ transactionId: string; quantity: number }[]> {
  const raw = await readFile(path.join(dir, "bidpilot.json"), "utf8");
  return JSON.parse(raw).creditGrants ?? [];
}

test("the same signed payload delivered twice grants exactly one credit", async () => {
  const store = getStore();
  const user = await store.users.create({
    email: "repeat-delivery@example.com",
    passwordHash: "scrypt-test",
  });

  const body = payload(user.id, "ntf_01m9v90ezwnpr5nmd3f1bh7293");

  const first = (await (await post(body)).json()) as { credits?: number; handled?: string };
  const second = (await (await post(body)).json()) as { credits?: number; handled?: string };

  expect(first.handled).toBe("transaction.completed");
  expect(first.credits).toBe(1);
  // The repeat is acknowledged but adds nothing.
  expect(second.credits).toBe(1);

  expect(await store.credits.balance(user.id)).toBe(1);
  const grants = await grantsOnDisk();
  expect(grants).toHaveLength(1);
  expect(grants[0].transactionId).toBe(TRANSACTION);
  expect(grants[0].quantity).toBe(1);
});

test("nothing is ever keyed on the notification id", async () => {
  // The shape that used to double-grant: a delivery whose only per-delivery id
  // is the notification id. Keying on it made each replay a new "payment", so
  // the grant is refused rather than guessed, a paid transaction always
  // carries data.id, and this one cannot be keyed safely.
  const store = getStore();
  const user = await store.users.create({
    email: "no-transaction-id@example.com",
    passwordHash: "scrypt-test",
  });

  const body = (notificationId: string) =>
    JSON.stringify({
      notification_id: notificationId,
      event_type: "transaction.completed",
      data: {
        status: "completed",
        custom_data: { userId: user.id },
        items: [{ quantity: 1, price: { id: CREDIT_PRICE } }],
      },
    });

  await post(body("ntf_01m9v90ezwnpr5nmd3f1bh7293"));
  await post(body("ntf_01m9v9z0r3ab1c2d3e4f5g6h7j"));

  expect(await store.credits.balance(user.id)).toBe(0);
  expect(await grantsOnDisk()).toHaveLength(0);
});

/** A subscription notification, signed like Paddle signs it. */
function subscriptionPayload(
  eventType: string,
  status: string,
  eventId: string,
  userId: string,
): string {
  return JSON.stringify({
    event_id: eventId,
    notification_id: `ntf_${eventId}`,
    event_type: eventType,
    data: {
      id: "sub_01m9v8zgq0",
      status,
      customer_id: "ctm_01m9v8zgq0",
      custom_data: { userId },
      items: [{ quantity: 1, price: { id: "pri_test_monthly" } }],
      current_billing_period: { ends_at: "2027-01-14T00:00:00Z" },
    },
  });
}

test("a failed renewal turns the plan off, and a later activation turns it back on", async () => {
  const store = getStore();
  const user = await store.users.create({
    email: "past-due@example.com",
    passwordHash: "scrypt-test",
  });

  const activated = (await (
    await post(subscriptionPayload("subscription.activated", "active", "evt_activated", user.id))
  ).json()) as { handled?: string };
  expect(activated.handled).toBe("subscription.activated");
  expect((await store.billing.find(user.id))?.active).toBe(true);

  const pastDue = (await (
    await post(subscriptionPayload("subscription.past_due", "past_due", "evt_past_due", user.id))
  ).json()) as { handled?: string };
  expect(pastDue.handled).toBe("subscription.past_due");
  const afterFailure = await store.billing.find(user.id);
  expect(afterFailure?.status).toBe("past_due");
  expect(afterFailure?.active).toBe(false);
  expect(afterFailure?.subscriptionId).toBe("sub_01m9v8zgq0");

  await post(subscriptionPayload("subscription.updated", "active", "evt_updated", user.id));
  const recovered = await store.billing.find(user.id);
  expect(recovered?.status).toBe("active");
  expect(recovered?.active).toBe(true);
});

test("a replay under a fresh notification id still grants only once", async () => {
  const store = getStore();
  const user = await store.users.create({
    email: "replayed@example.com",
    passwordHash: "scrypt-test",
  });

  const original = payload(user.id, "ntf_01m9v90ezwnpr5nmd3f1bh7293");
  const replay = payload(user.id, "ntf_01m9v9z0r3ab1c2d3e4f5g6h7j");

  const first = (await (await post(original)).json()) as { credits?: number };
  const second = (await (await post(replay)).json()) as { credits?: number };

  expect(first.credits).toBe(1);
  expect(second.credits).toBe(1);
  expect(await store.credits.balance(user.id)).toBe(1);
  expect(await grantsOnDisk()).toHaveLength(1);
});
