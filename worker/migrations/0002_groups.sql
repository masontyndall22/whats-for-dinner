-- 0002_groups.sql: separate groups, each with its own PIN (app v6).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0002_groups.sql
-- Everything already saved becomes group 1, which keeps using the APP_PIN secret.
ALTER TABLE recipes        ADD COLUMN group_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE grocery_checks ADD COLUMN group_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE grocery_extras ADD COLUMN group_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE push_subs      ADD COLUMN group_id INTEGER NOT NULL DEFAULT 0;
UPDATE push_subs SET group_id = 1;
CREATE INDEX IF NOT EXISTS recipes_group ON recipes (group_id);
CREATE TABLE IF NOT EXISTS groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  code_hash   TEXT    NOT NULL UNIQUE,
  import_day  TEXT    NOT NULL DEFAULT '',
  import_n    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL
);
INSERT OR IGNORE INTO groups (id, name, code_hash, created_at) VALUES (1, 'Home', 'uses APP_PIN', '2026-12-20T00:00:00.000Z');
CREATE TABLE IF NOT EXISTS wrong_pins (
  who         TEXT    NOT NULL,
  hour        TEXT    NOT NULL,
  n           INTEGER NOT NULL,
  PRIMARY KEY (who, hour)
);
