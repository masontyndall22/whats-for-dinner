-- Full CURRENT database schema (Cloudflare D1, which is SQLite). FRESH INSTALL ONLY.
-- Apply to a brand-new database with:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=schema.sql
-- An existing database never re-runs this file: changes go in migrations/ (see migrations/README.md),
-- and this file is updated in the same commit so it always describes the latest shape.

CREATE TABLE IF NOT EXISTS recipes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  title_key   TEXT    NOT NULL UNIQUE,          -- lower-case, single-spaced: the database refuses duplicates
  source_url  TEXT    NOT NULL DEFAULT '',      -- where it was imported from
  servings    INTEGER,                          -- NULL when the recipe doesn't say
  minutes     INTEGER,                          -- total time; NULL when unknown
  ingredients TEXT    NOT NULL DEFAULT '[]',    -- JSON array of lines, exactly as the recipe writes them
  steps       TEXT    NOT NULL DEFAULT '[]',    -- JSON array of steps
  note        TEXT    NOT NULL DEFAULT '',
  -- What swiping remembers from week to week (js/match.js, rollover):
  carry       INTEGER NOT NULL DEFAULT 0,       -- 1 = last week's backup, so it goes to the front of the deck
  seen        INTEGER NOT NULL DEFAULT 0,       -- 1 = both people have swiped it (or it was cooked); 0 = new
  passes      INTEGER NOT NULL DEFAULT 0,       -- weeks in a row everyone passed
  last_week   INTEGER NOT NULL DEFAULT 0,       -- week number it was last on the menu; 0 = never
  back_week   INTEGER NOT NULL DEFAULT 0,       -- sits out of the deck until this week number
  image_at    TEXT    NOT NULL DEFAULT '',      -- when the photo was saved; '' means no photo
  added_by    TEXT    NOT NULL DEFAULT '',
  created_on  TEXT    NOT NULL,                 -- YYYY-MM-DD, kept on edit
  updated_at  TEXT    NOT NULL                  -- ISO timestamp
);

-- Photos live in their own table so loading the recipe list never reads them.
CREATE TABLE IF NOT EXISTS recipe_images (
  recipe_id   INTEGER PRIMARY KEY REFERENCES recipes(id) ON DELETE CASCADE,
  data        TEXT    NOT NULL                  -- base64 JPEG, already shrunk by the phone
);

-- This week's meals. One running list: "Start a new week" empties it.
CREATE TABLE IF NOT EXISTS plan (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id   INTEGER NOT NULL UNIQUE REFERENCES recipes(id) ON DELETE CASCADE,
  day         INTEGER CHECK (day IS NULL OR day BETWEEN 0 AND 6),  -- 0 = Sunday; NULL = any day
  servings    INTEGER,                          -- how many to cook for; NULL = as written
  via         TEXT    NOT NULL DEFAULT '',      -- 'match' = added by swiping, '' = added by hand
  added_by    TEXT    NOT NULL DEFAULT '',
  updated_at  TEXT    NOT NULL
);

-- Swipes for the current week. "Start a new week" empties it. 0 = no, 1 = yes, 2 = super like.
CREATE TABLE IF NOT EXISTS votes (
  recipe_id   INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  voter       TEXT    NOT NULL,                 -- the name in Settings, lower-case
  vote        INTEGER NOT NULL CHECK (vote BETWEEN 0 AND 2),
  updated_at  TEXT    NOT NULL,
  PRIMARY KEY (recipe_id, voter)
);
-- How a dish turned out. One row per person per recipe, kept for good.
CREATE TABLE IF NOT EXISTS ratings (
  recipe_id   INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  rater       TEXT    NOT NULL,                 -- the name in Settings, lower-case
  rater_name  TEXT    NOT NULL,                 -- as typed, for display
  stars       INTEGER CHECK (stars IS NULL OR stars BETWEEN 1 AND 5),
  cleanup     INTEGER CHECK (cleanup IS NULL OR cleanup BETWEEN 1 AND 3),  -- 1 easy, 2 medium, 3 hard
  updated_at  TEXT    NOT NULL,
  PRIMARY KEY (recipe_id, rater)
);
CREATE TABLE IF NOT EXISTS settings (
  name        TEXT PRIMARY KEY,                 -- 'dinners' a week needs, 'week' number, 'cards' in this week's deck
  value       TEXT NOT NULL
);

-- The grocery list itself is worked out on the phone from plan + recipes. Only ticks and extras are stored.
CREATE TABLE IF NOT EXISTS grocery_checks (
  item_key    TEXT PRIMARY KEY,                 -- "milk|1½ cups", or "extra:12"
  updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grocery_extras (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,                 -- things no recipe asks for, e.g. "Paper towels"
  added_by    TEXT    NOT NULL DEFAULT '',
  updated_at  TEXT    NOT NULL
);

-- SHELL TABLE: web push subscriptions, one row per phone. Keep in every app.
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint    TEXT PRIMARY KEY,                 -- the browser's push URL
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
