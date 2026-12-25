/* Input, sound, effects and the frame loop around the arena rules. */
(function () {
const { Game, DRAGONS, MAPS, T, COLS, ROWS, STEP, HALF, DASH_CD, PORTAL_CD, tangent, portalMatrix, mapPoint, mapAngle, clamp, turn } = SJ;
const { W, H, SKIN, poly, line, disc, ring, glow, zap } = Art, $ = id => document.getElementById(id), TAU = Math.PI * 2;
const cv = $('game'), ctx = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
/* 3D where the device can do it, the flat drawing otherwise */
const no3d = new URLSearchParams(location.search).has('flat'), attempt = fn => { try { return fn(); } catch (e) { console.warn('No 3D here, drawing flat instead.', e); return null; } };
const gl = !no3d && window.View3D ? attempt(() => View3D.create($('gl'), matchMedia('(pointer: coarse)').matches)) : null, posed = gl && attempt(() => View3D.stage()); if (!gl) $('gl').remove();
const [floorC, floorX] = layer(), [snapC, snapX] = layer();

/* ---- choices, remembered ---- */
let pick = { a: 0, b: 1, mode: 'duel', foe: 'cpu', level: '1' };
try { const s = JSON.parse(localStorage.getItem('spacejumper-arena')); if (s && DRAGONS[s.a] && DRAGONS[s.b]) pick = { ...pick, ...s }; } catch {}
const remember = () => { try { localStorage.setItem('spacejumper-arena', JSON.stringify(pick)); } catch {} };

let game, brains, views, fx = [], clock = 0, scale = 1, shake = 0, freeze = 0, slow = 0, playing = false, banner = null, mapIndex = 0, me = 0, net = null;
const twoUp = () => !net && pick.foe === 'p2';

function newMatch(demo) {
  me = 0;
  const others = [0, 1, 2, 3].filter(i => i !== pick.a && i !== pick.b), foeB = pick.b;
  const list = demo ? [0, 1, 2, 3] : pick.mode === 'duel' ? [pick.a, foeB] : [pick.a, foeB, ...others].slice(0, 4);
  game = new Game({ dragons: list, mode: demo ? 'brawl' : pick.mode, map: mapIndex = (mapIndex + 1) % MAPS.length });
  brains = game.fighters.map((f, i) => !demo && (i === 0 || (i === 1 && pick.foe === 'p2')) ? null : new Brain(i, demo ? 1 : +pick.level));
  dress();
}
function dress() {
  views = game.fighters.map(() => ({ chain: [], flap: Math.random() * 6, beat: 0, wing: .2, fold: .7, turn: 1, lean: 0, head: 0, run: 0, stride: 0, air: 0, squash: 0, jaw: 0, kick: 0, flash: 0, shownHp: 1, warpT: 0, trail: [], ox: 0, oy: 0 }));
  fx = []; banner = null; slow = freeze = 0; paint();
}
function resize() {
  const vw = innerWidth, vh = innerHeight, w = Math.min(vw, vh * W / H);
  scale = w * Math.min(2, devicePixelRatio || 1) / W;
  for (const c of [cv, floorC, snapC]) { c.width = Math.round(W * scale); c.height = Math.round(H * scale); }
  for (const c of [cv, $('gl')]) if (c) { c.style.width = w + 'px'; c.style.height = w * H / W + 'px'; } gl?.size(w, w * H / W); if (game) paint();
}
function paint() { if (gl) return gl.build(game); floorX.setTransform(scale, 0, 0, scale, 0, 0); Art.scene(floorX, game); }

/* ---- sound ---- */
let ac, noiseBuf;
const live = () => ac && playing && $('mute').getAttribute('aria-pressed') !== 'true';
function tone(f0, f1, dur, type = 'sine', vol = .1, delay = 0) {
  if (!live()) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
function hiss(f0, f1, dur, vol = .2) {
  if (!live()) return; if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noiseBuf; b.type = 'bandpass'; b.Q.value = .8;
  b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(b).connect(g).connect(ac.destination); s.start(t); s.stop(t + dur);
}
const wake = () => { try { ac ||= new AudioContext(); ac.resume(); } catch {} };

/* ---- effects ---- */
const jolt = n => { if (!calm) shake = Math.max(shake, n); };
function burst(x, y, col, n, v, o = {}) {
  for (let i = 0; i < (calm ? n / 3 : n); i++) { const a = o.a !== undefined ? o.a + (Math.random() - .5) * (o.w || 1) : Math.random() * TAU, s = v * (.25 + Math.random());
    fx.push({ k: 'bit', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: o.shard ? 900 : 60, col, r: (o.r || 3) * (.5 + Math.random()), life: 1, rate: 1.6 + Math.random() * 2, shard: o.shard }); }
}
const wave = (x, y, col, r, rate = 2.6, w = 7) => fx.push({ k: 'wave', x, y, col, r, w, life: 1, rate });
const hot = i => SKIN[game.fighters[i].kit.id].hot, coreOf = i => SKIN[game.fighters[i].kit.id].core;
const say = (x, y, text, col, size = 20) => fx.push({ k: 'text', x, y, vx: (Math.random() - .5) * 40, vy: -70, text, col, size, life: 1, rate: 1.3 });
const facing = f => Math.cos(f.aim) < 0 ? -1 : 1, mouth = f => [f.x + facing(f) * 27 + Math.cos(f.aim) * 26, f.y - 18 + Math.sin(f.aim) * 36];

const on = {
  round: e => { banner = { text: game.mode === 'duel' ? `Round ${e.n}` : 'Brawl', t: 2.2, max: 2.2 }; },
  fight: () => { banner = { text: 'Fight', t: .8, max: .8 }; tone(110, 55, .5, 'sawtooth', .16); hiss(900, 120, .4); },
  spawn: ({ f }) => { if (views) { const v = views[f.id]; v.chain = []; v.shownHp = 1; v.trail = []; wave(f.x, f.y, hot(f.id), 80); glowPop(f.x, f.y, hot(f.id), 90); } },
  jump: ({ f }) => { views[f.id].squash = -.7; burst(f.x, f.y + 17, '#8a8d95', 7, 130, { a: -Math.PI / 2, w: 2.6, r: 4 }); tone(190, 330, .1, 'triangle', .05); },
  flap: ({ f }) => { views[f.id].beat = 1; wave(f.x, f.y + 16, '#c9ccd4', 46, 4, 3); burst(f.x, f.y + 14, hot(f.id), 10, 220, { a: Math.PI / 2, w: 1.4 }); hiss(300, 900, .16, .2); },
  land: ({ f, v }) => { views[f.id].squash = Math.min(1, v / 900); burst(f.x, f.y + 17, '#8a8d95', 4 + v / 90, 60 + v / 6, { a: -Math.PI / 2, w: 2.9, r: 4 }); if (v > 800) jolt(4); tone(100, 50, .08, 'sine', .1); },
  cast: ({ f, what }) => { if (what === 'portal') { tone(90, 420, .2, 'sawtooth', .05); hiss(200, 2400, .2, .12); } else if (what === 'sup') { tone(60, 300, .25, 'square', .08); wave(f.x, f.y, hot(f.id), 95, 3.4, 9); jolt(3); } },
  fire: ({ f, what, a }) => {
    const v = views[f.id], [x, y] = mouth(f), c = hot(f.id); v.kick = what === 'atk' ? .6 : 1; v.jaw = 1;
    if (what === 'portal') { jolt(5); wave(x, y, c, 70, 4, 10); wave(x, y, '#ffffff', 40, 5, 4); burst(x, y, c, 26, 420, { a, w: 1.1, r: 4 }); burst(f.x, f.y, '#8a8d95', 10, 140, { a: a + Math.PI, w: 1.4, r: 5 }); glowPop(x, y, c, 110); tone(520, 70, .3, 'sawtooth', .13); hiss(3200, 300, .28, .25); }
    else if (what === 'sup') { jolt(9); glowPop(x, y, c, 170); burst(x, y, c, 40, 460, { r: 5 }); tone(160, 40, .6, 'sawtooth', .18); hiss(1500, 90, .6, .35); }
    else { glowPop(x, y, c, 55); burst(x, y, c, 6, 260, { a, w: .8 }); ({ cinder: () => hiss(900, 250, .2, .22), rime: () => { tone(1500, 500, .16, 'triangle', .1); hiss(5000, 2000, .1, .1); }, volt: () => tone(900, 200, .13, 'square', .05), grave: () => { hiss(500, 1300, .16, .2); tone(200, 90, .15, 'sine', .15); } })[f.kit.id](); }
  },
  open: ({ p, owner, linked }) => {
    const c = hot(owner), a = Math.atan2(p.ny, p.nx); p.seen = clock; jolt(6);
    wave(p.x, p.y, c, 120, 2.6, 12); wave(p.x, p.y, '#ffffff', 60, 4, 5); glowPop(p.x, p.y, c, 160); burst(p.x, p.y, c, 34, 420, { a, w: 2.6, r: 4 }); burst(p.x, p.y, '#6c707a', 14, 260, { a, w: 2.4, r: 6, shard: true });
    for (let i = 0; i < 7; i++) { const b = a + (Math.random() - .5) * 2.8, r = 50 + Math.random() * 60; fx.push({ k: 'zap', x: p.x, y: p.y, x1: p.x + Math.cos(b) * r, y1: p.y + Math.sin(b) * r, col: c, w: 3, life: 1, rate: 4 }); }
    tone(70, 240, .35, 'sawtooth', .13); hiss(300, 1800, .3, .22);
    if (linked) { const q = game.fighters[owner].portals.find(o => o && (o.x !== p.x || o.y !== p.y)); if (!q) return; fx.push({ k: 'zap', x: p.x, y: p.y, x1: q.x, y1: q.y, col: c, w: 4, life: 1, rate: 3.2 }); wave(q.x, q.y, c, 80); tone(330, 990, .3, 'triangle', .1, .08); }
  },
  close: ({ p, owner }) => { fx.push({ k: 'shut', p, id: game.fighters[owner].kit.id, life: 1, rate: 4 }); burst(p.x, p.y, hot(owner), 10, 120); },
  fizzle: ({ x, y, owner }) => { burst(x, y, '#8a8d95', 14, 160); burst(x, y, hot(owner), 8, 120); hiss(1200, 200, .2, .12); },
  warp: e => {
    const c = hot(e.owner), a = Math.atan2(e.ny, e.nx); wave(e.x, e.y, c, e.fighter ? 90 : 36, 3); burst(e.x, e.y, c, e.fighter ? 26 : 7, 330, { a, w: 1.5 });
    if (e.fighter) { const v = views[e.b.id]; v.chain = v.chain.map(q => mapPoint(e.m, ...q)); if (e.m[0] < 0) v.turn *= -1; v.warpT = .32; v.trail = []; jolt(4); tone(240, 900, .2, 'sine', .14); hiss(400, 3000, .2, .15); }
    else e.b.trail = [];
  },
  trick: ({ f }) => say(f.x, f.y - 60, 'Portal shot', '#ffffff', 24),
  hit: ({ f, dmg, by, x, y }) => {
    const v = views[f.id]; v.flash = 1; const c = by >= 0 ? hot(by) : '#ff4a1c'; burst(x, y, c, 9, 240); burst(x, y, '#ffffff', 3, 200, { r: 2 }); say(f.x, f.y - 46, dmg, by === me && playing ? '#ffffff' : '#ff9c86', 16 + Math.min(16, dmg / 70));
    if (dmg > 450) { freeze = Math.max(freeze, .045); jolt(6); } tone(180, 60, .12, 'square', .07); hiss(700, 200, .09, .16);
  },
  end: ({ x, y, kind, owner }) => { const c = hot(owner); if (kind === 'meteor') { jolt(15); glowPop(x, y, c, 260); wave(x, y, c, 150, 2, 16); wave(x, y, '#fff', 100, 3, 6); burst(x, y, c, 60, 520, { r: 6 }); burst(x, y, '#1c0b08', 18, 400, { r: 8, shard: true }); hiss(700, 50, .8, .5); tone(90, 28, .7, 'sine', .3); } else burst(x, y, c, 5, 130); },
  ping: ({ x, y, owner }) => { burst(x, y, hot(owner), 6, 200); wave(x, y, hot(owner), 22, 5, 3); tone(1300, 700, .05, 'square', .03); },
  dash: ({ f, a }) => { burst(f.x, f.y, '#8a8d95', 14, 200, { a: a + Math.PI, w: 1.2, r: 5 }); wave(f.x, f.y, hot(f.id), 46, 4, 4); hiss(500, 1800, .16, .2); },
  charged: ({ f }) => { wave(f.x, f.y, hot(f.id), 70, 2.4); if (f.id === me) tone(330, 660, .25, 'triangle', .1); },
  ko: ({ f, by }) => {
    const c = hot(f.id); freeze = .12; slow = game.mode === 'duel' ? 1.1 : .35; jolt(16); glowPop(f.x, f.y, c, 260); wave(f.x, f.y, c, 190, 1.7, 16); wave(f.x, f.y, '#fff', 110, 2.6, 6);
    burst(f.x, f.y, c, 60, 480, { r: 5 }); burst(f.x, f.y, SKIN[f.kit.id].scale, 26, 340, { r: 9, shard: true }); burst(f.x, f.y, SKIN[f.kit.id].bone, 16, 380, { r: 6, shard: true });
    banner = { text: 'Knockout', t: 1.1, max: 1.1, col: by ? hot(by.id) : '#fff' }; tone(140, 25, 1, 'sawtooth', .25); hiss(900, 60, .9, .4);
  },
  over: ({ f }) => { if (!playing) return; const g = game; setTimeout(() => { if (g === game && playing && $('card').hidden) result(f); }, 1700); },
};
/* two of the same dragon can meet online, so the later ones are numbered */
const called = f => { const n = game.fighters.filter(o => o.kit === f.kit && o.id <= f.id).length; return f.kit.name + (n > 1 ? ' ' + n : ''); };
function result(f) {
  const mine = f.id === me; $('cardTitle').textContent = twoUp() && f.id < 2 ? `Player ${f.id + 1} wins` : mine ? 'Victory' : 'Defeated'; $('cardTitle').style.color = hot(f.id);
  $('cardText').textContent = game.mode === 'duel' ? `${called(f)} takes it ${f.wins} to ${game.fighters.find(o => o !== f).wins}.` : `${mine && net ? 'You' : called(f)} reached ${f.kos} knockouts first.`; $('card').hidden = false; $('again').focus();
}
const glowPop = (x, y, col, r) => fx.push({ k: 'glow', x, y, col, r, life: 1, rate: 4 });

/* ---- input ---- */
const keys = {}, mouse = { x: 0, y: 0, l: false, r: false }, pads = {}, once = {};
addEventListener('keydown', e => {
  if (!playing || e.ctrlKey || e.metaKey || e.altKey || !$('card').hidden) return;
  if (e.code === 'Escape') return menu(); if (/^(Arrow|Space|Slash|Enter)/.test(e.code)) e.preventDefault(); if (!e.repeat) once[e.code] = true; keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; });
const track = e => { const r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * W; mouse.y = (e.clientY - r.top) / r.height * H; };
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') track(e); });
cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; wake(); track(e); });
/* mousedown, not pointerdown: the second button of a pair only shows up here */
cv.addEventListener('mousedown', e => { if (e.button === 0) { mouse.l = true; once.ml = true; } if (e.button === 2) { mouse.r = true; once.mr = true; } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', e => { if (playing) e.preventDefault(); });
for (const el of document.querySelectorAll('.pad')) {
  const p = pads[el.dataset.pad] = { x: 0, y: 0, on: false, fire: null }, knob = el.firstElementChild;
  const put = e => { const r = el.getBoundingClientRect(), s = Math.min(r.width, 90) / 2; let x = (e.clientX - r.left - r.width / 2) / s, y = (e.clientY - r.top - r.height / 2) / s; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } p.x = x; p.y = y; knob.style.transform = `translate(${x * r.width * .3}px,${y * r.height * .3}px)`; };
  el.addEventListener('pointerdown', e => { e.preventDefault(); wake(); el.setPointerCapture(e.pointerId); p.on = true; put(e); });
  el.addEventListener('pointermove', e => p.on && put(e));
  const up = ok => () => { if (!p.on) return; p.on = false; if (ok) p.fire = [p.x, p.y]; p.x = p.y = 0; knob.style.transform = ''; };
  el.addEventListener('pointerup', up(true)); el.addEventListener('pointercancel', up(false));
}
function target(f) {
  let best = null; for (const e of game.fighters) if (e !== f && !e.dead && (twoUp() || !game.hidden(e, f))) { const d = Math.hypot(e.x - f.x, e.y - f.y); if (!best || d < best[1]) best = [e, d]; }
  if (!best) return null; const [e, d] = best, t = Math.min(.6, d / f.kit.atk.v); return { a: Math.atan2(e.y + e.vy * t - f.y, e.x + e.vx * t - f.x), d };
}
function human(i) {
  const f = game.fighters[i], c = { mx: 0, my: 0, aim: NaN, dist: 260 }, k = n => keys[n] ? 1 : 0, hit = n => once[n] || keys[n];
  if (i === me) {
    c.mx = k('KeyD') - k('KeyA'); c.my = k('KeyS') - k('KeyW');
    if (coarse) {
      const m = pads.move; c.mx = m.x; c.my = m.y; c.jump = pads.jump.on; pads.jump.fire = null; const auto = target(f);
      const dir = v => Math.hypot(...v) > .3 ? { a: Math.atan2(v[1], v[0]), d: Math.hypot(...v) * 320 } : auto || { a: f.face, d: 240 };
      for (const n of ['atk', 'sup', 'portal', 'dash']) if (pads[n].fire) { const v = pads[n].fire; pads[n].fire = null; c[n] = true; if (n === 'dash') { if (Math.hypot(...v) > .3) [c.mx, c.my] = v; } else { const d = n === 'portal' && Math.hypot(...v) <= .3 ? { a: f.face, d: 0 } : dir(v); c.aim = d.a; c.dist = d.d; } }
        else if (pads[n].on && n !== 'dash' && Math.hypot(pads[n].x, pads[n].y) > .3) { c.aim = Math.atan2(pads[n].y, pads[n].x); f.aiming = n; }
    } else { const dx = mouse.x - f.x, dy = mouse.y - f.y; c.aim = Math.atan2(dy, dx); c.dist = Math.hypot(dx, dy); c.atk = mouse.l || once.ml; c.portal = mouse.r || once.mr; c.sup = hit('KeyE'); c.dash = hit('ShiftLeft') || hit('KeyQ'); c.jump = !!(hit('Space') || hit('KeyW')); }
  } else {
    c.mx = k('ArrowRight') - k('ArrowLeft'); c.my = k('ArrowDown') - k('ArrowUp'); c.atk = hit('Enter') || hit('NumpadEnter'); c.portal = hit('Slash'); c.sup = hit('Period'); c.dash = hit('ShiftRight'); c.jump = !!hit('ArrowUp');
    const t = target(f), g = [...(navigator.getGamepads?.() || [])].find(Boolean), z = v => Math.abs(v) > .2 ? v : 0;
    if (c.portal) c.aim = f.face; else if (t) { c.aim = t.a; c.dist = t.d; } else c.aim = f.face;
    if (g) { const b = n => g.buttons[n]?.pressed; c.mx = clamp(c.mx + z(g.axes[0]), -1, 1); c.my = clamp(c.my + z(g.axes[1]), -1, 1); c.atk ||= b(7); c.portal ||= b(6); c.sup ||= b(5) || b(3); c.dash ||= b(1) || b(4); c.jump ||= !!b(0); if (z(g.axes[2]) || z(g.axes[3])) { c.aim = Math.atan2(g.axes[3], g.axes[2]); c.dist = 300; } else if (b(6)) c.aim = f.face; }
  }
  return c;
}

/* ---- animation state for each dragon ---- */
function animate(dt) {
  const ease = (a, b, k) => a + (b - a) * Math.min(1, dt * k);
  game.fighters.forEach((f, i) => {
    const v = views[i]; if (f.dead) return; const dir = facing(f), cast = f.cast && 1 - f.cast.t / f.cast.max, dash = f.dashT > 0 || f.strike > 0, onto = f.ground || (!playing && !game.time);
    const nearDoor = v.warpT > 0 || game.links().some(([p]) => { const a = game.local(p, f.x, f.y); return a.d < 50 && a.d > -9 && Math.abs(a.o) < HALF; });
    v.turn = ease(v.turn, dir, 20); v.head = ease(v.head, Math.atan2(Math.sin(f.aim), Math.abs(Math.cos(f.aim))), 24); v.air = ease(v.air, onto ? 0 : 1, 16);
    v.stride = ease(v.stride, onto ? Math.min(1, Math.abs(f.vx) / 130) : 0, 14); v.run += f.vx * dir * dt * .075;
    const pitch = dash ? clamp(Math.atan2(f.vy, Math.abs(f.vx) + 1) * (f.vx * dir < 0 ? -1 : 1), -1.2, 1.2) : onto ? f.vx * dir * .0005 : clamp(f.vy / 1500, -.4, .55) + f.vx * dir * .0004;
    v.lean = ease(v.lean, pitch, dash ? 30 : 12); v.squash = ease(v.squash, 0, 11);
    /* wings: tucked on the ground, a hard downstroke on each wingbeat, spread wide to glide */
    v.beat = Math.max(0, v.beat - dt * 3.2); v.flap += dt * (onto ? 2.2 : f.glide ? 3 : 11);
    const spread = f.cast || f.burst ? .12 : 0; v.fold = ease(v.fold, dash ? 1 : nearDoor ? .92 : onto ? .82 - spread * 4 : f.vy > 420 && !f.glide ? .7 : 0, 14);
    const q = v.beat > 0 ? Math.sin((1 - v.beat) * Math.PI * 1.5 + .2) : onto ? .12 + Math.sin(v.flap) * .06 : f.glide ? .3 + Math.sin(v.flap) * .06 : .4 - Math.cos(v.flap) * .36; v.wing = ease(v.wing, clamp(q - spread, 0, 1), 26);
    v.charge = f.cast ? cast : ease(v.charge || 0, 0, 20); v.jaw = f.cast ? Math.max(v.jaw, .3 + cast * .7) : ease(v.jaw, 0, 6); v.kick = ease(v.kick, 0, 9); v.flash = Math.max(0, v.flash - dt * 7); v.warpT = Math.max(0, v.warpT - dt); v.shownHp = ease(v.shownHp, f.hp / f.kit.hp, 5);
    const ch = v.chain, L = 8.4; ch[0] = [f.x - v.turn * 23 * Math.cos(v.lean), f.y + 1 - 23 * Math.sin(v.lean)];
    for (let n = 1; n < 10; n++) { const p = ch[n - 1], curl = (n < 5 ? .22 : -.34) + Math.sin(clock * 3.4 - n * .6) * .05 * n, gx = -dir * Math.cos(curl), gy = Math.sin(curl); let w = ch[n] || [p[0] + gx * L, p[1] + gy * L];
      w = [w[0] + gx * dt * 95, w[1] + gy * dt * 95]; const d = Math.hypot(w[0] - p[0], w[1] - p[1]) || 1; ch[n] = [p[0] + (w[0] - p[0]) / d * L, p[1] + (w[1] - p[1]) / d * L]; if (onto) ch[n][1] = Math.min(ch[n][1], f.y + 13); }
    if (dash || (f.boost > 0 && !onto)) v.trail.push({ x: f.x, y: f.y, a: Math.atan2(f.vy, f.vx), t: .22 }); v.trail.forEach(t => t.t -= dt); v.trail = v.trail.filter(t => t.t > 0);
    if (Math.random() < dt * (f.charge >= 1 ? 34 : 9)) fx.push({ k: 'bit', x: f.x + (Math.random() - .5) * 40, y: f.y + (Math.random() - .5) * 40, vx: -f.vx * .1, vy: -30 - Math.random() * 40, col: hot(i), r: 2.4, life: 1, rate: 1.8 });
    if (onto && v.stride > .8 && Math.random() < dt * 14) fx.push({ k: 'bit', x: f.x - dir * 12, y: f.y + 16, vx: -f.vx * .3, vy: -30 * Math.random(), col: '#7d8088', r: 3, life: 1, rate: 3 });
  });
  for (const s of game.shots) { (s.trail ||= []).push([s.x, s.y]); if (s.trail.length > 9) s.trail.shift(); }
  for (const f of fx) { f.life -= dt * f.rate; if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += (f.g || 0) * dt; const k = 1 - Math.min(1, dt * (f.k === 'text' ? 1 : 3.4)); f.vx *= k; f.vy *= k; } }
  fx = fx.filter(f => f.life > 0); if (fx.length > 700) fx.splice(0, fx.length - 700);
}

/* ---- drawing ---- */
const seenBy = f => !playing || twoUp() || f.id === me || !game.hidden(f, game.fighters[me]);
const poseOf = f => ({ ...views[f.id], x: f.x, y: f.y, t: clock, power: f.charge >= 1 ? 1 : f.charge * .4, charge: views[f.id].charge || 0 });
const figure = (c, f) => Art.dragon(c, f.kit.id, poseOf(f));
const front = (c, p) => { const [tx, ty] = tangent(p), F = 1500; c.beginPath(); c.moveTo(p.x + tx * F, p.y + ty * F); c.lineTo(p.x + (tx + p.nx) * F, p.y + (ty + p.ny) * F); c.lineTo(p.x + (p.nx - tx) * F, p.y + (p.ny - ty) * F); c.lineTo(p.x - tx * F, p.y - ty * F); c.clip(); };
function drawFighter(c, f, links) {
  const v = views[f.id], k = SKIN[f.kit.id]; if (f.dead || !seenBy(f)) return;
  const inReeds = game.at(f.x, f.y) === '~';
  for (const t of v.trail) { c.save(); c.globalAlpha = t.t * 1.6; c.globalCompositeOperation = 'lighter'; c.translate(t.x, t.y); c.rotate(t.a); poly(c, [[34, 0], [-6, 13], [-34, 0], [-6, -13]], k.hot); c.restore(); }
  const link = links.find(([p]) => { const a = game.local(p, f.x, f.y); return a.d > -9 && a.d < (v.warpT > 0 ? 95 : 42) && Math.abs(a.o) < HALF - 14; });
  c.save(); if (inReeds) c.globalAlpha = .72; if (f.safe > 0 && f.strike <= 0) c.globalAlpha *= .55 + .3 * Math.sin(clock * 30);
  if (gl) { /* the 3D view draws the dragon */ }
  else if (link) { const [p, q] = link; c.save(); front(c, p); figure(c, f); c.restore(); c.save(); front(c, q); c.transform(...portalMatrix(p, q)); figure(c, f); c.restore(); }
  else { if (f.ground) { c.save(); c.globalAlpha *= .4; c.fillStyle = '#000'; c.beginPath(); c.ellipse(f.x, f.y + 18, 30, 4, 0, 0, TAU); c.fill(); c.restore(); } figure(c, f); }
  c.restore();
  if (f.strike > 0) for (let i = 0; i < 4; i++) { const a = Math.random() * TAU; zap(c, f.x, f.y, f.x + Math.cos(a) * 60, f.y + Math.sin(a) * 60, k.hot, 4); }
  if (f.kit.id === 'volt' && Math.random() < .12) zap(c, f.x - 20 + Math.random() * 40, f.y - 20 + Math.random() * 40, f.x - 20 + Math.random() * 40, f.y - 20 + Math.random() * 40, k.hot, 2, 5);
  if (f.slow > 0) { c.save(); c.globalAlpha = .7; for (let i = 0; i < 5; i++) { const a = i * 1.26 + 1; poly(c, [[f.x + Math.cos(a) * 20, f.y + Math.sin(a) * 20], [f.x + Math.cos(a + .2) * 34, f.y + Math.sin(a + .2) * 34], [f.x + Math.cos(a + .45) * 22, f.y + Math.sin(a + .45) * 22]], '#bfeaff'); } c.restore(); }
  if (f.cast) { const [x, y] = mouth(f), q = 1 - f.cast.t / f.cast.max; if (f.cast.type === 'portal') Art.rune(c, x, y, f.aim, q, f.kit.id, clock); else if (f.cast.type === 'sup') { glow(c, f.x, f.y, 60 + 70 * q, k.hot, .8); ring(c, f.x, f.y, 90 * (1 - q) + 20, k.core, 4); } else glow(c, x, y, 20 + 14 * q, k.hot, .9); }
}
/* What lies beyond a portal: last frame's floor of the arena, turned to line up, inside the wall. */
function beyond(c, p, q) {
  const [tx, ty] = tangent(p), d = 34, w = HALF - 3; c.save(); c.beginPath(); c.moveTo(p.x - tx * w, p.y - ty * w); c.quadraticCurveTo(p.x - p.nx * d * 2 - tx * 8, p.y - p.ny * d * 2 - ty * 8, p.x + tx * w, p.y + ty * w); c.closePath(); c.fillStyle = '#000'; c.fill(); c.clip();
  c.transform(...portalMatrix(q, p)); c.globalAlpha = .9; c.drawImage(snapC, 0, 0, W, H); c.restore();
}
function bars(c, f) {
  if (f.dead || !seenBy(f)) return; const v = views[f.id], k = SKIN[f.kit.id], x = f.x - 30, y = f.y - 76, mine = playing && f.id === me, col = !playing ? k.hot : mine ? '#58e07a' : f.id === 1 && twoUp() ? '#ffb020' : '#ff4433';
  c.fillStyle = '#000c'; c.fillRect(x - 2, y - 2, 64, 11); c.fillStyle = '#fff'; c.fillRect(x, y, 60 * v.shownHp, 7); c.fillStyle = col; c.fillRect(x, y, 60 * f.hp / f.kit.hp, 7);
  if (!playing) return;
  if (!brains[f.id]) { for (let i = 0; i < 3; i++) { c.fillStyle = '#000c'; c.fillRect(x + i * 20.5, y + 10, 19, 5); c.fillStyle = k.hot; c.fillRect(x + i * 20.5 + 1, y + 11, 17 * (i < f.ammo ? 1 : i === f.ammo ? f.load / f.kit.reload : 0), 3); }
    if (f.charge >= 1) { ring(c, f.x, f.y, 44 + Math.sin(clock * 7) * 3, k.hot, 2.5); } }
  c.font = '700 13px "Segoe UI",Roboto,sans-serif'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 3; const n = mine ? (twoUp() ? 'P1' : 'You') : f.id === 1 && twoUp() ? 'P2' : called(f); c.strokeText(n, f.x, y - 6); c.fillText(n, f.x, y - 6);
}
const FONT = 'Anton,Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif';
function label(c, text, x, y, size, col, align = 'center') { c.font = `${size}px ${FONT}`; c.textAlign = align; c.lineJoin = 'round'; c.strokeStyle = '#0b0c0e'; c.lineWidth = size * .2; c.strokeText(text, x, y); c.fillStyle = col; c.fillText(text, x, y); }
function hud(c) {
  const fs = game.fighters;
  if (game.mode === 'duel') fs.forEach((f, i) => { const m = i ? 1 : -1, x = W / 2 + m * 60; label(c, called(f), x + m * 84, 33, 26, hot(i), i ? 'left' : 'right'); for (let n = 0; n < game.goal; n++) { const px = x + m * n * 24; poly(c, [[px, 12], [px + 9, 23], [px, 34], [px - 9, 23]], n < f.wins ? hot(i) : '#0b0c0e', '#8b8f99', 2); } });
  else fs.forEach((f, i) => { const x = W / 2 + (i - (fs.length - 1) / 2) * 150; label(c, `${net && i === me ? 'You' : called(f)} ${f.kos}/${game.goal}`, x, 32, 22, hot(i)); });
  if (game.mode === 'duel') label(c, Math.max(0, Math.ceil(40 - game.time)) || 'Lava', W / 2, 33, 24, '#fff');
  if (coarse) return;
  fs.forEach((f, i) => { if (brains[i] || (net && game.mode === 'brawl' && i !== me)) return; const left = i === me, k = SKIN[f.kit.id];
    [['Portal', 1 - f.portalCd / PORTAL_CD], ['Dash', 1 - f.dashCd / DASH_CD], [f.kit.supName, f.charge]].forEach(([n, q], j) => { const w = 122, x = left ? 14 + j * 130 : W - 14 - 122 - (2 - j) * 130, y = H - 34, full = q >= 1;
      c.fillStyle = '#0b0c0ee0'; c.fillRect(x, y, w, 25); c.fillStyle = full ? k.hot : k.edge; c.fillRect(x + 2, y + 2, (w - 4) * clamp(q, 0, 1), 21); c.font = `17px ${FONT}`; c.textAlign = 'center'; c.fillStyle = full ? '#0b0c0e' : '#fff'; c.fillText(n, x + w / 2, y + 19); }); });
}
function aimGuide(c) {
  const f = game.fighters[me]; if (!playing || f.dead || brains[me] || game.countdown > 0) return;
  if (coarse && !['atk', 'sup', 'portal'].some(n => pads[n].on && Math.hypot(pads[n].x, pads[n].y) > .3)) return;
  const k = SKIN[f.kit.id], h = game.ray(f.x, f.y, f.aim), r = Math.min(f.kit.range, h ? h.t : 999); c.save();
  const sp = Math.max(.05, f.kit.atk.spread / 2); c.globalAlpha = .1; c.fillStyle = k.hot; c.beginPath(); c.moveTo(f.x, f.y); c.arc(f.x, f.y, r, f.aim - sp, f.aim + sp); c.fill();
  const s = game.spot(f, f.aim); if (s) { c.globalAlpha = .4; c.setLineDash([4, 10]); line(c, [[f.x + Math.cos(f.aim) * 48, f.y + Math.sin(f.aim) * 48], [s.h.x, s.h.y]], '#fff', 1.5); c.setLineDash([]); if (s.p) { const [tx, ty] = tangent(s.p); c.globalAlpha = f.portalCd > 0 ? .25 : .75; line(c, [[s.p.x - tx * 37, s.p.y - ty * 37], [s.p.x + tx * 37, s.p.y + ty * 37]], k.hot, 4); } }
  c.restore();
}
function draw() {
  const c = ctx, links = game.links(); c.setTransform(scale, 0, 0, scale, 0, 0); c.globalAlpha = 1;
  const shift = [(Math.random() - .5) * shake, (Math.random() - .5) * shake], stir = (x, y) => game.fighters.some(f => !f.dead && seenBy(f) && Math.abs(f.x - (x + .5) * T) < 44 && Math.abs(f.y - (y + .5) * T) < 44) ? 1 : 0;
  if (gl) { c.clearRect(0, 0, W, H); gl.draw({ game, views, t: clock, me, real: pace, shake, shift, links, seen: seenBy, poseOf, stir, playing, calm }); }
  if (shake > .3) c.translate(...shift);
  if (!gl) c.drawImage(floorC, 0, 0, W, H);
  for (const z of game.zones) Art.zone(c, z, game.fighters[z.owner].kit.id, clock);
  aimGuide(c);
  const door = f => links.some(([p]) => { const a = game.local(p, f.x, f.y); return a.d < 95 && a.d > -9 && Math.abs(a.o) < HALF; });
  for (const f of game.fighters) if (!door(f)) drawFighter(c, f, links);
  if (!gl) Art.lava(c, game, clock);
  if (!gl) for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (game.tile(x, y) === '~') Art.reeds(c, x, y, clock, stir(x, y));
  for (const s of game.shots) { const k = SKIN[game.fighters[s.owner].kit.id]; if (s.trail) { c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; s.trail.forEach((p, i) => { if (i) { c.globalAlpha = i / s.trail.length * .5; line(c, [s.trail[i - 1], p], k.hot, s.size * 1.3 * i / s.trail.length); } }); c.restore(); } if (!gl) Art.shot(c, s, game.fighters[s.owner].kit.id, clock); }
  if (!gl && links.length) { snapX.setTransform(1, 0, 0, 1, 0, 0); snapX.drawImage(cv, 0, 0); }
  if (!gl) for (const [p, q] of links) beyond(c, p, q);
  if (!gl) for (const f of game.fighters) f.portals.forEach(p => p && Art.portal(c, p, f.kit.id, clock - (p.seen ??= clock), f.portals[0] && f.portals[1], clock));
  for (const f of game.fighters) if (door(f)) drawFighter(c, f, links);
  for (const b of game.bolts) Art.portalBolt(c, b, game.fighters[b.owner].kit.id, clock);
  if (game.inset > 0) { if (!gl) Art.pool(c, 0, H - game.inset, W, game.inset, clock, .62); }
  else if (game.mode === 'duel' && game.time > 35 && playing) { c.globalAlpha = .5 + .5 * Math.sin(clock * 12); label(c, 'Lava is rising', W / 2, H - 60, 30, '#ff7a22'); c.globalAlpha = 1; }
  for (const f of fx) {
    const q = 1 - f.life; c.globalAlpha = Math.min(1, f.life * 1.5);
    if (f.k === 'bit') { if (f.shard) { c.save(); c.translate(f.x, f.y); c.rotate(f.r * 9 + clock * 9 * f.life); poly(c, [[f.r * 1.4, 0], [-f.r, f.r * .8], [-f.r * .5, -f.r]], f.col); c.restore(); } else { const l = .035; line(c, [[f.x, f.y], [f.x - f.vx * l, f.y - f.vy * l - .1]], f.col, f.r * f.life * 1.6); } }
    else if (f.k === 'wave') ring(c, f.x, f.y, f.r * (1 - Math.pow(f.life, 3)), f.col, f.w * f.life);
    else if (f.k === 'glow') glow(c, f.x, f.y, f.r * (.6 + q * .4), f.col, f.life);
    else if (f.k === 'zap') zap(c, f.x, f.y, f.x1, f.y1, f.col, f.w * f.life, 12);
    else if (f.k === 'shut') !gl && Art.portal(c, f.p, f.id, 9, false, clock, q);
    else if (f.k === 'text') label(c, f.text, f.x, f.y, f.size * (1 + Math.max(0, f.life - .8) * 2.4), f.col);
  }
  c.globalAlpha = 1; for (const f of game.fighters) bars(c, f);
  if (playing) { hud(c); if (banner) { const q = 1 - banner.t / banner.max, s = q < .14 ? 2.4 - q * 10 : 1; c.save(); c.globalAlpha = Math.min(1, banner.t * 4); c.translate(W / 2, H / 2 - 70); c.scale(s, s); if (banner.text !== 'Fight') poly(c, [[-W, -52], [W, -66], [W, 34], [-W, 48]], '#0b0c0ec0'); label(c, banner.text, 0, 24, 84, banner.col || '#fff'); c.restore(); } }
}

/* ---- menu ---- */
const coarse = matchMedia('(pointer: coarse)').matches; let choosing = 'a';
$('picks').innerHTML = DRAGONS.map((d, i) => `<button class="pick" data-i="${i}" style="--hot:${SKIN[d.id].hot}"><canvas width="500" height="400"></canvas><strong>${d.name}</strong><em>${d.role}</em><span>${d.text}</span></button>`).join('');
const faces = [...document.querySelectorAll('.pick canvas')].map(c => c.getContext('2d'));
function refresh() {
  if (coarse && pick.foe === 'p2') pick.foe = 'cpu';
  document.querySelectorAll('.pick').forEach((el, i) => { el.querySelectorAll('u').forEach(u => u.remove()); const tag = (t, k) => { const u = document.createElement('u'); u.className = k; u.textContent = t; el.append(u); }; const two = pick.foe === 'p2', online = pick.foe === 'net'; if (pick.a === i) tag(two ? 'Player 1' : 'You', 'a'); if (!online && pick.b === i) tag(two ? 'Player 2' : 'Rival', 'b'); });
  for (const n of ['mode', 'foe', 'level']) for (const b of $(n).children) b.setAttribute('aria-pressed', b.dataset.v === pick[n]);
  $('level').hidden = pick.foe === 'net' || (pick.mode === 'duel' && pick.foe === 'p2'); $('nethelp').hidden = pick.foe !== 'net'; $('go').textContent = pick.foe !== 'net' ? 'Fight' : pick.mode === 'brawl' ? 'Find rivals' : 'Find a rival'; $('p2help').hidden = pick.foe !== 'p2'; remember();
}
/* first click sets your dragon, the next sets the rival, and so on */
$('picks').onclick = e => { const b = e.target.closest('.pick'); if (!b) return; if (pick.foe === 'net') pick.a = +b.dataset.i; else pick[choosing] = +b.dataset.i; choosing = pick.foe === 'net' ? 'a' : choosing === 'a' ? 'b' : 'a'; refresh(); };
for (const n of ['mode', 'foe', 'level']) $(n).onclick = e => { if (e.target.dataset.v) { pick[n] = e.target.dataset.v; refresh(); } };
function portraits() {
  faces.forEach((c, i) => { const id = DRAGONS[i].id, k = SKIN[id], on = pick.a === i || (pick.b === i && pick.foe !== 'net'), t = clock + i; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 500, 400); c.translate(262, 268); c.scale(3.15, 3.15); glow(c, 0, -20, 78, k.hot, .35);
    const ch = []; let x = -24, y = 1, d = Math.PI - .15; for (let n = 0; n < 9; n++) { ch.push([x, y]); d += (n < 4 ? -.05 : .27) + Math.sin(t * 2.2 - n * .6) * .07; x += Math.cos(d) * 8; y += Math.sin(d) * 8; }
    c.globalAlpha = 1; const pose = { x: 0, y: 0, turn: 1, lean: -.12, head: -.12 + Math.sin(t * 1.3) * .22, wing: .1 + .1 * Math.sin(t * 1.7), fold: on ? 0 : .3, run: 1, stride: 0, air: 0, squash: 0, chain: ch, jaw: on ? .5 + .5 * Math.sin(t * 3) : 0, charge: 0, kick: 0, flash: 0, power: on ? 1 : .3, t }; if (posed) { c.setTransform(1, 0, 0, 1, 0, 0); posed(c, i, pose, Math.sin(t * .5) * .32 - .12); } else Art.dragon(c, id, pose);
 });
}
function menu() { hangUp(); playing = false; $('menu').hidden = false; $('top').hidden = $('card').hidden = true; $('touch').hidden = true; newMatch(true); game.countdown = 0; refresh(); }
function begin() { wake(); if (net) return rematch(); if (pick.foe === 'net') return seek(); newMatch(false); enter(); }
function enter() { playing = true; document.activeElement?.blur(); $('menu').hidden = $('card').hidden = true; $('top').hidden = false; $('touch').hidden = !coarse; for (const k in once) delete once[k]; }
$('go').onclick = $('again').onclick = begin; $('back').onclick = $('quit').onclick = menu;
$('mute').onclick = e => { const b = e.currentTarget, m = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', m); b.textContent = m ? 'Sound off' : 'Sound on'; b.blur(); };

/* ---- online ---- */
let room = null, lobby = null, lastCall = null;
const status = (t, busy) => { $('netTitle').textContent = busy ? pick.mode === 'brawl' ? 'Gathering dragons' : 'Looking for a rival' : 'Online'; $('netText').textContent = t; $('netGo').hidden = true; $('net').hidden = false; };
const quietly = p => p.catch(() => {}), dragonOf = d => DRAGONS[d] ? d : 0;
async function seek() {
  const my = lobby = { vs: null, dead: false }, brawl = pick.mode === 'brawl'; status('Connecting…', true);
  try { room ||= await Promise.race([window.claude?.use ? window.claude.use('room') : null, new Promise(r => setTimeout(() => r(null), 12000))]); } catch { room = null; }
  if (my.dead) return;
  if (!room) return status('This copy cannot connect. Online fights work on the claude.ai page, for people who are signed in and can open it.');
  const say = p => quietly(room.presence(p)); my.say = say;
  const found = () => { my.dead = true; my.off(); clearInterval(my.poll); };
  const look = () => {
    if (my.dead) return; const all = room.peers(), self = all.find(p => p.sameTab); if (!self) return;
    const others = all.filter(p => !p.sameTab && p.kind !== 'agent').length, alone = 'Nobody else has the game open yet. Send friends the link and leave this open.';
    if (brawl) {
      const r = Net.gather(self.peer, all, lastCall), n = r.group?.length || 0;
      if (r.start) { const l = r.group.map(p => p.peer), d = r.group.map(p => dragonOf(p.presence.d)); for (let k = 0; d.length < 4; k++) if (!d.includes(k % 4) || k > 3) d.push(k % 4); r.go = { n: Net.roomName(...l) + '-' + Math.random().toString(36).slice(2, 7), l, d }; say({ go: r.go, w: null }); }
      if (r.go) { found(); lastCall = r.go.n; return connect(self.peer, r.go.n, r.go.l, r.go.d.map(dragonOf)); }
      $('netText').textContent = n > 1 ? `${n} of 4 dragons are ready. The fight starts at four, or start now and CPUs take the empty places.` : others ? `${others} other ${others === 1 ? 'window has' : 'windows have'} the game open. Waiting for them to choose Four-way brawl and press Find rivals.` : alone;
      $('netGo').hidden = n < 2 || !r.group.some(p => p.sameTab); return;
    }
    $('netText').textContent = others ? `${others} other ${others === 1 ? 'window has' : 'windows have'} the game open. Waiting for someone to choose Duel and press Find a rival.` : alone;
    const r = Net.pair(self.peer, my.vs, all); if (r.vs !== my.vs) { my.vs = r.vs; say({ vs: r.vs }); }
    if (r.go) { found(); const mine = [self.peer, pick.a], them = [r.them.peer, dragonOf(r.them.presence.d)], two = mine[0] < them[0] ? [mine, them] : [them, mine]; connect(self.peer, Net.roomName(mine[0], them[0]), two.map(p => p[0]), two.map(p => p[1])); }
  };
  say({ w: brawl ? 2 : 1, d: pick.a, vs: null, r: null, go: null }); my.off = room.onPeers(look, () => { if (!my.dead) status('The connection was closed. Reload the page to try again.'); }); my.poll = setInterval(look, 700);
}
const quiet = { w: null, vs: null, d: null, r: null, go: null };
function stopSeeking() { if (!lobby) return; lobby.dead = true; lobby.off?.(); clearInterval(lobby.poll); lobby.say?.(quiet); lobby = null; $('net').hidden = true; }
/* ids: everyone playing, host first. dragons: one per fighter, CPUs last. */
async function connect(mine, name, ids, dragons) {
  const my = lobby; status('Entering the arena…', true); let ch;
  setTimeout(() => { if (!lobby) my.say(quiet); }, 2500);                  // stay visible long enough for the others to agree
  try { ch = await room.join(name); } catch { my.say(quiet); return status('Could not open the arena. Close this and try again.'); }
  if (lobby !== my) return quietly(ch.leave());
  lobby = null; $('net').hidden = true; const now = performance.now(), at = ids.indexOf(mine);
  net = { ch, ids, at, host: at === 0, list: dragons, mode: dragons.length > 2 ? 'brawl' : 'duel', match: 0, ready: 0, readyAt: 0, theirs: ids.map(() => 0), heard: ids.map(() => now), last: [], gone: new Set(), sent: 0, key: Net.hash(name) };
  net.off = ch.onPeers(({ peers, left }) => {
    for (const p of peers) { const i = net ? net.ids.indexOf(p.peer) : -1; if (i >= 0 && i !== net.at && net.last[i] !== p.presence) { net.last[i] = p.presence; hear(i, p.presence); } }
    for (const p of left || []) { const i = net ? net.ids.indexOf(p.peer) : -1; if (i >= 0) net.heard[i] = Math.min(net.heard[i], performance.now() - 6000); }   // probably gone: wait only 3 seconds more
  });
  startOnline();
}
function startOnline() {
  me = net.at; brains = net.list.map(() => null); game = new Game({ dragons: net.list, mode: net.mode, map: (net.key + net.match) % MAPS.length }); dress();
  if (net.host) { net.cpu = net.list.map((_, i) => new Brain(i, 1)); net.side = new Net.Host(game, net.ids.map((_, i) => i).filter(i => i && !net.gone.has(i))); } else { net.side = new Net.Guest(game, me); game.events = []; }
  enter(); $('again').textContent = 'Rematch'; $('again').disabled = false;
}
function rematch() { net.ready = net.match + 1; net.readyAt = performance.now(); $('again').textContent = net.mode === 'duel' ? 'Waiting for rival' : 'Waiting for rivals'; $('again').disabled = true; }
/* The host starts the next match once everyone still here has asked; a brawl waits 20 seconds at most. */
function agree(now) { if (net.ready > net.match && (net.ids.every((_, i) => !i || net.gone.has(i) || net.theirs[i] > net.match) || (net.mode === 'brawl' && now - net.readyAt > 20000))) { net.match++; startOnline(); } }
function hear(i, p) {
  net.heard[i] = performance.now(); if (Number.isFinite(p.r)) net.theirs[i] = p.r; const s = p.s; if (!s) return;
  if (net.host) { if (net.gone.delete(i)) net.side.join(i); if (s.n === net.match) net.side.receive(s, i); return; }
  if (i !== 0) return; if (Number.isInteger(s.n) && s.n > net.match) { net.match = s.n; startOnline(); } if (s.n !== net.match) return;
  const before = game.fighters.map((f, j) => [f.x + views[j].ox, f.y + views[j].oy, f.warps]);
  let ev; try { ev = net.side.receive(s); } catch { return; }           // a broken message is skipped like a lost one
  game.fighters.forEach((f, j) => { const [x, y, w] = before[j], d = Math.hypot(x - f.x, y - f.y); Object.assign(views[j], d < 110 && w === f.warps ? { ox: x - f.x, oy: y - f.y } : { ox: 0, oy: 0 }); });
  for (const e of ev) if (!Net.Guest.own(e, me)) on[e.type]?.(e);
}
function netFrame() {
  let used = false; const c = human(me), now = performance.now(), age = i => now - net.heard[i];
  while (acc >= STEP) { net.side.step(c, i => net.cpu[i].think(game, STEP)); acc -= STEP; used = true; }
  if (net.host) net.side.note(game.events); else game.events = game.events.filter(e => Net.Guest.own(e, me));
  if (now - net.sent > 32) { net.sent = now; quietly(net.ch.presence({ r: net.ready, s: { n: net.match, ...(net.host ? net.side.state() : net.side.packet()) } })); }
  if (game.done && game.over && $('card').hidden) result(game.over);     // in case the message announcing it was lost
  if (net.host && net.mode === 'brawl') net.ids.forEach((_, i) => { if (i && age(i) > 9000 && !net.gone.has(i)) { net.gone.add(i); net.side.drop(i); } });
  else { const wait = age(net.host ? 1 : 0); if (wait > 9000) { lost(); return used; } $('lag').hidden = wait < 1200; }
  if (net.host) agree(now);
  return used;
}
function lost() { const brawl = net.mode === 'brawl'; hangUp(); playing = false; newMatch(true); game.countdown = 0; $('top').hidden = $('touch').hidden = $('card').hidden = true; $('menu').hidden = false; refresh(); status(brawl ? 'The player hosting the brawl left, so it has ended.' : 'Your rival left the arena.'); }
function hangUp() { stopSeeking(); if (net) { net.off?.(); quietly(net.ch.leave()); net = null; } $('lag').hidden = true; $('again').disabled = false; $('again').textContent = 'Rematch'; }
$('netStop').onclick = () => { stopSeeking(); $('net').hidden = true; };
$('netGo').onclick = () => { lobby?.say?.({ r: 1 }); $('netGo').disabled = true; setTimeout(() => { $('netGo').disabled = false; }, 1500); };

/* ---- loop: fixed steps, so speed never depends on the screen ---- */
let last = performance.now(), acc = 0, pace = .016;
function frame(now) {
  const real = Math.min(.05, (now - last) / 1000); last = now; clock += real; pace = real;
  freeze -= real; slow -= real; let dt = net ? real : freeze > 0 ? 0 : slow > 0 ? real * .3 : real;   // both sides must keep the same clock online
  acc += dt; let used = false;
  if (net) { used = netFrame(); } else if (acc >= STEP) { const people = brains.map((b, i) => b ? null : human(i)); while (acc >= STEP) { game.step(brains.map((b, i) => b ? b.think(game, STEP) : people[i])); acc -= STEP; used = true; if (people.some(Boolean)) people.forEach(p => p && (p.dash = p.sup = false)); } }
  if (used) for (const k in once) delete once[k];
  for (const e of game.events.splice(0)) on[e.type]?.(e);
  if (banner && (banner.t -= real) <= 0) banner = null;
  if (!playing && game.done) { newMatch(true); game.countdown = 0; }
  const soft = net && !net.host;                          // ease the guest's corrections instead of snapping
  if (soft) game.fighters.forEach((f, i) => { const v = views[i], k = Math.exp(-dt * 13); v.ox *= k; v.oy *= k; f.x += v.ox; f.y += v.oy; });
  animate(dt); shake *= 1 - Math.min(1, real * 9); draw();
  if (soft) game.fighters.forEach((f, i) => { f.x -= views[i].ox; f.y -= views[i].oy; }); if (!playing) portraits();
  if (coarse && playing) document.querySelector('[data-pad=sup]').classList.toggle('ready', game.fighters[me].charge >= 1);
  requestAnimationFrame(frame);
}
menu(); resize(); addEventListener('resize', resize);
window.arena = { get game() { return game; }, get brains() { return brains; }, get net() { return net; }, get views() { return views; }, gl };
requestAnimationFrame(frame);
})();
