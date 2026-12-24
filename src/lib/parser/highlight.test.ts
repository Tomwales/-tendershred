/**
 * Highlighting must never change the quote: the matrix is evidence, and the
 * export and the clipboard both read the text straight out of it. These tests
 * hold that line.
 */

import { describe, expect, test } from "bun:test";

import { classifyTrigger, highlightSegments, joinSegments } from "./highlight";
import { extractTriggers } from "./signals";

const QUOTE =
  "The supplier must hold ISO 27001 certification, provide a minimum of £5 million professional indemnity insurance, and submit the response by 12 March 2025 within 14 days of issue.";

describe("highlightSegments", () => {
  test("joins back to the original quote, character for character", () => {
    const segments = highlightSegments(QUOTE, extractTriggers(QUOTE));
    expect(joinSegments(segments)).toBe(QUOTE);
  });

  test("marks the trigger phrases the parser recorded", () => {
    const triggers = extractTriggers(QUOTE);
    const highlighted = highlightSegments(QUOTE, triggers)
      .filter((segment) => segment.kind !== null)
      .map((segment) => segment.text);
    expect(highlighted).toEqual(triggers.map((trigger) => trigger.phrase));
  });

  test("a quote with no triggers is one untouched segment", () => {
    const segments = highlightSegments("Plain sentence, no signals here.");
    expect(segments).toEqual([{ text: "Plain sentence, no signals here.", kind: null }]);
  });

  test("offsets outside the quote are dropped rather than corrupting it", () => {
    const segments = highlightSegments("Short quote.", [
      { phrase: "Short", start: 0, end: 5 },
      { phrase: "gone", start: 40, end: 44 },
      { phrase: "backwards", start: 8, end: 2 },
    ]);
    expect(joinSegments(segments)).toBe("Short quote.");
    expect(segments.filter((segment) => segment.kind !== null)).toHaveLength(1);
  });

  test("overlapping offsets keep the first phrase only", () => {
    const segments = highlightSegments("must hold", [
      { phrase: "must", start: 0, end: 4 },
      { phrase: "hold", start: 2, end: 6 },
    ]);
    expect(joinSegments(segments)).toBe("must hold");
    expect(segments.filter((segment) => segment.kind !== null).map((s) => s.text)).toEqual(["must"]);
  });
});

describe("classifyTrigger", () => {
  test("obligation wording stays a trigger", () => {
    for (const phrase of ["shall", "must", "Mandatory"]) {
      expect(classifyTrigger(phrase)).toBe("trigger");
    }
  });

  test("limits and dates are tinted as limits", () => {
    for (const phrase of ["minimum", "at least", "no more than", "by 12 March 2025", "within 14 days"]) {
      expect(classifyTrigger(phrase)).toBe("limit");
    }
  });
});
