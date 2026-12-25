// APP FILE: recipes, this week's meals, swipes, and grocery ticks.
// The only place app data changes. Pages read with get() and react with subscribe() from store.js.
//
// recipes: { id, title, sourceUrl, servings, minutes, ingredients[], steps[], note, tags[], needsCheck, noSwipe, image, addedBy, date,
//            from, sharedWith (see js/sends-state.js),
//            ratings: [{ who, name, stars, cleanup }], carry, seen, lastWeek (see js/match.js) }
// plan:    { id, recipeId, day, servings, via }   checks: [key]   extras: { id, title }
// edits:   { key: amount, or null = left off } changes made by hand to the grocery list (see Groceries below)
// places and tonight (ordering out) are loaded here too; what changes them is in js/tonight-state.js.
// cooking (the step, ticks and timers on this phone) is in js/cook-state.js.
// sent (recipes other groups have shared) is loaded here; what changes it is in js/sends-state.js.
import { call, hasApi, fetchSnapshot } from './api.js';
import { get, set, read, store, readJson, storeJson, requirePin, setPin } from './store.js';
import { API_BASE } from './config.js';
import { keyOf, localDate, norm } from './format.js';
import { buildList, splitText } from './grocery.js';
import { viewTonight } from './tonight.js';
import { settle, viewFor, rollover, SUPER_PER_WEEK, DEFAULT_LIMIT, dealDeck } from './match.js';

const CACHE = 'cache';     // last data from the API, so the app opens offline
const PREVIEW = 'preview'; // preview mode only (no API_BASE): everything saved on this phone
const PENDING = 'pending'; // grocery ticks made without signal, sent when it returns

// The PIN "demo" opens a sample kitchen that lives on this phone only. Nothing is read from or sent to the server.
export const isDemo = () => hasApi() && get().pin.toLowerCase() === 'demo';
const live = () => hasApi() && !isDemo();
export const isLive = live;

// A tapped notification opens one recipe with ?view=12 (worker/src/share.js).
const linked = Number(new URLSearchParams(location.search).get('view')) || null;
if (linked) { store('viewing', String(linked)); history.replaceState(null, '', location.pathname + location.hash); }

set({
  group: null, // { id, name, owner, canEdit }: whose kitchen is open. canEdit = the server can rename and delete groups
  locked: false, // no PIN yet, or a wrong one: there is nothing to show
  recipes: [], plan: [], checks: [], extras: [], updated: null, loading: true, error: null,
  edits: null, // null = the server can't save them yet, so Edit stays hidden
  viewing: Number(read('viewing')) || null, // recipe open on the recipe page
  swipe: { limit: DEFAULT_LIMIT, week: 1, round: { status: 'none' }, deck: [], more: 0, mine: {}, unseen: [], backups: [], together: [], allDone: false }, // see js/match.js, viewFor
  places: [], tonight: null,                // see js/tonight-state.js
  sent: null,                               // see js/sends-state.js; null = the server can't share yet
  draft: null,                              // what the Add form starts from: a recipe being edited or an import
});

// ---------- Load ----------

let pending = readJson(PENDING) || {}; // { key: true|false }
let writes = 0;                        // a refresh that started before a save must not undo it on screen

const withPending = (checks) => {
  const s = new Set(checks);
  for (const [key, on] of Object.entries(pending)) { if (on) s.add(key); else s.delete(key); }
  return [...s];
};

// Preview mode: a pretend partner (data.json, "partner") votes the moment you do, so matches can be tried on one phone.
let partner = {};
let preview = { votes: [], limit: DEFAULT_LIMIT, week: 1, round: null, places: [], night: null, nightVotes: [], sent: [] };
let partnerPlaces = {}; // the places the pretend partner likes
export const previewLikes = () => partnerPlaces;

let pendingVotes = {}; // swipes on their way to the server, so a reply to an earlier one doesn't undo them
export const pendingPlaces = {}; // the same, for places
const pendingEdits = {}; // the same, for grocery list edits: { key: { key, amount } or { key, clear } }

const withEdits = (edits, changes) => {
  const next = { ...edits };
  for (const c of changes) { if (c.clear) delete next[c.key]; else next[c.key] = c.amount; }
  return next;
};

function apply(snap) {
  const data = {
    recipes: snap?.recipes || [], plan: snap?.plan || [], checks: snap?.checks || [], extras: snap?.extras || [], updated: snap?.updated || null,
    swipe: snap?.swipe || previewSwipe(snap), group: live() ? snap?.group || null : { id: 1, name: isDemo() ? 'the demo kitchen' : pretend[0].name, owner: !isDemo(), canEdit: !isDemo() },
  };
  // A server that hasn't been updated yet sends no places: tonight stays null and the feature stays hidden.
  data.places = (live() ? snap?.places : preview.places) || [];
  data.tonight = live() ? snap?.tonight || null : viewTonight({ night: preview.night, votes: preview.nightVotes, places: preview.places, me: 'me' });
  data.sent = live() ? snap?.sent || null : preview.sent;
  data.edits = snap?.edits || (live() ? null : {});
  if (live()) storeJson(CACHE, data);
  if (data.tonight) data.tonight = { ...data.tonight, mine: { ...data.tonight.mine, ...pendingPlaces } };
  if (data.edits) data.edits = withEdits(data.edits, Object.values(pendingEdits));
  set({ ...data, checks: withPending(data.checks), swipe: { ...data.swipe, mine: { ...data.swipe.mine, ...pendingVotes } }, loading: false, locked: false, error: null });
}

// A different PIN can mean a different group: drop everything this phone remembers of the old one.
let refused = null; // the last PIN the server turned down; don't keep asking with it
function checkKitchen() {
  const { pin } = get();
  if (read('cachePin') === pin) return;
  if (isDemo()) {
    storeJson(PREVIEW, null); // every visit starts fresh
    store('realPin', read('cachePin')); // for Leave demo
  }
  if (read('cachePin') != null) {
    storeJson(CACHE, null); storeJson(PENDING, null); store('viewing', null); storeJson('cooking', null);
    pending = {}; pendingVotes = {};
    for (const id of Object.keys(pendingPlaces)) delete pendingPlaces[id];
    for (const key of Object.keys(pendingEdits)) delete pendingEdits[key];
    set({ group: null, recipes: [], plan: [], checks: [], extras: [], edits: null, places: [], tonight: null, sent: null, viewing: null, cooking: null, draft: null, loading: true });
  }
  store('cachePin', pin || null);
}

export function leaveDemo() {
  setPin(read('realPin') || '');
  return load();
}

export async function load() {
  if (hasApi()) {
    if (get().settingsOpen) return; // the PIN may be half typed
    checkKitchen();
    const { pin } = get();
    if (!pin || pin === refused) { set({ loading: false, locked: true, error: pin ? get().error : null }); return; }
  }
  if (!get().recipes.length) {
    const cached = live() ? readJson(CACHE) : null;
    // A recipe opened from a notification may be too new to be in there: wait for the server instead of showing "gone".
    // The same goes for a recipe another group just shared (#sent).
    if (cached && location.hash !== '#sent' && (!linked || cached.recipes.some((r) => r.id === linked))) apply(cached);
  }
  const started = writes;
  try {
    if (live()) {
      await flush();
      const { pin, name, push } = get();
      const snap = await call('POST', '/api/kitchen', { pin, addedBy: name, endpoint: push.endpoint });
      if (started === writes && pin === get().pin) apply(snap);
    } else {
      const sample = await fetchSnapshot();
      const saved = readJson(PREVIEW);
      partner = sample.partner || {};
      partnerPlaces = sample.partnerPlaces || {};
      const from = saved || sample;
      preview = { votes: from.votes || [], limit: from.limit || sample.limit || DEFAULT_LIMIT, week: from.week || 1, round: from.round || null, places: from.places || sample.places || [], night: from.night || null, nightVotes: from.nightVotes || [], sent: from.sent || sample.sent || [] };
      apply(saved || sample);
    }
  } catch (e) {
    if (e.status === 401) {
      refused = get().pin;
      storeJson(CACHE, null);
      set({ group: null, recipes: [], plan: [], checks: [], extras: [], edits: null, places: [], tonight: null, sent: null, locked: true });
    }
    else if (live() && !get().recipes.length && readJson(CACHE)) apply(readJson(CACHE)); // no signal
    set({ loading: false, error: e.message });
  }
}

// Every write goes through here. change(data) is what it does in preview mode.
export async function write(method, path, body, change, before) {
  writes += 1;
  if (!live()) {
    const { recipes, plan, checks, extras, edits } = get();
    const now = { recipes, plan, checks, extras, edits: edits || {}, ...preview };
    const next = { ...now, updated: new Date().toISOString(), ...change(now) };
    preview = { votes: next.votes, limit: next.limit, week: next.week, round: next.round, places: next.places, night: next.night, nightVotes: next.nightVotes, sent: next.sent };
    storeJson(PREVIEW, next);
    apply(next);
    return next;
  }
  const { name, push, pin } = get();
  const res = await call(method, path, { ...body, pin: requirePin(), addedBy: name, endpoint: push.endpoint });
  writes += 1;
  if (pin !== get().pin) return res; // switched kitchens while saving: this reply is for the old one
  before?.(res); // last thing before the reply goes on screen
  apply(res);
  return res;
}

// ---------- Groups ----------
// Group 1 only, except renaming: every group can change its own name. In preview mode the list is pretend and lasts until the page is closed.

let pretend = [{ id: 1, name: 'Home', recipes: 6 }];
const groupCall = (path, body, stub, method = 'POST') => (live() ? call(method, path, { ...body, pin: requirePin() }) : Promise.resolve(stub()));
const pretendPin = () => `basil-lemon-toast-${1000 + Math.floor(Math.random() * 9000)}`;
export const listGroups = () => groupCall('/api/groups/list', {}, () => ({ groups: pretend }));
export const createGroup = (name) => groupCall('/api/groups', { name }, () => {
  pretend = [...pretend, { id: Math.max(...pretend.map((g) => g.id)) + 1, name, recipes: 0 }];
  return { groups: pretend, code: pretendPin() };
});
export const newGroupPin = (id) => groupCall(`/api/groups/${id}/code`, {}, () => ({ groups: pretend, code: pretendPin() }));

export const deleteGroup = (id) => groupCall(`/api/groups/${id}`, {}, () => {
  pretend = pretend.filter((g) => g.id !== id);
  return { groups: pretend };
}, 'DELETE');
export async function renameGroup(name) {
  const { group: { id }, pin } = get();
  const { group } = await groupCall(`/api/groups/${id}/name`, { name }, () => {
    pretend = pretend.map((g) => (g.id === id ? { ...g, name } : g));
    return { group: { ...get().group, name } };
  });
  if (pin !== get().pin) return; // switched kitchens while saving
  if (live()) { const cached = readJson(CACHE); if (cached) storeJson(CACHE, { ...cached, group }); }
  set({ group });
}

// ---------- Recipes ----------

export const recipeById = (id) => get().recipes.find((r) => r.id === id) || null;
export const findByTitle = (title, exceptId) => get().recipes.find((r) => keyOf(r.title) === keyOf(title) && r.id !== exceptId) || null;
export const photoUrl = (r) => (r.image?.startsWith('/api/') ? API_BASE.replace(/\/+$/, '') + r.image : r.image || '');

export function view(id) { store('viewing', String(id)); set({ viewing: id }); }
export function startEdit(id) { const r = recipeById(id); if (r) set({ draft: { ...r } }); }
export function setDraft(draft) { set({ draft }); }

// entry: the form's fields. entry.image is undefined (keep), '' (remove) or a JPEG data URL. Returns the id.
export async function saveRecipe(entry, id) {
  const clash = findByTitle(entry.title, id);
  if (clash) throw new Error(`“${clash.title}” is already in the recipe box.`);
  const newId = id || Date.now();
  const res = await write(id ? 'PUT' : 'POST', id ? `/api/recipes/${id}` : '/api/recipes', entry, ({ recipes }) => {
    const old = recipes.find((r) => r.id === id);
    const r = { ...old, ...entry, id: newId, needsCheck: false, image: entry.image ?? old?.image ?? '', sharedWith: old?.sharedWith?.map((g) => ({ ...g, changed: g.has })), date: old?.date || localDate(), addedBy: old?.addedBy ?? get().name };
    return { recipes: old ? recipes.map((x) => (x.id === id ? r : x)) : [...recipes, r] };
  });
  set({ draft: null });
  return res.savedId || newId;
}

// A recipe shared from a phone has been looked over and is fine as it is.
export const markChecked = (id) => write('POST', `/api/recipes/${id}/checked`, {}, ({ recipes }) => ({ recipes: recipes.map((r) => (r.id === id ? { ...r, needsCheck: false } : r)) }));

// Leave a recipe out of the swipe deck, or put it back. A server that can't save this yet doesn't send noSwipe.
export const canExclude = (r) => !live() || r.noSwipe !== undefined;
export const setExcluded = (id, exclude) => write('POST', `/api/recipes/${id}/deck`, { exclude }, ({ recipes }) => ({ recipes: recipes.map((r) => (r.id === id ? { ...r, noSwipe: exclude } : r)) }));

export const deleteRecipe = (id) => write('DELETE', `/api/recipes/${id}`, {}, ({ recipes, plan }) => ({
  recipes: recipes.filter((r) => r.id !== id), plan: plan.filter((p) => p.recipeId !== id),
})).then(() => set({ draft: null }));

// ---------- Import ----------

export const findLink = (text) => String(text || '').match(/https?:\/\/[^\s<>"']+/i)?.[0] || '';

// Posts that can't be read from their link: TikTok stopped sending captions in October 2026, and Instagram never has.
function screenshotOnly(link) {
  let host = '';
  try { host = new URL(link).hostname; } catch { /* not a full address: the server says so */ }
  if (/(^|\.)tiktok\.com$/i.test(host)) return 'TikTok';
  return /(^|\.)(instagram\.com|instagr\.am)$/i.test(host) ? 'Instagram' : '';
}

// input: a link, or a recipe's text. Returns { draft, notice }; the caller shows it in the form.
export async function importRecipe(input) {
  const raw = String(input || '').trim();
  const link = findLink(raw);
  const isLink = link && raw.length - link.length < 120; // a share message around a link is still a link
  if (!raw) throw new Error('Paste a link or a recipe first.');
  const app = isLink && screenshotOnly(link);
  if (app) throw new Error(`${app} doesn’t let apps read its recipes. Screenshot the ingredients and steps, then tap Scan a photo.`);
  if (!live()) {
    if (isLink) throw new Error(isDemo() ? 'Links are off in the demo. Paste a recipe’s text to see how importing works.' : 'Links work once the server is set up. For now, paste the recipe’s text.');
    return { draft: fromText(raw, {}), notice: '' };
  }
  const { draft, text, notice } = await call('POST', '/api/import', { pin: requirePin(), ...(isLink ? { url: link } : { text: raw }) });
  const filled = text ? fromText(text, draft) : draft;
  if (draft.imageUrl) filled.image = await fetchPhoto(draft.imageUrl).catch(() => '');
  const found = !draft.ingredients.length && filled.ingredients.length;
  return { draft: filled, notice: found && isLink ? 'Read from the caption. Check the amounts against the video.' : notice };
}

// files: 1 to 8 photos or screenshots of a recipe (handwritten or printed). Returns { draft, notice }.
const MAX_PHOTOS = 8; // same number as in worker/src/import.js
export async function importPhotos(files) {
  if (!files.length) throw new Error('Pick a photo of the recipe first.');
  if (files.length > MAX_PHOTOS) throw new Error(`That’s ${files.length} photos. Pick up to ${MAX_PHOTOS} at a time.`); // never drop one quietly
  if (!live()) throw new Error(isDemo() ? 'Photos are off in the demo.' : 'Photos work once the server is set up.');
  const images = [];
  for (const f of files) images.push(await shrinkPhoto(f, 1600, 0.85)); // bigger than recipe photos so handwriting stays readable
  const { draft, notice } = await call('POST', '/api/import/photo', { pin: requirePin(), images });
  return { draft, notice };
}

function fromText(text, base) {
  const t = splitText(text);
  if (!t.ingredients.length && !base.sourceUrl) throw new Error('No ingredients found in that text. Put each ingredient on its own line and try again.');
  return { ...base, title: base.title || t.title, ingredients: t.ingredients, steps: t.steps };
}

// ---------- Photos ----------
// Shrunk on the phone (about 100 KB) so they load fast and fit in the database.

export async function shrinkPhoto(blob, max = 900, quality = 0.78) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } catch { throw new Error('That photo couldn’t be opened. Try a different one.'); } finally { URL.revokeObjectURL(url); }
}

async function fetchPhoto(url) {
  const res = await fetch(`${API_BASE.replace(/\/+$/, '')}/api/import/image`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: requirePin(), url }),
  });
  if (!res.ok) throw new Error('No photo');
  return shrinkPhoto(await res.blob());
}

// ---------- This week ----------

export const planned = (recipeId) => get().plan.find((p) => p.recipeId === recipeId) || null;
// Tonight's dinner if there is one, else the next planned day, else the first any-day meal.
export function nextMeal(today = new Date().getDay()) {
  const away = (p) => (p.day == null ? 7 : (p.day - today + 7) % 7);
  const meal = [...get().plan].filter((p) => recipeById(p.recipeId)).sort((a, b) => away(a) - away(b) || a.id - b.id)[0];
  if (!meal) return null;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const when = meal.day == null ? 'On the menu' : away(meal) === 0 ? 'Tonight' : away(meal) === 1 ? 'Tomorrow' : days[meal.day];
  return { recipe: recipeById(meal.recipeId), when };
}
export const factorOf = (meal, recipe) => (meal?.servings && recipe?.servings ? meal.servings / recipe.servings : 1);

export const addToWeek = (recipeId) => write('POST', '/api/plan', { recipeId }, ({ plan }) => ({
  plan: plan.some((p) => p.recipeId === recipeId) ? plan : [...plan, { id: Date.now(), recipeId, day: null, servings: recipeById(recipeId)?.servings || null, via: '' }],
}));
// Returns the title of the backup that moved up into the free spot, if one did.
export async function removeFromWeek(id) {
  const before = new Set(get().plan.map((p) => p.recipeId));
  const gone = get().plan.find((p) => p.id === id)?.recipeId;
  await write('DELETE', `/api/plan/${id}`, {}, (d) => settled({
    ...d, plan: d.plan.filter((p) => p.id !== id), votes: d.votes.map((v) => (v.recipeId === gone ? { ...v, vote: 0 } : v)),
  }));
  return recipeById(get().plan.find((p) => !before.has(p.recipeId))?.recipeId)?.title || '';
}
export function changeMeal(id, patch) {
  const meal = get().plan.find((p) => p.id === id);
  if (!meal) return Promise.resolve();
  const next = { day: meal.day, servings: meal.servings, ...patch };
  set({ plan: get().plan.map((p) => (p.id === id ? { ...p, ...next } : p)) }); // show it straight away
  return write('PUT', `/api/plan/${id}`, next, ({ plan }) => ({ plan }));
}
export async function startNewWeek() {
  await write('POST', '/api/plan/clear', {}, ({ checks, extras, recipes, plan, votes, limit, week }) => ({
    ...newWeek({ recipes, plan, votes, limit, week }), votes: [], round: null, plan: [], checks: [], edits: {}, extras: extras.filter((e) => !checks.includes(`extra:${e.id}`)),
  }));
  pending = {}; storeJson(PENDING, null);
}

function newWeek(d) {
  const next = rollover(d);
  return { week: next.week, recipes: d.recipes.map((r) => ({ ...r, ...next.recipes.find((n) => n.id === r.id) })) };
}

// ---------- Ratings ----------

export const myKey = () => (live() ? keyOf(get().name) : 'me');
export const myRating = (r) => (r.ratings || []).find((x) => x.who === myKey()) || { stars: null, cleanup: null };
// Last week's dinners this person hasn't rated.
export const toRate = () => get().recipes.filter((r) => r.lastWeek && r.lastWeek === get().swipe.week - 1 && !myRating(r).stars);

export function rate(id, patch) {
  const r = recipeById(id);
  if (!r) return Promise.resolve();
  const mine = { stars: myRating(r).stars, cleanup: myRating(r).cleanup, ...patch };
  const withMine = (x) => (x.id !== id ? x : { ...x, ratings: [...(x.ratings || []).filter((y) => y.who !== myKey()), ...(mine.stars || mine.cleanup ? [{ who: myKey(), name: get().name || 'You', ...mine }] : [])] });
  set({ recipes: get().recipes.map(withMine) }); // show it straight away
  return write('POST', `/api/recipes/${id}/rating`, mine, ({ recipes }) => ({ recipes }));
}

// ---------- Swipe ----------

// Cards this person still has to swipe. Both phones get the same deck in the same order.
export function deck() {
  const { plan, swipe } = get();
  return swipe.deck.filter((id) => swipe.mine[id] == null && !plan.some((p) => p.recipeId === id)).map(recipeById).filter(Boolean);
}
export const showMore = () => write('POST', '/api/swipe/more', {}, (d) => ({ round: { ...d.round, deck: [...d.round.deck, ...dealDeck({ ...d, have: d.round.deck })] } }));
export const superLeft = () => SUPER_PER_WEEK - Object.values(get().swipe.mine).filter((v) => v === 2).length;

// Matches this person has been shown (js/pages/matches.js).
export const markSeen = (ids) => write('POST', '/api/swipe/seen', { ids }, (d) => ({ votes: d.votes.map((v) => (v.voter === 'me' && ids.includes(v.recipeId) ? { ...v, seen: 1 } : v)) }));
const bumps = {}; // { recipe that came in: recipe it replaced }, for this phone's own swipes
export const bumpedBy = (id) => bumps[id] || null;

// ---------- Starting the week: one person picks and invites, the other adds theirs ----------

// { status: 'none' | 'invited' | 'open', host, mine, picked }. A server without invites has no round: just swipe.
export const roundOf = () => get().swipe.round || { status: 'open' };

// picks: [{ id, vote }]. Starts an invite, or accepts the one that's waiting.
export const sendPicks = (picks) => write('POST', '/api/round', { picks }, (d) => {
  const at = new Date().toISOString();
  const add = (votes, who, list) => [...votes.filter((v) => v.voter !== who || !list.some((p) => p.id === v.recipeId)), ...list.map((p) => ({ recipeId: p.id, voter: who, vote: p.vote, at }))];
  const votes = add(d.votes, 'me', picks);
  if (d.round?.status === 'invited') return openDeck({ ...d, votes });
  setTimeout(partnerJoins, 2500);
  return { votes, round: { host: 'me', hostName: get().name, picks: picks.map((p) => p.id), status: 'invited', deck: [] } };
});
export const remindRound = () => write('POST', '/api/round/remind', {}, (d) => d);
export const cancelRound = () => write('DELETE', '/api/round', {}, (d) => ({ round: null, votes: d.votes.filter((v) => v.voter !== 'me' || !d.round?.picks.includes(v.recipeId)) }));

const openDeck = (d) => settled({ ...d, round: { ...d.round, status: 'open', deck: dealDeck(d) } });
// Preview mode: the pretend partner accepts with two picks.
function partnerJoins() {
  if (live() || preview.round?.status !== 'invited') return;
  write('', '', {}, (d) => {
    const likes = d.recipes.filter((r) => partner[r.id] && !d.plan.some((p) => p.recipeId === r.id)).slice(0, 2);
    const at = new Date().toISOString();
    return openDeck({ ...d, votes: [...d.votes, ...likes.map((r) => ({ recipeId: r.id, voter: 'partner', vote: 1, at }))] });
  });
}

// ---------- Votes ----------

// vote: 0 no, 1 yes, 2 super like, null undo. Shows at once. A match arrives as swipe.unseen.
let lastVote = Promise.resolve();
export function swipe(recipeId, vote) {
  pendingVotes[recipeId] = vote;
  writes += 1;
  set({ swipe: { ...get().swipe, mine: { ...get().swipe.mine, [recipeId]: vote } } });
  const send = async () => {
    try {
      const done = (res) => {
        if (pendingVotes[recipeId] === vote) delete pendingVotes[recipeId];
        delete bumps[recipeId];
        if (res?.match?.bumped) bumps[recipeId] = res.match.bumped;
      };
      await write('POST', '/api/swipe', { recipeId, vote }, (d) => {
        const at = new Date().toISOString();
        const votes = d.votes.filter((v) => v.recipeId !== recipeId || v.voter !== 'me');
        if (vote != null) {
          votes.push({ recipeId, voter: 'me', vote, at });
          if (!votes.some((v) => v.recipeId === recipeId && v.voter === 'partner')) votes.push({ recipeId, voter: 'partner', vote: partner[recipeId] || 0, at });
        }
        const next = settled({ ...d, votes });
        done({ match: { bumped: next.bumped.find(([into]) => into === recipeId)?.[1] } });
        return next;
      }, done);
    } catch (e) {
      delete pendingVotes[recipeId];
      await load();
      throw e;
    }
  };
  lastVote = lastVote.catch(() => {}).then(send); // one at a time, in order
  return lastVote;
}

export function setLimit(limit) {
  const n = Math.max(1, Math.min(14, limit));
  set({ swipe: { ...get().swipe, limit: n } });
  return write('POST', '/api/swipe/limit', { limit: n }, (d) => settled({ ...d, limit: n }));
}

const previewSwipe = (snap) => viewFor({ recipes: snap?.recipes || [], plan: snap?.plan || [], ...preview, me: 'me' });
function settled(d) {
  const { add, drop, bumped } = settle(d);
  const plan = d.plan.filter((p) => !drop.includes(p.id));
  add.forEach((id, i) => plan.push({ id: Date.now() + i, recipeId: id, day: null, servings: recipeById(id)?.servings || null, via: 'match' }));
  return { ...d, plan, bumped };
}

// ---------- Groceries ----------

// Keys in edits:
//   "butter|2 sticks"  one line of the list: a new amount, or null = left off. The recipes' amount is part of the
//                      key, so if the dinners change what's needed, the line goes back to the full amount.
//   "meal:12:4|butter" null = already have what meal 12, for 4 people, needs. Other dinners' share stays on the list.
const mealKey = (p) => `meal:${p.id}:${p.servings || 0}|`;
const listMeals = () => get().plan.map((p) => {
  const r = recipeById(p.recipeId);
  return r && { id: p.id, plan: p, title: r.title, ingredients: r.ingredients, factor: factorOf(p, r) };
}).filter(Boolean);

// Every line, with .base (the key its edits are saved under), .edited, and .off for lines taken off the list.
export function groceries() {
  const edits = get().edits || {};
  const meals = listMeals().map((m) => {
    const start = mealKey(m.plan);
    return { ...m, skip: new Set(Object.keys(edits).filter((k) => k.startsWith(start)).map((k) => k.slice(start.length))) };
  });
  return buildList(meals).map((i) => {
    const mine = edits[i.key];
    const base = { ...i, base: i.key, needs: i.amount, off: mine === null, edited: Boolean(mine) };
    return mine ? { ...base, amount: mine, key: `${i.id}|${mine}` } : base;
  });
}

// This week's dinners and what each needs: [{ id, title, items: [{ key, name, amount, have }] }]
export function groceryMeals() {
  const edits = get().edits || {};
  return listMeals().map((m) => ({
    id: m.id, title: m.title,
    items: buildList([m]).map((i) => { const key = mealKey(m.plan) + i.id; return { key, name: i.name, amount: i.amount, have: edits[key] === null }; }),
  })).filter((m) => m.items.length);
}

// changes: [{ key, amount }] (amount null = leave it off) or [{ key, clear: true }]. Shows at once.
let lastEdit = Promise.resolve();
export function editGroceries(changes) {
  if (!changes.length) return Promise.resolve();
  if (live()) requirePin();
  for (const c of changes) pendingEdits[c.key] = c;
  writes += 1;
  set({ edits: withEdits(get().edits, changes) });
  const settle = () => { for (const c of changes) if (pendingEdits[c.key] === c) delete pendingEdits[c.key]; };
  const send = async () => {
    try {
      await write('POST', '/api/groceries/edit', { edits: changes }, ({ edits }) => { settle(); return { edits: withEdits(edits, changes) }; }, settle);
    } catch (e) {
      settle();
      await load(); // put back what the server has
      throw e;
    }
  };
  lastEdit = lastEdit.catch(() => {}).then(send); // one at a time, in order
  return lastEdit;
}

// Ticks show at once and are kept if there's no signal in the store; load() sends them later.
export async function tick(key, on) {
  if (!live()) return write('', '', {}, ({ checks }) => ({ checks: on ? [...new Set([...checks, key])] : checks.filter((c) => c !== key) }));
  requirePin();
  pending[key] = on;
  storeJson(PENDING, pending);
  writes += 1;
  set({ checks: withPending(get().checks) });
  return flush();
}

let flushing = null;
function flush() {
  flushing ||= (async () => {
    try {
      for (let keys = Object.keys(pending); keys.length; keys = Object.keys(pending)) {
        const key = keys[0];
        const on = pending[key];
        await call('POST', '/api/groceries/check', { key, on, pin: requirePin() });
        if (pending[key] === on) delete pending[key];
        storeJson(PENDING, pending);
      }
    } catch (e) {
      if (e.status === 401 || e.needsPin) { pending = {}; storeJson(PENDING, null); throw e; }
      if (e.status) throw e; // no status = no signal: keep the ticks for later
    } finally { flushing = null; }
  })();
  return flushing;
}

export const addExtra = (title) => write('POST', '/api/groceries/extras', { title: norm(title) }, ({ extras }) => ({
  extras: [...extras, { id: Date.now(), title: norm(title), addedBy: get().name }],
}));
export const removeExtra = (id) => write('DELETE', `/api/groceries/extras/${id}`, {}, ({ extras, checks }) => ({
  extras: extras.filter((e) => e.id !== id), checks: checks.filter((c) => c !== `extra:${id}`),
}));
