// APP FILE: the Groups part of Settings. Everyone sees which group they're in and can rename it;
// group 1 can also make and delete groups.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { listGroups, createGroup, newGroupPin, renameGroup, deleteGroup } from '../state.js';
import { run } from '../ui.js';
import { plural } from '../format.js';

let groups = [];
let renaming = false;
let doomed = null; // the group the "Delete?" box is asking about
let fresh = null; // { name, code }: shown once, right after it's made

function render() {
  const { group } = get();
  $('group-name').textContent = group ? `You’re in ${group.name}.` : 'Enter your group PIN to open your kitchen.';
  $('group-rename').hidden = !group?.canEdit || renaming;
  $('rename-form').hidden = !group?.canEdit || !renaming;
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
    return h('li', {}, h('span', {}, h('b', { text: g.name }), h('small', { text: plural(g.recipes, 'recipe') })),
      h('span', { class: 'group-tools' }, btn, group.canEdit ? h('button', { type: 'button', class: 'btn-link is-bad', 'aria-label': `Delete ${g.name}`, onclick: () => ask(g) }, 'Delete') : null));
  }));
}

function ask(g) {
  doomed = g;
  $('group-ask-title').textContent = `Delete “${g.name}”?`;
  $('group-ask').showModal();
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
  $('group-rename').addEventListener('click', () => {
    renaming = true; render();
    $('rename-name').value = get().group.name;
    $('rename-name').focus();
  });
  $('rename-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('rename-name').value.trim();
    if (!name) { toast('Give the group a name first.'); return; }
    if (await run($('rename-save'), () => renameGroup(name), 'Group renamed')) { renaming = false; render(); }
  });

  const box = $('group-ask');
  $('group-ask-no').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // a tap outside the box
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); }); // closes the box, not Settings too
  $('group-ask-yes').addEventListener('click', async () => {
    const g = doomed;
    await run($('group-ask-yes'), async () => {
      groups = (await deleteGroup(g.id)).groups;
      if (fresh?.name === g.name) fresh = null;
      render();
    }, `${g.name} deleted`);
    box.close();
  });

  $('group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('group-new').value.trim();
    if (!name) { toast('Give the group a name first.'); return; }
    if (await run($('group-add'), async () => { show(name, await createGroup(name)); })) $('group-new').value = '';
  });
  subscribe((s, patch) => {
    if ('settingsOpen' in patch) { fresh = null; renaming = false; render(); if (s.settingsOpen) refresh(); } else if ('group' in patch) render();
  });
  render();
}
