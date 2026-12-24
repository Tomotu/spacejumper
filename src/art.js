/* All the drawing, seen from above. Canvas paths only, no image files. */
(function () {
const { T, COLS, ROWS, HALF, tangent } = SJ, W = COLS * T, H = ROWS * T, TAU = Math.PI * 2;
/* scale: armour, edge: lit rim, hot: element colour, core: white-hot centre, web: wing membrane */
const SKIN = {
  cinder: { scale: '#2b1416', edge: '#7c2a24', hot: '#ff4a1c', core: '#ffe08a', web: '#8e1f17', web2: '#2d0c0c', bone: '#c9b8a6' },
  rime:   { scale: '#1b2936', edge: '#587f99', hot: '#58c8ff', core: '#effbff', web: '#2d6a8f', web2: '#10202e', bone: '#d8f1ff' },
  volt:   { scale: '#22241a', edge: '#6d7030', hot: '#e6f22e', core: '#ffffff', web: '#7d8418', web2: '#1f210e', bone: '#d9d6b4' },
  grave:  { scale: '#3a3a36', edge: '#a9a48f', hot: '#22e6a0', core: '#dcfff0', web: '#17553f', web2: '#0d1f19', bone: '#e6dfc8' },
};
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return s - Math.floor(s); };
const poly = (c, pts, fill, stroke, w = 1) => {
  c.beginPath(); pts.forEach((p, i) => i ? (p.length === 4 ? c.quadraticCurveTo(...p) : c.lineTo(...p)) : c.moveTo(...p)); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = w; c.stroke(); }
};
const line = (c, pts, col, w) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
const disc = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const ring = (c, x, y, r, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.stroke(); };

const glows = {};
function glow(c, x, y, r, col, a = 1) {
  if (r <= 0 || a <= 0) return;
  let g = glows[col];
  if (!g) { g = glows[col] = document.createElement('canvas'); g.width = g.height = 64; const k = g.getContext('2d'), f = k.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, col); f.addColorStop(.35, col + '80'); f.addColorStop(1, col + '00'); k.fillStyle = f; k.fillRect(0, 0, 64, 64); }
  const o = c.globalCompositeOperation, b = c.globalAlpha; c.globalCompositeOperation = 'lighter'; c.globalAlpha = b * Math.min(1, a);
  c.drawImage(g, x - r, y - r, r * 2, r * 2); c.globalCompositeOperation = o; c.globalAlpha = b;
}
function zap(c, x0, y0, x1, y1, col, w, amp = 9) {
  const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 16)), nx = -(y1 - y0), ny = x1 - x0, l = Math.hypot(nx, ny) || 1, pts = [];
  for (let i = 0; i <= n; i++) { const k = i / n, j = i && i < n ? (Math.random() - .5) * 2 * amp : 0; pts.push([x0 + (x1 - x0) * k + nx / l * j, y0 + (y1 - y0) * k + ny / l * j]); }
  c.lineJoin = 'miter'; line(c, pts, col, w); line(c, pts, '#fff', w * .4);
}

/* ---- the dragon ----
   s: x,y, body (heading), head (aim), flap (phase), fold 0..1, chain (tail points), jaw 0..1,
      charge 0..1 (wind-up), kick 0..1 (recoil), flash 0..1, power 0..1 (super), t */
function dragon(c, id, s) {
  const k = SKIN[id], hurt = s.flash > .4, scale = hurt ? '#fff' : k.scale, edge = hurt ? '#fff' : k.edge, hot = hurt ? '#fff' : k.hot;
  const pulse = .55 + .45 * Math.sin(s.t * 5), lit = .35 + .65 * s.power * pulse;
  /* tail: tapering armour plates with spikes, ending in a blade */
  const ch = s.chain, n = ch.length;
  for (let i = n - 2; i >= 0; i--) {
    const [x, y] = ch[i], [x2, y2] = ch[i + 1], a = Math.atan2(y - y2, x - x2), r = 8.5 * (1 - i / n) + 1.6;
    c.save(); c.translate(x, y); c.rotate(a);
    if (i === n - 2) poly(c, [[2, 0], [-6, 8], [-24, 0], [-6, -8]], hot, scale, 2);
    else {
      if (i % 2 === 0) for (const m of [1, -1]) poly(c, [[3, m * r * .6], [-7, m * (r + 6)], [-4, m * r * .4]], k.bone);
      poly(c, [[7, -r * .8], [9, 0], [7, r * .8], [-4, r], [-7, 0], [-4, -r]], scale, edge, 1.2);
      c.globalAlpha *= lit; disc(c, 0, 0, r * .28, hot); 
    }
    c.restore();
  }
  c.save(); c.translate(s.x - Math.cos(s.head) * s.kick * 9, s.y - Math.sin(s.head) * s.kick * 9); c.rotate(s.body);
  /* wings: three clawed fingers, membrane torn along the trailing edge */
  const beat = Math.sin(s.flap), open = (1 - s.fold * .62) * (.86 + .14 * beat + s.charge * .16), back = s.fold * 26 + beat * 4 - s.charge * 12;
  for (const m of [1, -1]) {
    const P = (x, y) => [x - back * Math.abs(y) / 46, m * (7 + (y - 7) * open)];
    const wrist = P(22, 36), tips = [P(6, 66), P(-20, 58), P(-36, 38)], root = P(-15, 8);
    const g = c.createLinearGradient(0, 0, 0, m * 60); g.addColorStop(0, hurt ? '#fff' : k.web2); g.addColorStop(1, hurt ? '#fff' : k.web);
    const mid = (a, b, d) => [(a[0] + b[0]) / 2 + d, (a[1] + b[1]) / 2 * .86];
    poly(c, [P(8, 8), wrist, [...mid(wrist, tips[0], 4), ...tips[0]], [...mid(tips[0], tips[1], 10), ...tips[1]], [...mid(tips[1], tips[2], 11), ...tips[2]], [...mid(tips[2], root, 9), ...root]], g);
    c.lineCap = 'round';
    for (const t of tips) { line(c, [wrist, t], scale, 3.4); line(c, [wrist, t], edge, 1.2); }
    line(c, [P(6, 7), wrist], scale, 8); line(c, [P(7, 7), wrist], edge, 2.4);
    poly(c, [[wrist[0] - 3, wrist[1] - m * 3], [wrist[0] + 13, wrist[1] + m * 5], [wrist[0] + 1, wrist[1] + m * 4]], k.bone);
    c.globalAlpha *= lit * .8; for (const t of tips) disc(c, t[0], t[1], 2.2, hot); c.globalAlpha = s.alpha ?? 1;
  }
  /* body: overlapping plates down the spine, element burning in the seams */
  for (const m of [1, -1]) { poly(c, [[-9, m * 8], [-17, m * 17], [-23, m * 15], [-17, m * 7]], scale, edge, 1); poly(c, [[9, m * 9], [18, m * 17], [23, m * 14], [15, m * 6]], scale, edge, 1); }
  poly(c, [[17, -6], [22, 0, 17, 6], [6, 14, -8, 11], [-20, 7, -22, 0], [-20, -7, -8, -11], [6, -14, 17, -6]], scale, edge, 1.6);
  for (let i = 0; i < 5; i++) {
    const x = 11 - i * 7.5, r = 7.6 - Math.abs(i - 1.4) * 1.1;
    c.globalAlpha = (s.alpha ?? 1) * (.45 + lit * .55); line(c, [[x - 2, -r], [x - 5, 0], [x - 2, r]], hot, 1.7); c.globalAlpha = s.alpha ?? 1;
    poly(c, [[x + 4, 0], [x - 3, -3.2], [x - 9, 0], [x - 3, 3.2]], k.bone, scale, .8);
  }
  /* neck and head turn to the target */
  const da = SJ.clamp(SJ.turn(s.body, s.head), -1.25, 1.25);
  c.translate(13, 0); c.rotate(da * .5);
  poly(c, [[-4, -7], [12, -5.5], [12, 5.5], [-4, 7]], scale, edge, 1.2);
  c.translate(11 - s.charge * 6 + s.kick * 5, 0); c.rotate(da * .5);
  const j = s.jaw * .42;
  if (s.jaw > .05) glow(c, 20, 0, 10 + 16 * s.jaw, k.hot, s.jaw);
  for (const m of [1, -1]) {                                    // split lower jaw
    c.save(); c.translate(3, m * 4); c.rotate(m * j);
    poly(c, [[-2, -m * 1], [4, m * 5], [23, m * .5], [21, -m * 2.2]], scale, edge, 1);
    for (const x of [9, 14, 19]) poly(c, [[x, 0], [x + 2, -m * 4], [x + 3.4, 0]], k.bone);
    c.restore();
  }
  const horns = { cinder: [[-2, 6, -24, 17, -20, 8], [4, 8, -9, 19, -4, 8]], rime: [[-3, 4, -30, 9, -20, 3], [1, 8, -20, 22, -8, 8], [6, 8, 0, 19, 1, 8]],
    volt: [[-2, 6, -18, 22, -10, 9], [3, 8, 14, 21, -1, 10]], grave: [[-3, 7, -16, 25, -17, 10], [-20, 14, 2, 31, -14, 21]] }[id];
  for (const m of [1, -1]) for (const [x, y, tx, ty, bx, by] of horns) poly(c, [[x, m * y], [(x + tx) / 2 + 3, m * (ty + 1), tx, m * ty], [bx, m * by * .8, x - 6, m * y * .5]], k.bone, scale, 1);
  poly(c, [[24, 0], [20, -3.5], [9, -5], [3, -9.5], [-7, -7], [-10, 0], [-7, 7], [3, 9.5], [9, 5], [20, 3.5]], id === 'grave' && !hurt ? k.bone : scale, edge, 1.5);
  poly(c, [[17, 0], [3, -3], [-9, 0], [3, 3]], edge);
  for (const m of [1, -1]) {
    poly(c, [[10, m * 3.4], [2, m * 7.6], [3, m * 3.6]], hot); poly(c, [[8, m * 4], [4, m * 5.8], [4, m * 4.2]], k.core); disc(c, 20.5, m * 1.5, .9, '#000');
  }
  glow(c, 5, 5.5, 8, k.hot, .75); glow(c, 5, -5.5, 8, k.hot, .75);
  c.restore();
}

/* ---- arena, painted once ---- */
function floor(c, g) {
  c.fillStyle = '#24262b'; c.fillRect(0, 0, W, H);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const n = noise(x, y); c.fillStyle = ['#26282e', '#2a2c32', '#222429', '#2d2e33'][n * 4 | 0]; c.fillRect(x * T + 1, y * T + 1, T - 2, T - 2);
    c.fillStyle = '#ffffff08'; c.fillRect(x * T + 1, y * T + 1, T - 2, 2);
    if (n > .8) line(c, [[x * T + 6, y * T + 9 + n * 9], [x * T + 18, y * T + 18], [x * T + 24, y * T + 33 - n * 6], [x * T + 37, y * T + 34]], '#14151899', 1.6);
  }
  c.save(); c.translate(W / 2, H / 2); c.strokeStyle = '#8f2a1f55'; c.lineWidth = 5;                     // sigil burned into the court
  for (const r of [118, 104]) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.lineWidth = 2; }
  for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); poly(c, [[104, 0], [66, 13], [78, 0], [66, -13]], '#8f2a1f3a'); } c.restore();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (g.tile(x, y) === '^') { c.fillStyle = '#3a0f08'; c.fillRect(x * T, y * T, T, T); }
    if (g.solid(x, y) && !g.solid(x, y + 1)) { const s = c.createLinearGradient(0, (y + 1) * T, 0, (y + 1) * T + 26); s.addColorStop(0, '#000000a0'); s.addColorStop(1, '#00000000'); c.fillStyle = s; c.fillRect(x * T, (y + 1) * T, T, 26); }
  }
}
const LIFT = 15;
function wallTile(c, g, x, y) {
  const X = x * T, Y = y * T, up = !g.solid(x, y - 1), dn = !g.solid(x, y + 1), l = !g.solid(x - 1, y), r = !g.solid(x + 1, y);
  c.fillStyle = '#17181c'; c.fillRect(X, Y - LIFT, T + .5, T + LIFT);
  c.fillStyle = ['#42454d', '#3c3f47', '#484b53'][noise(x, y) * 3 | 0]; c.fillRect(X, Y - LIFT, T + .5, T + .5);
  c.fillStyle = '#ffffff0d'; c.fillRect(X + 3, Y - LIFT + 3, T - 6, T / 2 - 4); c.fillStyle = '#0000002e'; c.fillRect(X, Y - LIFT + T - 2, T, 2); c.fillRect(X + T - 2, Y - LIFT, 2, T);
  if (dn) { const f = c.createLinearGradient(0, Y + T - LIFT, 0, Y + T); f.addColorStop(0, '#26282e'); f.addColorStop(1, '#0c0d10'); c.fillStyle = f; c.fillRect(X, Y + T - LIFT, T + .5, LIFT);
    poly(c, [[X + 14, Y + T - LIFT], [X + 20, Y + T - 3], [X + 26, Y + T - LIFT]], '#5b1c16'); }
  c.fillStyle = '#8b8f99'; if (up) c.fillRect(X, Y - LIFT, T, 2.5); if (l) c.fillRect(X, Y - LIFT, 2.5, T); if (r) c.fillRect(X + T - 2.5, Y - LIFT, 2.5, T); if (dn) c.fillRect(X, Y + T - LIFT - 2.5, T, 2.5);
  if (noise(x, y + 40) > .74) for (const m of [0, 1]) poly(c, [[X + 12 + m * 12, Y + 12], [X + 16 + m * 10, Y - LIFT - 6 + m * 5], [X + 20 + m * 10, Y + 13]], '#a5a9b3', '#1b1c20', 1);
}
function lava(c, g, t) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (g.tile(x, y) === '^') {
    const X = x * T, Y = y * T; c.fillStyle = '#c8330f'; c.fillRect(X, Y, T, T);
    for (let i = 0; i < 3; i++) { const a = t * .5 + noise(x + i, y) * 7; poly(c, [0, 1, 2, 3, 4].map(k => [X + 20 + Math.cos(a) * 8 * i + Math.cos(k * 1.26 + i) * (12 - i * 2), Y + 20 + Math.sin(a) * 8 + Math.sin(k * 1.26 + i) * (10 - i * 2)]), i === 1 ? '#2a0d08' : '#ff8a24'); }
    glow(c, X + 20, Y + 20, 46, '#ff4a1c', .35 + .12 * Math.sin(t * 3 + x));
  }
}
function reeds(c, x, y, t, stir) {
  const X = x * T, Y = y * T;
  for (let i = 0; i < 9; i++) { const n = noise(x * 9 + i, y), bx = X + 3 + (i % 5) * 8.4, by = Y + 22 + (i > 4 ? 18 : 0), h = 24 + n * 14, sw = Math.sin(t * 1.6 + n * 9) * (3 + stir * 7);
    poly(c, [[bx - 5, by], [bx - 1 + sw * .4, by - h * .6, bx + sw, by - h], [bx + 3 + sw * .4, by - h * .5, bx + 5, by]], n > .5 ? '#66613c' : '#4d4a2e', '#1f1e14', 1); }
}

/* ---- portals ---- */
const back = p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);
/* age: seconds since it opened; shut: 0 open .. 1 gone */
function portal(c, p, id, age, linked, t, shut = 0) {
  const k = SKIN[id], o = age < .5 ? back(Math.min(1, age / .5)) : 1, len = (HALF - 3) * o * (1 - shut), deep = (linked ? 13 : 7) * Math.min(1, age / .22) * (1 - shut);
  c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.ny, p.nx));
  glow(c, 6, 0, 78 * Math.max(0, o), k.hot, .5 + .12 * Math.sin(t * 6) + Math.max(0, .5 - age));
  c.beginPath(); c.ellipse(0, 0, Math.max(0, deep), Math.max(0, len), 0, 0, TAU); c.fillStyle = linked ? '#000000aa' : '#0a0a0c'; c.fill();
  c.save(); c.clip(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {                                 // vortex arms pulled into the middle
    c.beginPath(); for (let q = 0; q <= 14; q++) { const r = q / 14, a = i * TAU / 4 + r * 4 - t * 5; q ? c.lineTo(Math.cos(a) * r * deep, Math.sin(a) * r * len) : c.moveTo(0, 0); }
    c.strokeStyle = i % 2 ? k.hot : k.core; c.globalAlpha = linked ? .5 : .9; c.lineWidth = 2; c.stroke();
  }
  c.restore();
  const N = 22;                                                 // jagged burning rim
  for (const [grow, col] of [[1, k.hot], [.5, k.core]]) {
    c.beginPath();
    for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * TAU, f = i % 2 ? (5 + 8 * noise(i, Math.floor(t * 14)) + Math.max(0, .5 - age) * 34) * grow : 0;
      const x = Math.cos(a) * (deep + 2 + f * (Math.cos(a) > 0 ? 1.3 : .5)), y = Math.sin(a) * (len + 1 + f * .45); i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.ellipse(0, 0, Math.max(0, deep), Math.max(0, len), 0, TAU, 0, true); c.fillStyle = col; c.fill('evenodd');
  }
  for (const m of [1, -1]) poly(c, [[-7, m * (len - 7)], [13, m * (len - 1)], [-7, m * (len + 9)]], k.bone, '#141518', 1.5);   // claws holding it open
  c.restore();
}
/* The rune a dragon draws in the air before it spits a portal. k: 0..1 */
function rune(c, x, y, a, k, id, t) {
  const s = SKIN[id], r = 34 - 14 * k;
  c.save(); c.translate(x, y); c.rotate(a); c.scale(.55, 1); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .35 + k * .65;
  c.rotate(t * 9); ring(c, 0, 0, r, s.hot, 3); c.setLineDash([9, 7]); ring(c, 0, 0, r * 1.35, s.hot, 2); c.setLineDash([]);
  for (let i = 0; i < 2; i++) { c.rotate(Math.PI / 3); poly(c, [0, 1, 2].map(j => [Math.cos(j * TAU / 3) * r, Math.sin(j * TAU / 3) * r]), null, s.core, 1.6); } c.restore();
  for (let i = 0; i < 9; i++) { const q = 1 - ((k * 1.6 + i / 9) % 1), an = i * 2.4 + t * 4; glow(c, x + Math.cos(an) * q * 62, y + Math.sin(an) * q * 62, 7, s.hot, 1 - q * .5); }
  glow(c, x, y, 14 + 30 * k, s.hot, .6 + k); disc(c, x, y, 2 + 7 * k, s.core);
}
/* The portal shot itself: a black core with two strands of fire winding round it. */
function portalBolt(c, b, id, t) {
  const s = SKIN[id], ca = Math.cos(b.a), sa = Math.sin(b.a), len = Math.min(170, Math.hypot(b.x - b.x0, b.y - b.y0));
  c.save(); c.translate(b.x, b.y); c.rotate(b.a); c.globalCompositeOperation = 'lighter';
  for (const m of [0, Math.PI]) for (const [w, col] of [[6, s.hot], [2.2, s.core]]) {
    c.beginPath(); for (let i = 0; i <= 26; i++) { const q = i / 26, y = Math.sin(q * 15 + t * 46 + m) * (15 * q + 5); i ? c.lineTo(-q * len, y) : c.moveTo(0, y); }
    const g = c.createLinearGradient(0, 0, -Math.max(1, len), 0); g.addColorStop(0, col); g.addColorStop(1, col + '00'); c.strokeStyle = g; c.lineWidth = w; c.stroke();
  }
  c.globalCompositeOperation = 'source-over'; glow(c, 0, 0, 52, s.hot); disc(c, 0, 0, 13, s.hot); disc(c, 0, 0, 8.5, '#08080a');
  c.rotate(t * 25); for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); poly(c, [[11, -4], [25, 0], [11, 4]], s.core); } c.restore();
}

function shot(c, s, id, t) {
  const k = SKIN[id], a = Math.atan2(s.vy, s.vx), q = s.life / s.max;
  if (s.warped) glow(c, s.x, s.y, 40, '#ffffff', .5);
  c.save(); c.translate(s.x, s.y); c.rotate(a);
  if (s.kind === 'flame') { const r = s.size * (1.7 - q * .7); glow(c, 0, 0, r * 3.2, k.hot, .5 + q * .5); poly(c, [[r * 1.3, 0], [0, r, -r, r * .7], [-r * 3.2, Math.sin(t * 40 + s.y) * 7], [-r, -r * .7], [0, -r, r * 1.3, 0]], k.hot); disc(c, 0, 0, r * .55, k.core); }
  else if (s.kind === 'lance') { glow(c, 0, 0, 34, k.hot, .9); poly(c, [[26, 0], [4, 7], [-34, 2], [-34, -2], [4, -7]], k.hot); poly(c, [[24, 0], [4, 3], [-20, 0], [4, -3]], k.core); poly(c, [[-4, 5], [-17, 13], [-14, 4]], k.bone); poly(c, [[-4, -5], [-17, -13], [-14, -4]], k.bone); }
  else if (s.kind === 'bolt') { glow(c, 0, 0, 28, k.hot, .9); zap(c, -30, 0, 10, 0, k.hot, 5, 7); }
  else if (s.kind === 'scythe') { glow(c, 0, 0, 40, k.hot, .7); c.rotate(t * 22); for (const m of [0, Math.PI]) { c.rotate(m); poly(c, [[2, -4], [20, -18, 27, 5], [16, -7, 2, 4]], k.bone, k.hot, 2); } }
  else { glow(c, 0, 0, 80, k.hot); c.rotate(t * 8); poly(c, [0, 1, 2, 3, 4, 5, 6].map(i => { const r = 19 + noise(i, 3) * 8; return [Math.cos(i * .9) * r, Math.sin(i * .9) * r]; }), '#1c0b08', k.hot, 4); line(c, [[-12, -8], [0, 2], [11, -4]], k.core, 3); line(c, [[0, 2], [-3, 14]], k.core, 3); }
  c.restore();
}
function zone(c, z, id, t) {
  const k = SKIN[id], q = Math.min(1, z.t * 3, (z.max - z.t) * 5);
  c.save(); c.translate(z.x, z.y); c.globalAlpha = q;
  if (z.kind === 'fire') { disc(c, 0, 0, z.r, '#1a080566'); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * z.r * .92, h = 16 + 20 * noise(i, Math.floor(t * 12)); const x = Math.cos(a) * r, y = Math.sin(a) * r; poly(c, [[x - 7, y + 4], [x - 3, y - h * .5, x + Math.sin(t * 9 + i) * 4, y - h], [x + 3, y - h * .4, x + 7, y + 4]], i % 3 ? k.hot : k.core); } glow(c, 0, 0, z.r * 1.4, k.hot, .6); }
  else { glow(c, 0, 0, z.r * 1.3, k.hot, .5); disc(c, 0, 0, z.r * .3 * q, '#000'); for (let i = 0; i < 7; i++) { c.beginPath(); for (let j = 0; j <= 16; j++) { const r = z.r * (.26 + .74 * j / 16) * q, a = i * TAU / 7 + j * .17 - t * 6; j ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.strokeStyle = i % 2 ? k.hot : k.bone; c.lineWidth = 3.4; c.stroke(); }
    for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + t * 1.5, r = z.r * q; poly(c, [[Math.cos(a - .1) * r, Math.sin(a - .1) * r], [Math.cos(a) * (r - 27), Math.sin(a) * (r - 27)], [Math.cos(a + .1) * r, Math.sin(a + .1) * r]], k.bone, '#111', 1); } }
  c.restore();
}
window.Art = { W, H, LIFT, SKIN, noise, poly, line, disc, ring, glow, zap, dragon, floor, wallTile, lava, reeds, portal, rune, portalBolt, shot, zone };
})();
