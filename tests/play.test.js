/* Plays every level with the same controls a person has. Run: node --test */
const test = require('node:test'), assert = require('node:assert');
const { Game, LEVELS, T, STEP } = require('../src/core.js');

class Bot {
  constructor(name) { this.g = new Game(LEVELS.findIndex(l => l.name === name)); this.peak = 0; }
  get p() { return this.g.player; }
  run(keys, until, max = 8) {
    for (let t = 0, n = 0; t < max; t += STEP, n++) {
      if (until && until(this.p)) return this;
      this.g.step({ ...keys, jumpHit: keys.jump && n === 0 });
      this.peak = Math.max(this.peak, Math.abs(this.p.vx));
      if (this.g.won) return this;
    }
    if (until) assert.fail(`stuck at tile ${(this.p.x / T).toFixed(1)},${(this.p.y / T).toFixed(1)}`);
    return this;
  }
  to(col) { const x = col * T; return this.p.x < x ? this.run({ right: true }, p => p.x >= x) : this.run({ left: true }, p => p.x <= x); }
  wait(s) { return this.run({}, null, s); }
  shoot(color, col, row) { assert.ok(this.g.fire(col * T, row * T, color), `shot ${col},${row}`); return this; }
  done() { assert.ok(this.g.won, 'reached the exit'); assert.equal(this.g.deaths, 0); }
}

test('First breath', () => {
  const b = new Bot('First breath').shoot(0, 1, 14).shoot(1, 31, 14);
  b.run({ left: true }, p => p.x > 20 * T); b.run({ left: true }, () => b.g.won); b.done();
});
test('Top shelf', () => {
  const b = new Bot('Top shelf').to(3).shoot(1, 31, 3).shoot(0, 1, 14);
  b.run({ left: true }, p => p.x > 20 * T); b.run({ left: true }, () => b.g.won); b.done();
});
test('Swoop: a fall becomes a flight', () => {
  const b = new Bot('Swoop').to(4.1).wait(.2).shoot(1, 1, 8).shoot(0, 2, 15);
  b.to(3.4).run({}, p => p.x > 15.2 * T); assert.ok(b.peak > 850, `flew at ${b.peak}`);
  b.wait(.6).to(27.5).done();
});
test('Egg sitting', () => {
  const b = new Bot('Egg sitting').to(19).shoot(1, 1, 3).to(16).shoot(0, 13, 15);
  b.run({ left: true }, p => p.x < 13.2 * T).run({}, p => p.x < 5 * T).wait(.5).to(2.5);
  b.g.grab(); assert.ok(b.p.hold);
  b.to(11.3).run({}, p => p.ground).run({ right: true, jump: true }, p => p.x > 16 * T).run({}, p => p.ground).to(16.3).to(16.9); b.g.grab(); b.wait(.3); assert.ok(b.g.doorOpen);
  b.to(28.5).done();
});
const loopThenFling = (b, row) => {
  b.to(4.3).wait(.2).shoot(1, 2.5, 1).shoot(0, 2.5, 15).to(3.2).run({}, p => p.vy > 1390);
  b.run({}, p => !b.g.busy() && p.y > 4 * T && p.y < 9 * T).shoot(1, 1, row).run({}, p => Math.abs(p.vx) > 1000);
};
test('Terminal velocity', () => {
  const b = new Bot('Terminal velocity'); loopThenFling(b, 5);
  b.run({}, p => p.ground).to(28.5).done();
});
test('The last egg', () => {
  const b = new Bot('The last egg').to(4.4).shoot(1, 1, 5).shoot(0, 2.5, 15);
  b.run({ left: true, jump: true }, p => p.x < 3.3 * T).run({}, p => p.y < 8 * T).run({}, p => p.ground);
  b.to(6.4); b.g.grab(); assert.ok(b.p.hold, 'has the egg');
  b.to(4.66).run({ right: true }, p => p.ground && p.y > 13 * T);
  loopThenFling(b, 4);
  b.run({}, p => p.ground).to(21.4).to(21.7); b.g.grab(); b.wait(.3); assert.ok(b.g.doorOpen);
  b.to(28.5).done();
});

test('a portal aimed a little above the floor still sits on it', () => {
  const g = new Game(0); g.fire(1, 13.5 * T, 0); assert.equal(g.portals[0].y, 14 * T);
});
test('no level can be finished by running and jumping alone', () => {
  let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  LEVELS.forEach((l, i) => {
    for (let r = 0; r < 40; r++) {
      const g = new Game(i), bias = r % 2 ? .8 : .5; let k = {};
      for (let n = 0; n < 60 / STEP / 4; n++) {
        if (n % 20 === 0) { const d = rnd(); k = { right: d < bias, left: d > bias + .1, jump: rnd() < .7 }; }
        g.step({ ...k, jumpHit: k.jump && n % 20 === 0 });
        if (n % 90 === 0) g.grab();
        assert.ok(!g.won, `${l.name} beaten without portals`);
      }
    }
  });
});
test('speed is unchanged by every pair of portal directions', () => {
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  for (const [ax, ay] of dirs) for (const [bx, by] of dirs) {
    const g = new Game(0); g.portals = [{ x: 200, y: 200, nx: ax, ny: ay }, { x: 600, y: 200, nx: bx, ny: by }];
    Object.assign(g.player, { x: 200 - ax, y: 200 - ay, vx: -ax * 700 + ay * 50, vy: -ay * 700 + ax * 50 });
    g.cross(g.player);
    assert.ok(Math.abs(Math.hypot(g.player.vx, g.player.vy) - Math.hypot(700, 50)) < 1e-6);
    assert.ok(g.player.vx * bx + g.player.vy * by > 699);
  }
});
