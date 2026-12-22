// Service worker: cache-first app shell, network-first data.json, and web push display.
//
// RULES (see CLAUDE.md):
//  1. Bump VERSION on EVERY front-end change (any file in SHELL), or installed phones keep the old copy.
//  2. Every file the app loads must be listed in SHELL, or the app breaks offline.
//  3. A missing SHELL file makes install fail completely, so keep this list exact.
const VERSION = 'whats-for-dinner-v27';
const APP_NAME = 'What’s For Dinner'; // default notification title
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.json', 'brand/logo.svg',
  'js/app.js', 'js/config.js', 'js/dom.js', 'js/format.js', 'js/nav.js',
  'js/api.js', 'js/push.js', 'js/update.js', 'js/store.js', 'js/state.js',
  'js/grocery.js', 'js/match.js', 'js/tonight.js', 'js/tonight-state.js', 'js/tags.js', 'js/sends.js', 'js/sends-state.js', 'js/ui.js', 'js/motion.js', 'js/lines.js', 'js/dish.js', 'js/place-art.js',
  'js/pages/recipes.js', 'js/pages/recipe.js', 'js/pages/share.js', 'js/pages/sent.js', 'js/pages/add.js', 'js/pages/week.js', 'js/pages/swipe.js', 'js/pages/pick.js', 'js/pages/matches.js', 'js/pages/tonight.js', 'js/pages/places.js', 'js/pages/groceries.js', 'js/pages/grocery-edit.js', 'js/pages/groups.js',
  'js/pages/alerts.js', 'js/pages/settings.js',
  'icons/favicon-48.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon-180.png',
];

// 'reload' skips the browser's own cache: GitHub Pages lets it reuse files for 10 minutes, which could save old ones here.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API, fonts: straight to network

  if (url.pathname.endsWith('/data.json')) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put('data.json', copy));
        return res;
      }).catch(() => caches.match('data.json')),
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});

// ---- Push ----
// The Worker sends JSON: { title, body, url, tag }. url is relative to the app, e.g. './#list'.

self.addEventListener('push', (e) => {
  let msg = {};
  try { msg = e.data ? e.data.json() : {}; } catch { msg = { body: e.data?.text() }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(msg.title || APP_NAME, {
      body: msg.body || 'Something new was added.',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: msg.tag,
      data: { url: msg.url || './' },
    });
    // Tell open copies of the app to refresh their data.
    const wins = await self.clients.matchAll({ type: 'window' });
    wins.forEach((w) => w.postMessage({ type: 'push', tag: msg.tag }));
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (win) { await win.focus(); return win.navigate(target).catch(() => {}); }
    return self.clients.openWindow(target);
  })());
});
