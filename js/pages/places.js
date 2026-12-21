// APP FILE: your places, the list "Don't feel like cooking?" draws from. Everyone in the group can change it.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { placeById, savePlace, deletePlace } from '../tonight-state.js';
import { AWAY, WAYS, tidyLink } from '../tonight.js';
import { run, lockedNote } from '../ui.js';
import { norm } from '../format.js';

export const priceText = (n) => (n ? '$'.repeat(n) : '');
// "Thai, $$, 10 min away"
export const placeFacts = (p, withWays = true) => [p.cuisine, priceText(p.price), p.away && `${p.away} min away`, ...(withWays ? p.ways : [])].filter(Boolean).join(', ');

function render() {
  const { places, locked, loading, route } = get();
  if (route !== 'places') return;
  $('places-dock').hidden = locked;
  const list = clear($('places-list'));
  if (locked) { list.append(lockedNote('li')); return; }
  if (!places.length) { if (!loading) list.append(h('li', { class: 'empty', text: 'Add the places you like, and they’ll be ready for the next night nobody wants to cook.' })); return; }
  list.append(...places.map((p) => {
    const row = h('button', { type: 'button', class: 'place-row', 'data-el': `place-${p.id}`, 'aria-label': `Edit ${p.name}`, onclick: () => openSheet(p.id) },
      h('span', {}, h('b', { text: p.name }), placeFacts(p) ? h('small', { text: placeFacts(p) }) : null));
    row.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>');
    return h('li', {}, row);
  }));
}

// ---------- Add or edit ----------

let editing = null; // the place's id, or null for a new one
let price = null;
let away = null; // minutes
let ways = [];

function renderChoices() {
  const chip = (text, on, label, onclick) => h('button', { type: 'button', class: 'tag', 'aria-pressed': String(on), 'aria-label': label, onclick }, text);
  const redraw = (box, i, change) => { change(); renderChoices(); $(box).children[i].focus({ preventScroll: true }); };
  clear($('place-price')).append(...[1, 2, 3].map((n, i) => chip(priceText(n), price === n, ['Cheap', 'Mid-priced', 'Pricey'][i], () => redraw('place-price', i, () => { price = price === n ? null : n; }))));
  clear($('place-away')).append(...AWAY.map((n, i) => chip(`${n} min`, away === n, `${n} minutes away`, () => redraw('place-away', i, () => { away = away === n ? null : n; }))));
  clear($('place-ways')).append(...WAYS.map((w, i) => chip(w, ways.includes(w), w, () => redraw('place-ways', i, () => { ways = ways.includes(w) ? ways.filter((x) => x !== w) : [...ways, w]; }))));
}

function openSheet(id) {
  const p = placeById(id);
  editing = p?.id || null;
  price = p?.price || null;
  away = p?.away || null;
  ways = [...(p?.ways || [])];
  $('place-heading').textContent = p ? 'Edit place' : 'Add a place';
  $('place-name').value = p?.name || '';
  $('place-cuisine').value = p?.cuisine || '';
  $('place-url').value = p?.url || '';
  $('place-msg').textContent = '';
  $('place-delete').hidden = !p;
  renderChoices();
  $('place-sheet').hidden = false;
  document.documentElement.style.overflow = 'hidden';
  $(p ? 'place-heading' : 'place-name').focus({ preventScroll: true });
}

function closeSheet() {
  if ($('place-sheet').hidden) return;
  $('place-sheet').hidden = true;
  document.documentElement.style.overflow = '';
  $(editing ? `place-${editing}` : 'place-new')?.focus({ preventScroll: true });
}

async function save(e) {
  e.preventDefault();
  const name = norm($('place-name').value);
  const msg = $('place-msg');
  msg.className = 'form-msg is-error';
  msg.textContent = name ? '' : 'Give the place a name first.';
  if (!name) { $('place-name').focus(); return; }
  const url = tidyLink($('place-url').value);
  if (url === null) { msg.textContent = 'That link doesn’t look right. Copy it from the page where you order.'; $('place-url').focus(); return; }
  if (!(await run($('place-save'), () => savePlace({ name, cuisine: norm($('place-cuisine').value), price, away, ways: WAYS.filter((w) => ways.includes(w)), url }, editing)))) return;
  toast(editing ? 'Saved' : `${name} is on your list`);
  closeSheet();
}

export function initPlaces() {
  $('places-back').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = 'week'; });
  $('place-new').addEventListener('click', () => openSheet(null));
  $('place-form').addEventListener('submit', save);
  for (const el of ['place-close', 'place-close-bg']) $(el).addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('place-ask').open) closeSheet(); });
  $('place-delete').addEventListener('click', () => {
    $('place-ask-title').textContent = `Remove “${placeById(editing)?.name || 'this place'}”?`;
    $('place-ask').showModal();
  });
  $('place-ask-no').addEventListener('click', () => $('place-ask').close());
  $('place-ask').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // a tap outside the box
  $('place-ask-yes').addEventListener('click', async () => {
    $('place-ask').close();
    if (await run($('place-delete'), () => deletePlace(editing), 'Removed')) closeSheet();
  });
  subscribe((s, patch) => {
    if ('route' in patch) closeSheet();
    if (['places', 'locked', 'loading', 'route'].some((k) => k in patch)) render();
  });
}
