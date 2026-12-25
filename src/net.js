/* Online fights. The host's browser is the referee: it runs the real fight and sends out the whole
   state about 30 times a second. Each guest sends its controls, plays ahead locally so it feels
   instant, and rewinds onto each state that arrives. Any message may be lost: the next replaces it. */
(function (root) {
const SJ = typeof module !== 'undefined' ? require('./core.js') : root.SJ;
const { STEP } = SJ, HOLD = 6, MAX_REPLAY = 48, BTN = ['atk', 'portal', 'sup', 'dash', 'jump'], KINDS = ['flame', 'lance', 'bolt', 'scythe', 'meteor'], TYPES = ['atk', 'portal', 'sup'];
const NUM = ['x', 'y', 'vx', 'vy', 'aim', 'face', 'hp', 'ammo', 'load', 'charge', 'respawn', 'dashT', 'dashCd', 'portalCd', 'slow', 'boost', 'safe', 'calm', 'shown', 'strike', 'burn', 'next', 'wins', 'kos', 'warps', 'ground', 'coyote', 'buf', 'flaps', 'held', 'rise'];
const r2 = v => Math.round((v || 0) * 100) / 100, r0 = v => Math.round((v || 0) * 10) / 10, num = (v, d = 0) => Number.isFinite(v) ? v : d;

/* ---- the whole fight as a short list of numbers ---- */
function pack(g) {
  return {
    s: [g.round, r2(g.time), r2(g.countdown), r2(g.ending), g.over ? g.over.id : -1, g.done ? 1 : 0, g.sid || 0],
    f: g.fighters.map(f => [NUM.map(k => k === 'charge' ? Math.round(f[k] * 1000) / 1000 : r2(f[k])), f.dead ? 1 : 0,
      f.cast ? [TYPES.indexOf(f.cast.type), r2(f.cast.t), f.cast.max, r2(f.cast.a), r0(f.cast.d)] : 0, f.burst ? [r2(f.burst.a), f.burst.i, r2(f.burst.t)] : 0,
      f.struck ? f.struck : 0, f.portals.map(p => p ? [p.x, p.y, p.nx, p.ny] : 0)]),
    h: g.shots.slice(-44).map(s => [s.sid, s.owner, KINDS.indexOf(s.kind), r0(s.x), r0(s.y), Math.round(s.vx), Math.round(s.vy), r2(s.life), r2(s.max), s.size, s.bounce, s.warped ? 1 : 0, s.dmg, s.slow || 0, s.hit.reduce((m, i) => m | 1 << i, 0)]),
    b: g.bolts.map(b => [b.owner, b.slot, r0(b.x), r0(b.y), r0(b.x0), r0(b.y0), r2(b.a), r2(b.age)]),
    z: g.zones.map(z => [z.kind === 'well' ? 1 : 0, z.owner, r0(z.x), r0(z.y), z.r, r2(z.t), z.max]),
  };
}
function unpack(g, d) {
  const [round, time, countdown, ending, over, done, sid] = d.s;
  Object.assign(g, { round, time, countdown, ending, over: over >= 0 ? g.fighters[over] : null, done: !!done, sid });
  g.inset = g.mode === 'duel' ? SJ.flood(time) : 0;
  d.f.forEach(([n, dead, cast, burst, struck, portals], i) => {
    const f = g.fighters[i]; if (!f) return;
    NUM.forEach((k, j) => { f[k] = num(n[j]); }); f.dead = !!dead;
    f.cast = cast ? { type: TYPES[cast[0]] || 'atk', t: cast[1], max: cast[2] || .1, a: cast[3], d: cast[4] } : null;
    f.burst = burst ? { a: burst[0], i: burst[1], t: burst[2] } : null; f.struck = struck || [];
    const old = f.portals;
    f.portals = [0, 1].map(j => { const p = portals[j]; if (!p) return null; const same = old.find(o => o && o.x === p[0] && o.y === p[1] && o.nx === p[2] && o.ny === p[3]); return same || { x: p[0], y: p[1], nx: p[2], ny: p[3], owner: i, slot: j }; });
  });
  const trails = new Map(g.shots.map(s => [s.sid, s]));
  g.shots = d.h.map(([sid, owner, k, x, y, vx, vy, life, max, size, bounce, warped, dmg, slow, hit]) => {
    const old = trails.get(sid), kind = KINDS[k] || 'flame', atk = g.fighters[owner].kit.atk;
    return { shot: true, sid, owner, kind, x, y, vx, vy, life, max, age: max - life, size, r: Math.min(size, 10), bounce, warped: !!warped, dmg, slow, pierce: kind === 'scythe' || (kind === 'lance' && size === 9), leech: kind === 'scythe' ? atk.leech : 0,
      hit: g.fighters.map(f => f.id).filter(i => hit >> i & 1), trail: old && Math.hypot(old.x - x, old.y - y) < 130 ? old.trail : [] };
  });
  g.bolts = d.b.map(([owner, slot, x, y, x0, y0, a, age]) => ({ owner, slot, x, y, x0, y0, a, age }));
  g.zones = d.z.map(([w, owner, x, y, r, t, max]) => ({ kind: w ? 'well' : 'fire', owner, x, y, r, t, max }));
}

/* Events refer to fighters by number on the wire. */
const packEvent = e => { const o = {}; for (const k in e) { const v = e[k]; if (v === undefined) continue; o[k] = v && v.kit ? { F: v.id } : typeof v === 'number' ? r2(v) : v && typeof v === 'object' && !Array.isArray(v) ? { x: v.x, y: v.y, nx: v.nx, ny: v.ny, owner: v.owner } : Array.isArray(v) ? v.map(r2) : v; } return o; };
const unpackEvent = (g, e) => { const o = {}; for (const k in e) { const v = e[k]; o[k] = v && typeof v === 'object' && 'F' in v ? g.fighters[v.F] : v; } return o; };

/* A press is counted, and held for a few steps, so a quick tap survives lost messages. */
class Presses {
  constructor() { this.n = BTN.map(() => 0); this.was = BTN.map(() => false); this.left = BTN.map(() => 0); }
  read(c) { BTN.forEach((k, i) => { const on = !!c[k]; if (on && !this.was[i]) { this.n[i]++; this.left[i] = HOLD; } this.was[i] = on; }); }
  apply(c) { const o = { ...c }; BTN.forEach((k, i) => { if (this.left[i] > 0) { o[k] = true; this.left[i]--; } }); return o; }
}

const idle = () => ({ mx: 0, my: 0, aim: 0, dist: 260 });
class Host {
  /* `guests` are the fighters played from elsewhere. The host is always fighter 0. */
  constructor(game, guests = [1]) { this.g = game; this.seq = 0; this.evN = 0; this.log = []; this.clock = 0; this.far = []; this.ins = []; guests.forEach(i => this.join(i)); }
  join(i) { this.far[i] = { t: -1, age: 0, p: new Presses(), cur: idle() }; }
  drop(i) { this.far[i] = null; }
  receive(m, i = 1) {
    const f = this.far[i]; if (!f || !m || !Array.isArray(m.v) || !Array.isArray(m.c) || !(m.t > f.t)) return;
    const [mx, my, aim, dist, held] = m.v.map(v => num(v)); f.t = m.t; f.age = 0;
    f.cur = { mx: SJ.clamp(mx, -1, 1), my: SJ.clamp(my, -1, 1), aim, dist: SJ.clamp(dist, 0, 2000) }; BTN.forEach((k, j) => { f.cur[k] = !!(held >> j & 1); if (num(m.c[j]) > f.p.n[j]) { f.p.n[j] = m.c[j]; f.p.left[j] = HOLD; } });
  }
  /* `cpu(i)` gives the controls for fighters nobody is playing */
  step(mine, cpu = idle) { this.ins = this.g.fighters.map((_, i) => { const f = this.far[i]; if (f) f.age++; return i === 0 ? mine : f ? f.p.apply(f.cur) : cpu(i); }); this.g.step(this.ins); this.clock += STEP; }
  /* everything that happened goes out for half a second, so the guest sees it even if some are lost */
  note(events) { for (const e of events) if (!(e.type === 'warp' && !e.fighter)) this.log.push([++this.evN, this.clock, packEvent(e)]); this.log = this.log.filter(e => this.clock - e[1] < .5); }
  state() {
    const d = { q: ++this.seq, k: this.g.fighters.map((_, i) => { const f = this.far[i]; return f ? [f.t, f.age, f.p.n] : 0; }), m: this.g.fighters.map((_, i) => { const m = this.ins[i] || idle(); return [r2(m.mx), r2(m.my), r2(num(m.aim)), m.jump ? 1 : 0]; }), ...pack(this.g), e: this.log.map(e => [e[0], e[2]]) };
    while (d.e.length && JSON.stringify(d).length > 3700) d.e.shift(); while (d.h.length && JSON.stringify(d).length > 3700) d.h.shift();
    return d;
  }
}

class Guest {
  constructor(game, id = 1) { this.g = game; this.id = id; game.predict = true; this.tick = 0; this.hist = []; this.pulses = []; this.p = new Presses(); this.q = 0; this.ev = 0; this.foes = game.fighters.map(idle); this.got = false; }
  step(c) {
    const n = [...this.p.n]; this.p.read(c); this.p.n.forEach((v, i) => { if (v > n[i]) this.pulses.push({ tick: this.tick, i, n: v }); });
    this.last = c; const input = this.p.apply(c); this.hist[this.tick % 128] = input; this.tick++;
    if (this.got) this.sim(input);
  }
  sim(input) { this.g.step(this.foes.map((f, i) => i === this.id ? input : f)); }
  packet() { const c = this.last || {}; return { t: this.tick, v: [r2(c.mx), r2(c.my), Number.isFinite(c.aim) ? Math.round(c.aim * 1000) / 1000 : this.g.fighters[this.id].aim, Math.round(num(c.dist, 260)), BTN.reduce((m, k, i) => m | (c[k] ? 1 << i : 0), 0)], c: this.p.n }; }
  /* Returns the events not seen before. */
  receive(d) {
    if (!d || !(d.q > this.q) || !Array.isArray(d.f) || d.f.length !== this.g.fighters.length) return [];
    this.q = d.q; this.got = true; const g = this.g, keep = g.events; g.events = []; unpack(g, d); this.foes = d.m.map(m => ({ mx: num(m[0]), my: num(m[1]), aim: num(m[2]), dist: 260, jump: !!m[3] }));
    const [at, age, seen] = d.k[this.id] || [-1, 0, []];
    this.pulses = this.pulses.filter(p => p.n > num(seen[p.i]) && this.tick - p.tick < 120);
    const from = Math.max(at >= 0 ? at + age : this.tick, this.tick - MAX_REPLAY), late = this.pulses.filter(p => p.tick < from);
    for (let t = from, k = 0; t < this.tick; t++, k++) { const input = { ...this.hist[t % 128] }; if (k < HOLD) for (const p of late) input[BTN[p.i]] = true; this.sim(input); }
    g.events = keep;
    const fresh = d.e.filter(e => e[0] > this.ev); if (fresh.length) this.ev = fresh[fresh.length - 1][0];
    return fresh.map(e => unpackEvent(g, e[1]));
  }
  /* The guest shows its own moves at once and takes everything else from the host. */
  static own(e, id = 1) { return ['cast', 'fire', 'dash', 'jump', 'flap', 'land'].includes(e.type) && e.f && e.f.id === id; }
}

/* ---- finding someone: everybody waiting is in the lobby; the higher id asks the lowest one free ---- */
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
function pair(me, vs, peers) {
  const free = peers.filter(p => p.peer !== me && p.kind !== 'agent' && p.presence.w === 1).sort((a, b) => a.peer < b.peer ? -1 : 1), of = id => free.find(p => p.peer === id);
  if (vs) { const t = of(vs); if (!t || (t.presence.vs && t.presence.vs !== me)) return { vs: null }; return { vs, go: t.presence.vs === me, them: t }; }
  const asks = free.find(p => p.presence.vs === me); if (asks) return { vs: asks.peer, go: true, them: asks };
  const t = free.find(p => !p.presence.vs); return { vs: t && t.peer < me ? t.peer : null };
}
/* A brawl gathers everyone waiting; the lowest id of the first four leads and names who is in. It goes
   ahead at four, or as soon as any of them asks to start. Whoever is missing is played by a CPU. */
function gather(me, peers, done) {
  const call = peers.filter(p => { const g = p.presence.go; return g && g.n !== done && Array.isArray(g.l) && g.l[0] === p.peer && g.l.length <= 4 && g.l.includes(me) && Array.isArray(g.d) && typeof g.n === 'string'; }).sort((a, b) => a.peer < b.peer ? -1 : 1)[0];
  if (call) return { go: call.presence.go };
  const group = peers.filter(p => p.kind !== 'agent' && p.presence.w === 2).sort((a, b) => a.peer < b.peer ? -1 : 1).slice(0, 4);
  return { group, start: group[0]?.peer === me && (group.length === 4 || (group.length > 1 && group.some(p => p.presence.r === 1))) };
}
const roomName = (a, b) => 'duel-' + [a, b].sort().map(s => hash(s).toString(36)).join('-');

const api = { pack, unpack, Host, Guest, Presses, pair, gather, roomName, hash };
if (typeof module !== 'undefined') module.exports = api; else root.Net = api;
})(globalThis);
