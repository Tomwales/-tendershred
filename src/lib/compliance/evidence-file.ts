/**
 * Uploaded documents on compliance facts.
 *
 * Two steps, as the storage rules require: the server picks the key and hands
 * the browser a short-lived PUT link; the browser uploads straight to the
 * bucket; then the key, never a link, is saved on the fact. Links are minted
 * fresh whenever one is needed (`/api/fact-evidence/<type>`).
 *
 * Everything is scoped to the signed-in account: the key is always
 * `${userId}/${uuid}`, and an attach is refused unless the key starts with the
 * caller's own id.
 */

import { randomUUID } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { deleteFile, isStorageSetUp, uploadUrl } from "~/files";
import { getStore } from "~/lib/store";
import { isFactType } from "./catalogue";
import { checkEvidenceFile, cleanFileName } from "./evidence-limits";
import type { ComplianceFact, FactEvidenceFile, FactType } from "./types";

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return 0;
}

export interface UploadTicket {
  ok: boolean;
  error?: string;
  /** The key to PUT the file to and to save on the fact. Never a URL. */
  key?: string;
  /** Where the browser PUTs the bytes, for 10 minutes. */
  uploadUrl?: string;
}

/** Step 1: check the file's type and size, pick the key, hand back a PUT link. */
export const createFactEvidenceUpload = createServerFn({ method: "POST" })
  .validator((input: unknown): { type: string; contentType: string; size: number } => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as Record<
      string,
      unknown
    >;
    return {
      type: readString(raw.type).trim(),
      contentType: readString(raw.contentType).trim().toLowerCase(),
      size: readNumber(raw.size),
    };
  })
  .handler(async ({ data }): Promise<UploadTicket> => {
    const user = await requireUser();
    if (!isStorageSetUp()) return { ok: false, error: "Document upload is not available." };
    if (!isFactType(data.type)) return { ok: false, error: "Unknown fact type." };
    const problem = checkEvidenceFile(data.contentType, data.size);
    if (problem) return { ok: false, error: problem };

    // Never the file's own name: the key is the account's own prefix plus a
    // random id, so one account can never address another's document.
    const key = `${user.id}/${randomUUID()}`;
    return { ok: true, key, uploadUrl: await uploadUrl(key, data.contentType) };
  });

export interface AttachResult {
  ok: boolean;
  error?: string;
  fact?: ComplianceFact;
  /**
   * True when the upload succeeded but the fact is not recorded yet. The
   * browser keeps the key and saves it with the fact's next Save.
   */
  needsFact?: boolean;
  key?: string;
  fileName?: string;
  contentType?: string;
  size?: number;
}

/** Step 2: save the uploaded document's key on the fact. */
export const attachFactEvidence = createServerFn({ method: "POST" })
  .validator(
    (
      input: unknown,
    ): { type: string; key: string; fileName: string; contentType: string; size: number } => {
      const raw = (typeof input === "object" && input !== null ? input : {}) as Record<
        string,
        unknown
      >;
      return {
        type: readString(raw.type).trim(),
        key: readString(raw.key).trim(),
        fileName: cleanFileName(readString(raw.fileName)),
        contentType: readString(raw.contentType).trim().toLowerCase(),
        size: readNumber(raw.size),
      };
    },
  )
  .handler(async ({ data }): Promise<AttachResult> => {
    const user = await requireUser();
    if (!isFactType(data.type)) return { ok: false, error: "Unknown fact type." };
    // The key must live under the caller's own prefix. Anything else is refused.
    if (!data.key.startsWith(`${user.id}/`) || data.key.includes("..")) {
      return { ok: false, error: "That upload does not belong to this account." };
    }
    const problem = checkEvidenceFile(data.contentType, data.size);
    if (problem) return { ok: false, error: problem };

    const file: FactEvidenceFile = {
      key: data.key,
      fileName: data.fileName,
      contentType: data.contentType,
      size: data.size,
    };
    const store = getStore();
    const fact = await store.compliance.setEvidence(user.id, data.type as FactType, file);
    if (!fact) {
      return {
        ok: false,
        needsFact: true,
        error: "Uploaded. Save this fact to attach the document to it.",
        key: file.key,
        fileName: file.fileName,
        contentType: file.contentType,
        size: file.size,
      };
    }
    return { ok: true, fact };
  });

/** Detach the document from a fact and delete the stored file. */
export const removeFactEvidence = createServerFn({ method: "POST" })
  .validator((input: unknown): { type: string } => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as Record<
      string,
      unknown
    >;
    return { type: readString(raw.type).trim() };
  })
  .handler(async ({ data }): Promise<AttachResult> => {
    const user = await requireUser();
    if (!isFactType(data.type)) return { ok: false, error: "Unknown fact type." };
    const store = getStore();
    const existing = await store.compliance.find(user.id, data.type as FactType);
    if (!existing) return { ok: false, error: "That fact is not recorded." };

    const key = existing.evidenceKey;
    const fact = await store.compliance.setEvidence(user.id, data.type as FactType, null);
    if (key && key.startsWith(`${user.id}/`) && isStorageSetUp()) {
      // The row is already cleared; a failed delete must not undo that.
      try {
        await deleteFile(key);
      } catch {
        // Left in the bucket, harmless, and the fact no longer points at it.
      }
    }
    return { ok: true, fact: fact ?? undefined };
  });
