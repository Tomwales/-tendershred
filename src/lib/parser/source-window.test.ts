import { describe, expect, test } from "bun:test";

import { locateInSource, splitLine } from "./source-window";

const SOURCE = [
  "1. Introduction",
  "The authority invites suppliers to bid for the works.",
  "",
  "2. Requirements",
  "The supplier must hold ISO 27001 certification for the duration of the contract.",
  "All responses must be submitted by 12 May 2027.",
].join("\n");

describe("locateInSource", () => {
  test("finds the quote on its recorded line", () => {
    const window = locateInSource({
      source: SOURCE,
      quote:
        "The supplier must hold ISO 27001 certification for the duration of the contract.",
      line: 5,
    });
    expect(window.highlight).toEqual({
      startLine: 5,
      startOffset: 0,
      endLine: 5,
      endOffset: 79,
    });
    expect(window.anchorLine).toBe(5);
    expect(window.firstLine).toBe(1);
    expect(window.totalLines).toBe(6);
    expect(window.page).toBeNull();
  });

  test("collapses whitespace when matching but keeps the source offsets", () => {
    const window = locateInSource({
      source: SOURCE,
      quote: "The supplier must   hold ISO 27001\ncertification",
      line: 5,
    });
    expect(window.highlight?.startLine).toBe(5);
    expect(window.highlight?.startOffset).toBe(0);
    const marked = splitLine(
      window.lines.find((line) => line.number === 5)!,
      window.highlight,
    ).marked;
    expect(marked).toBe("The supplier must hold ISO 27001 certification");
  });

  test("prefers the occurrence nearest the recorded line", () => {
    const repeated = ["Submit the form.", "Filler.", "Submit the form."].join(
      "\n",
    );
    const window = locateInSource({
      source: repeated,
      quote: "Submit the form.",
      line: 3,
    });
    expect(window.highlight?.startLine).toBe(3);
    expect(window.highlight?.endLine).toBe(3);
  });

  test("scopes the window to the recorded PDF page", () => {
    const window = locateInSource({
      source: SOURCE,
      quote: "All responses must be submitted by 12 May 2027.",
      line: 6,
      page: 2,
      pageSpans: [
        { page: 1, startLine: 1 },
        { page: 2, startLine: 4 },
      ],
    });
    expect(window.page).toBe(2);
    expect(window.firstLine).toBe(4);
    expect(window.lines.map((line) => line.number)).toEqual([4, 5, 6]);
    expect(window.highlight?.startLine).toBe(6);
  });

  test("falls back to the recorded line when the quote is not in the text", () => {
    const window = locateInSource({
      source: SOURCE,
      quote: "A requirement that was edited out of the document afterwards.",
      line: 3,
    });
    expect(window.highlight).toBeNull();
    expect(window.anchorLine).toBe(3);
    expect(window.lines).toHaveLength(6);
  });

  test("survives an empty source", () => {
    const window = locateInSource({
      source: "",
      quote: "Anything at all.",
      line: 4,
    });
    expect(window.lines).toEqual([{ number: 1, text: "" }]);
    expect(window.highlight).toBeNull();
    expect(window.anchorLine).toBe(1);
  });
});

describe("splitLine", () => {
  test("splits a line into before, marked and after", () => {
    const line = { number: 2, text: "abc DEF ghi" };
    expect(
      splitLine(line, {
        startLine: 2,
        startOffset: 4,
        endLine: 2,
        endOffset: 6,
      }),
    ).toEqual({ before: "abc ", marked: "DEF", after: " ghi" });
  });

  test("leaves other lines whole", () => {
    const line = { number: 3, text: "untouched" };
    expect(
      splitLine(line, {
        startLine: 2,
        startOffset: 0,
        endLine: 2,
        endOffset: 3,
      }),
    ).toEqual({
      before: "untouched",
      marked: null,
      after: "",
    });
  });
});
