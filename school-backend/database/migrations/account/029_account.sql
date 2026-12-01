-- Account module
--   account_entries   money the software cannot know about by itself
--                     (donation, rent received, electricity bill paid ...).
--   Everything else (student fee, transport fee, hostel fee, registration fee,
--   store purchases, salary, vehicle repair) is read live from its own module,
--   so it can never go out of step with the account books.

CREATE TABLE IF NOT EXISTS account_counters (
  key TEXT PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION account_next_no(counter_key TEXT, prefix TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  INSERT INTO account_counters(key, value) VALUES (counter_key, 1)
  ON CONFLICT (key) DO UPDATE SET value = account_counters.value + 1
  RETURNING value INTO n;
  RETURN prefix || LPAD(n::TEXT, 6, '0');
END; $$;

CREATE TABLE IF NOT EXISTS account_entries (
  id BIGSERIAL PRIMARY KEY,
  voucher_no VARCHAR(40) UNIQUE NOT NULL,
  entry_type VARCHAR(10) NOT NULL CHECK (entry_type IN ('income', 'expense')),
  entry_date DATE NOT NULL,
  session VARCHAR(50),
  head VARCHAR(120) NOT NULL,
  party_name VARCHAR(200),              -- received from / paid to
  details TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'Cash',
  ref_no VARCHAR(80),
  handled_by VARCHAR(150),              -- received by / paid by
  remarks TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_account_entries_date ON account_entries (entry_date DESC);
CREATE INDEX IF NOT EXISTS ix_account_entries_type ON account_entries (entry_type, status);
