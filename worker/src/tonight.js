// APP FILE: "Don't feel like cooking?", a quick swipe over the group's own places. The rules are in js/tonight.js.
//
//   POST   /api/tonight          {pin, night, picks: [placeId], mode, addedBy, endpoint?}
//                                first person: starts it and invites. Second person: joins, and the deck is dealt.
//   POST   /api/tonight/remind   {pin, night, addedBy, endpoint?}            the host only
//   POST   /api/tonight/vote     {pin, night, placeId, vote, addedBy, ...}   vote 0, 1, or null (undo)
//   POST   /api/tonight/pick     {pin, night, placeId?, addedBy, ...}        choose one, or let the app choose
//   POST   /api/tonight/drop     {pin, night, placeId, addedBy, ...}         "Not that one"
//   DELETE /api/tonight          {pin, night, from, addedBy}                 from: the status on the sender's screen
//
// night is the phone's own date (it runs until 4 am), because the server doesn't know the time zone.
// Only one phone can set the winner: every write that does so checks that nobody else has.
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { enter, notifyGroup } from './groups.js';
import { snapshot } from './kitchen.js';
import { MAX_TONIGHT, MODES, agreed, choices, dealTonight, fits } from '../../js/tonight.js';

const oneOf = (list) => list[Math.floor(Math.random() * list.length)];

export async function tonightRoute(m, path, request, env, ctx) {
  const what = path.match(/^\/api\/tonight(?:\/(remind|vote|pick|drop))?$/);
  if (!what || !(m === 'POST' || (m === 'DELETE' && !what[1]))) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);
  const name = norm(body.addedBy).slice(0, 24);
  const me = keyOf(name);
  if (!me) fail(400, 'Enter your name first, so the app can tell you two apart.');
  const date = String(body.night || '');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date))) fail(400, 'This app has been updated. Close it fully and open it again.');

  const reply = async (status) => json({ ok: true, ...(await snapshot(env, name)) }, status);
  const tell = (title, text) => ctx.waitUntil(notifyGroup(env, { title, body: text, url: './#tonight', tag: 'tonight' }, body.endpoint));
  const data = await tonightData(env);
  const current = data.night?.night === date ? data.night : null;
  const nameOf = (id) => data.places.find((p) => p.id === id)?.name;

  if (m === 'DELETE') {
    if (!current) return reply();
    if (current.status === 'invited' && current.host !== me && !current.winner) fail(403, `Only ${current.hostName} can cancel this.`);
    const [gone] = await env.DB.batch([
      env.DB.prepare('DELETE FROM tonight WHERE group_id = ? AND night = ? AND status = ? RETURNING group_id').bind(env.group, date, String(body.from)),
      env.DB.prepare('DELETE FROM tonight_votes WHERE place_id IN (SELECT id FROM places WHERE group_id = ?) AND NOT EXISTS (SELECT 1 FROM tonight WHERE group_id = ?)').bind(env.group, env.group),
    ]);
    if (!gone.results.length) fail(409, 'They just joined, so the deck is ready. Go ahead and swipe.');
    return reply();
  }

  if (!what[1]) return start({ env, body, data, current, date, me, name, reply, tell, nameOf });
  if (!current) fail(409, 'That was for another night. Start a new one.');

  if (what[1] === 'remind') {
    if (current.status !== 'invited' || current.host !== me || current.winner) fail(409, 'There’s no invite waiting.');
    tell(`${name} doesn’t want to cook tonight`, 'Add a pick or two, then swipe.');
    return reply();
  }

  const placeId = Number(body.placeId) || 0;

  if (what[1] === 'vote') {
    if (!nameOf(placeId)) fail(404, 'That place is no longer on your list.');
    if (![0, 1, null].includes(body.vote)) fail(400, 'That swipe didn’t register. Try again.');
    if (current.status !== 'open' || !current.deck.includes(placeId)) fail(409, 'The deck has changed. Take another look.');
    if (body.vote === null) await env.DB.prepare('DELETE FROM tonight_votes WHERE place_id = ? AND voter = ?').bind(placeId, me).run();
    else {
      await env.DB.prepare(`INSERT OR REPLACE INTO tonight_votes (place_id, voter, vote) SELECT ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM tonight WHERE group_id = ? AND night = ? AND status = 'open')`).bind(placeId, me, body.vote, env.group, date).run();
    }
    const won = await settleTonight(env, date);
    if (won) tell(`Tonight: ${nameOf(won)}`, 'You both want it.');
    return reply();
  }

  if (what[1] === 'pick') {
    const from = choices(data, me);
    if (!current.winner && !from.length) fail(409, 'There’s nothing to choose from yet.');
    if (placeId && !current.winner && !from.includes(placeId)) fail(409, 'That one’s no longer an option. Pick another.');
    if (!current.winner) {
      const id = placeId || oneOf(from);
      if (await win(env, current, id)) tell(`Tonight: ${nameOf(id)}`, placeId ? `${name} chose it.` : `${name} let the app pick.`);
    }
    return reply();
  }

  // drop
  const dropped = await env.DB.prepare("UPDATE tonight SET winner = NULL, dropped = json_insert(dropped, '$[#]', winner) WHERE group_id = ? AND night = ? AND winner = ? RETURNING status")
    .bind(env.group, date, placeId).first();
  if (dropped) {
    const next = await settleTonight(env, date);
    tell(next ? `Tonight: ${nameOf(next)}` : `Not ${nameOf(placeId)} tonight`, next ? `Instead of ${nameOf(placeId)}. You both want it.` : `${name} passed on it${dropped.status === 'open' ? '. Keep swiping' : ''}.`);
  }
  return reply();
}

async function start({ env, body, data, current, date, me, name, reply, tell, nameOf }) {
  if (current?.winner) return reply(); // already decided: show it
  if (current?.status === 'open') fail(409, 'Tonight’s deck is already set. Go ahead and swipe.');
  if (current?.host === me) return reply(); // a double tap
  const picks = [...new Set(Array.isArray(body.picks) ? body.picks : [])].filter(nameOf);
  if (picks.length > MAX_TONIGHT) fail(400, `Pick up to ${MAX_TONIGHT}.`);
  const mode = Object.hasOwn(MODES, body.mode) ? body.mode : 'any';

  // First one in is the host. If both tap at once, the database lets one in and the other joins it below.
  if (!current) {
    if (!picks.length && !data.places.some((p) => fits(p, mode))) fail(400, 'Add a place or two first.');
    const old = 'SELECT 1 FROM tonight WHERE group_id = ? AND night != ?';
    const results = await env.DB.batch([
      // Another night's swipe: remember what won, then clear it.
      env.DB.prepare('UPDATE places SET last_on = (SELECT night FROM tonight WHERE group_id = ?) WHERE id = (SELECT winner FROM tonight WHERE group_id = ? AND night != ?)').bind(env.group, env.group, date),
      env.DB.prepare(`DELETE FROM tonight_votes WHERE place_id IN (SELECT id FROM places WHERE group_id = ?) AND EXISTS (${old})`).bind(env.group, env.group, date),
      env.DB.prepare('DELETE FROM tonight WHERE group_id = ? AND night != ?').bind(env.group, date),
      env.DB.prepare('INSERT INTO tonight (group_id, night, mode, host, host_name, picks, started_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(group_id) DO NOTHING RETURNING host')
        .bind(env.group, date, mode, me, name, JSON.stringify(picks), now()),
      ...picks.map((id) => env.DB.prepare(`INSERT OR REPLACE INTO tonight_votes (place_id, voter, vote) SELECT ?, ?, 1
        WHERE EXISTS (SELECT 1 FROM tonight WHERE group_id = ? AND host = ? AND status = 'invited')`).bind(id, me, env.group, me)),
    ]);
    if (results[3].results.length) {
      tell(`${name} doesn’t want to cook tonight`, picks.length ? `They picked ${picks.length}. Add yours, then swipe.` : 'Add a pick or two, then swipe.');
      return reply(201);
    }
    data = await tonightData(env);
    if (data.night?.status !== 'invited' || data.night.host === me) return reply();
  }

  const { night } = data;
  const votes = [...data.votes.filter((v) => v.voter !== me), ...picks.map((id) => ({ placeId: id, voter: me, vote: 1 }))];
  const deck = JSON.stringify(dealTonight({ ...data, votes, mode: night.mode, night: date }));
  // The deck and this person's picks are saved together, and only if the invite is still waiting.
  const [opened] = await env.DB.batch([
    env.DB.prepare("UPDATE tonight SET status = 'open', deck = ? WHERE group_id = ? AND night = ? AND status = 'invited' AND winner IS NULL AND host = ? RETURNING group_id").bind(deck, env.group, date, night.host),
    ...picks.map((id) => env.DB.prepare(`INSERT OR REPLACE INTO tonight_votes (place_id, voter, vote) SELECT ?, ?, 1
      WHERE EXISTS (SELECT 1 FROM tonight WHERE group_id = ? AND night = ? AND status = 'open' AND deck = ?)`).bind(id, me, env.group, date, deck)),
  ]);
  if (!opened.results.length) return reply(); // canceled or decided a moment ago: show what's there now
  const won = await settleTonight(env, date);
  if (won) tell(`Tonight: ${nameOf(won)}`, 'You both picked it.');
  else tell(`${name} is in. Time to swipe`, 'The first place you both like wins.');
  return reply();
}

// Everything js/tonight.js needs, for this group.
export async function tonightData(env) {
  const [places, rows, votes] = (await env.DB.batch([
    env.DB.prepare('SELECT * FROM places WHERE group_id = ? ORDER BY name_key').bind(env.group),
    env.DB.prepare('SELECT * FROM tonight WHERE group_id = ?').bind(env.group),
    env.DB.prepare('SELECT place_id, voter, vote FROM tonight_votes WHERE place_id IN (SELECT id FROM places WHERE group_id = ?)').bind(env.group),
  ])).map((r) => r.results);
  const t = rows[0];
  return {
    places: places.map((p) => ({ id: p.id, name: p.name, cuisine: p.cuisine, price: p.price, away: p.away, ways: JSON.parse(p.ways), url: p.url, lastOn: p.last_on, addedBy: p.added_by })),
    night: t ? { night: t.night, mode: t.mode, host: t.host, hostName: t.host_name, picks: JSON.parse(t.picks), status: t.status, deck: JSON.parse(t.deck), dropped: JSON.parse(t.dropped), winner: t.winner } : null,
    votes: votes.map((v) => ({ placeId: v.place_id, voter: v.voter, vote: v.vote })),
  };
}

// If two people want the same place, it wins. Returns its id only on the phone whose write decided it.
async function settleTonight(env, date) {
  const data = await tonightData(env);
  if (data.night?.night !== date || data.night.status !== 'open' || data.night.winner) return null;
  const both = agreed(data);
  if (!both.length) return null;
  const id = oneOf(both);
  return (await win(env, data.night, id)) ? id : null;
}
const win = (env, night, id) => env.DB.prepare('UPDATE tonight SET winner = ? WHERE group_id = ? AND night = ? AND status = ? AND winner IS NULL AND dropped = ? RETURNING winner')
  .bind(id, env.group, night.night, night.status, JSON.stringify(night.dropped)).first();
