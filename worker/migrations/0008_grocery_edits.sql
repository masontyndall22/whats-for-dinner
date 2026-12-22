-- 0008_grocery_edits.sql: amounts changed by hand, and things left off the grocery list (app v26).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0008_grocery_edits.sql
CREATE TABLE IF NOT EXISTS grocery_edits (
  item_key    TEXT PRIMARY KEY,                 -- "butter|2 sticks", or "meal:12:4|butter"; "2|" in front for group 2
  group_id    INTEGER NOT NULL DEFAULT 1,
  amount      TEXT,                             -- what to get instead; NULL = left off the list
  updated_at  TEXT NOT NULL
);
