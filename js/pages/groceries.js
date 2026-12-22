// APP FILE: the Groceries tab. The list is worked out fresh from this week's meals every time.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { groceries, groceryMeals, tick, addExtra, removeExtra } from '../state.js';
import { run, fork, lockedNote, chevron } from '../ui.js';
import { initGroceryEdit, openAmount, openHave, takeOff, putBack } from './grocery-edit.js';
import { norm, plural } from '../format.js';

let fresh = null; // the item just ticked, so its tick can land
let editing = false; // Edit is on: rows open their amount instead of ticking

function row({ key, name, amount, from, extraId }, checks) {
  const on = checks.includes(key);
  return h('li', { class: `grocery${on ? ' is-done' : ''}${fresh === key ? ' is-new' : ''}` },
    h('label', {},
      h('input', { type: 'checkbox', checked: on, onchange: (e) => { fresh = e.target.checked ? key : null; setTimeout(() => { fresh = null; }, 700); run(null, () => tick(key, e.target.checked)); } }),
      h('span', { class: 'grocery-name' }, name, from ? h('small', { text: from.join(', ') }) : null),
      amount ? h('span', { class: 'grocery-amount', text: amount }) : null),
    extraId ? h('button', { type: 'button', class: 'meal-x', 'aria-label': `Remove ${name}`, onclick: (e) => run(e.currentTarget, () => removeExtra(extraId)) }, '✕') : null);
}

// ---------- Edit ----------

function editRow(i) {
  if (i.extraId) return row(i, get().checks);
  return h('li', { class: 'grocery is-edit' },
    h('button', { type: 'button', class: 'grocery-open', 'data-el': `line-${i.base}`, onclick: () => openAmount(i) },
      h('span', { class: 'grocery-name' }, i.name, i.edited ? h('small', { text: i.needs ? `Changed from ${i.needs}` : 'Changed' }) : null),
      h('span', { class: 'grocery-amount', text: i.amount || 'Add amount' })),
    h('button', { type: 'button', class: 'meal-x', 'aria-label': `Take ${i.name} off the list`, onclick: () => takeOff(i) }, '✕'));
}

function editSections(groups, off) {
  const meals = groceryMeals().map((m) => {
    const have = m.items.filter((i) => i.have).length;
    return h('li', { class: 'grocery is-edit' }, h('button', { type: 'button', class: 'grocery-open', 'data-el': `have-${m.id}`, onclick: () => openHave(m.id) },
      h('span', { class: 'grocery-name' }, m.title, h('small', { text: have === m.items.length ? 'You have everything' : have ? `You have ${have} of ${m.items.length}` : plural(m.items.length, 'ingredient') })), chevron()));
  });
  const section = (title, note, rows) => (rows.length ? [h('section', { class: 'aisle' }, h('h2', {}, title, note ? h('small', { text: note }) : null), h('ul', {}, rows))] : []);
  return [
    ...section('Dinners', 'Already have some of it?', meals),
    ...[...groups].flatMap(([aisle, list]) => section(aisle, '', list.map(editRow))),
    ...section('Taken off', '', off.map((i) => h('li', { class: 'grocery is-edit is-off' }, h('span', { class: 'grocery-name', text: i.name }),
      h('button', { type: 'button', class: 'btn-link', 'aria-label': `Put ${i.name} back`, onclick: () => putBack(i) }, 'Put back')))),
  ];
}

function render() {
  const { checks, extras, edits, loading, locked } = get();
  const lines = groceries();
  const items = lines.filter((i) => !i.off);
  const canEdit = Boolean(edits && get().plan.length && !locked); // hidden until the Worker can save edits
  if (!canEdit) editing = false;
  const extra = extras.map((e) => ({ key: `extra:${e.id}`, name: e.title, amount: '', extraId: e.id }));
  const groups = new Map();
  for (const i of items) groups.set(i.aisle, [...(groups.get(i.aisle) || []), i]);
  if (extra.length) groups.set('Also need', extra);

  const all = [...items, ...extra];
  const left = all.filter((i) => !checks.includes(i.key)).length;
  $('grocery-sub').textContent = !all.length ? '' : left ? `${left} of ${all.length} left to get` : 'Everything’s in the cart';
  if (editing) $('grocery-sub').textContent = 'Tap an item to change it';

  // Nothing on the list: no count or progress line.
  $('grocery-head').hidden = !all.length && !canEdit;
  $('cart-bar').hidden = !all.length || editing;
  $('grocery-why').hidden = !items.length || editing;
  $('grocery-edit').hidden = !canEdit;
  $('grocery-edit').textContent = editing ? 'Done' : 'Edit';
  $('grocery-edit').setAttribute('aria-pressed', String(editing));
  $('cart-bar').firstElementChild.style.transform = `scaleX(${all.length ? 1 - left / all.length : 0})`;
  if (editing) {
    const list = $('grocery-list');
    const focused = list.contains(document.activeElement) && document.activeElement.dataset.el;
    clear(list).append(...editSections(groups, lines.filter((i) => i.off)));
    if (focused) $(focused)?.focus({ preventScroll: true });
    return;
  }
  // Ticked items move down to In the cart, a moment after the tick lands.
  const done = all.filter((i) => checks.includes(i.key) && i.key !== fresh);
  for (const [aisle, list] of groups) { const rest = list.filter((i) => !done.includes(i)); if (rest.length) groups.set(aisle, rest); else groups.delete(aisle); }
  if (done.length) groups.set('In the cart', done);
  if (fresh) setTimeout(render, 750); // ticked where it was, then it moves down

  const box = clear($('grocery-list'));
  if (locked) { box.append(lockedNote()); return; }
  if (!all.length && !loading) box.append(h('div', { class: 'empty' }, fork(), h('p', { text: canEdit && groceryMeals().length ? 'Nothing to buy: you have it all. Tap Edit to put something back.' : 'Add meals to This week and their ingredients show up here, already combined.' })));
  for (const [aisle, list] of groups) {
    box.append(h('section', { class: 'aisle' },
      h('h2', {}, aisle, aisle === 'Pantry staples' ? h('small', { text: 'Check what you have first' }) : null),
      h('ul', {}, list.map((i) => row(i, checks)))));
  }
}

export function initGroceries() {
  initGroceryEdit();
  $('grocery-edit').addEventListener('click', () => { editing = !editing; render(); });
  $('grocery-why').addEventListener('click', (e) => { const on = document.body.classList.toggle('show-why'); e.currentTarget.textContent = on ? 'Hide dinners' : 'Show dinners'; e.currentTarget.setAttribute('aria-pressed', String(on)); });
  $('extra-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = norm($('extra').value);
    if (!title) return;
    if (await run($('extra-add'), () => addExtra(title))) { $('extra').value = ''; $('extra').focus(); }
  });
  subscribe((s, patch) => { if (['plan', 'recipes', 'checks', 'extras', 'edits', 'loading', 'locked'].some((k) => k in patch)) render(); });
  subscribe((s, patch) => { if ('route' in patch && editing) { editing = false; render(); } }); // leaving the tab ends Edit
  render();
}
