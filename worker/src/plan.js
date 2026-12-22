// APP FILE: this week's meals.
//
//   POST   /api/plan         add a recipe  {pin, recipeId, addedBy?, endpoint?}
//   PUT    /api/plan/:id     change it     {pin, day, servings}      (day 0-6, 0 = Sunday, null = any day)
//   DELETE /api/plan/:id     take it off   {pin}   (a swiped match is voted down too; the next backup moves up)
//   POST   /api/plan/clear   start a new week: empties meals, swipes, ticks, list edits and ticked extras   {pin}
import { fail, json, readBody, norm, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter, notifyGroup, prefix, MINE } from './groups.js';
import { settleWeek, rolloverWork } from './swipe.js';

export async function planRoute(m, path, request, env, ctx) {
  if (m === 'POST' && path === '/api/plan/clear') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    await env.DB.batch([
      ...(await rolloverWork(env)),
      env.DB.prepare('DELETE FROM rounds WHERE group_id = ?').bind(env.group),
      env.DB.prepare(`DELETE FROM votes WHERE ${MINE}`).bind(env.group),
      env.DB.prepare(`DELETE FROM plan WHERE ${MINE}`).bind(env.group),
      env.DB.prepare("DELETE FROM grocery_extras WHERE group_id = ? AND (? || 'extra:' || id) IN (SELECT item_key FROM grocery_checks)").bind(env.group, prefix(env)),
      env.DB.prepare('DELETE FROM grocery_checks WHERE group_id = ?').bind(env.group),
      env.DB.prepare('DELETE FROM grocery_edits WHERE group_id = ?').bind(env.group),
    ]);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  if (m === 'POST' && path === '/api/plan') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const recipe = await env.DB.prepare('SELECT id, title, servings FROM recipes WHERE id = ? AND group_id = ?').bind(Number(body.recipeId) || 0, env.group).first();
    if (!recipe) fail(404, 'That recipe no longer exists. Refresh and try again.');
    const by = norm(body.addedBy).slice(0, 24);
    const added = await env.DB.prepare(
      'INSERT OR IGNORE INTO plan (recipe_id, day, servings, added_by, updated_at) VALUES (?, NULL, ?, ?, ?) RETURNING id',
    ).bind(recipe.id, recipe.servings, by, now()).first();
    if (added) {
      ctx.waitUntil(notifyGroup(env, {
        title: `On the menu: ${recipe.title}`, body: by ? `${by} added it to this week` : 'Added to this week',
        url: './#week', tag: `plan-${recipe.id}`,
      }, body.endpoint));
    }
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) }, 201);
  }

  const one = path.match(/^\/api\/plan\/(\d+)$/);
  if (one && m === 'PUT') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const day = Number.isInteger(body.day) && body.day >= 0 && body.day <= 6 ? body.day : null;
    const n = Math.round(Number(body.servings));
    const row = await env.DB.prepare(`UPDATE plan SET day = ?, servings = ?, updated_at = ? WHERE id = ? AND ${MINE} RETURNING id`)
      .bind(day, n >= 1 && n <= 100 ? n : null, now(), Number(one[1]), env.group).first();
    if (!row) fail(404, 'That meal is no longer on the list.');
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  if (one && m === 'DELETE') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const id = Number(one[1]);
    await env.DB.batch([
      env.DB.prepare(`UPDATE votes SET vote = 0 WHERE recipe_id = (SELECT recipe_id FROM plan WHERE id = ?) AND ${MINE}`).bind(id, env.group),
      env.DB.prepare(`DELETE FROM plan WHERE id = ? AND ${MINE}`).bind(id, env.group),
    ]);
    await settleWeek(env);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  return null;
}
