-- Full CURRENT database schema (Cloudflare D1, which is SQLite). FRESH INSTALL ONLY.
-- Apply to a brand-new database with:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=schema.sql
-- An existing database never re-runs this file: changes go in migrations/ (see migrations/README.md),
-- and this file is updated in the same commit so it always describes the latest shape.

-- Groups: each has its own PIN and sees only its own kitchen. Group 1 is the owner's (worker/src/groups.js).
CREATE TABLE IF NOT EXISTS groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  code_hash   TEXT    NOT NULL UNIQUE,          -- SHA-256 of the PIN; the PIN itself is never stored
  import_day  TEXT    NOT NULL DEFAULT '',
  import_n    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL
);
INSERT OR IGNORE INTO groups (id, name, code_hash, created_at) VALUES (1, 'Home', 'uses APP_PIN', '2026-12-20T00:00:00.000Z');
-- Wrong PINs per network address per hour, to stop guessing. Old rows are deleted as new ones arrive.
CREATE TABLE IF NOT EXISTS wrong_pins (
  who         TEXT    NOT NULL,
  hour        TEXT    NOT NULL,
  n           INTEGER NOT NULL,
  PRIMARY KEY (who, hour)
);

CREATE TABLE IF NOT EXISTS recipes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL DEFAULT 1,
  title       TEXT    NOT NULL,
  title_key   TEXT    NOT NULL UNIQUE,          -- lower-case, single-spaced, "2|" in front for group 2: refuses duplicates in a group
  source_url  TEXT    NOT NULL DEFAULT '',      -- where it was imported from
  servings    INTEGER,                          -- NULL when the recipe doesn't say
  minutes     INTEGER,                          -- total time; NULL when unknown
  ingredients TEXT    NOT NULL DEFAULT '[]',    -- JSON array of lines, exactly as the recipe writes them
  steps       TEXT    NOT NULL DEFAULT '[]',    -- JSON array of steps
  note        TEXT    NOT NULL DEFAULT '',
  tags        TEXT    NOT NULL DEFAULT '[]',    -- JSON array, e.g. ["Blackstone"]; optional
  needs_check INTEGER NOT NULL DEFAULT 0,       -- 1 = saved from the share menu and not looked over yet
  no_swipe    INTEGER NOT NULL DEFAULT 0,       -- 1 = left out of the swipe deck (sides, desserts)
  -- What swiping remembers from week to week (js/match.js, rollover):
  carry       INTEGER NOT NULL DEFAULT 0,       -- 1 = last week's backup, so it goes to the front of the deck
  seen        INTEGER NOT NULL DEFAULT 0,       -- 1 = both people have swiped it (or it was cooked); 0 = new
  passes      INTEGER NOT NULL DEFAULT 0,       -- weeks in a row everyone passed
  last_week   INTEGER NOT NULL DEFAULT 0,       -- week number it was last on the menu; 0 = never
  back_week   INTEGER NOT NULL DEFAULT 0,       -- sits out of the deck until this week number
  image_at    TEXT    NOT NULL DEFAULT '',      -- when the photo was saved; '' means no photo
  added_by    TEXT    NOT NULL DEFAULT '',
  -- A copy of another group's recipe (worker/src/sends.js). NULL and '' on a group's own recipes.
  source_id   INTEGER,                          -- the recipe it was copied from; that one may be gone
  source_group INTEGER,                         -- whose it was
  copied_at   TEXT    NOT NULL DEFAULT '',      -- when it was last copied; updated_at is later once it's been edited
  created_on  TEXT    NOT NULL,                 -- YYYY-MM-DD, kept on edit
  updated_at  TEXT    NOT NULL                  -- ISO timestamp
);

CREATE INDEX IF NOT EXISTS recipes_group ON recipes (group_id);
CREATE INDEX IF NOT EXISTS recipes_source ON recipes (source_id);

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
  seen        INTEGER NOT NULL DEFAULT 0,       -- 1 = this person has been shown the match
  updated_at  TEXT    NOT NULL,
  PRIMARY KEY (recipe_id, voter)
);
-- This week's invite to swipe, one per group (worker/src/rounds.js). "Start a new week" removes it.
CREATE TABLE IF NOT EXISTS rounds (
  group_id    INTEGER PRIMARY KEY,
  host        TEXT    NOT NULL,                 -- who started it: their name, lower-case
  host_name   TEXT    NOT NULL,
  picks       TEXT    NOT NULL DEFAULT '[]',    -- recipe ids the host picked
  status      TEXT    NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'open')),
  deck        TEXT    NOT NULL DEFAULT '[]',    -- recipe ids in card order, dealt when it opens
  started_at  TEXT    NOT NULL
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
  name        TEXT PRIMARY KEY,                 -- 'dinners' a week needs, 'week' number; "2|" in front for group 2
  value       TEXT NOT NULL
);

-- The grocery list itself is worked out on the phone from plan + recipes. Only ticks, edits and extras are stored.
CREATE TABLE IF NOT EXISTS grocery_checks (
  item_key    TEXT PRIMARY KEY,                 -- "milk|1½ cups", or "extra:12"; "2|" in front for group 2
  group_id    INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grocery_edits (
  item_key    TEXT PRIMARY KEY,                 -- "butter|2 sticks", or "meal:12:4|butter"; "2|" in front for group 2
  group_id    INTEGER NOT NULL DEFAULT 1,
  amount      TEXT,                             -- what to get instead; NULL = left off the list
  updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grocery_extras (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL DEFAULT 1,
  title       TEXT    NOT NULL,                 -- things no recipe asks for, e.g. "Paper towels"
  added_by    TEXT    NOT NULL DEFAULT '',
  updated_at  TEXT    NOT NULL
);

-- "Don't feel like cooking?" (worker/src/places.js, worker/src/tonight.js). Separate from the weekly recipe swipe.
CREATE TABLE IF NOT EXISTS places (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  name_key    TEXT    NOT NULL,                 -- lower-case, single-spaced: refuses duplicates in a group
  cuisine     TEXT    NOT NULL DEFAULT '',
  price       INTEGER CHECK (price IS NULL OR price BETWEEN 1 AND 3),  -- $, $$, $$$
  away        INTEGER CHECK (away IS NULL OR away IN (5, 10, 15, 30)),  -- minutes away
  url         TEXT    NOT NULL DEFAULT '',      -- where to order, http or https only
  ways        TEXT    NOT NULL DEFAULT '[]',    -- JSON array of Takeout, Delivery, Dine in; empty = any
  last_on     TEXT    NOT NULL DEFAULT '',      -- the last night it won, YYYY-MM-DD
  added_by    TEXT    NOT NULL DEFAULT '',
  updated_at  TEXT    NOT NULL,
  UNIQUE (group_id, name_key)
);
-- Tonight's swipe, one per group. Starting on a later night replaces it.
CREATE TABLE IF NOT EXISTS tonight (
  group_id    INTEGER PRIMARY KEY,
  night       TEXT    NOT NULL,                 -- YYYY-MM-DD on the phone that started it; runs until 4 am
  mode        TEXT    NOT NULL DEFAULT 'any' CHECK (mode IN ('any', 'in', 'out')),
  host        TEXT    NOT NULL,                 -- who started it: their name, lower-case
  host_name   TEXT    NOT NULL,
  picks       TEXT    NOT NULL DEFAULT '[]',    -- place ids the host picked
  status      TEXT    NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'open')),
  deck        TEXT    NOT NULL DEFAULT '[]',    -- place ids in card order, dealt when it opens
  dropped     TEXT    NOT NULL DEFAULT '[]',    -- winners turned down with "Not that one"
  winner      INTEGER,                          -- the place chosen; NULL until there is one
  started_at  TEXT    NOT NULL
);
CREATE TABLE IF NOT EXISTS tonight_votes (
  place_id    INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  voter       TEXT    NOT NULL,                 -- the name in Settings, lower-case
  vote        INTEGER NOT NULL CHECK (vote BETWEEN 0 AND 1),
  PRIMARY KEY (place_id, voter)
);

-- Recipes one group has shared with another (worker/src/sends.js). One row per recipe per group;
-- sharing it again reuses the row.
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

-- SHELL TABLE: web push subscriptions, one row per phone. Keep in every app.
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint    TEXT PRIMARY KEY,                 -- the browser's push URL
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  group_id    INTEGER NOT NULL DEFAULT 0,   -- app column: whose notifications this phone gets; 0 = none yet
  created_at  TEXT NOT NULL
);
