// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Settings sheet, opened from the top-right button: display name, PIN, notifications.
import { $ } from '../dom.js';
import { get, subscribe, setPin, setName, openSettings, closeSettings } from '../store.js';
import { hasApi } from '../api.js';

let lastFocus = null;

function render(open) {
  const sheet = $('sheet');
  if (open === !sheet.hidden) return;
  sheet.hidden = !open;
  document.documentElement.style.overflow = open ? 'hidden' : '';
  if (open) {
    lastFocus = document.activeElement;
    $('my-name').value = get().name;
    $('pin').value = get().pin;
  } else {
    lastFocus?.focus?.({ preventScroll: true });
  }
}

// Opens the sheet with the cursor in the PIN box.
export function showPinField() {
  openSettings();
  requestAnimationFrame(() => $('pin').focus());
}

export function showNameField() {
  openSettings();
  requestAnimationFrame(() => $('my-name').focus());
}

export function initSettings() {
  $('bell').addEventListener('click', openSettings);
  for (const el of ['sheet-close', 'sheet-close-bg', 'sheet-done']) $(el).addEventListener('click', closeSettings);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSettings(); });

  const pin = $('pin');
  pin.addEventListener('input', () => setPin(pin.value));
  const name = $('my-name');
  name.addEventListener('change', () => { setName(name.value); name.value = get().name; });

  $('mode-note').textContent = hasApi()
    ? ''
    : 'Preview mode: no server is set up yet, so saves stay on this phone and the PIN is not checked.';

  subscribe((s, patch) => { if ('settingsOpen' in patch) render(s.settingsOpen); });
}
