-- Store module
--   store_suppliers        from whom the school buys
--   store_items            every item kept in the store, "quantity" = stock available now
--   store_purchases        one bill (who ordered, who received, who paid, amounts)
--   store_purchase_items   what was bought in that bill (stock increases when saved)
--   store_payments         every payment made against a bill (first payment + later dues)
--   store_issues           items given out of the store (stock decreases when saved)
--   store_issue_items      what was given in that issue
--   store_stock_log        every stock IN / OUT movement

CREATE TABLE IF NOT EXISTS store_counters (
  key TEXT PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION store_next_no(counter_key TEXT, prefix TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  INSERT INTO store_counters(key, value) VALUES (counter_key, 1)
  ON CONFLICT (key) DO UPDATE SET value = store_counters.value + 1
  RETURNING value INTO n;
  RETURN prefix || LPAD(n::TEXT, 6, '0');
END; $$;

CREATE TABLE IF NOT EXISTS store_suppliers (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  phone VARCHAR(50), address TEXT, gstin VARCHAR(30),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_store_suppliers_name ON store_suppliers (LOWER(name));

CREATE TABLE IF NOT EXISTS store_items (
  id BIGSERIAL PRIMARY KEY,
  item_no VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(80), unit VARCHAR(40),
  quantity NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level NUMERIC(12,2) NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  last_rate NUMERIC(12,2), last_purchase_date DATE, last_supplier VARCHAR(200),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  remarks TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_store_items_name ON store_items (LOWER(name));

CREATE TABLE IF NOT EXISTS store_purchases (
  id BIGSERIAL PRIMARY KEY,
  purchase_no VARCHAR(40) UNIQUE NOT NULL,
  session VARCHAR(50),
  purchase_date DATE NOT NULL,
  supplier_id BIGINT REFERENCES store_suppliers(id),
  supplier_name VARCHAR(200) NOT NULL,
  supplier_phone VARCHAR(50), supplier_address TEXT, supplier_gstin VARCHAR(30),
  bill_no VARCHAR(80),
  ordered_by VARCHAR(150),              -- who ordered it
  received_by VARCHAR(150),             -- who received the goods
  received_date DATE,
  paid_by VARCHAR(150),                 -- who gave the payment
  payment_mode VARCHAR(30),
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax NUMERIC(12,2) NOT NULL DEFAULT 0,
  other_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remarks TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_store_purchases_date ON store_purchases (purchase_date DESC);
CREATE INDEX IF NOT EXISTS ix_store_purchases_supplier ON store_purchases (supplier_id);

CREATE TABLE IF NOT EXISTS store_purchase_items (
  id BIGSERIAL PRIMARY KEY,
  purchase_id BIGINT NOT NULL REFERENCES store_purchases(id) ON DELETE CASCADE,
  item_id BIGINT NOT NULL REFERENCES store_items(id),
  item_name VARCHAR(200) NOT NULL,
  category VARCHAR(80), unit VARCHAR(40),
  quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
  rate NUMERIC(12,2) NOT NULL CHECK (rate >= 0),
  amount NUMERIC(12,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_store_purchase_items_purchase ON store_purchase_items (purchase_id);

CREATE TABLE IF NOT EXISTS store_payments (
  id BIGSERIAL PRIMARY KEY,
  purchase_id BIGINT NOT NULL REFERENCES store_purchases(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL,
  mode VARCHAR(30),
  ref_no VARCHAR(80),
  paid_by VARCHAR(150),
  remarks TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_store_payments_purchase ON store_payments (purchase_id);
CREATE INDEX IF NOT EXISTS ix_store_payments_date ON store_payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS store_issues (
  id BIGSERIAL PRIMARY KEY,
  issue_no VARCHAR(40) UNIQUE NOT NULL,
  session VARCHAR(50),
  issue_date DATE NOT NULL,
  issue_to_type VARCHAR(20) NOT NULL CHECK (issue_to_type IN ('staff', 'department', 'class', 'other')),
  issue_to_name VARCHAR(200) NOT NULL,
  issued_by VARCHAR(150), received_by VARCHAR(150),
  purpose TEXT, remarks TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_store_issues_date ON store_issues (issue_date DESC);

CREATE TABLE IF NOT EXISTS store_issue_items (
  id BIGSERIAL PRIMARY KEY,
  issue_id BIGINT NOT NULL REFERENCES store_issues(id) ON DELETE CASCADE,
  item_id BIGINT NOT NULL REFERENCES store_items(id),
  item_name VARCHAR(200) NOT NULL,
  unit VARCHAR(40),
  quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS ix_store_issue_items_issue ON store_issue_items (issue_id);

CREATE TABLE IF NOT EXISTS store_stock_log (
  id BIGSERIAL PRIMARY KEY,
  item_id BIGINT NOT NULL REFERENCES store_items(id),
  txn_type VARCHAR(10) NOT NULL CHECK (txn_type IN ('in', 'out')),
  reason VARCHAR(30) NOT NULL CHECK (reason IN
    ('purchase', 'issue', 'opening', 'damaged', 'lost', 'adjustment', 'cancelled_purchase', 'cancelled_issue')),
  quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
  balance_after NUMERIC(12,2) NOT NULL,
  txn_date DATE NOT NULL,
  rate NUMERIC(12,2),
  ref_no VARCHAR(60),
  party VARCHAR(200),
  remarks TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_store_stock_log_item ON store_stock_log (item_id, txn_date DESC);
CREATE INDEX IF NOT EXISTS ix_store_stock_log_date ON store_stock_log (txn_date DESC);
