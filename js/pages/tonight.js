// APP FILE: "Don't feel like cooking?". One page with three faces: pick a few places, swipe on them, and the winner.
// The rules are in js/tonight.js; the data and actions in js/tonight-state.js.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { changeMeal } from '../state.js';
import { tonight, placeById, placeByName, placeDeck, savePlace, startTonight, remindTonight, endTonight, pickTonight, dropTonight, votePlace, plannedTonight } from '../tonight-state.js';
import { MAX_TONIGHT, MODES, fits, tidyLink } from '../tonight.js';
import { run, showError, lockedNote } from '../ui.js';
import { norm, plural } from '../format.js';
import { go } from '../nav.js';
import { showNameField } from './settings.js';
import { placeFacts } from './places.js';
import { placeArt, warmArt } from '../place-art.js';

const FAR = 95; // how far a drag must go to count, in pixels
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let picks = [];    // place ids, in the order tapped
let mode = 'any';
let shown = null;  // place id on the top card
let dragging = false;
let history = [];  // ids swiped, for Undo

// ---------- Pick a few ----------

function toggle(id) {
  if (picks.includes(id)) picks = picks.filter((x) => x !== id);
  else if (picks.length >= MAX_TONIGHT) { toast(`That’s ${MAX_TONIGHT}, the most you can pick. Tap one to take it off.`, 3500); return; }
  else picks = [...picks, id];
  render();
}

function pickRow(p) {
  const on = picks.includes(p.id);
  return h('li', {}, h('button', {
    type: 'button', class: 'place-row', 'data-el': `out-${p.id}`, 'aria-pressed': String(on),
    onclick: () => { toggle(p.id); $(`out-${p.id}`)?.focus({ preventScroll: true }); },
  }, h('span', {}, h('b', { text: p.name }), placeFacts(p) ? h('small', { text: placeFacts(p) }) : null),
  h('span', { class: 'place-mark', 'aria-hidden': 'true' }, h('span', { class: on ? 'mark-check' : 'mark-plus' }))));
}

function renderPick(t) {
  const { places } = get();
  const invited = t.status === 'invited';
  const kind = invited ? t.mode : mode;
  const suits = places.filter((p) => fits(p, kind) || picks.includes(p.id));
  $('tonight-title').textContent = invited ? `${t.host} doesn’t want to cook` : 'Don’t feel like cooking?';
  $('tonight-sub').textContent = invited
    ? `${t.picked ? `They picked ${t.picked}. ` : ''}Add up to ${MAX_TONIGHT}${kind === 'any' ? '' : kind === 'in' ? ' for eating in' : ' for going out'}, then swipe. The first place you both like wins.`
    : `Pick up to ${MAX_TONIGHT} places that sound good, then invite the other person.`;
  $('tonight-modes').hidden = invited;
  clear($('tonight-modes')).append(...['in', 'out', 'any'].map((m, i) => h('button', {
    type: 'button', 'aria-pressed': String(mode === m),
    onclick: () => { mode = m; picks = picks.filter((id) => placeById(id) && fits(placeById(id), m)); render(); $('tonight-modes').children[i].focus({ preventScroll: true }); },
  }, MODES[m])));
  clear($('tonight-list')).append(...(suits.length ? suits.map(pickRow)
    : [h('li', { class: 'empty', text: places.length ? 'None of your places fit that kind of night. Add one above, or choose Either.' : 'Add a few places you like above. They’re saved for next time.' })]));
  const n = picks.length;
  $('tonight-go').textContent = invited ? (n ? `Add ${n} and start swiping` : 'Skip picking and swipe') : n ? `Invite with ${plural(n, 'pick')}` : 'Invite without picking';
  $('tonight-go').disabled = !invited && !suits.length;
}

// Type a new place: it's saved to the list and picked for tonight.
async function addNew(e) {
  e.preventDefault();
  const name = norm($('tonight-new').value);
  if (!name) { $('tonight-new').focus(); return; }
  let id = placeByName(name)?.id;
  if (!id && !(await run(e.submitter, async () => { id = await savePlace({ name, cuisine: '', price: null, away: null, ways: [], url: '' }); }))) return;
  $('tonight-new').value = '';
  if (!picks.includes(id)) toggle(id);
}

async function send() {
  const t = tonight();
  const mine = picks.filter(placeById);
  if (!(await run($('tonight-go'), () => startTonight(mine, t.status === 'invited' ? t.mode : mode)))) return;
  picks = []; history = [];
  if (tonight()?.status === 'invited') toast('Invite sent');
}

// ---------- Swipe ----------

function card(p, top) {
  const el = h('article', { class: `swipe-card place-card${top ? ' is-top' : ''}`, 'aria-hidden': top ? null : 'true' },
    placeArt(p, 'place-art'),
    h('div', { class: 'card-text' }, h('h2', { text: p.name }), placeFacts(p, false) ? h('p', { text: placeFacts(p, false) }) : null,
      p.ways.length ? h('div', { class: 'card-tags' }, p.ways.map((w) => h('span', { text: w }))) : null),
    h('b', { class: 'stamp yes', text: 'Sounds good' }), h('b', { class: 'stamp no', text: 'Not tonight' }));
  if (top) drag(el);
  return el;
}

function pose(el, x, y) {
  el.style.transform = x || y ? `translate(${x}px, ${y}px) rotate(${x / 22}deg)` : '';
  const strength = Math.min(1, Math.abs(x) / FAR);
  el.querySelector('.yes').style.opacity = x > 0 ? strength : 0;
  el.querySelector('.no').style.opacity = x < 0 ? strength : 0;
}

function drag(el) {
  let from = null;
  el.addEventListener('pointerdown', (e) => {
    if ((e.button ?? 0) !== 0) return;
    from = { x: e.clientX, y: e.clientY };
    dragging = true;
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-held');
  });
  el.addEventListener('pointermove', (e) => { if (from) pose(el, e.clientX - from.x, (e.clientY - from.y) / 3); });
  const end = (e) => {
    if (!from) return;
    const x = e.clientX - from.x;
    from = null;
    dragging = false;
    el.classList.remove('is-held');
    if (e.type === 'pointerup' && Math.abs(x) > FAR) { decide(x > 0 ? 1 : 0); return; }
    pose(el, 0, 0);
    render(); // something may have come in while the card was held
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

async function decide(vote) {
  const id = shown;
  if (!id) return;
  shown = null; // ignore more taps until the next card is up
  const el = $('tonight-stage').querySelector('.is-top');
  if (el && !calm()) {
    el.classList.add('is-leaving');
    pose(el, (vote ? 1 : -1) * innerWidth * 1.2, 40);
    await new Promise((r) => { setTimeout(r, 190); });
  }
  history.push(id);
  try { await votePlace(id, vote); } catch (err) { history = history.filter((x) => x !== id); showError(err); }
}

async function undo() {
  const id = history.pop();
  if (!id) return;
  try { await votePlace(id, null); } catch (err) { showError(err); }
}

// ---------- Waiting, finished, decided ----------

const button = (cls, text, action, done) => h('button', { type: 'button', class: cls, onclick: (e) => run(e.currentTarget, action, done) }, text);
const startOver = async () => { await endTonight(); picks = []; history = []; };

function winner(t) {
  const p = placeById(t.winner);
  const meal = plannedTonight();
  const link = tidyLink(p.url);
  return h('div', { class: 'tonight-win' }, placeArt(p, 'win-art'),
    h('p', { text: t.matched ? 'You both want this' : 'Tonight it’s' }), h('h2', { text: p.name }),
    h('p', { class: 'sub', text: placeFacts(p) }),
    meal ? h('button', { type: 'button', class: 'swipe-row', onclick: (e) => run(e.currentTarget, () => changeMeal(meal.id, { day: null }), 'Moved to any day') },
      h('span', { text: `Move ${meal.title} to any day` }), h('small', { text: 'Planned tonight' })) : null,
    link ? h('a', { class: 'btn-primary', href: link, target: '_blank', rel: 'noopener noreferrer' }, t.mode === 'out' ? 'Open their site' : 'Order now') : null,
    h('button', { type: 'button', class: link ? 'btn-ghost' : 'btn-primary', onclick: () => go('week') }, 'Done'),
    h('div', { class: 'button-row' }, button('btn-link', 'Not that one', () => dropTonight(p.id)), button('btn-link', 'Start over', startOver)));
}

function message(t) {
  if (t.status === 'invited') {
    const mine = Object.entries(t.mine).filter(([id, v]) => v > 0 && placeById(Number(id))).length;
    return [h('h2', { text: 'Waiting for their picks' }), h('p', { text: 'Swiping opens as soon as they add theirs.' }),
      button('btn-primary', 'Remind them', remindTonight, 'Reminder sent'),
      mine ? button('btn-ghost', 'Pick for us', () => pickTonight()) : null,
      button('btn-link', 'Cancel', startOver, 'Canceled')];
  }
  const liked = t.liked.map(placeById).filter(Boolean);
  if (liked.length) {
    return [h('h2', { text: 'No match, but close' }), h('p', { text: 'You’ve both finished, and one of you liked each of these.' }),
      button('btn-primary', 'Pick for us', () => pickTonight()),
      h('ul', { class: 'mini-list' }, liked.map((p) => h('li', {}, h('b', { text: p.name }),
        h('button', { type: 'button', class: 'btn-ghost', 'aria-label': `Choose ${p.name}`, onclick: (e) => run(e.currentTarget, () => pickTonight(p.id)) }, 'Choose')))),
      button('btn-link', 'Start over', startOver)];
  }
  if (t.allDone) return [h('h2', { text: 'Nothing landed' }), h('p', { text: 'You’ve both been through the deck. Start over with different picks, or cook after all.' }), button('btn-primary', 'Start over', startOver)];
  return [h('h2', { text: 'That’s everything' }), h('p', { text: 'You’ll see it here if the other person likes one of yours.' }),
    h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('week') }, 'See this week'),
    history.length ? h('button', { type: 'button', class: 'btn-link', onclick: undo }, 'Undo last swipe') : null];
}

// ---------- Page ----------

function render() {
  const { route, locked, name, loading } = get();
  if (route !== 'tonight' || dragging) return;
  const t = tonight();
  const ready = !locked && name && t;
  const win = ready && t.winner && placeById(t.winner);
  const picking = ready && !win && (t.status === 'none' || (t.status === 'invited' && !t.hosting));
  document.querySelector('[data-page="tonight"]').classList.toggle('is-stage', !picking);
  $('tonight-pick').hidden = !picking;
  $('tonight-stage').hidden = Boolean(picking);
  $('tonight-places').hidden = !ready;
  const cards = ready && !win ? placeDeck() : [];
  $('tonight-buttons').hidden = !cards.length;
  $('tonight-undo').disabled = !history.length;
  if (picking) { shown = null; renderPick(t); return; }

  const box = $('tonight-stage');
  const key = cards.slice(0, 2).map((p) => JSON.stringify(p)).join();
  if (cards.length && shown === cards[0].id && box.dataset.cards === key) return; // same cards: keep them still
  box.dataset.cards = key;
  shown = cards[0]?.id || null;
  clear(box);
  if (cards.length) { if (cards[1]) box.append(card(cards[1], false)); box.append(card(cards[0], true)); warmArt(cards.slice(2)); return; }
  if (win) { box.append(winner(t)); return; }
  box.append(h('div', { class: 'deck-empty' }, ...(locked ? [lockedNote()]
    : !name ? [h('h2', { text: 'Who’s swiping?' }), h('p', { text: 'Enter your name so the app can tell you two apart.' }), h('button', { type: 'button', class: 'btn-primary', onclick: showNameField }, 'Enter your name')]
      : !t ? (loading ? [] : [h('h2', { text: 'Almost ready' }), h('p', { text: 'This part of the app is still being set up.' })])
        : message(t)).filter(Boolean)));
}

export function initTonight() {
  $('tonight-close').addEventListener('click', () => go('week'));
  $('tonight-places').addEventListener('click', () => go('places'));
  $('tonight-add').addEventListener('submit', addNew);
  $('tonight-go').addEventListener('click', send);
  $('tonight-no').addEventListener('click', () => decide(0));
  $('tonight-yes').addEventListener('click', () => decide(1));
  $('tonight-undo').addEventListener('click', undo);
  subscribe((s, patch) => {
    if ('places' in patch) picks = picks.filter(placeById);
    if (['places', 'tonight', 'plan', 'name', 'loading', 'locked', 'route'].some((k) => k in patch)) render();
  });
}
