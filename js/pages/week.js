// APP FILE: the This Week tab. One running menu; days are optional.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, removeFromWeek, changeMeal, startNewWeek, addToWeek, toRate, view } from '../state.js';
import { photo, run, offMessage, rateBox, minutesText, lockedNote } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function row(meal) {
  const r = recipeById(meal.recipeId);
  if (!r) return null;
  const n = meal.servings || r.servings;
  const serve = (d) => run(null, () => changeMeal(meal.id, { servings: Math.max(1, Math.min(100, n + d)) }));
  return h('li', { class: 'meal' },
    h('button', { type: 'button', class: 'meal-open', onclick: () => { view(r.id); go('recipe'); } },
      photo(r, 'thumb'), h('span', {}, h('b', { text: r.title }), h('small', { text: [minutesText(r.minutes), meal.via === 'match' && 'matched'].filter(Boolean).join(', ') }))),
    h('div', { class: 'meal-tools' },
      h('select', { 'aria-label': `Day for ${r.title}`, onchange: (e) => run(null, () => changeMeal(meal.id, { day: e.target.value === '' ? null : Number(e.target.value) })) },
        h('option', { value: '', text: 'Any day', selected: meal.day == null }),
        DAYS.map((d, i) => h('option', { value: i, text: d, selected: meal.day === i }))),
      r.servings ? h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': 'Fewer servings', onclick: () => serve(-1) }, '−'),
        h('span', { text: `Serves ${n}` }),
        h('button', { type: 'button', 'aria-label': 'More servings', onclick: () => serve(1) }, '+')) : null,
      h('button', { type: 'button', class: 'meal-x', 'aria-label': `Take ${r.title} off this week`, onclick: (e) => run(e.currentTarget, () => removeFromWeek(meal.id), offMessage) }, '✕')));
}

// ---------- Rating sheet: opened by Start a new week, or by the "rate last week" note ----------

let sheet = null; // { ids, starting }
let sheetFocus = null;
function openRate(ids, starting) {
  sheetFocus = document.activeElement;
  sheet = { ids, starting };
  renderRate();
  document.documentElement.style.overflow = 'hidden';
  $('rate-title').focus({ preventScroll: true });
}
function closeRate() {
  sheet = null;
  renderRate();
  document.documentElement.style.overflow = '';
  sheetFocus?.focus?.({ preventScroll: true });
}
function renderRate() {
  $('rate-sheet').hidden = !sheet;
  if (!sheet) return;
  $('rate-title').textContent = sheet.starting ? 'How were this week’s dinners?' : 'How were last week’s dinners?';
  $('rate-note').textContent = sheet.starting ? 'Rate any you cooked. Starting a new week clears the menu, swipes and grocery list.' : 'Rate any you cooked.';
  $('rate-go').textContent = sheet.starting ? 'Start the new week' : 'Done';
  clear($('rate-list')).append(...sheet.ids.map(recipeById).filter(Boolean).map((r) => h('li', {}, h('b', { text: r.title }), rateBox(r))));
}
async function finishRate() {
  if (sheet.starting && !(await run($('rate-go'), startNewWeek, 'Fresh week'))) return;
  closeRate();
}

function render() {
  if (sheet) renderRate();
  const unrated = toRate();
  $('rate-last').hidden = !unrated.length;
  $('rate-last-text').textContent = `${plural(unrated.length, 'dinner')} from last week to rate.`;

  const { plan, loading, swipe, locked } = get();
  $('week-sub').textContent = plan.length ? `${plural(plan.length, 'dinner')} on the menu` : '';
  const list = clear($('week-list'));
  if (locked) list.append(lockedNote('li'));
  else if (!plan.length && !loading) {
    list.append(h('li', { class: 'empty' }, h('p', { text: 'Nothing on the menu yet.' }), h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('swipe') }, 'Start swiping')));
  }
  // Planned days first in week order, then the any-day meals.
  const order = [...plan].sort((a, b) => (a.day ?? 7) - (b.day ?? 7) || a.id - b.id);
  list.append(...order.map(row).filter(Boolean));
  $('week-actions').hidden = !plan.length;

  const backups = swipe.backups.map(recipeById).filter(Boolean);
  clear($('week-backups')).append(...(backups.length ? [
    h('h2', { text: 'Backups' }),
    h('p', { class: 'sub', text: 'You both liked these. The top one moves up if a dinner comes off.' }),
    h('ul', { class: 'mini-list' }, backups.map((r) => h('li', {}, photo(r, 'thumb'), h('b', { text: r.title }),
      h('button', { type: 'button', class: 'btn-ghost', 'aria-label': `Add ${r.title} to this week`, onclick: (e) => run(e.currentTarget, () => addToWeek(r.id), 'On this week’s menu') }, 'Add')))),
  ] : []));
}

export function initWeek() {
  $('week-shop').addEventListener('click', () => go('groceries'));
  $('week-clear').addEventListener('click', () => openRate(get().plan.map((p) => p.recipeId), true));
  $('rate-last-open').addEventListener('click', () => openRate(toRate().map((r) => r.id), false));
  $('rate-go').addEventListener('click', finishRate);
  for (const el of ['rate-close', 'rate-close-bg']) $(el).addEventListener('click', closeRate);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) closeRate(); });
  subscribe((s, patch) => { if (['plan', 'recipes', 'swipe', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
