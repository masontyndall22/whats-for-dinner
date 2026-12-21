// APP FILE: the Share sheet on a recipe. Tap the groups it should go to, then Send, or share with everyone at once.
import { $, h, clear, toast } from '../dom.js';
import { subscribe } from '../store.js';
import { recipeById } from '../state.js';
import { shareGroups, sendRecipe, canSend } from '../sends-state.js';
import { run } from '../ui.js';
import { plural } from '../format.js';

let recipeId = null;
let groups = null; // null while loading
let problem = '';
let picked = [];
let lastFocus = null;

function render() {
  const open = (groups || []).filter(canSend);
  const about = (g) => (g.waiting ? 'Sent. They haven’t answered yet.' : g.changed ? 'You’ve changed it since they got it' : g.has ? 'They have it' : '');
  $('share-note').textContent = problem || (!groups ? 'Loading…' : groups.length
    ? 'They get their own copy, with the photo. Your ratings stay with you.'
    : 'There are no other groups to share with yet.');
  clear($('share-list')).append(...(groups || []).map((g) => h('li', {}, h('button', {
    type: 'button', class: 'place-row', 'data-el': `share-${g.id}`, disabled: !canSend(g), 'aria-pressed': String(picked.includes(g.id)),
    onclick: () => { picked = picked.includes(g.id) ? picked.filter((x) => x !== g.id) : [...picked, g.id]; render(); $(`share-${g.id}`).focus({ preventScroll: true }); },
  }, h('span', {}, h('b', { text: g.name }), about(g) ? h('small', { text: about(g) }) : null),
  !canSend(g) ? null : h('span', { class: 'place-mark', 'aria-hidden': 'true' }, h('span', { class: picked.includes(g.id) ? 'mark-check' : 'mark-plus' }))))));
  $('share-all').hidden = open.length < 2 || picked.length === open.length;
  $('share-send').hidden = !open.length;
  $('share-send').disabled = !picked.length;
  $('share-send').textContent = picked.length > 1 ? `Send to ${plural(picked.length, 'group')}` : 'Send';
}

export async function openShare(id) {
  recipeId = id; groups = null; picked = []; problem = '';
  lastFocus = document.activeElement;
  $('share-title').textContent = `Share ${recipeById(id).title}`;
  render();
  $('share-sheet').hidden = false;
  document.documentElement.style.overflow = 'hidden';
  $('share-title').focus({ preventScroll: true });
  try {
    const list = await shareGroups(id);
    if (recipeId !== id) return;
    groups = list;
    const open = groups.filter(canSend);
    if (open.length === 1) picked = [open[0].id]; // only one place it can go
  } catch (e) { problem = e.message; }
  render();
}

function close() {
  if ($('share-sheet').hidden) return;
  $('share-sheet').hidden = true;
  recipeId = null;
  document.documentElement.style.overflow = '';
  (lastFocus?.isConnected ? lastFocus : $('recipe-share'))?.focus({ preventScroll: true });
}

async function send(btn, to) {
  const names = groups.filter((g) => to.includes(g.id)).map((g) => g.name);
  const sent = await run(btn, () => sendRecipe(recipeId, to));
  if (!sent) return;
  close();
  toast(names.length === 1 ? `Sent to ${names[0]}` : `Sent to ${names.length} groups`);
}

export function initShare() {
  for (const el of ['share-close', 'share-close-bg']) $(el).addEventListener('click', close);
  $('share-send').addEventListener('click', (e) => send(e.currentTarget, picked));
  $('share-all').addEventListener('click', (e) => send(e.currentTarget, groups.filter(canSend).map((g) => g.id)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  subscribe((s, patch) => { if ('route' in patch) close(); });
}
