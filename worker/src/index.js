/**
 * App API: a Cloudflare Worker with a D1 (SQLite) database. No dependencies, no build step
 * (wrangler bundles the imports below on deploy).
 *
 *   src/index.js   this router                          (APP FILE: add one line per entity)
 *   src/groups.js  whose kitchen is this? PIN -> group  (APP FILE: every route calls enter())
 *   src/kitchen.js the snapshot every write returns     (APP FILE)
 *   src/recipes.js, plan.js, groceries.js, swipe.js, rounds.js, places.js, tonight.js, import.js, share.js, sends.js (APP FILES, one per feature)
 *   src/ai.js      reads recipes from messy text        (APP FILE, optional key)
 *   src/push.js    web push routes, fan-out, crypto     (SHELL FILE)
 *   src/lib.js     errors, JSON, PIN, CORS helpers      (SHELL FILE)
 *
 * Every route function returns a Response, or null when the path isn't its own.
 * Errors thrown with fail(status, message) become {ok:false, error:message}; anything else is a 500.
 */
import { json, fail, corsHeaders } from './lib.js';
import { pushRoute } from './push.js';
import { groupsRoute } from './groups.js';
import { kitchenRoute } from './kitchen.js';
import { recipesRoute } from './recipes.js';
import { planRoute } from './plan.js';
import { groceriesRoute } from './groceries.js';
import { swipeRoute } from './swipe.js';
import { roundsRoute } from './rounds.js';
import { placesRoute } from './places.js';
import { tonightRoute } from './tonight.js';
import { importRoute } from './import.js';
import { shareRoute } from './share.js';
import { sendsRoute } from './sends.js';

// Add new entities here, e.g. import { notesRoute } from './notes.js'; then append notesRoute.
const ROUTES = [groupsRoute, kitchenRoute, recipesRoute, planRoute, groceriesRoute, swipeRoute, roundsRoute, placesRoute, tonightRoute, importRoute, shareRoute, sendsRoute, pushRoute];

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(request, env, ctx);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) console.error(err);
      return json({ ok: false, error: status === 500 ? 'Server error' : err.message }, status, cors);
    }
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const m = request.method;

  if (m === 'GET' && (path === '' || path === '/api/health')) return json({ ok: true, app: env.APP_NAME || 'app' });

  for (const r of ROUTES) {
    const res = await r(m, path, request, env, ctx);
    if (res) return res;
  }
  fail(404, 'Not found');
}
