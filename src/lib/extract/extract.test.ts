/**
 * Extraction tests.
 *
 * Fixtures are real documents built here: a two-page PDF written with pdf-lib
 * and a DOCX zipped with fflate (the same OOXML structure Word produces). No
 * checked-in binaries, no network.
 */

import { existsSync, readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { strToU8, zipSync } from "fflate";

import { parseTender } from "~/lib/parser";
import { cleanText } from "./clean";
import { ExtractError, extractDocument, MAX_UPLOAD_BYTES } from "./index";

const PDF_LINES_PAGE_ONE = [
  "Invitation to Tender: Community Case Management Platform",
  "1. The supplier shall provide a 24/7 support desk with a 15-minute response time.",
  "2. Bidders must submit three references from comparable public-sector deploy-",
  "ments over the last two years.",
  "3. The response to this section should be no more than 750 words.",
  "Page 1 of 2",
];

const PDF_LINES_PAGE_TWO = [
  "4. The contract shall include public liability insurance of at least GBP 5 million.",
  "5. Suppliers must return the signed pricing schedule by 14 March 2026.",
  "Page 2 of 2",
];

async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const lines of [PDF_LINES_PAGE_ONE, PDF_LINES_PAGE_TWO]) {
    const page = pdf.addPage([595, 842]);
    lines.forEach((line, index) => {
      page.drawText(line, { x: 40, y: 800 - index * 22, size: 11, font });
    });
  }
  return pdf.save();
}

const DOCX_PARAGRAPHS = [
  "Request for Proposal: Fleet Telematics",
  "The supplier shall deliver monthly telematics reports to the contract manager.",
  "Bidders must provide evidence of ISO 27001 certification.",
  "The supplier should describe its data retention policy in no more than 400 words.",
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeDocx(): Uint8Array {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const body = DOCX_PARAGRAPHS.map(
    (paragraph) =>
      `<w:p><w:r><w:t xml:space="preserve">${escapeXml(paragraph)}</w:t></w:r></w:p>`,
  ).join("");

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;

  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rels),
    "word/document.xml": strToU8(documentXml),
  });
}

describe("PDF extraction", () => {
  test("reads the text layer of a real PDF and finds requirements", async () => {
    const bytes = await makePdf();
    const result = await extractDocument({
      fileName: "itt.pdf",
      mimeType: "application/pdf",
      bytes,
    });

    expect(result.kind).toBe("pdf");
    expect(result.pages).toBe(2);
    // Hyphenated line break re-joined, page-number lines dropped.
    expect(result.text).toContain("deployments over the last two years");
    expect(result.text).not.toContain("Page 1 of 2");
    expect(result.text).not.toContain("Page 2 of 2");

    const parsed = parseTender(result.text);
    expect(parsed.requirements.length).toBeGreaterThanOrEqual(4);
    const quotes = parsed.requirements.map((r) => r.quote).join(" ");
    expect(quotes).toContain("24/7 support desk");
    expect(quotes).toContain("GBP 5 million");
    expect(parsed.requirements.some((r) => r.wordLimit === 750)).toBe(true);
    expect(parsed.requirements.some((r) => r.obligation === "Mandatory")).toBe(true);
  });

  test("records which page each requirement came from", async () => {
    const bytes = await makePdf();
    const result = await extractDocument({
      fileName: "itt.pdf",
      mimeType: "application/pdf",
      bytes,
    });

    expect(result.pageSpans.length).toBe(2);
    expect(result.pageSpans[0]).toEqual({ page: 1, startLine: 1 });

    const parsed = parseTender(result.text, { pageSpans: result.pageSpans });
    const support = parsed.requirements.find((r) => r.quote.includes("24/7 support desk"));
    const insurance = parsed.requirements.find((r) => r.quote.includes("GBP 5 million"));
    expect(support?.page).toBe(1);
    expect(insurance?.page).toBe(2);
  });

  test("rejects a file named .pdf that is not a PDF", async () => {
    await expect(
      extractDocument({ fileName: "fake.pdf", bytes: strToU8("just text, not a pdf") }),
    ).rejects.toThrow(ExtractError);
  });
});

describe("DOCX extraction", () => {
  test("reads paragraphs from a real DOCX and finds requirements", async () => {
    const bytes = makeDocx();
    const result = await extractDocument({
      fileName: "rfp.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes,
    });

    expect(result.kind).toBe("docx");
    expect(result.text).toContain("Fleet Telematics");
    expect(result.text).toContain("ISO 27001 certification");

    const parsed = parseTender(result.text);
    expect(parsed.requirements.length).toBe(3);
    expect(parsed.requirements.some((r) => r.wordLimit === 400)).toBe(true);
  });

  test("rejects a file named .docx that is not a Word document", async () => {
    await expect(
      extractDocument({ fileName: "fake.docx", bytes: strToU8("plain text") }),
    ).rejects.toThrow(/not a Word document/);
  });
});

describe("TXT extraction", () => {
  test("decodes UTF-8 with BOM", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8("The supplier shall comply.")]);
    const result = await extractDocument({ fileName: "tender.txt", bytes });
    expect(result.text).toBe("The supplier shall comply.");
  });

  test("decodes UTF-16LE", async () => {
    const text = "The supplier must respond.";
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < text.length; i += 1) {
      bytes[2 + i * 2] = text.charCodeAt(i) & 0xff;
      bytes[3 + i * 2] = text.charCodeAt(i) >> 8;
    }
    const result = await extractDocument({ fileName: "tender.txt", bytes });
    expect(result.text).toBe(text);
  });
});

describe("rejections", () => {
  test("unsupported type", async () => {
    await expect(
      extractDocument({ fileName: "notes.xlsx", bytes: strToU8("x") }),
    ).rejects.toThrow(/not a supported file/);
  });

  test("legacy .doc gets its own message", async () => {
    await expect(extractDocument({ fileName: "old.doc", bytes: strToU8("x") })).rejects.toThrow(
      /Legacy \.doc/,
    );
  });

  test("oversized file", async () => {
    const bytes = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    await expect(extractDocument({ fileName: "big.txt", bytes })).rejects.toThrow(/limit is 10\.0 MB/);
  });

  test("empty file", async () => {
    await expect(
      extractDocument({ fileName: "empty.txt", bytes: new Uint8Array(0) }),
    ).rejects.toThrow(/empty/);
  });

  test("a PDF with no text layer is rejected with advice", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]);
    const bytes = await pdf.save();
    await expect(extractDocument({ fileName: "scan.pdf", bytes })).rejects.toThrow(/scan/);
  });
});

describe("cleanText", () => {
  test("joins hyphenated breaks, drops page numbers, collapses blank runs", () => {
    const raw = "The supplier must respond\n\fPage 3 of 9\n\n\nwithin ten days.";
    const { text } = cleanText(raw);
    expect(text).toBe("The supplier must respond\n\nwithin ten days.");
  });

  test("keeps requirement wording untouched", () => {
    const sentence = "Bidders must hold ISO 9001:2015 certification.";
    expect(cleanText(`  ${sentence}  `).text).toBe(sentence);
  });

  test("puts back together a sentence the PDF wrapped at the margin", () => {
    const raw =
      "6. Tenders shall be quoted in Kenya Shillings. Tenders shall remain valid for one\nhundred and twenty (120) days from the date of opening of tenders.";
    expect(cleanText(raw).text).toBe(
      "6. Tenders shall be quoted in Kenya Shillings. Tenders shall remain valid for one hundred and twenty (120) days from the date of opening of tenders.",
    );
  });

  test("starts a new numbered item on its own line", () => {
    const raw =
      "10. Tenders will be opened immediately after the deadline date and time specified above or any deadline date and\ntimes specified later.\n11. Late tenders will be rejected.";
    const { text } = cleanText(raw);
    expect(text).toContain("any deadline date and times specified later.");
    expect(text.split("\n")).toHaveLength(2);
  });

  test("drops a page number printed hard against the last word", () => {
    const raw = "AUGUST 2021Page 1\nINVITATION TO TENDER";
    expect(cleanText(raw).text).toBe("AUGUST 2021\nINVITATION TO TENDER");
  });

  test("leaves a spaced page reference in prose alone", () => {
    const raw = "The schedule is set out on page 5 of this document.";
    expect(cleanText(raw).text).toBe(raw);
  });
});

/**
 * The owner's own 93-page works tender lives outside the repo, so this runs
 * only where that file is present (it is the document that exposed the
 * wrapped-line and cap bugs). Everything it asserts is a property of a real
 * tender, not of a syntactic fixture.
 */
const OWNER_TENDER =
  "/home/team/shared/uploads/KaRU-lib-Lift-tender-Document-for-advertisment..pdf";

describe("real 93-page tender", () => {
  test("parses into complete requirements with a real deadline", async () => {
    if (!existsSync(OWNER_TENDER)) return;
    const bytes = new Uint8Array(readFileSync(OWNER_TENDER));
    const result = await extractDocument({ fileName: "karu.pdf", bytes });
    expect(result.pages).toBe(93);

    const parsed = parseTender(result.text);
    expect(parsed.capped).toBe(false);
    expect(parsed.requirements.length).toBeGreaterThan(500);

    // Quotes must not be cut at the margin: a share of rows legitimately ends
    // at a clause number or a semicolon in the source, but almost none at a
    // bare lowercase word.
    const cutOff = parsed.requirements.filter((r) => /[a-z,]$/.test(r.quote.trim()));
    expect(cutOff.length / parsed.requirements.length).toBeLessThan(0.05);

    expect(
      parsed.requirements.some((r) =>
        r.quote.includes("remain valid for one hundred and twenty (120) days"),
      ),
    ).toBe(true);

    // The closing date, from the line that states it without "shall".
    expect(parsed.requirements.some((r) => r.deadline?.iso === "2021-09-01")).toBe(true);

    // Technical is no longer the answer to almost everything.
    expect(parsed.stats.byCategory.Technical / parsed.requirements.length).toBeLessThan(0.6);
  }, 60_000);
});
