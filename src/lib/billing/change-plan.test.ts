/**
 * Plan changes behind PADDLE_API_KEY, and plan intent carried through the URL.
 *
 * The refusal paths must never touch the network: no API key, no subscription
 * id, or an account that is not on a subscription plan. A plan intent in the
 * URL never unlocks a plan.
 */

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SECRET = "test-session-secret-0123456789";
const ENV_KEYS = [
  "DATABASE_URL",
  "BIDPILOT_DATA_DIR",
  "BIDPILOT_SESSION_SECRET",
  "PADDLE_CLIENT_TOKEN",
  "PADDLE_PRICE_ID",
  "PADDLE_WEBHOOK_SECRET",
  "PADDLE_SOLO_PRICE_ID",
  "PADDLE_ENV",
  "PADDLE_API_KEY",
] as const;
const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) savedEnv[key] = process.env[key];

const dataDir = await mkdtemp(path.join(tmpdir(), "tendershred-change-plan-"));
process.env.BIDPILOT_DATA_DIR = dataDir;
process.env.BIDPILOT_SESSION_SECRET = SECRET;
delete process.env.DATABASE_URL;
process.env.PADDLE_CLIENT_TOKEN = "test_client_token";
process.env.PADDLE_PRICE_ID = "pri_499";
process.env.PADDLE_WEBHOOK_SECRET = "pdl_ntfset_test_secret";
process.env.PADDLE_SOLO_PRICE_ID = "pri_199";
process.env.PADDLE_ENV = "sandbox";
delete process.env.PADDLE_API_KEY;

/* ── mocks ──────────────────────────────────────────────────────────────── */

const jar = new Map<string, string>();

mock.module("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => jar.get(name),
  setCookie: (name: string, value: string) => {
    jar.set(name, value);
  },
  deleteCookie: (name: string) => {
    jar.delete(name);
  },
  getRequestHeader: () => undefined,
}));

interface FakeServerFn {
  _validator: (input: unknown) => unknown;
  _handler: (ctx: { data: unknown }) => Promise<unknown>;
  validator(fn: (input: unknown) => unknown): FakeServerFn;
  handler(fn: (ctx: { data: unknown }) => Promise<unknown>): FakeServerFn;
}

mock.module("@tanstack/react-start", () => ({
  createServerFn: (): FakeServerFn => {
    const api = {
      _validator: (input: unknown) => input,
      _handler: async () => undefined,
      validator(fn: (input: unknown) => unknown) {
        api._validator = fn;
        return api;
      },
      handler(fn: (ctx: { data: unknown }) => Promise<unknown>) {
        api._handler = fn;
        return api;
      },
    } as unknown as FakeServerFn;
    return api;
  },
}));

const { getStore, resetStore } = await import("~/lib/store");
const { startSession } = await import("~/lib/auth/session");
const { signUp } = await import("~/lib/auth/actions");
const { changePlan, getBillingStatus } = await import("~/lib/billing/actions");
const { paddleApiBase, readPaddleApiKey } = await import("~/lib/billing/config");
const { buildChangePlanRequest, changeDirection, readChangePlanTarget } = await import(
  "./change-plan"
);
const { readPlanIntent } = await import("~/lib/plans/intent");
const { resolvePlan } = await import("~/lib/plans");

async function call(fn: unknown, input: unknown): Promise<any> {
  const api = fn as FakeServerFn;
  return api._handler({ data: api._validator(input) });
}

const realFetch = globalThis.fetch;
let fetchCalls: { url: string; init: RequestInit }[] = [];

function stubFetch(status = 200): void {
  fetchCalls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({ url: String(input), init: init ?? {} });
    return new Response(JSON.stringify({ data: { id: "sub_01" } }), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

let userId = "";

async function makeUser(): Promise<string> {
  const user = await getStore().users.create({
    email: `change-plan-${crypto.randomUUID()}@example.com`,
    passwordHash: "x",
  });
  return user.id;
}

async function subscribe(accountId: string, plan: "solo" | "bid_pro") {
  return getStore().billing.upsert(accountId, {
    plan,
    status: "active",
    active: true,
    subscriptionId: `sub_${crypto.randomUUID()}`,
    customerId: "ctm_01",
    priceId: plan === "solo" ? "pri_199" : "pri_499",
  });
}

beforeEach(async () => {
  jar.clear();
  resetStore();
  delete process.env.PADDLE_API_KEY;
  stubFetch();
  userId = await makeUser();
  await startSession(userId);
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  resetStore();
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await rm(dataDir, { recursive: true, force: true });
});

/* ── request shape ──────────────────────────────────────────────────────── */

describe("the Paddle change plan request", () => {
  test("Solo to Bid Pro is an upgrade billed prorated immediately", () => {
    expect(changeDirection("solo", "bid_pro")).toBe("upgrade");
    const request = buildChangePlanRequest(
      "https://api.paddle.com",
      "sub_01",
      "pri_499",
      "upgrade",
    );
    expect(request.url).toBe("https://api.paddle.com/subscriptions/sub_01");
    expect(request.method).toBe("PATCH");
    expect(request.body).toEqual({
      items: [{ price_id: "pri_499", quantity: 1 }],
      proration_billing_mode: "prorated_immediately",
    });
  });

  test("Bid Pro to Solo is a downgrade billed at the next billing period", () => {
    expect(changeDirection("bid_pro", "solo")).toBe("downgrade");
    const request = buildChangePlanRequest(
      "https://api.paddle.com",
      "sub_02",
      "pri_199",
      "downgrade",
    );
    expect(request.body).toEqual({
      items: [{ price_id: "pri_199", quantity: 1 }],
      proration_billing_mode: "prorated_next_billing_period",
    });
  });

  test("there is no direction for Free, Single or the current plan", () => {
    expect(changeDirection("free", "solo")).toBeNull();
    expect(changeDirection("single", "bid_pro")).toBeNull();
    expect(changeDirection("solo", "solo")).toBeNull();
    expect(changeDirection("bid_pro", "bid_pro")).toBeNull();
    expect(readChangePlanTarget("solo")).toBe("solo");
    expect(readChangePlanTarget("bid_pro")).toBe("bid_pro");
    expect(readChangePlanTarget("free")).toBeNull();
    expect(readChangePlanTarget("enterprise")).toBeNull();
  });

  test("the API key is optional and picks the API host from its prefix", () => {
    expect(readPaddleApiKey({})).toBeNull();
    expect(readPaddleApiKey({ PADDLE_API_KEY: "  " })).toBeNull();
    expect(readPaddleApiKey({ PADDLE_API_KEY: " pdl_live_abc " })).toBe("pdl_live_abc");
    expect(paddleApiBase("pdl_live_abc")).toBe("https://api.paddle.com");
    expect(paddleApiBase("pdl_sdbx_abc")).toBe("https://sandbox-api.paddle.com");
  });
});

/* ── the server action ──────────────────────────────────────────────────── */

describe("changePlan refuses without an API key or a subscription", () => {
  test("no PADDLE_API_KEY: refused, no network call, plan untouched", async () => {
    await subscribe(userId, "solo");
    const result = await call(changePlan, { plan: "bid_pro" });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("not switched on yet");
    expect(fetchCalls).toHaveLength(0);
    expect((await getStore().billing.find(userId))?.plan).toBe("solo");

    const status = await call(getBillingStatus, {});
    expect(status.canChangePlan).toBe(false);
  });

  test("an API key but no subscription id: refused, no network call", async () => {
    process.env.PADDLE_API_KEY = "pdl_live_test_key";
    const result = await call(changePlan, { plan: "bid_pro" });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("no subscription to change");
    expect(fetchCalls).toHaveLength(0);
  });

  test("a Free or Single account cannot change plan from the dashboard", async () => {
    process.env.PADDLE_API_KEY = "pdl_live_test_key";
    const result = await call(changePlan, { plan: "bid_pro" });
    expect(result.ok).toBe(false);
    expect(fetchCalls).toHaveLength(0);
    expect(resolvePlan(await getStore().billing.find(userId), 0)).toBe("free");
  });

  test("an unknown target plan is refused before anything else", async () => {
    process.env.PADDLE_API_KEY = "pdl_live_test_key";
    const result = await call(changePlan, { plan: "enterprise" });
    expect(result.ok).toBe(false);
    expect(fetchCalls).toHaveLength(0);
  });

  test("with the key set, the request goes to Paddle and the stored plan is not written", async () => {
    process.env.PADDLE_API_KEY = "pdl_live_test_key";
    await subscribe(userId, "solo");

    const result = await call(changePlan, { plan: "bid_pro" });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Upgrade to Bid Pro Workspace requested");
    expect(fetchCalls).toHaveLength(1);
    const sent = fetchCalls[0];
    expect(sent.url).toBe(`https://api.paddle.com/subscriptions/${(await getStore().billing.find(userId))?.subscriptionId}`);
    expect(sent.init.method).toBe("PATCH");
    expect(JSON.parse(String(sent.init.body))).toEqual({
      items: [{ price_id: "pri_499", quantity: 1 }],
      proration_billing_mode: "prorated_immediately",
    });

    // The plan shown comes from the billing record the webhook writes, never
    // from this request: the record still says Solo until Paddle confirms.
    const stored = await getStore().billing.find(userId);
    expect(stored?.plan).toBe("solo");
    expect((await call(getBillingStatus, {})).planId).toBe("solo");
  });

  test("Paddle refusing the change leaves the account as it was", async () => {
    process.env.PADDLE_API_KEY = "pdl_live_test_key";
    stubFetch(400);
    await subscribe(userId, "bid_pro");
    const result = await call(changePlan, { plan: "solo" });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Nothing was changed");
    expect((await getStore().billing.find(userId))?.plan).toBe("bid_pro");
  });

  test("a signed-out caller is refused before any key check", async () => {
    jar.clear();
    await expect(call(changePlan, { plan: "bid_pro" })).rejects.toThrow("UNAUTHENTICATED");
    expect(fetchCalls).toHaveLength(0);
  });
});

/* ── plan intent through signup ─────────────────────────────────────────── */

describe("plan intent through the URL", () => {
  test("only the three paid plan ids are accepted", () => {
    expect(readPlanIntent("single")).toBe("single");
    expect(readPlanIntent("solo")).toBe("solo");
    expect(readPlanIntent("bid_pro")).toBe("bid_pro");
    expect(readPlanIntent("free")).toBeNull();
    expect(readPlanIntent("enterprise")).toBeNull();
    expect(readPlanIntent(["solo"])).toBeNull();
    expect(readPlanIntent(undefined)).toBeNull();
  });

  test("a plan intent never unlocks a plan on a new account", async () => {
    jar.clear();
    const email = `intent-${crypto.randomUUID()}@example.com`;
    const signedUp = await call(signUp, {
      email,
      password: "eight-characters",
      plan: "bid_pro",
      paid: true,
    });
    expect(signedUp.ok).toBe(true);
    expect(resolvePlan(await getStore().billing.find(signedUp.user.id), 0)).toBe("free");
    const status = await call(getBillingStatus, {});
    expect(status.planId).toBe("free");
    expect(status.active).toBe(false);
    expect(status.activeLimit).toBe(0);
  });
});
