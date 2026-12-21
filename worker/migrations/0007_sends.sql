-- 0007_sends.sql: recipes one group has shared with another, waiting for an answer (app v22).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0007_sends.sql
CREATE TABLE IF NOT EXISTS sends (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id   INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,  -- the sender's own recipe
  from_group  INTEGER NOT NULL,
  to_group    INTEGER NOT NULL,
  from_name   TEXT    NOT NULL DEFAULT '',      -- who sent it
  created_at  TEXT    NOT NULL,
  UNIQUE (recipe_id, to_group)
);
CREATE INDEX IF NOT EXISTS sends_to ON sends (to_group);
