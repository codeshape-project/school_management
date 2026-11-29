-- Health module: medicine master + stock, stock in/out log, health records (visits)
-- and the medicines given in every visit.
--   medicines            one row per medicine, "quantity" = available stock
--   medicine_stock_log   every stock IN (purchase) and OUT (issued / expired / damaged ...)
--   health_visits        one row every time a student / teacher takes treatment
--   health_visit_items   medicines given in that visit (stock is reduced when saved)

CREATE TABLE IF NOT EXISTS health_counters (
  key TEXT PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION health_next_no(counter_key TEXT, prefix TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  INSERT INTO health_counters(key, value) VALUES (counter_key, 1)
  ON CONFLICT (key) DO UPDATE SET value = health_counters.value + 1
  RETURNING value INTO n;
  RETURN prefix || LPAD(n::TEXT, 6, '0');
END; $$;

CREATE TABLE IF NOT EXISTS medicines (
  id BIGSERIAL PRIMARY KEY,
  med_no VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(80), unit VARCHAR(40), strength VARCHAR(80),
  manufacturer VARCHAR(150), supplier VARCHAR(150),
  batch_no VARCHAR(80), expiry_date DATE, price NUMERIC(10,2),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  remarks TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_medicines_name ON medicines (LOWER(name));

CREATE TABLE IF NOT EXISTS health_visits (
  id BIGSERIAL PRIMARY KEY,
  visit_no VARCHAR(40) UNIQUE NOT NULL,
  person_type VARCHAR(10) NOT NULL CHECK (person_type IN ('student', 'staff')),
  student_id BIGINT REFERENCES students(id),
  staff_id BIGINT REFERENCES staff(id),
  session VARCHAR(50),
  person_name VARCHAR(200) NOT NULL,
  class_name VARCHAR(100),          -- student: class      | staff: department
  section VARCHAR(100),             -- student: section    | staff: designation
  roll_no VARCHAR(40),
  admission_no VARCHAR(100),        -- student: admission no | staff: staff id
  father_name VARCHAR(200), phone VARCHAR(50), blood_group VARCHAR(10),
  visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  visit_time VARCHAR(10),
  problem TEXT NOT NULL,
  temperature VARCHAR(20), diagnosis TEXT, advice TEXT,
  outcome VARCHAR(60), attended_by VARCHAR(100), remarks TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (
    (person_type = 'student' AND student_id IS NOT NULL AND staff_id IS NULL) OR
    (person_type = 'staff'   AND staff_id   IS NOT NULL AND student_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS ix_health_visits_date ON health_visits (visit_date DESC);
CREATE INDEX IF NOT EXISTS ix_health_visits_student ON health_visits (student_id);
CREATE INDEX IF NOT EXISTS ix_health_visits_staff ON health_visits (staff_id);

CREATE TABLE IF NOT EXISTS health_visit_items (
  id BIGSERIAL PRIMARY KEY,
  visit_id BIGINT NOT NULL REFERENCES health_visits(id) ON DELETE CASCADE,
  medicine_id BIGINT NOT NULL REFERENCES medicines(id),
  medicine_name VARCHAR(200) NOT NULL,
  unit VARCHAR(40),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  dosage VARCHAR(150)
);
CREATE INDEX IF NOT EXISTS ix_health_items_visit ON health_visit_items (visit_id);

CREATE TABLE IF NOT EXISTS medicine_stock_log (
  id BIGSERIAL PRIMARY KEY,
  medicine_id BIGINT NOT NULL REFERENCES medicines(id),
  txn_type VARCHAR(10) NOT NULL CHECK (txn_type IN ('in', 'out')),
  reason VARCHAR(20) NOT NULL CHECK (reason IN ('purchase', 'issue', 'cancelled', 'expired', 'damaged', 'adjustment')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  balance_after INTEGER NOT NULL,
  txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
  batch_no VARCHAR(80), expiry_date DATE, price NUMERIC(10,2), supplier VARCHAR(150),
  visit_id BIGINT REFERENCES health_visits(id),
  remarks TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_stock_log_medicine ON medicine_stock_log (medicine_id, txn_date DESC);
CREATE INDEX IF NOT EXISTS ix_stock_log_date ON medicine_stock_log (txn_date DESC);
