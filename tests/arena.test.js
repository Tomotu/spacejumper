/* Runs real fights between CPU dragons. Run: node --test */
const test = require('node:test'), assert = require('node:assert');
const { Game, DRAGONS, MAPS, T, COLS, ROWS, STEP, portalMatrix, mapPoint } = require('../src/core.js'), { Brain } = require('../src/ai.js');
const rng = s => () => (s = s * 48271 % 2147483647) / 2147483647;
const idle = () => ({ mx: 0, my: 0, aim: 0 });
function fight(opts, seed, levels = [1, 1, 1, 1], limit = 420) {
  const g = new Game({ ...opts, rng: rng(seed) }), b = g.fighters.map((f, i) => new Brain(i, levels[i])), st = { t: 0, warps: 0, tricks: 0, sups: 0 };
  while (!g.done && st.t < limit) {
    g.step(b.map(x => x.think(g, STEP))); st.t += STEP;
    for (const e of g.events.splice(0)) { if (e.type === 'warp' && e.fighter) st.warps++; if (e.type === 'trick') st.tricks++; if (e.type === 'fire' && e.what === 'sup') st.sups++; }
    for (const f of g.fighters) if (!f.dead) assert.ok(!g.solid(Math.floor(f.x / T), Math.floor(f.y / T)) || g.links().some(([p]) => Math.hypot(p.x - f.x, p.y - f.y) < 45), 'dragon inside a wall');
  }
  return { g, ...st };
}
const ready = (o = {}) => { const g = new Game({ dragons: [0, 1], ...o }); g.countdown = 0; g.fighters.forEach(f => { f.safe = 0; }); return g; };

const drive = (g, n, k, o = {}) => { for (let i = 0; i < n; i++) g.step([{ ...idle(), ...k }, { ...idle(), ...o }]); };

test('maps mirror and every ledge can be reached from every start', () => {
  MAPS.forEach((m, i) => { const g = ready({ map: i });
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) assert.equal(g.tile(x, y), g.tile(COLS - 1 - x, y));
    for (const s of m.spots) { assert.ok(!g.solid(...s) && g.solid(s[0], s[1] + 1), `${m.name} start ${s}`); const { q, N } = new Brain(0).explore(g, ...s), got = new Set(q.map(k => Math.floor(k / N)));
      for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if ('.~='.includes(g.tile(x, y)) && '#='.includes(g.tile(x, y + 1))) assert.ok(got.has(x + y * COLS), `${m.name} ${x},${y}`); } });
});
test('a real CPU can climb to the top ledge of each map', () => {
  MAPS.forEach((m, i) => { for (const s of m.spots) { const g = ready({ map: i, rng: rng(5) }), f = g.fighters[0], b = new Brain(0, 2); g.spawn(f, s); f.safe = 0; let up = false;
    for (let t = 0; t < 1400 && !up; t++) { if (t % 20 === 0) b.path = b.route(g, f, ...m.high); const o = { mx: 0, my: 0, aim: 0 }; b.follow(g, f, o); g.step([o, idle()]); up = f.ground && Math.abs(f.y - (m.high[1] + .5) * T) < 24; }
    assert.ok(up, `${m.name} from ${s}, got to ${f.x | 0},${f.y | 0}`); } });
});
test('jump, second jump, glide and drop', () => {
  const g = ready(), f = g.fighters[0], y0 = f.y; let top = y0; drive(g, 10, {}); assert.ok(f.ground);
  for (let i = 0; i < 50; i++) { drive(g, 1, { jump: true }); top = Math.min(top, f.y); } const one = y0 - top; assert.ok(one > 100 && one < 150, `jump of ${one}`);
  drive(g, 2, {}); for (let i = 0; i < 60; i++) { drive(g, 1, { jump: true }); top = Math.min(top, f.y); } assert.ok(y0 - top > 170); assert.equal(f.flaps, 0);
  drive(g, 40, { jump: true }); assert.ok(f.glide && f.vy < 260); drive(g, 200, {}); assert.ok(f.ground); assert.equal(f.flaps, 1);
  f.x = 100; f.y = 6 * T - 17.01; f.vy = 0; drive(g, 20, {}); assert.ok(f.ground && Math.abs(f.y - 223) < 1, 'stands on a plank'); drive(g, 20, { my: 1 }); assert.ok(f.y > 235, 'drops through it');
});
test('portals keep you upright between walls and never bend space', () => {
  const D = [[1,0],[-1,0],[0,1],[0,-1]];
  for (const [ax, ay] of D) for (const [bx, by] of D) {
    const m = portalMatrix({ x: 5, y: 9, nx: ax, ny: ay }, { x: 70, y: 40, nx: bx, ny: by }), [x, y] = mapPoint(m, 5 - ax * 3, 9 - ay * 3);
    assert.ok(Math.hypot(x - 70 - bx * 3, y - 40 - by * 3) < 1e-9); assert.ok(Math.abs(Math.abs(m[0] * m[3] - m[1] * m[2]) - 1) < 1e-9); if (ax && bx) assert.ok(m[3] === 1, 'upright');
  }
});
test('speed survives the trip: fall into the floor, fly out of the wall', () => {
  const g = ready(), f = g.fighters[0]; f.portals = [{ x: 120, y: 520, nx: 0, ny: -1, owner: 0 }, { x: 40, y: 300, nx: 1, ny: 0, owner: 0 }]; f.x = 120; f.y = 460; f.vy = 900; f.ground = 0;
  let v = 0; for (let i = 0; i < 40 && !f.warps; i++) { v = f.vy; drive(g, 1, {}); } assert.equal(f.warps, 1); assert.ok(f.vx > v * .95, `${v} became ${f.vx}`); drive(g, 30, {}); assert.ok(f.x > 200, 'flung across the arena');
});
test('a player can shoot two portals and walk through them', () => {
  const g = ready(), f = g.fighters[0]; g.fighters[1].hp = 1e9; drive(g, 1, { aim: Math.PI, portal: true }); drive(g, 200, { aim: Math.PI }); assert.ok(f.portals[0]);
  drive(g, 1, { aim: -1.9, portal: true }); drive(g, 100, { aim: -1.9 }); assert.ok(f.portals[1]); drive(g, 90, { mx: -1, aim: Math.PI }); assert.ok(f.warps >= 1);
});
test('a portal goes where you aimed when you fired, even if aim moves during the wind-up', () => {
  const g = ready(); drive(g, 1, { aim: Math.PI, portal: true }); drive(g, 120, {}); assert.equal(g.fighters[0].portals[0].nx, 1);
});
test('jumping at a portal off-centre still gets you in', () => {
  for (const off of [-48, -30, 0, 30, 48]) {
    const g = ready(), f = g.fighters[0]; f.portals = [{ x: 40, y: 340, nx: 1, ny: 0, owner: 0 }, { x: 1000, y: 340, nx: -1, ny: 0, owner: 0 }]; f.x = 92; f.y = 340 + off; f.vy = -60; f.vx = -200; f.ground = 0;
    drive(g, 60, { mx: -1, aim: Math.PI }); assert.ok(f.warps >= 1, `offset ${off}`);
  }
});
test('lava throws you back out, and the knockout goes to whoever put you there', () => {
  const g = ready(), [a, b] = g.fighters; g.hurt(b, 10, 0); b.hp = 200; b.x = 500; b.y = 560; b.vy = 100; b.ground = 0; drive(g, 60, {}); assert.ok(b.dead); assert.equal(a.kos, 1);
  const h = ready(), f = h.fighters[0]; f.x = 500; f.y = 560; f.ground = 0; drive(h, 40, {}); assert.ok(f.hp < f.kit.hp && f.y < 560);
});
test('a shot through a portal hits harder', () => {
  const g = ready(), [a, b] = g.fighters; a.x = 200; a.y = 160; b.x = 940; b.y = 503;
  a.portals = [{ x: 40, y: 160, nx: 1, ny: 0, owner: 0 }, { x: 1000, y: 480, nx: -1, ny: 0, owner: 0 }];
  g.shoot(a, Math.PI, { v: 900, r: 8, dmg: 100, kind: 'lance', range: 600 }); drive(g, 80, {}); assert.equal(b.kit.hp - b.hp, 135);
});
test('a sliver of health can still be knocked out', () => {
  const g = ready(); g.fighters[1].hp = .3; g.hurt(g.fighters[1], 200, 0); assert.ok(g.fighters[1].dead);
});
test('duels finish, use portals, and no dragon dominates', t => {
  const w = [0, 0, 0, 0], n = [0, 0, 0, 0]; let warps = 0, tricks = 0, sups = 0, time = 0, k = 0;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) for (let r = 0; r < 4; r++) {
    const m = fight({ dragons: [a, b], map: r % 2 }, 11 + a * 97 + b * 31 + r * 1009); assert.ok(m.g.done, `${a} v ${b} finished`);
    w[m.g.over.id ? b : a]++; n[a]++; n[b]++; warps += m.warps; tricks += m.tricks; sups += m.sups; time += m.t; k++;
  }
  const rate = w.map((x, i) => x / n[i]);
  t.diagnostic(DRAGONS.map((d, i) => `${d.name} ${(rate[i] * 100).toFixed(0)}%`).join(', ') + ` | per match: ${(time / k).toFixed(0)}s, warps ${(warps / k).toFixed(1)}, trick shots ${(tricks / k).toFixed(1)}, supers ${(sups / k).toFixed(1)}`);
  assert.ok(warps > k); rate.forEach((x, i) => assert.ok(x > .25 && x < .75, `${DRAGONS[i].name} wins ${x}`));
});
test('harder CPUs beat easier ones', t => {
  let win = 0; for (let r = 0; r < 16; r++) win += fight({ dragons: [r % 4, r % 4], map: r % 2 }, 500 + r * 77, [2, 0]).g.over.id === 0;
  t.diagnostic(`savage beat easy ${win}/16`); assert.ok(win >= 13);
});
test('four-dragon brawls finish', t => {
  for (let r = 0; r < 4; r++) { const m = fight({ dragons: [0, 1, 2, 3], mode: 'brawl', map: r % 2 }, 900 + r * 13); assert.ok(m.g.done); t.diagnostic(`${m.g.over.kit.name} won in ${m.t.toFixed(0)}s`); }
});
