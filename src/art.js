/* All the drawing. Everything is canvas paths, there are no image files. */
(function () {
const { T, COLS, ROWS, HALF } = SJ, W = COLS * T, H = ROWS * T, TAU = Math.PI * 2;
const FIRE = ['#38b8ff', '#ff9326'], CORE = ['#d9f4ff', '#fff0c9'];
const JADE = { skin: '#5fd896', dark: '#2f9f68', belly: '#f6ecc8', wing: '#f08a7a', horn: '#fff6dc' };
const MUM = { skin: '#2f9a6c', dark: '#1d6a4d', belly: '#e9dcae', wing: '#c65a5e', horn: '#fff6dc' };
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return s - Math.floor(s); };

const blob = (c, color, x, y, rx, ry = rx, rot = 0) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); };
/* poly: closed curve; each entry is [x,y] or [cx,cy,x,y] */
const shape = (c, color, pts) => {
  c.fillStyle = color; c.beginPath();
  pts.forEach((p, i) => i ? (p.length === 4 ? c.quadraticCurveTo(...p) : c.lineTo(...p)) : c.moveTo(...p));
  c.closePath(); c.fill();
};

/* A dragon facing right, feet at y=20, about 40 tall. */
function dragon(c, col, o = {}) {
  const { walk = 0, air = 0, flap = 0, look = 0, blink = false, breath = null, breathT = 0 } = o;
  const leg = Math.sin(walk) * 4;
  shape(c, col.dark, [[-3, 6], [-14, 18, -21, 9 + Math.sin(flap * .3) * 2], [-25, 3, -23, 1], [-19, 5, -16, 4], [-10, 6, -2, -2]]);     // tail
  shape(c, col.wing, [[-24, -1], [-27, -4, -21, -6], [-18, 0, -21, 4]]);                                      // tail tip
  const w = Math.sin(flap) * (air ? 7 : 1.5) - (air ? 4 : 0);
  shape(c, col.wing, [[-3, 0], [-10, -13 + w, -19, -11 + w], [-16, -5 + w / 2, -17, -2 + w / 2], [-12, -3, -11, 3], [-7, 1, -3, 5]]);
  blob(c, col.dark, -4 - leg, 16 - air * 2, 4.5, 4); blob(c, col.skin, 4 + leg, 16 - air, 5, 4);               // feet
  blob(c, col.skin, 0, 6, 9, 11.5); blob(c, col.belly, 3.5, 8, 5.5, 8.5);
  c.strokeStyle = '#d8c48f'; c.lineWidth = .9;
  for (const y of [4, 8, 12]) { c.beginPath(); c.moveTo(-.5, y); c.quadraticCurveTo(4, y + 2, 8, y); c.stroke(); }
  c.save(); c.translate(1, -5); c.rotate(look);
  for (const [x, y] of [[-7, -9], [-9.5, -4], [-9, 1]]) shape(c, col.wing, [[x + 2.5, y - 3], [x - 5, y - 1], [x + 2, y + 3]]);  // crest
  shape(c, col.horn, [[-5, -11], [-7, -18, -11, -19], [-5, -18, -.5, -12]]);
  shape(c, col.horn, [[0, -12], [0, -18, -3, -20], [4, -17, 4, -11]]);
  blob(c, col.skin, 0, -5, 9.5, 8.8); blob(c, col.skin, 8, -2.2, 6.5, 5.2);                                  // skull, snout
  blob(c, col.dark, 12, -4.4, .9);
  if (breathT > 0) { blob(c, '#7c2a35', 11, 1, 3.4, 2.4); blob(c, FIRE[breath], 15, 1, 6 * breathT, 4 * breathT); blob(c, CORE[breath], 14, 1, 3 * breathT, 2 * breathT); }
  else { c.strokeStyle = col.dark; c.lineWidth = 1.1; c.beginPath(); c.moveTo(13, -.2); c.quadraticCurveTo(9, 2.2, 5, .2); c.stroke(); }
  if (blink) { c.strokeStyle = '#1d2b22'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(.5, -6); c.lineTo(5.5, -6); c.stroke(); }
  else { blob(c, '#fff', 3, -6.4, 3.5, 4.1); blob(c, '#1d2b22', 4.1, -6, 2.1, 2.9); blob(c, '#fff', 4.8, -7.3, .9); }
  blob(c, '#f39a8c', 3.5, -.6, 1.9, 1.2);
  c.restore();
  blob(c, col.dark, 6, 4, 2.4, 3.4, -.8);
}

function egg(c, t, wobble) {
  c.save(); c.rotate(wobble);
  shape(c, '#f7ead0', [[0, -15], [10, -13, 11.5, 2], [11, 13, 0, 13], [-11, 13, -11.5, 2], [-10, -13, 0, -15]]);
  for (const [x, y, r] of [[-5, -4, 2.8], [4, 1, 3.4], [-4, 7, 2.4], [3, -8, 1.9]]) blob(c, '#5fb98a', x, y, r, r * .85);
  c.globalAlpha = .7; blob(c, '#fff', -5, -9, 1.6, 2.6, .5); c.restore();
}

/* ---- backdrop and stone, painted once per level ---- */
function backdrop(c) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#152440'); g.addColorStop(.5, '#5a3c5e'); g.addColorStop(.85, '#d9705c'); g.addColorStop(1, '#f2a765');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 130; i++) { c.globalAlpha = .25 + noise(i, 3) * .7; blob(c, '#fff4dc', noise(i, 1) * W, noise(i, 2) * H * .55, .5 + noise(i, 4) * 1.2); }
  c.globalAlpha = 1;
  blob(c, '#f3dcb8', 690, 150, 92); blob(c, '#e2bf9c', 662, 128, 18, 14); blob(c, '#e2bf9c', 722, 178, 26, 19); blob(c, '#e8cba7', 712, 104, 11);
  c.save(); c.globalAlpha = .55; c.strokeStyle = '#f7d9b0'; c.lineWidth = 7; c.beginPath(); c.ellipse(690, 150, 150, 26, -.25, -.35, Math.PI + .35); c.stroke(); c.restore();
  for (const [base, amp, col] of [[360, 95, '#7f4660'], [430, 70, '#4f3049']]) {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W; x += 40) c.lineTo(x, base - amp * noise(x / 40, base) + (x / 40 % 2) * 26);
    c.lineTo(W, H); c.fill();
  }
}

function terrain(c, game) {
  const solid = (x, y) => { const t = game.tile(x, y); return t === '#' || t === 'W' || t === '^'; };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = game.grid[y][x], X = x * T, Y = y * T;
    if (t === '#' || t === 'W') {
      c.fillStyle = ['#33263a', '#372a3d', '#2f2335'][Math.floor(noise(x, y) * 3)]; c.fillRect(X, Y, T + .5, T + .5);
      c.fillStyle = '#251a2a'; c.fillRect(X, Y + T - 2, T, 2); c.fillRect(X + (y % 2 ? 14 : 28), Y, 2, T);
    }
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = game.grid[y][x], X = x * T, Y = y * T;
    if (t !== '#' && t !== 'W') continue;
    for (const [nx, ny] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (solid(x + nx, y + ny)) continue;
      const d = t === 'W' ? 9 : 4;
      c.fillStyle = t === 'W' ? '#f1e8d6' : ny < 0 ? '#8d6a78' : '#574259';
      const r = nx ? [X + (nx > 0 ? T - d : 0), Y, d, T] : [X, Y + (ny > 0 ? T - d : 0), T, d];
      c.fillRect(...r);
      if (t === 'W') { c.fillStyle = '#c4b49f'; nx ? c.fillRect(r[0], Y + T - 1.5, d, 1.5) : c.fillRect(X + T - 1.5, r[1], 1.5, d); }
    }
  }
}

function lava(c, game, t) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (game.grid[y][x] !== '^') continue;
    const X = x * T, Y = y * T;
    const top = v => Y + 7 + Math.sin(v * .05 + t * 2) * 2.5 + Math.sin(v * .11 - t * 1.4) * 1.5;
    c.fillStyle = '#c9202b'; c.beginPath(); c.moveTo(X, Y + T + 1);
    for (let i = 0; i <= 6; i++) c.lineTo(X + i * 5, top(X + i * 5));
    c.lineTo(X + T, Y + T + 1); c.fill();
    c.strokeStyle = '#ffd25e'; c.lineWidth = 3; c.beginPath();
    for (let i = 0; i <= 6; i++) c.lineTo(X + i * 5, top(X + i * 5));
    c.stroke();
    const k = (t * .6 + noise(x, 9)) % 1; c.globalAlpha = 1 - k;
    blob(c, '#ff8a4a', X + noise(x, 5) * T, Y + 8 - k * 26, 2.4 * (1 - k) + .6); c.globalAlpha = 1;
  }
}

function gate(c, game, open) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (game.grid[y][x] !== 'D') continue;
    const X = x * T, top = 12 * T, len = 3 * T * (1 - open);
    if (y !== 12) continue;
    c.fillStyle = '#d8a94a';
    for (const i of [3, 13, 23]) { c.fillRect(X + i, top, 4, len); shape(c, '#d8a94a', [[X + i - 1, top + len - 6], [X + i + 5, top + len - 6], [X + i + 2, top + len]]); }
    for (let j = len - 14; j > 0; j -= 24) c.fillRect(X, top + j, T, 4);
  }
}

function plate(c, game) {
  if (!game.level.button) return;
  const [x, y] = game.level.button, X = x * T + T / 2, Y = y * T, d = game.pressed ? 2 : 6;
  c.fillStyle = game.pressed ? '#5fd896' : '#d8a94a'; c.fillRect(X - 17, Y - d, 34, d);
  c.fillStyle = '#574259'; c.fillRect(X - 21, Y - 2, 42, 3);
}

function portal(c, p, color, linked, t) {
  c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.ny, p.nx));
  const g = c.createLinearGradient(0, 0, 34, 0); g.addColorStop(0, FIRE[color] + '88'); g.addColorStop(1, FIRE[color] + '00');
  c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 34, HALF, 0, -Math.PI / 2, Math.PI / 2); c.fill();
  if (!linked) blob(c, FIRE[color], -1, 0, 4, HALF - 2);
  for (let i = 0; i < 11; i++) {                       // little flames along the rim
    const y = (i / 10 - .5) * (T * 2 - 6), h = 5 + 5 * Math.abs(Math.sin(t * 7 + i * 1.9));
    shape(c, FIRE[color], [[-2, y - 4], [h * .6, y - 3, h, y], [h * .6, y + 3, -2, y + 4]]);
  }
  c.fillStyle = CORE[color]; c.fillRect(-1.5, -HALF + 2, 3, HALF * 2 - 4);
  blob(c, FIRE[color], 0, -HALF, 5); blob(c, FIRE[color], 0, HALF, 5);
  c.restore();
}

window.Art = { W, H, FIRE, CORE, JADE, MUM, blob, dragon, egg, backdrop, terrain, lava, gate, plate, portal };
})();
