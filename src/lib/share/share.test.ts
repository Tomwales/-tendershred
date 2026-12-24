/**
 * Share-link rules: the token, its expiry, revocation, and the promise that the
 * reader sees the matrix and nothing about the account behind it.
 *
 * Every case runs against the JSON driver, which is the one the live site uses
 * until DATABASE_URL is set; both drivers share the same `Store` interface.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { evaluateProject } from "~/lib/compliance/apply";
import { JsonStore } from "~/lib/store/json";
import type { StoredRequirement } from "~/lib/store/types";
import { buildExecutiveSummary } from "~/lib/summary/summary";
import {
  DEFAULT_SHARE_LIFETIME_DAYS,
  SHARE_LIFETIMES,
  SHARE_TOKEN_BYTES,
  createShareLinkFor,
  isShareLive,
  listLiveShareLinks,
  newShareToken,
  readShareLifetime,
  resolveShareToken,
  revokeShareToken,
  shareExpiry,
} from "./links";
import { buildSharedView } from "./view";

const NOW = new Date("2026-12-06T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const PRIVATE_NOTE = "Bid manager's private drafting note: do not share.";
const SOURCE_TEXT = `The supplier must hold professional indemnity insurance of £5m.\n\n${PRIVATE_NOTE}`;

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-share-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

const ROW: Omit<StoredRequirement, "id" | "projectId"> = {
  ordinal: 1,
  ref: "REQ-001",
  quote: "The supplier must hold professional indemnity insurance of £5m.",
  category: "Legal",
  obligation: "Mandatory",
  wordLimit: 200,
  deadlineRaw: "12 January 2027",
  deadlineIso: "2027-01-12",
  line: 12,
  page: 3,
  section: "4. Compliance",
  markers: ["insurance"],
};

describe("token and lifetime", () => {
  test("tokens are 32 random bytes, base64url, and never repeat", () => {
    const token = newShareToken();
    expect(SHARE_TOKEN_BYTES).toBe(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newShareToken()).not.toBe(token);
  });

  test("only 7, 14 and 30 day lifetimes are accepted", () => {
    expect(SHARE_LIFETIMES).toEqual([7, 14, 30]);
    expect(DEFAULT_SHARE_LIFETIME_DAYS).toBe(7);
    expect(readShareLifetime(7)).toBe(7);
    expect(readShareLifetime("30")).toBe(30);
    expect(readShareLifetime(0)).toBeNull();
    expect(readShareLifetime(365)).toBeNull();
    expect(readShareLifetime(null)).toBeNull();
    expect(readShareLifetime("forever")).toBeNull();
  });

  test("expiry lands exactly the chosen number of days after the mint", () => {
    expect(shareExpiry(NOW, 14)).toBe(new Date(NOW.getTime() + 14 * DAY).toISOString());
  });
});

describe("server-side expiry", () => {
  test("a link works inside its lifetime and is gone the moment it lapses", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works", sourceText: SOURCE_TEXT });

    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
      now: NOW,
    });
    expect(link).not.toBeNull();
    if (!link) return;

    const daySix = new Date(NOW.getTime() + 6 * DAY);
    expect(isShareLive(link, daySix)).toBe(true);
    const live = await resolveShareToken(store, link.token, daySix);
    expect(live?.project.id).toBe(project.id);

    const dayEight = new Date(NOW.getTime() + 8 * DAY);
    expect(await resolveShareToken(store, link.token, dayEight)).toBeNull();
    // Expired is deleted, not kept: the row is gone from the store.
    expect(await store.shareLinks.findByToken(link.token)).toBeNull();
  });

  test("the expiry is enforced on the server, not in the client payload", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
      now: NOW,
    });
    if (!link) throw new Error("link not created");

    // A token that never existed and an expired one resolve the same way.
    expect(await resolveShareToken(store, newShareToken(), NOW)).toBeNull();
    expect(await resolveShareToken(store, "not-a-token", NOW)).toBeNull();
    expect(await resolveShareToken(store, link.token, new Date(NOW.getTime() + 8 * DAY))).toBeNull();
  });

  test("an account cannot mint a link for a project it does not own", async () => {
    const store = await freshStore();
    const owner = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const other = await store.users.create({ email: "other@example.com", passwordHash: "x" });
    const project = await store.projects.create(owner.id, { name: "Bridge works" });

    expect(
      await createShareLinkFor(store, {
        projectId: project.id,
        accountId: other.id,
        days: 7,
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe("revocation", () => {
  test("revoking deletes the row and the token stops resolving at once", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 30,
      now: NOW,
    });
    if (!link) throw new Error("link not created");

    expect(await resolveShareToken(store, link.token, NOW)).not.toBeNull();

    expect(await revokeShareToken(store, link.id, user.id)).toBe(true);
    expect(await resolveShareToken(store, link.token, NOW)).toBeNull();
    expect(await store.shareLinks.findByToken(link.token)).toBeNull();
    // Revoking twice is not a success, and another account cannot revoke it.
    expect(await revokeShareToken(store, link.id, user.id)).toBe(false);
  });

  test("another account cannot revoke someone else's link", async () => {
    const store = await freshStore();
    const owner = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const other = await store.users.create({ email: "other@example.com", passwordHash: "x" });
    const project = await store.projects.create(owner.id, { name: "Bridge works" });
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: owner.id,
      days: 7,
      now: NOW,
    });
    if (!link) throw new Error("link not created");

    expect(await revokeShareToken(store, link.id, other.id)).toBe(false);
    expect(await resolveShareToken(store, link.token, NOW)).not.toBeNull();
  });

  test("the project page lists live links only, and deleting the project deletes them", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "owner@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });

    const shortLived = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
      now: NOW,
    });
    const longLived = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 30,
      now: NOW,
    });
    if (!shortLived || !longLived) throw new Error("link not created");

    const later = new Date(NOW.getTime() + 10 * DAY);
    const live = await listLiveShareLinks(store, project.id, user.id, later);
    expect(live.map((l) => l.id)).toEqual([longLived.id]);

    expect(await store.projects.remove(project.id, user.id)).toBe(true);
    expect(await store.shareLinks.listByProject(project.id, user.id)).toEqual([]);
  });
});

describe("the share page exposes no account data", () => {
  test("the payload carries the matrix and nothing about the account", async () => {
    const store = await freshStore();
    const user = await store.users.create({
      email: "bid.manager@example.com",
      passwordHash: "scrypt-hash-should-never-leave-the-server",
    });
    const project = await store.projects.create(user.id, {
      name: "Bridge works",
      sourceText: SOURCE_TEXT,
    });
    const requirements = await store.requirements.replaceForProject(project.id, [ROW]);
    const facts = await store.compliance.listByAccount(user.id);
    const compliance = evaluateProject(requirements, facts, "2026-12-06");
    const coverage = {};
    const summary = buildExecutiveSummary(requirements, coverage, NOW, compliance);
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
      now: NOW,
    });
    if (!link) throw new Error("link not created");

    const view = buildSharedView({
      project,
      requirements,
      coverage,
      compliance,
      summary,
      expiresAt: link.expiresAt,
    });
    const json = JSON.stringify(view);

    // What the reader gets.
    expect(view.projectName).toBe("Bridge works");
    expect(view.requirements).toHaveLength(1);
    expect(view.requirements[0]?.quote).toBe(ROW.quote);
    expect(view.requirements[0]?.ref).toBe("REQ-001");
    expect(view.sourceFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(view.matrixFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(view.expiresAt).toBe(link.expiresAt);

    // What it must never carry.
    expect(json).not.toContain(user.email);
    expect(json).not.toContain(user.id);
    expect(json).not.toContain(project.id);
    expect(json).not.toContain("scrypt-hash-should-never-leave-the-server");
    expect(json).not.toContain(PRIVATE_NOTE);
    expect(json).not.toContain(SOURCE_TEXT);
    expect(collectKeys(view)).not.toContain("userId");
    expect(collectKeys(view)).not.toContain("accountId");
    expect(collectKeys(view)).not.toContain("email");
    expect(collectKeys(view)).not.toContain("passwordHash");
    expect(collectKeys(view)).not.toContain("sourceText");
  });
});

/** Every key anywhere in the payload, so a leak is caught by name too. */
function collectKeys(value: unknown, into: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const entry of value) collectKeys(entry, into);
    return into;
  }
  if (typeof value === "object" && value !== null) {
    for (const [key, entry] of Object.entries(value)) {
      into.push(key);
      collectKeys(entry, into);
    }
  }
  return into;
}
