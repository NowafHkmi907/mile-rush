// MILE RUSH — fully procedural sound (Web Audio). No audio files needed.
let ctx = null, master, sfxBus, musicBus, noiseBuf, vol = { sfx: 0.8, music: 0.35 };
let player = null, rival = null, wind = null, squeal = null, musicTimer = null, musicOn = false;

function noise() {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function curve(k) { const n = 256, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }

class EngineVoice {
  constructor(kind, cyl, pan = 0, level = 1) {
    this.kind = kind; this.k = cyl / 2; this.level = level;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = pan; this.out.connect(p); p.connect(sfxBus); } else this.out.connect(sfxBus);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 1.2;
    this.shaper = ctx.createWaveShaper(); this.shaper.curve = curve(kind === 'ev' ? 0.2 : 5);
    this.o1 = ctx.createOscillator(); this.o2 = ctx.createOscillator(); this.o3 = ctx.createOscillator();
    this.o1.type = kind === 'ev' ? 'sine' : 'sawtooth'; this.o2.type = kind === 'ev' ? 'triangle' : 'square'; this.o3.type = 'sine';
    this.g1 = ctx.createGain(); this.g2 = ctx.createGain(); this.g3 = ctx.createGain();
    this.g1.gain.value = 0.5; this.g2.gain.value = kind === 'ev' ? 0.1 : 0.3; this.g3.gain.value = kind === 'ev' ? 0 : 0.45;
    this.o1.connect(this.g1); this.o2.connect(this.g2); this.o3.connect(this.g3);
    this.g1.connect(this.shaper); this.g2.connect(this.shaper); this.g3.connect(this.shaper);
    this.shaper.connect(this.lp); this.lp.connect(this.out);
    // turbo whistle
    this.tw = ctx.createOscillator(); this.tw.type = 'sine'; this.twg = ctx.createGain(); this.twg.gain.value = 0;
    this.tw.connect(this.twg); this.twg.connect(this.out);
    // intake noise
    this.ns = ctx.createBufferSource(); this.ns.buffer = noiseBuf; this.ns.loop = true;
    this.nf = ctx.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.Q.value = 0.7; this.ng = ctx.createGain(); this.ng.gain.value = 0;
    this.ns.connect(this.nf); this.nf.connect(this.ng); this.ng.connect(this.out);
    [this.o1, this.o2, this.o3, this.tw, this.ns].forEach(n => n.start());
    this.gate = 1;
  }
  update(rpm, thr, opt = {}) {
    const t = ctx.currentTime, f = Math.max(8, rpm / 60 * (this.kind === 'ev' ? 5 : this.k));
    const sm = 0.04;
    this.o1.frequency.setTargetAtTime(f, t, sm); this.o2.frequency.setTargetAtTime(f * 0.5, t, sm); this.o3.frequency.setTargetAtTime(f * 0.5, t, sm);
    const u = Math.min(1, rpm / (opt.redline || 7000));
    this.lp.frequency.setTargetAtTime(this.kind === 'ev' ? 900 + u * 5000 : 380 + u * 2600 + thr * 1400, t, sm);
    const lim = opt.limiter ? (Math.sin(t * 95) > 0 ? 1 : 0.15) : 1;
    this.out.gain.setTargetAtTime(this.level * (0.16 + 0.34 * thr + 0.14 * u) * lim * (opt.mute ? 0 : 1), t, 0.03);
    if (this.kind === 'turbo') { this.tw.frequency.setTargetAtTime(1800 + u * 4200, t, 0.08); this.twg.gain.setTargetAtTime(thr * u * u * 0.05 * (opt.nitro ? 1.5 : 1), t, 0.1); }
    else if (this.kind === 'ev') { this.tw.frequency.setTargetAtTime(f * 2, t, 0.05); this.twg.gain.setTargetAtTime(0.03 + u * 0.05, t, 0.1); }
    else this.twg.gain.setTargetAtTime(0, t, 0.1);
    this.nf.frequency.setTargetAtTime(600 + u * 2500, t, 0.1); this.ng.gain.setTargetAtTime(thr * 0.06 + (opt.nitro ? 0.12 : 0), t, 0.08);
  }
  stop() { try { [this.o1, this.o2, this.o3, this.tw, this.ns].forEach(n => n.stop()); this.out.disconnect(); } catch (e) { /* already stopped */ } }
}

export const Audio = {
  get ready() { return !!ctx; },
  init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = vol.music * 0.5; musicBus.connect(master);
    noiseBuf = noise();
    // wind + tyre squeal beds
    wind = { s: ctx.createBufferSource(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    wind.s.buffer = noiseBuf; wind.s.loop = true; wind.f.type = 'lowpass'; wind.f.frequency.value = 500; wind.g.gain.value = 0;
    wind.s.connect(wind.f); wind.f.connect(wind.g); wind.g.connect(sfxBus); wind.s.start();
    squeal = { s: ctx.createBufferSource(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    squeal.s.buffer = noiseBuf; squeal.s.loop = true; squeal.f.type = 'bandpass'; squeal.f.frequency.value = 1700; squeal.f.Q.value = 6; squeal.g.gain.value = 0;
    squeal.s.connect(squeal.f); squeal.f.connect(squeal.g); squeal.g.connect(sfxBus); squeal.s.start();
  },
  setVolumes(sfx, music) {
    vol = { sfx, music };
    if (ctx) { sfxBus.gain.setTargetAtTime(sfx, ctx.currentTime, 0.05); musicBus.gain.setTargetAtTime(music * 0.5, ctx.currentTime, 0.05); }
  },
  startEngines(car, withRival) {
    if (!ctx) return; this.stopEngines();
    const cyl = { pico: 3, brawler: 8, vanta: 4, stratos: 4, rampage: 8, kensei: 8, ridgeback: 6, aurelia: 8, voltra: 0 }[car.id] || 4;
    player = new EngineVoice(car.engine, cyl || 4, 0, 1);
    if (withRival) rival = new EngineVoice('na', 6, 0.5, 0.45);
  },
  engines(p, r, env) {
    if (!ctx) return;
    if (player && p) player.update(p.rpm, p.thr, p);
    if (rival && r) rival.update(r.rpm, r.thr, { redline: r.redline, limiter: false, nitro: r.nitro });
    const t = ctx.currentTime, v = env.speed || 0;
    wind.g.gain.setTargetAtTime(Math.min(0.35, v / 90 * 0.3), t, 0.1); wind.f.frequency.setTargetAtTime(300 + v * 9, t, 0.1);
    squeal.g.gain.setTargetAtTime(Math.min(0.22, (env.slip || 0) * 0.28), t, 0.05);
    squeal.f.frequency.setTargetAtTime(1400 + (env.slip || 0) * 900, t, 0.05);
  },
  stopEngines() { [player, rival].forEach(v => v && v.stop()); player = rival = null; if (ctx) { wind.g.gain.value = 0; squeal.g.gain.value = 0; } },
  beep(freq = 660, dur = 0.12, type = 'sine', gain = 0.3) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.02);
  },
  burst(kind) {            // shifts, blow-off, nitro kick
    if (!ctx) return; const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass';
    if (kind === 'nitro') { f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3500, t + 0.7); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); }
    else if (kind === 'shift') { f.frequency.value = 2400; f.Q.value = 2; g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); }
    else { f.frequency.value = 1200; g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); }
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 1);
  },
  tick() { this.beep(1200, 0.04, 'square', 0.08); },
  ok() { this.beep(660, 0.09, 'triangle', 0.2); setTimeout(() => this.beep(990, 0.12, 'triangle', 0.2), 80); },
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.beep(f, 0.22, 'triangle', 0.25), i * 120)); },
  lose() { [330, 262].forEach((f, i) => setTimeout(() => this.beep(f, 0.3, 'sawtooth', 0.14), i * 190)); },

  /* tiny synthwave loop for menus */
  music(on) {
    if (!ctx) return;
    if (on && !musicOn) {
      musicOn = true; let step = 0;
      const bass = [55, 55, 82.4, 55, 73.4, 73.4, 98, 73.4], arp = [220, 330, 440, 330, 293.7, 440, 587.3, 440];
      const tick = () => {
        if (!musicOn) return; const t = ctx.currentTime;
        const mk = (type, f, d, g, lp) => { const o = ctx.createOscillator(), gg = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp;
          gg.gain.setValueAtTime(g, t); gg.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(fl); fl.connect(gg); gg.connect(musicBus); o.start(t); o.stop(t + d + 0.05); };
        const i = step % 8, bar = Math.floor(step / 8) % 2;
        mk('sawtooth', bass[i] * (bar ? 1.122 : 1), 0.38, 0.5, 500);
        mk('square', arp[i] * (bar ? 1.122 : 1), 0.2, 0.12, 2200);
        if (i % 4 === 0) mk('sine', 48, 0.3, 0.9, 200);          // kick
        step++;
      };
      musicTimer = setInterval(tick, 260); tick();
    } else if (!on && musicOn) { musicOn = false; clearInterval(musicTimer); }
  },
};
