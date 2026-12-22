// APP FILE: ingredient maths. Pure functions only: no DOM, no state, no network.
//   parseLine('1 1/2 cups milk, warmed') -> { qty: 1.5, unit: 'cup', name: 'milk', ... }
//   scaleLine(line, 2)                   -> '3 cups milk, warmed'
//   buildList(meals)                     -> grocery items with shared ingredients combined
//   splitText(pasted)                    -> { title, ingredients, steps } from plain text

// ---------- Numbers ----------

const VULGAR = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅕': '1/5', '⅙': '1/6' };
const FRACTIONS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];

const plain = (s) => String(s ?? '')
  .replace(/[½⅓⅔¼¾⅛⅜⅝⅞⅕⅙]/g, (c) => ` ${VULGAR[c]}`)
  .replace(/⁄/g, '/').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

const NUM = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.\\d+|\\d+)';
const value = (s) => s.trim().split(/\s+/).reduce((sum, p) => {
  const [a, b] = p.split('/').map(Number);
  return sum + (b ? a / b : a);
}, 0);

// Rounds UP to the next kitchen fraction, so the list never leaves you short.
export function fmtQty(n) {
  const whole = Math.floor(n + 1e-6);
  const rest = n - whole;
  const [f, mark] = FRACTIONS.find(([v]) => v >= rest - 0.02);
  if (f === 1) return String(whole + 1);
  return mark ? `${whole || ''}${mark}` : String(whole);
}

// ---------- Units ----------

// kind: vol (base = teaspoon), wt (base = gram), or pack (counted as-is)
const UNITS = [
  ['tsp', 'vol', 1, 'tsp|tsps|teaspoon|teaspoons'],
  ['tbsp', 'vol', 3, 'tbsp|tbsps|tbs|tbl|tablespoon|tablespoons'],
  ['fl oz', 'vol', 6, 'fl oz|fluid ounce|fluid ounces'],
  ['cup', 'vol', 48, 'c|cup|cups'],
  ['pint', 'vol', 96, 'pt|pint|pints'],
  ['quart', 'vol', 192, 'qt|qts|quart|quarts'],
  ['gallon', 'vol', 768, 'gal|gallon|gallons'],
  ['ml', 'vol', 0.202884, 'ml|mls|milliliter|milliliters|millilitre|millilitres', true],
  ['l', 'vol', 202.884, 'l|liter|liters|litre|litres', true],
  ['g', 'wt', 1, 'g|gr|gram|grams', true],
  ['kg', 'wt', 1000, 'kg|kgs|kilogram|kilograms', true],
  ['oz', 'wt', 28.3495, 'oz|ounce|ounces'],
  ['lb', 'wt', 453.592, 'lb|lbs|pound|pounds'],
  ...['can:cans|tin|tins', 'jar:jars', 'package:packages|pkg|pkgs|packet|packets|pack|packs', 'box:boxes', 'bag:bags',
    'bottle:bottles', 'clove:cloves', 'stick:sticks', 'slice:slices', 'bunch:bunches', 'head:heads', 'stalk:stalks|rib|ribs',
    'sprig:sprigs', 'pinch:pinches', 'dash:dashes', 'handful:handfuls', 'loaf:loaves', 'container:containers', 'ear:ears'].map((s) => {
    const [name, rest] = s.split(':');
    return [name, 'pack', 1, `${name}|${rest}`];
  }),
].map(([name, kind, base, words, metric]) => ({ name, kind, base, words: words.split('|'), metric: Boolean(metric) }));
const UNIT_OF = new Map(UNITS.flatMap((u) => u.words.map((w) => [w, u])));
const UNIT_RE = [...UNIT_OF.keys()].sort((a, b) => b.length - a.length).join('|');
const PLURAL = { pinch: 'pinches', dash: 'dashes', box: 'boxes', bunch: 'bunches', loaf: 'loaves' };
const SIZED = new Set(['can', 'jar', 'package', 'box', 'bag', 'bottle', 'container']);

const AMOUNT = new RegExp(`^(?:about |approximately |approx\\.? |around )?(${NUM})(?:\\s*(?:-|to|or)\\s*(${NUM}))?`, 'i');
const UNIT = new RegExp(`^[\\s-]*(${UNIT_RE})(?![a-z])\\.?\\s*(?:of\\s+)?`, 'i');
const SIZE = new RegExp(`^\\s*(?:x\\s*)?\\(?\\s*(${NUM})\\s*-?\\s*(${UNIT_RE})(?![a-z])\\.?(?:\\s*/[^)]*)?\\s*\\)?\\s*`, 'i');

function unitAt(text) {
  // "T" means tablespoon and "t" teaspoon only when they stand alone.
  const t = text.match(/^\s*([Tt])\.?\s+/);
  if (t) return { unit: UNIT_OF.get(t[1] === 'T' ? 'tbsp' : 'tsp'), len: t[0].length };
  const m = text.match(UNIT);
  return m ? { unit: UNIT_OF.get(m[1].toLowerCase()), len: m[0].length } : null;
}

// ---------- Names ----------

const PREP = /\b(?:freshly|fresh|finely|roughly|coarsely|thinly|thickly|lightly|well|chopped|minced|diced|sliced|shredded|grated|crushed|cubed|julienned|peeled|seeded|deseeded|cored|trimmed|halved|quartered|drained|rinsed|softened|melted|packed|heaping|level|scant|boneless|skinless|bone-in|skin-on|lean|large|medium|small|extra-large|jumbo|ripe|organic|unsalted|salted|low-sodium|reduced-sodium|low sodium|beaten|toasted|optional|good-quality|whole(?! wheat|[- ]grain| chicken)|cold|warm|room temperature)\b/g;
const SAME = [
  [/^(?:kosher|sea|table|fine sea|flaky|coarse|fine)? ?salt$/, 'salt'],
  [/^(?:ground )?(?:black )?pepper$/, 'black pepper'], [/^ground black pepper$/, 'black pepper'],
  [/^(?:extra[- ]virgin |light )?olive oil$/, 'olive oil'], [/^(?:scallion|spring onion)$/, 'green onion'],
  [/^garlic clove$/, 'garlic'], [/^(?:yellow|white|brown|sweet) onion$/, 'onion'],
  [/^(?:all[- ]purpose|plain|ap) flour$/, 'flour'], [/^(?:granulated|white|caster) sugar$/, 'sugar'],
  [/^(?:parmesan|parmigiano[- ]reggiano)(?: cheese)?$/, 'parmesan'], [/^(?:cheddar|sharp cheddar)(?: cheese)?$/, 'cheddar cheese'],
  [/^(?:mozzarella)(?: cheese)?$/, 'mozzarella cheese'], [/^coriander leaves?$|^cilantro leaves?$/, 'cilantro'],
  [/^(?:flat[- ]leaf |italian |curly )?parsley(?: leaves| leaf)?$/, 'parsley'], [/^basil (?:leaf|leaves)$/, 'basil'],
  [/^chicken (?:stock|broth)$/, 'chicken broth'], [/^beef (?:stock|broth)$/, 'beef broth'], [/^vegetable (?:stock|broth)$/, 'vegetable broth'],
];
const KEEP_S = /(?:ss|us|is|hummus|couscous|molasses|asparagus|swiss|greens|oats|noodles|flakes|grits|chips|capers|sprouts)$/;

export function singular(s) {
  if (KEEP_S.test(s)) return s;
  return s.replace(/\bleaves$/, 'leaf').replace(/(tomato|potato)es$/, '$1').replace(/(berr|cherr|anchov|chil)ies$/, (m, a) => (a === 'chil' ? 'chili' : `${a}y`))
    .replace(/(ch|sh|x)es$/, '$1').replace(/s$/, '');
}

function cleanName(text, unit) {
  let s = ` ${text.toLowerCase()} `.replace(/\([^)]*\)/g, ' ').replace(/\*+/g, ' ')
    .replace(/,? (?:plus|and) (?:more|extra)\b.*$/, ' ').replace(/ (?:to taste|for (?:serving|garnish|topping|greasing|frying|drizzling|dusting)|as needed|divided)\b.*$/, ' ');
  // "boneless, skinless chicken breasts": drop describing words before cutting at the comma.
  const canned = unit && SIZED.has(unit.name);
  if (!canned) s = s.replace(PREP, ' ');
  s = s.replace(/^[\s,.-]+/, '').split(/,| - |;/)[0];
  s = s.replace(/ or .*$/, ' ').replace(/^\s*(?:of|the|a|an|each|your favorite)\s+/, '').replace(/^\s*and\s+/, '').replace(/[.:]+\s*$/, '').replace(/\s+/g, ' ').trim();
  if (canned) s = s.replace(/\b(?:drained|rinsed|and)\b/g, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\d+[- ]?inch\s+/, '');
  const key = singular(s);
  for (const [re, to] of SAME) if (re.test(key)) return { name: to, shown: to };
  return { name: key, shown: s }; // shown keeps the recipe's own plural: "black beans"
}

// ---------- One line ----------

export const isHeading = (line) => /:\s*$/.test(line) && !/^\s*[\d½⅓⅔¼¾⅛]/.test(line);

export function parseLine(line) {
  const text = plain(line).replace(/^[-•*▢☐]\s*/, '');
  if (!text || isHeading(text)) return null;
  let rest = text;
  // "Juice of 1 lemon", "Zest of 2 limes" -> the fruit itself
  rest = rest.replace(/^(?:the )?(?:juice|zest)(?: and (?:juice|zest))? (?:of|from) (?=[\da])/i, '').replace(/^(?:an?|one) (?=\w)/i, '1 ').replace(/^half an? /i, '1/2 ');

  let qty = null; let unit = null; let size = '';
  // "400g tomatoes" and "2 x 400g cans tomatoes" both start with a number.
  const a = rest.match(AMOUNT);
  if (a) {
    qty = value(a[2] || a[1]); // a range buys the larger amount
    rest = rest.slice(a[0].length);
    const sz = /^\s*(?:x\s*\d|\()/i.test(rest) || /^\s+\d/.test(rest) ? rest.match(SIZE) : null;
    if (sz) {
      const after = unitAt(rest.slice(sz[0].length));
      const u = UNIT_OF.get(sz[2].toLowerCase());
      if (after && SIZED.has(after.unit.name)) {
        size = `${fmtQty(value(sz[1]))} ${u.name}`; unit = after.unit; rest = rest.slice(sz[0].length + after.len);
      } else { qty *= value(sz[1]); unit = u; rest = rest.slice(sz[0].length); }
    } else {
      const u = unitAt(rest);
      if (u) {
        unit = u.unit; rest = rest.slice(u.len);
        // "14 oz can tomatoes" is one can; "1 can (14 oz) tomatoes" keeps its size.
        const pack = unit.kind !== 'pack' && unitAt(rest);
        if (pack && SIZED.has(pack.unit.name)) { size = `${fmtQty(qty)} ${unit.name}`; qty = 1; unit = pack.unit; rest = rest.slice(pack.len); }
        const s2 = SIZED.has(unit.name) && /^\s*\(/.test(rest) && rest.match(SIZE);
        if (s2) { size = `${fmtQty(value(s2[1]))} ${UNIT_OF.get(s2[2].toLowerCase()).name}`; rest = rest.slice(s2[0].length); }
        // "1 cup plus 2 tablespoons flour"
        const more = rest.match(new RegExp(`^(?:plus|\\+|and)\\s*(${NUM})\\s*`, 'i'));
        const u2 = more && unitAt(rest.slice(more[0].length));
        if (u2 && u2.unit.kind === unit.kind && unit.kind !== 'pack') {
          qty += (value(more[1]) * u2.unit.base) / unit.base; rest = rest.slice(more[0].length + u2.len);
        }
      }
    }
  } else {
    const u = unitAt(rest); // "Pinch of salt"
    if (u && u.unit.kind === 'pack') { qty = 1; unit = u.unit; rest = rest.slice(u.len); }
  }
  let { name, shown } = cleanName(rest, unit);
  if (/cloves? *$|cloves?,/i.test(rest) && name === 'garlic' && !unit) unit = UNIT_OF.get('clove'); // "2 garlic cloves"
  if (name === 'butter' && unit?.name === 'stick') { qty *= 8; unit = UNIT_OF.get('tbsp'); }
  return name ? { qty, unit, size, name, shown } : null;
}

// Change the amounts in a line and leave the rest of its words alone.
export function scaleLine(line, factor) {
  if (!factor || Math.abs(factor - 1) < 0.01 || isHeading(line)) return line;
  const text = plain(line);
  const of = text.match(new RegExp(`^((?:the )?(?:juice|zest)\\b.* of )(${NUM})`, 'i'));
  if (of) return `${of[1]}${fmtQty(value(of[2]) * factor)}${text.slice(of[0].length)}`;
  const a = text.match(AMOUNT);
  if (!a) return text;
  let rest = text.slice(a[0].length);
  // A converted amount in brackets, "(360 ml)", would now be wrong. A can size stays.
  const u = unitAt(rest);
  const pack = u && u.unit.kind !== 'pack' && unitAt(rest.slice(u.len));
  if (pack && SIZED.has(pack.unit.name)) return `${fmtQty(factor)} x ${text}`; // "14 oz can beans"
  if (u && u.unit.kind !== 'pack') rest = rest.replace(new RegExp(`\\s*\\(\\s*(?:about )?${NUM}\\s*(?:${UNIT_RE})\\.?\\s*\\)`, 'i'), '');
  if (u && u.unit.kind !== 'pack') rest = rest.replace(new RegExp(`\\b(plus|\\+|and)\\s*(${NUM})(?=\\s*(?:${UNIT_RE})\\b)`, 'i'), (m, w, n) => `${w} ${fmtQty(value(n) * factor)}`);
  if (value(a[2] || a[1]) * factor > 1.01) {
    rest = rest.replace(/^(\s*(?:\([^)]*\)\s*)?)(cup|teaspoon|tablespoon|pound|ounce|can|jar|package|box|bag|bottle|clove|stick|slice|bunch|head|stalk|sprig|pinch)\b/i, (m, sp, w) => `${sp}${many(2, w)}`);
  }
  const metric = u?.unit.metric && u.unit.base <= 1;
  const show = (s) => (metric ? String(Math.round(value(s) * factor)) : fmtQty(value(s) * factor));
  return `${show(a[1])}${a[2] ? `-${show(a[2])}` : ''}${rest}`;
}

// ---------- Aisles ----------

const AISLES = [
  ['Frozen', /^frozen\b|ice cream|puff pastry|tater tot/],
  ['Pantry staples', /^(?:salt|black pepper|olive oil|vegetable oil|canola oil|avocado oil|neutral oil|oil|cooking spray|sugar|flour|baking soda|baking powder|cornstarch|salt and pepper)$/],
  ['Spices and sauces', /broth|stock|bouillon|sauce|paste|vinegar|mustard|ketchup|mayo|honey|syrup|salsa|jam|extract|powder|seasoning|masala|curry|spice|dried|ground (?:cumin|cinnamon|ginger|coriander|nutmeg|clove|turmeric)|cumin|paprika|cinnamon|nutmeg|oregano$|cayenne|bay lea|red pepper flakes|pepper flakes|chili flake|sesame oil|peanut butter|relish|pickle|olive/],
  ['Meat and seafood', /chicken|beef|pork|turkey|bacon|sausage|steak|ham\b|lamb|veal|chorizo|prosciutto|pepperoni|salmon|shrimp|tuna|cod\b|tilapia|fish|crab|scallop|meatball|brisket|chuck|ribs?$/],
  ['Dairy and eggs', /milk(?!.*coconut)|cream|butter\b(?!nut| bean)|cheese|cheddar|mozzarella|parmesan|feta|ricotta|yogurt|^egg(?! ?plant| noodle)|half and half|buttermilk|gruyere|queso|tofu/],
  ['Bakery', /bread|bun\b|roll\b|tortilla|pita|naan|bagel|baguette|brioche|ciabatta|croissant|pizza dough/],
  ['Dry goods and cans', /pasta|spaghetti|penne|noodles?|macaroni|linguine|fettuccine|orzo|gnocchi|rice|quinoa|couscous|lentil|bean(?! ?sprout)|chickpea|oats|breadcrumb|panko|cracker|chips|nut$|almond|pecan|walnut|cashew|chocolate|brown sugar|powdered sugar|coconut|cereal|corn ?meal|raisin|wine|tortilla chip/],
  ['Produce', /onion|garlic|tomato|potato|carrot|celery|lettuce|spinach|kale|arugula|cabbage|broccoli|cauliflower|zucchini|squash|cucumber|pepper|jalape|chili|avocado|lemon|lime|orange|apple|banana|berry|grape|mango|pineapple|peach|mushroom|corn|pea$|green bean|asparagus|eggplant|ginger|basil|cilantro|parsley|thyme|rosemary|mint|dill|sage|chive|leek|shallot|radish|beet|sprout|greens|herb|salad|slaw/],
];
export const AISLE_ORDER = ['Produce', 'Meat and seafood', 'Dairy and eggs', 'Bakery', 'Dry goods and cans', 'Spices and sauces', 'Frozen', 'Other', 'Pantry staples'];

export function aisleOf(name, unitName) {
  if (['can', 'jar'].includes(unitName) && !/sauce|paste|salsa|broth/.test(name)) return 'Dry goods and cans';
  if (/coconut milk/.test(name)) return 'Dry goods and cans';
  if (/green bean/.test(name)) return 'Produce';
  return AISLES.find(([, re]) => re.test(name))?.[0] || 'Other';
}

// ---------- The combined list ----------

const many = (n, word) => (n <= 1 ? word : PLURAL[word] || `${word}s`);

function volume(tsp, metric) {
  if (metric) { const ml = tsp / 0.202884; return ml >= 1000 ? `${+(ml / 1000).toFixed(2)} l` : `${Math.ceil(ml - 0.01)} ml`; }
  if (tsp >= 11.9) { const n = tsp / 48; return `${fmtQty(n)} ${n > 1.01 ? 'cups' : 'cup'}`; }
  if (tsp >= 2.95) return `${fmtQty(tsp / 3)} tbsp`;
  return `${fmtQty(tsp)} tsp`;
}
function weight(g, metric) {
  if (metric) return g >= 1000 ? `${+(g / 1000).toFixed(2)} kg` : `${Math.ceil(g - 0.01)} g`;
  return g >= 453 ? `${fmtQty(g / 453.592)} lb` : `${fmtQty(g / 28.3495)} oz`;
}

// meals: [{ title, ingredients: [line], factor, skip: Set of names already at home (optional) }]
// -> [{ key, id, name, amount, aisle, from: [titles] }], sorted by aisle then name.
// Amounts that convert are added together. Ones that can't ("2 cloves" + "1 tbsp") sit side by side.
export function buildList(meals) {
  const items = new Map();
  for (const meal of meals) {
    for (const raw of meal.ingredients || []) {
      // "Salt and pepper to taste" is two things.
      const lines = /^\W*(?:kosher |sea )?salt (?:and|&) (?:freshly )?(?:ground )?(?:black )?pepper\b/i.test(raw) ? ['salt', 'black pepper'] : [raw];
      for (const line of lines) {
        const p = parseLine(line);
        if (!p || /^(?:\w+ )?water$|^ice$/.test(p.name) || meal.skip?.has(p.name)) continue;
        const it = items.get(p.name) || { name: p.name, shown: p.shown, vol: 0, wt: 0, volMetric: true, wtMetric: true, packs: new Map(), count: 0, from: new Set(), unitName: '' };
        items.set(p.name, it);
        if (p.shown.length > it.shown.length) it.shown = p.shown;
        it.from.add(meal.title);
        if (p.unit && !it.unitName) it.unitName = p.unit.name;
        if (p.qty == null) continue;
        const n = p.qty * (meal.factor || 1);
        if (!p.unit) it.count += n;
        else if (p.unit.kind === 'pack') {
          const pack = it.packs.get(p.unit.name) || { n: 0, sizes: new Set() };
          pack.n += n; pack.sizes.add(p.size); it.packs.set(p.unit.name, pack);
        } else {
          it[p.unit.kind] += n * p.unit.base;
          if (!p.unit.metric) it[`${p.unit.kind}Metric`] = false;
        }
      }
    }
  }
  return [...items.values()].map((it) => {
    const parts = [];
    if (it.count) parts.push(String(Math.ceil(it.count - 0.02))); // you can't buy half an onion
    for (const [unit, { n, sizes }] of it.packs) {
      const q = SIZED.has(unit) || ['clove', 'bunch', 'head', 'loaf', 'ear'].includes(unit) ? Math.ceil(n - 0.02) : n;
      const size = sizes.size === 1 ? [...sizes][0] : '';
      parts.push(`${fmtQty(q)} ${many(q, unit)}${size ? ` (${size})` : ''}`);
    }
    if (it.wt) parts.push(weight(it.wt, it.wtMetric));
    if (it.name === 'butter' && it.vol >= 12) {
      const sticks = it.vol / 24; parts.push(`${fmtQty(sticks)} ${sticks > 1.01 ? 'sticks' : 'stick'}`);
    } else if (it.vol) parts.push(volume(it.vol, it.volMetric));
    const amount = parts.join(' + ');
    // The amount is part of the key: if a new meal needs more butter, ticked butter comes back unticked.
    return { key: `${it.name}|${amount}`, id: it.name, name: it.shown, amount, aisle: aisleOf(it.name, it.unitName), from: [...it.from] };
  }).sort((a, b) => AISLE_ORDER.indexOf(a.aisle) - AISLE_ORDER.indexOf(b.aisle) || a.name.localeCompare(b.name));
}

// ---------- Plain text to recipe (pasted text or a caption, when there is no AI key) ----------

export function splitText(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/#[\p{L}\d_]+/gu, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = { title: '', ingredients: [], steps: [] };
  let mode = '';
  for (const l of lines) {
    const bare = l.replace(/[^\p{L} ]/gu, '').trim().toLowerCase();
    if (/^(?:ingredients?|what you(?:ll)? need|you(?:ll)? need)$/.test(bare)) { mode = 'ing'; continue; }
    if (/^(?:instructions?|directions?|method|steps?|how to make(?: it)?|preparation)$/.test(bare)) { mode = 'steps'; continue; }
    const item = l.replace(/^[-•*▢☐✅➡️▪️\s]+/u, '');
    const numbered = /^(?:step\s*)?\d+\s*[.):]\s+/i.test(item);
    const p = !numbered && item.length < 110 ? parseLine(item) : null;
    if (mode === 'steps' || numbered) { out.steps.push(item.replace(/^(?:step\s*)?\d+\s*[.):]\s+/i, '')); continue; }
    if (mode === 'ing' || (p && p.qty != null)) { out.ingredients.push(item); continue; }
    if (!out.title) out.title = item.slice(0, 120);
    else if (out.ingredients.length) out.steps.push(item);
  }
  return out;
}
