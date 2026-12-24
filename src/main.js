/* Input, sound, camera-free rendering and the page around the game. */
(function () {
const { Game, LEVELS, T, STEP, HALF, tangent, portalMatrix } = SJ, { W, H, FIRE, CORE } = Art;
const $ = id => document.getElementById(id), cv = $('game'), ctx = cv.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
const [bgC, bg] = layer(), [stoneC, stone] = layer(), [viewC, view] = layer();

/* ---- saved progress ---- */
const KEY = 'spacejumper';
let save = { open: 0, best: {} };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

/* ---- state ---- */
let game, scale = 1, clock = 0, gate = 0, shake = 0, walk = 0, breath = 0, breathT = 0, color = 0, fx = [];
const keys = { left: false, right: false, jump: false }, mouse = { x: W * .75, y: H * .5, on: false };
const muted = () => $('mute').getAttribute('aria-pressed') === 'true';

function start(i) {
  game = new Game(i); fx = []; gate = 0;
  $('card').hidden = true; $('hint').textContent = game.level.hint;
  $('levels').innerHTML = LEVELS.map((l, n) =>
    `<button data-n="${n}" title="${l.name}" aria-label="Level ${n + 1}, ${l.name}" aria-current="${n === i}" ${n > save.open ? 'disabled' : ''}>${n + 1}</button>`).join('');
  $('egg').hidden = !game.level.egg;
  paint();
}

function resize() {
  const box = document.querySelector('main').getBoundingClientRect();
  const w = Math.max(200, Math.min(box.width - 16, box.height * W / H));
  scale = w * Math.min(2, devicePixelRatio || 1) / W;
  for (const c of [cv, bgC, stoneC, viewC]) { c.width = Math.round(W * scale); c.height = Math.round(H * scale); }
  cv.style.width = w + 'px'; cv.style.height = w * H / W + 'px';
  if (game) paint();
}
function paint() {
  for (const c of [bg, stone]) { c.setTransform(scale, 0, 0, scale, 0, 0); c.clearRect(0, 0, W, H); }
  Art.backdrop(bg); Art.terrain(stone, game);
}

/* ---- sound: a few synth blips ---- */
let ac;
function tone(f0, f1, dur, type = 'sine', vol = .12, delay = 0) {
  if (muted() || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
const wake = () => { try { ac ||= new AudioContext(); ac.resume(); } catch {} };

const sparks = (x, y, col, n, speed) => {
  for (let i = 0; i < (calm ? n / 3 : n); i++) {
    const a = Math.random() * 7, v = speed * (.3 + Math.random());
    fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, col, life: 1, r: 1.5 + Math.random() * 3 });
  }
};
const on = {
  jump: () => tone(260, 520, .13, 'triangle'),
  land: e => { if (e.speed > 500) { sparks(e.x, e.y, '#d8b9a8', 8, 80); tone(120, 60, .1, 'triangle', .18); } },
  shot: e => {
    breath = e.color; breathT = 1;
    fx.push({ beam: e, col: FIRE[e.color], life: 1 });
    sparks(e.x, e.y, e.ok ? FIRE[e.color] : '#9a8590', e.ok ? 22 : 7, e.ok ? 170 : 70);
    e.ok ? tone(e.color ? 330 : 440, e.color ? 660 : 880, .2, 'sawtooth', .06) : tone(150, 90, .12, 'square', .05);
  },
  warp: e => { sparks(e.x, e.y, FIRE[e.color], 14, 120 + e.speed / 6); tone(300, 300 + e.speed, .18, 'sine', .14); if (e.who === game.player && e.speed > 900 && !calm) shake = 5; },
  zap: e => { sparks(e.x, e.y, '#ff8a4a', 30, 220); tone(300, 50, .4, 'sawtooth', .1); if (!calm) shake = 8; },
  grab: () => tone(500, 700, .08), drop: () => tone(500, 330, .1),
  button: e => tone(e.on ? 440 : 330, e.on ? 660 : 220, .15, 'square', .05),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, 'triangle', .12, i * .1)); finish(); },
};

function finish() {
  const i = game.index, t = game.time, last = i === LEVELS.length - 1, best = save.best[i];
  if (!best || t < best) save.best[i] = t;
  save.open = Math.max(save.open, Math.min(i + 1, LEVELS.length - 1)); store();
  $('cardTitle').textContent = last ? 'Everyone is home' : 'Found her!';
  $('cardText').textContent = `${t.toFixed(1)} s, ${game.deaths} ${game.deaths === 1 ? 'dip' : 'dips'} in the lava. ` +
    (!best || t < best ? 'New best time.' : `Best ${best.toFixed(1)} s.`);
  $('next').textContent = last ? 'Play again' : `Next: ${LEVELS[i + 1].name}`;
  const g = game;
  setTimeout(() => { if (g === game) { $('card').hidden = false; $('next').focus(); } }, 900);
}
$('next').onclick = () => start((game.index + 1) % LEVELS.length);

/* ---- input ---- */
const MAP = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'jump', ArrowUp: 'jump', Space: 'jump' };
let jumpHit = false;
const press = (k, v) => { if (k === 'jump' && v && !keys.jump) jumpHit = true; keys[k] = v; };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = MAP[e.code];
  if (k) { if (e.code === 'Space' && e.target.tagName === 'BUTTON') return; e.preventDefault(); wake(); if (!e.repeat) press(k, true); }
  else if (e.repeat) return;
  else if (e.code === 'KeyE') game.won || game.grab();
  else if (e.code === 'KeyR') start(game.index);
});
addEventListener('keyup', e => { const k = MAP[e.code]; if (k) press(k, false); });
addEventListener('blur', () => { keys.left = keys.right = keys.jump = false; });
const track = e => { const r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * W; mouse.y = (e.clientY - r.top) / r.height * H; mouse.on = e.pointerType === 'mouse'; };
addEventListener('pointermove', track);
cv.addEventListener('contextmenu', e => e.preventDefault());
const setColor = c => { color = c; $('color').textContent = c ? 'Orange' : 'Blue'; $('color').style.background = c ? '#a85208' : '#0f638f'; };
setColor(0);
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); document.activeElement?.blur(); wake(); track(e);
  if (game.won) return;
  if (e.pointerType === 'mouse') { if (e.button === 0 || e.button === 2) game.fire(mouse.x, mouse.y, e.button ? 1 : 0); }
  else if (game.fire(mouse.x, mouse.y, color)) setColor(1 - color);   // touch swaps colour after each portal
});
for (const b of document.querySelectorAll('[data-k]')) {
  b.addEventListener('pointerdown', e => { e.preventDefault(); wake(); press(b.dataset.k, true); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => press(b.dataset.k, false));
}
$('color').onclick = () => setColor(1 - color);
$('egg').onclick = () => game.won || game.grab();
$('restart').onclick = e => { e.currentTarget.blur(); start(game.index); };
$('mute').onclick = e => { const b = e.currentTarget, m = !muted(); b.setAttribute('aria-pressed', m); b.textContent = m ? 'Sound off' : 'Sound on'; b.blur(); };
$('levels').onclick = e => { const n = e.target.dataset.n; if (n !== undefined) start(+n); };

/* ---- drawing things that can be halfway through a portal ---- */
function figure(c, b) {
  c.save(); c.translate(b.x, b.y);
  if (b.warpT > 0 && b.warp) {                      // arrive as you left, then swing upright
    const [m0, m1, m2, m3] = b.warp, flip = m0 * m3 - m1 * m2 < 0 ? -1 : 1, a = Math.atan2(m1, m0);
    if (flip > 0) c.rotate(a * b.warpT * b.warpT);
  }
  if (b === game.egg) Art.egg(c, clock, b === game.player.hold ? 0 : Math.sin(clock * 3) * .05);
  else {
    const p = b, dx = mouse.x - p.x, dy = mouse.y - p.y, face = breathT > 0 || (!keys.left && !keys.right && mouse.on) ? Math.sign(dx) || 1 : p.face;
    c.scale(face, 1);
    Art.dragon(c, Art.JADE, { walk: p.ground ? walk : 0, air: p.ground ? 0 : 1, flap: clock * (p.ground ? 3 : 24),
      look: Math.max(-.6, Math.min(.6, Math.atan2(dy, Math.abs(dx)))) * .7, blink: clock % 3.4 < .12, breath, breathT });
  }
  c.restore();
}
const front = (c, p) => {                            // clip to the open side of a portal
  const [tx, ty] = tangent(p), F = 2000; c.beginPath();
  c.moveTo(p.x + tx * F, p.y + ty * F); c.lineTo(p.x + tx * F + p.nx * F, p.y + ty * F + p.ny * F);
  c.lineTo(p.x - tx * F + p.nx * F, p.y - ty * F + p.ny * F); c.lineTo(p.x - tx * F, p.y - ty * F); c.clip();
};
function bodies(c) {
  const list = game.egg ? [game.player, game.egg] : [game.player];
  for (const b of list) {
    let i = -1;
    if (game.linked) i = game.portals.findIndex(p => { const a = game.local(p, b); return a.d > -8 && a.d < 30 && Math.abs(a.o) < HALF - 4 && a.d < a.hn + 6; });
    if (i < 0) { figure(c, b); continue; }
    const p = game.portals[i], q = game.portals[1 - i];
    c.save(); front(c, p); figure(c, b); c.restore();
    c.save(); front(c, q); c.transform(...portalMatrix(p, q)); figure(c, b); c.restore();
  }
}
function mother(c) {
  const [ex, ey] = game.level.exit, x = ex * T + T / 2, y = ey * T, happy = game.won;
  c.save(); c.translate(x + 26, y - 40 - (happy && !calm ? Math.abs(Math.sin(clock * 7)) * 5 : 0)); c.scale(-2, 2);
  Art.dragon(c, Art.MUM, { flap: clock * (happy ? 14 : 2), look: .12 + Math.sin(clock) * .04, blink: happy || clock % 4.3 < .13 });
  c.restore();
  if (happy) for (let i = 0; i < 4; i++) {
    const k = (clock * .7 + i / 4) % 1, hx = x + Math.sin(i * 2.4 + clock) * 26, hy = y - 78 - k * 46, s = 7 * (1 - k * .5);
    c.globalAlpha = 1 - k; c.fillStyle = '#ff6f7d'; c.beginPath(); c.moveTo(hx, hy + s);
    c.bezierCurveTo(hx - s * 2, hy - s * .4, hx - s * .7, hy - s * 1.5, hx, hy - s * .4);
    c.bezierCurveTo(hx + s * .7, hy - s * 1.5, hx + s * 2, hy - s * .4, hx, hy + s); c.fill(); c.globalAlpha = 1;
  }
}
function world(c) {
  c.drawImage(bgC, 0, 0, W, H); mother(c); Art.lava(c, game, clock);
  c.drawImage(stoneC, 0, 0, W, H); Art.plate(c, game); Art.gate(c, game, gate); bodies(c);
}

/* Looking through portal p: the world beyond its twin, turned to line up, seen only
   inside the cone from the dragon's eye through the opening, fading with depth. */
const DEPTH = 190;
function through(p, q) {
  const [tx, ty] = tangent(p), ex = game.player.x, ey = game.player.y - 8;
  const d = (ex - p.x) * p.nx + (ey - p.y) * p.ny;
  const A = [p.x - tx * HALF, p.y - ty * HALF], B = [p.x + tx * HALF, p.y + ty * HALF];
  const h = game.ray(ex, ey, p.x + p.nx, p.y + p.ny), seen = d > 1 && h && Math.hypot(h.x - p.x, h.y - p.y) < HALF;
  const depth = seen ? DEPTH : 24, k = seen ? Math.min(12, depth / Math.max(d, 1)) : 0;
  const far = ([x, y]) => seen ? [x + (x - ex) * k, y + (y - ey) * k] : [x - p.nx * depth, y - p.ny * depth];
  const c = view; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, viewC.width, viewC.height);
  c.setTransform(scale, 0, 0, scale, 0, 0); c.save();
  c.beginPath(); c.moveTo(...A); c.lineTo(...far(A)); c.lineTo(...far(B)); c.lineTo(...B); c.clip();
  c.fillStyle = '#251a2a'; c.fillRect(0, 0, W, H);
  c.save(); c.transform(...portalMatrix(q, p)); world(c); c.restore();
  c.globalCompositeOperation = 'destination-in';
  const g = c.createLinearGradient(p.x, p.y, p.x - p.nx * depth, p.y - p.ny * depth);
  g.addColorStop(0, '#000'); g.addColorStop(.45, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
  ctx.drawImage(viewC, 0, 0, W, H);
}

function aimLine() {
  if (!mouse.on || game.won) return;
  const r = game.aim(mouse.x, mouse.y, 0) , o = game.aim(mouse.x, mouse.y, 1); if (!r) return;
  const ok = r.portal || o.portal;
  ctx.save(); ctx.strokeStyle = ok ? '#fff4dc' : '#c9b3b0'; ctx.globalAlpha = ok ? .55 : .25; ctx.setLineDash([3, 8]); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(game.player.x, game.player.y - 6); ctx.lineTo(r.hit.x, r.hit.y); ctx.stroke();
  if (ok) { const [tx, ty] = tangent(ok); ctx.setLineDash([]); ctx.lineWidth = 4; ctx.globalAlpha = .6; ctx.strokeStyle = '#7ef0b4';
    ctx.beginPath(); ctx.moveTo(ok.x - tx * HALF, ok.y - ty * HALF); ctx.lineTo(ok.x + tx * HALF, ok.y + ty * HALF); ctx.stroke(); }
  ctx.restore();
}

function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (shake > .2) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  world(ctx);
  const [a, b] = game.portals;
  if (game.linked) { through(a, b); through(b, a); }
  game.portals.forEach((p, i) => p && Art.portal(ctx, p, i, game.linked, clock));
  if (game.linked) bodies(ctx);
  aimLine();
  for (const f of fx) {
    ctx.globalAlpha = f.life;
    if (f.beam) {
      const { x0, y0, x, y } = f.beam; ctx.lineCap = 'round';
      for (const [w, col] of [[10, f.col], [4, CORE[f.beam.color]]]) { ctx.strokeStyle = col; ctx.lineWidth = w * f.life; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke(); }
    } else Art.blob(ctx, f.col, f.x, f.y, f.r * f.life);
  }
  ctx.globalAlpha = 1;
}

/* ---- loop: fixed steps, so speed never depends on the screen ---- */
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; acc += dt; clock += dt;
  while (acc >= STEP) { game.step({ ...keys, jumpHit }); jumpHit = false; acc -= STEP; }
  for (const e of game.events.splice(0)) on[e.type]?.(e);
  walk += Math.abs(game.player.vx) * dt * .07;
  gate += ((game.doorOpen ? 1 : 0) - gate) * Math.min(1, dt * 14);
  shake *= 1 - Math.min(1, dt * 9); breathT = Math.max(0, breathT - dt * 5);
  for (const f of fx) { f.life -= dt * (f.beam ? 6 : 2.2); if (!f.beam) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 260 * dt; } }
  fx = fx.filter(f => f.life > 0);
  draw(); requestAnimationFrame(frame);
}
start(save.open); resize();
new ResizeObserver(resize).observe(document.querySelector('main'));
Object.defineProperty(window, 'game', { get: () => game });
window.startLevel = start;
requestAnimationFrame(frame);
})();
