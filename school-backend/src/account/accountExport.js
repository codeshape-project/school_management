import { customLogoPath } from '../settings/schoolSettings.js';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { SCHOOL_NAME, SCHOOL_ADDRESS } from '../store/storeSchool.js';

/* =========================================================
   PDF + EXCEL for the Account reports
   Same layout as the Store reports: school logo, name and
   address on top, then the table.
   (No "generated on" date / time is printed in these reports.)
========================================================= */

const NAVY = '#0b2a52';
const HEAD_BG = '#c8dce9';
const ZEBRA = '#f1f6fa';
const BOLD_BG = '#e3edf4';

const findLogo = () =>
  [
    customLogoPath(),
    path.resolve(process.cwd(), '../public/images/logo.png'),
    path.resolve(process.cwd(), 'public/images/logo.png'),
  ].find((p) => fs.existsSync(p));

const inr = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* one value as printed text */
const cellText = (column, v) => {
  if (v === null || v === undefined || v === '') return '';
  if (column.money) return inr(v);
  if (column.num) return String(Number(v));
  return String(v);
};

const summaryLine = (report) =>
  (report.summary || []).map((s) => `${s.label}: ${s.money ? inr(s.value) : s.value}`).join('     ');

/* ---------------------------------------------------------
   PDF
--------------------------------------------------------- */
export function createAccountPdf(report, columns) {
  return new Promise((resolve, reject) => {
    const rows = report.rows || [];
    const landscape = columns.length > 6;

    const doc = new PDFDocument({
      size: 'A4',
      layout: landscape ? 'landscape' : 'portrait',
      margin: 30,
      bufferPages: true,
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const pageWidth = doc.page.width - left - doc.page.margins.right;
    const bottomLimit = doc.page.height - 44;
    const PAD = 3;
    const FONT = 7.5;
    const snoWidth = 26;

    /* column widths: by the length of the label / data */
    const weights = columns.map((c) => {
      const sample = rows.slice(0, 80).map((r) => cellText(c, r[c.key]).length);
      const avg = sample.length ? sample.reduce((a, b) => a + b, 0) / sample.length : 0;
      return Math.min(Math.max(c.label.length * 0.8, avg, 6), 34);
    });
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
    const widths = weights.map((w) => ((pageWidth - snoWidth) * w) / weightSum);

    /* ---- school header ---- */
    const logo = findLogo();
    const top = doc.page.margins.top;
    if (logo) {
      try {
        doc.image(logo, left, top, { fit: [52, 52] });
      } catch {
        /* a broken logo file must not stop the report */
      }
    }
    doc.font('Helvetica-Bold').fontSize(17).fillColor(NAVY)
      .text(SCHOOL_NAME, left, top + 4, { width: pageWidth, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#333')
      .text(SCHOOL_ADDRESS, left, top + 26, { width: pageWidth, align: 'center' });

    doc.moveTo(left, top + 58).lineTo(left + pageWidth, top + 58).strokeColor(NAVY).lineWidth(1.2).stroke();

    doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY)
      .text(report.title.toUpperCase(), left, top + 66, { width: pageWidth, align: 'center' });

    doc.font('Helvetica').fontSize(8).fillColor('#333');
    doc.text(
      `Records: ${report.total}${report.truncated ? ' (first rows only)' : ''}`,
      left, doc.y + 2, { width: pageWidth, align: 'center' }
    );
    if (report.filterSummary?.length) {
      doc.text(report.filterSummary.join('   |   '), left, doc.y + 1, { width: pageWidth, align: 'center' });
    }
    if (report.summary?.length) {
      doc.font('Helvetica-Bold').fillColor(NAVY)
        .text(summaryLine(report), left, doc.y + 3, { width: pageWidth, align: 'center' });
    }

    let y = doc.y + 10;

    const drawHeader = () => {
      doc.font('Helvetica-Bold').fontSize(FONT);
      const h = Math.max(
        ...columns.map((c, i) => doc.heightOfString(c.label, { width: widths[i] - PAD * 2 })),
        10
      ) + PAD * 2;
      doc.rect(left, y, pageWidth, h).fill(HEAD_BG);
      doc.fillColor(NAVY);
      doc.text('S.No', left + PAD, y + PAD, { width: snoWidth - PAD * 2 });
      let x = left + snoWidth;
      columns.forEach((c, i) => {
        doc.text(c.label, x + PAD, y + PAD, { width: widths[i] - PAD * 2, align: c.num ? 'right' : 'left' });
        x += widths[i];
      });
      doc.rect(left, y, pageWidth, h).strokeColor('#7ca7c2').lineWidth(0.5).stroke();
      y += h;
    };

    drawHeader();

    let serial = 0;
    rows.forEach((row, index) => {
      const bold = Boolean(row._bold);
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT);
      const texts = columns.map((c) => cellText(c, row[c.key]));
      const h = Math.max(...texts.map((t, i) => doc.heightOfString(t, { width: widths[i] - PAD * 2 })), 10) + PAD * 2;

      if (y + h > bottomLimit) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHeader();
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT);
      }

      if (bold) doc.rect(left, y, pageWidth, h).fill(BOLD_BG);
      else if (index % 2 === 1) doc.rect(left, y, pageWidth, h).fill(ZEBRA);
      doc.fillColor(bold ? NAVY : '#111');
      doc.text(bold ? '' : String(++serial), left + PAD, y + PAD, { width: snoWidth - PAD * 2 });
      let x = left + snoWidth;
      texts.forEach((t, i) => {
        doc.text(t, x + PAD, y + PAD, { width: widths[i] - PAD * 2, align: columns[i].num ? 'right' : 'left' });
        x += widths[i];
      });
      doc.moveTo(left, y + h).lineTo(left + pageWidth, y + h).strokeColor('#d5e0e8').lineWidth(0.4).stroke();
      y += h;
    });

    if (!rows.length) {
      doc.fillColor('#555').font('Helvetica-Oblique').fontSize(9)
        .text('No records found for the selected filters.', left, y + 10, { width: pageWidth, align: 'center' });
    }

    /* ---- footer on every page: school + report name + page number (no date / time) ---- */
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      const page = doc.page;
      const savedBottom = page.margins.bottom;
      page.margins.bottom = 0; // write in the footer area without starting a new page
      doc.font('Helvetica').fontSize(7).fillColor('#666');
      doc.text(`${SCHOOL_NAME}  -  ${report.title}`, left, page.height - 28, { width: pageWidth / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${range.count}`, left + pageWidth / 2, page.height - 28, {
        width: pageWidth / 2, align: 'right', lineBreak: false,
      });
      page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}

/* ---------------------------------------------------------
   EXCEL
--------------------------------------------------------- */
export async function createAccountExcel(report, columns) {
  const wb = new ExcelJS.Workbook();
  wb.creator = SCHOOL_NAME;

  const totalCols = columns.length + 1; // + S.No
  const lastCol = Math.max(totalCols, 4);
  const HEADER_ROW = 7;

  const ws = wb.addWorksheet(String(report.title).replace(/[\\/?*[\]:]/g, ' ').slice(0, 30), {
    views: [{ state: 'frozen', ySplit: HEADER_ROW }],
    pageSetup: { orientation: totalCols > 7 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const logo = findLogo();
  if (logo) {
    try {
      const id = wb.addImage({ filename: logo, extension: 'png' });
      ws.addImage(id, { tl: { col: 0, row: 0 }, ext: { width: 62, height: 62 } });
    } catch {
      /* a broken logo file must not stop the report */
    }
  }

  const merged = (rowNumber, value, font, height) => {
    const row = ws.getRow(rowNumber);
    ws.mergeCells(rowNumber, 2, rowNumber, lastCol);
    const c = row.getCell(2);
    c.value = value;
    c.font = font;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (height) row.height = height;
  };

  merged(1, SCHOOL_NAME, { size: 16, bold: true, color: { argb: 'FF0B2A52' } }, 26);
  merged(2, SCHOOL_ADDRESS, { size: 10, color: { argb: 'FF333333' } }, 18);
  merged(3, report.title.toUpperCase(), { size: 12, bold: true, color: { argb: 'FF0B2A52' } }, 22);
  merged(4, `Records: ${report.total}`, { size: 9, color: { argb: 'FF444444' } }, 16);
  merged(5, (report.filterSummary || []).join('   |   '), { size: 9, color: { argb: 'FF444444' } }, 16);
  merged(6, summaryLine(report), { size: 9, bold: true, color: { argb: 'FF0B2A52' } }, 16);

  const thin = { style: 'thin' };
  const hair = { style: 'hair' };

  const header = ws.getRow(HEADER_ROW);
  header.values = ['S.No', ...columns.map((c) => c.label)];
  header.height = 22;
  header.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FF0B2A52' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8DCE9' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: thin, left: thin, bottom: thin, right: thin };
  });

  let serial = 0;
  (report.rows || []).forEach((r, i) => {
    const bold = Boolean(r._bold);
    const row = ws.addRow([
      bold ? '' : ++serial,
      ...columns.map((c) => {
        const v = r[c.key];
        if (c.num && v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v))) return Number(v);
        return v === null || v === undefined ? '' : String(v);
      }),
    ]);
    row.eachCell({ includeEmpty: true }, (c, col) => {
      const def = columns[col - 2];
      c.alignment = { vertical: 'top', wrapText: true, horizontal: def?.num ? 'right' : 'left' };
      c.border = { top: hair, left: hair, bottom: hair, right: hair };
      if (def?.money) c.numFmt = '#,##0.00';
      if (bold) {
        c.font = { bold: true, color: { argb: 'FF0B2A52' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE3EDF4' } };
      } else if (i % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F6FA' } };
    });
  });

  if (!(report.rows || []).length) {
    const row = ws.addRow(['', 'No records found for the selected filters.']);
    row.getCell(2).font = { italic: true, color: { argb: 'FF666666' } };
  }

  ws.getColumn(1).width = 8;
  columns.forEach((c, i) => {
    const longest = (report.rows || [])
      .slice(0, 200)
      .reduce((m, r) => Math.max(m, cellText(c, r[c.key]).length), c.label.length);
    ws.getColumn(i + 2).width = Math.min(Math.max(longest + 3, 11), 46);
  });

  return wb.xlsx.writeBuffer();
}
