/**
 * The amendment diff checker is the part of the suite a bid manager trusts with
 * a deadline, so these tests pin the behaviour rather than the implementation:
 * what counts as the same requirement, what counts as a change, and that the
 * same two documents always produce the same change log.
 */

import { describe, expect, test } from "bun:test";

import { parseTender } from "~/lib/parser/index";
import type { ParsedRequirement } from "~/lib/parser/types";
import { SAMPLE_AMENDMENT, SAMPLE_TENDER } from "~/lib/sample-tender";
import {
  MIN_SHARED_TOKENS,
  MIN_SIMILARITY,
  changeCount,
  changedFields,
  diffMatrices,
  hasChanges,
  matchKey,
  quoteSimilarity,
  scopeDiff,
} from "./diff";

function rows(text: string): ParsedRequirement[] {
  return parseTender(text).requirements;
}

function fieldLabels(before: ParsedRequirement, after: ParsedRequirement): string[] {
  return changedFields(before, after).map((field) => field.label);
}

describe("matching", () => {
  test("a document diffed against itself reports nothing changed", () => {
    const before = rows(SAMPLE_TENDER);
    const diff = diffMatrices(before, rows(SAMPLE_TENDER));
    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.unchanged).toBe(before.length);
    expect(hasChanges(diff)).toBe(false);
    expect(changeCount(diff)).toBe(0);
  });

  test("layout, case and punctuation are not a change", () => {
    const before = rows("1. Scope\nThe Supplier must hold ISO 27001 certification.");
    const after = rows("1. Scope\n“The Supplier   must hold ISO 27001 certification.”");
    expect(before).toHaveLength(1);
    expect(after).toHaveLength(1);
    expect(matchKey(before[0].quote)).toBe(matchKey(after[0].quote));
    const diff = diffMatrices(before, after);
    expect(changeCount(diff)).toBe(0);
    expect(diff.unchanged).toBe(1);
  });

  test("reordering requirements is not an add or a remove", () => {
    const before = rows(
      ["1. Scope", "1.1 The Supplier must provide a hosted service.", "1.2 Bidders should supply two references."].join("\n"),
    );
    const after = rows(
      ["1. Scope", "1.1 Bidders should supply two references.", "1.2 The Supplier must provide a hosted service."].join("\n"),
    );
    const diff = diffMatrices(before, after);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.unchanged).toBe(2);
  });

  test("a rewritten requirement is a removal plus an addition, never a guessed pair", () => {
    const before = rows("1. Scope\nThe Supplier must provide a hosted case management system.");
    const after = rows("1. Scope\nBidders should describe their approach to accessibility testing.");
    const diff = diffMatrices(before, after);
    expect(diff.modified).toHaveLength(0);
    expect(diff.removed).toHaveLength(1);
    expect(diff.added).toHaveLength(1);
  });

  test("two short obligations that share a prefix are not paired", () => {
    const before = rows("1. Scope\n1.1 The Supplier must comply.\n1.2 The Supplier must respond.");
    const after = rows("1. Scope\n1.1 The Supplier must comply.");
    const diff = diffMatrices(before, after);
    expect(diff.modified).toHaveLength(0);
    expect(diff.removed).toHaveLength(1);
    expect(diff.unchanged).toBe(1);
  });

  test("similarity and match keys are stable and symmetric", () => {
    expect(matchKey("  The Supplier   must comply! ")).toBe("the supplier must comply");
    expect(quoteSimilarity("The Supplier must comply.", "The Supplier must comply.")).toBe(1);
    expect(quoteSimilarity("The Supplier must comply.", "Bidders should supply references.")).toBe(0);
    const a = "The Supplier must provide a hosted service for all users.";
    const b = "The Supplier must provide a hosted service for every user.";
    expect(quoteSimilarity(a, b)).toBe(quoteSimilarity(b, a));
    expect(quoteSimilarity(a, b)).toBeGreaterThanOrEqual(MIN_SIMILARITY);
  });

  test("the thresholds are the ones the tests exercise", () => {
    expect(MIN_SIMILARITY).toBeGreaterThan(0.5);
    expect(MIN_SHARED_TOKENS).toBeGreaterThanOrEqual(4);
  });
});

describe("changes", () => {
  const base = rows(
    "1. Scope\nThe Supplier must provide a cloud-hosted case management system supporting at least 500 users.",
  );

  test("a changed word limit is reported old vs new", () => {
    const after = rows(
      "1. Scope\nSuppliers should describe their accessibility approach in no more than 750 words.",
    );
    const before = rows(
      "1. Scope\nSuppliers should describe their accessibility approach in no more than 500 words.",
    );
    const diff = diffMatrices(before, after);
    expect(diff.modified).toHaveLength(1);
    const fields = diff.modified[0].fields;
    const limit = fields.find((field) => field.field === "wordLimit");
    expect(limit).toEqual({
      field: "wordLimit",
      label: "Word limit",
      before: "500 words",
      after: "750 words",
    });
    expect(diff.modified[0].before?.id).toBe("REQ-001");
    expect(diff.modified[0].after?.id).toBe("REQ-001");
  });

  test("a changed obligation is reported as the mandatory status moving", () => {
    const before = rows("1. Scope\nBidders should offer a day rate for additional development work.");
    const after = rows("1. Scope\nBidders must offer a day rate for additional development work.");
    const diff = diffMatrices(before, after);
    expect(diff.modified).toHaveLength(1);
    const obligation = diff.modified[0].fields.find((field) => field.field === "obligation");
    expect(obligation).toEqual({
      field: "obligation",
      label: "Mandatory status",
      before: "Desirable",
      after: "Mandatory",
    });
  });

  test("a moved deadline is reported as ISO dates", () => {
    const before = rows("1. Scope\nResponses must be submitted by 12 March 2025.");
    const after = rows("1. Scope\nResponses must be submitted by 26 March 2025.");
    const diff = diffMatrices(before, after);
    expect(diff.modified).toHaveLength(1);
    const deadline = diff.modified[0].fields.find((field) => field.field === "deadline");
    expect(deadline).toEqual({
      field: "deadline",
      label: "Deadline",
      before: "2025-03-12",
      after: "2025-03-26",
    });
  });

  test("changed wording keeps both quotes, verbatim", () => {
    const after = rows(
      "1. Scope\nThe Supplier must provide a cloud-hosted case management system supporting at least 1,000 users.",
    );
    const diff = diffMatrices(base, after);
    expect(diff.modified).toHaveLength(1);
    expect(diff.modified[0].fields[0].field).toBe("quote");
    expect(diff.modified[0].fields[0].before).toBe(base[0].quote);
    expect(diff.modified[0].fields[0].after).toBe(after[0].quote);
    expect(fieldLabels(base[0], after[0])).toContain("Verbatim text");
  });

  test("a dropped requirement is REMOVED and a new one is ADDED", () => {
    const removed = diffMatrices(
      rows("1. Scope\n1.1 The Supplier must provide a hosted service.\n1.2 Bidders should supply two references."),
      rows("1. Scope\n1.1 The Supplier must provide a hosted service."),
    );
    expect(removed.removed).toHaveLength(1);
    expect(removed.removed[0].before?.quote).toBe("Bidders should supply two references.");
    expect(removed.removed[0].after).toBeNull();
    expect(removed.added).toHaveLength(0);

    const added = diffMatrices(
      rows("1. Scope\n1.1 The Supplier must provide a hosted service."),
      rows(
        "1. Scope\n1.1 The Supplier must provide a hosted service.\n2. Security\n2.1 The Supplier must hold Cyber Essentials Plus certification.",
      ),
    );
    expect(added.added).toHaveLength(1);
    expect(added.added[0].after?.quote).toContain("Cyber Essentials Plus");
    expect(added.added[0].before).toBeNull();
    expect(added.removed).toHaveLength(0);
  });
});

describe("the sample amendment", () => {
  const before = rows(SAMPLE_TENDER);
  const after = rows(SAMPLE_AMENDMENT);
  const diff = diffMatrices(before, after);

  test("finds exactly the changes the sample documents contain", () => {
    expect(diff.added).toHaveLength(1);
    expect(diff.modified).toHaveLength(4);
    expect(diff.removed).toHaveLength(1);
    expect(diff.unchanged).toBe(15);
    expect(diff.beforeCount).toBe(20);
    expect(diff.afterCount).toBe(20);
    expect(changeCount(diff)).toBe(6);
  });

  test("names the removed requirement", () => {
    expect(diff.removed[0].before?.quote).toBe(
      "The solution must integrate with the Authority's existing Active Directory for single sign-on.",
    );
  });

  test("shows the insurance rise, the word limit, the obligation and the deadline", () => {
    const labels = diff.modified.map((change) => change.fields.map((field) => field.label).join("+"));
    expect(labels).toContain("Verbatim text+Word limit");
    expect(labels).toContain("Verbatim text+Mandatory status");
    expect(labels).toContain("Verbatim text+Deadline");
    const insurance = diff.modified.find((change) => change.after?.quote.includes("£10m"));
    expect(insurance?.before?.quote).toContain("£5m");
  });

  test("picks up the new service continuity requirement", () => {
    expect(diff.added[0].after?.quote).toContain("service continuity plan");
    expect(diff.added[0].after?.sectionNumber).toBe("6");
  });

  test("is deterministic: the same documents give the same change log", () => {
    expect(JSON.stringify(diffMatrices(before, after))).toBe(JSON.stringify(diff));
  });
});

describe("scope", () => {
  const before = rows("1. Scope\n1.1 The Supplier must provide a hosted service.\n1.2 Bidders should supply two references.");
  const after = rows("1. Scope\n1.1 The Supplier must provide a hosted service.");

  test("a revised tender reports removals", () => {
    const diff = scopeDiff(diffMatrices(before, after), "revised");
    expect(diff.removed).toHaveLength(1);
  });

  test("an addendum does not report clauses it simply did not repeat", () => {
    const diff = scopeDiff(diffMatrices(before, after), "addendum");
    expect(diff.removed).toHaveLength(0);
    expect(diff.unchanged).toBe(1);
    expect(diff.beforeCount).toBe(2);
    expect(diff.afterCount).toBe(1);
  });
});
