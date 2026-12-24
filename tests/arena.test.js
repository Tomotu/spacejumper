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

test('maps are the same for both sides and fully connected', () => {
  MAPS.forEach((m, i) => { const g = ready({ map: i }), d = new Brain(0).field(g, 2, 7);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { assert.equal(g.tile(x, y), g.tile(COLS - 1 - x, ROWS - 1 - y)); if ('.~'.includes(g.tile(x, y))) assert.ok(d[x + y * COLS] < 999, `${m.name} ${x},${y}`); } });
});
test('a portal turns you to face out of the far side, at the same speed', () => {
  for (const [ax, ay] of [[1,0],[-1,0],[0,1],[0,-1]]) for (const [bx, by] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const m = portalMatrix({ x: 5, y: 9, nx: ax, ny: ay }, { x: 70, y: 40, nx: bx, ny: by }), [x, y] = mapPoint(m, 5 - ax * 3, 9 - ay * 3);
    assert.ok(Math.hypot(x - 70 - bx * 3, y - 40 - by * 3) < 1e-9); assert.ok(Math.abs(m[0] * m[3] - m[1] * m[2] - 1) < 1e-9);
  }
});
test('a player can shoot two portals and run through them', () => {
  const g = ready(), f = g.fighters[0], c = idle(), run = (n, k) => { for (let i = 0; i < n; i++) g.step([{ ...c, ...k }, idle()]); };
  g.fighters[1].hp = 1e9;
  run(1, { aim: Math.PI, portal: true }); run(200, { aim: Math.PI }); assert.ok(f.portals[0]);
  run(1, { aim: -Math.PI / 2, portal: true }); run(100, { aim: -Math.PI / 2 }); assert.ok(f.portals[1]);
  const before = f.y; run(70, { mx: -1, aim: Math.PI }); assert.equal(f.warps, 1); assert.ok(Math.abs(f.y - before) > 60);
});
test('a portal goes where you aimed when you fired, even if aim moves during the wind-up', () => {
  const g = ready(); g.step([{ ...idle(), aim: Math.PI, portal: true }, idle()]); for (let i = 0; i < 120; i++) g.step([idle(), idle()]);
  assert.equal(g.fighters[0].portals[0].nx, 1);
});
test('walking at a portal off-centre still gets you in', () => {
  for (const off of [-48, -30, 0, 30, 48]) {
    const g = ready(), f = g.fighters[0]; f.portals = [{ x: 40, y: 340, nx: 1, ny: 0, owner: 0 }, { x: 120, y: 40, nx: 0, ny: 1, owner: 0 }]; f.x = 100; f.y = 340 + off;
    for (let i = 0; i < 90 && !f.warps; i++) g.step([{ mx: -1, my: 0, aim: Math.PI }, idle()]); assert.equal(f.warps, 1, `offset ${off}`);
  }
});
test('a shot through a portal hits harder', () => {
  const g = ready(), [a, b] = g.fighters; a.x = 200; a.y = 100; b.x = 800; b.y = 560;
  a.portals = [{ x: 40, y: 100, nx: 1, ny: 0, owner: 0 }, { x: 800, y: 600, nx: 0, ny: -1, owner: 0 }]; b.x = 800; b.y = 480;
  g.shoot(a, Math.PI, { v: 900, r: 8, dmg: 100, kind: 'lance', range: 600 });
  for (let i = 0; i < 80; i++) g.step([idle(), idle()]);
  assert.equal(b.kit.hp - b.hp, 135);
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
