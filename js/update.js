// APP FILE (nothing in it is specific to this app, so it could move to app-template).
// Shows a new version as soon as the phone has it, instead of the next time the app is opened.
//
// sw.js saves the new files in the background and takes over; the page on screen is still the old one until it
// reloads. This reloads it, but never while someone is in the middle of something.
import { $$ } from './dom.js';
import { get, subscribe } from './store.js';

const SAFE = ['recipes', 'week', 'groceries', 'places']; // not a form, a swipe, or a recipe being cooked from
const QUIET = 3000; // ms since the last touch, so a save in progress can finish

let ready = false;    // a new version is waiting to be shown
let lastTouch = 0;
let reloading = false;

function busy() {
  return !SAFE.includes(get().route) || document.body.classList.contains('is-timing') // a cooking timer is counting
    || Date.now() - lastTouch < QUIET
    || $$('.sheet, .match').some((x) => !x.hidden) || $$('dialog').some((d) => d.open)
    || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
    || $$('input').some((i) => ['search', 'text'].includes(i.type) && i.value && i.closest('[data-page]:not([hidden])'));
}

function show() {
  if (!ready || reloading || busy()) return;
  reloading = true;
  location.reload();
}

export function initUpdate() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let first = !sw.controller; // the very first install isn't an update
  sw.addEventListener('controllerchange', () => { if (first) { first = false; return; } ready = true; show(); });
  for (const type of ['pointerdown', 'keydown', 'scroll']) addEventListener(type, () => { lastTouch = Date.now(); }, { capture: true, passive: true });
  subscribe((s, patch) => { if ('route' in patch || 'settingsOpen' in patch) queueMicrotask(show); });
  setInterval(show, 1000); // waits for a quiet moment

  sw.register('sw.js').then((reg) => {
    // Phones keep the app open in the background for days: look for a new version each time it comes back.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
