// APP FILE: sharing recipes between groups. (share.js is something else: saving from the iPhone share menu.)
//
//   POST   /api/sends/groups    {pin, recipeId}               -> {groups: [{id, name, waiting, has, changed}]}
//   POST   /api/sends           {pin, recipeId, to[], addedBy, endpoint?}
//   POST   /api/sends/:id/add   {pin, addedBy, endpoint?}     -> savedId   makes a copy, or updates the one they have
//   DELETE /api/sends/:id       {pin}                         no thanks
//
// This is the only place one group can see another's recipe, and only through a waiting row in sends addressed to it.
// Ratings, swipes and who added it stay behind. The sender isn't notified about a no.
// Sharing a recipe again is how changes get across: a group that has a copy is offered the update.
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
    return json({ ok: true, groups: await others(env, recipe) });
  }
  if (path === '/api/sends') await send(env, ctx, body);
  if (one) await env.DB.prepare("UPDATE sends SET status = 'done' WHERE id = ? AND to_group = ?").bind(Number(one[1]), env.group).run();
  const savedId = add ? await keep(env, ctx, Number(add[1]), body) : undefined;
  return json({ ok: true, savedId, ...(await snapshot(env, body.addedBy)) }, add ? 201 : 200);
}

async function mine(env, id) {
  const r = await env.DB.prepare('SELECT id, title, needs_check, updated_at FROM recipes WHERE id = ? AND group_id = ?').bind(Number(id) || 0, env.group).first();
  return r || fail(404, 'That recipe no longer exists.');
}

// Does the group in s.to_group have a copy of s.recipe_id?
const HAS = 'EXISTS (SELECT 1 FROM recipes c WHERE c.group_id = s.to_group AND c.source_id = s.recipe_id)';

// Where this group's recipes have been shared, for the snapshot (kitchen.js).
export const sharedQuery = (env) => env.DB.prepare(
  `SELECT s.recipe_id, s.to_group, s.status, s.created_at, g.name, ${HAS} AS has FROM sends s JOIN groups g ON g.id = s.to_group
   WHERE s.from_group = ? ORDER BY g.name COLLATE NOCASE`,
).bind(env.group);
export const sharedToApi = (s, updatedAt) => ({
  id: s.to_group, name: s.name, waiting: s.status === 'waiting', has: Boolean(s.has), changed: Boolean(s.has) && updatedAt > s.created_at,
});

async function others(env, recipe) {
  const [groups, rows] = (await env.DB.batch([
    env.DB.prepare(
      `SELECT g.id, g.name, (SELECT COUNT(*) FROM sends s WHERE s.to_group = g.id AND s.status = 'waiting') AS n
       FROM groups g WHERE g.id != ? ORDER BY g.name COLLATE NOCASE`,
    ).bind(env.group),
    sharedQuery(env),
  ])).map((x) => x.results);
  return groups.map((g) => {
    const row = rows.find((s) => s.recipe_id === recipe.id && s.to_group === g.id);
    return { id: g.id, name: g.name, waiting: false, has: false, changed: false, ...(row && sharedToApi(row, recipe.updated_at)), full: g.n >= MOST_WAITING };
  });
}

async function send(env, ctx, body) {
  const recipe = await mine(env, body.recipeId);
  if (recipe.needs_check) fail(400, 'Look this recipe over first, then share it.');
  const wanted = Array.isArray(body.to) ? body.to : [];
  const to = (await others(env, recipe)).filter((g) => wanted.includes(g.id) && !g.waiting && (!g.has || g.changed));
  if (!wanted.length) fail(400, 'Pick a group first.');
  const full = to.find((g) => g.full);
  if (full) fail(409, `${full.name} already has ${MOST_WAITING} recipes waiting. Try again once they’ve looked at some.`);
  if (!to.length) return; // nothing new for them: the other phone sent it a moment ago
  const name = norm(body.addedBy).slice(0, 24);
  await env.DB.batch(to.map((g) => env.DB.prepare(
    `INSERT INTO sends (recipe_id, from_group, to_group, from_name, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(recipe_id, to_group) DO UPDATE SET status = 'waiting', from_name = excluded.from_name, created_at = excluded.created_at`,
  ).bind(recipe.id, env.group, g.id, name, now())));
  const from = [name, (await groupInfo(env)).name].filter(Boolean).join(', ');
  const tell = (groups, title) => groups.length && ctx.waitUntil(notifyAll(env, {
    title, body: `From ${from}. Tap to take a look.`, url: './#sent', tag: `send-${recipe.id}`,
  }, body.endpoint, (s) => groups.some((g) => g.id === s.group_id)));
  tell(to.filter((g) => !g.has), `A recipe for you: ${recipe.title}`);
  tell(to.filter((g) => g.has), `Updated recipe: ${recipe.title}`);
}

// Saves the copy, or brings the one they have up to date. Everything happens in one batch that only works while the
// row is still waiting, so two phones tapping Add at once make one copy.
async function keep(env, ctx, id, body) {
  const gone = 'That one’s been dealt with already, or it’s no longer shared.';
  const row = await env.DB.prepare(
    `SELECT r.title, g.name AS from_group, (SELECT c.id FROM recipes c WHERE c.group_id = s.to_group AND c.source_id = s.recipe_id) AS copy_id
     FROM sends s JOIN recipes r ON r.id = s.recipe_id JOIN groups g ON g.id = s.from_group WHERE s.id = ? AND s.to_group = ? AND s.status = 'waiting'`,
  ).bind(id, env.group).first();
  if (!row) fail(404, gone);
  const { results } = await env.DB.prepare('SELECT title FROM recipes WHERE group_id = ? AND id != ?').bind(env.group, row.copy_id || 0).all();
  const title = copyTitle(row.title, row.from_group, results.map((r) => r.title));
  const key = prefix(env) + keyOf(title);
  const t = now();
  const name = norm(body.addedBy).slice(0, 24);
  const photo = `${t}-${crypto.randomUUID().slice(0, 13)}`;
  const WAITING = "s.id = ? AND s.to_group = ? AND s.status = 'waiting'";
  let saved;
  try {
    [saved] = await env.DB.batch([
      row.copy_id
        ? env.DB.prepare(
          `UPDATE recipes SET title = ?, title_key = ?, source_url = r.source_url, servings = r.servings, minutes = r.minutes, ingredients = r.ingredients,
             steps = r.steps, note = r.note, tags = r.tags, image_at = CASE WHEN r.image_at = '' THEN '' ELSE ? END, copied_at = ?, updated_at = ?
           FROM sends s JOIN recipes r ON r.id = s.recipe_id WHERE recipes.id = ? AND recipes.group_id = s.to_group AND ${WAITING} RETURNING recipes.id AS id`,
        ).bind(title, key, photo, t, t, row.copy_id, id, env.group)
        : env.DB.prepare(
          `INSERT INTO recipes (group_id, title, title_key, source_url, servings, minutes, ingredients, steps, note, tags, image_at, added_by, source_id, source_group, copied_at, created_on, updated_at)
           SELECT s.to_group, ?, ?, r.source_url, r.servings, r.minutes, r.ingredients, r.steps, r.note, r.tags, CASE WHEN r.image_at = '' THEN '' ELSE ? END, ?, s.recipe_id, s.from_group, ?, ?, ?
           FROM sends s JOIN recipes r ON r.id = s.recipe_id WHERE ${WAITING} RETURNING id`,
        ).bind(title, key, photo, name, t, t.slice(0, 10), t, id, env.group),
      env.DB.prepare(
        `DELETE FROM recipe_images WHERE recipe_id IN (SELECT c.id FROM sends s JOIN recipes c ON c.group_id = s.to_group AND c.source_id = s.recipe_id WHERE ${WAITING})`,
      ).bind(id, env.group),
      env.DB.prepare(
        `INSERT INTO recipe_images (recipe_id, data)
         SELECT c.id, i.data FROM sends s JOIN recipes c ON c.group_id = s.to_group AND c.source_id = s.recipe_id JOIN recipe_images i ON i.recipe_id = s.recipe_id WHERE ${WAITING}`,
      ).bind(id, env.group),
      // Not if the copy was deleted a moment ago: then nothing was saved, and it stays waiting.
      env.DB.prepare("UPDATE sends SET status = 'done', created_at = ? WHERE id = ? AND to_group = ? AND status = 'waiting' AND EXISTS (SELECT 1 FROM recipes c WHERE c.group_id = sends.to_group AND c.source_id = sends.recipe_id)").bind(t, id, env.group),
    ]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err.message))) fail(409, `“${title}” is already in the recipe box.`);
    throw err;
  }
  const savedId = saved.results[0]?.id;
  if (!savedId) fail(404, gone);
  ctx.waitUntil(notifyGroup(env, {
    title: `${row.copy_id ? 'Updated recipe' : 'New recipe'}: ${title}`, body: `${name ? `${name} ${row.copy_id ? 'updated' : 'added'} it` : row.copy_id ? 'Updated' : 'Added'} from ${row.from_group}`, url: './#recipes', tag: `recipe-${savedId}`,
  }, body.endpoint));
  return savedId;
}
