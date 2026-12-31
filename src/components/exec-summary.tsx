/** Executive summary block on the project page: fit score, counts, gap ranking. */

import { Link } from "@tanstack/react-router";

import type { VerdictCounts } from "~/lib/compliance/apply";
import type { ExecutiveSummary } from "~/lib/summary/summary";

const BAND_STYLE = {
  covered: "text-ok",
  partial: "text-warn",
  gap: "text-brand",
} as const;

/** Verdict order and colour on the summary strip. */
const VERDICT_ROWS: Array<{ key: keyof VerdictCounts; label: string; style: string }> = [
  { key: "met", label: "met", style: "text-ok" },
  { key: "expiring_soon", label: "expiring", style: "text-warn" },
  { key: "expired", label: "expired", style: "text-brand" },
  { key: "not_met", label: "not met", style: "text-brand" },
  { key: "needs_answer", label: "needs answer", style: "text-strong" },
];

function fitStyle(score: number): string {
  if (score >= 70) return "text-ok";
  if (score >= 40) return "text-warn";
  return "text-brand";
}

export function ExecSummary({
  summary,
  onExport,
  onExportXlsx,
  onExportDocx,
  exporting,
  activeExport,
  audience = "owner",
}: {
  summary: ExecutiveSummary;
  onExport: () => void;
  /** Bid-Ready Excel workbook. */
  onExportXlsx: () => void;
  /** Word response skeleton. */
  onExportDocx: () => void;
  exporting: boolean;
  /** Which download is running, so only that button says "Preparing…". */
  activeExport?: "md" | "xlsx" | "docx" | null;
  /**
   * "reader" is the share page: no link into the account, and the honesty line
   * speaks about the account holder rather than to them.
   */
  audience?: "owner" | "reader";
}) {
  const buttonClass =
    "btn btn-tint btn-md";
  return (
    <section
      aria-label="Executive summary"
      className="mt-8 rounded-[2px] border border-ink bg-paper"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Executive summary</h2>
          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
            mandatory weighted ×{summary.weights.mandatory} · desirable ×{summary.weights.desirable}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExport}
            disabled={exporting}
            className="btn btn-primary btn-md"
          >
            {activeExport === "md" ? "Preparing…" : "Export Response Outline"}
          </button>
          <button
            type="button"
            onClick={onExportXlsx}
            disabled={exporting}
            title="Compliance matrix workbook: matrix, audit appendix and fingerprints"
            className={buttonClass}
          >
            {activeExport === "xlsx" ? "Preparing…" : "Excel Matrix"}
          </button>
          <button
            type="button"
            onClick={onExportDocx}
            disabled={exporting}
            title="Word response skeleton: requirements grouped by category, with placeholders"
            className={buttonClass}
          >
            {activeExport === "docx" ? "Preparing…" : "Word Skeleton"}
          </button>
        </div>
      </div>

      {summary.empty ? (
        <p className="px-4 py-8 text-center font-mono text-[12px] text-soft">
          No requirements yet: save a tender above to see its fit score and risk-ranked gaps.
        </p>
      ) : !summary.hasEvidence ? (
        <div className="p-4">
          <div className="rounded-[2px] border border-hairline bg-paper p-4">
            {audience === "owner" ? (
              <>
                <p className="text-[15px] font-medium text-ink">
                  Add your company evidence to calculate coverage
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
                  Coverage and the risk-ranked gap list appear once the evidence library has at
                  least one item.
                </p>
                <Link
                  to="/evidence"
                  className="mt-3 inline-block font-mono text-[11px] uppercase tracking-[0.14em] text-brand underline decoration-brand underline-offset-4 transition hover:text-brand-hover"
                >
                  Open the evidence library
                </Link>
              </>
            ) : (
              <p className="text-[14px] leading-relaxed text-body">
                Coverage is not calculated for this tender yet: the account holder has not added
                any evidence items.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 p-4 sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)]">
          <div className="rounded-[2px] border border-hairline bg-paper p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Overall fit
            </p>
            <p
              className={`mt-2 font-mono text-5xl font-semibold tabular-nums ${fitStyle(summary.fitScore)}`}
            >
              {summary.fitScore}
              <span className="text-2xl">%</span>
            </p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
              {summary.mandatory} mandatory · {summary.desirable} desirable
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(["covered", "partial", "gap"] as const).map((band) => (
              <div key={band} className="rounded-[2px] border border-hairline bg-paper p-3">
                <p
                  className={`font-mono text-2xl font-semibold tabular-nums ${BAND_STYLE[band]}`}
                >
                  {summary.counts[band]}
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                  {band}
                </p>
                <p className="mt-2 font-mono text-[10px] text-muted">
                  {summary.mandatoryCounts[band]} mandatory
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary.empty || !summary.hasCompliance ? null : (
        <div className="border-t border-hairline px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Compliance profile verdicts
            </p>
            {audience === "owner" ? (
              <Link
                to="/profile"
                className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand transition hover:text-brand-hover"
              >
                Edit profile
              </Link>
            ) : null}
          </div>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {VERDICT_ROWS.map((row) => (
              <div key={row.key} className="rounded-[2px] border border-hairline bg-paper p-2.5">
                <p className={`font-mono text-xl font-semibold tabular-nums ${row.style}`}>
                  {summary.compliance[row.key]}
                </p>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
                  {row.label}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 font-mono text-[10px] leading-relaxed text-muted">
            {audience === "owner"
              ? "A “met” means you recorded the fact with its reference and expiry; we do not verify it with the issuer."
              : "A “met” means the account holder recorded that fact with its reference and expiry; TenderShred does not verify it with the issuer."}
          </p>
        </div>
      )}

      {summary.empty || !summary.hasEvidence ? null : (
        <div className="border-t border-hairline">
          <div className="flex items-center justify-between px-4 py-3 font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
            <span>Risk-ranked mandatory gaps</span>
            <span className="tabular-nums">{summary.gaps.length}</span>
          </div>
          {summary.gaps.length === 0 ? (
            <p className="px-4 pb-6 font-mono text-[12px] text-ok">
              Every mandatory requirement is covered, with no gaps to close.
            </p>
          ) : (
            <ol>
              {summary.gaps.map((gap, index) => (
                <li
                  key={gap.requirementId}
                  className="border-t border-hairline px-4 py-3 transition-colors hover:bg-panel"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono text-[12px] text-body">
                      <span className="text-muted tabular-nums">{index + 1}.</span> {gap.ref} ·{" "}
                      {gap.category}
                    </span>
                    <span
                      className={`font-mono text-[13px] font-semibold tabular-nums ${BAND_STYLE[gap.band]}`}
                    >
                      {gap.score}%
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink">
                    {gap.quote}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {gap.signals.map((signal) => (
                      <span
                        key={signal}
                        className="rounded-[2px] border border-rule px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-body"
                      >
                        {signal}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
