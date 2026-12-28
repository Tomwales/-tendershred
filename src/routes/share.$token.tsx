/**
 * /share/$token, the read-only matrix behind an expiring link.
 *
 * There is no sign-in, no account data and no write path here: the token is
 * resolved on the server for every request, and an expired, revoked or unknown
 * token all get the same plain page. The route is noindex, nofollow so a shared
 * tender can never turn up in a search result.
 */

import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { ExecSummary } from "~/components/exec-summary";
import { Fingerprints } from "~/components/fingerprints";
import { MatrixPanel } from "~/components/matrix-panel";
import type { MatrixRow } from "~/components/matrix-table";
import { PageShell } from "~/components/page-shell";
import { SHARE_UNAVAILABLE } from "~/lib/share/messages";
import { DOCX_MIME, XLSX_MIME, base64ToBytes, saveBytes } from "~/lib/export/download";
import {
  getSharedDocx,
  getSharedOutline,
  getSharedProject,
  getSharedSource,
  getSharedXlsx,
} from "~/lib/share/server";
import type { SharedView } from "~/lib/share/view";

export const Route = createFileRoute("/share/$token")({
  head: () => ({
    meta: [
      { title: "Shared tender matrix | TenderShred" },
      // Never indexed, never followed: the link is the only way in.
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SharedProjectPage,
});

function day(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime())
    ? iso
    : parsed.toISOString().slice(0, 10);
}

function SharedProjectPage() {
  const { token } = Route.useParams();
  const [view, setView] = useState<SharedView | null>(null);
  // The tender text behind this token, for the split-screen source viewer.
  const [source, setSource] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [exporting, setExporting] = useState(false);
  const [activeExport, setActiveExport] = useState<"md" | "xlsx" | "docx" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setState("loading");
    void getSharedProject({ data: { token } })
      .then((result) => {
        if (!alive) return;
        if (result.ok && result.view) {
          setView(result.view);
          setState("ready");
          // Loaded with the matrix so a row opens on its source immediately.
          return getSharedSource({ data: { token } })
            .then((loaded) => {
              if (alive && loaded.ok) setSource(loaded.text ?? "");
            })
            .catch(() => undefined);
        }
        setView(null);
        setState("unavailable");
        return undefined;
      })
      .catch(() => {
        if (alive) setState("unavailable");
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const rows = useMemo<MatrixRow[]>(
    () =>
      (view?.requirements ?? []).map((requirement) => ({
        key: requirement.id,
        ref: requirement.ref,
        quote: requirement.quote,
        category: requirement.category,
        obligation: requirement.obligation,
        wordLimit: requirement.wordLimit,
        page: requirement.page,
        section: requirement.section,
        sectionNumber: requirement.sectionNumber,
        line: requirement.line,
        potentialDealbreaker: requirement.potentialDealbreaker,
        potentialDealbreakerReason: requirement.potentialDealbreakerReason,
        requirementType: requirement.requirementType,
        actor: requirement.actor,
        polarity: requirement.polarity,
        responseType: requirement.responseType,
        reviewStatus: requirement.reviewStatus,
        extractionReason: requirement.extractionReason,
        evaluationCriteria: requirement.evaluationCriteria,
        triggers: requirement.triggers,
        deadline: requirement.deadlineIso ?? requirement.deadlineRaw ?? null,
        deadlineTitle: requirement.deadlineRaw,
        coverage: requirement.coverage
          ? {
              score: requirement.coverage.score,
              evidenceTitle: requirement.coverage.evidenceTitle,
              evidenceType: requirement.coverage.evidenceType,
              matchedTerms: requirement.coverage.matchedTerms,
            }
          : { score: 0, evidenceTitle: null },
        compliance: requirement.compliance ?? undefined,
      })),
    [view],
  );

  // The outline is output, not editing, so a reader may download it.
  async function onExport() {
    setExporting(true);
    setActiveExport("md");
    setExportError(null);
    try {
      const result = await getSharedOutline({ data: { token } });
      if (!result.ok || !result.markdown) {
        setExportError(SHARE_UNAVAILABLE);
        return;
      }
      const fileName = result.fileName ?? "response-outline.md";
      const blob = new Blob([result.markdown], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(SHARE_UNAVAILABLE);
    } finally {
      setExporting(false);
      setActiveExport(null);
    }
  }

  // Excel and Word are built from the same bundle as the outline, server-side.
  async function onExportBinary(kind: "xlsx" | "docx") {
    setExporting(true);
    setActiveExport(kind);
    setExportError(null);
    try {
      const result =
        kind === "xlsx"
          ? await getSharedXlsx({ data: { token } })
          : await getSharedDocx({ data: { token } });
      if (!result.ok || !result.base64) {
        setExportError(SHARE_UNAVAILABLE);
        return;
      }
      saveBytes(
        base64ToBytes(result.base64),
        result.fileName ?? `response.${kind}`,
        kind === "xlsx" ? XLSX_MIME : DOCX_MIME,
      );
    } catch {
      setExportError(SHARE_UNAVAILABLE);
    } finally {
      setExporting(false);
      setActiveExport(null);
    }
  }

  if (state === "loading") {
    return (
      <PageShell
        actions={<span className="text-muted">Read-only link</span>}
      >
        <p className="font-mono text-[12px] text-soft">
          Opening shared matrix…
        </p>
      </PageShell>
    );
  }

  if (state === "unavailable" || !view) {
    return (
      <PageShell
        actions={<span className="text-muted">Read-only link</span>}
      >
        <div className="rounded-[2px] border border-ink bg-paper p-10 text-center">
          <p className="text-[15px] text-strong">{SHARE_UNAVAILABLE}</p>
          <Link
            to="/"
            className="link-quiet mt-4 inline-block font-mono text-[11px] uppercase tracking-[0.16em] text-brand"
          >
            What TenderShred does
          </Link>
        </div>
      </PageShell>
    );
  }

  const mandatory = view.requirements.filter(
    (row) => row.obligation === "Mandatory",
  ).length;

  return (
    <PageShell actions={<span className="text-muted">Read-only link</span>}>
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Shared matrix · read-only
        </p>
        <h1 className="mt-3 truncate text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {view.projectName}
        </h1>
        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
          {view.requirements.length} requirements · {mandatory} mandatory ·
          updated {day(view.updatedAt)} · link expires{" "}
          <span className="text-strong">{day(view.expiresAt)}</span>
        </p>
        <Fingerprints
          source={view.sourceFingerprint}
          matrix={view.matrixFingerprint}
        />
      </div>

      <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
        Shared by the tender's owner · nothing here can be edited
      </p>

      {exportError ? (
        <p role="alert" className="mt-4 font-mono text-[11px] text-brand">
          {exportError}
        </p>
      ) : null}

      <ExecSummary
        summary={view.summary}
        onExport={() => void onExport()}
        onExportXlsx={() => void onExportBinary("xlsx")}
        onExportDocx={() => void onExportBinary("docx")}
        exporting={exporting}
        activeExport={activeExport}
        audience="reader"
      />

      <section className="mt-8" aria-label="Shared compliance matrix">
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Compliance matrix
        </h2>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
          {view.requirements.length} requirements · verbatim quotes with their
          source
        </p>
        <div className="mt-4">
          <MatrixPanel
            rows={rows}
            source={source}
            empty="This matrix has no requirements yet."
          />
        </div>
        <p className="mt-4 font-mono text-[10px] leading-relaxed text-muted">
          A “met” means the account holder recorded that fact with its reference
          and expiry. TenderShred does not verify certificates with the issuer.
        </p>
      </section>
    </PageShell>
  );
}
