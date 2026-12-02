import { SCHOOL_NAME, SCHOOL_ADDRESS } from '../store/storeSchool.js';
import { customLogoPath } from '../settings/schoolSettings.js';
import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/roleMiddleware.js';
import { ok } from '../utils/response.js';
import * as svc from './libraryService.js';
import { createStoreStylePdf } from '../pdf/storeStylePdf.js';

const router = Router();
router.use(authMiddleware, adminOnly);

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    next(e);
  }
};

const day = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : '');
const findLogo = () =>
  [
    customLogoPath(),
    path.resolve(process.cwd(), '../public/images/logo.png'),
    path.resolve(process.cwd(), 'public/images/logo.png'),
  ].find((p) => fs.existsSync(p));

/* ---- books ---- */
router.get('/books', wrap(async (req, res) => ok(res, await svc.listBooks(req.query))));
router.get('/books/lookup/:bookNo', wrap(async (req, res) => ok(res, await svc.getBookByNo(req.params.bookNo))));
router.post('/books', wrap(async (req, res) => ok(res, await svc.saveBook(req.body, req.user.id), 'Book saved successfully.', 201)));
router.put('/books/:id', wrap(async (req, res) => ok(res, await svc.saveBook(req.body, req.user.id, req.params.id), 'Book updated successfully.')));

/* ---- members ---- */
router.get('/members', wrap(async (req, res) => ok(res, await svc.listMembers(req.query))));
router.post('/members', wrap(async (req, res) => ok(res, await svc.saveMember(req.body, req.user.id), 'Library member saved successfully.', 201)));
router.put('/members/:id', wrap(async (req, res) => ok(res, await svc.saveMember(req.body, req.user.id, req.params.id), 'Library member updated successfully.')));

/* ---- students / issue / return ---- */
router.get('/students/search', wrap(async (req, res) => ok(res, await svc.findStudents(req.query.q || ''))));
router.post('/issues', wrap(async (req, res) => ok(res, await svc.issueBook(req.body, req.user.id), 'Book issued successfully.', 201)));
router.get('/issues/active', wrap(async (req, res) => ok(res, await svc.activeIssues(req.query.q || ''))));
router.post('/returns', wrap(async (req, res) => ok(res, await svc.returnBook(req.body, req.user.id), 'Book returned successfully.', 201)));

/* ---- reports ---- */
router.get('/reports/data', wrap(async (req, res) => ok(res, await svc.reportData(req.query))));

router.get('/reports/excel', wrap(async (req, res) => {
  const d = await svc.reportData(req.query);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'School Management';

  const addSheet = (name, heads, rows) => {
    const ws = wb.addWorksheet(name);
    const last = heads.length;
    ws.mergeCells(1, 2, 1, last);
    ws.getCell(1, 2).value = SCHOOL_NAME;
    ws.getCell(1, 2).font = { bold: true, size: 16 };
    ws.mergeCells(2, 2, 2, last);
    ws.getCell(2, 2).value = SCHOOL_ADDRESS;
    ws.mergeCells(3, 2, 3, last);
    ws.getCell(3, 2).value = `LIBRARY - ${name.toUpperCase()}`;
    ws.getCell(3, 2).font = { bold: true, size: 13 };
    const logo = findLogo();
    if (logo) {
      const imageId = wb.addImage({ filename: logo, extension: 'png' });
      ws.addImage(imageId, { tl: { col: 0, row: 0 }, ext: { width: 60, height: 60 } });
    }
    ws.getRow(5).values = heads;
    ws.getRow(5).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(5).eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF174F7B' } };
    });
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c) => (c.width = 20));
  };

  addSheet('Book Stock',
    ['Book No', 'Title', 'Author', 'Category', 'Total Qty', 'Available Qty', 'Issued Qty', 'Status'],
    d.books.map((b) => [b.book_no, b.title, b.author, b.category, b.total_quantity, b.available_quantity, b.total_quantity - b.available_quantity, b.status]));
  addSheet('Issue Register',
    ['Issue No', 'Book No', 'Book', 'Student', 'Class', 'Issue Date', 'Due Date', 'Issued', 'Returned', 'Status'],
    d.issues.map((i) => [i.issue_no, i.book_no, i.title, i.student_name, `${i.class_name || ''} ${i.section || ''}`.trim(), day(i.issue_date), day(i.due_date), i.issued_quantity, i.returned_quantity, i.status]));
  addSheet('Return Register',
    ['Issue No', 'Book No', 'Book', 'Student', 'Returned Qty', 'Return Date', 'Received By'],
    d.returns.map((r) => [r.issue_no, r.book_no, r.title, r.student_name, r.returned_quantity, day(r.return_date), r.member_name]));
  addSheet('Overdue',
    ['Issue No', 'Book No', 'Book', 'Student', 'Due Date', 'Outstanding'],
    d.overdue.map((i) => [i.issue_no, i.book_no, i.title, i.student_name, day(i.due_date), i.outstanding]));

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="library-report.xlsx"');
  await wb.xlsx.write(res);
  res.end();
}));

router.get('/reports/pdf', wrap(async (req, res) => {
  const d = await svc.reportData(req.query);

  // [column label, key, right-aligned?]
  const section = (title, cols, rows) => ({
    title,
    columns: cols.map(([label, key, num]) => ({ key, label, num: Boolean(num) })),
    rows,
  });

  const pdf = await createStoreStylePdf({
    title: 'Library Report',
    sections: [
      section('Book Stock',
        [['Book No', 'no'], ['Title', 'title'], ['Total', 'total', 1], ['Available', 'available', 1], ['Issued', 'issued', 1]],
        d.books.map((b) => ({
          no: b.book_no, title: b.title, total: b.total_quantity, available: b.available_quantity,
          issued: b.total_quantity - b.available_quantity,
        }))),
      section('Overdue Books',
        [['Issue No', 'no'], ['Book', 'book'], ['Student', 'student'], ['Due Date', 'due'], ['Outstanding', 'out', 1]],
        d.overdue.map((i) => ({
          no: i.issue_no, book: `${i.book_no} ${i.title}`, student: i.student_name, due: day(i.due_date), out: i.outstanding,
        }))),
      section('Issue Register',
        [['Issue No', 'no'], ['Book', 'book'], ['Student', 'student'], ['Issued', 'issued'], ['Due', 'due'], ['Qty', 'qty', 1], ['Status', 'status']],
        d.issues.map((i) => ({
          no: i.issue_no, book: `${i.book_no} ${i.title}`, student: i.student_name, issued: day(i.issue_date),
          due: day(i.due_date), qty: i.issued_quantity, status: i.status,
        }))),
    ],
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="library-report.pdf"');
  res.send(pdf);
}));

export default router;
