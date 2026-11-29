import { pool, query } from '../config/db.js';

/* =========================================================
   HELPERS
========================================================= */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const toInt = (v) => Number.parseInt(v, 10);
const text = (v) => String(v ?? '').trim();
const clean = (v) => {
  const s = text(v);
  return s === '' ? null : s;
};
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));

// today in India (the server may run in another time zone)
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

const DUPLICATE = '23505';

/* =========================================================
   STUDENT / STAFF SEARCH  (auto-fill in the Health Record form)
   student : name, admission no, roll no, mobile, record no
   staff   : name, staff id, mobile
========================================================= */

const studentOut = (r) => ({
  type: 'student',
  id: r.id,
  name: r.name,
  className: r.class_name || '',
  section: r.section || '',
  rollNo: r.roll_no || '',
  admissionNo: r.admission_no || r.record_no || '',
  fatherName: r.father_name || '',
  phone: r.phone || '',
  bloodGroup: r.blood_group || '',
  session: r.session || '',
});

const staffOut = (r) => ({
  type: 'staff',
  id: r.id,
  name: r.name,
  className: r.department || '',
  section: r.designation || '',
  rollNo: '',
  admissionNo: r.record_no || '',
  fatherName: r.father_name || '',
  phone: r.phone || '',
  bloodGroup: r.blood_group || '',
  session: r.session || '',
});

const STUDENT_COLS = `s.id, s.record_no, s.name, s.admission_no, s.class_name, s.section, s.session, s.phone,
  s.form_data->>'classRollNo' AS roll_no, s.form_data->>'fatherName' AS father_name,
  s.form_data->>'bloodGroup' AS blood_group`;

const STAFF_COLS = `f.id, f.record_no, f.name, f.phone, f.session, f.class_name AS department, f.section AS designation,
  f.form_data->>'fatherName' AS father_name, f.form_data->>'bloodGroup' AS blood_group`;

export async function searchPeople({ type = 'student', q = '' } = {}) {
  const term = text(q);
  if (term.length < 1) return [];

  if (type === 'staff') {
    const r = await query(
      `SELECT ${STAFF_COLS}
         FROM staff f
        WHERE COALESCE(LOWER(f.status), 'active') = 'active'
          AND (f.name ILIKE '%' || $1 || '%'
            OR f.record_no ILIKE $1 || '%'
            OR f.phone ILIKE '%' || $1 || '%')
        ORDER BY LOWER(f.name)
        LIMIT 15`,
      [term]
    );
    return r.rows.map(staffOut);
  }

  const r = await query(
    `SELECT ${STUDENT_COLS}
       FROM students s
      WHERE COALESCE(LOWER(s.status), 'active') = 'active'
        AND (s.name ILIKE '%' || $1 || '%'
          OR s.admission_no ILIKE $1 || '%'
          OR s.record_no ILIKE $1 || '%'
          OR s.form_data->>'classRollNo' = $1
          OR s.form_data->>'computerId' ILIKE $1 || '%'
          OR s.phone ILIKE '%' || $1 || '%')
      ORDER BY COALESCE(s.form_data->>'classRollNo' = $1 OR LOWER(s.admission_no) = LOWER($1), FALSE) DESC,
               LOWER(s.name)
      LIMIT 15`,
    [term]
  );
  return r.rows.map(studentOut);
}

// the server always reads the person again, so a visit never stores edited / fake details
async function loadPerson(client, type, id) {
  if (type === 'staff') {
    const r = await client.query(`SELECT ${STAFF_COLS} FROM staff f WHERE f.id = $1`, [id]);
    if (!r.rowCount) throw bad('Staff member not found.', 404);
    return staffOut(r.rows[0]);
  }
  const r = await client.query(`SELECT ${STUDENT_COLS} FROM students s WHERE s.id = $1`, [id]);
  if (!r.rowCount) throw bad('Student not found.', 404);
  return studentOut(r.rows[0]);
}

/* =========================================================
   MEDICINES
========================================================= */

const MED_SELECT = `
  m.id, m.med_no, m.name, m.category, m.unit, m.strength, m.manufacturer, m.supplier,
  m.batch_no, to_char(m.expiry_date, 'YYYY-MM-DD') AS expiry_date, m.price,
  m.quantity, m.reorder_level, m.status, m.remarks,
  CASE WHEN m.quantity <= 0 THEN 'out'
       WHEN m.quantity <= m.reorder_level THEN 'low'
       ELSE 'ok' END AS stock_status,
  CASE WHEN m.expiry_date IS NULL THEN 'none'
       WHEN m.expiry_date < CURRENT_DATE THEN 'expired'
       WHEN m.expiry_date <= CURRENT_DATE + 30 THEN 'soon'
       ELSE 'ok' END AS expiry_status
`;

const medOut = (r) => ({ ...r, price: r.price === null ? null : Number(r.price) });

export async function listMedicines({ q = '', status = 'active', stock = '' } = {}) {
  const r = await query(
    `SELECT ${MED_SELECT}
       FROM medicines m
      WHERE ($1 = '' OR $1 = 'all' OR m.status = $1)
        AND ($2 = '' OR m.name ILIKE '%' || $2 || '%'
                     OR m.med_no ILIKE '%' || $2 || '%'
                     OR m.category ILIKE '%' || $2 || '%'
                     OR m.strength ILIKE '%' || $2 || '%'
                     OR m.manufacturer ILIKE '%' || $2 || '%')
        AND ($3 = ''
             OR ($3 = 'low'      AND m.quantity > 0 AND m.quantity <= m.reorder_level)
             OR ($3 = 'out'      AND m.quantity <= 0)
             OR ($3 = 'expiring' AND m.expiry_date IS NOT NULL AND m.expiry_date <= CURRENT_DATE + 30))
      ORDER BY LOWER(m.name)
      LIMIT 2000`,
    [text(status), text(q), text(stock)]
  );
  return r.rows.map(medOut);
}

async function getMedicine(client, id) {
  const r = await client.query(`SELECT ${MED_SELECT} FROM medicines m WHERE m.id = $1`, [id]);
  return r.rows[0] ? medOut(r.rows[0]) : null;
}

export async function getSummary() {
  const [m, v] = await Promise.all([
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS total,
              COALESCE(SUM(quantity) FILTER (WHERE status = 'active'), 0)::int AS units,
              COUNT(*) FILTER (WHERE status = 'active' AND quantity <= 0)::int AS out_count,
              COUNT(*) FILTER (WHERE status = 'active' AND quantity > 0 AND quantity <= reorder_level)::int AS low_count,
              COUNT(*) FILTER (WHERE status = 'active' AND quantity > 0 AND expiry_date IS NOT NULL
                                 AND expiry_date <= CURRENT_DATE + 30)::int AS expiring
         FROM medicines`
    ),
    query(`SELECT COUNT(*)::int AS today FROM health_visits WHERE visit_date = $1::date AND status = 'active'`, [todayIST()]),
  ]);
  return { ...m.rows[0], today_visits: v.rows[0].today };
}

/* =========================================================
   ADD MEDICINE / ADD MORE STOCK / REMOVE STOCK

   - a new name creates the medicine
   - the same name again (any capital letters) only ADDS the quantity
   - every change is written in medicine_stock_log
========================================================= */

export async function saveStock(d = {}, userId) {
  const name = text(d.name);
  if (!name) throw bad('Medicine name is required.');

  const mode = d.mode === 'remove' ? 'remove' : 'add';
  const qty = text(d.quantity) === '' ? 0 : toInt(d.quantity);
  if (!Number.isInteger(qty) || qty < 0) throw bad('Enter a valid quantity.');
  if (mode === 'remove' && qty < 1) throw bad('Enter the quantity to remove.');

  const reorder = text(d.reorderLevel) === '' ? null : toInt(d.reorderLevel);
  if (reorder !== null && (!Number.isInteger(reorder) || reorder < 0)) throw bad('Enter a valid reorder level.');

  const price = text(d.price) === '' ? null : Number(d.price);
  if (price !== null && (!Number.isFinite(price) || price < 0)) throw bad('Enter a valid price.');

  const expiry = clean(d.expiryDate);
  if (expiry && !isDate(expiry)) throw bad('Enter a valid expiry date.');
  if (mode === 'add' && qty > 0 && expiry && expiry < todayIST()) {
    throw bad('This batch is already expired. Check the expiry date.');
  }

  const date = clean(d.date) || todayIST();
  if (!isDate(date) || date > todayIST()) throw bad('Date cannot be in the future.');

  const reason = mode === 'remove'
    ? (['expired', 'damaged', 'adjustment'].includes(d.reason) ? d.reason : 'adjustment')
    : 'purchase';

  const wantedStatus = ['active', 'inactive'].includes(d.status) ? d.status : null;
  const delta = mode === 'remove' ? -qty : qty;

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    // find the medicine: by id (edit / pick from list) or by name (typed again)
    const id = toInt(d.medicineId);
    const found = Number.isInteger(id)
      ? await c.query(`SELECT * FROM medicines WHERE id = $1 FOR UPDATE`, [id])
      : await c.query(`SELECT * FROM medicines WHERE LOWER(name) = LOWER($1) FOR UPDATE`, [name]);
    let med = found.rows[0];
    const created = !med;

    if (created) {
      if (mode === 'remove') throw bad('This medicine is not in stock.', 404);
      const no = await c.query(`SELECT health_next_no('medicine', 'MED') AS no`);
      const ins = await c.query(
        `INSERT INTO medicines
           (med_no, name, category, unit, strength, manufacturer, supplier, batch_no, expiry_date,
            price, quantity, reorder_level, status, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10::numeric,$11,COALESCE($12::int, 10),$13,$14,$15)
         RETURNING *`,
        [no.rows[0].no, name, clean(d.category), clean(d.unit), clean(d.strength), clean(d.manufacturer),
         clean(d.supplier), clean(d.batchNo), expiry, price, qty, reorder, wantedStatus || 'active',
         clean(d.remarks), userId]
      );
      med = ins.rows[0];
    } else {
      if (mode === 'remove' && med.quantity < qty) {
        throw bad(`Only ${med.quantity} ${med.unit || 'units'} of ${med.name} are in stock.`, 409);
      }
      // a restock re-activates the medicine unless the user chose a status
      const statusParam = wantedStatus || (mode === 'add' && qty > 0 ? 'active' : null);

      const upd = await c.query(
        `UPDATE medicines SET
            name = $2,
            category = COALESCE($3, category), unit = COALESCE($4, unit), strength = COALESCE($5, strength),
            manufacturer = COALESCE($6, manufacturer), supplier = COALESCE($7, supplier),
            batch_no = COALESCE($8, batch_no), expiry_date = COALESCE($9::date, expiry_date),
            price = COALESCE($10::numeric, price), reorder_level = COALESCE($11::int, reorder_level),
            status = COALESCE($12, status), remarks = COALESCE($13, remarks),
            quantity = quantity + $14::int, updated_at = NOW()
          WHERE id = $1
        RETURNING *`,
        [med.id, name, clean(d.category), clean(d.unit), clean(d.strength), clean(d.manufacturer),
         clean(d.supplier), clean(d.batchNo), expiry, price, reorder, statusParam, clean(d.remarks), delta]
      );
      med = upd.rows[0];
    }

    if (qty > 0) {
      await c.query(
        `INSERT INTO medicine_stock_log
           (medicine_id, txn_type, reason, quantity, balance_after, txn_date,
            batch_no, expiry_date, price, supplier, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8::date,$9::numeric,$10,$11,$12)`,
        [med.id, mode === 'remove' ? 'out' : 'in', reason, qty, med.quantity, date,
         clean(d.batchNo), expiry, price, clean(d.supplier), clean(d.remarks), userId]
      );
    }

    const out = await getMedicine(c, med.id);
    await c.query('COMMIT');
    return { medicine: out, created, delta };
  } catch (e) {
    await c.query('ROLLBACK');
    if (e.code === DUPLICATE) throw bad('Another medicine already has this name.', 409);
    throw e;
  } finally {
    c.release();
  }
}

/* =========================================================
   HEALTH RECORD = one visit + the medicines given
   Saving reduces the stock of every medicine given.
========================================================= */

const VISIT_LIST_SQL = `
  SELECT v.id, v.visit_no, to_char(v.visit_date, 'YYYY-MM-DD') AS visit_date, v.visit_time,
         v.person_type, v.student_id, v.staff_id, v.person_name, v.class_name, v.section,
         v.roll_no, v.admission_no, v.problem, v.temperature, v.outcome, v.status,
         COALESCE((SELECT string_agg(i.medicine_name || ' x' || i.quantity, ', ' ORDER BY i.id)
                     FROM health_visit_items i WHERE i.visit_id = v.id), '') AS medicines
    FROM health_visits v
`;

export async function listVisits({ personType = '', personId = '', limit = 15 } = {}) {
  const max = Math.min(Math.max(toInt(limit) || 15, 1), 100);
  const id = toInt(personId);

  let where = '';
  const params = [];
  if (Number.isInteger(id) && personType === 'student') {
    where = 'WHERE v.student_id = $1';
    params.push(id);
  } else if (Number.isInteger(id) && personType === 'staff') {
    where = 'WHERE v.staff_id = $1';
    params.push(id);
  }

  const r = await query(`${VISIT_LIST_SQL} ${where} ORDER BY v.visit_date DESC, v.id DESC LIMIT ${max}`, params);
  return r.rows;
}

export async function createVisit(d = {}, userId) {
  const type = d.personType === 'staff' ? 'staff' : 'student';
  const personId = toInt(d.personId);
  if (!Number.isInteger(personId)) throw bad('Search and select the student / teacher first.');

  const problem = text(d.problem);
  if (!problem) throw bad('Enter the health problem / reason for the visit.');

  const date = clean(d.date) || todayIST();
  if (!isDate(date) || date > todayIST()) throw bad('Date cannot be in the future.');

  const time = clean(d.time);
  if (time && !isTime(time)) throw bad('Enter a valid time.');

  // medicines: join repeated rows of the same medicine
  const merged = new Map();
  for (const raw of Array.isArray(d.items) ? d.items : []) {
    const medicineId = toInt(raw.medicineId);
    const qty = toInt(raw.quantity);
    if (!Number.isInteger(medicineId)) throw bad('Select the medicine in every medicine row.');
    if (!Number.isInteger(qty) || qty < 1) throw bad('Enter a valid quantity for every medicine.');
    const prev = merged.get(medicineId);
    merged.set(medicineId, {
      medicineId,
      quantity: (prev?.quantity || 0) + qty,
      dosage: clean(raw.dosage) || prev?.dosage || null,
    });
  }
  // always lock in the same order, so two people saving together cannot block each other
  const items = [...merged.values()].sort((a, b) => a.medicineId - b.medicineId);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const p = await loadPerson(c, type, personId);
    const no = await c.query(`SELECT health_next_no('visit', 'HV') AS no`);

    const v = await c.query(
      `INSERT INTO health_visits
         (visit_no, person_type, student_id, staff_id, session, person_name, class_name, section, roll_no,
          admission_no, father_name, phone, blood_group, visit_date, visit_time, problem, temperature,
          diagnosis, advice, outcome, attended_by, remarks, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::date,$15,$16,$17,$18,$19,$20,$21,$22,$23)
       RETURNING id, visit_no`,
      [no.rows[0].no, type, type === 'student' ? personId : null, type === 'staff' ? personId : null,
       clean(p.session), p.name, clean(p.className), clean(p.section), clean(p.rollNo),
       clean(p.admissionNo), clean(p.fatherName), clean(p.phone), clean(p.bloodGroup),
       date, time, problem, clean(d.temperature), clean(d.diagnosis), clean(d.advice),
       clean(d.outcome), clean(d.attendedBy), clean(d.remarks), userId]
    );
    const visit = v.rows[0];

    const given = [];
    for (const it of items) {
      const m = await c.query(`SELECT * FROM medicines WHERE id = $1 FOR UPDATE`, [it.medicineId]);
      if (!m.rowCount) throw bad('A selected medicine was not found.', 404);
      const med = m.rows[0];

      if (med.status !== 'active') throw bad(`${med.name} is inactive and cannot be given.`, 409);
      if (med.quantity < it.quantity) {
        throw bad(`Only ${med.quantity} ${med.unit || 'units'} of ${med.name} are available.`, 409);
      }

      const left = med.quantity - it.quantity;
      await c.query(`UPDATE medicines SET quantity = $2, updated_at = NOW() WHERE id = $1`, [med.id, left]);

      await c.query(
        `INSERT INTO health_visit_items (visit_id, medicine_id, medicine_name, unit, quantity, dosage)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [visit.id, med.id, med.name, med.unit, it.quantity, it.dosage]
      );

      await c.query(
        `INSERT INTO medicine_stock_log
           (medicine_id, txn_type, reason, quantity, balance_after, txn_date, visit_id, remarks, created_by)
         VALUES ($1,'out','issue',$2,$3,$4::date,$5,$6,$7)`,
        [med.id, it.quantity, left, date, visit.id, `${visit.visit_no} - ${p.name}`, userId]
      );

      given.push({ name: med.name, quantity: it.quantity, left });
    }

    await c.query('COMMIT');
    return { id: visit.id, visitNo: visit.visit_no, given };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/* A wrong entry can be cancelled: the medicines go back into the stock. */
export async function cancelVisit(id, userId) {
  const visitId = toInt(id);
  if (!Number.isInteger(visitId)) throw bad('Health record not found.', 404);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const v = await c.query(`SELECT * FROM health_visits WHERE id = $1 FOR UPDATE`, [visitId]);
    if (!v.rowCount) throw bad('Health record not found.', 404);
    if (v.rows[0].status === 'cancelled') throw bad('This health record is already cancelled.', 409);

    const items = await c.query(
      `SELECT * FROM health_visit_items WHERE visit_id = $1 ORDER BY medicine_id`,
      [visitId]
    );

    for (const it of items.rows) {
      const m = await c.query(
        `UPDATE medicines SET quantity = quantity + $2, updated_at = NOW() WHERE id = $1 RETURNING quantity`,
        [it.medicine_id, it.quantity]
      );
      await c.query(
        `INSERT INTO medicine_stock_log
           (medicine_id, txn_type, reason, quantity, balance_after, txn_date, visit_id, remarks, created_by)
         VALUES ($1,'in','cancelled',$2,$3,$4::date,$5,$6,$7)`,
        [it.medicine_id, it.quantity, m.rows[0].quantity, todayIST(), visitId,
         `${v.rows[0].visit_no} cancelled`, userId]
      );
    }

    await c.query(
      `UPDATE health_visits SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [visitId]
    );

    await c.query('COMMIT');
    return { id: visitId, visitNo: v.rows[0].visit_no, restored: items.rowCount };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
