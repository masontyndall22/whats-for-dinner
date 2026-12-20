-- 0003_swipe_invites.sql: invites to swipe, and who has seen each match (app v11).
-- Run once, BEFORE deploying the Worker:
--   npx wrangler d1 execute whats-for-dinner-db --remote --file=migrations/0003_swipe_invites.sql
ALTER TABLE votes ADD COLUMN seen INTEGER NOT NULL DEFAULT 0;
UPDATE votes SET seen = 1;
CREATE TABLE IF NOT EXISTS rounds (
  group_id    INTEGER PRIMARY KEY,
  host        TEXT    NOT NULL,
  host_name   TEXT    NOT NULL,
  picks       TEXT    NOT NULL DEFAULT '[]',
  status      TEXT    NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'open')),
  deck        TEXT    NOT NULL DEFAULT '[]',
  started_at  TEXT    NOT NULL
);
