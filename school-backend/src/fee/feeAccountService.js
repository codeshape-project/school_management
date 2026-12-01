import { query } from '../config/db.js';
import { createRecord } from '../features/recordService.js';

/* =========================================================
   FEE ACCOUNT
   student  +  fee format (session + class)  +  receipts  =  ledger / dues

   - the fee format says what a class has to pay (months + extra fees)
   - every new receipt stores the fee lines it cleared (form_data.items)
   - due of a line = format amount - everything cleared on that line
   Old receipts (saved before this module) have no lines, so they are shown
   in the ledger but cannot be matched to a month; their total is deducted
   from the balance only.
========================================================= */

export const FEE_MONTHS = [
  'Admission', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December', 'January', 'February', 'March',
];
export const PAY_MODES = ['Cash', 'Cheque', 'Net Banking', 'UPI', 'Card', 'DD'];
const NEEDS_REFERENCE = ['Cheque', 'Net Banking', 'UPI'];

/* ---------------- helpers ---------------- */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const cents = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) : NaN;
};
const rupees = (c) => c / 100;
const normClass = (c) => String(c ?? '').trim().toLowerCase().replace(/^class\s*/, '');
const pad = (n) => String(n).padStart(2, '0');

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// YYYY-MM-DD or DD-MM-YYYY or DD/MM/YYYY  ->  YYYY-MM-DD (or '')
function toISO(value) {
  const s = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}
const toDMY = (iso) => (iso ? iso.split('-').reverse().join('-') : '');

// a month is "due" once its first day has come (Admission is always due)
function monthIsDue(session, month, asOnISO) {
  if (month === 'Admission') return true;
  const idx = FEE_MONTHS.indexOf(month); // 1..12
  const startYear = Number(String(session).slice(0, 4));
  if (idx < 1 || !startYear) return true;
  const cal = (3 + idx - 1) % 12;
  const year = startYear + (3 + idx - 1 >= 12 ? 1 : 0);
  return `${year}-${pad(cal + 1)}-01` <= asOnISO;
}

/* one save at a time per student, so the same fee can never be received twice */
const locks = new Map();
async function withLock(key, fn) {
  const previous = locks.get(key) || Promise.resolve();
  let release;
  const gate = new Promise((r) => { release = r; });
  const chain = previous.then(() => gate);
  locks.set(key, chain);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === chain) locks.delete(key);
  }
}

/* ---------------- students ---------------- */

function shapeStudent(row) {
  const d = row.form_data || {};
  return {
    id: Number(row.id),
    name: row.name || d.name || '',
    admissionNo: row.admission_no || d.admissionNo || d.admissionFormNo || '',
    computerId: d.computerId || '',
    fatherName: d.fatherName || '',
    className: row.class_name || d.className || '',
    section: row.section || d.section || '',
    rollNo: d.classRollNo || d.rollNo || '',
    category: d.category || '',
    phone: row.phone || '',
    siblings: d.siblings || '',
    status: row.status || 'active',
  };
}

async function loadStudent(id) {
  const r = await query(
    `SELECT id, record_no, session, class_name, section, name, phone, admission_no, status, form_data
       FROM students WHERE id = $1`,
    [id]
  );
  if (!r.rowCount) throw bad('Student not found.', 404);
  return shapeStudent(r.rows[0]);
}

/* type-ahead: name, computer id, admission no, father, phone */
export async function searchStudents({ q = '', className = '', section = '', status = 'active', limit = 10 } = {}) {
  const term = text(q, 80);
  const cls = /^all$/i.test(className) ? '' : normClass(className);
  const sec = /^all$/i.test(section) ? '' : text(section, 20);
  if (!term && !cls && !sec) return [];

  const max = Math.min(Math.max(Number(limit) || 10, 1), 200);
  const wanted = String(status || 'active').toLowerCase();

  const r = await query(
    `SELECT s.id, s.record_no, s.session, s.class_name, s.section, s.name, s.phone,
            s.admission_no, s.status, s.form_data
       FROM students s
      WHERE ($1 = ''
             OR s.name ILIKE '%' || $1 || '%'
             OR COALESCE(s.admission_no, '') ILIKE '%' || $1 || '%'
             OR COALESCE(s.form_data->>'computerId', '') ILIKE '%' || $1 || '%'
             OR COALESCE(s.form_data->>'fatherName', '') ILIKE '%' || $1 || '%'
             OR COALESCE(s.phone, '') ILIKE '%' || $1 || '%'
             OR s.record_no ILIKE '%' || $1 || '%')
        AND ($2 = '' OR regexp_replace(lower(COALESCE(s.class_name, '')), '^class[[:space:]]*', '') = $2)
        AND ($3 = '' OR lower(COALESCE(s.section, '')) = lower($3))
        AND ($4 = 'all' OR lower(COALESCE(s.status, 'active')) = $4)
      ORDER BY CASE WHEN lower(s.name) LIKE lower($1) || '%'
                      OR lower(COALESCE(s.form_data->>'computerId', '')) LIKE lower($1) || '%'
                      OR lower(COALESCE(s.admission_no, '')) LIKE lower($1) || '%'
                    THEN 0 ELSE 1 END,
               lower(s.name)
      LIMIT ${max}`,
    [term, cls, sec, wanted]
  );
  return r.rows.map(shapeStudent);
}

/* ---------------- fee format -> lines ---------------- */

async function findFormats(session) {
  const r = await query(
    `SELECT id, record_no, class_name, form_data
       FROM fee_formats
      WHERE session = $1 AND form_data->>'schemaVersion' = '2'`,
    [session]
  );
  return new Map(r.rows.map((f) => [normClass(f.class_name), f]));
}

function formatLines(format) {
  const fd = format?.form_data || {};
  const lines = [];

  for (const m of fd.months || []) {
    lines.push({
      key: `m:${m.month}`, kind: 'month', month: m.month,
      label: m.month === 'Admission' ? 'Admission Fee' : `Monthly Fee - ${m.month}`,
      short: m.month, amountC: cents(m.amount),
    });
  }
  for (const e of fd.extraFees || []) {
    lines.push({
      key: `x:${e.month}:${e.title}`, kind: 'extra', month: e.month,
      label: `${e.title} - ${e.month}`, short: `${e.title} (${e.month})`, amountC: cents(e.amount),
    });
  }
  return lines.sort(
    (a, b) =>
      FEE_MONTHS.indexOf(a.month) - FEE_MONTHS.indexOf(b.month) ||
      (a.kind === b.kind ? 0 : a.kind === 'month' ? -1 : 1)
  );
}

/* lines of a format with what has been cleared on each: paidByKey = Map(key -> { clearedC, discountC }) */
function computeLines(format, paidByKey, session, asOnISO) {
  const lines = [];
  let expectedC = 0;
  let dueC = 0;
  let dueNowC = 0;
  const used = new Set();

  for (const l of formatLines(format)) {
    const p = paidByKey.get(l.key) || { clearedC: 0, discountC: 0 };
    used.add(l.key);
    const lineDueC = Math.max(l.amountC - p.clearedC, 0);
    const dueNow = lineDueC > 0 && monthIsDue(session, l.month, asOnISO);
    expectedC += l.amountC;
    dueC += lineDueC;
    if (dueNow) dueNowC += lineDueC;

    lines.push({
      key: l.key, kind: l.kind, month: l.month, label: l.label, short: l.short,
      amount: rupees(l.amountC), paid: rupees(Math.min(p.clearedC, l.amountC)),
      discount: rupees(p.discountC), due: rupees(lineDueC), dueNow,
      status: lineDueC === 0 ? 'Paid' : p.clearedC > 0 ? 'Partial' : 'Due',
    });
  }
  return { lines, used, expectedC, dueC, dueNowC };
}

/* ---------------- receipts of one student ---------------- */

function readItems(fd) {
  return (Array.isArray(fd?.items) ? fd.items : []).map((it) => ({
    key: String(it.key || ''), label: String(it.label || ''), month: it.month || '',
    amountC: cents(it.amount) || 0, discountC: cents(it.discount) || 0,
  }));
}

async function loadReceipts(student, session) {
  const fresh = await query(
    `SELECT id, record_no, event_date, created_at, payment_mode, form_data
       FROM fee_receipts
      WHERE form_data->>'studentId' = $1 AND session = $2
        AND COALESCE(status, 'active') <> 'cancelled'
      ORDER BY created_at, id`,
    [String(student.id), session]
  );

  const legacy = await query(
    `SELECT id, record_no, event_date, created_at, payment_mode, form_data
       FROM fee_receipts
      WHERE COALESCE(form_data->>'schemaVersion', '') <> '3'
        AND session = $1
        AND COALESCE(status, 'active') <> 'cancelled'
        AND ((NULLIF($2, '') IS NOT NULL AND admission_no = $2)
          OR (NULLIF($3, '') IS NOT NULL AND form_data->>'computerId' = $3))
      ORDER BY created_at, id`,
    [session, student.admissionNo, student.computerId]
  );
  return { fresh: fresh.rows, legacy: legacy.rows };
}

const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

function receiptRow(r, legacy) {
  const fd = r.form_data || {};
  const items = readItems(fd);
  const clearedC = items.reduce((s, i) => s + i.amountC, 0);
  const discountC = items.reduce((s, i) => s + i.discountC, 0);
  const paid = legacy ? num(fd.totalPaidAmt) : rupees(clearedC - discountC);
  return {
    id: Number(r.id),
    recNo: r.record_no,
    date: r.event_date ? String(r.event_date).slice(0, 10) : toISO(fd.recDate) || String(r.created_at).slice(0, 10),
    mode: r.payment_mode || fd.paymentMode || fd.mode || '',
    reference: fd.paymentRef || '',
    paymentDate: fd.paymentDate || '',
    bankName: fd.bankName || '',
    remarks: fd.remarks || '',
    payFor: legacy ? fd.payFor || fd.paidMonths || '' : items.map((i) => i.label).join('; '),
    items: items.map((i) => ({ key: i.key, label: i.label, month: i.month, amount: rupees(i.amountC), discount: rupees(i.discountC) })),
    cleared: legacy ? num(fd.totalPaidAmt) + num(fd.cashDiscount) : rupees(clearedC),
    discount: legacy ? num(fd.cashDiscount) : rupees(discountC),
    paid,
    legacy,
    depositIn: fd.depositIn || '',
    balanceAmt: fd.balanceAmt || '',
    paidMonths: fd.paidMonths || '',
    // student details as printed on that receipt (for an exact reprint)
    student: {
      name: fd.name || '', admissionNo: fd.admissionNo || '', computerId: fd.computerId || '',
      fatherName: fd.fatherName || '', className: fd.className || '', section: fd.section || '',
      rollNo: fd.rollNo || '', category: fd.category || '', session: fd.session || '',
    },
  };
}

/* ---------------- one student's account ---------------- */

export async function getAccount({ studentId, session, className, asOn } = {}) {
  const id = Number(studentId);
  if (!id) throw bad('Select a student.');
  const ses = text(session, 50);
  if (!ses) throw bad('Select a session.');

  const student = await loadStudent(id);
  const cls = text(className, 100) || student.className;
  const asOnISO = toISO(asOn) || todayISO();

  const formats = await findFormats(ses);
  const format = formats.get(normClass(cls)) || null;
  const { fresh, legacy } = await loadReceipts(student, ses);

  const paidByKey = new Map();
  for (const r of fresh) {
    for (const it of readItems(r.form_data)) {
      const cur = paidByKey.get(it.key) || { clearedC: 0, discountC: 0, label: it.label, month: it.month };
      cur.clearedC += it.amountC;
      cur.discountC += it.discountC;
      paidByKey.set(it.key, cur);
    }
  }

  const calc = computeLines(format, paidByKey, ses, asOnISO);

  // fees received that are not part of the fee format (extra amounts typed by the cashier)
  const others = [...paidByKey.entries()]
    .filter(([key]) => !calc.used.has(key))
    .map(([key, p]) => ({ key, label: p.label, paid: rupees(p.clearedC), discount: rupees(p.discountC) }));

  const receipts = fresh.map((r) => receiptRow(r, false));
  const legacyReceipts = legacy.map((r) => receiptRow(r, true));
  const legacyPaid = legacyReceipts.reduce((s, r) => s + r.cleared, 0);

  const allClearedC = [...paidByKey.values()].reduce((s, p) => s + p.clearedC, 0);
  const allDiscountC = [...paidByKey.values()].reduce((s, p) => s + p.discountC, 0);
  const legacyC = Math.round(legacyPaid * 100);

  return {
    student,
    session: ses,
    className: cls,
    asOn: asOnISO,
    hasFormat: Boolean(format),
    lines: calc.lines,
    others,
    receipts,
    legacyReceipts,
    totals: {
      expected: rupees(calc.expectedC),
      cleared: rupees(allClearedC),
      discount: rupees(allDiscountC),
      paid: rupees(allClearedC - allDiscountC),
      legacyPaid,
      due: rupees(calc.dueC),
      dueNow: rupees(calc.dueNowC),
      balance: rupees(Math.max(calc.dueC - legacyC, 0)),
      balanceNow: rupees(Math.max(calc.dueNowC - legacyC, 0)),
    },
  };
}

/* ---------------- save a receipt ---------------- */

function allocateDiscount(items, discountC) {
  const totalC = items.reduce((s, i) => s + i.amountC, 0);
  items.forEach((i) => { i.discountC = totalC ? Math.floor((discountC * i.amountC) / totalC) : 0; });
  let left = discountC - items.reduce((s, i) => s + i.discountC, 0);
  for (let n = 0; left > 0 && n < 10000; n += 1) {
    const i = items[n % items.length];
    if (i.discountC < i.amountC) {
      i.discountC += 1;
      left -= 1;
    }
  }
}

export async function saveReceipt(input = {}, userId) {
  const studentId = Number(input.studentId);
  if (!studentId) throw bad('Search and select the student first.');

  return withLock(studentId, async () => {
    const account = await getAccount({
      studentId, session: input.session, className: input.className, asOn: toISO(input.recDate),
    });
    const student = account.student;
    const lineMap = new Map(account.lines.map((l) => [l.key, l]));

    const incoming = Array.isArray(input.lines) ? input.lines : [];
    if (!incoming.length) throw bad('Select at least one fee to receive.');

    const seen = new Set();
    const items = [];
    for (const raw of incoming) {
      const amountC = cents(raw.amount);
      if (!Number.isFinite(amountC) || amountC <= 0) {
        throw bad(`Enter a valid amount for "${text(raw.label, 60) || 'a fee line'}".`);
      }

      if (String(raw.key || '').startsWith('o:')) {
        const label = text(raw.label, 120);
        if (!label) throw bad('Enter what the extra amount is for.');
        const key = `o:${label.toLowerCase()}`;
        if (seen.has(key)) throw bad(`"${label}" is added twice.`);
        seen.add(key);
        items.push({ key, label, month: '', kind: 'other', amountC, discountC: 0 });
        continue;
      }

      const key = text(raw.key, 200);
      const line = lineMap.get(key);
      if (!line) throw bad('A selected fee is not part of this class fee format.');
      if (seen.has(key)) throw bad(`${line.label} is added twice.`);
      seen.add(key);
      if (amountC > Math.round(line.due * 100)) {
        throw bad(`${line.label}: amount is more than the due of ${line.due.toFixed(2)}.`);
      }
      items.push({ key, label: line.label, month: line.month, kind: line.kind, amountC, discountC: 0 });
    }

    const totalC = items.reduce((s, i) => s + i.amountC, 0);
    const discountC = input.cashDiscount === '' || input.cashDiscount == null ? 0 : cents(input.cashDiscount);
    if (!Number.isFinite(discountC) || discountC < 0) throw bad('Enter a valid cash discount.');
    if (discountC > totalC) throw bad('Cash discount cannot be more than the total dues amount.');
    allocateDiscount(items, discountC);
    const paidC = totalC - discountC;

    const mode = text(input.mode, 40);
    if (!PAY_MODES.includes(mode)) throw bad('Select the payment mode.');
    const reference = text(input.paymentRef, 120);
    if (NEEDS_REFERENCE.includes(mode) && !reference) {
      throw bad(mode === 'Cheque' ? 'Enter the cheque number.' : 'Enter the transaction ID.');
    }

    const formatClearedC = items.filter((i) => i.kind !== 'other').reduce((s, i) => s + i.amountC, 0);
    const balanceAfterC = Math.max(Math.round(account.totals.balance * 100) - formatClearedC, 0);

    const cls = text(input.className, 100) || normClass(student.className) || student.className;
    const months = [...new Set(items.filter((i) => i.month).map((i) => i.month))];

    const data = {
      schemaVersion: '3',
      studentId: String(studentId),
      recDate: toDMY(toISO(input.recDate)) || toDMY(todayISO()),
      session: account.session,
      computerId: student.computerId,
      admissionNo: student.admissionNo,
      name: student.name,
      fatherName: student.fatherName,
      className: cls,
      section: text(input.section, 20) || student.section,
      rollNo: text(input.rollNo, 40) || student.rollNo,
      category: text(input.category, 40) || student.category,
      siblings: text(input.siblings, 200),
      paidMonths: months.join(', '),
      payFor: items.map((i) => i.label).join('; '),
      totalDuesAmt: String(rupees(totalC)),
      cashDiscount: String(rupees(discountC)),
      totalPaidAmt: String(rupees(paidC)),
      balanceAmt: String(rupees(balanceAfterC)),
      depositIn: text(input.depositIn, 40),
      mode,
      paymentMode: mode,
      paymentRef: reference,
      paymentDate: toDMY(toISO(input.paymentDate)),
      bankName: text(input.bankName, 120),
      remarks: text(input.remarks, 500),
      rememberRemarks: text(input.rememberRemarks, 500),
      collectionType: 'Combined',
      sendSms: Boolean(input.sendSms),
      items: items.map((i) => ({
        key: i.key, label: i.label, month: i.month, kind: i.kind,
        amount: rupees(i.amountC), discount: rupees(i.discountC),
      })),
    };

    let row = null;
    for (let attempt = 0; attempt < 5 && !row; attempt += 1) {
      try {
        row = await createRecord('receipt', data, { userId });
      } catch (err) {
        if (err.code !== '23505' || attempt === 4) throw err; // random receipt number clashed: try again
      }
    }

    return {
      receipt: { id: Number(row.id), recNo: row.record_no, data },
      account: await getAccount({ studentId, session: account.session, className: cls, asOn: toISO(input.recDate) }),
    };
  });
}

/* ---------------- dues of many students ---------------- */

export async function listDues({ session, className = '', section = '', q = '', asOn, onlyDue = 'true', limit = 500 } = {}) {
  const ses = text(session, 50);
  if (!ses) throw bad('Select a session.');
  const asOnISO = toISO(asOn) || todayISO();
  const onlyDueRows = String(onlyDue) !== 'false';

  const cls = /^all$/i.test(className) ? '' : normClass(className);
  const sec = /^all$/i.test(section) ? '' : text(section, 20);
  const term = text(q, 80);
  const max = Math.min(Math.max(Number(limit) || 500, 1), 1000);

  const sr = await query(
    `SELECT s.id, s.record_no, s.class_name, s.section, s.name, s.phone, s.admission_no, s.status, s.form_data
       FROM students s
      WHERE lower(COALESCE(s.status, 'active')) = 'active'
        AND ($1 = '' OR regexp_replace(lower(COALESCE(s.class_name, '')), '^class[[:space:]]*', '') = $1)
        AND ($2 = '' OR lower(COALESCE(s.section, '')) = lower($2))
        AND ($3 = '' OR s.name ILIKE '%' || $3 || '%'
                     OR COALESCE(s.admission_no, '') ILIKE '%' || $3 || '%'
                     OR COALESCE(s.form_data->>'computerId', '') ILIKE '%' || $3 || '%'
                     OR COALESCE(s.form_data->>'fatherName', '') ILIKE '%' || $3 || '%')
      ORDER BY s.class_name, s.section, lower(s.name)
      LIMIT ${max}`,
    [cls, sec, term]
  );
  const students = sr.rows.map(shapeStudent);
  if (!students.length) return [];

  const formats = await findFormats(ses);
  const ids = students.map((s) => String(s.id));

  // cleared amount per student and fee line
  const pr = await query(
    `SELECT r.form_data->>'studentId' AS sid, it->>'key' AS k,
            SUM((it->>'amount')::numeric) AS cleared
       FROM fee_receipts r,
            jsonb_array_elements(
              CASE WHEN jsonb_typeof(r.form_data->'items') = 'array'
                   THEN r.form_data->'items' ELSE '[]'::jsonb END) AS it
      WHERE r.session = $1
        AND r.form_data->>'schemaVersion' = '3'
        AND COALESCE(r.status, 'active') <> 'cancelled'
        AND r.form_data->>'studentId' = ANY($2::text[])
      GROUP BY 1, 2`,
    [ses, ids]
  );
  const paid = new Map();
  for (const row of pr.rows) {
    if (!paid.has(row.sid)) paid.set(row.sid, new Map());
    paid.get(row.sid).set(row.k, { clearedC: Math.round(Number(row.cleared) * 100), discountC: 0 });
  }

  // old-format receipts: only their total is known
  const lr = await query(
    `SELECT admission_no AS adm, form_data->>'computerId' AS cid,
            SUM(CASE WHEN (form_data->>'totalPaidAmt') ~ '^[0-9]+([.][0-9]+)?$'
                     THEN (form_data->>'totalPaidAmt')::numeric ELSE 0 END
              + CASE WHEN (form_data->>'cashDiscount') ~ '^[0-9]+([.][0-9]+)?$'
                     THEN (form_data->>'cashDiscount')::numeric ELSE 0 END) AS total
       FROM fee_receipts
      WHERE session = $1
        AND COALESCE(form_data->>'schemaVersion', '') <> '3'
        AND COALESCE(status, 'active') <> 'cancelled'
      GROUP BY 1, 2`,
    [ses]
  );
  const legacyByAdm = new Map();
  const legacyByCid = new Map();
  for (const row of lr.rows) {
    const t = Math.round(Number(row.total) * 100);
    if (row.adm) legacyByAdm.set(row.adm, (legacyByAdm.get(row.adm) || 0) + t);
    if (row.cid) legacyByCid.set(row.cid, (legacyByCid.get(row.cid) || 0) + t);
  }

  const out = [];
  for (const s of students) {
    const format = formats.get(normClass(s.className)) || null;
    const base = {
      studentId: s.id, name: s.name, admissionNo: s.admissionNo, computerId: s.computerId,
      fatherName: s.fatherName, className: s.className, section: s.section, phone: s.phone,
    };

    if (!format) {
      if (!onlyDueRows) out.push({ ...base, hasFormat: false, expected: 0, due: 0, dueNow: 0, balanceNow: 0, monthsDue: [] });
      continue;
    }

    const calc = computeLines(format, paid.get(String(s.id)) || new Map(), ses, asOnISO);
    const legacyC = Math.max(legacyByAdm.get(s.admissionNo) || 0, legacyByCid.get(s.computerId) || 0);
    const balanceC = Math.max(calc.dueC - legacyC, 0);
    const balanceNowC = Math.max(calc.dueNowC - legacyC, 0);

    if (onlyDueRows && balanceNowC <= 0) continue;
    out.push({
      ...base,
      hasFormat: true,
      expected: rupees(calc.expectedC),
      due: rupees(balanceC),
      dueNow: rupees(calc.dueNowC),
      balanceNow: rupees(balanceNowC),
      legacyPaid: rupees(legacyC),
      monthsDue: calc.lines.filter((l) => l.dueNow).map((l) => l.short),
    });
  }
  return out;
}
