import { query } from '../../../config/db.js';
import { generateNumber } from '../../../utils/generateNumber.js';
import {
  listRecords,
  searchRecords,
  normalizeRecord,
  nextSequentialValue,
} from '../../recordService.js';

const clean = (value) => String(value ?? '').trim();

const SELECT_COLUMNS = `id, record_no, session, class_name, section, name, phone,
  admission_no, status, form_data, photo_path, created_at, updated_at`;

async function nextAdmissionFormNo() {
  const prefix = `ADM-${new Date().getFullYear()}-`;

  const result = await query(
    `SELECT COALESCE(
              MAX(NULLIF(substring(form_data->>'admissionFormNo' from '([0-9]+)$'), '')::bigint),
              0
            ) + 1 AS n
       FROM students
      WHERE form_data->>'admissionFormNo' LIKE $1`,
    [`${prefix}%`]
  );

  return `${prefix}${String(result.rows[0].n).padStart(4, '0')}`;
}

/* Computer number is made here, when the student is admitted: CMP-2026-0001, 0002 ...
   The count goes on after the computer numbers that older registrations already have. */
async function nextComputerId() {
  const year = new Date().getFullYear();
  const sequence = await nextSequentialValue(
    'CMP',
    "form_data->>'computerId'",
    "(SELECT form_data FROM registrations UNION ALL SELECT form_data FROM students) AS computer_ids"
  );
  return generateNumber('CMP', year, sequence);
}

/* One student can be admitted only once.
   A second admission is refused when ANY of these already belongs to another student:
   admission number, computer number or the registration / form number. */
async function findAlreadyAdmitted(payload, common, excludeId) {
  const checks = [
    ['LOWER(TRIM(admission_no))', clean(common.admissionNo)],
    ["LOWER(TRIM(form_data->>'computerId'))", clean(payload.computerId)],
    ["LOWER(TRIM(form_data->>'registrationNo'))", clean(payload.registrationNo)],
  ].filter(([, value]) => value);

  if (!checks.length) return null;

  const params = [];
  const conditions = checks.map(([expr, value]) => {
    params.push(value.toLowerCase());
    return `${expr} = $${params.length}`;
  });

  let sql = `SELECT ${SELECT_COLUMNS} FROM students WHERE (${conditions.join(' OR ')})`;
  if (excludeId) {
    params.push(excludeId);
    sql += ` AND id <> $${params.length}`;
  }

  const result = await query(`${sql} LIMIT 1`, params);
  return result.rows[0] || null;
}

const alreadyDoneError = (row) => {
  const number =
    clean(row.admission_no) ||
    clean(row.form_data?.admissionNo) ||
    clean(row.form_data?.admissionFormNo) ||
    clean(row.record_no);
  return Object.assign(
    new Error(`Student admission already done with admission number ${number}.`),
    { status: 409 }
  );
};

export async function getByFormNo(formNo) {
  const term = clean(formNo);
  if (!term) return null;

  const result = await query(
    `SELECT ${SELECT_COLUMNS}
       FROM students
      WHERE LOWER(TRIM(form_data->>'admissionFormNo')) = LOWER($1)
         OR LOWER(record_no) = LOWER($1)
      ORDER BY (LOWER(TRIM(form_data->>'admissionFormNo')) = LOWER($1)) DESC,
               created_at DESC
      LIMIT 1`,
    [term]
  );

  return result.rows[0] || null;
}

export async function save(data = {}, userId) {
  const payload = { ...data };

  payload.admissionFormNo =
    clean(payload.admissionFormNo) || (await nextAdmissionFormNo());

  const common = normalizeRecord({
    ...payload,
    phone: payload.phone || payload.presentContactNo || payload.permanentContactNo,
  });

  const existing = await getByFormNo(payload.admissionFormNo);

  // the computer number is automatic: keep the one the student already has, otherwise make a new one
  const keptComputerId = clean(existing?.form_data?.computerId);
  const givenComputerId = clean(payload.computerId); // e.g. brought in from an older registration

  const duplicate = await findAlreadyAdmitted(payload, common, existing?.id);
  if (duplicate) throw alreadyDoneError(duplicate);

  payload.computerId = keptComputerId || givenComputerId || (await nextComputerId());

  /* UPDATE */
  if (existing) {
    const merged = { ...(existing.form_data || {}), ...payload };

    const result = await query(
      `UPDATE students
          SET session = $1, class_name = $2, section = $3, name = $4,
              phone = $5, admission_no = $6, event_date = $7,
              form_data = $8, updated_at = NOW()
        WHERE id = $9
        RETURNING ${SELECT_COLUMNS}`,
      [
        common.session, common.className, common.section, common.name,
        common.phone, common.admissionNo, common.eventDate || null,
        JSON.stringify(merged), existing.id,
      ]
    );

    return { ...result.rows[0], updated: true };
  }

  /* INSERT */
  const result = await query(
    `INSERT INTO students
       (record_no, session, class_name, section, name, phone, admission_no,
        status, event_date, form_data, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING ${SELECT_COLUMNS}`,
    [
      generateNumber('ADMI'), common.session, common.className, common.section,
      common.name, common.phone, common.admissionNo, common.status || 'active',
      common.eventDate || null, JSON.stringify(payload), userId,
    ]
  );

  return { ...result.rows[0], updated: false };
}

export async function list(filters) {
  return listRecords('admission', filters);
}

export async function search(filters) {
  return searchRecords('admission', filters);
}