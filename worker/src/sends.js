// APP FILE: sharing recipes between groups. (share.js is something else: saving from the iPhone share menu.)
//
//   POST   /api/sends/groups    {pin, recipeId}               -> {groups: [{id, name, waiting}]}   who it can go to
//   POST   /api/sends           {pin, recipeId, to[], addedBy, endpoint?}
//   POST   /api/sends/:id/add   {pin, addedBy, endpoint?}     -> savedId   the other group keeps its own copy
//   DELETE /api/sends/:id       {pin}                         no thanks
//
// This is the only place one group can see another's recipe, and only through a row in sends addressed to it.
// Ratings, swipes and who added it stay behind. The sender isn't told about a no.
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter, groupInfo, notifyGroup, prefix } from './groups.js';
import { notifyAll } from './push.js';
import { copyTitle } from '../../js/sends.js';

const MOST_WAITING = 50; // per group

export async function sendsRoute(m, path, request, env, ctx) {
  if (!/^\/api\/sends(\/|$)/.test(path)) return null;
  const add = path.match(/^\/api\/sends\/(\d+)\/add$/);
  const one = path.match(/^\/api\/sends\/(\d+)$/);
  if (!(m === 'POST' && (add || path === '/api/sends' || path === '/api/sends/groups')) && !(m === 'DELETE' && one)) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);

  if (path === '/api/sends/groups') {
    const recipe = await mine(env, body.recipeId);
    return json({ ok: true, groups: await others(env, recipe.id) });
  }
  if (path === '/api/sends') await send(env, ctx, body);
  if (one) await env.DB.prepare('DELETE FROM sends WHERE id = ? AND to_group = ?').bind(Number(one[1]), env.group).run();
  const savedId = add ? await keep(env, ctx, Number(add[1]), body) : undefined;
  return json({ ok: true, savedId, ...(await snapshot(env, body.addedBy)) }, add ? 201 : 200);
}

async function mine(env, id) {
  const r = await env.DB.prepare('SELECT id, title, needs_check FROM recipes WHERE id = ? AND group_id = ?').bind(Number(id) || 0, env.group).first();
  return r || fail(404, 'That recipe no longer exists.');
}

async function others(env, recipeId) {
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.name, EXISTS (SELECT 1 FROM sends s WHERE s.to_group = g.id AND s.recipe_id = ?) AS waiting,
       (SELECT COUNT(*) FROM sends s WHERE s.to_group = g.id) AS n
     FROM groups g WHERE g.id != ? ORDER BY g.name COLLATE NOCASE`,
  ).bind(recipeId, env.group).all();
  return results.map((g) => ({ id: g.id, name: g.name, waiting: Boolean(g.waiting), full: g.n >= MOST_WAITING }));
}

async function send(env, ctx, body) {
  const recipe = await mine(env, body.recipeId);
  if (recipe.needs_check) fail(400, 'Look this recipe over first, then share it.');
  const wanted = Array.isArray(body.to) ? body.to : [];
  const to = (await others(env, recipe.id)).filter((g) => wanted.includes(g.id) && !g.waiting);
  if (!wanted.length) fail(400, 'Pick a group first.');
  const full = to.find((g) => g.full);
  if (full) fail(409, `${full.name} already has ${MOST_WAITING} recipes waiting. Try again once they’ve looked at some.`);
  if (!to.length) return; // already waiting there: the other phone sent it a moment ago
  const name = norm(body.addedBy).slice(0, 24);
  await env.DB.batch(to.map((g) => env.DB.prepare(
    'INSERT OR IGNORE INTO sends (recipe_id, from_group, to_group, from_name, created_at) VALUES (?, ?, ?, ?, ?)',
  ).bind(recipe.id, env.group, g.id, name, now())));
  const from = [name, (await groupInfo(env)).name].filter(Boolean).join(', ');
  ctx.waitUntil(notifyAll(env, {
    title: `A recipe for you: ${recipe.title}`, body: `From ${from}. Tap to take a look.`, url: './#sent', tag: `send-${recipe.id}`,
  }, body.endpoint, (s) => to.some((g) => g.id === s.group_id)));
}

// Saves the copy. Everything happens in one batch that only works while the row is still there, so two phones
// tapping Add at once make one copy.
async function keep(env, ctx, id, body) {
  const gone = 'That one’s been dealt with already, or it’s no longer shared.';
  const row = await env.DB.prepare(
    'SELECT r.title, g.name AS from_group FROM sends s JOIN recipes r ON r.id = s.recipe_id JOIN groups g ON g.id = s.from_group WHERE s.id = ? AND s.to_group = ?',
  ).bind(id, env.group).first();
  if (!row) fail(404, gone);
  const { results } = await env.DB.prepare('SELECT title FROM recipes WHERE group_id = ?').bind(env.group).all();
  const title = copyTitle(row.title, row.from_group, results.map((r) => r.title));
  const key = prefix(env) + keyOf(title);
  const t = now();
  const name = norm(body.addedBy).slice(0, 24);
  let saved;
  try {
    [saved] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO recipes (group_id, title, title_key, source_url, servings, minutes, ingredients, steps, note, tags, image_at, added_by, created_on, updated_at)
         SELECT s.to_group, ?, ?, r.source_url, r.servings, r.minutes, r.ingredients, r.steps, r.note, r.tags, CASE WHEN r.image_at = '' THEN '' ELSE ? END, ?, ?, ?
         FROM sends s JOIN recipes r ON r.id = s.recipe_id WHERE s.id = ? AND s.to_group = ? RETURNING id`,
      ).bind(title, key, `${t}-${crypto.randomUUID().slice(0, 13)}`, name, t.slice(0, 10), t, id, env.group),
      env.DB.prepare(
        `INSERT INTO recipe_images (recipe_id, data)
         SELECT (SELECT id FROM recipes WHERE title_key = ?), i.data FROM sends s JOIN recipe_images i ON i.recipe_id = s.recipe_id WHERE s.id = ? AND s.to_group = ?`,
      ).bind(key, id, env.group),
      env.DB.prepare('DELETE FROM sends WHERE id = ? AND to_group = ?').bind(id, env.group),
    ]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err.message))) fail(409, `“${title}” is already in the recipe box.`);
    throw err;
  }
  const savedId = saved.results[0]?.id;
  if (!savedId) fail(404, gone);
  ctx.waitUntil(notifyGroup(env, {
    title: `New recipe: ${title}`, body: `${name ? `${name} added it` : 'Added'} from ${row.from_group}`, url: './#recipes', tag: `recipe-${savedId}`,
  }, body.endpoint));
  return savedId;
}
