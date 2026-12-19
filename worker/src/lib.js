// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Small helpers every route uses: errors, JSON, body parsing, PIN check, CORS, text cleanup.

// Throw from anywhere in a route; index.js turns it into {ok:false, error} with that status.
export function fail(status, message) { throw Object.assign(new Error(message), { status }); }

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

export async function readBody(request) {
  try { return await request.json(); } catch { fail(400, 'Bad request body'); }
}

// Same rules as js/format.js in the app.
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const keyOf = (s) => norm(s).toLowerCase();
export const now = () => new Date().toISOString();

// Every write sends {pin}. The secret is set with: npx wrangler secret put APP_PIN
export function checkPin(body, env) {
  if (!env.APP_PIN || String(body?.pin || '') !== String(env.APP_PIN)) {
    fail(401, 'Wrong PIN. Tap the bell in the top right to check it.');
  }
}

// ALLOWED_ORIGINS in wrangler.toml: comma-separated ORIGINS ONLY (scheme + host, optional port),
// e.g. "https://masontyndall22.github.io,http://localhost:8080". Never a path like /my-app/.
export function corsHeaders(request, env) {
  const origin = (request.headers.get('Origin') || '').replace(/\/+$/, '');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || '*'),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
