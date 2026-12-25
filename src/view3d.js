/* The arena in real 3D. The fight still happens on one plane (z = 0), and the camera's lens is shifted so
   that plane always fills the screen exactly. The mouse, the 2D effects and the scores drawn on top all
   keep lining up while the camera moves. Everything is built from code; there are no model files. */
(function () {
if (!window.THREE) return;
const { T, COLS, ROWS, HALF, tangent, clamp } = SJ, { W, H, SKIN, noise } = Art, X3 = THREE, TAU = Math.PI * 2, FRONT = 46, BACK = -96, DIST = 860;
const V = (x, y, z = 0) => new X3.Vector3(x, y, z), wx = x => x - W / 2, wy = y => H / 2 - y, mix = (a, b, k) => a + (b - a) * k;

/* ---- building blocks: every shape becomes loose triangles with a colour, so one draw call can hold many ---- */
function tube(pts, rad, sides = 6, caps = true) {                 // rad: [half height, half depth] per point
  const pos = [], rings = pts.map((p, i) => {
    const d = V(...pts[Math.min(i + 1, pts.length - 1)]).sub(V(...pts[Math.max(0, i - 1)])).normalize(), side = Math.abs(d.z) > .9 ? V(0, 1, 0) : V(0, 0, 1), up = side.clone().cross(d).normalize(), out = d.clone().cross(up), [a, b] = [].concat(rad[i], rad[i]);
    return Array.from({ length: sides }, (_, k) => { const t = (k + .5) / sides * TAU; return V(...p).addScaledVector(up, Math.sin(t) * a).addScaledVector(out, Math.cos(t) * b); });
  });
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) { const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % sides]; tri(a, b, c); tri(b, d, c); }
  if (caps) for (const [r, f] of [[rings[0], 1], [rings[rings.length - 1], 0]]) for (let k = 1; k < sides - 1; k++) f ? tri(r[0], r[k + 1], r[k]) : tri(r[0], r[k], r[k + 1]);
  const g = new X3.BufferGeometry(); g.setAttribute('position', new X3.Float32BufferAttribute(pos, 3)); return g;
}
const spike = (from, to, r, bend) => tube(bend ? [from, bend, to] : [from, to], bend ? [r, r * .7, .15] : [r, .15], 4);
const box = (x, y, z, w, h, d) => new X3.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z);
function bake(parts) {                                            // parts: [geometry, colour, matrix]
  const pos = [], col = [], c = new X3.Color();
  for (const [g, hex, m] of parts) { const q = g.index ? g.toNonIndexed() : g; if (m) q.applyMatrix4(m); const a = q.attributes.position.array; c.set(hex); for (let i = 0; i < a.length; i += 3) { pos.push(a[i], a[i + 1], a[i + 2]); col.push(c.r, c.g, c.b); } }
  const g = new X3.BufferGeometry(); g.setAttribute('position', new X3.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new X3.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
const shade = (hex, k) => '#' + new X3.Color(hex).multiplyScalar(k).getHexString();

let dot; const glowTex = () => { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d'), g = k.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.3, '#ffffff70'); g.addColorStop(1, '#fff0'); k.fillStyle = g; k.fillRect(0, 0, 64, 64); return dot = new X3.CanvasTexture(c); };
function halo(col, size, a = 1) { const s = new X3.Sprite(new X3.SpriteMaterial({ map: glowTex(), color: col, blending: X3.AdditiveBlending, transparent: true, depthWrite: false, opacity: a, fog: false })); s.scale.set(size, size, 1); return s; }

/* ---- a dragon, facing +x with its feet at y = -17 ---- */
/* wing points for the near side as [forward, up, out]: wrist, three finger tips, where it meets the hip */
const WING = {
  up:   [[13, 40, 17], [-4, 78, 34], [-33, 68, 38], [-50, 44, 30], [-15, 7, 6]], mid: [[17, 19, 39], [2, 25, 84], [-28, 20, 76], [-47, 13, 46], [-15, 5, 6]],
  down: [[17, -2, 38], [6, -26, 66], [-22, -26, 62], [-43, -11, 41], [-15, 3, 6]], fold: [[5, 29, 15], [-20, 36, 19], [-36, 25, 20], [-44, 11, 16], [-15, 6, 6]],
};
const HORNS = {
  cinder: [[[-4,7,5],[-33,17,13],2.8,[-17,17,11]], [[3,9,3.5],[-15,24,8],2.2,[-4,19,7]]], rime: [[[-5,6,5],[-44,9,10],2.8,[-22,12,11]], [[1,9,4],[-32,24,9],2.3,[-13,18,8]], [[7,8,2],[-4,20,4],1.6]],
  volt: [[[-3,8,5],[-17,38,15],2.6,[-13,20,6]], [[5,9,4],[7,30,12],2.1,[12,18,5]]], grave: [[[-3,8,5],[-12,37,8],3.1,[-24,22,17]], [[-6,3,6],[-29,13,15],2.4,[-20,0,14]]],
};
function dragon(id) {
  const k = SKIN[id], clip = new X3.Plane(V(0, 1, 0), 1e5), clippingPlanes = [clip];
  const skin = new X3.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .5, metalness: .08, clippingPlanes, emissive: '#ffffff', emissiveIntensity: 0 });
  const hot = new X3.MeshBasicMaterial({ color: k.hot, clippingPlanes, toneMapped: false }), core = new X3.MeshBasicMaterial({ color: k.core, clippingPlanes, toneMapped: false });
  const web = new X3.MeshStandardMaterial({ color: shade(k.web, 1.25), side: X3.DoubleSide, flatShading: true, roughness: .7, metalness: 0, emissive: k.hot, emissiveIntensity: .1, clippingPlanes });
  const scale = '#' + new X3.Color(k.scale).lerp(new X3.Color(k.edge), .62).getHexString(), lit = shade(k.edge, 1.7), dark = '#' + new X3.Color(k.scale).lerp(new X3.Color(k.edge), .25).getHexString(), bone = k.bone;
  const mesh = (parts, mat = skin) => { const m = new X3.Mesh(bake(parts), mat); m.castShadow = mat === skin; m.receiveShadow = mat === skin; m.frustumCulled = false; return m; };
  const root = new X3.Group(), yaw = new X3.Group(), squash = new X3.Group(), legs = new X3.Group(), torso = new X3.Group(), tail = new X3.Group(); root.matrixAutoUpdate = false; root.add(yaw, tail); yaw.add(squash); squash.add(legs, torso);

  const body = [[tube([[-27,1,0],[-20,2,0],[-9,2,0],[4,1,0],[14,2,0],[21,6,0]], [[4,4],[8,8],[7.5,8],[11.5,11.5],[11,10],[6,6]], 8), scale], [tube([[-14,-4,0],[-3,-7,0],[6,-9,0],[15,-6,0]], [[3,4],[3,5],[3.6,6],[3,5]], 6), dark]];
  for (let i = 0; i < 6; i++) { const x = 15 - i * 7.5, h = 13 - Math.abs(i - 1.3) * 1.9; body.push([spike([x, 8, 0], [x - 9, 9 + h, 0], 3.2), bone]); }
  for (const m of [1, -1]) { for (const [x, y] of [[9, 6], [0, 6.5], [-9, 6]]) body.push([tube([[x + 7, y, m * 6], [x, y + 3, m * 8.5], [x - 8, y + 1, m * 8]], [.6, [3, 2.4], .4], 5), lit]); body.push([spike([10, 6, m * 9], [2, 15, m * 19], 3), bone]); }
  torso.add(mesh(body)); const ribs = []; for (const m of [1, -1]) for (let i = 0; i < 4; i++) ribs.push([tube([[12 - i * 7, 5, m * 10.6], [9 - i * 7, -1, m * (11.4 - i * .8)], [12 - i * 7, -6, m * 7.5]], [.2, 1.1, .2], 4), k.hot]); torso.add(mesh(ribs, hot));

  const neck = [0, 1, 2, 3].map(i => { const m = mesh([[tube([[-6, 0, 0], [0, 0, 0], [6, 0, 0]], [8.4 - i * .9, 9 - i, 7.6 - i], 7), i % 2 ? scale : dark], [spike([-1, 6, 0], [-10, 17 - i, 0], 2.8), bone]]); torso.add(m); return m; });
  const throat = [0, 1, 2].map(() => { const m = mesh([[tube([[-4, 0, 0], [4, 0, 0]], [1.1, 1.1], 4), k.hot]], hot); torso.add(m); return m; });

  const head = new X3.Group(), jaw = new X3.Group(), hide = id === 'grave' ? k.bone : scale; torso.add(head); head.scale.setScalar(1.18);
  const skull = [[tube([[-10,1,0],[-4,2.5,0],[4,2.6,0],[10,1.4,0],[20,.2,0],[27,-1,0]], [[4,4.5],[6.6,7.4],[6.4,6.6],[4.2,4.4],[3.4,3.6],[1.8,2.2]], 8), hide]];
  for (const m of [1, -1]) { skull.push([tube([[11,5,m*3],[2,8.4,m*5.2],[-7,7.4,m*5.8]], [.4,[1.5,1.8],.4], 4), id === 'grave' ? bone : lit]); for (const h of HORNS[id]) { const f = p => p && [p[0], p[1], p[2] * m]; skull.push([spike(f(h[0]), f(h[1]), h[2], f(h[3])), bone]); } for (const x of [12, 16.5, 21, 25]) skull.push([spike([x, -1, m * 2.8], [x + 1, -6.4, m * 2.9], 1), '#f4efe2']); }
  head.add(mesh(skull)); const jawParts = [[tube([[-2,0,0],[6,-2,0],[15,-1.6,0],[24,0,0]], [[2.4,5],[2.6,4.6],[2,3.6],[1,1.6]], 6), hide], [spike([5, -3, 0], [-3, -11, 0], 1.9), bone]]; for (const m of [1, -1]) for (const x of [10, 15, 20]) jawParts.push([spike([x, 0, m * 2.4], [x + .6, 5, m * 2.5], .9), '#f4efe2']);
  jaw.add(mesh(jawParts)); jaw.position.set(-3, -3, 0); head.add(jaw);
  const eyes = [], pupils = []; for (const m of [1, -1]) { eyes.push([tube([[10, 2.6, m * 4.4], [5.5, 4.4, m * 6.4], [1, 5, m * 6.6]], [.3, [1.7, 1], .3], 4), k.hot]); pupils.push([tube([[8.4, 3.3, m * 5.7], [5.4, 4.2, m * 7.2], [3.6, 4.5, m * 7]], [.2, [.8, .6], .2], 4), k.core]); } head.add(mesh(eyes, hot), mesh(pupils, core));
  const maw = halo(k.hot, 60, 0), stare = halo(k.hot, 26, .55); maw.position.set(22, -2, 0); stare.position.set(6, 4, 9); head.add(maw, stare); for (const s of [maw, stare]) s.material.clippingPlanes = clippingPlanes;

  const links = Array.from({ length: 9 }, (_, i) => { const r = 9 * (1 - i / 10) + 1.6, m = i === 8 ? mesh([[tube([[5,0,0],[-4,0,0],[-27,0,0]], [[1.6,1.6],[10,2.4],[.2,.2]], 4), k.hot]], hot)
    : mesh([[tube([[8, 0, 0], [0, 0, 0], [-5, 0, 0]], [r * .8, r, r * .8], 7), i % 2 ? scale : dark], ...(i % 2 ? [] : [[spike([2, r * .7, 0], [-9, r + 9, 0], 2.4), bone]])]); tail.add(m); return m; });

  const bones = [[], []], rod = (a, b, col) => [tube([[0, 0, 0], [.5, 0, 0], [1, 0, 0]], [a, (a + b) / 2, b], 5), col], claws = [], sheets = [];
  for (const s of [0, 1]) {
    for (const [a, b] of [[4.6, 3], [2, .8], [2, .8], [2, .8]]) { const m = mesh([rod(a, b, a > 3 ? lit : scale)]); torso.add(m); bones[s].push(m); }
    const c = mesh([[spike([0, 0, 0], [13, 9, 0], 2.4, [8, 3, 0]), bone]]); torso.add(c); claws.push(c);
    const g = new X3.BufferGeometry(); g.setAttribute('position', new X3.BufferAttribute(new Float32Array(63), 3)); g.setAttribute('normal', new X3.BufferAttribute(new Float32Array(63), 3)); const m = new X3.Mesh(g, web); m.castShadow = true; m.frustumCulled = false; torso.add(m); sheets.push(m);
  }
  const limbs = []; for (const front of [false, true]) for (const m of [1, -1]) { const foot = mesh([[tube([[-4, 1.5, 0], [2, 1, 0], [6, .4, 0]], [[2, 2.6], [2, 3.4], [1, 2.6]], 5), scale], ...[-2.6, 0, 2.6].map(z => [spike([4, 1, z], [12, -1.6, z * 1.5], 1.4), bone])]), a = mesh([rod(front ? 5 : 6.6, 3.4, scale)]), b = mesh([rod(3.4, 2, lit)]); legs.add(a, b, foot); limbs.push({ front, m, a, b, foot }); }

  const X = V(1, 0, 0), d = V(0, 0), set = (m, a, b, w = 1) => { d.copy(b).sub(a); const l = d.length() || 1; m.position.copy(a); m.quaternion.setFromUnitVectors(X, d.divideScalar(l)); m.scale.set(l, w, w); };
  const along = (m, p, q) => { d.copy(q).sub(p); m.position.copy(p).add(q).multiplyScalar(.5); m.rotation.set(0, 0, Math.atan2(d.y, d.x)); return d.length(); };
  return { root, clip, skin,
    /* s is the same pose the 2D drawing uses */
    pose(s) {
      const th = Math.acos(clamp(s.turn, -1, 1) * .93), sin = Math.sin(th), hurt = s.flash > .4 ? .9 : 0, pulse = .55 + .45 * Math.sin(s.t * 5);
      skin.emissiveIntensity = hurt; web.emissiveIntensity = hurt || .08 + .5 * s.power * pulse; hot.color.set(k.hot).multiplyScalar(.75 + s.power * pulse * .9);
      yaw.rotation.y = -th; squash.position.y = -17; squash.scale.set(1 + s.squash * .16, 1 - s.squash * .22, 1 + s.squash * .16); legs.position.y = torso.position.y = 17;
      legs.rotation.z = -s.lean * s.air; torso.rotation.z = -s.lean; const pull = s.kick * 8; torso.position.x = -Math.cos(s.head) * pull; torso.position.y = 17 - s.stride * Math.sin(s.run * 2) * 1.6 + s.charge * 2 + Math.sin(s.head) * s.kick * 5;
      /* neck and head */
      const h = clamp(s.head - s.lean, -1.35, 1.35), back = s.charge * 8 - s.kick * 5, hx = 27 + Math.cos(h) * (5 - back), hy = 18 - Math.sin(h) * (13 - back), at = t => V(mix(mix(14, 25, t), mix(25, hx - 4, t), t), mix(mix(5, 6 + (hy - 5) * .35, t), mix(6 + (hy - 5) * .35, hy, t), t), 0);
      neck.forEach((m, i) => { const l = along(m, at(i / 4), at((i + 1) / 4)); m.scale.x = Math.max(.6, l / 8.5); }); throat.forEach((m, i) => { along(m, at((i + .5) / 4), at((i + 1.5) / 4)); m.translateY(-7.6 + i * .8); });
      head.position.set(hx, hy, 0); head.rotation.z = -h; jaw.rotation.z = -s.jaw * .66; maw.material.opacity = s.jaw * .9; maw.scale.setScalar(26 + 60 * s.jaw); stare.material.opacity = .4 + .35 * s.power * pulse;
      /* wings */
      const w = s.wing, from = w < .5 ? WING.up : WING.mid, to = w < .5 ? WING.mid : WING.down, q = w < .5 ? w * 2 : w * 2 - 1;
      for (const j of [0, 1]) {
        const m = j ? -1 : 1, p = from.map((a, i) => { const b = to[i], f = WING.fold[i], r = n => mix(mix(a[n], b[n], q), f[n], s.fold); return V(r(0), r(1), r(2) * m); }), base = V(8, 8, 7 * m), [wr, a, b, c, e] = p, sag = (u, v, n) => u.clone().add(v).multiplyScalar(.5).lerp(wr, n);
        set(bones[j][0], base, wr); set(bones[j][1], wr, a); set(bones[j][2], wr, b); set(bones[j][3], wr, c); claws[j].position.copy(wr);
        const rim = [base, wr, a, sag(a, b, .3), b, sag(b, c, .3), c, sag(c, e, .2), e], arr = sheets[j].geometry.attributes.position; let n = 0;
        for (const [u, v] of [[2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 0]]) for (const r of [wr, rim[u], rim[v]]) arr.setXYZ(n++, r.x, r.y, r.z);
        arr.needsUpdate = true; sheets[j].geometry.computeVertexNormals();
      }
      /* legs */
      for (const g of limbs) {
        const f = g.front, ph = s.run + (f ? 0 : Math.PI) + (g.m < 0 ? 1.4 : 0), ax = f ? 11 : -13, z = g.m * (f ? 9 : 8), fx = mix(mix(ax + (f ? 3 : -1), ax + Math.cos(ph) * 13, s.stride), ax + (f ? 5 : -11), s.air), fy = -mix(16 - Math.max(0, -Math.sin(ph)) * 9 * s.stride, f ? 11 : 13, s.air);
        const hip = V(ax, 0, z), foot = V(fx, fy, z * 1.35), knee = V((ax + fx) / 2 + (f ? -5 : 7) * (1 + s.air * .4), fy / 2 + 1, z * 1.35); set(g.a, hip, knee); set(g.b, knee, foot); g.foot.position.copy(foot); g.foot.rotation.z = -s.air * .7;
      }
      /* the tail follows its own physics in the plane, and trails away from the camera */
      const ch = s.chain; links.forEach((m, i) => { const p = ch[i], o = ch[i + 1] || p; m.visible = !!p; if (!p) return; const z = -sin * (23 + i * 6.2); m.position.set(p[0] - s.x, s.y - p[1], z); const up = p[0] >= o[0] ? 1 : -1; m.rotation.set(0, up > 0 ? .3 : Math.PI - .3, up * Math.atan2(o[1] - p[1], Math.abs(p[0] - o[0]) + .01), 'YXZ'); });
    } };
}

/* ---- materials for the cavern ---- */
function rock(renderer) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const k = c.getContext('2d'); k.fillStyle = '#b8b8b8'; k.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = 130 + noise(i, 1) * 110 | 0; k.fillStyle = `rgba(${v},${v},${v},.35)`; const r = 1 + noise(i, 2) * 6; k.fillRect(noise(i, 3) * 256, noise(i, 4) * 256, r * 2, r); }
  k.strokeStyle = '#4a4a4a'; for (let i = 0; i < 11; i++) { let x = noise(i, 5) * 256, y = noise(i, 6) * 256; k.lineWidth = .6 + noise(i, 7) * 1.6; k.beginPath(); k.moveTo(x, y); for (let j = 0; j < 7; j++) k.lineTo(x += (noise(i, j + 8) - .5) * 46, y += noise(i, j + 18) * 24); k.stroke(); }
  const t = new X3.CanvasTexture(c); t.wrapS = t.wrapT = X3.RepeatWrapping; t.colorSpace = X3.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}
function mapped(g, s = 1 / 130) {                                 // lay the texture flat on whichever way each face points
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), [u, v] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ay >= ax ? [p.getX(i), p.getZ(i)] : [p.getZ(i), p.getY(i)]; uv[i * 2] = u * s; uv[i * 2 + 1] = v * s; }
  g.setAttribute('uv', new X3.BufferAttribute(uv, 2)); return g;
}
const NOISE = `float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}`;
/* dim: 1 for lava you can touch, lower for the lake far behind, which must never compete with the fighters */
const lavaMat = (alpha = 1, dim = 1) => new X3.ShaderMaterial({ transparent: alpha < 1, depthWrite: alpha === 1, uniforms: { t: { value: 0 }, a: { value: alpha }, dim: { value: dim } },
  vertexShader: `uniform float t;varying vec3 w;varying float up;void main(){vec4 p=modelMatrix*vec4(position,1.);up=normal.y;if(uv.y>.5||normal.y>.5)p.y+=sin(p.x*.045+t*2.2)*3.+sin(p.x*.08+p.z*.05-t*2.6)*2.;w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
  fragmentShader: `uniform float t,a,dim;varying vec3 w;varying float up;${NOISE}
void main(){vec2 p=up>.5?w.xz*vec2(.022,.03):w.xy*vec2(.022,.03);float f=fbm(p+vec2(t*.12,-t*.07)+fbm(p*1.7-t*.1)*1.4),c=smoothstep(.36,.66,f);vec3 k=mix(vec3(.16,.025,.01),vec3(.95,.2,.03),smoothstep(.25,.5,f));k=mix(k,vec3(1.,.66,.18),c*c);if(dim<1.){float crack=1.-smoothstep(.0,.07,abs(f-.5));k=mix(vec3(.035,.012,.012),vec3(.62,.13,.03),crack*.75)*mix(1.,.35,smoothstep(500.,1900.,-w.z));k+=vec3(.05,.013,.006);}gl_FragColor=vec4(k,a);}` });
/* the face of a portal: a whirlpool with last frame's view of the other side showing through the middle */
const doorMat = (k, snap) => new X3.ShaderMaterial({ side: X3.DoubleSide, transparent: true, uniforms: { t: { value: 0 }, on: { value: 0 }, hot: { value: new X3.Color(k.hot) }, core: { value: new X3.Color(k.core) }, snap: { value: snap }, at: { value: new X3.Vector2() }, span: { value: new X3.Vector2(.1, .16) } },
  vertexShader: `varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform float t,on;uniform vec3 hot,core;uniform sampler2D snap;uniform vec2 at,span;varying vec2 u;${NOISE}
void main(){float r=length(u);if(r>1.)discard;float a=atan(u.y,u.x);float s=.5+.5*sin(a*4.+r*9.-t*7.+n(u*4.+t)*2.);vec3 far=texture2D(snap,at+u*span*(1.-.25*r)).rgb;vec3 k=mix(vec3(.01),far*1.25,on);float rim=smoothstep(.5,1.,r);k=mix(k,hot*(.35+s),rim*.95+(1.-on)*.35*s);k+=core*pow(rim,5.)*(.6+.6*s);gl_FragColor=vec4(k,1.);}` });

const free = o => o.traverse(m => { if (!m.isSprite) m.geometry?.dispose(); if (m.material && !m.material.userData.keep) m.material.dispose(); m.isInstancedMesh && m.dispose(); });

/* ---- the view ---- */
function create(canvas, small) {
  const renderer = new X3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = X3.PCFShadowMap; renderer.toneMapping = X3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
  const scene = new X3.Scene(); scene.background = new X3.Color('#120d10'); scene.fog = new X3.Fog('#1c0f0e', 900, 2300); const cam = new X3.PerspectiveCamera();
  scene.add(new X3.HemisphereLight('#8f9bb8', '#8a3016', 1.5));
  const sun = new X3.DirectionalLight('#ffe6cf', 3.1); sun.position.set(-260, 620, 520); sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -640, right: 640, top: 480, bottom: -480, near: 100, far: 1500 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.2; scene.add(sun);
  const rim = new X3.DirectionalLight('#ff6a36', 1.1); rim.position.set(300, -60, -420); scene.add(rim); const fill = new X3.DirectionalLight('#b9c8ee', 1.1); fill.position.set(200, 120, 700); scene.add(fill);
  const lamps = Array.from({ length: small ? 2 : 5 }, () => { const l = new X3.PointLight('#fff', 0, 330, 1.4); scene.add(l); return l; });
  const tex = rock(renderer), stone = new X3.MeshStandardMaterial({ map: tex, vertexColors: true, flatShading: true, roughness: .93, metalness: .05 }), iron = new X3.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .5, metalness: .6 }), far = new X3.MeshStandardMaterial({ map: tex, vertexColors: true, flatShading: true, roughness: 1 });
  stone.userData.keep = iron.userData.keep = far.userData.keep = true;
  const hotLava = lavaMat(), lakeLava = lavaMat(1, .5), rising = lavaMat(.66); let arena = null, reeds = [], glows = [], tide = null, beasts = [], ghosts = [], cast = '', doors = [], bits = [], camX = 0, camY = 215, size = [1, 1], snap = null, snapSize = [1, 1], lastT = 0;

  for (const m of [hotLava, lakeLava, rising]) m.userData.keep = true;
  /* the hall behind the arena never changes */
  const hall = []; for (let d = 0; d < 4; d++) for (let i = -5; i <= 5; i++) {
    const x = i * (230 + d * 70) + (noise(i, d) - .5) * 80, z = -330 - d * 330, r = 30 + d * 9, top = 190 + noise(i, d + 9) * 330 + d * 60, tint = shade('#4c464c', 1 - d * .14); if (noise(i, d + 40) < .14) continue;
    hall.push([tube([[x, -620, z], [x, -330, z], [x, top - 40, z], [x + 6, top, z]], [r * 1.5, r, r * .92, r * .5], 8), tint], [box(x, -300, z, r * 3, 26, r * 3), tint]);
    if (top > 330) hall.push([box(x, top - 60, z, r * 2.9, 30, r * 2.9), tint]);
    if (noise(i, d + 23) > .42) { const s = 115 + d * 35, pts = [], end = noise(i, d + 31) > .5 ? 10 : 6; for (let q = 0; q <= end; q++) pts.push([x + s - Math.cos(q / 10 * Math.PI) * s, top - 70 + Math.sin(q / 10 * Math.PI) * s, z]); hall.push([tube(pts, pts.map(() => 17 + d * 4), 6), tint]); }
  }
  for (let i = 0; i < 34; i++) { const x = (noise(i, 60) - .5) * 2200, z = -180 - noise(i, 61) * 900, l = 60 + noise(i, 62) * 210; hall.push([spike([x, 470, z], [x + 6, 470 - l, z], 16 + noise(i, 63) * 24), '#55494d']); }
  { const m = new X3.Mesh(mapped(bake(hall)), far); m.receiveShadow = true; scene.add(m); }
  { const lake = new X3.Mesh(new X3.PlaneGeometry(5200, 2400, 90, 40).rotateX(-Math.PI / 2).translate(0, -395, -1340), lakeLava); scene.add(lake); for (let i = -2; i <= 2; i++) { const g = halo('#ff4a1c', 1100, .13); g.position.set(i * 520, -300, -760 - Math.abs(i) * 90); scene.add(g); } }
  const EMB = small ? 60 : 150, embers = new X3.InstancedMesh(new X3.OctahedronGeometry(2.2), new X3.MeshBasicMaterial({ color: '#ff9a3c', fog: false }), EMB), M = new X3.Matrix4(); embers.frustumCulled = false; scene.add(embers);

  function build(g) {                                             // the arena itself, once per match
    if (arena) { scene.remove(arena); free(arena); } arena = new X3.Group(); scene.add(arena); const parts = [], metal = []; reeds = []; glows = [];
    const open = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !g.solid(x, y);
    for (let y = -1; y <= ROWS; y++) for (let x = -2; x <= COLS + 1; x++) {
      const out = x < 0 || y < 0 || x >= COLS || y >= ROWS, t = out ? '#' : g.tile(x, y), cx = wx(x * T + T / 2), cy = wy(y * T + T / 2);
      if (t === '#') {
        const up = open(x, y - 1), n = noise(x, y), edge = up || open(x, y + 1) || open(x - 1, y) || open(x + 1, y), tone = c => shade(c, edge ? .92 + n * .3 : .42 + n * .16);
        parts.push([box(cx, cy, (FRONT + BACK) / 2 - 5, T, T, FRONT - BACK - 10), tone('#767b88')]);                         // solid core, then bricks standing proud of it
        const cut = y % 2 ? [[-T / 4, T / 2], [T / 4, T / 2]] : [[-T / 2 + 5, 10], [0, T / 2], [T / 2 - 5, 10]];
        for (const [ox, w] of cut) for (const oy of [-T / 4, T / 4]) { const q = noise(x * 3 + ox, y * 5 + oy), d = 5 + q * 7; parts.push([box(cx + ox, cy + oy, FRONT - 10 + d / 2, w - 1.6, T / 2 - 1.6, d), tone(['#7a8090', '#6a6f7d', '#868c9b'][q * 3 | 0])]); }
        if (up) for (let i = 0; i < 4; i++) { const q = noise(x * 7 + i, y + 3), dz = (FRONT - BACK + 6) / 4; parts.push([box(cx, cy + T / 2 - 3.5, BACK + dz * (i + .5), T - .8, 7 , dz - 1.2), shade('#a9aebb', .85 + q * .3)]); }
        if (up && n > .72) { const s = n * 9; parts.push([new X3.IcosahedronGeometry(s, 0).translate(cx + (n - .85) * 60, cy + T / 2 + s * .3, BACK + 22), '#8a8f9c']); }
      } else if (t === '=') {
        for (let i = 0; i < 4; i++) metal.push([box(cx - T / 2 + 5 + i * 10, wy(y * T) - 3, -22, 6, 6, 128), i % 2 ? '#8b909c' : '#a4a9b5']);
        for (const z of [38, -22, -82]) metal.push([box(cx, wy(y * T) - 7, z, T, 7, 7), '#5d626e']); if (noise(x, y) > .3) for (const z of [40]) metal.push([spike([cx, wy(y * T) - 9, z], [cx + 2, wy(y * T) - 24, z], 3.5), '#6b707c']);
        for (const m of [-1, 1]) if (g.tile(x + m, y) !== '=' && !g.solid(x + m, y)) for (const z of [34, -78]) for (let i = 0; i < 8; i++) metal.push([new X3.TorusGeometry(4.6, 1.3, 4, 7).scale(.62, 1.25, 1).rotateY(i % 2 ? Math.PI / 2 : 0).translate(cx + m * 15, wy(y * T) + 6 + i * 9.4, z), '#8b909c']);
      } else if (t === '^' && g.tile(x - 1, y) !== '^') {
        let n = 1; while (g.tile(x + n, y) === '^') n++; const w = n * T, m = new X3.Mesh(new X3.BoxGeometry(w, T - 9, FRONT - BACK - 4, n * 5, 1, 12).translate(wx(x * T + w / 2), cy - 4.5, (FRONT + BACK) / 2), hotLava), s = halo('#ff5a1c', w * 1.5, .5); arena.add(m); s.position.set(wx(x * T + w / 2), cy + 14, 20); arena.add(s); glows.push([wx(x * T + w / 2), cy + 40, 10]);
      } else if (t === '~') {
        const b = []; for (let i = 0; i < 26; i++) { const q = noise(x * 9 + i, y), bx = (noise(i, x) - .5) * T, z = mix(-70, 40, noise(x + i, y + 5)), h = 24 + q * 26, l = (q - .5) * 16; b.push([tube([[bx, -2, z], [bx + l * .4, h * .55, z], [bx + l, h, z + 3]], [[1, 2.6], [.9, 2.2], .15], 3, false), ['#8a8247', '#6d6638', '#a3995a'][i % 3]]); }
        const m = new X3.Mesh(bake(b), new X3.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: X3.DoubleSide })); m.position.set(cx, cy - T / 2, 0); m.castShadow = true; arena.add(m); reeds.push([m, x, y]);
      }
    }
    for (const [p, mat] of [[parts, stone], [metal, iron]]) if (p.length) { const m = new X3.Mesh(mapped(bake(p)), mat); m.castShadow = m.receiveShadow = true; arena.add(m); }
    tide = new X3.Mesh(new X3.BoxGeometry(W + 500, H, 520, 70, 1, 20), rising); tide.visible = false; tide.renderOrder = 5; arena.add(tide);
  }
  function door(id) {                                             // a ring of fire lying on the stone, facing +x
    const k = SKIN[id], g = new X3.Group(), hot = new X3.MeshBasicMaterial({ color: k.hot, toneMapped: false }), core = new X3.MeshBasicMaterial({ color: k.core, toneMapped: false }), bone = new X3.MeshStandardMaterial({ color: k.bone, flatShading: true, roughness: .6 });
    const face = new X3.Mesh(new X3.CircleGeometry(1, 40).rotateY(Math.PI / 2), doorMat(k, snap)); face.scale.set(1, HALF - 5, 34); face.position.x = 1.5;
    const ringG = new X3.Mesh(new X3.TorusGeometry(1, .07, 6, 40).rotateY(Math.PI / 2), core); ringG.scale.set(40, HALF - 4, 35);
    const fire = new X3.InstancedMesh(tube([[0, 0, 0], [.5, 0, 0], [1, 0, 0]], [3.4, 2.6, .1], 4), hot, 30); fire.frustumCulled = false;
    const claw = []; for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * TAU, c = Math.cos(a), s = Math.sin(a); claw.push([spike([-6, s * 41, c * 39], [19, s * 34, c * 32], 4.4, [11, s * 44, c * 42]), k.bone]); } const cl = new X3.Mesh(bake(claw), bone); cl.castShadow = true;
    const h = halo(k.hot, 210, .55); h.position.x = 14; g.add(face, ringG, fire, cl, h); scene.add(g); return { g, id, face, fire, h, ring: ringG };
  }
  const q4 = new X3.Quaternion(), one = V(1, 1, 1), X = V(1, 0, 0), dir = V(0, 0), pos = V(0, 0);
  function missile(kind, id) {
    const k = SKIN[id], hot = new X3.MeshBasicMaterial({ color: k.hot, toneMapped: false }), core = new X3.MeshBasicMaterial({ color: k.core, toneMapped: false }), std = c => new X3.MeshStandardMaterial({ color: c, flatShading: true, roughness: .5, emissive: k.hot, emissiveIntensity: .35 }), g = new X3.Group(), add = (geo, mat) => { const m = new X3.Mesh(geo, mat); g.add(m); return m; };
    if (kind === 'flame') { add(tube([[-30, 0, 0], [-6, 0, 0], [6, 0, 0], [14, 0, 0]], [.2, 9, 8, .3], 6), hot); add(new X3.IcosahedronGeometry(5.5, 0), core); }
    else if (kind === 'lance') { add(tube([[-38, 0, 0], [-6, 0, 0], [8, 0, 0], [34, 0, 0]], [.3, 5, 7, .2], 5), std(k.core)); for (let i = 0; i < 3; i++) add(spike([-6, 0, 0], [-24, Math.sin(i * 2.1) * 15, Math.cos(i * 2.1) * 15], 3), std(k.hot)); }
    else if (kind === 'bolt') add(tube([[-24, 4, 0], [-9, -5, 3], [2, 5, -3], [20, 0, 0]], [.4, 3, 3.4, .3], 4), core);
    else if (kind === 'scythe') for (const s of [1, -1]) { add(tube([[0, 0, 0], [16 * s, 14 * s, 0], [28 * s, 8 * s, 0], [30 * s, -10 * s, 0]], [2.5, [5, 2], [4, 1.6], .2], 4), std(k.bone)); }
    else { add(new X3.IcosahedronGeometry(21, 0), new X3.MeshStandardMaterial({ color: '#2a1512', flatShading: true, emissive: k.hot, emissiveIntensity: .25 })); add(new X3.IcosahedronGeometry(19, 0).rotateX(1).scale(1.08, 1.08, 1.08), hot); add(tube([[-70, 0, 0], [-10, 0, 0]], [.3, 17], 7), hot); }
    g.add(halo(k.hot, kind === 'meteor' ? 190 : 84, .75)); g.userData = { kind, id }; scene.add(g); return g;
  }
  function toMatrix(m) { return M.set(m[0], -m[2], 0, m[0] * W / 2 + m[2] * H / 2 + m[4] - W / 2, -m[1], m[3], 0, H / 2 - m[1] * W / 2 - m[3] * H / 2 - m[5], 0, 0, 1, 0, 0, 0, 0, 1); }
  const place = new X3.Matrix4();
  const cutAt = (b, p) => b.clip.setComponents(p.nx, -p.ny, 0, -(p.nx * (wx(p.x)) - p.ny * wy(p.y))), whole = b => b.clip.setComponents(0, 1, 0, 1e5);

  let slow = 0, level = 0; const base = Math.min(small ? 1.5 : 2, devicePixelRatio || 1), LEVELS = [1, .8, .62, .5];
  function apply() { renderer.setPixelRatio(base * LEVELS[level]); renderer.setSize(size[0], size[1], false); const s = renderer.getDrawingBufferSize(new X3.Vector2()); snap?.dispose(); snap = new X3.FramebufferTexture(s.x, s.y); snapSize = [s.x, s.y]; for (const d of doors) d.face.material.uniforms.snap.value = snap; }
  return {
    lock: false, build, info: renderer.info, get level() { return level; },
    size(w, h) { size = [w, h]; apply(); },
    /* o: game, views, t, me, dt, real, shake, links, seen(f), poseOf(f), stir(x,y), calm */
    draw(o) {
      const { game: g, t, links } = o, dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t; hotLava.uniforms.t.value = lakeLava.uniforms.t.value = rising.uniforms.t.value = t;
      if (!this.lock && document.visibilityState === 'visible') { slow = o.real > .026 ? slow + 1 : Math.max(0, slow - .5); if (slow > 70) { slow = 0; if (level < LEVELS.length - 1) { level++; apply(); if (level === 2) sun.castShadow = false; } } }   // keep it smooth on slower machines
      const f0 = o.playing ? g.fighters[o.me] : null, tx = f0 && !f0.dead ? wx(f0.x) * .34 : Math.sin(t * .22) * 190, ty = f0 && !f0.dead ? 205 + wy(f0.y) * .22 : 215; const e = o.calm ? 0 : Math.min(1, dt * 2.4); camX += (tx - camX) * e; camY += (ty - camY) * e;
      const sx = o.shake > .3 ? o.shift[0] : 0, sy = o.shake > .3 ? o.shift[1] : 0, n = 60 / DIST; cam.position.set(camX, camY, DIST); cam.projectionMatrix.makePerspective((-W / 2 - camX - sx) * n, (W / 2 - camX - sx) * n, (H / 2 - camY + sy) * n, (-H / 2 - camY + sy) * n, 60, 5000); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

      const key = g.fighters.map(f => f.kit.id).join(); if (key !== cast) { for (const b of [...beasts, ...ghosts]) { scene.remove(b.root); free(b.root); } beasts = g.fighters.map(f => dragon(f.kit.id)); ghosts = g.fighters.map(f => dragon(f.kit.id)); for (const b of [...beasts, ...ghosts]) scene.add(b.root); cast = key; }
      g.fighters.forEach((f, i) => {
        const b = beasts[i], h = ghosts[i], v = o.views[i]; b.root.visible = h.root.visible = false; if (f.dead || !o.seen(f) || (f.safe > 0 && f.strike <= 0 && g.time > 1.2 && Math.sin(t * 40) > .3)) return;
        const pose = o.poseOf(f), link = links.find(([p]) => { const a = g.local(p, f.x, f.y); return a.d > -9 && a.d < (v.warpT > 0 ? 95 : 60) && Math.abs(a.o) < HALF - 14; }); place.makeTranslation(wx(f.x), wy(f.y), 0); b.root.visible = true; b.root.matrix.copy(place); b.pose(pose); whole(b);
        if (link) { const [p, q] = link; cutAt(b, p); h.root.visible = true; h.pose(pose); h.root.matrix.copy(toMatrix(SJ.portalMatrix(p, q))).multiply(place); cutAt(h, q); }
      });

      const want = []; for (const f of g.fighters) for (const p of f.portals) if (p) want.push([p, f]); doors = doors.filter(d => want.some(([p, f]) => d.p === p && d.id === f.kit.id) || (scene.remove(d.g), free(d.g), false));
      const lights = glows.map(([x, y, z]) => [x, y, z, '#ff5a1c', 2.4]);
      for (const [p, f] of want) {
        let d = doors.find(a => a.p === p && a.id === f.kit.id); if (!d) { d = door(f.kit.id); d.p = p; doors.push(d); d.g.position.set(wx(p.x), wy(p.y), 0); d.g.rotation.z = Math.atan2(-p.ny, p.nx); }
        const age = t - (p.seen ??= t), k = clamp(age / .45, 0, 1), s = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2), boom = Math.max(0, .6 - age), twin = f.portals.find(a => a && a !== p), u = d.face.material.uniforms; d.g.scale.set(1, Math.max(.01, s), Math.max(.01, s)); u.t.value = t; u.on.value = twin ? 1 : 0;
        if (twin) u.at.value.set((twin.x + twin.nx * 70) / W, 1 - (twin.y + twin.ny * 70) / H);
        for (let i = 0; i < 30; i++) { const a = i / 30 * TAU + t * .8, l = 9 + 15 * noise(i, Math.floor(t * 13)) + boom * 90; pos.set(0, Math.sin(a) * 36, Math.cos(a) * 35); dir.set(1, Math.sin(a) * .55, Math.cos(a) * .55).normalize(); q4.setFromUnitVectors(X, dir); d.fire.setMatrixAt(i, M.compose(pos, q4, V(l, 1, 1))); } d.fire.instanceMatrix.needsUpdate = true; d.h.material.opacity = .42 + .1 * Math.sin(t * 6) + boom;
        lights.push([wx(p.x + p.nx * 40), wy(p.y + p.ny * 40), 40, SKIN[f.kit.id].hot, 2 + boom * 9]);
      }
      for (const f of g.fighters) if (f.cast && !f.dead) lights.unshift([wx(f.x), wy(f.y) + 20, 70, SKIN[f.kit.id].hot, 4]);
      for (const s of g.shots) if (s.kind === 'meteor') lights.unshift([wx(s.x), wy(s.y), 50, SKIN[g.fighters[s.owner].kit.id].hot, 8]);
      lamps.forEach((l, i) => { const a = lights[i]; l.intensity = a ? a[4] * 900 : 0; if (a) { l.position.set(a[0], a[1], a[2]); l.color.set(a[3]); } });

      const used = new Set(); for (const s of g.shots) { const id = g.fighters[s.owner].kit.id; let m = bits.find(b => !used.has(b) && b.userData.kind === s.kind && b.userData.id === id) || (bits.push(missile(s.kind, id)), bits[bits.length - 1]); used.add(m); m.visible = true; m.position.set(wx(s.x), wy(s.y), 0); const a = Math.atan2(-s.vy, s.vx); m.rotation.set(0, 0, a); if (s.kind === 'scythe') m.rotation.set(.5, 0, a - t * 22); else m.rotateX(t * 9); m.scale.setScalar(s.kind === 'flame' ? s.size / 9 * (1.7 - .8 * s.life / s.max) : s.kind === 'lance' ? .75 + s.size / 40 : 1); }
      for (const b of bits) if (!used.has(b)) b.visible = false;
      for (const [m, x, y] of reeds) m.rotation.z = Math.sin(t * 1.6 + x) * .05 + (o.stir(x, y) ? Math.sin(t * 13) * .16 : 0);
      tide.visible = g.inset > 0; if (tide.visible) tide.position.set(0, -H / 2 + g.inset - H / 2, -200);
      for (let i = 0; i < EMB; i++) { const l = (t * (.05 + noise(i, 1) * .07) + noise(i, 2)) % 1; M.makeScale(1 - l, 1 - l, 1 - l).setPosition((noise(i, 3) - .5) * 1700 + Math.sin(t + i) * 24, -360 + l * 800, mix(-900, 160, noise(i, 4))); embers.setMatrixAt(i, M); } embers.instanceMatrix.needsUpdate = true;
      renderer.render(scene, cam); if (links.length) renderer.copyFramebufferToTexture(snap);
    },
  };
}
/* The four dragons on the menu share one small stage. */
function stage() {
  const c = document.createElement('canvas'), r = new X3.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true }), s = new X3.Scene(), cam = new X3.PerspectiveCamera(27, 1.25, 10, 900); r.setSize(500, 400, false); r.toneMapping = X3.ACESFilmicToneMapping; r.toneMappingExposure = 1.35;
  s.add(new X3.HemisphereLight('#a9b4cf', '#7a2c18', 1.7)); const a = new X3.DirectionalLight('#fff0e0', 3.4), b = new X3.DirectionalLight('#ffffff', 3); a.position.set(60, 140, 160); b.position.set(-80, 50, -140); s.add(a, b); const all = SJ.DRAGONS.map(d => { const x = dragon(d.id); s.add(x.root); return x; });
  return (ctx, i, pose, spin) => { const d = all[i]; all.forEach(x => { x.root.visible = x === d; }); d.pose(pose); d.root.matrix.makeRotationY(spin); b.color.set(SKIN[SJ.DRAGONS[i].id].hot); cam.position.set(0, 40, 236); cam.lookAt(-13, 17, 0); r.render(s, cam); ctx.drawImage(c, 0, 0, 500, 400); };
}
window.View3D = { create, stage };
})();
