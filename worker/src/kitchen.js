// APP FILE: the one snapshot every screen is drawn from.
//
//   POST /api/kitchen   {pin, addedBy, endpoint?}  ->  {group, recipes, plan, checks, extras, edits, swipe, places, tonight, sent, updated}
//   A POST so the PIN never sits in an address. Reading needs the PIN too: it says whose kitchen to open.
//   swipe holds only what that person may see (js/match.js, viewFor).
//
// Every write in recipes.js, plan.js and groceries.js returns this same shape.
import { fail, json, readBody, keyOf } from './lib.js';
import { enter, groupInfo, prefix, MINE } from './groups.js';
import { sharedQuery, sharedToApi } from './sends.js';
import { swipeData } from './swipe.js';
import { tonightData } from './tonight.js';
import { viewTonight } from '../../js/tonight.js';
import { viewFor } from '../../js/match.js';

export async function kitchenRoute(m, path, request, env) {
  if (path !== '/api/kitchen') return null;
  if (m !== 'POST') fail(400, 'This app has been updated. Close it fully and open it again.');
  const body = await readBody(request);
  env = await enter(request, body, env);
  // A subscribed phone gets the notifications of whichever group it last opened.
  if (body.endpoint) await env.DB.prepare('UPDATE push_subs SET group_id = ? WHERE endpoint = ? AND group_id != ?').bind(env.group, String(body.endpoint), env.group).run();
  return json({ ok: true, ...(await snapshot(env, body.addedBy)) });
}

const list = (s) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; } };

const recipeToApi = (r, ratings, shared) => ({
  id: r.id, title: r.title, sourceUrl: r.source_url, servings: r.servings, minutes: r.minutes,
  ingredients: list(r.ingredients), steps: list(r.steps), note: r.note, tags: list(r.tags), needsCheck: Boolean(r.needs_check), noSwipe: Boolean(r.no_swipe),
  carry: Boolean(r.carry), seen: Boolean(r.seen), passes: r.passes, lastWeek: r.last_week, backWeek: r.back_week,
  ratings: ratings.filter((x) => x.recipe_id === r.id).map((x) => ({ who: x.rater, name: x.rater_name, stars: x.stars, cleanup: x.cleanup })),
  image: r.image_at ? `/api/recipes/${r.id}/image?v=${encodeURIComponent(r.image_at)}` : '',
  from: r.source_name || '', sharedWith: shared.filter((s) => s.recipe_id === r.id).map((s) => sharedToApi(s, r.updated_at)),
  addedBy: r.added_by, date: r.created_on, updated: r.updated_at,
});

// A recipe another group has shared (sends.js): only what's needed to look it over.
const sentToApi = (r) => ({
  id: r.send_id, fromGroup: r.from_group, fromName: r.from_name,
  title: r.title, sourceUrl: r.source_url, servings: r.servings, minutes: r.minutes,
  ingredients: list(r.ingredients), steps: list(r.steps), note: r.note, tags: list(r.tags),
  image: r.image_at ? `/api/recipes/${r.id}/image?v=${encodeURIComponent(r.image_at)}` : '',
  copyId: r.copy_id || null, copyEdited: Boolean(r.copy_edited), // the copy this group already has: then it's an update
});

export async function snapshot(env, me) {
  const { votes, limit, week: weekNo, round } = await swipeData(env);
  const [recipes, plan, checks, extras, ratings, sent, shared, edits] = (await env.DB.batch([
    env.DB.prepare('SELECT r.*, g.name AS source_name FROM recipes r LEFT JOIN groups g ON g.id = r.source_group WHERE r.group_id = ? ORDER BY r.id').bind(env.group),
    env.DB.prepare(`SELECT * FROM plan WHERE ${MINE} ORDER BY id`).bind(env.group),
    env.DB.prepare('SELECT item_key FROM grocery_checks WHERE group_id = ?').bind(env.group),
    env.DB.prepare('SELECT * FROM grocery_extras WHERE group_id = ? ORDER BY id').bind(env.group),
    env.DB.prepare(`SELECT * FROM ratings WHERE ${MINE} ORDER BY rater`).bind(env.group),
    env.DB.prepare(
      `SELECT r.*, s.id AS send_id, s.from_name, g.name AS from_group, c.id AS copy_id, c.updated_at > c.copied_at AS copy_edited
       FROM sends s JOIN recipes r ON r.id = s.recipe_id JOIN groups g ON g.id = s.from_group LEFT JOIN recipes c ON c.group_id = s.to_group AND c.source_id = s.recipe_id
       WHERE s.to_group = ? AND s.status = 'waiting' ORDER BY s.created_at, s.id`,
    ).bind(env.group),
    sharedQuery(env),
    env.DB.prepare('SELECT item_key, amount FROM grocery_edits WHERE group_id = ?').bind(env.group),
  ])).map((r) => r.results);
  const out = await tonightData(env);
  const week = plan.map((p) => ({ id: p.id, recipeId: p.recipe_id, day: p.day, servings: p.servings, via: p.via, addedBy: p.added_by }));
  const box = recipes.map((r) => recipeToApi(r, ratings, shared));
  return {
    updated: new Date().toISOString(),
    group: await groupInfo(env),
    recipes: box,
    plan: week,
    swipe: viewFor({ recipes: box, plan: week, votes, limit, week: weekNo, round, me: keyOf(me) }),
    places: out.places,
    tonight: viewTonight({ ...out, me: keyOf(me).slice(0, 24) }),
    checks: checks.map((c) => c.item_key.slice(prefix(env).length)),
    edits: Object.fromEntries(edits.map((e) => [e.item_key.slice(prefix(env).length), e.amount])),
    sent: sent.map(sentToApi),
    extras: extras.map((e) => ({ id: e.id, title: e.title, addedBy: e.added_by })),
  };
}
