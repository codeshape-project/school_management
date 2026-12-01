import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/roleMiddleware.js';
import { ok } from '../utils/response.js';
import * as svc from './accountService.js';
import * as reports from './accountReports.js';
import { createAccountPdf, createAccountExcel } from './accountExport.js';

const router = Router();
router.use(authMiddleware, adminOnly);

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

/* ---- numbers for the stat cards + drop-down values ---- */
router.get('/summary', wrap(async (_req, res) => ok(res, await svc.getSummary())));
router.get('/staff/search', wrap(async (req, res) => ok(res, await svc.searchStaff(req.query.q))));
router.get('/payment-modes', wrap(async (_req, res) => ok(res, svc.PAYMENT_MODES)));
router.get('/heads', wrap(async (req, res) => ok(res, await svc.listHeads(req.query.type))));
router.get('/parties', wrap(async (req, res) => ok(res, await svc.searchParties(req.query.type, req.query.q))));

/* ---- entries typed in the Account section ---- */
router.post('/entries', wrap(async (req, res) => {
  const row = await svc.createEntry(req.body, req.user.id);
  ok(res, row, `${row.entry_type === 'income' ? 'Income' : 'Expense'} saved. Voucher ${row.voucher_no}.`, 201);
}));
router.post('/entries/:id/cancel', wrap(async (req, res) =>
  ok(res, await svc.cancelEntry(req.params.id, req.body), 'Entry cancelled.')));

/* ---- reports (also used by the Income, Expense and Ledger screens) ---- */
router.get('/reports/meta', wrap(async (req, res) => ok(res, await reports.getMeta(req.query.type))));
router.get('/reports/data', wrap(async (req, res) => ok(res, await reports.buildReport(req.query))));

const fileName = (report, ext) =>
  `account-${report.type}-report-${new Date().toISOString().slice(0, 10)}.${ext}`;

router.get('/reports/pdf', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const pdf = await createAccountPdf(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'pdf')}"`);
  res.send(pdf);
}));

router.get('/reports/excel', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const buffer = await createAccountExcel(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'xlsx')}"`);
  res.send(Buffer.from(buffer));
}));

export default router;
