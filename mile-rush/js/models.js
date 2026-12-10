// MILE RUSH — loads the .glb car models, normalises them (orientation, scale, ground contact)
// and exposes simple paint / rim / glass / underglow controls.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ASSET_BASE } from './data.js';

const loader = new GLTFLoader();
const gltfCache = new Map();           // file -> Promise<gltf>

export function loadGLTF(file, onProgress) {
  if (!gltfCache.has(file)) {
    gltfCache.set(file, new Promise((res, rej) =>
      loader.load(ASSET_BASE + file, res, e => onProgress && e.total && onProgress(e.loaded / e.total), rej)));
  }
  return gltfCache.get(file);
}
export function isLoaded(file) { return gltfCache.has(file); }

const FINISH = {
  gloss:    { metalness: 0.25, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.04, iridescence: 0 },
  metallic: { metalness: 0.85, roughness: 0.30, clearcoat: 1.0, clearcoatRoughness: 0.08, iridescence: 0 },
  pearl:    { metalness: 0.45, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.03, iridescence: 1 },
  matte:    { metalness: 0.15, roughness: 0.78, clearcoat: 0.0, clearcoatRoughness: 0.5,  iridescence: 0 },
  chrome:   { metalness: 1.0,  roughness: 0.06, clearcoat: 0.0, clearcoatRoughness: 0.0,  iridescence: 0 },
};

function physical(src) {
  const m = new THREE.MeshPhysicalMaterial();
  if (src) {
    m.name = src.name; m.color.copy(src.color || new THREE.Color(1,1,1));
    m.map = src.map || null; m.normalMap = src.normalMap || null;
    m.side = src.side; m.transparent = src.transparent; m.opacity = src.opacity;
    m.vertexColors = src.vertexColors; m.alphaTest = src.alphaTest || 0;
  }
  return m;
}

let glowTex = null;
function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.35,'rgba(255,255,255,0.55)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0,0,128,128);
  glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/** Build one independent car instance (own materials) from a car definition. */
export async function buildCar(car, onProgress) {
  const cfg = car.model;
  const gltf = await loadGLTF(cfg.file, onProgress);
  const inst = gltf.scene.clone(true);

  const paintMats = [], glassMats = [], rimMats = [], tyreMats = [], allMats = [];
  const vcMeshes = [];
  const toHide = [];
  

  inst.traverse(o => {
    if (o.isLine || o.isLineSegments || o.isPoints) { o.visible = false; return; }
    if (!o.isMesh) return;
    const multi = Array.isArray(o.material);
    const mats = (multi ? o.material : [o.material]).map(m => m.clone());
    o.material = multi ? mats : mats[0];
    o.castShadow = true; o.receiveShadow = false;
    o.frustumCulled = false;
    mats.forEach((m, i) => {
      const n = m.name || '';
      if (cfg.hide && cfg.hide.test(n)) { toHide.push(o); return; }
      let role = null;
      if (cfg.paint && cfg.paint.test(n)) role = 'paint';
      else if (cfg.glass && cfg.glass.test(n)) role = 'glass';
      else if (cfg.tyre && cfg.tyre.test(n)) role = 'tyre';
      else if (cfg.rim && cfg.rim.test(n)) role = 'rim';
      m.userData.role = role;
      if (role === 'paint') {
        const p = physical(m);
        if (cfg.noMap) p.map = null;
        p.userData.role = 'paint'; mats[i] = p; paintMats.push(p);
      } else if (role === 'glass') {
        const p = physical(m); p.color.set(0x050709); p.transparent = true; p.opacity = 0.62;
        p.metalness = 0.0; p.roughness = 0.05; p.map = null; p.depthWrite = false;
        p.userData.role = 'glass'; mats[i] = p; glassMats.push(p);
      } else if (role === 'rim') {
        const p = physical(m); p.metalness = 0.9; p.roughness = 0.28; p.userData.role = 'rim'; p.userData.orig = p.color.clone();
        mats[i] = p; rimMats.push(p);
      } else if (role === 'tyre') {
        const p = physical(m); p.color.set(0x161616); p.metalness = 0; p.roughness = 0.85; p.userData.role = 'tyre';
        mats[i] = p; tyreMats.push(p);
      } else if (cfg.flatWhite) {
        // lite model exported with every material white: give the leftovers a believable look
        const p = physical(m);
        const lower = n.toLowerCase();
        if (/chrome|color_m03/.test(lower)) { p.color.set(0xd5d8dc); p.metalness = 1; p.roughness = 0.12; }
        else if (/light|glow|lamp|vehiclelights/.test(lower)) { p.color.set(0xffffff); p.emissive = new THREE.Color(0xfff2d0); p.emissiveIntensity = 0.7; }
        else if (/reflector|brake|rear|turn|display/.test(lower)) { p.color.set(0x8a1111); p.roughness = 0.3; p.metalness = 0.2; }
        else if (/windows|glass/.test(lower)) { p.color.set(0x050709); p.transparent = true; p.opacity = 0.6; p.metalness = 0; p.roughness = 0.05; }
        else if (/leather|alcantara|cloth|carpet|interior/.test(lower)) { p.color.set(0x1b1b1d); p.roughness = 0.8; p.metalness = 0; }
        else { p.color.set(0x141416); p.roughness = 0.5; p.metalness = 0.2; }
        mats[i] = p;
      } else if (cfg.fixPBR || (m.metalness === 1 && m.roughness === 1)) {
        // some exports ship metalness=1 / roughness=1 for every material (renders as flat black)
        const p = physical(m); p.metalness = 0.25; p.roughness = 0.5; p.userData.role = null; mats[i] = p;
      } else if (m.isMeshStandardMaterial) {
        mats[i] = physical(m);
        mats[i].metalness = m.metalness; mats[i].roughness = m.roughness;
      }
      if (m.vertexColors) o.userData.vc = true;
    });
    o.material = multi ? mats : mats[0];
    mats.forEach(m => allMats.push(m));
    if (o.userData.vc) vcMeshes.push(o);
  });
  toHide.forEach(o => { o.visible = false; });

  /* ---- normalise: Z-up fix, yaw so the nose points +Z, scale to real length, sit on the ground ---- */
  const fix = new THREE.Group();
  if (cfg.up === 'z') inst.rotation.x = -Math.PI / 2;
  fix.add(inst);
  fix.rotation.y = cfg.yaw || 0;
  const root = new THREE.Group(); root.add(fix);
  root.updateMatrixWorld(true);
  const bboxVisible = () => {
    const b = new THREE.Box3(); b.makeEmpty();
    root.traverse(o => { if (o.isMesh && o.visible) { const bb = new THREE.Box3().setFromObject(o); if (isFinite(bb.min.x)) b.union(bb); } });
    return b;
  };
  let box = bboxVisible(), size = box.getSize(new THREE.Vector3());
  const k = cfg.L / size.z; fix.scale.setScalar(k);
  root.updateMatrixWorld(true);
  box = bboxVisible(); size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  fix.position.set(-c.x, -box.min.y, -c.z);
  root.updateMatrixWorld(true);
  box = bboxVisible(); size = box.getSize(new THREE.Vector3());

  /* ---- vertex-colour paint (single-material models such as the EV sedan) ---- */
  let vc = null;
  if (cfg.vcBody && vcMeshes.length) vc = prepareVertexPaint(vcMeshes, cfg.vcBody);

  /* ---- wheel rig (only for exports whose wheels are stacked at one point) ---- */
  const wheels = [];
  if (cfg.wheelRig) {
    const drop = buildWheelRig(root, cfg.wheelRig, wheels, rimMats, allMats);
    if (drop > 0) { fix.position.y -= drop; root.updateMatrixWorld(true); }
  }

  /* ---- underglow ---- */
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x * 1.7, size.z * 1.35),
    new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: 0x00f0ff, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.04; glow.renderOrder = 2; glow.visible = false;
  root.add(glow);

  const api = {
    root, size, length: size.z, width: size.x, height: size.y, wheels, glow,
    paintMats, glassMats, rimMats, tyreMats, allMats,
    setPaint(hex, finish = 'gloss') {
      const f = FINISH[finish] || FINISH.gloss;
      const col = new THREE.Color(hex);
      paintMats.forEach(m => {
        m.color.copy(col);
        m.metalness = f.metalness; m.roughness = f.roughness;
        m.clearcoat = f.clearcoat; m.clearcoatRoughness = f.clearcoatRoughness;
        m.iridescence = f.iridescence; m.iridescenceIOR = 1.6;
        m.envMapIntensity = finish === 'matte' ? 0.6 : 1.15;
        m.needsUpdate = true;
      });
      if (vc) vc.apply(col, f);
    },
    setRim(hex) { const col = new THREE.Color(hex); rimMats.forEach(m => { m.color.copy(col); m.needsUpdate = true; }); },
    setTint(level) { const op = [0.35, 0.62, 0.82, 0.95][level] ?? 0.62; glassMats.forEach(m => { m.opacity = op; }); },
    setGlow(hex, on) {
      glow.visible = !!on;
      if (on) { glow.material.color.set(hex); glow.material.opacity = 0.85; }
    },
    setGhost(on) {
      allMats.forEach(m => { if (on) { m.userData._t = [m.transparent, m.opacity, m.depthWrite]; m.transparent = true; m.opacity = Math.min(m.opacity, 0.32); m.depthWrite = false; }
        else if (m.userData._t) { [m.transparent, m.opacity, m.depthWrite] = m.userData._t; } m.needsUpdate = true; });
      root.traverse(o => { if (o.isMesh) o.castShadow = !on; });
    },
    spinWheels(angle) { wheels.forEach(w => { w.spin.rotation.x = angle * w.dir; }); },
    setEnv(intensity) { allMats.forEach(m => { if (m.userData.role !== 'paint') m.envMapIntensity = intensity; }); },
    dispose() { allMats.forEach(m => m.dispose()); },
  };
  return api;
}

/* Recolour only the "body" vertices of a vertex-coloured model: neutral (grey) vertices whose
   luminance sits inside the body band get the paint colour, keeping their baked shading. */
function prepareVertexPaint(meshes, band) {
  const [lo, hi] = band, base = (lo + hi) / 2;
  const items = meshes.map(o => {
    const a = o.geometry.attributes.color;
    const orig = new Float32Array(a.count * 3), mask = new Uint8Array(a.count);
    for (let i = 0; i < a.count; i++) {
      const r = a.getX(i), g = a.getY(i), b = a.getZ(i);
      orig[i*3] = r; orig[i*3+1] = g; orig[i*3+2] = b;
      const lum = 0.2126*r + 0.7152*g + 0.0722*b;
      mask[i] = (Math.max(r, g, b) - Math.min(r, g, b) < 0.06 && lum >= lo && lum <= hi) ? 1 : 0;
    }
    o.geometry = o.geometry.clone();            // private copy so cloned instances do not share colours
    return { o, orig, mask };
  });
  return {
    apply(col, f) {
      items.forEach(({ o, orig, mask }) => {
        const a = o.geometry.attributes.color;
        for (let i = 0; i < a.count; i++) {
          if (!mask[i]) continue;
          const lum = 0.2126*orig[i*3] + 0.7152*orig[i*3+1] + 0.0722*orig[i*3+2];
          const k = Math.min(1.3, Math.max(0.7, lum / base));
          a.setXYZ(i, Math.min(1, col.r * k), Math.min(1, col.g * k), Math.min(1, col.b * k));
        }
        a.needsUpdate = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { m.metalness = Math.min(0.5, f.metalness); m.roughness = Math.max(0.3, f.roughness); m.needsUpdate = true; });
      });
    },
  };
}

/* Keep one wheel assembly (named parent nodes), hide the other variants, and clone the kept
   meshes to the four corners. Each wheel = Group(position/yaw) > spin Group > meshes.
   Returns how far the body must be lowered so it sits on the wheels. */
function buildWheelRig(root, rig, wheels, rimMats, allMats) {
  root.updateMatrixWorld(true);
  const inChain = (o, names) => { for (let n = o; n; n = n.parent) if (names.includes(n.name)) return true; return false; };
  const keepMeshes = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    if (inChain(o, rig.drop)) { o.visible = false; return; }
    if (inChain(o, rig.keep)) keepMeshes.push(o);
  });
  if (!keepMeshes.length) return 0;
  const box = new THREE.Box3(); keepMeshes.forEach(o => box.union(new THREE.Box3().setFromObject(o)));
  const c0 = box.getCenter(new THREE.Vector3());
  const toLocal = new THREE.Matrix4().makeTranslation(-c0.x, -c0.y, -c0.z);
  const corners = [
    { x:  rig.half, z: rig.axleF, left: false }, { x: -rig.half, z: rig.axleF, left: true },
    { x:  rig.half, z: rig.axleR, left: false }, { x: -rig.half, z: rig.axleR, left: true },
  ];
  corners.forEach(c => {
    const g = new THREE.Group(), spin = new THREE.Group();
    g.position.set(c.x, c0.y, c.z); if (c.left) g.rotation.y = Math.PI;
    g.add(spin);
    keepMeshes.forEach(o => {
      let mat = o.material;
      if (rig.rimMat && !Array.isArray(mat) && rig.rimMat.test(mat.name || '')) {
        if (!c.rimMat) { c.rimMat = mat.clone(); c.rimMat.metalness = 0.9; c.rimMat.roughness = 0.28; rimMats.push(c.rimMat); allMats.push(c.rimMat); }
        mat = c.rimMat;
      }
      const m = new THREE.Mesh(o.geometry, mat);
      m.matrixAutoUpdate = false;
      m.matrix.copy(toLocal).multiply(o.matrixWorld);
      m.castShadow = true; m.frustumCulled = false;
      spin.add(m);
    });
    root.add(g);
    wheels.push({ spin, dir: c.left ? -1 : 1 });
  });
  keepMeshes.forEach(o => { o.visible = false; });
  // lower the body so it sits on the wheels (this export is in an extended-suspension pose)
  const body = new THREE.Box3();
  root.traverse(o => {
    if (o.isMesh && o.visible && !wheels.some(w => w.spin === o.parent)) {
      const b = new THREE.Box3().setFromObject(o);
      if (isFinite(b.min.y) && b.getSize(new THREE.Vector3()).y > 0.02) body.union(b);
    }
  });
  return Math.max(0, body.min.y - (rig.clearance ?? 0.15));
}
