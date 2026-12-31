/**
 * Copy guard for the phase 3b wording rules:
 * - no live page claims every requirement is extracted;
 * - no live page says "Zero LLM Calls", "no LLM" or "no AI";
 * - the worked-example numbers in live copy are the parsed counts, never
 *   typed literals (blog.ts keeps its dated article figures, checked by the
 *   blog tests instead).
 */

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

import { karuFiguresFromParse, karuFigureStrings } from "./examples/karu-figures";
import type { KaruLiftFigures } from "./examples/karu-figures";
import { buildLlmsTxt } from "./llms";
import { parseTender } from "./parser";
import type { PageSpan } from "./parser";
import { solutionBySlug, solutionPages } from "./solutions";

const read = (relative: string): string =>
  readFileSync(new URL(relative, import.meta.url), "utf8");

/** Every TypeScript route file under src/routes, recursively. */
function routeSources(): { path: string; source: string }[] {
  const root = new URL("../routes/", import.meta.url);
  const found: { path: string; source: string }[] = [];
  const walk = (dir: URL) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = new URL(
        entry.name + (entry.isDirectory() ? "/" : ""),
        dir,
      );
      if (entry.isDirectory()) walk(child);
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        found.push({ path: child.pathname, source: readFileSync(child, "utf8") });
      }
    }
  };
  walk(root);
  return found;
}

/** Live copy modules outside src/routes that render page text. */
const COPY_MODULES = [
  "../components/site-footer.tsx",
  "./solutions.ts",
  "./comparisons.ts",
  "./llms.ts",
];

const BANNED_PHRASES: { pattern: RegExp; label: string }[] = [
  { pattern: /every requirement/i, label: '"every requirement"' },
  { pattern: /zero llm calls/i, label: '"Zero LLM Calls"' },
  { pattern: /no llm/i, label: '"no LLM"' },
  { pattern: /\bno ai\b/i, label: '"no AI"' },
];

describe("copy guard: live page copy", () => {
  test("no live route source uses a banned phrase", () => {
    const offenders: string[] = [];
    for (const { path, source } of routeSources()) {
      for (const { pattern, label } of BANNED_PHRASES) {
        if (pattern.test(source)) offenders.push(`${path}: ${label}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("no live copy module uses a banned phrase", () => {
    const offenders: string[] = [];
    for (const relative of COPY_MODULES) {
      const source = read(relative);
      for (const { pattern, label } of BANNED_PHRASES) {
        if (pattern.test(source)) offenders.push(`${relative}: ${label}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// The parsed worked-example figures, computed here from the stored tender text.
const karuPages = JSON.parse(
  read("../../fixtures/karu-lift-tender.pages.json"),
) as { pages: number; pageSpans: PageSpan[] };
const parsedKaru = parseTender(read("../../fixtures/karu-lift-tender.txt"), {
  pageSpans: karuPages.pageSpans,
});
const figures = karuFiguresFromParse(parsedKaru, karuPages.pages);
const strings = karuFigureStrings(figures);

const TYPED_COUNTS = /\b563\b|136,?750|\b547\b|93-page|93 page/;

describe("copy guard: worked-example numbers come from the parse", () => {
  test("the figures are the current parse", () => {
    expect(figures.pages).toBe(karuPages.pages);
    expect(figures.requirements).toBe(parsedKaru.stats.requirements);
    expect(figures.dealbreakers).toBe(
      parsedKaru.requirements.filter((row) => row.potentialDealbreaker).length,
    );
    expect(figures.mandatory + figures.desirable).toBe(figures.requirements);
  });

  test("llms.txt quotes the parsed counts, not typed ones", () => {
    const llms = buildLlmsTxt(figures);
    expect(llms).toContain(`${strings.requirements} requirements`);
    expect(llms).toContain(`${strings.dealbreakers} dealbreaker flags`);
    expect(llms).toContain(`${strings.pages}-page`);
    expect(llms).not.toContain("563");
    expect(llms).not.toContain("136,750");
  });

  test("llms.txt fills its tokens from whatever figures it is given", () => {
    const synthetic: KaruLiftFigures = {
      ...figures,
      pages: 77,
      requirements: 4321,
      dealbreakers: 9,
    };
    const llms = buildLlmsTxt(synthetic);
    expect(llms).toContain("77-page");
    expect(llms).toContain("4,321 requirements");
    expect(llms).toContain("9 dealbreaker flags");
    expect(llms).not.toContain("{{");
  });

  test("the solutions pages quote the parsed counts", () => {
    const education = solutionBySlug("education", strings);
    expect(education.seoTitle).not.toContain("{{");
    expect(education.metaDescription).toContain(
      `${strings.requirements} requirements`,
    );
    expect(education.metaDescription).toContain(`${strings.pages}-page`);
    expect(education.h1).toContain(strings.requirements);
    expect(JSON.stringify(education.sections)).toContain(
      `${strings.dealbreakers} potential dealbreakers`,
    );

    const health = solutionBySlug("public-sector-health", strings);
    expect(JSON.stringify(health.sections)).toContain(
      `${strings.requirements} requirements`,
    );

    for (const page of solutionPages(strings)) {
      expect(JSON.stringify(page)).not.toContain("{{");
    }
  });

  test("the solutions pages fill their tokens from the figures they are given", () => {
    const synthetic = { ...strings, pages: "77", requirements: "4,321", dealbreakers: "9" };
    const education = solutionBySlug("education", synthetic);
    expect(education.h1).toContain("77-page");
    expect(education.h1).toContain("4,321");
    expect(education.metaDescription).toContain("4,321 requirements");
  });

  test("no live route or copy module types the old worked-example counts", () => {
    const offenders: string[] = [];
    for (const { path, source } of routeSources()) {
      if (TYPED_COUNTS.test(source)) offenders.push(path);
    }
    for (const relative of COPY_MODULES) {
      if (TYPED_COUNTS.test(read(relative))) offenders.push(relative);
    }
    expect(offenders).toEqual([]);
  });
});
