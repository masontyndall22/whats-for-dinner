# Prompts for Claude

Copy one of these into a new Claude chat. Fill in the parts in [brackets]. If the chat has access to
the GitHub repo (Claude Code, or a Claude project with the repo connected), Claude reads `CLAUDE.md`
itself; otherwise attach `CLAUDE.md` and the files it asks for.

---

## A. Start a brand-new app

```
I'm building a new phone app from my template repo masontyndall22/app-template
(https://github.com/masontyndall22/app-template). Read CLAUDE.md and TEMPLATE.md in it first and
follow them exactly: vanilla HTML/CSS/JS ES modules, no build step, GitHub Pages, Cloudflare Worker
(no dependencies) + D1, PIN-protected writes, native Web Push, preview mode when API_BASE is empty.

The app:
- Name: [Gym Log]   Slug / repo name: [gym-log]
- What it's for: [log lifts with friends and see everyone's personal records]
- Who uses it: [me and 4 friends, on iPhones]
- The things it stores (entities) and their fields: [workouts: exercise, weight kg (one decimal),
  reps, date, note]
- Tabs: [Log (add), Feed (everyone's recent), PRs (best per exercise)]
- Notifications when: [someone sets a new PR]
- Look: [keep the template's dark theme but make the accent orange #ff7a1a]

I've already [created the repo from the template and run scripts/rename.sh / not started yet].

Please:
1. Replace the example "items" entity with mine (schema.sql, worker/src, js/state.js, pages,
   data.json sample data). Keep every SHELL file unchanged.
2. Keep preview mode working so I can try it before the backend exists.
3. Give me complete files (or a PR if you can push to the repo), not snippets.
4. Then give me the numbered terminal steps from TEMPLATE.md with my names filled in.
```

## B. Add a feature to an existing app

```
This is my app [masontyndall22/gym-log], built from masontyndall22/app-template. Read CLAUDE.md and
APP.md first and follow the shipping checklist.

Change: [add an optional "felt" rating 1–5 to each workout, shown as dots in the Feed]

Keep changes minimal and additive, keep preview mode working, bump the sw.js VERSION, and give me
complete changed files (or a PR). If the database changes, add a numbered migration AND update
schema.sql, and tell me the exact commands to run, in order.
```

## C. Improve the shared shell

```
In masontyndall22/app-template, [make the settings sheet close when you swipe down]. This is a SHELL
change, so keep it generic (no app-specific wording), add an entry to the Shell changelog in
TEMPLATE.md, and tell me how to pull it into my apps with scripts/pull-shell.sh.
```

## D. Something's broken

```
My app [masontyndall22/gym-log] (from app-template; read CLAUDE.md) has a problem:
[what you did, what you expected, what happened, any red error text]
[Paste the browser console errors if you can: on a computer, right-click → Inspect → Console.]
Find the cause before changing anything, then give me the smallest fix.
```
