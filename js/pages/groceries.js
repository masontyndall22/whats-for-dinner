// APP FILE: the Groceries tab. The list is worked out fresh from this week's meals every time.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { groceries, tick, addExtra, removeExtra } from '../state.js';
import { run, fork, lockedNote } from '../ui.js';
import { norm } from '../format.js';

function row({ key, name, amount, from, extraId }, checks) {
  const on = checks.includes(key);
  return h('li', { class: `grocery${on ? ' is-done' : ''}` },
    h('label', {},
      h('input', { type: 'checkbox', checked: on, onchange: (e) => run(null, () => tick(key, e.target.checked)) }),
      h('span', { class: 'grocery-name' }, name, from ? h('small', { text: from.join(', ') }) : null),
      amount ? h('span', { class: 'grocery-amount', text: amount }) : null),
    extraId ? h('button', { type: 'button', class: 'meal-x', 'aria-label': `Remove ${name}`, onclick: (e) => run(e.currentTarget, () => removeExtra(extraId)) }, '✕') : null);
}

function render() {
  const { checks, extras, loading, locked } = get();
  const items = groceries();
  const extra = extras.map((e) => ({ key: `extra:${e.id}`, name: e.title, amount: '', extraId: e.id }));
  const groups = new Map();
  for (const i of items) groups.set(i.aisle, [...(groups.get(i.aisle) || []), i]);
  if (extra.length) groups.set('Also need', extra);

  const all = [...items, ...extra];
  const left = all.filter((i) => !checks.includes(i.key)).length;
  $('grocery-sub').textContent = !all.length ? '' : left ? `${left} of ${all.length} left to get` : 'Everything’s in the cart';

  const box = clear($('grocery-list'));
  if (locked) { box.append(lockedNote()); return; }
  if (!all.length && !loading) box.append(h('div', { class: 'empty' }, fork(), h('p', { text: 'Add meals to This week and their ingredients show up here, already combined.' })));
  for (const [aisle, list] of groups) {
    box.append(h('section', { class: 'aisle' },
      h('h2', {}, aisle, aisle === 'Pantry staples' ? h('small', { text: 'Check what you have first' }) : null),
      h('ul', {}, list.map((i) => row(i, checks)))));
  }
}

export function initGroceries() {
  $('extra-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = norm($('extra').value);
    if (!title) return;
    if (await run($('extra-add'), () => addExtra(title))) { $('extra').value = ''; $('extra').focus(); }
  });
  subscribe((s, patch) => { if (['plan', 'recipes', 'checks', 'extras', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
