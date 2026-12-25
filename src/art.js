/* All the drawing, seen from the side. Canvas paths only, no image files. */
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

/* ---- the dragon, facing right ----
   s: x,y, turn (-1..1, facing), lean, head (aim, measured from straight ahead), wing (0 up .. 1 down), fold 0..1,
      run (stride phase), stride 0..1, air 0..1, squash, chain (tail points), jaw, charge, kick, flash, power 0..1, t */
const mix = (a, b, k) => a + (b - a) * k, blend = (P, Q, k) => P.map((p, i) => [mix(p[0], Q[i][0], k), mix(p[1], Q[i][1], k)]);
/* root, wrist, three finger tips and the trailing root */
const WING = { up: [[7,-8], [17,-39], [-2,-74], [-31,-66], [-50,-43], [-13,-5]], down: [[7,-8], [19,13], [2,42], [-24,37], [-43,19], [-13,-3]], fold: [[7,-8], [5,-29], [-19,-37], [-34,-25], [-41,-12], [-13,-3]] };
function wing(c, k, s, hurt, far) {
  const [root, wrist, a, b, d, end] = blend(blend(WING.up, WING.down, far ? Math.min(1, s.wing * .9 + .06) : s.wing), WING.fold, s.fold);
  c.save(); if (far) c.translate(9, -3);
  const g = c.createLinearGradient(root[0], root[1], b[0], b[1]); g.addColorStop(0, hurt ? '#fff' : k.web2); g.addColorStop(1, hurt ? '#fff' : far ? k.web2 : k.web);
  const sag = (p, q, m) => [mix((p[0] + q[0]) / 2, wrist[0], m), mix((p[1] + q[1]) / 2, wrist[1], m), ...q];
  poly(c, [root, wrist, sag(wrist, a, .05), sag(a, b, .3), sag(b, d, .3), sag(d, end, .22)], g, far ? null : k.scale, 1);
  c.lineCap = 'round'; const bone = hurt ? '#fff' : k.scale, rim = hurt ? '#fff' : k.edge;
  for (const t of [a, b, d]) { line(c, [wrist, t], bone, 3.6); if (!far) line(c, [wrist, t], rim, 1.3); }
  line(c, [root, wrist], bone, 8.5); if (!far) line(c, [root, wrist], rim, 2.6);
  const dx = wrist[0] - root[0], dy = wrist[1] - root[1], l = Math.hypot(dx, dy) || 1, u = dx / l, v = dy / l;
  poly(c, [[wrist[0] - v * 4, wrist[1] + u * 4], [wrist[0] + u * 14 + 5, wrist[1] + v * 14], [wrist[0] + v * 4, wrist[1] - u * 4]], k.bone);
  if (!far) { c.save(); c.globalAlpha *= .3 + .7 * s.power; for (const t of [a, b, d]) glow(c, t[0], t[1], 7, k.hot); c.restore(); }
  c.restore();
}
/* hip, stride phase: the foot circles while running and tucks under in the air */
function leg(c, k, hx, hy, phase, s, hurt, far, front) {
  const run = s.stride, fx = mix(mix(hx + (front ? 3 : -1), hx + Math.cos(phase) * 13, run), hx + (front ? 5 : -11), s.air), fy = mix(17 - Math.max(0, -Math.sin(phase)) * 9 * run, front ? 11 : 13, s.air);
  const kx = (hx + fx) / 2 + (front ? -4 : 6) * (1 + s.air * .4), ky = (hy + fy) / 2 - 1, fill = hurt ? '#fff' : far ? k.web2 : k.scale;
  poly(c, [[hx - 6, hy - 4], [hx + 7, hy - 3], [kx + 4, ky], [fx + 3, fy - 3], [fx - 2, fy - 3], [kx - 4, ky + 1]], fill, far || hurt ? null : k.edge, 1.1);
  for (const n of [0, 1, 2]) poly(c, [[fx - 3 + n * 3, fy - 4], [fx + 3 + n * 3, fy], [fx - 3 + n * 3, fy]], k.bone);
}
const HORNS = { cinder: [[[-4,-7],[-14,-17],[-31,-18],[-17,-10],[-9,-3]], [[4,-9],[-2,-18],[-13,-23],[-4,-13],[-3,-8]]], rime: [[[-5,-6],[-22,-10],[-40,-8],[-22,-4],[-9,-1]], [[2,-9],[-12,-18],[-30,-23],[-10,-12],[-5,-7]], [[8,-8],[4,-14],[-3,-19],[2,-10],[3,-8]]],
  volt: [[[-3,-8],[-10,-20],[-4,-24],[-15,-37],[-12,-22],[-17,-18],[-9,-5]], [[6,-9],[6,-17],[12,-20],[7,-29],[3,-17],[0,-9]]], grave: [[[-3,-8],[-16,-14],[-23,-27],[-13,-36],[-16,-26],[-9,-16],[2,-10]], [[-7,-3],[-19,-3],[-29,-11],[-19,3],[-7,3]]] };

function dragon(c, id, s) {
  const k = SKIN[id], hurt = s.flash > .4, scale = hurt ? '#fff' : k.scale, edge = hurt ? '#fff' : k.edge, hot = hurt ? '#fff' : k.hot, base = c.globalAlpha;
  const pulse = .55 + .45 * Math.sin(s.t * 5), lit = .35 + .65 * s.power * pulse, face = Math.abs(s.turn) < .2 ? (s.turn < 0 ? -.2 : .2) : s.turn;
  const ch = s.chain, n = ch.length;                            // tail: tapering plates with spikes on top, ending in a blade
  for (let i = n - 2; i >= 0; i--) {
    const [x, y] = ch[i], [x2, y2] = ch[i + 1], a = Math.atan2(y - y2, x - x2), r = 8.5 * (1 - i / n) + 1.8, m = Math.cos(a) >= 0 ? -1 : 1;
    c.save(); c.translate(x, y); c.rotate(a);
    if (i === n - 2) { poly(c, [[4, 0], [-5, 9], [-26, 1], [-6, -9]], hot, scale, 2); }
    else {
      if (i % 2 === 0) poly(c, [[4, m * r * .6], [-9, m * (r + 8)], [-5, m * r * .4]], k.bone);
      poly(c, [[7, -r * .8], [9, 0], [7, r * .8], [-4, r], [-7, 0], [-4, -r]], scale, edge, 1.2); c.globalAlpha = base * lit; disc(c, 0, 0, r * .26, hot); c.globalAlpha = base;
    }
    c.restore();
  }
  c.save(); c.translate(s.x, s.y); c.scale(face, 1); c.translate(0, 17); c.scale(1 + s.squash * .16, 1 - s.squash * .22); c.translate(0, -17);
  c.save(); c.rotate(s.lean); c.translate(-Math.cos(s.head) * s.kick * 8, -Math.sin(s.head) * s.kick * 5 - s.charge * 2);
  wing(c, k, s, hurt, true);
  c.restore();
  const bob = s.stride * Math.sin(s.run * 2) * 1.6, legs = far => { const o = far ? 1.4 : 0, f = far ? 4 : 0; leg(c, k, -13 + f, 4, s.run + Math.PI + o, s, hurt, far, false); leg(c, k, 11 + f, 4, s.run + o, s, hurt, far, true); };
  c.save(); c.rotate(s.lean * s.air); legs(true); c.restore();
  c.save(); c.rotate(s.lean); c.translate(-Math.cos(s.head) * s.kick * 8, bob - Math.sin(s.head) * s.kick * 5 - s.charge * 2);
  /* body: deep chest, narrow waist, spine of bone blades, element burning between the ribs */
  for (let i = 0; i < 5; i++) { const x = 13 - i * 8, h = 9 - Math.abs(i - 1) * 1.4; poly(c, [[x + 4, -9 + i * .9], [x - 7, -9 - h + i * .9], [x - 4, -7 + i * .9]], k.bone, scale, .8); }
  poly(c, [[20, -10], [22, 2, 15, 9], [6, 12, -4, 8], [-12, 5, -20, 8], [-27, 6, -25, -2], [-20, -9, -6, -10], [8, -14, 20, -10]], scale, edge, 1.6);
  poly(c, [[18, -3], [17, 5, 12, 8], [4, 10, -3, 7], [-1, 4, 5, 3], [12, 1, 18, -3]], hurt ? '#fff' : k.web2);
  for (let i = 0; i < 4; i++) { const x = 13 - i * 7.5; c.globalAlpha = base * (.4 + lit * .6); line(c, [[x + 2, -5], [x - 2, 0], [x, 5]], hot, 1.9); } c.globalAlpha = base;
  for (const [x, y] of [[4, -8], [-5, -7], [-14, -5]]) poly(c, [[x + 7, y + 1], [x, y - 3], [x - 5, y + 1], [x, y + 5]], edge, scale, 1);
  c.restore();
  c.save(); c.rotate(s.lean * s.air); legs(false); c.restore();
  c.save(); c.rotate(s.lean); c.translate(-Math.cos(s.head) * s.kick * 8, bob - Math.sin(s.head) * s.kick * 5 - s.charge * 2);
  /* neck and head follow the aim */
  const h = SJ.clamp(s.head - s.lean, -1.35, 1.35), pull = s.charge * 8 - s.kick * 5, hx = 27 + Math.cos(h) * 5 - Math.cos(h) * pull, hy = -18 + Math.sin(h) * 13 - Math.sin(h) * pull;
  const nx = [15, -4], mid = [mix(15, hx, .55) + 5, mix(-4, hy, .5) + 3];
  for (const t of [.25, .55, .85]) { const x = mix(nx[0], hx, t) - 3, y = mix(nx[1] - 5, hy - 4, t); poly(c, [[x + 4, y], [x - 9, y - 9], [x - 3, y + 3]], k.bone, scale, .8); }
  c.lineCap = 'round'; for (const [w, col] of [[15, edge], [12.5, scale]]) { c.beginPath(); c.moveTo(...nx); c.quadraticCurveTo(...mid, hx - 3, hy); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
  c.globalAlpha = base * (.35 + lit * .65); c.beginPath(); c.moveTo(nx[0] + 3, nx[1] + 4); c.quadraticCurveTo(mid[0] + 1, mid[1] + 3, hx - 2, hy + 3); c.strokeStyle = hot; c.lineWidth = 1.8; c.stroke(); c.globalAlpha = base;
  c.translate(hx, hy); c.rotate(h); c.scale(1.12, 1.12);
  if (s.jaw > .05) glow(c, 19, 2, 9 + 18 * s.jaw, k.hot, s.jaw);
  const skull = id === 'grave' && !hurt ? k.bone : scale;
  c.save(); c.translate(-3, 2); c.rotate(s.jaw * .62); poly(c, [[-3, -1], [2, 6], [13, 6], [25, 2], [24, -.5], [6, 1]], skull, edge, 1.1); for (const x of [10, 15, 20]) poly(c, [[x, 1], [x + 1.8, -4], [x + 3.6, .8]], k.bone, '#111', .5); c.restore();
  for (const pts of HORNS[id]) poly(c, pts, k.bone, scale, 1);
  poly(c, [[-10, -4], [-6, -9], [4, -10], [9, -6], [21, -4], [26, 0], [25, 3], [13, 2.5], [2, 4], [-8, 5]], skull, edge, 1.3);
  for (const x of [12, 17, 22]) poly(c, [[x, 2], [x + 1.6, 7], [x + 3.4, 2]], k.bone, '#111', .5);
  poly(c, [[10, -6], [3, -8.5], [-3, -7], [2, -5]], edge); disc(c, 22.5, -1.4, 1, '#000');
  poly(c, [[9, -3.4], [0, -6.6], [2, -2]], hot); poly(c, [[6.5, -3.6], [2.6, -5], [3.4, -3]], k.core); glow(c, 4, -4, 10, k.hot, .85);
  c.restore();
  c.save(); c.rotate(s.lean); c.translate(-Math.cos(s.head) * s.kick * 8, bob - Math.sin(s.head) * s.kick * 5 - s.charge * 2); wing(c, k, s, hurt, false); c.restore();
  c.restore();
}

/* ---- the cavern, painted once ---- */
function scene(c, g) {
  const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#15161c'); sky.addColorStop(.55, '#231c22'); sky.addColorStop(1, '#3a1812'); c.fillStyle = sky; c.fillRect(0, 0, W, H);
  glow(c, W / 2, H * .98, 520, '#ff4a1c', .2); glow(c, W / 2, 250, 260, '#8a3a2a', .35);
  for (const [d, col] of [[0, '#1d1a21'], [1, '#17161b']]) {                                    // two rows of broken pillars and arches
    for (let i = -1; i < 7; i++) { const x = i * 190 + d * 85 + noise(i, d) * 40, w = 34 + d * 10, top = 90 + d * 70 + noise(i, d + 7) * 130;
      poly(c, [[x, H], [x + 3, top + 14], [x - 6, top + 8], [x + 8, top - 6 - noise(i, 3) * 26], [x + w * .6, top + 6], [x + w + 4, top - 4], [x + w - 3, top + 16], [x + w, H]], col);
      if (noise(i, d + 11) > .35) { c.strokeStyle = col; c.lineWidth = 15; c.beginPath(); c.arc(x + w / 2 + 95, top + 100, 95, Math.PI * 1.02, Math.PI * (noise(i, 5) > .5 ? 1.98 : 1.6)); c.stroke(); } }
    const mist = c.createLinearGradient(0, H * .35, 0, H); mist.addColorStop(0, '#6a2a1a00'); mist.addColorStop(1, '#6a2a1a40'); c.fillStyle = mist; c.fillRect(0, H * .35, W, H * .65);
  }
  for (let i = 0; i < 9; i++) { const x = 70 + i * 118 + noise(i, 21) * 40, l = 50 + noise(i, 22) * 130; for (let y = T; y < T + l; y += 11) { c.strokeStyle = '#0e0e11'; c.lineWidth = 2.4; c.beginPath(); c.ellipse(x, y, (y / 11 | 0) % 2 ? 2 : 4, 7, 0, 0, TAU); c.stroke(); } }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const t = g.tile(x, y); if (t === '#') stone(c, g, x, y); else if (t === '=') plank(c, g, x, y); }
}
function stone(c, g, x, y) {
  const X = x * T, Y = y * T, open = (i, j) => i >= 0 && j >= 0 && i < COLS && j < ROWS && !g.solid(i, j), up = open(x, y - 1), dn = open(x, y + 1), l = open(x - 1, y), r = open(x + 1, y), n = noise(x, y);
  c.fillStyle = up || dn || l || r ? ['#363941', '#31343b', '#3a3d45'][n * 3 | 0] : ['#1f2126', '#22242a', '#1c1e23'][n * 3 | 0]; c.fillRect(X, Y, T + .5, T + .5);
  c.fillStyle = '#00000038'; c.fillRect(X, Y + T - 2, T, 2); c.fillRect(X + (y % 2 ? 19 : T - 2), Y, 2, T); c.fillStyle = '#ffffff0b'; c.fillRect(X + 2, Y + 2, T - 5, 3);
  if (n > .72) line(c, [[X + 7, Y + 12], [X + 16, Y + 19], [X + 21, Y + 32], [X + 33, Y + 35]], '#0d0e1088', 1.8);
  if (up) { c.fillStyle = '#70757f'; c.fillRect(X, Y, T + .5, 6); c.fillStyle = '#b3b7bf'; c.fillRect(X, Y, T + .5, 2); poly(c, [[X, Y + 6], [X + 6, Y + 11], [X + 13, Y + 6], [X + 24, Y + 13], [X + 31, Y + 6]], '#70757f'); }
  c.fillStyle = '#5c616b'; if (l) c.fillRect(X, Y, 2.5, T); if (r) c.fillRect(X + T - 2.5, Y, 2.5, T);
  if (dn) { c.fillStyle = '#0a0b0d'; c.fillRect(X, Y + T - 5, T + .5, 5); c.fillStyle = '#7a2a18'; c.fillRect(X, Y + T - 1.5, T + .5, 1.5); }
}
/* an iron grate on chains: jump up through it, hold down to drop */
function plank(c, g, x, y) {
  const X = x * T, Y = y * T, l = g.tile(x - 1, y) !== '=', r = g.tile(x + 1, y) !== '=';
  for (const [on, cx] of [[l && !g.solid(x - 1, y), X + 5], [r && !g.solid(x + 1, y), X + T - 5]]) if (on) for (let q = Y - 8, i = 0; q > Y - 84; q -= 11, i++) { c.globalAlpha = 1 - i / 8; c.strokeStyle = '#6b6f78'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, q, i % 2 ? 1.6 : 3.6, 6.5, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  c.fillStyle = '#1a1b1f'; c.fillRect(X, Y, T + .5, 11); c.fillStyle = '#9da1aa'; c.fillRect(X, Y, T + .5, 2.5); c.fillStyle = '#4b4f58'; c.fillRect(X, Y + 2.5, T + .5, 3);
  for (let i = 0; i < 4; i++) poly(c, [[X + i * 10 + 2, Y + 11], [X + i * 10 + 5, Y + 17], [X + i * 10 + 8, Y + 11]], '#1a1b1f');
}
const swell = (x, t) => Math.sin(x * .045 + t * 2.2) * 3 + Math.sin(x * .11 - t * 3.1) * 1.8;
function lava(c, g, t) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (g.tile(x, y) === '^' && g.tile(x - 1, y) !== '^') { let n = 1; while (g.tile(x + n, y) === '^') n++; pool(c, x * T, y * T + 9, n * T, T - 9, t, 1); }
}
function pool(c, X, Y, w, h, t, a) {
  c.save(); c.beginPath(); c.moveTo(X, Y + h); for (let x = X; x <= X + w; x += 8) c.lineTo(x, Y + swell(x, t)); c.lineTo(X + w, Y + swell(X + w, t)); c.lineTo(X + w, Y + h); c.closePath();
  const f = c.createLinearGradient(0, Y, 0, Y + Math.max(60, h)); f.addColorStop(0, '#ff7a22'); f.addColorStop(.25, '#d8380f'); f.addColorStop(1, '#5c1408'); c.globalAlpha *= a; c.fillStyle = f; c.fill();
  c.beginPath(); for (let x = X; x <= X + w; x += 8) x === X ? c.moveTo(x, Y + swell(x, t)) : c.lineTo(x, Y + swell(x, t)); c.strokeStyle = '#ffe08a'; c.lineWidth = 3; c.stroke(); c.restore();
  for (let i = 0; i < w / 40; i++) { const q = (t * .5 + noise(i, X)) % 1, x = X + 12 + noise(i, 5 + X) * (w - 24); glow(c, x, Y - q * 60, 7 * (1 - q), '#ff8a24', .9 * (1 - q)); }
  glow(c, X + w / 2, Y, Math.min(320, w * .8), '#ff4a1c', .3 + .06 * Math.sin(t * 3));
}
function reeds(c, x, y, t, stir) {
  const X = x * T, Y = y * T + T;
  for (let i = 0; i < 8; i++) { const n = noise(x * 9 + i, y), bx = X + 2 + i * 5.2, h = 30 + n * 20, sw = Math.sin(t * 1.6 + n * 9) * (3 + stir * 7);
    poly(c, [[bx - 4, Y], [bx - 1 + sw * .4, Y - h * .6, bx + sw, Y - h], [bx + 3 + sw * .4, Y - h * .5, bx + 4, Y]], n > .5 ? '#6b663e' : '#4d4a2e', '#1f1e14', 1); }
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
window.Art = { W, H, SKIN, noise, poly, line, disc, ring, glow, zap, dragon, scene, lava, pool, swell, reeds, portal, rune, portalBolt, shot, zone };
})();
