# Instructions for Claude

This repo is a small phone app (PWA) built from **app-template**. Read this file first, then `APP.md`
(what this particular app is). `TEMPLATE.md` has the human setup steps.

## The stack (do not change it without being asked)

- **Front end:** vanilla HTML, CSS and JavaScript ES modules. **No build step, no npm packages, no
  framework, no TypeScript.** Files are served as-is by **GitHub Pages** from the repo root.
- **Back end:** one **Cloudflare Worker** (`worker/src/`, no dependencies) with a **D1** (SQLite)
  database bound as `env.DB`.
- **Auth:** none. Reads are public; every write sends a shared **PIN** checked against the Worker
  secret `APP_PIN`. A display **name** (Settings) labels who did what. No accounts.
- **Push:** native Web Push (VAPID + aes128gcm) done with Web Crypto in `worker/src/push.js`.
  No third-party push service.
- **Preview mode:** when `API_BASE` in `js/config.js` is `''`, the app reads `data.json` and saves to
  localStorage only. Every feature must keep working in preview mode.

## Who you're working for

The owner is not a full-time developer. They want:

- **Complete drop-in files**, never fragments or "add this near line 40". When a file changes, give
  the whole file (or commit it).
- **Minimal, additive changes.** Don't refactor, rename or restyle things that weren't asked about.
- **Step-by-step terminal instructions** with exact commands, run from a named folder, for anything
  they must do themselves (D1 migrations, `wrangler deploy`, secrets). They run those, not you.
- Updates delivered as a **pull request** when you have repo access; otherwise list only the changed
  files.
- **Never** overwrite their real `js/config.js` or `worker/wrangler.toml` with placeholder copies, and
  never put a secret (PIN, VAPID private key) in any file.

## File map

```
index.html            all pages (<section data-page>), tab bar, settings sheet       MIXED
styles.css            all styling; theme = :root tokens at the top                   MIXED
sw.js                 offline cache + push display; VERSION + SHELL list             MIXED
manifest.json         install name, colours, icons                                   APP
data.json             sample data for preview mode                                   APP
js/config.js          APP_NAME, PUSH_WHAT_FOR, STORAGE_PREFIX, API_BASE, VAPID key     APP
js/app.js             entry: registers sw, calls each page's init                    MIXED
js/state.js           the example entity's data + actions (items)                    APP
js/pages/list.js      List tab                                                       APP
js/pages/add.js       Add / Edit form                                                APP
js/store.js           state container, phone storage, name/PIN/push state            SHELL
js/api.js             call(method, path, body) + push endpoints                      SHELL
js/push.js            browser push permission/subscribe                              SHELL
js/nav.js             hash tabs (routes come from the tab bar)                       SHELL
js/dom.js             $('name') finds [data-el="name"]; h() builds elements; toast   SHELL
js/format.js          norm, keyOf, localDate, fmtDate, plural                        SHELL
js/pages/settings.js  settings sheet                                                 SHELL
js/pages/alerts.js    bell, banner, notification controls                            SHELL
worker/src/index.js   router: tries each entity's route function in turn             APP
worker/src/items.js   example entity: routes, validation, SQL, push message          APP
worker/src/push.js    push routes, notifyAll(), crypto                               SHELL
worker/src/lib.js     fail(), json(), readBody(), checkPin(), norm/keyOf, CORS       SHELL
worker/schema.sql     full current schema, fresh installs only                       APP
worker/migrations/    numbered one-time upgrades for an existing database            APP
worker/wrangler.toml  Worker name, vars, D1 binding (no secrets)                     APP
```

**SHELL** files are shared by every app; `scripts/shell-files.txt` lists them. Don't put app-specific
logic in them. If an app needs a shell change, say so and suggest making it in app-template too.
**APP** files belong to this app. **MIXED** files have shell parts (settings sheet markup, push
handlers, tab bar) and app parts (pages, theme, VERSION/SHELL list).

## Architecture rules

1. **One writer.** Only `js/store.js` (shell state) and `js/state.js` (app data) call `set()`. Pages
   read with `get()`, react with `subscribe((state, patch) => ...)`, and call actions. Pages never
   call `fetch` directly.
2. **DOM lookups by `data-el`.** Use `$('name')` for `<x data-el="name">`. No ids/classes as hooks.
   Build elements with `h(tag, attrs, ...children)`; never assign untrusted text to `innerHTML`.
3. **The Worker is the source of truth.** It re-validates everything (`clean()`), trims text with
   `norm()`, caps lengths, and enforces uniqueness with a `UNIQUE` column. The front end checks too, for
   fast feedback only.
4. **Writes return the whole list** (`{ok, items, updated}`), so the app updates from one response.
5. **Errors:** Worker throws `fail(status, 'Readable sentence.')`. The app shows `err.message` as-is,
   so write messages for the end user. `401` means wrong PIN: open Settings at the PIN box
   (`showPinField()`).
6. **Push:** after a write, `ctx.waitUntil(notifyAll(env, message, body.endpoint))`. Passing the
   saving phone's endpoint stops it notifying itself.
7. **Numbers:** store decimals as integers (8.6 → 86 in a `score10` column) to avoid float drift.
8. **Dates:** `YYYY-MM-DD` for "the day it happened" (phone's local date), ISO timestamps for
   `updated_at`.
9. **localStorage** goes through `store/read/readJson/storeJson` in `js/store.js`, which prefix keys
   with `STORAGE_PREFIX` so apps on the same github.io domain don't collide.
10. **Phone first:** 44px+ touch targets, respect safe areas (`--sat`, `--sab`), test at 390×844 and
    at iPhone SE 375×667. Honour `prefers-reduced-motion`.

## Shipping checklist (every change)

- [ ] **Bump `VERSION` in `sw.js`** (e.g. `gym-log-v7` → `gym-log-v8`) whenever any front-end file
      changes. Without it, installed phones keep the old version.
- [ ] **New front-end file? Add it to `SHELL` in `sw.js`.** A missing file breaks offline; a listed
      file that doesn't exist breaks the service worker install entirely.
- [ ] **Database change?** New `worker/migrations/NNNN_name.sql` **and** the same change in
      `worker/schema.sql`. Tell the owner to run the migration **before** deploying.
- [ ] **Worker change?** Tell the owner to run `cd worker && npx wrangler deploy`.
- [ ] Still works in **preview mode** (`API_BASE = ''`).
- [ ] Give the owner exact terminal steps for anything they must run, in order.

## Recipes

### Add a field to the existing entity (example: an optional 0–10 rating)

1. `worker/migrations/0002_add_rating.sql`:
   `ALTER TABLE items ADD COLUMN score10 INTEGER CHECK (score10 IS NULL OR score10 BETWEEN 0 AND 100);`
2. `worker/schema.sql`: add the same column to `CREATE TABLE items`.
3. `worker/src/items.js`: validate it in `clean()`, add it to the `INSERT`/`UPDATE` SQL and `.bind()`,
   map it in `toApi()` (`rating: row.score10 == null ? null : row.score10 / 10`).
4. `index.html`: add the input inside `<form data-el="item-form">` with a `data-el`.
5. `js/pages/add.js`: read it in `onSubmit` into `entry`, fill it in `fill()`.
6. `js/pages/list.js`: show it in `row()`.
7. `data.json`: add it to the sample items.
8. Bump `sw.js` VERSION. Owner runs the migration, then `npx wrangler deploy`, then pushes.

### Add a new entity (example: "workouts")

1. **Database:** `migrations/NNNN_workouts.sql` with `CREATE TABLE IF NOT EXISTS workouts (...)`; copy
   it into `schema.sql`. Include `id INTEGER PRIMARY KEY AUTOINCREMENT`, a `*_key UNIQUE` column if
   duplicates should be refused, `created_on`, `updated_at`. For a child of items, add
   `item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE`.
2. **Worker:** copy `worker/src/items.js` to `worker/src/workouts.js`; rename the paths
   (`/api/workouts`), table, columns, `clean()`, `toApi()`, `message()`; export `workoutsRoute`.
   In `worker/src/index.js`: `import { workoutsRoute } from './workouts.js';` and add it to `ROUTES`.
3. **Front-end data:** either extend `js/state.js` with a second list (`workouts: []`, its own
   `workoutsApi`, `loadWorkouts()`, `saveWorkout()`), or for a big entity create `js/workouts-state.js`
   following the same pattern. Add sample data to `data.json` under its own key.
4. **Page:** see "Add a tab". 5. **Shipping checklist.**

### Add a tab / page

1. `index.html`: a `<section class="page" data-page="stats" hidden>` inside `<main>` (copy the
   `page-head` block), and in `<nav class="tabbar">` an
   `<a href="#stats" data-tab="stats"><svg viewBox="0 0 24 24"><path d="..."/></svg><span>Stats</span></a>`.
   The tab bar sizes itself; nav reads routes from it. Keep to 5 tabs at most.
2. `js/pages/stats.js` exporting `initStats()`: wire events, `subscribe()` to the state it shows,
   render once.
3. `js/app.js`: import and call `initStats()` before `initNav()`.
4. `sw.js`: add `'js/pages/stats.js'` to `SHELL`, bump `VERSION`.

### Send a push for a new event

In the Worker route that handles the event, after the write succeeds:

```js
ctx.waitUntil(notifyAll(env, {
  title: 'Short headline',           // e.g. `New PR: ${row.title}`
  body: 'One line of detail',
  url: './#list',                    // the tab to open when tapped
  tag: `workout-${row.id}`,          // same tag replaces an older notification
}, body.endpoint));
```

`sw.js` already shows it and tells open copies of the app to reload data. Push needs the
`VAPID_*` secrets and `VAPID_PUBLIC_KEY` in `js/config.js`. iPhones only get push when the app is
installed to the Home Screen (iOS 16.4+).

### Add a phone-only setting

Add the input to the settings sheet in `index.html`, keep its value with `store('myKey', v)` /
`read('myKey')` from `js/store.js`, and wire it in a page file (not in `settings.js`, which is shell).

### Change the look

Edit the `:root` tokens at the top of `styles.css` (`--accent`, `--accent-rgb`, `--bg`, fonts). Change
`theme_color`/`background_color` in `manifest.json` and `<meta name="theme-color">` to match. New icons:
`python3 scripts/make-icons.py logo.png`. Bump `VERSION`.

## Testing

- Front end: `python3 -m http.server 8080` in the repo root, open http://localhost:8080.
- Worker locally: `cd worker && cp .dev.vars.example .dev.vars` (fill in), then
  `npx wrangler d1 execute <db-name> --local --file=schema.sql` and `npx wrangler dev`.
  Set `API_BASE = 'http://localhost:8787'` temporarily and add `,http://localhost:8080` to
  `ALLOWED_ORIGINS`. Undo both before committing.
- Headless browsers can't register for real push; test delivery on a phone with Settings > Send a test.

## Known gotchas

- **`ALLOWED_ORIGINS` is an origin only**: `https://user.github.io`, never
  `https://user.github.io/my-app/`. A path makes every API call fail with a CORS error.
- GitHub Pages serves the app under `/<repo-name>/`, so all paths in the app are **relative**
  (`js/app.js`, not `/js/app.js`).
- `wrangler secret put` takes effect immediately; no redeploy needed.
- Running a migration twice fails harmlessly ("duplicate column name").
- D1 `RETURNING *` works on `INSERT`/`UPDATE`; use it instead of a second `SELECT`.
- The PIN is a speed bump for friends, not real security. Don't store anything sensitive.
