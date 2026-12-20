-- 0004_recipe_tags.sql: optional tags on recipes, such as Blackstone or Crockpot (app v13).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0004_recipe_tags.sql
ALTER TABLE recipes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
