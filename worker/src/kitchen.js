// APP FILE: the one snapshot every screen is drawn from.
//
//   GET /api/kitchen?me=<name>   {recipes, plan, checks, extras, swipe, updated}   (no PIN: reads are public)
//   swipe holds only what that person may see (js/match.js, viewFor).
//
// Every write in recipes.js, plan.js and groceries.js returns this same shape.
import { json, keyOf } from './lib.js';
import { swipeData } from './swipe.js';
import { viewFor } from '../../js/match.js';

export async function kitchenRoute(m, path, request, env) {
  if (m === 'GET' && path === '/api/kitchen') return json({ ok: true, ...(await snapshot(env, new URL(request.url).searchParams.get('me'))) });
  return null;
}

const list = (s) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; } };

const recipeToApi = (r, ratings) => ({
  id: r.id, title: r.title, sourceUrl: r.source_url, servings: r.servings, minutes: r.minutes,
  ingredients: list(r.ingredients), steps: list(r.steps), note: r.note, 
  carry: Boolean(r.carry), seen: Boolean(r.seen), passes: r.passes, lastWeek: r.last_week, backWeek: r.back_week,
  ratings: ratings.filter((x) => x.recipe_id === r.id).map((x) => ({ who: x.rater, name: x.rater_name, stars: x.stars, cleanup: x.cleanup })),
  image: r.image_at ? `/api/recipes/${r.id}/image?v=${encodeURIComponent(r.image_at)}` : '',
  addedBy: r.added_by, date: r.created_on, updated: r.updated_at,
});

export async function snapshot(env, me) {
  const { votes, limit, week: weekNo, cards } = await swipeData(env);
  const [recipes, plan, checks, extras, ratings] = (await env.DB.batch([
    env.DB.prepare('SELECT * FROM recipes ORDER BY id'),
    env.DB.prepare('SELECT * FROM plan ORDER BY id'),
    env.DB.prepare('SELECT item_key FROM grocery_checks'),
    env.DB.prepare('SELECT * FROM grocery_extras ORDER BY id'),
    env.DB.prepare('SELECT * FROM ratings ORDER BY rater'),
  ])).map((r) => r.results);
  const week = plan.map((p) => ({ id: p.id, recipeId: p.recipe_id, day: p.day, servings: p.servings, via: p.via, addedBy: p.added_by }));
  const box = recipes.map((r) => recipeToApi(r, ratings));
  return {
    updated: new Date().toISOString(),
    recipes: box,
    plan: week,
    swipe: viewFor({ recipes: box, plan: week, votes, limit, week: weekNo, cards, me: keyOf(me) }),
    checks: checks.map((c) => c.item_key),
    extras: extras.map((e) => ({ id: e.id, title: e.title, addedBy: e.added_by })),
  };
}
