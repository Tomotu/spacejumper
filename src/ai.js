/* CPU rivals. They get the same controls as a person, and find their way through open portals. */
(function (root) {
const SJ = typeof module !== 'undefined' ? require('./core.js') : root.SJ;
const { T, COLS, ROWS, clamp, turn } = SJ;
const SKILL = [{ err: .3, think: .42, dodge: .15, fire: .4, portal: 9 }, { err: .13, think: .22, dodge: .55, fire: .75, portal: 5 }, { err: .045, think: .1, dodge: .95, fire: 1, portal: 3.2 }];

class Brain {
  constructor(id, level = 1) { Object.assign(this, { id, s: SKILL[level], t: 0, strafe: 1, flip: 0, portalT: 1.5, out: { mx: 0, my: 0, aim: 0 }, aim: null, last: null }); }

  /* steps to the target from every tile, counting a portal pair as one step */
  field(g, tx, ty) {
    const d = new Int16Array(COLS * ROWS).fill(999), q = [[tx, ty]], jump = {};
    for (const [p, r] of g.links()) for (const o of [-1, 0]) {
      const c = v => [Math.floor((v.x + v.nx * 20 + (v.nx ? 0 : o * T + 20)) / T), Math.floor((v.y + v.ny * 20 + (v.nx ? o * T + 20 : 0)) / T)];
      const [px, py] = c(p), [rx, ry] = c(r); (jump[rx + ry * COLS] ||= []).push([px, py]);
    }
    if (g.solid(tx, ty)) return d;
    d[tx + ty * COLS] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i], n = d[x + y * COLS] + 1, near = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], ...(jump[x + y * COLS] || [])];
      for (const [a, b] of near) if (!g.solid(a, b) && g.tile(a, b) !== '^' && d[a + b * COLS] > n) { d[a + b * COLS] = n; q.push([a, b]); }
    }
    return d;
  }
  /* direction to walk to follow the field */
  route(g, f, tx, ty) {
    const d = this.field(g, tx, ty), cx = Math.floor(f.x / T), cy = Math.floor(f.y / T), here = d[cx + cy * COLS];
    for (const [p, q] of g.links()) {
      const a = g.local(p, f.x, f.y), e = d[Math.floor((q.x + q.nx * 20) / T) + Math.floor((q.y + q.ny * 20) / T) * COLS];
      if (a.d > 0 && a.d < 70 && Math.abs(a.o) < 60 && e < here - 2) {
        const [tx2, ty2] = SJ.tangent(p), k = Math.abs(a.o) > 18 ? -Math.sign(a.o) : 0, w = Math.abs(a.o) > 22 && a.d < 24 ? 0 : 1;
        return [-p.nx * w + tx2 * k, -p.ny * w + ty2 * k];
      }
    }
    let best = here, bx = cx, by = cy;
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = cx + x, b = cy + y; if (g.solid(a, b) || (x && y && (g.solid(a, cy) || g.solid(cx, b)))) continue;
      if (d[a + b * COLS] < best) { best = d[a + b * COLS]; bx = a; by = b; }
    }
    const dx = (bx + .5) * T - f.x, dy = (by + .5) * T - f.y, l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }

  think(g, dt) {
    const f = g.fighters[this.id], o = this.out, rnd = g.rng; o.atk = o.portal = o.sup = o.dash = false;
    if (f.dead) return o;
    this.portalT -= dt; this.t -= dt; this.flip -= dt;
    const foes = g.fighters.filter(e => e !== f && !e.dead);
    if (!foes.length) { o.mx = o.my = 0; return o; }
    const seen = foes.filter(e => !g.hidden(e, f)).sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) + a.hp * .03 - Math.hypot(b.x - f.x, b.y - f.y) - b.hp * .03);
    const e = seen[0] || foes[0], dist = Math.hypot(e.x - f.x, e.y - f.y), los = !!seen[0] && g.sees(f, e);
    if (los && dist < f.kit.range * 1.2) {                       // lead the target, with a wobble that depends on skill
      const v = f.kit.atk.v, a = Math.atan2(e.y + e.vy * dist / v - f.y, e.x + e.vx * dist / v - f.x);
      if (this.flip <= 0) { this.flip = .5 + rnd() * .8; if (rnd() < .6) this.strafe *= -1; this.miss = (rnd() - .5) * 2 * this.s.err; }
      o.aim = a + (this.miss || 0); o.dist = dist;
    }
    if (this.t > 0) return o;
    this.t = this.s.think * (.7 + rnd() * .6);
    const weak = f.hp < f.kit.hp * .34 && e.hp > f.hp * .8, storm = g.inset > 60;
    let mx = 0, my = 0;
    if (weak && !storm && (los || dist < 300)) {                                                  // break away and heal
      let best = -1e9;
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, x = f.x + Math.cos(a) * 80, y = f.y + Math.sin(a) * 80;
        if (g.solid(Math.floor(x / T), Math.floor(y / T)) || g.at(x, y) === '^') continue;
        const s = Math.hypot(x - e.x, y - e.y) + (g.sees({ x, y }, e) ? 0 : 130) - Math.hypot(x - COLS * T / 2, y - ROWS * T / 2) * .12 + rnd() * 20;
        if (s > best) { best = s; mx = Math.cos(a); my = Math.sin(a); }
      }
    } else if (storm && Math.hypot(f.x - COLS * T / 2, (f.y - ROWS * T / 2) * 1.6) > 420 - g.inset) [mx, my] = this.route(g, f, 11, 8);
    else if (los && dist < f.kit.range * .95) {                                                   // hold range and circle
      const ux = (e.x - f.x) / dist, uy = (e.y - f.y) / dist, want = f.kit.range * (f.kit.range > 300 ? .68 : .5), k = clamp((dist - want) / 60, -1, 1);
      mx = ux * k - uy * this.strafe * .9; my = uy * k + ux * this.strafe * .9;
    } else [mx, my] = this.route(g, f, Math.floor(e.x / T), Math.floor(e.y / T));

    const ax = f.x + mx * 46, ay = f.y + my * 46;                                                  // do not stroll into lava
    if (g.at(ax, ay) === '^') { [mx, my] = [-my, mx]; this.strafe *= -1; }
    for (const s of g.shots) if (s.owner !== f.id) {                                               // sidestep what is about to land
      const dx = f.x - s.x, dy = f.y - s.y, v = Math.hypot(s.vx, s.vy), along = (dx * s.vx + dy * s.vy) / v, off = (dx * s.vy - dy * s.vx) / v;
      if (along > 0 && along < 190 && Math.abs(off) < 34 && rnd() < this.s.dodge) {
        const k = off > 0 ? 1 : -1; mx = s.vy / v * k; my = -s.vx / v * k; o.dash = f.dashCd <= 0 && rnd() < this.s.dodge * .5; break;
      }
    }
    if (this.last && Math.hypot(f.x - this.last[0], f.y - this.last[1]) < 2 && Math.hypot(mx, my) > .3) { const a = rnd() * 7; mx = Math.cos(a); my = Math.sin(a); }
    this.last = [f.x, f.y]; o.mx = mx; o.my = my;

    if (los && dist < f.kit.range * .97 && f.ammo > 0 && rnd() < this.s.fire) o.atk = true;
    if (f.charge >= 1 && los && dist < ({ meteor: 420, nova: 250, strike: 290, well: 290 })[f.kit.sup] && rnd() < this.s.fire) o.sup = true;
    else if (!los && !weak && dist > 330 && f.dashCd <= 0 && rnd() < .05) o.dash = true;
    if (this.portalT <= 0 && f.portalCd <= 0 && (!los || weak || rnd() < .3)) {                    // one door here, one door near the prey
      const near = !!f.portals[1 - f.next] === false || weak; let best = null;
      for (let i = 0; i < 20; i++) {
        const a = rnd() * Math.PI * 2, s = g.spot(f, a); if (!s?.p) continue;
        const v = near ? s.h.t : Math.hypot(s.p.x - e.x, s.p.y - e.y) * (weak ? -1 : 1);
        if (!best || v < best[0]) best = [v, a];
      }
      if (best) { o.aim = best[1]; o.portal = true; o.atk = o.sup = false; this.portalT = near ? .9 : this.s.portal * (.8 + rnd() * .5); }
    }
    return o;
  }
}
if (typeof module !== 'undefined') module.exports = { Brain }; else root.Brain = Brain;
})(globalThis);
