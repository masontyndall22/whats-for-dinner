// APP FILE: "Save from other apps" in Settings, plus the link to it on Add a recipe.
// A web app can't install a Shortcut, so Add opens its iCloud link and the person adds it there (see SHARE.md).
// The button then turns into Finish, which runs it once with this phone's name and PIN for it to keep.
// Shown on iPhones only, once the group PIN has been accepted, and only when SHORTCUT in js/config.js is filled in.
import { $, toast } from '../dom.js';
import { get, subscribe, store, read, openSettings } from '../store.js';
import { hasApi } from '../api.js';
import { isDemo } from '../state.js';
import { SHORTCUT } from '../config.js';

const onIphone = /iPhone|iPod/.test(navigator.userAgent);
const RUN = 'shortcuts://run-shortcut?name=Save%20to%20Dinner&input=text&text='; // the name must match the Shortcut's exactly

// A PIN that's still being typed hasn't been checked yet: cachePin is the one the kitchen was opened with.
const signedIn = () => hasApi() && !isDemo() && Boolean(get().group) && read('cachePin') === get().pin;

// '' = not added yet, 'added' = Add was tapped, 'done' = Finish was tapped. The phone never says whether either
// one went through, so "Add it again" stays available from then on.
const step = () => read('shortcutStep') || '';
const setStep = (v) => { store('shortcutStep', v || null); render(); };

function render() {
  const show = onIphone && signedIn() && Boolean(SHORTCUT);
  $('shortcuts').hidden = !show;
  $('shortcuts-open').hidden = !show;
  if (!show) return;
  const at = step();
  $('shortcut-add').href = SHORTCUT;
  $('shortcut-add').hidden = Boolean(at);
  $('shortcut-finish').hidden = !at;
  $('shortcut-again').hidden = !at;
  $('shortcut-note').textContent = at === 'done' ? 'Changed your name or PIN? Update it here too' : 'One more tap fills in your name and PIN';
  $('shortcut-word').textContent = at === 'done' ? 'Update' : 'Finish';
  $('shortcut-word').className = at === 'done' ? '' : 'is-next';
}

function finish() {
  const { pin } = get();
  const name = $('my-name').value.trim() || get().name; // it may have been typed a moment ago
  if (!name) { toast('Add your name at the top first.'); $('my-name').focus(); return; }
  // The Shortcut looks for "dinner-setup" to tell this from a recipe.
  location.href = RUN + encodeURIComponent(JSON.stringify({ 'dinner-setup': 1, pin, name }));
  setTimeout(() => setStep('done'), 600);
}

export function initShortcuts() {
  $('shortcut-add').addEventListener('click', () => setTimeout(() => setStep('added'), 600)); // after the link has opened
  $('shortcut-finish').addEventListener('click', finish);
  $('shortcut-again').addEventListener('click', () => setStep(''));
  $('shortcuts-open').addEventListener('click', () => {
    openSettings();
    requestAnimationFrame(() => { $('shortcuts').scrollIntoView({ block: 'start' }); $('shortcuts-title').focus({ preventScroll: true }); });
  });
  subscribe((s, patch) => { if ('group' in patch || 'pin' in patch || 'settingsOpen' in patch) render(); });
  render();
}
