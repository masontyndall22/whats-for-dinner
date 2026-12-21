// APP FILE: draws a placeholder photo of a dish, in the style of the demo kitchen's pictures (sample/*.jpg).
// Free: it's drawn on the phone from the recipe's name and ingredients. No AI, no server, works offline.
//
//   drawDish({ title, ingredients }, take) -> a JPEG data URL, 780 x 780
//
// The same recipe and take always give the same picture; another take rearranges it.
// To teach it a new ingredient, add a line to FOODS. To teach it a new kind of dish, add a line to DISHES.

const SIZE = 780;
const MID = SIZE / 2;
const TAU = Math.PI * 2;

// ---------- What's in it ----------
// [words to look for, shape, size, colours, how many]. The first match on a line wins, so put the pickier ones first.

const FOODS = [
  [/green beans?|asparagus|snap peas?|snow peas?/, 'stick', 30, ['#5f8f35', '#76a544'], 24],
  [/edamame|\bpeas\b|capers/, 'ball', 9, ['#7fae3f', '#94c050'], 46],
  [/chickpeas?|garbanzo/, 'ball', 13, ['#d8ae68', '#c99a52'], 34],
  [/black beans?/, 'bean', 15, ['#33262f', '#43323c'], 46],
  [/(kidney|pinto|red|baked|refried|white|cannellini|navy|northern) beans?|\bbeans\b/, 'bean', 16, ['#7c3325', '#92432f'], 38],
  [/lentils?/, 'ball', 7, ['#8a6236', '#a0763f'], 90],
  [/meatloaf|salisbury/, 'fillet', 84, ['#7a4228', '#8a4e30'], 3],
  [/meatballs?/, 'ball', 38, ['#7a4228', '#8a4e30'], 11],
  [/shrimp|prawns?/, 'shrimp', 34, ['#ee9a72', '#f2ab85'], 15],
  [/salmon|trout/, 'fillet', 78, ['#e8875c', '#ec9870'], 3],
  [/\bcod\b|tilapia|halibut|\bfish\b|mahi|\btuna\b/, 'fillet', 76, ['#e3c795', '#d9b67c'], 3],
  [/sausages?|kielbasa|andouille|chorizo|hot dogs?|pepperoni|bratwurst/, 'coin', 34, ['#a9502f', '#b65c38'], 17],
  [/bacon|pancetta|prosciutto/, 'crumb', 15, ['#93382a', '#b45a41'], 34],
  [/ground (beef|turkey|pork|chicken|lamb)|hamburger|minced? (beef|pork)|taco meat/, 'crumb', 20, ['#6f3e28', '#83503a'], 44],
  [/pulled pork|shredded (chicken|beef|pork)|carnitas|rotisserie/, 'shred', 36, ['#a8683c', '#bd8152'], 46],
  [/pork chops?|chicken (thighs?|breasts?|legs?|drumsticks?)|steaks?\b|pork (loin|tenderloin)/, 'fillet', 84, ['#b0672f', '#a55a2a'], 3],
  [/chicken|turkey/, 'chunk', 36, ['#c98a4d', '#bd7a3e'], 18],
  [/beef|\bpork\b|\blamb\b|brisket|sirloin|chuck roast|flank/, 'chunk', 35, ['#74402a', '#875038'], 18],
  [/\bham\b/, 'chunk', 24, ['#d98880', '#e09a90'], 22],
  [/tofu|paneer|halloumi/, 'chunk', 30, ['#e8d3a0', '#dcbf82'], 18],
  [/sweet potato(es)?|butternut|squash|pumpkin/, 'chunk', 30, ['#d9772a', '#e28a3c'], 20],
  [/potato(es)?|gnocchi|tater/, 'potato', 32, ['#dcae55', '#cf9c44'], 16],
  [/carrots?/, 'coin', 19, ['#e5802a', '#ee9440'], 22],
  [/broccoli|broccolini/, 'floret', 32, ['#4d7f31', '#5d933c'], 13],
  [/cauliflower/, 'floret', 32, ['#ece2c4', '#e2d5b0'], 13],
  [/brussels? sprouts?/, 'ball', 22, ['#6f9a3e', '#86af50'], 18],
  [/mushrooms?/, 'mushroom', 28, ['#c9a888', '#b8926f'], 16],
  [/zucchini|cucumbers?/, 'coin', 27, ['#a9c46a', '#b9d07e'], 16],
  [/eggplant|aubergine/, 'chunk', 28, ['#5a3b54', '#6d4a64'], 15],
  [/(cherry|grape) tomato(es)?/, 'ball', 22, ['#d63a22', '#e04c30'], 14],
  [/tomato(es)?|pico|salsa/, 'chunk', 20, ['#d2402a', '#de5338'], 18],
  [/avocados?|guacamole/, 'moon', 40, ['#a9c45c', '#bcd274'], 9],
  [/jalape(n|ñ)os?|serranos?|poblanos?|green (bell )?peppers?/, 'strip', 40, ['#5f9438', '#73a848'], 12],
  [/(red|orange|yellow|bell|sweet|mini|roasted) (bell )?peppers?|peppers and|and peppers|\bfajitas?\b/, 'strip', 44, ['#cf2f20', '#e08f1c', '#d63a26'], 20],
  [/\bcorn\b(?! ?(starch|tortilla|chip|syrup|bread|meal))/, 'ball', 9, ['#f0c33c', '#f5d25c'], 52],
  [/(green|spring) onions?|scallions?|chives/, 'ring', 9, ['#7fae48', '#a9cc74'], 32],
  [/onions?|shallots?/, 'strip', 36, ['#efe6d0', '#e4d8bd'], 13],
  [/olives/, 'ring', 13, ['#33302f', '#4a4038'], 18],
  [/spinach|kale|lettuce|arugula|greens|romaine|cabbage|slaw|bok choy/, 'leaf', 40, ['#4f8a34', '#6fa646', '#3f7430'], 18],
  [/\beggs?\b(?! (noodle|roll|wash))/, 'egg', 50, ['#fbf8ee'], 3],
  [/\brice\b(?! (noodle|vinegar|wine))|quinoa|couscous|risotto|orzo/, 'grain', 13, ['#f7f4ea', '#ebe6d6'], 170],
  [/pineapple|mango/, 'chunk', 22, ['#f2c640', '#f6d35c'], 18],
  [/lemons?|limes?/, 'citrus', 34, ['#f0d232'], 4],
  [/feta|goat cheese|blue cheese|cotija|queso fresco/, 'crumb', 12, ['#fbf8f0', '#f0ebdd'], 30],
  [/cheddar|mexican (blend|cheese)|monterey|colby|shredded cheese|\bcheese\b/, 'shred', 30, ['#eda42c', '#f3b645'], 34],
  [/mozzarella|parmesan/, 'shred', 26, ['#f6ecd0', '#efe0b8'], 30],
  [/blueberr(y|ies)/, 'ball', 14, ['#3d4a78', '#4c5a8c'], 16],
  [/(straw|rasp)berr(y|ies)|cherries/, 'ball', 17, ['#c62a35', '#d43c46'], 14],
  [/chocolate/, 'crumb', 14, ['#452a1d', '#573525'], 26],
  [/bananas?|apples?|peach(es)?|pears?/, 'coin', 27, ['#f0dca0', '#e8cf8a'], 12],
  [/pecans?|walnuts?|almonds?|peanuts?|cashews?|\bnuts\b/, 'bean', 15, ['#a8703c', '#bb8550'], 20],
];
const CHICKEN = FOODS.find((f) => f[0].source === 'chicken|turkey');
const BEEF = FOODS.find((f) => f[0].source.startsWith('beef|'));
// Seasonings and liquids: they flavour or colour the dish, but aren't something you'd see sitting on it.
const UNSEEN = /broth|stock|bouillon|powder|\boil\b|vinegar|juice|zest|\bsauce\b|paste|dressing|seasoning|starch|extract|syrup|ground (black )?pepper|black pepper|flakes|cream of|peanut butter|tortilla|\bbuns?\b|\bbread|noodle|cream cheese|coconut milk|\bflour\b|crushed tomato|passata|egg wash|corn ?meal|garlic|cayenne/;

// ---------- What kind of dish ----------
// [words in the name, layout]. First match wins; nothing found = a plated main and its sides.

const PASTA = /\b(?:pasta|penne|rigatoni|ziti|macaroni|\bmac\b|spaghetti|linguine|fettuccine|alfredo|bolognese|carbonara|noodles?|lo mein|pad thai|ramen|\budon\b|rotini|fusilli|farfalle|tortellini|ravioli|stroganoff|scampi|ragu\b)/;
const DISHES = [
  [/pizza|flatbread/, 'pizza'],
  [/quesadillas?/, 'wedges'],
  [/lasagna|casserole|enchiladas?|\bbaked? (ziti|pasta|mac|spaghetti)|pot pie|shepherd|cottage pie|gratin|cobbler|\bcrisp\b|pasta bake|tater tot/, 'bake'],
  [/soup|stew|chili(?!.*(lime|crisp|glaze|oil))|chowder|bisque|gumbo|curry|masala|tikka|butter chicken|korma|vindaloo|\bdal\b|pozole|goulash|coq au|bourguignon/, 'saucy'],
  [/(cheese|ham)?burgers?|sliders?|sandwich(es)?|sloppy joes?|\bblt\b/, 'burger'],
  [/\bbowls?\b|poke\b|bibimbap/, 'segments'],
  [/sushi|\bmaki\b|nigiri/, 'sushi'],
  [/tacos?|tostadas?|gyros?|fajitas?/, 'tacos'],
  [/burritos?|wraps?|egg rolls?|taquitos?|flautas?/, 'rolls'],
  [/pancakes?|cookies?|biscuits?|fritters?|crab cakes?|latkes?/, 'rounds'],
  [PASTA, 'pasta'],
  [/salad|slaw/, 'salad'],
  [/sheet.?pan|tray ?bake|roast(ed)? (veg|broccoli|potato|carrot|cauli)|blackstone|hibachi|kabobs?|kebabs?|skewers?|wings|nachos/, 'tray'],
  [/stir.?fr(y|ied)|fried rice|skillet|hash|jambalaya|paella|one.?pan|risotto|scramble|frittata|teriyaki|kung pao|broccoli beef|beef and broccoli/, 'skillet'],
];

const HERB = ['#2f6b34', '#3d7f3d', '#27592c'];

function read({ title = '', ingredients = [] }) {
  const name = String(title).toLowerCase();
  const lines = ingredients.map((l) => String(l).toLowerCase());
  const all = `${name} | ${lines.join(' | ')}`;
  const foods = [];
  const add = (f) => { if (f && !foods.includes(f)) foods.push(f); };
  // The name can hold several foods ("lemon chicken and potatoes"); an ingredient line holds one.
  let rest = name;
  FOODS.forEach((f) => { if (f[0].test(rest)) { add(f); rest = rest.replace(f[0], ' '); } }); // used words can't match twice
  const eggy = /egg|fried rice|ramen|bibimbap|hash|breakfast|cobb|shakshuka|huevos/.test(name); // otherwise an egg is only holding it together
  lines.filter((l) => !UNSEEN.test(l)).forEach((l) => { const f = FOODS.find(([re]) => re.test(l)); if (f?.[1] !== 'egg' || eggy) add(f); });
  // "Chicken" in the name and "chicken thighs" on the list are one food: keep the more exact of the two.
  const exact = (animal) => foods.some((f) => f[1] !== 'chunk' && f[0].source.includes(animal));
  const loaf = /meatloaf|salisbury/.test(name); // its ground beef is in the slices
  const seen = foods.filter((f) => !(loaf && f[0].source.startsWith('ground')) && !(f === CHICKEN && exact('chicken')) && !(f === BEEF && exact('beef')));
  let layout = DISHES.find(([re]) => re.test(name))?.[1];
  if (!layout && lines.some((l) => PASTA.test(l) && !/sauce/.test(l))) layout = 'pasta';
  return { name, all, foods: seen, layout: layout || 'plate' };
}

function sauceOf(all, name) {
  if (/green curry|pesto|verde|broccoli (cheddar )?soup|split pea/.test(all)) return '#7f9440';
  if (/butter chicken|tikka|masala|curry|korma|pumpkin|butternut|vodka/.test(name)) return '#cc6820';
  if (/chili|goulash|gumbo/.test(name)) return '#8a3218';
  if (/white chili|alfredo|carbonara|chowder|potato soup|stroganoff|cream of|corn soup|gnocchi soup/.test(name)) return '#e4d3a8';
  if (/mac\b|macaroni|cheesy|queso/.test(name)) return '#e39a2a';
  if (/soy sauce|teriyaki|hoisin|oyster sauce|gochujang/.test(all)) return '#6b3a1c';
  if (/marinara|tomato (sauce|paste|soup)|crushed tomato|diced tomato|enchilada|passata|spaghetti sauce|pasta sauce/.test(all)) return '#b03c1b';
  if (/stew|beef|gravy/.test(name)) return '#7a4524';
  if (/heavy cream|alfredo|half.and.half|cream cheese/.test(all)) return '#e4d3a8';
  return '#cf9a45';
}

// ---------- Drawing tools ----------

function randomFrom(text) { // small seeded generator, so a picture can be repeated
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// amount above 0 goes toward white, below 0 toward black
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const to = amount > 0 ? 255 : 0;
  const k = Math.abs(amount);
  const mix = (v) => Math.round(v + (to - v) * k);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

function painter(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const rnd = randomFrom(seed);
  const between = (a, b) => a + rnd() * (b - a);
  const pick = (list) => list[Math.floor(rnd() * list.length)];

  const shadow = (blur, y, alpha) => { c.shadowColor = `rgba(0,0,0,${alpha})`; c.shadowBlur = blur; c.shadowOffsetX = y * 0.4; c.shadowOffsetY = y; };
  const noShadow = () => { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
  const circle = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };
  const box = (x, y, w, h, r) => {
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  };
  // Light always comes from the top left, however the piece is turned.
  const lit = (size, colour, turn, strength = 1) => {
    const a = -Math.PI * 0.7 - turn;
    const g = c.createLinearGradient(Math.cos(a) * size, Math.sin(a) * size, -Math.cos(a) * size, -Math.sin(a) * size);
    g.addColorStop(0, shade(colour, 0.24 * strength)); g.addColorStop(0.5, colour); g.addColorStop(1, shade(colour, -0.3 * strength));
    return g;
  };
  const place = (x, y, turn, draw) => { c.save(); c.translate(x, y); c.rotate(turn); draw(); c.restore(); };
  const inDisc = (r, x = MID, y = MID) => { const a = rnd() * TAU; const d = Math.sqrt(rnd()) * r; return [x + Math.cos(a) * d, y + Math.sin(a) * d]; };

  // Soft clouds: tiny random squares, scaled up with smoothing.
  function clouds(cells, alpha, area) {
    const t = document.createElement('canvas');
    t.width = cells; t.height = cells;
    const tc = t.getContext('2d');
    const d = tc.createImageData(cells, cells);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = rnd() < 0.5 ? 0 : 255;
      d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = rnd() * 255 * alpha;
    }
    tc.putImageData(d, 0, 0);
    c.save();
    if (area) { area(); c.clip(); }
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(t, 0, 0, SIZE, SIZE);
    c.restore();
  }
  return { canvas, c, rnd, between, pick, shadow, noShadow, circle, box, lit, place, inDisc, clouds };
}

// ---------- One piece of food ----------

function piece(p, shape, x, y, size, colour, turn = p.rnd() * TAU) {
  const { c, between, rnd } = p;
  const s = size * between(0.88, 1.12);
  const col = shade(colour, between(-0.08, 0.08)).replace(/rgb\((\d+),(\d+),(\d+)\)/, (_, r, g, b) => `#${[r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`);
  const small = s < 16;
  const drop = () => p.shadow(small ? 4 : 10, small ? 2 : 5, small ? 0.4 : 0.5);
  const solid = (strength) => { drop(); c.fillStyle = p.lit(s, col, turn, strength); c.fill(); p.noShadow(); };
  const line = (width) => {
    c.lineCap = 'round'; c.lineWidth = width; drop(); c.strokeStyle = shade(col, -0.16); c.stroke(); p.noShadow();
    c.lineWidth = width * 0.66; c.strokeStyle = col; c.stroke();
    c.lineWidth = width * 0.2; c.strokeStyle = shade(col, 0.32); c.globalAlpha = 0.65; c.stroke(); c.globalAlpha = 1;
  };

  p.place(x, y, turn, () => {
    c.beginPath();
    if (shape === 'ball') { c.arc(0, 0, s, 0, TAU); solid(1.3); } else if (shape === 'coin') {
      c.arc(0, 0, s, 0, TAU); solid(0.8);
      p.circle(0, 0, s * 0.8); c.fillStyle = shade(col, 0.1); c.fill();
      for (let i = 0; i < 5; i += 1) { p.circle(...p.inDisc(s * 0.6, 0, 0), s * 0.07); c.fillStyle = shade(col, 0.3); c.fill(); }
    } else if (shape === 'chunk') { p.box(-s * 0.8, -s * 0.7, s * 1.6, s * 1.4, s * 0.38); solid(1); } else if (shape === 'crumb') {
      const n = 6;
      for (let i = 0; i < n; i += 1) { const a = (i / n) * TAU; const r = s * between(0.7, 1.05); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); solid(1.1);
    } else if (shape === 'bean') { c.ellipse(0, 0, s, s * 0.62, 0, 0, TAU); solid(1.4); } else if (shape === 'grain') { c.ellipse(0, 0, s, s * 0.36, 0, 0, TAU); solid(0.5); } else if (shape === 'potato') {
      c.ellipse(0, 0, s, s * 0.8, 0, 0, TAU); solid(0.9);
      c.beginPath(); c.ellipse(0, 0, s * 0.78, s * 0.6, 0, 0, TAU); c.fillStyle = shade(col, 0.14); c.fill();
    } else if (shape === 'fillet') {
      c.moveTo(-s, 0); c.bezierCurveTo(-s, -s * 0.85, s * 0.3, -s * 0.75, s * 0.95, -s * 0.22);
      c.bezierCurveTo(s * 1.15, s * 0.05, s * 0.6, s * 0.62, -s * 0.1, s * 0.62); c.bezierCurveTo(-s * 0.7, s * 0.62, -s, s * 0.45, -s, 0);
      p.shadow(18, 9, 0.5); c.fillStyle = p.lit(s, col, turn); c.fill(); p.noShadow();
      c.clip(); c.lineCap = 'round'; c.lineWidth = s * 0.075; c.strokeStyle = 'rgba(60,24,8,.34)'; // sear marks
      for (let i = -2; i <= 2; i += 1) { c.beginPath(); c.moveTo(i * s * 0.36 - s * 0.16, -s * 0.44); c.lineTo(i * s * 0.36 + s * 0.16, s * 0.4); c.stroke(); }
    } else if (shape === 'strip') { c.arc(0, s * 0.8, s, -Math.PI * 0.82, -Math.PI * 0.18); line(s * 0.36); } else if (shape === 'moon') { c.arc(0, s * 0.8, s, -Math.PI * 0.82, -Math.PI * 0.18); line(s * 0.5); } else if (shape === 'shred') { c.moveTo(-s * 0.5, 0); c.quadraticCurveTo(0, between(-0.3, 0.3) * s, s * 0.5, 0); line(s * 0.17); } else if (shape === 'stick') { c.moveTo(-s, 0); c.quadraticCurveTo(0, s * 0.22, s, 0); line(s * 0.3); } else if (shape === 'shrimp') {
      c.arc(0, 0, s * 0.62, Math.PI * 0.1, Math.PI * 1.55); line(s * 0.6);
      c.lineWidth = s * 0.05; c.strokeStyle = shade(col, -0.22);
      for (let i = 0; i < 5; i += 1) { const a = Math.PI * (0.3 + i * 0.27); c.beginPath(); c.moveTo(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4); c.lineTo(Math.cos(a) * s * 0.88, Math.sin(a) * s * 0.88); c.stroke(); }
    } else if (shape === 'ring') { c.arc(0, 0, s, 0, TAU); c.lineWidth = s * 0.6; drop(); c.strokeStyle = col; c.stroke(); p.noShadow(); } else if (shape === 'leaf') {
      c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.85, s, 0); c.quadraticCurveTo(0, s * 0.85, -s, 0); solid(1);
      c.beginPath(); c.moveTo(-s * 0.85, 0); c.lineTo(s * 0.85, 0); c.lineWidth = Math.max(1, s * 0.05); c.strokeStyle = shade(col, 0.28); c.stroke();
    } else if (shape === 'floret') {
      p.box(-s * 0.2, 0, s * 0.4, s * 0.95, s * 0.14); drop(); c.fillStyle = shade(col, 0.42); c.fill(); p.noShadow();
      for (let i = 0; i < 9; i += 1) { p.circle(Math.cos(i * 0.785) * s * 0.42 * (i < 8), Math.sin(i * 0.785) * s * 0.34 * (i < 8) - s * 0.15, s * 0.32); if (!i) drop(); c.fillStyle = p.lit(s * 0.5, col, turn, 1.1); c.fill(); p.noShadow(); }
      for (let i = 0; i < 16; i += 1) { p.circle(...p.inDisc(s * 0.6, 0, -s * 0.15), s * 0.05); c.fillStyle = shade(col, 0.24); c.fill(); }
    } else if (shape === 'mushroom') {
      c.arc(0, 0, s, Math.PI, 0); c.quadraticCurveTo(s * 0.9, s * 0.35, s * 0.28, s * 0.25); c.lineTo(s * 0.32, s * 0.85); c.lineTo(-s * 0.32, s * 0.85); c.lineTo(-s * 0.28, s * 0.25); c.quadraticCurveTo(-s * 0.9, s * 0.35, -s, 0); solid(0.8);
      c.beginPath(); c.arc(0, 0, s * 0.62, Math.PI, 0); c.lineWidth = s * 0.12; c.strokeStyle = shade(col, -0.34); c.stroke();
    } else if (shape === 'egg') {
      for (let i = 0; i <= 10; i += 1) { const a = (i / 10) * TAU; const r = s * (1 + Math.sin(a * 3) * 0.08); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.lineJoin = 'round'; c.lineWidth = s * 0.3; c.strokeStyle = '#f7f3e6'; drop(); c.stroke(); p.noShadow(); c.fillStyle = '#fbf8ee'; c.fill();
      p.circle(0, 0, s * 0.45); c.fillStyle = p.lit(s * 0.45, '#f2a41f', turn, 1.2); c.fill();
    } else if (shape === 'citrus') {
      c.arc(0, 0, s, 0, TAU); solid(0.7);
      p.circle(0, 0, s * 0.84); c.fillStyle = shade(col, 0.72); c.fill();
      for (let i = 0; i < 8; i += 1) { const a = (i / 8) * TAU; c.beginPath(); c.moveTo(Math.cos(a + 0.39) * s * 0.1, Math.sin(a + 0.39) * s * 0.1); c.arc(0, 0, s * 0.74, a + 0.07, a + 0.71); c.closePath(); c.fillStyle = shade(col, 0.22); c.fill(); }
    } else if (shape === 'tube') {
      p.box(-s, -s * 0.36, s * 2, s * 0.72, s * 0.14); solid(0.9);
      c.beginPath(); c.ellipse(s * 0.95, 0, s * 0.12, s * 0.27, 0, 0, TAU); c.fillStyle = shade(col, -0.4); c.fill();
    }
  });
  if (!small && rnd() < 0.25 && shape === 'chunk') { c.globalAlpha = 0.16; p.circle(x - s * 0.25, y - s * 0.25, s * 0.22); c.fillStyle = '#fff'; c.fill(); c.globalAlpha = 1; }
}

// Spread foods over a round area. room() says where the next piece goes.
function scatter(p, foods, room, amount = 1, scale = 1) {
  const list = foods.flatMap(([, shape, size, colours, n]) => Array.from({ length: Math.max(1, Math.round(n * amount)) }, () => [shape, size * scale, p.pick(colours)]));
  for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(p.rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  list.sort((a, b) => (b[1] > 45) - (a[1] > 45)); // the biggest go underneath
  list.forEach(([shape, size, colour]) => piece(p, shape, ...room(size), size, colour));
}

function herbs(p, n, room, leaves = 0) {
  for (let i = 0; i < n; i += 1) piece(p, 'bean', ...room(8), 6.5, p.pick(HERB));
  for (let i = 0; i < leaves; i += 1) {
    const [x, y] = room(60);
    for (let k = 0; k < 3; k += 1) piece(p, 'leaf', x + p.between(-16, 16), y + p.between(-14, 14), 25, p.pick(HERB));
  }
}

// ---------- Tables and dishes ----------

const TABLES = ['#a9a397', '#7b8483', '#23292d', '#41464f', '#4a3a31', '#5b5750'];

function table(p, light) { // a pale dish gets a dark table and the other way round
  const colour = p.pick(light ? TABLES.slice(2, 5) : [TABLES[0], TABLES[1], TABLES[5]]);
  p.c.fillStyle = colour; p.c.fillRect(0, 0, SIZE, SIZE);
  p.clouds(13, 0.07); p.clouds(34, 0.12); p.clouds(80, 0.1);
}

function finish(p) { // fine grain over everything, and slightly darker corners
  p.clouds(390, 0.045);
  const g = p.c.createRadialGradient(MID, MID, 300, MID, MID, 560);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.26)');
  p.c.fillStyle = g; p.c.fillRect(0, 0, SIZE, SIZE);
}

function roundDish(p, colour, inner, floor) {
  const { c } = p;
  p.circle(MID, MID, 325); p.shadow(46, 20, 0.6); c.fillStyle = p.lit(1, colour, 0); c.fill(); p.noShadow();
  p.place(MID, MID, 0, () => { p.circle(0, 0, 325); c.fillStyle = p.lit(325, colour, 0, 0.7); c.fill(); });
  p.place(MID, MID, 0, () => { p.circle(0, 0, inner + 10); c.fillStyle = shade(colour, -0.1); c.fill(); p.circle(0, 0, inner); c.fillStyle = floor || p.lit(-inner, colour, 0, 0.35); c.fill(); });
}

function rectDish(p, colour, floor, x, y, w, h) {
  const { c } = p;
  p.box(x, y, w, h, 34); p.shadow(46, 20, 0.6); c.fillStyle = colour; c.fill(); p.noShadow();
  p.place(MID, MID, 0, () => { p.box(x - MID, y - MID, w, h, 34); c.fillStyle = p.lit(400, colour, 0, 0.5); c.fill(); });
  p.box(x + 28, y + 28, w - 56, h - 56, 20); c.fillStyle = floor; c.fill();
}

function pool(p, r, colour) { // sauce filling a bowl
  const { c } = p;
  p.circle(MID, MID, r); c.fillStyle = colour; c.fill();
  p.clouds(22, 0.1, () => p.circle(MID, MID, r));
  c.save(); p.circle(MID, MID, r); c.clip(); // the rim's shadow
  p.circle(MID, MID, r + 11); c.lineWidth = 22; p.shadow(24, 10, 0.55); c.strokeStyle = '#000'; c.stroke(); c.restore();
  p.noShadow();
}

function swirl(p, y, width) {
  const { c } = p;
  c.beginPath(); c.moveTo(MID - width, y + 26); c.bezierCurveTo(MID - width * 0.4, y - 74, MID + width * 0.3, y + 84, MID + width, y - 8);
  c.lineCap = 'round'; c.lineWidth = 14; p.shadow(6, 3, 0.3); c.strokeStyle = 'rgba(250,234,208,.88)'; c.stroke(); p.noShadow();
}

const WHITE = '#e4e3df';
const DARK = '#2b3138';
const disc = (p, r) => (size) => p.inDisc(Math.max(10, r - size));
const only = (foods, shapes) => foods.filter((f) => shapes.includes(f[1]));
const without = (foods, shapes) => foods.filter((f) => !shapes.includes(f[1]));
const cut = (foods) => foods.map((f) => (f[1] === 'fillet' ? [f[0], 'chunk', 36, f[3], 17] : f)); // big pieces, cut up
const DEFAULT_FOODS = FOODS.filter((f) => f[1] === 'potato' || /broccoli/.test(f[0].source));
const RICE = FOODS.find((f) => f[1] === 'grain');
const leafy = (all) => (/basil|cilantro|parsley|mint\b/.test(all) ? 2 : 0);

const LAYOUTS = {
  plate(p, { foods, all }) {
    table(p, true); roundDish(p, WHITE, 280);
    let mains = only(foods, ['fillet']);
    const sides = without(foods, ['fillet', 'citrus', 'egg']).slice(0, 4);
    const big = mains.length ? 0 : 1;
    if (!foods.length) mains = [CHICKEN];
    scatter(p, sides.length ? sides : DEFAULT_FOODS, disc(p, 245), sides.length > 2 ? 0.9 : 1.7, 1.08);
    mains.slice(0, 1).forEach(([, , , colours]) => {
      const start = p.rnd() * TAU;
      for (let i = 0; i < 3; i += 1) { const a = start + (i / 3) * TAU; piece(p, 'fillet', MID + Math.cos(a) * 92, MID + Math.sin(a) * 92, 88, p.pick(colours), a + 1.2); }
    });
    scatter(p, only(foods, ['citrus', 'egg']), disc(p, big ? 200 : 130), 1, 1.2);
    herbs(p, 34, disc(p, 262), leafy(all) / 2);
  },
  tray(p, { foods, all }) {
    table(p, false); rectDish(p, '#30373c', '#1f2325', 26, 26, 728, 728);
    const area = (size) => [p.between(66 + size, 714 - size), p.between(66 + size, 714 - size)];
    const list = foods.length ? foods : [CHICKEN, ...DEFAULT_FOODS];
    scatter(p, list, area, list.length > 3 ? 1.15 : 1.7, 1.12);
    herbs(p, 44, area, leafy(all) / 2);
  },
  saucy(p, { foods, all, name }) {
    table(p, false); roundDish(p, DARK, 270); pool(p, 270, sauceOf(all, name));
    const list = without(cut(foods), ['citrus', 'grain', 'leaf', 'shred']).slice(0, 5);
    scatter(p, list.length ? list : [CHICKEN], disc(p, 232), list.length > 2 ? 0.7 : 1.2);
    // Everything in it sits a little below the surface.
    p.c.globalAlpha = 0.2; p.circle(MID, MID, 268); p.c.fillStyle = sauceOf(all, name); p.c.fill(); p.c.globalAlpha = 1;
    if (/cream|coconut|yogurt/.test(all)) { swirl(p, 280, 165); swirl(p, 480, 150); }
    scatter(p, only(foods, ['shred']), disc(p, 100), 0.9);
    herbs(p, 30, disc(p, 245), leafy(all) || 1);
  },
  pasta(p, { foods, all, name }) {
    const sauce = sauceOf(all, name);
    const pale = sauce === '#e4d3a8';
    table(p, true); roundDish(p, pale ? DARK : WHITE, 266); pool(p, 266, sauce);
    const colours = pale ? ['#efd592', '#e8c97d'] : ['#e6bd6c', '#dcaa58', '#df9550'];
    if (/spaghetti|linguine|fettuccine|alfredo|carbonara|angel hair|noodle|lo mein|pad thai|ramen|udon|scampi|bolognese|ragu/.test(all)) {
      const { c } = p;
      for (let i = 0; i < 150; i += 1) { // loose nests of strands
        const [x, y] = p.inDisc(130); const r = p.between(40, 108); const a = p.rnd() * TAU;
        const col = p.pick(colours);
        c.beginPath(); c.ellipse(x, y, r, r * p.between(0.6, 0.95), a, 0, p.between(2, 4.6)); c.lineCap = 'round';
        c.lineWidth = 11; p.shadow(6, 3, 0.45); c.strokeStyle = shade(col, -0.2); c.stroke(); p.noShadow();
        c.lineWidth = 8; c.strokeStyle = col; c.stroke(); c.lineWidth = 2; c.strokeStyle = shade(col, 0.3); c.stroke();
      }
    } else scatter(p, [[null, /\bmac\b|macaroni/.test(all) ? 'strip' : 'tube', /\bmac\b|macaroni/.test(all) ? 30 : 31, colours, 120]], disc(p, 252));
    const list = without(cut(foods), ['grain', 'citrus']).slice(0, 3);
    scatter(p, list, disc(p, 215), 0.6, 0.95);
    herbs(p, 34, disc(p, 240), leafy(all) || 1);
  },
  segments(p, { foods }) {
    table(p, false); roundDish(p, DARK, 268);
    const { c } = p;
    let list = cut(foods).filter((f) => !['citrus', 'egg'].includes(f[1])).slice(0, 5);
    if (!list.includes(RICE)) list = [RICE, ...list].slice(0, 5);
    if (list.length < 3) list = [...list, ...DEFAULT_FOODS].slice(0, 4);
    const start = p.rnd() * TAU;
    list.forEach(([, shape, size, colours, n], i) => {
      const a = start + (i / list.length) * TAU; const step = TAU / list.length;
      c.save(); c.beginPath(); c.moveTo(MID, MID); c.arc(MID, MID, 268, a, a + step); c.closePath(); c.clip();
      c.fillStyle = shade(colours[0], shape === 'grain' ? -0.1 : -0.35); c.fillRect(0, 0, SIZE, SIZE);
      const count = Math.max(n * 1.5, 34000 / (size * size * list.length) * 5);
      for (let k = 0; k < Math.min(count, 190); k += 1) {
        const t = a + p.between(0.02, 0.98) * step; const d = Math.sqrt(p.rnd()) * 262;
        piece(p, shape, MID + Math.cos(t) * d, MID + Math.sin(t) * d, size, p.pick(colours));
      }
      c.restore();
    });
    scatter(p, only(foods, ['citrus', 'egg']), disc(p, 110), 0.5);
    herbs(p, 26, disc(p, 245));
  },
  skillet(p, { foods, all }) {
    table(p, false);
    const { c } = p;
    p.place(MID, MID, Math.PI * 0.25, () => { p.box(290, -34, 280, 68, 30); p.shadow(30, 14, 0.5); c.fillStyle = '#23272b'; c.fill(); p.noShadow(); });
    roundDish(p, '#272c30', 288, '#1b1e20');
    const list = cut(foods);
    if (list.includes(RICE)) { p.circle(MID, MID, 256); c.fillStyle = /soy sauce|fried rice/.test(all) ? '#c99a5a' : '#e2dcc8'; c.fill(); }
    const rest = without(list, ['grain', 'citrus', 'egg']).slice(0, 5);
    if (list.includes(RICE)) scatter(p, [[null, 'grain', 13, /soy sauce|fried rice/.test(all) ? ['#e2bf83', '#d6ac6a', '#edd3a0'] : RICE[3], 420]], disc(p, 256));
    scatter(p, rest.length ? rest : [CHICKEN, ...DEFAULT_FOODS], disc(p, 246), rest.length > 3 ? 0.95 : 1.5);
    scatter(p, only(list, ['citrus', 'egg']), disc(p, 170), 1);
    herbs(p, 32, disc(p, 245), leafy(all) / 2);
  },
  salad(p, { foods, all }) {
    table(p, true); roundDish(p, WHITE, 272);
    scatter(p, [[null, 'leaf', 58, ['#4f8a34', '#6fa646', '#86b957', '#3f7430'], 105]], disc(p, 262));
    const list = without(cut(foods), ['leaf']).slice(0, 5);
    scatter(p, list.length ? list : FOODS.filter((f) => /cherry\|grape|zucchini/.test(f[0].source)), disc(p, 235), 0.8);
    herbs(p, 14, disc(p, 235), leafy(all) / 2);
  },
  bake(p, { foods, all, name }) {
    const { c } = p;
    table(p, true); rectDish(p, WHITE, shade(sauceOf(all, name), -0.05), 60, 110, 660, 560);
    const area = (size) => [p.between(100 + size, 680 - size), p.between(150 + size, 630 - size)];
    if (/enchilada/.test(name)) for (let i = 0; i < 6; i += 1) {
      p.place(150 + i * 96, MID, 0, () => { p.box(-41, -210, 82, 420, 36); p.shadow(12, 6, 0.5); c.fillStyle = p.lit(60, '#d9a254', 0); c.fill(); p.noShadow(); });
      p.box(112 + i * 96, 250, 76, 280, 26); c.fillStyle = shade(sauceOf(all, name), 0.05); c.fill();
    }
    const sweet = /cobbler|crisp\b/.test(name);
    scatter(p, without(cut(foods), ['shred', 'grain', 'citrus', 'leaf']).slice(0, 4), area, 0.8);
    const tater = /tater tot/.test(name);
    if (tater) scatter(p, [[null, 'bean', 32, ['#cf8f38', '#dca048'], 130]], area);
    else if (!sweet) scatter(p, [[null, 'shred', 34, ['#f0b84c', '#f5cd74', '#f7e0a4'], 260]], area);
    else scatter(p, [[null, 'crumb', 24, ['#d3a05a', '#c08a44', '#e0b878'], 150]], area);
    if (!tater) for (let i = 0; i < 26; i += 1) { const [x, y] = area(30); c.beginPath(); c.ellipse(x, y, p.between(10, 34), p.between(8, 20), p.rnd() * 3, 0, TAU); c.fillStyle = 'rgba(140,66,16,.26)'; c.fill(); } // browned spots
    if (!sweet) herbs(p, 40, area, leafy(all));
  },
  pizza(p, { foods, all }) {
    const { c } = p;
    table(p, true);
    p.circle(MID, MID, 325); p.shadow(46, 20, 0.6); c.fillStyle = '#c98a45'; c.fill(); p.noShadow();
    p.place(MID, MID, 0, () => { p.circle(0, 0, 325); c.fillStyle = p.lit(325, '#d59a52', 0); c.fill(); });
    for (let i = 0; i < 40; i += 1) { const a = p.rnd() * TAU; c.beginPath(); c.ellipse(MID + Math.cos(a) * 304, MID + Math.sin(a) * 304, p.between(8, 24), p.between(6, 11), a + 1.57, 0, TAU); c.fillStyle = 'rgba(110,52,14,.3)'; c.fill(); }
    p.circle(MID, MID, 282); c.fillStyle = /pesto/.test(all) ? '#7f9440' : '#b23a1c'; c.fill();
    scatter(p, [[null, 'shred', 38, ['#f6dd9c', '#f3cf7c', '#faeabf'], 330]], disc(p, 292));
    const list = without(cut(foods), ['shred', 'citrus', 'grain']).slice(0, 4);
    scatter(p, list.length ? list : [FOODS.find((f) => /pepperoni/.test(f[0].source))], disc(p, 262), list.length > 2 ? 0.7 : 1);
    c.lineWidth = 5; c.strokeStyle = 'rgba(70,30,10,.5)';
    for (let i = 0; i < 4; i += 1) { const a = 0.2 + i * (Math.PI / 4); c.beginPath(); c.moveTo(MID + Math.cos(a) * 324, MID + Math.sin(a) * 324); c.lineTo(MID - Math.cos(a) * 324, MID - Math.sin(a) * 324); c.stroke(); }
    herbs(p, 26, disc(p, 260), leafy(all) || 1);
  },
  wedges(p, { foods, all }) {
    const { c } = p;
    table(p, true); roundDish(p, WHITE, 280);
    const start = p.rnd() * TAU;
    for (let i = 0; i < 4; i += 1) {
      const a = start + i * (TAU / 4);
      p.place(MID + Math.cos(a) * 18, MID + Math.sin(a) * 18, a, () => {
        const wedge = (r) => { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, -0.68, 0.68); c.closePath(); c.lineJoin = 'round'; };
        wedge(238); p.shadow(18, 9, 0.5); c.fillStyle = '#e39a22'; c.fill(); p.noShadow(); // cheese at the edge
        for (let k = 0; k < 9; k += 1) { const t = p.between(-0.6, 0.6); const f = p.pick(without(cut(foods), ['citrus', 'shred']).concat([[null, 'shred', 26, ['#f0b03a']]])); piece(p, f[1], Math.cos(t) * 232, Math.sin(t) * 232, Math.min(f[2], 17), p.pick(f[3])); }
        wedge(226); p.shadow(8, 4, 0.4); c.fillStyle = p.lit(230, '#dfae66', a, 0.5); c.fill(); p.noShadow();
        c.clip();
        for (let k = 0; k < 15; k += 1) { const t = p.between(-0.55, 0.55); const d = p.between(60, 205); c.beginPath(); c.ellipse(Math.cos(t) * d, Math.sin(t) * d, p.between(7, 20), p.between(6, 13), p.rnd() * 3, 0, TAU); c.fillStyle = 'rgba(125,66,20,.42)'; c.fill(); }
      });
    }
    herbs(p, 34, disc(p, 268), leafy(all) / 2);
  },
  tacos(p, { foods, all }) {
    const { c } = p;
    table(p, true); roundDish(p, WHITE, 280);
    const list = without(cut(foods), ['citrus', 'grain']).slice(0, 5);
    const fill = list.length ? list : FOODS.filter((f) => /ground \(|spinach|cheddar|^tomato/.test(f[0].source));
    const tilt = p.between(-0.25, 0.25);
    for (let i = 0; i < 3; i += 1) {
      p.place(MID + (i - 1) * Math.sin(-tilt) * 150, MID + (i - 1) * 150, tilt, () => {
        const w = i === 1 ? 232 : 196;
        c.beginPath(); c.ellipse(0, -16, w, 62, 0, 0, TAU); p.shadow(20, 10, 0.5); c.fillStyle = '#cf9a48'; c.fill(); p.noShadow(); // back of the shell
        for (let k = 0; k < 64; k += 1) { const f = p.pick(fill); const x = p.between(-0.86, 0.86) * w; piece(p, f[1], x, -14 + p.between(-34, 34) * Math.sqrt(1 - (x / w) ** 2), Math.min(f[2], 24), p.pick(f[3])); }
        c.beginPath(); c.ellipse(0, 12, w, 62, 0, 0, Math.PI); c.quadraticCurveTo(0, 40, w, 12); c.closePath(); p.shadow(8, -3, 0.35); c.fillStyle = p.lit(130, '#e2b264', tilt, 0.7); c.fill(); p.noShadow(); // front
        c.clip();
        for (let k = 0; k < 16; k += 1) { c.beginPath(); c.ellipse(p.between(-w, w), p.between(30, 72), p.between(5, 14), p.between(3, 8), 0, 0, TAU); c.fillStyle = 'rgba(125,66,20,.3)'; c.fill(); }
      });
    }
    if (/lime|lemon/.test(all)) [[MID - 215, MID + 130], [MID + 215, MID - 130]].forEach(([x, y]) => piece(p, 'citrus', x, y, 36, /lime/.test(all) ? '#a3c23c' : '#f0d232'));
    herbs(p, 32, disc(p, 262));
  },
  sushi(p) {
    const { c } = p;
    table(p, false); rectDish(p, '#30373c', '#1f2325', 60, 60, 660, 660);
    const FISH = ['#ee8457', '#f0905f', '#c93a3a', '#f2b64a'];
    const tilt = p.between(-0.12, 0.12);
    p.place(MID, MID, tilt, () => {
      for (let row = 0; row < 2; row += 1) for (let i = 0; i < 4; i += 1) { // rolls, cut side up
        const x = -204 + i * 136; const y = row ? 200 : 70;
        p.circle(x, y, 60); p.shadow(16, 8, 0.55); c.fillStyle = '#1d2a22'; c.fill(); p.noShadow();
        p.circle(x, y, 53); c.fillStyle = '#ece8db'; c.fill();
        for (let k = 0; k < 60; k += 1) { const a = p.rnd() * TAU; const d = p.between(24, 48); piece(p, 'grain', x + Math.cos(a) * d, y + Math.sin(a) * d, 9, p.pick(['#fbf9f1', '#f1ede0'])); }
        const fish = FISH[(i + row) % 3];
        p.box(x - 22, y - 20, 25, 40, 8); c.fillStyle = p.lit(26, fish, 0, 0.6); c.fill();
        p.box(x + 4, y - 20, 19, 19, 6); c.fillStyle = '#a9c45c'; c.fill();
        p.box(x + 4, y + 1, 19, 19, 6); c.fillStyle = row ? '#7fae48' : '#f2b64a'; c.fill();
      }
      for (let i = 0; i < 3; i += 1) { // rice with fish on top
        const x = -178 + i * 178; const colour = FISH[i === 1 ? 2 : i];
        p.box(x - 72, -218, 144, 92, 34); p.shadow(16, 9, 0.5); c.fillStyle = '#efebdf'; c.fill(); p.noShadow();
        for (let k = 0; k < 44; k += 1) piece(p, 'grain', x + p.between(-60, 60), -172 + p.between(-34, 38), 10, p.pick(['#fbf9f1', '#e6e1d2']));
        p.box(x - 80, -230, 160, 80, 32); p.shadow(10, 5, 0.45); c.fillStyle = p.lit(80, colour, tilt); c.fill(); p.noShadow();
        c.save(); p.box(x - 80, -230, 160, 80, 32); c.clip(); c.lineWidth = 5; c.strokeStyle = 'rgba(255,238,220,.42)';
        for (let k = -4; k < 5; k += 1) { c.beginPath(); c.moveTo(x + k * 30 - 24, -236); c.quadraticCurveTo(x + k * 30 + 12, -190, x + k * 30 - 6, -144); c.stroke(); }
        c.restore();
      }
    });
    for (let i = 0; i < 26; i += 1) piece(p, 'bean', ...p.inDisc(250), 4, p.pick(['#f3e3bd', '#2b2624']));
  },
  rolls(p, { foods, all }) {
    const { c } = p;
    table(p, true); roundDish(p, WHITE, 280);
    const list = without(cut(foods), ['citrus']).slice(0, 5);
    const fill = list.length ? list : [RICE, ...FOODS.filter((f) => /black beans|cheddar|^tomato/.test(f[0].source))];
    const tilt = p.between(-0.5, -0.2);
    [-92, 92].forEach((y, i) => p.place(MID, MID, tilt, () => {
      p.box(-205 + i * 24, y - 74, 385, 148, 62); p.shadow(20, 10, 0.5); c.fillStyle = p.lit(170, '#e2bd80', tilt, 0.6); c.fill(); p.noShadow();
      c.save(); p.box(-205 + i * 24, y - 74, 385, 148, 62); c.clip();
      for (let k = 0; k < 20; k += 1) { c.beginPath(); c.ellipse(p.between(-190, 90), y + p.between(-62, 62), p.between(8, 26), p.between(5, 13), 0, 0, TAU); c.fillStyle = 'rgba(125,66,20,.3)'; c.fill(); }
      c.restore();
      const x = 168 + i * 24; // the cut end
      c.beginPath(); c.ellipse(x, y, 44, 74, 0, 0, TAU); c.fillStyle = '#efd5a4'; c.fill();
      c.save(); c.beginPath(); c.ellipse(x, y, 35, 63, 0, 0, TAU); c.clip(); c.fillStyle = '#5a3421'; c.fillRect(x - 60, y - 80, 120, 160);
      for (let k = 0; k < 46; k += 1) { const f = p.pick(fill); piece(p, f[1], x + p.between(-34, 34), y + p.between(-62, 62), Math.min(f[2], 15), p.pick(f[3])); }
      c.restore();
    }));
    herbs(p, 30, disc(p, 262), leafy(all) / 2);
  },
  burger(p, { foods, all }) {
    const { c } = p;
    table(p, true); roundDish(p, WHITE, 280);
    for (let i = 0; i < 26; i += 1) { // fries
      p.place(MID + 135 + p.between(-58, 58), MID + p.between(-150, 150), p.between(0, 3), () => { p.box(-62, -9, 124, 18, 4); p.shadow(8, 4, 0.45); c.fillStyle = p.lit(20, p.pick(['#e6b248', '#dca238', '#efc262']), 0); c.fill(); p.noShadow(); });
    }
    const x = MID - 70; const y = MID;
    for (let i = 0; i < 22; i += 1) { const a = (i / 22) * TAU; piece(p, 'leaf', x + Math.cos(a) * 158, y + Math.sin(a) * 158, 44, p.pick(['#6fa646', '#86b957', '#5c9639']), a + 1.57); }
    without(cut(foods), ['leaf', 'grain', 'chunk', 'citrus']).slice(0, 3).forEach((f) => { for (let i = 0; i < 9; i += 1) { const a = p.rnd() * TAU; piece(p, f[1], x + Math.cos(a) * 158, y + Math.sin(a) * 158, Math.min(f[2], 26), p.pick(f[3])); } });
    if (/cheese|cheddar/.test(all)) p.place(x, y, 0.5, () => { p.box(-128, -128, 256, 256, 14); p.shadow(8, 4, 0.4); c.fillStyle = '#eda42c'; c.fill(); p.noShadow(); });
    const g = c.createRadialGradient(x - 50, y - 60, 20, x, y, 160);
    g.addColorStop(0, '#e2a358'); g.addColorStop(0.6, '#c97f35'); g.addColorStop(1, '#955019');
    p.circle(x, y, 154); p.shadow(20, 10, 0.55); c.fillStyle = g; c.fill(); p.noShadow();
    for (let i = 0; i < 60; i += 1) piece(p, 'bean', ...p.inDisc(122, x, y), 7, '#f3e3bd');
  },
  rounds(p, { foods, name }) {
    const { c } = p;
    const cookie = /cookie|biscuit/.test(name);
    table(p, true); roundDish(p, WHITE, 280);
    const bits = foods.filter((f) => ['ball', 'crumb', 'bean', 'coin'].includes(f[1])).slice(0, 2);
    const start = p.rnd() * TAU;
    const spots = cookie || !/pancake/.test(name) ? [...[0, 1, 2, 3, 4].map((i) => [MID + Math.cos(start + i * 1.257) * 158, MID + Math.sin(start + i * 1.257) * 158, 92]), [MID, MID, 92]] : [[MID + 16, MID + 14, 196], [MID - 14, MID + 4, 190], [MID + 4, MID - 8, 186]];
    spots.forEach(([x, y, r]) => {
      const g = c.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.1, x, y, r);
      g.addColorStop(0, cookie ? '#dcae6c' : '#c98338'); g.addColorStop(0.8, cookie ? '#c98f4a' : '#bd7430'); g.addColorStop(1, cookie ? '#a56c30' : '#ecc688');
      p.circle(x, y, r); p.shadow(16, 8, 0.5); c.fillStyle = g; c.fill(); p.noShadow();
      if (cookie) bits.forEach((f) => { for (let k = 0; k < 9; k += 1) piece(p, f[1], ...p.inDisc(r * 0.75, x, y), Math.min(f[2], 15), p.pick(f[3])); });
    });
    if (/pancake/.test(name)) {
      p.box(MID - 30, MID - 36, 60, 56, 10); p.shadow(8, 4, 0.4); c.fillStyle = '#f7dc84'; c.fill(); p.noShadow();
      scatter(p, bits, disc(p, 190), 0.9, 1.1);
    } else if (!cookie) herbs(p, 30, disc(p, 262));
  },
};

export function drawDish(recipe, take = 0) {
  const dish = read(recipe);
  const p = painter(`${dish.name}#${take}`);
  LAYOUTS[dish.layout](p, dish);
  finish(p);
  return p.canvas.toDataURL('image/jpeg', 0.8);
}
