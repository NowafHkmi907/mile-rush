// MILE RUSH — procedural environments + the drag strip itself.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ASSET_BASE } from './data.js';

export const LANE_X = [-2.3, 2.3];     // player lane, opponent lane
const ROAD_W = 12;

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const col = h => new THREE.Color(h);

/* ---------------- textures ---------------- */
const texCache = new Map();
const texLoader = new THREE.TextureLoader();
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function noiseTex(base, speck, amount = 2200) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = rng(7);
    for (let i = 0; i < amount; i++) { g.fillStyle = speck[Math.floor(r() * speck.length)]; g.globalAlpha = 0.25 + r() * 0.35; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
    g.globalAlpha = 1;
  }, true);
}
function loadTex(file, fallback, aniso) {
  if (texCache.has(file)) return texCache.get(file);
  const t = fallback.clone ? fallback : fallback;
  // start with the procedural fallback so the scene is never blocked, swap when the real file arrives
  const holder = { tex: fallback };
  texCache.set(file, holder);
  texLoader.load(ASSET_BASE + file, tx => {
    tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = aniso;
    holder.tex = tx; (holder.onload || []).forEach(f => f(tx));
  }, undefined, () => {});
  return holder;
}
function useTex(holder, material, repeatX, repeatY) {
  const apply = tx => { tx = tx.clone ? tx : tx; material.map = tx; tx.repeat.set(repeatX, repeatY); tx.needsUpdate = true; material.needsUpdate = true; };
  // the same texture object is reused with different repeats, so clone per material
  const base = holder.tex;
  const own = base.clone(); own.needsUpdate = true; own.wrapS = own.wrapT = THREE.RepeatWrapping; own.repeat.set(repeatX, repeatY); own.anisotropy = base.anisotropy;
  material.map = own;
  (holder.onload = holder.onload || []).push(tx => {
    const o2 = tx.clone(); o2.needsUpdate = true; o2.wrapS = o2.wrapT = THREE.RepeatWrapping; o2.repeat.set(repeatX, repeatY); o2.anisotropy = tx.anisotropy;
    material.map = o2; material.needsUpdate = true;
  });
}

/* ---------------- sky ---------------- */
function makeSky(def) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: col(def.sky.top) }, mid: { value: col(def.sky.mid) }, bot: { value: col(def.sky.bot) },
      sunDir: { value: new THREE.Vector3(...def.sun.dir).normalize() }, sunCol: { value: col(def.sun.c) },
      night: { value: def.night ? 1 : 0 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top,mid,bot,sunDir,sunCol; uniform float night;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        float h = vP.y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.,1.), 0.55)) : mix(mid, bot, pow(clamp(-h*3.0,0.,1.), 0.6));
        float s = max(dot(normalize(vP), sunDir), 0.0);
        c += sunCol * (pow(s, 600.0) * 3.0 + pow(s, 22.0) * 0.35 + pow(s, 4.0) * 0.12);
        if (night > 0.5 && h > 0.02) { vec2 g = floor(vP.xz / (h + 0.4) * 90.0); float st = step(0.9965, h21(g)); c += vec3(st) * smoothstep(0.02, 0.4, h); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 20), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

/* ---------------- geometry kits ---------------- */
function colorize(geo, c, jitter = 0) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3), cc = col(c);
  for (let i = 0; i < n; i++) { const k = 1 + (Math.random() - 0.5) * jitter; a[i*3] = cc.r * k; a[i*3+1] = cc.g * k; a[i*3+2] = cc.b * k; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
function pineGeo(snowy) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 1.6, 6); trunk.translate(0, 0.8, 0); parts.push(colorize(trunk, 0x4a3524));
  const layers = [[2.5, 3.2, 1.4], [2.0, 2.8, 3.0], [1.45, 2.4, 4.6], [0.9, 2.0, 6.0]];
  layers.forEach(([r, h, y], i) => {
    const cone = new THREE.ConeGeometry(r, h, 8); cone.translate(0, y + h / 2 - 0.2, 0);
    parts.push(colorize(cone, snowy ? (i % 2 ? 0xf3f8ff : 0x2f5a46) : 0x2a5a36, 0.18));
  });
  return mergeGeometries(parts);
}
function palmGeo() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 7, 6); trunk.translate(0, 3.5, 0); trunk.rotateZ(0.12); parts.push(colorize(trunk, 0x7a5a3a));
  for (let i = 0; i < 8; i++) {
    const f = new THREE.ConeGeometry(0.45, 4.2, 4); f.scale(1, 1, 0.25); f.translate(0, 2.1, 0); f.rotateZ(Math.PI / 2 - 0.35); f.rotateY(i / 8 * Math.PI * 2);
    f.translate(0.85, 6.9, 0); parts.push(colorize(f, 0x2f7a3a, 0.25));
  }
  return mergeGeometries(parts);
}
function cactusGeo() {
  const parts = [];
  const body = new THREE.CylinderGeometry(0.32, 0.38, 3.2, 8); body.translate(0, 1.6, 0); parts.push(colorize(body, 0x3f7f4a));
  const cap = new THREE.SphereGeometry(0.32, 8, 6); cap.translate(0, 3.2, 0); parts.push(colorize(cap, 0x3f7f4a));
  [[-1, 1.5], [1, 2.1]].forEach(([s, y]) => {
    const h = new THREE.CylinderGeometry(0.2, 0.2, 0.9, 6); h.rotateZ(Math.PI / 2); h.translate(s * 0.62, y, 0); parts.push(colorize(h, 0x3f7f4a));
    const v = new THREE.CylinderGeometry(0.2, 0.2, 1.0, 6); v.translate(s * 1.05, y + 0.5, 0); parts.push(colorize(v, 0x3f7f4a));
  });
  return mergeGeometries(parts);
}
function rockGeo(c) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position, r = rng(11);
  for (let i = 0; i < p.count; i++) { const k = 0.8 + r() * 0.4; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
  g.computeVertexNormals(); return colorize(g, c, 0.15);
}
function mesaGeo() {
  const g = new THREE.CylinderGeometry(0.72, 1, 1, 10, 6, true); g.translate(0, 0.5, 0);
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3), r = rng(5);
  const bands = [0xb5532c, 0xc9703a, 0xa8482a, 0xd88a4c, 0xb85a30];
  for (let i = 0; i < n; i++) { const y = p.getY(i), b = col(bands[Math.min(bands.length - 1, Math.floor(y * bands.length))]); a[i*3] = b.r; a[i*3+1] = b.g; a[i*3+2] = b.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  const top = new THREE.CircleGeometry(0.72, 10); top.rotateX(-Math.PI / 2); top.translate(0, 1, 0); colorize(top, 0xc9873f);
  return mergeGeometries([g.toNonIndexed(), top.toNonIndexed()]);
}
function mountainGeo() {
  const g = new THREE.ConeGeometry(1, 1, 7, 4); g.translate(0, 0.5, 0);
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3), r = rng(3);
  for (let i = 0; i < n; i++) {
    const y = p.getY(i); p.setX(i, p.getX(i) * (1 + (r() - 0.5) * 0.12)); p.setZ(i, p.getZ(i) * (1 + (r() - 0.5) * 0.12));
    const k = THREE.MathUtils.smoothstep(y, 0.5, 0.7), c = col(0x5d6b7a).lerp(col(0xffffff), k);
    a[i*3] = c.r; a[i*3+1] = c.g; a[i*3+2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function windowTexture(lit = 0.5) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#0b0e18'; g.fillRect(0, 0, w, h);
    const r = rng(21);
    for (let y = 8; y < h - 8; y += 16) for (let x = 8; x < w - 8; x += 16) {
      const on = r() < lit; g.fillStyle = on ? ['#ffd88a', '#9fe4ff', '#ffb3f0', '#fff6d6'][Math.floor(r() * 4)] : '#141a2a';
      g.fillRect(x, y, 7, 8);
    }
  }, true);
}
function signTexture(text, accent = '#ffffff') {
  return canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = '#0d1a14'; g.fillRect(0, 0, w, h);
    g.strokeStyle = accent; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#ffffff'; g.font = 'bold 86px "Chakra Petch", Arial Narrow, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}
const checkerTex = () => canvasTex(128, 32, (g, w, h) => {
  const s = 16; for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f5f5f5'; g.fillRect(x * s, y * s, s, s); }
}, true);
function bannerTexture(label, color) {
  return canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#0a0e17'; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.fillRect(0, h - 14, w, 14);
    g.fillStyle = '#fff'; g.font = '900 78px "Chakra Petch", Arial Narrow, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, w / 2, h / 2 - 4);
  });
}

/* ---------------- instancing helper ---------------- */
function instanced(geo, mat, items, opt = {}) {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  items.forEach((it, i) => {
    e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
    s.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1); p.set(it.x, it.y || 0, it.z);
    m.compose(p, q, s); im.setMatrixAt(i, m);
    if (it.c !== undefined) { c.set(it.c); im.setColorAt(i, c); }
  });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.frustumCulled = false; im.castShadow = !!opt.shadow; im.receiveShadow = false;
  return im;
}

/* ======================================================================= */
export function buildWorld(def, dist, quality = 'high', aniso = 4) {
  const Q = { low: 0.45, med: 0.75, high: 1 }[quality] ?? 1;
  const group = new THREE.Group();
  const r = rng(def.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7));
  const zMin = -140, zMax = dist + 520, len = zMax - zMin, zMid = (zMax + zMin) / 2;
  const disposables = [];
  const upd = [];                                  // per-frame callbacks
  const reg = o => { disposables.push(o); return o; };

  /* sky */
  const sky = makeSky(def); group.add(sky);

  /* lights */
  const hemi = new THREE.HemisphereLight(def.night ? 0x6a6fff : col(def.sky.top), def.night ? 0x2a2050 : col(def.fog), def.night ? 1.1 : 0.75); group.add(hemi);
  const sun = new THREE.DirectionalLight(col(def.sun.c), def.sun.i);
  sun.position.set(...def.sun.dir).multiplyScalar(60); sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 160; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  group.add(sun); group.add(sun.target);

  /* ground */
  const gTex = {
    sand: () => loadTex('coast_sand_01_diff_1k.jpg', noiseTex('#c9a572', ['#d9b886', '#b58f5c', '#e3c99c']), aniso),
    snow: () => ({ tex: noiseTex('#eef4fb', ['#ffffff', '#dbe7f4', '#c5d6ea']) }),
    grass: () => ({ tex: noiseTex('#3a6232', ['#4d8040', '#2c4c28', '#5f9148', '#274425']) }),
    concrete: () => loadTex('concrete_floor_02_diff_1k.jpg', noiseTex('#3a3d45', ['#4a4e58', '#2c2f36']), aniso),
  }[def.ground]();
  const groundMat = reg(new THREE.MeshStandardMaterial({ color: def.ground === 'concrete' ? 0x8a8f9c : 0xffffff, roughness: def.ground === 'snow' ? 0.55 : 0.95, metalness: 0 }));
  useTex(gTex, groundMat, 220 / 8, len / 8);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1500, len), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, zMid); ground.receiveShadow = true; group.add(ground);

  /* road */
  const roadMat = reg(new THREE.MeshStandardMaterial({ color: def.wet ? new THREE.Color(1.5, 1.5, 1.58) : new THREE.Color(2.1, 2.1, 2.15), roughness: def.wet ? 0.4 : 0.85, metalness: def.wet ? 0.12 : 0.0 }));
  useTex(loadTex('asphalt_track_diff_2k.jpg', noiseTex('#33353a', ['#44464c', '#26272b', '#55575e'], 3500), aniso), roadMat, 1.6, len / 7);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, len), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, zMid); road.receiveShadow = true; group.add(road);
  if (def.ground !== 'concrete') {                    // darker shoulders blend the road into the ground
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W + 5, len), new THREE.MeshStandardMaterial({ color: def.ground === 'snow' ? 0xd5deea : 0x555555, roughness: 1, transparent: true, opacity: 0.55 }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, -0.005, zMid); group.add(sh);
  }
  // markings
  const white = reg(new THREE.MeshBasicMaterial({ color: 0xf2f2f2 }));
  const line = (x, w, z0, z1, mat = white) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, z1 - z0), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, (z0 + z1) / 2); group.add(m); };
  line(-ROAD_W / 2 + 0.35, 0.16, zMin, zMax); line(ROAD_W / 2 - 0.35, 0.16, zMin, zMax);
  const dashes = []; for (let z = zMin; z < zMax; z += 9) dashes.push({ x: 0, y: 0.012, z: z + 2, rx: -Math.PI / 2, sx: 0.16, sy: 4, sz: 1 });
  group.add(instanced(new THREE.PlaneGeometry(1, 1), white, dashes));
  line(0, 9.4, -0.3, 0.3);                                                  // start line
  line(0, 9.4, -2.6, -2.2);                                                 // pre-stage line
  const checker = checkerTex(); checker.repeat.set(24, 1);
  const fin = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W - 0.8, 1.2), new THREE.MeshBasicMaterial({ map: checker }));
  fin.rotation.x = -Math.PI / 2; fin.position.set(0, 0.014, dist); group.add(fin);
  // burnout patches in front of each lane
  LANE_X.forEach(x => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, 4); group.add(m); });

  /* finish gantry */
  const metal = reg(new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.5, metalness: 0.6 }));
  [-1, 1].forEach(s => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.5, 0.5), metal); p.position.set(s * 7.2, 3.75, dist); group.add(p); });
  const bannerMat = reg(new THREE.MeshBasicMaterial({ map: bannerTexture('FINISH', def.accent), toneMapped: false }));
  const banner = new THREE.Mesh(new THREE.BoxGeometry(14.9, 1.8, 0.35), [metal, metal, metal, metal, bannerMat, bannerMat]);
  banner.position.set(0, 7.0, dist); group.add(banner);

  /* start tree (3 ambers + green) */
  const tree = new THREE.Group(); tree.position.set(0, 0, 18);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.2, 0.3), metal); post.position.y = 2.1; tree.add(post);
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.6 })); head.position.y = 5.5; tree.add(head);
  const lights = [], lightCols = [0xffa21a, 0xffa21a, 0xffa21a, 0x27e86a];
  lightCols.forEach((c, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a }); mat.userData.on = c;
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), mat); b.position.set(0, 6.55 - i * 0.74, -0.27); b.rotation.y = Math.PI; tree.add(b); lights.push(mat);
  });
  group.add(tree);

  /* distance boards */
  const marks = dist <= 500 ? [100, 200, 300] : dist <= 900 ? [200, 400, 600] : [400, 800, 1200];
  marks.forEach(d => {
    [-1, 1].forEach(s => {
      const t = signTexture(String(d), def.accent);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); board.position.set(s * 7.6, 2.4, d); board.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2; group.add(board);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), metal); pole.position.set(s * 7.6, 1.2, d); group.add(pole);
    });
  });

  /* ---------------- theme scenery ---------------- */
  const sideX = (min, max) => { const s = r() < 0.5 ? -1 : 1; return s * (min + r() * (max - min)); };
  const place = (n, fn) => { const out = []; for (let i = 0; i < Math.round(n * Q); i++) { const it = fn(i); if (it) out.push(it); } return out; };
  const stdVC = reg(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true }); reg(flat);

  if (def.id === 'pines' || def.id === 'frost') {
    const snowy = def.id === 'frost', geo = pineGeo(snowy);
    const near = place(snowy ? 260 : 380, () => { const x = sideX(9.5, 22); const s = 0.8 + r() * 0.9; return { x, z: zMin + r() * len, s, ry: r() * 6, c: snowy ? 0xffffff : [0xffffff, 0xd8f0d8, 0xb8d8b8, 0xe8ffe0][Math.floor(r() * 4)] }; });
    const far = place(snowy ? 420 : 900, () => { const x = sideX(22, 150); const s = 0.9 + r() * 1.4; return { x, z: zMin + r() * len, s, ry: r() * 6, c: snowy ? 0xf0f4ff : [0xffffff, 0xc8e0c8, 0x9fc59f][Math.floor(r() * 3)] }; });
    group.add(instanced(geo, stdVC, near.concat(far), { shadow: false }));
    if (snowy) {
      const m = instanced(mountainGeo(), flat, place(26, i => { const s = i % 2 ? 1 : -1; return { x: s * (520 + r() * 520), z: zMin + r() * (len + 400), sx: 260 + r() * 260, sy: 200 + r() * 300, sz: 260 + r() * 260, ry: r() * 6 }; }));
      group.add(m);
      // snow banks + reflector stakes along the road edge
      const bank = place(200, i => ({ x: (i % 2 ? 1 : -1) * (ROAD_W / 2 + 0.9 + r() * 0.6), y: 0, z: zMin + (i >> 1) * (len / 100), sx: 1.4 + r(), sy: 0.55 + r() * 0.35, sz: 5 + r() * 3 }));
      group.add(instanced(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf2f7ff, roughness: 0.9 }), bank));
      const stakes = []; for (let z = zMin; z < zMax; z += 24) [-1, 1].forEach(s => stakes.push({ x: s * (ROAD_W / 2 + 0.3), y: 0.9, z, sx: 0.07, sy: 1.8, sz: 0.07, c: 0xff7a1a }));
      group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ emissive: 0x552200, color: 0xffffff }), stakes));
      // falling snow
      const N = Math.round(2600 * Q), pos = new Float32Array(N * 3), spd = new Float32Array(N);
      for (let i = 0; i < N; i++) { pos[i*3] = (r() - 0.5) * 90; pos[i*3+1] = r() * 40; pos[i*3+2] = (r() - 0.5) * 120; spd[i] = 1.2 + r() * 2.2; }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const snowPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, map: canvasTex(32, 32, (g, w, h) => { const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true }));
      snowPts.frustumCulled = false; group.add(snowPts);
      upd.push((dt, cam) => {
        const a = sg.attributes.position.array;
        for (let i = 0; i < N; i++) {
          a[i*1*3+1] -= spd[i] * dt; a[i*3] += Math.sin((i + performance.now() * 0.0004) * 0.7) * dt * 0.6;
          if (a[i*3+1] < 0) a[i*3+1] += 40;
        }
        sg.attributes.position.needsUpdate = true;
        snowPts.position.set(cam.x, 0, cam.z + 25);
      });
    } else {
      // fallen logs + ferns for ground detail
      const rocks = instanced(rockGeo(0x555a52), flat, place(120, () => ({ x: sideX(8, 40), y: 0.1, z: zMin + r() * len, sx: 0.5 + r() * 0.9, sy: 0.4 + r() * 0.5, sz: 0.5 + r() * 0.9, ry: r() * 6 })));
      group.add(rocks);
    }
  }

  if (def.id === 'dunes') {
    group.add(instanced(cactusGeo(), stdVC, place(90, () => ({ x: sideX(9, 60), z: zMin + r() * len, s: 0.7 + r() * 0.9, ry: r() * 6 }))));
    group.add(instanced(rockGeo(0xb88a5a), flat, place(220, () => { const s = 0.5 + r() * 2.2; return { x: sideX(9, 120), y: s * 0.3, z: zMin + r() * len, sx: s * 1.3, sy: s, sz: s * 1.1, ry: r() * 6 }; })));
    group.add(instanced(mesaGeo(), flat, place(26, i => ({ x: (i % 2 ? 1 : -1) * (180 + r() * 420), z: zMin + r() * (len + 300), sx: 70 + r() * 90, sy: 55 + r() * 70, sz: 60 + r() * 80, ry: r() * 6 }))));
    // dunes: large soft mounds
    group.add(instanced(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshStandardMaterial({ color: 0xd8b47e, roughness: 1 }), place(40, i => ({ x: (i % 2 ? 1 : -1) * (70 + r() * 160), y: -6, z: zMin + r() * len, sx: 40 + r() * 50, sy: 12 + r() * 12, sz: 50 + r() * 70 }))));
    // power poles
    const poles = [], arms = []; for (let z = zMin; z < zMax; z += 70) { poles.push({ x: -11, y: 5, z, sx: 0.22, sy: 10, sz: 0.22 }); arms.push({ x: -11, y: 9.3, z, sx: 0.2, sy: 0.2, sz: 3.2 }); }
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 1 });
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), wood, poles)); group.add(instanced(new THREE.BoxGeometry(1, 1, 1), wood, arms));
  }

  if (def.id === 'coast') {
    const palmItems = place(110, () => ({ x: -(9.5 + r() * 14), z: zMin + r() * len, s: 0.8 + r() * 0.5, ry: r() * 6, rz: (r() - 0.5) * 0.12 }));
    group.add(instanced(palmGeo(), stdVC, palmItems));
    group.add(instanced(rockGeo(0x8d7a66), flat, place(120, () => { const s = 0.5 + r() * 2.2; return { x: 12 + r() * 60, y: s * 0.3, z: zMin + r() * len, sx: s * 1.3, sy: s * 1.2, sz: s, ry: r() * 6 }; })));
    group.add(instanced(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshStandardMaterial({ color: 0x7c6a52, roughness: 1 }), place(30, () => ({ x: 70 + r() * 220, y: -8, z: zMin + r() * len, sx: 45 + r() * 60, sy: 22 + r() * 30, sz: 55 + r() * 70 }))));
    // sea on the left
    const seaMat = reg(new THREE.MeshStandardMaterial({ color: 0x1b6f93, roughness: 0.12, metalness: 0.35 }));
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, len + 600), seaMat); sea.rotation.x = -Math.PI / 2; sea.position.set(-840, -0.6, zMid); group.add(sea);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(6, len), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 })); foam.rotation.x = -Math.PI / 2; foam.position.set(-42, -0.55, zMid); group.add(foam);
    upd.push((dt, cam, t) => { foam.position.x = -42 + Math.sin(t * 0.7) * 1.4; foam.material.opacity = 0.35 + Math.sin(t * 0.9) * 0.12; });
    // beach sand strip (reuses the ground) + low guard posts
    const posts = []; for (let z = zMin; z < zMax; z += 12) posts.push({ x: -(ROAD_W / 2 + 1.2), y: 0.45, z, sx: 0.12, sy: 0.9, sz: 0.12, c: 0xeeeeee });
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff }), posts));
  }

  if (def.id === 'neon') {
    const bGeo = [], bMats = [];
    const winTex = windowTexture(0.55); reg(winTex);
    const variants = [[14, 60], [18, 90], [12, 120], [22, 70], [16, 150], [20, 110]];
    variants.forEach(([w, h], i) => {
      const g = new THREE.BoxGeometry(w, h, w * 0.9); g.translate(0, h / 2, 0);
      const uv = g.attributes.uv, kx = Math.max(1, Math.round(w / 22)), ky = Math.max(1, Math.round(h / 30));
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * kx, uv.getY(k) * ky);
      const mat = new THREE.MeshStandardMaterial({ color: 0x1a1d2b, roughness: 0.4, metalness: 0.5, map: winTex, emissiveMap: winTex, emissiveIntensity: 0.55 });
      mat.map = winTex; mat.emissive = new THREE.Color(0xffffff); reg(mat);
      const items = place(26, () => ({ x: sideX(34 + w * 0.5, 160), z: zMin + r() * len, ry: (Math.floor(r() * 4)) * Math.PI / 2 }));
      group.add(instanced(g, mat, items));
    });
    // street lamps + glow
    const lampPos = []; for (let z = zMin + 10; z < zMax; z += 36) [-1, 1].forEach(s => lampPos.push({ x: s * (ROAD_W / 2 + 1.6), z, s }));
    group.add(instanced(new THREE.CylinderGeometry(0.1, 0.14, 9, 6), new THREE.MeshStandardMaterial({ color: 0x2a2e38, metalness: 0.7, roughness: 0.4 }), lampPos.map(p => ({ x: p.x, y: 4.5, z: p.z }))));
    group.add(instanced(new THREE.BoxGeometry(1.8, 0.14, 0.4), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), lampPos.map(p => ({ x: p.x - p.s * 0.8, y: 9.1, z: p.z }))));
    const glowTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, 'rgba(255,230,160,1)'); gr.addColorStop(1, 'rgba(255,230,160,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lampPos.flatMap(p => [p.x - p.s * 0.8, 9.0, p.z]), 3));
    const lampGlow = new THREE.Points(lg, new THREE.PointsMaterial({ map: glowTex, size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false })); lampGlow.frustumCulled = false; group.add(lampGlow);
    // light pools on the tarmac
    group.add(instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), lampPos.map(p => ({ x: p.x * 0.45, y: 0.02, z: p.z, rx: -Math.PI / 2, sx: 16, sy: 16, sz: 1 }))));
    // neon strips along both curbs
    const neon = []; for (let z = zMin; z < zMax; z += 6) [-1, 1].forEach(s => neon.push({ x: s * (ROAD_W / 2 + 0.25), y: 0.18, z, sx: 0.12, sy: 0.12, sz: 4, c: ((z / 6) | 0) % 2 ? 0xff2fd0 : 0x18e7ff }));
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), neon));
    // barriers
    const barr = []; for (let z = zMin; z < zMax; z += 4.2) [-1, 1].forEach(s => barr.push({ x: s * (ROAD_W / 2 + 0.9), y: 0.45, z, sx: 0.5, sy: 0.9, sz: 4.1 }));
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x555866, roughness: 0.8 }), barr));
    // harbour water on one side beyond the buildings, shipping cranes
    const water = new THREE.Mesh(new THREE.PlaneGeometry(900, len + 400), new THREE.MeshStandardMaterial({ color: 0x0a1630, roughness: 0.1, metalness: 0.6 }));
    water.rotation.x = -Math.PI / 2; water.position.set(-560, -0.4, zMid); group.add(water);
  }

  /* fog + environment are set by the caller */
  const world = {
    group, sun, lights, hemi, sky, def, dist,
    setTree(step) {          // 0..3 ambers lit, 4 = green
      lights.forEach((m, i) => { const lit = step >= 4 ? i === 3 : i < step && i < 3; m.color.setHex(lit ? m.userData.on : 0x2a2a2a); });
    },
    update(dt, camPos, t) { sky.position.copy(camPos); upd.forEach(f => f(dt, camPos, t)); },
    followSun(p) { sun.position.set(p.x + def.sun.dir[0] * 60, def.sun.dir[1] * 60 + 20, p.z + def.sun.dir[2] * 60); sun.target.position.set(p.x, 0, p.z); sun.target.updateMatrixWorld(); },
    dispose() {
      group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
    },
  };
  return world;
}

/** apply fog/background/tone/reflections for a track to the scene+renderer; returns the env texture */
export function applyEnvironment(scene, renderer, def, world) {
  scene.fog = new THREE.FogExp2(col(def.fog), def.fogD);
  scene.background = null;
  renderer.toneMappingExposure = def.exposure;
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const s2 = makeSky(def); s2.scale.setScalar(0.1); envScene.add(s2);
  // a soft ground disc so reflections near the horizon are not black
  const rt = pm.fromScene(envScene, 0.02);
  scene.environment = rt.texture; pm.dispose();
  return rt.texture;
}
