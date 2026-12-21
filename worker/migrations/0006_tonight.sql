-- 0006_tonight.sql: places to order from or go out to, and the "Don't feel like cooking?" swipe (app v20).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0006_tonight.sql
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
