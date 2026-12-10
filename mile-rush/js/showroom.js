// MILE RUSH — the 3D stage used behind the menu and in the garage.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar } from './models.js';
import { Save } from './save.js';

export class Showroom {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    const c = document.createElement('canvas'); c.width = 8; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#04060c'); gr.addColorStop(0.55, '#0c1224'); gr.addColorStop(1, '#16102a');
    g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
    const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; this.scene.background = bg;
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();

    this.scene.add(new THREE.HemisphereLight(0x8aa4ff, 0x1a1030, 0.5));
    const key = new THREE.SpotLight(0xdfe8ff, 260, 40, 0.5, 0.7, 1.4); key.position.set(5, 9, 6); key.target.position.set(0, 0.5, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; this.scene.add(key, key.target);
    const rimL = new THREE.PointLight(0xff5a2a, 120, 22, 1.6); rimL.position.set(-6, 2.5, -5); this.scene.add(rimL);
    const rimC = new THREE.PointLight(0x22e6ff, 110, 22, 1.6); rimC.position.set(6, 2, -5); this.scene.add(rimC);

    // platform
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.16, 72), new THREE.MeshStandardMaterial({ color: 0x0c101c, roughness: 0.35, metalness: 0.8 }));
    plat.position.y = -0.08; plat.receiveShadow = true; this.scene.add(plat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.035, 8, 96), new THREE.MeshBasicMaterial({ color: 0x22e6ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; this.scene.add(ring); this.ring = ring;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.015, 8, 96), new THREE.MeshBasicMaterial({ color: 0xff5a2a }));
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.01; this.scene.add(ring2);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.17; this.scene.add(floor);

    this.turn = new THREE.Group(); this.scene.add(this.turn);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
    this.yaw = 0.7; this.pitch = 0.16; this.dist = 8; this.idle = 0; this.model = null; this.carId = null;
    this.zoom = 1; this.focusY = 0.7;
    this._token = 0;
  }
  async setCar(car) {
    const token = ++this._token;
    const m = await buildCar(car);
    if (token !== this._token) { m.dispose(); return null; }
    if (this.model) { this.turn.remove(this.model.root); this.model.dispose(); }
    this.model = m; this.carId = car.id; this.turn.add(m.root);
    this.dist = Math.max(7.2, m.length * 1.75);
    this.applyLook(car);
    return m;
  }
  applyLook(car) {
    if (!this.model || this.carId !== car.id) return;
    const l = Save.lookOf(car.id, car), m = this.model;
    m.setPaint(l.color, l.finish); m.setRim(l.rim); m.setTint(l.tint); m.setGlow(l.glow, l.glowOn);
  }
  drag(dx, dy) { this.yaw -= dx * 0.008; this.pitch = Math.min(0.55, Math.max(0.02, this.pitch + dy * 0.004)); this.idle = 3; }
  setZoom(z) { this.zoom = z; }
  resize(w, h) { this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 52 : 36; this.camera.updateProjectionMatrix(); }
  update(dt) {
    if (this.idle > 0) this.idle -= dt; else this.yaw += dt * 0.28;
    const d = this.dist * this.zoom, cp = Math.cos(this.pitch);
    this.camera.position.set(Math.sin(this.yaw) * d * cp, this.focusY + Math.sin(this.pitch) * d, Math.cos(this.yaw) * d * cp);
    this.camera.lookAt(0, this.focusY, 0);
    this.ring.material.color.setHSL(0.5 + Math.sin(performance.now() * 0.0006) * 0.04, 1, 0.55);
  }
}
