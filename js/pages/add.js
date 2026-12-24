// APP FILE: import a recipe from a link or pasted text, then check it over and save. Also edits one.
import { $, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { importRecipe, importPhotos, saveRecipe, deleteRecipe, recipeById, setDraft, view, shrinkPhoto, findLink } from '../state.js';
import { norm } from '../format.js';
import { run } from '../ui.js';
import { choices, spell, MAX_TAGS } from '../tags.js';
import { lineEditor, showLines } from '../lines.js';
import { drawDish } from '../dish.js';
import { go } from '../nav.js';
import { showPinField } from './settings.js';

let from = 'recipes'; // the tab to go back to
let tags = []; // picked in the form
let offered = []; // typed in the form, so they stay on offer when untapped
let image; // undefined = leave as it is, '' = none, data URL = new photo
let take = 0; // how many times Generate photo has been tapped, so each tap gives a new picture

function msg(name, text, kind = '') {
  $(name).textContent = text;
  $(name).className = `form-msg${kind ? ` is-${kind}` : ''}`;
}
const linesOf = (name) => $(name).value.split(/\n/).map(norm).filter(Boolean);

// ---------- Unsaved changes ----------
// before: the form as it was last saved. For a new recipe that's an empty form, so an import counts as unsaved.

let before = null;
const EMPTY = { fields: JSON.stringify(['', '', '', '', '', '', [], [], []]), image: '' };
const nowIn = () => ({
  fields: JSON.stringify([...['title', 'source-url', 'servings', 'minutes', 'note', 'tag-new'].map((n) => norm($(n).value)), linesOf('ingredients'), linesOf('steps'), tags]),
  image,
});

function showChanged() {
  if (!before) return;
  const now = nowIn();
  const changed = now.fields !== before.fields || now.image !== before.image;
  $('form-bar').classList.toggle('is-changed', changed);
  $('submit').textContent = !changed ? 'Save' : get().draft?.id ? 'Save changes' : 'Save recipe';
}

// drawn = made by Generate photo just now. A real photo has to be removed before one can be generated over it.
function showPhoto(src, drawn = false) {
  $('photo-shot').hidden = !src;
  $('photo-label').textContent = src && !drawn ? 'Change photo' : 'Add a photo';
  $('photo-draw').hidden = Boolean(src) && !drawn;
  $('photo-draw').textContent = drawn ? 'Try another' : 'Generate photo';
  if (src) $('photo-preview').src = src; else $('photo-preview').removeAttribute('src');
  showChanged();
}

// A drawn placeholder, made on this phone from what's in the form so far (js/dish.js).
function onDraw() {
  const dish = { title: norm($('title').value), ingredients: linesOf('ingredients') };
  if (!dish.title) { toast('Give the recipe a name first.'); $('title').focus(); return; }
  image = drawDish(dish, take);
  take += 1;
  showPhoto(image, true);
}

// ---------- Tags ----------

function renderTags() {
  clear($('tag-list')).append(...choices(get().recipes, offered).map((t) => h('button', {
    type: 'button', class: 'tag', 'data-el': `tag-${t}`, 'aria-pressed': String(tags.includes(t)),
    onclick: () => { toggleTag(t); $(`tag-${t}`)?.focus({ preventScroll: true }); },
  }, t)));
}
function toggleTag(t) {
  if (tags.includes(t)) tags = tags.filter((x) => x !== t);
  else if (tags.length >= MAX_TAGS) { toast(`A recipe can have up to ${MAX_TAGS} tags.`); return; }
  else tags = [...tags, t];
  renderTags();
}
function addTag() {
  const t = spell($('tag-new').value, choices(get().recipes, offered));
  $('tag-new').value = '';
  if (!t) return;
  offered = [...offered, t];
  if (tags.includes(t)) renderTags(); else toggleTag(t);
}

// Nothing chosen yet: just the ways to add one. The blank form waits until it's wanted.
const atStart = (on) => { document.body.classList.toggle('add-start', on); if (!on) showLines(); };
const showGo = () => { const full = Boolean($('import-text').value.trim()); $('import-go').hidden = !full; $('import-paste').hidden = full; };

function fill(draft) {
  const d = draft || {};
  atStart(!draft);
  document.body.classList.remove('add-box');
  $('form-title').textContent = d.id ? 'Edit recipe' : 'Add a recipe';
  $('import-card').hidden = Boolean(d.id);
  $('delete').hidden = !d.id;
  $('title').value = d.title || '';
  $('source-url').value = d.sourceUrl || '';
  $('link-hint').hidden = Boolean(d.sourceUrl);
  $('servings').value = d.servings || '';
  $('minutes').value = d.minutes || '';
  $('ingredients').value = (d.ingredients || []).join('\n');
  $('steps').value = (d.steps || []).join('\n');
  showLines();
  $('note').value = d.note || '';
  offered = [];
  tags = (d.tags || []).map((t) => spell(t, choices(get().recipes)));
  $('tag-new').value = '';
  renderTags();
  image = d.id ? undefined : d.image || '';
  take = 0;
  showPhoto(d.id && d.image ? d.photoSrc || d.image : d.image);
  msg('form-msg', '');
  msg('import-msg', ''); // an import puts its own message back after this
  before = d.id ? nowIn() : EMPTY;
  showChanged();
}

async function onImport(text) {
  const btn = $('import-go');
  btn.disabled = true;
  msg('import-msg', 'Getting the recipe…');
  try {
    const { draft, notice } = await importRecipe(text);
    setDraft(draft);
    $('import-text').value = ''; showGo();
    msg('import-msg', notice || 'Got it. Check it over, then save.', notice ? '' : 'ok');
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch (err) {
    msg('import-msg', err.message, 'error');
    if (err.needsPin || err.status === 401) showPinField();
  } finally { btn.disabled = false; }
}

// Photos or screenshots of a written-down recipe (up to 8).
async function onPhotos(files) {
  msg('import-msg', files.length > 1 ? `Reading your ${files.length} photos…` : 'Reading your photo…');
  try {
    const { draft, notice } = await importPhotos(files);
    setDraft(draft);
    msg('import-msg', notice || 'Got it. Check it over, then save.', notice ? '' : 'ok');
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch (err) {
    msg('import-msg', err.message, 'error');
    if (err.needsPin || err.status === 401) showPinField();
  }
}

// One tap: read the copied link and import it. iPhone shows its own small "Paste" bubble first.
async function onPaste() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { /* not allowed: use the box */ }
  if (!text.trim()) { document.body.classList.add('add-box'); msg('import-msg', 'Press and hold in the box above, then choose Paste.'); $('import-text').focus(); return; }
  $('import-text').value = text; showGo(); document.body.classList.add('add-box');
  onImport(text);
}

async function onSubmit(e) {
  e.preventDefault();
  addTag(); // one typed but not added yet
  const entry = {
    title: norm($('title').value), sourceUrl: norm($('source-url').value), note: norm($('note').value),
    servings: Number($('servings').value) || null, minutes: Number($('minutes').value) || null,
    ingredients: linesOf('ingredients'), steps: linesOf('steps'), tags, ...(image === undefined ? {} : { image }),
  };
  if (!entry.title) { msg('form-msg', 'Give the recipe a name first.', 'error'); $('title').focus(); return; }
  const btn = $('submit');
  btn.disabled = true;
  msg('form-msg', 'Saving…');
  try {
    const id = await saveRecipe(entry, get().draft?.id);
    toast('Recipe saved');
    msg('import-msg', '');
    view(id);
    go('recipe');
  } catch (err) {
    msg('form-msg', err.message, 'error');
    if (err.needsPin || err.status === 401) showPinField();
  } finally { btn.disabled = false; }
}

export function initAdd(photoUrl) {
  lineEditor('ingredients', { one: 'Ingredient', hints: ['1 lb ground beef'] });
  lineEditor('steps', { one: 'Step', hints: ['Brown the beef'], numbered: true });
  $('recipe-form').addEventListener('submit', onSubmit);
  $('import-form').addEventListener('submit', (e) => { e.preventDefault(); onImport($('import-text').value); });
  $('import-paste').addEventListener('click', onPaste);
  $('import-text').addEventListener('input', showGo);
  $('type-in').addEventListener('click', () => { msg('import-msg', ''); atStart(false); $('title').focus(); });
  $('import-photos').addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) onPhotos(files);
  });
  $('add-back').addEventListener('click', () => { const id = get().draft?.id; setDraft(null); msg('import-msg', ''); go(id ? 'recipe' : from); });
  $('add-open').addEventListener('click', () => { from = get().route; setDraft(null); go('add'); });
  $('tag-add').addEventListener('click', () => { addTag(); $('tag-new').focus(); });
  $('tag-new').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }); // Enter adds the tag, not the recipe
  $('photo-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { image = await shrinkPhoto(file); showPhoto(image); } catch (err) { msg('form-msg', err.message, 'error'); }
  });
  $('photo-draw').addEventListener('click', onDraw);
  $('photo-remove').addEventListener('click', () => { image = ''; showPhoto(''); });
  // Typing, taps on tags and ✕, and Backspace in an empty box all change the form.
  for (const type of ['input', 'click', 'keyup']) $('recipe-form').addEventListener(type, showChanged);
  $('delete').addEventListener('click', () => {
    const r = recipeById(get().draft?.id);
    if (!r) return;
    $('delete-ask-title').textContent = `Delete “${r.title}”?`;
    $('delete-ask').showModal();
  });
  $('delete-no').addEventListener('click', () => $('delete-ask').close());
  $('delete-ask').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // a tap outside the box
  $('delete-yes').addEventListener('click', async () => {
    $('delete-ask').close();
    const id = get().draft?.id;
    if (id && await run($('delete'), () => deleteRecipe(id), 'Recipe deleted')) go('recipes');
  });
  subscribe((s, patch) => { if ('draft' in patch) fill(s.draft && { ...s.draft, photoSrc: photoUrl(s.draft) }); });
  // The page is still hidden when the route changes; wait until it's on screen.
  subscribe((s, patch) => { if (patch.route === 'add') requestAnimationFrame(showLines); });
  fill(null);

  // Android: sharing a page or TikTok to the installed app opens it with ?text= or ?url=.
  const shared = new URLSearchParams(location.search);
  const link = findLink(`${shared.get('url') || ''} ${shared.get('text') || ''}`);
  if (link) {
    history.replaceState(null, '', `${location.pathname}#add`);
    $('import-text').value = link;
    setTimeout(() => onImport(link), 0);
  }
}
