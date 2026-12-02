import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { fail, ok } from '../utils/response.js';
import { getCurrentUser, loginUser } from './auth.js';

const router = Router();

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return fail(res, 'ID / email and password are required.', 400);
    const data = await loginUser(String(email).trim(), String(password));
    return ok(res, data, 'Login successful.');
  } catch (err) { next(err); }
});

router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const user = await getCurrentUser(req.user);
    if (!user) return fail(res, 'Account not found or disabled.', 401);
    return ok(res, { user }, 'Authenticated.');
  } catch (err) { next(err); }
});

router.post('/logout', authMiddleware, (_req, res) => ok(res, null, 'Logged out.'));

export default router;
