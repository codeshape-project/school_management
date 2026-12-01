import { Router } from 'express';
import { authMiddleware } from '../../../middleware/authMiddleware.js';
import { adminOnly } from '../../../middleware/roleMiddleware.js';
import { ok, fail } from '../../../utils/response.js';
import { save, list } from './receipt.js';
import { searchStudents, getAccount, saveReceipt, listDues } from '../../../fee/feeAccountService.js';

const router = Router();
router.use(authMiddleware, adminOnly);

/* ---- fee account: student type-ahead, ledger / dues, receipt with fee lines ---- */
router.get('/students/search', async (req, res, next) => { try { return ok(res, await searchStudents(req.query)); } catch (e) { next(e); } });
router.get('/account', async (req, res, next) => { try { return ok(res, await getAccount(req.query)); } catch (e) { next(e); } });
router.get('/dues', async (req, res, next) => { try { return ok(res, await listDues(req.query)); } catch (e) { next(e); } });
router.post('/collect', async (req, res, next) => { try { return ok(res, await saveReceipt(req.body, req.user.id), 'Receipt saved successfully.', 201); } catch (e) { next(e); } });

/* ---- original generic save / list (kept as it was) ---- */
router.post('/', async (req,res,next)=>{ try { if(!req.body || typeof req.body !== 'object') return fail(res,'Form data is required.',400); return ok(res, await save(req.body.data ?? req.body, req.user.id), 'Saved successfully.', 201); } catch(e){ next(e); } });
router.get('/', async (req,res,next)=>{ try { return ok(res, await list(req.query)); } catch(e){ next(e); } });
export default router;
