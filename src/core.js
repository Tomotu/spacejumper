/* SpaceJumper rules and physics. No DOM in here, so the tests can play the game in Node. */
(function (root) {
const T = 30, COLS = 32, ROWS = 18;
const G = 1500, RUN = 230, JUMP = 560, MAX_V = 1400, HALF = T; // HALF: half a portal's length
const STEP = 1 / 120;

/* Levels are solid stone, then carved and filled. Each op is [tile, x, y, w, h].
   '.' air   '#' stone   'W' moonstone (takes portals)   '^' lava   'D' gate */
const LEVELS = [
  { name: 'First breath', hint: 'You breathe portals. They only stick to pale moonstone. Put one on each side of the lava and walk through.',
    start: [6, 15], exit: [25, 15],
    ops: [['.',1,2,30,13], ['^',10,15,12,1], ['W',0,10,1,5], ['W',31,10,1,5]] },
  { name: 'Top shelf', hint: 'Your wings are still too small for that ledge. There is moonstone above it, though.',
    start: [10, 15], exit: [25, 7],
    ops: [['.',1,2,30,13], ['#',22,7,9,8], ['W',0,10,1,5], ['W',31,2,1,5]] },
  { name: 'Swoop', hint: 'Speed survives the trip. Fall into the floor, fly out of the wall.',
    start: [6, 5], exit: [27, 15],
    ops: [['.',1,1,30,14], ['#',4,5,4,1], ['#',9,1,1,6], ['W',0,7,1,6], ['W',1,15,3,1], ['^',7,15,8,1]] },
  { name: 'Egg sitting', hint: 'The gate stays open while something sits on the plate. An egg will do. Pick it up with E.',
    start: [9, 15], exit: [28, 15], egg: [2, 6], button: [17, 15],
    ops: [['.',1,1,30,14], ['#',1,6,4,1], ['W',0,1,1,5], ['W',11,15,4,1], ['#',23,1,1,11], ['D',23,12,1,3]] },
  { name: 'Terminal velocity', hint: 'Floor to ceiling, round and round. When you are fast enough, move one portal to the wall.',
    start: [6, 15], exit: [28, 15],
    ops: [['.',1,1,30,14], ['W',1,15,4,1], ['W',1,0,4,1], ['W',0,3,1,7], ['^',9,15,16,1]] },
  { name: 'The last egg', hint: 'Fetch the egg from the ledge, then take it over the lava with you.',
    start: [7, 15], exit: [28, 15], egg: [7, 8], button: [22, 15],
    ops: [['.',1,1,30,14], ['W',1,15,4,1], ['W',1,0,4,1], ['W',0,3,1,4], ['#',5,8,5,1],
          ['^',10,15,10,1], ['#',25,1,1,11], ['D',25,12,1,3]] },
];

function buildGrid(level) {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill('#'));
  for (const [c, x, y, w, h] of level.ops)
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = c;
  return g;
}

/* ---- portal geometry ---- */
const tangent = p => p.nx ? [0, 1] : [1, 0];
/* Walls to walls and floors to floors keep "along the surface" as it is, so you
   leave upright. Between a wall and a floor the world is rotated, never mirrored. */
function side(a, b) {
  if (!!a.nx === !!b.nx) return 1;
  const det = p => { const [tx, ty] = tangent(p); return p.nx * ty - p.ny * tx; };
  return -det(a) * det(b);
}
/* Canvas-style matrix [a,b,c,d,e,f] carrying the space at portal a to portal b. */
function portalMatrix(a, b) {
  const s = side(a, b), [tx, ty] = tangent(a), [ux, uy] = tangent(b);
  const m = [-b.nx * a.nx + s * ux * tx, -b.ny * a.nx + s * uy * tx,
             -b.nx * a.ny + s * ux * ty, -b.ny * a.ny + s * uy * ty];
  return [...m, b.x - m[0] * a.x - m[2] * a.y, b.y - m[1] * a.x - m[3] * a.y];
}

class Game {
  constructor(index = 0) { this.load(index); }

  load(index) {
    this.index = index;
    this.level = LEVELS[index];
    this.grid = buildGrid(this.level);
    this.portals = [null, null];            // 0 blue, 1 orange
    this.time = 0; this.deaths = 0; this.won = false;
    this.doorOpen = false; this.pressed = false;
    this.events = [];
    const { start, egg } = this.level;
    this.player = this.body(10, 20, start);
    Object.assign(this.player, { face: 1, coyote: 0, buffer: 0, jumping: false, hold: null });
    this.egg = egg ? this.body(13, 13, egg) : null;
    this.bodies = this.egg ? [this.player, this.egg] : [this.player];
  }

  /* spot is a tile column and the row of the floor under it */
  body(hw, hh, [cx, row]) {
    const x = cx * T + T / 2, y = row * T - hh;
    return { hw, hh, x, y, vx: 0, vy: 0, ground: false, sx: x, sy: y, warp: null, warpT: 0 };
  }

  emit(type, data) { this.events.push({ type, ...data }); }

  tile(x, y) { return y < 0 || y >= ROWS || x < 0 || x >= COLS ? '#' : this.grid[y][x]; }
  solidTile(x, y) {
    const c = this.tile(x, y);
    return c === '#' || c === 'W' || (c === 'D' && !this.doorOpen);
  }

  get linked() { return this.portals[0] && this.portals[1]; }

  /* d: distance in front of the portal, o: offset along it, hn/ht: half sizes on those axes */
  local(p, b, x = b.x, y = b.y) {
    const [tx, ty] = tangent(p), rx = x - p.x, ry = y - p.y;
    return { d: rx * p.nx + ry * p.ny, o: rx * tx + ry * ty,
             hn: p.nx ? b.hw : b.hh, ht: p.nx ? b.hh : b.hw };
  }

  /* Would body b hit something at x,y? Whatever part of it is through an open portal
     is left out, which is what lets it pass into a solid wall. */
  hits(b, x, y) {
    let l = x - b.hw, r = x + b.hw, t = y - b.hh, u = y + b.hh;
    if (this.linked) for (const p of this.portals) {
      const q = this.local(p, b, x, y);
      if (q.d > -8 && q.d < q.hn && Math.abs(q.o) + q.ht <= HALF + 0.01) {
        if (p.nx > 0) l = Math.max(l, p.x); else if (p.nx < 0) r = Math.min(r, p.x);
        else if (p.ny > 0) t = Math.max(t, p.y); else u = Math.min(u, p.y);
      }
    }
    const e = 1e-3;
    for (let j = Math.floor((t + e) / T); j <= Math.floor((u - e) / T); j++)
      for (let i = Math.floor((l + e) / T); i <= Math.floor((r - e) / T); i++)
        if (this.solidTile(i, j)) return true;
    return false;
  }

  /* Moves in slices of at most 4px so nothing tunnels, even at full speed. */
  move(b, dt) {
    b.ground = false;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt / 4));
    for (let i = 0; i < n; i++) {
      for (const [pos, vel] of [['x', 'vx'], ['y', 'vy']]) {
        const from = b[pos], to = from + b[vel] * dt / n;
        const at = v => pos === 'x' ? this.hits(b, v, b.y) : this.hits(b, b.x, v);
        if (!at(to)) { b[pos] = to; continue; }
        let ok = from, bad = to;
        for (let k = 0; k < 10; k++) { const m = (ok + bad) / 2; if (at(m)) bad = m; else ok = m; }
        b[pos] = ok;
        if (pos === 'y' && b.vy > 0) { b.ground = true; b.landed = b.vy; }
        b[vel] = 0;
      }
      this.cross(b);
    }
  }

  cross(b) {
    if (!this.linked) return;
    for (let i = 0; i < 2; i++) {
      const p = this.portals[i], q = this.portals[1 - i], a = this.local(p, b);
      if (!(a.d < 0 && a.d > -8 && Math.abs(a.o) + a.ht <= HALF + 0.5)) continue;
      const s = side(p, q), [tx, ty] = tangent(p), [ux, uy] = tangent(q);
      const lim = HALF - (q.nx ? b.hh : b.hw);
      const o = Math.max(-lim, Math.min(lim, s * a.o)), d = -a.d;
      const vt = s * (b.vx * tx + b.vy * ty);
      let vn = -(b.vx * p.nx + b.vy * p.ny);
      vn = Math.max(vn, q.ny < 0 ? 330 : q.nx ? 110 : 0);   // always enough to get clear
      b.x = q.x + q.nx * d + ux * o; b.y = q.y + q.ny * d + uy * o;
      b.vx = q.nx * vn + ux * vt;    b.vy = q.ny * vn + uy * vt;
      b.warp = portalMatrix(p, q).slice(0, 4); b.warpT = 1;
      b.jumping = false; b.coyote = 0; b.ground = false;
      this.emit('warp', { x: q.x, y: q.y, color: 1 - i, speed: Math.hypot(b.vx, b.vy), who: b });
      return;
    }
  }

  /* First solid face along the aim. */
  ray(x, y, ax, ay) {
    const len = Math.hypot(ax - x, ay - y) || 1, dx = (ax - x) / len, dy = (ay - y) / len;
    let i = Math.floor(x / T), j = Math.floor(y / T);
    const si = Math.sign(dx), sj = Math.sign(dy);
    let tx = dx ? ((i + (dx > 0)) * T - x) / dx : Infinity, ty = dy ? ((j + (dy > 0)) * T - y) / dy : Infinity;
    for (let k = 0; k < 80; k++) {
      let t, nx = 0, ny = 0;
      if (tx < ty) { t = tx; tx += T / Math.abs(dx); i += si; nx = -si; }
      else { t = ty; ty += T / Math.abs(dy); j += sj; ny = -sj; }
      if (this.solidTile(i, j)) return { x: x + dx * t, y: y + dy * t, i, j, nx, ny };
    }
    return null;
  }

  /* Where a portal of this colour would land: slid along the panel until it fits. */
  aim(ax, ay, color) {
    const h = this.ray(this.player.x, this.player.y - 6, ax, ay);
    if (!h) return null;
    const out = { hit: h, portal: null };
    const wall = !!h.nx, at = wall ? h.j : h.i;
    const good = k => {
      const i = wall ? h.i : k, j = wall ? k : h.j;
      return this.tile(i, j) === 'W' && !this.solidTile(i + h.nx, j + h.ny);
    };
    if (!good(at)) return out;
    let a = at, b = at;
    while (good(a - 1)) a--;
    while (good(b + 1)) b++;
    const lo = a * T + HALF, hi = (b + 1) * T - HALF;
    if (hi < lo) return out;
    const plane = wall ? (h.i + (h.nx > 0)) * T : (h.j + (h.ny > 0)) * T;
    let c = Math.max(lo, Math.min(hi, wall ? h.y : h.x));
    /* Snap to the end of the panel when close, so a portal by the floor never leaves a lip. */
    const other = this.portals[1 - color];
    if (wall && hi - c < T) c = hi;
    /* A floor and ceiling pair lines up when close, so an endless fall stays endless. */
    if (!wall && other && other.ny === -h.ny && Math.abs(other.x - c) < T && other.x >= lo && other.x <= hi) c = other.x;
    if (other && other.nx === h.nx && other.ny === h.ny && (wall ? other.x : other.y) === plane) {
      const oc = wall ? other.y : other.x;
      if (Math.abs(c - oc) < 2 * HALF) {
        const spots = [oc - 2 * HALF, oc + 2 * HALF].filter(v => v >= lo && v <= hi)
          .sort((m, n) => Math.abs(m - c) - Math.abs(n - c));
        if (!spots.length) return out;
        c = spots[0];
      }
    }
    out.portal = { x: wall ? plane : c, y: wall ? c : plane, nx: h.nx, ny: h.ny };
    return out;
  }

  /* A portal cannot be moved out from under something halfway through it. */
  busy() {
    return this.linked && this.bodies.some(b => b !== this.player.hold && this.portals.some(p => {
      const a = this.local(p, b);
      return a.d > -8 && a.d < a.hn - 0.5 && Math.abs(a.o) + a.ht <= HALF + 0.01;
    }));
  }

  fire(ax, ay, color) {
    const r = this.aim(ax, ay, color);
    if (!r) return false;
    const ok = !!r.portal && !this.busy();
    if (ok) this.portals[color] = r.portal;
    this.emit('shot', { color, ok, x: r.hit.x, y: r.hit.y, x0: this.player.x, y0: this.player.y - 6 });
    return ok;
  }

  grab() {
    const p = this.player, c = this.egg;
    if (p.hold) {
      const x = p.x + p.face * 24;
      c.x = this.hits(c, x, p.y) ? p.x : x; c.y = p.y;
      c.vx = p.ground ? 0 : p.vx; c.vy = p.vy; p.hold = null;
      this.emit('drop');
    } else if (c && Math.hypot(c.x - p.x, c.y - p.y) < 55) { p.hold = c; this.emit('grab'); }
  }

  touches(b, tile) {
    for (const [x, y] of [[b.x - b.hw + 3, b.y + b.hh + 1], [b.x + b.hw - 3, b.y + b.hh + 1], [b.x, b.y]])
      if (this.tile(Math.floor(x / T), Math.floor(y / T)) === tile) return true;
    return false;
  }

  respawn(b) {
    this.emit('zap', { x: b.x, y: b.y, player: b === this.player });
    Object.assign(b, { x: b.sx, y: b.sy, vx: 0, vy: 0, warpT: 0 });
    if (b === this.player) {
      this.deaths++; b.jumping = false;
      if (b.hold) { b.hold = null; Object.assign(this.egg, { x: this.egg.sx, y: this.egg.sy, vx: 0, vy: 0 }); }
    }
  }

  /* keys: left, right, jump (held), jumpHit (pressed this step) */
  step(keys, dt = STEP) {
    if (this.won) return;
    this.time += dt;
    const p = this.player, dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir) p.face = dir;

    /* Running only ever adds speed up to RUN. A fling faster than that is left alone in the air. */
    const over = Math.abs(p.vx) > RUN, toward = v => {
      const a = (p.ground ? 2600 : 1500) * dt;
      p.vx += Math.max(-a, Math.min(a, v - p.vx));
    };
    if (p.ground) toward(dir * RUN);
    else if (dir && !(over && Math.sign(p.vx) === dir)) toward(dir * RUN);
    else if (!dir && !over) p.vx -= p.vx * Math.min(1, 4 * dt);

    p.coyote = p.ground ? 0.09 : Math.max(0, p.coyote - dt);
    p.buffer = keys.jumpHit ? 0.1 : Math.max(0, p.buffer - dt);
    if (p.buffer && p.coyote) {
      p.vy = -JUMP; p.buffer = p.coyote = 0; p.jumping = true; this.emit('jump');
    }
    if (p.jumping && !keys.jump && p.vy < -200) p.vy = -200;
    if (p.vy >= 0) p.jumping = false;

    for (const b of this.bodies) {
      if (b === p.hold) continue;
      const was = b.ground;
      b.vy = Math.min(MAX_V, b.vy + G * dt);
      if (b !== p && b.ground) b.vx -= b.vx * Math.min(1, 10 * dt);
      if (b === p && !dir) this.funnel(b, dt);
      this.move(b, dt);
      if (b.ground && !was && b.landed > 150) this.emit('land', { x: b.x, y: b.y + b.hh, speed: b.landed });
      b.warpT = Math.max(0, b.warpT - dt * 4);
      if (this.touches(b, '^')) this.respawn(b);
    }
    if (p.hold) Object.assign(this.egg, { x: p.x + p.face * 18, y: p.y + 2, vx: 0, vy: 0, warpT: 0 });

    if (this.level.button) {
      const [bx, by] = this.level.button, x = bx * T + T / 2, y = by * T;
      const on = this.bodies.some(b => b !== p.hold && Math.abs(b.x - x) < b.hw + 18 && Math.abs(b.y + b.hh - y) < 4);
      if (on !== this.pressed) { this.pressed = on; this.emit('button', { on }); }
      if (on) this.doorOpen = true;
      else if (this.doorOpen && !this.bodies.some(b => this.inDoor(b))) this.doorOpen = false;
    }
    const [ex, ey] = this.level.exit;
    if (Math.abs(p.x - ex * T - T / 2) < 14 && Math.abs(p.y + p.hh - ey * T) < 12) { this.won = true; this.emit('win'); }
  }

  inDoor(b) {
    for (const x of [b.x - b.hw, b.x + b.hw]) for (const y of [b.y - b.hh + 1, b.y, b.y + b.hh - 1])
      if (this.tile(Math.floor(x / T), Math.floor(y / T)) === 'D') return true;
    return false;
  }

  /* With no key held, a falling player drifts gently toward the middle of a floor portal below. */
  funnel(b, dt) {
    if (!this.linked || b.vy < 150) return;
    for (const p of this.portals) {
      const a = this.local(p, b);
      if (p.ny < 0 && a.d > 0 && a.d < 300 && Math.abs(a.o) < HALF + 14 && Math.abs(b.vx) < RUN + 1)
        b.vx += (-a.o * 6 - b.vx) * Math.min(1, 12 * dt);
    }
  }
}

const api = { Game, LEVELS, T, COLS, ROWS, STEP, HALF, MAX_V, tangent, portalMatrix };
if (typeof module !== 'undefined') module.exports = api; else root.SJ = api;
})(globalThis);
