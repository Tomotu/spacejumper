/* Online play over a bad connection, without a network. */
const test = require('node:test'), assert = require('node:assert');
const { Game, STEP } = require('../src/core.js'), { Brain } = require('../src/ai.js'), Net = require('../src/net.js');
const rng = s => () => (s = s * 48271 % 2147483647) / 2147483647;
/* one-way delay in steps, with jitter and loss; messages can arrive out of order */
function duel({ lag, jitter, loss, seed, dragons = [2, 1] }) {
  const r = rng(seed), a = new Game({ dragons, rng: rng(seed + 1) }), b = new Game({ dragons, rng: rng(seed + 2) }), H = new Net.Host(a), G = new Net.Guest(b);
  const bots = [new Brain(0, 1), new Brain(1, 1)], up = [], down = [], ids = [], st = { max: 0, err: [], ko: 0, seenKo: 0, own: 0 }; b.events = [];
  const send = (q, m, t) => { if (r() >= loss) q.push([t + lag + r() * jitter, JSON.stringify(m)]); };
  for (let t = 0; t < 200 / STEP && !(a.done && t > st.end + 200); t++) {
    H.step(bots[0].think(a, STEP)); const ev = a.events.splice(0); st.ko += ev.filter(e => e.type === 'ko').length; H.note(ev); if (a.done) st.end ??= t; else st.end = undefined;
    G.step({ ...bots[1].think(b, STEP) }); st.own += b.events.splice(0).filter(Net.Guest.own).length;
    if (t % 4 === 0) { const s = H.state(); st.max = Math.max(st.max, Buffer.byteLength(JSON.stringify(s))); send(down, s, t); send(up, G.packet(), t); }
    for (const q of [up, down]) for (let i = 0; i < q.length;) if (q[i][0] <= t) { const m = JSON.parse(q.splice(i, 1)[0][1]);
      if (q === up) H.receive(m); else { const f = b.fighters[1], x = f.x, y = f.y, w = f.warps || 0; for (const e of G.receive(m)) { ids.push(e); if (e.type === 'ko') st.seenKo++; } if ((f.warps || 0) === w && !f.dead) st.err.push(Math.hypot(f.x - x, f.y - y)); } } else i++;
  }
  st.err.sort((x, y) => x - y); st.p95 = st.err[Math.floor(st.err.length * .95)]; return { a, b, st };
}
for (const [name, o] of [['good', { lag: 4, jitter: 3, loss: 0 }], ['poor', { lag: 11, jitter: 8, loss: .15 }]]) test(`a duel stays in step on a ${name} connection`, t => {
  for (let s = 1; s < 6; s++) {
    const { a, b, st } = duel({ ...o, seed: s * 101, dragons: [s % 4, (s + 1) % 4] }); assert.ok(a.done, 'finished'); assert.equal(b.over?.id, a.over.id); assert.deepEqual(b.fighters.map(f => f.wins), a.fighters.map(f => f.wins));
    assert.equal(st.seenKo, st.ko, 'every knockout shown exactly once'); assert.ok(st.max < 3900, `message of ${st.max} bytes`); assert.ok(st.p95 < 30, `corrections of ${st.p95}px`);
    if (s === 1) t.diagnostic(`${name}: 95% of corrections under ${st.p95.toFixed(1)}px, biggest message ${st.max} bytes`);
  }
});
test('a quick tap gets through even if the message with it is lost', () => {
  const g = new Game({ dragons: [0, 1] }), H = new Net.Host(g), G = new Net.Guest(new Game({ dragons: [0, 1] })); g.countdown = 0; const c = { mx: 0, my: 0, aim: 0, dist: 100 };
  G.step({ ...c, portal: true }); G.packet(); for (let i = 0; i < 20; i++) G.step(c); H.receive(G.packet()); for (let i = 0; i < 120; i++) H.step(c); assert.ok(g.fighters[1].portals[0]);
});
test('nonsense from the other side is ignored', () => {
  const g = new Game({ dragons: [0, 1] }), H = new Net.Host(g); g.countdown = 0; for (const m of [null, 5, {}, { t: 1, v: 'x', c: [] }, { t: 2, v: [1e9, null, 'a', -5, 99], c: ['z', {}, null] }]) H.receive(m);
  for (let i = 0; i < 300; i++) H.step({ mx: 0, my: 0, aim: 0 }); assert.ok(g.fighters.every(f => Number.isFinite(f.x + f.y + f.vx + f.aim)));
});
test('any number of people waiting pair off two by two', () => {
  for (let n = 2; n < 8; n++) { const ids = [...'gcafbed'].slice(0, n), vs = {}, match = {};
    for (let k = 0; k < 40; k++) for (const id of ids) { if (match[id]) continue; const r = Net.pair(id, vs[id] || null, ids.map(p => ({ peer: p, kind: 'viewer', presence: { w: 1, vs: vs[p] || null } }))); vs[id] = r.vs; if (r.go) match[id] = r.vs; }
    assert.equal(Object.keys(match).length, n - n % 2); for (const id in match) assert.equal(match[match[id]], id); }
});
