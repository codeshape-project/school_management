import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/roleMiddleware.js';
import { ok } from '../utils/response.js';
import * as svc from './storeService.js';
import * as reports from './storeReports.js';
import { createStorePdf, createStoreExcel } from './storeExport.js';

const router = Router();
router.use(authMiddleware, adminOnly);

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

/* ---- numbers for the screens + dropdown values ---- */
router.get('/summary', wrap(async (_req, res) => ok(res, await svc.getSummary())));
router.get('/staff/search', wrap(async (req, res) => ok(res, await svc.searchStaff(req.query.q))));
router.get('/suppliers', wrap(async (req, res) => ok(res, await svc.listSuppliers(req.query.q))));
router.get('/payment-modes', wrap(async (_req, res) => ok(res, svc.PAYMENT_MODES)));

/* ---- items + stock ---- */
router.get('/items', wrap(async (req, res) => ok(res, await svc.listItems(req.query))));
router.post('/items/stock', wrap(async (req, res) => {
  const r = await svc.saveItemStock(req.body, req.user.id);
  const i = r.item;
  const left = `${i.quantity} ${i.unit || ''}`.trim();
  const message = r.created
    ? `Item added. Available: ${left}`
    : r.delta > 0 ? `Stock added. Available now: ${left}`
    : r.delta < 0 ? `Stock removed. Available now: ${left}`
    : 'Item details updated.';
  ok(res, r, message, r.created ? 201 : 200);
}));

/* ---- purchases ---- */
router.get('/purchases', wrap(async (req, res) => ok(res, await svc.listPurchases(req.query))));
router.get('/purchases/:id', wrap(async (req, res) => ok(res, await svc.getPurchase(req.params.id))));
router.post('/purchases', wrap(async (req, res) =>
  ok(res, await svc.createPurchase(req.body, req.user.id), 'Purchase saved. Stock increased.', 201)));
router.post('/purchases/:id/cancel', wrap(async (req, res) =>
  ok(res, await svc.cancelPurchase(req.params.id, req.user.id), 'Purchase cancelled. Stock reduced back.')));
router.post('/purchases/:id/payments', wrap(async (req, res) =>
  ok(res, await svc.addPayment(req.params.id, req.body, req.user.id), 'Payment saved successfully.', 201)));

/* ---- issues ---- */
router.get('/issues', wrap(async (req, res) => ok(res, await svc.listIssues(req.query))));
router.post('/issues', wrap(async (req, res) =>
  ok(res, await svc.createIssue(req.body, req.user.id), 'Items issued. Stock reduced.', 201)));
router.post('/issues/:id/cancel', wrap(async (req, res) =>
  ok(res, await svc.cancelIssue(req.params.id, req.user.id), 'Issue cancelled. Items returned to stock.')));

/* ---- reports ---- */
router.get('/reports/meta', wrap(async (req, res) => ok(res, await reports.getMeta(req.query.type))));
router.get('/reports/data', wrap(async (req, res) => ok(res, await reports.buildReport(req.query))));

const fileName = (report, ext) =>
  `store-${report.type}-report-${new Date().toISOString().slice(0, 10)}.${ext}`;

router.get('/reports/pdf', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const pdf = await createStorePdf(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'pdf')}"`);
  res.send(pdf);
}));

router.get('/reports/excel', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const buffer = await createStoreExcel(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'xlsx')}"`);
  res.send(Buffer.from(buffer));
}));

export default router;
