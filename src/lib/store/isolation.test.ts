/**
 * Account isolation, the multi-tenant promise.
 *
 * One account must never read or write another account's projects,
 * requirements, evidence, compliance facts, sessions or share links. A second
 * account's id must return nothing, and a write scoped to the wrong account must
 * leave the owner's row untouched.
 *
 * The checks live in `runIsolationContract`, so the same cases can be pointed at
 * either driver. They are executed against the JSON driver here (see
 * `parity.test.ts` for what is and is not run against Postgres).
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JsonStore } from "~/lib/store/json";
import type { Store } from "~/lib/store/types";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-isolation-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

const ROW = {
  ordinal: 1,
  ref: "REQ-001",
  quote: "The supplier must hold professional indemnity insurance of £5m.",
  category: "Legal" as const,
  obligation: "Mandatory" as const,
  wordLimit: null,
  deadlineRaw: null,
  deadlineIso: null,
  line: 3,
  page: null,
  section: null,
  markers: [],
};

/** Two accounts, one project each, used by most of the cases below. */
async function twoAccounts(store: Store) {
  const alice = await store.users.create({ email: "alice@example.com", passwordHash: "hash-a" });
  const bob = await store.users.create({ email: "bob@example.com", passwordHash: "hash-b" });
  const aliceProject = await store.projects.create(alice.id, {
    name: "Alice bridge works",
    sourceText: "Alice's confidential tender text.",
  });
  const bobProject = await store.projects.create(bob.id, { name: "Bob depot refit" });
  return { alice, bob, aliceProject, bobProject };
}

function runIsolationContract(name: string, makeStore: () => Promise<Store>): void {
  describe(`account isolation (${name})`, () => {
    test("projects are listed, read and renamed only by their owner", async () => {
      const store = await makeStore();
      const { alice, bob, aliceProject } = await twoAccounts(store);

      expect((await store.projects.listByUser(alice.id)).map((p) => p.id)).toEqual([
        aliceProject.id,
      ]);
      expect(await store.projects.listByUser(bob.id)).toHaveLength(1);
      expect(await store.projects.listByUser("nobody")).toEqual([]);

      // Reading another account's project by id returns nothing at all.
      expect(await store.projects.find(aliceProject.id, bob.id)).toBeNull();
      expect(await store.projects.find(aliceProject.id, alice.id)).not.toBeNull();

      // Renaming through the wrong account must not touch the row.
      expect(await store.projects.rename(aliceProject.id, bob.id, "Hijacked")).toBeNull();
      const stillAlice = await store.projects.find(aliceProject.id, alice.id);
      expect(stillAlice?.name).toBe("Alice bridge works");
      expect(stillAlice?.sourceText).toBe("Alice's confidential tender text.");
    });

    test("another account cannot replace a project's source text or delete it", async () => {
      const store = await makeStore();
      const { alice, bob, aliceProject } = await twoAccounts(store);

      expect(await store.projects.setSourceText(aliceProject.id, bob.id, "overwritten")).toBeNull();
      expect((await store.projects.find(aliceProject.id, alice.id))?.sourceText).toBe(
        "Alice's confidential tender text.",
      );

      expect(await store.projects.remove(aliceProject.id, bob.id)).toBe(false);
      expect(await store.projects.find(aliceProject.id, alice.id)).not.toBeNull();
    });

    test("deleting one account's project leaves the other's rows alone", async () => {
      const store = await makeStore();
      const { alice, bob, aliceProject, bobProject } = await twoAccounts(store);
      await store.requirements.replaceForProject(aliceProject.id, [ROW]);
      await store.requirements.replaceForProject(bobProject.id, [ROW]);

      expect(await store.projects.remove(aliceProject.id, alice.id)).toBe(true);
      expect(await store.requirements.listByProject(aliceProject.id)).toEqual([]);
      expect(await store.requirements.listByProject(bobProject.id)).toHaveLength(1);
    });

    test("evidence items are read, edited and deleted only by their owner", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);
      const item = await store.evidence.create(alice.id, {
        title: "ISO 27001 certificate",
        type: "certification",
        body: "Cert 12345, valid to 2027-04-01.",
        tags: ["security"],
      });

      expect(await store.evidence.listByUser(bob.id)).toEqual([]);
      expect(await store.evidence.find(item.id, bob.id)).toBeNull();

      expect(
        await store.evidence.update(item.id, bob.id, {
          title: "Hijacked",
          type: "other",
          body: "x",
          tags: [],
        }),
      ).toBeNull();
      expect((await store.evidence.find(item.id, alice.id))?.title).toBe("ISO 27001 certificate");

      expect(await store.evidence.remove(item.id, bob.id)).toBe(false);
      expect(await store.evidence.find(item.id, alice.id)).not.toBeNull();
    });

    test("compliance facts are scoped to the account, and an upsert never crosses over", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);

      const aliceFact = await store.compliance.upsert(alice.id, "insurance.professional_indemnity", {
        held: true,
        value: "£5m",
        reference: "PI-2026-001",
      });

      // Nothing leaks across the boundary.
      expect(await store.compliance.listByAccount(bob.id)).toEqual([]);
      expect(await store.compliance.find(bob.id, "insurance.professional_indemnity")).toBeNull();

      // Bob recording the same fact type creates his own row; Alice's is untouched.
      const bobFact = await store.compliance.upsert(bob.id, "insurance.professional_indemnity", {
        held: false,
      });
      expect(bobFact.id).not.toBe(aliceFact.id);
      expect(bobFact.accountId).toBe(bob.id);

      const aliceAfter = await store.compliance.find(alice.id, "insurance.professional_indemnity");
      expect(aliceAfter?.id).toBe(aliceFact.id);
      expect(aliceAfter?.value).toBe("£5m");
      expect(aliceAfter?.held).toBe(true);
      expect(await store.compliance.listByAccount(alice.id)).toHaveLength(1);
      expect(await store.compliance.listByAccount(bob.id)).toHaveLength(1);
    });

    test("an attached document cannot be set or cleared through another account", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);
      await store.compliance.upsert(alice.id, "cert.iso_27001", { held: true, value: "Cert 1" });

      // Bob has no such fact, so there is nothing for him to attach to.
      expect(
        await store.compliance.setEvidence(bob.id, "cert.iso_27001", {
          key: `${bob.id}/file-1`,
          fileName: "iso.pdf",
          contentType: "application/pdf",
          size: 1024,
        }),
      ).toBeNull();
      expect(await store.compliance.find(alice.id, "cert.iso_27001")).not.toBeNull();
      expect(
        (await store.compliance.find(alice.id, "cert.iso_27001"))?.evidenceKey,
      ).toBeUndefined();

      // And clearing Alice's document through Bob's id is a no-op.
      await store.compliance.setEvidence(alice.id, "cert.iso_27001", {
        key: `${alice.id}/file-1`,
        fileName: "iso.pdf",
        contentType: "application/pdf",
        size: 1024,
      });
      expect(await store.compliance.setEvidence(bob.id, "cert.iso_27001", null)).toBeNull();
      expect((await store.compliance.find(alice.id, "cert.iso_27001"))?.evidenceKey).toBe(
        `${alice.id}/file-1`,
      );
    });

    test("removing a fact through another account does nothing", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);
      await store.compliance.upsert(alice.id, "policy.gdpr", { held: true, noExpiry: true });

      expect(await store.compliance.remove(bob.id, "policy.gdpr")).toBe(false);
      expect(await store.compliance.find(alice.id, "policy.gdpr")).not.toBeNull();
      expect(await store.compliance.remove(alice.id, "policy.gdpr")).toBe(true);
    });

    test("share links are listed and revoked only by the account that minted them", async () => {
      const store = await makeStore();
      const { alice, bob, aliceProject } = await twoAccounts(store);
      const link = await store.shareLinks.create({
        projectId: aliceProject.id,
        accountId: alice.id,
        token: "a".repeat(43),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });

      expect(await store.shareLinks.listByProject(aliceProject.id, bob.id)).toEqual([]);
      expect(await store.shareLinks.listByProject(aliceProject.id, alice.id)).toHaveLength(1);

      expect(await store.shareLinks.remove(link.id, bob.id)).toBe(false);
      expect(await store.shareLinks.findByToken(link.token)).not.toBeNull();
      expect(await store.shareLinks.remove(link.id, alice.id)).toBe(true);
      expect(await store.shareLinks.findByToken(link.token)).toBeNull();
    });

    test("a session token only ever resolves to its own account", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);
      const session = await store.sessions.create(alice.id, 60_000);

      expect((await store.sessions.find(session.token))?.userId).toBe(alice.id);
      await store.sessions.removeForUser(alice.id);
      expect(await store.sessions.find(session.token)).toBeNull();

      const bobSession = await store.sessions.create(bob.id, 60_000);
      await store.sessions.remove(session.token); // already gone, must not throw
      expect(await store.sessions.find(bobSession.token)).not.toBeNull();
    });

    test("billing state is per account and never merged", async () => {
      const store = await makeStore();
      const { alice, bob } = await twoAccounts(store);
      await store.billing.upsert(alice.id, {
        plan: "bid_pro",
        status: "active",
        active: true,
        subscriptionId: "sub_alice",
      });

      expect(await store.billing.find(bob.id)).toBeNull();
      const bobState = await store.billing.upsert(bob.id, {
        plan: "none",
        status: "none",
        active: false,
      });
      expect(bobState.userId).toBe(bob.id);
      expect((await store.billing.find(alice.id))?.subscriptionId).toBe("sub_alice");
    });
  });
}

runIsolationContract("JSON driver", freshStore);
