import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/roleMiddleware.js';
import { ok } from '../utils/response.js';
import * as svc from './healthService.js';
import * as reports from './healthReports.js';
import { createHealthPdf, createHealthExcel } from './healthExport.js';

const router = Router();
router.use(authMiddleware, adminOnly);

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

/* ---- dashboard numbers (medicines, low stock, today's visits) ---- */
router.get('/summary', wrap(async (_req, res) => ok(res, await svc.getSummary())));

/* ---- student / teacher search for the auto-fill ---- */
router.get('/people/search', wrap(async (req, res) => ok(res, await svc.searchPeople(req.query))));

/* ---- medicines + stock ---- */
router.get('/medicines', wrap(async (req, res) => ok(res, await svc.listMedicines(req.query))));
router.post('/medicines/stock', wrap(async (req, res) => {
  const r = await svc.saveStock(req.body, req.user.id);
  const m = r.medicine;
  const message = r.created
    ? `Medicine added. Available: ${m.quantity} ${m.unit || ''}`.trim()
    : r.delta > 0
      ? `Stock added. Available now: ${m.quantity} ${m.unit || ''}`.trim()
      : r.delta < 0
        ? `Stock removed. Available now: ${m.quantity} ${m.unit || ''}`.trim()
        : 'Medicine details updated.';
  ok(res, r, message, r.created ? 201 : 200);
}));

/* ---- health records (medicine given) ---- */
router.get('/visits', wrap(async (req, res) => ok(res, await svc.listVisits(req.query))));
router.post('/visits', wrap(async (req, res) =>
  ok(res, await svc.createVisit(req.body, req.user.id), 'Health record saved. Medicine stock reduced.', 201)));
router.post('/visits/:id/cancel', wrap(async (req, res) =>
  ok(res, await svc.cancelVisit(req.params.id, req.user.id), 'Health record cancelled. Medicines returned to stock.')));

/* ---- reports ---- */
router.get('/reports/meta', wrap(async (req, res) => ok(res, await reports.getMeta(req.query.type))));
router.get('/reports/data', wrap(async (req, res) => ok(res, await reports.buildReport(req.query))));

const fileName = (report, ext) =>
  `health-${report.type}-report-${new Date().toISOString().slice(0, 10)}.${ext}`;

router.get('/reports/pdf', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const pdf = await createHealthPdf(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'pdf')}"`);
  res.send(pdf);
}));

router.get('/reports/excel', wrap(async (req, res) => {
  const report = await reports.buildReport(req.query);
  const buffer = await createHealthExcel(report, reports.pickColumns(report, req.query.columns));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(report, 'xlsx')}"`);
  res.send(Buffer.from(buffer));
}));

export default router;
