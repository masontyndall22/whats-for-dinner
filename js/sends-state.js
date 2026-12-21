// APP FILE: sharing recipes with other groups. Same pattern as state.js, which owns load() and write().
//
// sent: [{ id, fromGroup, fromName, title, sourceUrl, servings, minutes, ingredients[], steps[], note, tags[], image }]
//       recipes other groups have shared with this one, oldest first; null when the server hasn't been updated yet.
import { get, requirePin } from './store.js';
import { call } from './api.js';
import { write, isLive } from './state.js';
import { copyTitle } from './sends.js';
import { localDate } from './format.js';

// Preview mode: two pretend groups that never answer.
const pretend = [{ id: 2, name: 'The Lees' }, { id: 3, name: 'The Parkers' }];
const waiting = new Set(); // "recipe:group"

export const canShare = () => Boolean(get().sent);

// Who a recipe can go to: [{ id, name, waiting }]
export async function shareGroups(recipeId) {
  if (!isLive()) return pretend.map((g) => ({ ...g, waiting: waiting.has(`${recipeId}:${g.id}`) }));
  return (await call('POST', '/api/sends/groups', { recipeId, pin: requirePin() })).groups;
}

export const sendRecipe = (recipeId, to) => write('POST', '/api/sends', { recipeId, to }, () => { to.forEach((g) => waiting.add(`${recipeId}:${g}`)); return {}; });

// What the copy will be called here.
export const titleFor = (s) => copyTitle(s.title, s.fromGroup, get().recipes.map((r) => r.title));

// Returns the id of this group's new copy.
export async function keepSent(s) {
  const newId = Date.now();
  const { id, fromGroup, fromName, ...recipe } = s;
  const res = await write('POST', `/api/sends/${id}/add`, {}, (d) => ({
    sent: d.sent.filter((x) => x.id !== id),
    recipes: [...d.recipes, { ...recipe, id: newId, title: titleFor(s), ratings: [], addedBy: get().name, date: localDate() }],
  }));
  return res.savedId || newId;
}
export const dropSent = (id) => write('DELETE', `/api/sends/${id}`, {}, (d) => ({ sent: d.sent.filter((x) => x.id !== id) }));
