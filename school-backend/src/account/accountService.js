import { pool, query } from '../config/db.js';
import { PAYMENT_MODES, sessionOf, searchStaff } from '../store/storeService.js';
import { duesList as hostelDues } from '../hostel/hostelService.js';
import { TXN_SQL, MODE_TYPE_SQL, numOf } from './accountSql.js';

/* =========================================================
   ACCOUNT SERVICE
   - manual Income / Expense entries (donation, rent, electricity ...)
   - summary numbers for the stat cards
   - dues:  money still to COME IN (students)  and still to GO OUT (suppliers, salary)
========================================================= */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v) => String(v ?? '').trim();
const clean = (v) => {
  const s = text(v);
  return s === '' ? null : s;
};
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const money = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

export { PAYMENT_MODES, searchStaff };

export const DEFAULT_HEADS = {
  income: [
    'Donation', 'Grant / Aid', 'Rent Received', 'Exam Fee', 'Sports / Event Fee', 'Canteen Income',
    'Bank Interest', 'Sale Of Old Items', 'Other Income',
  ],
  expense: [
    'Electricity Bill', 'Water Bill', 'Internet / Phone', 'Building Repair', 'Printing / Stationery',
    'Events / Functions', 'Fuel', 'Rent Paid', 'Bank Charges', 'Staff Welfare', 'Other Expense',
  ],
};

const typeOf = (v) => {
  const t = text(v).toLowerCase();
  if (t !== 'income' && t !== 'expense') throw bad('Entry type must be income or expense.');
  return t;
};

/* =========================================================
   MANUAL ENTRIES
========================================================= */

export async function createEntry(d = {}, userId) {
  const type = typeOf(d.type);
  const head = text(d.head);
  if (!head) throw bad(`Enter the ${type} head (what is this ${type} for).`);
  if (head.length > 120) throw bad('Head is too long.');

  const amount = money(d.amount);
  if (!(amount > 0)) throw bad('Enter an amount greater than zero.');
  if (amount > 99999999.99) throw bad('Amount is too large.');

  const date = clean(d.date) || todayIST();
  if (!isDate(date)) throw bad('Enter a valid date.');
  if (date > todayIST()) throw bad('Date cannot be in the future.');

  const mode = text(d.mode) || 'Cash';
  if (!PAYMENT_MODES.includes(mode)) throw bad('Select a valid payment mode.');

  const prefix = type === 'income' ? 'INC' : 'EXP';
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const no = (await c.query(`SELECT account_next_no($1, $2) AS no`, [type, prefix])).rows[0].no;
    const row = (
      await c.query(
        `INSERT INTO account_entries
           (voucher_no, entry_type, entry_date, session, head, party_name, details, amount,
            payment_mode, ref_no, handled_by, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [no, type, date, sessionOf(date), head, clean(d.party), clean(d.details), amount, mode,
         clean(d.referenceNo), clean(d.handledBy), clean(d.remarks), userId]
      )
    ).rows[0];
    await c.query('COMMIT');
    return row;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function cancelEntry(id, d = {}) {
  const n = Number.parseInt(id, 10);
  if (!n) throw bad('Entry not found.', 404);
  const r = await query(
    `UPDATE account_entries
        SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = $2, updated_at = NOW()
      WHERE id = $1 AND status = 'active' RETURNING *`,
    [n, clean(d.reason)]
  );
  if (!r.rowCount) throw bad('This entry is not found or is already cancelled.', 404);
  return r.rows[0];
}

/* head names for the drop-down: the ready-made ones + any the school typed before */
export async function listHeads(type) {
  const t = typeOf(type);
  const r = await query(
    `SELECT DISTINCT head AS v FROM account_entries WHERE entry_type = $1 AND COALESCE(head, '') <> '' ORDER BY 1`,
    [t]
  );
  const seen = new Set();
  return [...DEFAULT_HEADS[t], ...r.rows.map((x) => x.v)].filter((h) => {
    const k = h.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* names typed before: "received from" (income) / "paid to" (expense) */
export async function searchParties(type, q = '') {
  const t = typeOf(type);
  const term = text(q);
  const sql =
    t === 'expense'
      ? `SELECT v FROM (
           SELECT party_name AS v FROM account_entries WHERE entry_type = 'expense'
           UNION SELECT name FROM store_suppliers
           UNION SELECT vendor FROM tr_maintenance
         ) x WHERE COALESCE(v, '') <> '' AND ($1 = '' OR v ILIKE '%' || $1 || '%') ORDER BY LOWER(v) LIMIT 12`
      : `SELECT v FROM (
           SELECT party_name AS v FROM account_entries WHERE entry_type = 'income'
         ) x WHERE COALESCE(v, '') <> '' AND ($1 = '' OR v ILIKE '%' || $1 || '%') GROUP BY v ORDER BY LOWER(v) LIMIT 12`;
  const r = await query(sql, [term]);
  return r.rows.map((x) => ({ name: x.v }));
}

/* =========================================================
   DUES - money still to come in
   Student fee      balance written on the student's LAST fee receipt
   Transport        months of the allotment not paid yet (up to this month)
   Hostel           hostel charges less receipts
========================================================= */

const TODAY_SQL = `(NOW() AT TIME ZONE 'Asia/Kolkata')::date`;
const likeOf = (q) => `%${text(q)}%`;

async function feeDues(q) {
  const r = await query(
    `SELECT * FROM (
       SELECT DISTINCT ON (COALESCE(NULLIF(r.admission_no, ''), LOWER(r.name)))
              r.record_no AS voucher_no,
              COALESCE(NULLIF(r.name, ''), '-') AS party,
              COALESCE(r.admission_no, '') AS adm_no,
              TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(r.class_name, ''), NULLIF(r.section, ''))) AS class_name,
              COALESCE(r.session, '') AS session,
              COALESCE(r.event_date, r.created_at::date) AS last_date,
              TRIM(BOTH ' |' FROM CONCAT_WS(' | ', 'Balance as per last receipt', NULLIF(r.form_data->>'payFor', ''))) AS details,
              ${numOf(`r.form_data->>'totalPaidAmt'`)} AS paid,
              ${numOf(`r.form_data->>'balanceAmt'`)} AS due
         FROM fee_receipts r
        WHERE LOWER(COALESCE(r.status, 'active')) NOT IN ('cancelled', 'canceled', 'deleted', 'inactive')
        ORDER BY COALESCE(NULLIF(r.admission_no, ''), LOWER(r.name)),
                 COALESCE(r.event_date, r.created_at::date) DESC, r.created_at DESC
     ) x
     WHERE x.due > 0
       AND ($1 = '' OR x.party ILIKE $1 OR x.adm_no ILIKE $1 OR x.class_name ILIKE $1 OR x.voucher_no ILIKE $1)`,
    [q ? likeOf(q) : '']
  );
  return r.rows.map((x) => ({
    source: 'Fee', head: 'Student Fee Due', party: x.party, adm_no: x.adm_no, class_name: x.class_name,
    details: x.details, voucher_no: x.voucher_no, date: x.last_date, session: x.session,
    charged: '', paid: Number(x.paid), due: Number(x.due),
  }));
}

async function transportDues(q) {
  const r = await query(
    `SELECT a.allotment_no, a.student_name, a.admission_no, a.class_name, a.section, a.session,
            r.name AS route_name, v.vehicle_no,
            COALESCE(SUM(CASE WHEN pi.id IS NULL THEN mo.amount - mo.concession END), 0)::float8 AS due,
            COALESCE(SUM(CASE WHEN pi.id IS NOT NULL THEN mo.amount - mo.concession END), 0)::float8 AS paid,
            COALESCE(string_agg((ARRAY['April','May','June','July','August','September','October','November','December','January','February','March'])[mo.month_no],
                                ', ' ORDER BY mo.month_no) FILTER (WHERE pi.id IS NULL), '') AS due_months
       FROM tr_allotments a
       JOIN tr_routes r ON r.id = a.route_id
       JOIN tr_vehicles v ON v.id = a.vehicle_id
       JOIN tr_allotment_months mo ON mo.allotment_id = a.id
       LEFT JOIN tr_payment_items pi ON pi.month_id = mo.id
      WHERE a.status = 'active'
        AND substring(a.session from '^[0-9]{4}') ~ '^[0-9]{4}$'
        AND (
              substring(a.session from '^[0-9]{4}')::int < (EXTRACT(YEAR FROM ${TODAY_SQL})::int
                   - CASE WHEN EXTRACT(MONTH FROM ${TODAY_SQL}) < 4 THEN 1 ELSE 0 END)
           OR (substring(a.session from '^[0-9]{4}')::int = (EXTRACT(YEAR FROM ${TODAY_SQL})::int
                   - CASE WHEN EXTRACT(MONTH FROM ${TODAY_SQL}) < 4 THEN 1 ELSE 0 END)
               AND mo.month_no <= ((EXTRACT(MONTH FROM ${TODAY_SQL})::int - 4 + 12) % 12) + 1)
            )
        AND ($1 = '' OR a.student_name ILIKE $1 OR a.admission_no ILIKE $1 OR a.class_name ILIKE $1
                     OR a.allotment_no ILIKE $1 OR v.vehicle_no ILIKE $1 OR r.name ILIKE $1)
      GROUP BY a.id, r.name, v.vehicle_no
     HAVING COALESCE(SUM(CASE WHEN pi.id IS NULL THEN mo.amount - mo.concession END), 0) > 0
      ORDER BY a.student_name
      LIMIT 3000`,
    [q ? likeOf(q) : '']
  );
  return r.rows.map((x) => ({
    source: 'Transport', head: 'Transport Fee Due', party: x.student_name, adm_no: x.admission_no || '',
    class_name: [x.class_name, x.section].filter(Boolean).join(' / '),
    details: `${x.route_name} | ${x.vehicle_no} | Due: ${x.due_months}`,
    voucher_no: x.allotment_no, date: '', session: x.session,
    charged: Number(x.due) + Number(x.paid), paid: Number(x.paid), due: Number(x.due),
  }));
}

async function hostelDuesRows(q) {
  const rows = await hostelDues({ q, status: 'all', onlyDue: 'true' });
  return rows.map((x) => ({
    source: 'Hostel', head: 'Hostel Fee Due', party: x.student_name, adm_no: x.admission_no || '',
    class_name: [x.class_name, x.section].filter(Boolean).join(' / '),
    details: `${x.hostel_name || ''} | Room ${x.room_no || '-'}`,
    voucher_no: x.allotment_no, date: '', session: x.session || '',
    charged: money(x.charged), paid: money(x.paid), due: money(x.due),
  }));
}

export async function receivableRows({ q = '', source = '' } = {}) {
  const want = text(source).toLowerCase();
  const pick = (name) => !want || want === 'all' || want === name;
  const [fee, transport, hostel] = await Promise.all([
    pick('fee') ? feeDues(text(q)) : [],
    pick('transport') ? transportDues(text(q)) : [],
    pick('hostel') ? hostelDuesRows(text(q)) : [],
  ]);
  return [...fee, ...transport, ...hostel];
}

/* =========================================================
   DUES - money still to go out
   Store bills not fully paid, salary kept "pending"
========================================================= */

export async function payableRows({ q = '', source = '' } = {}) {
  const want = text(source).toLowerCase();
  const pick = (name) => !want || want === 'all' || want === name;
  const like = q ? likeOf(q) : '';
  const out = [];

  if (pick('store')) {
    const r = await query(
      `SELECT p.purchase_no, p.supplier_name, p.bill_no, p.purchase_date, p.session,
              p.total::float8 AS total, p.paid_amount::float8 AS paid, (p.total - p.paid_amount)::float8 AS due
         FROM store_purchases p
        WHERE p.status = 'active' AND p.paid_amount < p.total
          AND ($1 = '' OR p.supplier_name ILIKE $1 OR p.purchase_no ILIKE $1 OR p.bill_no ILIKE $1)
        ORDER BY p.purchase_date DESC, p.id DESC LIMIT 3000`,
      [like]
    );
    r.rows.forEach((x) =>
      out.push({
        source: 'Store', head: 'Supplier Payment Due', party: x.supplier_name, adm_no: '', class_name: '',
        details: x.bill_no ? `Bill ${x.bill_no}` : 'Store purchase', voucher_no: x.purchase_no,
        date: x.purchase_date, session: x.session || '', charged: x.total, paid: x.paid, due: x.due,
      })
    );
  }

  if (pick('salary')) {
    const r = await query(
      `SELECT s.record_no, s.name, s.admission_no, s.class_name, s.section, s.session, s.salary_year,
              COALESCE(s.form_data->>'monthName', '') AS month_name, ${numOf(`s.form_data->>'netSalary'`)}::float8 AS net,
              COALESCE(s.event_date, s.created_at::date) AS d
         FROM staff_salary s
        WHERE LOWER(COALESCE(s.status, '')) = 'pending'
          AND ($1 = '' OR s.name ILIKE $1 OR s.admission_no ILIKE $1 OR s.record_no ILIKE $1)
        ORDER BY s.salary_year DESC, s.salary_month DESC LIMIT 3000`,
      [like]
    );
    r.rows
      .filter((x) => x.net > 0)
      .forEach((x) =>
        out.push({
          source: 'Salary', head: 'Salary Pending', party: x.name, adm_no: x.admission_no || '',
          class_name: [x.class_name, x.section].filter(Boolean).join(' / '),
          details: `Salary for ${x.month_name} ${x.salary_year}`.trim(), voucher_no: x.record_no,
          date: x.d, session: x.session || '', charged: x.net, paid: 0, due: x.net,
        })
      );
  }
  return out;
}

/* =========================================================
   SUMMARY (stat cards)
========================================================= */

export async function getSummary() {
  const r = await query(
    `WITH t AS (${TXN_SQL}),
          d AS (SELECT ${TODAY_SQL} AS today,
                       date_trunc('month', ${TODAY_SQL})::date AS month_start,
                       make_date(EXTRACT(YEAR FROM ${TODAY_SQL})::int
                                 - CASE WHEN EXTRACT(MONTH FROM ${TODAY_SQL}) < 4 THEN 1 ELSE 0 END, 4, 1) AS year_start)
     SELECT
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income'), 0)::float8 AS income_all,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense'), 0)::float8 AS expense_all,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income' AND t.txn_date = d.today), 0)::float8 AS income_today,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense' AND t.txn_date = d.today), 0)::float8 AS expense_today,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income' AND t.txn_date >= d.month_start), 0)::float8 AS income_month,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense' AND t.txn_date >= d.month_start), 0)::float8 AS expense_month,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income' AND t.txn_date >= d.year_start), 0)::float8 AS income_year,
       COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense' AND t.txn_date >= d.year_start), 0)::float8 AS expense_year,
       COALESCE(SUM(CASE WHEN ${MODE_TYPE_SQL} = 'Cash' THEN CASE WHEN t.flow = 'income' THEN t.amount ELSE -t.amount END END), 0)::float8 AS cash_balance,
       COALESCE(SUM(CASE WHEN ${MODE_TYPE_SQL} = 'Bank' THEN CASE WHEN t.flow = 'income' THEN t.amount ELSE -t.amount END END), 0)::float8 AS bank_balance
       FROM t CROSS JOIN d`
  );
  const s = r.rows[0];

  const [receivable, payable] = await Promise.all([receivableRows(), payableRows()]);
  const sum = (rows, source) =>
    money(rows.filter((x) => !source || x.source === source).reduce((a, x) => a + Number(x.due || 0), 0));

  return {
    ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, money(v)])),
    balance: money(s.income_all - s.expense_all),
    receivable_total: sum(receivable),
    receivable_fee: sum(receivable, 'Fee'),
    receivable_transport: sum(receivable, 'Transport'),
    receivable_hostel: sum(receivable, 'Hostel'),
    payable_total: sum(payable),
    payable_store: sum(payable, 'Store'),
    payable_salary: sum(payable, 'Salary'),
  };
}
