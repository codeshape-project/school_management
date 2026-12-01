/* =========================================================
   ONE LIST OF EVERY RUPEE THAT CAME IN OR WENT OUT
   Each block below reads one module of the software live:

   INCOME   Fee            fee_receipts       (student fee receipt)
            Registration   registrations      (registration form fee paid)
            Transport      tr_payments        (transport fee receipt)
            Hostel         hostel_receipts    (hostel fee receipt)
            Manual         account_entries    (donation, rent ... typed in Account)
   EXPENSE  Store          store_payments     (money paid to suppliers)
            Salary         staff_salary       (salary marked "paid")
            Maintenance    tr_maintenance     (vehicle repair / service)
            Manual         account_entries    (electricity bill ... typed in Account)

   Cancelled receipts / bills are left out.
========================================================= */

/* "1,200" / "Rs. 1200.50" / "" -> a safe number (bad text becomes 0, never an error) */
const numOf = (expr) => `(CASE WHEN regexp_replace(COALESCE(${expr}, ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(${expr}, ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END)`;

const MODE = (expr) => `COALESCE(NULLIF(TRIM(${expr}), ''), 'Cash')`;
const CLASS_SEC = (c, s) => `TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(${c}, ''), NULLIF(${s}, '')))`;
const ACTIVE = (col) => `LOWER(COALESCE(${col}, 'active')) NOT IN ('cancelled', 'canceled', 'deleted', 'inactive', 'rejected')`;

const MONTHS = `(ARRAY['April','May','June','July','August','September','October','November','December','January','February','March'])`;

/* every block returns the same columns, in the same order */
export const TXN_SQL = `
SELECT * FROM (

  /* ---------- INCOME: student fee receipts ---------- */
  SELECT COALESCE(r.event_date, r.created_at::date) AS txn_date,
         r.record_no AS voucher_no,
         'income'::text AS flow,
         'Fee'::text AS source,
         'Student Fee'::text AS head,
         COALESCE(NULLIF(r.name, ''), '-')::text AS party,
         COALESCE(r.admission_no, '')::text AS adm_no,
         ${CLASS_SEC('r.class_name', 'r.section')}::text AS class_name,
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', NULLIF(r.form_data->>'payFor', ''), NULLIF(r.form_data->>'paidMonths', '')))::text AS details,
         ${MODE(`r.payment_mode`)}::text AS mode,
         COALESCE(r.form_data->>'paymentRef', '')::text AS ref_no,
         ${numOf(`r.form_data->>'totalPaidAmt'`)} AS amount,
         COALESCE(r.session, '')::text AS session,
         COALESCE(r.form_data->>'remarks', '')::text AS remarks,
         ''::text AS handled_by,
         r.created_at AS created_at,
         NULL::bigint AS entry_id
    FROM fee_receipts r
   WHERE ${ACTIVE('r.status')}

  UNION ALL

  /* ---------- INCOME: registration form fee ---------- */
  SELECT COALESCE(g.event_date, g.created_at::date),
         g.record_no, 'income', 'Registration', 'Registration Fee',
         COALESCE(NULLIF(g.name, ''), '-'),
         COALESCE(g.admission_no, ''),
         ${CLASS_SEC('g.class_name', 'g.section')},
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', 'Registration form fee',
              CASE WHEN ${numOf(`g.form_data->>'fee'`)} > 0 THEN 'Fee ' || ${numOf(`g.form_data->>'fee'`)}::text END)),
         ${MODE(`g.payment_mode`)},
         '',
         ${numOf(`g.form_data->>'amountPaid'`)},
         COALESCE(g.session, ''),
         '',
         '',
         g.created_at,
         NULL::bigint
    FROM registrations g
   WHERE ${ACTIVE('g.status')}

  UNION ALL

  /* ---------- INCOME: transport fee receipts ---------- */
  SELECT t.paid_on,
         t.receipt_no, 'income', 'Transport', 'Transport Fee',
         COALESCE(a.student_name, '-'),
         COALESCE(a.admission_no, ''),
         ${CLASS_SEC('a.class_name', 'a.section')},
         COALESCE((SELECT string_agg(${MONTHS}[mo.month_no], ', ' ORDER BY mo.month_no)
                     FROM tr_payment_items pi JOIN tr_allotment_months mo ON mo.id = pi.month_id
                    WHERE pi.payment_id = t.id), '')
           || CASE WHEN COALESCE(t.remarks, '') <> '' THEN ' | ' || t.remarks ELSE '' END,
         ${MODE(`t.payment_mode`)},
         COALESCE(t.reference_no, ''),
         t.total,
         COALESCE(a.session, ''),
         COALESCE(t.remarks, ''),
         '',
         t.created_at,
         NULL::bigint
    FROM tr_payments t
    JOIN tr_allotments a ON a.id = t.allotment_id
   WHERE t.status = 'received'

  UNION ALL

  /* ---------- INCOME: hostel fee receipts ---------- */
  SELECT h.receipt_date,
         h.receipt_no, 'income', 'Hostel', 'Hostel Fee',
         COALESCE(a.student_name, '-'),
         COALESCE(a.admission_no, ''),
         ${CLASS_SEC('a.class_name', 'a.section')},
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', NULLIF(h.pay_for, ''), NULLIF(h.hostel_name, ''),
              CASE WHEN COALESCE(h.room_no, '') <> '' THEN 'Room ' || h.room_no END, NULLIF(h.paid_months, ''))),
         ${MODE(`h.payment_mode`)},
         COALESCE(h.payment_ref, ''),
         h.amount_paid,
         COALESCE(a.session, ''),
         COALESCE(h.remarks, ''),
         '',
         h.created_at,
         NULL::bigint
    FROM hostel_receipts h
    JOIN hostel_allotments a ON a.id = h.allotment_id

  UNION ALL

  /* ---------- INCOME + EXPENSE: entries typed in the Account section ---------- */
  SELECT e.entry_date,
         e.voucher_no, e.entry_type, 'Manual', e.head,
         COALESCE(NULLIF(e.party_name, ''), '-'),
         '',
         '',
         COALESCE(e.details, ''),
         ${MODE(`e.payment_mode`)},
         COALESCE(e.ref_no, ''),
         e.amount,
         COALESCE(e.session, ''),
         COALESCE(e.remarks, ''),
         COALESCE(e.handled_by, ''),
         e.created_at,
         e.id
    FROM account_entries e
   WHERE e.status = 'active'

  UNION ALL

  /* ---------- EXPENSE: payments made to store suppliers ---------- */
  SELECT y.payment_date,
         p.purchase_no, 'expense', 'Store', 'Store Purchase',
         COALESCE(p.supplier_name, '-'),
         '',
         '',
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ',
              CASE WHEN COALESCE(p.bill_no, '') <> '' THEN 'Bill ' || p.bill_no END,
              (SELECT string_agg(i.item_name || ' x' || i.quantity::float8, ', ' ORDER BY i.id)
                 FROM store_purchase_items i WHERE i.purchase_id = p.id))),
         ${MODE(`y.mode`)},
         COALESCE(y.ref_no, ''),
         y.amount,
         COALESCE(p.session, ''),
         COALESCE(y.remarks, ''),
         COALESCE(y.paid_by, ''),
         y.created_at,
         NULL::bigint
    FROM store_payments y
    JOIN store_purchases p ON p.id = y.purchase_id
   WHERE p.status = 'active'

  UNION ALL

  /* ---------- EXPENSE: staff salary that is marked paid ---------- */
  SELECT COALESCE(s.event_date, s.created_at::date),
         s.record_no, 'expense', 'Salary', 'Staff Salary',
         COALESCE(NULLIF(s.name, ''), '-'),
         COALESCE(s.admission_no, ''),
         ${CLASS_SEC('s.class_name', 's.section')},
         'Salary for ' || TRIM(CONCAT_WS(' ', NULLIF(s.form_data->>'monthName', ''), s.salary_year::text)),
         ${MODE(`s.payment_mode`)},
         COALESCE(s.form_data->>'paymentRef', ''),
         ${numOf(`s.form_data->>'netSalary'`)},
         COALESCE(s.session, ''),
         COALESCE(s.form_data->>'remarks', ''),
         '',
         s.created_at,
         NULL::bigint
    FROM staff_salary s
   WHERE LOWER(COALESCE(s.status, 'paid')) = 'paid'

  UNION ALL

  /* ---------- EXPENSE: vehicle repair / service ---------- */
  SELECT m.service_date,
         m.record_no, 'expense', 'Maintenance', 'Vehicle Maintenance',
         COALESCE(NULLIF(m.vendor, ''), '-'),
         '',
         COALESCE(v.vehicle_no, ''),
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', NULLIF(m.kind, ''), NULLIF(m.description, ''))),
         'Cash',
         '',
         m.cost,
         '',
         '',
         '',
         m.created_at,
         NULL::bigint
    FROM tr_maintenance m
    LEFT JOIN tr_vehicles v ON v.id = m.vehicle_id
   WHERE m.cost > 0

) all_txn
WHERE all_txn.amount > 0
`;

/* Cash vs Bank: anything that is not cash goes to the bank side */
export const MODE_TYPE_SQL = `(CASE WHEN LOWER(t.mode) = 'cash' THEN 'Cash' ELSE 'Bank' END)`;

export { numOf };
