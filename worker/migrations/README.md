# Database migrations

`<db-name>` is the `database_name` in `wrangler.toml` (e.g. `gym-log-db`).

`schema.sql` builds a **brand-new** database. A database that already has data is changed with a
numbered migration file in this folder, run **once** by hand:

```
cd worker
npx wrangler d1 execute <db-name> --remote --file=migrations/0002_add_rating.sql
npx wrangler deploy
```

## Rules

1. **Name:** `NNNN_what_it_does.sql`, numbered after the last one (`0002_…`, `0003_…`). Number 0001 is
   `schema.sql` itself, so the first real migration is `0002`.
2. **Additive only:** `ALTER TABLE … ADD COLUMN`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`.
   Never `DROP` or rename a column that holds data; add a new one and stop using the old one.
3. **New columns need a default or must allow NULL**, because existing rows get them too.
4. **Update `schema.sql` in the same commit** so a fresh install matches an upgraded one.
5. **Run the migration before deploying** the Worker code that uses it (otherwise saves fail with
   "no such column").
6. **Running one twice is harmless but noisy:** `ADD COLUMN` fails with "duplicate column name" and
   changes nothing. Note in the file header which app version it belongs to.
7. Try it locally first: `npx wrangler d1 execute <db-name> --local --file=migrations/0002_….sql`.

## Example file

```sql
-- 0002_add_rating.sql: adds an optional 0.0–10.0 rating to items (app v2).
-- Run once: npx wrangler d1 execute <db-name> --remote --file=migrations/0002_add_rating.sql
ALTER TABLE items ADD COLUMN score10 INTEGER CHECK (score10 IS NULL OR score10 BETWEEN 0 AND 100);
CREATE INDEX IF NOT EXISTS items_score ON items (score10);
```

Store decimals as whole numbers (8.6 → 86) so there's no floating-point drift.
