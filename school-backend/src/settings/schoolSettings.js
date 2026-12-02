import fs from 'fs';
import path from 'path';
import { query } from '../config/db.js';
import { setSchoolIdentity } from '../store/storeSchool.js';

/* =========================================================
   SCHOOL PROFILE  (name / address / phone / logo)
   One row in school_settings. Reports, PDFs and Excel files read it from here,
   the screens and print slips read it from GET /api/settings/school.
========================================================= */

const DEFAULTS = { name: 'CodeShape Academy', address: 'BHU, Lanka Varanasi, 221005', phone: '' };
const LOGO_DIR = path.resolve(process.cwd(), 'uploads');
const LOGO_FILE = path.join(LOGO_DIR, 'school-logo.png');
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

let cache = null;

function toPublic(row) {
  return {
    name: row?.school_name || DEFAULTS.name,
    address: row?.address || DEFAULTS.address,
    phone: row?.phone || '',
    logo: row?.logo_data || '',          // '' = frontend uses /images/logo.png
    updatedAt: row?.updated_at || null,
  };
}

/* the PDF / Excel code reads the logo from a file, so keep a copy on disk */
function syncLogoFile(dataUrl) {
  try {
    if (!dataUrl) {
      if (fs.existsSync(LOGO_FILE)) fs.unlinkSync(LOGO_FILE);
      return;
    }
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    fs.mkdirSync(LOGO_DIR, { recursive: true });
    fs.writeFileSync(LOGO_FILE, Buffer.from(base64, 'base64'));
  } catch (err) {
    console.error('Could not write school logo file:', err.message);
  }
}

/* path of the custom logo, or '' when the default /public/images/logo.png should be used */
export function customLogoPath() {
  try {
    return fs.existsSync(LOGO_FILE) ? LOGO_FILE : '';
  } catch {
    return '';
  }
}

export async function loadSchoolSettings(force = false) {
  if (cache && !force) return cache;
  const result = await query('SELECT * FROM school_settings WHERE id = 1');
  cache = toPublic(result.rows[0]);
  setSchoolIdentity(cache.name, cache.address);
  syncLogoFile(cache.logo);
  return cache;
}

export async function getSchoolSettings() {
  return loadSchoolSettings(false);
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

export async function updateSchoolSettings(body = {}, userId = null) {
  const name = String(body.name ?? '').trim();
  const address = String(body.address ?? '').trim();
  const phone = String(body.phone ?? '').trim();

  if (!name) throw badRequest('School name is required.');
  if (name.length > 200) throw badRequest('School name is too long (max 200 characters).');
  if (!address) throw badRequest('School address is required.');
  if (address.length > 500) throw badRequest('Address is too long (max 500 characters).');
  if (phone.length > 100) throw badRequest('Phone is too long (max 100 characters).');

  /* logo: undefined = keep, '' = back to default, data URL = new logo */
  let logoSql = '';
  const params = [name, address, phone, userId];
  if (body.logo !== undefined) {
    const logo = String(body.logo || '');
    if (logo) {
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo)) {
        throw badRequest('Logo must be a PNG image.');
      }
      if (Buffer.byteLength(logo, 'utf8') > MAX_LOGO_BYTES * 1.4) {
        throw badRequest('Logo is too large. Please use an image under 2 MB.');
      }
    }
    params.push(logo || null);
    logoSql = ', logo_data = $5';
  }

  await query(
    `UPDATE school_settings
        SET school_name = $1, address = $2, phone = $3, updated_by = $4, updated_at = NOW()${logoSql}
      WHERE id = 1`,
    params
  );
  return loadSchoolSettings(true);
}
