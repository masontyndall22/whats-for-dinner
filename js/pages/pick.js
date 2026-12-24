// APP FILE: pick up to 10 recipes to start the week, then invite the other person, or accept their invite.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { roundOf, sendPicks, superLeft, recipeById } from '../state.js';
import { MAX_PICKS } from '../match.js';
import { checkedPhoto, run, facts, lockedNote } from '../ui.js';
import { offDeck } from '../tags.js';
import { keyOf, plural } from '../format.js';
import { go } from '../nav.js';
import { showNameField } from './settings.js';

let picks = []; // recipe ids, in the order tapped
let star = null; // the one that's a super like
let query = '';

function toggle(id) {
  if (picks.includes(id)) { picks = picks.filter((x) => x !== id); if (star === id) star = null; }
  else if (picks.length >= MAX_PICKS) { toast(`That’s ${MAX_PICKS}, the most you can pick. Tap one to take it off.`, 3500); return; }
  else picks = [...picks, id];
  render();
}

function tile(r) {
  const on = picks.includes(r.id);
  return h('li', { class: `recipe-card pick-card${on ? ' is-on' : ''}` },
    h('button', { type: 'button', class: 'recipe-open', 'data-el': `pick-${r.id}`, 'aria-pressed': String(on), onclick: () => { toggle(r.id); $(`pick-${r.id}`)?.focus({ preventScroll: true }); } },
      checkedPhoto(r), h('span', { class: 'recipe-words' }, h('span', { class: 'recipe-title', text: r.title }), h('span', { class: 'recipe-time', text: facts(r, false) }))),
    h('span', { class: `pick${on ? ' is-on' : ''}`, 'aria-hidden': 'true' }, h('span', { class: on ? 'mark-check' : 'mark-plus' })),
    on && superLeft() > 0 ? h('button', {
      type: 'button', class: `pick-star${star === r.id ? ' is-on' : ''}`, 'aria-pressed': String(star === r.id), 'aria-label': `Super like ${r.title}`,
      onclick: () => { star = star === r.id ? null : r.id; render(); },
    }, '★') : null);
}

function render() {
  const { recipes, plan, name, locked, route } = get();
  if (route !== 'pick') return;
  const round = roundOf();
  if (!locked && (round.status === 'open' || (round.status === 'invited' && round.mine))) { go(round.status === 'open' ? 'swipe' : 'week'); return; }
  const invited = round.status === 'invited';
  $('pick-title').textContent = invited ? `${round.host} invited you` : 'What sounds good?';
  $('pick-sub').textContent = invited
    ? `${round.picked ? `They’ve picked ${round.picked}. It’s a secret which. ` : ''}Add up to ${MAX_PICKS} of yours, then start swiping.`
    : `Pick up to ${MAX_PICKS} to start the week. Star one to super like it.`;

  const ready = !locked && name && recipes.length;
  $('pick-search').hidden = !ready;
  $('pick-dock').hidden = !ready;
  const list = clear($('pick-list'));
  if (locked) { list.append(lockedNote('li')); return; }
  if (!name) {
    list.append(h('li', { class: 'empty' }, h('p', { text: 'Enter your name so the app can tell you two apart.' }), h('button', { type: 'button', class: 'btn-ghost', onclick: showNameField }, 'Enter your name')));
    return;
  }
  const q = keyOf(query);
  const open = recipes.filter((r) => !plan.some((p) => p.recipeId === r.id));
  const order = (r) => (r.carry ? 0 : r.seen ? 2 : 1); // last week's backups, then new ones
  // Sides and desserts only show up when searched for, or once picked.
  const shown = open.filter((r) => (q ? keyOf(`${r.title} ${r.ingredients.join(' ')} ${(r.tags || []).join(' ')}`).includes(q) : !offDeck(r) || picks.includes(r.id))).sort((a, b) => order(a) - order(b) || b.id - a.id);
  list.append(...(shown.length ? shown.map(tile) : [h('li', { class: 'empty', text: q ? `No recipe has “${query.trim()}” in it.` : open.length ? 'Only sides and desserts are left. Search to find one.' : recipes.length ? 'Everything you have is already on the menu.' : 'Save a few recipes first.' })]));

  const n = picks.length;
  $('pick-go').textContent = invited ? (n ? `Add ${n} and start swiping` : 'Skip picking and swipe') : n ? `Invite with ${plural(n, 'pick')}` : 'Invite without picking';
}

async function send() {
  const invited = roundOf().status === 'invited';
  const chosen = picks.filter((id) => recipeById(id)).map((id) => ({ id, vote: id === star ? 2 : 1 }));
  if (!(await run($('pick-go'), () => sendPicks(chosen)))) return;
  picks = []; star = null; query = ''; $('pick-search').value = '';
  if (!invited && roundOf().status !== 'open') toast('Invite sent');
  go(roundOf().status === 'open' ? 'swipe' : 'week');
}

export function initPick() {
  $('pick-close').addEventListener('click', () => go('week'));
  $('pick-search').addEventListener('input', (e) => { query = e.target.value; render(); });
  $('pick-go').addEventListener('click', send);
  subscribe((s, patch) => {
    if ('recipes' in patch) picks = picks.filter((id) => recipeById(id) && !s.plan.some((p) => p.recipeId === id));
    if (['recipes', 'plan', 'swipe', 'name', 'locked', 'route'].some((k) => k in patch)) render();
  });
}
