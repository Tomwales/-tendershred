/**
 * Markdown "Response Outline" export.
 *
 * One deterministic function turns a saved matrix into a clean Markdown file:
 * fit score, the risk-ranked gap list, the full compliance matrix, and an
 * appendix for every evidence item the matrix leans on. No LLM, no network.
 */

import type { RequirementCompliance } from "~/lib/compliance/apply";
import type { MatchResult } from "~/lib/match";
import {
  fingerprintMatrix,
  fingerprintSource,
  normaliseQuote,
  normaliseSourceText,
} from "~/lib/fingerprint";
import { correctionLines, reviewCountsLine } from "~/lib/review/apply";
import type { EffectiveRequirement, ReviewSummary } from "~/lib/review/types";
import type { Evidence } from "~/lib/store/types";
import {
  ESTIMATED_WORDS_PER_REQUIREMENT,
  estimateWritingEffort,
  formatWords,
} from "~/lib/parser/effort";
import { locationLabel, sourceLabel } from "~/lib/parser/provenance";
import { buildExecutiveSummary, coverageBand } from "./summary";
import type { ExecutiveSummary, SummaryRequirement } from "./summary";

export interface OutlineInput {
  projectName: string;
  /** Tender text the matrix was built from, hashed, never quoted in full. */
  sourceText: string;
  /** The effective matrix: stored rows with review corrections applied. */
  requirements: SummaryRequirement[];
  coverage: Record<string, MatchResult>;
  evidence: Evidence[];
  generatedAt: Date;
  /** Verdicts from the account's compliance profile, keyed by requirement id. */
  compliance?: Record<string, RequirementCompliance>;
  /** The reviewer's corrections, so the export says what changed and what was removed. */
  review?: ReviewSummary;
}

const DASH = "·";

/** How a verdict reads in the export. Plain words, no jargon. */
const VERDICT_LABEL: Record<RequirementCompliance["verdict"], string> = {
  met: "Met",
  expiring_soon: "Expiring soon",
  expired: "Expired",
  not_met: "Not met",
  needs_answer: "Needs answer",
};

/** The honesty paragraph from the spec. Never soften it. */
const COMPLIANCE_NOTE =
  'A "Met" means you told us you hold this, with the reference and expiry you entered. We do ' +
  "not verify certificates with the issuer. A wrong fact produces a wrong verdict: the matrix " +
  "quotes the tender, it does not audit you.";

/** One table cell: no newlines, no unescaped pipes. */
function cell(value: string): string {
  return value.replace(/\r?\n+/g, " ").replace(/\|/g, "\\|").trim();
}

function deadlineOf(requirement: SummaryRequirement): string {
  return requirement.deadlineIso ?? requirement.deadlineRaw ?? DASH;
}

/** "page 12 · 4. Evaluation criteria · line 340", or a dash when unrecorded. */
function locationOf(requirement: SummaryRequirement): string {
  const label = locationLabel(requirement);
  return label === "location not recorded" ? DASH : label;
}

function timestamp(date: Date): string {
  const iso = date.toISOString().slice(0, 16).replace("T", " ");
  return `${iso} UTC`;
}

/** File name safe for any OS: lowercase, hyphenated, dated. */
export function outlineFileName(projectName: string, generatedAt: Date): string {
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "tender";
  return `tendershred-response-outline-${slug}-${generatedAt.toISOString().slice(0, 10)}.md`;
}

export function buildResponseOutline(input: OutlineInput): string {
  const { projectName, sourceText, requirements, coverage, evidence, generatedAt } = input;
  const compliance = input.compliance ?? {};
  const summary: ExecutiveSummary = buildExecutiveSummary(
    requirements,
    coverage,
    generatedAt,
    compliance,
  );
  const sourceFingerprint = fingerprintSource(sourceText);
  const matrixFingerprint = fingerprintMatrix(requirements);
  const normalisedSource = normaliseSourceText(sourceText);
  const lines: string[] = [];

  lines.push(`# Response Outline: ${projectName}`, "");
  lines.push(`Generated ${timestamp(generatedAt)} by TenderShred.`, "");

  lines.push("## Fingerprints", "");
  lines.push(`- **Source text (SHA-256, layout normalised):** \`${sourceFingerprint}\``);
  lines.push(`- **Compliance matrix (SHA-256):** \`${matrixFingerprint}\``);
  lines.push(
    "- Same document, same matrix: the source hash covers the tender text with line breaks, " +
      "repeated spaces, curly quotes and dashes folded to one canonical form; the matrix hash " +
      "covers every row's reference, verbatim quote, category, obligation, word limit, deadline " +
      "and source location, plus, for a row a reviewer corrected, its review status, requirement " +
      "type, actor, response type and risk flag. Re-hash the document and the matrix and compare: " +
      "a different hash means this matrix was not built from that text, or a reviewer has changed it.",
  );
  lines.push("");

  lines.push("## Executive summary", "");
  lines.push(`- **Fit score:** ${summary.fitScore}%`);
  lines.push(
    `- **Coverage:** ${summary.counts.covered} covered · ${summary.counts.partial} partial · ${summary.counts.gap} gaps ` +
      `across ${summary.total} requirements (${summary.mandatory} mandatory)`,
  );
  lines.push(
    `- **Method:** coverage weighted ×${summary.weights.mandatory} for mandatory requirements, ` +
      `×${summary.weights.desirable} for desirable.`,
  );
  if (requirements.length > 0) {
    const effort = estimateWritingEffort(requirements);
    lines.push(
      `- **Estimated writing effort:** ~${formatWords(effort.total)} words ` +
        `(${formatWords(effort.stated)} stated, plus ~${formatWords(effort.estimated)} estimated at ` +
        `~${ESTIMATED_WORDS_PER_REQUIREMENT} words for each of the ${effort.estimatedCount} mandatory ` +
        `requirements that state no limit).`,
    );
    const dealbreakers = requirements.filter((requirement) => requirement.potentialDealbreaker === true);
    lines.push(
      `- **Potential dealbreakers:** ${dealbreakers.length} flagged` +
        (dealbreakers.length > 0
          ? ` (${dealbreakers.map((requirement) => requirement.ref).join(", ")})`
          : "") +
        ".",
    );
  }
  if (summary.hasCompliance) {
    lines.push(
      `- **Compliance profile:** ${summary.compliance.met} met · ` +
        `${summary.compliance.expiring_soon} expiring soon · ${summary.compliance.expired} expired · ` +
        `${summary.compliance.not_met} not met · ${summary.compliance.needs_answer} need an answer`,
    );
  }
  lines.push("");

  lines.push("## Risk-ranked gaps", "");
  if (summary.gaps.length === 0) {
    lines.push("_No mandatory gaps: every mandatory requirement is covered._", "");
  } else {
    summary.gaps.forEach((gap, index) => {
      const meta = [gap.category, `${gap.score}%`];
      if (gap.deadlineLabel) meta.push(gap.deadlineLabel);
      if (gap.wordLimit !== null) meta.push(`${gap.wordLimit}-word cap`);
      lines.push(`${index + 1}. **${gap.ref}**: ${meta.join(" · ")}`);
      lines.push(`   > ${cell(gap.quote)}`);
      lines.push(`   ${gap.reason}`);
      lines.push("");
    });
  }

  lines.push("## Compliance matrix", "");
  if (requirements.length === 0) {
    lines.push("_No requirements have been parsed for this project yet._", "");
  } else {
    lines.push(
      "| ID | Verbatim quote | Source | Category | Obligation | Word limit | Deadline | Coverage | Covering evidence |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    );
    for (const requirement of requirements) {
      const match = coverage[requirement.id];
      const score = match?.score ?? 0;
      const band = coverageBand(score);
      lines.push(
        `| ${requirement.ref} | ${cell(requirement.quote)} | ${cell(locationOf(requirement))} | ` +
          `${requirement.category} | ` +
          `${requirement.obligation} | ${requirement.wordLimit === null ? DASH : requirement.wordLimit} | ` +
          `${deadlineOf(requirement)} | ${score}% ${band} | ` +
          `${match?.evidenceTitle ? cell(match.evidenceTitle) : DASH} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Evidence appendix", "");
  const cited = new Map<string, { title: string; type: string; refs: string[] }>();
  for (const requirement of requirements) {
    const match = coverage[requirement.id];
    if (!match?.evidenceId) continue;
    const existing = cited.get(match.evidenceId);
    if (existing) existing.refs.push(`${requirement.ref} (${match.score}%)`);
    else
      cited.set(match.evidenceId, {
        title: match.evidenceTitle ?? "Untitled evidence",
        type: match.evidenceType ?? "other",
        refs: [`${requirement.ref} (${match.score}%)`],
      });
  }

  if (cited.size === 0) {
    lines.push("_No evidence item is cited: nothing in the library covers this matrix._", "");
  } else {
    const byId = new Map(evidence.map((item) => [item.id, item]));
    const entries = [...cited.entries()].sort((a, b) => a[1].title.localeCompare(b[1].title));
    for (const [id, entry] of entries) {
      const item = byId.get(id);
      lines.push(`### ${entry.title}`, "");
      lines.push(`- id: \`${id}\` · type: ${entry.type}`);
      lines.push(`- tags: ${item && item.tags.length > 0 ? item.tags.join(", ") : DASH}`);
      lines.push(`- covers: ${entry.refs.join(", ")}`);
      lines.push("");
    }
  }

  const unused = evidence.filter((item) => !cited.has(item.id));
  if (unused.length > 0) {
    lines.push(`_Not cited: ${unused.map((item) => item.title).join(", ")}._`, "");
  }

  lines.push("## Audit appendix: every requirement, with its source location", "");
  if (requirements.length === 0) {
    lines.push("_No requirements to audit: the matrix is empty._", "");
  } else {
    lines.push(
      `Every row of the matrix, in document order, with the verbatim quote it was taken from and ` +
        `where that quote sits in the source: page (PDF uploads), section heading and line. ` +
        `\`in source: yes\` means the quote was found again in the text hashed above, so the row ` +
        `is traceable to this document.`,
      "",
    );
    for (const requirement of requirements) {
      const meta = [
        requirement.category,
        requirement.obligation,
        requirement.wordLimit === null ? null : `${requirement.wordLimit}-word cap`,
        requirement.deadlineIso ?? requirement.deadlineRaw,
      ].filter((part): part is string => Boolean(part));
      const found = normalisedSource.includes(normaliseQuote(requirement.quote));
      lines.push(`### ${requirement.ref}`, "");
      lines.push(`- ${meta.join(" · ")}`);
      lines.push(`- location: ${locationLabel(requirement)}`);
      if (requirement.sectionNumber) {
        lines.push(`- source label: ${sourceLabel(requirement)}`);
      }
      lines.push(
        `- dealbreaker: ${requirement.potentialDealbreaker === true ? (requirement.potentialDealbreakerReason ?? "yes") : "no"}`,
      );
      lines.push(`- in source: ${found ? "yes" : "NO: quote not found in the hashed text"}`);
      lines.push("");
      lines.push(`> ${requirement.quote.replace(/\r?\n+/g, " ").trim()}`);
      lines.push("");
    }
  }

  lines.push("## Compliance appendix: every requirement, with its verdict", "");
  if (requirements.length === 0) {
    lines.push("_No requirements to evaluate: the matrix is empty._", "");
  } else {
    lines.push(
      "One line per requirement: the verdict from the account's compliance profile, the fact that " +
        "answered it, the reference recorded against that fact, and its expiry.",
      "",
    );
    lines.push(`> ${COMPLIANCE_NOTE}`, "");
    for (const requirement of requirements) {
      const entry = compliance[requirement.id];
      const meta = [
        entry ? VERDICT_LABEL[entry.verdict] : "Needs answer",
        entry?.factLabel ?? "no matching fact type",
        entry?.reference ? `ref ${cell(entry.reference)}` : "no reference",
        entry?.expiresAt ? `expires ${entry.expiresAt}` : "no expiry",
      ];
      lines.push(`- **${requirement.ref}**: ${meta.join(" · ")}`);
    }
    lines.push("");
  }

  const review = input.review;
  if (review && review.corrections.length > 0) {
    lines.push("## Review corrections", "");
    lines.push(
      "What a reviewer changed about the parsed matrix. The parser's rows are never edited: the " +
        "verbatim quote and source location stand, and the correction sits beside them.",
      "",
    );
    lines.push(`- **Review progress:** ${reviewCountsLine(review.counts)}`);
    lines.push(`- **Rows in the matrix:** ${review.counts.active} of ${review.counts.total}`);
    lines.push("");
    for (const line of correctionLines({ rows: requirements as EffectiveRequirement[], excluded: review.excluded, corrections: review.corrections })) lines.push(`- ${cell(line)}`);
    lines.push("");

    if (review.excluded.length > 0) {
      lines.push("### Rows removed from the matrix by a reviewer", "");
      lines.push(
        "Each of these is out of the matrix above. Its verbatim quote is kept here, so nothing " +
          "the tender said disappears without a record.",
        "",
      );
      for (const row of review.excluded) {
        const how = row.mergedInto ? "merged into another row" : "rejected";
        lines.push(`- **${row.ref}** (${how}): ${cell(row.quote)}`);
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
