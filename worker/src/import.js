// APP FILE: turn a link or pasted text into a recipe draft. Nothing is saved here; the phone shows the
// draft in the Add form first.
//
//   POST /api/import         {pin, url} or {pin, text}  -> {ok, draft, text, notice}
//   POST /api/import/image   {pin, url}                 -> the picture's bytes, for the phone to shrink
//   POST /api/import/photo   {pin, images: [dataUrl]}   -> {ok, draft, text, notice}, read from photos of a recipe
//
// Order of attempts: the page's own recipe data (schema.org JSON-LD, which most recipe sites publish)
// -> the AI, if ANTHROPIC_API_KEY is set -> hand the raw text back and let the phone split it up.
import { fail, json, readBody, norm } from './lib.js';
import { readRecipe, readRecipePhotos } from './ai.js';
import { enter, countImport } from './groups.js';

const MAX_PAGE = 4_000_000;
const MAX_IMAGE = 12_000_000;
export const MAX_PHOTOS = 8; // same number as in js/state.js
const MAX_PHOTO_CHARS = 2_500_000; // one shrunk photo as a data URL
const MAX_ALL_PHOTOS = 10_000_000; // all of them together, so a big share can't use up the Worker's memory
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; WhatsForDinner/1.0; personal recipe box)', 'Accept-Language': 'en-US,en;q=0.9' };

export async function importRoute(m, path, request, env) {
  if (m !== 'POST' || !path.startsWith('/api/import')) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);

  if (path === '/api/import/image') {
    const res = await fetchImage(body.url);
    return new Response(res.body, { headers: { 'Content-Type': res.headers.get('Content-Type') } });
  }
  if (path === '/api/import/photo') return json(await draftFromPhotos(env, Array.isArray(body.images) ? body.images : []));
  if (path !== '/api/import') return null;
  await countImport(env);
  return json(body.text ? await draftFromText(env, body.text) : await draftFromUrl(env, body.url));
}

// ---------- Used here and by share.js. Each returns {ok, draft, text, notice} ----------

export const draftFromText = (env, text) => fromText(env, String(text).slice(0, 30_000), {});

export function draftFromUrl(env, raw) {
  const url = safeUrl(raw);
  return isTikTok(url.hostname) ? fromTikTok(env, url) : fromPage(env, url);
}

export async function fetchImage(raw, accept = 'image/*') {
  const res = await get(safeUrl(raw), accept);
  if (!/^image\/(?!svg)/i.test(res.headers.get('Content-Type') || '')) fail(422, 'That link isn’t a picture.');
  if (Number(res.headers.get('Content-Length')) > MAX_IMAGE) fail(422, 'That picture is too large.');
  return res;
}

// images: data URLs. Counts as one import.
export async function draftFromPhotos(env, images) {
  if (!images.length || images.length > MAX_PHOTOS || images.some((i) => typeof i !== 'string' || i.length > MAX_PHOTO_CHARS)) {
    fail(400, `Pick 1 to ${MAX_PHOTOS} photos of the recipe.`);
  }
  if (images.reduce((n, i) => n + i.length, 0) > MAX_ALL_PHOTOS) fail(400, 'Those pictures are too large to read together. Try fewer at a time.');
  if (!env.ANTHROPIC_API_KEY) fail(422, 'Reading photos isn’t set up on the server yet. Type the recipe in, or paste its text.');
  await countImport(env);
  const ai = await readRecipePhotos(env, images);
  if (!ai) fail(502, 'Couldn’t read that photo just now. Try again, or type the recipe in.');
  const draft = { title: ai.title, imageUrl: '', sourceUrl: '', servings: ai.servings || null, minutes: ai.minutes || null, ingredients: ai.ingredients, steps: ai.steps };
  return {
    ok: true, draft, text: '',
    notice: draft.ingredients.length ? 'Read from your photo. Check every amount, then save.' : 'No recipe found in that photo. Try a clearer picture, or type it in.',
  };
}

// ---------- Fetching ----------

const isTikTok = (host) => /(^|\.)tiktok\.com$/i.test(host);

function safeUrl(raw) {
  let url;
  try { url = new URL(norm(raw)); } catch { fail(400, 'That doesn’t look like a link. Copy the whole address and try again.'); }
  // Public websites only: no bare IP addresses, ports or local names.
  if (!/^https?:$/.test(url.protocol) || url.port || !/\.[a-z]{2,}$/i.test(url.hostname) || /\.(local|internal)$/i.test(url.hostname)) {
    fail(400, 'That link can’t be imported.');
  }
  return url;
}

async function get(url, accept = 'text/html,application/xhtml+xml') {
  let res;
  try {
    res = await fetch(url.href, { headers: { ...HEADERS, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
  } catch { fail(502, `${url.hostname} didn’t answer. Try again, or paste the recipe text instead.`); }
  if ([401, 402, 403, 429, 451].includes(res.status)) {
    fail(422, `${url.hostname} doesn’t let apps read its pages. Copy the recipe text from the page and paste it instead.`);
  }
  if (!res.ok) fail(422, `That page didn’t load (error ${res.status}). Check the link, or paste the recipe text instead.`);
  return res;
}

// ---------- Recipe websites ----------

async function fromPage(env, url) {
  const html = (await (await get(url)).text()).slice(0, MAX_PAGE);
  const found = fromJsonLd(html);
  const base = {
    title: found?.title || meta(html, 'og:title') || '',
    imageUrl: absolute(found?.imageUrl || meta(html, 'og:image'), url),
    sourceUrl: url.href,
  };
  if (found?.ingredients.length) return { ok: true, draft: { ...found, ...base }, text: '', notice: '' };
  return fromText(env, pageText(html), base, true);
}

const isRecipe = (n) => [n?.['@type']].flat().some((t) => /(^|\/)Recipe$/i.test(String(t)));

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (Array.isArray(node)) { for (const n of node) { const hit = findRecipe(n, depth + 1); if (hit) return hit; } return null; }
  if (isRecipe(node)) return node;
  return findRecipe(node['@graph'], depth + 1) || findRecipe(node.mainEntity, depth + 1) || findRecipe(node.mainEntityOfPage, depth + 1);
}

export function fromJsonLd(html) {
  for (const [, raw] of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    const src = raw.replace(/^\s*(?:<!--|\/\*\s*<!\[CDATA\[\s*\*\/|<!\[CDATA\[)/, '').replace(/(?:-->|\/\*\s*\]\]>\s*\*\/|\]\]>)\s*$/, '');
    try { data = JSON.parse(src); } catch {
      // Common slip: raw line breaks and tabs inside strings.
      try { data = JSON.parse(src.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; }
    }
    const r = findRecipe(data);
    if (!r) continue;
    return {
      title: tidy(r.name),
      imageUrl: imageOf(r.image),
      servings: servingsOf(r.recipeYield),
      minutes: minutesOf(r.totalTime) || (minutesOf(r.prepTime) || 0) + (minutesOf(r.cookTime) || 0) || null,
      ingredients: [r.recipeIngredient || r.ingredients || []].flat().map(tidy).filter(Boolean),
      steps: splitOnly(stepsOf(r.recipeInstructions), r.recipeInstructions, html),
    };
  }
  return null;
}

const imageOf = (i) => (Array.isArray(i) ? imageOf(i[0]) : typeof i === 'string' ? i : i?.url ? imageOf(i.url) : i?.contentUrl || '');
function servingsOf(y) {
  for (const v of [y].flat()) { const n = Number(String(v ?? '').match(/\d+/)?.[0]); if (n >= 1 && n <= 100) return n; }
  return null;
}
function minutesOf(iso) {
  const t = String(iso || '').match(/^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?)?/i);
  return t ? Math.round((t[1] || 0) * 1440 + (t[2] || 0) * 60 + Number(t[3] || 0)) || null : null;
}
function stepsOf(v) {
  if (!v) return [];
  if (typeof v === 'string') {
    return v.replace(/<\/(?:p|li|div)>|<br\s*\/?>/gi, '\n').split(/\n+/).map(tidy).filter(Boolean);
  }
  if (Array.isArray(v)) return v.flatMap(stepsOf);
  if (v.itemListElement) return [v.name && `${tidy(v.name).replace(/:$/, '')}:`, ...stepsOf(v.itemListElement)].filter(Boolean);
  return [tidy(v.text || v.name)].filter(Boolean);
}

// Some sites (HelloFresh) put a whole recipe in one step with bullets inside it. Only when a recipe has exactly
// one step, split it where the site itself put a break. Never guesses at sentences; two or more steps are left alone.
function splitOnly(steps, instructions, html) {
  if (steps.length !== 1) return steps;
  const inside = breaksIn(rawText(instructions));
  if (inside.length > 1) return inside;
  const listed = bulletsFor(steps[0], html);
  return listed.length > 1 ? listed : steps;
}
const rawText = (v) => (Array.isArray(v) ? v.map(rawText).join('\n') : typeof v === 'string' ? v : v?.itemListElement ? rawText(v.itemListElement) : String(v?.text || v?.name || ''));
const letters = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Breaks inside the step's own text: paragraphs, list items, bullets, or a new line that starts a new sentence.
function breaksIn(raw) {
  return decode(decode(raw))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>|<\/(?:p|li|div)>|[•●▪◦‣]/gi, '\u0001')
    .replace(/([.!?][)"”’']*)[^\S\n]*\n\s*(?=\p{Lu}|[-–*]\s|\d{1,2}[.)]\s)/gu, '$1\u0001')
    .split('\u0001').map((t) => tidy(t).replace(/^(?:[-–*]|\d{1,2}[.)])\s+/, '')).filter(letters);
}

// The step's text has no breaks, but the page may show it as a list: use those items if together they say exactly the same.
function bulletsFor(step, html) {
  const want = letters(step);
  const items = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => tidy(m[1])).map((text) => ({ text, key: letters(text) })).filter((i) => i.key);
  for (let i = 0; i < items.length; i++) {
    let said = '';
    for (let j = i; j < items.length && want.startsWith(said + items[j].key); j++) {
      said += items[j].key;
      if (said === want) return items.slice(i, j + 1).map((x) => x.text);
    }
  }
  return [];
}

// ---------- TikTok ----------

async function fromTikTok(env, url) {
  let link = url;
  if (!/\/(?:video|photo)\//.test(url.pathname)) { // short share link (vm.tiktok.com/..., tiktok.com/t/...)
    const res = await get(url);
    link = isTikTok(new URL(res.url || url.href).hostname) ? new URL(res.url || url.href) : url;
  }
  link = new URL(link.origin + link.pathname); // drop tracking codes
  const info = await (await get(new URL(`https://www.tiktok.com/oembed?url=${encodeURIComponent(link.href)}`), 'application/json')).json().catch(() => ({}));
  const caption = String(info.title || '');
  const out = await fromText(env, caption, { imageUrl: info.thumbnail_url || '', sourceUrl: link.href });
  if (!out.draft.title) out.draft.title = firstLine(caption) || (info.author_name ? `TikTok from ${info.author_name}` : '');
  out.notice = out.draft.ingredients.length
    ? 'Read from the caption. Check the amounts against the video.'
    : 'The recipe isn’t in this video’s caption. The link and photo are ready: add the ingredients as you watch, or paste them.';
  return out;
}

const firstLine = (s) => norm(String(s).replace(/#[\p{L}\d_]+/gu, '').split(/\n|[.!?](?:\s|$)/)[0]).slice(0, 80);

// ---------- Plain text ----------

async function fromText(env, text, base, isPage = false) {
  const ai = text.trim() ? await readRecipe(env, text) : null;
  const draft = {
    title: base.title || ai?.title || '', imageUrl: base.imageUrl || '', sourceUrl: base.sourceUrl || '',
    servings: ai?.servings || null, minutes: ai?.minutes || null, ingredients: ai?.ingredients || [], steps: ai?.steps || [],
  };
  const empty = !draft.ingredients.length;
  return {
    ok: true, draft,
    text: empty && !isPage ? text : '', // the phone has a simple splitter for captions and pasted text
    notice: empty && isPage ? 'No recipe found on that page. Copy the ingredients and steps from it and paste them instead.' : '',
  };
}

// ---------- HTML helpers ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', frac13: '⅓', frac23: '⅔', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', eacute: 'é', egrave: 'è', ntilde: 'ñ' };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => {
  if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? m;
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
// Some sites encode twice ("&amp;#8217;"), so decode twice.
export const tidy = (s) => norm(decode(decode(String(s ?? ''))).replace(/<[^>]*>/g, ' ')).replace(/\s+([,.;)])/g, '$1');

function meta(html, prop) {
  for (const [tag] of html.slice(0, 300_000).matchAll(/<meta\b[^>]*>/gi)) {
    if (new RegExp(`(?:property|name)\\s*=\\s*["']${prop}["']`, 'i').test(tag)) {
      const c = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      if (c) return tidy(c[1] ?? c[2]);
    }
  }
  return '';
}
function absolute(src, base) { try { return src ? new URL(src, base).href : ''; } catch { return ''; } }
function pageText(html) {
  return decode(html.replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|\/p|\/li|\/div|\/h\d|\/tr)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' '))
    .replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 60_000);
}
