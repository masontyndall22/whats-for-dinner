// APP FILE: ticks, edits and extra items on the grocery list. The combined list itself is worked out on the
// phone (js/grocery.js) from this week's meals, so it is always current.
//
//   POST   /api/groceries/check        {pin, key, on}
//   POST   /api/groceries/edit         {pin, edits: [{key, amount} or {key, clear: true}]}   amount null = left off
//   POST   /api/groceries/extras       {pin, title, addedBy?}
//   DELETE /api/groceries/extras/:id   {pin}
import { fail, json, readBody, norm, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter, prefix } from './groups.js';

export async function groceriesRoute(m, path, request, env) {
  if (m === 'POST' && path === '/api/groceries/check') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const key = norm(body.key).slice(0, 300);
    if (!key || /^\d+\|/.test(key)) fail(400, 'Nothing to tick.'); // "2|..." is how group 2's keys are stored
    await (body.on
      ? env.DB.prepare('INSERT OR REPLACE INTO grocery_checks (item_key, group_id, updated_at) VALUES (?, ?, ?)').bind(prefix(env) + key, env.group, now())
      : env.DB.prepare('DELETE FROM grocery_checks WHERE item_key = ?').bind(prefix(env) + key)).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  if (m === 'POST' && path === '/api/groceries/edit') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const edits = Array.isArray(body.edits) ? body.edits.slice(0, 200) : [];
    if (!edits.length) fail(400, 'Nothing to change.');
    await env.DB.batch(edits.map((e) => {
      const key = norm(e?.key).slice(0, 300);
      if (!key || /^\d+\|/.test(key)) fail(400, 'Nothing to change.'); // "2|..." is how group 2's keys are stored
      if (e.clear) return env.DB.prepare('DELETE FROM grocery_edits WHERE item_key = ? AND group_id = ?').bind(prefix(env) + key, env.group);
      const amount = e.amount === null ? null : norm(e.amount).slice(0, 40);
      if (amount === '') fail(400, 'Type an amount first.');
      return env.DB.prepare('INSERT OR REPLACE INTO grocery_edits (item_key, group_id, amount, updated_at) VALUES (?, ?, ?, ?)').bind(prefix(env) + key, env.group, amount, now());
    }));
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  if (m === 'POST' && path === '/api/groceries/extras') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const title = norm(body.title).slice(0, 80);
    if (!title) fail(400, 'Type what you need first.');
    await env.DB.prepare('INSERT INTO grocery_extras (group_id, title, added_by, updated_at) VALUES (?, ?, ?, ?)')
      .bind(env.group, title, norm(body.addedBy).slice(0, 24), now()).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) }, 201);
  }
  const one = path.match(/^\/api\/groceries\/extras\/(\d+)$/);
  if (one && m === 'DELETE') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM grocery_extras WHERE id = ? AND group_id = ?').bind(Number(one[1]), env.group),
      env.DB.prepare('DELETE FROM grocery_checks WHERE item_key = ?').bind(`${prefix(env)}extra:${one[1]}`),
    ]);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  return null;
}
