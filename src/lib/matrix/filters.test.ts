import { describe, expect, test } from "bun:test";

import {
  DEFAULT_MATRIX_FILTERS,
  activeFilterCount,
  filterMatrixRows,
  matchesMatrixFilters,
} from "./filters";
import type { FilterableRow, MatrixFilterState } from "./filters";

function row(overrides: Partial<FilterableRow> = {}): FilterableRow {
  return {
    category: "Technical",
    obligation: "Mandatory",
    requirementType: "narrative response",
    potentialDealbreaker: false,
    riskFlagged: false,
    corrected: false,
    reviewStatus: "unreviewed",
    ...overrides,
  };
}

function withFilters(patch: Partial<MatrixFilterState>): MatrixFilterState {
  return { ...DEFAULT_MATRIX_FILTERS, ...patch };
}

describe("matchesMatrixFilters", () => {
  test("the default filters keep every row", () => {
    expect(matchesMatrixFilters(row(), DEFAULT_MATRIX_FILTERS)).toBe(true);
    expect(matchesMatrixFilters(row({ reviewStatus: "accepted" }), DEFAULT_MATRIX_FILTERS)).toBe(
      true,
    );
  });

  test("category filter keeps only that category", () => {
    const filters = withFilters({ category: "Commercial" });
    expect(matchesMatrixFilters(row({ category: "Commercial" }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ category: "Technical" }), filters)).toBe(false);
  });

  test("obligation filter keeps only that obligation", () => {
    const filters = withFilters({ obligation: "Desirable" });
    expect(matchesMatrixFilters(row({ obligation: "Desirable" }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ obligation: "Mandatory" }), filters)).toBe(false);
  });

  test("requirement type filter keeps only that type, and drops untyped rows", () => {
    const filters = withFilters({ requirementType: "buyer obligation" });
    expect(matchesMatrixFilters(row({ requirementType: "buyer obligation" }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ requirementType: "supplier obligation" }), filters)).toBe(
      false,
    );
    expect(matchesMatrixFilters(row({ requirementType: undefined }), filters)).toBe(false);
  });

  test("risk filter: potential dealbreakers only", () => {
    const filters = withFilters({ risk: "dealbreakers" });
    expect(matchesMatrixFilters(row({ potentialDealbreaker: true }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ potentialDealbreaker: false }), filters)).toBe(false);
  });

  test("risk filter: risk-flagged rows only, a reviewer-confirmed flag", () => {
    const filters = withFilters({ risk: "flagged" });
    expect(matchesMatrixFilters(row({ riskFlagged: true }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ riskFlagged: false }), filters)).toBe(false);
    // A parser dealbreaker nobody confirmed is not risk-flagged.
    expect(
      matchesMatrixFilters(row({ potentialDealbreaker: true, riskFlagged: false }), filters),
    ).toBe(false);
  });

  test("corrected rows filter keeps only rows a reviewer touched", () => {
    const filters = withFilters({ correctedOnly: true });
    expect(matchesMatrixFilters(row({ corrected: true }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ corrected: false }), filters)).toBe(false);
  });

  test("review status filter follows the existing review rules", () => {
    const filters = withFilters({ reviewStatus: "Accepted" });
    expect(matchesMatrixFilters(row({ reviewStatus: "accepted" }), filters)).toBe(true);
    expect(matchesMatrixFilters(row({ reviewStatus: "unreviewed" }), filters)).toBe(false);
    // Rejected rows sit in the excluded list, never in the matrix.
    expect(
      matchesMatrixFilters(row({ reviewStatus: "rejected" }), withFilters({ reviewStatus: "Rejected" })),
    ).toBe(false);
  });

  test("filters combine with AND", () => {
    const filters = withFilters({
      category: "Technical",
      obligation: "Mandatory",
      requirementType: "supplier obligation",
      risk: "flagged",
      correctedOnly: true,
    });
    const match = row({
      category: "Technical",
      obligation: "Mandatory",
      requirementType: "supplier obligation",
      potentialDealbreaker: true,
      riskFlagged: true,
      corrected: true,
      reviewStatus: "accepted",
    });
    expect(matchesMatrixFilters(match, filters)).toBe(true);
    // Failing any one of the five drops the row.
    expect(matchesMatrixFilters({ ...match, category: "Legal" }, filters)).toBe(false);
    expect(matchesMatrixFilters({ ...match, obligation: "Desirable" }, filters)).toBe(false);
    expect(matchesMatrixFilters({ ...match, requirementType: "exemption" }, filters)).toBe(false);
    expect(matchesMatrixFilters({ ...match, riskFlagged: false }, filters)).toBe(false);
    expect(matchesMatrixFilters({ ...match, corrected: false }, filters)).toBe(false);
  });

  test("review status combines with the other filters too", () => {
    const filters = withFilters({ category: "Legal", reviewStatus: "Unreviewed" });
    expect(matchesMatrixFilters(row({ category: "Legal" }), filters)).toBe(true);
    expect(
      matchesMatrixFilters(row({ category: "Legal", reviewStatus: "accepted" }), filters),
    ).toBe(false);
    expect(matchesMatrixFilters(row({ category: "Technical" }), filters)).toBe(false);
  });
});

describe("activeFilterCount", () => {
  test("counts nothing on the defaults", () => {
    expect(activeFilterCount(DEFAULT_MATRIX_FILTERS)).toBe(0);
  });

  test("counts each narrowed filter once", () => {
    expect(activeFilterCount(withFilters({ category: "Legal" }))).toBe(1);
    expect(activeFilterCount(withFilters({ risk: "dealbreakers" }))).toBe(1);
    expect(activeFilterCount(withFilters({ risk: "flagged" }))).toBe(1);
    expect(activeFilterCount(withFilters({ correctedOnly: true }))).toBe(1);
    expect(activeFilterCount(withFilters({ reviewStatus: "Unreviewed" }))).toBe(1);
    expect(
      activeFilterCount(
        withFilters({
          category: "Legal",
          obligation: "Mandatory",
          requirementType: "informational clause",
          risk: "flagged",
          correctedOnly: true,
          reviewStatus: "Accepted",
        }),
      ),
    ).toBe(6);
  });
});

describe("filterMatrixRows", () => {
  test("keeps matching rows in their original order", () => {
    const rows = [
      row({ requirementType: "narrative response" }),
      row({ requirementType: "buyer obligation" }),
      row({ requirementType: "narrative response" }),
      row({ requirementType: "informational clause" }),
    ];
    const kept = filterMatrixRows(rows, withFilters({ requirementType: "narrative response" }));
    expect(kept).toHaveLength(2);
    expect(kept[0]).toBe(rows[0]);
    expect(kept[1]).toBe(rows[2]);
  });

  test("returns everything when nothing is filtered", () => {
    const rows = [row(), row({ category: "Legal" }), row({ obligation: "Desirable" })];
    expect(filterMatrixRows(rows, DEFAULT_MATRIX_FILTERS)).toHaveLength(3);
  });
});
