/* CPU rivals. They get the same controls as a person, and work out jumps, planks and open portals. */
(function (root) {
const SJ = typeof module !== 'undefined' ? require('./core.js') : root.SJ;
const { T, COLS, ROWS, clamp } = SJ;
const SKILL = [{ err: .3, think: .42, dodge: .15, fire: .4, portal: 9 }, { err: .13, think: .22, dodge: .55, fire: .75, portal: 5 }, { err: .045, think: .1, dodge: .95, fire: 1, portal: 3.2 }];

const LEAP = 5, H = ROWS * T, near = (p, along) => [Math.floor((p.x + p.nx * 20 + (p.nx ? 0 : along)) / T), Math.floor((p.y + p.ny * 20 + (p.nx ? along : 0)) / T)];

class Brain {
  constructor(id, level = 1) { Object.assign(this, { id, s: SKILL[level], t: 0, strafe: 1, flip: 0, portalT: 1.5, out: { mx: 0, my: 0, aim: 0 }, path: null, last: null, mx: 0, hop: false, refuge: null }); }

  /* Every tile a dragon can get to from (x, y). A state is a tile plus how many tiles of climb are left;
     standing on something refills it, and a portal pair is one step. */
  explore(g, x, y, climb = 0) {
    const N = LEAP + 1, from = new Int32Array(COLS * ROWS * N).fill(-2), q = [], links = g.links(), doors = {}, stand = (a, b) => g.solid(a, b + 1) || g.tile(a, b + 1) === '=';
    for (const [p, r] of links) for (const o of [-20, 20]) { const [a, b] = near(p, o), [c, d] = near(r, o); if (!g.solid(c, d)) (doors[a + b * COLS] ||= []).push([c, d, r.ny < 0 ? 3 : 1]); }
    const wet = g.inset ? H - g.inset - 20 : H;
    const push = (a, b, j, prev) => { if (g.solid(a, b) || g.tile(a, b) === '^' || ((b + 1) * T > wet && prev >= 0)) return; if (stand(a, b)) j = LEAP; const k = (a + b * COLS) * N + Math.max(0, j); if (from[k] === -2) { from[k] = prev; q.push(k); } };
    push(x, y, climb, -1);
    for (let i = 0; i < q.length; i++) {
      const k = q[i], j = k % N, c = (k - j) / N, a = c % COLS, b = (c - a) / COLS, on = stand(a, b);
      for (const m of [1, -1]) { if (on || j > 0) push(a + m, b, j - 1, k); else if (!g.solid(a + m, b)) push(a + m, b + 1, 0, k); }
      if (j > 0) push(a, b - 1, j - 1, k);
      if (!g.solid(a, b + 1)) push(a, b + 1, 0, k);
      for (const [c2, d2, j2] of doors[c] || []) push(c2, d2, j2, k);
    }
    return { from, q, N };
  }
  /* Tiles to pass through to end up as near as possible to (tx, ty). */
  route(g, f, tx, ty) {
    const x = clamp(Math.floor(f.x / T), 1, COLS - 2), y = clamp(Math.floor(f.y / T), 1, ROWS - 2), { from, q, N } = this.explore(g, x, y, f.ground ? LEAP : (f.vy < 0 ? 1 : 0) + (f.flaps ? 2 : 0));
    let best = Infinity, at = -1;
    q.forEach((k, i) => { const c = Math.floor(k / N), a = c % COLS, b = (c - a) / COLS, v = Math.abs(a - tx) + Math.abs(b - ty) * 1.2 + i * 1e-4; if (v < best) { best = v; at = k; } });
    const path = []; for (let k = at; k >= 0; k = from[k]) { const c = Math.floor(k / N), a = c % COLS; path.push([a, (c - a) / COLS]); }
    return path.reverse();
  }
  /* Turn the next tiles of the path into left, right, jump and drop. */
  follow(g, f, o) {
    const p = this.path; while (p.length > 1 && Math.abs((p[0][0] + .5) * T - f.x) < 15 && Math.abs((p[0][1] + .5) * T - f.y) < 24) p.shift();
    const [a, b] = p[0], cx = Math.floor(f.x / T), cy = Math.floor(f.y / T), wx = (a + .5) * T, wy = (b + .5) * T;
    if (Math.abs(a - cx) + Math.abs(b - cy) > 3 || (p[1] && Math.abs(p[1][0] - a) + Math.abs(p[1][1] - b) > 2)) {               // the next step is a portal: go in
      const d = g.links().map(([q]) => ({ q, d: Math.hypot(q.x - f.x, q.y - f.y) })).sort((m, n) => m.d - n.d)[0];
      if (d && d.d < 110) { const q = d.q; o.mx = q.nx ? -q.nx : clamp((q.x - f.x) / 10, -1, 1); this.climb(f, o, q.ny > 0 || q.y < f.y - 26); return; }
    }
    o.mx = Math.abs(wx - f.x) > 7 ? clamp((wx - f.x) / 16, -1, 1) : 0;
    const ahead = p.slice(0, 4).some(c => c[1] < cy) || wy < f.y - 14, gap = f.ground && o.mx && !g.solid(cx + Math.sign(o.mx), cy + 1) && g.tile(cx + Math.sign(o.mx), cy + 1) !== '=' && p.slice(0, 4).every(c => c[1] <= cy);
    this.climb(f, o, ahead || gap); if (b > cy && g.tile(cx, cy + 1) === '=') o.my = 1;
  }
  climb(f, o, up) { o.jump = up ? f.ground || (f.vy > -70 && f.flaps > 0) ? !f.held : f.vy < 0 : false; }
  /* what is under a point: '#', '=', or '^' */
  under(g, x, y) { const i = Math.floor(x / T); for (let j = Math.floor(y / T); j < ROWS; j++) if ('#=^'.includes(g.tile(i, j))) return g.tile(i, j); return '#'; }

  think(g, dt) {
    const f = g.fighters[this.id], o = this.out, rnd = g.rng; o.atk = o.portal = o.sup = o.dash = o.jump = false; o.my = 0;
    if (f.dead) { this.path = null; return o; }
    this.portalT -= dt; this.t -= dt; this.flip -= dt;
    const foes = g.fighters.filter(e => e !== f && !e.dead);
    if (!foes.length) { o.mx = 0; return o; }
    const cost = e => Math.hypot(e.x - f.x, e.y - f.y) + e.hp * .03, seen = foes.filter(e => !g.hidden(e, f)).sort((a, b) => cost(a) - cost(b));
    const e = seen[0] || foes[0], dist = Math.hypot(e.x - f.x, e.y - f.y), los = !!seen[0] && g.sees(f, e), range = f.kit.range;
    if (this.flip <= 0) { this.flip = .5 + rnd() * .8; if (rnd() < .6) this.strafe *= -1; this.miss = (rnd() - .5) * 2 * this.s.err; }
    if (los && dist < range * 1.2 && !f.cast) { const v = f.kit.atk.v; o.aim = Math.atan2(e.y + e.vy * dist / v * .7 - f.y, e.x + e.vx * dist / v - f.x) + (this.miss || 0); o.dist = dist; }

    if (this.t <= 0) {
      this.t = this.s.think * (.7 + rnd() * .6); this.hop = false; this.refugeT = (this.refugeT || 0) - 1;
      const weak = f.hp < f.kit.hp * .34 && e.hp > f.hp * .8, level = H - g.inset, wet = g.inset && f.y > level - 170;
      if (wet) this.path = this.route(g, f, ...g.map.high);
      else if (weak && (los || dist < 300)) {                                                       // break away and heal
        if (!this.refuge || this.refugeT <= 0) { const { q, N } = this.explore(g, clamp(Math.floor(f.x / T), 1, COLS - 2), clamp(Math.floor(f.y / T), 1, ROWS - 2), 3); let best = -1e9;
          for (let i = 0; i < 14; i++) { const c = Math.floor(q[Math.floor(rnd() * q.length)] / N), a = c % COLS, b = (c - a) / COLS, x = (a + .5) * T, y = (b + .5) * T, v = Math.hypot(x - e.x, y - e.y) + (g.sees({ x, y }, e) ? 0 : 160); if (v > best) { best = v; this.refuge = [a, b]; } } this.refugeT = 5; }
        this.path = this.route(g, f, ...this.refuge);
      } else if (los && dist < range * .95) {                                                       // hold range, weave and hop
        this.path = null; const want = range * (range > 300 ? .62 : .42), dx = e.x - f.x, k = clamp((Math.abs(dx) - want) / 50, -1, 1);
        this.mx = Math.abs(k) > .5 ? Math.sign(dx || 1) * Math.sign(k) : this.strafe; this.hop = rnd() < .3 || e.y < f.y - 90;
      } else this.path = this.route(g, f, Math.floor(e.x / T), Math.floor(e.y / T));

      for (const s of g.shots) if (s.owner !== f.id) {                                              // get out from under what is about to land
        const dx = f.x - s.x, dy = f.y - s.y, v = Math.hypot(s.vx, s.vy), along = (dx * s.vx + dy * s.vy) / v, off = (dx * s.vy - dy * s.vx) / v;
        if (along > 0 && along < 210 && Math.abs(off) < 36 && rnd() < this.s.dodge) { if (Math.abs(s.vx) > Math.abs(s.vy)) this.hop = true; else this.mx = off > 0 ? 1 : -1; if (f.dashCd <= 0 && rnd() < this.s.dodge * .4) { o.dash = true; o.my = f.ground ? -1 : 0; } break; }
      }
      if (this.last && this.path && Math.hypot(f.x - this.last[0], f.y - this.last[1]) < 2) { this.path = null; this.mx = rnd() < .5 ? 1 : -1; this.hop = true; }
      this.last = [f.x, f.y];
      if (los && dist < range * .97 && f.ammo > 0 && rnd() < this.s.fire) o.atk = true;
      if (f.charge >= 1 && los && dist < ({ meteor: 420, nova: 250, strike: 290, well: 290 })[f.kit.sup] && rnd() < this.s.fire) o.sup = true;
      if (this.portalT <= 0 && f.portalCd <= 0 && (!los || weak || rnd() < .3)) {                   // one door here, one door near the prey
        const here = !f.portals[1 - f.next] || weak; let best = null;
        for (let i = 0; i < 24; i++) {
          const a = rnd() * Math.PI * 2, s = g.spot(f, a); if (!s?.p || s.p.y > level) continue;
          const v = here ? s.h.t + (s.p.ny > 0 ? 150 : 0) : Math.hypot(s.p.x - e.x, s.p.y - e.y) * (weak ? -1 : 1);
          if (!best || v < best[0]) best = [v, a];
        }
        if (best) { o.aim = best[1]; o.portal = true; o.atk = o.sup = false; this.portalT = here ? .9 : this.s.portal * (.8 + rnd() * .5); }
      }
    }
    if (this.path?.length) this.follow(g, f, o); else { o.mx = this.mx; this.climb(f, o, this.hop); if (!f.ground && f.vy > 0) this.hop = false; }
    if (this.under(g, f.x + o.mx * 46, f.y) === '^' && !this.path) { this.mx = o.mx = -o.mx; this.strafe *= -1; }   // stay off the lava
    if (this.under(g, f.x, f.y) === '^' && f.vy > 60) { if (!this.path) o.mx = f.x < COLS * T / 2 ? -1 : 1; if (f.flaps > 0) o.jump = !f.held; else { o.jump = true; if (f.dashCd <= 0) { o.dash = true; o.my = -.6; } } }
    return o;
  }
}
if (typeof module !== 'undefined') module.exports = { Brain }; else root.Brain = Brain;
})(globalThis);
