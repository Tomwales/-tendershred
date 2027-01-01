/**
 * First-party analytics: allowlist validation, retention purge, the owner
 * dashboard gate, funnel and plan-mix maths, and the guarantee that no stored
 * record carries a forbidden field.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JsonStore } from "~/lib/store/json";
import type { AnalyticsEvent } from "~/lib/store/types";
import { buildDashboard, DAY_MS, ownerGate, OWNER_LOCKED_NOTE } from "./dashboard";
import {
  ALLOWED_PROP_KEYS,
  EVENT_NAMES,
  MAX_BODY_BYTES,
  readAnonId,
  validateAnalyticsPayload,
} from "./events";
import type { EventName } from "./events";
import { recordEvent, resetPurgeGuard, RETENTION_DAYS } from "./server";

const tempDirs: string[] = [];

afterEach(async () => {
  resetPurgeGuard();
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<{ store: JsonStore; file: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-analytics-"));
  tempDirs.push(dir);
  const file = path.join(dir, "store.json");
  const store = new JsonStore(file);
  await store.init();
  return { store, file };
}

const VALID_PROPS: Record<EventName, Record<string, string>> = {
  demo_shred: { input: "pdf" },
  source_open: {},
  review_action: { action: "accept" },
  export: { format: "xlsx" },
  signup: { plan: "free" },
  checkout_started: { plan: "single" },
  payment_completed: { kind: "credit" },
  second_tender: {},
  plan_changed: { to: "solo" },
  subscription_canceled: {},
  utm: { source: "newsletter", medium: "email", campaign: "launch" },
};

describe("analytics allowlist", () => {
  test("every allowlisted event validates with its own props", () => {
    for (const name of EVENT_NAMES) {
      const result = validateAnalyticsPayload({ name, props: VALID_PROPS[name] });
      expect(result.ok).toBe(true);
    }
  });

  test("unknown event names are rejected", () => {
    for (const name of ["page_view", "click", "", "DEMO_SHRED", "__proto__"]) {
      const result = validateAnalyticsPayload({ name, props: {} });
      expect(result.ok).toBe(false);
    }
    expect(validateAnalyticsPayload(null).ok).toBe(false);
    expect(validateAnalyticsPayload("demo_shred").ok).toBe(false);
    expect(validateAnalyticsPayload([]).ok).toBe(false);
  });

  test("unknown prop keys and bad values are rejected", () => {
    expect(validateAnalyticsPayload({ name: "demo_shred", props: { input: "text", extra: "x" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "demo_shred", props: { input: "exe" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "demo_shred", props: { input: "text" } }).ok).toBe(true);
    expect(validateAnalyticsPayload({ name: "demo_shred", props: {} }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "export", props: { format: "pdf" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "export", props: { format: "md" } }).ok).toBe(true);
    expect(validateAnalyticsPayload({ name: "review_action", props: { action: "delete" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "signup", props: { plan: "team" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "plan_changed", props: { to: "single" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "source_open", props: { input: "text" } }).ok).toBe(false);
    expect(validateAnalyticsPayload({ name: "source_open", props: {} }).ok).toBe(true);
  });

  test("utm accepts only the three short tokens, never a URL or free text", () => {
    expect(validateAnalyticsPayload({ name: "utm", props: { source: "newsletter" } }).ok).toBe(true);
    expect(
      validateAnalyticsPayload({
        name: "utm",
        props: { source: "newsletter", medium: "email", campaign: "launch_2027" },
      }).ok,
    ).toBe(true);
    expect(validateAnalyticsPayload({ name: "utm", props: {} }).ok).toBe(false);
    expect(
      validateAnalyticsPayload({ name: "utm", props: { source: "https://example.com/?a=1" } }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsPayload({ name: "utm", props: { source: "a b c" } }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsPayload({ name: "utm", props: { source: "x".repeat(65) } }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsPayload({ name: "utm", props: { source: "ok", url: "https://x.example" } }).ok,
    ).toBe(false);
  });

  test("oversize props and forbidden fields are rejected", () => {
    expect(validateAnalyticsPayload({ name: "signup", props: { plan: "x".repeat(65) } }).ok).toBe(false);
    // A forbidden field anywhere, top-level or in props, fails the payload.
    expect(
      validateAnalyticsPayload({ name: "signup", props: { plan: "free" }, userId: "u-1" }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsPayload({ name: "signup", props: { plan: "free" }, email: "a@b.co" }).ok,
    ).toBe(false);
    for (const key of ["text", "quote", "fileName", "email", "evidence", "hash", "card", "ip"]) {
      expect(validateAnalyticsPayload({ name: "signup", props: { plan: "free", [key]: "x" } }).ok).toBe(
        false,
      );
    }
    // A body with a long free-text value is over the 1 KB cap too.
    const oversize = JSON.stringify({ name: "utm", props: { source: "x".repeat(1200) } });
    expect(new TextEncoder().encode(oversize).length).toBeGreaterThan(MAX_BODY_BYTES);
    expect(MAX_BODY_BYTES).toBe(1024);
  });

  test("anon ids are short tokens or dropped", () => {
    expect(readAnonId("3f6c1a2e-8b4d-4c5e-9f10-123456789abc")).toBe(
      "3f6c1a2e-8b4d-4c5e-9f10-123456789abc",
    );
    expect(readAnonId("has space")).toBeNull();
    expect(readAnonId("x".repeat(65))).toBeNull();
    expect(readAnonId(42)).toBeNull();
    expect(readAnonId(undefined)).toBeNull();
  });
});

describe("analytics recording and retention", () => {
  test("events are recorded through the store with their allowlisted props", async () => {
    const { store } = await freshStore();
    expect(
      await recordEvent(store, { name: "demo_shred", props: { input: "pdf" }, anonId: "anon-1" }),
    ).toBe(true);
    expect(await recordEvent(store, { name: "source_open", anonId: "anon-1" })).toBe(true);
    // An off-schema event is refused and never written.
    expect(
      await recordEvent(store, {
        name: "demo_shred",
        props: { input: "text", text: "the whole tender" } as Record<string, string>,
      }),
    ).toBe(false);

    const events = await store.analytics.listSince(new Date(0));
    expect(events.map((e) => e.name)).toEqual(["demo_shred", "source_open"]);
    expect(events[0].props).toEqual({ input: "pdf" });
    expect(events[0].anonId).toBe("anon-1");
    expect(events[1].props).toBeNull();
    expect(events.map((e) => e.id)).toEqual(["1", "2"]);
  });

  test("purgeOlderThan deletes only events past the retention window", async () => {
    const { store } = await freshStore();
    const old = new Date(Date.now() - (RETENTION_DAYS + 1) * DAY_MS).toISOString();
    const recent = new Date(Date.now() - 10 * DAY_MS).toISOString();
    await store.analytics.record({ name: "demo_shred", props: { input: "text" }, createdAt: old });
    await store.analytics.record({ name: "demo_shred", props: { input: "text" }, createdAt: recent });

    expect(await store.analytics.purgeOlderThan(RETENTION_DAYS)).toBe(1);
    const left = await store.analytics.listSince(new Date(0));
    expect(left).toHaveLength(1);
    expect(left[0].createdAt).toBe(recent);
    expect(RETENTION_DAYS).toBe(90);
  });

  test("writing an event purges expired ones at most once an hour", async () => {
    const { store } = await freshStore();
    const old = new Date(Date.now() - (RETENTION_DAYS + 5) * DAY_MS).toISOString();
    await store.analytics.record({ name: "source_open", createdAt: old });
    await store.analytics.record({ name: "source_open", createdAt: old });

    resetPurgeGuard();
    await recordEvent(store, { name: "demo_shred", props: { input: "text" } });
    expect(await store.analytics.listSince(new Date(0))).toHaveLength(1);

    // Inside the same hour the guard holds: a backdated row is not swept yet.
    await store.analytics.record({ name: "source_open", createdAt: old });
    await recordEvent(store, { name: "demo_shred", props: { input: "text" } });
    expect(await store.analytics.listSince(new Date(0))).toHaveLength(3);
  });
});

describe("owner dashboard gate", () => {
  test("the owner is allowed, case-insensitively and trimmed", () => {
    expect(ownerGate({ email: "Owner@Example.com " }, " owner@example.com ")).toBe("ok");
    expect(ownerGate({ email: "owner@example.com" }, "OWNER@EXAMPLE.COM")).toBe("ok");
  });

  test("another signed-in account is refused", () => {
    expect(ownerGate({ email: "someone@example.com" }, "owner@example.com")).toBe("forbidden");
  });

  test("not signed in goes to the login page", () => {
    expect(ownerGate(null, "owner@example.com")).toBe("unauthenticated");
    expect(ownerGate(undefined, undefined)).toBe("unauthenticated");
  });

  test("an unset OWNER_EMAIL locks the dashboard and names the variable only", () => {
    expect(ownerGate({ email: "owner@example.com" }, undefined)).toBe("locked");
    expect(ownerGate({ email: "owner@example.com" }, "   ")).toBe("locked");
    expect(OWNER_LOCKED_NOTE).toContain("OWNER_EMAIL");
    expect(OWNER_LOCKED_NOTE).toContain("Settings → Secrets");
    expect(OWNER_LOCKED_NOTE).not.toContain("=");
  });
});

describe("dashboard maths", () => {
  const NOW = new Date("2026-12-31T12:00:00.000Z");

  function at(daysAgo: number, hours = 0): string {
    return new Date(NOW.getTime() - daysAgo * DAY_MS - hours * 60 * 60 * 1000).toISOString();
  }

  function event(
    id: number,
    name: string,
    createdAt: string,
    props: Record<string, string> | null = null,
  ): AnalyticsEvent {
    return { id: String(id), name, createdAt, anonId: "anon-1", userId: null, props };
  }

  test("7, 30 and 90 day totals count only events inside each window", () => {
    const events: AnalyticsEvent[] = [
      event(1, "demo_shred", at(0), { input: "text" }),
      event(2, "demo_shred", at(0, 1), { input: "pdf" }),
      event(3, "demo_shred", at(10), { input: "text" }),
      event(4, "demo_shred", at(60), { input: "text" }),
      event(5, "demo_shred", at(100), { input: "text" }),
      event(6, "signup", at(5), { plan: "free" }),
      event(7, "signup", at(40), { plan: "solo" }),
      event(8, "checkout_started", at(2), { plan: "single" }),
      event(9, "payment_completed", at(1), { kind: "credit" }),
      event(10, "payment_completed", at(50), { kind: "credit" }),
    ];
    const dashboard = buildDashboard(events, [], NOW);

    expect(dashboard.totals.last7.demo_shred).toBe(2);
    expect(dashboard.totals.last30.demo_shred).toBe(3);
    expect(dashboard.totals.last90.demo_shred).toBe(4);
    expect(dashboard.totals.last7.signup).toBe(1);
    expect(dashboard.totals.last30.signup).toBe(1);
    expect(dashboard.totals.last90.signup).toBe(2);
    expect(dashboard.totals.last30.payment_completed).toBe(1);
    expect(dashboard.totals.last90.payment_completed).toBe(2);
    // The 100-day-old event is outside every window.
    expect(dashboard.totals.last90.demo_shred).toBe(4);
  });

  test("the funnel runs demo_shred to signup to checkout_started to payment_completed over 30 days", () => {
    const events: AnalyticsEvent[] = [
      event(1, "demo_shred", at(0), { input: "text" }),
      event(2, "demo_shred", at(1), { input: "text" }),
      event(3, "demo_shred", at(2), { input: "text" }),
      event(4, "demo_shred", at(45), { input: "text" }),
      event(5, "signup", at(3), { plan: "free" }),
      event(6, "checkout_started", at(4), { plan: "single" }),
      event(7, "checkout_started", at(5), { plan: "solo" }),
      event(8, "payment_completed", at(6), { kind: "credit" }),
    ];
    const { funnel } = buildDashboard(events, [], NOW);

    expect(funnel.windowDays).toBe(30);
    expect(funnel.steps.map((s) => s.event)).toEqual([
      "demo_shred",
      "signup",
      "checkout_started",
      "payment_completed",
    ]);
    expect(funnel.steps.map((s) => s.count)).toEqual([3, 1, 2, 1]);
    expect(funnel.steps[0].fromPrevious).toBeNull();
    expect(funnel.steps[1].fromPrevious).toBeCloseTo(1 / 3, 10);
    expect(funnel.steps[2].fromPrevious).toBeCloseTo(2 / 1, 10);
    expect(funnel.steps[3].fromPrevious).toBeCloseTo(1 / 2, 10);
  });

  test("plan mix counts every account once from billing and credits bought", () => {
    const accounts = [
      { billing: null, creditsGranted: 0 }, // free
      { billing: { plan: "solo", active: true }, creditsGranted: 0 }, // solo
      { billing: { plan: "bid_pro", active: true }, creditsGranted: 1 }, // bid_pro
      { billing: null, creditsGranted: 2 }, // single (credits bought)
      { billing: { plan: "solo", active: false }, creditsGranted: 0 }, // back to free
      { billing: { plan: "single", active: false }, creditsGranted: 1 }, // single
    ];
    const { planMix } = buildDashboard([], accounts, NOW);
    expect(planMix).toEqual({ free: 2, single: 2, solo: 1, bid_pro: 1 });
  });

  test("the daily table has 30 UTC days ending today and UTM sources are ranked", () => {
    const events: AnalyticsEvent[] = [
      event(1, "demo_shred", at(0), { input: "text" }),
      event(2, "demo_shred", at(0, 2), { input: "pdf" }),
      event(3, "utm", at(0), { source: "newsletter" }),
      event(4, "utm", at(1), { source: "newsletter" }),
      event(5, "utm", at(2), { source: "linkedin" }),
      event(6, "utm", at(95), { source: "stale" }),
    ];
    const dashboard = buildDashboard(events, [], NOW);

    expect(dashboard.daily).toHaveLength(30);
    expect(dashboard.daily[0].date).toBe("2026-12-02");
    expect(dashboard.daily[29].date).toBe("2026-12-31");
    expect(dashboard.daily[29].total).toBe(3);
    expect(dashboard.utmSources).toEqual([
      { source: "newsletter", count: 2 },
      { source: "linkedin", count: 1 },
    ]);
  });
});

describe("no analytics record contains a forbidden field", () => {
  const FORBIDDEN_KEYS = [
    "text",
    "sourceText",
    "quote",
    "quotes",
    "fileName",
    "filename",
    "evidence",
    "hash",
    "email",
    "card",
    "ip",
    "ipAddress",
    "document",
    "conversation",
    "password",
  ];

  test("stored events carry only id, name, createdAt, anonId, userId and allowlisted props", async () => {
    const { store, file } = await freshStore();
    for (const name of EVENT_NAMES) {
      expect(
        await recordEvent(store, {
          name,
          props: VALID_PROPS[name],
          anonId: "3f6c1a2e-8b4d-4c5e-9f10-123456789abc",
          userId: "user-1",
        }),
      ).toBe(true);
    }

    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw) as { events: Array<Record<string, unknown>> };
    expect(parsed.events).toHaveLength(EVENT_NAMES.length);
    for (const record of parsed.events) {
      for (const key of Object.keys(record)) {
        expect(["id", "name", "createdAt", "anonId", "userId", "props"]).toContain(key);
      }
      const props = (record.props ?? {}) as Record<string, unknown>;
      for (const key of Object.keys(props)) {
        expect(ALLOWED_PROP_KEYS).toContain(key);
        expect(FORBIDDEN_KEYS).not.toContain(key);
        expect(typeof props[key]).toBe("string");
        expect(String(props[key]).length).toBeLessThanOrEqual(64);
      }
    }
    // Nothing tender-like, email-like or card-like anywhere in the store file.
    expect(raw).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(raw).not.toContain("must hold");
    expect(raw).not.toContain("tender.pdf");
  });

  test("a payload carrying any forbidden field is refused before it reaches the store", async () => {
    const { store } = await freshStore();
    for (const key of FORBIDDEN_KEYS) {
      const refused = await recordEvent(store, {
        name: "signup",
        props: { plan: "free", [key]: "value" } as Record<string, string>,
      });
      expect(refused).toBe(false);
    }
    expect(await store.analytics.listSince(new Date(0))).toEqual([]);
  });
});
