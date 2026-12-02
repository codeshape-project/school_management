import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { strictAdminOnly } from '../middleware/roleMiddleware.js';
import { fail, ok } from '../utils/response.js';
import { getSchoolSettings, updateSchoolSettings } from './schoolSettings.js';
import { cleanPermissions, forgetStaff, MODULES } from './permissions.js';

const router = Router();

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

/* ---------- school profile ----------
   GET is public on purpose: the login page and every screen show the school
   name / logo. Only the admin can change it. */
router.get('/school', wrap(async (_req, res) => ok(res, await getSchoolSettings())));

router.put('/school', authMiddleware, strictAdminOnly, wrap(async (req, res) =>
  ok(res, await updateSchoolSettings(req.body || {}, req.user.id), 'School profile saved.')
));

/* ---------- staff logins (admin only) ---------- */
const staffRouter = Router();
staffRouter.use(authMiddleware, strictAdminOnly);

const publicStaff = (r) => ({
  id: r.id,
  loginId: r.login_id,
  name: r.name,
  designation: r.designation,
  mobile: r.mobile,
  isActive: r.is_active,
  permissions: r.permissions || {},
  lastLoginAt: r.last_login_at,
  createdAt: r.created_at,
});

const LOGIN_ID_RE = /^[A-Za-z0-9._@-]{3,60}$/;

function validateStaff(body, { creating }) {
  const name = String(body.name ?? '').trim();
  const loginId = String(body.loginId ?? '').trim();
  const password = String(body.password ?? '');
  const designation = String(body.designation ?? '').trim().slice(0, 100);
  const mobile = String(body.mobile ?? '').trim().slice(0, 30);

  if (!name) throw Object.assign(new Error('Staff name is required.'), { status: 400 });
  if (creating || body.loginId !== undefined) {
    if (!LOGIN_ID_RE.test(loginId)) {
      throw Object.assign(
        new Error('Login ID must be 3-60 characters: letters, numbers, dot, dash, underscore or @.'),
        { status: 400 }
      );
    }
  }
  if (creating && password.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters.'), { status: 400 });
  }
  if (!creating && password && password.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters.'), { status: 400 });
  }
  return { name, loginId, password, designation, mobile };
}

async function assertLoginIdFree(loginId, exceptId = null) {
  const clash = await query(
    'SELECT id FROM staff_users WHERE LOWER(login_id) = LOWER($1) AND ($2::bigint IS NULL OR id <> $2)',
    [loginId, exceptId]
  );
  if (clash.rowCount) throw Object.assign(new Error('This Login ID is already used. Choose another one.'), { status: 409 });

  /* the admin signs in with an e-mail; do not let a staff ID copy it */
  const admin = await query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)', [loginId]);
  if (admin.rowCount) throw Object.assign(new Error('This Login ID is reserved. Choose another one.'), { status: 409 });
}

staffRouter.get('/', wrap(async (_req, res) => {
  const result = await query('SELECT * FROM staff_users ORDER BY LOWER(name), id');
  return ok(res, { modules: MODULES, users: result.rows.map(publicStaff) });
}));

staffRouter.post('/', wrap(async (req, res) => {
  const v = validateStaff(req.body || {}, { creating: true });
  await assertLoginIdFree(v.loginId);
  const hash = await bcrypt.hash(v.password, 12);
  const result = await query(
    `INSERT INTO staff_users (login_id, name, designation, mobile, password_hash, permissions, is_active, created_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING *`,
    [
      v.loginId, v.name, v.designation, v.mobile, hash,
      JSON.stringify(cleanPermissions(req.body.permissions)),
      req.body.isActive !== false,
      req.user.id,
    ]
  );
  return ok(res, publicStaff(result.rows[0]), 'Staff login created.', 201);
}));

staffRouter.put('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query('SELECT * FROM staff_users WHERE id = $1', [id]);
  if (!existing.rowCount) return fail(res, 'Staff login not found.', 404);

  const body = req.body || {};
  const v = validateStaff({ ...body, loginId: body.loginId ?? existing.rows[0].login_id }, { creating: false });
  if (v.loginId.toLowerCase() !== existing.rows[0].login_id.toLowerCase()) await assertLoginIdFree(v.loginId, id);

  const params = [
    v.loginId, v.name, v.designation, v.mobile,
    JSON.stringify(cleanPermissions(body.permissions)),
    body.isActive !== false,
    id,
  ];
  let passwordSql = '';
  if (v.password) {
    params.push(await bcrypt.hash(v.password, 12));
    passwordSql = ', password_hash = $8';
  }
  const result = await query(
    `UPDATE staff_users
        SET login_id=$1, name=$2, designation=$3, mobile=$4, permissions=$5::jsonb,
            is_active=$6, updated_at=NOW()${passwordSql}
      WHERE id=$7 RETURNING *`,
    params
  );
  forgetStaff(id);
  return ok(res, publicStaff(result.rows[0]), 'Staff login updated.');
}));

staffRouter.delete('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const result = await query('DELETE FROM staff_users WHERE id = $1 RETURNING id', [id]);
  if (!result.rowCount) return fail(res, 'Staff login not found.', 404);
  forgetStaff(id);
  return ok(res, null, 'Staff login deleted.');
}));

router.use('/staff-users', staffRouter);

export default router;
