-- Backend toggle table for AI model tier ('free' by default; set to 'paid' to enable paid OpenRouter models)

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO app_settings (key, value, updated_at)
VALUES ('ai_model_tier', 'free', '2026-12-23T00:00:00Z');
