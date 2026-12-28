/**
 * Re-deriving a saved matrix from the tender text it was built from.
 *
 * A matrix is a snapshot of what the parser said on the day it was saved. When
 * the parser learns something new, a dealbreaker rule, a word-limit pattern, 
 * every project saved before that change would keep showing the old answer,
 * including the stale "DEALBREAKERS: 0" the demo project used to show.
 *
 * So each project carries the parser version its matrix was built with, and a
 * project whose stamp is behind the current `PARSER_VERSION` is re-parsed from
 * its own stored source text the next time it is opened. Deterministic: same
 * text, same version, same matrix.
 *
 * What a re-derive must never lose:
 *   - the row id, so anything keyed on a row (a user's compliance answer, notes,
 *     status) stays attached to the requirement it belongs to;
 *   - the PDF page, which came from the extraction and not from the rules, so a
 *     row that matches keeps the page it was saved with when the re-run has none;
 *   - any field on the stored row the parser does not produce, which is by
 *     definition something the user put there.
 *
 * Rows are matched back to stored rows by their verbatim quote, the quote is
 * the one thing about a requirement the parser copies rather than derives, so an
 * exact match is the safest possible identity check. Rows the current parser no
 * longer finds are dropped: the matrix is today's answer, not a union of every
 * answer it has ever given.
 */

import { parseTender } from "~/lib/parser";
import type { ParsedRequirement } from "~/lib/parser/types";
import { PARSER_VERSION } from "~/lib/parser/version";
import { applyCorrections } from "~/lib/review/apply";
import type { EffectiveMatrix, EffectiveRequirement } from "~/lib/review/types";
import type { Project, RequirementWrite, Store, StoredRequirement } from "~/lib/store/types";

export { PARSER_VERSION };

/** One parsed requirement in the shape the store writes. */
function toWrite(parsed: ParsedRequirement, ordinal: number): RequirementWrite {
  return {
    ordinal,
    ref: parsed.id,
    quote: parsed.quote,
    category: parsed.category,
    obligation: parsed.obligation,
    wordLimit: parsed.wordLimit,
    deadlineRaw: parsed.deadline?.raw ?? null,
    deadlineIso: parsed.deadline?.iso ?? null,
    line: parsed.line,
    page: parsed.page,
    section: parsed.section,
    sectionNumber: parsed.sectionNumber,
    requirementType: parsed.requirementType,
    actor: parsed.actor,
    polarity: parsed.polarity,
    responseType: parsed.responseType,
    reviewStatus: parsed.reviewStatus,
    extractionReason: parsed.extractionReason,
    evaluationCriteria: parsed.evaluationCriteria,
    potentialDealbreaker: parsed.potentialDealbreaker,
    potentialDealbreakerReason: parsed.potentialDealbreakerReason,
    triggers: parsed.triggers,
    markers: parsed.markers,
  };
}

/** The parser's rows, ready to write, with no ids, used by a fresh save. */
export function matrixRowsFromParsed(parsed: ParsedRequirement[]): RequirementWrite[] {
  return parsed.map((requirement, index) => toWrite(requirement, index + 1));
}

/**
 * Today's rows, with each one re-attached to the stored row it came from.
 * Pure: same inputs, same output, no store involved.
 */
export function rederiveMatrix(
  stored: StoredRequirement[],
  parsed: ParsedRequirement[],
): RequirementWrite[] {
  // A queue per quote, so a duplicated quote can never steal the same stored row
  // twice. (The parser de-duplicates quotes, so this is belt and braces.)
  const byQuote = new Map<string, StoredRequirement[]>();
  for (const row of stored) {
    const bucket = byQuote.get(row.quote);
    if (bucket) bucket.push(row);
    else byQuote.set(row.quote, [row]);
  }

  return parsed.map((requirement, index) => {
    const fresh = toWrite(requirement, index + 1);
    const bucket = byQuote.get(requirement.quote);
    const match = bucket && bucket.length > 0 ? bucket.shift() : undefined;
    if (!match) return fresh;

    // Everything the parser does not own is the user's, and stays.
    const { id, projectId: _projectId, ...kept } = match;
    return {
      ...kept,
      ...fresh,
      id,
      page: fresh.page ?? kept.page ?? null,
    };
  });
}

export interface MatrixRefresh {
  project: Project;
  /**
   * The effective matrix: the stored rows with the project's review corrections
   * applied (added and split rows in, rejected and merged-away rows out). The
   * parsed rows themselves are never edited.
   */
  requirements: EffectiveRequirement[];
  /** The corrections applied, with the rows they took out of the matrix. */
  matrix: EffectiveMatrix;
  /** True when the stored matrix was rewritten from the source text. */
  rederived: boolean;
}

/**
 * Bring a saved project's matrix up to date with the current parser.
 *
 * Cheap on the normal path: a project already stamped with the current version
 * is read and returned untouched. Callers should use the returned project and
 * requirements rather than the ones they passed in.
 *
 * Corrections are applied after the re-derive, never before: a re-derive
 * rewrites the parsed rows from the text (keeping row ids), and the stored
 * corrections are laid back on top by row id, so a reviewer's decision survives
 * a parser upgrade.
 */
export async function refreshProjectMatrix(
  store: Store,
  project: Project,
): Promise<MatrixRefresh> {
  const stored = await store.requirements.listByProject(project.id);
  const corrections = await store.corrections.listByProject(project.id);
  const effective = (rows: StoredRequirement[]): MatrixRefresh => {
    const matrix = applyCorrections(rows, corrections);
    return { project, requirements: matrix.rows, matrix, rederived: false };
  };

  if (project.parserVersion === PARSER_VERSION) return effective(stored);

  const parsed = project.sourceText.trim().length === 0 ? [] : parseTender(project.sourceText).requirements;

  // A re-run that finds nothing in a tender that has rows is not a matrix worth
  // writing: keep what is stored and leave the stamp alone, so a later open (or
  // a fixed parser) tries again rather than silently emptying the project.
  if (parsed.length === 0 && stored.length > 0) return effective(stored);

  const rows = await store.requirements.replaceForProject(
    project.id,
    rederiveMatrix(stored, parsed),
  );
  const stamped = await store.projects.setParserVersion(
    project.id,
    project.userId,
    PARSER_VERSION,
  );
  const matrix = applyCorrections(rows, corrections);
  return {
    project: stamped ?? project,
    requirements: matrix.rows,
    matrix,
    rederived: true,
  };
}
