-- VisaTrial D1 initial schema

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  credits_remaining INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'free',
  referral_code TEXT UNIQUE NOT NULL,
  referred_by TEXT,
  magic_token TEXT,
  magic_token_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  anonymous_session_id TEXT NOT NULL,
  user_id TEXT,
  intake_json TEXT NOT NULL,
  risk_flag TEXT,
  officer_mode TEXT NOT NULL DEFAULT 'standard',
  input_mode TEXT NOT NULL DEFAULT 'voice',
  stage TEXT NOT NULL DEFAULT 'free_q1_q3',
  status TEXT NOT NULL DEFAULT 'active',
  current_turn INTEGER NOT NULL DEFAULT 0,
  turns_json TEXT NOT NULL DEFAULT '[]',
  verdict_json TEXT,
  readiness_score INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL,
  email TEXT NOT NULL,
  user_id TEXT,
  session_id TEXT,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  credits_granted INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  raw_payload TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_leads (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  anonymous_session_id TEXT,
  intake_json TEXT,
  risk_flag TEXT,
  appointment_window TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  referred_email TEXT NOT NULL,
  payment_id TEXT UNIQUE NOT NULL,
  commission_amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_anonymous_session_id ON sessions(anonymous_session_id);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON payments(reference);
CREATE INDEX IF NOT EXISTS idx_email_leads_email ON email_leads(email);
