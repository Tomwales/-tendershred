/**
 * Response Skeleton export (.docx).
 *
 * Requirements grouped by category (Technical, Commercial, Legal, Experience),
 * each one a heading, an italic callout with the exact verbatim quote plus its
 * source and deadline, the target word limit as a metadata tag, and the
 * placeholder line the bid writer types over. The same audit and compliance
 * appendices as the Markdown export close the document, fingerprints included.
 *
 * WordprocessingML written directly: deterministic output, nothing to install.
 */

import {
  COMPLIANCE_NOTE,
  FINGERPRINT_NOTE,
  buildExportModel,
  docxFileName,
  orDash,
} from "./model";
import type { ExportModel, ExportRow } from "./model";
import type { OutlineInput } from "~/lib/summary/outline";
import { CONTENT_TYPES_NS, OFFICE_REL, RELS_NS, part, xml, zipParts } from "./xml";

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/** `[Target Word Limit: 500 words]`, or the plain truth when none is stated. */
function wordLimitTag(row: ExportRow): string {
  return typeof row.wordLimit === "number"
    ? `[Target Word Limit: ${row.wordLimit} words]`
    : "[Target Word Limit: not stated]";
}

/** The italic callout: exact quote, source, deadline. */
function calloutText(row: ExportRow): string {
  return `${row.quote.replace(/\s+/g, " ").trim()} · ${row.source} · Deadline: ${
    row.deadline === null ? "not stated" : row.deadline
  }`;
}

/** One paragraph with a named style. */
function paragraph(
  text: string,
  style: string,
  options: { bold?: boolean; italic?: boolean } = {},
): string {
  const props = `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`;
  const runProps =
    options.bold || options.italic
      ? `<w:rPr>${options.bold ? "<w:b/>" : ""}${options.italic ? "<w:i/>" : ""}</w:rPr>`
      : "";
  return `<w:p>${props}<w:r>${runProps}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
}

/** A page break before a major appendix, so the skeleton prints cleanly. */
function pageBreak(): string {
  return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
}

const STYLES = part(`<w:styles xmlns:w="${WORD_NS}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/><w:color w:val="0B0E11"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/><w:color w:val="52525B"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/><w:color w:val="0B0E11"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/><w:color w:val="065F46"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Callout"><w:name w:val="Callout"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="10B981"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/><w:ind w:left="220"/><w:spacing w:before="0" w:after="120"/></w:pPr><w:rPr><w:i/><w:color w:val="27272A"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Meta"><w:name w:val="Meta"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="80"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:color w:val="52525B"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Placeholder"><w:name w:val="Placeholder"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="200"/></w:pPr><w:rPr><w:i/><w:color w:val="71717A"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="160"/></w:pPr><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/><w:color w:val="52525B"/></w:rPr></w:style>
</w:styles>`);

function titleBlock(model: ExportModel): string[] {
  const blocks: string[] = [];
  blocks.push(paragraph(`Response Skeleton: ${model.projectName}`, "Title"));
  blocks.push(
    paragraph(
      `Generated ${model.generatedAtLabel} by TenderShred · ${model.rows.length} requirements · ` +
        `${model.mandatory} mandatory · ${model.desirable} desirable · ${model.dealbreakers} dealbreakers`,
      "Subtitle",
    ),
  );
  blocks.push(paragraph(`Source text (SHA-256, layout normalised): ${model.sourceFingerprint}`, "Meta"));
  blocks.push(paragraph(`Compliance matrix (SHA-256): ${model.matrixFingerprint}`, "Meta"));
  blocks.push(paragraph(FINGERPRINT_NOTE, "Note"));
  blocks.push(
    paragraph(
      "How to use this skeleton: every requirement below carries the tender's own wording, unaltered. " +
        "Write the response under each placeholder line. Do not delete a requirement; if you cannot " +
        "answer one, say so there, because the buyer will score it either way.",
      "Note",
    ),
  );
  return blocks;
}

function requirementBlock(row: ExportRow): string[] {
  const section = row.section && row.section.trim().length > 0 ? row.section.trim() : "Section not recorded";
  const blocks: string[] = [];
  blocks.push(paragraph(`[${row.ref}] ${section} (${row.obligation})`, "Heading2"));
  blocks.push(paragraph(calloutText(row), "Callout"));
  const meta = [wordLimitTag(row), `[Category: ${row.category}]`];
  if (row.potentialDealbreaker) meta.push(`[Potential dealbreaker: ${row.potentialDealbreakerReason ?? "yes"}]`);
  blocks.push(paragraph(meta.join(" "), "Meta"));
  blocks.push(paragraph("[Insert supplier response here...]", "Placeholder"));
  return blocks;
}

function auditAppendix(model: ExportModel): string[] {
  const blocks: string[] = [pageBreak()];
  blocks.push(
    paragraph("Audit appendix: every requirement, with its source location", "Heading1"),
  );
  blocks.push(paragraph(FINGERPRINT_NOTE, "Note"));
  if (model.rows.length === 0) {
    blocks.push(paragraph("No requirements to audit: the matrix is empty.", "Note"));
    return blocks;
  }
  blocks.push(
    paragraph(
      "Every row of the matrix, in document order, with the verbatim quote it was taken from and " +
        "where that quote sits in the source: page (PDF uploads), section heading and line. " +
        "“in source: yes” means the quote was found again in the text hashed above, so the row is " +
        "traceable to this document.",
      "Note",
    ),
  );
  for (const row of model.rows) {
    blocks.push(paragraph(`[${row.ref}] ${row.category} · ${row.obligation}`, "Heading2"));
    const facts = [
      `location: ${row.location}`,
      `source label: ${row.source}`,
      row.wordLimit === null ? "word limit: not stated" : `word limit: ${row.wordLimit} words`,
      `deadline: ${row.deadline === null ? "not stated" : row.deadline}`,
      `dealbreaker: ${row.potentialDealbreaker ? (row.potentialDealbreakerReason ?? "yes") : "no"}`,
      `in source: ${row.inSource ? "yes" : "NO: quote not found in the hashed text"}`,
    ];
    blocks.push(paragraph(facts.join(" · "), "Meta"));
    blocks.push(paragraph(row.quote, "Callout"));
  }
  return blocks;
}

function complianceAppendix(model: ExportModel): string[] {
  const blocks: string[] = [pageBreak()];
  blocks.push(paragraph("Compliance appendix: every requirement, with its verdict", "Heading1"));
  blocks.push(paragraph(COMPLIANCE_NOTE, "Note"));
  if (model.rows.length === 0) {
    blocks.push(paragraph("No requirements to evaluate: the matrix is empty.", "Note"));
    return blocks;
  }
  for (const row of model.rows) {
    blocks.push(
      paragraph(
        `[${row.ref}] ${row.verdict} · ${orDash(row.factLabel)} · ` +
          `${row.reference ? `ref ${row.reference}` : "no reference"} · ` +
          `${row.expiresAt ? `expires ${row.expiresAt}` : "no expiry"}`,
        "Meta",
      ),
    );
  }
  return blocks;
}

/** What a reviewer changed about the parsed matrix; nothing when unreviewed. */
function reviewAppendix(model: ExportModel): string[] {
  const review = model.review;
  if (!review) return [];
  const blocks: string[] = [pageBreak()];
  blocks.push(
    paragraph("Review corrections: what a reviewer changed about the parsed matrix", "Heading1"),
  );
  blocks.push(
    paragraph(
      "The parser's rows are never edited: the verbatim quote and source location stand, and the " +
        "reviewer's correction sits beside them.",
      "Note",
    ),
  );
  blocks.push(
    paragraph(
      `Review progress: ${review.progress} · rows in the matrix: ${review.counts.active} of ${review.counts.total}`,
      "Meta",
    ),
  );
  for (const line of review.lines) blocks.push(paragraph(line, "Meta"));
  if (review.excluded.length > 0) {
    blocks.push(paragraph("Rows removed from the matrix by a reviewer", "Heading2"));
    for (const removed of review.excluded) {
      blocks.push(paragraph(`[${removed.ref}] ${removed.how}`, "Heading2"));
      blocks.push(paragraph(removed.quote, "Callout"));
    }
  }
  return blocks;
}

/** The document body, in document order. */
export function buildResponseSkeletonBody(model: ExportModel): string[] {
  const blocks: string[] = titleBlock(model);
  if (model.rows.length === 0) {
    blocks.push(
      paragraph(
        "No requirements yet: save a tender to this project and the skeleton fills in.",
        "Note",
      ),
    );
  }
  for (const group of model.groups) {
    blocks.push(
      paragraph(`${group.category} requirements (${group.rows.length})`, "Heading1"),
    );
    for (const row of group.rows) blocks.push(...requirementBlock(row));
  }
  blocks.push(...auditAppendix(model));
  blocks.push(...complianceAppendix(model));
  blocks.push(...reviewAppendix(model));
  return blocks;
}

/** The .docx, as the bytes the browser downloads. */
export function buildResponseSkeletonDocxBytes(model: ExportModel): Uint8Array {
  const body = buildResponseSkeletonBody(model).join("");
  const sectionProperties = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;

  const document = part(
    `<w:document xmlns:w="${WORD_NS}"><w:body>${body}${sectionProperties}</w:body></w:document>`,
  );

  const contentTypes = part(`<Types xmlns="${CONTENT_TYPES_NS}">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`);

  const rootRels = part(
    `<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );

  const documentRels = part(
    `<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/styles" Target="styles.xml"/></Relationships>`,
  );

  return zipParts({
    "[Content_Types].xml": contentTypes,
    "_rels/.rels": rootRels,
    "word/document.xml": document,
    "word/_rels/document.xml.rels": documentRels,
    "word/styles.xml": STYLES,
  });
}

/** Build straight from the export input. */
export function buildResponseSkeletonDocx(input: OutlineInput): Uint8Array {
  return buildResponseSkeletonDocxBytes(buildExportModel(input));
}

export { docxFileName };
