// APP FILE: the Groups part of Settings. Everyone sees which group they're in; group 1 can also make groups.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { listGroups, createGroup, newGroupPin } from '../state.js';
import { run } from '../ui.js';
import { plural } from '../format.js';

let groups = [];
let fresh = null; // { name, code }: shown once, right after it's made

function render() {
  const { group } = get();
  $('group-name').textContent = group ? `You’re in ${group.name}.` : 'Enter your group PIN to open your kitchen.';
  $('groups-admin').hidden = !group?.owner;
  if (!group?.owner) return;

  clear($('group-fresh')).append(...(fresh ? [
    h('p', {}, `PIN for ${fresh.name}:`),
    h('b', { class: 'group-code', text: fresh.code }),
    h('p', { class: 'fine', text: 'Send it to them now. For safety, it isn’t shown again.' }),
    h('button', { type: 'button', class: 'btn-ghost', onclick: copy }, 'Copy PIN'),
  ] : []));
  $('group-fresh').hidden = !fresh;

  clear($('group-list')).append(...groups.filter((g) => g.id !== group.id).map((g) => {
    const btn = h('button', { type: 'button', class: 'btn-link' }, 'New PIN');
    let armed = false;
    btn.addEventListener('click', () => {
      if (!armed) {
        armed = true; btn.textContent = 'Replace PIN?';
        setTimeout(() => { armed = false; btn.textContent = 'New PIN'; }, 3000);
        return;
      }
      run(btn, async () => { show(g.name, await newGroupPin(g.id)); });
    });
    return h('li', {}, h('span', {}, h('b', { text: g.name }), h('small', { text: plural(g.recipes, 'recipe') })), btn);
  }));
}

function show(name, res) { groups = res.groups; fresh = { name, code: res.code }; render(); }

async function copy() {
  try { await navigator.clipboard.writeText(fresh.code); toast('PIN copied'); } catch { toast('Press and hold the PIN to copy it.', 4000); }
}

async function refresh() {
  if (!get().group?.owner) return;
  try { groups = (await listGroups()).groups; render(); } catch { /* the list is a nicety; saving still reports errors */ }
}

export function initGroups() {
  $('group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('group-new').value.trim();
    if (!name) { toast('Give the group a name first.'); return; }
    if (await run($('group-add'), async () => { show(name, await createGroup(name)); })) $('group-new').value = '';
  });
  subscribe((s, patch) => {
    if ('settingsOpen' in patch) { fresh = null; render(); if (s.settingsOpen) refresh(); } else if ('group' in patch) render();
  });
  render();
}
