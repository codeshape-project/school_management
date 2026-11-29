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
const money = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const n = (v) => (v === null || v === undefined ? 0 : Number(v));

const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

// "2026-07-05" -> "2026 - 27"  (the academic year runs April - March)
export function sessionOf(date) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start} - ${String((start + 1) % 100).padStart(2, '0')}`;
}

export const PAYMENT_MODES = ['Cash', 'Cheque', 'UPI', 'Bank Transfer', 'Card'];
const ISSUE_TYPES = ['staff', 'department', 'class', 'other'];
const DUPLICATE = '23505';

const dateOrToday = (value, label = 'Date') => {
  const d = clean(value) || todayIST();
  if (!isDate(d)) throw bad(`Enter a valid ${label.toLowerCase()}.`);
  if (d > todayIST()) throw bad(`${label} cannot be in the future.`);
  return d;
};

/* =========================================================
   STAFF SUGGESTIONS  (ordered by / received by / paid by)
========================================================= */

export async function searchStaff(q = '') {
  const term = text(q);
  if (!term) return [];
  const r = await query(
    `SELECT f.id, f.name, f.record_no, f.section AS designation, f.class_name AS department
       FROM staff f
      WHERE COALESCE(LOWER(f.status), 'active') = 'active'
        AND (f.name ILIKE '%' || $1 || '%' OR f.record_no ILIKE $1 || '%')
      ORDER BY LOWER(f.name)
      LIMIT 10`,
    [term]
  );
  return r.rows;
}

/* =========================================================
   SUPPLIERS
========================================================= */

export async function listSuppliers(q = '') {
  const r = await query(
    `SELECT s.id, s.name, s.phone, s.address, s.gstin,
            COALESCE(SUM(p.total - p.paid_amount) FILTER (WHERE p.status = 'active'), 0) AS due
       FROM store_suppliers s
       LEFT JOIN store_purchases p ON p.supplier_id = s.id
      WHERE ($1 = '' OR s.name ILIKE '%' || $1 || '%' OR s.phone ILIKE '%' || $1 || '%')
      GROUP BY s.id
      ORDER BY LOWER(s.name)
      LIMIT 500`,
    [text(q)]
  );
  return r.rows.map((s) => ({ ...s, due: n(s.due) }));
}

/* =========================================================
   ITEMS + STOCK
========================================================= */

const ITEM_SELECT = `
  i.id, i.item_no, i.name, i.category, i.unit, i.quantity, i.reorder_level, i.last_rate,
  to_char(i.last_purchase_date, 'YYYY-MM-DD') AS last_purchase_date, i.last_supplier,
  i.status, i.remarks,
  CASE WHEN i.quantity <= 0 THEN 'out'
       WHEN i.quantity <= i.reorder_level THEN 'low'
       ELSE 'ok' END AS stock_status
`;

const itemOut = (r) => ({
  ...r,
  quantity: n(r.quantity),
  reorder_level: n(r.reorder_level),
  last_rate: r.last_rate === null ? null : n(r.last_rate),
});

export async function listItems({ q = '', status = 'active', stock = '' } = {}) {
  const r = await query(
    `SELECT ${ITEM_SELECT}
       FROM store_items i
      WHERE ($1 = '' OR $1 = 'all' OR i.status = $1)
        AND ($2 = '' OR i.name ILIKE '%' || $2 || '%'
                     OR i.item_no ILIKE '%' || $2 || '%'
                     OR i.category ILIKE '%' || $2 || '%')
        AND ($3 = ''
             OR ($3 = 'low' AND i.quantity > 0 AND i.quantity <= i.reorder_level)
             OR ($3 = 'out' AND i.quantity <= 0))
      ORDER BY LOWER(i.name)
      LIMIT 3000`,
    [text(status), text(q), text(stock)]
  );
  return r.rows.map(itemOut);
}

export async function getSummary() {
  const [items, month, due, today] = await Promise.all([
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS total,
              COUNT(*) FILTER (WHERE status = 'active' AND quantity <= 0)::int AS out_count,
              COUNT(*) FILTER (WHERE status = 'active' AND quantity > 0 AND quantity <= reorder_level)::int AS low_count
         FROM store_items`
    ),
    query(
      `SELECT COUNT(*)::int AS bills, COALESCE(SUM(total), 0) AS amount
         FROM store_purchases
        WHERE status = 'active' AND purchase_date >= date_trunc('month', $1::date)::date`,
      [todayIST()]
    ),
    query(
      `SELECT COALESCE(SUM(total - paid_amount), 0) AS due
         FROM store_purchases WHERE status = 'active' AND total > paid_amount`
    ),
    query(`SELECT COUNT(*)::int AS issues FROM store_issues WHERE issue_date = $1::date AND status = 'active'`, [todayIST()]),
  ]);
  return {
    ...items.rows[0],
    month_bills: month.rows[0].bills,
    month_amount: n(month.rows[0].amount),
    total_due: n(due.rows[0].due),
    today_issues: today.rows[0].issues,
  };
}

/* ---------------------------------------------------------
   Add item / add stock / remove stock (Stock form)
   - a new name creates the item
   - the same name again only changes the quantity
--------------------------------------------------------- */
export async function saveItemStock(d = {}, userId) {
  const name = text(d.name);
  if (!name) throw bad('Item name is required.');

  const mode = d.mode === 'remove' ? 'remove' : 'add';
  const qty = text(d.quantity) === '' ? 0 : money(d.quantity);
  if (!Number.isFinite(qty) || qty < 0) throw bad('Enter a valid quantity.');
  if (mode === 'remove' && qty <= 0) throw bad('Enter the quantity to remove.');

  const reorder = text(d.reorderLevel) === '' ? null : money(d.reorderLevel);
  if (reorder !== null && (!Number.isFinite(reorder) || reorder < 0)) throw bad('Enter a valid reorder level.');

  const date = dateOrToday(d.date);
  const reason = mode === 'remove'
    ? (['damaged', 'lost', 'adjustment'].includes(d.reason) ? d.reason : 'adjustment')
    : 'opening';
  const wantedStatus = ['active', 'inactive'].includes(d.status) ? d.status : null;
  const delta = mode === 'remove' ? -qty : qty;

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const id = toInt(d.itemId);
    const found = Number.isInteger(id)
      ? await c.query(`SELECT * FROM store_items WHERE id = $1 FOR UPDATE`, [id])
      : await c.query(`SELECT * FROM store_items WHERE LOWER(name) = LOWER($1) FOR UPDATE`, [name]);
    let item = found.rows[0];
    const created = !item;

    if (created) {
      if (mode === 'remove') throw bad('This item is not in the store.', 404);
      const no = await c.query(`SELECT store_next_no('item', 'ITM') AS no`);
      const ins = await c.query(
        `INSERT INTO store_items (item_no, name, category, unit, quantity, reorder_level, status, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,COALESCE($6::numeric, 5),$7,$8,$9) RETURNING *`,
        [no.rows[0].no, name, clean(d.category), clean(d.unit), qty, reorder, wantedStatus || 'active', clean(d.remarks), userId]
      );
      item = ins.rows[0];
    } else {
      if (mode === 'remove' && n(item.quantity) < qty) {
        throw bad(`Only ${n(item.quantity)} ${item.unit || 'units'} of ${item.name} are in stock.`, 409);
      }
      const statusParam = wantedStatus || (mode === 'add' && qty > 0 ? 'active' : null);
      const upd = await c.query(
        `UPDATE store_items SET
            name = $2, category = COALESCE($3, category), unit = COALESCE($4, unit),
            reorder_level = COALESCE($5::numeric, reorder_level), status = COALESCE($6, status),
            remarks = COALESCE($7, remarks), quantity = quantity + $8::numeric, updated_at = NOW()
          WHERE id = $1 RETURNING *`,
        [item.id, name, clean(d.category), clean(d.unit), reorder, statusParam, clean(d.remarks), delta]
      );
      item = upd.rows[0];
    }

    if (qty > 0) {
      await c.query(
        `INSERT INTO store_stock_log
           (item_id, txn_type, reason, quantity, balance_after, txn_date, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8)`,
        [item.id, mode === 'remove' ? 'out' : 'in', reason, qty, item.quantity, date, clean(d.remarks), userId]
      );
    }

    const out = await c.query(`SELECT ${ITEM_SELECT} FROM store_items i WHERE i.id = $1`, [item.id]);
    await c.query('COMMIT');
    return { item: itemOut(out.rows[0]), created, delta };
  } catch (e) {
    await c.query('ROLLBACK');
    if (e.code === DUPLICATE) throw bad('Another item already has this name.', 409);
    throw e;
  } finally {
    c.release();
  }
}

/* =========================================================
   PURCHASES
========================================================= */

const PURCHASE_SELECT = `
  p.id, p.purchase_no, p.session, to_char(p.purchase_date, 'YYYY-MM-DD') AS purchase_date,
  p.supplier_id, p.supplier_name, p.supplier_phone, p.supplier_address, p.supplier_gstin,
  p.bill_no, p.ordered_by, p.received_by, to_char(p.received_date, 'YYYY-MM-DD') AS received_date,
  p.paid_by, p.payment_mode, p.subtotal, p.discount, p.tax, p.other_charges, p.total,
  p.paid_amount, p.remarks, p.status
`;

function payStatus(total, paid) {
  if (paid >= total) return 'Paid';
  return paid <= 0 ? 'Unpaid' : 'Partly Paid';
}

// one full bill: header + items + payments (used by the slip and the payment screen)
async function loadPurchase(client, id) {
  const p = await client.query(`SELECT ${PURCHASE_SELECT} FROM store_purchases p WHERE p.id = $1`, [id]);
  if (!p.rowCount) throw bad('Purchase not found.', 404);
  const row = p.rows[0];

  const items = await client.query(
    `SELECT item_id, item_name, category, unit, quantity, rate, amount
       FROM store_purchase_items WHERE purchase_id = $1 ORDER BY id`,
    [id]
  );
  const pays = await client.query(
    `SELECT id, amount, to_char(payment_date, 'YYYY-MM-DD') AS payment_date, mode, ref_no, paid_by, remarks
       FROM store_payments WHERE purchase_id = $1 ORDER BY id`,
    [id]
  );

  const total = n(row.total);
  const paid = n(row.paid_amount);
  return {
    id: row.id,
    purchaseNo: row.purchase_no,
    session: row.session,
    date: row.purchase_date,
    supplier: {
      id: row.supplier_id, name: row.supplier_name, phone: row.supplier_phone || '',
      address: row.supplier_address || '', gstin: row.supplier_gstin || '',
    },
    billNo: row.bill_no || '',
    orderedBy: row.ordered_by || '',
    receivedBy: row.received_by || '',
    receivedDate: row.received_date || '',
    paidBy: row.paid_by || '',
    paymentMode: row.payment_mode || '',
    subtotal: n(row.subtotal),
    discount: n(row.discount),
    tax: n(row.tax),
    otherCharges: n(row.other_charges),
    total,
    paid,
    due: money(total - paid),
    payStatus: payStatus(total, paid),
    remarks: row.remarks || '',
    status: row.status,
    items: items.rows.map((i) => ({
      itemId: i.item_id, name: i.item_name, category: i.category || '', unit: i.unit || '',
      quantity: n(i.quantity), rate: n(i.rate), amount: n(i.amount),
    })),
    payments: pays.rows.map((x) => ({ ...x, amount: n(x.amount) })),
  };
}

export async function getPurchase(id) {
  const c = await pool.connect();
  try {
    return await loadPurchase(c, toInt(id));
  } finally {
    c.release();
  }
}

export async function listPurchases({ q = '', due = '', limit = 15 } = {}) {
  const max = Math.min(Math.max(toInt(limit) || 15, 1), 200);
  const r = await query(
    `SELECT p.id, p.purchase_no, to_char(p.purchase_date, 'YYYY-MM-DD') AS purchase_date,
            p.supplier_name, p.bill_no, p.total, p.paid_amount, p.status,
            COALESCE((SELECT string_agg(i.item_name || ' x' || i.quantity::float8, ', ' ORDER BY i.id)
                        FROM store_purchase_items i WHERE i.purchase_id = p.id), '') AS items
       FROM store_purchases p
      WHERE ($1 = '' OR p.purchase_no ILIKE '%' || $1 || '%' OR p.supplier_name ILIKE '%' || $1 || '%'
                     OR p.bill_no ILIKE '%' || $1 || '%')
        AND ($2 = '' OR (p.status = 'active' AND p.total > p.paid_amount))
      ORDER BY p.purchase_date DESC, p.id DESC
      LIMIT ${max}`,
    [text(q), text(due)]
  );
  return r.rows.map((p) => ({
    ...p,
    total: n(p.total),
    paid: n(p.paid_amount),
    due: money(n(p.total) - n(p.paid_amount)),
    payStatus: payStatus(n(p.total), n(p.paid_amount)),
  }));
}

/* ---------------------------------------------------------
   Save a purchase:  supplier + items + amounts + payment
   Every item bought is ADDED to the stock.
--------------------------------------------------------- */
export async function createPurchase(d = {}, userId) {
  const supplierName = text(d.supplierName);
  if (!supplierName) throw bad('Enter the supplier name (from whom the items were bought).');

  const date = dateOrToday(d.date, 'Purchase date');
  const receivedDate = clean(d.receivedDate);
  if (receivedDate && (!isDate(receivedDate) || receivedDate > todayIST())) throw bad('Enter a valid received date.');

  const raw = Array.isArray(d.items) ? d.items : [];
  if (!raw.length) throw bad('Add at least one item.');

  const lines = raw.map((it, i) => {
    const row = i + 1;
    const name = text(it.name);
    const quantity = money(it.quantity);
    const rate = money(it.rate);
    if (!name) throw bad(`Item row ${row}: enter the item name.`);
    if (!Number.isFinite(quantity) || quantity <= 0) throw bad(`Item row ${row}: enter a valid quantity.`);
    if (!Number.isFinite(rate) || rate < 0) throw bad(`Item row ${row}: enter a valid rate.`);
    return { name, category: clean(it.category), unit: clean(it.unit), quantity, rate, amount: money(quantity * rate) };
  });

  const discount = money(d.discount || 0);
  const tax = money(d.tax || 0);
  const other = money(d.otherCharges || 0);
  if ([discount, tax, other].some((v) => !Number.isFinite(v) || v < 0)) throw bad('Discount, tax and other charges must be 0 or more.');

  const subtotal = money(lines.reduce((t, l) => t + l.amount, 0));
  const total = money(subtotal - discount + tax + other);
  if (total < 0) throw bad('Discount cannot be more than the bill amount.');

  const paid = money(d.paidAmount || 0);
  if (!Number.isFinite(paid) || paid < 0) throw bad('Enter a valid paid amount.');
  if (paid > total) throw bad('Paid amount cannot be more than the total amount.');

  let mode = clean(d.paymentMode);
  if (mode && !PAYMENT_MODES.includes(mode)) mode = null;
  if (paid > 0 && !mode) mode = 'Cash';

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    /* supplier: new name creates it, same name updates its phone / address */
    const sup = await c.query(`SELECT id FROM store_suppliers WHERE LOWER(name) = LOWER($1) FOR UPDATE`, [supplierName]);
    let supplierId;
    if (sup.rowCount) {
      supplierId = sup.rows[0].id;
      await c.query(
        `UPDATE store_suppliers SET phone = COALESCE($2, phone), address = COALESCE($3, address),
                gstin = COALESCE($4, gstin), updated_at = NOW() WHERE id = $1`,
        [supplierId, clean(d.supplierPhone), clean(d.supplierAddress), clean(d.supplierGstin)]
      );
    } else {
      const ins = await c.query(
        `INSERT INTO store_suppliers (name, phone, address, gstin) VALUES ($1,$2,$3,$4) RETURNING id`,
        [supplierName, clean(d.supplierPhone), clean(d.supplierAddress), clean(d.supplierGstin)]
      );
      supplierId = ins.rows[0].id;
    }

    // lock the items in a fixed order so two people saving together cannot block each other
    await c.query(
      `SELECT id FROM store_items WHERE LOWER(name) = ANY($1::text[]) ORDER BY id FOR UPDATE`,
      [[...new Set(lines.map((l) => l.name.toLowerCase()))]]
    );

    const no = await c.query(`SELECT store_next_no('purchase', 'PUR') AS no`);
    const head = await c.query(
      `INSERT INTO store_purchases
         (purchase_no, session, purchase_date, supplier_id, supplier_name, supplier_phone, supplier_address,
          supplier_gstin, bill_no, ordered_by, received_by, received_date, paid_by, payment_mode,
          subtotal, discount, tax, other_charges, total, paid_amount, remarks, created_by)
       VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11,$12::date,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       RETURNING id, purchase_no`,
      [no.rows[0].no, sessionOf(date), date, supplierId, supplierName, clean(d.supplierPhone),
       clean(d.supplierAddress), clean(d.supplierGstin), clean(d.billNo), clean(d.orderedBy),
       clean(d.receivedBy), receivedDate, clean(d.paidBy), mode, subtotal, discount, tax, other, total,
       paid, clean(d.remarks), userId]
    );
    const purchase = head.rows[0];

    for (const l of lines) {
      const ex = await c.query(`SELECT * FROM store_items WHERE LOWER(name) = LOWER($1)`, [l.name]);
      let item;

      if (ex.rowCount) {
        const upd = await c.query(
          `UPDATE store_items SET quantity = quantity + $2::numeric, last_rate = $3::numeric,
                  last_purchase_date = $4::date, last_supplier = $5, category = COALESCE($6, category),
                  unit = COALESCE($7, unit), status = 'active', updated_at = NOW()
            WHERE id = $1 RETURNING *`,
          [ex.rows[0].id, l.quantity, l.rate, date, supplierName, l.category, l.unit]
        );
        item = upd.rows[0];
      } else {
        const itemNo = await c.query(`SELECT store_next_no('item', 'ITM') AS no`);
        const ins = await c.query(
          `INSERT INTO store_items
             (item_no, name, category, unit, quantity, last_rate, last_purchase_date, last_supplier, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9) RETURNING *`,
          [itemNo.rows[0].no, l.name, l.category, l.unit, l.quantity, l.rate, date, supplierName, userId]
        );
        item = ins.rows[0];
      }

      await c.query(
        `INSERT INTO store_purchase_items (purchase_id, item_id, item_name, category, unit, quantity, rate, amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [purchase.id, item.id, item.name, item.category, item.unit, l.quantity, l.rate, l.amount]
      );

      await c.query(
        `INSERT INTO store_stock_log
           (item_id, txn_type, reason, quantity, balance_after, txn_date, rate, ref_no, party, created_by)
         VALUES ($1,'in','purchase',$2,$3,$4::date,$5,$6,$7,$8)`,
        [item.id, l.quantity, item.quantity, date, l.rate, purchase.purchase_no, supplierName, userId]
      );
    }

    if (paid > 0) {
      await c.query(
        `INSERT INTO store_payments (purchase_id, amount, payment_date, mode, ref_no, paid_by, created_by)
         VALUES ($1,$2,$3::date,$4,$5,$6,$7)`,
        [purchase.id, paid, date, mode, clean(d.referenceNo), clean(d.paidBy), userId]
      );
    }

    const saved = await loadPurchase(c, purchase.id);
    await c.query('COMMIT');
    return saved;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/* A wrong bill can be cancelled - only if the stock it added is still in the store. */
export async function cancelPurchase(idValue, userId) {
  const id = toInt(idValue);
  if (!Number.isInteger(id)) throw bad('Purchase not found.', 404);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const p = await c.query(`SELECT * FROM store_purchases WHERE id = $1 FOR UPDATE`, [id]);
    if (!p.rowCount) throw bad('Purchase not found.', 404);
    const purchase = p.rows[0];
    if (purchase.status === 'cancelled') throw bad('This purchase is already cancelled.', 409);

    const lines = await c.query(
      `SELECT item_id, SUM(quantity) AS quantity FROM store_purchase_items
        WHERE purchase_id = $1 GROUP BY item_id ORDER BY item_id`,
      [id]
    );

    for (const l of lines.rows) {
      const it = await c.query(`SELECT * FROM store_items WHERE id = $1 FOR UPDATE`, [l.item_id]);
      const have = n(it.rows[0].quantity);
      if (have < n(l.quantity)) {
        throw bad(
          `Cannot cancel: only ${have} ${it.rows[0].unit || 'units'} of ${it.rows[0].name} are left (${n(l.quantity)} were bought). Some of it was already issued.`,
          409
        );
      }
      const upd = await c.query(
        `UPDATE store_items SET quantity = quantity - $2::numeric, updated_at = NOW() WHERE id = $1 RETURNING quantity`,
        [l.item_id, n(l.quantity)]
      );
      await c.query(
        `INSERT INTO store_stock_log
           (item_id, txn_type, reason, quantity, balance_after, txn_date, ref_no, party, created_by)
         VALUES ($1,'out','cancelled_purchase',$2,$3,$4::date,$5,$6,$7)`,
        [l.item_id, n(l.quantity), upd.rows[0].quantity, todayIST(), purchase.purchase_no, purchase.supplier_name, userId]
      );
    }

    await c.query(`UPDATE store_purchases SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`, [id]);
    await c.query('COMMIT');
    return { id, purchaseNo: purchase.purchase_no, paid: n(purchase.paid_amount) };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/* =========================================================
   PAYMENTS AGAINST A BILL (the money still due)
========================================================= */

export async function addPayment(idValue, d = {}, userId) {
  const id = toInt(idValue);
  if (!Number.isInteger(id)) throw bad('Select the purchase first.');

  const amount = money(d.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw bad('Enter the payment amount.');
  const mode = PAYMENT_MODES.includes(d.mode) ? d.mode : 'Cash';
  const date = dateOrToday(d.date, 'Payment date');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const p = await c.query(`SELECT * FROM store_purchases WHERE id = $1 FOR UPDATE`, [id]);
    if (!p.rowCount) throw bad('Purchase not found.', 404);
    const purchase = p.rows[0];
    if (purchase.status !== 'active') throw bad('This purchase is cancelled.', 409);

    const due = money(n(purchase.total) - n(purchase.paid_amount));
    if (due <= 0) throw bad('This bill is already fully paid.', 409);
    if (amount > due) throw bad(`Amount cannot be more than the balance due (${due.toFixed(2)}).`);

    await c.query(
      `INSERT INTO store_payments (purchase_id, amount, payment_date, mode, ref_no, paid_by, remarks, created_by)
       VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8)`,
      [id, amount, date, mode, clean(d.referenceNo), clean(d.paidBy), clean(d.remarks), userId]
    );
    await c.query(
      `UPDATE store_purchases SET paid_amount = paid_amount + $2::numeric, updated_at = NOW() WHERE id = $1`,
      [id, amount]
    );

    const saved = await loadPurchase(c, id);
    await c.query('COMMIT');
    return saved;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/* =========================================================
   ISSUE  (items given out of the store - stock decreases)
========================================================= */

export async function listIssues({ limit = 15 } = {}) {
  const max = Math.min(Math.max(toInt(limit) || 15, 1), 200);
  const r = await query(
    `SELECT s.id, s.issue_no, to_char(s.issue_date, 'YYYY-MM-DD') AS issue_date, s.issue_to_type,
            s.issue_to_name, s.issued_by, s.received_by, s.purpose, s.status,
            COALESCE((SELECT string_agg(i.item_name || ' x' || i.quantity::float8, ', ' ORDER BY i.id)
                        FROM store_issue_items i WHERE i.issue_id = s.id), '') AS items
       FROM store_issues s
      ORDER BY s.issue_date DESC, s.id DESC
      LIMIT ${max}`
  );
  return r.rows;
}

export async function createIssue(d = {}, userId) {
  const type = ISSUE_TYPES.includes(d.issueToType) ? d.issueToType : 'other';
  const toName = text(d.issueToName);
  if (!toName) throw bad('Enter who the items are issued to.');

  const date = dateOrToday(d.date, 'Issue date');

  // join repeated rows of the same item
  const merged = new Map();
  for (const raw of Array.isArray(d.items) ? d.items : []) {
    const itemId = toInt(raw.itemId);
    const qty = money(raw.quantity);
    if (!Number.isInteger(itemId)) throw bad('Select the item in every item row.');
    if (!Number.isFinite(qty) || qty <= 0) throw bad('Enter a valid quantity for every item.');
    merged.set(itemId, { itemId, quantity: money((merged.get(itemId)?.quantity || 0) + qty) });
  }
  if (!merged.size) throw bad('Add at least one item.');
  const lines = [...merged.values()].sort((a, b) => a.itemId - b.itemId);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const no = await c.query(`SELECT store_next_no('issue', 'ISS') AS no`);
    const head = await c.query(
      `INSERT INTO store_issues
         (issue_no, session, issue_date, issue_to_type, issue_to_name, issued_by, received_by, purpose, remarks, created_by)
       VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10) RETURNING id, issue_no`,
      [no.rows[0].no, sessionOf(date), date, type, toName, clean(d.issuedBy), clean(d.receivedBy),
       clean(d.purpose), clean(d.remarks), userId]
    );
    const issue = head.rows[0];

    const given = [];
    for (const l of lines) {
      const r = await c.query(`SELECT * FROM store_items WHERE id = $1 FOR UPDATE`, [l.itemId]);
      if (!r.rowCount) throw bad('A selected item was not found.', 404);
      const item = r.rows[0];

      if (item.status !== 'active') throw bad(`${item.name} is inactive and cannot be issued.`, 409);
      if (n(item.quantity) < l.quantity) {
        throw bad(`Only ${n(item.quantity)} ${item.unit || 'units'} of ${item.name} are available.`, 409);
      }

      const upd = await c.query(
        `UPDATE store_items SET quantity = quantity - $2::numeric, updated_at = NOW() WHERE id = $1 RETURNING quantity`,
        [item.id, l.quantity]
      );
      const left = n(upd.rows[0].quantity);

      await c.query(
        `INSERT INTO store_issue_items (issue_id, item_id, item_name, unit, quantity) VALUES ($1,$2,$3,$4,$5)`,
        [issue.id, item.id, item.name, item.unit, l.quantity]
      );
      await c.query(
        `INSERT INTO store_stock_log
           (item_id, txn_type, reason, quantity, balance_after, txn_date, ref_no, party, created_by)
         VALUES ($1,'out','issue',$2,$3,$4::date,$5,$6,$7)`,
        [item.id, l.quantity, left, date, issue.issue_no, toName, userId]
      );
      given.push({ name: item.name, quantity: l.quantity, left });
    }

    await c.query('COMMIT');
    return { id: issue.id, issueNo: issue.issue_no, given };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function cancelIssue(idValue, userId) {
  const id = toInt(idValue);
  if (!Number.isInteger(id)) throw bad('Issue not found.', 404);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    const s = await c.query(`SELECT * FROM store_issues WHERE id = $1 FOR UPDATE`, [id]);
    if (!s.rowCount) throw bad('Issue not found.', 404);
    if (s.rows[0].status === 'cancelled') throw bad('This issue is already cancelled.', 409);

    const items = await c.query(`SELECT * FROM store_issue_items WHERE issue_id = $1 ORDER BY item_id`, [id]);
    for (const it of items.rows) {
      const upd = await c.query(
        `UPDATE store_items SET quantity = quantity + $2::numeric, updated_at = NOW() WHERE id = $1 RETURNING quantity`,
        [it.item_id, n(it.quantity)]
      );
      await c.query(
        `INSERT INTO store_stock_log
           (item_id, txn_type, reason, quantity, balance_after, txn_date, ref_no, party, created_by)
         VALUES ($1,'in','cancelled_issue',$2,$3,$4::date,$5,$6,$7)`,
        [it.item_id, n(it.quantity), upd.rows[0].quantity, todayIST(), s.rows[0].issue_no, s.rows[0].issue_to_name, userId]
      );
    }

    await c.query(`UPDATE store_issues SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`, [id]);
    await c.query('COMMIT');
    return { id, issueNo: s.rows[0].issue_no, restored: items.rowCount };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
