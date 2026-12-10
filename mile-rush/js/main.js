// MILE RUSH — bootstrap, main loop and glue between menus, showroom and race.
import * as THREE from 'three';
import { Save } from './save.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Showroom } from './showroom.js';
import { Race } from './race.js';
import { createUI } from './ui.js';
import { carById, CAREER } from './data.js';

const $ = id => document.getElementById(id);
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

Save.load();
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let pr = Math.min(devicePixelRatio || 1, 2), autoPr = isTouch ? Math.min(pr, 1.5) : pr, frames = 0, fpsT = 0, slow = 0;

const game = {
  renderer, input: Input, isTouch, forcedAuto: false, mode: 'boot', race: null, showroom: null, ui: null,
  quality() { const q = Save.d.settings.quality; return q === 'auto' ? (isTouch ? 'med' : 'high') : q; },
  toast: t => game.ui.toast(t),
  setMode(m, screen) { game.mode = m; if (m === 'front' && game.race) disposeRace(); },
  showroomShow(car) { return game.showroom.carId === car.id ? Promise.resolve(game.showroom.model) : game.showroom.setCar(car); },
  showroomLook(car) { game.showroom.applyLook(car); },
  applySettings() {
    const s = Save.d.settings;
    document.body.classList.toggle('lefty', s.layout === 'lefty');
    document.body.classList.toggle('simple', s.layout === 'simple');
    document.body.classList.toggle('touch', isTouch);
    $('fps').style.display = s.showFps ? 'block' : 'none';
    Audio.setVolumes(s.sfx, s.music); setPR(); resize();
  },
  async startRace(cfg) {
    $('loading').classList.add('on'); document.querySelectorAll('.screen').forEach(s => { if (s.id !== 'loading') s.classList.remove('on'); });
    Audio.music(false);
    await new Promise(r => setTimeout(r, 30));
    try {
      if (game.race) disposeRace();
      const race = new Race(game, cfg);
      await race.init((p, m) => { $('load-bar').style.width = (p * 100) + '%'; $('load-msg').textContent = m; });
      game.race = race; game.mode = 'race'; game.lastCfg = cfg;
      $('result').classList.remove('on'); $('pause').classList.remove('on');
      game.ui.show('hud'); document.body.classList.add('racing'); game.mode = 'race';
      resize(); Audio.startEngines(race.car, !!race.om);
    } catch (e) { console.error(e); game.ui.toast('Could not start race'); game.ui.show('menu'); }
    $('loading').classList.remove('on');
  },
  onRaceResult(res) { Audio.stopEngines(); setTimeout(() => { if (game.race) game.ui.showResult(res); }, 900); },
  resultAction(a, res) {
    $('result').classList.remove('on');
    if (a === 'retry') { game.race.restart(); }
    else if (a === 'next') { const cfg = game.lastCfg, cp = cfg.career.cup, d = (Save.d.career[cp.id] || {}).round || 0, r = cp.rounds[Math.min(d, 2)]; game.startRace({ ...cfg, dist: r.dist, diffId: r.diff, career: { cup: cp, round: Math.min(d, 2) } }); }
    else { disposeRace(); game.ui.refreshSelected(); game.ui.show(a === 'career' ? 'career' : a === 'garage' ? 'garage' : 'menu'); }
  },
  pauseAction(a) {
    const r = game.race; if (!r) return;
    $('pause').classList.remove('on');
    if (a === 'resume') r.setPaused(false);
    else if (a === 'restart') r.restart();
    else { disposeRace(); game.ui.show('menu'); }
  },
};
function disposeRace() { if (game.race) { Audio.stopEngines(); game.race.dispose(); game.race = null; } game.mode = 'front'; document.body.classList.remove('racing'); $('result').classList.remove('on'); $('pause').classList.remove('on'); }
function setPR() { const q = Save.d.settings.quality; pr = Math.min(devicePixelRatio || 1, q === 'low' ? 1 : q === 'med' ? 1.5 : q === 'high' ? 2 : autoPr); renderer.setPixelRatio(pr); }
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); renderer.setPixelRatio(pr);
  if (game.showroom) game.showroom.resize(w, h);
  if (game.race && game.race.camera) { game.race.camera.aspect = w / h; game.race.camera.updateProjectionMatrix(); }
  $('rotate-hint').style.display = (isTouch && h > w && game.mode === 'race') ? 'block' : 'none';
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
document.addEventListener('visibilitychange', () => { if (document.hidden && game.race && game.mode === 'race' && !game.race.paused) { game.race.setPaused(true); $('pause').classList.add('on'); } });

/* showroom drag / pinch */
let drag = null;
canvas.addEventListener('pointerdown', e => { if (game.mode === 'front') { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => { if (drag) { game.showroom.drag(e.clientX - drag.x, e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY }; } });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { if (game.mode === 'front') game.showroom.setZoom(Math.min(1.3, Math.max(0.6, game.showroom.zoom + e.deltaY * 0.0008))); }, { passive: true });

/* main loop */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  Input.poll();
  if (game.mode === 'race' && game.race) {
    const r = game.race;
    if (Input.takePause()) { if (!r.paused) { r.setPaused(true); $('pause').classList.add('on'); } else { r.setPaused(false); $('pause').classList.remove('on'); } }
    if (Input.takeRestart() && !r.paused) { $('result').classList.remove('on'); r.restart(); }
    r.update(dt);
    renderer.render(r.scene, r.camera);
  } else if (game.mode === 'front') {
    game.showroom.update(dt); renderer.render(game.showroom.scene, game.showroom.camera); Input.clearEdges();
  }
  // fps + adaptive resolution
  frames++; fpsT += dt;
  if (fpsT >= 0.5) {
    const fps = frames / fpsT; frames = 0; fpsT = 0;
    if (Save.d.settings.showFps) $('fps').textContent = Math.round(fps) + ' FPS';
    if (Save.d.settings.quality === 'auto' && game.mode !== 'boot') {
      if (fps < 40) slow++; else slow = Math.max(0, slow - 1);
      if (slow >= 3 && autoPr > 0.7) { autoPr = Math.max(0.7, autoPr - 0.15); slow = 0; setPR(); resize(); }
    }
  }
}

(async function boot() {
  game.ui = createUI(game); game.showroom = new Showroom(renderer);
  Input.init(); game.ui.init(); game.applySettings();
  game.ui.refreshSelected();
  const bar = $('boot-bar'), msg = $('boot-msg');
  bar.style.width = '30%'; msg.textContent = 'Warming up the garage…';
  try { await game.showroomShow(carById(Save.d.selected)); } catch (e) { console.error(e); }
  bar.style.width = '100%'; msg.textContent = 'Ready';
  game.mode = 'front'; resize(); requestAnimationFrame(frame);
  setTimeout(() => { game.ui.show('menu'); $('boot').classList.remove('on'); }, 350);
  window.__game = game;
})();
