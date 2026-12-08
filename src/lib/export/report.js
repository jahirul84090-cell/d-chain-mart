// One description of a report, rendered either as a spreadsheet or as a PDF.
//
// A caller builds { title, subtitle, columns, rows, totals } and picks a
// format; everything about how the two files look lives here, so an export
// added later gets the same header, the same number formats and the same
// totals row without repeating any of it.

import ExcelJS from "exceljs";

import { htmlToPdf } from "../pdf-browser";
import { toDhakaISODate } from "../date-range";
import { SITE_NAME } from "../site";

// Column types decide alignment, the spreadsheet number format and how a
// value is printed in the PDF.
//   text    plain string
//   int     whole number, right aligned
//   money   taka amount, right aligned
//   percent one decimal place, right aligned
//   date    already-formatted date string, left aligned
const NUMERIC = new Set(["int", "money", "percent"]);

const EXCEL_FORMATS = {
  int: "#,##0",
  money: '"Tk" #,##0',
  percent: '0.0"%"',
};

// The site's own headless Chrome ships with very few fonts and the Taka sign
// can print as an empty box, so PDFs spell it out, matching the invoice.
// Grouping is en-BD (5,567,650) like formatBDT, not the en-IN lakh grouping
// (55,67,650), so a figure in the file matches the same figure on screen.
const pdfMoney = (value) =>
  `Tk ${Number(value || 0).toLocaleString("en-BD", { maximumFractionDigits: 0 })}`;

const pdfCell = (value, type) => {
  if (value === null || value === undefined || value === "") return type === "text" ? "" : "—";
  if (type === "money") return pdfMoney(value);
  if (type === "int") return Number(value).toLocaleString("en-BD");
  if (type === "percent") return `${Number(value).toFixed(1)}%`;
  return String(value);
};

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/* ── Spreadsheet ─────────────────────────────────────────────── */

export async function toWorkbook({ title, subtitle, columns, rows, totals }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = SITE_NAME;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.columns = columns.map((column) => ({ width: column.width || 16 }));

  // Title block, then a blank line, then the table. Row 4 is the header.
  const titleRow = sheet.addRow([title]);
  titleRow.font = { bold: true, size: 14 };
  sheet.mergeCells(1, 1, 1, columns.length);

  const subtitleRow = sheet.addRow([subtitle]);
  subtitleRow.font = { size: 10, color: { argb: "FF6B7280" } };
  sheet.mergeCells(2, 1, 2, columns.length);

  sheet.addRow([]);

  const headerRow = sheet.addRow(columns.map((column) => column.header));
  headerRow.font = { bold: true, size: 11 };
  headerRow.alignment = { vertical: "middle" };
  headerRow.eachCell((cell, index) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFD1D5DB" } } };
    if (NUMERIC.has(columns[index - 1].type)) cell.alignment = { horizontal: "right" };
  });

  // The header stays put while the sheet is scrolled, and the table can be
  // filtered straight away in Excel.
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: columns.length },
  };

  for (const row of rows) {
    const added = sheet.addRow(columns.map((column) => row[column.key] ?? null));
    added.eachCell((cell, index) => {
      const { type } = columns[index - 1];
      if (EXCEL_FORMATS[type]) cell.numFmt = EXCEL_FORMATS[type];
      if (NUMERIC.has(type)) cell.alignment = { horizontal: "right" };
    });
  }

  if (totals) {
    const totalRow = sheet.addRow(
      columns.map((column, index) =>
        index === 0 ? totals.label || "Total" : totals.values[column.key] ?? null
      )
    );
    totalRow.font = { bold: true };
    totalRow.eachCell((cell, index) => {
      const { type } = columns[index - 1];
      if (EXCEL_FORMATS[type]) cell.numFmt = EXCEL_FORMATS[type];
      if (NUMERIC.has(type)) cell.alignment = { horizontal: "right" };
      cell.border = { top: { style: "thin", color: { argb: "FF9CA3AF" } } };
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/* ── PDF ─────────────────────────────────────────────────────── */

function reportHtml({ title, subtitle, columns, rows, totals }) {
  const head = columns
    .map(
      (column) =>
        `<th class="${NUMERIC.has(column.type) ? "num" : ""}">${esc(column.header)}</th>`
    )
    .join("");

  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map(
            (column) =>
              `<td class="${NUMERIC.has(column.type) ? "num" : ""}">${esc(
                pdfCell(row[column.key], column.type)
              )}</td>`
          )
          .join("")}</tr>`
    )
    .join("");

  const totalRow = totals
    ? `<tr class="totals">${columns
        .map((column, index) =>
          index === 0
            ? `<td>${esc(totals.label || "Total")}</td>`
            : `<td class="${NUMERIC.has(column.type) ? "num" : ""}">${esc(
                totals.values[column.key] === undefined
                  ? ""
                  : pdfCell(totals.values[column.key], column.type)
              )}</td>`
        )
        .join("")}</tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(title)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; color: #111827; font-size: 10px; }
  h1 { margin: 0; font-size: 17px; font-weight: 600; }
  .sub { margin: 4px 0 0; font-size: 10px; color: #6b7280; }
  .head { border-bottom: 1px solid #d1d5db; padding-bottom: 10px; margin-bottom: 14px;
          display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .brand { font-size: 10px; color: #6b7280; text-align: right; white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; }
  /* Repeat the header on every printed page. */
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th, td { padding: 6px 8px; border-bottom: 1px solid #f3f4f6; text-align: left; vertical-align: top; }
  th { background-color: #f3f4f6; font-weight: 600; font-size: 9px; color: #374151;
       border-bottom: 1px solid #d1d5db; }
  .num { text-align: right; white-space: nowrap; }
  tr.totals td { font-weight: 700; border-top: 1px solid #9ca3af; border-bottom: none;
                 background-color: #f9fafb; }
  .empty { padding: 32px; text-align: center; color: #6b7280; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${esc(title)}</h1>
      <p class="sub">${esc(subtitle)}</p>
    </div>
    <div class="brand">${esc(SITE_NAME)}</div>
  </div>
  ${
    rows.length
      ? `<table><thead><tr>${head}</tr></thead><tbody>${body}${totalRow}</tbody></table>`
      : `<p class="empty">Nothing to export</p>`
  }
</body>
</html>`;
}

export function toPdf(report) {
  // Wide tables are easier to read across the page.
  return htmlToPdf(reportHtml(report), { landscape: report.columns.length > 6 });
}

/* ── Response ────────────────────────────────────────────────── */

const TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/**
 * Build the file and the response headers that make a browser download it.
 * `format` is "xlsx" or "pdf"; anything else is treated as a spreadsheet.
 */
export async function buildExport(report, format, baseName, fileSuffix = "") {
  const kind = format === "pdf" ? "pdf" : "xlsx";
  const body = kind === "pdf" ? await toPdf(report) : await toWorkbook(report);
  // The days covered when a range was chosen, otherwise the day it was run.
  // Either way the name sorts sensibly in a folder listing.
  const stamp = fileSuffix || `-${toDhakaISODate(new Date())}`;
  const filename = `${baseName}${stamp}.${kind}`;

  return {
    body,
    headers: {
      "Content-Type": TYPES[kind],
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(body.length),
      "Cache-Control": "no-store",
    },
  };
}
