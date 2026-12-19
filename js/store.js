// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// The state container plus the shell's own state: route, settings sheet, name, PIN, push.
// Pages read with get() and react with subscribe(fn(state, patch)). Only store.js and state.js call set().
import * as api from './api.js';
import * as push from './push.js';
import { STORAGE_PREFIX } from './config.js';
import { norm } from './format.js';

// ---------- Phone storage (localStorage), namespaced per app ----------

const k = (name) => `${STORAGE_PREFIX}.${name}`;
export const store = (name, v) => { try { v == null ? localStorage.removeItem(k(name)) : localStorage.setItem(k(name), v); } catch {} };
export const read = (name) => { try { return localStorage.getItem(k(name)); } catch { return null; } };
export const readJson = (name) => { try { return JSON.parse(read(name) || 'null'); } catch { return null; } };
export const storeJson = (name, v) => store(name, v == null ? null : JSON.stringify(v));

// ---------- Container ----------

let state = {
  route: '',
  pin: read('pin') || '',
  name: read('name') || '',
  settingsOpen: false,
  push: { status: 'checking', endpoint: null, busy: false }, // on | off | denied | needs-install | unsupported | not-configured
};
const subs = new Set();

export const get = () => state;
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function set(patch) {
  state = { ...state, ...patch };
  subs.forEach((fn) => fn(state, patch));
}

// ---------- Shell actions ----------

export function setRoute(route) { if (route !== state.route) set({ route }); }

// PIN: letters and/or numbers, case-sensitive. Only spaces at the ends are trimmed.
export function setPin(pin) {
  const p = String(pin || '').trim();
  store('pin', p || null);
  set({ pin: p });
}

export function setName(name) {
  const n = norm(name).slice(0, 24);
  store('name', n || null);
  set({ name: n });
}

export function openSettings() { set({ settingsOpen: true }); }
export function closeSettings() { if (state.settingsOpen) set({ settingsOpen: false }); }

// Throw this when a write needs the PIN; pages catch err.needsPin and open Settings at the PIN box.
export function requirePin() {
  if (!state.pin) throw Object.assign(new Error('Enter the PIN first: tap the bell in the top right.'), { needsPin: true });
  return state.pin;
}

// ---------- Push notifications ----------

function setPush(patch) { set({ push: { ...state.push, ...patch } }); }

export async function refreshPush() {
  const s = push.support();
  if (s !== 'ok' || !api.hasApi()) {
    setPush({ status: s === 'ok' ? 'not-configured' : s, endpoint: null });
    return;
  }
  if (push.permission() === 'denied') { setPush({ status: 'denied', endpoint: null }); return; }
  const sub = await push.currentSubscription().catch(() => null);
  setPush({ status: sub ? 'on' : 'off', endpoint: sub?.endpoint || null });
  if (sub) api.pushSubscribe(sub.toJSON()).catch(() => {}); // re-register in case the server forgot it
}

export async function enablePush() {
  setPush({ busy: true });
  try {
    const sub = await push.subscribe();
    await api.pushSubscribe(sub.toJSON());
    setPush({ status: 'on', endpoint: sub.endpoint });
  } catch (e) {
    if (push.permission() === 'denied') setPush({ status: 'denied' });
    throw e;
  } finally {
    setPush({ busy: false });
  }
}

export async function disablePush() {
  setPush({ busy: true });
  try {
    const endpoint = await push.unsubscribe();
    if (endpoint) await api.pushUnsubscribe(endpoint).catch(() => {});
    setPush({ status: 'off', endpoint: null });
  } finally {
    setPush({ busy: false });
  }
}

export async function testPush() {
  const pin = requirePin();
  if (!state.push.endpoint) throw new Error('Turn on notifications first.');
  await api.pushTest(pin, state.push.endpoint);
}
