/**
 * Evidence library server functions.
 *
 * Every handler resolves the signed-in user on the server (requireUser) and
 * scopes the store call to that user id, so one account's proof points are
 * never readable or writable from another.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { scoreRequirements } from "~/lib/match";
import type { MatchResult } from "~/lib/match";
import type { Category } from "~/lib/parser/types";
import { CATEGORIES } from "~/lib/parser/types";
import { getStore } from "~/lib/store";
import { EVIDENCE_TYPES } from "~/lib/store/types";
import type { Evidence, EvidenceType, NewEvidence } from "~/lib/store/types";

export interface EvidenceInput {
  title: string;
  type: EvidenceType;
  body: string;
  tags: string[];
}

const MAX_TITLE = 160;
const MAX_BODY = 20_000;
const MAX_TAGS = 12;
const MAX_TAG = 40;

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isEvidenceType(value: string): value is EvidenceType {
  return (EVIDENCE_TYPES as readonly string[]).includes(value);
}

function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** Trim, drop blanks, cap the count, and de-duplicate case-insensitively. */
export function cleanTags(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of raw) {
    const tag = readString(entry).trim().slice(0, MAX_TAG);
    if (tag.length === 0) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function readInput(input: unknown): EvidenceInput & { id: string } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const type = readString(raw.type).trim();
  return {
    id: readString(raw.id),
    title: readString(raw.title).trim(),
    type: isEvidenceType(type) ? type : "other",
    body: readString(raw.body),
    tags: cleanTags(raw.tags),
  };
}

function validate(input: EvidenceInput): string | null {
  if (input.title.length === 0) return "Give this evidence item a title.";
  if (input.title.length > MAX_TITLE) return `Keep the title under ${MAX_TITLE} characters.`;
  if (input.body.length > MAX_BODY) return `Keep the body under ${MAX_BODY} characters.`;
  return null;
}

function toEvidenceInput(input: EvidenceInput): NewEvidence {
  return { title: input.title, type: input.type, body: input.body, tags: input.tags };
}

/** The signed-in user's evidence library, newest first. */
export const listEvidence = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ items: Evidence[] }> => {
    const user = await requireUser();
    return { items: await getStore().evidence.listByUser(user.id) };
  },
);

export const createEvidence = createServerFn({ method: "POST" })
  .validator(readInput)
  .handler(
    async ({ data }): Promise<{ ok: boolean; error?: string; item?: Evidence }> => {
      const user = await requireUser();
      const problem = validate(data);
      if (problem) return { ok: false, error: problem };
      const item = await getStore().evidence.create(user.id, toEvidenceInput(data));
      return { ok: true, item };
    },
  );

export const updateEvidence = createServerFn({ method: "POST" })
  .validator(readInput)
  .handler(
    async ({ data }): Promise<{ ok: boolean; error?: string; item?: Evidence }> => {
      const user = await requireUser();
      if (data.id.length === 0) return { ok: false, error: "Evidence item not found." };
      const problem = validate(data);
      if (problem) return { ok: false, error: problem };
      const item = await getStore().evidence.update(data.id, user.id, toEvidenceInput(data));
      return item ? { ok: true, item } : { ok: false, error: "Evidence item not found." };
    },
  );

export const deleteEvidence = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const removed = await getStore().evidence.remove(data.id, user.id);
    return removed ? { ok: true } : { ok: false, error: "Evidence item not found." };
  });

/**
 * Score unsaved matrix rows (the upload preview) against the user's library.
 * Saved project rows are scored server-side in getProject.
 */
export const scoreRows = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      rows?: unknown;
    };
    const rows = Array.isArray(raw.rows) ? raw.rows : [];
    return {
      rows: rows.map((row) => {
        const item = (typeof row === "object" && row !== null ? row : {}) as {
          quote?: unknown;
          category?: unknown;
        };
        return {
          quote: readString(item.quote),
          category: isCategory(readString(item.category)) ? (readString(item.category) as Category) : "Technical",
        };
      }),
    };
  })
  .handler(async ({ data }): Promise<{ results: MatchResult[] }> => {
    const user = await requireUser();
    const items = await getStore().evidence.listByUser(user.id);
    return { results: scoreRequirements(data.rows, items) };
  });
