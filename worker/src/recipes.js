// APP FILE: the recipe box.
//
//   GET    /api/recipes/:id/image   the photo, if ?v= is its exact version   (no PIN)
//   POST   /api/recipes             add    {pin, title, sourceUrl, servings, minutes, ingredients[], steps[], note, tags[]?, image?, addedBy?, endpoint?}
//   PUT    /api/recipes/:id         edit   same body
//   DELETE /api/recipes/:id         delete {pin}
//   POST   /api/recipes/:id/checked  {pin}   looked over after being shared from a phone (share.js); saving an edit does this too
//   POST   /api/recipes/:id/deck    {pin, exclude}   true = leave it out of the swipe deck. Not an edit: groups with a copy aren't affected
//   POST   /api/recipes/:id/rating  {pin, stars, cleanup, addedBy}   stars 1-5, cleanup 1-3, null = not rated
//
// tags: left out = keep what's there.
// image: left out = keep what's there, '' = remove it, 'data:image/jpeg;base64,...' = replace it.
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { snapshot } from './kitchen.js';
import { enter, notifyGroup, prefix } from './groups.js';

const MAX = { title: 120, note: 500, name: 24, url: 1000, line: 300, step: 2000, lines: 80, tags: 6, tag: 24, image: 900_000 };

export async function recipesRoute(m, path, request, env, ctx) {
  const img = path.match(/^\/api\/recipes\/(\d+)\/image$/);
  if (img && m === 'GET') return photo(env, Number(img[1]), new URL(request.url).searchParams.get('v'));

  if (m === 'POST' && path === '/api/recipes') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const r = clean(body);
    const id = await add(env, r);
    ctx.waitUntil(notifyGroup(env, {
      title: `New recipe: ${r.title}`,
      body: r.addedBy ? `${r.addedBy} added it to the recipe box` : 'Added to the recipe box',
      url: './#recipes', tag: `recipe-${id}`,
    }, body.endpoint));
    return json({ ok: true, savedId: id, ...(await snapshot(env, body.addedBy)) }, 201);
  }

  const rate = path.match(/^\/api\/recipes\/(\d+)\/rating$/);
  if (rate && m === 'POST') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    await saveRating(env, Number(rate[1]), body);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const checked = path.match(/^\/api\/recipes\/(\d+)\/checked$/);
  if (checked && m === 'POST') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    await env.DB.prepare('UPDATE recipes SET needs_check = 0 WHERE id = ? AND group_id = ?').bind(Number(checked[1]), env.group).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const deck = path.match(/^\/api\/recipes\/(\d+)\/deck$/);
  if (deck && m === 'POST') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    await env.DB.prepare('UPDATE recipes SET no_swipe = ? WHERE id = ? AND group_id = ?').bind(body.exclude ? 1 : 0, Number(deck[1]), env.group).run();
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }

  const one = path.match(/^\/api\/recipes\/(\d+)$/);
  if (one && m === 'PUT') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const id = Number(one[1]);
    await edit(env, id, clean(body));
    return json({ ok: true, savedId: id, ...(await snapshot(env, body.addedBy)) });
  }
  if (one && m === 'DELETE') {
    const body = await readBody(request);
    env = await enter(request, body, env);
    const id = Number(one[1]);
    await mustBeMine(env, id);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM plan WHERE recipe_id = ?').bind(id),
      env.DB.prepare('DELETE FROM votes WHERE recipe_id = ?').bind(id),
      env.DB.prepare('DELETE FROM ratings WHERE recipe_id = ?').bind(id),
      env.DB.prepare('DELETE FROM recipe_images WHERE recipe_id = ?').bind(id),
      env.DB.prepare('DELETE FROM sends WHERE recipe_id = ?').bind(id),
      env.DB.prepare('DELETE FROM recipes WHERE id = ?').bind(id),
    ]);
    return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
  }
  return null;
}

async function mustBeMine(env, id) {
  if (!(await env.DB.prepare('SELECT id FROM recipes WHERE id = ? AND group_id = ?').bind(id, env.group).first())) fail(404, 'That recipe no longer exists.');
}

async function saveRating(env, id, body) {
  const name = norm(body.addedBy).slice(0, MAX.name);
  if (!name) fail(400, 'Enter your name first, so your rating is yours.');
  const pick = (v, max) => (Number.isInteger(v) && v >= 1 && v <= max ? v : null);
  const stars = pick(body.stars, 5);
  const cleanup = pick(body.cleanup, 3);
  await mustBeMine(env, id);
  await (stars || cleanup
    ? env.DB.prepare('INSERT OR REPLACE INTO ratings (recipe_id, rater, rater_name, stars, cleanup, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, keyOf(name), name, stars, cleanup, now())
    : env.DB.prepare('DELETE FROM ratings WHERE recipe_id = ? AND rater = ?').bind(id, keyOf(name))).run();
}

// An <img> can't send a PIN, so the version in the address, which only the group is given, does the job.
async function photo(env, id, version) {
  const row = await env.DB.prepare('SELECT i.data FROM recipe_images i JOIN recipes r ON r.id = i.recipe_id WHERE r.id = ? AND r.image_at = ?').bind(id, String(version || '')).first();
  if (!row) fail(404, 'No photo for that recipe.');
  const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
  // The address changes whenever the photo does (?v=), so phones can keep it for good.
  return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
}

const whole = (v, max) => { const n = Math.round(Number(v)); return n >= 1 && n <= max ? n : null; };
const lines = (v, cap) => (Array.isArray(v) ? v : []).map((s) => norm(s).slice(0, cap)).filter(Boolean).slice(0, MAX.lines);

// Trimmed, capped, and no tag twice ("Crockpot" and "crockpot" are the same).
function tagsOf(raw) {
  const out = new Map();
  for (const t of raw) { const s = norm(t).slice(0, MAX.tag); if (s && !out.has(keyOf(s))) out.set(keyOf(s), s); }
  return [...out.values()].slice(0, MAX.tags);
}

export function clean(body) {
  const title = norm(body.title).slice(0, MAX.title);
  if (!title) fail(400, 'Give the recipe a name.');
  const sourceUrl = norm(body.sourceUrl).slice(0, MAX.url);
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) fail(400, 'The link should start with http:// or https://.');
  let image;
  if (body.image === '') image = '';
  else if (body.image != null) {
    const hit = String(body.image).match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/);
    if (!hit) fail(400, 'That photo could not be read. Try a different one.');
    if (hit[1].length > MAX.image) fail(400, 'That photo is too large. Try a different one.');
    [, image] = hit;
  }
  return {
    title, sourceUrl, image,
    servings: whole(body.servings, 100), minutes: whole(body.minutes, 2880),
    ingredients: JSON.stringify(lines(body.ingredients, MAX.line)),
    steps: JSON.stringify(lines(body.steps, MAX.step)),
    tags: Array.isArray(body.tags) ? JSON.stringify(tagsOf(body.tags)) : null,
    note: norm(body.note).slice(0, MAX.note), addedBy: norm(body.addedBy).slice(0, MAX.name),
  };
}

function dup(title) { fail(409, `“${title}” is already in the recipe box.`); }
const isDup = (err) => /UNIQUE/i.test(String(err.message));

async function savePhoto(env, id, image) {
  if (image === undefined) return;
  if (image === '') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM recipe_images WHERE recipe_id = ?').bind(id),
      env.DB.prepare("UPDATE recipes SET image_at = '' WHERE id = ?").bind(id),
    ]);
    return;
  }
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO recipe_images (recipe_id, data) VALUES (?, ?)').bind(id, image),
    env.DB.prepare('UPDATE recipes SET image_at = ? WHERE id = ?').bind(`${now()}-${crypto.randomUUID().slice(0, 13)}`, id),
  ]);
}

export async function add(env, r) {
  const t = now();
  let row;
  try {
    row = await env.DB.prepare(
      `INSERT INTO recipes (group_id, title, title_key, source_url, servings, minutes, ingredients, steps, note, tags, needs_check, added_by, created_on, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    ).bind(env.group, r.title, prefix(env) + keyOf(r.title), r.sourceUrl, r.servings, r.minutes, r.ingredients, r.steps, r.note, r.tags || '[]', r.needsCheck ? 1 : 0, r.addedBy, t.slice(0, 10), t).first();
  } catch (err) { if (isDup(err)) dup(r.title); throw err; }
  await savePhoto(env, row.id, r.image);
  return row.id;
}

async function edit(env, id, r) {
  let row;
  try {
    row = await env.DB.prepare(
      `UPDATE recipes SET title = ?, title_key = ?, source_url = ?, servings = ?, minutes = ?, ingredients = ?, steps = ?, note = ?, tags = COALESCE(?, tags), needs_check = 0, updated_at = ?
       WHERE id = ? AND group_id = ? RETURNING id`,
    ).bind(r.title, prefix(env) + keyOf(r.title), r.sourceUrl, r.servings, r.minutes, r.ingredients, r.steps, r.note, r.tags, now(), id, env.group).first();
  } catch (err) { if (isDup(err)) dup(r.title); throw err; }
  if (!row) fail(404, 'That recipe no longer exists. Refresh and try again.');
  await savePhoto(env, id, r.image);
}
