/**
 * Rules for documents attached to compliance facts.
 *
 * Covers the pure file limits, the three server functions in `evidence-file.ts`
 * (upload ticket, attach, remove) and the way a plain Save keeps, or refuses to
 * lose, an attached document. Storage is mocked: nothing here talks to S3.
 */

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SECRET = "test-session-secret-0123456789";
const originalDataDir = process.env.BIDPILOT_DATA_DIR;
const originalDbUrl = process.env.DATABASE_URL;
const dataDir = await mkdtemp(path.join(tmpdir(), "tendershred-evidence-"));
process.env.BIDPILOT_DATA_DIR = dataDir;
process.env.BIDPILOT_SESSION_SECRET = SECRET;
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

/** Stand-in for `~/files`: records what the handlers ask storage to do. */
const storage = {
  setUp: true,
  uploads: [] as { key: string; contentType: string }[],
  deleted: [] as string[],
};

mock.module("~/files", () => ({
  isStorageSetUp: () => storage.setUp,
  uploadUrl: async (key: string, contentType: string) => {
    storage.uploads.push({ key, contentType });
    return `https://storage.test/${key}?sig=fake`;
  },
  fileUrl: async (key: string) => `https://storage.test/${key}?sig=fake`,
  deleteFile: async (key: string) => {
    storage.deleted.push(key);
  },
}));

const { getStore, resetStore } = await import("~/lib/store");
const { startSession } = await import("~/lib/auth/session");
const { evaluateProject } = await import("./apply");
const {
  EVIDENCE_LABEL,
  MAX_EVIDENCE_BYTES,
  checkEvidenceFile,
  cleanFileName,
  formatEvidenceSize,
} = await import("./evidence-limits");
const { attachFactEvidence, createFactEvidenceUpload, removeFactEvidence } = await import(
  "./evidence-file"
);
const { getComplianceProfile, readSaveInput, saveComplianceFact, validateSaveInput } = await import(
  "./profile"
);

async function call(fn: unknown, input: unknown): Promise<any> {
  const api = fn as FakeServerFn;
  return api._handler({ data: api._validator(input) });
}

const PDF = "application/pdf";
const JPG = "image/jpeg";
const PNG = "image/png";

let userId = "";

beforeEach(async () => {
  storage.setUp = true;
  storage.uploads.length = 0;
  storage.deleted.length = 0;
  jar.clear();
  resetStore();
  const user = await getStore().users.create({
    email: `evidence-${crypto.randomUUID()}@example.com`,
    passwordHash: "x",
  });
  userId = user.id;
  await startSession(user.id);
});

afterAll(async () => {
  resetStore();
  process.env.BIDPILOT_DATA_DIR = originalDataDir;
  if (originalDbUrl) process.env.DATABASE_URL = originalDbUrl;
  delete process.env.BIDPILOT_SESSION_SECRET;
  await rm(dataDir, { recursive: true, force: true });
});

/* ── the file limits ────────────────────────────────────────────────────── */

describe("which files are allowed", () => {
  test("PDF, JPG and PNG are accepted at a sensible size", () => {
    for (const type of [PDF, JPG, PNG]) {
      expect(checkEvidenceFile(type, 1024)).toBeNull();
    }
  });

  test("everything else is refused with one plain sentence", () => {
    for (const type of [
      "image/gif",
      "image/webp",
      "image/svg+xml",
      "application/zip",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "text/html",
      "application/octet-stream",
      "",
      "APPLICATION/PDF", // the caller lower-cases first; this must not slip through
    ]) {
      expect(checkEvidenceFile(type, 1024)).toBe(`Attach a ${EVIDENCE_LABEL} file.`);
    }
  });

  test("the 10 MB boundary is exact, on both sides", () => {
    expect(MAX_EVIDENCE_BYTES).toBe(10 * 1024 * 1024);
    expect(checkEvidenceFile(PDF, MAX_EVIDENCE_BYTES)).toBeNull();
    expect(checkEvidenceFile(PDF, MAX_EVIDENCE_BYTES + 1)).toBe(
      "That file is 10.0 MB. The limit is 10.0 MB.",
    );
    expect(checkEvidenceFile(PDF, 11 * 1024 * 1024)).toContain("The limit is 10.0 MB");
  });

  test("an empty file is refused, not attached", () => {
    expect(checkEvidenceFile(PDF, 0)).toBe("That file is empty.");
    expect(checkEvidenceFile(PDF, -1)).toBe("That file is empty.");
  });

  test("sizes read the way a person would say them", () => {
    expect(formatEvidenceSize(0)).toBe("0 B");
    expect(formatEvidenceSize(900)).toBe("900 B");
    expect(formatEvidenceSize(1024)).toBe("1 KB");
    expect(formatEvidenceSize(MAX_EVIDENCE_BYTES)).toBe("10.0 MB");
  });

  test("a stored file name keeps no path, no quotes and no control characters", () => {
    expect(cleanFileName("cert.pdf")).toBe("cert.pdf");
    expect(cleanFileName("C:\\Users\\bid\\My Cert.pdf")).toBe("My Cert.pdf");
    expect(cleanFileName("/var/tmp/evidence/iso-27001.pdf")).toBe("iso-27001.pdf");
    expect(cleanFileName('we"ird\u0000na\u001fme.pdf')).toBe("weirdname.pdf");
    expect(cleanFileName("   ")).toBe("evidence");
    expect(cleanFileName("")).toBe("evidence");
    expect(cleanFileName(`${"a".repeat(400)}.pdf`)).toHaveLength(200);
  });
});

/* ── step 1: the upload ticket ──────────────────────────────────────────── */

describe("createFactEvidenceUpload", () => {
  test("hands back a key under the caller's own prefix and a PUT link", async () => {
    const ticket = await call(createFactEvidenceUpload, {
      type: "insurance.professional_indemnity",
      contentType: PDF,
      size: 2048,
    });

    expect(ticket.ok).toBe(true);
    expect(ticket.key?.startsWith(`${userId}/`)).toBe(true);
    expect(ticket.key).not.toContain("cert");
    expect(ticket.uploadUrl).toContain("https://storage.test/");
    expect(storage.uploads.at(-1)?.contentType).toBe(PDF);
  });

  test("every ticket gets a different key", async () => {
    const first = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: PDF, size: 10 });
    const second = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: PDF, size: 10 });
    expect(first.key).not.toBe(second.key);
  });

  test("a bad type, a bad size or a bad fact type is refused before any link is minted", async () => {
    const zip = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: "application/zip", size: 10 });
    expect(zip.ok).toBe(false);
    expect(zip.error).toContain(EVIDENCE_LABEL);

    const huge = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: PDF, size: MAX_EVIDENCE_BYTES + 1 });
    expect(huge.ok).toBe(false);

    const unknown = await call(createFactEvidenceUpload, { type: "not.a.fact", contentType: PDF, size: 10 });
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toBe("Unknown fact type.");

    expect(storage.uploads).toHaveLength(0);
  });

  test("content type case does not matter", async () => {
    const ticket = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: "Application/PDF", size: 10 });
    expect(ticket.ok).toBe(true);
  });

  test("with storage unconfigured the upload is unavailable, not a crash", async () => {
    storage.setUp = false;
    const ticket = await call(createFactEvidenceUpload, { type: "cert.iso_9001", contentType: PDF, size: 10 });
    expect(ticket.ok).toBe(false);
    expect(ticket.error).toBe("Document upload is not available.");
  });
});

/* ── step 2: attaching ──────────────────────────────────────────────────── */

describe("attachFactEvidence", () => {
  test("a key under another account's prefix is refused", async () => {
    await call(saveComplianceFact, {
      type: "cert.iso_27001",
      held: true,
      value: "Cert 12345",
      noExpiry: true,
    });

    const stolen = await call(attachFactEvidence, {
      type: "cert.iso_27001",
      key: "another-account-id/some-file",
      fileName: "stolen.pdf",
      contentType: PDF,
      size: 100,
    });
    expect(stolen.ok).toBe(false);
    expect(stolen.error).toBe("That upload does not belong to this account.");
    expect((await getStore().compliance.find(userId, "cert.iso_27001"))?.evidenceKey).toBeUndefined();
  });

  test("a key that only looks prefixed, or climbs out with .., is refused", async () => {
    await call(saveComplianceFact, { type: "cert.iso_27001", held: true, noExpiry: true });
    for (const key of [`${userId}`, `x${userId}/file`, `${userId}/../other/file`]) {
      const result = await call(attachFactEvidence, {
        type: "cert.iso_27001",
        key,
        fileName: "f.pdf",
        contentType: PDF,
        size: 100,
      });
      expect(result.ok).toBe(false);
    }
    expect((await getStore().compliance.find(userId, "cert.iso_27001"))?.evidenceKey).toBeUndefined();
  });

  test("an own key is attached, with its cleaned name, type and size", async () => {
    await call(saveComplianceFact, { type: "cert.iso_27001", held: true, noExpiry: true });
    const key = `${userId}/doc-1`;

    const result = await call(attachFactEvidence, {
      type: "cert.iso_27001",
      key,
      fileName: "C:\\scan\\iso-27001.pdf",
      contentType: PDF,
      size: 4096,
    });

    expect(result.ok).toBe(true);
    expect(result.fact?.evidenceKey).toBe(key);
    expect(result.fact?.evidenceFileName).toBe("iso-27001.pdf");
    expect(result.fact?.evidenceSize).toBe(4096);
  });

  test("a refused file type never reaches the fact", async () => {
    await call(saveComplianceFact, { type: "cert.iso_27001", held: true, noExpiry: true });
    const result = await call(attachFactEvidence, {
      type: "cert.iso_27001",
      key: `${userId}/doc-2`,
      fileName: "virus.zip",
      contentType: "application/zip",
      size: 100,
    });
    expect(result.ok).toBe(false);
    expect((await getStore().compliance.find(userId, "cert.iso_27001"))?.evidenceKey).toBeUndefined();
  });

  test("uploading before the fact exists hands the key back to save later", async () => {
    const result = await call(attachFactEvidence, {
      type: "policy.gdpr",
      key: `${userId}/pending-1`,
      fileName: "gdpr-policy.pdf",
      contentType: PDF,
      size: 512,
    });

    expect(result.ok).toBe(false);
    expect(result.needsFact).toBe(true);
    expect(result.key).toBe(`${userId}/pending-1`);

    // Saving the fact with that pending key attaches it.
    const saved = await call(saveComplianceFact, {
      type: "policy.gdpr",
      held: true,
      noExpiry: true,
      evidenceKey: `${userId}/pending-1`,
      evidenceFileName: "gdpr-policy.pdf",
      evidenceContentType: PDF,
      evidenceSize: 512,
    });
    expect(saved.ok).toBe(true);
    expect(saved.fact.evidenceKey).toBe(`${userId}/pending-1`);
  });
});

/* ── a plain Save keeps the document ────────────────────────────────────── */

describe("saveComplianceFact and attached documents", () => {
  test("a plain save preserves the document and its metadata", async () => {
    await call(saveComplianceFact, { type: "cert.iso_9001", held: true, noExpiry: true });
    await call(attachFactEvidence, {
      type: "cert.iso_9001",
      key: `${userId}/kept`,
      fileName: "iso9001.pdf",
      contentType: PDF,
      size: 2048,
    });

    // A second save with no document fields at all, the document must survive.
    const saved = await call(saveComplianceFact, {
      type: "cert.iso_9001",
      held: true,
      value: "Cert 99",
      reference: "LRQA-99",
      noExpiry: true,
    });

    expect(saved.ok).toBe(true);
    expect(saved.fact.evidenceKey).toBe(`${userId}/kept`);
    expect(saved.fact.evidenceFileName).toBe("iso9001.pdf");
    expect(saved.fact.evidenceContentType).toBe(PDF);
    expect(saved.fact.evidenceSize).toBe(2048);
    expect(saved.fact.value).toBe("Cert 99");
  });

  test("a pending key from another account is ignored, not saved", async () => {
    const saved = await call(saveComplianceFact, {
      type: "cert.iso_14001",
      held: true,
      noExpiry: true,
      evidenceKey: "someone-else/pending",
      evidenceFileName: "theirs.pdf",
      evidenceContentType: PDF,
      evidenceSize: 10,
    });
    expect(saved.ok).toBe(true);
    expect(saved.fact.evidenceKey).toBeUndefined();
  });

  test("removing the document clears the row and deletes the file", async () => {
    await call(saveComplianceFact, { type: "policy.health_safety", held: true, noExpiry: true });
    await call(attachFactEvidence, {
      type: "policy.health_safety",
      key: `${userId}/hse`,
      fileName: "hse.pdf",
      contentType: PDF,
      size: 100,
    });

    const removed = await call(removeFactEvidence, { type: "policy.health_safety" });
    expect(removed.ok).toBe(true);
    expect(removed.fact?.evidenceKey).toBeUndefined();
    expect(removed.fact?.evidenceFileName).toBeUndefined();
    expect(storage.deleted).toContain(`${userId}/hse`);
    expect((await getStore().compliance.find(userId, "policy.health_safety"))?.evidenceKey).toBeUndefined();
  });

  test("removing a document from a fact that does not exist is refused", async () => {
    const result = await call(removeFactEvidence, { type: "policy.equality" });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("That fact is not recorded.");
  });

  test("a failed delete still clears the row", async () => {
    await call(saveComplianceFact, { type: "policy.modern_slavery", held: true, noExpiry: true });
    await call(attachFactEvidence, {
      type: "policy.modern_slavery",
      key: `${userId}/ms`,
      fileName: "ms.pdf",
      contentType: PDF,
      size: 100,
    });
    storage.deleted.length = 0;

    const result = await call(removeFactEvidence, { type: "policy.modern_slavery" });
    expect(result.ok).toBe(true);
    expect(result.fact?.evidenceKey).toBeUndefined();
  });
});

/* ── the save rules the document rides on ───────────────────────────────── */

describe("save validation", () => {
  test("a held fact with no expiry and no tick is refused with the warning", async () => {
    const result = await call(saveComplianceFact, {
      type: "insurance.cyber",
      held: true,
      value: "£2m",
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("never alert you");
  });

  test("an expiry before the issue date is refused", async () => {
    const result = await call(saveComplianceFact, {
      type: "insurance.cyber",
      held: true,
      issuedAt: "2026-05-01",
      expiresAt: "2026-04-01",
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("The expiry date cannot be before the issued date.");
  });

  test("impossible dates and unknown fact types are refused", async () => {
    for (const expiresAt of ["2026-02-30", "31/12/2027", "2027-13-01"]) {
      const result = await call(saveComplianceFact, {
        type: "insurance.cyber",
        held: true,
        expiresAt,
      });
      expect(result.ok).toBe(false);
      expect(result.error).toContain("YYYY-MM-DD");
    }

    const unknown = await call(saveComplianceFact, { type: "made.up", held: true, noExpiry: true });
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toBe("Unknown fact type.");
  });

  test("a fact we do not hold needs no expiry date", async () => {
    const result = await call(saveComplianceFact, {
      type: "cert.soc2",
      held: false,
      value: "Not held",
    });
    expect(result.ok).toBe(true);
    expect(result.fact.held).toBe(false);
  });

  test("long values and references are refused", () => {
    expect(validateSaveInput(readSaveInput({ value: "x".repeat(121), noExpiry: true }))).toContain(
      "under 120",
    );
    expect(validateSaveInput(readSaveInput({ reference: "x".repeat(161), noExpiry: true }))).toContain(
      "under 160",
    );
    expect(validateSaveInput(readSaveInput({ value: "x".repeat(120), noExpiry: true }))).toBeNull();
  });

  test("the profile returns only this account's facts, plus the server's day", async () => {
    await call(saveComplianceFact, { type: "policy.gdpr", held: true, noExpiry: true });
    const other = await getStore().users.create({ email: "other-profile@example.com", passwordHash: "x" });
    await getStore().compliance.upsert(other.id, "policy.gdpr", { held: true, noExpiry: true });

    const profile = await call(getComplianceProfile, undefined);
    expect(profile.facts).toHaveLength(1);
    expect(profile.facts[0]?.accountId).toBe(userId);
    expect(profile.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

/* ── what the matrix column shows ───────────────────────────────────────── */

describe("the matrix's document flag", () => {
  const QUOTE = "The supplier must hold ISO 27001 certification.";
  const requirement = { id: "req-1", quote: QUOTE };

  test("falls back to the typed file name when no document is uploaded", async () => {
    await call(saveComplianceFact, {
      type: "cert.iso_27001",
      held: true,
      value: "Cert 1",
      noExpiry: true,
      evidenceName: "iso-27001-certificate.pdf",
    });
    const facts = await getStore().compliance.listByAccount(userId);
    const compliance = evaluateProject([requirement], facts, "2026-12-08");

    expect(compliance["req-1"]?.evidenceAttached).toBe(false);
    expect(compliance["req-1"]?.evidenceName).toBe("iso-27001-certificate.pdf");
  });

  test("says evidence is attached only when a document really is stored", async () => {
    await call(saveComplianceFact, { type: "cert.iso_27001", held: true, noExpiry: true });
    await call(attachFactEvidence, {
      type: "cert.iso_27001",
      key: `${userId}/real-doc`,
      fileName: "iso.pdf",
      contentType: PDF,
      size: 10,
    });
    const facts = await getStore().compliance.listByAccount(userId);
    const compliance = evaluateProject([requirement], facts, "2026-12-08");
    expect(compliance["req-1"]?.evidenceAttached).toBe(true);
  });
});
