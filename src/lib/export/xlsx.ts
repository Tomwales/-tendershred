/**
 * Bid-Ready Excel export (.xlsx).
 *
 * Three sheets in one workbook: the compliance matrix a bid manager fills in
 * (frozen header, sized columns, colour-coded obligation, a Compliant / Partial
 * / Non-Compliant dropdown), then the same audit appendix and compliance
 * appendix the Markdown export ends with, both carrying the SHA-256
 * fingerprints so a buyer can re-hash the tender and the matrix.
 *
 * Written as OOXML directly, deterministic output, nothing to install.
 */

import {
  COMPLIANCE_NOTE,
  COMPLIANCE_STATUSES,
  FINGERPRINT_NOTE,
  buildExportModel,
  orDash,
  xlsxFileName,
} from "./model";
import type { ExportModel, ExportRow } from "./model";
import type { OutlineInput } from "~/lib/summary/outline";
import { CONTENT_TYPES_NS, OFFICE_REL, RELS_NS, part, xml, zipParts } from "./xml";

/** cellXfs indices, see STYLES below. */
const STYLE = {
  default: 0,
  header: 1,
  body: 2,
  mandatory: 3,
  desirable: 4,
  dealbreaker: 5,
  bold: 6,
  grey: 7,
  number: 8,
} as const;

interface Cell {
  value: string | number | null;
  style?: number;
}

interface Column {
  width: number;
  wrap?: boolean;
}

interface Sheet {
  name: string;
  columns: Column[];
  rows: Cell[][];
  /** Rows kept fixed at the top, header included. */
  freeze?: number;
  /** Row index (0-based) of the table header, for the filter range. */
  headerRow?: number;
  /** Put a filter on the header row, so the matrix can be sorted in place. */
  autoFilter?: boolean;
  /** A list dropdown over a column of the data rows (1-based rows). */
  dropdown?: { column: number; values: readonly string[]; fromRow: number; toRow: number };
  first?: boolean;
}

const STYLES = part(`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="7">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF92400E"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF047857"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFB91C1C"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><sz val="10"/><color rgb="FF71717A"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="6">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0B0E11"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFD4D4D8"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);

/** A1, B1 … Z1, AA1. */
function columnName(index: number): string {
  let name = "";
  let n = index + 1;
  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function cellXml(cell: Cell, column: number, row: number): string {
  const ref = `${columnName(column)}${row}`;
  const style = cell.style ?? STYLE.default;
  if (cell.value === null || cell.value === "") {
    return `<c r="${ref}" s="${style}"/>`;
  }
  if (typeof cell.value === "number") {
    return `<c r="${ref}" s="${style}"><v>${cell.value}</v></c>`;
  }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(cell.value)}</t></is></c>`;
}

function sheetXml(sheet: Sheet): string {
  const rows = sheet.rows
    .map((cells, rowIndex) => {
      const body = cells
        .map((cell, column) => cellXml(cell, column, rowIndex + 1))
        .join("");
      return `<row r="${rowIndex + 1}">${body}</row>`;
    })
    .join("");

  const lastColumn = columnName(Math.max(sheet.columns.length, 1) - 1);
  const dimension = `A1:${lastColumn}${Math.max(sheet.rows.length, 1)}`;

  const cols = sheet.columns
    .map(
      (column, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`,
    )
    .join("");

  const freeze = sheet.freeze ?? 0;
  const pane =
    freeze > 0
      ? `<pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freeze + 1}" sqref="A${freeze + 1}"/>`
      : `<selection activeCell="A1" sqref="A1"/>`;

  const filter =
    sheet.autoFilter && sheet.headerRow !== undefined
      ? `<autoFilter ref="A${sheet.headerRow + 1}:${lastColumn}${sheet.rows.length}"/>`
      : "";

  const validations = sheet.dropdown
    ? dataValidations(sheet.dropdown.column, sheet.dropdown.values, sheet.dropdown.fromRow, sheet.dropdown.toRow)
    : "";

  return part(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE_REL}">
<dimension ref="${dimension}"/>
<sheetViews><sheetView${sheet.first ? ' tabSelected="1"' : ""} workbookViewId="0">${pane}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData>${rows}</sheetData>
${filter}${validations}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`);
}

/** The dropdown on the Compliance Status column. */
function dataValidations(
  column: number,
  values: readonly string[],
  fromRow: number,
  toRow: number,
): string {
  if (toRow < fromRow) return "";
  const letter = columnName(column);
  return `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${letter}${fromRow}:${letter}${toRow}" promptTitle="Compliance status" prompt="Compliant, Partial or Non-Compliant: your call; TenderShred does not verify it."><formula1>"${values.join(",")}"</formula1></dataValidation></dataValidations>`;
}

const MATRIX_HEADERS = [
  "Req ID",
  "Dealbreaker?",
  "Category",
  "Verbatim Requirement",
  "Source (Page/Sec/Line)",
  "Mandatory/Desirable",
  "Word Limit",
  "Deadline",
  "Assigned Owner",
  "Compliance Status",
  "Draft Response Notes",
];

const MATRIX_WIDTHS = [11, 30, 12, 62, 28, 14, 11, 14, 16, 18, 32];

function matrixRow(row: ExportRow): Cell[] {
  return [
    { value: row.ref, style: STYLE.bold },
    {
      value: row.potentialDealbreaker ? `YES · ${row.potentialDealbreakerReason ?? "dealbreaker"}` : "No",
      style: row.potentialDealbreaker ? STYLE.dealbreaker : STYLE.body,
    },
    { value: row.category, style: STYLE.body },
    { value: row.quote, style: STYLE.body },
    { value: row.source, style: STYLE.body },
    {
      value: row.obligation,
      style: row.obligation === "Mandatory" ? STYLE.mandatory : STYLE.desirable,
    },
    typeof row.wordLimit === "number"
      ? { value: row.wordLimit, style: STYLE.number }
      : { value: orDash(null), style: STYLE.number },
    { value: orDash(row.deadline), style: STYLE.body },
    { value: null, style: STYLE.body },
    { value: row.complianceStatus, style: STYLE.body },
    { value: null, style: STYLE.body },
  ];
}

function matrixSheet(model: ExportModel): Sheet {
  const rows: Cell[][] = [MATRIX_HEADERS.map((value) => ({ value, style: STYLE.header }))];
  for (const row of model.rows) rows.push(matrixRow(row));
  return {
    name: "Compliance Matrix",
    columns: MATRIX_WIDTHS.map((width) => ({ width, wrap: true })),
    rows,
    freeze: 1,
    headerRow: 0,
    autoFilter: true,
    dropdown: {
      column: 9,
      values: COMPLIANCE_STATUSES,
      fromRow: 2,
      toRow: model.rows.length + 1,
    },
    first: true,
  };
}

/**
 * Title lines every appendix sheet starts with, one per row, so the hashes
 * travel with the appendix. They sit in column A and spill across the empty
 * cells beside them - no wrapping, so the sheet stays readable.
 */
function appendixHead(title: string, model: ExportModel, note: string | null): Cell[][] {
  const lines: Cell[][] = [
    [{ value: title, style: STYLE.bold }],
    [{ value: `Project · ${model.projectName}` }],
    [{ value: `Generated · ${model.generatedAtLabel} by TenderShred` }],
    [
      {
        value: `Source text (SHA-256, layout normalised) · ${model.sourceFingerprint}`,
        style: STYLE.grey,
      },
    ],
    [{ value: `Compliance matrix (SHA-256) · ${model.matrixFingerprint}`, style: STYLE.grey }],
    [{ value: FINGERPRINT_NOTE }],
  ];
  if (note !== null) lines.push([{ value: note }]);
  return lines;
}

const AUDIT_HEADERS = [
  "Req ID",
  "Category",
  "Obligation",
  "Word limit",
  "Deadline",
  "Location",
  "Source label",
  "Dealbreaker",
  "In source",
  "Verbatim quote",
];

function auditSheet(model: ExportModel): Sheet {
  const head = appendixHead(
    "Audit appendix: every requirement, with its source location",
    model,
    "Every row of the matrix, in document order, with the verbatim quote it was taken from and " +
      "where that quote sits in the source: page (PDF uploads), section heading and line. " +
      '"In source: yes" means the quote was found again in the text hashed above, so the row is ' +
      "traceable to this document.",
  );
  const rows: Cell[][] = [
    ...head,
    [],
    AUDIT_HEADERS.map((value) => ({ value, style: STYLE.header })),
  ];
  for (const row of model.rows) {
    rows.push([
      { value: row.ref, style: STYLE.bold },
      { value: row.category, style: STYLE.body },
      { value: row.obligation, style: STYLE.body },
      typeof row.wordLimit === "number"
        ? { value: row.wordLimit, style: STYLE.number }
        : { value: orDash(null), style: STYLE.number },
      { value: orDash(row.deadline), style: STYLE.body },
      { value: row.location, style: STYLE.body },
      { value: row.source, style: STYLE.body },
      {
        value: row.potentialDealbreaker ? (row.potentialDealbreakerReason ?? "yes") : "no",
        style: row.potentialDealbreaker ? STYLE.dealbreaker : STYLE.body,
      },
      {
        value: row.inSource ? "yes" : "NO: quote not found in the hashed text",
        style: row.inSource ? STYLE.body : STYLE.dealbreaker,
      },
      { value: row.quote, style: STYLE.body },
    ]);
  }
  return {
    name: "Audit appendix",
    columns: [11, 12, 12, 11, 14, 32, 28, 34, 22, 62].map((width) => ({ width, wrap: true })),
    rows,
  };
}

const COMPLIANCE_HEADERS = [
  "Req ID",
  "Verdict",
  "Fact",
  "Reference",
  "Expiry",
  "Compliance status",
  "Verbatim quote",
];

function complianceSheet(model: ExportModel): Sheet {
  const head = appendixHead(
    "Compliance appendix: every requirement, with its verdict",
    model,
    COMPLIANCE_NOTE,
  );
  const rows: Cell[][] = [
    ...head,
    [],
    COMPLIANCE_HEADERS.map((value) => ({ value, style: STYLE.header })),
  ];
  for (const row of model.rows) {
    rows.push([
      { value: row.ref, style: STYLE.bold },
      {
        value: row.verdict,
        style:
          row.verdict === "Met"
            ? STYLE.desirable
            : row.verdict === "Needs answer"
              ? STYLE.body
              : STYLE.dealbreaker,
      },
      { value: orDash(row.factLabel), style: STYLE.body },
      { value: orDash(row.reference), style: STYLE.body },
      { value: orDash(row.expiresAt), style: STYLE.body },
      { value: row.complianceStatus, style: STYLE.body },
      { value: row.quote, style: STYLE.body },
    ]);
  }
  return {
    name: "Compliance appendix",
    columns: [11, 14, 30, 24, 14, 18, 62].map((width) => ({ width, wrap: true })),
    rows,
  };
}

/**
 * What a reviewer changed about the parsed matrix. Only present when the
 * project has corrections: an unreviewed project exports the same three sheets
 * it always did.
 */
function reviewSheet(model: ExportModel): Sheet {
  const review = model.review;
  const head = appendixHead(
    "Review corrections: what a reviewer changed about the parsed matrix",
    model,
    "The parser's rows are never edited: the verbatim quote and source location stand, and the " +
      "reviewer's correction sits beside them. Rows a reviewer rejected or merged away are listed " +
      "at the bottom with their quote kept, so nothing the tender said disappears without a record.",
  );
  const rows: Cell[][] = [
    ...head,
    [],
    [{ value: "Review progress", style: STYLE.bold }, { value: review ? review.progress : "" }],
    [
      { value: "Rows in the matrix", style: STYLE.bold },
      { value: review ? `${review.counts.active} of ${review.counts.total}` : "" },
    ],
    [],
    [{ value: "Correction", style: STYLE.header }],
  ];
  for (const line of review?.lines ?? []) rows.push([{ value: line, style: STYLE.body }]);
  rows.push([]);
  rows.push([
    { value: "Removed from the matrix", style: STYLE.header },
    { value: "Verbatim quote", style: STYLE.header },
  ]);
  for (const removed of review?.excluded ?? []) {
    rows.push([
      { value: `${removed.ref} · ${removed.how}`, style: STYLE.body },
      { value: removed.quote, style: STYLE.body },
    ]);
  }
  return {
    name: "Review corrections",
    columns: [46, 62].map((width) => ({ width, wrap: true })),
    rows,
  };
}

/** The workbook, as the bytes the browser downloads. */
export function buildBidReadyXlsxBytes(model: ExportModel): Uint8Array {
  const sheets = [matrixSheet(model), auditSheet(model), complianceSheet(model)];
  if (model.review !== null) sheets.push(reviewSheet(model));

  const workbook = part(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE_REL}">
<sheets>${sheets
    .map(
      (sheet, index) =>
        `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join("")}</sheets>
</workbook>`);

  const workbookRels = part(`<Relationships xmlns="${RELS_NS}">${sheets
    .map(
      (_sheet, index) =>
        `<Relationship Id="rId${index + 1}" Type="${OFFICE_REL}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join("")}<Relationship Id="rId${sheets.length + 1}" Type="${OFFICE_REL}/styles" Target="styles.xml"/></Relationships>`);

  const contentTypes = part(`<Types xmlns="${CONTENT_TYPES_NS}">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheets
  .map(
    (_sheet, index) =>
      `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  )
  .join("\n")}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`);

  const rootRels = part(`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);

  const parts: Record<string, string> = {
    "[Content_Types].xml": contentTypes,
    "_rels/.rels": rootRels,
    "xl/workbook.xml": workbook,
    "xl/_rels/workbook.xml.rels": workbookRels,
    "xl/styles.xml": STYLES,
  };
  sheets.forEach((sheet, index) => {
    parts[`xl/worksheets/sheet${index + 1}.xml`] = sheetXml(sheet);
  });

  return zipParts(parts);
}

/** Build straight from the export input. */
export function buildBidReadyXlsx(input: OutlineInput): Uint8Array {
  return buildBidReadyXlsxBytes(buildExportModel(input));
}

export { xlsxFileName };
