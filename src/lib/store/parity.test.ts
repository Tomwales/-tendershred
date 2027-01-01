/**
 * Store parity, the JSON driver and the Postgres driver must behave the same.
 *
 * What runs here: the full compliance-fact and share-link contract against the
 * JSON driver, and an API-surface check on `PgStore` (method for method, so a
 * method added to one driver and forgotten in the other fails the build's tests).
 *
 * What cannot run here: the Postgres driver's actual behaviour. It needs a live
 * database, and these tests are forbidden from touching one. The SQL is written
 * to match the JSON semantics case by case (`ON CONFLICT … DO UPDATE SET
 * evidence_key = EXCLUDED.evidence_key` mirrors the JSON upsert's "omitted
 * fields are cleared"), but that is a reading of the code, not a test of it.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JsonStore } from "~/lib/store/json";
import { PgStore } from "~/lib/store/pg";
import type { Store } from "~/lib/store/types";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-parity-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

/** Every method either driver must offer for the two tables under test. */
const COMPLIANCE_METHODS = ["find", "listByAccount", "remove", "setEvidence", "upsert"] as const;
const SHARE_METHODS = [
  "create",
  "findByToken",
  "listByProject",
  "remove",
  "removeExpired",
] as const;
const CREDIT_METHODS = ["balance", "grant", "spend", "totalGranted"] as const;
const ANALYTICS_METHODS = ["listSince", "purgeOlderThan", "record"] as const;
const PROJECT_METHODS = [
  "archive",
  "countActive",
  "create",
  "find",
  "listByUser",
  "remove",
  "rename",
  "reopen",
  "setParserVersion",
  "setSourceText",
] as const;

describe("driver parity (JSON driver behaviour)", () => {
  test("an upsert replaces the row and clears fields the caller omitted", async () => {
    const store: Store = await freshStore();
    const user = await store.users.create({ email: "a@example.com", passwordHash: "x" });

    const first = await store.compliance.upsert(user.id, "insurance.cyber", {
      held: true,
      value: "£2m",
      reference: "CY-1",
      issuedAt: "2026-01-01",
      expiresAt: "2027-01-01",
      evidenceName: "cyber.pdf",
    });
    const second = await store.compliance.upsert(user.id, "insurance.cyber", {
      held: true,
      value: "£3m",
    });

    expect(second.id).toBe(first.id); // one row per (account, type)
    expect(second.value).toBe("£3m");
    // Omitted optional fields are cleared, exactly as the pg upsert's
    // `SET … = EXCLUDED.…` clears them.
    expect(second.reference).toBeUndefined();
    expect(second.expiresAt).toBeUndefined();
    expect(second.evidenceName).toBeUndefined();
    expect(await store.compliance.listByAccount(user.id)).toHaveLength(1);
  });

  test("facts come back in catalogue order, not insertion order", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "b@example.com", passwordHash: "x" });
    for (const type of [
      "refs.references",
      "cert.iso_27001",
      "insurance.professional_indemnity",
    ] as const) {
      await store.compliance.upsert(user.id, type, { held: true, noExpiry: true });
    }
    expect((await store.compliance.listByAccount(user.id)).map((f) => f.type)).toEqual([
      "insurance.professional_indemnity",
      "cert.iso_27001",
      "refs.references",
    ]);
  });

  test("setEvidence changes the document and nothing else; null clears it", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "c@example.com", passwordHash: "x" });
    await store.compliance.upsert(user.id, "cert.iso_9001", {
      held: true,
      value: "Cert 9",
      expiresAt: "2027-09-01",
    });

    const attached = await store.compliance.setEvidence(user.id, "cert.iso_9001", {
      key: `${user.id}/k1`,
      fileName: "iso.pdf",
      contentType: "application/pdf",
      size: 12,
    });
    expect(attached?.value).toBe("Cert 9");
    expect(attached?.expiresAt).toBe("2027-09-01");
    expect(attached?.evidenceKey).toBe(`${user.id}/k1`);

    const cleared = await store.compliance.setEvidence(user.id, "cert.iso_9001", null);
    expect(cleared?.evidenceKey).toBeUndefined();
    expect(cleared?.evidenceFileName).toBeUndefined();
    expect(cleared?.value).toBe("Cert 9");

    expect(await store.compliance.setEvidence(user.id, "cert.soc2", null)).toBeNull();
  });

  test("remove is true once, false after, and listByAccount follows", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "d@example.com", passwordHash: "x" });
    await store.compliance.upsert(user.id, "reg.vat", { held: true, noExpiry: true });

    expect(await store.compliance.remove(user.id, "reg.vat")).toBe(true);
    expect(await store.compliance.remove(user.id, "reg.vat")).toBe(false);
    expect(await store.compliance.listByAccount(user.id)).toEqual([]);
  });

  test("share links: create, look up by token, list newest first, revoke once", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "e@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Depot refit" });

    const older = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: "a".repeat(43),
      expiresAt: "2027-01-01T00:00:00.000Z",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const newer = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: "b".repeat(43),
      expiresAt: "2027-02-01T00:00:00.000Z",
    });

    expect((await store.shareLinks.findByToken(older.token))?.id).toBe(older.id);
    expect(await store.shareLinks.findByToken("c".repeat(43))).toBeNull();
    expect((await store.shareLinks.listByProject(project.id, user.id)).map((l) => l.id)).toEqual([
      newer.id,
      older.id,
    ]);

    expect(await store.shareLinks.remove(older.id, user.id)).toBe(true);
    expect(await store.shareLinks.remove(older.id, user.id)).toBe(false);
  });

  test("removeExpired deletes only the lapsed links", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "f@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Depot refit" });
    const now = new Date("2026-12-08T12:00:00.000Z");

    const lapsed = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: "d".repeat(43),
      expiresAt: new Date(now.getTime() - 1).toISOString(),
    });
    const live = await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: "e".repeat(43),
      expiresAt: new Date(now.getTime() + 1).toISOString(),
    });

    await store.shareLinks.removeExpired(now);
    expect(await store.shareLinks.findByToken(lapsed.token)).toBeNull();
    expect(await store.shareLinks.findByToken(live.token)).not.toBeNull();
  });

  test("deleting a project cascades to its share links and requirements", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "g@example.com", passwordHash: "x" });
    const project = await store.projects.create(user.id, { name: "Depot refit" });
    const other = await store.projects.create(user.id, { name: "Kept" });

    await store.shareLinks.create({
      projectId: project.id,
      accountId: user.id,
      token: "f".repeat(43),
      expiresAt: "2027-01-01T00:00:00.000Z",
    });
    await store.shareLinks.create({
      projectId: other.id,
      accountId: user.id,
      token: "g".repeat(43),
      expiresAt: "2027-01-01T00:00:00.000Z",
    });
    await store.requirements.replaceForProject(project.id, [
      {
        ordinal: 1,
        ref: "REQ-001",
        quote: "The supplier must hold public liability insurance of £5m.",
        category: "Legal",
        obligation: "Mandatory",
        wordLimit: null,
        deadlineRaw: null,
        deadlineIso: null,
        line: 1,
        page: null,
        section: null,
        markers: [],
      },
    ]);

    expect(await store.projects.remove(project.id, user.id)).toBe(true);
    expect(await store.shareLinks.findByToken("f".repeat(43))).toBeNull();
    expect(await store.requirements.listByProject(project.id)).toEqual([]);
    // The other project is untouched.
    expect(await store.shareLinks.findByToken("g".repeat(43))).not.toBeNull();
  });
});

describe("driver parity (API surface)", () => {
  test("both drivers offer the same compliance and share-link methods", async () => {
    const json = await freshStore();
    // Constructing PgStore does not connect: the pool is created on first use.
    const pg = new PgStore();

    expect(json.driver).toBe("json");
    expect(pg.driver).toBe("postgres");
    expect(Object.keys(pg.compliance).sort()).toEqual([...COMPLIANCE_METHODS].sort());
    expect(Object.keys(json.compliance).sort()).toEqual([...COMPLIANCE_METHODS].sort());
    expect(Object.keys(pg.shareLinks).sort()).toEqual([...SHARE_METHODS].sort());
    expect(Object.keys(json.shareLinks).sort()).toEqual([...SHARE_METHODS].sort());
    expect(Object.keys(pg.credits).sort()).toEqual([...CREDIT_METHODS].sort());
    expect(Object.keys(json.credits).sort()).toEqual([...CREDIT_METHODS].sort());
    expect(Object.keys(pg.projects).sort()).toEqual([...PROJECT_METHODS].sort());
    expect(Object.keys(json.projects).sort()).toEqual([...PROJECT_METHODS].sort());
    expect(Object.keys(pg.analytics).sort()).toEqual([...ANALYTICS_METHODS].sort());
    expect(Object.keys(json.analytics).sort()).toEqual([...ANALYTICS_METHODS].sort());
  });
});
