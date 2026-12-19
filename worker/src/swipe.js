// APP FILE: swiping on recipes for the week. The rules themselves are in js/match.js.
//
//   POST /api/swipe         {pin, recipeId, vote, addedBy, endpoint?}   vote: 0, 1, 2 (super like) or null (undo)
//   POST /api/swipe/more    {pin}                                       deal more cards, to both people
//   POST /api/swipe/limit   {pin, limit}                                how many dinners this week needs
//
// People are told apart by the name in Settings. Votes are never sent to the other person's phone.
import { fail, json, readBody, checkPin, norm, keyOf, now } from './lib.js';
import { notifyAll } from './push.js';
import { snapshot } from './kitchen.js';
import { settle, rollover, SUPER_PER_WEEK, DEFAULT_LIMIT, DECK_SIZE } from '../../js/match.js';

export async function swipeRoute(m, path, request, env, ctx) {
  if (m !== 'POST' || !/^\/api\/swipe(\/limit|\/more)?$/.test(path)) return null;
  const body = await readBody(request);
  checkPin(body, env);

  if (path === '/api/swipe/limit') {
    const limit = Math.round(Number(body.limit));
    if (!(limit >= 1 && limit <= 14)) fail(400, 'Pick between 1 and 14 dinners.');
    await env.DB.prepare("INSERT OR REPLACE INTO settings (name, value) VALUES ('dinners', ?)").bind(String(limit)).run();
    await settleWeek(env);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  if (path === '/api/swipe/more') {
    const { cards } = await swipeData(env);
    await env.DB.prepare("INSERT OR REPLACE INTO settings (name, value) VALUES ('cards', ?)").bind(String(cards + DECK_SIZE)).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const voter = keyOf(body.addedBy).slice(0, 24);
  if (!voter) fail(400, 'Enter your name first, so the app can tell you two apart.');
  const recipe = await env.DB.prepare('SELECT id, title FROM recipes WHERE id = ?').bind(Number(body.recipeId) || 0).first();
  if (!recipe) fail(404, 'That recipe no longer exists.');

  if (body.vote === null) {
    await env.DB.prepare('DELETE FROM votes WHERE recipe_id = ? AND voter = ?').bind(recipe.id, voter).run();
  } else {
    if (![0, 1, 2].includes(body.vote)) fail(400, 'That swipe didn’t register. Try again.');
    if (body.vote === 2) {
      const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM votes WHERE voter = ? AND vote = 2 AND recipe_id != ?').bind(voter, recipe.id).first();
      if (n >= SUPER_PER_WEEK) fail(409, 'You’ve already used your super like this week.');
    }
    await env.DB.prepare('INSERT OR REPLACE INTO votes (recipe_id, voter, vote, updated_at) VALUES (?, ?, ?, ?)')
      .bind(recipe.id, voter, body.vote, now()).run();
  }

  const { bumped } = await settleWeek(env);
  const snap = await snapshot(env, body.addedBy);
  const isMatch = body.vote > 0 && (await env.DB.prepare('SELECT COUNT(*) AS n FROM votes WHERE recipe_id = ? AND vote > 0').bind(recipe.id).first()).n >= 2;
  let match = null;
  if (isMatch) {
    const out = bumped.find(([into]) => into === recipe.id)?.[1] || null;
    match = { recipeId: recipe.id, added: snap.plan.some((p) => p.recipeId === recipe.id), bumped: out };
    const outTitle = snap.recipes.find((r) => r.id === out)?.title;
    ctx.waitUntil(notifyAll(env, {
      title: `It’s a match: ${recipe.title}`,
      body: !match.added ? 'Your week is full, so it’s saved as a backup' : outTitle ? `On the menu. ${outTitle} is now a backup` : 'You both want it. It’s on this week’s menu',
      url: './#week', tag: `match-${recipe.id}`,
    }, body.endpoint));
  }
  return json({ ok: true, match, ...snap });
}

// ---------- Shared with kitchen.js and plan.js ----------

export async function swipeData(env) {
  const [votes, plan, settings] = (await env.DB.batch([
    env.DB.prepare('SELECT recipe_id, voter, vote, updated_at FROM votes'),
    env.DB.prepare('SELECT id, recipe_id, day, via FROM plan ORDER BY id'),
    env.DB.prepare('SELECT name, value FROM settings'),
  ])).map((r) => r.results);
  const setting = (name, otherwise) => Number(settings.find((s) => s.name === name)?.value) || otherwise;
  return {
    votes: votes.map((v) => ({ recipeId: v.recipe_id, voter: v.voter, vote: v.vote, at: v.updated_at })),
    plan: plan.map((p) => ({ id: p.id, recipeId: p.recipe_id, day: p.day, via: p.via })),
    limit: setting('dinners', DEFAULT_LIMIT), week: setting('week', 1), cards: setting('cards', DECK_SIZE),
  };
}

// Put waiting matches into free spots, and let super likes take one.
export async function settleWeek(env) {
  const result = settle(await swipeData(env));
  const work = [
    ...result.drop.map((id) => env.DB.prepare('DELETE FROM plan WHERE id = ?').bind(id)),
    ...result.add.map((id) => env.DB.prepare(
      `INSERT OR IGNORE INTO plan (recipe_id, day, servings, via, added_by, updated_at)
       SELECT id, NULL, servings, 'match', '', ? FROM recipes WHERE id = ?`,
    ).bind(now(), id)),
  ];
  if (work.length) await env.DB.batch(work);
  return result;
}

// The statements that move every recipe on to the next week. One UPDATE, however many recipes there are.
export async function rolloverWork(env) {
  const { results } = await env.DB.prepare('SELECT id, carry, seen, passes, last_week, back_week FROM recipes').all();
  const recipes = results.map((r) => ({ id: r.id, carry: r.carry, seen: r.seen, passes: r.passes, lastWeek: r.last_week, backWeek: r.back_week }));
  const out = rollover({ ...(await swipeData(env)), recipes });
  if (!out.recipes.length) return [];
  return [
    env.DB.prepare(
      `UPDATE recipes SET carry = j.value ->> 'carry', seen = j.value ->> 'seen', passes = j.value ->> 'passes',
         last_week = j.value ->> 'lastWeek', back_week = j.value ->> 'backWeek'
       FROM json_each(?) AS j WHERE recipes.id = j.value ->> 'id'`,
    ).bind(JSON.stringify(out.recipes)),
    env.DB.prepare("INSERT OR REPLACE INTO settings (name, value) VALUES ('week', ?)").bind(String(out.week)),
    env.DB.prepare("DELETE FROM settings WHERE name = 'cards'"),
  ];
}
