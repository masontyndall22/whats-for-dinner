// Entry point: register the service worker, wire pages, load data.
// Add a new page: import its init function and call it below, before initNav().
import { $ } from './dom.js';
import { initNav } from './nav.js';
import { get, subscribe } from './store.js';
import { initUpdate } from './update.js';
import { load, photoUrl, isDemo, leaveDemo } from './state.js';
import { initRecipes } from './pages/recipes.js';
import { initRecipe } from './pages/recipe.js';
import { initCook } from './pages/cook.js';
import { initTimerAlert } from './pages/timer-alert.js';
import { initShare } from './pages/share.js';
import { initSent } from './pages/sent.js';
import { initAdd } from './pages/add.js';
import { initSwipe, cardInAir } from './pages/swipe.js';
import { initPick } from './pages/pick.js';
import { initMatches } from './pages/matches.js';
import { initTonight } from './pages/tonight.js';
import { initPlaces } from './pages/places.js';
import { initWeek } from './pages/week.js';
import { initGroceries } from './pages/groceries.js';
import { initAlerts } from './pages/alerts.js';
import { initGroups } from './pages/groups.js';
import { initShortcuts } from './pages/shortcuts.js';
import { initSettings } from './pages/settings.js';
import { initMotion } from './motion.js';

initUpdate(); // registers sw.js

// Opened from the Home Screen it acts like an app: no pinch or double-tap zoom (styles.css has the other half).
// In a normal browser tab zooming still works.
if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) {
  document.querySelector('meta[name="viewport"]').content += ', maximum-scale=1, user-scalable=no';
}

// The top bar names the open page. Recipes, the home tab, shows the wordmark instead.
const TITLES = { week: 'This week', groceries: 'Groceries' };
// The header and spacing change with the page, so styles can see which one is open.
// A new name or group PIN changes what there is to show. Wait for Settings to close: the PIN is saved as it's typed.
let opened = { name: get().name, pin: get().pin };
subscribe((s, patch) => {
  if (patch.settingsOpen !== false || (opened.name === s.name && opened.pin === s.pin)) return;
  opened = { name: s.name, pin: s.pin };
  load();
});
// Turning on notifications: load() tells the server which group this phone belongs to.
let endpoint = null;
subscribe((s, patch) => { if ('push' in patch && s.push.endpoint !== endpoint) { endpoint = s.push.endpoint; if (endpoint) load(); } });
subscribe((s, patch) => { if (!('route' in patch)) return;
  document.body.dataset.route = s.route;
  const title = TITLES[s.route];
  $('wordmark').hidden = Boolean(title);
  $('page-title').hidden = !title;
  $('page-title').textContent = title || '';
});

// The full logo stands in for the page while the kitchen first loads, and greets anyone who hasn't entered a PIN.
const showOpening = () => {
  const { loading, locked, recipes } = get();
  const opening = loading && !locked && !recipes.length;
  $('splash').hidden = !opening;
  document.body.classList.toggle('is-opening', opening);
  document.body.classList.toggle('is-locked', locked);
};
subscribe((s, patch) => { if (['loading', 'locked', 'recipes'].some((k) => k in patch)) showOpening(); });
showOpening();

// The strip across the top while the demo kitchen is open.
const showDemo = () => { $('demo-bar').hidden = !isDemo(); document.body.classList.toggle('is-demo', isDemo()); };
subscribe((s, patch) => { if ('recipes' in patch || 'locked' in patch) showDemo(); });
$('demo-leave').addEventListener('click', () => leaveDemo().then(showDemo));

initRecipes();
initRecipe();
initCook();
initTimerAlert();
initShare();
initSent();
initAdd(photoUrl);
initSwipe();
initPick();
initMatches(cardInAir);
initWeek();
initTonight();
initPlaces();
initGroceries();
initShortcuts();
initSettings();
initGroups();
initAlerts();
initNav();
initMotion();
load();

// Refresh when the app comes back to the foreground (common on phones).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });

// Two phones at once: pick up each other's ticks, matches and meals while one of those tabs is open.
setInterval(() => { if (document.visibilityState === 'visible' && ['groceries', 'swipe', 'week', 'tonight'].includes(get().route)) load(); }, 15_000);

// A tapped notification, or a push while the app is open, should show the newest data.
navigator.serviceWorker?.addEventListener('message', () => load());
