-- Fee account (receipt items, ledger, dues): lookups only. No existing table or column is changed.
-- New-style receipts keep the student id and the paid fee lines inside fee_receipts.form_data
-- (studentId, schemaVersion = '3', items[]), so existing rows and reports are untouched.

CREATE INDEX IF NOT EXISTS idx_fee_receipts_student
  ON fee_receipts ((form_data->>'studentId'));

CREATE INDEX IF NOT EXISTS idx_fee_receipts_session
  ON fee_receipts (session);

CREATE INDEX IF NOT EXISTS idx_students_computer_id
  ON students ((form_data->>'computerId'));
