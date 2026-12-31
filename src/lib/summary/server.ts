/**
 * Server functions for the executive summary and the Markdown export.
 *
 * Both resolve the signed-in user on the server (requireUser), load only that
 * user's project, requirements and evidence, and score the matrix server-side, 
 * the browser never computes the fit score or the gap ranking.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { evaluateProject } from "~/lib/compliance/apply";
import type { RequirementCompliance } from "~/lib/compliance/apply";
import { buildResponseSkeletonDocx, docxFileName } from "~/lib/export/docx";
import { buildBidReadyXlsx, xlsxFileName } from "~/lib/export/xlsx";
import { scoreRequirements } from "~/lib/match";
import type { MatchResult } from "~/lib/match";
import { refreshProjectMatrix } from "~/lib/matrix/rederive";
import { EXPORT_LOCKED_MESSAGE, canUseFullExports, resolvePlan } from "~/lib/plans";
import type { PlanId } from "~/lib/plans";
import { getStore } from "~/lib/store";
import { buildResponseOutline, outlineFileName } from "./outline";
import { buildExecutiveSummary } from "./summary";
import type { ExecutiveSummary } from "./summary";

function readId(input: unknown): string {
  const raw = (typeof input === "object" && input !== null ? input : {}) as { id?: unknown };
  return typeof raw.id === "string" ? raw.id : "";
}

/** The server's UTC day, verdicts never depend on the visitor's clock. */
function serverToday(): string {
  return new Date().toISOString().slice(0, 10);
}

async function loadBundle(projectId: string) {
  const user = await requireUser();
  const store = getStore();
  const found = await store.projects.find(projectId, user.id);
  if (!found) return null;

  // The summary, exports and coverage all read this matrix, so it is re-derived
  // here too, a share link or an export must never show numbers the project
  // page has already replaced.
  const { project, requirements, matrix } = await refreshProjectMatrix(store, found);
  const evidence = await store.evidence.listByUser(user.id);
  const facts = await store.compliance.listByAccount(user.id);
  const results = scoreRequirements(requirements, evidence);
  const coverage: Record<string, MatchResult> = {};
  requirements.forEach((requirement, index) => {
    coverage[requirement.id] = results[index] as MatchResult;
  });

  // Verdicts come from the account's own stored facts, never from the tender.
  const compliance = evaluateProject(requirements, facts, serverToday());

  // Export entitlement is decided on the server from the account's own billing
  // and purchases, never from anything the caller sends.
  const [billing, creditsGranted] = await Promise.all([
    store.billing.find(user.id),
    store.credits.totalGranted(user.id),
  ]);
  const plan = resolvePlan(billing, creditsGranted);

  return {
    project,
    requirements,
    evidence,
    coverage,
    compliance,
    facts,
    today: serverToday(),
    plan,
    // The reviewer's corrections travel with the matrix into every export.
    review: matrix,
  };
}

/** Full exports need a paid plan; the message names the free alternative. */
function exportRefusal(plan: PlanId): { ok: false; error: string } | null {
  return canUseFullExports(plan) ? null : { ok: false, error: EXPORT_LOCKED_MESSAGE };
}

/** Fit score, covered/partial/gap counts and the risk-ranked mandatory gaps. */
export const getProjectSummary = createServerFn({ method: "POST" })
  .validator(readId)
  .handler(
    async ({
      data,
    }): Promise<{
      ok: boolean;
      error?: string;
      summary?: ExecutiveSummary;
      compliance?: Record<string, RequirementCompliance>;
      today?: string;
    }> => {
      const bundle = await loadBundle(data);
      if (!bundle) return { ok: false, error: "Project not found." };
      return {
        ok: true,
        summary: buildExecutiveSummary(
          bundle.requirements,
          bundle.coverage,
          new Date(),
          bundle.compliance,
          { hasEvidence: bundle.evidence.length > 0 },
        ),
        compliance: bundle.compliance,
        today: bundle.today,
      };
    },
  );

/** The Bid-Ready Excel workbook, built on the server from the same bundle. */
export const getProjectXlsx = createServerFn({ method: "POST" })
  .validator(readId)
  .handler(
    async ({ data }): Promise<{ ok: boolean; error?: string; fileName?: string; base64?: string }> => {
      const bundle = await loadBundle(data);
      if (!bundle) return { ok: false, error: "Project not found." };
      const refused = exportRefusal(bundle.plan);
      if (refused) return refused;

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

/** The Word response skeleton, built on the server from the same bundle. */
export const getProjectDocx = createServerFn({ method: "POST" })
  .validator(readId)
  .handler(
    async ({ data }): Promise<{ ok: boolean; error?: string; fileName?: string; base64?: string }> => {
      const bundle = await loadBundle(data);
      if (!bundle) return { ok: false, error: "Project not found." };
      const refused = exportRefusal(bundle.plan);
      if (refused) return refused;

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

/** The full "Response Outline" as Markdown, built on the server. */
export const getProjectOutline = createServerFn({ method: "POST" })
  .validator(readId)
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; error?: string; fileName?: string; markdown?: string }> => {
      const bundle = await loadBundle(data);
      if (!bundle) return { ok: false, error: "Project not found." };
      const refused = exportRefusal(bundle.plan);
      if (refused) return refused;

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
