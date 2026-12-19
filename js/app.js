// Entry point: register the service worker, wire pages, load data.
// Add a new page: import its init function and call it below, before initNav().
import { APP_NAME } from './config.js';
import { $ } from './dom.js';
import { initNav } from './nav.js';
import { get, subscribe } from './store.js';
import { load, photoUrl } from './state.js';
import { initRecipes } from './pages/recipes.js';
import { initRecipe } from './pages/recipe.js';
import { initAdd } from './pages/add.js';
import { initSwipe } from './pages/swipe.js';
import { initWeek } from './pages/week.js';
import { initGroceries } from './pages/groceries.js';
import { initAlerts } from './pages/alerts.js';
import { initSettings } from './pages/settings.js';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

$('app-name').textContent = APP_NAME;
// The header and spacing change with the page, so styles can see which one is open.
subscribe((s, patch) => { if ('name' in patch) load(); }); // swipes belong to a name
subscribe((s, patch) => { if ('route' in patch) document.body.dataset.route = s.route; });

initRecipes();
initRecipe();
initAdd(photoUrl);
initSwipe();
initWeek();
initGroceries();
initSettings();
initAlerts();
initNav();
load();

// Refresh when the app comes back to the foreground (common on phones).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });

// Two phones at once: pick up each other's ticks, matches and meals while one of those tabs is open.
setInterval(() => { if (document.visibilityState === 'visible' && ['groceries', 'swipe', 'week'].includes(get().route)) load(); }, 15_000);

// A tapped notification, or a push while the app is open, should show the newest data.
navigator.serviceWorker?.addEventListener('message', () => load());
