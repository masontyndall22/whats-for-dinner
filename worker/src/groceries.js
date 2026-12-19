// APP FILE: ticks and extra items on the grocery list. The combined list itself is worked out on the
// phone (js/grocery.js) from this week's meals, so it is always current.
//
//   POST   /api/groceries/check        {pin, key, on}
//   POST   /api/groceries/extras       {pin, title, addedBy?}
//   DELETE /api/groceries/extras/:id   {pin}
import { fail, json, readBody, checkPin, norm, now } from './lib.js';
import { snapshot } from './kitchen.js';

export async function groceriesRoute(m, path, request, env) {
  if (m === 'POST' && path === '/api/groceries/check') {
    const body = await readBody(request);
    checkPin(body, env);
    const key = norm(body.key).slice(0, 300);
    if (!key) fail(400, 'Nothing to tick.');
    await (body.on
      ? env.DB.prepare('INSERT OR REPLACE INTO grocery_checks (item_key, updated_at) VALUES (?, ?)').bind(key, now())
      : env.DB.prepare('DELETE FROM grocery_checks WHERE item_key = ?').bind(key)).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  if (m === 'POST' && path === '/api/groceries/extras') {
    const body = await readBody(request);
    checkPin(body, env);
    const title = norm(body.title).slice(0, 80);
    if (!title) fail(400, 'Type what you need first.');
    await env.DB.prepare('INSERT INTO grocery_extras (title, added_by, updated_at) VALUES (?, ?, ?)')
      .bind(title, norm(body.addedBy).slice(0, 24), now()).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) }, 201);
  }
  const one = path.match(/^\/api\/groceries\/extras\/(\d+)$/);
  if (one && m === 'DELETE') {
    const body = await readBody(request);
    checkPin(body, env);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM grocery_extras WHERE id = ?').bind(Number(one[1])),
      env.DB.prepare('DELETE FROM grocery_checks WHERE item_key = ?').bind(`extra:${one[1]}`),
    ]);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  return null;
}
