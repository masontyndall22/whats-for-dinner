// APP FILE: starting the week's swiping. One person picks and invites, the other adds theirs, the app deals the rest.
//
//   POST   /api/round          {pin, picks: [{id, vote}], addedBy, endpoint?}   vote 1, or 2 for a super like
//                              first person: starts the invite. Second person: accepts it and the deck is dealt.
//   POST   /api/round/remind   {pin, addedBy, endpoint?}   the host only
//   DELETE /api/round          {pin, addedBy}              the host only, until it's accepted
//
// Picks are saved as ordinary votes, so a yes from the other person is a match. The rules are in js/match.js.
import { fail, json, readBody, norm, keyOf, now } from './lib.js';
import { enter, notifyGroup } from './groups.js';
import { recipesForRules, settleWeek, swipeData } from './swipe.js';
import { snapshot } from './kitchen.js';
import { dealDeck, matches, MAX_PICKS, SUPER_PER_WEEK } from '../../js/match.js';

export async function roundsRoute(m, path, request, env, ctx) {
  if (!/^\/api\/round(\/remind)?$/.test(path) || !['POST', 'DELETE'].includes(m)) return null;
  const body = await readBody(request);
  env = await enter(request, body, env);
  const name = norm(body.addedBy).slice(0, 24);
  const me = keyOf(name);
  if (!me) fail(400, 'Enter your name first, so the app can tell you two apart.');
  const reply = async (status) => json({ ok: true, ...(await snapshot(env, name)) }, status);
  const round = await env.DB.prepare('SELECT * FROM rounds WHERE group_id = ?').bind(env.group).first();

  if (m === 'DELETE') {
    if (!round) return reply();
    if (round.host !== me) fail(403, `Only ${round.host_name} can cancel this invite.`);
    const gone = await env.DB.prepare("DELETE FROM rounds WHERE group_id = ? AND status = 'invited' RETURNING picks").bind(env.group).first();
    if (!gone) fail(409, 'They’ve already joined, so the deck is set. Go ahead and swipe.');
    await env.DB.prepare('DELETE FROM votes WHERE voter = ? AND recipe_id IN (SELECT r.id FROM recipes r JOIN json_each(?) j ON j.value = r.id WHERE r.group_id = ?)')
      .bind(me, gone.picks, env.group).run();
    return reply();
  }

  const invite = (n) => ctx.waitUntil(notifyGroup(env, {
    title: n ? `${name} picked ${n} for this week` : `${name} is ready to pick this week’s dinners`,
    body: 'Add yours, then start swiping.', url: './#pick', tag: 'round',
  }, body.endpoint));

  if (path === '/api/round/remind') {
    if (round?.status !== 'invited' || round.host !== me) fail(409, 'There’s no invite waiting.');
    invite(JSON.parse(round.picks).length);
    return reply();
  }

  if (round?.status === 'open') fail(409, 'This week’s deck is already set. Go ahead and swipe.');
  if (round?.host === me) return reply(); // a double tap
  const picks = await clean(env, me, body.picks);
  const ids = JSON.stringify(picks.map((p) => p.id));
  const t = now();
  const votes = picks.map((p) => env.DB.prepare('INSERT OR REPLACE INTO votes (recipe_id, voter, vote, updated_at) VALUES (?, ?, ?, ?)').bind(p.id, me, p.vote, t));

  // First one in is the host. If both tap at once, the database lets one in and the other joins it below.
  if (!round) {
    const mine = await env.DB.prepare('INSERT INTO rounds (group_id, host, host_name, picks, started_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(group_id) DO NOTHING RETURNING host')
      .bind(env.group, me, name, ids, t).first();
    if (mine) {
      if (votes.length) await env.DB.batch(votes);
      invite(picks.length);
      return reply(201);
    }
  }

  if (votes.length) await env.DB.batch(votes);
  const data = await swipeData(env);
  const deck = dealDeck({ ...data, recipes: await recipesForRules(env) });
  const opened = await env.DB.prepare("UPDATE rounds SET status = 'open', deck = ? WHERE group_id = ? AND status = 'invited' AND host != ? RETURNING host_name")
    .bind(JSON.stringify(deck), env.group, me).first();
  if (!opened) return reply();
  await settleWeek(env);
  const agreed = matches(data.votes).length;
  ctx.waitUntil(notifyGroup(env, {
    title: `${name} is in. Time to swipe`,
    body: agreed ? `You already agree on ${agreed}. The rest of the deck is ready.` : 'The deck is ready.', url: './#swipe', tag: 'round',
  }, body.endpoint));
  return reply();
}

async function clean(env, me, raw) {
  const picks = new Map();
  for (const p of Array.isArray(raw) ? raw : []) if (Number.isInteger(p?.id)) picks.set(p.id, p.vote === 2 ? 2 : 1);
  if (picks.size > MAX_PICKS) fail(400, `Pick up to ${MAX_PICKS}.`);
  if (!picks.size) return [];
  const { results } = await env.DB.prepare('SELECT r.id FROM recipes r JOIN json_each(?) j ON j.value = r.id WHERE r.group_id = ?').bind(JSON.stringify([...picks.keys()]), env.group).all();
  const out = results.map((r) => ({ id: r.id, vote: picks.get(r.id) }));
  const before = await env.DB.prepare('SELECT recipe_id FROM votes WHERE voter = ? AND vote = 2 AND recipe_id IN (SELECT id FROM recipes WHERE group_id = ?)').bind(me, env.group).all();
  const supers = new Set([...before.results.map((r) => r.recipe_id), ...out.filter((p) => p.vote === 2).map((p) => p.id)]);
  if (supers.size > SUPER_PER_WEEK) fail(409, 'You only get one super like a week.');
  return out;
}
