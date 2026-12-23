// APP FILE: groups. Each group (a couple, a household) has its own PIN and its own separate kitchen.
//
//   POST /api/groups/list       {pin}         -> {groups}         group 1 only
//   POST /api/groups            {pin, name}   -> {code, groups}   group 1 only; the new group's PIN, shown once
//   POST /api/groups/:id/code   {pin}         -> {code, groups}   group 1 only; replaces a group's PIN
//   DELETE /api/groups/:id      {pin}         -> {groups}         group 1 only; removes a group and everything in it
//   POST /api/groups/:id/name   {pin, name}   -> {group}          any group, its own name only
//   POST /api/push/test         {pin, endpoint}                   any group
//
// Group 1 is the owner's. Its PIN is the APP_PIN secret. Other groups' PINs are made here and only a hash is kept.
//
// Every route starts with:  env = await enter(request, body, env);
// From then on env.group is the group's id, and EVERY query must be limited to it:
//   recipes, grocery_checks, grocery_edits, grocery_extras, places, tonight, push_subs have a group_id column.
//   plan, votes, ratings, recipe_images belong to a recipe: use the MINE condition below.
import { fail, json, readBody, norm, now } from './lib.js';
import { notifyAll } from './push.js';

const OWNER = 1;
const MAX_WRONG = 30;        // wrong PINs allowed per address per hour
const IMPORTS_PER_DAY = 40;  // per group, because the AI key is the owner's

// For tables that hang off a recipe. Bind env.group.
export const MINE = 'recipe_id IN (SELECT id FROM recipes WHERE group_id = ?)';

// Three columns must be unique per group but were built unique overall (title_key, item_key, settings.name).
// Other groups' values carry the group number in front; group 1's are stored plain.
export const prefix = (env) => (env.group === OWNER ? '' : `${env.group}|`);

const tidyCode = (s) => norm(s).toLowerCase().replace(/[\s-]+/g, '-');
async function hash(code) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`whats-for-dinner:${code}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Who is this? Returns env with .group set, or fails with 401.
export async function enter(request, body, env) {
  const pin = String(body?.pin || '').trim();
  if (!pin) fail(401, 'Enter your group PIN: tap the bell in the top right.');
  const who = request.headers.get('CF-Connecting-IP') || 'local';
  const hour = now().slice(0, 13);
  const tries = await env.DB.prepare('SELECT n FROM wrong_pins WHERE who = ? AND hour = ?').bind(who, hour).first();
  if (tries?.n >= MAX_WRONG) fail(429, 'Too many wrong PINs. Try again in an hour.');

  let id = null;
  if (env.APP_PIN && pin === String(env.APP_PIN)) id = OWNER;
  else id = (await env.DB.prepare('SELECT id FROM groups WHERE code_hash = ?').bind(await hash(tidyCode(pin))).first())?.id;
  if (!id) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM wrong_pins WHERE hour < ?').bind(hour),
      env.DB.prepare('INSERT INTO wrong_pins (who, hour, n) VALUES (?, ?, 1) ON CONFLICT(who, hour) DO UPDATE SET n = n + 1').bind(who, hour),
    ]);
    fail(401, 'That group PIN isn’t right. Tap the bell in the top right to check it.');
  }
  const scoped = Object.create(env); // same bindings, plus the group
  scoped.group = id;
  return scoped;
}

// Push to this group's phones only.
export const notifyGroup = (env, message, skipEndpoint) => notifyAll(env, message, skipEndpoint, (s) => s.group_id === env.group);

export async function groupInfo(env) {
  const g = await env.DB.prepare('SELECT name FROM groups WHERE id = ?').bind(env.group).first();
  return { id: env.group, name: g?.name || '', owner: env.group === OWNER, canEdit: true }; // canEdit: this Worker can rename and delete groups
}

export async function countImport(env) {
  const day = now().slice(0, 10);
  const { import_n: n } = await env.DB.prepare(
    'UPDATE groups SET import_n = CASE WHEN import_day = ? THEN import_n + 1 ELSE 1 END, import_day = ? WHERE id = ? RETURNING import_n',
  ).bind(day, day, env.group).first();
  if (n > IMPORTS_PER_DAY) fail(429, `Your group has used its ${IMPORTS_PER_DAY} imports for today. Try again tomorrow, or type the recipe in.`);
}

// ---------- Routes ----------

const WORDS = ('apple apricot bagel basil beet berry biscuit butter cashew celery cherry chive cider cinnamon clove cocoa coconut cookie corn cumin '
  + 'curry date dill fennel fig garlic ginger grape hazel honey kale lemon lentil lime mango maple melon mint miso muffin mustard noodle nutmeg oat olive '
  + 'onion orange papaya parsley pasta peach peanut pear pecan pepper pickle plum potato pretzel pumpkin quince radish raisin rice saffron sage sesame '
  + 'spinach squash taco thyme toast tomato turnip vanilla waffle walnut').split(' ');
function newCode() {
  const r = crypto.getRandomValues(new Uint32Array(4));
  return [...[0, 1, 2].map((i) => WORDS[r[i] % WORDS.length]), String(1000 + (r[3] % 9000))].join('-');
}

async function list(env) {
  const { results } = await env.DB.prepare(
    'SELECT g.id, g.name, (SELECT COUNT(*) FROM recipes r WHERE r.group_id = g.id) AS recipes FROM groups g ORDER BY g.id',
  ).all();
  return results;
}

// A group name that's filled in and that no other group has.
async function freeName(env, raw, except) {
  const name = norm(raw).slice(0, 40).trim();
  if (!name) fail(400, 'Give the group a name first.');
  if ((await list(env)).some((g) => g.id !== except && g.name.toLowerCase() === name.toLowerCase())) fail(409, `There’s already a group called “${name}”.`);
  return name;
}

// Everything a group has, all at once or not at all. Copies other groups made of its recipes are theirs and stay.
// A new table that holds a group's data needs a line here.
async function removeGroup(env, id) {
  if (id === OWNER) fail(400, 'Your own group can’t be deleted.');
  if (!(await env.DB.prepare('SELECT id FROM groups WHERE id = ?').bind(id).first())) fail(404, 'That group no longer exists.');
  const sql = (text) => env.DB.prepare(text).bind(id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sends WHERE from_group = ? OR to_group = ?').bind(id, id),
    ...['plan', 'votes', 'ratings', 'recipe_images'].map((t) => sql(`DELETE FROM ${t} WHERE ${MINE}`)),
    sql('DELETE FROM tonight_votes WHERE place_id IN (SELECT id FROM places WHERE group_id = ?)'),
    ...['recipes', 'places', 'tonight', 'rounds', 'grocery_checks', 'grocery_edits', 'grocery_extras'].map((t) => sql(`DELETE FROM ${t} WHERE group_id = ?`)),
    env.DB.prepare('DELETE FROM settings WHERE name LIKE ?').bind(`${id}|%`),
    sql('UPDATE push_subs SET group_id = 0 WHERE group_id = ?'), // no group yet: the phone keeps notifications for the next PIN it opens
    sql('DELETE FROM groups WHERE id = ?'),
  ]);
}

export async function groupsRoute(m, path, request, env) {
  const gone = m === 'DELETE' && path.match(/^\/api\/groups\/(\d+)$/);
  if (!gone && (m !== 'POST' || !/^\/api\/(groups(\/|$)|push\/test$)/.test(path))) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);

  if (path === '/api/push/test') {
    const endpoint = String(body.endpoint || '');
    if (!(await env.DB.prepare('SELECT 1 AS ok FROM push_subs WHERE endpoint = ?').bind(endpoint).first())) fail(404, 'This device is not subscribed yet.');
    await notifyAll(env, { title: env.APP_NAME || 'Notifications', body: 'Notifications are working.', url: './', tag: 'test' }, null, (s) => s.endpoint === endpoint);
    return json({ ok: true });
  }

  const rename = path.match(/^\/api\/groups\/(\d+)\/name$/);
  if (rename) {
    // The id is the group on the phone's screen. It differs from the PIN's group if someone has just typed another PIN.
    if (Number(rename[1]) !== env.group) fail(409, 'That PIN is for a different group. Tap Done first, then try again.');
    const name = await freeName(env, body.name, env.group);
    await env.DB.prepare('UPDATE groups SET name = ? WHERE id = ?').bind(name, env.group).run();
    return json({ ok: true, group: await groupInfo(env) });
  }

  if (env.group !== OWNER) fail(403, 'Only the app’s owners can manage groups.');
  if (gone) {
    await removeGroup(env, Number(gone[1]));
    return json({ ok: true, groups: await list(env) });
  }
  if (path === '/api/groups/list') return json({ ok: true, groups: await list(env) });

  if (path === '/api/groups') {
    const name = await freeName(env, body.name);
    const code = newCode();
    await env.DB.prepare('INSERT INTO groups (name, code_hash, created_at) VALUES (?, ?, ?)').bind(name, await hash(code), now()).run();
    return json({ ok: true, code, groups: await list(env) }, 201);
  }

  const one = path.match(/^\/api\/groups\/(\d+)\/code$/);
  if (one) {
    const id = Number(one[1]);
    if (id === OWNER) fail(400, 'Your own PIN is changed with: npx wrangler secret put APP_PIN');
    const code = newCode();
    const row = await env.DB.prepare('UPDATE groups SET code_hash = ? WHERE id = ? RETURNING id').bind(await hash(code), id).first();
    if (!row) fail(404, 'That group no longer exists.');
    return json({ ok: true, code, groups: await list(env) });
  }
  return null;
}
