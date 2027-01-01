import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ExecSummary } from "~/components/exec-summary";
import { Fingerprints } from "~/components/fingerprints";
import { MatrixPanel } from "~/components/matrix-panel";
import type { ReviewControl } from "~/components/matrix-panel";
import type { MatrixRow } from "~/components/matrix-table";
import { PageShell } from "~/components/page-shell";
import { SharePanel } from "~/components/share-panel";
import { TenderUpload } from "~/components/tender-upload";
import type { ExtractedDocument } from "~/components/tender-upload";
import { track } from "~/lib/analytics/client";
import { getViewer } from "~/lib/auth/actions";
import { scoreRows } from "~/lib/evidence";
import { DOCX_MIME, XLSX_MIME, base64ToBytes, saveBytes } from "~/lib/export/download";
import type { MatchResult } from "~/lib/match";
import {
  deleteProject,
  getProject,
  renameProject,
  saveTenderToProject,
} from "~/lib/projects";
import { EXPORT_LOCKED_MESSAGE } from "~/lib/plans";
import type { PageSpan } from "~/lib/parser";
import type { ProjectDetail } from "~/lib/projects";
import type { RequirementCompliance } from "~/lib/compliance/apply";
import { applyReviewCorrection, removeReviewCorrection } from "~/lib/review/actions";
import { ACTION_LABEL } from "~/lib/review/types";
import type { EffectiveRequirement } from "~/lib/review/types";
import type { ReviewRequest } from "~/lib/review/ui";
import { getProjectOutline, getProjectSummary, getProjectXlsx, getProjectDocx } from "~/lib/summary/server";
import { seoHead } from "~/lib/seo";
import type { ExecutiveSummary } from "~/lib/summary/summary";

export const Route = createFileRoute("/projects/$projectId")({
  head: () =>
    seoHead({
      path: "/projects",
      title: "Tender project | TenderShred",
      description: "A saved tender matrix, its coverage score, gap list and exports.",
      noindex: true,
    }),
  component: ProjectPage,
});

/** One effective requirement, as the matrix table and the review controls take it. */
function toSavedRow(
  req: EffectiveRequirement,
  match: MatchResult | undefined,
  verdict: RequirementCompliance | undefined,
  mergedIntoRef?: string | null,
): MatrixRow {
  return {
    key: req.id,
    ref: req.ref,
    quote: req.quote,
    category: req.category,
    obligation: req.obligation,
    wordLimit: req.wordLimit,
    page: req.page,
    section: req.section,
    sectionNumber: req.sectionNumber,
    line: req.line,
    potentialDealbreaker: req.potentialDealbreaker === true,
    potentialDealbreakerReason: req.potentialDealbreakerReason ?? null,
    requirementType: req.requirementType,
    actor: req.actor,
    polarity: req.polarity,
    responseType: req.responseType,
    reviewStatus: req.reviewStatus ?? "unreviewed",
    extractionReason: req.extractionReason ?? null,
    evaluationCriteria: req.evaluationCriteria ?? [],
    triggers: req.triggers ?? [],
    deadline: req.deadlineIso ?? req.deadlineRaw ?? null,
    deadlineTitle: req.deadlineRaw ?? null,
    // No evidence item to score against means no coverage column at all,
    // rather than a row of 0% figures.
    coverage: match
      ? {
          score: match.score,
          evidenceTitle: match.evidenceTitle,
          evidenceType: match.evidenceType,
          matchedTerms: match.matchedTerms,
        }
      : undefined,
    compliance: verdict,
    corrected: req.corrected === true,
    riskFlagged: req.riskFlagged === true,
    original: req.original ?? null,
    introducedBy: req.introducedBy ?? null,
    splitFrom: req.splitFrom ?? null,
    mergedFrom: req.mergedFrom ?? [],
    mergedInto: req.mergedInto ?? null,
    mergedIntoRef: mergedIntoRef ?? null,
    reviewNote: req.reviewNote ?? null,
  };
}

function ProjectPage() {
  const { projectId } = Route.useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [text, setText] = useState("");
  // The text the saved matrix was parsed from, what the source viewer shows.
  const [matrixSource, setMatrixSource] = useState("");
  // Page spans from an uploaded PDF; cleared the moment the text is edited.
  const [pageSpans, setPageSpans] = useState<PageSpan[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // Set by an upload: the parsed matrix shown before it is saved to the project.
  const [preview, setPreview] = useState<ExtractedDocument | null>(null);
  // Coverage for the preview rows, scored server-side against the library.
  const [previewCoverage, setPreviewCoverage] = useState<MatchResult[] | null>(
    null,
  );
  // Executive summary: fit score, band counts and risk-ranked gaps (server-side).
  const [summary, setSummary] = useState<ExecutiveSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  // Verdicts from the account's compliance profile, keyed by requirement id.
  const [compliance, setCompliance] = useState<
    Record<string, RequirementCompliance>
  >({});
  const [exporting, setExporting] = useState(false);
  const [activeExport, setActiveExport] = useState<"md" | "xlsx" | "docx" | null>(null);
  // The requirement id (or "add") with a review request in flight, and the last error.
  const [reviewPending, setReviewPending] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getProject({ data: { id: projectId } });
      setProject(result.project);
      setText(result.project?.sourceText ?? "");
      setMatrixSource(result.project?.sourceText ?? "");
    } catch {
      setError("This project could not be loaded.");
    } finally {
      setLoading(false);
    }

    try {
      const result = await getProjectSummary({ data: { id: projectId } });
      if (result.ok && result.summary) {
        setSummary(result.summary);
        setCompliance(result.compliance ?? {});
        setSummaryError(null);
      } else {
        setSummaryError(result.error ?? "Could not build the summary.");
      }
    } catch {
      setSummaryError("Could not build the summary.");
    }
  }, [projectId]);

  useEffect(() => {
    let alive = true;
    void getViewer().then(async (result) => {
      if (!alive) return;
      if (!result.user) {
        void navigate({ to: "/login" });
        return;
      }
      await load();
    });
    return () => {
      alive = false;
    };
  }, [navigate, load]);

  // Every review control goes through one server action; a saved correction
  // reloads the project, which re-applies corrections, coverage and summary.
  const onReviewSubmit = useCallback(
    async (request: ReviewRequest): Promise<{ ok: boolean; error?: string }> => {
      setReviewPending(request.requirementId.length > 0 ? request.requirementId : "add");
      setReviewError(null);
      try {
        const result = await applyReviewCorrection({ data: request });
        if (!result.ok) {
          const message = result.error ?? "Could not save that review action.";
          setReviewError(message);
          return { ok: false, error: message };
        }
        setNotice(`Review saved · ${ACTION_LABEL[request.action]}`);
        track("review_action", { action: request.action });
        await load();
        return { ok: true };
      } catch {
        const message = "Could not save that review action.";
        setReviewError(message);
        return { ok: false, error: message };
      } finally {
        setReviewPending(null);
      }
    },
    [load],
  );

  const onReviewUndo = useCallback(
    async (requirementId: string): Promise<{ ok: boolean; error?: string }> => {
      setReviewPending(requirementId);
      setReviewError(null);
      try {
        const result = await removeReviewCorrection({
          data: { projectId, requirementId },
        });
        if (!result.ok) {
          const message = result.error ?? "That correction could not be removed.";
          setReviewError(message);
          return { ok: false, error: message };
        }
        setNotice("Correction removed");
        track("review_action", { action: "undo" });
        await load();
        return { ok: true };
      } catch {
        const message = "That correction could not be removed.";
        setReviewError(message);
        return { ok: false, error: message };
      } finally {
        setReviewPending(null);
      }
    },
    [load, projectId],
  );

  async function onSaveText() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await saveTenderToProject({
        data: { projectId, text, pageSpans },
      });
      if (!result.ok) {
        setError(result.error ?? "Could not save this tender.");
        return;
      }
      setNotice(`Saved · ${result.saved ?? 0} requirements extracted`);
      setPreview(null);
      setPageSpans([]);
      await load();
    } catch {
      setError("Could not save this tender.");
    } finally {
      setBusy(false);
    }
  }

  // A dropped or chosen file is extracted server-side and previewed here; the
  // project itself only changes when the preview is saved.
  const onExtracted = useCallback((document: ExtractedDocument) => {
    setText(document.text);
    setPageSpans(document.pageSpans);
    setPreview(document);
    setPreviewCoverage(null);
    setError(null);
    setNotice(null);
    void scoreRows({
      data: {
        rows: document.parse.requirements.map((req) => ({
          quote: req.quote,
          category: req.category,
        })),
      },
    })
      .then((result) => setPreviewCoverage(result.results))
      .catch(() => setPreviewCoverage(null));
  }, []);

  // The outline is built server-side; the browser only saves the file.
  async function onExport() {
    setExporting(true);
    setActiveExport("md");
    setSummaryError(null);
    try {
      const result = await getProjectOutline({ data: { id: projectId } });
      if (!result.ok || !result.markdown) {
        setSummaryError(result.error ?? "Could not build the outline.");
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
      setNotice(`Exported · ${fileName}`);
      track("export", { format: "md" });
    } catch {
      setSummaryError("Could not build the outline.");
    } finally {
      setExporting(false);
      setActiveExport(null);
    }
  }

  // The Excel workbook and the Word skeleton are built server-side too, from
  // the same bundle as the Markdown outline, so all three agree.
  async function onExportBinary(kind: "xlsx" | "docx") {
    setExporting(true);
    setActiveExport(kind);
    setSummaryError(null);
    try {
      const result =
        kind === "xlsx"
          ? await getProjectXlsx({ data: { id: projectId } })
          : await getProjectDocx({ data: { id: projectId } });
      if (!result.ok || !result.base64) {
        setSummaryError(result.error ?? "Could not build that file.");
        return;
      }
      const fileName = result.fileName ?? `response.${kind}`;
      saveBytes(
        base64ToBytes(result.base64),
        fileName,
        kind === "xlsx" ? XLSX_MIME : DOCX_MIME,
      );
      setNotice(`Exported · ${fileName}`);
      track("export", { format: kind });
    } catch {
      setSummaryError("Could not build that file.");
    } finally {
      setExporting(false);
      setActiveExport(null);
    }
  }

  async function onRename() {
    if (nameDraft.trim().length === 0) return;
    setBusy(true);
    try {
      const result = await renameProject({
        data: { id: projectId, name: nameDraft },
      });
      if (!result.ok) {
        setError(result.error ?? "Could not rename the project.");
        return;
      }
      setRenaming(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!project) return;
    if (
      !window.confirm(
        `Delete “${project.name}”? Its saved matrix goes with it.`,
      )
    )
      return;
    setBusy(true);
    try {
      const result = await deleteProject({ data: { id: projectId } });
      if (!result.ok) {
        setError(result.error ?? "Could not delete the project.");
        return;
      }
      await navigate({ to: "/dashboard" });
    } finally {
      setBusy(false);
    }
  }

  const requirements = project?.requirements ?? [];
  const mandatory = requirements.filter(
    (r) => r.obligation === "Mandatory",
  ).length;

  // With no evidence items there is nothing to score against: the coverage
  // column and the fit score stay off the page.
  const hasEvidence = (project?.evidenceCount ?? 0) > 0;

  const savedRows = useMemo<MatrixRow[]>(
    () =>
      (project?.requirements ?? []).map((req) =>
        toSavedRow(
          req,
          hasEvidence ? project?.coverage?.[req.id] : undefined,
          compliance[req.id],
        ),
      ),
    [project, compliance, hasEvidence],
  );

  // Rejected and merged-away rows keep their quotes; the table shows them in
  // the excluded list so a reviewer can restore one.
  const excludedRows = useMemo<MatrixRow[]>(() => {
    const refs = new Map(
      (project?.requirements ?? []).map((req) => [req.id, req.ref]),
    );
    return (project?.excluded ?? []).map((req) =>
      toSavedRow(
        req,
        undefined,
        undefined,
        req.mergedInto ? (refs.get(req.mergedInto) ?? null) : null,
      ),
    );
  }, [project]);

  const reviewControl = useMemo<ReviewControl | undefined>(() => {
    if (!project) return undefined;
    return {
      projectId,
      counts: project.review,
      excluded: excludedRows,
      pending: reviewPending,
      error: reviewError,
      onSubmit: onReviewSubmit,
      onUndo: onReviewUndo,
    };
  }, [
    project,
    projectId,
    excludedRows,
    reviewPending,
    reviewError,
    onReviewSubmit,
    onReviewUndo,
  ]);

  const previewRows = useMemo<MatrixRow[]>(
    () =>
      (preview?.parse.requirements ?? []).map((req, index) => {
        const match = previewCoverage?.[index];
        return {
          key: req.id,
          ref: req.id,
          quote: req.quote,
          category: req.category,
          obligation: req.obligation,
          wordLimit: req.wordLimit,
          page: req.page,
          section: req.section,
          sectionNumber: req.sectionNumber,
          line: req.line,
          potentialDealbreaker: req.potentialDealbreaker,
          potentialDealbreakerReason: req.potentialDealbreakerReason,
          requirementType: req.requirementType,
          actor: req.actor,
          polarity: req.polarity,
          responseType: req.responseType,
          reviewStatus: req.reviewStatus,
          extractionReason: req.extractionReason,
          evaluationCriteria: req.evaluationCriteria,
          triggers: req.triggers,
          deadline: req.deadline
            ? (req.deadline.iso ?? req.deadline.raw)
            : null,
          deadlineTitle: req.deadline?.raw ?? null,
          coverage:
            hasEvidence && match
              ? {
                  score: match.score,
                  evidenceTitle: match.evidenceTitle,
                  evidenceType: match.evidenceType,
                  matchedTerms: match.matchedTerms,
                }
              : undefined,
        };
      }),
    [preview, previewCoverage, hasEvidence],
  );

  // An archived tender opens read-only: opening it never reopens it.
  const archived = project !== null && project.archivedAt !== null;

  return (
    <PageShell
      actions={
        <>
          <Link
            to="/evidence"
            className="btn btn-secondary btn-sm"
          >
            Evidence
          </Link>
          <Link
            to="/dashboard"
            className="btn btn-secondary btn-sm"
          >
            ← Dashboard
          </Link>
        </>
      }
    >
      {loading ? (
        <p className="font-mono text-[12px] text-soft">Loading project…</p>
      ) : !project ? (
        <div className="rounded-[2px] border border-ink bg-paper p-10 text-center">
          <p className="text-[15px] text-strong">Project not found.</p>
          <Link
            to="/dashboard"
            className="link-quiet mt-4 inline-block font-mono text-[11px] uppercase tracking-[0.16em] text-brand"
          >
            Back to dashboard
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
                Tender project
              </p>
              {renaming ? (
                <div className="mt-3 flex items-center gap-2">
                  <input
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    autoFocus
                    className="rounded-[2px] border border-rule bg-paper px-2 py-1.5 text-xl text-ink outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={() => void onRename()}
                    className="link-quiet font-mono text-[10px] uppercase tracking-[0.14em] text-brand hover:text-brand-hover"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(false)}
                    className="link-quiet font-mono text-[10px] uppercase tracking-[0.14em] text-soft hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <h1 className="mt-3 truncate text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                  {project.name}
                </h1>
              )}
              <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                {requirements.length} requirements · {mandatory} mandatory ·
                updated {project.updatedAt.slice(0, 10)}
              </p>
              <Fingerprints
                source={project.sourceFingerprint}
                matrix={project.matrixFingerprint}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRenaming(true);
                  setNameDraft(project.name);
                }}
                className="btn btn-secondary btn-sm"
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => void onDelete()}
                disabled={busy}
                className="btn btn-danger btn-sm"
              >
                Delete
              </button>
            </div>
          </div>

          {archived ? (
            <p
              role="status"
              className="mt-5 rounded-[2px] border border-warn-border bg-warn-bg px-3 py-2 text-[13px] leading-relaxed text-strong"
            >
              This tender is archived. It holds no active slot and cannot be edited or saved until
              it is reopened. <Link
                to="/dashboard"
                className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand underline decoration-brand underline-offset-4 hover:text-brand-hover"
              >
                Reopen it from the dashboard
              </Link>
              .
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="mt-5 font-mono text-[11px] text-brand"
            >
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="mt-5 font-mono text-[11px] text-brand">
              {notice}
            </p>
          ) : null}
          {summaryError ? (
            <div role="alert" className="mt-5 font-mono text-[11px] text-brand">
              <p>{summaryError}</p>
              {summaryError === EXPORT_LOCKED_MESSAGE ? (
                <Link
                  to="/pricing"
                  className="link-quiet mt-2 inline-flex min-h-10 items-center font-semibold underline underline-offset-2 sm:min-h-0"
                >
                  See plans and pricing
                </Link>
              ) : null}
            </div>
          ) : null}

          <SharePanel projectId={projectId} disabled={busy} />

          {summary ? (
            <ExecSummary
              summary={summary}
              onExport={() => void onExport()}
              onExportXlsx={() => void onExportBinary("xlsx")}
              onExportDocx={() => void onExportBinary("docx")}
              exporting={exporting}
              activeExport={activeExport}
            />
          ) : null}

          <section className="mt-8 rounded-[2px] border border-ink bg-paper p-4">
            <div className="mb-3 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.18em] text-soft">
              <span>tender text</span>
              <span>{text.length.toLocaleString()} chars</span>
            </div>
            <TenderUpload
              onExtracted={onExtracted}
              disabled={busy || archived}
              hint="or drop a file · PDF, DOCX, TXT · max 10 MB"
            />
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPageSpans([]);
              }}
              spellCheck={false}
              aria-label="Tender text for this project"
              placeholder="Paste the tender or RFP text here…"
              className="mt-3 h-48 w-full resize-y rounded-[2px] border border-rule bg-paper p-3 text-[13px] leading-relaxed text-strong outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void onSaveText()}
                disabled={busy || archived || text.trim().length === 0}
                className="btn btn-primary btn-md"
              >
                {busy ? "Saving…" : "Save & re-parse"}
              </button>
              <span className="font-mono text-[11px] text-muted">
                Same deterministic engine as the demo
              </span>
            </div>
          </section>

          {preview ? (
            <section className="mt-8" aria-label="Uploaded document preview">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-ink">
                    Uploaded document
                  </h2>
                  <p className="mt-1 truncate font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                    {preview.fileName} · {preview.parse.stats.requirements}{" "}
                    requirements found · not saved yet
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onSaveText()}
                  disabled={busy || archived || preview.parse.requirements.length === 0}
                  className="btn btn-primary btn-md"
                >
                  {busy ? "Saving…" : "Save to this project"}
                </button>
              </div>

              {preview.parse.capped ? (
                <p className="mt-3 rounded-[2px] border border-warn-border bg-warn-bg px-3 py-2 font-mono text-[11px] leading-relaxed text-warn">
                  Showing the first{" "}
                  {preview.parse.requirements.length.toLocaleString()} of{" "}
                  {preview.parse.totalFound.toLocaleString()} requirements; the
                  rest were cut at the safety limit. Split the tender into
                  sections to see them all.
                </p>
              ) : null}

              {preview.notes.length > 0 ? (
                <ul className="mt-3 space-y-1 font-mono text-[11px] text-warn">
                  {preview.notes.map((note) => (
                    <li key={note}>· {note}</li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-4">
                <MatrixPanel
                  rows={previewRows}
                  source={preview.text}
                  pageSpans={preview.pageSpans}
                  empty="No requirement language found in that document."
                />
              </div>
            </section>
          ) : null}

          <section className="mt-8" aria-label="Saved compliance matrix">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              Compliance matrix
            </h2>
            <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
              {requirements.length} requirements saved
            </p>

            <div className="mt-4">
              <MatrixPanel
                rows={savedRows}
                source={matrixSource}
                review={reviewControl}
                empty="No requirements saved yet: paste or upload the tender above and save."
              />
            </div>
          </section>
        </>
      )}
    </PageShell>
  );
}
