// APP FILE: the This Week tab. One running menu; days are optional.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, removeFromWeek, changeMeal, startNewWeek, addToWeek, toRate, view, deck, setLimit, roundOf, remindRound, cancelRound } from '../state.js';
import { tonight, placeById, placeDeck, plannedTonight, endTonight } from '../tonight-state.js';
import { nightOf } from '../tonight.js';
import { photo, run, offMessage, rateBox, lockedNote } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

let openMeal = null; // the meal whose day and servings are showing

const today = () => new Date(`${nightOf()}T12:00:00`).getDay();

// "…": opens the day, servings and remove.
function moreButton(meal, r) {
  const open = openMeal === meal.id;
  const more = h('button', {
    type: 'button', class: 'meal-more', 'data-el': `meal-${meal.id}`, 'aria-expanded': String(open), 'aria-label': `Change day or servings for ${r.title}`,
    onclick: () => { openMeal = open ? null : meal.id; render(); $(`meal-${meal.id}`)?.focus({ preventScroll: true }); },
  });
  more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>';
  return more;
}

function mealTools(meal, r) {
  if (openMeal !== meal.id) return null;
  const n = meal.servings || r.servings;
  const serve = (d) => run(null, () => changeMeal(meal.id, { servings: Math.max(1, Math.min(100, n + d)) }));
  return h('div', { class: 'meal-tools' },
    h('select', { 'aria-label': `Day for ${r.title}`, onchange: (e) => run(null, () => changeMeal(meal.id, { day: e.target.value === '' ? null : Number(e.target.value) })) },
      h('option', { value: '', text: 'Any day', selected: meal.day == null }),
      DAYS.map((d, i) => h('option', { value: i, text: d.slice(0, 3), selected: meal.day === i }))),
    r.servings ? h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': 'Fewer servings', onclick: () => serve(-1) }, '−'),
      h('span', { text: `Serves ${n}` }),
      h('button', { type: 'button', 'aria-label': 'More servings', onclick: () => serve(1) }, '+')) : null,
    h('button', { type: 'button', class: 'meal-x', 'aria-label': `Take ${r.title} off this week`, onclick: (e) => run(e.currentTarget, () => removeFromWeek(meal.id), offMessage) }, '✕'));
}

const openRecipe = (r) => { view(r.id); go('recipe'); };

function row(meal) {
  const r = recipeById(meal.recipeId);
  if (!r) return null;
  const n = meal.servings || r.servings;
  const day = meal.day == null ? 'Any day' : meal.day === today() ? 'Tonight' : DAYS[meal.day];
  return h('li', { class: 'meal' }, h('div', { class: 'meal-row' },
    h('button', { type: 'button', class: 'meal-open', onclick: () => openRecipe(r) },
      photo(r, 'thumb'), h('span', {}, h('b', { text: r.title }), h('small', { text: [day, n && `serves ${n}`].filter(Boolean).join(', ') }))),
    moreButton(meal, r)), mealTools(meal, r));
}

// ---------- Open spots: how many dinners the week still needs ----------
// The number of rows is the setting. Add another dinner makes one more, ✕ takes one away.

const MAX_DINNERS = 14; // the Worker's limit too
const openSpots = () => Math.max(0, get().swipe.limit - get().plan.length);

// What fills a spot right now, or null while an invite is out (its card has the button).
function fillAction() {
  const { recipes, swipe: s } = get();
  if (!recipes.length) return { label: 'Add a recipe', note: '', act: () => $('add-open').click() };
  const { status } = roundOf();
  if (status === 'invited') return null;
  if (status === 'none') return { label: 'Pick recipes', note: '', act: () => go('pick') };
  const left = deck().length;
  return left ? { label: 'Swipe', note: `${left} in the deck`, act: () => go('swipe') }
    : { label: 'See what’s left', note: s.together.length ? 'You’ve both finished' : '', act: () => go('swipe') };
}

// Only the first spot has the button, so it isn't repeated down the page.
function spot(i, fill, quiet) {
  const action = i === 0 ? fill : null;
  return h('li', { class: 'meal-row spot' }, h('span', { class: 'spot-box', 'aria-hidden': 'true' }),
    h('span', { class: 'spot-text' }, h('b', { text: 'Open spot' }), action?.note ? h('small', { text: action.note }) : null),
    action ? h('button', { type: 'button', class: quiet ? 'btn-ghost' : 'btn-primary', onclick: action.act }, action.label) : null,
    get().swipe.limit > 1 ? h('button', {
      type: 'button', class: 'meal-x', 'aria-label': 'Remove this open spot',
      onclick: () => { run(null, () => setLimit(get().swipe.limit - 1)); $('week-add').focus({ preventScroll: true }); },
    }, '✕') : null);
}

// A week can hold more than its number (dinners added by hand), so count up from whichever is bigger.
const addSpot = () => run(null, () => setLimit(Math.max(get().swipe.limit, get().plan.length) + 1));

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

// Below the spots: the invite you sent, or the way to more backups once the week is full.
function swipePrompt() {
  const { recipes } = get();
  const round = roundOf();
  if (recipes.length && round.status === 'invited') return invite(round);
  const cards = deck();
  return !openSpots() && cards.length ? h('button', { type: 'button', class: 'swipe-row', onclick: () => go('swipe') }, 'Swipe for backups', h('small', { text: `${cards.length} left in the deck` })) : null;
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

// ---------- Tonight: what's for dinner, or ordering out ----------

const btn = (cls, text, onclick) => h('button', { type: 'button', class: cls, onclick }, text);

function tonightCard({ recipe, label, title, note, buttons, more, tools }) {
  return h('section', { class: `tonight-card${recipe ? ' has-photo' : ''}`, 'aria-label': 'Tonight' },
    h('div', { class: 'tonight-face' }, recipe ? photo(recipe, 'tonight-photo', true) : null, more,
      h('div', { class: 'tonight-text' }, label ? h('p', { text: label }) : null, h('h2', { text: title }), note ? h('p', { text: note }) : null,
        h('div', { class: 'tonight-buttons' }, buttons))),
    tools);
}

// Returns the id of the meal the card shows, so the list below can leave it out.
function renderTonight(fill) {
  const { locked, loading, recipes, plan } = get();
  const box = clear($('week-tonight'));
  if (locked || (loading && !recipes.length)) return null;
  const t = tonight(); // null: the server hasn't been updated for ordering out
  const open = () => go('tonight');

  if (t && t.status !== 'none') {
    if (!t.winner && t.status === 'invited' && !t.hosting) {
      box.append(h('div', { class: 'pick-more is-invite' }, h('div', { class: 'words' }, h('h2', { text: `${t.host} wants to order out tonight` }),
        h('p', { text: t.picked ? `They picked ${t.picked}. Add yours, then swipe.` : 'Add a pick or two, then swipe.' }),
        btn('btn-primary', 'Add my picks', open))));
      return null;
    }
    const cards = placeDeck().length;
    const [title, note, label] = t.winner ? [placeById(t.winner)?.name, '', 'See details']
      : t.status === 'invited' ? ['Ordering out tonight', 'Waiting for their picks.', 'See invite']
        : ['Ordering out tonight', cards ? `${cards} ${cards === 1 ? 'place' : 'places'} left to swipe.` : '', cards ? 'Swipe places' : 'See where it stands'];
    box.append(tonightCard({
      label: t.winner ? 'Tonight' : '', title, note,
      buttons: [btn('btn-primary', label, open), btn('btn-soft', 'Cook after all', (e) => run(e.currentTarget, endTonight, 'Cooking tonight'))],
    }));
    return null;
  }

  const orderOut = (label) => (t ? btn('btn-soft', label, open) : null);
  const meal = plan.find((p) => p.id === plannedTonight()?.id);
  if (meal) {
    const recipe = recipeById(meal.recipeId);
    box.append(tonightCard({
      recipe, label: 'Tonight', title: recipe.title, more: moreButton(meal, recipe), tools: mealTools(meal, recipe),
      buttons: [btn('btn-primary', 'Open recipe', () => openRecipe(recipe)), orderOut('Order out instead')],
    }));
    return meal.id;
  }
  const canFill = !plan.length && fill;
  if (!t && !canFill) return null;
  box.append(tonightCard({
    title: 'Nothing set for tonight', note: plan.length ? `Cook ${plan.length === 1 ? 'the dinner' : 'one of the dinners'} below${t ? ', or order out' : ''}.` : '',
    buttons: [canFill ? btn('btn-primary', fill.label, fill.act) : null, orderOut('Order out')],
  }));
  return null;
}

function render() {
  if (sheet) renderRate();
  const fill = fillAction();
  const shown = renderTonight(fill);
  const unrated = toRate();
  $('rate-last').hidden = !unrated.length;
  $('rate-last-text').textContent = `${plural(unrated.length, 'dinner')} from last week to rate.`;

  const { plan, recipes, loading, swipe, locked } = get();
  const ready = !locked && !(loading && !recipes.length);
  const list = clear($('week-list'));
  if (locked) list.append(lockedNote('li'));
  // Planned days first in week order, then the any-day meals.
  const order = [...plan].sort((a, b) => (a.day ?? 7) - (b.day ?? 7) || a.id - b.id);
  list.append(...order.filter((m) => m.id !== shown).map(row).filter(Boolean));
  if (ready) list.append(...Array.from({ length: openSpots() }, (_, i) => spot(i, fill, !plan.length)));
  $('week-add').hidden = !ready || Math.max(swipe.limit, plan.length) >= MAX_DINNERS;
  $('week-actions').hidden = !plan.length;
  const theirs = ready && recipes.length > 0 && roundOf().status === 'invited' && !roundOf().mine;
  clear($('week-invite')).append(...(theirs ? [invite(roundOf())] : []));
  clear($('week-swipe')).append(...[ready && !theirs ? swipePrompt() : null].filter(Boolean));

  const backups = swipe.backups.map(recipeById).filter(Boolean);
  clear($('week-backups')).append(...(backups.length ? [
    h('h2', { text: 'Backups' }),
    h('p', { class: 'sub', text: 'You both liked these. The top one moves up if a dinner comes off.' }),
    h('ul', { class: 'mini-list' }, backups.map((r) => h('li', {}, photo(r, 'thumb'), h('b', { text: r.title }),
      h('button', { type: 'button', class: 'btn-ghost', 'aria-label': `Add ${r.title} to this week`, onclick: (e) => run(e.currentTarget, () => addToWeek(r.id), 'On this week’s menu') }, 'Add')))),
  ] : []));
}

export function initWeek() {
  $('week-add').addEventListener('click', addSpot);
  $('week-clear').addEventListener('click', () => openRate(get().plan.map((p) => p.recipeId), true));
  $('rate-last-open').addEventListener('click', () => openRate(toRate().map((r) => r.id), false));
  $('rate-go').addEventListener('click', finishRate);
  for (const el of ['rate-close', 'rate-close-bg']) $(el).addEventListener('click', closeRate);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) closeRate(); });
  subscribe((s, patch) => { if (['plan', 'recipes', 'swipe', 'tonight', 'places', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
