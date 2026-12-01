-- =========================================================
-- REPORT VIEWS
-- The main Reports dashboard reads every report from a table that has the same
-- columns (record_no, name, class_name, section, session, phone, admission_no,
-- status, event_date, payment_mode, vehicle_no, route_name, created_at, form_data).
-- These views show the Store, Account, Library, Hostel, Health and Transport
-- data in that same shape, so every filter, column picker, print, PDF and Excel
-- of the Reports dashboard works for them without any extra code.
-- Views only READ the data: nothing is copied and nothing can go out of step.
-- =========================================================

-- financial session of a date:  2026-11-30 -> '2026 - 27'
CREATE OR REPLACE FUNCTION rpt_session(d DATE) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d IS NULL THEN '' ELSE
    (EXTRACT(YEAR FROM d)::int - CASE WHEN EXTRACT(MONTH FROM d) < 4 THEN 1 ELSE 0 END)::text || ' - ' ||
    LPAD(((EXTRACT(YEAR FROM d)::int - CASE WHEN EXTRACT(MONTH FROM d) < 4 THEN 1 ELSE 0 END + 1) % 100)::text, 2, '0')
  END
$$;

DROP VIEW IF EXISTS rpt_account_income, rpt_account_expense, rpt_account_daybook, rpt_account_txn CASCADE;
DROP VIEW IF EXISTS rpt_store_stock, rpt_store_purchases, rpt_store_payments, rpt_store_issues CASCADE;
DROP VIEW IF EXISTS rpt_library_books, rpt_library_issues, rpt_library_returns, rpt_library_members CASCADE;
DROP VIEW IF EXISTS rpt_hostel_allotments, rpt_hostel_receipts, rpt_hostel_rooms CASCADE;
DROP VIEW IF EXISTS rpt_health_visits, rpt_health_medicines CASCADE;
DROP VIEW IF EXISTS rpt_tr_vehicles, rpt_tr_allotments, rpt_tr_payments, rpt_tr_maintenance CASCADE;

/* ---------------- ACCOUNT: every rupee in / out ---------------- */
CREATE VIEW rpt_account_txn AS
SELECT * FROM (

  /* ---------- INCOME: student fee receipts ---------- */
  SELECT COALESCE(r.event_date, r.created_at::date) AS txn_date,
         r.record_no AS voucher_no,
         'income'::text AS flow,
         'Fee'::text AS source,
         'Student Fee'::text AS head,
         COALESCE(NULLIF(r.name, ''), '-')::text AS party,
         COALESCE(r.admission_no, '')::text AS adm_no,
         TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(r.class_name, ''), NULLIF(r.section, '')))::text AS class_name,
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', NULLIF(r.form_data->>'payFor', ''), NULLIF(r.form_data->>'paidMonths', '')))::text AS details,
         COALESCE(NULLIF(TRIM(r.payment_mode), ''), 'Cash')::text AS mode,
         COALESCE(r.form_data->>'paymentRef', '')::text AS ref_no,
         (CASE WHEN regexp_replace(COALESCE(r.form_data->>'totalPaidAmt', ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(r.form_data->>'totalPaidAmt', ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END) AS amount,
         COALESCE(r.session, '')::text AS session,
         COALESCE(r.form_data->>'remarks', '')::text AS remarks,
         ''::text AS handled_by,
         r.created_at AS created_at,
         NULL::bigint AS entry_id
    FROM fee_receipts r
   WHERE LOWER(COALESCE(r.status, 'active')) NOT IN ('cancelled', 'canceled', 'deleted', 'inactive', 'rejected')

  UNION ALL

  /* ---------- INCOME: registration form fee ---------- */
  SELECT COALESCE(g.event_date, g.created_at::date),
         g.record_no, 'income', 'Registration', 'Registration Fee',
         COALESCE(NULLIF(g.name, ''), '-'),
         COALESCE(g.admission_no, ''),
         TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(g.class_name, ''), NULLIF(g.section, ''))),
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', 'Registration form fee',
              CASE WHEN (CASE WHEN regexp_replace(COALESCE(g.form_data->>'fee', ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(g.form_data->>'fee', ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END) > 0 THEN 'Fee ' || (CASE WHEN regexp_replace(COALESCE(g.form_data->>'fee', ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(g.form_data->>'fee', ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END)::text END)),
         COALESCE(NULLIF(TRIM(g.payment_mode), ''), 'Cash'),
         '',
         (CASE WHEN regexp_replace(COALESCE(g.form_data->>'amountPaid', ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(g.form_data->>'amountPaid', ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END),
         COALESCE(g.session, ''),
         '',
         '',
         g.created_at,
         NULL::bigint
    FROM registrations g
   WHERE LOWER(COALESCE(g.status, 'active')) NOT IN ('cancelled', 'canceled', 'deleted', 'inactive', 'rejected')

  UNION ALL

  /* ---------- INCOME: transport fee receipts ---------- */
  SELECT t.paid_on,
         t.receipt_no, 'income', 'Transport', 'Transport Fee',
         COALESCE(a.student_name, '-'),
         COALESCE(a.admission_no, ''),
         TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(a.class_name, ''), NULLIF(a.section, ''))),
         COALESCE((SELECT string_agg((ARRAY['April','May','June','July','August','September','October','November','December','January','February','March'])[mo.month_no], ', ' ORDER BY mo.month_no)
                     FROM tr_payment_items pi JOIN tr_allotment_months mo ON mo.id = pi.month_id
                    WHERE pi.payment_id = t.id), '')
           || CASE WHEN COALESCE(t.remarks, '') <> '' THEN ' | ' || t.remarks ELSE '' END,
         COALESCE(NULLIF(TRIM(t.payment_mode), ''), 'Cash'),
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
         TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(a.class_name, ''), NULLIF(a.section, ''))),
         TRIM(BOTH ' |' FROM CONCAT_WS(' | ', NULLIF(h.pay_for, ''), NULLIF(h.hostel_name, ''),
              CASE WHEN COALESCE(h.room_no, '') <> '' THEN 'Room ' || h.room_no END, NULLIF(h.paid_months, ''))),
         COALESCE(NULLIF(TRIM(h.payment_mode), ''), 'Cash'),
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
         COALESCE(NULLIF(TRIM(e.payment_mode), ''), 'Cash'),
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
         COALESCE(NULLIF(TRIM(y.mode), ''), 'Cash'),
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
         TRIM(BOTH ' /' FROM CONCAT_WS(' / ', NULLIF(s.class_name, ''), NULLIF(s.section, ''))),
         'Salary for ' || TRIM(CONCAT_WS(' ', NULLIF(s.form_data->>'monthName', ''), s.salary_year::text)),
         COALESCE(NULLIF(TRIM(s.payment_mode), ''), 'Cash'),
         COALESCE(s.form_data->>'paymentRef', ''),
         (CASE WHEN regexp_replace(COALESCE(s.form_data->>'netSalary', ''), '[^0-9.]', '', 'g') ~ '^[0-9]+(\.[0-9]+)?$'
                              THEN regexp_replace(COALESCE(s.form_data->>'netSalary', ''), '[^0-9.]', '', 'g')::numeric ELSE 0 END),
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
WHERE all_txn.amount > 0;

CREATE VIEW rpt_account_daybook AS
SELECT ROW_NUMBER() OVER (ORDER BY t.txn_date, t.created_at)::bigint AS id,
       t.voucher_no AS record_no, t.party AS name, t.class_name, ''::text AS section,
       COALESCE(NULLIF(t.session, ''), rpt_session(t.txn_date)) AS session, ''::text AS phone,
       t.adm_no AS admission_no, INITCAP(t.flow) AS status, t.txn_date AS event_date,
       t.mode AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, t.created_at,
       jsonb_build_object('type', INITCAP(t.flow), 'module', t.source, 'head', t.head, 'amount', t.amount,
                          'income_amount', CASE WHEN t.flow = 'income' THEN t.amount END,
                          'expense_amount', CASE WHEN t.flow = 'expense' THEN t.amount END,
                          'details', t.details, 'reference_no', t.ref_no, 'received_or_paid_by', t.handled_by,
                          'remarks', t.remarks) AS form_data
  FROM rpt_account_txn t;

CREATE VIEW rpt_account_income AS
SELECT * FROM rpt_account_daybook WHERE status = 'Income';

CREATE VIEW rpt_account_expense AS
SELECT * FROM rpt_account_daybook WHERE status = 'Expense';

/* ---------------- STORE ---------------- */
CREATE VIEW rpt_store_stock AS
SELECT i.id, i.item_no AS record_no, i.name, COALESCE(i.category, '') AS class_name, ''::text AS section,
       rpt_session(i.created_at::date) AS session, ''::text AS phone, ''::text AS admission_no,
       i.status, i.created_at::date AS event_date, ''::text AS payment_mode, ''::text AS vehicle_no,
       ''::text AS route_name, i.created_at,
       jsonb_build_object('quantity', i.quantity, 'reorder_level', i.reorder_level, 'last_rate', i.last_rate,
                          'stock_value', ROUND(i.quantity * COALESCE(i.last_rate, 0), 2),
                          'low_stock', CASE WHEN i.quantity <= i.reorder_level THEN 'Yes' ELSE 'No' END,
                          'remarks', COALESCE(i.remarks, '')) AS form_data
  FROM store_items i;

CREATE VIEW rpt_store_purchases AS
SELECT p.id, p.purchase_no AS record_no, p.supplier_name AS name, ''::text AS class_name, ''::text AS section,
       COALESCE(NULLIF(p.session, ''), rpt_session(p.purchase_date)) AS session,
       COALESCE(p.supplier_phone, '') AS phone, COALESCE(p.bill_no, '') AS admission_no,
       p.status, p.purchase_date AS event_date, COALESCE(p.payment_mode, '') AS payment_mode,
       ''::text AS vehicle_no, ''::text AS route_name, p.created_at,
       jsonb_build_object('bill_no', COALESCE(p.bill_no, ''), 'items',
                          COALESCE((SELECT string_agg(x.item_name || ' x' || x.quantity::float8, ', ' ORDER BY x.id)
                                      FROM store_purchase_items x WHERE x.purchase_id = p.id), ''),
                          'subtotal', p.subtotal, 'discount', p.discount, 'tax', p.tax,
                          'other_charges', p.other_charges, 'total', p.total, 'paid_amount', p.paid_amount,
                          'due_amount', p.total - p.paid_amount, 'ordered_by', COALESCE(p.ordered_by, ''),
                          'received_by', COALESCE(p.received_by, ''), 'received_date', p.received_date,
                          'paid_by', COALESCE(p.paid_by, ''), 'remarks', COALESCE(p.remarks, '')) AS form_data
  FROM store_purchases p;

CREATE VIEW rpt_store_payments AS
SELECT y.id, p.purchase_no AS record_no, p.supplier_name AS name, ''::text AS class_name, ''::text AS section,
       COALESCE(NULLIF(p.session, ''), rpt_session(y.payment_date)) AS session,
       COALESCE(p.supplier_phone, '') AS phone, COALESCE(p.bill_no, '') AS admission_no,
       p.status, y.payment_date AS event_date, COALESCE(y.mode, '') AS payment_mode,
       ''::text AS vehicle_no, ''::text AS route_name, y.created_at,
       jsonb_build_object('bill_no', COALESCE(p.bill_no, ''), 'amount_paid', y.amount,
                          'reference_no', COALESCE(y.ref_no, ''), 'paid_by', COALESCE(y.paid_by, ''),
                          'bill_total', p.total, 'bill_due', p.total - p.paid_amount,
                          'remarks', COALESCE(y.remarks, '')) AS form_data
  FROM store_payments y JOIN store_purchases p ON p.id = y.purchase_id;

CREATE VIEW rpt_store_issues AS
SELECT s.id, s.issue_no AS record_no, s.issue_to_name AS name, COALESCE(s.issue_to_type, '') AS class_name,
       ''::text AS section, COALESCE(NULLIF(s.session, ''), rpt_session(s.issue_date)) AS session,
       ''::text AS phone, ''::text AS admission_no, s.status, s.issue_date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, s.created_at,
       jsonb_build_object('issued_by', COALESCE(s.issued_by, ''), 'purpose', COALESCE(s.purpose, ''),
                          'items', COALESCE((SELECT string_agg(x.item_name || ' x' || x.quantity::float8, ', ' ORDER BY x.id)
                                               FROM store_issue_items x WHERE x.issue_id = s.id), ''),
                          'total_quantity', COALESCE((SELECT SUM(x.quantity) FROM store_issue_items x WHERE x.issue_id = s.id), 0)
                         ) AS form_data
  FROM store_issues s;

/* ---------------- LIBRARY ---------------- */
CREATE VIEW rpt_library_books AS
SELECT b.id, b.book_no AS record_no, b.title AS name, COALESCE(b.category, '') AS class_name,
       COALESCE(b.shelf_no, '') AS section, rpt_session(b.created_at::date) AS session, ''::text AS phone,
       COALESCE(b.isbn, '') AS admission_no, b.status, b.created_at::date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, b.created_at,
       jsonb_build_object('author', COALESCE(b.author, ''), 'publisher', COALESCE(b.publisher, ''),
                          'total_quantity', b.total_quantity, 'available_quantity', b.available_quantity,
                          'issued_quantity', b.total_quantity - b.available_quantity) AS form_data
  FROM library_books b;

CREATE VIEW rpt_library_issues AS
SELECT i.id, i.issue_no AS record_no, i.student_name AS name, COALESCE(i.class_name, '') AS class_name,
       COALESCE(i.section, '') AS section, rpt_session(i.issue_date) AS session, ''::text AS phone,
       COALESCE(i.student_record_no, '') AS admission_no, i.status, i.issue_date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, i.created_at,
       jsonb_build_object('book_no', b.book_no, 'book_title', b.title, 'issued_by', m.name,
                          'issued_quantity', i.issued_quantity, 'returned_quantity', i.returned_quantity,
                          'outstanding_quantity', i.issued_quantity - i.returned_quantity, 'due_date', i.due_date,
                          'overdue_days', CASE WHEN i.status <> 'returned' AND i.due_date < (NOW() AT TIME ZONE 'Asia/Kolkata')::date
                                               THEN (NOW() AT TIME ZONE 'Asia/Kolkata')::date - i.due_date ELSE 0 END,
                          'remarks', COALESCE(i.remarks, '')) AS form_data
  FROM library_issues i
  JOIN library_books b ON b.id = i.book_id
  JOIN library_members m ON m.id = i.member_id;

CREATE VIEW rpt_library_returns AS
SELECT r.id, i.issue_no AS record_no, i.student_name AS name, COALESCE(i.class_name, '') AS class_name,
       COALESCE(i.section, '') AS section, rpt_session(r.return_date) AS session, ''::text AS phone,
       COALESCE(i.student_record_no, '') AS admission_no, 'returned'::text AS status, r.return_date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, r.created_at,
       jsonb_build_object('book_no', b.book_no, 'book_title', b.title, 'received_by', m.name,
                          'returned_quantity', r.returned_quantity, 'issue_date', i.issue_date,
                          'due_date', i.due_date, 'remarks', COALESCE(r.remarks, '')) AS form_data
  FROM library_returns r
  JOIN library_issues i ON i.id = r.issue_id
  JOIN library_books b ON b.id = i.book_id
  JOIN library_members m ON m.id = r.member_id;

CREATE VIEW rpt_library_members AS
SELECT m.id, m.member_no AS record_no, m.name, COALESCE(m.designation, '') AS class_name, ''::text AS section,
       rpt_session(m.created_at::date) AS session, COALESCE(m.phone, '') AS phone, ''::text AS admission_no,
       m.status, m.created_at::date AS event_date, ''::text AS payment_mode, ''::text AS vehicle_no,
       ''::text AS route_name, m.created_at,
       jsonb_build_object('email', COALESCE(m.email, '')) AS form_data
  FROM library_members m;

/* ---------------- HOSTEL ---------------- */
CREATE VIEW rpt_hostel_allotments AS
SELECT a.id, a.allotment_no AS record_no, a.student_name AS name, COALESCE(a.class_name, '') AS class_name,
       COALESCE(a.section, '') AS section, COALESCE(NULLIF(a.session, ''), rpt_session(a.join_date)) AS session,
       ''::text AS phone, COALESCE(a.admission_no, '') AS admission_no, a.status, a.join_date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, a.created_at,
       jsonb_build_object('father_name', COALESCE(a.father_name, ''), 'hostel', h.name, 'room_no', r.room_no,
                          'bed_no', a.bed_no, 'roll_no', COALESCE(a.roll_no, ''), 'category', COALESCE(a.category, ''),
                          'monthly_fee', a.monthly_fee, 'security_deposit', a.security_deposit,
                          'vacate_date', a.vacate_date, 'remarks', COALESCE(a.remarks, '')) AS form_data
  FROM hostel_allotments a
  JOIN hostels h ON h.id = a.hostel_id
  JOIN hostel_rooms r ON r.id = a.room_id;

CREATE VIEW rpt_hostel_receipts AS
SELECT x.id, x.receipt_no AS record_no, a.student_name AS name, COALESCE(a.class_name, '') AS class_name,
       COALESCE(a.section, '') AS section, COALESCE(NULLIF(a.session, ''), rpt_session(x.receipt_date)) AS session,
       ''::text AS phone, COALESCE(a.admission_no, '') AS admission_no, 'received'::text AS status,
       x.receipt_date AS event_date, COALESCE(x.payment_mode, '') AS payment_mode, ''::text AS vehicle_no,
       ''::text AS route_name, x.created_at,
       jsonb_build_object('hostel', COALESCE(x.hostel_name, ''), 'room_no', COALESCE(x.room_no, ''),
                          'pay_for', COALESCE(x.pay_for, ''), 'paid_months', COALESCE(x.paid_months, ''),
                          'amount_paid', x.amount_paid, 'cash_discount', x.cash_discount,
                          'balance_after', x.balance_after, 'payment_ref', COALESCE(x.payment_ref, ''),
                          'remarks', COALESCE(x.remarks, '')) AS form_data
  FROM hostel_receipts x JOIN hostel_allotments a ON a.id = x.allotment_id;

CREATE VIEW rpt_hostel_rooms AS
SELECT r.id, h.hostel_no || ' / ' || r.room_no AS record_no, h.name AS name, COALESCE(r.room_type, '') AS class_name,
       COALESCE(r.floor_no::text, '') AS section, rpt_session(r.created_at::date) AS session,
       COALESCE(h.warden_phone, '') AS phone, ''::text AS admission_no, r.status, r.created_at::date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, r.created_at,
       jsonb_build_object('hostel_type', COALESCE(h.hostel_type, ''), 'warden', COALESCE(h.warden_name, ''),
                          'beds', r.capacity,
                          'occupied', (SELECT COUNT(*) FROM hostel_allotments a WHERE a.room_id = r.id AND a.status = 'active'),
                          'vacant', r.capacity - (SELECT COUNT(*) FROM hostel_allotments a WHERE a.room_id = r.id AND a.status = 'active'),
                          'monthly_fee', r.monthly_fee) AS form_data
  FROM hostel_rooms r JOIN hostels h ON h.id = r.hostel_id;

/* ---------------- HEALTH ---------------- */
CREATE VIEW rpt_health_visits AS
SELECT v.id, v.visit_no AS record_no, v.person_name AS name, COALESCE(v.class_name, '') AS class_name,
       COALESCE(v.section, '') AS section, COALESCE(NULLIF(v.session, ''), rpt_session(v.visit_date)) AS session,
       ''::text AS phone, COALESCE(v.admission_no, '') AS admission_no, v.status, v.visit_date AS event_date,
       ''::text AS payment_mode, ''::text AS vehicle_no, ''::text AS route_name, v.created_at,
       jsonb_build_object('person_type', v.person_type, 'visit_time', v.visit_time, 'father_name', COALESCE(v.father_name, ''),
                          'roll_no', COALESCE(v.roll_no, ''), 'problem', COALESCE(v.problem, ''),
                          'temperature', COALESCE(v.temperature::text, ''), 'outcome', COALESCE(v.outcome, ''),
                          'medicines', COALESCE((SELECT string_agg(x.medicine_name || ' x' || x.quantity::float8, ', ' ORDER BY x.id)
                                                   FROM health_visit_items x WHERE x.visit_id = v.id), '')) AS form_data
  FROM health_visits v;

CREATE VIEW rpt_health_medicines AS
SELECT m.id, m.med_no AS record_no, m.name, COALESCE(m.category, '') AS class_name, ''::text AS section,
       rpt_session(m.created_at::date) AS session, ''::text AS phone, COALESCE(m.batch_no, '') AS admission_no,
       m.status, m.created_at::date AS event_date, ''::text AS payment_mode, ''::text AS vehicle_no,
       ''::text AS route_name, m.created_at,
       jsonb_build_object('manufacturer', COALESCE(m.manufacturer, ''), 'quantity', m.quantity,
                          'reorder_level', m.reorder_level,
                          'low_stock', CASE WHEN m.quantity <= m.reorder_level THEN 'Yes' ELSE 'No' END,
                          'remarks', COALESCE(m.remarks, '')) AS form_data
  FROM medicines m;

/* ---------------- TRANSPORT (new module) ---------------- */
CREATE VIEW rpt_tr_vehicles AS
SELECT v.id, v.vehicle_no AS record_no, COALESCE(v.driver_name, '') AS name, COALESCE(v.vehicle_type, '') AS class_name,
       ''::text AS section, rpt_session(v.created_at::date) AS session, COALESCE(v.driver_phone, '') AS phone,
       ''::text AS admission_no, v.status, v.created_at::date AS event_date, ''::text AS payment_mode,
       v.vehicle_no, ''::text AS route_name, v.created_at,
       jsonb_build_object('model', COALESCE(v.model, ''), 'capacity', v.capacity,
                          'driver_license', COALESCE(v.driver_license, ''), 'conductor_name', COALESCE(v.conductor_name, ''),
                          'conductor_phone', COALESCE(v.conductor_phone, ''), 'insurance_expiry', v.insurance_expiry,
                          'fitness_expiry', v.fitness_expiry, 'permit_expiry', v.permit_expiry) AS form_data
  FROM tr_vehicles v;

CREATE VIEW rpt_tr_allotments AS
SELECT a.id, a.allotment_no AS record_no, a.student_name AS name, COALESCE(a.class_name, '') AS class_name,
       COALESCE(a.section, '') AS section, COALESCE(NULLIF(a.session, ''), rpt_session(a.allot_date)) AS session,
       COALESCE(a.phone, '') AS phone, COALESCE(a.admission_no, '') AS admission_no, a.status,
       a.allot_date AS event_date, ''::text AS payment_mode, v.vehicle_no, r.name AS route_name, a.created_at,
       jsonb_build_object('father_name', COALESCE(a.father_name, ''), 'stop', s.stop_name, 'seat_no', COALESCE(a.seat_no, ''),
                          'monthly_fee', s.monthly_fee, 'address', COALESCE(a.address, ''),
                          'total_payable', COALESCE((SELECT SUM(m.amount - m.concession) FROM tr_allotment_months m WHERE m.allotment_id = a.id), 0),
                          'total_paid', COALESCE((SELECT SUM(m.amount - m.concession) FROM tr_allotment_months m
                                                   JOIN tr_payment_items pi ON pi.month_id = m.id WHERE m.allotment_id = a.id), 0),
                          'total_due', COALESCE((SELECT SUM(m.amount - m.concession) FROM tr_allotment_months m
                                                  WHERE m.allotment_id = a.id
                                                    AND NOT EXISTS (SELECT 1 FROM tr_payment_items pi WHERE pi.month_id = m.id)), 0),
                          'valid_from', a.valid_from, 'valid_to', a.valid_to, 'remarks', COALESCE(a.remarks, '')) AS form_data
  FROM tr_allotments a
  JOIN tr_routes r ON r.id = a.route_id
  JOIN tr_stops s ON s.id = a.stop_id
  JOIN tr_vehicles v ON v.id = a.vehicle_id;

CREATE VIEW rpt_tr_payments AS
SELECT p.id, p.receipt_no AS record_no, a.student_name AS name, COALESCE(a.class_name, '') AS class_name,
       COALESCE(a.section, '') AS section, COALESCE(NULLIF(a.session, ''), rpt_session(p.paid_on)) AS session,
       COALESCE(a.phone, '') AS phone, COALESCE(a.admission_no, '') AS admission_no, p.status,
       p.paid_on AS event_date, COALESCE(p.payment_mode, '') AS payment_mode, v.vehicle_no, r.name AS route_name, p.created_at,
       jsonb_build_object('amount_paid', p.total, 'reference_no', COALESCE(p.reference_no, ''),
                          'months', COALESCE((SELECT string_agg((ARRAY['April','May','June','July','August','September','October','November','December','January','February','March'])[mo.month_no],
                                                                ', ' ORDER BY mo.month_no)
                                                FROM tr_payment_items pi JOIN tr_allotment_months mo ON mo.id = pi.month_id
                                               WHERE pi.payment_id = p.id), ''),
                          'remarks', COALESCE(p.remarks, '')) AS form_data
  FROM tr_payments p
  JOIN tr_allotments a ON a.id = p.allotment_id
  JOIN tr_routes r ON r.id = a.route_id
  JOIN tr_vehicles v ON v.id = a.vehicle_id;

CREATE VIEW rpt_tr_maintenance AS
SELECT m.id, m.record_no, COALESCE(m.vendor, '') AS name, COALESCE(m.kind, '') AS class_name, ''::text AS section,
       rpt_session(m.service_date) AS session, ''::text AS phone, ''::text AS admission_no, 'done'::text AS status,
       m.service_date AS event_date, ''::text AS payment_mode, COALESCE(v.vehicle_no, '') AS vehicle_no, ''::text AS route_name,
       m.created_at,
       jsonb_build_object('description', COALESCE(m.description, ''), 'cost', m.cost, 'next_due_date', m.next_due_date) AS form_data
  FROM tr_maintenance m LEFT JOIN tr_vehicles v ON v.id = m.vehicle_id;
