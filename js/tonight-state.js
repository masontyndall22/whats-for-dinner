// APP FILE: the group's places and tonight's swipe over them. Same pattern as state.js, which owns load() and write().
//
// places:  [{ id, name, cuisine, price 1-3 or null, away (minutes) or null, ways[], url, lastOn }]
// tonight: what js/tonight.js viewTonight() returns, or null when the server hasn't been updated for this yet.
import { get, set } from './store.js';
import { write, load, isLive, pendingPlaces, previewLikes as likes, recipeById } from './state.js';
import { agreed, choices, dealTonight, nightOf, viewTonight } from './tonight.js';
import { keyOf } from './format.js';

const NONE = viewTonight({ night: null });
// Yesterday's swipe is over: it reads as "nothing started".
export const tonight = () => { const t = get().tonight; return t && t.status !== 'none' && t.night !== nightOf() ? NONE : t; };
export const placeById = (id) => get().places.find((p) => p.id === id) || null;
export const placeByName = (name, exceptId) => get().places.find((p) => keyOf(p.name) === keyOf(name) && p.id !== exceptId) || null;

// ---------- Places ----------

// entry: { name, cuisine, price, away, ways, url }. Returns the id.
export async function savePlace(entry, id) {
  const clash = placeByName(entry.name, id);
  if (clash) throw new Error(`“${clash.name}” is already on your list.`);
  const newId = id || Date.now();
  const res = await write(id ? 'PUT' : 'POST', id ? `/api/places/${id}` : '/api/places', entry, ({ places }) => ({
    places: [...places.filter((p) => p.id !== id), { lastOn: '', ...placeById(id), ...entry, id: newId }].sort((a, b) => keyOf(a.name).localeCompare(keyOf(b.name))),
  }));
  return res.savedId || newId;
}
export const deletePlace = (id) => write('DELETE', `/api/places/${id}`, {}, (d) => ({
  places: d.places.filter((p) => p.id !== id), nightVotes: d.nightVotes.filter((v) => v.placeId !== id), night: d.night?.winner === id ? { ...d.night, winner: null } : d.night,
}));

// ---------- Tonight ----------
// The change functions below are preview mode only, with the pretend partner from data.json. The server does the same
// in worker/src/tonight.js.

const send = (method, path, body, change) => write(method, path, { ...body, night: nightOf() }, (d) => change({ ...d, night: d.night?.night === nightOf() ? d.night : null, nightVotes: d.night?.night === nightOf() ? d.nightVotes : [] }));
const rules = (d) => ({ night: d.night, votes: d.nightVotes, places: d.places });
const oneOf = (list) => list[Math.floor(Math.random() * list.length)];
const keep = ({ places, night, nightVotes }) => ({ places, night, nightVotes });
const settled = (d) => {
  const both = d.night && !d.night.winner ? agreed(rules(d)) : [];
  return keep(both.length ? { ...d, night: { ...d.night, winner: oneOf(both) } } : d);
};
const withVotes = (votes, voter, ids, vote = 1) => [...votes.filter((v) => v.voter !== voter || !ids.includes(v.placeId)), ...ids.map((placeId) => ({ placeId, voter, vote }))];
const open = (d) => settled({ ...d, night: { ...d.night, status: 'open', deck: dealTonight({ ...rules(d), mode: d.night.mode, night: d.night.night }) } });

// Starts the night, or joins the one that's waiting.
export const startTonight = (picks, mode) => send('POST', '/api/tonight', { picks, mode }, (d) => {
  const nightVotes = withVotes(d.nightVotes, 'me', picks);
  if (d.night?.status === 'invited') return open({ ...d, nightVotes });
  setTimeout(partnerJoins, 2500);
  const last = get().tonight; // what won on an earlier night
  const places = d.places.map((p) => (last?.winner === p.id && last.night !== nightOf() ? { ...p, lastOn: last.night } : p));
  return { places, nightVotes, night: { night: nightOf(), mode, host: 'me', hostName: get().name, picks, status: 'invited', deck: [], dropped: [], winner: null } };
});
function partnerJoins() {
  const t = tonight();
  if (isLive() || t?.status !== 'invited' || t.winner) return;
  send('', '', {}, (d) => open({ ...d, nightVotes: withVotes(d.nightVotes, 'partner', d.places.filter((p) => likes()[p.id] && !d.nightVotes.some((v) => v.placeId === p.id)).slice(0, 2).map((p) => p.id)) }));
}

export const remindTonight = () => send('POST', '/api/tonight/remind', {}, keep);
export const endTonight = () => send('DELETE', '/api/tonight', { from: tonight().status }, (d) => ({ places: d.places, night: null, nightVotes: [] }));
// No id: the app chooses.
export const pickTonight = (placeId) => send('POST', '/api/tonight/pick', { placeId }, (d) => keep({ ...d, night: { ...d.night, winner: placeId || oneOf(choices(rules(d), 'me')) || null } }));
export const dropTonight = (placeId) => send('POST', '/api/tonight/drop', { placeId }, (d) => settled({ ...d, night: { ...d.night, winner: null, dropped: [...d.night.dropped, placeId] } }));

// Cards this person still has to swipe.
export function placeDeck() {
  const t = tonight();
  return t?.status === 'open' ? t.deck.filter((id) => t.mine[id] == null).map(placeById).filter(Boolean) : [];
}

// vote: 0 no, 1 yes, null undo. Shows at once; sent one at a time, in order.
let last = Promise.resolve();
export function votePlace(placeId, vote) {
  pendingPlaces[placeId] = vote;
  set({ tonight: { ...get().tonight, mine: { ...get().tonight.mine, [placeId]: vote } } });
  const go = async () => {
    const done = () => { if (pendingPlaces[placeId] === vote) delete pendingPlaces[placeId]; };
    try {
      await write('POST', '/api/tonight/vote', { placeId, vote, night: nightOf() }, (d) => {
        done();
        let votes = d.nightVotes.filter((v) => v.voter !== 'me' || v.placeId !== placeId);
        if (vote != null) {
          votes = [...votes, { placeId, voter: 'me', vote }];
          if (!votes.some((v) => v.placeId === placeId && v.voter === 'partner')) votes.push({ placeId, voter: 'partner', vote: likes()[placeId] ? 1 : 0 });
        }
        return settled({ ...d, nightVotes: votes });
      }, done);
    } catch (e) {
      done();
      await load();
      throw e;
    }
  };
  last = last.catch(() => {}).then(go);
  return last;
}

// A dinner planned for the night you're ordering out.
export function plannedTonight() {
  const day = new Date(`${nightOf()}T12:00:00`).getDay();
  const meal = get().plan.find((p) => p.day === day);
  return meal && recipeById(meal.recipeId) ? { id: meal.id, title: recipeById(meal.recipeId).title } : null;
}
