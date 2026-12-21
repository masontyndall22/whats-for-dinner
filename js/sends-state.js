// APP FILE: sharing recipes with other groups. Same pattern as state.js, which owns load() and write().
//
// sent: [{ id, fromGroup, fromName, title, sourceUrl, servings, minutes, ingredients[], steps[], note, tags[], image }]
//         copyId, copyEdited (set when this group already has it, so it's an update) }]
//       recipes other groups have shared with this one, oldest first; null when the server hasn't been updated yet.
// On each recipe: from (the group it was copied from, or '') and sharedWith: [{ id, name, waiting, has, changed }].
//       has = they have a copy; changed = this recipe has been edited since that copy was made.
import { get, requirePin } from './store.js';
import { call } from './api.js';
import { write, isLive, recipeById } from './state.js';
import { copyTitle } from './sends.js';
import { localDate } from './format.js';

// Preview mode: two pretend groups that add whatever they're sent a moment later.
const pretend = [{ id: 2, name: 'The Lees' }, { id: 3, name: 'The Parkers' }];
const NEW = { waiting: false, has: false, changed: false };

export const canShare = () => Boolean(get().sent);
// Worth sending: not waiting for an answer, and not something they already have as it is.
export const canSend = (g) => !g.waiting && (!g.has || g.changed);
// Groups whose copy is behind this recipe.
export const behind = (r) => (r.sharedWith || []).filter((g) => g.changed && !g.waiting);

// Every other group, and how it stands with this recipe.
export async function shareGroups(recipeId) {
  if (!isLive()) return pretend.map((g) => ({ ...g, ...NEW, ...recipeById(recipeId)?.sharedWith?.find((x) => x.id === g.id) }));
  return (await call('POST', '/api/sends/groups', { recipeId, pin: requirePin() })).groups;
}

const mark = (recipes, id, to, patch) => recipes.map((r) => (r.id !== id ? r : {
  ...r, sharedWith: pretend.filter((g) => to.includes(g.id) || r.sharedWith?.some((x) => x.id === g.id)).map((g) => ({ ...g, ...NEW, ...r.sharedWith?.find((x) => x.id === g.id), ...(to.includes(g.id) ? patch : {}) })),
}));
export const sendRecipe = (recipeId, to) => write('POST', '/api/sends', { recipeId, to }, (d) => {
  setTimeout(() => { if (!isLive()) write('', '', {}, (now) => ({ recipes: mark(now.recipes, recipeId, to, { waiting: false, has: true, changed: false }) })); }, 4000);
  return { recipes: mark(d.recipes, recipeId, to, { waiting: true }) };
});

// What the copy will be called here.
export const titleFor = (s) => copyTitle(s.title, s.fromGroup, get().recipes.filter((r) => r.id !== s.copyId).map((r) => r.title));

// Makes this group's copy, or updates the one it has. Returns its id.
export async function keepSent(s) {
  const newId = s.copyId || Date.now();
  const { id, fromGroup, fromName, copyId, copyEdited, ...recipe } = s;
  const res = await write('POST', `/api/sends/${id}/add`, {}, (d) => ({
    sent: d.sent.filter((x) => x.id !== id),
    recipes: copyId
      ? d.recipes.map((r) => (r.id === copyId ? { ...r, ...recipe, id: copyId, title: titleFor(s) } : r))
      : [...d.recipes, { ...recipe, id: newId, title: titleFor(s), from: fromGroup, ratings: [], addedBy: get().name, date: localDate() }],
  }));
  return res.savedId || newId;
}
export const dropSent = (id) => write('DELETE', `/api/sends/${id}`, {}, (d) => ({ sent: d.sent.filter((x) => x.id !== id) }));
