import { pool, query } from '../config/db.js';

/* =========================================================
   TRANSPORT MANAGEMENT
   vehicles -> routes + stops (monthly fee) -> student allotments
   (month-wise fee) -> fee receipts -> dues / collection reports
========================================================= */

/* ---------------- small helpers ---------------- */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const toInt = (v) => Number.parseInt(v, 10);
const clean = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
const money = (v, fallback = 0) => {
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const like = (q) => String(q || '').trim();
const statusFilter = (s, allowed = ['active', 'inactive']) =>
  s === 'all' ? '' : allowed.includes(s) ? s : allowed[0];
const optDate = (v, label) => {
  const s = clean(v);
  if (s && !isDate(s)) throw bad(`${label} is not a valid date.`);
  return s;
};
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const MONTHS = [
  'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December', 'January', 'February', 'March',
];
// SQL fragment: month number (1..12) -> month name
const MONTH_SQL = `(ARRAY['April','May','June','July','August','September','October','November','December','January','February','March'])`;

export const PAY_MODES = ['Cash', 'Cheque', 'Online', 'UPI', 'Card', 'DD'];
const VEHICLE_TYPES = ['Bus', 'Mini Bus', 'Van', 'Auto', 'Car', 'Other'];
const MAINT_KINDS = ['Repair', 'Service', 'Tyre / Battery', 'Insurance', 'Fitness / Permit', 'Fuel', 'Other'];
const SESSION_RE = /^\d{4} - \d{2}$/;

const monthNo = (v) => {
  const n = toInt(v);
  if (Number.isInteger(n) && n >= 1 && n <= 12 && String(n) === String(v).trim()) return n;
  const i = MONTHS.findIndex((m) => m.toLowerCase() === String(v || '').trim().toLowerCase());
  return i + 1; // 0 when not found
};

// first / last calendar day of a session month (session "2026 - 27", month 1 = April 2026)
function monthEdge(session, mn, end = false) {
  const startYear = Number(String(session).slice(0, 4));
  const idx = mn - 1;
  const cal = (3 + idx) % 12; // 0-based calendar month
  const year = startYear + (3 + idx >= 12 ? 1 : 0);
  const day = end ? new Date(Date.UTC(year, cal + 1, 0)).getUTCDate() : 1;
  return `${year}-${String(cal + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    try {
      await c.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    c.release();
  }
}

// turns unique-constraint errors into friendly messages
function friendly(e, map = {}) {
  if (e && e.code === '23505') {
    const hit = Object.keys(map).find((k) => String(e.constraint || e.detail || '').includes(k));
    return bad(hit ? map[hit] : 'This record already exists.', 409);
  }
  return e;
}

/* =========================================================
   VEHICLES
========================================================= */

export async function listVehicles({ q = '', status = 'active', session = '' } = {}) {
  const r = await query(
    `SELECT v.*,
            (SELECT COUNT(*) FROM tr_allotments a
              WHERE a.vehicle_id = v.id AND a.status = 'active'
                AND ($3 = '' OR a.session = $3))::int AS allotted
       FROM tr_vehicles v
      WHERE ($1 = '' OR v.status = $1)
        AND ($2 = '' OR v.vehicle_no ILIKE '%' || $2 || '%'
                     OR v.driver_name ILIKE '%' || $2 || '%'
                     OR v.model ILIKE '%' || $2 || '%'
                     OR v.vehicle_type ILIKE '%' || $2 || '%')
      ORDER BY v.vehicle_no`,
    [statusFilter(status), like(q), like(session)]
  );
  return r.rows;
}

export async function saveVehicle(d, userId, id = null) {
  const vehicleNo = String(d.vehicleNo || '').trim().toUpperCase();
  const capacity = toInt(d.capacity);
  const type = VEHICLE_TYPES.includes(d.vehicleType) ? d.vehicleType : 'Bus';
  const status = d.status === 'inactive' ? 'inactive' : 'active';

  if (!vehicleNo) throw bad('Vehicle number is required.');
  if (!Number.isInteger(capacity) || capacity < 1) throw bad('Enter a valid seating capacity.');

  const insurance = optDate(d.insuranceExpiry, 'Insurance expiry');
  const fitness = optDate(d.fitnessExpiry, 'Fitness expiry');
  const permit = optDate(d.permitExpiry, 'Permit expiry');

  const params = [
    vehicleNo, type, clean(d.model), capacity,
    clean(d.driverName), clean(d.driverPhone), clean(d.driverLicense),
    clean(d.conductorName), clean(d.conductorPhone),
    insurance, fitness, permit, status,
  ];

  try {
    if (id) {
      // cannot shrink below the students already seated, or deactivate a vehicle in use
      const use = await query(
        `SELECT COALESCE(MAX(n), 0)::int AS most, COALESCE(SUM(n), 0)::int AS total
           FROM (SELECT COUNT(*) AS n FROM tr_allotments
                  WHERE (vehicle_id = $1 OR return_vehicle_id = $1) AND status = 'active'
                  GROUP BY session) t`,
        [id]
      );
      if (capacity < use.rows[0].most) {
        throw bad(`${use.rows[0].most} students are already allotted to this vehicle. Capacity cannot be less than that.`, 409);
      }
      if (status === 'inactive') {
        if (use.rows[0].total > 0) {
          throw bad('Cannot make this vehicle inactive while students are allotted to it.', 409);
        }
        const rt = await query(`SELECT 1 FROM tr_routes WHERE vehicle_id = $1 AND status = 'active' LIMIT 1`, [id]);
        if (rt.rowCount) throw bad('Cannot make this vehicle inactive while an active route uses it.', 409);
      }
      const r = await query(
        `UPDATE tr_vehicles
            SET vehicle_no=$2, vehicle_type=$3, model=$4, capacity=$5,
                driver_name=$6, driver_phone=$7, driver_license=$8,
                conductor_name=$9, conductor_phone=$10,
                insurance_expiry=$11, fitness_expiry=$12, permit_expiry=$13,
                status=$14, updated_at=NOW()
          WHERE id=$1 RETURNING *`,
        [id, ...params]
      );
      if (!r.rowCount) throw bad('Vehicle not found.', 404);
      return r.rows[0];
    }

    const r = await query(
      `INSERT INTO tr_vehicles
         (vehicle_no, vehicle_type, model, capacity, driver_name, driver_phone, driver_license,
          conductor_name, conductor_phone, insurance_expiry, fitness_expiry, permit_expiry, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [...params, userId]
    );
    return r.rows[0];
  } catch (e) {
    throw friendly(e, { tr_vehicles_no_uq: 'A vehicle with this number already exists.' });
  }
}

/* =========================================================
   ROUTES  (each route has stops, each stop has a monthly fee)
========================================================= */

export async function listRoutes({ q = '', status = 'active' } = {}) {
  const r = await query(
    `SELECT r.*, v.vehicle_no, v.capacity AS vehicle_capacity,
            COALESCE((SELECT json_agg(json_build_object(
                        'id', s.id, 'stopName', s.stop_name,
                        'monthlyFee', s.monthly_fee::float8, 'sortOrder', s.sort_order)
                      ORDER BY s.sort_order, s.id)
                       FROM tr_stops s WHERE s.route_id = r.id AND s.status = 'active'), '[]'::json) AS stops,
            (SELECT COUNT(*) FROM tr_allotments a WHERE a.route_id = r.id AND a.status = 'active')::int AS allotted
       FROM tr_routes r
       LEFT JOIN tr_vehicles v ON v.id = r.vehicle_id
      WHERE ($1 = '' OR r.status = $1)
        AND ($2 = '' OR r.route_no ILIKE '%' || $2 || '%'
                     OR r.name ILIKE '%' || $2 || '%'
                     OR v.vehicle_no ILIKE '%' || $2 || '%'
                     OR EXISTS (SELECT 1 FROM tr_stops s
                                 WHERE s.route_id = r.id AND s.stop_name ILIKE '%' || $2 || '%'))
      ORDER BY r.name`,
    [statusFilter(status), like(q)]
  );
  return r.rows;
}

export async function saveRoute(d, userId, id = null) {
  const name = String(d.name || '').trim();
  const status = d.status === 'inactive' ? 'inactive' : 'active';
  const vehicleId = toInt(d.vehicleId) || null;
  if (!name) throw bad('Route name is required.');

  const stops = [];
  const seen = new Set();
  (Array.isArray(d.stops) ? d.stops : []).forEach((s, i) => {
    const stopName = String(s.stopName || '').trim();
    const blankFee = s.monthlyFee === '' || s.monthlyFee === undefined || s.monthlyFee === null;
    if (!stopName && blankFee) return; // empty row
    if (!stopName) throw bad(`Stop ${i + 1}: enter the stop name.`);
    const fee = money(s.monthlyFee);
    if (!Number.isFinite(fee) || fee < 0) throw bad(`Stop "${stopName}": enter a valid monthly fee.`);
    const key = stopName.toLowerCase();
    if (seen.has(key)) throw bad(`Stop "${stopName}" is entered twice.`);
    seen.add(key);
    stops.push({ id: toInt(s.id) || null, stopName, fee, order: stops.length + 1 });
  });
  if (!stops.length) throw bad('Add at least one stop with its monthly fee.');

  if (vehicleId) {
    const v = await query(`SELECT id FROM tr_vehicles WHERE id=$1 AND status='active'`, [vehicleId]);
    if (!v.rowCount) throw bad('Select an active vehicle.');
  }

  try {
    return await tx(async (c) => {
      let route;
      if (id) {
        if (status === 'inactive') {
          const occ = await c.query(
            `SELECT COUNT(*)::int AS n FROM tr_allotments WHERE route_id=$1 AND status='active'`, [id]
          );
          if (occ.rows[0].n > 0) {
            throw bad('Cannot make this route inactive while students are allotted to it.', 409);
          }
        }
        const u = await c.query(
          `UPDATE tr_routes SET name=$2, vehicle_id=$3, status=$4, updated_at=NOW()
            WHERE id=$1 RETURNING *`,
          [id, name, vehicleId, status]
        );
        if (!u.rowCount) throw bad('Route not found.', 404);
        route = u.rows[0];
      } else {
        const n = await c.query(`SELECT tr_next_no('route','RT') AS no`);
        const ins = await c.query(
          `INSERT INTO tr_routes (route_no, name, vehicle_id, status, created_by)
           VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [n.rows[0].no, name, vehicleId, status, userId]
        );
        route = ins.rows[0];
      }

      const existing = await c.query(`SELECT id FROM tr_stops WHERE route_id=$1`, [route.id]);
      const known = new Set(existing.rows.map((e) => Number(e.id)));
      const keep = new Set();

      for (const s of stops) {
        if (s.id && known.has(s.id)) {
          await c.query(
            `UPDATE tr_stops SET stop_name=$2, monthly_fee=$3, sort_order=$4, status='active', updated_at=NOW()
              WHERE id=$1`,
            [s.id, s.stopName, s.fee, s.order]
          );
          keep.add(s.id);
        } else {
          // re-uses a stop of the same name that was removed earlier
          const ins = await c.query(
            `INSERT INTO tr_stops (route_id, stop_name, monthly_fee, sort_order)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT (route_id, stop_name)
             DO UPDATE SET monthly_fee=EXCLUDED.monthly_fee, sort_order=EXCLUDED.sort_order,
                           status='active', updated_at=NOW()
             RETURNING id`,
            [route.id, s.stopName, s.fee, s.order]
          );
          keep.add(Number(ins.rows[0].id));
        }
      }

      for (const e of existing.rows) {
        if (keep.has(Number(e.id))) continue;
        const live = await c.query(
          `SELECT 1 FROM tr_allotments WHERE stop_id=$1 AND status='active' LIMIT 1`, [e.id]
        );
        if (live.rowCount) {
          throw bad('A stop that still has students allotted cannot be removed.', 409);
        }
        const any = await c.query(`SELECT 1 FROM tr_allotments WHERE stop_id=$1 LIMIT 1`, [e.id]);
        if (any.rowCount) {
          await c.query(`UPDATE tr_stops SET status='inactive', updated_at=NOW() WHERE id=$1`, [e.id]);
        } else {
          await c.query(`DELETE FROM tr_stops WHERE id=$1`, [e.id]);
        }
      }
      return route;
    });
  } catch (e) {
    throw friendly(e, {
      tr_routes_name_uq: 'A route with this name already exists.',
      stop_name: 'Two stops on this route have the same name.',
    });
  }
}

/* =========================================================
   STUDENT SEARCH (admitted students only)
========================================================= */

export async function findStudents(q = '') {
  const term = like(q);
  if (!term) return [];
  const r = await query(
    `SELECT s.id, s.record_no, s.name, s.admission_no, s.class_name, s.section, s.session, s.phone,
            s.form_data->>'fatherName' AS father_name,
            s.form_data->>'computerId' AS computer_id,
            concat_ws(', ', NULLIF(s.form_data->>'presentAddress', ''), NULLIF(s.form_data->>'presentCity', '')) AS address,
            COALESCE((SELECT array_agg(a.session) FROM tr_allotments a
                       WHERE a.student_id = s.id AND a.status = 'active'), '{}') AS allotted_sessions
       FROM students s
      WHERE COALESCE(LOWER(s.status), 'active') = 'active'
        AND (s.name ILIKE '%' || $1 || '%'
          OR s.record_no ILIKE '%' || $1 || '%'
          OR s.admission_no ILIKE '%' || $1 || '%'
          OR s.phone ILIKE '%' || $1 || '%'
          OR s.form_data->>'fatherName' ILIKE '%' || $1 || '%'
          OR s.form_data->>'computerId' ILIKE $1 || '%')
      ORDER BY s.name
      LIMIT 20`,
    [term]
  );
  return r.rows;
}

/* =========================================================
   ALLOTMENTS
========================================================= */

const ALLOT_SELECT = `
  SELECT a.*, r.name AS route_name, r.route_no, s.stop_name, s.monthly_fee::float8 AS stop_fee,
         v.vehicle_no, v.capacity AS vehicle_capacity, rv.vehicle_no AS return_vehicle_no,
         COALESCE(m.months, 0)::int       AS month_count,
         COALESCE(m.payable, 0)::float8   AS total_payable,
         COALESCE(p.paid, 0)::float8      AS total_paid,
         (COALESCE(m.payable, 0) - COALESCE(p.paid, 0))::float8 AS total_due
    FROM tr_allotments a
    JOIN tr_routes   r ON r.id = a.route_id
    JOIN tr_stops    s ON s.id = a.stop_id
    JOIN tr_vehicles v ON v.id = a.vehicle_id
    LEFT JOIN tr_vehicles rv ON rv.id = a.return_vehicle_id
    LEFT JOIN (SELECT allotment_id, COUNT(*) AS months, SUM(amount - concession) AS payable
                 FROM tr_allotment_months GROUP BY allotment_id) m ON m.allotment_id = a.id
    LEFT JOIN (SELECT mo.allotment_id, SUM(pi.amount) AS paid
                 FROM tr_payment_items pi JOIN tr_allotment_months mo ON mo.id = pi.month_id
                GROUP BY mo.allotment_id) p ON p.allotment_id = a.id`;

export async function listAllotments({ q = '', status = 'active', session = '', routeId = '', vehicleId = '' } = {}) {
  const r = await query(
    `${ALLOT_SELECT}
      WHERE ($1 = '' OR a.status = $1)
        AND ($2 = '' OR a.session = $2)
        AND ($3::bigint IS NULL OR a.route_id = $3::bigint)
        AND ($4::bigint IS NULL OR a.vehicle_id = $4::bigint OR a.return_vehicle_id = $4::bigint)
        AND ($5 = '' OR a.student_name ILIKE '%' || $5 || '%'
                     OR a.admission_no ILIKE '%' || $5 || '%'
                     OR a.allotment_no ILIKE '%' || $5 || '%'
                     OR a.class_name ILIKE '%' || $5 || '%'
                     OR a.phone ILIKE '%' || $5 || '%'
                     OR r.name ILIKE '%' || $5 || '%'
                     OR s.stop_name ILIKE '%' || $5 || '%'
                     OR v.vehicle_no ILIKE '%' || $5 || '%')
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 300`,
    [statusFilter(status, ['active', 'cancelled']), like(session), toInt(routeId) || null, toInt(vehicleId) || null, like(q)]
  );
  return r.rows;
}

async function loadMonths(allotmentId) {
  const r = await query(
    `SELECT mo.id, mo.month_no, ${MONTH_SQL}[mo.month_no] AS month,
            mo.amount::float8 AS amount, mo.concession::float8 AS concession,
            (mo.amount - mo.concession)::float8 AS payable,
            (pi.id IS NOT NULL) AS paid, pm.receipt_no, pm.paid_on
       FROM tr_allotment_months mo
       LEFT JOIN tr_payment_items pi ON pi.month_id = mo.id
       LEFT JOIN tr_payments pm ON pm.id = pi.payment_id
      WHERE mo.allotment_id = $1
      ORDER BY mo.month_no`,
    [allotmentId]
  );
  return r.rows;
}

export async function getAllotment(id) {
  const r = await query(`${ALLOT_SELECT} WHERE a.id = $1`, [id]);
  if (!r.rowCount) throw bad('Allotment not found.', 404);
  return { ...r.rows[0], months: await loadMonths(id) };
}

function readMonths(list) {
  const out = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).forEach((m) => {
    const mn = monthNo(m.monthNo ?? m.month);
    if (!mn) throw bad('A month in the table is not valid.');
    if (seen.has(mn)) throw bad(`${MONTHS[mn - 1]} is entered twice.`);
    seen.add(mn);
    const amount = money(m.amount);
    const concession = money(m.concession, 0);
    if (!Number.isFinite(amount) || amount < 0) throw bad(`${MONTHS[mn - 1]}: enter a valid amount.`);
    if (!Number.isFinite(concession) || concession < 0) throw bad(`${MONTHS[mn - 1]}: enter a valid concession.`);
    if (concession > amount) throw bad(`${MONTHS[mn - 1]}: concession cannot be more than the amount.`);
    out.push({ mn, amount, concession });
  });
  if (!out.length) throw bad('Select at least one month for the allotment.');
  return out.sort((a, b) => a.mn - b.mn);
}

// capacity check, done under a row lock so two clerks cannot over-fill a vehicle
async function checkSeat(c, vehicleId, session, selfId, label) {
  const r = await c.query(
    `SELECT v.vehicle_no, v.capacity,
            (SELECT COUNT(*)::int FROM tr_allotments a
              WHERE a.vehicle_id = v.id AND a.session = $2 AND a.status = 'active'
                AND a.id <> COALESCE($3::bigint, 0)) AS used
       FROM tr_vehicles v
      WHERE v.id = $1 AND v.status = 'active'
      FOR UPDATE OF v`,
    [vehicleId, session, selfId]
  );
  if (!r.rowCount) throw bad(`Select an active ${label}.`);
  const { vehicle_no: no, capacity, used } = r.rows[0];
  if (used >= capacity) throw bad(`Vehicle ${no} is full (${capacity} of ${capacity} seats allotted for ${session}).`, 409);
}

export async function saveAllotment(d, userId, id = null) {
  const session = String(d.session || '').trim();
  const routeId = toInt(d.routeId);
  const stopId = toInt(d.stopId);
  const vehicleId = toInt(d.vehicleId);
  const returnVehicleId = toInt(d.returnVehicleId) || null;
  const seatNo = clean(d.seatNo);
  const allotDate = optDate(d.allotDate, 'Allotment date') || todayISO();

  if (!SESSION_RE.test(session)) throw bad('Select a valid session.');
  if (!routeId) throw bad('Select a route.');
  if (!stopId) throw bad('Select a pickup stop.');
  if (!vehicleId) throw bad('Select a vehicle.');
  const months = readMonths(d.months);

  const stop = await query(
    `SELECT s.id FROM tr_stops s JOIN tr_routes r ON r.id = s.route_id
      WHERE s.id=$1 AND s.route_id=$2 AND s.status='active' AND r.status='active'`,
    [stopId, routeId]
  );
  if (!stop.rowCount && !id) throw bad('The stop does not belong to the selected active route.');

  const validFrom = monthEdge(session, months[0].mn);
  const validTo = monthEdge(session, months[months.length - 1].mn, true);

  try {
    return await tx(async (c) => {
      await checkSeat(c, vehicleId, session, id, 'vehicle');
      if (returnVehicleId && returnVehicleId !== vehicleId) {
        const rv = await c.query(`SELECT id FROM tr_vehicles WHERE id=$1 AND status='active'`, [returnVehicleId]);
        if (!rv.rowCount) throw bad('Select an active return vehicle.');
      }

      let allotmentId = id;

      if (id) {
        const cur = await c.query(`SELECT status FROM tr_allotments WHERE id=$1 FOR UPDATE`, [id]);
        if (!cur.rowCount) throw bad('Allotment not found.', 404);
        if (cur.rows[0].status !== 'active') throw bad('A cancelled allotment cannot be changed.', 409);
        if (!stop.rowCount) {
          // allowed only when the stop is unchanged (it may have been retired since)
          const same = await c.query(`SELECT 1 FROM tr_allotments WHERE id=$1 AND stop_id=$2 AND route_id=$3`, [id, stopId, routeId]);
          if (!same.rowCount) throw bad('The stop does not belong to the selected active route.');
        }
        await c.query(
          `UPDATE tr_allotments
              SET route_id=$2, stop_id=$3, vehicle_id=$4, return_vehicle_id=$5, seat_no=$6,
                  siblings=$7, address=$8, remarks=$9, allot_date=$10,
                  valid_from=$11, valid_to=$12, updated_at=NOW()
            WHERE id=$1`,
          [id, routeId, stopId, vehicleId, returnVehicleId, seatNo, clean(d.siblings), clean(d.address),
            clean(d.remarks), allotDate, validFrom, validTo]
        );
      } else {
        const studentId = toInt(d.studentId);
        if (!studentId) throw bad('Search and select the student first.');
        const st = await c.query(
          `SELECT s.id, s.record_no, s.name, s.admission_no, s.class_name, s.section, s.phone, s.status,
                  s.form_data->>'fatherName' AS father_name,
                  s.form_data->>'computerId' AS computer_id,
                  concat_ws(', ', NULLIF(s.form_data->>'presentAddress', ''), NULLIF(s.form_data->>'presentCity', '')) AS address
             FROM students s WHERE s.id=$1`,
          [studentId]
        );
        if (!st.rowCount) throw bad('Student not found.', 404);
        const s = st.rows[0];
        if (String(s.status || 'active').toLowerCase() !== 'active') throw bad('This student is not active.');

        const n = await c.query(`SELECT tr_next_no('allotment','TA') AS no`);
        const ins = await c.query(
          `INSERT INTO tr_allotments
             (allotment_no, student_id, student_name, student_record_no, admission_no, computer_id,
              class_name, section, father_name, phone, address, siblings, session,
              route_id, stop_id, vehicle_id, return_vehicle_id, seat_no, allot_date,
              valid_from, valid_to, remarks, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
           RETURNING id`,
          [n.rows[0].no, s.id, s.name, s.record_no, s.admission_no, s.computer_id,
            s.class_name, s.section, s.father_name, s.phone, clean(d.address) || s.address,
            clean(d.siblings), session, routeId, stopId, vehicleId, returnVehicleId, seatNo, allotDate,
            validFrom, validTo, clean(d.remarks), userId]
        );
        allotmentId = ins.rows[0].id;
      }

      // months: paid months are locked, everything else follows the form
      const paid = await c.query(
        `SELECT mo.month_no FROM tr_allotment_months mo
           JOIN tr_payment_items pi ON pi.month_id = mo.id WHERE mo.allotment_id = $1`,
        [allotmentId]
      );
      const paidNos = paid.rows.map((r) => r.month_no);
      const wanted = months.map((m) => m.mn);

      await c.query(
        `DELETE FROM tr_allotment_months
          WHERE allotment_id = $1
            AND NOT (month_no = ANY($2::int[]))
            AND NOT (month_no = ANY($3::int[]))`,
        [allotmentId, wanted, paidNos]
      );
      for (const m of months) {
        if (paidNos.includes(m.mn)) continue;
        await c.query(
          `INSERT INTO tr_allotment_months (allotment_id, month_no, amount, concession)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (allotment_id, month_no)
           DO UPDATE SET amount = EXCLUDED.amount, concession = EXCLUDED.concession`,
          [allotmentId, m.mn, m.amount, m.concession]
        );
      }
      return { id: allotmentId };
    }).then(async (out) => getAllotment(out.id));
  } catch (e) {
    throw friendly(e, {
      tr_allot_student_session_uq: 'This student already has an active transport allotment for this session.',
      tr_allot_seat_uq: 'This seat is already given to another student on this vehicle.',
    });
  }
}

export async function cancelAllotment(id, d = {}) {
  const date = optDate(d.date, 'Cancel date') || todayISO();
  const r = await query(
    `UPDATE tr_allotments
        SET status='cancelled', cancelled_on=$2, cancel_reason=$3, updated_at=NOW()
      WHERE id=$1 AND status='active' RETURNING id`,
    [id, date, clean(d.reason)]
  );
  if (!r.rowCount) throw bad('Active allotment not found.', 404);
  return getAllotment(id);
}

/* =========================================================
   FEE RECEIPTS
========================================================= */

export async function collectFee(d, userId) {
  const allotmentId = toInt(d.allotmentId);
  const monthIds = [...new Set((Array.isArray(d.monthIds) ? d.monthIds : []).map(toInt).filter(Boolean))];
  const paidOn = optDate(d.paidOn, 'Payment date') || todayISO();
  const mode = PAY_MODES.includes(d.paymentMode) ? d.paymentMode : 'Cash';

  if (!allotmentId) throw bad('Select the student.');
  if (!monthIds.length) throw bad('Select at least one month to receive the fee for.');
  if (paidOn > todayISO()) throw bad('Payment date cannot be in the future.');

  const receiptId = await tx(async (c) => {
    const a = await c.query(`SELECT id, status FROM tr_allotments WHERE id=$1 FOR UPDATE`, [allotmentId]);
    if (!a.rowCount) throw bad('Allotment not found.', 404);
    if (a.rows[0].status !== 'active') throw bad('This allotment is cancelled.', 409);

    const mo = await c.query(
      `SELECT mo.id, (mo.amount - mo.concession) AS payable, (pi.id IS NOT NULL) AS paid
         FROM tr_allotment_months mo
         LEFT JOIN tr_payment_items pi ON pi.month_id = mo.id
        WHERE mo.allotment_id = $1 AND mo.id = ANY($2::bigint[])`,
      [allotmentId, monthIds]
    );
    if (mo.rowCount !== monthIds.length) throw bad('One of the selected months does not belong to this student.');
    if (mo.rows.some((m) => m.paid)) throw bad('One of the selected months is already paid.', 409);

    const total = mo.rows.reduce((s, m) => s + Number(m.payable), 0);
    const n = await c.query(`SELECT tr_next_no('receipt','TR') AS no`);
    const p = await c.query(
      `INSERT INTO tr_payments (receipt_no, allotment_id, paid_on, payment_mode, reference_no, total, remarks, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [n.rows[0].no, allotmentId, paidOn, mode, clean(d.referenceNo), total, clean(d.remarks), userId]
    );
    for (const m of mo.rows) {
      await c.query(`INSERT INTO tr_payment_items (payment_id, month_id, amount) VALUES ($1,$2,$3)`, [p.rows[0].id, m.id, m.payable]);
    }
    return p.rows[0].id;
  });

  return getReceipt(receiptId);
}

const RECEIPT_SELECT = `
  SELECT p.id, p.receipt_no, p.allotment_id, p.paid_on, p.payment_mode, p.reference_no,
         p.total::float8 AS total, p.remarks, p.status, p.cancelled_on, p.cancel_reason, p.created_at,
         a.allotment_no, a.student_name, a.admission_no, a.class_name, a.section, a.father_name, a.session,
         r.name AS route_name, s.stop_name, v.vehicle_no,
         COALESCE((SELECT string_agg(${MONTH_SQL}[mo.month_no], ', ' ORDER BY mo.month_no)
                     FROM tr_payment_items pi JOIN tr_allotment_months mo ON mo.id = pi.month_id
                    WHERE pi.payment_id = p.id), '') AS months
    FROM tr_payments p
    JOIN tr_allotments a ON a.id = p.allotment_id
    JOIN tr_routes r ON r.id = a.route_id
    JOIN tr_stops s ON s.id = a.stop_id
    JOIN tr_vehicles v ON v.id = a.vehicle_id`;

export async function getReceipt(id) {
  const r = await query(`${RECEIPT_SELECT} WHERE p.id = $1`, [id]);
  if (!r.rowCount) throw bad('Receipt not found.', 404);
  return r.rows[0];
}

export async function listReceipts({ q = '', from = '', to = '', session = '', mode = '', status = 'all' } = {}) {
  const r = await query(
    `${RECEIPT_SELECT}
      WHERE ($1 = '' OR p.status = $1)
        AND ($2::date IS NULL OR p.paid_on >= $2::date)
        AND ($3::date IS NULL OR p.paid_on <= $3::date)
        AND ($4 = '' OR a.session = $4)
        AND ($5 = '' OR p.payment_mode = $5)
        AND ($6 = '' OR p.receipt_no ILIKE '%' || $6 || '%'
                     OR a.student_name ILIKE '%' || $6 || '%'
                     OR a.admission_no ILIKE '%' || $6 || '%'
                     OR a.class_name ILIKE '%' || $6 || '%')
      ORDER BY p.paid_on DESC, p.id DESC
      LIMIT 1000`,
    [
      status === 'all' ? '' : status === 'cancelled' ? 'cancelled' : 'received',
      isDate(from) ? from : null,
      isDate(to) ? to : null,
      like(session), like(mode), like(q),
    ]
  );
  return r.rows;
}

export async function cancelReceipt(id, d = {}) {
  await tx(async (c) => {
    const r = await c.query(
      `UPDATE tr_payments SET status='cancelled', cancelled_on=$2, cancel_reason=$3
        WHERE id=$1 AND status='received' RETURNING id`,
      [id, todayISO(), clean(d.reason)]
    );
    if (!r.rowCount) throw bad('Receipt not found or already cancelled.', 404);
    // the months become due again
    await c.query(`DELETE FROM tr_payment_items WHERE payment_id=$1`, [id]);
  });
  return getReceipt(id);
}

/* =========================================================
   REPORTS
========================================================= */

// Conveyance Student report: students travelling in a session (optionally one month)
export async function reportStudents({ session = '', month = '', vehicleId = '', routeId = '', q = '' } = {}) {
  const ses = like(session);
  if (!SESSION_RE.test(ses)) throw bad('Select a valid session.');
  const mn = month && String(month).toLowerCase() !== 'all' ? monthNo(month) : 0;
  if (month && String(month).toLowerCase() !== 'all' && !mn) throw bad('Select a valid month.');

  const r = await query(
    `SELECT a.id, a.allotment_no, a.student_name, a.admission_no, a.computer_id, a.class_name, a.section,
            a.father_name, a.phone, a.address, a.session, a.seat_no, a.valid_from, a.valid_to,
            r.name AS route_name, s.stop_name, v.vehicle_no, rv.vehicle_no AS return_vehicle_no,
            COALESCE(sel.months, 0)::int       AS months,
            COALESCE(sel.amount, 0)::float8     AS amount,
            COALESCE(sel.concession, 0)::float8 AS concession,
            COALESCE(sel.payable, 0)::float8    AS payable
       FROM tr_allotments a
       JOIN tr_routes r ON r.id = a.route_id
       JOIN tr_stops s ON s.id = a.stop_id
       JOIN tr_vehicles v ON v.id = a.vehicle_id
       LEFT JOIN tr_vehicles rv ON rv.id = a.return_vehicle_id
       LEFT JOIN (SELECT allotment_id, COUNT(*) AS months, SUM(amount) AS amount,
                         SUM(concession) AS concession, SUM(amount - concession) AS payable
                    FROM tr_allotment_months
                   WHERE ($2::int = 0 OR month_no = $2::int)
                   GROUP BY allotment_id) sel ON sel.allotment_id = a.id
      WHERE a.status = 'active' AND a.session = $1
        AND ($2::int = 0 OR sel.allotment_id IS NOT NULL)
        AND ($3::bigint IS NULL OR a.vehicle_id = $3::bigint OR a.return_vehicle_id = $3::bigint)
        AND ($4::bigint IS NULL OR a.route_id = $4::bigint)
        AND ($5 = '' OR a.student_name ILIKE '%' || $5 || '%'
                     OR a.admission_no ILIKE '%' || $5 || '%'
                     OR a.class_name ILIKE '%' || $5 || '%'
                     OR a.phone ILIKE '%' || $5 || '%'
                     OR s.stop_name ILIKE '%' || $5 || '%')
      ORDER BY v.vehicle_no, r.name, a.student_name
      LIMIT 2000`,
    [ses, mn, toInt(vehicleId) || null, toInt(routeId) || null, like(q)]
  );
  return r.rows;
}

// Conveyance Amount: dues / paid up to a month
export async function reportDues({ session = '', uptoMonth = '', vehicleId = '', routeId = '', view = 'dues', q = '' } = {}) {
  const ses = like(session);
  if (!SESSION_RE.test(ses)) throw bad('Select a valid session.');
  const upto = uptoMonth ? monthNo(uptoMonth) : 12;
  if (!upto) throw bad('Select a valid month.');

  const r = await query(
    `SELECT a.id, a.allotment_no, a.student_name, a.admission_no, a.class_name, a.section,
            a.father_name, a.phone, a.session,
            r.name AS route_name, s.stop_name, v.vehicle_no,
            COALESCE(SUM(CASE WHEN pi.id IS NULL THEN mo.amount - mo.concession END), 0)::float8 AS due,
            COALESCE(SUM(CASE WHEN pi.id IS NOT NULL THEN mo.amount - mo.concession END), 0)::float8 AS paid,
            COALESCE(json_agg(json_build_object(
                'id', mo.id, 'monthNo', mo.month_no, 'month', ${MONTH_SQL}[mo.month_no],
                'payable', (mo.amount - mo.concession)::float8) ORDER BY mo.month_no)
              FILTER (WHERE pi.id IS NULL), '[]'::json) AS due_months,
            COALESCE(string_agg(${MONTH_SQL}[mo.month_no], ', ' ORDER BY mo.month_no)
              FILTER (WHERE pi.id IS NULL), '') AS due_month_names,
            COALESCE(string_agg(${MONTH_SQL}[mo.month_no], ', ' ORDER BY mo.month_no)
              FILTER (WHERE pi.id IS NOT NULL), '') AS paid_month_names
       FROM tr_allotments a
       JOIN tr_routes r ON r.id = a.route_id
       JOIN tr_stops s ON s.id = a.stop_id
       JOIN tr_vehicles v ON v.id = a.vehicle_id
       JOIN tr_allotment_months mo ON mo.allotment_id = a.id AND mo.month_no <= $2::int
       LEFT JOIN tr_payment_items pi ON pi.month_id = mo.id
      WHERE a.status = 'active' AND a.session = $1
        AND ($3::bigint IS NULL OR a.vehicle_id = $3::bigint)
        AND ($4::bigint IS NULL OR a.route_id = $4::bigint)
        AND ($5 = '' OR a.student_name ILIKE '%' || $5 || '%'
                     OR a.admission_no ILIKE '%' || $5 || '%'
                     OR a.class_name ILIKE '%' || $5 || '%')
      GROUP BY a.id, r.name, s.stop_name, v.vehicle_no
      ORDER BY v.vehicle_no, r.name, a.student_name
      LIMIT 2000`,
    [ses, upto, toInt(vehicleId) || null, toInt(routeId) || null, like(q)]
  );
  return r.rows.filter((row) => (view === 'paid' ? row.paid > 0 : row.due > 0));
}

// Vehiclewise student chart: seats used / free per vehicle
export async function reportVehicles({ session = '' } = {}) {
  const ses = like(session);
  if (!SESSION_RE.test(ses)) throw bad('Select a valid session.');
  const r = await query(
    `SELECT v.id, v.vehicle_no, v.vehicle_type, v.capacity, v.driver_name, v.driver_phone,
            COUNT(a.id)::int AS allotted,
            (v.capacity - COUNT(a.id))::int AS vacant,
            COALESCE(string_agg(DISTINCT r.name, ', '), '') AS routes,
            (SELECT COUNT(*) FROM tr_allotments x
              WHERE x.return_vehicle_id = v.id AND x.status = 'active' AND x.session = $1)::int AS return_students
       FROM tr_vehicles v
       LEFT JOIN tr_allotments a ON a.vehicle_id = v.id AND a.status = 'active' AND a.session = $1
       LEFT JOIN tr_routes r ON r.id = a.route_id
      WHERE v.status = 'active'
      GROUP BY v.id
      ORDER BY v.vehicle_no`,
    [ses]
  );
  return r.rows;
}

/* =========================================================
   REPAIR AND MAINTENANCE
========================================================= */

export async function listMaintenance({ q = '', vehicleId = '', kind = '', from = '', to = '' } = {}) {
  const r = await query(
    `SELECT m.*, m.cost::float8 AS cost, v.vehicle_no
       FROM tr_maintenance m JOIN tr_vehicles v ON v.id = m.vehicle_id
      WHERE ($1::bigint IS NULL OR m.vehicle_id = $1::bigint)
        AND ($2 = '' OR m.kind = $2)
        AND ($3::date IS NULL OR m.service_date >= $3::date)
        AND ($4::date IS NULL OR m.service_date <= $4::date)
        AND ($5 = '' OR m.description ILIKE '%' || $5 || '%'
                     OR m.vendor ILIKE '%' || $5 || '%'
                     OR m.record_no ILIKE '%' || $5 || '%'
                     OR v.vehicle_no ILIKE '%' || $5 || '%')
      ORDER BY m.service_date DESC, m.id DESC
      LIMIT 500`,
    [toInt(vehicleId) || null, like(kind), isDate(from) ? from : null, isDate(to) ? to : null, like(q)]
  );
  return r.rows;
}

export async function saveMaintenance(d, userId, id = null) {
  const vehicleId = toInt(d.vehicleId);
  const date = clean(d.serviceDate);
  const kind = MAINT_KINDS.includes(d.kind) ? d.kind : 'Repair';
  const cost = money(d.cost);
  const next = optDate(d.nextDueDate, 'Next due date');

  if (!vehicleId) throw bad('Select the vehicle.');
  if (!date || !isDate(date)) throw bad('Enter the date of the work.');
  if (!Number.isFinite(cost) || cost < 0) throw bad('Enter a valid cost.');
  if (next && next < date) throw bad('Next due date cannot be before the work date.');

  const v = await query(`SELECT id FROM tr_vehicles WHERE id=$1`, [vehicleId]);
  if (!v.rowCount) throw bad('Vehicle not found.', 404);

  if (id) {
    const r = await query(
      `UPDATE tr_maintenance
          SET vehicle_id=$2, service_date=$3, kind=$4, description=$5, vendor=$6, cost=$7,
              next_due_date=$8, updated_at=NOW()
        WHERE id=$1 RETURNING *`,
      [id, vehicleId, date, kind, clean(d.description), clean(d.vendor), cost, next]
    );
    if (!r.rowCount) throw bad('Record not found.', 404);
    return r.rows[0];
  }
  const n = await query(`SELECT tr_next_no('maintenance','TM') AS no`);
  const r = await query(
    `INSERT INTO tr_maintenance (record_no, vehicle_id, service_date, kind, description, vendor, cost, next_due_date, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [n.rows[0].no, vehicleId, date, kind, clean(d.description), clean(d.vendor), cost, next, userId]
  );
  return r.rows[0];
}

export async function deleteMaintenance(id) {
  const r = await query(`DELETE FROM tr_maintenance WHERE id=$1 RETURNING id`, [id]);
  if (!r.rowCount) throw bad('Record not found.', 404);
  return { id };
}
