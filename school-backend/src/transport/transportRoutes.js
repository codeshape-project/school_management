import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/roleMiddleware.js';
import { ok } from '../utils/response.js';
import * as svc from './transportService.js';

const router = Router();
router.use(authMiddleware, adminOnly);

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    next(e);
  }
};

/* ---- vehicles ---- */
router.get('/vehicles', wrap(async (req, res) => ok(res, await svc.listVehicles(req.query))));
router.post('/vehicles', wrap(async (req, res) => ok(res, await svc.saveVehicle(req.body, req.user.id), 'Vehicle saved successfully.', 201)));
router.put('/vehicles/:id', wrap(async (req, res) => ok(res, await svc.saveVehicle(req.body, req.user.id, req.params.id), 'Vehicle updated successfully.')));

/* ---- routes and stops ---- */
router.get('/routes', wrap(async (req, res) => ok(res, await svc.listRoutes(req.query))));
router.post('/routes', wrap(async (req, res) => ok(res, await svc.saveRoute(req.body, req.user.id), 'Route saved successfully.', 201)));
router.put('/routes/:id', wrap(async (req, res) => ok(res, await svc.saveRoute(req.body, req.user.id, req.params.id), 'Route updated successfully.')));

/* ---- students ---- */
router.get('/students/search', wrap(async (req, res) => ok(res, await svc.findStudents(req.query.q || ''))));

/* ---- allotments ---- */
router.get('/allotments', wrap(async (req, res) => ok(res, await svc.listAllotments(req.query))));
router.get('/allotments/:id', wrap(async (req, res) => ok(res, await svc.getAllotment(req.params.id))));
router.post('/allotments', wrap(async (req, res) => ok(res, await svc.saveAllotment(req.body, req.user.id), 'Transport allotted successfully.', 201)));
router.put('/allotments/:id', wrap(async (req, res) => ok(res, await svc.saveAllotment(req.body, req.user.id, req.params.id), 'Allotment updated successfully.')));
router.post('/allotments/:id/cancel', wrap(async (req, res) => ok(res, await svc.cancelAllotment(req.params.id, req.body), 'Allotment cancelled.')));

/* ---- fee receipts ---- */
router.post('/payments', wrap(async (req, res) => ok(res, await svc.collectFee(req.body, req.user.id), 'Conveyance fee received successfully.', 201)));
router.get('/payments', wrap(async (req, res) => ok(res, await svc.listReceipts(req.query))));
router.get('/payments/:id', wrap(async (req, res) => ok(res, await svc.getReceipt(req.params.id))));
router.post('/payments/:id/cancel', wrap(async (req, res) => ok(res, await svc.cancelReceipt(req.params.id, req.body), 'Receipt cancelled.')));

/* ---- reports ---- */
router.get('/reports/students', wrap(async (req, res) => ok(res, await svc.reportStudents(req.query))));
router.get('/reports/dues', wrap(async (req, res) => ok(res, await svc.reportDues(req.query))));
router.get('/reports/vehicles', wrap(async (req, res) => ok(res, await svc.reportVehicles(req.query))));

/* ---- repair and maintenance ---- */
router.get('/maintenance', wrap(async (req, res) => ok(res, await svc.listMaintenance(req.query))));
router.post('/maintenance', wrap(async (req, res) => ok(res, await svc.saveMaintenance(req.body, req.user.id), 'Record saved successfully.', 201)));
router.put('/maintenance/:id', wrap(async (req, res) => ok(res, await svc.saveMaintenance(req.body, req.user.id, req.params.id), 'Record updated successfully.')));
router.delete('/maintenance/:id', wrap(async (req, res) => ok(res, await svc.deleteMaintenance(req.params.id), 'Record deleted.')));

export default router;
