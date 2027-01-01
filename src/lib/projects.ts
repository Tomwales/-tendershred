/**
 * Project server functions.
 *
 * Every one of these resolves the signed-in user from the session cookie on the
 * server first (requireUser) and then scopes the store call to that user id, so
 * a project can never be read or written across accounts.
 */

import { createServerFn } from "@tanstack/react-start";

import { recordEvent } from "~/lib/analytics/server";
import { requireUser } from "~/lib/auth/session";
import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import { scoreRequirements } from "~/lib/match";
import type { MatchResult } from "~/lib/match";
import { matrixRowsFromParsed, PARSER_VERSION, refreshProjectMatrix } from "~/lib/matrix/rederive";
import { parseTender } from "~/lib/parser";
import type { PageSpan } from "~/lib/parser";
import { activeLimitMessage, activeTenderLimit, resolvePlan } from "~/lib/plans";
import type { PlanId } from "~/lib/plans";
import { applyCorrections } from "~/lib/review/apply";
import type { Correction, EffectiveRequirement, ReviewCounts } from "~/lib/review/types";
import { getStore } from "~/lib/store";
import type { Project, Store } from "~/lib/store/types";

export interface ProjectSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Set while the tender is archived: it holds no active slot. */
  archivedAt: string | null;
  requirementCount: number;
  mandatoryCount: number;
}

/**
 * The account's plan and how many tenders it may keep active at once. Read
 * from the plans module so the limit is the same on every server path.
 */
async function accountPlan(store: Store, userId: string): Promise<{ plan: PlanId; limit: number }> {
  const [billing, creditsGranted] = await Promise.all([
    store.billing.find(userId),
    store.credits.totalGranted(userId),
  ]);
  const plan = resolvePlan(billing, creditsGranted);
  return { plan, limit: activeTenderLimit(plan, creditsGranted) };
}

export interface ProjectDetail {
  id: string;
  name: string;
  sourceText: string;
  createdAt: string;
  updatedAt: string;
  /** Set while the tender is archived: it holds no active slot and is read-only. */
  archivedAt: string | null;
  /** The effective matrix: stored rows with review corrections applied. */
  requirements: EffectiveRequirement[];
  /** Rejected and merged-away rows, with their quotes intact and out of the matrix. */
  excluded: EffectiveRequirement[];
  /** Coverage per requirement, keyed by requirement id. */
  coverage: Record<string, MatchResult>;
  /** SHA-256 of the normalised tender text the matrix was built from. */
  sourceFingerprint: string;
  /** SHA-256 of every matrix row: quote, category, obligation, deadline, location. */
  matrixFingerprint: string;
  /** The reviewer's corrections on this project, oldest first. */
  corrections: Correction[];
  /** Accepted / rejected / unreviewed counts across the matrix. */
  review: ReviewCounts;
  /** How many evidence items the account holds; 0 means coverage is not calculated. */
  evidenceCount: number;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Page spans arrive from extraction; anything malformed is dropped. */
function readPageSpans(value: unknown): PageSpan[] {
  if (!Array.isArray(value)) return [];
  const spans: PageSpan[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const raw = entry as { page?: unknown; startLine?: unknown };
    const page = Number(raw.page);
    const startLine = Number(raw.startLine);
    if (!Number.isInteger(page) || !Number.isInteger(startLine)) continue;
    if (page < 1 || startLine < 1) continue;
    spans.push({ page, startLine });
  }
  return spans.sort((a, b) => a.startLine - b.startLine);
}

function toDetail(
  project: Project,
  matrix: MatrixRefresh["matrix"],
  coverage: Record<string, MatchResult> = {},
  evidenceCount = 0,
): ProjectDetail {
  return {
    id: project.id,
    name: project.name,
    sourceText: project.sourceText,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    archivedAt: project.archivedAt ?? null,
    requirements: matrix.rows,
    excluded: matrix.excluded,
    coverage,
    sourceFingerprint: fingerprintSource(project.sourceText),
    matrixFingerprint: fingerprintMatrix(matrix.rows),
    corrections: matrix.corrections,
    review: matrix.counts,
    evidenceCount,
  };
}

/** An empty project: no rows, no corrections, nothing to review. */
function emptyMatrix(): MatrixRefresh["matrix"] {
  const matrix = applyCorrections([], []);
  return matrix;
}

/** Tender projects belonging to the signed-in user, newest first. */
export const listProjects = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ projects: ProjectSummary[] }> => {
    const user = await requireUser();
    const store = getStore();
    const projects = await store.projects.listByUser(user.id);
    const summaries = await Promise.all(
      projects.map(async (project) => {
        // The counts follow the reviewed matrix: an added row counts, a rejected
        // row does not.
        const stored = await store.requirements.listByProject(project.id);
        const corrections = await store.corrections.listByProject(project.id);
        const requirements = applyCorrections(stored, corrections).rows;
        return {
          id: project.id,
          name: project.name,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          archivedAt: project.archivedAt,
          requirementCount: requirements.length,
          mandatoryCount: requirements.filter((r) => r.obligation === "Mandatory").length,
        };
      }),
    );
    return { projects: summaries };
  },
);

export const createProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      name?: unknown;
    };
    return { name: readString(raw.name).trim() };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string; project?: ProjectDetail }> => {
    const user = await requireUser();
    if (data.name.length === 0) return { ok: false, error: "Give the project a name." };
    if (data.name.length > 120) return { ok: false, error: "Keep the name under 120 characters." };

    const store = getStore();
    // Active tenders are capped by the plan: archived and deleted projects do
    // not count, so archiving frees a slot.
    const { plan, limit } = await accountPlan(store, user.id);
    if ((await store.projects.countActive(user.id)) >= limit) {
      return { ok: false, error: activeLimitMessage(plan, limit) };
    }
    const project = await store.projects.create(user.id, { name: data.name });
    return { ok: true, project: toDetail(project, emptyMatrix()) };
  });

export const renameProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
      name?: unknown;
    };
    return { id: readString(raw.id), name: readString(raw.name).trim() };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    if (data.name.length === 0) return { ok: false, error: "Give the project a name." };
    if (data.name.length > 120) return { ok: false, error: "Keep the name under 120 characters." };

    const updated = await getStore().projects.rename(data.id, user.id, data.name);
    return updated ? { ok: true } : { ok: false, error: "Project not found." };
  });

export const deleteProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const removed = await getStore().projects.remove(data.id, user.id);
    return removed ? { ok: true } : { ok: false, error: "Project not found." };
  });

/**
 * Archive a tender: it keeps its matrix but stops counting against the plan's
 * active tender limit. Idempotent: archiving an archived project is a no-op.
 */
export const archiveProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const store = getStore();
    const existing = await store.projects.find(data.id, user.id);
    if (!existing) return { ok: false, error: "Project not found." };
    if (existing.archivedAt) return { ok: true };
    const archived = await store.projects.archive(data.id, user.id);
    return archived ? { ok: true } : { ok: false, error: "Project not found." };
  });

/**
 * Reopen an archived tender. It takes an active slot back, so it is refused
 * when the account is already at its plan's limit.
 */
export const reopenProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const store = getStore();
    const existing = await store.projects.find(data.id, user.id);
    if (!existing) return { ok: false, error: "Project not found." };
    // Already active: it holds a slot already, nothing to take.
    if (!existing.archivedAt) return { ok: true };

    const { plan, limit } = await accountPlan(store, user.id);
    if ((await store.projects.countActive(user.id)) >= limit) {
      return { ok: false, error: activeLimitMessage(plan, limit) };
    }
    const reopened = await store.projects.reopen(data.id, user.id);
    return reopened ? { ok: true } : { ok: false, error: "Project not found." };
  });

export const getProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ project: ProjectDetail | null }> => {
    const user = await requireUser();
    const store = getStore();
    const found = await store.projects.find(data.id, user.id);
    if (!found) return { project: null };
    // Opening a project is what re-derives a matrix saved by an older parser:
    // the dealbreaker count, effort estimate and every other derived field are
    // today's answer, while the rows keep their ids and anything typed on them.
    const { project, requirements, matrix } = await refreshProjectMatrix(store, found);
    const evidence = await store.evidence.listByUser(user.id);
    const results = scoreRequirements(requirements, evidence);
    const coverage: Record<string, MatchResult> = {};
    requirements.forEach((requirement, index) => {
      coverage[requirement.id] = results[index] as MatchResult;
    });
    return { project: toDetail(project, matrix, coverage, evidence.length) };
  });

/**
 * Parse tender text and store the matrix. With `projectId` it replaces that
 * project's requirements; without one it creates a new project first.
 * This is the path behind "Save to project" on the landing demo.
 */
export const saveTenderToProject = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
      name?: unknown;
      text?: unknown;
      pageSpans?: unknown;
    };
    return {
      projectId: readString(raw.projectId),
      name: readString(raw.name).trim(),
      text: readString(raw.text),
      pageSpans: readPageSpans(raw.pageSpans),
    };
  })
  .handler(
    async ({
      data,
    }): Promise<{
      ok: boolean;
      error?: string;
      projectId?: string;
      projectName?: string;
      saved?: number;
    }> => {
      const user = await requireUser();
      if (data.text.trim().length === 0) return { ok: false, error: "There is no tender text to save." };

      const store = getStore();
      let project: Project | null;
      // True when the account already has a saved project, so a new one is a
      // second (or later) tender: the repeat-use signal on the owner dashboard.
      let hasEarlierProject = false;

      if (data.projectId) {
        project = await store.projects.find(data.projectId, user.id);
        if (!project) return { ok: false, error: "Project not found." };
        // An archived tender is inactive: reopen it (which takes a slot) first.
        if (project.archivedAt) {
          return { ok: false, error: "This tender is archived. Reopen it to make changes." };
        }
      } else {
        project = null;
        // A new tender needs a free active slot on the plan.
        const { plan, limit } = await accountPlan(store, user.id);
        if ((await store.projects.countActive(user.id)) >= limit) {
          return { ok: false, error: activeLimitMessage(plan, limit) };
        }
        hasEarlierProject = (await store.projects.listByUser(user.id)).length > 0;
      }

      // Parse before anything is spent or written, so a failure here costs the
      // account nothing.
      const parsed = parseTender(data.text, { pageSpans: data.pageSpans });

      // One credit buys one tender shred. Saving the same tender into the same
      // project again is not a new shred, and an active Bid Pro plan covers it,
      // so neither costs a credit. Credits never expire.
      const sameTender = project !== null && project.sourceText === data.text;
      if (!sameTender) {
        const billing = await store.billing.find(user.id);
        if (billing?.active !== true) {
          const spend = await store.credits.spend(user.id, 1);
          if (!spend.ok) {
            return {
              ok: false,
              error:
                "This account has no tender credits left. One credit costs $49 once on the pricing page and never expires, or start Solo for $199 a month (up to 5 active tenders) or Bid Pro for $499 a month (up to 15 active tenders).",
            };
          }
        }
      }

      if (data.projectId && project) {
        project = await store.projects.setSourceText(project.id, user.id, data.text);
        // New tender text is a new matrix: the review decisions were made about
        // the old rows and would be attached to nothing.
        if (!sameTender) await store.corrections.removeForProject(project.id);
      } else {
        const name = data.name.length > 0 ? data.name : "Untitled tender";
        project = await store.projects.create(user.id, { name, sourceText: data.text });
      }
      if (!project) return { ok: false, error: "Project not found." };

      const rows = await store.requirements.replaceForProject(
        project.id,
        matrixRowsFromParsed(parsed.requirements),
      );
      // Stamp the parser version this matrix came from, so it is only
      // re-derived again when the parser changes.
      await store.projects.setParserVersion(project.id, user.id, PARSER_VERSION);

      if (hasEarlierProject) {
        await recordEvent(store, { name: "second_tender", userId: user.id });
      }

      return {
        ok: true,
        projectId: project.id,
        projectName: project.name,
        saved: rows.length,
      };
    },
  );
