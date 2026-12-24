/**
 * Compliance profile server functions.
 *
 * Every handler resolves the signed-in account on the server and scopes the
 * store call to it, so one account's facts are never readable or writable from
 * another. The catalogue is fixed, a fact type is only accepted when it is one
 * of the 28 entries in `FACT_CATALOGUE`.
 *
 * `today` comes from the server so the page's expiry counts do not depend on
 * the visitor's clock.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { getStore } from "~/lib/store";
import { isFactType } from "./catalogue";
import { readDate, validateExpiry } from "./expiry";
import type { ComplianceFact, ComplianceFactInput, FactType } from "./types";

export interface ProfileView {
  facts: ComplianceFact[];
  /** Server's UTC day, YYYY-MM-DD, the reference point for expiry counts. */
  today: string;
}

export interface SaveFactInput {
  type: string;
  held: boolean;
  value: string;
  reference: string;
  issuedAt: string;
  expiresAt: string;
  /** The "does not expire" tick. Without it or a date, a held fact is refused. */
  noExpiry: boolean;
  evidenceName: string;
  /**
   * A document uploaded in this row but not yet saved on the fact (the fact did
   * not exist when it was uploaded). Empty when there is nothing pending.
   */
  evidenceKey: string;
  evidenceFileName: string;
  evidenceContentType: string;
  evidenceSize: number;
}

const MAX_VALUE = 120;
const MAX_REFERENCE = 160;
const MAX_EVIDENCE = 200;

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value === "true" || value === "on";
  return false;
}

export function readSaveInput(input: unknown): SaveFactInput {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  return {
    type: readString(raw.type).trim(),
    held: readBoolean(raw.held),
    value: readString(raw.value).trim(),
    reference: readString(raw.reference).trim(),
    issuedAt: readString(raw.issuedAt).trim(),
    expiresAt: readString(raw.expiresAt).trim(),
    noExpiry: readBoolean(raw.noExpiry),
    evidenceName: readString(raw.evidenceName).trim(),
    evidenceKey: readString(raw.evidenceKey).trim(),
    evidenceFileName: readString(raw.evidenceFileName).trim(),
    evidenceContentType: readString(raw.evidenceContentType).trim().toLowerCase(),
    evidenceSize:
      typeof raw.evidenceSize === "number"
        ? raw.evidenceSize
        : Number(readString(raw.evidenceSize)) || 0,
  };
}

export function validateSaveInput(input: SaveFactInput): string | null {
  if (input.value.length > MAX_VALUE) return `Keep the value under ${MAX_VALUE} characters.`;
  if (input.reference.length > MAX_REFERENCE)
    return `Keep the reference under ${MAX_REFERENCE} characters.`;
  if (input.evidenceName.length > MAX_EVIDENCE)
    return `Keep the evidence file name under ${MAX_EVIDENCE} characters.`;
  return validateExpiry(input);
}

/** Every fact the account has recorded, in catalogue order, plus the server's day. */
export const getComplianceProfile = createServerFn({ method: "GET" }).handler(
  async (): Promise<ProfileView> => {
    const user = await requireUser();
    const facts = await getStore().compliance.listByAccount(user.id);
    return { facts, today: new Date().toISOString().slice(0, 10) };
  },
);

/** Insert or replace one fact. Omitted optional fields are cleared. */
export const saveComplianceFact = createServerFn({ method: "POST" })
  .validator(readSaveInput)
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; error?: string; fact?: ComplianceFact; today: string }> => {
      const today = new Date().toISOString().slice(0, 10);
      const user = await requireUser();
      if (!isFactType(data.type)) return { ok: false, error: "Unknown fact type.", today };
      const problem = validateSaveInput(data);
      if (problem) return { ok: false, error: problem, today };

      // A document already on the fact stays on it: a plain Save never
      // silently detaches evidence. A pending upload (one made before the fact
      // existed) is saved here, and the old file is dropped.
      const existing = await getStore().compliance.find(user.id, data.type as FactType);
      const pending =
        data.evidenceKey && data.evidenceKey.startsWith(`${user.id}/`) ? data.evidenceKey : "";
      const keepKey = pending || existing?.evidenceKey;

      const issued = readDate(data.issuedAt) ?? null;
      const expires = readDate(data.expiresAt) ?? null;
      const input: ComplianceFactInput = {
        held: data.held,
        value: data.value || undefined,
        reference: data.reference || undefined,
        issuedAt: issued ?? undefined,
        // A ticked fact carries no date: the flag is what says it never expires.
        expiresAt: data.noExpiry ? undefined : (expires ?? undefined),
        noExpiry: data.noExpiry,
        evidenceName: data.evidenceName || undefined,
        evidenceKey: keepKey,
        evidenceFileName: pending ? data.evidenceFileName : existing?.evidenceFileName,
        evidenceContentType: pending ? data.evidenceContentType : existing?.evidenceContentType,
        evidenceSize: pending ? data.evidenceSize : existing?.evidenceSize,
      };
      const fact = await getStore().compliance.upsert(user.id, data.type as FactType, input);
      return { ok: true, fact, today };
    },
  );
