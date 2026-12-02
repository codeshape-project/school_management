import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { ROLES } from '../utils/constants.js';

export async function ensureAdmin() {
  const existing = await query('SELECT id FROM users WHERE email = $1 LIMIT 1', [env.admin.email.toLowerCase()]);
  const passwordHash = await bcrypt.hash(env.admin.password, 12);
  if (existing.rowCount) {
    await query(
      `UPDATE users SET name=$1, password_hash=$2, role=$3, is_active=true, updated_at=NOW() WHERE email=$4`,
      [env.admin.name, passwordHash, ROLES.ADMIN, env.admin.email.toLowerCase()]
    );
  } else {
    await query(
      `INSERT INTO users (name,email,password_hash,role,is_active) VALUES ($1,$2,$3,$4,true)`,
      [env.admin.name, env.admin.email.toLowerCase(), passwordHash, ROLES.ADMIN]
    );
  }
}

const invalidLogin = () =>
  Object.assign(new Error('Invalid ID / email or password.'), { status: 401 });

const staffUser = (r) => ({
  id: r.id,
  name: r.name,
  loginId: r.login_id,
  designation: r.designation,
  role: 'staff',
  permissions: r.permissions || {},
});

/* Admin signs in with the e-mail from .env.
   A staff member signs in with the Login ID + password created in Settings -> Staff Users. */
export async function loginUser(identifier, password) {
  const ident = String(identifier || '').trim();

  const result = await query(
    `SELECT id,name,email,password_hash,role,is_active FROM users WHERE LOWER(email)=LOWER($1) AND role='admin' LIMIT 1`,
    [ident]
  );
  const admin = result.rows[0];
  if (admin) {
    if (!admin.is_active) throw invalidLogin();
    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) throw invalidLogin();
    const token = jwt.sign({ id: admin.id, email: admin.email, role: admin.role, name: admin.name }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
    return { token, user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } };
  }

  let staff = null;
  try {
    const found = await query('SELECT * FROM staff_users WHERE LOWER(login_id)=LOWER($1) LIMIT 1', [ident]);
    staff = found.rows[0] || null;
  } catch (err) {
    console.error('Staff login lookup failed (has the Settings migration been run?):', err.message);
  }
  if (!staff || !staff.is_active) throw invalidLogin();
  const valid = await bcrypt.compare(password, staff.password_hash);
  if (!valid) throw invalidLogin();

  await query('UPDATE staff_users SET last_login_at = NOW() WHERE id = $1', [staff.id]);
  const token = jwt.sign({ id: staff.id, loginId: staff.login_id, role: 'staff', name: staff.name }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  return { token, user: staffUser(staff) };
}

/* kept so older imports keep working */
export const loginAdmin = loginUser;

export async function getCurrentAdmin(id) {
  const result = await query(`SELECT id,name,email,role,is_active,created_at FROM users WHERE id=$1 AND role='admin'`, [id]);
  return result.rows[0] || null;
}

/* fresh user (with the latest permissions) for the token owner */
export async function getCurrentUser(tokenUser) {
  if (tokenUser?.role === 'staff') {
    const result = await query('SELECT * FROM staff_users WHERE id=$1', [tokenUser.id]);
    const staff = result.rows[0];
    return staff && staff.is_active ? staffUser(staff) : null;
  }
  return getCurrentAdmin(tokenUser?.id);
}
