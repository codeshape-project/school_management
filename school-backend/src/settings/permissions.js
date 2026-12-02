import { query } from '../config/db.js';

/* =========================================================
   MODULE PERMISSIONS (shared by the API guard and Settings)

   permissions JSON saved for every staff login:
     { "Fee": { "Receipt": "edit", "Fee Dues": "read" }, ... }
   level per section:  "read" (view / print only)  |  "edit" (view + save / change)
   A module is open for a staff user when at least one of its sections is read/edit.
========================================================= */

export const LEVEL = { none: 0, read: 1, edit: 2 };

/* names must match the main dashboard sidebar */
export const MODULES = [
  'Student', 'Fee', 'Transport', 'Library', 'Hostel', 'Store',
  'Staff & Salary', 'Health', 'Account', 'I-Card', 'SMS', 'Visitor', 'Reports',
];

/* API mount path -> which modules may use it.
   modules  : modules allowed to read AND (with edit level) write
   readFrom : extra modules that may only READ (look-ups used by other screens) */
const ANY = MODULES;
const RULES = {
  '/api/dashboard':            { modules: [], readFrom: ANY },
  '/api/reports':              { modules: ['Reports'], readFrom: [] },

  '/api/student':              { modules: ['Student', 'Fee'], readFrom: ANY },
  '/api/enquiries':            { modules: ['Student'], readFrom: ANY },
  '/api/registrations':        { modules: ['Student'], readFrom: ANY },
  '/api/student-report':       { modules: ['Student'], readFrom: ['Fee', 'Reports'] },
  '/api/complaints':           { modules: ['Student'], readFrom: [] },
  '/api/transfer-certificates':{ modules: ['Student'], readFrom: [] },
  '/api/student-ledger':       { modules: ['Student', 'Fee'], readFrom: ['Account'] },
  '/api/fee-dues':             { modules: ['Student', 'Fee'], readFrom: ['Account'] },
  '/api/fee-format':           { modules: ['Student', 'Fee'], readFrom: ['Transport'] },

  '/api/fee-receipts':         { modules: ['Fee'], readFrom: ['Student', 'Account'] },
  '/api/fee-collections':      { modules: ['Fee'], readFrom: ['Account'] },
  '/api/blank-receipts':       { modules: ['Fee'], readFrom: [] },

  '/api/transport-allotments': { modules: ['Transport'], readFrom: ['Fee'] },
  '/api/vehiclewise-students': { modules: ['Transport'], readFrom: [] },
  '/api/conveyance-students':  { modules: ['Transport'], readFrom: ['Fee'] },
  '/api/conveyance-amounts':   { modules: ['Transport'], readFrom: ['Fee'] },
  '/api/transport':            { modules: ['Transport'], readFrom: ['Fee'] },

  '/api/library':              { modules: ['Library'], readFrom: [] },
  '/api/hostel':               { modules: ['Hostel'], readFrom: [] },
  '/api/staff':                { modules: ['Staff & Salary'], readFrom: ['I-Card', 'Store', 'Health', 'Library'] },
  '/api/icard':                { modules: ['I-Card'], readFrom: [] },
  '/api/store':                { modules: ['Store'], readFrom: ['Account'] },
  '/api/account':              { modules: ['Account'], readFrom: [] },
  '/api/health':               { modules: ['Health'], readFrom: [] },
};

/* POST requests that only READ data (report preview / pdf / excel) */
const READ_ONLY_POSTS = [/^\/preview$/, /^\/pdf(\/download)?$/, /^\/excel\/download$/];

export function cleanPermissions(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const mod of MODULES) {
    const sections = input[mod];
    if (!sections || typeof sections !== 'object') continue;
    const kept = {};
    for (const [name, level] of Object.entries(sections)) {
      if (level !== 'read' && level !== 'edit') continue;
      const key = String(name).trim().slice(0, 80);
      if (key) kept[key] = level;
    }
    if (Object.keys(kept).length) out[mod] = kept;
  }
  return out;
}

export function moduleLevel(permissions, moduleName) {
  const sections = permissions?.[moduleName];
  if (!sections) return LEVEL.none;
  let best = LEVEL.none;
  for (const level of Object.values(sections)) {
    if (level === 'edit') return LEVEL.edit;
    if (level === 'read') best = LEVEL.read;
  }
  return best;
}

export function hasAnyModule(permissions) {
  return MODULES.some((m) => moduleLevel(permissions, m) > LEVEL.none);
}

/* null = no rule for this path (staff are refused), otherwise { allowed, message } */
export function checkStaffAccess(permissions, baseUrl, method, path) {
  const rule = RULES[String(baseUrl || '').replace(/\/+$/, '')];
  if (!rule) return { allowed: false, message: 'You do not have permission to open this section.' };

  const verb = String(method || 'GET').toUpperCase();
  const isRead =
    verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS' ||
    (verb === 'POST' && READ_ONLY_POSTS.some((rx) => rx.test(path || '')));

  if (isRead) {
    const mods = [...rule.modules, ...rule.readFrom];
    if (mods.some((m) => moduleLevel(permissions, m) >= LEVEL.read)) return { allowed: true };
    return { allowed: false, message: 'You do not have permission to view this section.' };
  }

  if (rule.modules.some((m) => moduleLevel(permissions, m) >= LEVEL.edit)) return { allowed: true };
  const hasRead = rule.modules.some((m) => moduleLevel(permissions, m) >= LEVEL.read);
  return {
    allowed: false,
    message: hasRead
      ? 'You have read-only access here. You cannot save, change or delete data.'
      : 'You do not have permission to change data in this section.',
  };
}

/* ---- staff record cache (5 seconds) so every request is not a DB hit ---- */
const cache = new Map();
const TTL = 5000;

export function forgetStaff(id) {
  if (id === undefined) cache.clear();
  else cache.delete(String(id));
}

export async function loadStaffAccess(id) {
  const key = String(id);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const result = await query(
    'SELECT id, name, login_id, is_active, permissions FROM staff_users WHERE id = $1',
    [id]
  );
  const value = result.rows[0] || null;
  cache.set(key, { at: Date.now(), value });
  return value;
}
