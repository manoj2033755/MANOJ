CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS measurements (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  age INTEGER,
  sex VARCHAR(20),
  height_cm NUMERIC(6,2),
  weight_kg NUMERIC(6,2),
  heart_rate_bpm INTEGER,
  breathing_rate INTEGER,
  systolic_mmhg INTEGER,
  diastolic_mmhg INTEGER,
  spo2_percent NUMERIC(5,2),
  temperature_c NUMERIC(4,1),
  symptoms TEXT
);

CREATE INDEX IF NOT EXISTS idx_measurements_user_time
  ON measurements(user_id, recorded_at DESC);
