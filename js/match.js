// APP FILE: the swipe, deck and rating rules. Pure functions, used by the Worker (worker/src/swipe.js) and by preview mode,
// so both always agree. No DOM, no state, no network.
//
//   vote: 0 = not this week, 1 = sounds good, 2 = super like
//   A match is a yes (1 or 2) from two different people.
import { offDeck } from './tags.js';

export const SUPER_PER_WEEK = 1; // super likes each person gets
export const MAX_PICKS = 10;      // recipes each person may pick before the deck is dealt
export const DEFAULT_LIMIT = 4;  // dinners a week, until someone changes it

// votes: [{ recipeId, voter, vote, at }] -> matches, best first: most super likes, then earliest match.
export function matches(votes) {
  const by = new Map();
  for (const v of votes) {
    if (v.vote < 1) continue;
    const m = by.get(v.recipeId) || { recipeId: v.recipeId, yes: 0, supers: 0, at: '' };
    m.yes += 1;
    if (v.vote === 2) m.supers += 1;
    if (String(v.at) > m.at) m.at = String(v.at);
    by.set(v.recipeId, m);
  }
  return [...by.values()].filter((m) => m.yes >= 2)
    .sort((a, b) => b.supers - a.supers || a.at.localeCompare(b.at) || a.recipeId - b.recipeId);
}

// What should change on this week's menu. plan: [{ id, recipeId, day, via }], via 'match' when swiping added it.
//  - A free spot goes to the best waiting match.
//  - On a full week, a match with more super likes takes the spot of the weakest swiped meal.
//  - Meals added by hand, or already given a day, are never bumped.
// -> { add: [recipeId], drop: [planId], bumped: [[inRecipeId, outRecipeId]], backups: [recipeId] }
export function settle({ plan, votes, limit }) {
  const ranked = matches(votes);
  const rank = new Map(ranked.map((m, i) => [m.recipeId, i]));
  const loose = (p) => p.via === 'match' && p.day == null;
  const drop = plan.filter((p) => loose(p) && !rank.has(p.recipeId)).map((p) => p.id); // a yes was taken back
  let week = plan.filter((p) => !drop.includes(p.id));
  const add = [];
  const bumped = [];
  for (const m of ranked) {
    if (week.some((p) => p.recipeId === m.recipeId)) continue;
    if (week.length >= limit) {
      const weakest = week.filter(loose).sort((a, b) => rank.get(b.recipeId) - rank.get(a.recipeId))[0];
      if (!weakest || ranked[rank.get(weakest.recipeId)].supers >= m.supers) continue;
      week = week.filter((p) => p !== weakest);
      if (weakest.id == null) add.splice(add.indexOf(weakest.recipeId), 1); else drop.push(weakest.id);
      bumped.push([m.recipeId, weakest.recipeId]);
    }
    week.push({ id: null, recipeId: m.recipeId, day: null, via: 'match' });
    add.push(m.recipeId);
  }
  const onMenu = new Set(week.map((p) => p.recipeId));
  return { add, drop, bumped, backups: ranked.map((m) => m.recipeId).filter((id) => !onMenu.has(id)) };
}

// ---------- Ratings ----------

// ratings: [{ who, name, stars, cleanup }] -> averages. stars 1-5; cleanup 1 easy, 2 medium, 3 hard; null = not rated.
export function summary(ratings = []) {
  const avg = (k) => { const n = ratings.map((r) => r[k]).filter(Boolean); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
  const stars = avg('stars');
  const cleanup = avg('cleanup');
  return { stars: stars && Math.round(stars * 10) / 10, cleanup: cleanup && Math.round(cleanup) };
}

// ---------- The week's deck ----------

export const DECK_SIZE = 20;   // cards a week, the same ones for both people, picks included; "Show more" adds this many again
const NEW_FIRST = 12;          // most new recipes that may go ahead of old favorites
const PASS_WEEKS = 3;          // passed by both this many weeks running...
const PASS_REST = 4;           // ...and it sits out this many weeks
const LOW_STARS = 2;           // averaging this or less keeps a recipe out of the deck

// recipes: [{ id, tags, carry, seen, passes, lastWeek, backWeek, ratings }]. Every phone gets the same order.
// Sides, desserts and anything tagged Not dinner are left out (offDeck in js/tags.js).
// 1. last week's backups  2. recipes not swiped by both yet, oldest first
// 3. the rest: better rated and longer since you had it come first, with a little weekly shuffle
export function deckOrder(recipes, week) {
  const stars = new Map(recipes.map((r) => [r.id, summary(r.ratings).stars]));
  const ok = recipes.filter((r) => !offDeck(r) && (r.backWeek || 0) <= week && !(stars.get(r.id) <= LOW_STARS && stars.get(r.id)));
  const shuffle = (id) => ((id * 7919 + week * 104729) % 1009) / 1009;
  const score = (r) => (stars.get(r.id) ?? 3.5) + Math.min(r.lastWeek ? week - r.lastWeek : 8, 8) * 0.2 + shuffle(r.id);
  const byId = (a, b) => a.id - b.id;
  const carry = ok.filter((r) => r.carry).sort(byId);
  const fresh = ok.filter((r) => !r.carry && !r.seen).sort(byId);
  const rest = ok.filter((r) => !r.carry && r.seen).sort((a, b) => score(b) - score(a) || a.id - b.id);
  return [...carry, ...fresh.slice(0, NEW_FIRST), ...rest, ...fresh.slice(NEW_FIRST)].map((r) => r.id);
}

// "Start a new week": what each recipe should remember. Returns the new week number and the recipes' new fields.
export function rollover({ recipes, plan, votes, limit, week }) {
  if (!plan.length && !votes.length) return { week, recipes: [] }; // nothing happened: a second tap changes nothing
  const next = week + 1;
  const onMenu = new Set(plan.map((p) => p.recipeId));
  const backups = new Set(settle({ plan, votes, limit }).backups);
  return {
    week: next,
    recipes: recipes.map((r) => {
      const mine = votes.filter((v) => v.recipeId === r.id);
      const out = { id: r.id, carry: backups.has(r.id), seen: Boolean(r.seen || onMenu.has(r.id) || mine.length >= 2), passes: r.passes || 0, lastWeek: r.lastWeek || 0, backWeek: r.backWeek || 0 };
      if (onMenu.has(r.id)) { out.lastWeek = week; out.backWeek = next + 1; out.passes = 0; } // had it: sits out one week
      else if (mine.some((v) => v.vote > 0)) out.passes = 0;
      else if (mine.length >= 2) {
        out.passes += 1;
        if (out.passes >= PASS_WEEKS) { out.passes = 0; out.backWeek = next + PASS_REST; }
      }
      return out;
    }),
  };
}

// The cards for the week, dealt once the second person has picked: every recipe someone picked, then the best of
// deckOrder() until there are DECK_SIZE. Shuffled, so where a card sits says nothing about who picked it; last
// week's backups still come first. With `have` (the deck so far) it deals DECK_SIZE more instead.
export function dealDeck({ recipes, plan, votes, week, have = [], random = Math.random }) {
  const out = new Set([...have, ...plan.map((p) => p.recipeId)]);
  const picked = recipes.map((r) => r.id).filter((id) => !out.has(id) && votes.some((v) => v.recipeId === id && v.vote > 0));
  const rest = fillers({ recipes, plan, votes, week, have }).slice(0, Math.max(0, DECK_SIZE - picked.length));
  const cards = [...picked, ...rest];
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const carry = new Set(recipes.filter((r) => r.carry).map((r) => r.id));
  return [...cards.filter((id) => carry.has(id)), ...cards.filter((id) => !carry.has(id))];
}
const fillers = ({ recipes, plan, votes, week, have }) => deckOrder(recipes, week)
  .filter((id) => !have.includes(id) && !plan.some((p) => p.recipeId === id) && !votes.some((v) => v.recipeId === id));

// What one person may see. Other people's votes stay hidden until there's a match, or until everyone has
// been through the whole deck and the week still has room: then `together` lists what only one of you liked.
// round: { host, hostName, picks, status, deck } or null when nobody has started the week.
export function viewFor({ recipes, plan, votes, limit, me, week, round }) {
  const onMenu = new Set(plan.map((p) => p.recipeId));
  const exists = new Set(recipes.map((r) => r.id));
  const open = round?.status === 'open';
  // Tagged as a side or dessert after the deck was dealt: gone from it, unless someone picked it or already swiped it.
  const off = new Set(recipes.filter((r) => offDeck(r) && !votes.some((v) => v.recipeId === r.id)).map((r) => r.id));
  const deck = open ? round.deck.filter((id) => exists.has(id) && !onMenu.has(id) && !off.has(id)) : [];
  const voters = [...new Set(votes.map((v) => v.voter))];
  const done = (who) => deck.every((id) => votes.some((v) => v.recipeId === id && v.voter === who));
  const allDone = open && voters.length >= 2 && voters.every(done);
  const { backups } = settle({ plan, votes, limit });
  const liked = (id) => votes.some((v) => v.recipeId === id && v.vote > 0);
  const mine = votes.filter((v) => v.voter === me);
  return {
    limit, week, backups, allDone, deck,
    round: round ? { status: round.status, host: round.hostName, mine: round.host === me, picked: round.picks.length } : { status: 'none' },
    more: open ? fillers({ recipes, plan, votes, week, have: round.deck }).length : 0,
    mine: Object.fromEntries(mine.map((v) => [v.recipeId, v.vote])),
    // Matches this person hasn't been shown yet, oldest first.
    unseen: matches(votes).filter((m) => mine.some((v) => v.recipeId === m.recipeId && v.vote > 0 && !v.seen)).sort((a, b) => a.at.localeCompare(b.at)).map((m) => m.recipeId),
    together: allDone && plan.length < limit ? deck.filter((id) => liked(id) && !backups.includes(id)) : [],
  };
}
