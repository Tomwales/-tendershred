/**
 * Plans: the one module that defines Free, Single, Solo and Bid Pro, and the
 * server-side enforcement of what each one allows.
 *
 * Covers the pure plan rules, the JSON store's archiving and credit-grant
 * totals, and the real server functions in `~/lib/projects` and
 * `~/lib/summary/server` against a temp-dir JSON store. The TanStack wrapper and
 * the cookie helpers are mocked, exactly as in the auth and evidence tests;
 * nothing here touches the network or Postgres.
 */

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SECRET = "test-session-secret-0123456789";
const originalDataDir = process.env.BIDPILOT_DATA_DIR;
const originalDbUrl = process.env.DATABASE_URL;
const dataDir = await mkdtemp(path.join(tmpdir(), "tendershred-plans-"));
process.env.BIDPILOT_DATA_DIR = dataDir;
process.env.BIDPILOT_SESSION_SECRET = SECRET;
// Force the embedded store: these tests must never reach a real database.
delete process.env.DATABASE_URL;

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

const { JsonStore } = await import("~/lib/store/json");
const { getStore, resetStore } = await import("~/lib/store");
const { startSession } = await import("~/lib/auth/session");
const { parseTender } = await import("~/lib/parser");
const { diffMatrices } = await import("~/lib/amendments/diff");
const {
  EXPORT_LOCKED_MESSAGE,
  PLANS,
  activeLimitMessage,
  activeTenderLimit,
  canUseFullExports,
  normaliseStoredPlan,
  planForSubscription,
  resolvePlan,
} = await import("./index");
const {
  archiveProject,
  createProject,
  deleteProject,
  reopenProject,
  saveTenderToProject,
} = await import("~/lib/projects");
const { getProjectDocx, getProjectOutline, getProjectSummary, getProjectXlsx } = await import(
  "~/lib/summary/server"
);

async function call(fn: unknown, input: unknown): Promise<any> {
  const api = fn as FakeServerFn;
  return api._handler({ data: api._validator(input) });
}

const TENDER = [
  "1. Requirements",
  "The supplier must provide a project plan within 10 working days.",
  "The bidder shall hold employers liability insurance of at least 5 million pounds.",
  "The supplier must submit three references from comparable contracts.",
].join("\n");

const AMENDED_TENDER = [
  "1. Requirements",
  "The supplier must provide a project plan within 15 working days.",
  "The bidder shall hold employers liability insurance of at least 10 million pounds.",
  "The supplier must submit three references from comparable contracts.",
].join("\n");

let userId = "";

async function makeUser(): Promise<string> {
  const user = await getStore().users.create({
    email: `plans-${crypto.randomUUID()}@example.com`,
    passwordHash: "x",
  });
  return user.id;
}

async function buyCredit(accountId: string, transactionId = `txn_${crypto.randomUUID()}`) {
  return getStore().credits.grant(accountId, { transactionId, quantity: 1, priceId: "pri_49" });
}

async function subscribe(accountId: string, plan: "solo" | "bid_pro" = "bid_pro") {
  return getStore().billing.upsert(accountId, {
    plan,
    status: "active",
    active: true,
    subscriptionId: `sub_${crypto.randomUUID()}`,
  });
}

beforeEach(async () => {
  jar.clear();
  resetStore();
  userId = await makeUser();
  await startSession(userId);
});

afterAll(async () => {
  resetStore();
  process.env.BIDPILOT_DATA_DIR = originalDataDir;
  if (originalDbUrl) process.env.DATABASE_URL = originalDbUrl;
  delete process.env.BIDPILOT_SESSION_SECRET;
  await rm(dataDir, { recursive: true, force: true });
});

/* ── the plan table ─────────────────────────────────────────────────────── */

describe("the central plan definitions", () => {
  test("Free, Single, Solo and Bid Pro carry the agreed prices and limits", () => {
    expect(PLANS.free.priceUsd).toBe(0);
    expect(PLANS.free.activeTenders).toBe(0);
    expect(PLANS.free.fullExports).toBe(false);

    expect(PLANS.single.priceUsd).toBe(49);
    expect(PLANS.single.billing).toBe("once");
    expect(PLANS.single.activeTenders).toBe(1);
    expect(PLANS.single.fullExports).toBe(true);

    expect(PLANS.solo.priceUsd).toBe(199);
    expect(PLANS.solo.billing).toBe("month");
    expect(PLANS.solo.activeTenders).toBe(5);
    expect(PLANS.solo.fullExports).toBe(true);

    expect(PLANS.bid_pro.priceUsd).toBe(499);
    expect(PLANS.bid_pro.billing).toBe("month");
    expect(PLANS.bid_pro.activeTenders).toBe(15);
    expect(PLANS.bid_pro.fullExports).toBe(true);
  });

  test("AI question counts are deferred: no plan states a number yet", () => {
    expect(PLANS.free.aiQuestionsPerMonth).toBeNull();
    expect(PLANS.single.aiQuestionsPerMonth).toBeNull();
    expect(PLANS.solo.aiQuestionsPerMonth).toBeNull();
    expect(PLANS.bid_pro.aiQuestionsPerMonth).toBeNull();
  });
});

describe("stored plan values", () => {
  test("a legacy team row reads back as Bid Pro", () => {
    expect(normaliseStoredPlan("team")).toBe("bid_pro");
  });

  test("the new values pass through and anything unknown is none", () => {
    expect(normaliseStoredPlan("single")).toBe("single");
    expect(normaliseStoredPlan("solo")).toBe("solo");
    expect(normaliseStoredPlan("bid_pro")).toBe("bid_pro");
    expect(normaliseStoredPlan("none")).toBe("none");
    expect(normaliseStoredPlan("")).toBe("none");
    expect(normaliseStoredPlan(null)).toBe("none");
    expect(normaliseStoredPlan("enterprise")).toBe("none");
  });

  test("a subscription payment buys Bid Pro, or Solo when its price id is set", () => {
    expect(planForSubscription("pri_499", {})).toBe("bid_pro");
    expect(planForSubscription(null, {})).toBe("bid_pro");
    expect(planForSubscription("pri_199", { PADDLE_SOLO_PRICE_ID: "pri_199" })).toBe("solo");
    expect(planForSubscription("pri_499", { PADDLE_SOLO_PRICE_ID: "pri_199" })).toBe("bid_pro");
  });
});

describe("which plan an account is on", () => {
  test("an active subscription decides, including a legacy team row", () => {
    expect(resolvePlan({ plan: "bid_pro", active: true }, 0)).toBe("bid_pro");
    expect(resolvePlan({ plan: "solo", active: true }, 0)).toBe("solo");
    expect(resolvePlan({ plan: "team", active: true }, 0)).toBe("bid_pro");
  });

  test("a Single Tender Pack is recognised from credits bought, spent or not", () => {
    expect(resolvePlan(null, 1)).toBe("single");
    expect(resolvePlan({ plan: "none", active: false }, 1)).toBe("single");
    // A cancelled subscription with a credit bought falls back to Single.
    expect(resolvePlan({ plan: "bid_pro", active: false }, 1)).toBe("single");
  });

  test("no subscription and no credit is Free", () => {
    expect(resolvePlan(null, 0)).toBe("free");
    expect(resolvePlan({ plan: "bid_pro", active: false }, 0)).toBe("free");
    expect(resolvePlan({ plan: "none", active: true }, 0)).toBe("free");
  });
});

describe("active tender limits and exports", () => {
  test("limits match the plan table, and Single is one tender per credit", () => {
    expect(activeTenderLimit("free")).toBe(0);
    expect(activeTenderLimit("single", 1)).toBe(1);
    expect(activeTenderLimit("single", 2)).toBe(2);
    expect(activeTenderLimit("solo")).toBe(5);
    expect(activeTenderLimit("bid_pro")).toBe(15);
  });

  test("full exports are paid; Free keeps the sample", () => {
    expect(canUseFullExports("free")).toBe(false);
    expect(canUseFullExports("single")).toBe(true);
    expect(canUseFullExports("solo")).toBe(true);
    expect(canUseFullExports("bid_pro")).toBe(true);
  });

  test("the limit message names the plan and points at archiving", () => {
    expect(activeLimitMessage("solo", 5)).toContain("5 active tenders");
    expect(activeLimitMessage("single", 1)).toContain("1 active tender.");
    expect(activeLimitMessage("free", 0)).toContain("Free account");
    expect(EXPORT_LOCKED_MESSAGE).toContain("sample export");
  });
});

/* ── the store ──────────────────────────────────────────────────────────── */

describe("archiving in the store", () => {
  test("an archived project stops counting as active and reopening brings it back", async () => {
    const store = await freshJsonStore();
    const user = await store.users.create({ email: "arch@example.com", passwordHash: "x" });
    const a = await store.projects.create(user.id, { name: "A" });
    const b = await store.projects.create(user.id, { name: "B" });
    expect(a.archivedAt).toBeNull();
    expect(await store.projects.countActive(user.id)).toBe(2);

    const archived = await store.projects.archive(a.id, user.id);
    expect(archived?.archivedAt).toBeTruthy();
    expect(await store.projects.countActive(user.id)).toBe(1);
    // It is still listed, just archived.
    expect((await store.projects.listByUser(user.id)).map((p) => p.id).sort()).toEqual(
      [a.id, b.id].sort(),
    );

    // Archiving again is a no-op; reopening an active project is too.
    expect(await store.projects.archive(a.id, user.id)).toBeNull();
    expect(await store.projects.reopen(b.id, user.id)).toBeNull();

    const reopened = await store.projects.reopen(a.id, user.id);
    expect(reopened?.archivedAt).toBeNull();
    expect(await store.projects.countActive(user.id)).toBe(2);

    // Deleting an active project frees its slot as well.
    expect(await store.projects.remove(b.id, user.id)).toBe(true);
    expect(await store.projects.countActive(user.id)).toBe(1);
  });

  test("another account cannot archive or reopen a project", async () => {
    const store = await freshJsonStore();
    const alice = await store.users.create({ email: "alice@example.com", passwordHash: "x" });
    const bob = await store.users.create({ email: "bob@example.com", passwordHash: "x" });
    const project = await store.projects.create(alice.id, { name: "A" });
    expect(await store.projects.archive(project.id, bob.id)).toBeNull();
    await store.projects.archive(project.id, alice.id);
    expect(await store.projects.reopen(project.id, bob.id)).toBeNull();
  });
});

describe("credits bought in the store", () => {
  test("totalGranted keeps counting after the credit is spent, and a replay adds nothing", async () => {
    const store = await freshJsonStore();
    const user = await store.users.create({ email: "credits@example.com", passwordHash: "x" });
    expect(await store.credits.totalGranted(user.id)).toBe(0);

    await store.credits.grant(user.id, { transactionId: "txn_1", quantity: 1, priceId: "pri_49" });
    expect(await store.credits.totalGranted(user.id)).toBe(1);
    expect(await store.credits.balance(user.id)).toBe(1);

    // A replayed delivery of the same transaction grants nothing.
    const replay = await store.credits.grant(user.id, {
      transactionId: "txn_1",
      quantity: 1,
      priceId: "pri_49",
    });
    expect(replay.granted).toBe(false);
    expect(await store.credits.totalGranted(user.id)).toBe(1);

    await store.credits.spend(user.id, 1);
    expect(await store.credits.balance(user.id)).toBe(0);
    expect(await store.credits.totalGranted(user.id)).toBe(1);

    await store.credits.grant(user.id, { transactionId: "txn_2", quantity: 2, priceId: "pri_49" });
    expect(await store.credits.totalGranted(user.id)).toBe(3);
  });
});

describe("legacy live rows keep working", () => {
  test("a JSON store file with a team billing row reads back as Bid Pro and active", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tendershred-legacy-"));
    try {
      const file = path.join(dir, "store.json");
      await writeFile(
        file,
        JSON.stringify({
          version: 1,
          users: [{ id: "u1", email: "old@example.com", passwordHash: "x", createdAt: "2026-12-01T00:00:00.000Z" }],
          billing: [
            {
              userId: "u1",
              plan: "team",
              status: "active",
              active: true,
              subscriptionId: "sub_old",
              customerId: null,
              priceId: "pri_499",
              currentPeriodEnd: "2027-01-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ],
          projects: [
            {
              id: "p1",
              userId: "u1",
              name: "Old project",
              sourceText: "",
              parserVersion: 1,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ],
        }),
        "utf8",
      );
      const store = new JsonStore(file);
      await store.init();

      const billing = await store.billing.find("u1");
      expect(billing?.plan).toBe("bid_pro");
      expect(billing?.active).toBe(true);
      expect(resolvePlan(billing, 0)).toBe("bid_pro");

      // A project saved before archiving existed is active and holds a slot.
      const project = await store.projects.find("p1", "u1");
      expect(project?.archivedAt).toBeNull();
      expect(await store.projects.countActive("u1")).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

/* ── active tender limits, enforced on the server ───────────────────────── */

describe("active tender limits on project server functions", () => {
  test("a Free account cannot save a project, and is told why", async () => {
    const created = await call(createProject, { name: "First" });
    expect(created.ok).toBe(false);
    expect(created.error).toContain("Free account");
    expect(await getStore().projects.countActive(userId)).toBe(0);

    const saved = await call(saveTenderToProject, { name: "First", text: TENDER });
    expect(saved.ok).toBe(false);
    expect(saved.error).toContain("Free account");
    expect(await getStore().projects.countActive(userId)).toBe(0);
  });

  test("Single ($49 once) is one active tender, one credit buys one shred", async () => {
    await buyCredit(userId);

    const first = await call(createProject, { name: "First" });
    expect(first.ok).toBe(true);

    // The single slot is taken: a second project is refused.
    const second = await call(createProject, { name: "Second" });
    expect(second.ok).toBe(false);
    expect(second.error).toContain("1 active tender.");

    const saved = await call(saveTenderToProject, { projectId: first.project.id, text: TENDER });
    expect(saved.ok).toBe(true);
    expect(await getStore().credits.balance(userId)).toBe(0);

    // Saving the same tender again is a rerun: no credit, no new slot.
    const rerun = await call(saveTenderToProject, { projectId: first.project.id, text: TENDER });
    expect(rerun.ok).toBe(true);
    expect(await getStore().credits.balance(userId)).toBe(0);

    // The amendment checker compares matrices in the browser and costs nothing.
    const before = parseTender(TENDER).requirements;
    const after = parseTender(AMENDED_TENDER).requirements;
    const diff = diffMatrices(before, after);
    expect(diff.modified.length + diff.added.length + diff.removed.length).toBeGreaterThan(0);
    expect(await getStore().credits.balance(userId)).toBe(0);
    expect(await getStore().credits.totalGranted(userId)).toBe(1);

    // A new project with no free slot is refused even though it is a rerun.
    const third = await call(saveTenderToProject, { name: "Third", text: TENDER });
    expect(third.ok).toBe(false);
    expect(third.error).toContain("1 active tender.");
  });

  test("archiving releases a slot, reopening takes one back", async () => {
    await buyCredit(userId);
    const first = await call(createProject, { name: "First" });
    expect(first.ok).toBe(true);

    // Archived: the slot is free, so a new project can be created.
    expect((await call(archiveProject, { id: first.project.id })).ok).toBe(true);
    expect(await getStore().projects.countActive(userId)).toBe(0);

    const second = await call(createProject, { name: "Second" });
    expect(second.ok).toBe(true);

    // At the limit again: reopening the archived one needs a slot it cannot get.
    const refused = await call(reopenProject, { id: first.project.id });
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain("1 active tender.");

    // An archived tender cannot be edited until it is reopened.
    const edit = await call(saveTenderToProject, { projectId: first.project.id, text: TENDER });
    expect(edit.ok).toBe(false);
    expect(edit.error).toContain("archived");

    // Free the slot: reopening now works and counts again.
    expect((await call(archiveProject, { id: second.project.id })).ok).toBe(true);
    const reopened = await call(reopenProject, { id: first.project.id });
    expect(reopened.ok).toBe(true);
    expect(await getStore().projects.countActive(userId)).toBe(1);

    // Deleting an archived project leaves the slot count alone.
    expect((await call(deleteProject, { id: second.project.id })).ok).toBe(true);
    expect(await getStore().projects.countActive(userId)).toBe(1);
  });

  test("a deleted project releases its slot", async () => {
    await subscribe(userId, "bid_pro");
    const first = await call(createProject, { name: "First" });
    expect(first.ok).toBe(true);
    expect((await call(deleteProject, { id: first.project.id })).ok).toBe(true);
    expect(await getStore().projects.countActive(userId)).toBe(0);
  });

  test("Solo allows 5 active tenders and refuses the 6th", async () => {
    await subscribe(userId, "solo");
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const created = await call(createProject, { name: `Tender ${i + 1}` });
      expect(created.ok).toBe(true);
      ids.push(created.project.id);
    }
    const sixth = await call(createProject, { name: "Tender 6" });
    expect(sixth.ok).toBe(false);
    expect(sixth.error).toContain("5 active tenders");

    const sixthBySave = await call(saveTenderToProject, { name: "Tender 6", text: TENDER });
    expect(sixthBySave.ok).toBe(false);

    // Archive one, and the 6th fits; reopening is refused again.
    await call(archiveProject, { id: ids[0] });
    const sixthNow = await call(saveTenderToProject, { name: "Tender 6", text: TENDER });
    expect(sixthNow.ok).toBe(true);
    expect((await call(reopenProject, { id: ids[0] })).ok).toBe(false);
  });

  test("Bid Pro allows 15 active tenders and refuses the 16th", async () => {
    await subscribe(userId, "bid_pro");
    for (let i = 0; i < 15; i += 1) {
      const created = await call(createProject, { name: `Tender ${i + 1}` });
      expect(created.ok).toBe(true);
    }
    const sixteenth = await call(createProject, { name: "Tender 16" });
    expect(sixteenth.ok).toBe(false);
    expect(sixteenth.error).toContain("15 active tenders");
  });

  test("a cancelled subscription is Free again, and an active one saves without credits", async () => {
    await subscribe(userId, "bid_pro");
    await getStore().billing.upsert(userId, {
      plan: "bid_pro",
      status: "canceled",
      active: false,
    });
    const refused = await call(createProject, { name: "After cancel" });
    expect(refused.ok).toBe(false);

    await subscribe(userId, "bid_pro");
    const saved = await call(saveTenderToProject, { name: "Covered", text: TENDER });
    expect(saved.ok).toBe(true);
    expect(await getStore().credits.balance(userId)).toBe(0);
    expect(await getStore().credits.totalGranted(userId)).toBe(0);
  });

  test("two credits bought mean two active projects on Single", async () => {
    await buyCredit(userId, "txn_a");
    await buyCredit(userId, "txn_b");
    expect((await call(createProject, { name: "One" })).ok).toBe(true);
    expect((await call(createProject, { name: "Two" })).ok).toBe(true);
    expect((await call(createProject, { name: "Three" })).ok).toBe(false);
  });
});

/* ── export entitlement, enforced on the server ─────────────────────────── */

describe("custom export entitlement on the server", () => {
  async function seedProject(accountId: string): Promise<string> {
    const project = await getStore().projects.create(accountId, {
      name: "Seeded",
      sourceText: TENDER,
    });
    return project.id;
  }

  test("a Free account is refused Excel, Word and Markdown exports", async () => {
    const projectId = await seedProject(userId);
    for (const fn of [getProjectXlsx, getProjectDocx, getProjectOutline]) {
      const result = await call(fn, { id: projectId });
      expect(result.ok).toBe(false);
      expect(result.error).toBe(EXPORT_LOCKED_MESSAGE);
      expect(result.base64).toBeUndefined();
      expect(result.markdown).toBeUndefined();
    }
    // The executive summary is analysis, not an export: it stays available.
    const summary = await call(getProjectSummary, { id: projectId });
    expect(summary.ok).toBe(true);
  });

  test("extra fields in the request cannot unlock an export", async () => {
    const projectId = await seedProject(userId);
    const result = await call(getProjectXlsx, {
      id: projectId,
      plan: "bid_pro",
      paid: true,
      credits: 99,
      entitled: true,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe(EXPORT_LOCKED_MESSAGE);
  });

  test("a signed-out caller is refused before any entitlement check", async () => {
    const projectId = await seedProject(userId);
    jar.clear();
    await expect(call(getProjectXlsx, { id: projectId })).rejects.toThrow("UNAUTHENTICATED");
    await expect(call(getProjectOutline, { id: projectId })).rejects.toThrow("UNAUTHENTICATED");
  });

  test("a paid account cannot export someone else's project", async () => {
    const projectId = await seedProject(userId);
    const other = await makeUser();
    await subscribe(other, "bid_pro");
    jar.clear();
    await startSession(other);
    const result = await call(getProjectXlsx, { id: projectId });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("Project not found.");
  });

  test("Single unlocks exports, and they stay unlocked after the credit is spent", async () => {
    await buyCredit(userId);
    const saved = await call(saveTenderToProject, { name: "Paid", text: TENDER });
    expect(saved.ok).toBe(true);
    expect(await getStore().credits.balance(userId)).toBe(0);
    const projectId = saved.projectId as string;

    const xlsx = await call(getProjectXlsx, { id: projectId });
    expect(xlsx.ok).toBe(true);
    expect(String(xlsx.base64 ?? "").length).toBeGreaterThan(0);

    const docx = await call(getProjectDocx, { id: projectId });
    expect(docx.ok).toBe(true);
    expect(String(docx.base64 ?? "").length).toBeGreaterThan(0);

    const outline = await call(getProjectOutline, { id: projectId });
    expect(outline.ok).toBe(true);
    expect(String(outline.markdown ?? "").length).toBeGreaterThan(0);
  });

  test("Solo and Bid Pro unlock exports", async () => {
    for (const plan of ["solo", "bid_pro"] as const) {
      const account = await makeUser();
      await subscribe(account, plan);
      const projectId = await seedProject(account);
      jar.clear();
      await startSession(account);
      const result = await call(getProjectOutline, { id: projectId });
      expect(result.ok).toBe(true);
      expect(String(result.markdown ?? "").length).toBeGreaterThan(0);
    }
  });
});

async function freshJsonStore(): Promise<InstanceType<typeof JsonStore>> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-plans-store-"));
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}
