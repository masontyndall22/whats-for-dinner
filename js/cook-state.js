// APP FILE: what's being cooked on this phone: the step, ticked ingredients and timers. Never sent to the server.
// Saved on the phone, so closing the app or a phone call doesn't lose the place. Forgotten after 12 hours.
//
// cooking: { recipes: { [recipeId]: { step, servings, ticked: [key], at } },
//            timers: [{ id, recipeId, step, secs, ends, rung }] }   ends = clock time in ms, so it stays right while the phone sleeps
// cookLayout: 'one' (a step at a time) or 'all' (every step, the current one lit)
import { get, set, read, store, readJson, storeJson } from './store.js';

const KEEP = 12 * 3600_000;
const BLANK = { recipes: {}, timers: [] };

function saved() {
  const { recipes = {}, timers = [] } = readJson('cooking') || BLANK;
  const fresh = Date.now() - KEEP;
  return { recipes: Object.fromEntries(Object.entries(recipes).filter(([, c]) => c.at > fresh)), timers: timers.filter((t) => t.ends > fresh) };
}
set({ cooking: saved(), cookLayout: read('cookLayout') === 'all' ? 'all' : 'one' });

const now = () => get().cooking || BLANK; // null after switching kitchens (js/state.js)
function save(patch) {
  const cooking = { ...now(), ...patch };
  storeJson('cooking', cooking);
  set({ cooking });
}
const change = (id, patch) => save({ recipes: { ...now().recipes, [id]: { step: 0, servings: null, ticked: [], ...now().recipes[id], ...patch, at: Date.now() } } });

export const cookingOf = (id) => now().recipes[id] || null;
export const timers = () => now().timers;
// Opening step 1 and leaving again isn't cooking: it counts from step 2, the first tick or the first timer.
export function underWay(id) {
  const c = cookingOf(id);
  return c && (c.step > 0 || c.ticked.length || timers().some((t) => t.recipeId === id)) ? c : null;
}

export const startCooking = (id, servings) => change(id, { servings });
export const goToStep = (id, step) => change(id, { step });
export function tickIngredient(id, key) {
  const { ticked } = cookingOf(id);
  change(id, { ticked: ticked.includes(key) ? ticked.filter((k) => k !== key) : [...ticked, key] });
}
export function finishCooking(id) {
  const { [id]: done, ...recipes } = now().recipes;
  save({ recipes, timers: timers().filter((t) => t.recipeId !== id) });
}

export function setCookLayout(cookLayout) { store('cookLayout', cookLayout === 'all' ? 'all' : null); set({ cookLayout }); }

export const startTimer = (recipeId, step, secs) => save({ timers: [...timers(), { id: Date.now(), recipeId, step, secs, ends: Date.now() + secs * 1000, rung: false }] });
export const stopTimer = (id) => save({ timers: timers().filter((t) => t.id !== id) });
export const addMinutes = (id, mins) => save({ timers: timers().map((t) => (t.id === id ? { ...t, ends: Math.max(t.ends, Date.now()) + mins * 60_000, rung: false } : t)) });
export const markRung = (ids) => save({ timers: timers().map((t) => (ids.includes(t.id) ? { ...t, rung: true } : t)) });
export const secondsLeft = (t) => Math.max(0, Math.ceil((t.ends - Date.now()) / 1000));
