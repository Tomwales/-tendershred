/**
 * Builds the free compliance matrix template downloads served from
 * /resources/compliance-matrix-template:
 *
 *   public/resources/compliance-matrix-template.csv
 *   public/resources/compliance-matrix-template.xlsx
 *
 * Deterministic: the same columns always produce byte-identical files.
 * Re-run after changing the columns:
 *
 *   bun scripts/build-compliance-template.ts
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  CONTENT_TYPES_NS,
  OFFICE_REL,
  RELS_NS,
  part,
  xml,
  zipParts,
} from "../src/lib/export/xml";

/** The nine columns post 1 names, in order. */
export const TEMPLATE_COLUMNS = [
  "Ref",
  "Requirement (verbatim)",
  "Category",
  "Mandatory",
  "Limit",
  "Deadline",
  "Owner",
  "Evidence",
  "Status",
] as const;

const BLANK_ROWS = 30;
const OUT_DIR = path.join(import.meta.dir, "..", "public", "resources");

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function buildCsv(): string {
  const header = TEMPLATE_COLUMNS.map(csvCell).join(",");
  const blank = TEMPLATE_COLUMNS.map(() => "").join(",");
  const rows = Array.from({ length: BLANK_ROWS }, () => blank);
  return `${[header, ...rows].join("\r\n")}\r\n`;
}

const STYLES = part(`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF111827"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);

const COLUMN_WIDTHS = [9, 58, 13, 13, 10, 13, 14, 34, 12];

const DROPDOWNS: { column: number; values: readonly string[] }[] = [
  { column: 3, values: ["Mandatory", "Desirable"] },
  { column: 2, values: ["Technical", "Commercial", "Legal", "Experience"] },
  { column: 8, values: ["Covered", "Partial", "Gap"] },
];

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

function buildSheet(): string {
  const lastColumn = columnName(TEMPLATE_COLUMNS.length - 1);
  const lastRow = BLANK_ROWS + 1;
  const header = TEMPLATE_COLUMNS.map(
    (cell, column) =>
      `<c r="${columnName(column)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`,
  ).join("");
  const blankRows = Array.from({ length: BLANK_ROWS }, (_, rowIndex) => {
    const row = rowIndex + 2;
    const cells = TEMPLATE_COLUMNS.map(
      (_cell, column) => `<c r="${columnName(column)}${row}" s="2"/>`,
    ).join("");
    return `<row r="${row}">${cells}</row>`;
  }).join("");
  const cols = COLUMN_WIDTHS.map(
    (width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
  ).join("");
  const validations = DROPDOWNS.map(({ column, values }) => {
    const letter = columnName(column);
    return `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="0" sqref="${letter}2:${letter}${lastRow}"><formula1>"${values.join(",")}"</formula1></dataValidation>`;
  }).join("");

  return part(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE_REL}">
<dimension ref="A1:${lastColumn}${lastRow}"/>
<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData><row r="1">${header}</row>${blankRows}</sheetData>
<autoFilter ref="A1:${lastColumn}${lastRow}"/>
<dataValidations count="${DROPDOWNS.length}">${validations}</dataValidations>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`);
}

function buildXlsx(): Uint8Array {
  const workbook = part(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE_REL}">
<sheets><sheet name="Compliance matrix" sheetId="1" r:id="rId1"/></sheets>
</workbook>`);
  const workbookRels = part(`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE_REL}/styles" Target="styles.xml"/></Relationships>`);
  const contentTypes = part(`<Types xmlns="${CONTENT_TYPES_NS}">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`);
  const rootRels = part(`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);

  return zipParts({
    "[Content_Types].xml": contentTypes,
    "_rels/.rels": rootRels,
    "xl/workbook.xml": workbook,
    "xl/_rels/workbook.xml.rels": workbookRels,
    "xl/styles.xml": STYLES,
    "xl/worksheets/sheet1.xml": buildSheet(),
  });
}

await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, "compliance-matrix-template.csv"), buildCsv(), "utf8");
await writeFile(path.join(OUT_DIR, "compliance-matrix-template.xlsx"), buildXlsx());
console.log("Wrote compliance-matrix-template.csv and compliance-matrix-template.xlsx to public/resources");
