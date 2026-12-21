// APP FILE: the rules for "Don't feel like cooking?". Pure functions, used by the Worker (worker/src/tonight.js) and by
// preview mode, so both always agree. No DOM, no state, no network. Nothing here touches the weekly recipe swipe (js/match.js).
//
//   night: { night, mode, host, hostName, picks[], status 'invited' | 'open', deck[], dropped[], winner } or null
//   votes: [{ placeId, voter, vote }]   0 = no, 1 = yes. A pick counts as a yes.
//   The first place two people say yes to wins the night.
export const MAX_TONIGHT = 3;  // places each person may pick before the deck is dealt
export const TONIGHT_DECK = 10; // about how many cards a night, picks included
const RECENT = 14;              // days a place counts as "had recently", so it goes near the end

export const AWAY = [5, 10, 15, 30]; // minutes away
export const WAYS = ['Takeout', 'Delivery', 'Dine in'];
export const MODES = { any: 'Either', in: 'Eating in', out: 'Going out' };

// The night's date on this phone, YYYY-MM-DD. It runs until 4 am, so a late swipe still belongs to the same night.
export function nightOf(at = new Date()) {
  const d = new Date(at.getTime() - 4 * 3600e3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Does a place suit the kind of night? One with nothing ticked suits every kind.
export function fits(place, mode) {
  const ways = place.ways || [];
  if (!ways.length || mode === 'any') return true;
  return mode === 'out' ? ways.includes('Dine in') : ways.includes('Takeout') || ways.includes('Delivery');
}

// A typed or pasted ordering link, tidied: "thaibasil.com/order" -> "https://thaibasil.com/order".
// '' when left empty, null when it isn't a web address.
export function tidyLink(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw) ? raw : `https://${raw}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username && u.href.length <= 1000 ? u.href : null;
  } catch { return null; }
}

function shuffled(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Everyone's picks first, so each gets a fair shot, then others that suit the night. Places had lately go last.
export function dealTonight({ places, votes, mode, night, random = Math.random }) {
  const picked = places.filter((p) => votes.some((v) => v.placeId === p.id && v.vote > 0));
  const since = (p) => (p.lastOn ? (Date.parse(night) - Date.parse(p.lastOn)) / 864e5 : Infinity);
  const rest = shuffled(places.filter((p) => !picked.includes(p) && fits(p, mode)), random);
  const filler = [...rest.filter((p) => since(p) > RECENT), ...rest.filter((p) => since(p) <= RECENT).sort((a, b) => since(b) - since(a))];
  return [...shuffled(picked, random), ...filler.slice(0, Math.max(0, TONIGHT_DECK - picked.length))].map((p) => p.id);
}

const yeses = (votes, id) => votes.filter((v) => v.placeId === id && v.vote > 0).length;
const left = ({ night, places }) => places.map((p) => p.id).filter((id) => !night.dropped.includes(id));

// Places two people want that haven't been turned down tonight.
export const agreed = (d) => left(d).filter((id) => yeses(d.votes, id) >= 2);

// Has everyone been through the whole deck?
export function allDone(d) {
  if (d.night?.status !== 'open') return false;
  const cards = left(d).filter((id) => d.night.deck.includes(id));
  const voters = [...new Set(d.votes.map((v) => v.voter))];
  return voters.length >= 2 && voters.every((who) => cards.every((id) => d.votes.some((v) => v.placeId === id && v.voter === who)));
}

// What "Pick for us" may choose from: your own picks while you wait, or what anyone liked once you've all finished.
export function choices(d, me) {
  if (!d.night || d.night.winner) return [];
  if (d.night.status === 'invited') return d.night.host === me ? left(d).filter((id) => d.votes.some((v) => v.placeId === id && v.voter === me && v.vote > 0)) : [];
  return allDone(d) ? left(d).filter((id) => yeses(d.votes, id) > 0) : [];
}

// What one person may see. Who liked what stays hidden; `liked` arrives only once everyone has finished.
export function viewTonight({ night, votes, places, me }) {
  if (!night) return { status: 'none', deck: [], mine: {}, liked: [], winner: null };
  const d = { night, votes, places };
  const winner = places.some((p) => p.id === night.winner) ? night.winner : null;
  const ok = left(d);
  return {
    night: night.night, status: night.status, mode: night.mode, host: night.hostName, hosting: night.host === me, picked: night.picks.length,
    deck: night.deck.filter((id) => ok.includes(id)),
    mine: Object.fromEntries(votes.filter((v) => v.voter === me).map((v) => [v.placeId, v.vote])),
    winner, matched: winner != null && yeses(votes, winner) >= 2,
    allDone: allDone(d), liked: allDone(d) ? choices(d, me) : [],
  };
}
