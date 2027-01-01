/**
 * Review screen helpers: the request builders must match what the server
 * validator reads, and the progress, filter, marker and split rules must be
 * what the UI claims.
 */

import { describe, expect, it } from "bun:test";

import { readReviewInput } from "./actions";
import {
  buildAcceptRequest,
  buildAddRequest,
  buildEditRequest,
  buildMergeRequest,
  buildReclassifyRequest,
  buildRejectRequest,
  buildRiskRequest,
  buildSplitRequest,
  correctionBadge,
  correctionMarker,
  correctedSummary,
  dealbreakerSubLabel,
  defaultSplitQuote,
  excludedMatchesFilter,
  isUndoable,
  matchesReviewFilter,
  noteValue,
  originalChanges,
  parserSaid,
  quoteSnippet,
  reviewProgress,
  reviewRequestError,
  splitCandidates,
  statusOf,
  undoTarget,
} from "./ui";
import type { ReviewCounts } from "./types";

const COUNTS: ReviewCounts = {
  total: 10,
  active: 8,
  accepted: 4,
  rejected: 1,
  reclassified: 1,
  unreviewed: 3,
  merged: 1,
  added: 0,
  split: 0,
};

describe("review request builders match the server validator", () => {
  it("accept and reject carry the action, row and note", () => {
    const accept = buildAcceptRequest("p1", "r1", "  looks right  ");
    expect(accept.action).toBe("accept");
    expect(accept.requirementId).toBe("r1");
    expect(accept.note).toBe("looks right");
    expect(readReviewInput(accept).note).toBe("looks right");

    const reject = buildRejectRequest("p1", "r1");
    expect(reject.action).toBe("reject");
    expect(reject.note).toBeNull();
    expect(reviewRequestError(reject)).toBeNull();
  });

  it("reclassify needs at least one of category, obligation or requirement type", () => {
    const empty = buildReclassifyRequest("p1", "r1", {});
    expect(reviewRequestError(empty)).not.toBeNull();

    const filled = buildReclassifyRequest(
      "p1",
      "r1",
      { category: "Commercial", obligation: "Desirable" },
      "parser misfired",
    );
    expect(reviewRequestError(filled)).toBeNull();
    const read = readReviewInput(filled);
    expect(read.action).toBe("reclassify");
    expect(read.category).toBe("Commercial");
    expect(read.obligation).toBe("Desirable");
    expect(read.requirementType).toBeNull();
    expect(read.note).toBe("parser misfired");
  });

  it("edit carries actor and response type", () => {
    expect(reviewRequestError(buildEditRequest("p1", "r1", {}))).not.toBeNull();
    const edit = buildEditRequest("p1", "r1", { actor: "buyer", responseType: "none" });
    expect(reviewRequestError(edit)).toBeNull();
    const read = readReviewInput(edit);
    expect(read.action).toBe("edit");
    expect(read.actor).toBe("buyer");
    expect(read.responseType).toBe("none");
  });

  it("risk carries a boolean and nothing else is accepted as one", () => {
    expect(buildRiskRequest("p1", "r1", true).potentialDealbreaker).toBe(true);
    expect(buildRiskRequest("p1", "r1", false).potentialDealbreaker).toBe(false);
    expect(readReviewInput(buildRiskRequest("p1", "r1", false)).potentialDealbreaker).toBe(false);
  });

  it("split carries the child quote and the parent row id", () => {
    const split = buildSplitRequest("p1", "r1", { quote: "  The supplier shall hold ISO 27001.  " });
    expect(reviewRequestError(split)).toBeNull();
    const read = readReviewInput(split);
    expect(read.action).toBe("split");
    expect(read.requirementId).toBe("r1");
    expect(read.addedRow?.quote).toBe("The supplier shall hold ISO 27001.");
    expect(read.addedRow?.category).toBeNull();
    expect(reviewRequestError(buildSplitRequest("p1", "r1", { quote: "   " }))).not.toBeNull();
  });

  it("merge de-duplicates row ids and needs at least one", () => {
    expect(reviewRequestError(buildMergeRequest("p1", "r1", []))).not.toBeNull();
    const merge = buildMergeRequest("p1", "r1", ["r2", "r2", "r3"]);
    expect(merge.mergedFrom).toEqual(["r2", "r3"]);
    expect(readReviewInput(merge).mergedFrom).toEqual(["r2", "r3"]);
  });

  it("add gets no row id, needs a quote, a category and an obligation", () => {
    const missing = buildAddRequest("p1", { quote: "", category: "Technical", obligation: "Mandatory" });
    expect(reviewRequestError(missing)).not.toBeNull();
    expect(buildAddRequest("p1", { quote: "Supplier must hold ISO 27001." }).addedRow?.category).toBeNull();

    const add = buildAddRequest(
      "p1",
      {
        quote: "  Supplier must hold ISO 27001.  ",
        category: "Technical",
        obligation: "Mandatory",
        requirementType: "evidence response",
        actor: "supplier",
        responseType: "evidence",
        wordLimit: 500,
        deadlineRaw: "12 March 2027",
        potentialDealbreaker: true,
        potentialDealbreakerReason: "Certification or standard: ISO 27001",
      },
      "missed on page 12",
    );
    expect(reviewRequestError(add)).toBeNull();
    expect(add.requirementId).toBe("");
    const read = readReviewInput(add);
    expect(read.action).toBe("add");
    expect(read.requirementId).toBe("");
    expect(read.addedRow?.quote).toBe("Supplier must hold ISO 27001.");
    expect(read.addedRow?.wordLimit).toBe(500);
    expect(read.addedRow?.deadlineRaw).toBe("12 March 2027");
    expect(read.addedRow?.potentialDealbreaker).toBe(true);
    expect(read.addedRow?.potentialDealbreakerReason).toBe("Certification or standard: ISO 27001");
    expect(read.note).toBe("missed on page 12");
  });

  it("a blank note becomes null", () => {
    expect(noteValue("   ")).toBeNull();
    expect(noteValue(undefined)).toBeNull();
    expect(noteValue(" ok ")).toBe("ok");
  });
});

describe("review progress and filters", () => {
  it("counts accepted, reclassified, rejected and unreviewed over active rows", () => {
    const progress = reviewProgress(COUNTS);
    expect(progress.reviewed).toBe(5);
    expect(progress.reviewedPct).toBe(63);
    expect(progress.rejected).toBe(1);
    expect(progress.unreviewed).toBe(3);
    expect(progress.segments.map((segment) => [segment.key, segment.count])).toEqual([
      ["accepted", 4],
      ["reclassified", 1],
      ["unreviewed", 3],
    ]);
    expect(progress.segments.reduce((sum, segment) => sum + segment.pct, 0)).toBe(101);
  });

  it("an empty matrix reports zero percent, never a division by zero", () => {
    const progress = reviewProgress({
      total: 0,
      active: 0,
      accepted: 0,
      rejected: 0,
      reclassified: 0,
      unreviewed: 0,
      merged: 0,
      added: 0,
      split: 0,
    });
    expect(progress.reviewedPct).toBe(0);
    expect(progress.segments.every((segment) => segment.pct === 0)).toBe(true);
  });

  it("filters rows by review status; rejected rows live in the excluded list", () => {
    expect(matchesReviewFilter({ reviewStatus: "accepted" }, "All")).toBe(true);
    expect(matchesReviewFilter({ reviewStatus: "accepted" }, "Accepted")).toBe(true);
    expect(matchesReviewFilter({ reviewStatus: "unreviewed" }, "Accepted")).toBe(false);
    expect(matchesReviewFilter({}, "Unreviewed")).toBe(true);
    expect(matchesReviewFilter({ reviewStatus: "reclassified" }, "Reclassified")).toBe(true);
    expect(matchesReviewFilter({ reviewStatus: "rejected" }, "Rejected")).toBe(false);
  });

  it("excluded rows show under All and Rejected; merged rows only under All", () => {
    const rejected = { reviewStatus: "rejected" as const };
    const merged = { reviewStatus: "accepted" as const, mergedInto: "r9" };
    expect(excludedMatchesFilter(rejected, "All")).toBe(true);
    expect(excludedMatchesFilter(rejected, "Rejected")).toBe(true);
    expect(excludedMatchesFilter(rejected, "Accepted")).toBe(false);
    expect(excludedMatchesFilter(merged, "All")).toBe(true);
    expect(excludedMatchesFilter(merged, "Rejected")).toBe(false);
  });
});

describe("corrected marker and what the parser originally said", () => {
  const baseRow = {
    key: "r1",
    category: "Technical" as const,
    obligation: "Mandatory" as const,
    requirementType: "supplier obligation" as const,
    actor: "supplier" as const,
    responseType: "narrative" as const,
    potentialDealbreaker: false,
  };

  it("an unreviewed parsed row has no marker and nothing original", () => {
    expect(correctionMarker(baseRow)).toBeNull();
    expect(parserSaid(baseRow)).toBeNull();
    expect(originalChanges(baseRow)).toEqual([]);
    expect(isUndoable(baseRow)).toBe(false);
  });

  it("an accepted row with no field change has no corrected marker", () => {
    const row = { ...baseRow, reviewStatus: "accepted" as const, corrected: true, original: null };
    expect(correctionMarker(row)).toBeNull();
    expect(isUndoable(row)).toBe(true);
  });

  it("lists the changed fields with the parser's values and the current ones", () => {
    const row = {
      ...baseRow,
      category: "Commercial" as const,
      obligation: "Desirable" as const,
      potentialDealbreaker: true,
      reviewStatus: "reclassified" as const,
      corrected: true,
      original: {
        category: "Technical" as const,
        obligation: "Mandatory" as const,
        requirementType: "supplier obligation" as const,
        actor: "supplier" as const,
        responseType: "narrative" as const,
        potentialDealbreaker: false,
      },
    };
    expect(originalChanges(row)).toEqual([
      { field: "category", label: "Category", parserValue: "Technical", currentValue: "Commercial" },
      { field: "obligation", label: "Obligation", parserValue: "Mandatory", currentValue: "Desirable" },
      {
        field: "potentialDealbreaker",
        label: "Risk flag",
        parserValue: "not flagged",
        currentValue: "flagged",
      },
    ]);
    expect(parserSaid(row)).toBe("Parser originally said: Technical, Mandatory, not flagged");
    expect(correctionMarker(row)).toEqual({ kind: "changed", label: "Corrected" });
  });

  it("names added, split and merged rows", () => {
    expect(correctionMarker({ ...baseRow, introducedBy: "add" })).toEqual({
      kind: "added",
      label: "Added by reviewer",
    });
    expect(correctionMarker({ ...baseRow, introducedBy: "split", splitFrom: "r0" })).toEqual({
      kind: "split",
      label: "Split from parent row",
    });
    expect(correctionMarker({ ...baseRow, mergedFrom: ["r2", "r3"] })).toEqual({
      kind: "merged",
      label: "Merged 2 rows into this one",
    });
    expect(correctionMarker({ ...baseRow, mergedFrom: ["r2"] })?.label).toBe(
      "Merged 1 row into this one",
    );
  });

  it("a reclassify that changed no field still shows a marker", () => {
    const row = { ...baseRow, reviewStatus: "reclassified" as const, corrected: true, original: null };
    expect(correctionMarker(row)).toEqual({ kind: "reclassified", label: "Reclassified" });
  });

  it("does not repeat the status as a badge when the marker is the reclassification itself", () => {
    const row = { ...baseRow, reviewStatus: "reclassified" as const, corrected: true, original: null };
    expect(correctionBadge(row)).toBeNull();
    const changed = {
      ...row,
      category: "Commercial" as const,
      original: {
        category: "Technical" as const,
        obligation: "Mandatory" as const,
        requirementType: "supplier obligation" as const,
        actor: "supplier" as const,
        responseType: "narrative" as const,
        potentialDealbreaker: false,
      },
    };
    expect(correctionBadge(changed)).toBe("Corrected");
    expect(correctionBadge({ ...baseRow, introducedBy: "split", splitFrom: "r0" })).toBe(
      "Split from parent row",
    );
    expect(correctionBadge(baseRow)).toBeNull();
  });

  it("shows the values the reviewer set, next to what the parser said", () => {
    const row = {
      ...baseRow,
      actor: "buyer" as const,
      responseType: "evidence" as const,
      corrected: true,
      original: {
        category: "Technical" as const,
        obligation: "Mandatory" as const,
        requirementType: "supplier obligation" as const,
        actor: "supplier" as const,
        responseType: "narrative" as const,
        potentialDealbreaker: false,
      },
    };
    expect(parserSaid(row)).toBe("Parser originally said: supplier, narrative");
    expect(correctedSummary(row)).toBe("Corrected: actor buyer, response type evidence");
    expect(correctedSummary({ ...row, potentialDealbreaker: true, original: { ...row.original, potentialDealbreaker: false } })).toBe(
      "Corrected: actor buyer, response type evidence, risk flagged",
    );
    expect(correctedSummary(baseRow)).toBeNull();
  });

  it("undo targets the parent for a split child and the row itself otherwise", () => {
    expect(undoTarget({ key: "split-r1", splitFrom: "r1" })).toBe("r1");
    expect(undoTarget({ key: "r1" })).toBe("r1");
    expect(undoTarget({ key: "add-abc" })).toBe("add-abc");
  });

  it("status defaults to unreviewed", () => {
    expect(statusOf({})).toBe("unreviewed");
    expect(statusOf({ reviewStatus: "accepted" })).toBe("accepted");
  });
});

describe("dealbreaker stat sub-label", () => {
  it("never repeats the count and says when every flagged row is mandatory", () => {
    expect(dealbreakerSubLabel(4, 4)).toBe("mandatory");
    expect(dealbreakerSubLabel(1, 1)).toBe("mandatory");
    expect(dealbreakerSubLabel(4, 2)).toBe("2 mandatory");
    expect(dealbreakerSubLabel(4, 1)).toBe("1 mandatory");
    expect(dealbreakerSubLabel(4, 0)).toBeNull();
    expect(dealbreakerSubLabel(0, 0)).toBeNull();
  });
});

describe("split helpers", () => {
  const twoSentences =
    "The supplier shall hold ISO 27001. The supplier shall provide three references from the last five years.";

  it("offers each sentence as a candidate when there are two or more", () => {
    expect(splitCandidates(twoSentences)).toEqual([
      "The supplier shall hold ISO 27001.",
      "The supplier shall provide three references from the last five years.",
    ]);
    expect(splitCandidates("One requirement only.")).toEqual([]);
  });

  it("prefills the last sentence, or the whole quote when it is one sentence", () => {
    expect(defaultSplitQuote(twoSentences)).toBe(
      "The supplier shall provide three references from the last five years.",
    );
    expect(defaultSplitQuote("  One requirement only.  ")).toBe("One requirement only.");
  });

  it("shortens long quotes for pickers", () => {
    expect(quoteSnippet("short quote", 72)).toBe("short quote");
    expect(quoteSnippet("word ".repeat(40), 30)).toHaveLength(30);
  });
});
