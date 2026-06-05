/* ============================================================
   SpaceJumper – Portal Platformer
   Controls:
     A / D or ←/→  – move
     W / Space / ↑  – jump
     Left click     – place BLUE portal
     Right click    – place ORANGE portal
     Q              – clear both portals
     R              – restart level
   ============================================================ */

const GRAVITY        = 700;
const PLAYER_SPEED   = 240;
const JUMP_VEL       = -530;
const PORTAL_HALF    = 38;   // half-length of portal along surface (px)
const PORTAL_VIEW_SZ = 76;   // square render-texture size for portal view

class GameScene extends Phaser.Scene {
  constructor () { super({ key: 'GameScene' }); }

  /* ──────────────────────────────── CREATE ────────────────────────── */
  create () {
    const W = 1600, H = 900;
    this.W = W; this.H = H;

    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(0, 0, W, H);

    // game state
    this.portals        = { blue: null, orange: null };
    this.teleportCD     = 0;   // cooldown timer (seconds)
    this.gameWon        = false;

    // ── background ──────────────────────────────────────────────────
    this.add.rectangle(W/2, H/2, W, H, 0x06060f).setDepth(0);
    this.buildStarfield(W, H);

    // ── level ───────────────────────────────────────────────────────
    this.surfaces   = this.physics.add.staticGroup();
    this.surfList   = [];
    this.buildLevel(W, H);

    // ── player ──────────────────────────────────────────────────────
    this.buildPlayer();

    // ── goal ────────────────────────────────────────────────────────
    this.buildGoal();

    // ── portal render-textures (visual "window") ────────────────────
    this.blueRT   = this.add.renderTexture(0, 0, PORTAL_VIEW_SZ, PORTAL_VIEW_SZ).setDepth(6).setVisible(false);
    this.orangeRT = this.add.renderTexture(0, 0, PORTAL_VIEW_SZ, PORTAL_VIEW_SZ).setDepth(6).setVisible(false);

    // ── graphics layers ─────────────────────────────────────────────
    this.portalGfx  = this.add.graphics().setDepth(7);
    this.aimGfx     = this.add.graphics().setDepth(4);
    this.goalGfx    = this.add.graphics().setDepth(3);
    this.fxGfx      = this.add.graphics().setDepth(20);
    this.crosshair  = this.add.graphics().setDepth(100).setScrollFactor(0);

    // ── input ───────────────────────────────────────────────────────
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd    = this.input.keyboard.addKeys('W,A,S,D,R,Q');
    this.input.mouse.disableContextMenu();
    this.input.setDefaultCursor('none');
    this.input.on('pointerdown', ptr => {
      if (this.gameWon) return;
      if (ptr.leftButtonDown())  this.firePortal(ptr, 'blue');
      if (ptr.rightButtonDown()) this.firePortal(ptr, 'orange');
    });

    // ── physics ─────────────────────────────────────────────────────
    this.physics.add.collider(this.player, this.surfaces);

    // ── camera ──────────────────────────────────────────────────────
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.startFollow(this.player, true, 0.09, 0.09);
    this.cameras.main.setZoom(1.15);

    // ── HUD ─────────────────────────────────────────────────────────
    this.buildHUD();

    this.goalAngle = 0;
  }

  /* ──────────────────────────────── BACKGROUND ────────────────────── */
  buildStarfield (W, H) {
    const g = this.add.graphics().setDepth(0).setScrollFactor(0.25);
    for (let i = 0; i < 260; i++) {
      const x = Phaser.Math.Between(0, W * 3);
      const y = Phaser.Math.Between(0, H * 3);
      const r = Phaser.Math.FloatBetween(0.4, 1.8);
      g.fillStyle(0xffffff, Phaser.Math.FloatBetween(0.25, 0.85));
      g.fillCircle(x, y, r);
    }
  }

  /* ──────────────────────────────── LEVEL ─────────────────────────── */
  buildLevel (W, H) {
    const col = {
      wall  : 0x1e3a5f,
      floor : 0x1e4d3a,
      ceil  : 0x3d1e5f,
      outer : 0x0d1117,
    };

    const s = (x, y, w, h, c = col.floor) => {
      const r = this.add.rectangle(x, y, w, h, c).setDepth(2);
      r.setStrokeStyle(2, 0x4a6f8a);
      this.surfaces.add(r);
      this.surfList.push(r);
      return r;
    };

    // ── outer boundary (not portal-able but keeps player in) ─────────
    s(W/2,   H-12,   W,  25, col.outer);   // ground boundary
    s(W/2,   12,     W,  25, col.outer);   // ceiling boundary
    s(12,    H/2,    25,  H, col.outer);   // left  wall boundary
    s(W-12,  H/2,    25,  H, col.outer);   // right wall boundary

    // ── ROOM 1 – starting area ───────────────────────────────────────
    s(260,   820,   520,  28, col.floor);  // main ground shelf
    s(90,    680,   140,  22, col.floor);  // step-up left
    s(300,   640,    20, 300, col.wall);   // room divider wall 1
    s(500,   760,   170,  22, col.floor);  // pocket behind divider
    s(580,   580,    20, 320, col.wall);   // room divider wall 2
    s(130,   430,   200,  22, col.floor);  // mid-left platform

    // ── ROOM 2 – middle section ──────────────────────────────────────
    s(780,   820,   360,  28, col.floor);  // ground
    s(700,   690,   200,  22, col.floor);  // lower platform
    s(870,   540,   200,  22, col.floor);  // mid platform
    s(660,   390,   170,  22, col.floor);  // upper-left
    s(1010,  400,    20, 450, col.wall);   // tall wall block
    s(1090,  660,   140,  22, col.floor);  // pocket right of tall wall

    // ── Ceiling sections for bounce puzzles ─────────────────────────
    s(420,   200,   340,  24, col.ceil);
    s(860,   160,   280,  24, col.ceil);

    // ── ROOM 3 – right / final section ──────────────────────────────
    s(1230,  820,   290,  28, col.floor);  // ground
    s(1200,  680,   150,  22, col.floor);  // platform
    s(1390,  560,   150,  22, col.floor);  // platform
    s(1270,  440,    20, 260, col.wall);   // wall barrier
    s(1450,  420,   150,  22, col.floor);  // near-goal platform
    s(1470,  280,   190,  22, col.ceil);   // ceiling above goal area

    // ── interior accent walls ────────────────────────────────────────
    s(190,   550,    24, 240, col.wall);
    s(1150,  520,    24, 200, col.wall);
  }

  /* ──────────────────────────────── PLAYER ────────────────────────── */
  buildPlayer () {
    this.player = this.add.rectangle(130, 760, 28, 48, 0x60a5fa).setDepth(8);
    this.player.setStrokeStyle(2, 0xbfdbfe);
    this.physics.add.existing(this.player);
    this.player.body.setCollideWorldBounds(true);
    this.player.body.setMaxVelocityY(900);
    this.player.body.setMaxVelocityX(500);

    // visor dot
    this.visor = this.add.circle(0, 0, 5, 0xffffff, 0.9).setDepth(9);
    // gun graphics
    this.gunGfx = this.add.graphics().setDepth(9);
  }

  /* ──────────────────────────────── GOAL ──────────────────────────── */
  buildGoal () {
    // Goal star tucked at top-right, requires portal momentum to reach
    this.goal = this.add.star(1500, 210, 5, 12, 26, 0xffd700).setDepth(8);
    this.goal.setStrokeStyle(2, 0xfffacd);
    this.physics.add.existing(this.goal, true);
  }

  /* ──────────────────────────────── HUD ───────────────────────────── */
  buildHUD () {
    const base = { fontSize: '15px', fill: '#94a3b8', fontFamily: 'monospace' };
    this.hudPortals = this.add.text(16, 16, '', base).setDepth(100).setScrollFactor(0);

    const hint = { fontSize: '12px', fill: '#4b5563', fontFamily: 'monospace' };
    this.add.text(16, 40,
      'LMB: blue portal  |  RMB: orange portal  |  Q: clear  |  R: restart',
      hint).setDepth(100).setScrollFactor(0);

    this.winText = this.add.text(0, 0,
      '✦ YOU WIN ✦\nPortal master!\n\nRestarting…',
      { fontSize: '46px', fill: '#ffd700', fontFamily: 'monospace', align: 'center' }
    ).setOrigin(0.5).setDepth(110).setScrollFactor(0).setVisible(false);
    this.winText.setPosition(
      this.cameras.main.width  / 2,
      this.cameras.main.height / 2
    );
  }

  /* ──────────────────────────────── UPDATE ────────────────────────── */
  update (time, delta) {
    if (this.gameWon) { this.updateCrosshair(); return; }

    const dt = delta / 1000;
    this.teleportCD = Math.max(0, this.teleportCD - dt);

    this.handleMovement();
    this.checkTeleport();
    this.updatePortalViews();
    this.drawPortals(time);
    this.drawAimLine();
    this.drawGoalGlow(time);
    this.drawGun();
    this.syncVisor();
    this.updateCrosshair();
    this.updateHUD();

    // win detection
    if (Phaser.Math.Distance.Between(
          this.player.x, this.player.y, this.goal.x, this.goal.y) < 40) {
      this.triggerWin();
    }

    // key shortcuts
    if (Phaser.Input.Keyboard.JustDown(this.wasd.R)) this.scene.restart();
    if (Phaser.Input.Keyboard.JustDown(this.wasd.Q)) {
      this.portals.blue   = null;
      this.portals.orange = null;
    }
  }

  /* ──────────────────────────────── MOVEMENT ──────────────────────── */
  handleMovement () {
    const body  = this.player.body;
    const left  = this.cursors.left.isDown  || this.wasd.A.isDown;
    const right = this.cursors.right.isDown || this.wasd.D.isDown;
    const jump  = this.cursors.up.isDown    || this.wasd.W.isDown ||
                  this.cursors.space.isDown;
    const grounded = body.blocked.down;

    if (left)  body.setVelocityX(-PLAYER_SPEED);
    else if (right) body.setVelocityX(PLAYER_SPEED);
    else body.setVelocityX(body.velocity.x * 0.78);

    if (jump && grounded) body.setVelocityY(JUMP_VEL);
  }

  /* ──────────────────────────────── PORTAL FIRE ───────────────────── */
  firePortal (ptr, type) {
    const px = this.player.x, py = this.player.y;
    const wx = ptr.worldX,    wy = ptr.worldY;
    const dx = wx - px, dy = wy - py;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;

    const ext = 3000;
    const ray = new Phaser.Geom.Line(px, py, px + dx/len*ext, py + dy/len*ext);

    let bestDist = Infinity, bestHit = null;

    for (const surf of this.surfList) {
      const b   = surf.getBounds();
      const pts = [];
      Phaser.Geom.Intersects.GetLineToRectangle(
        ray,
        new Phaser.Geom.Rectangle(b.x, b.y, b.width, b.height),
        pts
      );
      for (const pt of pts) {
        const d = Phaser.Math.Distance.Between(px, py, pt.x, pt.y);
        if (d < bestDist && d > 4) { bestDist = d; bestHit = { pt, surf }; }
      }
    }

    if (!bestHit) return;

    const normal = this.faceNormal(bestHit.surf, bestHit.pt);
    this.placePortal(type, bestHit.pt.x, bestHit.pt.y, normal, bestHit.surf);
  }

  faceNormal (surf, pt) {
    const b = surf.getBounds();
    const dists = [
      { n: { x:0,  y:-1 }, d: Math.abs(pt.y - b.top)    },
      { n: { x:0,  y: 1 }, d: Math.abs(pt.y - b.bottom) },
      { n: { x:-1, y: 0 }, d: Math.abs(pt.x - b.left)   },
      { n: { x: 1, y: 0 }, d: Math.abs(pt.x - b.right)  },
    ];
    dists.sort((a, b) => a.d - b.d);
    return dists[0].n;
  }

  /* ──────────────────────────────── PLACE PORTAL ──────────────────── */
  placePortal (type, hitX, hitY, normal, surf) {
    const tangent = { x: -normal.y, y: normal.x };
    const OFFSET  = 4;   // nudge portal off surface
    const cx = hitX + normal.x * OFFSET;
    const cy = hitY + normal.y * OFFSET;

    // Clamp portal centre so the full length fits within the surface
    const b         = surf.getBounds();
    const clamped   = this.clampPortalCenter(cx, cy, tangent, PORTAL_HALF, b);

    this.portals[type] = { x: clamped.x, y: clamped.y, normal, tangent, type, surf };

    // muzzle flash at hit point
    this.flashAt(hitX, hitY, type);
  }

  clampPortalCenter (cx, cy, tangent, half, bounds) {
    // Project centre onto tangent axis and clamp
    const isHoriz = Math.abs(tangent.x) > Math.abs(tangent.y);
    if (isHoriz) {
      const minX = bounds.left  + half;
      const maxX = bounds.right - half;
      cx = Phaser.Math.Clamp(cx, minX, maxX);
    } else {
      const minY = bounds.top    + half;
      const maxY = bounds.bottom - half;
      cy = Phaser.Math.Clamp(cy, minY, maxY);
    }
    return { x: cx, y: cy };
  }

  flashAt (x, y, type) {
    const color = type === 'blue' ? 0x3b82f6 : 0xf97316;
    const circle = this.add.circle(x, y, 24, color, 0.75).setDepth(22);
    this.tweens.add({
      targets: circle, alpha: 0, scaleX: 3, scaleY: 3, duration: 280,
      ease: 'Power2', onComplete: () => circle.destroy()
    });
  }

  /* ──────────────────────────────── TELEPORT ──────────────────────── */
  checkTeleport () {
    if (this.teleportCD > 0) return;
    const { blue, orange } = this.portals;
    if (!blue || !orange) return;
    if (this.tryTeleport(blue, orange)) return;
    this.tryTeleport(orange, blue);
  }

  tryTeleport (entry, exit) {
    const px = this.player.x, py = this.player.y;
    const vx = this.player.body.velocity.x, vy = this.player.body.velocity.y;
    const dx = px - entry.x, dy = py - entry.y;

    // Distance along portal's axes
    const tangDist = Math.abs(dx * entry.tangent.x + dy * entry.tangent.y);
    const normDist = dx * entry.normal.x + dy * entry.normal.y;

    // Player must be inside portal band and near-surface
    if (tangDist > PORTAL_HALF + 16) return false;
    if (normDist > 22 || normDist < -14) return false;

    // Must be moving TOWARD the portal (vel component against normal is non-trivial)
    const velDotNorm = vx * entry.normal.x + vy * entry.normal.y;
    if (velDotNorm > 60) return false;   // moving away

    // ── velocity transform (momentum conservation) ──────────────────
    const et = entry.tangent, en = entry.normal;
    const xt = exit.tangent,  xn = exit.normal;

    const vn = vx * en.x + vy * en.y;   // component along entry normal
    const vt = vx * et.x + vy * et.y;   // component along entry tangent

    // Flip normal component (you enter going "in", exit going "out")
    const newVx = vt * xt.x + (-vn) * xn.x;
    const newVy = vt * xt.y + (-vn) * xn.y;

    // ── position: spawn offset from exit portal face ─────────────────
    const SPAWN_DIST = 34;
    const newX = exit.x + exit.normal.x * SPAWN_DIST;
    const newY = exit.y + exit.normal.y * SPAWN_DIST;

    this.player.body.reset(newX, newY);
    this.player.body.setVelocity(newVx, newVy);

    this.teleportCD = 0.45;
    this.flashAt(exit.x, exit.y, exit.type);
    return true;
  }

  /* ──────────────────────────────── PORTAL VIEWS ──────────────────── */
  updatePortalViews () {
    const { blue, orange } = this.portals;
    if (!blue || !orange) {
      this.blueRT.setVisible(false);
      this.orangeRT.setVisible(false);
      return;
    }
    this.blueRT.setVisible(true);
    this.orangeRT.setVisible(true);
    this.renderView(this.blueRT,   blue,   orange);
    this.renderView(this.orangeRT, orange, blue);
  }

  renderView (rt, displayPortal, viewPortal) {
    const half = PORTAL_VIEW_SZ / 2;

    // Position the RT centered on the display portal
    rt.setPosition(displayPortal.x - half, displayPortal.y - half);
    rt.clear();

    // Dark space background inside portal
    rt.fill(0x04040d, 1, 0, 0, PORTAL_VIEW_SZ, PORTAL_VIEW_SZ);

    // Draw all surfaces (offset so viewPortal's centre = RT centre)
    const ox = -viewPortal.x + half;
    const oy = -viewPortal.y + half;
    for (const surf of this.surfList) {
      const sdx = surf.x - viewPortal.x;
      const sdy = surf.y - viewPortal.y;
      if (Math.abs(sdx) < 500 && Math.abs(sdy) < 500) {
        rt.draw(surf, ox, oy);
      }
    }

    // Draw player if nearby
    if (Math.abs(this.player.x - viewPortal.x) < 400 &&
        Math.abs(this.player.y - viewPortal.y) < 400) {
      rt.draw(this.player, ox, oy);
    }

    // Draw goal if nearby
    if (Math.abs(this.goal.x - viewPortal.x) < 400 &&
        Math.abs(this.goal.y - viewPortal.y) < 400) {
      rt.draw(this.goal, ox, oy);
    }
  }

  /* ──────────────────────────────── DRAW PORTALS ──────────────────── */
  drawPortals (time) {
    this.portalGfx.clear();
    this.drawSinglePortal(this.portals.blue,   0x3b82f6, 0x93c5fd, time);
    this.drawSinglePortal(this.portals.orange, 0xf97316, 0xfed7aa, time);
  }

  drawSinglePortal (p, color, glow, time) {
    if (!p) return;
    const { x, y, tangent, normal } = p;
    const half = PORTAL_HALF;

    const ax = x + tangent.x * half, ay = y + tangent.y * half;
    const bx = x - tangent.x * half, by = y - tangent.y * half;

    // Outer glow
    const pulse = 3.5 + Math.sin(time / 180) * 1.5;
    this.portalGfx.lineStyle(pulse * 2, glow, 0.22);
    this.portalGfx.lineBetween(ax, ay, bx, by);

    // Mid glow
    this.portalGfx.lineStyle(pulse, glow, 0.45);
    this.portalGfx.lineBetween(ax, ay, bx, by);

    // Core edge (bright)
    this.portalGfx.lineStyle(3, color, 1);
    this.portalGfx.lineBetween(ax, ay, bx, by);

    // End caps
    this.portalGfx.fillStyle(color, 1);
    this.portalGfx.fillCircle(ax, ay, 5);
    this.portalGfx.fillCircle(bx, by, 5);

    // Normal arrow (shows direction player exits)
    this.portalGfx.lineStyle(1.5, color, 0.55);
    this.portalGfx.lineBetween(x, y, x + normal.x * 18, y + normal.y * 18);
    this.portalGfx.fillStyle(color, 0.55);
    this.portalGfx.fillTriangle(
      x + normal.x * 22, y + normal.y * 22,
      x + normal.x * 14 + normal.y * 5, y + normal.y * 14 - normal.x * 5,
      x + normal.x * 14 - normal.y * 5, y + normal.y * 14 + normal.x * 5
    );
  }

  /* ──────────────────────────────── AIM LINE ──────────────────────── */
  drawAimLine () {
    this.aimGfx.clear();
    const ptr   = this.input.activePointer;
    const color = ptr.leftButtonDown()  ? 0x3b82f6
                : ptr.rightButtonDown() ? 0xf97316
                : 0x475569;
    this.aimGfx.lineStyle(1, color, 0.28);
    this.aimGfx.lineBetween(
      this.player.x, this.player.y,
      ptr.worldX, ptr.worldY
    );
  }

  /* ──────────────────────────────── GUN ───────────────────────────── */
  drawGun () {
    const ptr   = this.input.activePointer;
    const angle = Math.atan2(
      ptr.worldY - this.player.y,
      ptr.worldX - this.player.x
    );
    const GUN_LEN  = 22;
    const startDst = 13;
    const sx = this.player.x + Math.cos(angle) * startDst;
    const sy = this.player.y + Math.sin(angle) * startDst;
    const ex = sx + Math.cos(angle) * GUN_LEN;
    const ey = sy + Math.sin(angle) * GUN_LEN;

    const lColor = ptr.leftButtonDown()  ? 0x3b82f6
                 : ptr.rightButtonDown() ? 0xf97316
                 : 0x9ca3af;

    this.gunGfx.clear();
    this.gunGfx.lineStyle(5, lColor, 1);
    this.gunGfx.lineBetween(sx, sy, ex, ey);
    this.gunGfx.fillStyle(lColor, 1);
    this.gunGfx.fillCircle(sx, sy, 5);
  }

  /* ──────────────────────────────── VISOR ─────────────────────────── */
  syncVisor () {
    const vx = this.player.body.velocity.x;
    const facing = vx > 15 ? 1 : vx < -15 ? -1 : 0;
    this.visor.x = this.player.x + facing * 7;
    this.visor.y = this.player.y - 11;
  }

  /* ──────────────────────────────── GOAL ──────────────────────────── */
  drawGoalGlow (time) {
    this.goalAngle += 0.018;
    this.goal.setRotation(this.goalAngle);
    this.goalGfx.clear();
    const r = 38 + Math.sin(time / 350) * 8;
    this.goalGfx.fillStyle(0xffd700, 0.12 + Math.sin(time / 350) * 0.04);
    this.goalGfx.fillCircle(this.goal.x, this.goal.y, r);
    this.goalGfx.lineStyle(1, 0xffd700, 0.35);
    this.goalGfx.strokeCircle(this.goal.x, this.goal.y, r);
  }

  /* ──────────────────────────────── CROSSHAIR ─────────────────────── */
  updateCrosshair () {
    const ptr  = this.input.activePointer;
    const cx   = ptr.x, cy = ptr.y;
    const SIZE = 13, GAP = 4;
    const col  = ptr.leftButtonDown()  ? 0x3b82f6
               : ptr.rightButtonDown() ? 0xf97316
               : 0xffffff;

    this.crosshair.clear();
    this.crosshair.lineStyle(1.5, col, 0.9);
    this.crosshair.lineBetween(cx - SIZE, cy, cx - GAP, cy);
    this.crosshair.lineBetween(cx + GAP, cy, cx + SIZE, cy);
    this.crosshair.lineBetween(cx, cy - SIZE, cx, cy - GAP);
    this.crosshair.lineBetween(cx, cy + GAP, cx, cy + SIZE);
    this.crosshair.fillStyle(col, 0.85);
    this.crosshair.fillCircle(cx, cy, 1.5);
  }

  /* ──────────────────────────────── HUD ───────────────────────────── */
  updateHUD () {
    const b = this.portals.blue   ? '● BLUE'   : '○ blue';
    const o = this.portals.orange ? '● ORANGE' : '○ orange';
    this.hudPortals.setText(`PORTALS:  ${b}   ${o}`);
  }

  /* ──────────────────────────────── WIN ───────────────────────────── */
  triggerWin () {
    if (this.gameWon) return;
    this.gameWon = true;
    this.player.body.setVelocity(0, 0);
    this.player.body.setAllowGravity(false);
    this.winText.setVisible(true);

    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 250;
      const p = this.add.circle(this.goal.x, this.goal.y,
        2 + Math.random() * 6, 0xffd700, 1).setDepth(50);
      this.tweens.add({
        targets: p,
        x: this.goal.x + Math.cos(a) * spd,
        y: this.goal.y + Math.sin(a) * spd,
        alpha: 0, duration: 900 + Math.random() * 600,
        ease: 'Power2', onComplete: () => p.destroy()
      });
    }
    this.time.delayedCall(3200, () => this.scene.restart());
  }
}
