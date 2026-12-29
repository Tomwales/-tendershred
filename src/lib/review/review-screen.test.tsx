/**
 * The review screen renders on the saved-project view and stays off the
 * read-only views: MatrixPanel gets review controls only when the saved-project
 * page passes them, and the demo and share link never do.
 */

import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MatrixPanel } from "~/components/matrix-panel";
import type { MatrixRow } from "~/components/matrix-table";
import type { ReviewCounts } from "./types";

const ROW: MatrixRow = {
  key: "r1",
  ref: "REQ-001",
  quote: "The supplier shall hold ISO 27001.",
  category: "Technical",
  obligation: "Mandatory",
  wordLimit: 500,
  page: 12,
  section: "2.3",
  sectionNumber: "2.3",
  line: 45,
  potentialDealbreaker: true,
  potentialDealbreakerReason: 'Certification or standard: "ISO 27001"',
  requirementType: "evidence response",
  actor: "supplier",
  responseType: "evidence",
  reviewStatus: "reclassified",
  deadline: null,
  coverage: { score: 0, evidenceTitle: null },
  corrected: true,
  original: {
    category: "Commercial",
    obligation: "Mandatory",
    requirementType: "supplier obligation",
    actor: "supplier",
    responseType: "narrative",
    potentialDealbreaker: false,
  },
};

const COUNTS: ReviewCounts = {
  total: 4,
  active: 3,
  accepted: 1,
  rejected: 1,
  reclassified: 1,
  unreviewed: 1,
  merged: 0,
  added: 0,
  split: 0,
};

const EXCLUDED: MatrixRow = {
  ...ROW,
  key: "r2",
  ref: "REQ-002",
  quote: "Bidders must provide three references.",
  reviewStatus: "rejected",
  original: null,
};

const ok = async () => ({ ok: true });

function savedProject(): string {
  return renderToStaticMarkup(
    <MatrixPanel
      rows={[ROW]}
      empty="none"
      review={{
        projectId: "p1",
        counts: COUNTS,
        excluded: [EXCLUDED],
        pending: null,
        error: null,
        onSubmit: ok,
        onUndo: ok,
      }}
    />,
  );
}

describe("review controls on the saved-project matrix", () => {
  it("shows the review progress strip with accepted, rejected and unreviewed counts", () => {
    const html = savedProject();
    expect(html).toContain("Review progress");
    expect(html).toContain("2 of 3 active rows reviewed");
    expect(html).toContain("Accepted");
    expect(html).toContain("Rejected");
    expect(html).toContain("Unreviewed");
    expect(html).toContain("Review status");
  });

  it("shows the corrected marker and what the parser originally said", () => {
    const html = savedProject();
    expect(html).toContain("Corrected");
    expect(html).toContain("Parser originally said: Commercial, supplier obligation, narrative, not flagged");
  });

  it("offers the review column, the add missed row form and the excluded list", () => {
    const html = savedProject();
    expect(html).toContain("Add missed row");
    expect(html).toContain(">Review</button>");
    expect(html).toContain("Rejected and merged rows (1)");
    expect(html).toContain("Restore row");
    expect(html).toContain("REQ-002");
  });
});

describe("read-only views keep no review controls", () => {
  it("renders no review column, progress strip or corrected marker without the review prop", () => {
    const html = renderToStaticMarkup(
      <MatrixPanel
        rows={[
          {
            ...ROW,
            reviewStatus: "unreviewed",
            corrected: false,
            original: null,
          },
        ]}
        empty="none"
      />,
    );
    expect(html).not.toContain("Review progress");
    expect(html).not.toContain("Review status");
    expect(html).not.toContain("Add missed row");
    expect(html).not.toContain(">Review</button>");
    expect(html).not.toContain("Corrected");
    expect(html).not.toContain("Rejected and merged rows");
  });
});
