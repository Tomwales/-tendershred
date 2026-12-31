import { describe, expect, test } from "bun:test";

import { reviewCompletion } from "./ui";

describe("reviewCompletion", () => {
  test("tallies accepted, rejected and unreviewed from the rows' own status", () => {
    const counts = reviewCompletion([
      { reviewStatus: "accepted" },
      { reviewStatus: "accepted" },
      { reviewStatus: "reclassified" },
      { reviewStatus: "rejected" },
      { reviewStatus: "unreviewed" },
      { reviewStatus: undefined },
    ]);
    // Reclassified counts as reviewed alongside accepted.
    expect(counts.accepted).toBe(3);
    expect(counts.rejected).toBe(1);
    expect(counts.unreviewed).toBe(2);
    // Active rows: everything not rejected and not merged away.
    expect(counts.active).toBe(5);
    expect(counts.reviewedPct).toBe(60);
  });

  test("merged-away rows are left out of every count", () => {
    const counts = reviewCompletion([
      { reviewStatus: "accepted" },
      { reviewStatus: "unreviewed", mergedInto: "req-1" },
      { reviewStatus: "rejected", mergedInto: "req-1" },
      { reviewStatus: "unreviewed", mergedInto: "" },
    ]);
    expect(counts.accepted).toBe(1);
    expect(counts.rejected).toBe(0);
    expect(counts.unreviewed).toBe(1);
    expect(counts.active).toBe(2);
  });

  test("an empty matrix has no percentage to show", () => {
    expect(reviewCompletion([])).toEqual({
      accepted: 0,
      unreviewed: 0,
      rejected: 0,
      active: 0,
      reviewedPct: 0,
    });
  });

  test("every active row reviewed reads 100%", () => {
    const counts = reviewCompletion([
      { reviewStatus: "accepted" },
      { reviewStatus: "reclassified" },
      { reviewStatus: "rejected" },
    ]);
    expect(counts.active).toBe(2);
    expect(counts.reviewedPct).toBe(100);
  });
});
