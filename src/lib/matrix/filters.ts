/**
 * Matrix filters: pure predicates shared by the demo, the saved-project view
 * and the unit tests. Every filter is a plain function of the row, so the same
 * rows and the same filter state always show the same rows.
 *
 * Kept free of server imports so the browser bundle can import it.
 */

import type {
  Category,
  Obligation,
  RequirementType,
  ReviewStatus,
} from "~/lib/parser/types";
import { matchesReviewFilter } from "~/lib/review/ui";
import type { ReviewFilter } from "~/lib/review/ui";

export type CategoryFilter = "All" | Category;
export type ObligationFilter = "All" | Obligation;
export type RequirementTypeFilter = "All" | RequirementType;

/**
 * Which risk flag the risk filter keeps:
 * - `dealbreakers`: the parser's potential-dealbreaker table fired on the row;
 * - `flagged`: a reviewer confirmed the row as a risk.
 */
export const RISK_FILTERS = ["All", "dealbreakers", "flagged"] as const;
export type RiskFilter = (typeof RISK_FILTERS)[number];

export interface MatrixFilterState {
  category: CategoryFilter;
  obligation: ObligationFilter;
  requirementType: RequirementTypeFilter;
  risk: RiskFilter;
  correctedOnly: boolean;
  reviewStatus: ReviewFilter;
}

export const DEFAULT_MATRIX_FILTERS: MatrixFilterState = {
  category: "All",
  obligation: "All",
  requirementType: "All",
  risk: "All",
  correctedOnly: false,
  reviewStatus: "All",
};

/** The fields a filter reads. Everything else on a row is ignored. */
export interface FilterableRow {
  category: Category;
  obligation: Obligation;
  requirementType?: RequirementType;
  /** True when the parser's potential-dealbreaker table fired on this row. */
  potentialDealbreaker?: boolean;
  /** True when a reviewer confirmed this row as a risk. */
  riskFlagged?: boolean;
  /** True when a reviewer's correction touched this row. */
  corrected?: boolean;
  reviewStatus?: ReviewStatus;
}

/** Does one row pass every active filter? Filters combine with AND. */
export function matchesMatrixFilters(
  row: FilterableRow,
  filters: MatrixFilterState,
): boolean {
  if (filters.category !== "All" && row.category !== filters.category) return false;
  if (filters.obligation !== "All" && row.obligation !== filters.obligation) return false;
  if (
    filters.requirementType !== "All" &&
    row.requirementType !== filters.requirementType
  ) {
    return false;
  }
  if (filters.risk === "dealbreakers" && row.potentialDealbreaker !== true) return false;
  if (filters.risk === "flagged" && row.riskFlagged !== true) return false;
  if (filters.correctedOnly && row.corrected !== true) return false;
  return matchesReviewFilter(row, filters.reviewStatus);
}

/** How many filters are narrowing the matrix right now. */
export function activeFilterCount(filters: MatrixFilterState): number {
  let count = 0;
  if (filters.category !== "All") count += 1;
  if (filters.obligation !== "All") count += 1;
  if (filters.requirementType !== "All") count += 1;
  if (filters.risk !== "All") count += 1;
  if (filters.correctedOnly) count += 1;
  if (filters.reviewStatus !== "All") count += 1;
  return count;
}

/** The rows that pass every active filter, in their original order. */
export function filterMatrixRows<T extends FilterableRow>(
  rows: readonly T[],
  filters: MatrixFilterState,
): T[] {
  return rows.filter((row) => matchesMatrixFilters(row, filters));
}
