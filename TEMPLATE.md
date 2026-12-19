# Making a new app from app-template

About 20 minutes the first time. You need: a GitHub account, a free Cloudflare account, and
**Node 18+** on your computer (`node -v` to check; install from https://nodejs.org if missing).

The app works in **preview mode** right after step 2 (saves stay on that phone), so you can design it
before the backend exists. Steps 3–7 add the shared database, PIN and notifications.

In the commands below, replace:

| Placeholder  | Example          | What it is                                         |
|--------------|------------------|----------------------------------------------------|
| `My App`     | `Gym Log`        | Display name (header, Home Screen, notifications)  |
| `my-app`     | `gym-log`        | Slug: lower-case, digits, dashes. Also the repo name |
| `<user>`     | `masontyndall22` | Your GitHub username                               |

---

## 1. Create the repo from the template

(One time only, already done if the green **Use this template** button shows: on
https://github.com/masontyndall22/app-template go to **Settings → General** and tick
**Template repository**.)

1. Open https://github.com/masontyndall22/app-template and click **Use this template → Create a new repository**.
2. Name it `my-app`, choose **Public** (free GitHub Pages needs a public repo; nothing secret is ever
   in the code), click **Create repository**.
3. On your computer:
   ```
   cd ~/Projects                      # or wherever you keep code
   git clone https://github.com/<user>/my-app.git
   cd my-app
   ```

## 2. Rename it and turn on GitHub Pages

```
bash scripts/rename.sh "My App" my-app <user>
```

That swaps the placeholder name everywhere it's needed (title, manifest, storage prefix, service
worker cache, Worker and database names, allowed origin). Then:

1. Open `manifest.json` and replace the `REPLACE_ME` description with one line about the app.
2. Optional: new icons from one square picture: `pip3 install pillow` then
   `python3 scripts/make-icons.py path/to/logo.png`.
3. Fill in `APP.md` (what the app is for). Future Claude chats read it.
4. Push:
   ```
   git add -A
   git commit -m "Rename to My App"
   git push
   ```
5. On GitHub: repo **Settings → Pages → Build and deployment → Source: Deploy from a branch →
   Branch: `main`, folder `/ (root)` → Save.** After a minute the app is at
   `https://<user>.github.io/my-app/`.

Preview mode is now live. Stop here if you only want to try the design.

## 3. Create the Cloudflare database

```
cd worker
npx wrangler login                                       # opens the browser once
npx wrangler d1 create my-app-db
```

It prints a block containing `database_id = "…"`. Open `worker/wrangler.toml` and paste that value
over `REPLACE_ME` in `database_id`. Check `ALLOWED_ORIGINS` reads `"https://<user>.github.io"` with
**no** `/my-app/` path and no trailing slash. Then create the tables:

```
npx wrangler d1 execute my-app-db --remote --file=schema.sql
```

## 4. Make the push keys and set the secrets

```
node gen-vapid.mjs
```

It prints `VAPID_PUBLIC_KEY = …` and `VAPID_PRIVATE_KEY = …`. Keep that terminal open. Now set three
secrets; each command asks you to paste or type the value (it's never saved in a file):

```
npx wrangler secret put APP_PIN              # the PIN friends type to save; letters/numbers, case-sensitive
npx wrangler secret put VAPID_PUBLIC_KEY     # paste the public key
npx wrangler secret put VAPID_PRIVATE_KEY    # paste the private key
```

(The first `secret put` may ask to create the Worker: answer **yes**.)

## 5. Deploy the Worker

```
npx wrangler deploy
```

It prints the Worker URL, like `https://my-app-api.<your-subdomain>.workers.dev`. Check it: opening
that URL in a browser shows `{"ok":true,"app":"My App"}`.

## 6. Point the app at the Worker

Open `js/config.js` and set:

```js
export const API_BASE = 'https://my-app-api.<your-subdomain>.workers.dev';
export const VAPID_PUBLIC_KEY = '<the public key from step 4>';
```

Bump `VERSION` in `sw.js` (`my-app-v1` → `my-app-v2`), then:

```
cd ..
git add -A
git commit -m "Connect to the Worker"
git push
```

## 7. On each phone

1. Open `https://<user>.github.io/my-app/`.
2. **iPhone:** Safari → Share → **Add to Home Screen**, then open it from the Home Screen (needed for
   notifications; iOS 16.4+). **Android:** Chrome → Install app (optional).
3. Tap the bell (top right): enter your name and the PIN, tap **Turn on** for notifications, then
   **Send a test**.

Done. To change the PIN later: `cd worker && npx wrangler secret put APP_PIN` (no redeploy), then
enter the new one on each phone.

---

## Building features with Claude

Open a new Claude chat (or Claude Code on the repo) and paste the prompt from
[`docs/NEW-APP-PROMPT.md`](docs/NEW-APP-PROMPT.md). `CLAUDE.md` tells Claude the rules and has recipes
for adding a field, an entity, a tab, a migration and a push notification.

## Changing the database later

Never re-run `schema.sql` on a database with data. Add a numbered file in `worker/migrations/` (see
the README there) and run it once:

```
cd worker
npx wrangler d1 execute my-app-db --remote --file=migrations/0002_something.sql
npx wrangler deploy
```

Run the migration **before** `deploy`, then push the front end.

---

## Pulling template improvements into an app

When the shared shell gets better in app-template (a push fix, a nicer settings sheet), pull it into
each app. The template is a separate repo with its own history, so don't `git merge` it. Copy the
shell files instead; the script does that:

```
cd ~/Projects/my-app
git status                                   # start with nothing uncommitted
bash scripts/pull-shell.sh                   # 1. lists shell files that differ from the template
bash scripts/pull-shell.sh --diff            # 2. shows the exact changes (optional)
bash scripts/pull-shell.sh --apply           # 3. copies the template's versions in, no commit
git diff                                     # read it
```

Then check the **Shell changelog** below for anything extra (a new `config.js` value, a migration),
bump `VERSION` in `sw.js`, test, and:

```
git add -A
git commit -m "Pull shell updates from app-template"
git push
cd worker && npx wrangler deploy             # only if a worker/src/ file changed
```

app-template is private, so the first `git fetch` may ask you to sign in to GitHub; your usual git
sign-in works (or run `gh auth login` once). Making app-template public in its Settings also works:
nothing secret is in it.

Undo before committing: `git checkout HEAD -- .` (throws away all uncommitted changes).

**What gets copied:** only the files in `scripts/shell-files.txt` (marked `SHELL FILE` at the top).
Your `config.js`, `state.js`, pages, `wrangler.toml`, `schema.sql` and migrations are never touched.

**Mixed files** (`index.html`, `styles.css`, `sw.js`, `js/app.js`) hold both shell and app parts, so
they're never copied. To see what changed in them:

```
git fetch template
git log --oneline template/main -- index.html styles.css sw.js js/app.js
git show <commit-id>
```

and copy the relevant part by hand, or paste the `git show` output into Claude and ask it to apply
the same change to your file.

**Single fix alternative:** for one small template commit, `git fetch template` then
`git cherry-pick <commit-id>` often applies cleanly. If it conflicts, `git cherry-pick --abort` and use
the script.

**Improving the shell:** make the change in app-template first (then pull it into each app), or if
you fixed it inside an app, copy the same shell file into app-template and commit it there.

---

## Shell changelog

Newest first. Each entry says what to do after `pull-shell.sh --apply`.

- **v1** (2026-12-10): first version, from Caffiend. Nothing extra.

<!-- Template maintainers: add an entry for every shell change. Mention any new js/config.js export,
     wrangler.toml var, secret, or push_subs schema change apps must add by hand. -->
