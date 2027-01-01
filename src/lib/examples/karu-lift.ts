/**
 * The public worked example: a real 93-page public advertisement tender,
 * shredded by the current parser on the server for every render.
 *
 * The extracted text (and the page starts from the PDF extraction) live in
 * `fixtures/`, nothing on the page is typed by hand: counts, category split,
 * writing effort, the first rows and both SHA-256 fingerprints all come from
 * running the parser over the stored text now.
 */

import { createServerFn } from "@tanstack/react-start";

import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import { matrixRowsFromParsed } from "~/lib/matrix/rederive";
import { parseTender } from "~/lib/parser";
import type { Category, Obligation, WritingEffort } from "~/lib/parser";

import { karuFiguresFromParse } from "./karu-figures";
import type { KaruLiftFigures } from "./karu-figures";

import karuPages from "../../../fixtures/karu-lift-tender.pages.json";
import karuText from "../../../fixtures/karu-lift-tender.txt?raw";

export const KARU_LIFT_PATH = "/examples/karu-lift-tender";
export const KARU_LIFT_SLUG = "karu-lift-tender";
/** The original file name of the uploaded public tender. */
export const KARU_LIFT_SOURCE_NAME =
  "KaRU-lib-Lift-tender-Document-for-advertisment..pdf";
/** How many rows the page shows; the demo produces the full matrix. */
export const EXAMPLE_ROW_LIMIT = 25;

export interface WorkedExampleRow {
  ref: string;
  quote: string;
  sourceLabel: string;
  category: Category;
  obligation: Obligation;
  wordLimit: number | null;
  potentialDealbreaker: boolean;
  potentialDealbreakerReason: string | null;
  requirementType?: string;
  actor?: string;
  polarity?: string;
}

export interface WorkedExample {
  pages: number;
  characters: number;
  words: number;
  requirements: number;
  totalFound: number;
  capped: boolean;
  dealbreakers: number;
  byCategory: Record<Category, number>;
  byObligation: Record<Obligation, number>;
  withWordLimit: number;
  withDeadline: number;
  writingEffort: WritingEffort;
  sourceFingerprint: string;
  matrixFingerprint: string;
  rowsShown: number;
  rows: WorkedExampleRow[];
}

/** The one parse both the example page and the homepage proof band read. */
function parseKaruLift() {
  return parseTender(karuText, { pageSpans: karuPages.pageSpans });
}

let figuresCache: KaruLiftFigures | null = null;

/**
 * The worked-example figures from the parse of the stored tender text, cached
 * after the first call so every page that quotes a count reads the same parse.
 */
export function karuLiftFigures(): KaruLiftFigures {
  if (!figuresCache) {
    figuresCache = karuFiguresFromParse(parseKaruLift(), karuPages.pages);
  }
  return figuresCache;
}

export const getKaruLiftProof = createServerFn({ method: "GET" }).handler(
  async (): Promise<KaruLiftFigures> => karuLiftFigures(),
);

/** Server function: the example computed at request time, no account needed. */
export const getKaruLiftExample = createServerFn({ method: "GET" }).handler(
  async (): Promise<WorkedExample> => {
    const parsed = parseKaruLift();
    const rows = parsed.requirements.slice(0, EXAMPLE_ROW_LIMIT);

    return {
      pages: karuPages.pages,
      characters: parsed.stats.characters,
      words: parsed.stats.words,
      requirements: parsed.stats.requirements,
      totalFound: parsed.totalFound,
      capped: parsed.capped,
      dealbreakers: parsed.requirements.filter((row) => row.potentialDealbreaker).length,
      byCategory: parsed.stats.byCategory,
      byObligation: parsed.stats.byObligation,
      withWordLimit: parsed.stats.withWordLimit,
      withDeadline: parsed.stats.withDeadline,
      writingEffort: parsed.writingEffort,
      sourceFingerprint: fingerprintSource(karuText),
      // The same rows a saved project stores, so the hash matches the export.
      matrixFingerprint: fingerprintMatrix(matrixRowsFromParsed(parsed.requirements)),
      rowsShown: rows.length,
      rows: rows.map((row) => ({
        ref: row.id,
        quote: row.quote,
        sourceLabel: row.sourceLabel,
        category: row.category,
        obligation: row.obligation,
        wordLimit: row.wordLimit,
        potentialDealbreaker: row.potentialDealbreaker,
        potentialDealbreakerReason: row.potentialDealbreakerReason,
        requirementType: row.requirementType,
        actor: row.actor,
        polarity: row.polarity,
      })),
    };
  },
);
