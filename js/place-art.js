// APP FILE: a picture for each place, drawn from its kind of food by js/dish.js. It shows the kind of food, not the
// restaurant's own dishes. Drawn on the phone: free, no AI, no server, nothing to save.
//
// To teach it a new kind of food, add a line to KINDS: [words to look for, the dish to draw, what's in it].
// The first match wins, so put the pickier ones first. The kind of food is checked before the place's name.
import { h } from './dom.js';
import { drawDish } from './dish.js';
import { keyOf } from './format.js';

const KINDS = [
  [/pizz/, 'pizza', ['pepperoni', 'basil']],
  [/burrito|chipotle/, 'burritos', ['rice', 'black beans', 'chicken', 'cheddar', 'tomatoes']],
  [/mexican|tex.?mex|taco|taqueria|cantina|fajita/, 'tacos', ['ground beef', 'lettuce', 'tomatoes', 'cheddar', 'lime']],
  [/poke|hawaiian/, 'poke bowl', ['rice', 'shrimp', 'avocado', 'edamame', 'cucumber']],
  [/sushi|japanese|hibachi/, 'sushi', []],
  [/ramen|\bpho\b|vietnamese|noodle|udon/, 'ramen noodles', ['noodles', 'soy sauce', 'egg', 'pork', 'green onions']],
  [/thai/, 'pad thai noodles', ['shrimp', 'peanuts', 'green onions', 'cilantro']],
  [/korean|bibimbap/, 'bibimbap', ['rice', 'beef', 'spinach', 'carrots', 'egg']],
  [/chinese|asian|\bwok\b|panda|szechuan|sichuan|hunan|dim sum/, 'beef and broccoli', ['beef', 'broccoli', 'red bell pepper', 'soy sauce', 'green onions']],
  [/indian|curry|tandoor|nepal|pakistani/, 'butter chicken', ['chicken', 'cream', 'cilantro']],
  [/greek|mediterranean|falafel|gyro|lebanese|turkish|middle eastern|kebab|kabob/, 'greek bowl', ['chickpeas', 'cucumbers', 'cherry tomatoes', 'olives', 'feta']],
  [/italian|pasta|trattoria/, 'spaghetti and meatballs', ['marinara', 'basil']],
  [/bbq|barbe[cq]ue|smokehouse|brisket/, 'sheet pan', ['brisket', 'sausage', 'corn', 'potatoes']],
  [/wings|fried chicken|chicken|soul food/, 'wings', ['chicken thighs', 'celery', 'potatoes']],
  [/cajun|creole|gumbo|southern/, 'gumbo', ['sausage', 'shrimp', 'green bell pepper']],
  [/steak|chophouse/, 'steak', ['steak', 'potatoes', 'asparagus']],
  [/seafood|fish|shrimp|crab|lobster|oyster/, 'salmon', ['salmon', 'asparagus', 'lemon']],
  [/salad|vegan|vegetarian|healthy/, 'salad', ['cherry tomatoes', 'cucumber', 'avocado', 'feta']],
  [/sandwich|\bsubs?\b|\bdeli\b|wraps?\b/, 'wraps', ['turkey', 'lettuce', 'tomatoes', 'cheddar']],
  [/breakfast|brunch|pancake|waffle/, 'pancakes', ['blueberries', 'strawberries']],
  [/dessert|ice cream|bakery|cookie|donut|coffee|caf[eé]/, 'cookies', ['chocolate']],
  [/soup/, 'chicken soup', ['chicken', 'carrots', 'peas']],
  [/burger|american|diner|fast food|\bpub\b|bar food/, 'cheeseburger', ['cheddar', 'tomatoes']],
];

const drawn = new Map(); // finished pictures, kept until the app closes

const kindOf = (place) => [place.cuisine, place.name].map(keyOf).map((text) => KINDS.find(([re]) => re.test(text))).find(Boolean);

function draw(place) {
  const kind = kindOf(place);
  if (!kind) return '';
  const key = `${place.id}|${kind[1]}`; // two places with the same food get different pictures
  if (!drawn.has(key)) {
    try { drawn.set(key, drawDish({ title: kind[1], ingredients: kind[2] }, place.id)); } catch { drawn.set(key, ''); }
  }
  return drawn.get(key);
}

// The picture, or the logo's fork on a plain tile when the app doesn't know the food. Decoration only.
export function placeArt(place, cls) {
  const src = draw(place);
  if (src) return h('img', { class: cls, src, alt: '' });
  const tile = h('div', { class: `${cls} is-fork`, 'aria-hidden': 'true' });
  tile.innerHTML = '<svg class="fork" viewBox="0 0 145 240"><use href="#fork"/></svg>';
  return tile;
}

// Draw the coming cards one at a time between frames, so a swipe never waits for one.
let queue = [];
export function warmArt(places) {
  const idle = !queue.length;
  queue = places.slice(0, 12);
  const next = () => { const p = queue.shift(); if (!p) return; draw(p); setTimeout(next, 60); };
  if (idle) setTimeout(next, 60);
}
