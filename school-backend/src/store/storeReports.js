import { query } from '../config/db.js';

/* =========================================================
   STORE REPORTS
   purchases - one row per bill (who ordered / received / paid, amounts, due)
   lines     - one row per item bought
   stock     - items available now + bought / issued + stock value
   issues    - items given out of the store
   payments  - every payment made to suppliers
   suppliers - supplier-wise total, paid and due
========================================================= */

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v) => String(v ?? '').trim();
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 5000;
const KINDS = ['purchases', 'lines', 'stock', 'issues', 'payments', 'suppliers'];

const iso = (d) => d.toISOString().slice(0, 10);
const show = (isoDate) => (isoDate ? isoDate.split('-').reverse().join('-') : '');
const val = (v) => {
  const s = text(v);
  return s.toUpperCase() === 'ALL' ? '' : s;
};

/* ---------- period: all / today / week / month / year / custom ---------- */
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
  if (kind === 'year') {
    const y = Number(today.slice(0, 4));
    const start = Number(today.slice(5, 7)) >= 4 ? y : y - 1; // April - March
    return { kind, label: 'This Session', from: `${start}-04-01`, to: today };
  }
  if (kind === 'custom') {
    if (f && t && f > t) throw bad("'From' date cannot be after 'To' date.");
    return { kind, label: 'Date Range', from: f, to: t };
  }
  return { kind: 'all', label: 'All Dates', from: '', to: '' };
}

/* ---------- column catalogs (def = shown by default, num = number) ---------- */

const D = (col) => `to_char(${col}, 'DD-MM-YYYY')`;
const PAY_STATUS_SQL = `CASE WHEN p.paid_amount >= p.total THEN 'Paid'
                             WHEN p.paid_amount <= 0 THEN 'Unpaid' ELSE 'Partly Paid' END`;

const PURCHASE_COLUMNS = [
  { key: 'purchase_no', label: 'Purchase No', sql: 'p.purchase_no', def: true },
  { key: 'purchase_date', label: 'Date', sql: D('p.purchase_date'), def: true },
  { key: 'session', label: 'Session', sql: 'p.session' },
  { key: 'supplier_name', label: 'Supplier (Bought From)', sql: 'p.supplier_name', def: true },
  { key: 'supplier_phone', label: 'Supplier Phone', sql: 'p.supplier_phone' },
  { key: 'supplier_address', label: 'Supplier Address', sql: 'p.supplier_address' },
  { key: 'supplier_gstin', label: 'GSTIN', sql: 'p.supplier_gstin' },
  { key: 'bill_no', label: 'Bill No', sql: 'p.bill_no', def: true },
  {
    key: 'items', label: 'Items Bought', def: true,
    sql: `COALESCE((SELECT string_agg(i.item_name || ' x' || i.quantity::float8 || COALESCE(' ' || i.unit, ''), ', ' ORDER BY i.id)
                      FROM store_purchase_items i WHERE i.purchase_id = p.id), '')`,
  },
  { key: 'ordered_by', label: 'Ordered By', sql: 'p.ordered_by', def: true },
  { key: 'received_by', label: 'Received By', sql: 'p.received_by', def: true },
  { key: 'received_date', label: 'Received Date', sql: D('p.received_date') },
  { key: 'paid_by', label: 'Payment Given By', sql: 'p.paid_by', def: true },
  { key: 'payment_mode', label: 'Payment Mode', sql: 'p.payment_mode', def: true },
  { key: 'subtotal', label: 'Sub Total', sql: 'p.subtotal', num: true },
  { key: 'discount', label: 'Discount', sql: 'p.discount', num: true },
  { key: 'tax', label: 'GST / Tax', sql: 'p.tax', num: true },
  { key: 'other_charges', label: 'Other Charges', sql: 'p.other_charges', num: true },
  { key: 'total', label: 'Total Amount', sql: 'p.total', num: true, def: true },
  { key: 'paid', label: 'Paid Amount', sql: 'p.paid_amount', num: true, def: true },
  { key: 'due', label: 'Balance Due', sql: '(p.total - p.paid_amount)', num: true, def: true },
  { key: 'pay_status', label: 'Payment Status', sql: PAY_STATUS_SQL, def: true },
  { key: 'remarks', label: 'Remarks', sql: 'p.remarks' },
  { key: 'status', label: 'Status', sql: 'INITCAP(p.status)' },
];

const LINE_COLUMNS = [
  { key: 'purchase_date', label: 'Date', sql: D('p.purchase_date'), def: true },
  { key: 'purchase_no', label: 'Purchase No', sql: 'p.purchase_no', def: true },
  { key: 'supplier_name', label: 'Supplier (Bought From)', sql: 'p.supplier_name', def: true },
  { key: 'bill_no', label: 'Bill No', sql: 'p.bill_no' },
  { key: 'item_name', label: 'Item', sql: 'i.item_name', def: true },
  { key: 'category', label: 'Category', sql: 'i.category', def: true },
  { key: 'quantity', label: 'Quantity', sql: 'i.quantity', num: true, def: true },
  { key: 'unit', label: 'Unit', sql: 'i.unit', def: true },
  { key: 'rate', label: 'Rate', sql: 'i.rate', num: true, def: true },
  { key: 'amount', label: 'Amount', sql: 'i.amount', num: true, def: true },
  { key: 'ordered_by', label: 'Ordered By', sql: 'p.ordered_by', def: true },
  { key: 'received_by', label: 'Received By', sql: 'p.received_by', def: true },
  { key: 'paid_by', label: 'Payment Given By', sql: 'p.paid_by' },
  { key: 'payment_mode', label: 'Payment Mode', sql: 'p.payment_mode' },
  { key: 'pay_status', label: 'Payment Status', sql: PAY_STATUS_SQL },
  { key: 'status', label: 'Status', sql: 'INITCAP(p.status)' },
];

const STOCK_STATUS_SQL = `CASE WHEN i.quantity <= 0 THEN 'Out of Stock'
                               WHEN i.quantity <= i.reorder_level THEN 'Low Stock'
                               ELSE 'In Stock' END`;

// bought / issued depend on the period filter, so these two are built per request
const stockColumns = (boughtSql, issuedSql) => [
  { key: 'item_no', label: 'Item No', sql: 'i.item_no', def: true },
  { key: 'name', label: 'Item Name', sql: 'i.name', def: true },
  { key: 'category', label: 'Category', sql: 'i.category', def: true },
  { key: 'unit', label: 'Unit', sql: 'i.unit', def: true },
  { key: 'quantity', label: 'Available Qty', sql: 'i.quantity', num: true, def: true },
  { key: 'reorder_level', label: 'Reorder Level', sql: 'i.reorder_level', num: true },
  { key: 'stock_status', label: 'Stock Status', sql: STOCK_STATUS_SQL, def: true },
  { key: 'bought_qty', label: 'Bought Qty', sql: boughtSql, num: true, def: true },
  { key: 'issued_qty', label: 'Issued Qty', sql: issuedSql, num: true, def: true },
  { key: 'last_rate', label: 'Last Rate', sql: 'i.last_rate', num: true, def: true },
  { key: 'stock_value', label: 'Stock Value', sql: 'ROUND(i.quantity * COALESCE(i.last_rate, 0), 2)', num: true, def: true },
  { key: 'last_purchase_date', label: 'Last Purchase', sql: D('i.last_purchase_date') },
  { key: 'last_supplier', label: 'Last Supplier', sql: 'i.last_supplier' },
  { key: 'status', label: 'Status', sql: 'INITCAP(i.status)' },
];

const ISSUE_COLUMNS = [
  { key: 'issue_date', label: 'Date', sql: D('s.issue_date'), def: true },
  { key: 'issue_no', label: 'Issue No', sql: 's.issue_no', def: true },
  {
    key: 'issue_to_type', label: 'Issued To (Type)', def: true,
    sql: `CASE s.issue_to_type WHEN 'staff' THEN 'Staff' WHEN 'department' THEN 'Department'
                                WHEN 'class' THEN 'Class' ELSE 'Other' END`,
  },
  { key: 'issue_to_name', label: 'Issued To', sql: 's.issue_to_name', def: true },
  { key: 'item_name', label: 'Item', sql: 'i.item_name', def: true },
  { key: 'quantity', label: 'Quantity', sql: 'i.quantity', num: true, def: true },
  { key: 'unit', label: 'Unit', sql: 'i.unit', def: true },
  { key: 'issued_by', label: 'Issued By', sql: 's.issued_by', def: true },
  { key: 'received_by', label: 'Received By', sql: 's.received_by', def: true },
  { key: 'purpose', label: 'Purpose', sql: 's.purpose', def: true },
  { key: 'remarks', label: 'Remarks', sql: 's.remarks' },
  { key: 'status', label: 'Status', sql: 'INITCAP(s.status)' },
];

const PAYMENT_COLUMNS = [
  { key: 'payment_date', label: 'Payment Date', sql: D('y.payment_date'), def: true },
  { key: 'purchase_no', label: 'Purchase No', sql: 'p.purchase_no', def: true },
  { key: 'supplier_name', label: 'Paid To (Supplier)', sql: 'p.supplier_name', def: true },
  { key: 'bill_no', label: 'Bill No', sql: 'p.bill_no', def: true },
  { key: 'amount', label: 'Amount Paid', sql: 'y.amount', num: true, def: true },
  { key: 'mode', label: 'Payment Mode', sql: 'y.mode', def: true },
  { key: 'ref_no', label: 'Reference No', sql: 'y.ref_no', def: true },
  { key: 'paid_by', label: 'Payment Given By', sql: 'y.paid_by', def: true },
  { key: 'bill_total', label: 'Bill Total', sql: 'p.total', num: true, def: true },
  { key: 'bill_due', label: 'Bill Due Now', sql: '(p.total - p.paid_amount)', num: true, def: true },
  { key: 'remarks', label: 'Remarks', sql: 'y.remarks' },
  { key: 'purchase_status', label: 'Bill Status', sql: 'INITCAP(p.status)' },
];

const SUPPLIER_COLUMNS = [
  { key: 'supplier_name', label: 'Supplier', sql: 'p.supplier_name', def: true },
  { key: 'phone', label: 'Phone', sql: 'MAX(p.supplier_phone)', def: true },
  { key: 'address', label: 'Address', sql: 'MAX(p.supplier_address)', def: true },
  { key: 'gstin', label: 'GSTIN', sql: 'MAX(p.supplier_gstin)' },
  { key: 'bills', label: 'Bills', sql: 'COUNT(*)', num: true, def: true },
  { key: 'total', label: 'Total Purchase', sql: 'SUM(p.total)', num: true, def: true },
  { key: 'paid', label: 'Paid', sql: 'SUM(p.paid_amount)', num: true, def: true },
  { key: 'due', label: 'Balance Due', sql: 'SUM(p.total - p.paid_amount)', num: true, def: true },
  { key: 'last_purchase', label: 'Last Purchase', sql: D('MAX(p.purchase_date)'), def: true },
];

const catalogOf = (kind) => ({
  purchases: PURCHASE_COLUMNS,
  lines: LINE_COLUMNS,
  stock: stockColumns('0', '0'),
  issues: ISSUE_COLUMNS,
  payments: PAYMENT_COLUMNS,
  suppliers: SUPPLIER_COLUMNS,
}[kind]);

const selectList = (cols) => cols.map((c) => `${c.sql} AS "${c.key}"`).join(', ');

function reportKind(type) {
  const t = text(type) || 'purchases';
  if (!KINDS.includes(t)) throw bad('Unknown report type.');
  return t;
}

function params() {
  const list = [];
  return { list, p: (value) => `$${list.push(value)}` };
}

/* =========================================================
   META  (columns + dropdown values for the filter bar)
========================================================= */

export async function getMeta(type) {
  const kind = reportKind(type);
  const columns = catalogOf(kind);

  const safe = async (sql) => {
    try {
      return (await query(sql)).rows.map((r) => r.v);
    } catch {
      return [];
    }
  };

  const [sessions, suppliers, items, categories, orderedBy, receivedBy, paidBy] = await Promise.all([
    safe(`SELECT DISTINCT session AS v FROM store_purchases WHERE COALESCE(session,'') <> '' ORDER BY 1 DESC`),
    safe(`SELECT name AS v FROM store_suppliers ORDER BY LOWER(name)`),
    safe(`SELECT name AS v FROM store_items ORDER BY LOWER(name)`),
    safe(`SELECT DISTINCT category AS v FROM store_items WHERE COALESCE(category,'') <> '' ORDER BY 1`),
    safe(`SELECT DISTINCT ordered_by AS v FROM store_purchases WHERE COALESCE(ordered_by,'') <> '' ORDER BY 1`),
    safe(`SELECT v FROM (SELECT received_by AS v FROM store_purchases UNION SELECT received_by FROM store_issues) t
           WHERE COALESCE(v,'') <> '' ORDER BY 1`),
    safe(`SELECT v FROM (SELECT paid_by AS v FROM store_purchases UNION SELECT paid_by FROM store_payments) t
           WHERE COALESCE(v,'') <> '' ORDER BY 1`),
  ]);

  return {
    type: kind,
    columns: columns.map((c) => ({ key: c.key, label: c.label, default: Boolean(c.def), num: Boolean(c.num) })),
    sessions, suppliers, items, categories, orderedBy, receivedBy, paidBy,
  };
}

/* =========================================================
   BUILD A REPORT
========================================================= */

export async function buildReport(f = {}) {
  const kind = reportKind(f.type);
  const range = resolvePeriod({ period: f.period, from: f.from, to: f.to });
  const filterSummary = [
    `Period: ${range.kind === 'all' ? 'All Dates' : `${range.label} (${show(range.from) || 'start'} to ${show(range.to) || 'today'})`}`,
  ];
  const note = (label, value) => {
    if (val(value)) filterSummary.push(`${label}: ${val(value)}`);
  };

  const { list, p } = params();
  const where = [];
  let columns;
  let from;
  let title;
  let order;
  let groupBy = '';

  /* the filters that all "purchase bill" based reports share (alias p) */
  const billFilters = () => {
    if (val(f.session)) { where.push(`p.session = ${p(val(f.session))}`); note('Session', f.session); }
    if (val(f.supplier)) { where.push(`LOWER(p.supplier_name) = LOWER(${p(val(f.supplier))})`); note('Supplier', f.supplier); }
    if (val(f.orderedBy)) { where.push(`LOWER(p.ordered_by) = LOWER(${p(val(f.orderedBy))})`); note('Ordered By', f.orderedBy); }
    if (val(f.receivedBy)) { where.push(`LOWER(p.received_by) = LOWER(${p(val(f.receivedBy))})`); note('Received By', f.receivedBy); }
    if (val(f.paidBy)) { where.push(`LOWER(p.paid_by) = LOWER(${p(val(f.paidBy))})`); note('Payment Given By', f.paidBy); }
    if (val(f.paymentMode)) { where.push(`LOWER(p.payment_mode) = LOWER(${p(val(f.paymentMode))})`); note('Payment Mode', f.paymentMode); }

    const ps = val(f.payStatus).toLowerCase();
    if (ps === 'paid') where.push('p.paid_amount >= p.total');
    if (ps === 'partly') where.push('p.paid_amount > 0 AND p.paid_amount < p.total');
    if (ps === 'unpaid') where.push('p.paid_amount <= 0 AND p.total > 0');
    if (ps === 'due') where.push('p.paid_amount < p.total');
    if (ps) note('Payment Status', { paid: 'Paid', partly: 'Partly Paid', unpaid: 'Unpaid', due: 'Balance Due' }[ps] || ps);

    // cancelled bills are hidden unless asked for
    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'cancelled') {
      where.push(`p.status = ${p(status)}`);
      note('Status', status);
    }
  };

  /* ---------------- purchase bills ---------------- */
  if (kind === 'purchases') {
    title = 'Purchase Report - Bill Wise';
    columns = PURCHASE_COLUMNS;
    from = 'FROM store_purchases p';

    if (range.from) where.push(`p.purchase_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`p.purchase_date <= ${p(range.to)}::date`);
    billFilters();
    if (val(f.item)) {
      where.push(`EXISTS (SELECT 1 FROM store_purchase_items x WHERE x.purchase_id = p.id AND LOWER(x.item_name) = LOWER(${p(val(f.item))}))`);
      note('Item', f.item);
    }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(p.purchase_no ILIKE ${s} OR p.supplier_name ILIKE ${s} OR p.bill_no ILIKE ${s}
                   OR p.ordered_by ILIKE ${s} OR p.received_by ILIKE ${s} OR p.paid_by ILIKE ${s} OR p.remarks ILIKE ${s})`);
      note('Search', f.search);
    }
    order = {
      date_asc: 'p.purchase_date ASC, p.id ASC',
      amount_desc: 'p.total DESC, p.id DESC',
      due_desc: '(p.total - p.paid_amount) DESC, p.id DESC',
      supplier: 'LOWER(p.supplier_name) ASC, p.purchase_date DESC',
    }[f.sort] || 'p.purchase_date DESC, p.id DESC';
  }

  /* ---------------- item wise ---------------- */
  if (kind === 'lines') {
    title = 'Purchase Report - Item Wise';
    columns = LINE_COLUMNS;
    from = 'FROM store_purchase_items i JOIN store_purchases p ON p.id = i.purchase_id';

    if (range.from) where.push(`p.purchase_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`p.purchase_date <= ${p(range.to)}::date`);
    billFilters();
    if (val(f.item)) { where.push(`LOWER(i.item_name) = LOWER(${p(val(f.item))})`); note('Item', f.item); }
    if (val(f.category)) { where.push(`LOWER(i.category) = LOWER(${p(val(f.category))})`); note('Category', f.category); }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(i.item_name ILIKE ${s} OR p.purchase_no ILIKE ${s} OR p.supplier_name ILIKE ${s} OR p.bill_no ILIKE ${s})`);
      note('Search', f.search);
    }
    order = {
      date_asc: 'p.purchase_date ASC, i.id ASC',
      item: 'LOWER(i.item_name) ASC, p.purchase_date DESC',
      amount_desc: 'i.amount DESC, i.id DESC',
    }[f.sort] || 'p.purchase_date DESC, i.id DESC';
  }

  /* ---------------- stock ---------------- */
  if (kind === 'stock') {
    title = 'Store Stock - Available Items';

    // bought / issued are counted inside the chosen period
    const inRange = (alias) => {
      const parts = [];
      if (range.from) parts.push(`${alias}.txn_date >= ${p(range.from)}::date`);
      if (range.to) parts.push(`${alias}.txn_date <= ${p(range.to)}::date`);
      return parts.length ? ` AND ${parts.join(' AND ')}` : '';
    };
    const bought = `COALESCE((SELECT SUM(l.quantity) FROM store_stock_log l
                                WHERE l.item_id = i.id AND l.txn_type = 'in' AND l.reason = 'purchase'${inRange('l')}), 0)`;
    const issued = `COALESCE((SELECT SUM(l.quantity) FROM store_stock_log l
                                WHERE l.item_id = i.id AND l.txn_type = 'out' AND l.reason = 'issue'${inRange('l')}), 0)`;
    columns = stockColumns(bought, issued);
    from = 'FROM store_items i';

    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'inactive') {
      where.push(`i.status = ${p(status)}`);
      note('Status', status);
    }
    if (val(f.category)) { where.push(`LOWER(i.category) = LOWER(${p(val(f.category))})`); note('Category', f.category); }
    if (val(f.supplier)) { where.push(`LOWER(i.last_supplier) = LOWER(${p(val(f.supplier))})`); note('Last Supplier', f.supplier); }

    const stock = val(f.stock).toLowerCase();
    if (stock === 'ok') where.push('i.quantity > i.reorder_level');
    if (stock === 'low') where.push('i.quantity > 0 AND i.quantity <= i.reorder_level');
    if (stock === 'out') where.push('i.quantity <= 0');
    if (stock) note('Stock', { ok: 'In Stock', low: 'Low Stock', out: 'Out of Stock' }[stock] || stock);

    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(i.name ILIKE ${s} OR i.item_no ILIKE ${s} OR i.category ILIKE ${s} OR i.last_supplier ILIKE ${s})`);
      note('Search', f.search);
    }
    order = {
      qty_asc: 'i.quantity ASC, LOWER(i.name) ASC',
      qty_desc: 'i.quantity DESC, LOWER(i.name) ASC',
      value_desc: 'i.quantity * COALESCE(i.last_rate, 0) DESC, LOWER(i.name) ASC',
    }[f.sort] || 'LOWER(i.name) ASC';
  }

  /* ---------------- issues ---------------- */
  if (kind === 'issues') {
    title = 'Store Issue Report - Items Given Out';
    columns = ISSUE_COLUMNS;
    from = 'FROM store_issue_items i JOIN store_issues s ON s.id = i.issue_id';

    if (range.from) where.push(`s.issue_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`s.issue_date <= ${p(range.to)}::date`);
    if (val(f.session)) { where.push(`s.session = ${p(val(f.session))}`); note('Session', f.session); }

    const type2 = val(f.issueToType).toLowerCase();
    if (['staff', 'department', 'class', 'other'].includes(type2)) {
      where.push(`s.issue_to_type = ${p(type2)}`);
      note('Issued To Type', type2);
    }
    if (val(f.item)) { where.push(`LOWER(i.item_name) = LOWER(${p(val(f.item))})`); note('Item', f.item); }
    if (val(f.receivedBy)) { where.push(`LOWER(s.received_by) = LOWER(${p(val(f.receivedBy))})`); note('Received By', f.receivedBy); }

    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'cancelled') {
      where.push(`s.status = ${p(status)}`);
      note('Status', status);
    }
    if (val(f.search)) {
      const s2 = p(`%${val(f.search)}%`);
      where.push(`(i.item_name ILIKE ${s2} OR s.issue_no ILIKE ${s2} OR s.issue_to_name ILIKE ${s2}
                   OR s.issued_by ILIKE ${s2} OR s.received_by ILIKE ${s2} OR s.purpose ILIKE ${s2})`);
      note('Search', f.search);
    }
    order = {
      date_asc: 's.issue_date ASC, i.id ASC',
      item: 'LOWER(i.item_name) ASC, s.issue_date DESC',
      to: 'LOWER(s.issue_to_name) ASC, s.issue_date DESC',
    }[f.sort] || 's.issue_date DESC, i.id DESC';
  }

  /* ---------------- payments ---------------- */
  if (kind === 'payments') {
    title = 'Supplier Payment Report';
    columns = PAYMENT_COLUMNS;
    from = 'FROM store_payments y JOIN store_purchases p ON p.id = y.purchase_id';

    if (range.from) where.push(`y.payment_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`y.payment_date <= ${p(range.to)}::date`);
    if (val(f.supplier)) { where.push(`LOWER(p.supplier_name) = LOWER(${p(val(f.supplier))})`); note('Supplier', f.supplier); }
    if (val(f.paymentMode)) { where.push(`LOWER(y.mode) = LOWER(${p(val(f.paymentMode))})`); note('Payment Mode', f.paymentMode); }
    if (val(f.paidBy)) { where.push(`LOWER(y.paid_by) = LOWER(${p(val(f.paidBy))})`); note('Payment Given By', f.paidBy); }
    if (val(f.session)) { where.push(`p.session = ${p(val(f.session))}`); note('Session', f.session); }

    const status = text(f.status) === '' ? 'active' : text(f.status).toLowerCase();
    if (status === 'active' || status === 'cancelled') {
      where.push(`p.status = ${p(status)}`);
      note('Bill Status', status);
    }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(p.purchase_no ILIKE ${s} OR p.supplier_name ILIKE ${s} OR p.bill_no ILIKE ${s}
                   OR y.ref_no ILIKE ${s} OR y.paid_by ILIKE ${s} OR y.remarks ILIKE ${s})`);
      note('Search', f.search);
    }
    order = {
      date_asc: 'y.payment_date ASC, y.id ASC',
      amount_desc: 'y.amount DESC, y.id DESC',
    }[f.sort] || 'y.payment_date DESC, y.id DESC';
  }

  /* ---------------- supplier summary ---------------- */
  if (kind === 'suppliers') {
    title = 'Supplier Summary - Purchase, Paid And Due';
    columns = SUPPLIER_COLUMNS;
    from = 'FROM store_purchases p';
    groupBy = 'GROUP BY p.supplier_name';

    where.push(`p.status = 'active'`);
    if (range.from) where.push(`p.purchase_date >= ${p(range.from)}::date`);
    if (range.to) where.push(`p.purchase_date <= ${p(range.to)}::date`);
    if (val(f.session)) { where.push(`p.session = ${p(val(f.session))}`); note('Session', f.session); }
    if (val(f.supplier)) { where.push(`LOWER(p.supplier_name) = LOWER(${p(val(f.supplier))})`); note('Supplier', f.supplier); }
    if (val(f.search)) {
      const s = p(`%${val(f.search)}%`);
      where.push(`(p.supplier_name ILIKE ${s} OR p.supplier_phone ILIKE ${s} OR p.supplier_address ILIKE ${s})`);
      note('Search', f.search);
    }
    if (val(f.payStatus).toLowerCase() === 'due') {
      groupBy += ' HAVING SUM(p.total - p.paid_amount) > 0';
      note('Show', 'Only suppliers with balance due');
    }
    order = {
      due_desc: 'SUM(p.total - p.paid_amount) DESC',
      total_desc: 'SUM(p.total) DESC',
    }[f.sort] || 'LOWER(p.supplier_name) ASC';
  }

  const sql = `SELECT ${selectList(columns)} ${from}
                ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
                ${groupBy}
                ORDER BY ${order} LIMIT ${MAX_ROWS}`;

  // note: the placeholders of the stock period are pushed while the column list is built,
  // which happens before this query text is assembled, so numbering always matches `list`.
  const result = await query(sql, list);

  const rows = result.rows.map((raw) => {
    const row = {};
    for (const c of columns) {
      const v = raw[c.key];
      row[c.key] = v === null || v === undefined ? '' : v;
    }
    return row;
  });

  const sum = (key) => Math.round(rows.reduce((t, r) => t + (Number(r[key]) || 0), 0) * 100) / 100;
  const count = (key, value) => rows.filter((r) => r[key] === value).length;

  let summary;
  if (kind === 'purchases') {
    summary = [
      { label: 'Bills', value: rows.length },
      { label: 'Total Amount', value: sum('total') },
      { label: 'Paid', value: sum('paid') },
      { label: 'Balance Due', value: sum('due') },
    ];
  } else if (kind === 'lines') {
    summary = [
      { label: 'Items Bought', value: rows.length },
      { label: 'Total Amount', value: sum('amount') },
    ];
  } else if (kind === 'stock') {
    summary = [
      { label: 'Items', value: rows.length },
      { label: 'Low Stock', value: count('stock_status', 'Low Stock') },
      { label: 'Out Of Stock', value: count('stock_status', 'Out of Stock') },
      { label: 'Stock Value', value: sum('stock_value') },
    ];
  } else if (kind === 'issues') {
    summary = [
      { label: 'Issued Entries', value: rows.length },
    ];
  } else if (kind === 'payments') {
    summary = [
      { label: 'Payments', value: rows.length },
      { label: 'Total Paid', value: sum('amount') },
    ];
  } else {
    summary = [
      { label: 'Suppliers', value: rows.length },
      { label: 'Total Purchase', value: sum('total') },
      { label: 'Paid', value: sum('paid') },
      { label: 'Balance Due', value: sum('due') },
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
