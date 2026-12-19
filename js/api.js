// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Network calls. Returns plain data; never touches the DOM or state.
// App-specific endpoints live next to the state that uses them (see js/state.js), built on call().
import { API_BASE, DATA_URL } from './config.js';

export const hasApi = () => Boolean(API_BASE);

// call('GET', '/api/items') -> parsed JSON. Throws an Error with a readable message on any failure,
// including the Worker's own {ok:false, error} answers.
export async function call(method, path, body) {
  let res;
  try {
    res = await fetch(API_BASE.replace(/\/+$/, '') + path, {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('No connection. Try again when you have signal.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw Object.assign(new Error(data.error || `Request failed (HTTP ${res.status})`), { status: res.status });
  }
  return data;
}

// Preview mode only: the bundled sample file.
export async function fetchSnapshot() {
  const res = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`data.json HTTP ${res.status}`);
  return res.json();
}

export const pushSubscribe = (subscription) => call('POST', '/api/push/subscribe', { subscription });
export const pushUnsubscribe = (endpoint) => call('POST', '/api/push/unsubscribe', { endpoint });
export const pushTest = (pin, endpoint) => call('POST', '/api/push/test', { pin, endpoint });
