import { Link, createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Cpu,
  Download,
  FileText,
  Fingerprint,
  Quote,
  Save,
} from "lucide-react";

import { MatrixPanel } from "~/components/matrix-panel";
import { SiteHeader } from "~/components/site-header";
import { SOLUTIONS, SOLUTIONS_HUB } from "~/lib/solutions";
import type { MatrixRow } from "~/components/matrix-table";
import { ChangesDetected } from "~/components/changes-detected";
import { SiteFooter } from "~/components/site-footer";
import { TenderUpload } from "~/components/tender-upload";
import type { ExtractedDocument } from "~/components/tender-upload";
import { diffMatrices, scopeDiff } from "~/lib/amendments/diff";
import type { AmendmentDiff, DiffScope } from "~/lib/amendments/diff";
import { track } from "~/lib/analytics/client";
import { getViewer } from "~/lib/auth/actions";
import type { Viewer } from "~/lib/auth/actions";
import { getKaruLiftProof } from "~/lib/examples/karu-lift";
import { DOCX_MIME, XLSX_MIME, saveBytes } from "~/lib/export/download";
import { buildResponseSkeletonDocx, docxFileName } from "~/lib/export/docx";
import { buildBidReadyXlsx, xlsxFileName } from "~/lib/export/xlsx";
import { fingerprintSource } from "~/lib/fingerprint";
import type { PageSpan, ParseResult, ParsedRequirement } from "~/lib/parser";
import { listProjects, saveTenderToProject } from "~/lib/projects";
import type { ProjectSummary } from "~/lib/projects";
import { SAMPLE_AMENDMENT, SAMPLE_TENDER } from "~/lib/sample-tender";
import { HOME_JSON_LD, seoHead } from "~/lib/seo";
import { shredTender } from "~/lib/shred";
import { buildResponseOutline, outlineFileName } from "~/lib/summary/outline";
import type { SummaryRequirement } from "~/lib/summary/summary";

export const Route = createFileRoute("/")({
  head: () =>
    seoHead({
      path: "/",
      title: "TenderShred: turn long tenders into a sourced compliance review",
      description:
        "Paste a tender or drop a PDF and get a sourced compliance matrix in seconds: each extracted requirement with its verbatim quote, section, line and PDF page, dealbreaker flags, writing effort and a coverage score. No signup for the demo.",
      og: true,
      jsonLd: [HOME_JSON_LD],
    }),
  // The proof band's numbers come from the same parse as /examples/karu-lift-tender.
  loader: async () => await getKaruLiftProof(),
  component: Home,
});

/**
 * Trust bar copy. Each line is a claim about shipped behaviour:
 * the parser is pure code (src/lib/parser), both hashes are written by
 * src/lib/summary/outline.ts, src/lib/export/xlsx.ts and src/lib/export/docx.ts,
 * quotes are verbatim slices with line/section provenance, and the 28-fact
 * catalogue is evaluated per requirement by src/lib/compliance/apply.ts.
 */
const TRUST_CLAIMS = [
  {
    icon: Cpu,
    title: "Deterministic engine",
    body: "Same tender text in, same matrix out. Every time, on every machine.",
  },
  {
    icon: Fingerprint,
    title: "SHA-256 fingerprints",
    body: "The source text and the matrix are hashed and printed in every matrix export: Markdown, Excel, Word.",
  },
  {
    icon: Quote,
    title: "Verbatim quotes",
    body: "Each extracted requirement keeps its quote word for word, with the section and line it came from.",
  },
  {
    icon: BadgeCheck,
    title: "28 compliance facts",
    body: "Your compliance profile is checked against each requirement: Met, Expiring soon, Expired, Not met or Needs answer.",
  },
] as const;

/** The buyer types the matrix is built around, each linked to its solutions page. */
const BUILT_FOR: { label: string; to: string }[] = [
  "Public-sector health",
  "Local government",
  "Construction & facilities",
  "IT & digital services",
  "Professional services",
  "Education",
].map((label) => {
  if (label === "Professional services") return { label, to: SOLUTIONS_HUB.path };
  const page = SOLUTIONS.find((item) => item.label === label);
  return { label, to: page?.path ?? SOLUTIONS_HUB.path };
});

/** Stated limits: the honest block under the trust cards. */
const LIMITS = [
  {
    title: "It does not verify your certificates with the issuer.",
    body: "\u201cMet\u201d means the account holder recorded that fact, with that reference and that expiry.",
  },
  {
    title: "It does not write your response.",
    body: "It extracts what the tender asks and checks it against your profile.",
  },
  {
    title: "It is a single-user workspace.",
    body: "One seat, no invitations, no SSO.",
  },
] as const;

const formatCount = (value: number) => value.toLocaleString("en-US");

type WorkbenchTab = "input" | "matrix";
type ExportKind = "md" | "xlsx" | "docx";

/** The export model reads this shape; map the live parse onto it. */
function toSummaryRequirements(rows: ParsedRequirement[]): SummaryRequirement[] {
  return rows.map((row) => ({
    id: row.id,
    ref: row.id,
    quote: row.quote,
    category: row.category,
    obligation: row.obligation,
    wordLimit: row.wordLimit,
    deadlineRaw: row.deadline?.raw ?? null,
    deadlineIso: row.deadline?.iso ?? null,
    page: row.page,
    section: row.section,
    sectionNumber: row.sectionNumber,
    line: row.line,
    potentialDealbreaker: row.potentialDealbreaker,
    potentialDealbreakerReason: row.potentialDealbreakerReason,
    requirementType: row.requirementType,
    actor: row.actor,
    polarity: row.polarity,
    responseType: row.responseType,
    reviewStatus: row.reviewStatus,
    extractionReason: row.extractionReason,
    evaluationCriteria: row.evaluationCriteria,
  }));
}

function Home() {
  const proof = Route.useLoaderData();
  const [text, setText] = useState(SAMPLE_TENDER);
  const [result, setResult] = useState<ParseResult | null>(null);
  // The exact text the current matrix was parsed from, what the source viewer shows.
  const [matrixSource, setMatrixSource] = useState(SAMPLE_TENDER);
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<WorkbenchTab>("matrix");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const workbenchRef = useRef<HTMLDivElement>(null);

  // Export dropdown state.
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  // Save-to-project state. The demo stays un-gated; saving is the only part
  // that needs an account.
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [target, setTarget] = useState("new");
  const [newProjectName, setNewProjectName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{
    id: string;
    name: string;
    count: number;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    try {
      const result = await listProjects();
      setProjects(result.projects);
    } catch {
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void getViewer().then(async (result) => {
      if (!alive) return;
      setViewer(result.user);
      if (result.user) await loadProjects();
    });
    return () => {
      alive = false;
    };
  }, [loadProjects]);

  // Close the export menu on an outside click or Escape.
  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExportOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

  // Page spans from an uploaded PDF, so saved rows keep their page numbers.
  const [pageSpans, setPageSpans] = useState<PageSpan[]>([]);

  const saveToProject = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    setSaved(null);
    try {
      const result = await saveTenderToProject({
        data: {
          projectId: target === "new" ? undefined : target,
          name: newProjectName,
          text,
          pageSpans,
        },
      });
      if (!result.ok || !result.projectId) {
        setSaveError(result.error ?? "Could not save to the project.");
        return;
      }
      setSaved({
        id: result.projectId,
        name: result.projectName ?? "Project",
        count: result.saved ?? 0,
      });
      setNewProjectName("");
      await loadProjects();
    } catch {
      setSaveError("Could not save to the project.");
    } finally {
      setSaving(false);
    }
  }, [target, newProjectName, text, pageSpans, loadProjects]);

  const shred = useCallback(async (input: string): Promise<boolean> => {
    setPending(true);
    setError(null);
    try {
      const parsed = await shredTender({ data: { text: input } });
      setResult(parsed);
      setMatrixSource(input);
      setPageSpans([]);
      return true;
    } catch {
      setError("The parser could not be reached. Try again.");
      return false;
    } finally {
      setPending(false);
    }
  }, []);

  const shredAndShow = useCallback(
    async (input: string) => {
      const ok = await shred(input);
      if (ok) {
        setTab("matrix");
        track("demo_shred", { input: "text" });
      }
    },
    [shred],
  );

  // An uploaded document arrives already parsed by the server; keep its
  // extraction notes alongside the parser's own.
  const onExtracted = useCallback((document: ExtractedDocument) => {
    setText(document.text);
    setSourceName(document.fileName);
    setError(null);
    setResult({
      ...document.parse,
      notes: [...document.notes, ...document.parse.notes],
    });
    setMatrixSource(document.text);
    setPageSpans(document.pageSpans);
    setTab("matrix");
    track("demo_shred", { input: document.kind });
  }, []);

  // Amendment / addenda diff checker. The baseline is always the matrix on
  // screen; the pasted or uploaded document is parsed by the same deterministic
  // engine and diffed against it.
  const [compareOpen, setCompareOpen] = useState(false);
  const [amendmentText, setAmendmentText] = useState("");
  const [amendmentName, setAmendmentName] = useState<string | null>(null);
  const [amendmentDiff, setAmendmentDiff] = useState<AmendmentDiff | null>(null);
  const [diffScope, setDiffScope] = useState<DiffScope>("revised");
  const [diffPending, setDiffPending] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);

  const compareAmendment = useCallback(
    async (input: string) => {
      if (!result) {
        setDiffError("Shred a tender first: the diff compares against the matrix on screen.");
        return;
      }
      setDiffPending(true);
      setDiffError(null);
      try {
        const parsed = await shredTender({ data: { text: input } });
        setAmendmentDiff(diffMatrices(result.requirements, parsed.requirements));
      } catch {
        setDiffError("The amendment could not be parsed. Try again.");
      } finally {
        setDiffPending(false);
      }
    },
    [result],
  );

  const onAmendmentExtracted = useCallback(
    (document: ExtractedDocument) => {
      setAmendmentText(document.text);
      setAmendmentName(document.fileName);
      setDiffError(null);
      if (!result) {
        setDiffError("Shred a tender first: the diff compares against the matrix on screen.");
        return;
      }
      setAmendmentDiff(diffMatrices(result.requirements, document.parse.requirements));
    },
    [result],
  );

  const scopedDiff = useMemo(
    () => (amendmentDiff ? scopeDiff(amendmentDiff, diffScope) : null),
    [amendmentDiff, diffScope],
  );

  // Parse the sample on first paint so the matrix is never empty.
  useEffect(() => {
    void shred(SAMPLE_TENDER);
  }, [shred]);

  const rows = useMemo<ParsedRequirement[]>(
    () => result?.requirements ?? [],
    [result],
  );

  const matrixRows = useMemo<MatrixRow[]>(
    () =>
      rows.map((req) => ({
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
        deadline: req.deadline ? (req.deadline.iso ?? req.deadline.raw) : null,
        deadlineTitle: req.deadline?.raw ?? null,
      })),
    [rows],
  );

  const stats = result?.stats;
  const dealbreakerCount = useMemo(
    () => rows.filter((row) => row.potentialDealbreaker).length,
    [rows],
  );
  const sourceFingerprint = useMemo(
    () => (result ? fingerprintSource(matrixSource) : null),
    [result, matrixSource],
  );

  const runExport = useCallback(
    async (kind: ExportKind) => {
      if (!result) return;
      setExportOpen(false);
      setExporting(kind);
      setExportError(null);
      try {
        const generatedAt = new Date();
        const projectName = sourceName ?? "tender.txt";
        const input = {
          projectName,
          sourceText: matrixSource,
          requirements: toSummaryRequirements(result.requirements),
          coverage: {},
          evidence: [],
          generatedAt,
        };
        if (kind === "md") {
          const markdown = buildResponseOutline(input);
          saveBytes(
            new TextEncoder().encode(markdown),
            outlineFileName(projectName, generatedAt),
            "text/markdown;charset=utf-8",
          );
        } else if (kind === "xlsx") {
          saveBytes(
            buildBidReadyXlsx(input),
            xlsxFileName(projectName, generatedAt),
            XLSX_MIME,
          );
        } else {
          saveBytes(
            buildResponseSkeletonDocx(input),
            docxFileName(projectName, generatedAt),
            DOCX_MIME,
          );
        }
        track("export", { format: kind });
      } catch {
        setExportError("The export could not be built. Try again.");
      } finally {
        setExporting(null);
      }
    },
    [result, sourceName, matrixSource],
  );

  const heroShred = useCallback(() => {
    workbenchRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (text.trim().length > 0) {
      setTab("matrix");
      void shred(text).then((ok) => {
        if (ok) track("demo_shred", { input: "text" });
      });
    } else {
      setTab("input");
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [text, shred]);

  return (
    <div className="min-h-dvh overflow-x-hidden bg-canvas text-heading">
      <SiteHeader viewer={viewer} active="demo" />

      <main className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <section className="relative isolate pb-6 pt-12 lg:pt-16">
          <div className="max-w-4xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[12.5px] font-medium text-body shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
              Deterministic engine · Same input, same matrix
            </p>
            <h1 className="mt-6 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-heading sm:text-5xl lg:text-[3.75rem]">
              Turn long tenders into a sourced compliance review.
            </h1>
            {/*
              The owner's line ends "with optional AI advice". The AI advisor is
              deferred and does not exist yet, so that clause returns when it ships.
            */}
            <p className="mt-5 max-w-2xl text-[16px] leading-[1.6] text-body">
              Extract supplier requirements, evaluation criteria, submission risks,
              and deadlines with verbatim source references. Review each row,
              compare amendments, and export a client-ready compliance matrix.
              Deterministic processing.
            </p>
            <p className="mt-3 text-[14px] font-medium text-heading">
              Built for independent bid consultants and solo bid leads.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={heroShred}
                className="btn-ui btn-ui-primary btn-ui-lg"
              >
                Shred Tender
                <ArrowRight aria-hidden className="btn-arrow h-4 w-4" />
              </button>
              <Link
                to="/examples/karu-lift-tender"
                className="btn-ui btn-ui-secondary btn-ui-lg"
              >
                See a Real Tender
              </Link>
            </div>
            <dl className="mt-8 grid max-w-2xl gap-y-3 border-t border-line pt-4 text-[12.5px] sm:grid-cols-3 sm:gap-x-6">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                  Engine
                </dt>
                <dd className="mt-0.5 text-body">Rule-based</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                  Verification
                </dt>
                <dd className="mt-0.5 text-body">SHA-256 fingerprint</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                  Retention
                </dt>
                <dd className="mt-0.5 text-body">Nothing stored unless you save</dd>
              </div>
            </dl>
          </div>

          <div id="demo" ref={workbenchRef} className="mt-10 scroll-mt-24 lg:mt-12">
            <div className="rounded-2xl border border-well-line bg-well p-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.04)]">
              {/* Toolbar: filename + live character count, view tabs, amendment diff */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText aria-hidden className="h-4 w-4 shrink-0 text-meta" />
                  <span
                    className="truncate font-mono text-[12px] text-body"
                    title={sourceName ?? "tender.txt"}
                  >
                    {sourceName ?? "tender.txt"}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-meta">
                    {text.length.toLocaleString()} chars
                  </span>
                </div>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCompareOpen((open) => !open);
                      setDiffError(null);
                    }}
                    aria-expanded={compareOpen}
                    aria-controls="amendment-panel"
                    className="btn-ui btn-ui-ghost btn-ui-sm"
                  >
                    Compare amendment
                  </button>
                  <div
                    role="tablist"
                    aria-label="Workbench view"
                    className="inline-flex items-center gap-0.5 rounded-lg border border-well-line bg-surface p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      id="workbench-tab-input"
                      aria-selected={tab === "input"}
                      aria-controls="workbench-panel-input"
                      onClick={() => setTab("input")}
                      className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12.5px] font-medium leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                        tab === "input"
                          ? "bg-ink text-white shadow-sm"
                          : "text-body hover:text-heading"
                      }`}
                    >
                      Input Text / Upload
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="workbench-tab-matrix"
                      aria-selected={tab === "matrix"}
                      aria-controls="workbench-panel-matrix"
                      onClick={() => setTab("matrix")}
                      className={`cursor-pointer rounded-md px-2.5 py-1.5 font-mono text-[12px] font-medium leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                        tab === "matrix"
                          ? "bg-ink text-white shadow-sm"
                          : "text-body hover:text-heading"
                      }`}
                    >
                      Compliance Matrix ({result ? result.requirements.length : 0})
                    </button>
                  </div>
                </div>
              </div>

              {sourceName === null ? (
                <p className="px-2 pb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-meta">
                  Sample tender: a fictional 2025 tender used for this demo, so its
                  deadlines have passed.
                </p>
              ) : null}

              {/* Workbench body */}
              <div className="rounded-xl border border-line bg-surface">
                {tab === "input" ? (
                  <div
                    id="workbench-panel-input"
                    role="tabpanel"
                    aria-labelledby="workbench-tab-input"
                    className="p-3 sm:p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <TenderUpload
                        onExtracted={onExtracted}
                        hint="PDF, DOCX, TXT · max 10 MB"
                        actionLabel="Upload PDF/DOCX/TXT"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setText(SAMPLE_TENDER);
                          setSourceName(null);
                          void shred(SAMPLE_TENDER);
                        }}
                        className="btn-ui btn-ui-secondary btn-ui-sm"
                      >
                        Load Sample
                      </button>
                      <button
                        type="button"
                        onClick={() => void shredAndShow(text)}
                        disabled={pending || text.trim().length === 0}
                        className="btn-ui btn-ui-primary btn-ui-sm ml-auto"
                      >
                        {pending ? "Shredding…" : "Shred Tender"}
                      </button>
                    </div>

                    <textarea
                      ref={textareaRef}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      spellCheck={false}
                      aria-label="Tender or RFP text"
                      placeholder="Paste the tender or RFP text here…"
                      className="mt-3 h-72 w-full resize-y rounded-lg border border-line bg-surface p-3.5 text-[14px] leading-relaxed text-strong outline-none placeholder:text-muted focus:border-rule focus:ring-2 focus:ring-ink/10"
                    />

                    <p className="mt-2 text-[12px] text-meta">
                      {error ? (
                        <span role="alert" className="text-brand">
                          {error}
                        </span>
                      ) : (
                        "Runs on the server · no model calls · the same text always gives the same matrix"
                      )}
                    </p>
                  </div>
                ) : (
                  <div
                    id="workbench-panel-matrix"
                    role="tabpanel"
                    aria-labelledby="workbench-tab-matrix"
                    className="p-3 sm:p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11px] text-meta">
                        {stats
                          ? `${stats.requirements} requirements extracted · ${stats.sentencesScanned} sentences scanned`
                          : "Awaiting input"}
                      </p>
                    </div>

                    {result?.capped ? (
                      <p className="mb-3 rounded-lg border border-warn-border bg-warn-bg px-3 py-2 text-[13px] leading-relaxed text-warn">
                        Showing the first {result.requirements.length.toLocaleString()}{" "}
                        of {result.totalFound.toLocaleString()} requirements; the rest
                        were cut at the safety limit. Split the tender into sections to
                        see them all.
                      </p>
                    ) : null}

                    {result?.notes.length ? (
                      <ul className="mb-3 space-y-1 text-[12px] text-warn">
                        {result.notes.map((note) => (
                          <li key={note}>· {note}</li>
                        ))}
                      </ul>
                    ) : null}

                    <MatrixPanel
                      rows={matrixRows}
                      source={matrixSource}
                      pageSpans={pageSpans}
                      stats={
                        stats
                          ? {
                              byCategory: stats.byCategory,
                              dealbreakers: dealbreakerCount,
                            }
                          : undefined
                      }
                      fingerprint={
                        sourceFingerprint ? { hash: sourceFingerprint } : null
                      }
                      actions={
                        <>
                          {viewer ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSaveOpen((open) => !open);
                                setSaveError(null);
                              }}
                              aria-expanded={saveOpen}
                              className="btn-ui btn-ui-secondary btn-ui-sm"
                            >
                              <Save aria-hidden className="h-3.5 w-3.5" />
                              {saveOpen ? "Close" : "Save to project"}
                            </button>
                          ) : (
                            <Link
                              to="/login"
                              className="btn-ui btn-ui-secondary btn-ui-sm"
                            >
                              Sign in to save
                            </Link>
                          )}

                          <div ref={exportRef} className="relative">
                            <button
                              type="button"
                              onClick={() => setExportOpen((open) => !open)}
                              disabled={!result || exporting !== null}
                              aria-haspopup="menu"
                              aria-expanded={exportOpen}
                              className="btn-ui btn-ui-secondary btn-ui-sm"
                            >
                              <Download aria-hidden className="h-3.5 w-3.5" />
                              {exporting ? "Preparing…" : "Export"}
                              <ChevronDown aria-hidden className="h-3.5 w-3.5" />
                            </button>
                            {exportOpen ? (
                              <div
                                role="menu"
                                aria-label="Export the matrix"
                                className="absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-line bg-surface p-1 shadow-[0_8px_28px_rgba(17,24,39,0.12)]"
                              >
                                {(
                                  [
                                    {
                                      kind: "xlsx",
                                      label: "Excel matrix",
                                      hint: "3-sheet workbook with audit and compliance tabs",
                                    },
                                    {
                                      kind: "docx",
                                      label: "Word skeleton",
                                      hint: "Response document grouped by category",
                                    },
                                    {
                                      kind: "md",
                                      label: "Markdown outline",
                                      hint: "Response outline with SHA-256 fingerprints",
                                    },
                                  ] as Array<{
                                    kind: ExportKind;
                                    label: string;
                                    hint: string;
                                  }>
                                ).map((item) => (
                                  <button
                                    key={item.kind}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => void runExport(item.kind)}
                                    className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left transition hover:bg-well focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                                  >
                                    <span className="text-[13px] font-medium text-heading">
                                      {item.label}
                                    </span>
                                    <span className="text-[11px] leading-snug text-meta">
                                      {item.hint}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </>
                      }
                      empty={
                        result
                          ? "No requirements match these filters."
                          : "Paste tender text or upload a file, then hit Shred Tender."
                      }
                    />

                    {exportError ? (
                      <p role="alert" className="mt-2 text-[12px] text-brand">
                        {exportError}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {saveOpen && viewer ? (
              <div className="card-elevated mt-3 p-4">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                      Save to
                    </span>
                    <select
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                      className="mt-1.5 block rounded-lg border border-line bg-surface px-2.5 py-2 text-[13px] text-heading outline-none focus:border-rule focus:ring-2 focus:ring-ink/10"
                    >
                      <option value="new">＋ New project</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {target === "new" ? (
                    <label className="block grow">
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                        Project name
                      </span>
                      <input
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        placeholder="e.g. NHS case management RFP"
                        className="mt-1.5 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-[13px] text-heading outline-none placeholder:text-muted focus:border-rule focus:ring-2 focus:ring-ink/10"
                      />
                    </label>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void saveToProject()}
                    disabled={saving}
                    className="btn-ui btn-ui-primary btn-ui-sm"
                  >
                    {saving ? "Saving…" : "Save"}
                  </button>
                </div>

                {saveError ? (
                  <p role="alert" className="mt-2 text-[12px] text-brand">
                    {saveError}
                  </p>
                ) : null}
                {saved ? (
                  <p className="mt-2 text-[12px] text-ok">
                    Saved {saved.count} requirements to {saved.name} ·{" "}
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: saved.id }}
                      className="underline underline-offset-4 hover:text-heading"
                    >
                      Open project
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}

            {compareOpen ? (
              <section
                id="amendment-panel"
                aria-label="Amendment / addenda diff checker"
                className="card-elevated mt-6 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-heading">
                      Amendment / addenda diff checker
                    </h2>
                    <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-body">
                      Paste the revised tender or an addendum. The same rule-based
                      parser reads it, and the two matrices are diffed row by row,
                      no model, so the same two documents always give the same
                      change log.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCompareOpen(false);
                      setAmendmentDiff(null);
                      setDiffError(null);
                    }}
                    className="btn-ui btn-ui-secondary btn-ui-sm"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                    This document is
                  </span>
                  <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-well p-0.5">
                    {(
                      [
                        { value: "revised", label: "Revised tender (full)" },
                        { value: "addendum", label: "Addendum only" },
                      ] as Array<{ value: DiffScope; label: string }>
                    ).map((option) => {
                      const active = diffScope === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setDiffScope(option.value)}
                          aria-pressed={active}
                          className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12.5px] font-medium leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                            active
                              ? "bg-ink text-white shadow-sm"
                              : "text-body hover:text-heading"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <textarea
                  value={amendmentText}
                  onChange={(e) => {
                    setAmendmentText(e.target.value);
                    setAmendmentName(null);
                    setAmendmentDiff(null);
                  }}
                  spellCheck={false}
                  aria-label="Revised tender or addendum text"
                  placeholder="Paste the revised tender, or the clarification addendum's changed clauses…"
                  className="mt-3 h-40 w-full resize-y rounded-lg border border-line bg-surface p-3 text-[14px] leading-relaxed text-strong outline-none placeholder:text-muted focus:border-rule focus:ring-2 focus:ring-ink/10"
                />

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void compareAmendment(amendmentText)}
                    disabled={
                      diffPending || !result || amendmentText.trim().length === 0
                    }
                    className="btn-ui btn-ui-primary btn-ui-sm"
                  >
                    {diffPending ? "Comparing…" : "Compare with current matrix"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAmendmentText(SAMPLE_AMENDMENT);
                      setAmendmentName(null);
                      void compareAmendment(SAMPLE_AMENDMENT);
                    }}
                    disabled={diffPending || !result}
                    className="btn-ui btn-ui-secondary btn-ui-sm"
                  >
                    Load sample amendment
                  </button>
                  <TenderUpload
                    onExtracted={onAmendmentExtracted}
                    hint="PDF, DOCX, TXT · max 10 MB"
                    actionLabel="Upload amendment"
                  />
                </div>

                {diffError ? (
                  <p role="alert" className="mt-3 text-[12px] text-brand">
                    {diffError}
                  </p>
                ) : null}

                {scopedDiff ? (
                  <div className="mt-4">
                    <ChangesDetected
                      diff={scopedDiff}
                      scope={diffScope}
                      beforeLabel={sourceName ?? "Current matrix"}
                      afterLabel={amendmentName ?? "Amended document"}
                    />
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>

          <p className="mt-4 text-[13.5px] leading-relaxed text-body">
            <span className="font-medium text-heading">
              Click any row and the original tender opens beside the matrix,
              scrolled to the sentence it came from, highlighted.
            </span>
          </p>

          <section aria-label="One real tender, checked in public" className="mt-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
              One real tender, checked in public
            </p>
            <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  figure: `${formatCount(proof.pages)} pages`,
                  label: "a public university advertisement tender",
                  detail: "the source text is stored and re-parsed on every visit",
                },
                {
                  figure: `${formatCount(proof.requirements)} requirements`,
                  label: "each with its verbatim quote",
                  detail: "section, line and PDF page attached",
                },
                {
                  figure: `${formatCount(proof.dealbreakers)} dealbreakers`,
                  label: "each with a named reason",
                  detail: "and the trigger phrase that flagged it",
                },
                {
                  figure: "2 SHA-256 hashes",
                  label: "source text and matrix",
                  detail: "printed in the Markdown, Excel and Word exports",
                },
              ].map((cell) => (
                <div key={cell.label} className="card-elevated p-5">
                  <dt className="font-mono text-[20px] font-semibold tracking-[-0.02em] tabular-nums text-heading">
                    {cell.figure}
                  </dt>
                  <dd className="mt-1.5 text-[13.5px] leading-relaxed text-body">
                    {cell.label}
                  </dd>
                  <dd className="mt-1 text-[12.5px] leading-relaxed text-meta">
                    {cell.detail}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px]">
              <Link
                to="/examples/karu-lift-tender"
                className="font-medium text-heading underline decoration-line underline-offset-4 transition hover:decoration-ink"
              >
                Open the worked example
              </Link>
            </p>
          </section>
        </section>

        <section aria-label="How the matrix can be checked" className="pt-16 lg:pt-20">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
            Check it, don&rsquo;t trust it
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-heading">
            Every claim is checkable in the output.
          </h2>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST_CLAIMS.map((claim) => {
              const Icon = claim.icon;
              return (
                <div key={claim.title} className="card-elevated p-5">
                  <dt className="text-[15px] font-semibold tracking-[-0.01em] text-heading">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-well text-heading">
                      <Icon aria-hidden className="h-4 w-4" />
                    </span>
                    <span className="mt-4 block">{claim.title}</span>
                  </dt>
                  <dd className="mt-1.5 text-[13.5px] leading-relaxed text-body">
                    {claim.body}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section aria-label="Limits, stated plainly" className="pt-14 lg:pt-20">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
            Limits, stated plainly
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-heading">
            What TenderShred does not do
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {LIMITS.map((limit) => (
              <li key={limit.title} className="card-elevated p-5">
                <p className="text-[15px] font-semibold tracking-[-0.01em] text-heading">
                  {limit.title}
                </p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-body">
                  {limit.body}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Pricing, in public" className="pt-14 lg:pt-20">
          <div className="card-elevated flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                Pricing, in public
              </p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-body">
                <span className="font-medium text-heading">
                  Free to try in the demo. $49 once for one tender. $199 a month for
                  5 active tenders, $499 a month for 15.
                </span>{" "}
                No sales call, no custom quote.
              </p>
            </div>
            <Link
              to="/pricing"
              className="btn-ui btn-ui-secondary btn-ui-sm shrink-0 self-start sm:self-auto"
            >
              See pricing
              <ArrowRight aria-hidden className="btn-arrow h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        <section aria-label="Built for" className="pt-14 lg:pt-20">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-8">
            <div className="shrink-0">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                Built for
              </h2>
              <p className="mt-1 text-[15px] text-body">
                The bid teams that rebuild this matrix by hand.
              </p>
            </div>
            <ul className="flex flex-wrap gap-2">
              {BUILT_FOR.map((buyer) => (
                <li key={buyer.label}>
                  <Link
                    to={buyer.to}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-[13.5px] font-medium text-body shadow-[0_1px_2px_rgba(17,24,39,0.04)] transition hover:-translate-y-px hover:border-rule hover:text-heading hover:shadow-[0_4px_12px_rgba(17,24,39,0.07)]"
                  >
                    {buyer.label}
                    <ArrowRight aria-hidden className="h-3.5 w-3.5 text-meta" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <SiteFooter maxWidth="max-w-7xl" />
    </div>
  );
}
