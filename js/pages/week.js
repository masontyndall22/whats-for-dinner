// APP FILE: the This Week tab. One running menu; days are optional.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, removeFromWeek, changeMeal, startNewWeek, addToWeek, toRate, view, deck, setLimit, roundOf, remindRound, cancelRound } from '../state.js';
import { tonight, placeById, placeDeck } from '../tonight-state.js';
import { photo, run, offMessage, rateBox, lockedNote } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

let openMeal = null; // the meal whose day and servings are showing

function row(meal) {
  const r = recipeById(meal.recipeId);
  if (!r) return null;
  const n = meal.servings || r.servings;
  const serve = (d) => run(null, () => changeMeal(meal.id, { servings: Math.max(1, Math.min(100, n + d)) }));
  const open = openMeal === meal.id;
  const more = h('button', {
    type: 'button', class: 'meal-more', 'data-el': `meal-${meal.id}`, 'aria-expanded': String(open), 'aria-label': `Change day or servings for ${r.title}`,
    onclick: () => { openMeal = open ? null : meal.id; render(); $(`meal-${meal.id}`)?.focus({ preventScroll: true }); },
  });
  more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>';
  return h('li', { class: 'meal' }, h('div', { class: 'meal-row' },
    h('button', { type: 'button', class: 'meal-open', onclick: () => { view(r.id); go('recipe'); } },
      photo(r, 'thumb'), h('span', {}, h('b', { text: r.title }), h('small', { text: [meal.day == null ? 'Any day' : DAYS[meal.day], n && `serves ${n}`].filter(Boolean).join(', ') }))), more),
    open ? h('div', { class: 'meal-tools' },
      h('select', { 'aria-label': `Day for ${r.title}`, onchange: (e) => run(null, () => changeMeal(meal.id, { day: e.target.value === '' ? null : Number(e.target.value) })) },
        h('option', { value: '', text: 'Any day', selected: meal.day == null }),
        DAYS.map((d, i) => h('option', { value: i, text: d.slice(0, 3), selected: meal.day === i }))),
      r.servings ? h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': 'Fewer servings', onclick: () => serve(-1) }, '−'),
        h('span', { text: `Serves ${n}` }),
        h('button', { type: 'button', 'aria-label': 'More servings', onclick: () => serve(1) }, '+')) : null,
      h('button', { type: 'button', class: 'meal-x', 'aria-label': `Take ${r.title} off this week`, onclick: (e) => run(e.currentTarget, () => removeFromWeek(meal.id), offMessage) }, '✕')) : null);
}

// ---------- How many dinners, and the way into the deck ----------

let limitOpen = false;
function renderLimit() {
  const { plan, swipe: s, locked } = get();
  $('week-count').hidden = locked;
  $('week-count').setAttribute('aria-expanded', String(limitOpen));
  $('week-limit').hidden = locked || !limitOpen;
  $('week-sub').textContent = plan.length >= s.limit ? `${plural(plan.length, 'dinner')} picked` : `${plan.length} of ${plural(s.limit, 'dinner')} picked`;
  const step = (d) => run(null, () => setLimit(get().swipe.limit + d));
  if (!$('week-fewer')) {
    $('week-stepper').append(
      h('button', { type: 'button', 'data-el': 'week-fewer', 'aria-label': 'Fewer dinners this week', onclick: () => step(-1) }, '−'),
      h('span', { 'data-el': 'week-number' }),
      h('button', { type: 'button', 'data-el': 'week-more', 'aria-label': 'More dinners this week', onclick: () => step(1) }, '+'));
  }
  $('week-number').textContent = s.limit;
}

const fan = (recipes) => h('div', { class: 'fan', 'aria-hidden': 'true' }, recipes.slice(0, 3).reverse().map((r) => photo(r, 'thumb')));

// An invite is out: yours, or theirs.
function invite(round) {
  const n = round.picked;
  if (!round.mine) {
    return h('div', { class: 'pick-more is-invite' }, h('div', { class: 'words' }, h('h2', { text: `${round.host} invited you to swipe` }),
      h('p', { text: n ? `They’ve picked ${n}. Add yours and the deck is ready.` : 'Add your picks and the deck is ready.' }),
      h('button', { type: 'button', class: 'btn-primary', onclick: () => go('pick') }, 'Add my picks')));
  }
  return h('div', { class: 'pick-more' }, h('div', { class: 'words' }, h('h2', { text: 'Invite sent' }),
    h('p', { text: `${n ? `You picked ${n}. ` : ''}Swiping opens as soon as they add theirs.` }),
    h('div', { class: 'button-row' },
      h('button', { type: 'button', class: 'btn-ghost', onclick: (e) => run(e.currentTarget, remindRound, 'Reminder sent') }, 'Remind them'),
      h('button', { type: 'button', class: 'btn-link', onclick: (e) => run(e.currentTarget, cancelRound, 'Invite canceled') }, 'Cancel'))));
}

const NUMBERS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
function swipePrompt() {
  const { plan, recipes, swipe: s } = get();
  const left = s.limit - plan.length;
  const cards = deck();
  const round = roundOf();
  if (recipes.length && round.status === 'invited') return invite(round);
  if (left <= 0) {
    return cards.length ? h('button', { type: 'button', class: 'swipe-row', onclick: () => go('swipe') }, 'Swipe for backups', h('small', { text: `${cards.length} left in the deck` })) : null;
  }
  const title = plan.length ? `${NUMBERS[left] || left} more to pick` : `${NUMBERS[left] || left} ${left === 1 ? 'dinner' : 'dinners'} to pick`;
  const words = (note, label, onclick) => h('div', { class: 'words' }, h('h2', { text: title }), h('p', { text: note }), h('button', { type: 'button', class: 'btn-primary', onclick }, label));
  if (!recipes.length) return h('div', { class: 'pick-more' }, words('Save a few recipes first, then swipe on them together.', 'Add a recipe', () => $('add-open').click()));
  if (round.status === 'none') {
    return h('div', { class: 'pick-more' }, fan(recipes.filter((r) => !plan.some((p) => p.recipeId === r.id))),
      words('Pick a few that sound good, then invite the other person to swipe.', 'Pick recipes', () => go('pick')));
  }
  return h('div', { class: 'pick-more' },
    fan(cards.length ? cards : recipes),
    cards.length ? words(`${plural(cards.length, 'recipe')} in the deck`, 'Start swiping', () => go('swipe'))
      : words(s.together.length ? 'You’ve both finished. Settle the rest together.' : 'You’ve been through the deck.', 'See what’s left', () => go('swipe')));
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
  const { starting } = sheet;
  if (starting && !(await run($('rate-go'), startNewWeek, 'Fresh week'))) return;
  closeRate();
  if (starting && roundOf().status === 'none') go('pick');
}

// ---------- Ordering out tonight ----------
// A quiet row at the bottom until someone starts; then what's happening moves to the top.
function renderTonight() {
  const t = tonight();
  const box = clear($('week-tonight'));
  $('week-out').hidden = get().locked || t?.status !== 'none';
  if (!t || t.status === 'none') return;
  const open = () => go('tonight');
  if (!t.winner && t.status === 'invited' && !t.hosting) {
    box.append(h('div', { class: 'pick-more is-invite' }, h('div', { class: 'words' }, h('h2', { text: `${t.host} doesn’t want to cook tonight` }),
      h('p', { text: t.picked ? `They picked ${t.picked}. Add yours, then swipe.` : 'Add a pick or two, then swipe.' }),
      h('button', { type: 'button', class: 'btn-primary', onclick: open }, 'Add my picks'))));
    return;
  }
  const cards = placeDeck().length;
  const [title, note] = t.winner ? [`Tonight: ${placeById(t.winner)?.name}`, 'See it']
    : t.status === 'invited' ? ['Not cooking tonight', 'Waiting for their picks'] : ['Not cooking tonight', cards ? `${cards} left to swipe` : 'See where it stands'];
  box.append(h('button', { type: 'button', class: 'swipe-row is-tonight', onclick: open }, h('span', { text: title }), h('small', { text: note })));
}

function render() {
  if (sheet) renderRate();
  renderTonight();
  const unrated = toRate();
  $('rate-last').hidden = !unrated.length;
  $('rate-last-text').textContent = `${plural(unrated.length, 'dinner')} from last week to rate.`;

  const { plan, loading, swipe, locked } = get();
  renderLimit();
  const list = clear($('week-list'));
  if (locked) list.append(lockedNote('li'));
  // Planned days first in week order, then the any-day meals.
  const order = [...plan].sort((a, b) => (a.day ?? 7) - (b.day ?? 7) || a.id - b.id);
  list.append(...order.map(row).filter(Boolean));
  $('week-actions').hidden = !plan.length;
  clear($('week-swipe')).append(...[locked || (loading && !swipe.deck.length) ? null : swipePrompt()].filter(Boolean));

  const backups = swipe.backups.map(recipeById).filter(Boolean);
  clear($('week-backups')).append(...(backups.length ? [
    h('h2', { text: 'Backups' }),
    h('p', { class: 'sub', text: 'You both liked these. The top one moves up if a dinner comes off.' }),
    h('ul', { class: 'mini-list' }, backups.map((r) => h('li', {}, photo(r, 'thumb'), h('b', { text: r.title }),
      h('button', { type: 'button', class: 'btn-ghost', 'aria-label': `Add ${r.title} to this week`, onclick: (e) => run(e.currentTarget, () => addToWeek(r.id), 'On this week’s menu') }, 'Add')))),
  ] : []));
}

export function initWeek() {
  $('week-out').addEventListener('click', () => go('tonight'));
  $('week-count').addEventListener('click', () => { limitOpen = !limitOpen; renderLimit(); });
  $('week-clear').addEventListener('click', () => openRate(get().plan.map((p) => p.recipeId), true));
  $('rate-last-open').addEventListener('click', () => openRate(toRate().map((r) => r.id), false));
  $('rate-go').addEventListener('click', finishRate);
  for (const el of ['rate-close', 'rate-close-bg']) $(el).addEventListener('click', closeRate);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) closeRate(); });
  subscribe((s, patch) => { if (['plan', 'recipes', 'swipe', 'tonight', 'places', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
