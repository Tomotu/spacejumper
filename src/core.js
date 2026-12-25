/* SpaceJumper arena rules: movement, shots, portals, rounds. No browser code, so tests can run fights in Node. */
(function (root) {
const T = 40, COLS = 26, ROWS = 16, STEP = 1 / 120, HALF = T, R = 17;
const RUN = 215, DASH = 760, DASH_T = .17, DASH_CD = 2.4, PORTAL_CD = 1.1, PORTAL_DMG = 1.35, BOLT = 1250;

/* Each attack fires `n` shots across `spread` radians, `gap` seconds apart. */
const DRAGONS = [
  { id: 'cinder', name: 'Cinder', role: 'Close-range burner', hp: 4300, speed: 1.02, reload: 1.35, range: 235,
    atk: { n: 6, spread: .62, gap: 0, dmg: 215, v: 640, r: 9, kind: 'flame' }, need: 2600, sup: 'meteor', supName: 'Meteor',
    text: 'A cone of fire. Brutal up close. Meteor explodes and leaves the ground burning.' },
  { id: 'rime', name: 'Rime', role: 'Long-range sniper', hp: 3300, speed: 1, reload: 1.5, range: 560,
    atk: { n: 1, spread: 0, gap: 0, dmg: 890, v: 940, r: 8, kind: 'lance', slow: .7 }, need: 2500, sup: 'nova', supName: 'Shatter',
    text: 'One heavy ice lance that slows. Shatter sends shards out in every direction.' },
  { id: 'volt', name: 'Volt', role: 'Ricochet striker', hp: 3500, speed: 1.08, reload: 1.3, range: 480,
    atk: { n: 4, spread: .1, gap: .06, dmg: 190, v: 800, r: 6, kind: 'bolt', bounce: 2 }, need: 2500, sup: 'strike', supName: 'Thunderstrike',
    text: 'Bolts bounce off walls. Thunderstrike tears straight through a rival.' },
  { id: 'grave', name: 'Grave', role: 'Life-stealing brute', hp: 5000, speed: .96, reload: 1.45, range: 200,
    atk: { n: 3, spread: .7, gap: 0, dmg: 370, v: 600, r: 15, kind: 'scythe', pierce: true, leech: .22 }, need: 2700, sup: 'well', supName: 'Black maw',
    text: 'Wide scythes that heal on hit. Black maw drags rivals in and crushes them.' },
];

/* Left half of each map; the right half is the same thing turned around. '#' wall, '~' reeds, '^' lava. */
const MAPS = [
  { name: 'Obsidian court', ops: [['#',4,4,3,1], ['#',4,4,1,3], ['#',9,1,1,3], ['#',11,6,1,2], ['#',7,10,3,1], ['^',12,7,2,2], ['~',1,9,3,2], ['~',7,6,2,2], ['~',11,12,2,2]] },
  { name: 'The gauntlet', ops: [['#',5,3,1,4], ['#',5,9,1,3], ['#',8,5,4,1], ['#',9,12,3,1], ['^',8,7,2,2], ['~',7,1,3,2], ['~',11,7,4,2], ['~',2,12,2,2]] },
];
function buildGrid(map) {
  const g = Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => !x || !y || x === COLS - 1 || y === ROWS - 1 ? '#' : '.'));
  for (const [c, x, y, w, h] of map.ops) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
    g[j][i] = c; g[ROWS - 1 - j][COLS - 1 - i] = c;
  }
  return g;
}

/* ---- portals: seen from above, going through is a pure turn ---- */
const tangent = p => [-p.ny, p.nx];
function portalMatrix(a, b) {            // canvas-style matrix from the space at a to the space at b
  const c = -(a.nx * b.nx + a.ny * b.ny), s = -(a.nx * b.ny - a.ny * b.nx);
  return [c, s, -s, c, b.x - c * a.x + s * a.y, b.y - s * a.x - c * a.y];
}
const mapPoint = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

class Game {
  /* mode: 'duel' (first to 3 rounds) or 'brawl' (first to `goal` knockouts, with respawns) */
  constructor({ dragons, mode = 'duel', map = 0, rng = Math.random }) {
    Object.assign(this, { mode, rng, map: MAPS[map], grid: buildGrid(MAPS[map]), goal: mode === 'duel' ? 3 : 6 });
    this.fighters = dragons.map((d, i) => ({ id: i, kit: DRAGONS[d], wins: 0, kos: 0 }));
    this.events = []; this.round = 0; this.over = null;
    this.newRound();
  }
  emit(type, d) { this.events.push({ type, ...d }); }

  newRound() {
    this.round++; this.shots = []; this.bolts = []; this.zones = []; this.time = 0; this.countdown = 2.4; this.ending = 0; this.inset = 0;
    const spots = this.mode === 'duel' ? [[2, 7.5], [23, 7.5]] : [[2, 2], [23, 13], [23, 2], [2, 13]];
    this.fighters.forEach((f, i) => { f.portals = [null, null]; this.spawn(f, spots[i % spots.length]); });
    this.emit('round', { n: this.round });
  }
  spawn(f, [cx, cy]) {
    const x = (cx + .5) * T, y = (cy + .5) * T, a = Math.atan2(ROWS * T / 2 - y, COLS * T / 2 - x);
    Object.assign(f, { x, y, r: R, vx: 0, vy: 0, aim: a, face: a, hp: f.kit.hp, ammo: 3, load: 0, charge: f.charge || 0, dead: false, respawn: 0,
      cast: null, burst: null, next: 0, dashT: 0, dashCd: 0, portalCd: 0, slow: 0, boost: 0, safe: 1, calm: 9, shown: 0, strike: 0, struck: null });
    this.emit('spawn', { f });
  }

  tile(x, y) { return this.grid[y]?.[x] ?? '#'; }
  at(x, y) { return this.tile(Math.floor(x / T), Math.floor(y / T)); }
  solid(x, y) { return this.tile(x, y) === '#'; }

  /* every open pair, as [portal, twin] in both directions */
  links() {
    const out = [];
    for (const f of this.fighters) { const [a, b] = f.portals; if (a && b) out.push([a, b], [b, a]); }
    return out;
  }
  local(p, x, y) { const [tx, ty] = tangent(p), rx = x - p.x, ry = y - p.y; return { d: rx * p.nx + ry * p.ny, o: rx * tx + ry * ty }; }

  /* The part of a body that is through an open portal is ignored, so it can pass into the wall. */
  hits(x, y, r, links) {
    let l = x - r, u = x + r, t = y - r, b = y + r;
    for (const [p] of links) {
      const q = this.local(p, x, y);
      if (q.d > -9 && q.d < r && Math.abs(q.o) + r <= HALF + .01) {
        if (p.nx > 0) l = Math.max(l, p.x); else if (p.nx < 0) u = Math.min(u, p.x);
        else if (p.ny > 0) t = Math.max(t, p.y); else b = Math.min(b, p.y);
      }
    }
    const e = 1e-3;
    for (let j = Math.floor((t + e) / T); j <= Math.floor((b - e) / T); j++)
      for (let i = Math.floor((l + e) / T); i <= Math.floor((u - e) / T); i++) if (this.solid(i, j)) return true;
    return false;
  }

  /* Moves b; returns 'x' or 'y' if a wall stopped it on that axis. */
  move(b, dt, links) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt / 5));
    let hit = '';
    for (let i = 0; i < n; i++) {
      const nx = b.x + b.vx * dt / n; if (!this.hits(nx, b.y, b.r, links)) b.x = nx; else { hit = 'x'; if (b.shot) return hit; b.vx = 0; }
      const ny = b.y + b.vy * dt / n; if (!this.hits(b.x, ny, b.r, links)) b.y = ny; else { hit = 'y'; if (b.shot) return hit; b.vy = 0; }
      this.cross(b, links);
    }
    return hit;
  }
  cross(b, links) {
    for (const [p, q] of links) {
      const a = this.local(p, b.x, b.y);
      if (!(a.d < 0 && a.d > -9 && Math.abs(a.o) + b.r <= HALF + .5)) continue;
      const m = portalMatrix(p, q), [x, y] = mapPoint(m, b.x, b.y), vx = b.vx, vy = b.vy;
      b.x = x; b.y = y; b.vx = m[0] * vx + m[2] * vy; b.vy = m[1] * vx + m[3] * vy;
      if (b.shot) b.warped = true;
      else {                                          // dragons are slung out of the far side
        const v = Math.max(420, Math.hypot(b.vx, b.vy)), t = Math.atan2(m[1], m[0]);
        b.vx = q.nx * v * .9 + b.vx * .2; b.vy = q.ny * v * .9 + b.vy * .2; b.boost = .32; b.aim += t; b.face += t;
        if (b.cast) b.cast.a += t;
        b.warps = (b.warps || 0) + 1;
      }
      this.emit('warp', { b, m, x: q.x, y: q.y, nx: q.nx, ny: q.ny, owner: q.owner, fighter: !b.shot });
      return;
    }
  }

  ray(x, y, a, max = 2000) {
    const dx = Math.cos(a), dy = Math.sin(a), si = Math.sign(dx), sj = Math.sign(dy);
    let i = Math.floor(x / T), j = Math.floor(y / T);
    let tx = dx ? ((i + (dx > 0)) * T - x) / dx : Infinity, ty = dy ? ((j + (dy > 0)) * T - y) / dy : Infinity;
    for (let k = 0; k < 90; k++) {
      let t, nx = 0, ny = 0;
      if (tx < ty) { t = tx; tx += T / Math.abs(dx); i += si; nx = -si; } else { t = ty; ty += T / Math.abs(dy); j += sj; ny = -sj; }
      if (t > max) return null;
      if (this.solid(i, j)) return { x: x + dx * t, y: y + dy * t, i, j, nx, ny, t };
    }
    return null;
  }
  sees(a, b) { return !this.ray(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), Math.hypot(b.x - a.x, b.y - a.y)); }
  /* Reeds hide a dragon until it attacks or someone gets close. */
  hidden(f, from) { return this.at(f.x, f.y) === '~' && f.shown <= 0 && Math.hypot(f.x - from.x, f.y - from.y) > 105; }

  /* Where a portal shot along `a` would open, slid along the wall until it fits. */
  spot(f, a, x = f.x, y = f.y) {
    const h = this.ray(x, y, a); if (!h) return null;
    const wall = !!h.nx, good = k => { const i = wall ? h.i : k, j = wall ? k : h.j; return this.solid(i, j) && !this.solid(i + h.nx, j + h.ny); };
    let lo = wall ? h.j : h.i, hi = lo; const plane = wall ? (h.i + (h.nx > 0)) * T : (h.j + (h.ny > 0)) * T;
    while (good(lo - 1)) lo--; while (good(hi + 1)) hi++;
    lo = lo * T + HALF; hi = (hi + 1) * T - HALF;
    if (hi < lo) return { h, p: null };
    let c = clamp(wall ? h.y : h.x, lo, hi);
    const mine = f.portals[1 - f.next];
    if (mine && mine.nx === h.nx && mine.ny === h.ny && (wall ? mine.x : mine.y) === plane) {
      const o = wall ? mine.y : mine.x;
      if (Math.abs(c - o) < 2 * HALF) {
        const s = [o - 2 * HALF, o + 2 * HALF].filter(v => v >= lo && v <= hi).sort((m, n) => Math.abs(m - c) - Math.abs(n - c));
        if (!s.length) return { h, p: null }; c = s[0];
      }
    }
    return { h, p: { x: wall ? plane : c, y: wall ? c : plane, nx: h.nx, ny: h.ny, owner: f.id } };
  }
  openPortal(bolt) {
    const f = this.fighters[bolt.owner], s = this.spot(f, bolt.a, bolt.x0, bolt.y0), p = s?.p;
    if (!p) return this.emit('fizzle', { x: bolt.x, y: bolt.y, owner: f.id });
    for (const g of this.fighters) g.portals.forEach((o, i) => {        // a new portal burns out any it lands on
      if (o && o.nx === p.nx && o.ny === p.ny && Math.hypot(o.x - p.x, o.y - p.y) < 2 * HALF - 1 && !(g === f && i !== f.next)) this.closePortal(g, i);
    });
    if (f.portals[f.next]) this.closePortal(f, f.next);
    p.born = this.time; p.slot = f.next; f.portals[f.next] = p; f.next = 1 - f.next;
    this.emit('open', { p, owner: f.id, linked: !!(f.portals[0] && f.portals[1]) });
  }
  closePortal(f, i) {
    const p = f.portals[i], twin = f.portals[1 - i]; f.portals[i] = null; this.emit('close', { p, owner: f.id });
    if (!twin) return;
    const links = this.links();
    for (const g of this.fighters) if (this.hits(g.x, g.y, g.r, links)) for (const o of [p, twin]) {   // push anyone caught halfway back out
      const a = this.local(o, g.x, g.y);
      if (Math.abs(a.d) < g.r + 1 && Math.abs(a.o) < HALF + 1) { g.x += o.nx * (g.r - a.d + .1); g.y += o.ny * (g.r - a.d + .1); break; }
    }
  }

  hurt(f, dmg, by, x = f.x, y = f.y) {
    if (f.dead || f.safe > 0 || this.ending || this.predict) return 0;   // an online guest never decides damage
    dmg = Math.max(1, Math.round(dmg)); if (dmg >= f.hp) { dmg = Math.ceil(f.hp); f.hp = 0; } else f.hp -= dmg; f.calm = 0; f.shown = Math.max(f.shown, .5);
    const g = this.fighters[by];
    if (g && g !== f) {
      if (g.charge < 1 && Math.min(1, g.charge + dmg / g.kit.need) === 1) this.emit('charged', { f: g });
      g.charge = Math.min(1, g.charge + dmg / g.kit.need);
    }
    this.emit('hit', { f, dmg, by, x, y });
    if (f.hp <= 0) this.knockout(f, g);
    return dmg;
  }
  knockout(f, g) {
    f.dead = true; f.cast = f.burst = null; f.respawn = 2.5;
    if (g && g !== f) g.kos++;
    this.emit('ko', { f, by: g });
    if (this.mode === 'duel') {
      const w = this.fighters.find(o => !o.dead); w.wins++; this.ending = 1.9;
      if (w.wins >= this.goal) { this.over = w; this.emit('over', { f: w }); }
    } else if (g && g.kos >= this.goal) { this.over = g; this.ending = 1.9; this.emit('over', { f: g }); }
  }

  shoot(f, a, o) {
    this.shots.push({ shot: true, sid: this.sid = (this.sid || 0) + 1, owner: f.id, x: f.x + Math.cos(a) * 14, y: f.y + Math.sin(a) * 14, vx: Math.cos(a) * o.v, vy: Math.sin(a) * o.v,
      r: Math.min(o.r, 10), size: o.r, dmg: o.dmg, kind: o.kind, life: o.range / o.v, max: o.range / o.v, bounce: o.bounce || 0, pierce: o.pierce, leech: o.leech, slow: o.slow, hit: [], age: 0 });
  }
  release(f) {                                       // the wind-up is over, let it go
    const { type, a, d } = f.cast, k = f.kit; f.cast = null; f.shown = 1.2;
    this.emit('fire', { f, what: type, a });
    if (type === 'portal') { this.bolts.push({ owner: f.id, slot: f.next, x: f.x, y: f.y, x0: f.x, y0: f.y, a, age: 0 }); f.vx -= Math.cos(a) * 170; f.vy -= Math.sin(a) * 170; }
    else if (type === 'atk') { f.burst = { a, i: 0, t: 0 }; f.vx -= Math.cos(a) * 60; f.vy -= Math.sin(a) * 60; }
    else if (k.sup === 'meteor') this.shoot(f, a, { v: 520, r: 20, dmg: 700, kind: 'meteor', range: clamp(d || 400, 120, 460) });
    else if (k.sup === 'nova') for (let i = 0; i < 16; i++) this.shoot(f, a + i * Math.PI / 8, { v: 620, r: 9, dmg: 520, kind: 'lance', range: 330, slow: 1.5, pierce: true });
    else if (k.sup === 'strike') { f.strike = .3; f.struck = []; f.vx = Math.cos(a) * 1150; f.vy = Math.sin(a) * 1150; f.safe = Math.max(f.safe, .3); }
    else { const h = this.ray(f.x, f.y, a), r = Math.min(clamp(d || 220, 60, 320), h ? h.t - 20 : 320);
      this.zones.push({ kind: 'well', owner: f.id, x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, r: 135, t: 1.7, max: 1.7 }); }
  }

  /* input: mx,my move; aim angle; dist to the target point; atk, portal, sup, dash as booleans */
  control(f, c, dt) {
    for (const k of ['dashCd', 'portalCd', 'slow', 'boost', 'safe', 'shown']) f[k] = Math.max(0, f[k] - dt);
    f.calm += dt;
    if (f.calm > 3 && f.hp < f.kit.hp) f.hp = Math.min(f.kit.hp, f.hp + f.kit.hp * .13 * dt);
    if (f.ammo < 3 && (f.load += dt) >= f.kit.reload) { f.ammo++; f.load = 0; }
    if (Number.isFinite(c.aim)) f.aim = c.aim;
    const m = Math.hypot(c.mx, c.my), mx = m > 1 ? c.mx / m : c.mx, my = m > 1 ? c.my / m : c.my;
    if (m > .2) f.face = Math.atan2(my, mx);
    if (f.dashT > 0) f.dashT -= dt; else if (f.strike > 0) f.strike -= dt;
    else {
      const v = RUN * f.kit.speed * (f.slow > 0 ? .55 : 1) * (f.cast ? .75 : 1), k = Math.min(1, (f.boost > 0 ? 3 : 13) * dt);
      f.vx += (mx * v - f.vx) * k; f.vy += (my * v - f.vy) * k;
      if (c.dash && f.dashCd <= 0) {
        const a = m > .2 ? f.face : f.aim; f.dashT = DASH_T; f.dashCd = DASH_CD; f.vx = Math.cos(a) * DASH; f.vy = Math.sin(a) * DASH; this.emit('dash', { f, a });
      }
    }
    if (f.cast) { f.cast.t -= dt; if (f.cast.type === 'portal') f.aim = f.cast.a; else f.cast.a = f.aim; if (f.cast.t <= 0) this.release(f); }
    else if (!f.burst && f.strike <= 0) {
      const go = (type, t) => { f.cast = { type, t, max: t, a: f.aim, d: c.dist }; f.calm = Math.min(f.calm, 2); this.emit('cast', { f, what: type, t }); };
      if (c.sup && f.charge >= 1) { f.charge = 0; go('sup', .22); }
      else if (c.portal && f.portalCd <= 0) { f.portalCd = PORTAL_CD; go('portal', .2); }
      else if (c.atk && f.ammo > 0) { f.ammo--; go('atk', .07); }
    }
    if (f.burst) {
      const o = f.kit.atk, b = f.burst; b.t -= dt;
      while (b.i < o.n && b.t <= 0) {
        const s = o.n > 1 ? (b.i / (o.n - 1) - .5) * o.spread : 0;
        this.shoot(f, (o.gap ? f.aim : b.a) + s, { ...o, range: f.kit.range }); b.i++; b.t += o.gap;
      }
      if (b.i >= o.n) f.burst = null;
    }
  }

  step(inputs, dt = STEP) {
    if (this.ending > 0) { this.ending -= dt; if (this.ending <= 0) { this.ending = 0; if (!this.over) this.newRound(); else this.done = true; } }
    if (this.done) return;
    if (this.countdown > 0) { this.countdown -= dt; if (this.countdown <= 0) this.emit('fight', {}); return; }
    this.time += dt;
    const links = this.links();
    this.fighters.forEach((f, i) => {
      if (f.dead) {
        if (this.mode === 'brawl' && !this.over && (f.respawn -= dt) <= 0) {
          const far = [[2, 2], [23, 13], [23, 2], [2, 13]].map(s => [s, Math.min(...this.fighters.filter(g => !g.dead).map(g => Math.hypot(g.x - s[0] * T, g.y - s[1] * T)))]).sort((a, b) => b[1] - a[1]);
          this.spawn(f, far[0][0]);
        }
        return;
      }
      this.control(f, inputs[i], dt); this.guide(f, links); this.move(f, dt, links);
      if (this.at(f.x, f.y) === '^' && f.dashT <= 0 && f.strike <= 0) this.tick(f, 900, -1, dt);
      if (this.inset && (f.x < this.inset || f.y < this.inset * .62 || f.x > COLS * T - this.inset || f.y > ROWS * T - this.inset * .62)) this.tick(f, 650, -1, dt);
      if (f.strike > 0) for (const g of this.fighters) if (g !== f && !g.dead && !f.struck.includes(g.id) && Math.hypot(g.x - f.x, g.y - f.y) < 46) {
        f.struck.push(g.id); this.hurt(g, 1250, f.id); g.vx += f.vx * .5; g.vy += f.vy * .5; g.boost = .2;
      }
    });
    for (const a of this.fighters) for (const b of this.fighters) if (a.id < b.id && !a.dead && !b.dead) {   // no standing inside each other
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = 2 * R - d;
      if (k > 0) { const x = (b.x - a.x) / d * k * 8, y = (b.y - a.y) / d * k * 8; a.vx -= x; a.vy -= y; b.vx += x; b.vy += y; }
    }
    if (this.mode === 'duel' && this.time > 40) this.inset = Math.min(540, T + (this.time - 40) * 13);   // the ash storm closes in

    for (const s of this.shots) {
      s.age += dt; s.life -= dt; const hit = this.move(s, dt, links);
      if (hit) {
        if (s.bounce > 0) { s.bounce--; s.life += .12; hit === 'x' ? s.vx *= -1 : s.vy *= -1; this.emit('ping', { x: s.x, y: s.y, owner: s.owner }); }
        else s.life = 0, s.wall = true;
      }
      for (const f of this.fighters) if (f.id !== s.owner && !f.dead && !s.hit.includes(f.id) && Math.hypot(f.x - s.x, f.y - s.y) < R + s.size) {
        s.hit.push(f.id);
        if (f.safe > 0) { if (!s.pierce) s.life = 0; continue; }
        if (s.slow) f.slow = Math.max(f.slow, s.slow);
        const v = Math.hypot(s.vx, s.vy) || 1; f.vx += s.vx / v * 90; f.vy += s.vy / v * 90;
        const d = this.hurt(f, s.dmg * (s.warped ? PORTAL_DMG : 1), s.owner, s.x, s.y), g = this.fighters[s.owner];
        if (s.warped && d) this.emit('trick', { f, by: s.owner });
        if (s.leech && !g.dead) g.hp = Math.min(g.kit.hp, g.hp + d * s.leech);
        if (!s.pierce) s.life = 0;
      }
      if (s.life <= 0) {
        this.emit('end', { x: s.x, y: s.y, kind: s.kind, owner: s.owner });
        if (s.kind === 'meteor') {
          for (const f of this.fighters) if (f.id !== s.owner && !s.hit.includes(f.id) && Math.hypot(f.x - s.x, f.y - s.y) < 105) this.hurt(f, 1000, s.owner);
          this.zones.push({ kind: 'fire', owner: s.owner, x: s.x, y: s.y, r: 88, t: 2.4, max: 2.4 });
        }
      }
    }
    this.shots = this.shots.filter(s => s.life > 0);
    for (const b of this.bolts) {
      b.age += dt; const h = this.ray(b.x, b.y, b.a, BOLT * dt);
      if (h) { b.x = h.x; b.y = h.y; b.dead = true; this.openPortal(b); } else { b.x += Math.cos(b.a) * BOLT * dt; b.y += Math.sin(b.a) * BOLT * dt; }
    }
    this.bolts = this.bolts.filter(b => !b.dead);
    for (const z of this.zones) {
      z.t -= dt;
      for (const f of this.fighters) if (f.id !== z.owner && !f.dead) {
        const dx = z.x - f.x, dy = z.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d > z.r) continue;
        if (z.kind === 'well') { f.vx += dx / d * 2300 * dt; f.vy += dy / d * 2300 * dt; }
        this.tick(f, z.kind === 'well' ? 760 : 520, z.owner, dt);
      }
    }
    this.zones = this.zones.filter(z => z.t > 0);
  }
  /* Heading into a portal a little off-centre slides you to the opening instead of bumping the wall. */
  guide(f, links) {
    for (const [p] of links) {
      const a = this.local(p, f.x, f.y), into = -(f.vx * p.nx + f.vy * p.ny), [tx, ty] = tangent(p);
      if (a.d < -9 || a.d > 44 || Math.abs(a.o) > HALF + 14 || Math.abs(a.o) < HALF - R - 4 || into < 0) continue;
      const m = -Math.sign(a.o) * 170, along = f.vx * tx + f.vy * ty;
      if (into > Math.abs(along) * .6 || a.d < R + 2) { f.vx += (m - along) * tx; f.vy += (m - along) * ty; }
      return;
    }
  }
  /* damage over time, dealt in chunks so the numbers are readable */
  tick(f, rate, by, dt) { f.burn = (f.burn || 0) + dt; if (f.burn >= .2) { this.hurt(f, rate * f.burn, by); f.burn = 0; } }
}

const api = { Game, DRAGONS, MAPS, T, COLS, ROWS, STEP, HALF, R, DASH_CD, PORTAL_CD, tangent, portalMatrix, mapPoint, clamp, turn };
if (typeof module !== 'undefined') module.exports = api; else root.SJ = api;
})(globalThis);
