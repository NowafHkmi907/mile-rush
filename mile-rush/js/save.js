// MILE RUSH — persistent save data (localStorage, with an in-memory fallback).
import { SAVE_KEY } from './data.js';

const DEFAULTS = () => ({
  v: 1,
  credits: 2500,
  owned: { pico: true },
  selected: 'pico',
  tune: {},                 // carId -> { engine:n, ... }
  look: {},                 // carId -> { color, finish, rim, tint, glow, glowOn }
  career: {},               // cupId -> { round: 0..3 }
  best: {},                 // `${track}|${dist}` -> { et, car }
  ghosts: {},               // `${track}|${dist}|${car}` -> { et, s: [x every 0.1s] }
  stats: { races: 0, wins: 0, perfectLaunch: 0, perfectShifts: 0, km: 0 },
  settings: {
    units: 'kmh', trans: 'auto', layout: 'standard', haptics: true,
    sfx: 0.8, music: 0.35, quality: 'auto', cam: 0, assist: true, showFps: false,
  },
});

let data, mem = null;
function read() { try { return localStorage.getItem(SAVE_KEY); } catch (e) { return mem; } }
function write(s) { try { localStorage.setItem(SAVE_KEY, s); } catch (e) { mem = s; } }

export const Save = {
  get d() { return data; },
  load() {
    const d = DEFAULTS();
    try {
      const raw = read();
      if (raw) {
        const p = JSON.parse(raw);
        Object.assign(d, p);
        d.settings = Object.assign(DEFAULTS().settings, p.settings || {});
        d.stats = Object.assign(DEFAULTS().stats, p.stats || {});
      }
    } catch (e) { /* corrupt save -> defaults */ }
    data = d; return d;
  },
  persist() { try { write(JSON.stringify(data)); } catch (e) { /* storage full */ } },
  reset() { data = DEFAULTS(); this.persist(); },
  tuneOf(id) { return data.tune[id] || (data.tune[id] = {}); },
  lookOf(id, car) { return data.look[id] || (data.look[id] = { color: car.color, finish: car.finish, rim: '#c9ced6', tint: 1, glow: '#00f0ff', glowOn: false }); },
};
