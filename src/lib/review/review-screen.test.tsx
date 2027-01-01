/**
 * The review screen renders on the saved-project view and stays off the
 * read-only views: MatrixPanel gets review controls only when the saved-project
 * page passes them, and the demo and share link never do.
 */

import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MatrixPanel } from "~/components/matrix-panel";
import { MatrixTable } from "~/components/matrix-table";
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

describe("row review fixes", () => {
  it("shows a split parent's reclassified status once, not the status and the same label again", () => {
    const splitParent: MatrixRow = {
      ...ROW,
      key: "r6",
      ref: "REQ-006",
      quote: "The total price must be submitted and shall be fixed for the first 24 months.",
      potentialDealbreaker: false,
      potentialDealbreakerReason: null,
      reviewStatus: "reclassified",
      corrected: true,
      original: null,
    };
    const html = renderToStaticMarkup(
      <MatrixTable
        rows={[splitParent]}
        empty="none"
        review={{ projectId: "p1", pending: null, onSubmit: ok, onUndo: ok }}
      />,
    );
    const start = html.indexOf('id="req-r6"');
    const rowHtml = html.slice(start, html.indexOf("</tr>", start));
    expect(rowHtml.match(/>Reclassified</g)).toHaveLength(1);
  });

  it("shows the actor and response type the reviewer set on the row", () => {
    const edited: MatrixRow = {
      ...ROW,
      key: "r4",
      ref: "REQ-004",
      actor: "buyer",
      responseType: "narrative",
      potentialDealbreaker: false,
      potentialDealbreakerReason: null,
      reviewStatus: "reclassified",
      corrected: true,
      original: {
        category: "Technical",
        obligation: "Mandatory",
        requirementType: "evidence response",
        actor: "supplier",
        responseType: "none",
        potentialDealbreaker: false,
      },
    };
    const html = renderToStaticMarkup(
      <MatrixPanel
        rows={[edited]}
        empty="none"
        review={{
          projectId: "p1",
          counts: COUNTS,
          excluded: [],
          pending: null,
          error: null,
          onSubmit: ok,
          onUndo: ok,
        }}
      />,
    );
    expect(html).toContain("Parser originally said: supplier, none");
    expect(html).toContain("Corrected: actor buyer, response type narrative");
  });

  it("names the absorbed row by its ref in a merged row's note, not by its raw id", () => {
    const absorbedId = "df6b0def-2e5e-4d21-adea-5508bf6d080e";
    const survivor: MatrixRow = {
      ...ROW,
      key: "keep",
      ref: "REQ-002",
      potentialDealbreaker: false,
      potentialDealbreakerReason: null,
      reviewStatus: "accepted",
      corrected: true,
      original: null,
      mergedFrom: [absorbedId],
    };
    const absorbed: MatrixRow = {
      ...ROW,
      key: absorbedId,
      ref: "REQ-003",
      quote: "Bidders must provide three references.",
      potentialDealbreaker: false,
      potentialDealbreakerReason: null,
      reviewStatus: "rejected",
      corrected: false,
      original: null,
    };
    const html = renderToStaticMarkup(
      <MatrixTable
        rows={[survivor]}
        empty="none"
        review={{
          projectId: "p1",
          excluded: [absorbed],
          pending: null,
          onSubmit: ok,
          onUndo: ok,
        }}
      />,
    );
    expect(html).toContain("Merged from REQ-003");
    expect(html).not.toContain(`Merged from ${absorbedId}`);
  });

  it("the dealbreaker stat separates the count from its sub-label and never repeats it", () => {
    const rows = (total: number, mandatory: number): MatrixRow[] =>
      Array.from({ length: total }, (_, index) => ({
        ...ROW,
        key: `d${index}`,
        ref: `REQ-20${index}`,
        obligation: index < mandatory ? ("Mandatory" as const) : ("Desirable" as const),
        potentialDealbreaker: true,
        reviewStatus: "unreviewed" as const,
        corrected: false,
        original: null,
      }));
    const allMandatory = renderToStaticMarkup(<MatrixPanel rows={rows(4, 4)} empty="none" />);
    expect(allMandatory).toContain("· mandatory");
    expect(allMandatory).not.toContain("4 mandatory");
    const mixed = renderToStaticMarkup(<MatrixPanel rows={rows(4, 2)} empty="none" />);
    expect(mixed).toContain("· 2 mandatory");
    expect(mixed).not.toContain("4 mandatory");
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
