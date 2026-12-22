// APP FILE: the two panels behind Edit on Groceries. Nothing here is needed to use the list.
//   openAmount(item)  change one line's amount, or take it off
//   openHave(mealId)  tick what you already have for one dinner; only that dinner's share comes off
import { $, h, clear, toast } from '../dom.js';
import { subscribe } from '../store.js';
import { editGroceries, groceryMeals } from '../state.js';
import { run } from '../ui.js';
import { norm } from '../format.js';

let item = null;  // the line being changed
let meal = null;  // { id, title, items: [{ key, name, amount, have }] }: have changes here until Save
let was = [];     // the keys that were ticked when it opened
let backTo = '';  // data-el of the row that opened it: the list is redrawn on save

function show(sheet, title, from) {
  backTo = from;
  $(sheet).hidden = false;
  document.documentElement.style.overflow = 'hidden';
  $(title).focus({ preventScroll: true });
}

function close() {
  if (!item && !meal) return;
  item = null; meal = null;
  $('amount-sheet').hidden = $('have-sheet').hidden = true;
  document.documentElement.style.overflow = '';
  $(backTo)?.focus({ preventScroll: true });
}

// The change is on screen straight away, so close first. If it can't be saved, the list goes back and says why.
function save(changes, done) {
  close();
  if (changes.length) run(null, () => editGroceries(changes), done);
}

// ---------- One line ----------

export function openAmount(line) {
  item = line;
  $('amount-title').textContent = line.name;
  $('amount-note').textContent = `${line.needs ? `${line.needs} needed for` : 'For'} ${line.from.join(', ')}`;
  $('amount').value = line.amount;
  $('amount').placeholder = line.needs || 'e.g. 1 bag';
  $('amount-reset').hidden = !line.edited;
  show('amount-sheet', 'amount-title', `line-${line.base}`);
}

// An empty box, or the recipes' own amount, means no change of your own.
function saveAmount(value) {
  const { base, needs, edited } = item;
  const amount = norm(value);
  if (!amount || amount === needs) save(edited ? [{ key: base, clear: true }] : []);
  else save([{ key: base, amount }]);
}

export const takeOff = (line) => run(null, () => editGroceries([{ key: line.base, amount: null }]));
export const putBack = (line) => run(null, () => editGroceries([{ key: line.base, clear: true }]));

// ---------- One dinner ----------

function haveAll() { return meal.items.every((i) => i.have); }
function renderAllButton() { $('have-all').textContent = haveAll() ? 'Untick everything' : 'I have everything'; }

function renderHave() {
  renderAllButton();
  clear($('have-list')).append(...meal.items.map((i) => {
    const li = h('li', { class: `grocery${i.have ? ' is-done' : ''}` }, h('label', {},
      h('input', { type: 'checkbox', checked: i.have, onchange: (e) => { i.have = e.target.checked; li.classList.toggle('is-done', i.have); renderAllButton(); } }),
      h('span', { class: 'grocery-name', text: i.name }),
      i.amount ? h('span', { class: 'grocery-amount', text: i.amount }) : null));
    return li;
  }));
}

export function openHave(id) {
  meal = groceryMeals().find((m) => m.id === id);
  if (!meal) { toast('That dinner is no longer on this week.'); return; }
  was = meal.items.filter((i) => i.have).map((i) => i.key);
  $('have-title').textContent = meal.title;
  renderHave();
  show('have-sheet', 'have-title', `have-${id}`);
  $('have-list').scrollTop = 0;
}

function saveHave() {
  save(meal.items.filter((i) => i.have !== was.includes(i.key)).map((i) => (i.have ? { key: i.key, amount: null } : { key: i.key, clear: true })), 'List updated');
}

export function initGroceryEdit() {
  for (const el of ['amount-close', 'amount-close-bg', 'have-close', 'have-close-bg']) $(el).addEventListener('click', close);
  $('amount-form').addEventListener('submit', (e) => { e.preventDefault(); if (item) saveAmount($('amount').value); });
  $('amount-reset').addEventListener('click', () => saveAmount(''));
  $('amount-off').addEventListener('click', () => save([{ key: item.base, amount: null }]));
  $('have-all').addEventListener('click', () => { const on = !haveAll(); for (const i of meal.items) i.have = on; renderHave(); });
  $('have-save').addEventListener('click', saveHave);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  subscribe((s, patch) => { if ('route' in patch) close(); });
}
