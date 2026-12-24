-- 0009_no_swipe.sql: "Exclude from the swipe deck" on a recipe, for sides, desserts and the like (app v33).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0009_no_swipe.sql
ALTER TABLE recipes ADD COLUMN no_swipe INTEGER NOT NULL DEFAULT 0;
