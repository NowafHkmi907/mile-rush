// MILE RUSH — one drag race: staging, tree, launch, shifting, nitro, AI/ghost opponent, camera, HUD, result.
import * as THREE from 'three';
import { CARS, DIFFICULTY, carById, trackById, DISTANCES } from './data.js';
import { buildSpec, Vehicle, simulate, matchSpecToET } from './physics.js';
import { AIDriver } from './ai.js';
import { buildWorld, applyEnvironment, LANE_X } from './world.js';
import { buildCar } from './models.js';
import { Audio } from './audio.js';
import { Save } from './save.js';

const STEP = 1 / 120;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const OPP_COLORS = ['#e53935', '#2f6bff', '#ffc400', '#16c79a', '#ff4fd8', '#f4f1e8', '#2b2d31', '#7d5cff'];
const CAM_NAMES = ['CHASE', 'HOOD', 'FAR', 'SIDE'];

let smokeTex = null;
function softTex(rgb = '255,255,255') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, `rgba(${rgb},0.9)`); gr.addColorStop(0.5, `rgba(${rgb},0.35)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Race {
  constructor(game, cfg) {
    this.g = game; this.cfg = cfg; this.S = Save.d.settings;
    this.track = trackById(cfg.trackId); this.dist = cfg.dist; this.diff = DIFFICULTY[cfg.diffId || 'normal'];
    this.car = carById(cfg.carId); this.mu = this.track.grip; this.crr = 0.015 + (1 - this.mu) * 0.05;
    this.camMode = this.S.cam || 0; this.disposed = false; this.paused = false;
  }

  /* ------------------------------------------------------------ setup */
  async init(progress = () => {}) {
    const g = this.g, def = this.track;
    this.scene = new THREE.Scene();
    progress(0.1, 'Building ' + def.name + '…');
    const q = this.g.quality();
    this.world = buildWorld(def, this.dist, q, g.renderer.capabilities.getMaxAnisotropy ? Math.min(8, g.renderer.capabilities.getMaxAnisotropy()) : 4);
    this.scene.add(this.world.group);
    applyEnvironment(this.scene, g.renderer, def, this.world);
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 2600);

    progress(0.3, 'Loading your car…');
    this.pm = await buildCar(this.car);
    const look = Save.lookOf(this.car.id, this.car);
    this.pm.setPaint(look.color, look.finish); this.pm.setRim(look.rim); this.pm.setTint(look.tint); this.pm.setGlow(look.glow, look.glowOn);
    this.pm.setEnv(1);
    this.scene.add(this.pm.root);
    this.pSpec = buildSpec(this.car, Save.tuneOf(this.car.id));
    this.P = new Vehicle(this.pSpec);
    this.ideal = this.P.idealLaunchRpm(this.mu);

    this.opp = null;
    if (this.cfg.mode === 'ghost') {
      const gk = this.ghostKey(); const gd = Save.d.ghosts[gk];
      if (gd) {
        progress(0.6, 'Loading ghost…');
        this.ghostData = gd; this.om = await buildCar(this.car);
        this.om.setPaint(look.color, look.finish); this.om.setRim(look.rim); this.om.setGhost(true); this.om.setGlow('#fff', false);
        this.scene.add(this.om.root);
      }
    } else {
      progress(0.6, 'Finding an opponent…');
      this.oCar = this.pickOpponent();
      this.om = await buildCar(this.oCar);
      const swatch = OPP_COLORS[Math.floor(Math.random() * OPP_COLORS.length)];
      this.om.setPaint(this.oCar.id === 'ridgeback' ? '#4a4c4f' : swatch, ['gloss', 'metallic', 'pearl'][Math.floor(Math.random() * 3)]);
      this.om.setEnv(1);
      this.scene.add(this.om.root);
      const base = simulate(this.pSpec, this.dist, this.mu, { nitro: true }).et;
      this.targetET = base * this.diff.et * (this.cfg.etBias || 1);
      const spec = matchSpecToET(buildSpec(this.oCar, {}), this.dist, this.targetET, this.mu);
      this.O = new Vehicle(spec);
      this.ai = new AIDriver(this.O, this.diff, this.mu);
    }
    // night headlights
    if (def.night) {
      const sp = new THREE.SpotLight(0xfff1d0, 220, 110, 0.5, 0.55, 1.3);
      sp.position.set(0, 0.75, this.pm.length * 0.45); sp.target.position.set(0, 0.2, this.pm.length * 0.45 + 30);
      this.pm.root.add(sp, sp.target);
    }
    this.smokeTex = smokeTex || (smokeTex = softTex('225,225,230'));
    this.flameTex = softTex('255,170,60');
    this.sprites = []; this.setupParticles();
    this.pm.root.position.set(LANE_X[0], 0, 0);
    if (this.om) this.om.root.position.set(LANE_X[1], 0, 0);
    this.reset(true);
    progress(1, 'Ready');
  }
  ghostKey() { return `${this.cfg.trackId}|${this.dist}|${this.cfg.carId}`; }
  pickOpponent() {
    const idx = CARS.findIndex(c => c.id === this.car.id);
    if (this.cfg.oppCarId) return carById(this.cfg.oppCarId);
    const pool = CARS.filter((c, i) => c.id !== this.car.id && Math.abs(i - idx) <= 2);
    return pool[Math.floor(Math.random() * pool.length)] || CARS[0];
  }
  setupParticles() {
    const mk = (tex, additive) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive }));
      s.visible = false; this.scene.add(s); return s;
    };
    this.smoke = Array.from({ length: 44 }, () => ({ s: mk(this.smokeTex, false), life: 0 }));
    this.smokeI = 0;
    this.flames = [mk(this.flameTex, true), mk(this.flameTex, true), mk(this.flameTex, true), mk(this.flameTex, true)];
    this.oFlames = this.om ? [mk(this.flameTex, true), mk(this.flameTex, true)] : [];
  }

  /* ------------------------------------------------------------ state */
  reset(first = false) {
    this.P.reset(); if (this.O) this.O.reset();
    this.phase = first ? 'intro' : 'stage'; this.phaseT = 0; this.acc = 0;
    this.tg = -1; this.treeStep = 0; this.treeStart = 1.7 + Math.random() * 0.6;
    this.pFin = null; this.oFin = null; this.launchInfo = null; this.pReact = null; this.shifts = 0; this.perfectShifts = 0; this.resultShown = false;
    this.thr = 0; this.rec = []; this.recT = 0; this.finishT = 0; this.camPos = null; this.tachShake = 0;
    if (this.O) { this.ai = new AIDriver(this.O, this.diff, this.mu); }
    this.P.revCap = this.S.assist ? this.ideal * 0.985 : 0;
    this.P.reset(); this.P.revCap = this.S.assist ? this.ideal * 0.985 : 0;
    this.trans = this.g.forcedAuto ? 'auto' : this.S.trans;
    if (this.S.layout === 'simple') this.trans = 'auto';
    if (this.pSpec.isEV) this.trans = 'auto';
    this.world.setTree(0);
    document.body.classList.toggle('auto', this.trans === 'auto');
    this.hud(true);
    $('h-total').textContent = this.dist; $('h-unit').textContent = this.S.units === 'mph' ? 'MPH' : 'KM/H';
    this.msgClear();
    this.pm.root.position.set(LANE_X[0], 0, 0); this.pm.root.rotation.set(0, 0, 0);
    if (this.om) { this.om.root.position.set(LANE_X[1], 0, 0); this.om.root.rotation.set(0, 0, 0); }
    this.hint(this.phase === 'intro' ? '' : this.hintText());
    this.nitroWas = false;
  }
  hintText() { return this.g.isTouch ? 'HOLD GAS · KEEP THE NEEDLE IN THE GREEN' : 'HOLD ↑ / W / SPACE TO REV · KEEP THE NEEDLE IN THE GREEN'; }
  restart() { this.reset(false); this.paused = false; Audio.startEngines(this.car, !!this.om); }

  /* ------------------------------------------------------------ main update */
  update(dt) {
    if (this.paused || this.disposed) return;
    const inp = this.g.input;
    this.phaseT += dt;
    if (inp.takeCam()) { this.camMode = (this.camMode + 1) % 4; this.S.cam = this.camMode; this.toastCam(); }
    // throttle smoothing (so a binary button feels analogue)
    const target = inp.gas;
    this.thr += (target - this.thr) * Math.min(1, dt * (target > this.thr ? 12 : 16));
    if (target < 0.02 && this.thr < 0.02) this.thr = 0;

    /* phase machine */
    if (this.phase === 'intro') {
      if (this.phaseT > 2.4 || inp.gas > 0.5) { this.phase = 'stage'; this.phaseT = 0; this.hint(this.hintText()); Audio.beep(520, 0.08, 'sine', 0.15); }
    } else if (this.phase === 'stage') {
      if (this.phaseT >= this.treeStart) { this.phase = 'tree'; this.phaseT = 0; this.treeStep = 0; }
    } else if (this.phase === 'tree') {
      const stepT = 0.62, n = Math.floor(this.phaseT / stepT);
      if (n > this.treeStep) {
        this.treeStep = Math.min(4, n); this.world.setTree(this.treeStep); this.treeDom(this.treeStep);
        if (this.treeStep <= 3) Audio.beep(520 + this.treeStep * 60, 0.14, 'sine', 0.28); else this.go();
      }
    }

    // staging: engine revs on the transbrake
    if (!this.P.launched) {
      this.P.throttle = this.thr;
      if (this.phase === 'go' && this.thr > 0.3) this.launchPlayer(this.tg);
    }
    if (this.tg >= 0) this.tg += dt;

    // fixed-step simulation
    this.acc += Math.min(dt, 0.05);
    const up = inp.takeUp(), down = inp.takeDown();
    if (this.phase !== 'intro') { let first = true; while (this.acc >= STEP) { this.stepSim(STEP, first && up, first && down); first = false; this.acc -= STEP; } }
    else this.acc = 0;

    this.visuals(dt);
    this.hud(false);

    // result timing
    if (this.pFin && !this.resultShown) {
      this.finishT += dt;
      const oppDone = !this.O || this.oFin || (this.ghostData && this.gFin);
      if ((this.finishT > 2.2 && oppDone) || this.finishT > 6) this.showResult();
    }
  }

  go() {
    this.phase = 'go'; this.tg = 0;
    this.hint('');
    if (this.ghostData) { this.ghostT0 = 0; }
    if (this.P.throttle > 0.3 || this.thr > 0.3) this.launchPlayer(0);
    this.vib(40);
  }
  launchPlayer(react) {
    const P = this.P, q = P.rpm / this.ideal;
    P.launch(P.rpm); P.throttle = this.thr; this.pReact = react;
    let label, cls;
    if (q >= 0.93 && q <= 1.04) { label = 'PERFECT LAUNCH'; cls = 'gold'; P.boostT = 0.5; }
    else if (q >= 0.8 && q < 0.93) { label = 'GOOD LAUNCH'; cls = 'good'; }
    else if (q > 1.04 && q <= 1.1) { label = 'GOOD LAUNCH'; cls = 'good'; }
    else if (q < 0.8) { label = 'BOGGED'; cls = 'bad'; }
    else { label = 'WHEELSPIN'; cls = 'bad'; }
    if (react > 0.25) { label = 'SLOW REACTION'; cls = 'bad'; }
    this.launchInfo = { label, q, react, perfect: label === 'PERFECT LAUNCH' };
    this.msg(label, cls); this.vib(react > 0.25 ? 30 : 60);
    Audio.burst('shift');
  }

  stepSim(dt, up, down) {
    const P = this.P, env = { mu: this.mu, crr: this.crr }, inp = this.g.input;
    if (!P.launched) { P.throttle = this.thr; P.step(dt, env); }
    else if (!this.pFin) {
      P.throttle = this.thr; P.revCap = 0;
      const wasNitro = P.nitroOn;
      P.nitroOn = inp.nitro && P.nitroLeft > 0;
      if (P.nitroOn && !wasNitro) { Audio.burst('nitro'); this.vib(80); this.msg('NITRO', 'cyan'); }
      if (this.trans === 'manual') {
        if (up) this.doShift(P.upshift(false));
        if (down) P.downshift();
      } else if (P.s.gears.length > 1 && P.rpm >= P.s.redline * 0.965 && P.gear < P.s.gears.length - 1) this.doShift(P.upshift(true));
      P.step(dt, env);
      this.recT += dt; if (this.recT >= 0.1) { this.recT -= 0.1; this.rec.push(Math.round(P.x * 10) / 10); }
      if (P.x >= this.dist) this.finishPlayer(dt);
    } else if (this.pFin) {
      P.v = Math.max(0, P.v - 9 * dt); P.x += P.v * dt; P.nitroOn = false; P.throttle = 0;
    }
    if (this.O) {
      const O = this.O;
      if (!this.oFin) {
        if (!O.launched) { O.throttle = (this.phase === 'tree' || this.phase === 'go') ? 0.62 : 0; O.step(dt, env); }
        if (this.tg >= 0) this.ai.update(this.tg, env);
        if (O.launched) { O.step(dt, env); if (O.x >= this.dist) { this.oFin = { et: O.t - (O.x - this.dist) / Math.max(1, O.v), trap: O.kmh, react: this.ai.react }; } }
      } else { O.v = Math.max(0, O.v - 9 * dt); O.x += O.v * dt; O.nitroOn = false; }
    }
    if (this.ghostData && this.tg >= 0 && !this.gFin) {
      const t = Math.max(0, this.tg - (this.ghostData.r || 0));
      const s = this.ghostData.s, i = Math.floor(t / 0.1), f = t / 0.1 - i;
      const a = s[i] ?? s[s.length - 1], b = s[i + 1] ?? a;
      this.gx = a + (b - a) * f;
      if (t >= this.ghostData.et) { this.gFin = { et: this.ghostData.et, trap: this.ghostData.trap || 0, react: this.ghostData.r || 0 }; this.gx = this.dist; }
    }
  }
  doShift(ok) {
    if (!ok) return;
    const ls = this.P.lastShift; this.shifts++;
    Audio.burst(ls.quality === 'perfect' ? 'shift' : 'blow');
    if (ls.quality === 'perfect') { this.perfectShifts++; this.msg('PERFECT SHIFT', 'gold'); this.vib(25); }
    else if (ls.quality === 'early') this.msg('EARLY', 'bad');
    else if (ls.quality === 'late') this.msg('LATE', 'bad');
    this.fovKick = 5;
  }
  finishPlayer(dt) {
    const P = this.P;
    this.pFin = { et: P.t - (P.x - this.dist) / Math.max(1, P.v), trap: P.kmh, react: this.pReact || 0 };
    this.vib([50, 40, 80]); this.msg('FINISH', 'cyan'); Audio.beep(880, 0.25, 'triangle', 0.25);
    this.hint('');
  }

  /* ------------------------------------------------------------ result */
  showResult() {
    this.resultShown = true;
    const p = this.pFin, o = this.oFin || (this.gFin ? this.gFin : null);
    const pG = p.react + p.et, oG = o ? o.react + o.et : Infinity;
    const win = pG < oG;
    const ghostMode = this.cfg.mode === 'ghost';
    const key = `${this.cfg.trackId}|${this.dist}`;
    const bestRec = Save.d.best[key];
    const newBest = !bestRec || p.et < bestRec.et;
    if (newBest) Save.d.best[key] = { et: p.et, car: this.car.name };
    // record ghost for this car/track/distance if faster
    const gk = this.ghostKey(), gOld = Save.d.ghosts[gk];
    let newGhost = false;
    if (!gOld || p.et < gOld.et) { Save.d.ghosts[gk] = { et: p.et, trap: p.trap, r: p.react, s: this.rec }; newGhost = true; }

    const base = Math.round((150 + this.dist * 0.45) * this.diff.reward);
    const rows = [];
    let total = 0;
    if (ghostMode) { rows.push(['Time attack', Math.round(base * 0.5)]); total += Math.round(base * 0.5); if (newGhost) { rows.push(['New personal best', 150]); total += 150; } }
    else {
      const r1 = win ? base : Math.round(base * 0.3); rows.push([win ? 'Race win' : 'Participation', r1]); total += r1;
      if (win) { rows.push(['Win bonus', 120]); total += 120; }
    }
    if (this.launchInfo && this.launchInfo.perfect) { rows.push(['Perfect launch', 60]); total += 60; }
    if (this.perfectShifts) { const v = Math.min(150, this.perfectShifts * 15); rows.push([`Perfect shifts ×${this.perfectShifts}`, v]); total += v; }
    let career = null;
    if (this.cfg.career) {
      const cup = this.cfg.career.cup, ri = this.cfg.career.round, rd = cup.rounds[ri];
      const st = Save.d.career[cup.id] || (Save.d.career[cup.id] = { round: 0 });
      if (win) {
        const first = st.round <= ri;
        const v = first ? rd.reward : Math.round(rd.reward * 0.25);
        rows.push([first ? rd.label + ' prize' : rd.label + ' replay prize', v]); total += v;
        if (first) st.round = ri + 1;
        career = { cleared: ri + 1 >= cup.rounds.length, nextRound: ri + 1 };
      }
    }
    const S = Save.d; S.credits += total; S.stats.races++; if (win) S.stats.wins++;
    if (this.launchInfo && this.launchInfo.perfect) S.stats.perfectLaunch++;
    S.stats.perfectShifts += this.perfectShifts; S.stats.km += this.dist / 1000;
    Save.persist();
    if (win || ghostMode) Audio.win(); else Audio.lose();
    const res = { win, ghostMode, p, o, pG, oG, rows, total, newBest, career, launch: this.launchInfo, perfectShifts: this.perfectShifts, shifts: this.shifts,
      cfg: this.cfg, oppName: this.oCar ? this.oCar.name : (ghostMode ? 'YOUR GHOST' : '—'), hadGhost: !!this.ghostData, track: this.track, dist: this.dist };
    this.g.onRaceResult(res);
  }

  /* ------------------------------------------------------------ visuals */
  visuals(dt) {
    const P = this.P, car = this.pm.root, t = performance.now() / 1000;
    car.position.z = P.x;
    const pitch = clamp(P.a / 9.8 * 0.035, -0.06, 0.06);
    car.rotation.x = -pitch;
    car.rotation.y = P.slip > 0.3 ? Math.sin(t * 15) * 0.018 * P.slip : 0;
    car.position.y = Math.sin(t * 38) * 0.004 * clamp(P.v / 30, 0, 1);
    this.wheelAng = (this.wheelAng || 0) + P.v / (this.pSpec.wheelR || 0.34) * dt; this.pm.spinWheels(this.wheelAng);
    if (this.om) {
      const x = this.O ? this.O.x : (this.gx || 0); this.om.root.position.z = x;
      if (this.O) { this.om.root.rotation.x = -clamp(this.O.a / 9.8 * 0.035, -0.06, 0.06); this.om.spinWheels((this.owAng = (this.owAng || 0) + this.O.v / 0.34 * dt)); }
    }
    this.world.followSun(car.position);
    this.updateParticles(dt, t);
    this.updateCamera(dt, t);
    this.world.update(dt, this.camera.position, t);
    // audio
    const spd = P.v;
    Audio.engines({ rpm: P.rpm, thr: this.phase === 'intro' ? 0 : (P.launched ? P.throttle : this.thr), redline: P.s.redline, limiter: P.limiter && this.thr > 0.5, nitro: P.nitroOn && P.nitroLeft > 0 },
      this.O ? { rpm: this.O.rpm, thr: this.O.launched ? 1 : 0, redline: this.O.s.redline, nitro: this.O.nitroOn } : null,
      { speed: spd, slip: P.launched && P.v < 30 ? P.slip : 0 });
    // speed fx
    const fx = $('speedfx'); const kmh = P.kmh;
    fx.className = (kmh > 140 ? 'on ' : '') + (P.nitroOn && P.nitroLeft > 0 ? 'nitro' : '');
  }
  updateParticles(dt, t) {
    const P = this.P, car = this.pm.root, L = this.pm.length;
    if (P.launched && P.slip > 0.2 && P.v < 45 && !this.pFin) {
      for (let k = 0; k < 2; k++) { const e = this.smoke[this.smokeI++ % this.smoke.length]; e.life = 1.0 + Math.random() * 0.4; e.age = 0;
        e.s.position.set(car.position.x + (k ? 0.85 : -0.85) + (Math.random() - 0.5) * 0.3, 0.25, car.position.z - L * 0.32); e.s.scale.setScalar(0.8); e.s.visible = true; e.vx = (Math.random() - 0.5) * 1.2; e.vz = -1 - Math.random() * 2; }
    }
    this.smoke.forEach(e => { if (!e.s.visible) return; e.age += dt; if (e.age > e.life) { e.s.visible = false; return; }
      const k = e.age / e.life; e.s.position.x += e.vx * dt; e.s.position.z += e.vz * dt; e.s.position.y += dt * 0.8; e.s.scale.setScalar(0.8 + k * 3.4); e.s.material.opacity = (1 - k) * 0.55; });
    const showFlame = P.nitroOn && P.nitroLeft > 0 && !this.pFin;
    const ex = [-0.45, 0.45];
    this.flames.forEach((f, i) => {
      const side = i % 2; const big = i < 2;
      f.visible = showFlame;
      if (showFlame) { const fl = 1 + Math.sin(t * 60 + i) * 0.25 + Math.random() * 0.2;
        f.position.set(car.position.x + ex[side] * (big ? 1 : 0.6), 0.42, car.position.z - L * 0.5 - (big ? 0.5 : 1.3) * fl);
        f.scale.setScalar((big ? 1.6 : 2.6) * fl); f.material.opacity = big ? 0.95 : 0.5; f.material.color.setHex(big ? 0x9fd8ff : 0xff8a2a); }
    });
    if (this.O && this.oFlames.length) this.oFlames.forEach((f, i) => { const on = this.O.nitroOn && this.O.nitroLeft > 0; f.visible = on;
      if (on) { const fl = 1 + Math.random() * 0.3; f.position.set(this.om.root.position.x + (i ? 0.45 : -0.45), 0.42, this.om.root.position.z - this.om.length * 0.5 - 0.7 * fl); f.scale.setScalar(1.8 * fl); f.material.opacity = 0.9; } });
  }
  updateCamera(dt, t) {
    const P = this.P, cp = this.pm.root.position, cam = this.camera, kmh = P.kmh, L = this.pm.length;
    cam.aspect = innerWidth / innerHeight;
    let pos = new THREE.Vector3(), look = new THREE.Vector3(), fov = 60;
    const nitro = P.nitroOn && P.nitroLeft > 0;
    this.fovKick = (this.fovKick || 0) * Math.pow(0.02, dt);
    this.nitroFov = (this.nitroFov || 0) + ((nitro ? 8 : 0) - (this.nitroFov || 0)) * Math.min(1, dt * 3);
    const speedFov = Math.min(20, kmh / 11);
    if (this.phase === 'intro') {
      const k = smooth(clamp(this.phaseT / 2.4, 0, 1));
      const a = new THREE.Vector3(LANE_X[0] + 9, 1.4, 16), b = new THREE.Vector3(LANE_X[0] * 0.7, 2.3, -6.8);
      pos.lerpVectors(a, b, k); look.lerpVectors(new THREE.Vector3(-1, 1.1, 0), new THREE.Vector3(LANE_X[0] * 0.9, 1.2, 9), k); fov = 48 + k * 12;
    } else if (this.pFin) {
      const a = (this.finishT * 0.45) + 0.7, r = 7.5 + L * 0.35;
      pos.set(cp.x + Math.sin(a) * r, 1.7 + Math.sin(this.finishT * 0.6) * 0.4, cp.z + Math.cos(a) * r - 2); look.set(cp.x, 0.9, cp.z + 1); fov = 50;
    } else {
      const m = this.camMode;
      if (m === 0) { const back = 6.6 + kmh * 0.008 + L * 0.18; pos.set(cp.x * 0.72, 2.25 + kmh * 0.0008, cp.z - back); look.set(cp.x * 0.9, 1.05, cp.z + 10); fov = 56 + speedFov; }
      else if (m === 1) { pos.set(cp.x, this.pm.height * 0.62, cp.z + L * 0.08); look.set(cp.x, this.pm.height * 0.58, cp.z + 30); fov = 66 + speedFov * 0.8; }
      else if (m === 2) { pos.set(cp.x * 0.5, 3.8, cp.z - 12.5 - kmh * 0.012); look.set(cp.x * 0.9, 1.0, cp.z + 8); fov = 50 + speedFov * 0.7; }
      else { pos.set(cp.x - 9.5, 1.5, cp.z + Math.sin(t * 0.3) * 0.5 - 1.5); look.set(cp.x, 1.0, cp.z + 3.5); fov = 42 + speedFov * 0.3; }
      const sh = (kmh / 320) * 0.035 + (nitro ? 0.05 : 0) + (P.slip > 0.3 ? 0.03 : 0);
      pos.x += (Math.random() - 0.5) * sh; pos.y += (Math.random() - 0.5) * sh;
    }
    if (!this.camPos) { this.camPos = pos.clone(); this.camLook = look.clone(); }
    const k = this.phase === 'intro' || this.camMode === 1 ? 1 : 1 - Math.pow(0.0008, dt);
    this.camPos.lerp(pos, this.pFin ? 1 - Math.pow(0.02, dt) : k); this.camLook.lerp(look, k);
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
    cam.fov = fov + this.nitroFov + this.fovKick; cam.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------ HUD */
  treeDom(step) {
    const el = $('h-tree').children;
    for (let i = 0; i < 3; i++) el[i].className = i < step && step < 4 ? 'a' : (step >= 4 ? '' : '');
    el[3].className = 'g' + (step >= 4 ? ' on' : '');
    if (step >= 4) for (let i = 0; i < 3; i++) el[i].className = '';
  }
  hud(force) {
    const P = this.P, s = this.S, mph = s.units === 'mph';
    const kmh = P.kmh * (mph ? 0.621371 : 1);
    this._h = this._h || {};
    const set = (id, v) => { if (this._h[id] !== v) { this._h[id] = v; $(id).textContent = v; } };
    set('h-spd', Math.round(kmh));
    set('h-gear', !P.launched ? 'N' : (P.s.isEV ? 'D' : String(P.gear + 1)));
    const t = P.launched ? (this.pFin ? this.pFin.et : P.t) : 0;
    set('h-time', t.toFixed(2));
    set('h-dist', Math.min(this.dist, Math.round(P.x)));
    const pct = clamp(P.x / this.dist, 0, 1) * 100; $('h-me').style.left = pct + '%';
    const oPct = this.O ? clamp(this.O.x / this.dist, 0, 1) * 100 : this.ghostData ? clamp((this.gx || 0) / this.dist, 0, 1) * 100 : 0; $('h-opp').style.left = oPct + '%';
    $('h-opp').style.display = this.O || this.ghostData ? '' : 'none';
    const nf = $('h-nitro-fill'); nf.style.width = (P.nitroLeft / P.s.nitroSec * 100).toFixed(0) + '%';
    $('h-nitro').classList.toggle('live', P.nitroOn && P.nitroLeft > 0);
    $('t-nitro').style.opacity = P.nitroLeft > 0 ? 1 : 0.35;
    // shift light (manual)
    const u = P.rpm / P.s.redline;
    $('h-shift').classList.toggle('on', this.trans === 'manual' && P.launched && !this.pFin && u >= 0.9 && P.gear < P.s.gears.length - 1);
    this.drawTach(P, u);
  }
  drawTach(P, u) {
    const c = $('h-tach'), g = c.getContext('2d'), W = c.width, cx = W / 2, cy = W / 2, R = W * 0.44;
    g.clearRect(0, 0, W, W);
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, ang = v => a0 + sweep * clamp(v, 0, 1);
    g.fillStyle = 'rgba(6,9,16,0.62)'; g.beginPath(); g.arc(cx, cy, R + 14, 0, 7); g.fill();
    g.lineWidth = 16; g.lineCap = 'butt';
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(cx, cy, R, ang(0), ang(1)); g.stroke();
    g.strokeStyle = '#ff2e4a'; g.beginPath(); g.arc(cx, cy, R, ang(0.9), ang(1)); g.stroke();
    // launch zone while staging
    if (!P.launched) {
      const z0 = (this.ideal * 0.93) / P.s.redline, z1 = (this.ideal * 1.04) / P.s.redline;
      g.strokeStyle = '#27e86a'; g.lineWidth = 22; g.beginPath(); g.arc(cx, cy, R, ang(z0), ang(z1)); g.stroke();
    } else if (this.trans === 'manual') {
      g.strokeStyle = 'rgba(255,200,61,0.9)'; g.lineWidth = 8; g.beginPath(); g.arc(cx, cy, R - 14, ang(0.9), ang(0.995)); g.stroke();
    }
    // ticks
    const maxK = P.s.redline / 1000, step = P.s.isEV ? 4 : 1;
    g.lineWidth = 2.5; g.fillStyle = '#c8d2ee'; g.font = '600 22px Chakra Petch, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k <= maxK; k += step) {
      const a = ang(k / maxK), x0 = cx + Math.cos(a) * (R - 22), y0 = cy + Math.sin(a) * (R - 22), x1 = cx + Math.cos(a) * (R - 36), y1 = cy + Math.sin(a) * (R - 36);
      g.strokeStyle = k / maxK > 0.9 ? '#ff6a7e' : '#c8d2ee'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      if (Number.isInteger(k) && (k % (P.s.isEV ? 4 : 1) === 0)) g.fillText(k, cx + Math.cos(a) * (R - 58), cy + Math.sin(a) * (R - 58));
    }
    // needle
    const a = ang(u), jit = P.limiter ? (Math.random() - 0.5) * 0.05 : 0;
    g.save(); g.translate(cx, cy); g.rotate(a + jit); g.fillStyle = P.limiter ? '#ff2e4a' : '#22e6ff';
    g.shadowColor = g.fillStyle; g.shadowBlur = 16; g.beginPath(); g.moveTo(-18, -4); g.lineTo(R - 8, -2); g.lineTo(R - 8, 2); g.lineTo(-18, 4); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#0b1020'; g.beginPath(); g.arc(cx, cy, 18, 0, 7); g.fill(); g.strokeStyle = '#22e6ff'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#8c98b8'; g.font = '600 16px Chakra Petch, Arial'; g.fillText(P.s.isEV ? 'x1000 RPM · EV' : 'x1000 RPM', cx, cy + R * 0.62);
  }
  msg(text, cls = '') { const el = $('h-msg'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'show ' + cls; }
  msgClear() { const el = $('h-msg'); el.className = ''; el.textContent = ''; this.treeDom(0); }
  hint(t) { const h = $('h-hint'); h.textContent = t; h.classList.toggle('on', !!t); }
  toastCam() { this.g.toast('CAMERA · ' + CAM_NAMES[this.camMode]); }
  vib(p) { if (this.S.haptics && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* unsupported */ } } }
  setPaused(v) { this.paused = v; if (v) Audio.stopEngines(); else Audio.startEngines(this.car, !!this.om); }

  dispose() {
    this.disposed = true; Audio.stopEngines();
    this.world.dispose();
    [this.pm, this.om].forEach(m => m && m.dispose());
    this.smoke && this.smoke.forEach(e => e.s.material.dispose()); this.flames && this.flames.forEach(f => f.material.dispose());
    this.scene.clear(); $('speedfx').className = '';
  }
}
