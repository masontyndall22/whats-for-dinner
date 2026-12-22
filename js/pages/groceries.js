// APP FILE: the Groceries tab. The list is worked out fresh from this week's meals every time.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { groceries, tick, addExtra, removeExtra } from '../state.js';
import { run, fork, lockedNote } from '../ui.js';
import { norm } from '../format.js';

let fresh = null; // the item just ticked, so its tick can land

function row({ key, name, amount, from, extraId }, checks) {
  const on = checks.includes(key);
  return h('li', { class: `grocery${on ? ' is-done' : ''}${fresh === key ? ' is-new' : ''}` },
    h('label', {},
      h('input', { type: 'checkbox', checked: on, onchange: (e) => { fresh = e.target.checked ? key : null; setTimeout(() => { fresh = null; }, 700); run(null, () => tick(key, e.target.checked)); } }),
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

  // No dinners: the add box comes first, right under the title, and the count goes below it once something is added.
  const [form, head, bar] = ['extra-form', 'grocery-head', 'cart-bar'].map((n) => $(n));
  if (items.length && head.previousElementSibling === form) form.before(head, bar);
  else if (!items.length && head.previousElementSibling !== form) form.after(head, bar);
  head.hidden = bar.hidden = !all.length;
  $('grocery-why').hidden = !items.length;
  $('cart-bar').firstElementChild.style.transform = `scaleX(${all.length ? 1 - left / all.length : 0})`;
  // Ticked items move down to In the cart, a moment after the tick lands.
  const done = all.filter((i) => checks.includes(i.key) && i.key !== fresh);
  for (const [aisle, list] of groups) { const rest = list.filter((i) => !done.includes(i)); if (rest.length) groups.set(aisle, rest); else groups.delete(aisle); }
  if (done.length) groups.set('In the cart', done);
  if (fresh) setTimeout(render, 750); // ticked where it was, then it moves down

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
  $('grocery-why').addEventListener('click', (e) => { const on = document.body.classList.toggle('show-why'); e.currentTarget.textContent = on ? 'Hide dinners' : 'Show dinners'; e.currentTarget.setAttribute('aria-pressed', String(on)); });
  $('extra-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = norm($('extra').value);
    if (!title) return;
    if (await run($('extra-add'), () => addExtra(title))) { $('extra').value = ''; $('extra').focus(); }
  });
  subscribe((s, patch) => { if (['plan', 'recipes', 'checks', 'extras', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
