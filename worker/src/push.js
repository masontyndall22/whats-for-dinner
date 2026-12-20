// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Native Web Push: device subscriptions, fan-out, and the RFC 8291/8292 crypto. Web Crypto only, no deps.
//
// Routes (handled by pushRoute, called from index.js):
//   POST /api/push/subscribe     save a device      {subscription}
//   POST /api/push/unsubscribe   forget a device    {endpoint}
//   POST /api/push/test          push to one device {pin, endpoint}
//
// From app code, call notifyAll(env, message, skipEndpoint) inside ctx.waitUntil(...).
// message = { title, body, url: './#list', tag } and is shown by sw.js.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (from gen-vapid.mjs). Var: VAPID_SUBJECT.
import { fail, json, readBody, checkPin, now } from './lib.js';

export async function pushRoute(m, path, request, env) {
  if (m === 'POST' && path === '/api/push/subscribe') {
    const { subscription: s } = await readBody(request);
    if (!s?.endpoint?.startsWith('https://') || !s.keys?.p256dh || !s.keys?.auth) fail(400, 'Bad subscription');
    await env.DB.prepare(
      `INSERT INTO push_subs (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
    ).bind(s.endpoint, s.keys.p256dh, s.keys.auth, now()).run();
    return json({ ok: true });
  }

  if (m === 'POST' && path === '/api/push/unsubscribe') {
    const { endpoint } = await readBody(request);
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(String(endpoint || '')).run();
    return json({ ok: true });
  }

  if (m === 'POST' && path === '/api/push/test') {
    const body = await readBody(request);
    checkPin(body, env);
    const sub = await env.DB.prepare('SELECT * FROM push_subs WHERE endpoint = ?').bind(String(body.endpoint || '')).first();
    if (!sub) fail(404, 'This device is not subscribed yet.');
    const r = await sendPush(env, sub, { title: env.APP_NAME || 'Notifications', body: 'Notifications are working.', url: './', tag: 'test' });
    if (!r.ok) fail(502, `Push service said ${r.status}`);
    return json({ ok: true });
  }

  return null; // not a push route
}

// Sends message to every subscribed device except skipEndpoint (the phone that made the change).
// only: optional test on a push_subs row, to send to some devices, e.g. (s) => s.group_id === 2.
export async function notifyAll(env, message, skipEndpoint, only) {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return;
  const { results } = await env.DB.prepare('SELECT * FROM push_subs').all();
  await Promise.all(results.filter((s) => s.endpoint !== skipEndpoint && (!only || only(s))).map(async (s) => {
    const r = await sendPush(env, s, message).catch(() => ({ ok: false, status: 0 }));
    // 404/410 mean the device unsubscribed or the app was removed: forget it.
    if (r.status === 404 || r.status === 410) {
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(s.endpoint).run();
    }
  }));
}

// ---------- Web Push (RFC 8291 encryption + RFC 8292 VAPID), Web Crypto only ----------

const enc = new TextEncoder();
const b64uEncode = (buf) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64uDecode = (str) => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

async function vapidHeader(env, endpoint) {
  const pub = b64uDecode(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE_KEY,
    x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64uEncode(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: env.VAPID_SUBJECT || 'https://github.com/',
  })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64uEncode(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

async function encryptPayload(sub, plaintext) {
  const uaPublic = b64uDecode(sub.p256dh);
  const authSecret = b64uDecode(sub.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const record = concat(enc.encode(plaintext), new Uint8Array([2])); // 0x02 = last record
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, record));

  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

export async function sendPush(env, sub, message) {
  const body = await encryptPayload(sub, JSON.stringify(message));
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(env, sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  });
}
