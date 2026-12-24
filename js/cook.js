// APP FILE: reading a recipe for the cooking view. Pure functions only: no DOM, no state, no network.
//   cookSteps(['For the sauce:', 'Simmer 10 minutes.']) -> [{ text: 'Simmer 10 minutes.', part: 'For the sauce' }]
//   timesIn('Bake 25 to 30 minutes.')                   -> [1500]  (seconds; a range gives its shorter time)
//   usesFor('Soften the garlic.', ingredients)          -> [4]     (places in the ingredient list)
//   splitAmount('2 tbsp olive oil')                     -> ['2 tbsp', 'olive oil']
import { isHeading, parseLine, singular } from './grocery.js';

// ---------- Steps ----------

// Part names ("For the sauce:") aren't steps. Each step remembers the part it belongs to.
export function cookSteps(lines = []) {
  const steps = [];
  let part = '';
  for (const line of lines) {
    if (isHeading(line) && line.length < 60) part = line.replace(/:\s*$/, '');
    else steps.push({ text: line, part });
  }
  return steps;
}

// ---------- Times ----------

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45 };
const VULGAR = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
const NUM = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)';
const UNIT = '(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b';
const TIME = new RegExp(`(${NUM})(?:\\s*(?:-|to|or)\\s*${NUM})?[\\s-]*(?:more |additional |full )?${UNIT}(?:,?\\s*(?:and\\s+)?(${NUM})\\s*(?:minutes?|mins?)\\b)?`, 'gi');

const value = (s) => s.trim().split(/\s+/).reduce((sum, p) => { const [a, b] = p.split('/').map(Number); return sum + (b ? a / b : a); }, 0);

export function timesIn(step) {
  const text = step.replace(/[½¼¾⅓⅔]/g, (c) => ` ${VULGAR[c]}`).replace(/[–—]/g, '-')
    .replace(/\bhalf an hour\b/gi, '30 minutes').replace(/\ban? (?=hour|minute)/gi, '1 ')
    .replace(new RegExp(`\\b(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})(?=[\\s-]+(?:to |or |more |hour|minute|second))`, 'gi'), (w) => WORDS[w.toLowerCase()]);
  const found = [];
  for (const m of text.matchAll(TIME)) {
    // "stirring every 5 minutes" and "up to 2 hours ahead" aren't something to time.
    if (/\b(?:every|each|up to)\s*(?:about\s*)?$/i.test(text.slice(0, m.index)) || /^\s*(?:ahead|before|in advance|intervals?|increments?)/i.test(text.slice(m.index + m[0].length))) continue;
    const size = /^h/i.test(m[2]) ? 3600 : /^m/i.test(m[2]) ? 60 : 1;
    const secs = Math.round(value(m[1]) * size + (m[3] && size === 3600 ? value(m[3]) * 60 : 0));
    if (secs >= 10 && secs <= 12 * 3600 && !found.includes(secs)) found.push(secs);
  }
  return found.slice(0, 3);
}

export function timeName(secs) {
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  return [hours && `${hours} hr`, mins && `${mins} min`, secs < 3600 && secs % 60 && `${secs % 60} sec`].filter(Boolean).join(' ');
}

export function clock(secs) {
  if (secs <= 0) return 'Time’s up';
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(secs / 3600);
  return hours ? `${hours}:${two(Math.floor(secs / 60) % 60)}:${two(secs % 60)}` : `${Math.floor(secs / 60)}:${two(secs % 60)}`;
}

// ---------- Which ingredients a step uses ----------
// Matches words, so it can miss one ("add the dressing"). The full list is always one tap away.

// "chicken thighs": a step usually just says chicken. "chicken broth" is not chicken, so only these words can be left off.
const FORMS = /^(?:thigh|breast|leg|wing|drumstick|tenderloin|loin|shoulder|chop|fillet|filet|steak|roast|tender|cutlet|cheese|leaf|seed|pasta|noodle)$/;
const SPICES = /cumin|masala|paprika|chili powder|curry|garlic powder|onion powder|oregano|cinnamon|coriander|turmeric|cayenne|thyme|seasoning|allspice|nutmeg|cardamom/;
const wordsOf = (s) => (s.toLowerCase().match(/[a-zà-ÿ]+/g) || []);

export function usesFor(step, ingredients = []) {
  if (/\b(?:add|toss|mix|combine|stir|whisk|blend|fold|put|place|throw|dump|layer|cover)(?: in| together)? (?:everything|(?:(?:all|rest) (?:of )?)?(?:the )?(?:\w+ )?ingredients)\b/i.test(step)) return []; // a part of the list would mislead
  const raw = wordsOf(step);
  const text = raw.map(singular);
  const hits = []; // { i, from, to }: words from..to of the step name ingredient i
  const phrase = (i, words) => {
    let found = false;
    for (let at = 0; words.length && at + words.length <= text.length; at += 1) {
      if (!words.every((w, k) => text[at + k] === w)) continue;
      const last = at + words.length - 1;
      // "Peppers" are vegetables. "Pepper" by itself is the spice.
      if (words.length === 1 && words[0] === 'pepper' && (raw[last] === 'peppers') === /black pepper/.test(names[i])) continue;
      hits.push({ i, from: at, to: last });
      found = true;
    }
    return found;
  };
  const names = ingredients.map((line) => (/^\W*(?:\w+ )?salt (?:and|&) .*pepper/i.test(line) ? 'salt and black pepper' : parseLine(line)?.name || ''));

  names.forEach((name, i) => {
    if (!name) return;
    if (name === 'salt and black pepper') { phrase(i, ['salt']); phrase(i, ['pepper']); if (raw.includes('season')) hits.push({ i, from: -1, to: -1 }); return; }
    const words = wordsOf(name).map(singular);
    if (words[words.length - 1] === 'half') { phrase(i, words); return; } // half and half
    if (SPICES.test(name) && /\b(?:spices|seasonings?)\b/i.test(step)) hits.push({ i, from: -1, to: -1 });
    // The whole name, then shorter endings of it: "extra firm tofu", "firm tofu", "tofu".
    for (let k = 0; k < words.length; k += 1) phrase(i, words.slice(k));
    if (words.length > 1 && FORMS.test(words[words.length - 1])) for (let k = 0; k < words.length - 1; k += 1) phrase(i, words.slice(k, -1));
  });
  // "Olive oil" in a step is the olive oil, not the sesame oil too.
  const covered = (a) => hits.some((b) => b.i !== a.i && a.from >= 0 && b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from);
  return [...new Set(hits.filter((a) => !covered(a)).map((a) => a.i))].sort((a, b) => a - b);
}

// ---------- One ingredient ----------

const AMOUNT = /^((?:about )?[\d½⅓⅔¼¾⅛⅜⅝⅞][\d½⅓⅔¼¾⅛⅜⅝⅞\s/.]*(?:(?:-|–|to\s)\s*[\d½⅓⅔¼¾⅛⅜⅝⅞][\d½⅓⅔¼¾⅛⅜⅝⅞\s/.]*)?(?:(?:tsps?|tbsps?|teaspoons?|tablespoons?|cups?|fl oz|oz|ounces?|lbs?|pounds?|kg|g|grams?|ml|l|liters?|litres?|pints?|quarts?|cans?|jars?|cloves?|sticks?|slices?|bunch(?:es)?|heads?|stalks?|sprigs?|pinch(?:es)?|packages?|bags?|box(?:es)?)\b\.?)?)\s*(.*)$/i;

// The amount on its own, so it can stand out. No amount: ['', the whole line].
export function splitAmount(line) {
  const m = line.match(AMOUNT);
  return m && m[2] ? [m[1].trim(), m[2].replace(/^of /, '')] : ['', line];
}
