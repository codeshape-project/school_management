import { query } from '../config/db.js';

/* =========================================================
   HEALTH REPORTS
   visits    - who took treatment / medicine (student + teacher)
   stock     - medicines available now (+ how many were issued)
   register  - every stock IN / OUT entry
========================================================= */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v) => String(v ?? '').trim();
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 5000;

const iso = (d) => d.toISOString().slice(0, 10);
const show = (isoDate) => (isoDate ? isoDate.split('-').reverse().join('-') : '');

/* ---------- period: all / today / week / month / custom ---------- */
export function resolvePeriod({ period, from, to } = {}) {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000); // India time
  const today = iso(now);
  const f = ISO_DATE.test(from || '') ? from : '';
  const t = ISO_DATE.test(to || '') ? to : '';
  const kind = period || (f || t ? 'custom' : 'all');

  if (kind === 'today') return { kind, label: 'Today', from: today, to: today };
  if (kind === 'week') {
    const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * 86400000);
    return { kind, label: 'This Week', from: iso(monday), to: today };
  }
  if (kind === 'month') return { kind, label: 'This Month', from: `${today.slice(0, 8)}01`, to: today };
  if (kind === 'custom') {
    if (f && t && f > t) throw bad("'From' date cannot be after 'To' date.");
    return { kind, label: 'Date Range', from: f, to: t };
  }
  return { kind: 'all', label: 'All Dates', from: '', to: '' };
}

/* ---------- column catalogs (def = shown by default) ---------- */

const VISIT_COLUMNS = [
  { key: 'visit_no', label: 'Visit No', sql: 'v.visit_no', def: true },
  { key: 'visit_date', label: 'Date', sql: "to_char(v.visit_date, 'DD-MM-YYYY')", def: true },
  { key: 'visit_time', label: 'Time', sql: 'v.visit_time' },
  { key: 'person_type', label: 'Type', sql: "CASE v.person_type WHEN 'staff' THEN 'Teacher / Staff' ELSE 'Student' END", def: true },
  { key: 'person_name', label: 'Name', sql: 'v.person_name', def: true },
  { key: 'class_name', label: 'Class / Department', sql: 'v.class_name', def: true },
  { key: 'section', label: 'Section / Designation', sql: 'v.section', def: true },
  { key: 'roll_no', label: 'Roll No', sql: 'v.roll_no' },
  { key: 'admission_no', label: 'Admission No / Staff ID', sql: 'v.admission_no' },
  { key: 'father_name', label: 'Father Name', sql: 'v.father_name' },
  { key: 'phone', label: 'Mobile', sql: 'v.phone' },
  { key: 'blood_group', label: 'Blood Group', sql: 'v.blood_group' },
  { key: 'problem', label: 'Problem', sql: 'v.problem', def: true },
  { key: 'temperature', label: 'Temperature', sql: 'v.temperature' },
  { key: 'diagnosis', label: 'Diagnosis', sql: 'v.diagnosis' },
  {
    key: 'medicines', label: 'Medicines Given', def: true,
    sql: `COALESCE((SELECT string_agg(i.medicine_name || ' x' || i.quantity
                     || CASE WHEN COALESCE(i.dosage, '') <> '' THEN ' (' || i.dosage || ')' ELSE '' END,
                     ', ' ORDER BY i.id)
                    FROM health_visit_items i WHERE i.visit_id = v.id), '')`,
  },
  {
    key: 'total_qty', label: 'Total Qty', num: true,
    sql: `COALESCE((SELECT SUM(i.quantity) FROM health_visit_items i WHERE i.visit_id = v.id), 0)`,
  },
  { key: 'advice', label: 'Advice', sql: 'v.advice' },
  { key: 'outcome', label: 'Outcome', sql: 'v.outcome', def: true },
  { key: 'attended_by', label: 'Attended By', sql: 'v.attended_by' },
  { key: 'remarks', label: 'Remarks', sql: 'v.remarks' },
  { key: 'status', label: 'Status', sql: 'INITCAP(v.status)' },
  { key: 'session', label: 'Session', sql: 'v.session' },
];

const STOCK_STATUS_SQL = `CASE WHEN m.quantity <= 0 THEN 'Out of Stock'
                               WHEN m.quantity <= m.reorder_level THEN 'Low Stock'
                               ELSE 'In Stock' END`;

// the "issued" column depends on the period filter, so it is built per request
const stockColumns = (issuedSql) => [
  { key: 'med_no', label: 'Medicine No', sql: 'm.med_no', def: true },
  { key: 'name', label: 'Medicine Name', sql: 'm.name', def: true },
  { key: 'category', label: 'Category', sql: 'm.category', def: true },
  { key: 'strength', label: 'Strength', sql: 'm.strength', def: true },
  { key: 'unit', label: 'Unit', sql: 'm.unit', def: true },
  { key: 'quantity', label: 'Available Qty', sql: 'm.quantity', num: true, def: true },
  { key: 'reorder_level', label: 'Reorder Level', sql: 'm.reorder_level', num: true },
  { key: 'stock_status', label: 'Stock Status', sql: STOCK_STATUS_SQL, def: true },
  { key: 'issued_qty', label: 'Issued Qty', sql: issuedSql, num: true, def: true },
  { key: 'batch_no', label: 'Batch No', sql: 'm.batch_no' },
  { key: 'expiry_date', label: 'Expiry Date', sql: "to_char(m.expiry_date, 'DD-MM-YYYY')", def: true },
  {
    key: 'expiry_status', label: 'Expiry Status',
    sql: `CASE WHEN m.expiry_date IS NULL THEN ''
                WHEN m.expiry_date < CURRENT_DATE THEN 'Expired'
                WHEN m.expiry_date <= CURRENT_DATE + 30 THEN 'Expiring Soon'
                ELSE 'OK' END`,
  },
  { key: 'manufacturer', label: 'Manufacturer', sql: 'm.manufacturer' },
  { key: 'supplier', label: 'Supplier', sql: 'm.supplier' },
  { key: 'price', label: 'Price', sql: 'm.price' },
  { key: 'status', label: 'Status', sql: 'INITCAP(m.status)' },
];

const REGISTER_COLUMNS = [
  { key: 'txn_date', label: 'Date', sql: "to_char(l.txn_date, 'DD-MM-YYYY')", def: true },
  { key: 'med_no', label: 'Medicine No', sql: 'm.med_no' },
  { key: 'name', label: 'Medicine Name', sql: 'm.name', def: true },
  { key: 'txn_type', label: 'Entry', sql: "CASE l.txn_type WHEN 'in' THEN 'Stock In' ELSE 'Stock Out' END", def: true },
  {
    key: 'reason', label: 'Reason', def: true,
    sql: `CASE l.reason WHEN 'purchase' THEN 'Purchase / Added'
                        WHEN 'issue' THEN 'Given to patient'
                        WHEN 'cancelled' THEN 'Visit cancelled'
                        WHEN 'expired' THEN 'Expired'
                        WHEN 'damaged' THEN 'Damaged'
                        ELSE 'Adjustment' END`,
  },
  { key: 'quantity', label: 'Quantity', sql: 'l.quantity', num: true, def: true },
  { key: 'balance_after', label: 'Balance', sql: 'l.balance_after', num: true, def: true },
  { key: 'person', label: 'Given To', sql: "COALESCE(v.person_name || CASE WHEN COALESCE(v.class_name,'') <> '' THEN ' (' || v.class_name || ')' ELSE '' END, '')", def: true },
  { key: 'batch_no', label: 'Batch No', sql: 'l.batch_no' },
  { key: 'expiry_date', label: 'Expiry Date', sql: "to_char(l.expiry_date, 'DD-MM-YYYY')" },
  { key: 'supplier', label: 'Supplier', sql: 'l.supplier' },
  { key: 'price', label: 'Price', sql: 'l.price' },
  { key: 'remarks', label: 'Remarks', sql: 'l.remarks' },
];

/* ---------- small query helper: p(value) -> "$n" ---------- */
function params() {
  const list = [];
  return { list, p: (value) => `$${list.push(value)}` };
}

const val = (v) => {
  const s = text(v);
  return s.toUpperCase() === 'ALL' ? '' : s;
};

const selectList = (cols) => cols.map((c) => `${c.sql} AS "${c.key}"`).join(', ');

/* =========================================================
   META  (columns + dropdown values for the filter bar)
========================================================= */

export async function getMeta(type) {
  const kind = reportKind(type);
  const columns =
    kind === 'visits' ? VISIT_COLUMNS : kind === 'stock' ? stockColumns('0') : REGISTER_COLUMNS;

  const safe = async (sql) => {
    try {
      return (await query(sql)).rows.map((r) => r.v);
    } catch {
      return [];
    }
  };

  const [sessions, classes, sections, medicines, categories, outcomes] = await Promise.all([
    safe(`SELECT DISTINCT session AS v FROM health_visits WHERE COALESCE(session,'') <> '' ORDER BY 1 DESC`),
    safe(`SELECT v FROM (
            SELECT DISTINCT class_name AS v FROM health_visits WHERE COALESCE(class_name,'') <> ''
            UNION SELECT name AS v FROM classes WHERE is_active = TRUE
          ) t ORDER BY v`),
    safe(`SELECT DISTINCT section AS v FROM health_visits WHERE COALESCE(section,'') <> '' ORDER BY 1`),
    safe(`SELECT name AS v FROM medicines ORDER BY LOWER(name)`),
    safe(`SELECT DISTINCT category AS v FROM medicines WHERE COALESCE(category,'') <> '' ORDER BY 1`),
    safe(`SELECT DISTINCT outcome AS v FROM health_visits WHERE COALESCE(outcome,'') <> '' ORDER BY 1`),
  ]);

  return {
    type: kind,
    columns: columns.map((c) => ({ key: c.key, label: c.label, default: Boolean(c.def) })),
    sessions, classes, sections, medicines, categories, outcomes,
  };
}

function reportKind(type) {
  const t = text(type) || 'visits';
  if (!['visits', 'stock', 'register'].includes(t)) throw bad('Unknown report type.');
  return t;
}

/* =========================================================
   BUILD A REPORT
========================================================= */

export async function buildReport(f = {}) {
  const kind = reportKind(f.type);
  const range = resolvePeriod({ period: f.period, from: f.from, to: f.to });
  const filterSummary = [`Period: ${range.kind === 'all' ? 'All Dates' : `${range.label} (${show(range.from) || 'start'} to ${show(range.to) || 'today'})`}`];
  const note = (label, value) => {
    if (val(value)) filterSummary.push(`${label}: ${val(value)}`);
  };

  const { list, p } = params();
  const where = [];

  let columns;
  let sql;
  let title;
  let summary = [];

  /* ---------------- health records ---------------- */
  if (kind === 'visits') {
    title = 'Health Records & Medicine Given';
    columns = VISIT_COLUMNS;

    if (range.from) where.push(`v.visit_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`v.visit_date <= ${p(range.to)}::date`);

    const personType = val(f.personType).toLowerCase();
    if (personType === 'student' || personType === 'staff') {
      where.push(`v.person_type = ${p(personType)}`);
      note('Type', personType === 'staff' ? 'Teacher / Staff' : 'Student');
    }
    if (val(f.session)) { where.push(`LOWER(v.session) = LOWER(${p(val(f.session))})`); note('Session', f.session); }
    if (val(f.className)) { where.push(`LOWER(v.class_name) = LOWER(${p(val(f.className))})`); note('Class / Dept', f.className); }
    if (val(f.section)) { where.push(`LOWER(v.section) = LOWER(${p(val(f.section))})`); note('Section / Designation', f.section); }
    if (val(f.outcome)) { where.push(`LOWER(v.outcome) = LOWER(${p(val(f.outcome))})`); note('Outcome', f.outcome); }

    // cancelled records are hidden unless asked for
    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'cancelled') {
      where.push(`v.status = ${p(status)}`);
      note('Status', status);
    }

    if (val(f.medicine)) {
      where.push(`EXISTS (SELECT 1 FROM health_visit_items i WHERE i.visit_id = v.id AND LOWER(i.medicine_name) = LOWER(${p(val(f.medicine))}))`);
      note('Medicine', f.medicine);
    }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(v.person_name ILIKE ${s} OR v.admission_no ILIKE ${s} OR v.roll_no ILIKE ${s}
                   OR v.phone ILIKE ${s} OR v.problem ILIKE ${s} OR v.visit_no ILIKE ${s} OR v.father_name ILIKE ${s})`);
      note('Search', f.search);
    }

    const classNo = `COALESCE(NULLIF(substring(v.class_name from '[0-9]{1,4}'), '')::int, 0)`;
    const order = {
      date_asc: 'v.visit_date ASC, v.id ASC',
      name: 'LOWER(v.person_name) ASC, v.visit_date DESC',
      class: `${classNo} ASC, v.class_name ASC, v.section ASC NULLS LAST, LOWER(v.person_name) ASC`,
    }[f.sort] || 'v.visit_date DESC, v.id DESC';

    sql = `SELECT ${selectList(columns)} FROM health_visits v
            ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
            ORDER BY ${order} LIMIT ${MAX_ROWS}`;
  }

  /* ---------------- medicine stock ---------------- */
  if (kind === 'stock') {
    title = 'Medicine Stock - Available Medicines';

    // "issued" counts only the medicines given to patients, inside the period
    const issuedFilters = [`l.medicine_id = m.id`, `l.txn_type = 'out'`, `l.reason = 'issue'`];
    if (range.from) issuedFilters.push(`l.txn_date >= ${p(range.from)}::date`);
    if (range.to) issuedFilters.push(`l.txn_date <= ${p(range.to)}::date`);
    columns = stockColumns(`COALESCE((SELECT SUM(l.quantity) FROM medicine_stock_log l WHERE ${issuedFilters.join(' AND ')}), 0)`);

    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'inactive') {
      where.push(`m.status = ${p(status)}`);
      note('Status', status);
    }
    if (val(f.category)) { where.push(`LOWER(m.category) = LOWER(${p(val(f.category))})`); note('Category', f.category); }

    const stock = val(f.stock).toLowerCase();
    if (stock === 'ok') where.push(`m.quantity > m.reorder_level`);
    if (stock === 'low') where.push(`m.quantity > 0 AND m.quantity <= m.reorder_level`);
    if (stock === 'out') where.push(`m.quantity <= 0`);
    if (stock === 'expiring') where.push(`m.expiry_date IS NOT NULL AND m.expiry_date >= CURRENT_DATE AND m.expiry_date <= CURRENT_DATE + 30`);
    if (stock === 'expired') where.push(`m.expiry_date IS NOT NULL AND m.expiry_date < CURRENT_DATE`);
    if (stock) note('Stock', { ok: 'In Stock', low: 'Low Stock', out: 'Out of Stock', expiring: 'Expiring in 30 days', expired: 'Expired' }[stock] || stock);

    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(m.name ILIKE ${s} OR m.med_no ILIKE ${s} OR m.category ILIKE ${s}
                   OR m.strength ILIKE ${s} OR m.manufacturer ILIKE ${s} OR m.batch_no ILIKE ${s})`);
      note('Search', f.search);
    }

    const order = {
      qty_asc: 'm.quantity ASC, LOWER(m.name) ASC',
      qty_desc: 'm.quantity DESC, LOWER(m.name) ASC',
      expiry: 'm.expiry_date ASC NULLS LAST, LOWER(m.name) ASC',
    }[f.sort] || 'LOWER(m.name) ASC';

    sql = `SELECT ${selectList(columns)} FROM medicines m
            ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
            ORDER BY ${order} LIMIT ${MAX_ROWS}`;
  }

  /* ---------------- stock in / out register ---------------- */
  if (kind === 'register') {
    title = 'Medicine Stock In / Out Register';
    columns = REGISTER_COLUMNS;

    if (range.from) where.push(`l.txn_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`l.txn_date <= ${p(range.to)}::date`);

    const txn = val(f.txnType).toLowerCase();
    if (txn === 'in' || txn === 'out') {
      where.push(`l.txn_type = ${p(txn)}`);
      note('Entry', txn === 'in' ? 'Stock In' : 'Stock Out');
    }
    if (val(f.medicine)) { where.push(`LOWER(m.name) = LOWER(${p(val(f.medicine))})`); note('Medicine', f.medicine); }
    if (val(f.category)) { where.push(`LOWER(m.category) = LOWER(${p(val(f.category))})`); note('Category', f.category); }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(m.name ILIKE ${s} OR m.med_no ILIKE ${s} OR l.batch_no ILIKE ${s}
                   OR l.supplier ILIKE ${s} OR l.remarks ILIKE ${s} OR v.person_name ILIKE ${s})`);
      note('Search', f.search);
    }

    const order = f.sort === 'date_asc' ? 'l.txn_date ASC, l.id ASC' : 'l.txn_date DESC, l.id DESC';

    sql = `SELECT ${selectList(columns)}
             FROM medicine_stock_log l
             JOIN medicines m ON m.id = l.medicine_id
             LEFT JOIN health_visits v ON v.id = l.visit_id
            ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
            ORDER BY ${order} LIMIT ${MAX_ROWS}`;
  }

  const result = await query(sql, list);

  const rows = result.rows.map((raw) => {
    const row = {};
    for (const c of columns) {
      const v = raw[c.key];
      row[c.key] = v === null || v === undefined ? '' : v;
    }
    return row;
  });

  const sum = (key) => rows.reduce((t, r) => t + (Number(r[key]) || 0), 0);

  if (kind === 'visits') {
    summary = [
      { label: 'Health Records', value: rows.length },
      { label: 'Students', value: rows.filter((r) => r.person_type === 'Student').length },
      { label: 'Teachers / Staff', value: rows.filter((r) => r.person_type !== 'Student').length },
      { label: 'Medicine Units Given', value: sum('total_qty') },
    ];
  } else if (kind === 'stock') {
    summary = [
      { label: 'Medicines', value: rows.length },
      { label: 'Units Available', value: sum('quantity') },
      { label: 'Low Stock', value: rows.filter((r) => r.stock_status === 'Low Stock').length },
      { label: 'Out Of Stock', value: rows.filter((r) => r.stock_status === 'Out of Stock').length },
      { label: 'Units Issued', value: sum('issued_qty') },
    ];
  } else {
    summary = [
      { label: 'Entries', value: rows.length },
      { label: 'Stock In (units)', value: rows.filter((r) => r.txn_type === 'Stock In').reduce((t, r) => t + Number(r.quantity || 0), 0) },
      { label: 'Stock Out (units)', value: rows.filter((r) => r.txn_type === 'Stock Out').reduce((t, r) => t + Number(r.quantity || 0), 0) },
    ];
  }

  return {
    type: kind,
    title,
    columns: columns.map((c) => ({ key: c.key, label: c.label, default: Boolean(c.def), num: Boolean(c.num) })),
    rows,
    total: rows.length,
    truncated: rows.length >= MAX_ROWS,
    summary,
    filterSummary,
    generatedAt: new Date().toISOString(),
  };
}

/* the columns the user ticked (in catalog order) */
export function pickColumns(report, keys) {
  const wanted = String(keys || '').split(',').map((k) => k.trim()).filter(Boolean);
  const chosen = wanted.length
    ? report.columns.filter((c) => wanted.includes(c.key))
    : report.columns.filter((c) => c.default);
  return chosen.length ? chosen : report.columns.filter((c) => c.default);
}
