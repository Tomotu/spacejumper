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

/* Four fighters, the first `people` of them on separate machines and the rest CPUs. */
function brawl({ people, lag, jitter, loss, seed, dragons, leaves }) {
  const r = rng(seed), a = new Game({ dragons, mode: 'brawl', rng: rng(seed + 1) }), H = new Net.Host(a, [1, 2, 3].slice(0, people - 1)), bots = dragons.map((_, i) => new Brain(i, 1)), up = [], st = { max: 0, ko: 0 }; let end = 0;
  const G = [1, 2, 3].slice(0, people - 1).map(i => { const g = new Game({ dragons, mode: 'brawl', rng: rng(seed + 9 * i) }); g.events = []; return { i, g, net: new Net.Guest(g, i), bot: new Brain(i, 1), down: [], err: [], ko: 0 }; });
  const send = (q, m, t, i) => { if (r() >= loss) q.push([t + lag + r() * jitter, JSON.stringify(m), i]); }, take = (q, t, fn) => { for (let k = 0; k < q.length;) if (q[k][0] <= t) { const [, m, i] = q.splice(k, 1)[0]; fn(JSON.parse(m), i); } else k++; };
  for (let t = 0; t < 400 / STEP && !(a.done && t > end + 200); t++) {
    const away = i => leaves === i && t > 20 / STEP; if (leaves && away(leaves)) H.drop(leaves);
    H.step(bots[0].think(a, STEP), i => bots[i].think(a, STEP)); const ev = a.events.splice(0); st.ko += ev.filter(e => e.type === 'ko').length; H.note(ev); if (!a.done) end = t;
    for (const p of G) if (!away(p.i)) { p.net.step({ ...p.bot.think(p.g, STEP) }); p.g.events = []; }
    if (t % 4 === 0) { const s = H.state(); st.max = Math.max(st.max, Buffer.byteLength(JSON.stringify(s))); for (const p of G) if (!away(p.i)) { send(p.down, s, t); send(up, p.net.packet(), t, p.i); } }
    take(up, t, (m, i) => H.receive(m, i));
    for (const p of G) if (!away(p.i)) take(p.down, t, m => { const f = p.g.fighters[p.i], x = f.x, y = f.y, w = f.warps || 0, dead = f.dead; for (const e of p.net.receive(m)) if (e.type === 'ko') p.ko++; if ((f.warps || 0) === w && !f.dead && !dead) p.err.push(Math.hypot(f.x - x, f.y - y)); });
  }
  for (const p of G) { p.err.sort((x, y) => x - y); p.p95 = p.err[Math.floor(p.err.length * .95)]; } return { a, G, st };
}
for (const [name, o] of [['good', { lag: 4, jitter: 3, loss: 0 }], ['poor', { lag: 11, jitter: 8, loss: .15 }]]) test(`brawls stay in step on a ${name} connection`, t => {
  let big = 0, worst = 0;
  for (const [people, dragons] of [[4, [0, 1, 2, 3]], [3, [2, 2, 0, 1]], [2, [3, 0, 1, 2]], [4, [1, 1, 1, 1]], [4, [0, 0, 0, 0]]]) {
    const { a, G, st } = brawl({ ...o, people, dragons, seed: people * 31 + dragons[0] * 7 }); assert.ok(a.done, 'finished'); big = Math.max(big, st.max);
    for (const p of G) { worst = Math.max(worst, p.p95); assert.equal(p.g.over?.id, a.over.id); assert.deepEqual(p.g.fighters.map(f => f.kos), a.fighters.map(f => f.kos)); assert.equal(p.ko, st.ko, 'every knockout shown once'); assert.equal(p.g.inset, 0, 'no storm in a brawl'); }
  }
  t.diagnostic(`${name} brawl: 95% of corrections under ${worst.toFixed(1)}px, biggest message ${big} bytes`); assert.ok(big < 3900); assert.ok(worst < 30);
});
test('a CPU takes over when a brawler leaves', () => {
  const { a, G } = brawl({ people: 3, dragons: [0, 1, 2, 3], lag: 6, jitter: 4, loss: .05, seed: 77, leaves: 1 }); assert.ok(a.done); assert.equal(G[1].g.over?.id, a.over.id); assert.ok(a.fighters[1].warps > 0 || a.fighters[1].kos > 0);
});
test('brawlers gather behind one leader, at four or on request', () => {
  const P = (peer, pr) => ({ peer, kind: 'viewer', presence: { w: 2, d: 0, ...pr } }), three = [P('c'), P('a'), P('b')];
  assert.ok(three.every(p => !Net.gather(p.peer, three).start)); assert.ok(!Net.gather('a', [P('a', { r: 1 })]).start);
  const asked = [P('c', { r: 1 }), P('a'), P('b')]; assert.deepEqual(asked.map(p => Net.gather(p.peer, asked).start), [false, true, false]);
  const five = ['e', 'd', 'c', 'b', 'a'].map(p => P(p)); assert.deepEqual(five.filter(p => Net.gather(p.peer, five).start).map(p => p.peer), ['a']); assert.equal(Net.gather('a', five).group.length, 4);
  const go = { n: 'x', l: ['a', 'b'], d: [0, 1, 2, 3] }, called = [P('a', { w: null, go }), P('b'), P('z')]; assert.equal(Net.gather('b', called).go, go); assert.ok(!Net.gather('b', called, 'x').go); assert.ok(!Net.gather('z', called).go);
  assert.ok(!Net.gather('b', [P('b'), P('q', { go })]).go, 'only the leader itself can call');
});
