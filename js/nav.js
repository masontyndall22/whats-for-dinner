// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Hash-based tab switching. A tab is: a <section data-page="x"> and an <a data-tab="x" href="#x">
// in index.html. Routes are read from the tab bar, so adding a tab needs no change here.
// The first tab is the default.
import { $$ } from './dom.js';
import { setRoute, subscribe } from './store.js';

const routes = () => $$('[data-tab]').map((t) => t.dataset.tab);

function current() {
  const r = location.hash.replace('#', '');
  return routes().includes(r) ? r : routes()[0];
}

function show(route) {
  $$('[data-page]').forEach((p) => { p.hidden = p.dataset.page !== route; });
  $$('[data-tab]').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === route));
  window.scrollTo({ top: 0 });
}

export function initNav() {
  subscribe((s, patch) => { if ('route' in patch) show(s.route); });
  window.addEventListener('hashchange', () => setRoute(current()));
  setRoute(current());
  show(current());
}

export const go = (route) => { location.hash = route; };
