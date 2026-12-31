/**
 * Share-link server functions.
 *
 * Owner side (session required): create a link, list the live ones, revoke one.
 * Reader side (token only): read the project and download its outline. Every
 * reader call re-resolves the token and re-checks its expiry on the server, so
 * a page left open past the expiry stops working on its next request.
 *
 * There is no write path from a token: the reader functions are GETs that
 * render, and nothing in them takes an account id from the caller.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { evaluateProject } from "~/lib/compliance/apply";
import { buildResponseSkeletonDocx, docxFileName } from "~/lib/export/docx";
import { buildBidReadyXlsx, xlsxFileName } from "~/lib/export/xlsx";
import { scoreRequirements } from "~/lib/match";
import type { MatchResult } from "~/lib/match";
import { refreshProjectMatrix } from "~/lib/matrix/rederive";
import { getStore } from "~/lib/store";
import type { Store } from "~/lib/store/types";
import { buildResponseOutline, outlineFileName } from "~/lib/summary/outline";
import { buildExecutiveSummary } from "~/lib/summary/summary";
import {
  DEFAULT_SHARE_LIFETIME_DAYS,
  SHARE_LIFETIMES,
  createShareLinkFor,
  listLiveShareLinks,
  readShareLifetime,
  resolveShareToken,
  revokeShareToken,
} from "./links";
import { buildSharedView } from "./view";
import type { SharedView } from "./view";

/** What the project page needs to list a live link. The token is the link. */
export interface ShareLinkSummary {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function serverToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Everything the reader may see, loaded by token. Null when the token is
 * malformed, unknown, revoked or expired, the caller cannot tell which.
 */
async function loadSharedBundle(token: string) {
  const store: Store = getStore();
  const resolved = await resolveShareToken(store, token);
  if (!resolved) return null;

  const { link, project: shared } = resolved;
  const { project, requirements, matrix } = await refreshProjectMatrix(store, shared);
  const evidence = await store.evidence.listByUser(project.userId);
  const facts = await store.compliance.listByAccount(project.userId);

  const results = scoreRequirements(requirements, evidence);
  const coverage: Record<string, MatchResult> = {};
  requirements.forEach((requirement, index) => {
    coverage[requirement.id] = results[index] as MatchResult;
  });

  const compliance = evaluateProject(requirements, facts, serverToday());
  const summary = buildExecutiveSummary(
    requirements,
    coverage,
    new Date(),
    compliance,
    { hasEvidence: evidence.length > 0 },
  );

  return {
    link,
    project,
    requirements,
    evidence,
    coverage,
    compliance,
    summary,
    // The reviewer's corrections travel with the matrix into every export.
    review: matrix,
  };
}

/** Mint a 7, 14 or 30 day read-only link for a project the account owns. */
export const createShareLink = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
      days?: unknown;
    };
    return {
      projectId: readString(raw.projectId),
      days: readShareLifetime(raw.days) ?? DEFAULT_SHARE_LIFETIME_DAYS,
    };
  })
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; error?: string; link?: ShareLinkSummary }> => {
      const user = await requireUser();
      if (!(SHARE_LIFETIMES as readonly number[]).includes(data.days)) {
        return { ok: false, error: "Choose a 7, 14 or 30 day link." };
      }

      const link = await createShareLinkFor(getStore(), {
        projectId: data.projectId,
        accountId: user.id,
        days: data.days,
      });
      if (!link) return { ok: false, error: "Project not found." };

      return {
        ok: true,
        link: {
          id: link.id,
          token: link.token,
          createdAt: link.createdAt,
          expiresAt: link.expiresAt,
        },
      };
    },
  );

/** The project's live links, soonest expiry first. Expired rows are cleared. */
export const listShareLinks = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
    };
    return { projectId: readString(raw.projectId) };
  })
  .handler(
    async ({ data }): Promise<{ ok: boolean; links: ShareLinkSummary[] }> => {
      const user = await requireUser();
      const store = getStore();
      const project = await store.projects.find(data.projectId, user.id);
      if (!project) return { ok: false, links: [] };

      const links = await listLiveShareLinks(store, project.id, user.id);
      return {
        ok: true,
        links: links.map((link) => ({
          id: link.id,
          token: link.token,
          createdAt: link.createdAt,
          expiresAt: link.expiresAt,
        })),
      };
    },
  );

/** Revoke: the row is deleted, so the token stops working on the next request. */
export const revokeShareLink = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      id?: unknown;
    };
    return { id: readString(raw.id) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const removed = await revokeShareToken(getStore(), data.id, user.id);
    return removed
      ? { ok: true }
      : { ok: false, error: "That link is no longer live." };
  });

/** Reader side: the read-only matrix behind a token. No session, no writes. */
export const getSharedProject = createServerFn({ method: "GET" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      token?: unknown;
    };
    return { token: readString(raw.token) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; view?: SharedView }> => {
    const bundle = await loadSharedBundle(data.token);
    if (!bundle) return { ok: false };

    return {
      ok: true,
      view: buildSharedView({
        project: bundle.project,
        requirements: bundle.requirements,
        coverage: bundle.coverage,
        compliance: bundle.compliance,
        summary: bundle.summary,
        expiresAt: bundle.link.expiresAt,
      }),
    };
  });

/**
 * Reader side: the raw tender text behind a live token, so the split-screen
 * viewer can show the source. It is scoped by the token alone, the only
 * project it can ever return is the one the link was minted for, and an
 * expired, revoked or unknown token gets nothing.
 */
export const getSharedSource = createServerFn({ method: "GET" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      token?: unknown;
    };
    return { token: readString(raw.token) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; text?: string }> => {
    const bundle = await loadSharedBundle(data.token);
    if (!bundle) return { ok: false };
    return { ok: true, text: bundle.project.sourceText };
  });

/** Reader side: the Bid-Ready Excel workbook. Output, not editing. */
export const getSharedXlsx = createServerFn({ method: "GET" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      token?: unknown;
    };
    return { token: readString(raw.token) };
  })
  .handler(
    async ({ data }): Promise<{ ok: boolean; fileName?: string; base64?: string }> => {
      const bundle = await loadSharedBundle(data.token);
      if (!bundle) return { ok: false };

      const generatedAt = new Date();
      const bytes = buildBidReadyXlsx({
        projectName: bundle.project.name,
        sourceText: bundle.project.sourceText,
        requirements: bundle.requirements,
        coverage: bundle.coverage,
        evidence: bundle.evidence,
        compliance: bundle.compliance,
        review: bundle.review,
        generatedAt,
      });
      return {
        ok: true,
        fileName: xlsxFileName(bundle.project.name, generatedAt),
        base64: Buffer.from(bytes).toString("base64"),
      };
    },
  );

/** Reader side: the Word response skeleton. Output, not editing. */
export const getSharedDocx = createServerFn({ method: "GET" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      token?: unknown;
    };
    return { token: readString(raw.token) };
  })
  .handler(
    async ({ data }): Promise<{ ok: boolean; fileName?: string; base64?: string }> => {
      const bundle = await loadSharedBundle(data.token);
      if (!bundle) return { ok: false };

      const generatedAt = new Date();
      const bytes = buildResponseSkeletonDocx({
        projectName: bundle.project.name,
        sourceText: bundle.project.sourceText,
        requirements: bundle.requirements,
        coverage: bundle.coverage,
        evidence: bundle.evidence,
        compliance: bundle.compliance,
        review: bundle.review,
        generatedAt,
      });
      return {
        ok: true,
        fileName: docxFileName(bundle.project.name, generatedAt),
        base64: Buffer.from(bytes).toString("base64"),
      };
    },
  );

/** Reader side: the response outline. Output, not editing, so it is allowed. */
export const getSharedOutline = createServerFn({ method: "GET" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      token?: unknown;
    };
    return { token: readString(raw.token) };
  })
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; fileName?: string; markdown?: string }> => {
      const bundle = await loadSharedBundle(data.token);
      if (!bundle) return { ok: false };

      const generatedAt = new Date();
      return {
        ok: true,
        fileName: outlineFileName(bundle.project.name, generatedAt),
        markdown: buildResponseOutline({
          projectName: bundle.project.name,
          sourceText: bundle.project.sourceText,
          requirements: bundle.requirements,
          coverage: bundle.coverage,
          evidence: bundle.evidence,
          compliance: bundle.compliance,
          review: bundle.review,
          generatedAt,
        }),
      };
    },
  );
