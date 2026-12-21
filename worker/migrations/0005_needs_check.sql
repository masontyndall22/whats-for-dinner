-- 0005_needs_check.sql: marks recipes shared from the iPhone share menu until someone has looked them over (app v17).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0005_needs_check.sql
ALTER TABLE recipes ADD COLUMN needs_check INTEGER NOT NULL DEFAULT 0;
