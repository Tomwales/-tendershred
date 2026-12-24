/**
 * Share-link boundaries.
 *
 * `share.test.ts` covers the lifetimes, the account scoping and what the shared
 * page may carry. This file covers the edges that matter when a link is one
 * minute from death: the exact expiry instant, tokens that are nearly right,
 * tokens that are pure garbage, and the cleanup that must not take a live link
 * with it.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JsonStore } from "~/lib/store/json";
import type { Store } from "~/lib/store/types";
import {
  createShareLinkFor,
  isShareLive,
  listLiveShareLinks,
  newShareToken,
  resolveShareToken,
  revokeShareToken,
} from "./links";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-share-edge-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

/** A store that counts token lookups, so "never reaches the store" is provable. */
function counting(store: Store): { store: Store; lookups: () => number } {
  let count = 0;
  const wrapped: Store = {
    ...store,
    shareLinks: {
      ...store.shareLinks,
      findByToken: async (token: string) => {
        count += 1;
        return store.shareLinks.findByToken(token);
      },
    },
  };
  return { store: wrapped, lookups: () => count };
}

const MINUTE = 60 * 1000;

describe("the expiry instant", () => {
  test("a link works one minute before expiry and is dead one minute after", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const minted = new Date("2026-12-08T12:00:00.000Z");

    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
      now: minted,
    });
    if (!link) throw new Error("link not created");
    const expiry = Date.parse(link.expiresAt);

    // The last minute is still inside the link's life.
    const lastMinute = new Date(expiry - MINUTE);
    expect(isShareLive(link, lastMinute)).toBe(true);
    expect(await resolveShareToken(store, link.token, lastMinute)).not.toBeNull();

    // The expiry instant itself is already too late: expiry is exclusive.
    expect(isShareLive(link, new Date(expiry))).toBe(false);
    expect(await resolveShareToken(store, link.token, new Date(expiry))).toBeNull();
    // And the row is gone, so a later attempt cannot succeed either.
    expect(await store.shareLinks.findByToken(link.token)).toBeNull();
  });

  test("one minute after expiry it is still dead", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 30,
      now: new Date("2026-12-08T12:00:00.000Z"),
    });
    if (!link) throw new Error("link not created");

    const after = new Date(Date.parse(link.expiresAt) + MINUTE);
    expect(await resolveShareToken(store, link.token, after)).toBeNull();
    expect(await resolveShareToken(store, link.token, new Date("2027-06-01T00:00:00.000Z"))).toBeNull();
  });

  test("an unparseable expiry is never live", () => {
    expect(isShareLive({ expiresAt: "not-a-date" })).toBe(false);
    expect(isShareLive({ expiresAt: "" })).toBe(false);
  });

  test("cleanup keeps a link that is still live by a millisecond", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const now = new Date("2026-12-08T12:00:00.000Z");

    const live = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: newShareToken(),
      expiresAt: new Date(now.getTime() + 1).toISOString(),
    });
    const lapsed = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: newShareToken(),
      expiresAt: new Date(now.getTime() - 1).toISOString(),
    });

    const listed = await listLiveShareLinks(store, project.id, user.id, now);
    expect(listed.map((l) => l.id)).toEqual([live.id]);
    expect(await store.shareLinks.findByToken(lapsed.token)).toBeNull();
  });
});

describe("the token itself", () => {
  test("tokens are unique across many mints", () => {
    const tokens = new Set(Array.from({ length: 200 }, () => newShareToken()));
    expect(tokens.size).toBe(200);
  });

  test("a token one character short or long is refused without touching the store", async () => {
    const base = await freshStore();
    const user = await base.users.create({ email: "o@example.com", passwordHash: "x" });
    const project = await base.projects.create(user.id, { name: "Bridge works" });
    const link = await createShareLinkFor(base, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
    });
    if (!link) throw new Error("link not created");

    const { store, lookups } = counting(base);
    // Wrong shape: rejected by the format check, so the store is never consulted.
    const wrongShape = [
      link.token.slice(0, 42), // one short
      `${link.token}A`, // one long
      ` ${link.token}`,
      `${link.token} `,
      `${link.token}=`, // padded
    ].filter((token) => token !== link.token);

    for (const token of wrongShape) {
      expect(await resolveShareToken(store, token)).toBeNull();
    }
    expect(lookups()).toBe(0); // the shape check ran before any store call

    // Right shape, wrong token: this one does reach the store, and finds nothing.
    const wrongToken = `${link.token[0] === "A" ? "B" : "A"}${link.token.slice(1)}`;
    expect(await resolveShareToken(store, wrongToken)).toBeNull();
    expect(lookups()).toBe(1);
    // The real token still works.
    expect(await resolveShareToken(store, link.token)).not.toBeNull();
  });

  test("garbage tokens are refused, never throw", async () => {
    const store = await freshStore();
    for (const token of [
      "",
      " ",
      "\n",
      "../../etc/passwd",
      "' OR 1=1 --",
      "%00",
      "x".repeat(43),
      "\u{1F600}".repeat(43),
    ]) {
      expect(await resolveShareToken(store, token)).toBeNull();
    }
    expect(await resolveShareToken(store, undefined as unknown as string)).toBeNull();
    expect(await resolveShareToken(store, null as unknown as string)).toBeNull();
  });

  test("revoking with a garbage id is false, not a crash", async () => {
    const store = await freshStore();
    expect(await revokeShareToken(store, "", "anyone")).toBe(false);
    expect(await revokeShareToken(store, undefined as unknown as string, "anyone")).toBe(false);
  });
});

describe("links and the project behind them", () => {
  test("a link whose project was deleted stops resolving", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Bridge works" });
    const link = await createShareLinkFor(store, {
      projectId: project.id,
      accountId: user.id,
      days: 7,
    });
    if (!link) throw new Error("link not created");

    expect(await resolveShareToken(store, link.token)).not.toBeNull();
    expect(await store.projects.remove(project.id, user.id)).toBe(true);
    expect(await resolveShareToken(store, link.token)).toBeNull();
    expect(await store.shareLinks.findByToken(link.token)).toBeNull();
  });

  test("deleting one project leaves another project's links alive", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const gone = await store.projects.create(user.id, { name: "Gone" });
    const kept = await store.projects.create(user.id, { name: "Kept" });
    const goneLink = await createShareLinkFor(store, {
      projectId: gone.id,
      accountId: user.id,
      days: 7,
    });
    const keptLink = await createShareLinkFor(store, {
      projectId: kept.id,
      accountId: user.id,
      days: 7,
    });
    if (!goneLink || !keptLink) throw new Error("link not created");

    await store.projects.remove(gone.id, user.id);
    expect(await resolveShareToken(store, goneLink.token)).toBeNull();
    expect((await resolveShareToken(store, keptLink.token))?.project.id).toBe(kept.id);
  });

  test("one account's live links are never listed to another", async () => {
    const store = await freshStore();
    const owner = await store.users.create({ email: "o@example.com", passwordHash: "x" });
    const other = await store.users.create({ email: "t@example.com", passwordHash: "x" });
    const project = await store.projects.create(owner.id, { name: "Bridge works" });
    await createShareLinkFor(store, { projectId: project.id, accountId: owner.id, days: 7 });

    expect(await listLiveShareLinks(store, project.id, other.id)).toEqual([]);
    expect(await listLiveShareLinks(store, project.id, owner.id)).toHaveLength(1);
  });
});
