-- 0007_sends.sql: recipes one group has shared with another, and where a copy came from (app v22).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0007_sends.sql
CREATE TABLE IF NOT EXISTS sends (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id   INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,  -- the sender's own recipe
  from_group  INTEGER NOT NULL,
  to_group    INTEGER NOT NULL,
  from_name   TEXT    NOT NULL DEFAULT '',      -- who sent it
  status      TEXT    NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done')),  -- done = they added it or said no
  created_at  TEXT    NOT NULL,                 -- last sent, or last added: edits after this are changes they don't have
  UNIQUE (recipe_id, to_group)
);
CREATE INDEX IF NOT EXISTS sends_to ON sends (to_group);
CREATE INDEX IF NOT EXISTS sends_from ON sends (from_group);
ALTER TABLE recipes ADD COLUMN source_id INTEGER;
ALTER TABLE recipes ADD COLUMN source_group INTEGER;
ALTER TABLE recipes ADD COLUMN copied_at TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS recipes_source ON recipes (source_id);
