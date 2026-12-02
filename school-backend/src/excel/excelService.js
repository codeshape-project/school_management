import { customLogoPath } from '../settings/schoolSettings.js';
import fs from "node:fs";
import path from "node:path";
import { SCHOOL_NAME, SCHOOL_ADDRESS } from "../store/storeSchool.js";

/* =========================================================
   EXCEL REPORT  (Reports dashboard: every module)
   Same layout as the Store report Excel:
   school logo + name + address, report title, records / filters line,
   totals line, blue table header, zebra rows, TOTAL row.
========================================================= */

const NAVY = "FF0B2A52";

const findLogo = () =>
  [
    customLogoPath(),
    path.resolve(process.cwd(), "../public/images/logo.png"),
    path.resolve(process.cwd(), "public/images/logo.png"),
  ].find((p) => fs.existsSync(p));

const fmtNum = (n) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });

export async function createExcelReport(report, title = "School Report") {
  let ExcelJS;
  try {
    ExcelJS = (await import("exceljs")).default;
  } catch {
    throw Object.assign(
      new Error("Excel export needs the 'exceljs' package. Run: npm install exceljs"),
      { status: 500 }
    );
  }

  const cols = report.columns || [];
  const rows = report.rows || [];
  const totalCols = cols.length + 1; // + S.No
  const lastCol = Math.max(totalCols, 4);
  const HEADER_ROW = 7;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = SCHOOL_NAME;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(
    String(report.sourceLabel || "Report").replace(/[\\/?*[\]:]/g, " ").slice(0, 30),
    {
      views: [{ state: "frozen", ySplit: HEADER_ROW }],
      pageSetup: {
        orientation: totalCols > 7 ? "landscape" : "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    }
  );

  /* ---- school logo, name, address ---- */
  const logo = findLogo();
  if (logo) {
    try {
      const imageId = workbook.addImage({ filename: logo, extension: "png" });
      sheet.addImage(imageId, { tl: { col: 0, row: 0 }, ext: { width: 62, height: 62 } });
    } catch {
      /* a broken logo file must not stop the report */
    }
  }

  const merged = (rowNumber, value, font, height) => {
    const row = sheet.getRow(rowNumber);
    sheet.mergeCells(rowNumber, 2, rowNumber, lastCol);
    const cell = row.getCell(2);
    cell.value = value;
    cell.font = font;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    if (height) row.height = height;
  };

  const totalKeys = Object.keys(report.totals || {});
  const totalsText = totalKeys.length
    ? "Totals  -  " +
      totalKeys
        .map((k) => `${cols.find((c) => c.key === k)?.label || k}: ${fmtNum(report.totals[k])}`)
        .join("     ")
    : "";

  merged(1, SCHOOL_NAME, { size: 16, bold: true, color: { argb: NAVY } }, 26);
  merged(2, SCHOOL_ADDRESS, { size: 10, color: { argb: "FF333333" } }, 18);
  merged(3, String(title).toUpperCase(), { size: 12, bold: true, color: { argb: NAVY } }, 22);
  merged(
    4,
    `Records: ${report.total}`,
    { size: 9, color: { argb: "FF444444" } },
    16
  );
  merged(5, (report.filterSummary || []).join("   |   "), { size: 9, color: { argb: "FF444444" } }, 16);
  merged(6, totalsText, { size: 9, bold: true, color: { argb: NAVY } }, 16);

  /* ---- header row ---- */
  const thin = { style: "thin" };
  const hair = { style: "hair" };
  const header = sheet.getRow(HEADER_ROW);
  header.values = ["S.No", ...cols.map((c) => c.label)];
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: NAVY } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC8DCE9" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { top: thin, left: thin, bottom: thin, right: thin };
  });

  /* ---- data ---- */
  rows.forEach((r, i) => {
    const row = sheet.addRow([i + 1, ...cols.map((c) => r[c.key] ?? "")]);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = { top: hair, left: hair, bottom: hair, right: hair };
      if (i % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F6FA" } };
    });
  });

  if (!rows.length) {
    const row = sheet.addRow(["", "No records found for the selected filters."]);
    row.getCell(2).font = { italic: true, color: { argb: "FF666666" } };
  }

  /* ---- totals row ---- */
  if (totalKeys.length && rows.length) {
    const totalRow = sheet.addRow([
      "",
      ...cols.map((c, i) =>
        i === 0 ? "TOTAL" : report.totals[c.key] !== undefined ? report.totals[c.key] : ""
      ),
    ]);
    totalRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { bold: true, color: { argb: NAVY } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE3EDF4" } };
      cell.border = { top: thin, left: thin, bottom: thin, right: thin };
    });
  }

  /* ---- widths ---- */
  sheet.getColumn(1).width = 8;
  cols.forEach((c, i) => {
    const longest = rows
      .slice(0, 200)
      .reduce((m, r) => Math.max(m, String(r[c.key] ?? "").length), c.label.length);
    sheet.getColumn(i + 2).width = Math.min(Math.max(longest + 3, 11), 46);
  });

  if (rows.length) {
    sheet.autoFilter = {
      from: { row: HEADER_ROW, column: 1 },
      to: { row: HEADER_ROW + rows.length, column: totalCols },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
