-- Settings module: school profile (name / address / phone / logo) and staff logins.
-- Only NEW tables are created here. Nothing existing is changed or removed.

CREATE TABLE IF NOT EXISTS school_settings (
  id          SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  school_name VARCHAR(200) NOT NULL DEFAULT 'CodeShape Academy',
  address     TEXT         NOT NULL DEFAULT 'BHU, Lanka Varanasi, 221005',
  phone       VARCHAR(100) NOT NULL DEFAULT '',
  logo_data   TEXT,                       -- PNG data URL; NULL = use /images/logo.png
  updated_by  BIGINT,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

INSERT INTO school_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS staff_users (
  id            BIGSERIAL PRIMARY KEY,
  login_id      VARCHAR(60)  NOT NULL,
  name          VARCHAR(150) NOT NULL,
  designation   VARCHAR(100) NOT NULL DEFAULT '',
  mobile        VARCHAR(30)  NOT NULL DEFAULT '',
  password_hash TEXT         NOT NULL,
  -- { "Fee": { "Receipt": "edit", "Fee Dues": "read" }, "Library": { ... } }
  permissions   JSONB        NOT NULL DEFAULT '{}'::jsonb,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_by    BIGINT,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_staff_users_login_id ON staff_users (LOWER(login_id));
