import { query } from '../config/db.js';
import { resolvePeriod } from '../store/storeReports.js';
import { TXN_SQL, MODE_TYPE_SQL } from './accountSql.js';
import { receivableRows, payableRows } from './accountService.js';

/* =========================================================
   ACCOUNT REPORTS
   daybook     every income + expense in date order
   income      money that came in            (all modules + manual entries)
   expense     money that went out           (all modules + manual entries)
   ledger      day book with opening balance and running balance
   headwise    totals by head (Student Fee, Store Purchase, Salary ...)
   monthly     income / expense / net for each month
   receivable  money still to come in  (student fee, transport, hostel dues)
   payable     money still to go out   (supplier bills, pending salary)
========================================================= */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v) => String(v ?? '').trim();
const MAX_ROWS = 5000;
const KINDS = ['daybook', 'income', 'expense', 'ledger', 'headwise', 'monthly', 'receivable', 'payable'];
const money = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const show = (isoDate) => (isoDate ? String(isoDate).slice(0, 10).split('-').reverse().join('-') : '');
const val = (v) => {
  const s = text(v);
  return s.toUpperCase() === 'ALL' ? '' : s;
};

const SOURCE_LABEL = {
  Fee: 'Student Fee', Registration: 'Registration', Transport: 'Transport', Hostel: 'Hostel',
  Manual: 'Manual Entry', Store: 'Store', Salary: 'Salary', Maintenance: 'Vehicle Maintenance',
};
const INCOME_SOURCES = ['Fee', 'Registration', 'Transport', 'Hostel', 'Manual'];
const EXPENSE_SOURCES = ['Store', 'Salary', 'Maintenance', 'Manual'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const C = (key, label, def = false, extra = {}) => ({ key, label, def, ...extra });
const M = (key, label, def = false) => C(key, label, def, { num: true, money: true });
const N = (key, label, def = false) => C(key, label, def, { num: true });

/* ---------- column lists ---------- */
const COMMON_AFTER = [
  C('adm_no', 'Adm No / Staff ID'),
  C('class_name', 'Class / Dept / Vehicle'),
  C('details', 'Details', true),
  C('mode', 'Payment Mode', true),
  C('ref_no', 'Reference No'),
  C('handled_by', 'Received / Paid By'),
  C('session', 'Session'),
  C('remarks', 'Remarks'),
];

const COLUMNS = {
  daybook: [
    C('txn_date', 'Date', true),
    C('voucher_no', 'Voucher / Receipt No', true),
    C('flow_label', 'Type', true),
    C('source_label', 'Module', true),
    C('head', 'Head', true),
    C('party', 'Party (Received From / Paid To)', true),
    ...COMMON_AFTER,
    M('income', 'Income (In)', true),
    M('expense', 'Expense (Out)', true),
  ],
  income: [
    C('txn_date', 'Date', true),
    C('voucher_no', 'Receipt / Voucher No', true),
    C('source_label', 'Module', true),
    C('head', 'Income Head', true),
    C('party', 'Received From', true),
    ...COMMON_AFTER,
    M('amount', 'Amount', true),
  ],
  expense: [
    C('txn_date', 'Date', true),
    C('voucher_no', 'Voucher / Bill No', true),
    C('source_label', 'Module', true),
    C('head', 'Expense Head', true),
    C('party', 'Paid To', true),
    ...COMMON_AFTER,
    M('amount', 'Amount', true),
  ],
  ledger: [
    C('txn_date', 'Date', true),
    C('voucher_no', 'Voucher / Receipt No', true),
    C('source_label', 'Module', true),
    C('head', 'Head', true),
    C('party', 'Particulars (Party)', true),
    C('details', 'Details', true),
    C('mode', 'Payment Mode', true),
    C('ref_no', 'Reference No'),
    C('handled_by', 'Received / Paid By'),
    C('session', 'Session'),
    M('income', 'Income (In)', true),
    M('expense', 'Expense (Out)', true),
    M('balance', 'Balance', true),
  ],
  headwise: [
    C('flow_label', 'Type', true),
    C('source_label', 'Module', true),
    C('head', 'Head', true),
    N('entries', 'Entries', true),
    M('amount', 'Amount', true),
    C('share', '% Of Type Total', true, { num: true }),
  ],
  monthly: [
    C('month_label', 'Month', true),
    N('entries', 'Entries', true),
    M('income', 'Income (In)', true),
    M('expense', 'Expense (Out)', true),
    M('net', 'Net (Income - Expense)', true),
    M('balance', 'Running Balance', true),
  ],
  receivable: [
    C('source_label', 'Module', true),
    C('head', 'Due Type', true),
    C('party', 'Student / Party', true),
    C('adm_no', 'Adm No', true),
    C('class_name', 'Class', true),
    C('voucher_no', 'Reference', true),
    C('details', 'Details', true),
    C('session', 'Session'),
    M('charged', 'Total Charged'),
    M('paid', 'Paid', true),
    M('due', 'Balance Due', true),
  ],
  payable: [
    C('source_label', 'Module', true),
    C('head', 'Due Type', true),
    C('party', 'Supplier / Staff', true),
    C('adm_no', 'Staff ID'),
    C('class_name', 'Dept / Designation'),
    C('voucher_no', 'Bill / Record No', true),
    C('details', 'Details', true),
    C('date', 'Bill Date', true),
    C('session', 'Session'),
    M('charged', 'Total Amount', true),
    M('paid', 'Paid', true),
    M('due', 'Balance To Pay', true),
  ],
};

const TITLES = {
  daybook: 'Day Book - All Income And Expense',
  income: 'Income Report',
  expense: 'Expense Report',
  ledger: 'Account Ledger',
  headwise: 'Head Wise Income And Expense Summary',
  monthly: 'Month Wise Income And Expense Summary',
  receivable: 'Dues Receivable - Money To Come In',
  payable: 'Dues Payable - Money To Go Out',
};

const publicColumns = (cols) =>
  cols.map((c) => ({ key: c.key, label: c.label, default: Boolean(c.def), num: Boolean(c.num), money: Boolean(c.money) }));

function reportKind(type) {
  const t = text(type) || 'daybook';
  if (!KINDS.includes(t)) throw bad('Unknown report type.');
  return t;
}

/* =========================================================
   META  (columns + drop-down values for the filter bar)
========================================================= */

export async function getMeta(type) {
  const kind = reportKind(type);
  const safe = async (sql, params = []) => {
    try {
      return (await query(sql, params)).rows.map((r) => r.v);
    } catch {
      return [];
    }
  };
  const flow = kind === 'income' ? 'income' : kind === 'expense' ? 'expense' : '';

  const [sessions, heads, modes] = await Promise.all([
    safe(`SELECT DISTINCT t.session AS v FROM (${TXN_SQL}) t WHERE COALESCE(t.session,'') <> '' ORDER BY 1 DESC`),
    safe(`SELECT DISTINCT t.head AS v FROM (${TXN_SQL}) t WHERE ($1 = '' OR t.flow = $1) ORDER BY 1`, [flow]),
    safe(`SELECT DISTINCT t.mode AS v FROM (${TXN_SQL}) t ORDER BY 1`),
  ]);

  let sources = [];
  if (kind === 'income') sources = INCOME_SOURCES;
  else if (kind === 'expense') sources = EXPENSE_SOURCES;
  else if (kind === 'receivable') sources = ['Fee', 'Transport', 'Hostel'];
  else if (kind === 'payable') sources = ['Store', 'Salary'];
  else sources = [...new Set([...INCOME_SOURCES, ...EXPENSE_SOURCES])];

  return {
    type: kind,
    columns: publicColumns(COLUMNS[kind]),
    sessions,
    heads,
    modes,
    sources: sources.map((s) => ({ value: s, label: SOURCE_LABEL[s] || s })),
  };
}

/* =========================================================
   FILTERS on the combined transaction list (alias t)
========================================================= */

function txnWhere(f, range, { withDate = true, flow = '', notes = null, list }) {
  const p = (value) => `$${list.push(value)}`;
  const where = [];
  const note = (label, value) => notes && value && notes.push(`${label}: ${value}`);

  if (flow) where.push(`t.flow = ${p(flow)}`);
  else if (['income', 'expense'].includes(val(f.flow).toLowerCase())) {
    where.push(`t.flow = ${p(val(f.flow).toLowerCase())}`);
    note('Type', val(f.flow).toLowerCase() === 'income' ? 'Income only' : 'Expense only');
  }

  if (withDate) {
    if (range.from) where.push(`t.txn_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`t.txn_date <= ${p(range.to)}::date`);
  }
  if (val(f.session)) { where.push(`t.session = ${p(val(f.session))}`); note('Session', val(f.session)); }
  if (val(f.source)) { where.push(`t.source = ${p(val(f.source))}`); note('Module', SOURCE_LABEL[val(f.source)] || val(f.source)); }
  if (val(f.head)) { where.push(`LOWER(t.head) = LOWER(${p(val(f.head))})`); note('Head', val(f.head)); }
  if (val(f.paymentMode)) { where.push(`LOWER(t.mode) = LOWER(${p(val(f.paymentMode))})`); note('Payment Mode', val(f.paymentMode)); }
  if (['cash', 'bank'].includes(val(f.modeType).toLowerCase())) {
    where.push(`${MODE_TYPE_SQL} = ${p(val(f.modeType).toLowerCase() === 'cash' ? 'Cash' : 'Bank')}`);
    note('Account', val(f.modeType).toLowerCase() === 'cash' ? 'Cash' : 'Bank / Online');
  }
  if (val(f.search)) {
    const s = p(`%${val(f.search)}%`);
    where.push(`(t.party ILIKE ${s} OR t.voucher_no ILIKE ${s} OR t.head ILIKE ${s} OR t.details ILIKE ${s}
                 OR t.ref_no ILIKE ${s} OR t.handled_by ILIKE ${s} OR t.adm_no ILIKE ${s}
                 OR t.class_name ILIKE ${s} OR t.remarks ILIKE ${s})`);
    note('Search', val(f.search));
  }
  return where;
}

const shapeTxn = (x) => {
  const income = x.flow === 'income';
  return {
    txn_date: show(x.txn_date),
    voucher_no: x.voucher_no,
    flow_label: income ? 'Income' : 'Expense',
    source_label: SOURCE_LABEL[x.source] || x.source,
    head: x.head,
    party: x.party,
    adm_no: x.adm_no,
    class_name: x.class_name,
    details: x.details,
    mode: x.mode,
    ref_no: x.ref_no,
    handled_by: x.handled_by,
    session: x.session,
    remarks: x.remarks,
    amount: money(x.amount),
    income: income ? money(x.amount) : '',
    expense: income ? '' : money(x.amount),
    entry_id: x.entry_id || '', // only manual entries can be cancelled
  };
};

const withBold = (row) => ({ ...row, _bold: true });

/* =========================================================
   BUILD A REPORT
========================================================= */

export async function buildReport(f = {}) {
  const kind = reportKind(f.type);
  const columns = COLUMNS[kind];
  const title = TITLES[kind];
  const isDues = kind === 'receivable' || kind === 'payable';

  const range = resolvePeriod({ period: f.period, from: f.from, to: f.to });
  const filterSummary = [];
  if (isDues) filterSummary.push('Dues: pending up to now');
  else filterSummary.push(`Period: ${range.kind === 'all' ? 'All Dates' : `${range.label} (${show(range.from) || 'start'} to ${show(range.to) || 'today'})`}`);

  let rows = [];
  let summary = [];
  let truncated = false;

  /* ---------------- dues ---------------- */
  if (isDues) {
    const src = val(f.source);
    if (src) filterSummary.push(`Module: ${SOURCE_LABEL[src] || src}`);
    if (val(f.search)) filterSummary.push(`Search: ${val(f.search)}`);
    if (val(f.session)) filterSummary.push(`Session: ${val(f.session)}`);

    let data = kind === 'receivable' ? await receivableRows({ q: val(f.search), source: src }) : await payableRows({ q: val(f.search), source: src });
    if (val(f.session)) data = data.filter((x) => x.session === val(f.session));

    const sorters = {
      name: (a, b) => String(a.party).localeCompare(String(b.party)),
      due_asc: (a, b) => a.due - b.due,
    };
    data.sort(sorters[f.sort] || ((a, b) => b.due - a.due));

    rows = data.map((x) => ({
      source_label: SOURCE_LABEL[x.source] || x.source, head: x.head, party: x.party, adm_no: x.adm_no,
      class_name: x.class_name, voucher_no: x.voucher_no, details: x.details, date: show(x.date),
      session: x.session, charged: x.charged === '' ? '' : money(x.charged), paid: money(x.paid), due: money(x.due),
    }));
    const due = money(data.reduce((a, x) => a + x.due, 0));
    const paid = money(data.reduce((a, x) => a + x.paid, 0));
    const by = (s) => money(data.filter((x) => x.source === s).reduce((a, x) => a + x.due, 0));

    if (kind === 'receivable') {
      summary = [
        { label: 'Students / Parties', value: rows.length },
        { label: 'Total Due', value: due, money: true },
        { label: 'Student Fee Due', value: by('Fee'), money: true },
        { label: 'Transport Due', value: by('Transport'), money: true },
        { label: 'Hostel Due', value: by('Hostel'), money: true },
      ];
    } else {
      summary = [
        { label: 'Bills / Staff', value: rows.length },
        { label: 'Total To Pay', value: due, money: true },
        { label: 'Supplier Bills Due', value: by('Store'), money: true },
        { label: 'Salary Pending', value: by('Salary'), money: true },
      ];
    }
    if (rows.length) rows.push(withBold({ party: 'TOTAL', paid, due }));
    return pack();
  }

  /* ---------------- everything else reads the combined transaction list ---------------- */
  const flow = kind === 'income' ? 'income' : kind === 'expense' ? 'expense' : '';

  const list = [];
  const where = txnWhere(f, range, { flow, notes: filterSummary, list });
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  // totals are counted in the database, so they stay right even if the list is cut at MAX_ROWS
  const tot = (
    await query(
      `SELECT COUNT(*)::int AS n,
              COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income'), 0)::float8 AS income,
              COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense'), 0)::float8 AS expense,
              COALESCE(SUM(t.amount) FILTER (WHERE ${MODE_TYPE_SQL} = 'Cash'), 0)::float8 AS cash,
              COALESCE(SUM(t.amount) FILTER (WHERE ${MODE_TYPE_SQL} = 'Bank'), 0)::float8 AS bank
         FROM (${TXN_SQL}) t ${whereSql}`,
      list
    )
  ).rows[0];
  const income = money(tot.income);
  const expense = money(tot.expense);

  if (kind === 'headwise') {
    const r = await query(
      `SELECT t.flow, t.source, t.head, COUNT(*)::int AS entries, SUM(t.amount)::float8 AS amount
         FROM (${TXN_SQL}) t ${whereSql}
        GROUP BY t.flow, t.source, t.head
        ORDER BY t.flow DESC, SUM(t.amount) DESC, t.head`,
      list
    );
    const totalOf = { income, expense };
    rows = r.rows.map((x) => ({
      flow_label: x.flow === 'income' ? 'Income' : 'Expense',
      source_label: SOURCE_LABEL[x.source] || x.source,
      head: x.head,
      entries: x.entries,
      amount: money(x.amount),
      share: totalOf[x.flow] ? Math.round((x.amount / totalOf[x.flow]) * 1000) / 10 : 0,
    }));
    if (rows.length) {
      rows.push(withBold({ flow_label: 'TOTAL INCOME', amount: income }));
      rows.push(withBold({ flow_label: 'TOTAL EXPENSE', amount: expense }));
      rows.push(withBold({ flow_label: 'NET BALANCE', amount: money(income - expense) }));
    }
  } else if (kind === 'monthly') {
    const r = await query(
      `SELECT to_char(t.txn_date, 'YYYY-MM') AS ym, COUNT(*)::int AS entries,
              COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'income'), 0)::float8 AS income,
              COALESCE(SUM(t.amount) FILTER (WHERE t.flow = 'expense'), 0)::float8 AS expense
         FROM (${TXN_SQL}) t ${whereSql}
        GROUP BY 1 ORDER BY 1`,
      list
    );
    let running = 0;
    rows = r.rows.map((x) => {
      const net = money(x.income - x.expense);
      running = money(running + net);
      const [y, m] = x.ym.split('-');
      return {
        month_label: `${MONTH_NAMES[Number(m) - 1]} ${y}`, entries: x.entries,
        income: money(x.income), expense: money(x.expense), net, balance: running,
      };
    });
    if (rows.length) rows.push(withBold({ month_label: 'TOTAL', entries: tot.n, income, expense, net: money(income - expense) }));
  } else {
    const order =
      kind === 'ledger'
        ? 't.txn_date ASC, t.created_at ASC, t.voucher_no ASC'
        : {
            date_asc: 't.txn_date ASC, t.created_at ASC',
            amount_desc: 't.amount DESC, t.created_at DESC',
            head: 'LOWER(t.head) ASC, t.txn_date DESC',
            party: 'LOWER(t.party) ASC, t.txn_date DESC',
          }[f.sort] || 't.txn_date DESC, t.created_at DESC';

    const r = await query(
      `SELECT t.txn_date, t.voucher_no, t.flow, t.source, t.head, t.party, t.adm_no, t.class_name, t.details,
              t.mode, t.ref_no, t.amount::float8 AS amount, t.session, t.remarks, t.handled_by, t.entry_id
         FROM (${TXN_SQL}) t ${whereSql}
        ORDER BY ${order} LIMIT ${MAX_ROWS}`,
      list
    );
    truncated = r.rows.length >= MAX_ROWS;
    rows = r.rows.map(shapeTxn);

    if (kind === 'ledger') {
      // opening balance = everything before the "From" date (same head / module / account filters)
      let opening = 0;
      if (range.from) {
        const ol = [];
        const ow = txnWhere({ ...f, search: '' }, range, { withDate: false, flow: '', notes: null, list: ol });
        ow.push(`t.txn_date < $${ol.push(range.from)}::date`);
        const o = (
          await query(
            `SELECT COALESCE(SUM(CASE WHEN t.flow = 'income' THEN t.amount ELSE -t.amount END), 0)::float8 AS b
               FROM (${TXN_SQL}) t WHERE ${ow.join(' AND ')}`,
            ol
          )
        ).rows[0];
        opening = money(o.b);
      }
      let running = opening;
      rows = rows.map((x) => {
        running = money(running + (Number(x.income) || 0) - (Number(x.expense) || 0));
        return { ...x, balance: running };
      });
      rows.unshift(withBold({ party: 'OPENING BALANCE', balance: opening }));
      rows.push(withBold({ party: 'TOTAL / CLOSING BALANCE', income, expense, balance: money(opening + income - expense) }));
      summary = [
        { label: 'Opening Balance', value: opening, money: true },
        { label: 'Total Income', value: income, money: true },
        { label: 'Total Expense', value: expense, money: true },
        { label: 'Closing Balance', value: money(opening + income - expense), money: true },
      ];
    } else if (rows.length && !truncated) {
      // a TOTAL row at the bottom of the printed report
      if (kind === 'daybook') rows.push(withBold({ party: 'TOTAL', income, expense }));
      else rows.push(withBold({ party: 'TOTAL', amount: kind === 'income' ? income : expense }));
    }
  }

  if (kind === 'daybook' || kind === 'headwise' || kind === 'monthly') {
    summary = [
      { label: 'Entries', value: tot.n },
      { label: 'Total Income', value: income, money: true },
      { label: 'Total Expense', value: expense, money: true },
      { label: 'Net Balance', value: money(income - expense), money: true },
    ];
  } else if (kind === 'income') {
    summary = [
      { label: 'Receipts', value: tot.n },
      { label: 'Total Income', value: income, money: true },
      { label: 'In Cash', value: money(tot.cash), money: true },
      { label: 'In Bank / Online', value: money(tot.bank), money: true },
    ];
  } else if (kind === 'expense') {
    summary = [
      { label: 'Vouchers', value: tot.n },
      { label: 'Total Expense', value: expense, money: true },
      { label: 'Paid In Cash', value: money(tot.cash), money: true },
      { label: 'Paid By Bank / Online', value: money(tot.bank), money: true },
    ];
  }

  return pack();

  function pack() {
    const bodyRows = rows.filter((r) => !r._bold).length;
    return {
      type: kind,
      title,
      columns: publicColumns(columns),
      rows,
      total: bodyRows,
      truncated,
      summary,
      filterSummary,
    };
  }
}

/* the columns the user ticked (in catalog order) */
export function pickColumns(report, keys) {
  const wanted = String(keys || '').split(',').map((k) => k.trim()).filter(Boolean);
  const chosen = wanted.length
    ? report.columns.filter((c) => wanted.includes(c.key))
    : report.columns.filter((c) => c.default);
  return chosen.length ? chosen : report.columns.filter((c) => c.default);
}
