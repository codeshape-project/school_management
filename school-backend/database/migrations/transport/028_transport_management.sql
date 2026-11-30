-- Transport management
--   vehicles, routes + stops (with monthly fee), student allotments (month-wise fee),
--   fee receipts and repair / maintenance log.
-- New tables use the "tr_" prefix. The old generic tables
-- (transport_allotments, conveyance_students, ...) are left untouched.

CREATE TABLE IF NOT EXISTS tr_counters (
  key   TEXT PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION tr_next_no(counter_key TEXT, prefix TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  INSERT INTO tr_counters(key, value) VALUES (counter_key, 1)
  ON CONFLICT (key) DO UPDATE SET value = tr_counters.value + 1
  RETURNING value INTO n;
  RETURN prefix || LPAD(n::TEXT, 6, '0');
END; $$;

/* ---------------- vehicles ---------------- */
CREATE TABLE IF NOT EXISTS tr_vehicles (
  id               BIGSERIAL PRIMARY KEY,
  vehicle_no       VARCHAR(40)  NOT NULL,
  vehicle_type     VARCHAR(40)  NOT NULL DEFAULT 'Bus',
  model            VARCHAR(120),
  capacity         INTEGER      NOT NULL CHECK (capacity > 0),
  driver_name      VARCHAR(160),
  driver_phone     VARCHAR(40),
  driver_license   VARCHAR(60),
  conductor_name   VARCHAR(160),
  conductor_phone  VARCHAR(40),
  insurance_expiry DATE,
  fitness_expiry   DATE,
  permit_expiry    DATE,
  status           VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by       BIGINT REFERENCES users(id),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS tr_vehicles_no_uq ON tr_vehicles (UPPER(vehicle_no));

/* ---------------- routes and stops ---------------- */
CREATE TABLE IF NOT EXISTS tr_routes (
  id         BIGSERIAL PRIMARY KEY,
  route_no   VARCHAR(20)  UNIQUE NOT NULL,
  name       VARCHAR(160) NOT NULL,
  vehicle_id BIGINT REFERENCES tr_vehicles(id),
  status     VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS tr_routes_name_uq ON tr_routes (UPPER(name));

CREATE TABLE IF NOT EXISTS tr_stops (
  id          BIGSERIAL PRIMARY KEY,
  route_id    BIGINT       NOT NULL REFERENCES tr_routes(id) ON DELETE CASCADE,
  stop_name   VARCHAR(160) NOT NULL,
  monthly_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  sort_order  INTEGER      NOT NULL DEFAULT 0,
  status      VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (route_id, stop_name)
);

/* ---------------- allotments ---------------- */
CREATE TABLE IF NOT EXISTS tr_allotments (
  id                BIGSERIAL PRIMARY KEY,
  allotment_no      VARCHAR(20) UNIQUE NOT NULL,
  student_id        BIGINT NOT NULL REFERENCES students(id),
  student_name      VARCHAR(200) NOT NULL,
  student_record_no VARCHAR(80),
  admission_no      VARCHAR(100),
  computer_id       VARCHAR(80),
  class_name        VARCHAR(100),
  section           VARCHAR(50),
  father_name       VARCHAR(200),
  phone             VARCHAR(50),
  address           TEXT,
  siblings          VARCHAR(200),
  session           VARCHAR(50) NOT NULL,
  route_id          BIGINT NOT NULL REFERENCES tr_routes(id),
  stop_id           BIGINT NOT NULL REFERENCES tr_stops(id),
  vehicle_id        BIGINT NOT NULL REFERENCES tr_vehicles(id),
  return_vehicle_id BIGINT REFERENCES tr_vehicles(id),
  seat_no           VARCHAR(20),
  allot_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_from        DATE,
  valid_to          DATE,
  remarks           TEXT,
  status            VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_on      DATE,
  cancel_reason     TEXT,
  created_by        BIGINT REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- one active allotment per student per session, one student per seat per vehicle
CREATE UNIQUE INDEX IF NOT EXISTS tr_allot_student_session_uq
  ON tr_allotments (student_id, session) WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS tr_allot_seat_uq
  ON tr_allotments (vehicle_id, session, UPPER(seat_no)) WHERE status = 'active' AND seat_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS tr_allot_session_idx ON tr_allotments (session, status);

/* month 1 = April ... 12 = March */
CREATE TABLE IF NOT EXISTS tr_allotment_months (
  id           BIGSERIAL PRIMARY KEY,
  allotment_id BIGINT NOT NULL REFERENCES tr_allotments(id) ON DELETE CASCADE,
  month_no     SMALLINT NOT NULL CHECK (month_no BETWEEN 1 AND 12),
  amount       NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  concession   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (concession >= 0),
  CHECK (concession <= amount),
  UNIQUE (allotment_id, month_no)
);

/* ---------------- fee receipts ---------------- */
CREATE TABLE IF NOT EXISTS tr_payments (
  id             BIGSERIAL PRIMARY KEY,
  receipt_no     VARCHAR(20) UNIQUE NOT NULL,
  allotment_id   BIGINT NOT NULL REFERENCES tr_allotments(id),
  paid_on        DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode   VARCHAR(40) NOT NULL DEFAULT 'Cash',
  reference_no   VARCHAR(120),
  total          NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  remarks        TEXT,
  status         VARCHAR(20) NOT NULL DEFAULT 'received' CHECK (status IN ('received','cancelled')),
  cancelled_on   DATE,
  cancel_reason  TEXT,
  created_by     BIGINT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tr_payments_date_idx ON tr_payments (paid_on);

-- a month is "paid" while it has a row here (cancelling a receipt removes its rows)
CREATE TABLE IF NOT EXISTS tr_payment_items (
  id         BIGSERIAL PRIMARY KEY,
  payment_id BIGINT NOT NULL REFERENCES tr_payments(id) ON DELETE CASCADE,
  month_id   BIGINT NOT NULL REFERENCES tr_allotment_months(id) ON DELETE CASCADE,
  amount     NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  UNIQUE (month_id)
);

/* ---------------- repair and maintenance ---------------- */
CREATE TABLE IF NOT EXISTS tr_maintenance (
  id            BIGSERIAL PRIMARY KEY,
  record_no     VARCHAR(20) UNIQUE NOT NULL,
  vehicle_id    BIGINT NOT NULL REFERENCES tr_vehicles(id),
  service_date  DATE NOT NULL,
  kind          VARCHAR(40) NOT NULL DEFAULT 'Repair',
  description   TEXT,
  vendor        VARCHAR(160),
  cost          NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  next_due_date DATE,
  created_by    BIGINT REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tr_maintenance_vehicle_idx ON tr_maintenance (vehicle_id, service_date);
