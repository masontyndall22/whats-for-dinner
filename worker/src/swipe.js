// APP FILE: swiping on recipes for the week. The rules themselves are in js/match.js.
//
//   POST /api/swipe         {pin, recipeId, vote, addedBy, endpoint?}   vote: 0, 1, 2 (super like) or null (undo)
//   POST /api/swipe/more    {pin}                                       deal more cards, to both people
//   POST /api/swipe/seen    {pin, ids, addedBy}                        this person has been shown these matches
//   POST /api/swipe/limit   {pin, limit}                                how many dinners this week needs
//
// People are told apart by the name in Settings. Votes are never sent to the other person's phone.
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter, notifyGroup, prefix, MINE } from './groups.js';
import { settle, rollover, dealDeck, SUPER_PER_WEEK, DEFAULT_LIMIT } from '../../js/match.js';

export async function swipeRoute(m, path, request, env, ctx) {
  if (m !== 'POST' || !/^\/api\/swipe(\/limit|\/more|\/seen)?$/.test(path)) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);

  if (path === '/api/swipe/limit') {
    const limit = Math.round(Number(body.limit));
    if (!(limit >= 1 && limit <= 14)) fail(400, 'Pick between 1 and 14 dinners.');
    await env.DB.prepare('INSERT OR REPLACE INTO settings (name, value) VALUES (?, ?)').bind(`${prefix(env)}dinners`, String(limit)).run();
    await settleWeek(env);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  if (path === '/api/swipe/more') {
    const data = await swipeData(env);
    if (data.round?.status !== 'open') fail(409, 'The deck isn’t set yet.');
    const { deck } = data.round;
    const next = [...deck, ...dealDeck({ ...data, recipes: await recipesForRules(env), have: deck })];
    // Only if nobody else dealt first, so two taps at once deal one lot.
    await env.DB.prepare('UPDATE rounds SET deck = ? WHERE group_id = ? AND deck = ?').bind(JSON.stringify(next), env.group, JSON.stringify(deck)).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  if (path === '/api/swipe/seen') {
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter(Number.isInteger).slice(0, 100);
    await env.DB.prepare(`UPDATE votes SET seen = 1 WHERE voter = ? AND recipe_id IN (SELECT value FROM json_each(?)) AND ${MINE}`)
      .bind(keyOf(body.addedBy).slice(0, 24), JSON.stringify(ids), env.group).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const voter = keyOf(body.addedBy).slice(0, 24);
  if (!voter) fail(400, 'Enter your name first, so the app can tell you two apart.');
  const recipe = await env.DB.prepare('SELECT id, title FROM recipes WHERE id = ? AND group_id = ?').bind(Number(body.recipeId) || 0, env.group).first();
  if (!recipe) fail(404, 'That recipe no longer exists.');

  if (body.vote === null) {
    await env.DB.prepare('DELETE FROM votes WHERE recipe_id = ? AND voter = ?').bind(recipe.id, voter).run();
  } else {
    if (![0, 1, 2].includes(body.vote)) fail(400, 'That swipe didn’t register. Try again.');
    if (body.vote === 2) {
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM votes WHERE voter = ? AND vote = 2 AND recipe_id != ? AND ${MINE}`).bind(voter, recipe.id, env.group).first();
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
    ctx.waitUntil(notifyGroup(env, {
      title: `It’s a match: ${recipe.title}`,
      body: !match.added ? 'Your week is full, so it’s saved as a backup' : outTitle ? `On the menu. ${outTitle} is now a backup` : 'You both want it. It’s on this week’s menu',
      url: './#week', tag: `match-${recipe.id}`,
    }, body.endpoint));
  }
  return json({ ok: true, match, ...snap });
}

// ---------- Shared with kitchen.js and plan.js ----------

export async function swipeData(env) {
  const [votes, plan, settings, rounds] = (await env.DB.batch([
    env.DB.prepare(`SELECT recipe_id, voter, vote, seen, updated_at FROM votes WHERE ${MINE}`).bind(env.group),
    env.DB.prepare(`SELECT id, recipe_id, day, via FROM plan WHERE ${MINE} ORDER BY id`).bind(env.group),
    env.DB.prepare('SELECT name, value FROM settings WHERE name IN (?, ?)').bind(...['dinners', 'week'].map((n) => prefix(env) + n)),
    env.DB.prepare('SELECT * FROM rounds WHERE group_id = ?').bind(env.group),
  ])).map((r) => r.results);
  const setting = (name, otherwise) => Number(settings.find((s) => s.name === prefix(env) + name)?.value) || otherwise;
  return {
    votes: votes.map((v) => ({ recipeId: v.recipe_id, voter: v.voter, vote: v.vote, seen: v.seen, at: v.updated_at })),
    plan: plan.map((p) => ({ id: p.id, recipeId: p.recipe_id, day: p.day, via: p.via })),
    limit: setting('dinners', DEFAULT_LIMIT), week: setting('week', 1),
    round: rounds[0] ? { host: rounds[0].host, hostName: rounds[0].host_name, picks: JSON.parse(rounds[0].picks), status: rounds[0].status, deck: JSON.parse(rounds[0].deck) } : null,
  };
}

// Put waiting matches into free spots, and let super likes take one.
// Two phones can get here at once, so each add checks for room as it saves, and then we look again: a match that
// lost its spot to the other phone, or a super like that still deserves one, is sorted out on the next pass.
export async function settleWeek(env) {
  const bumped = [];
  for (let pass = 0; pass < 4; pass += 1) {
    const data = await swipeData(env);
    const result = settle(data);
    if (!result.add.length && !result.drop.length) break;
    bumped.push(...result.bumped);
    // Normally the limit; more only when the week was already over it, so a swap doesn't cost a dinner.
    const room = Math.max(data.limit, data.plan.length - result.drop.length + result.add.length);
    await env.DB.batch([
      ...result.drop.map((id) => env.DB.prepare('DELETE FROM plan WHERE id = ? AND day IS NULL').bind(id)),
      ...result.add.map((id) => env.DB.prepare(
        `INSERT OR IGNORE INTO plan (recipe_id, day, servings, via, added_by, updated_at)
         SELECT id, NULL, servings, 'match', '', ? FROM recipes WHERE id = ? AND (SELECT COUNT(*) FROM plan WHERE ${MINE}) < ?`,
      ).bind(now(), id, env.group, room)),
    ]);
  }
  return { bumped };
}

// What the rules in js/match.js need to know about each recipe.
export async function recipesForRules(env) {
  const [recipes, ratings] = (await env.DB.batch([
    env.DB.prepare('SELECT id, no_swipe, carry, seen, passes, last_week, back_week FROM recipes WHERE group_id = ? ORDER BY id').bind(env.group),
    env.DB.prepare(`SELECT recipe_id, stars FROM ratings WHERE ${MINE}`).bind(env.group),
  ])).map((r) => r.results);
  return recipes.map((r) => ({
    id: r.id, noSwipe: Boolean(r.no_swipe), carry: r.carry, seen: r.seen, passes: r.passes, lastWeek: r.last_week, backWeek: r.back_week, ratings: ratings.filter((x) => x.recipe_id === r.id),
  }));
}

// The statements that move every recipe on to the next week. One UPDATE, however many recipes there are.
export async function rolloverWork(env) {
  const recipes = await recipesForRules(env);
  const out = rollover({ ...(await swipeData(env)), recipes });
  if (!out.recipes.length) return [];
  return [
    env.DB.prepare(
      `UPDATE recipes SET carry = j.value ->> 'carry', seen = j.value ->> 'seen', passes = j.value ->> 'passes',
         last_week = j.value ->> 'lastWeek', back_week = j.value ->> 'backWeek'
       FROM json_each(?) AS j WHERE recipes.id = j.value ->> 'id'`,
    ).bind(JSON.stringify(out.recipes)),
    env.DB.prepare('INSERT OR REPLACE INTO settings (name, value) VALUES (?, ?)').bind(`${prefix(env)}week`, String(out.week)),
  ];
}
