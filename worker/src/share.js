// APP FILE: save a recipe straight from the iPhone share menu, through an Apple Shortcut (setup: SHARE.md).
//
//   POST /api/share   {pin, name, text}     a link, or a recipe's text
//   POST /api/share   {pin, name, photos}   base64 pictures with "|" between them, or a list of them
//
// Nobody sees a form first, so the recipe is saved with needs_check = 1 and the group's phones are told.
// The answer is always one plain sentence with status 200, because the Shortcut shows whatever comes back.
import { fail, readBody, norm } from './lib.js';
import { enter, countImport, notifyGroup } from './groups.js';
import { draftFromText, draftFromUrl, draftFromPhotos, fetchImage, MAX_PHOTOS } from './import.js';
import { add, clean } from './recipes.js';
import { splitText } from '../../js/grocery.js';

const MAX_COVER = 675_000; // bytes. The Worker can't shrink pictures, so a bigger cover photo is left out.

export async function shareRoute(m, path, request, env, ctx) {
  if (m !== 'POST' || path !== '/api/share') return null;
  try {
    return say(await share(request, env, ctx));
  } catch (err) {
    if (!err.status) console.error(err);
    return say(err.status === 401 ? 'That group PIN isn’t right. Check it in the Shortcut.' : err.status ? err.message : 'Something went wrong, so nothing was saved. Try again.');
  }
}

const say = (text) => new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

async function share(request, env, ctx) {
  const body = await readBody(request);
  env = await enter(request, body, env);
  const photos = photosOf(body.photos);
  const draft = photos.length ? await fromPhotos(env, photos) : await fromShared(env, String(body.text || '').trim());

  const r = clean({ ...draft, addedBy: body.name });
  const cover = draft.imageUrl ? await coverPhoto(draft.imageUrl) : undefined;
  const id = await add(env, { ...r, image: cover, needsCheck: true });

  const count = draft.ingredients.length;
  const found = count ? `${count} ${count === 1 ? 'ingredient' : 'ingredients'}` : 'No ingredients found';
  ctx.waitUntil(notifyGroup(env, {
    title: `Saved: ${r.title}`,
    body: count ? `${found}. Tap to check them over.` : `${found}. Tap to add them.`,
    url: `./?view=${id}#recipe`, tag: `recipe-${id}`,
  }));
  return `Saved “${r.title}”. ${count ? `${found} to check` : `${found}, so add them`} in the app.`;
}

// Shortcuts may break base64 into short lines, so spaces and line breaks are dropped.
function photosOf(raw) {
  const all = (Array.isArray(raw) ? raw : String(raw || '').split('|')).map((s) => String(s).replace(/^data:[^,]*,/, '').replace(/\s+/g, '')).filter(Boolean);
  if (all.length > MAX_PHOTOS) fail(400, `That’s ${all.length} pictures. Share up to ${MAX_PHOTOS} at a time.`);
  return all.map((b64) => `data:${typeOf(b64)};base64,${b64}`);
}
function typeOf(b64) {
  if (b64.startsWith('/9j/')) return 'image/jpeg';
  if (b64.startsWith('iVBOR')) return 'image/png';
  if (b64.startsWith('UklGR')) return 'image/webp';
  return fail(400, 'That picture’s type can’t be read. Check the “Convert Image” step in the Shortcut is set to JPEG.');
}

async function fromPhotos(env, photos) {
  const { draft } = await draftFromPhotos(env, photos);
  if (!draft.ingredients.length) fail(422, 'No recipe found in that picture, so nothing was saved. Try one that shows the ingredients.');
  return { ...draft, title: draft.title || 'Recipe from a screenshot' };
}

async function fromShared(env, shared) {
  if (!shared) fail(400, 'Nothing was shared. Share a link, or a picture of a recipe.');
  const link = shared.match(/https?:\/\/[^\s<>"']+/i)?.[0] || '';
  const isLink = link && shared.length - link.length < 120; // a share message around a link is still a link
  if (isLink && isInstagram(link)) fail(422, 'Instagram doesn’t let apps read its posts. Screenshot the caption and share the picture instead.');
  await countImport(env);
  const { draft, text, notice } = isLink ? await draftFromUrl(env, link) : await draftFromText(env, shared);
  const split = text ? splitText(text) : null;
  if (split && !draft.ingredients.length) Object.assign(draft, { ingredients: split.ingredients, steps: split.steps });
  const title = norm(draft.title || split?.title);
  // A TikTok without a recipe is still worth keeping: its link, title and photo are saved to fill in later.
  if (!draft.ingredients.length && !(isLink && title && /tiktok\.com/i.test(draft.sourceUrl))) {
    fail(422, notice ? 'No recipe found on that page. Screenshot the recipe and share the picture instead.' : 'No ingredients found in that, so nothing was saved.');
  }
  return { ...draft, title: title || 'Shared recipe' };
}

function isInstagram(link) { try { return /(^|\.)(instagram\.com|instagr\.am)$/i.test(new URL(link).hostname); } catch { return false; } }

// The page's photo as base64, or undefined when there isn't a usable one. Never stops the recipe being saved.
async function coverPhoto(url) {
  try {
    const res = await fetchImage(url, 'image/jpeg,image/png;q=0.9,image/webp;q=0.8');
    if (!/^image\/(jpeg|png|webp)/i.test(res.headers.get('Content-Type') || '') || Number(res.headers.get('Content-Length')) > MAX_COVER) return undefined;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_COVER) return undefined;
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  } catch { return undefined; }
}
