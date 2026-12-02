import { customLogoPath } from '../settings/schoolSettings.js';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { SCHOOL_NAME, SCHOOL_ADDRESS } from '../store/storeSchool.js';

/* =========================================================
   STORE-STYLE PDF
   The same report design as the Store section reports:
   school logo + name + address, navy rule, report title,
   records / filters / totals lines, blue table header,
   zebra rows, footer with page numbers.

   Used by the Student / Fee reports, Hostel and Library PDFs,
   so every report PDF in the software looks the same.

   sections = [{ title?, columns: [{ key, label, num? }], rows: [{ key: value }] }]
   One section = one table (a section title is printed only when given).
========================================================= */

const NAVY = '#0b2a52';
const HEAD_BG = '#c8dce9';
const ZEBRA = '#f1f6fa';

const findLogo = () =>
  [
    customLogoPath(),
    path.resolve(process.cwd(), '../public/images/logo.png'),
    path.resolve(process.cwd(), 'public/images/logo.png'),
  ].find((p) => fs.existsSync(p));

const nowIST = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
const cell = (v) => (v === null || v === undefined ? '' : String(v));

export function createStoreStylePdf({
  title,
  sections,
  recordsText = '',
  filterSummary = [],
  summaryText = '',
  showGenerated = false, // reports do not print the date / time they were made
}) {
  return new Promise((resolve, reject) => {
    const widest = Math.max(...sections.map((s) => s.columns.length), 1);
    const landscape = widest > 6;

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
      .text(String(title).toUpperCase(), left, top + 66, { width: pageWidth, align: 'center' });

    doc.font('Helvetica').fontSize(8).fillColor('#333');
    const line = [showGenerated ? `Generated: ${nowIST()}` : '', recordsText].filter(Boolean).join('   |   ');
    if (line) doc.text(line, left, doc.y + 2, { width: pageWidth, align: 'center' });
    if (filterSummary.length) {
      doc.text(filterSummary.join('   |   '), left, doc.y + 1, { width: pageWidth, align: 'center' });
    }
    if (summaryText) {
      doc.font('Helvetica-Bold').fillColor(NAVY)
        .text(summaryText, left, doc.y + 3, { width: pageWidth, align: 'center' });
    }

    let y = doc.y + 10;

    sections.forEach((section, sIndex) => {
      const columns = section.columns;
      const rows = section.rows || [];

      /* column widths: by the length of the label / data */
      const weights = columns.map((c) => {
        const sample = rows.slice(0, 80).map((r) => cell(r[c.key]).length);
        const avg = sample.length ? sample.reduce((a, b) => a + b, 0) / sample.length : 0;
        return Math.min(Math.max(c.label.length * 0.8, avg, 6), 34);
      });
      const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
      const widths = weights.map((w) => ((pageWidth - snoWidth) * w) / weightSum);

      const headerHeight = () => {
        doc.font('Helvetica-Bold').fontSize(FONT);
        return Math.max(
          ...columns.map((c, i) => doc.heightOfString(c.label, { width: widths[i] - PAD * 2 })),
          10
        ) + PAD * 2;
      };

      const drawHeader = () => {
        const h = headerHeight();
        doc.font('Helvetica-Bold').fontSize(FONT);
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

      const drawSectionTitle = () => {
        if (!section.title) return;
        doc.font('Helvetica-Bold').fontSize(10).fillColor(NAVY)
          .text(section.title, left, y, { width: pageWidth });
        y = doc.y + 3;
      };

      // keep the section title, header and first row together
      const need = (section.title ? 22 : 0) + headerHeight() + 24;
      if (sIndex > 0) y += 12;
      if (y + need > bottomLimit) {
        doc.addPage();
        y = doc.page.margins.top;
      }

      drawSectionTitle();
      drawHeader();

      rows.forEach((row, index) => {
        doc.font('Helvetica').fontSize(FONT);
        const texts = columns.map((c) => cell(row[c.key]));
        const h = Math.max(...texts.map((t, i) => doc.heightOfString(t, { width: widths[i] - PAD * 2 })), 10) + PAD * 2;

        if (y + h > bottomLimit) {
          doc.addPage();
          y = doc.page.margins.top;
          drawHeader();
          doc.font('Helvetica').fontSize(FONT);
        }

        if (index % 2 === 1) doc.rect(left, y, pageWidth, h).fill(ZEBRA);
        doc.fillColor('#111');
        doc.text(String(index + 1), left + PAD, y + PAD, { width: snoWidth - PAD * 2 });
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
          .text('No records found for the selected filters.', left, y + 6, { width: pageWidth, align: 'center' });
        y += 24;
      }
    });

    /* ---- footer on every page ---- */
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      const page = doc.page;
      const savedBottom = page.margins.bottom;
      page.margins.bottom = 0; // write in the footer area without starting a new page
      doc.font('Helvetica').fontSize(7).fillColor('#666');
      doc.text(`${SCHOOL_NAME}  -  ${title}`, left, page.height - 28, { width: pageWidth / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${range.count}`, left + pageWidth / 2, page.height - 28, {
        width: pageWidth / 2, align: 'right', lineBreak: false,
      });
      page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
