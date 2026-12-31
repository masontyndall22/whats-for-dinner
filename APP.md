# About this app

- **Name:** What’s For Dinner (curly apostrophe: a straight one would break the quotes in js/config.js and sw.js)
- **Live site:** https://masontyndall22.github.io/whats-for-dinner/
- **Worker:** https://whats-for-dinner-api.caffiend.workers.dev
- **Database:** whats-for-dinner-db (Cloudflare D1)
- **What it's for:** save recipes from websites and screenshots without the life story, plan the week's dinners, and get one combined grocery list.
- **Who uses it:** couples, on their phones. Each couple is a group with its own PIN and its own kitchen.

## Data

| Entity | Fields | Rules |
|--------|--------|-------|
| groups | name, PIN (hash only) | group 1 is the owner's and uses the `APP_PIN` secret; only group 1 can make or delete groups; each group can rename itself |
| recipes | title, sourceUrl, servings, minutes, ingredients[], steps[], note, tags[], needsCheck, noSwipe, image, addedBy | title unique; ingredients kept exactly as written; `needsCheck` = shared from a phone, not looked over yet; `noSwipe` = excluded from the swipe deck |
| plan | recipeId, day (0 = Sunday, null = any), servings | one running week; a recipe is on it once |
| votes | recipeId, voter (name), vote 0/1/2 | this week only; never sent to the other phone. `seen` = that person has been shown the match |
| ratings | recipeId, rater (name), stars 1-5, cleanup 1-3 | one per person per recipe, kept for good; the app shows averages |
| rounds | host, picks, status invited/open, deck | one per group per week: the invite to swipe and the dealt deck |
| places | name, cuisine, price 1-3, away 5/10/15/30 (minutes), ways[] (no longer shown), url, lastOn | name unique in a group |
| tonight | night, mode any/in/out, host, picks, status invited/open, deck, dropped, winner | one per group; `tonight_votes` holds the swipes (0/1) |
| sends | recipeId, fromGroup, toGroup, fromName, status waiting/done | one row per recipe per group it was shared with; sharing again reuses it |
| settings | dinners, week | dinners a week needs (default 4), week number |
| grocery_checks | item key | key includes the amount, so needing more un-ticks an item |
| grocery_edits | item key, amount | amounts changed by hand; null = left off. Cleared by Start a new week |
| grocery_extras | title, addedBy | things no recipe asks for |

`POST /api/kitchen` returns all of it for one group, and every write returns the same shape.

## Groups (worker/src/groups.js): read before touching any query

- Unlike the template, **reading needs the PIN too**, because the PIN says whose kitchen to open.
- Every route starts with `env = await enter(request, body, env)`, never `checkPin()`. Then `env.group` is the group's id.
- **Every query must be limited to the group:** `group_id = ?` on recipes, grocery_checks, grocery_edits, grocery_extras, places, tonight and push_subs; the `MINE` condition on plan, votes, ratings and recipe_images.
- `title_key`, `item_key` and `settings.name` carry `prefix(env)` so two groups can use the same value.
- Use `notifyGroup()`, not `notifyAll()`.
- **Renaming** (Settings, any group, its own name only) changes the name everywhere at once, including on recipes already shared.
- **Deleting** (Settings, group 1 only, never group 1 itself) removes everything the group has, in `removeGroup()`. A new table with a group's data needs a line there. Copies other groups made stay. Phones that were in it keep notifications on for the next PIN they open.
- Both stay hidden until the Worker sends `canEdit`, so the site can go live before the Worker does.
- Photos are served without a PIN, but only at their exact `?v=` address.
- `sw.js` downloads each photo in full before showing it, retries a dropped one, and keeps it on the phone (cache `whats-for-dinner-photos`, not cleared by a new `VERSION`).
- 30 wrong PINs an hour from one address locks that address out until the next hour. 40 imports a day per group.
- One group sees another's recipe in one case only: a waiting row in `sends` addressed to it (next section).

## Cooking (`#cook`, no tab; js/pages/cook.js, ingredients card in js/pages/cook-card.js)

- **Start cooking** on a recipe fills the screen with its steps. It's the blue button once the recipe is on the week (or already being cooked, when it says "Back to step 3"); before that, "Add to this week" is. A recipe with no steps doesn't show it.
- **Two layouts**, switched by the list icon at the top right and remembered on each phone: one step at a time (the default), or all steps with the current one lit. Any change here has to work in both.
- **Swipe left or right** for the next or previous step, as well as the buttons (one-step layout only). It takes over a quarter of the screen or a clear flick, so a brush with a messy hand springs back. The first 24px at the left edge are left to the iPhone's own Back swipe.
- **The ingredients card** is opened and closed by the Ingredients button between back and Next. It slides up from behind that row as a light sheet, so it never reads as part of the instructions. Every recipe starts with it closed, to keep the page calm. Open, it shows "For this step" or "All ingredients". Tap a name, or drag the bar at its top or the button itself; it slides to the size of the list. Open or closed, it stays that way from step to step; "All" goes back to "For this step" on the next one. The step's own words get room first, then the list, which scrolls inside the card when it's long. Ticks are for this cook only.
- **For this step** lists the ingredients whose names appear in the step, scaled to the servings on the recipe page (`usesFor()` in js/cook.js). It's word matching: it can miss one, and shows the full amount even when the step says "half". Steps like "toss everything" name nothing, so the card stays folded there.
- If part of a step is below the fold, "More below" says so. Held sideways, the card, timers and buttons move to the right of the step. Tablets get bigger text.
- **Timers**: one tap starts the recipe's own time, when the step gives one (`timesIn()`; a range uses its shorter time). "Other time" or "Set a timer" opens wheels for any time up to 12 hours. Running timers share one line under the step bar, soonest first; tap one to go to its step. The step's own timer has +1 min and Stop timer under the words.
- **Sound** (js/awake.js) only plays while the app is open on screen. It asks the iPhone to treat the chime as playback, so silent mode doesn't mute it (iOS 17 and up); that also pauses music while it rings. "Test sound" on the timer panel plays one chime. A web app can't set the iPhone's own Clock timer.
- **Time’s up** (js/pages/timer-alert.js) is one blue panel over whatever page is open: the step's own words, +1 min, +5 min and Done. Touching anywhere stops the chime (or it stops after a minute), but the panel stays until it's answered. Two timers take turns. It ignores taps for its first half second, so a tap meant for Next can't dismiss it. "Go to step 2" shows when you're somewhere else; Done leaves you where you are.
- **The screen stays on** (js/awake.js) while cooking, and on any page while a timer counts or has just ended (10 minutes at most). Home Screen apps need iOS 18.4. "Screen may lock" shows under the title only when the phone refuses, e.g. in Low Power Mode.
- The step, ticks and timers live on this phone only (js/cook-state.js), survive closing the app, and are forgotten after 12 hours or on switching groups. Two recipes can be on the go at once. A recipe only counts as being cooked from step 2, the first tick or the first timer (`underWay()`), so a peek at step 1 leaves nothing behind. "Stop cooking" on the recipe page clears its step, ticks and timers.
- A running timer never holds you on its step. Move on and it stays under the step bar, with its step's number.
- Finish says "Almost ready" while any of the recipe's timers are counting, then "Dinner’s ready" with the rating box. Done clears the step, ticks and timers.

## Sharing between groups (worker/src/sends.js; not share.js, which is the iPhone share menu)

- **Share** on a recipe opens a list of the other groups; pick one or more, or "Share with everyone". Every group can see every other group's name there, nothing else.
- They get a notification and a row at the top of Recipes. `#sent` (no tab) shows the whole recipe, one at a time: "Add to our recipes" or "No thanks".
- Adding makes a **copy**: photo, note and tags come along; ratings and swipes don't. After that each group can edit its own; nothing changes by itself.
- **Updates go by sharing again.** A copy remembers its source (`source_id`). When the sender edits a recipe others have, its page offers "Send the update". They choose "Update our copy" (ratings and swipes stay) or "No thanks", and are warned first if they've edited theirs.
- A small people mark next to the time in Recipes means it was shared, either way. The recipe page says who: "From The Parkers" or "Shared with The Lees".
- Until they answer, they see the sender's current version, and deleting the recipe takes it back.
- If they already have that name, the copy is saved as "Chili from The Parkers" (`copyTitle()` in js/sends.js), and the page says so first.
- The sender isn't notified about a no. The Share list shows who has a copy, so it can be sent again to a group that doesn't.
- `keep()` saves in one batch that needs the row to still be waiting, so two phones can't make two copies. Keep it that way.
- A recipe that still "Needs a check" can't be shared.
- Hidden until the Worker sends `sent`, so the site can go live before the Worker does.

## Tabs

Three tabs. The top bar shows the page's name (on Recipes, the one-line "What's [fork] Dinner" wordmark), then the bell. + (add a recipe) is on Recipes only, so it isn’t mistaken for "add an item" on Groceries.

- **Recipes:** search with a filters button beside it, the next dinner ("Next dinner, Monday"), then every recipe; + on a photo adds it to this week. The rows above the photos hide while searching or filtering. With no recipes there's an "Add a recipe" button. Opens pages without tabs: `#recipe` (one recipe), `#cook` (cooking it) and `#add` (import / add / edit).
- **This week:** the dinners picked. "…" on a meal opens a panel with its day, servings and "Take off this week". Dinners still needed are one line, "2 dinners to decide", with − and + (that is the `dinners` setting); once the week is full, "Add another dinner" adds one. Start a new week.
  - **Tonight card**, at the top, full width: the dinner set for today (tap the photo for the recipe), with "Order out instead"; "Nothing set for tonight"; or how ordering out is going, with "Cook after all". The dinner on the card is left out of the list below.
  - **Decide together**: shown under that line while the week is empty and nobody has started. Three short steps (pick, swipe, matches land here) and the one blue button. After that, one sentence by the button or invite says what happens next.
  - **Swipe** (`#swipe`, no tab): full screen, opened from the button under "dinners to decide", or from "Swipe for backups" once the week is full. Right = yes, left = no, up = super like. The week's dinners fill in across the top.
  - **Order out tonight** (`#tonight`, no tab): opened from the Tonight card. **Your places** (`#places`, no tab) is the list it uses.
- **Groceries:** combined on the phone by `js/grocery.js` from plan + recipes. Never stored. The add box is always first; the "left to get" line and progress bar sit under it, on top of the list. "Show dinners" (only when some are picked) says which meal each item is for. Ticked items move down to "In the cart".
  - **Edit** (optional, js/pages/grocery-edit.js) turns rows into: tap to change the amount, ✕ to take it off ("Put back" at the bottom). Dinners are listed first: tap one and tick what you already have, or "I have everything". Only that dinner's share comes off; what other dinners need stays.
  - If the dinners change how much of something is needed, its hand-made change is dropped and the full amount comes back, the same way ticks work. Changing a dinner's servings does the same to its "already have" ticks. This is so the list never leaves you short.
  - Edit stays hidden until the Worker sends `edits`, so the site can go live before the Worker does.

## Tags (js/tags.js)

- Optional, up to 6 per recipe. The form always offers the starters (Blackstone, Crockpot, Air fryer, Instant Pot, Grill, Smoker, One pan), plus any the group has typed. Change the starters in `STARTERS`.
- The filters button on Recipes opens one row: Shared (from another group or shared with one), easy cleanup, then every tag in use. Search finds tags too. They show in the line of details on the recipe page and the swipe cards, not on the photos in the grids.

## Demo

- The PIN `demo` opens the sample kitchen from `data.json`, on that phone only, with a pretend partner. It starts fresh each time and never contacts the server.
- "Leave demo" puts the phone's own PIN back. In `js/state.js`, check `live()`, not `hasApi()`, before using the server.

## Importing (worker/src/import.js)

1. The page's own recipe data (schema.org JSON-LD). 2. AI (`worker/src/ai.js`), if `ANTHROPIC_API_KEY` is set.
3. `splitText()` on the phone for captions and pasted text.
TikTok: since about October 2026 its official oEmbed address gives only a video player, with no caption, creator or cover photo, so the app turns TikTok and Instagram links away and says to use screenshots (`screenshotOnly()` in js/state.js, 2026-12-22). Add the link by hand. The old code is still in `import.js`.
Instagram: its terms forbid automated reading and it offers no official caption, so nothing reads Instagram links. Use screenshots.
Scan a photo takes up to 8 pictures of one recipe (`MAX_PHOTOS`, in both js/state.js and worker/src/import.js). They can overlap or be out of order. Too many gives a message; none is ever dropped quietly.
The phone shrinks photos to about 100 KB and saves its own copy, because TikTok cover links expire.

## The recipe form (js/pages/add.js)

- Add a recipe starts with three choices: Paste a link, Scan a photo, Type it in. The form shows after one of them. The link box appears only if the phone won’t let the app paste.
- Back, Delete and Save sit in a bar at the top (`form-bar`). Once anything has changed, or an import is waiting to be saved, the bar stays on screen while scrolling and Save turns solid blue.
- Delete asks "Are you sure?" first, in a box that names the recipe (`delete-ask`).

## Generated photos (js/dish.js)

- "Generate photo" on the recipe form draws a placeholder in the style of the demo pictures, from the recipe's name and ingredients. "Try another" redraws it.
- It's drawn on the phone: free, no AI, no server, works offline and in the demo. Saved like any other photo.
- It only shows when there's no photo, so a real one is never replaced by accident.
- New ingredient: add a line to `FOODS`. New kind of dish: add a line to `DISHES`.

## Sharing from an iPhone (worker/src/share.js, setup in SHARE.md)

- iPhones don't let web apps into the share menu, so an Apple Shortcut, "Save to Dinner", posts to `/api/share`: a link, text, or up to 8 pictures. (The older pair, one for links and one for pictures, still works.)
- **Settings → Save from other apps** (js/pages/shortcuts.js) hands it out. **Add** opens its iCloud link (`SHORTCUT` in js/config.js). The button then becomes **Finish**, which runs the Shortcut once with this phone's name and PIN; it keeps them in the person's own iCloud Drive. After that it says **Update**, for a new name or PIN.
- Add and Finish can't be one tap: the link is the same for everyone, and the phone can't run a Shortcut before it's been added or tell the app when it has.
- Finish finds the Shortcut by its name and marks its message with `dinner-setup`. Change either one in both places.
- The section and its link on Add a recipe show on iPhones only, after the group PIN has been accepted, never in the demo, and only once `SHORTCUT` is filled in.
- It uses the same importing code, saves at once with `needsCheck`, and notifies the whole group. The notification opens that recipe (`?view=ID#recipe`).
- "Needs a check" goes away with "Looks right" or by saving an edit.
- The reply is always one plain sentence with status 200, because the Shortcut shows it as is. Keep it that way.
- Cover photos are kept only up to 675 KB, because the Worker can't shrink pictures.

## Swiping (js/match.js holds every rule; the Worker imports it too)

- **Starting the week** (worker/src/rounds.js): one person picks up to 10 and invites; the other sees how many, not which, and adds up to 10. The app fills the deck to 20 and both can swipe at once. Picks count as yes votes, so your own picks aren't in your deck. If both invite at once, the second joins the first.
- Anything can be picked, even a recipe sitting out. One pick can be the super like. The host can remind, or cancel until it's accepted. Picking none is fine.
- Dealt cards are shuffled so position doesn't give a pick away; last week's backups come first.
- **Match screens:** the server lists matches each person hasn't seen (`unseen`), so it doesn't matter who swiped last. Shown on Recipes, This week and Swipe, never mid-drag. Several at once share one screen.
- `settleWeek()` checks for room as it saves, then looks again, so two phones can't overfill the week. Keep it that way.
- A match = a yes from two different names. It joins the week if there's room, else it's a backup.
- Super like: one each per week. It still needs the other person's yes. On a full week it takes the spot of the newest regular match.
- Meals added by hand, or given a day, are never bumped.
- Taking a meal off votes it down for the week, and the top backup moves up.
- Start a new week opens a rating screen, then clears votes. That week's dinners sit out of the next week's deck.
- "Show more" deals 20 more to both. The app fills the deck in this order: last week's backups, then up to 12 recipes you haven't both swiped (oldest first), then the rest by stars and time since you had it.
- Both pass on a recipe 3 weeks running: it sits out 4 weeks. Averaging 2 stars or less: out of the deck, still in Recipes.
- **Exclude from the swipe deck** is a checkbox at the bottom of a recipe's page, saved at once for the whole group. Excluded recipes are hidden on the pick page unless searched for, but can still be picked, or added to the week by hand. Excluding one mid-week takes it out of the current deck, unless someone has picked or swiped it. Copies shared with other groups start out included. Hidden until the Worker sends `noSwipe`, so the site can go live before the Worker does.
- A recipe only one person liked gets no special place, because that would give the vote away.
- Backups go back in the deck to swipe again. They don't join the new menu by themselves (decided 2026-12-19).
- When everyone has finished the deck and the week has room, recipes only one person liked are shown to both, without saying who.

## Ordering out tonight (rules in js/tonight.js; the Worker imports it too)

- Separate from the weekly recipe swipe: its own tables, its own files, and it never changes the menu by itself.
- Each group keeps its own places; anyone in the group can add, edit or remove them. No photos to add and no ratings, on purpose.
- One person picks up to 3 places and invites; the other adds up to 3. Picks count as a yes. A place typed in while picking is saved to the list.
- There is no eating in / going out choice, and takeout, delivery and dine in aren’t shown or asked for (removed 2026-12-21). The `ways` and `mode` columns are still there: the app sends mode "any" and keeps whatever `ways` a place already had.
- The deck is about 10 cards. **Everyone's picks come first**, unlike the weekly deck, so each gets a fair shot. Places that won in the last 14 days go last.
- **Card pictures** (js/place-art.js) are drawn on the phone from the kind of food, or else the place's name, with the same tool as Generate photo. Unknown food gets the logo's fork. New kind of food: add a line to `KINDS`.
- The first match wins. Every write that sets `winner` checks that there isn't one yet, so two phones can't get different answers. Keep it that way.
- A place with a link gets an "Order now" button when it wins. `tidyLink()` allows web addresses only.
- "Not that one" drops it for the night and carries on. If you both wanted another, that one comes up.
- "Pick for us" chooses from your own picks while you wait, or from what either of you liked once you've both finished without a match.
- A night runs until 4 am on the phone's clock; the phone sends the date. Starting on a later night clears the old one.
- If a dinner is planned for that day, the winner's screen offers to move it to "Any day".
- The feature stays hidden until the Worker sends `tonight`, so the site can go live before the Worker does.

## Look and motion

- One blue button per screen. The rest are soft grey (`btn-ghost`, `btn-soft`) or plain text. Buttons have 14px corners (`--btn-r`).
- `js/motion.js`: the photo you tap grows into the recipe and shrinks back (iOS 18 and up; older phones just switch). Open a recipe with `openRecipe(id)`, so Back returns to the same tab and the same place on it.
- The rest is at the end of `styles.css`: one curve (`--ease`), and all of it off for people who turn on Reduce Motion.
- A quick flick counts as a swipe, as well as a long drag.
- Opened from the Home Screen, every page is at least as tall as the screen (`html` in `styles.css`). Without that, iOS 26 leaves a gap under the tab bar on short pages. Keep it that way.

## Updates (js/update.js)

- When a new version is out, the app reloads itself once the files are saved, so nobody has to close it twice. It looks each time the app is opened or comes back to the front.
- It waits while someone is typing, swiping, on a recipe, cooking, with a timer counting, or in an open sheet, and for 3 quiet seconds after a tap.
- It still depends on bumping `VERSION` in sw.js.

## Notifications

- Someone doesn't want to cook, a reminder, "they're in", a winner, or a winner turned down → the other phone.
- An invite, a reminder, and "they're in, time to swipe" → the other phone.
- A match → the other phone (the one swiping sees it on screen).
- A recipe saved from the share menu → every subscribed phone in the group, the sharer's too.
- A recipe shared by another group → every subscribed phone in the group it was sent to.
- New recipe, or a meal added to this week → every other subscribed phone.

## Decisions and preferences

- 2026-12-19: no Walmart aisle lookup (no official access) and no aisle learning; idea dropped.
- 2026-12-19: look is "Service" (option B): graphite, photo-led, edge to edge, ice-blue accent, Geist. Sharp and modern, nothing childlike.
- 2026-12-19: logo is W4D with a four-tine fork as the "4", white with an ice-blue fork on graphite. Files in `brand/`; the app icon is the fork alone, and the browser-tab icon has three tines so it stays clear when tiny.
- 2026-12-19: no week dates, just one running menu with Start a new week.
- 2026-12-19: amounts round up to the next kitchen fraction. Units that don't convert are listed side by side.
- 2026-12-19: dine-out options are a list they add to, not a live nearby search.
- 2026-12-19: ticks made without signal are kept on the phone and sent later.

- 2026-12-19: three tabs, not four. Swipe is a full-screen page inside This week, and Add sits in the top bar next to the bell.
- 2026-12-19: Recipes shows the library first, with the next dinner as a small row instead of a big photo.

- 2026-12-19: the full logo is on the PIN and loading screens; the fork alone marks empty Recipes, empty Groceries and a finished week. The fork is drawn once, as `#fork` in `index.html`.

- 2026-12-19: ingredients and steps are typed one box at a time (Next on the keyboard opens another), with a "Type as text" switch to the old one-per-line view. Each phone remembers its choice. See `js/lines.js`.

- 2026-12-21: each step has a handle (six dots). Drag it to reorder; tap it for move up, move down, "Add step below" and Remove, so nothing depends on dragging. Ingredients keep the plain ✕, since their order doesn't matter.

- 2026-12-20: no pinch or double-tap zoom when opened from the Home Screen. A normal browser tab can still zoom.

- 2026-12-20: sharing is iPhone only and free: Apple Shortcuts, not a native app.

- 2026-12-21: open spots are one line with − and + (first built as a row each). Ordering out lives on tonight's dinner, not at the bottom of the page.

- 2026-12-21: sharing between groups sends a copy the other group chooses to add; nothing is shared live. Copies can be edited, and updates go by sharing again.

- 2026-12-20: ordering out is a list of names, not recipes, and each person adds a few picks first.

- 2026-12-24: the cooking view offers both layouts rather than one, with the switch on the page itself, not in Settings.
- 2026-12-24: cooking steps can be swiped (they couldn't at first, on purpose), and the ingredients are a card that grows rather than a sheet behind an icon.

- 2026-12-24: in the photo grids (Recipes and the pick page), names stop at two lines with "…" so every row is the same height. The full name is on the recipe’s page.

- 2026-12-31: one share-menu Shortcut instead of two, added from Settings, with the name and PIN filled in by the app. The app says "screenshot", not TikTok or Instagram, except when someone pastes one of those links.

## Database migrations run

- 0002_groups.sql: run it before deploying app v6.
- 0003_swipe_invites.sql: run it before deploying app v11.
- 0004_recipe_tags.sql: run it before deploying app v13.
- 0005_needs_check.sql: run it before deploying app v17.
- 0006_tonight.sql: run it before deploying app v20.
- 0007_sends.sql: run it before deploying app v22.
- 0008_grocery_edits.sql: run it before deploying app v26.
- 0009_no_swipe.sql: run it before deploying app v33.
