// APP FILE: the Share sheet on a recipe. Tap the groups it should go to, then Send.
import { $, h, clear, toast } from '../dom.js';
import { subscribe } from '../store.js';
import { recipeById } from '../state.js';
import { shareGroups, sendRecipe } from '../sends-state.js';
import { run } from '../ui.js';
import { plural } from '../format.js';

let recipeId = null;
let groups = null; // null while loading
let problem = '';
let picked = [];
let lastFocus = null;

function render() {
  const open = (groups || []).filter((g) => !g.waiting);
  $('share-note').textContent = problem || (!groups ? 'Loading…' : groups.length
    ? 'They get their own copy, with the photo. Your ratings stay with you.'
    : 'There are no other groups to share with yet.');
  clear($('share-list')).append(...(groups || []).map((g) => h('li', {}, h('button', {
    type: 'button', class: 'place-row', 'data-el': `share-${g.id}`, disabled: g.waiting, 'aria-pressed': String(picked.includes(g.id)),
    onclick: () => { picked = picked.includes(g.id) ? picked.filter((x) => x !== g.id) : [...picked, g.id]; render(); $(`share-${g.id}`).focus({ preventScroll: true }); },
  }, h('span', {}, h('b', { text: g.name }), g.waiting ? h('small', { text: 'Sent. They haven’t answered yet.' }) : null),
  g.waiting ? null : h('span', { class: 'place-mark', 'aria-hidden': 'true' }, h('span', { class: picked.includes(g.id) ? 'mark-check' : 'mark-plus' }))))));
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
    const open = groups.filter((g) => !g.waiting);
    if (groups.length === 1 && open.length) picked = [open[0].id]; // only one place it can go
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

async function send() {
  const names = groups.filter((g) => picked.includes(g.id)).map((g) => g.name);
  const sent = await run($('share-send'), () => sendRecipe(recipeId, picked));
  if (!sent) return;
  close();
  toast(names.length === 1 ? `Sent to ${names[0]}` : `Sent to ${names.length} groups`);
}

export function initShare() {
  for (const el of ['share-close', 'share-close-bg']) $(el).addEventListener('click', close);
  $('share-send').addEventListener('click', send);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  subscribe((s, patch) => { if ('route' in patch) close(); });
}
