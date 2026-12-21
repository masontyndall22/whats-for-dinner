// APP FILE: the places a group orders from or goes out to. Each group keeps its own list.
//
//   POST   /api/places       {pin, name, cuisine?, price?, away?, ways?, url?, addedBy}   -> savedId
//   PUT    /api/places/:id   {pin, name, cuisine?, price?, away?, ways?, url?}
//   DELETE /api/places/:id   {pin}
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter } from './groups.js';
import { AWAY, WAYS, tidyLink } from '../../js/tonight.js';

const MOST = 200;

export async function placesRoute(m, path, request, env) {
  const one = path.match(/^\/api\/places\/(\d+)$/);
  if (!((path === '/api/places' && m === 'POST') || (one && ['PUT', 'DELETE'].includes(m)))) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);
  const id = one ? Number(one[1]) : null;

  if (m === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('UPDATE tonight SET winner = NULL WHERE group_id = ? AND winner = ?').bind(env.group, id),
      env.DB.prepare('DELETE FROM places WHERE id = ? AND group_id = ?').bind(id, env.group),
    ]);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const p = clean(body);
  const same = await env.DB.prepare('SELECT id, name FROM places WHERE group_id = ? AND name_key = ?').bind(env.group, keyOf(p.name)).first();
  if (same && same.id !== id) fail(409, `“${same.name}” is already on your list.`);

  let row;
  if (id) {
    row = await env.DB.prepare('UPDATE OR IGNORE places SET name = ?, name_key = ?, cuisine = ?, price = ?, away = ?, ways = ?, url = ?, updated_at = ? WHERE id = ? AND group_id = ? RETURNING id')
      .bind(p.name, keyOf(p.name), p.cuisine, p.price, p.away, p.ways, p.url, now(), id, env.group).first();
    if (!row) fail(404, 'That place is no longer on your list.');
  } else {
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM places WHERE group_id = ?').bind(env.group).first();
    if (n >= MOST) fail(409, `That’s ${MOST} places, the most a list can hold. Remove one first.`);
    row = await env.DB.prepare('INSERT OR IGNORE INTO places (group_id, name, name_key, cuisine, price, away, ways, url, added_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(env.group, p.name, keyOf(p.name), p.cuisine, p.price, p.away, p.ways, p.url, norm(body.addedBy).slice(0, 24), now()).first();
    if (!row) fail(409, `“${p.name}” is already on your list.`); // both phones added it at once
  }
  return json({ ok: true, savedId: row.id, ...(await snapshot(env, body.addedBy)) }, id ? 200 : 201);
}

function clean(body) {
  const name = norm(body.name).slice(0, 60);
  if (!name) fail(400, 'Give the place a name first.');
  const url = tidyLink(body.url);
  if (url === null) fail(400, 'That link doesn’t look right. Copy it from the page where you order.');
  return {
    name, url, cuisine: norm(body.cuisine).slice(0, 30),
    price: [1, 2, 3].includes(body.price) ? body.price : null,
    away: AWAY.includes(body.away) ? body.away : null,
    ways: JSON.stringify(WAYS.filter((w) => Array.isArray(body.ways) && body.ways.includes(w))),
  };
}
