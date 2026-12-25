-- Telemetry event stream + lightweight founder CRM metadata for /admin

CREATE TABLE IF NOT EXISTS telemetry_events (
  event_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  session_id TEXT,
  anonymous_session_id TEXT,
  event_name TEXT NOT NULL,
  screen TEXT,
  client_seq INTEGER NOT NULL DEFAULT 0,
  client_ts INTEGER NOT NULL,
  meta_json TEXT,
  country TEXT,
  device_summary TEXT,
  referrer_source TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS visitor_profiles (
  visitor_id TEXT PRIMARY KEY,
  anonymous_session_id TEXT,
  email TEXT,
  tag TEXT NOT NULL DEFAULT 'none',
  admin_note TEXT,
  country TEXT,
  device_summary TEXT,
  referrer_source TEXT,
  event_count INTEGER NOT NULL DEFAULT 0,
  last_event_name TEXT,
  last_event_at TEXT,
  furthest_stage TEXT NOT NULL DEFAULT 'landing',
  furthest_stage_rank INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telemetry_visitor_id ON telemetry_events(visitor_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_session_id ON telemetry_events(session_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_anon_session_id ON telemetry_events(anonymous_session_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_event_name ON telemetry_events(event_name);
CREATE INDEX IF NOT EXISTS idx_telemetry_created_at ON telemetry_events(created_at);
CREATE INDEX IF NOT EXISTS idx_visitor_profiles_updated_at ON visitor_profiles(updated_at);
CREATE INDEX IF NOT EXISTS idx_visitor_profiles_email ON visitor_profiles(email);
CREATE INDEX IF NOT EXISTS idx_visitor_profiles_anon_id ON visitor_profiles(anonymous_session_id);
