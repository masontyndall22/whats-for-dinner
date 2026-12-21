// APP FILE: small pieces shared by this app's pages.
import { h, toast } from './dom.js';
import { photoUrl, rate, myRating } from './state.js';
import { get } from './store.js';
import { summary } from './match.js';
import { showPinField, showNameField } from './pages/settings.js';

// A recipe's photo, or its first letter on a plain tile when there isn't one.
export function photo(recipe, cls = 'photo', eager = false) {
  const letter = h('div', { class: `${cls} is-letter`, 'aria-hidden': 'true' },
    h('span', { text: (recipe.title.match(/[\p{L}\d]/u)?.[0] || '?').toUpperCase() }));
  const src = photoUrl(recipe);
  if (!src) return letter;
  return h('img', { class: cls, src, alt: '', loading: eager ? 'eager' : 'lazy', onerror: (e) => e.target.replaceWith(letter) });
}

export function showError(err) {
  toast(err.message, 4500);
  if (err.needsPin || err.status === 401) showPinField();
}

// Run a save from a button: no double taps, errors shown as a toast.
export async function run(btn, action, done) {
  if (btn) btn.disabled = true;
  try { const r = await action(); if (done) toast(typeof done === 'function' ? done(r) : done); return true; } catch (err) { showError(err); return false; } finally { if (btn) btn.disabled = false; }
}

// First tap arms the button, second tap within 3 seconds does it.
export function confirmTap(btn, label, armed, action) {
  btn.addEventListener('click', () => {
    if (btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = label; action(); return; }
    btn.dataset.armed = '1'; btn.textContent = armed;
    setTimeout(() => { btn.dataset.armed = ''; btn.textContent = label; }, 3000);
  });
}

// After taking a meal off: say so if a backup match moved into its place.
export const offMessage = (movedUp) => (movedUp ? `${movedUp} moves up from your backups` : 'Off this week’s menu');

export const minutesText = (m) => (!m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
// A recipe's photo for the grids, with its tag in the corner: "Blackstone", or "Blackstone +1" when there are more.
// A recipe nobody has looked over yet says so instead.
// first: the tag to name when the list is filtered by one.
export function taggedPhoto(r, first) {
  if (r.needsCheck) return h('span', { class: 'photo-box' }, photo(r), h('span', { class: 'photo-tag' }, h('span', { text: 'Needs a check' })));
  const tags = r.tags || [];
  const name = tags.find((t) => t === first) || tags[0];
  return h('span', { class: 'photo-box' }, photo(r), name ? h('span', { class: 'photo-tag' },
    h('span', { text: name }), tags.length > 1 ? h('span', { class: 'photo-tag-more', 'aria-label': `and ${tags.length - 1} more`, text: `+${tags.length - 1}` }) : null) : null);
}

const CLEANUP = ['', 'Easy', 'Medium', 'Hard'];
// "45 min, 4.5 stars, easy cleanup, Crockpot"
export function facts(r, long = true, withTags = long) {
  const { stars, cleanup } = summary(r.ratings);
  return [minutesText(r.minutes), stars && `${stars} ${stars === 1 ? 'star' : 'stars'}`, long && cleanup && `${CLEANUP[cleanup].toLowerCase()} cleanup`, ...(withTags ? r.tags || [] : [])].filter(Boolean).join(', ');
}

// Stars and cleanup for one recipe. Each tap saves; tapping the same one again clears it.
export function rateBox(r) {
  const mine = myRating(r);
  const save = (patch) => { if (!get().name) { showNameField(); return; } run(null, () => rate(r.id, patch)); };
  return h('div', { class: 'rate' },
    h('div', { class: 'stars', role: 'group', 'aria-label': `Your rating for ${r.title}` }, [1, 2, 3, 4, 5].map((n) => h('button', {
      type: 'button', class: n <= (mine.stars || 0) ? 'is-on' : '', 'aria-pressed': String(mine.stars === n), 'aria-label': `${n} ${n === 1 ? 'star' : 'stars'}`,
      onclick: () => save({ stars: mine.stars === n ? null : n }),
    }, h('span', { 'aria-hidden': 'true', text: '★' })))),
    h('div', { class: 'cleanup', role: 'group', 'aria-label': `Cleanup for ${r.title}` }, h('span', { text: 'Cleanup' }), [1, 2, 3].map((n) => h('button', {
      type: 'button', class: mine.cleanup === n ? 'is-on' : '', 'aria-pressed': String(mine.cleanup === n), onclick: () => save({ cleanup: mine.cleanup === n ? null : n }),
    }, CLEANUP[n]))));
}

// The fork from the logo, for empty screens. Decoration only.
export function fork() {
  const box = h('span', { class: 'fork-mark', 'aria-hidden': 'true' });
  box.innerHTML = '<svg class="fork" viewBox="0 0 145 240"><use href="#fork"/></svg>';
  return box;
}

// What a page shows instead of its content until there's a working group PIN.
export const lockedNote = (tag = 'div') => h(tag, { class: 'empty welcome' }, h('img', { class: 'logo', src: 'brand/logo.svg', width: 691, height: 336, alt: 'What’s For Dinner' }), h('p', { text: get().error || 'Enter your group PIN to open your kitchen.' }),
  h('button', { type: 'button', class: 'btn-ghost', onclick: showPinField }, 'Enter group PIN'),
  h('p', { class: 'fine', text: 'Just looking? Use the PIN “demo”.' }));

export const siteName = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
