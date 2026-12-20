# Setting up What’s For Dinner

Do this once, on a computer. You need Node 18+ (`node -v`) and your Cloudflare account.
The code must already be in the `whats-for-dinner` repo.

## 1. Get the code

```
cd ~/Projects
git clone https://github.com/masontyndall22/whats-for-dinner.git
cd whats-for-dinner
```

On GitHub, in the `whats-for-dinner` repo:

1. **Settings → General → Danger Zone → Change visibility → Public.** Free GitHub Pages needs a public repo. No secrets are in the code.
2. **Settings → Pages → Deploy from a branch → `main`, `/ (root)` → Save.**

## 2. Create the database

```
cd worker
npx wrangler login
npx wrangler d1 create whats-for-dinner-db
```

Paste the `database_id` it prints over `REPLACE_ME` in `worker/wrangler.toml`, save, then:

```
npx wrangler d1 execute whats-for-dinner-db --remote --file=schema.sql
```

## 3. Set the secrets

```
node gen-vapid.mjs
npx wrangler secret put APP_PIN
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put ANTHROPIC_API_KEY
```

- `APP_PIN`: your own group's PIN. Other couples get theirs from Settings in the app. Use something longer than 4 digits, since it also guards the AI key.
- The two VAPID keys: printed by the first command.
- `ANTHROPIC_API_KEY`: make one at https://platform.claude.com and set a low monthly spend limit there.
  You can skip it and add it later; website imports work without it.

If it asks to create the Worker, answer yes.

## 4. Deploy

```
npx wrangler deploy
```

Open the address it prints. You should see `{"ok":true,"app":"What’s For Dinner"}`.

## 5. Connect the app

In `js/config.js`, set `API_BASE` to that address and `VAPID_PUBLIC_KEY` to the public key.
In `sw.js`, change `whats-for-dinner-v4` to `whats-for-dinner-v5`. Then:

```
cd ..
git add -A
git commit -m "Connect to the Worker"
git push
```

## 6. On each phone

Open https://masontyndall22.github.io/whats-for-dinner/, add it to the Home Screen, and open it from there.
Tap the bell, enter your name and the PIN (use two different names: swiping tells you apart by them), and turn on notifications.
