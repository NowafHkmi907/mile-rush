// MILE RUSH — straight-line drivetrain simulation (original implementation).
// Units: SI (m, s, kg, N). rpm in revolutions/minute.

const G = 9.81, RHO = 1.2, TWO_PI = Math.PI * 2;
const HP = 745.7;

/* normalised torque curves  [u = rpm/redline, t] */
const CURVES = {
  na:    [[0,.45],[.14,.58],[.3,.82],[.5,.96],[.68,1],[.85,.94],[1,.80]],
  turbo: [[0,.10],[.14,.18],[.3,.62],[.42,.96],[.6,1],[.8,.9],[1,.74]],
  ev:    [[0,1],[.25,1],[.4,.625],[.6,.417],[.8,.3125],[1,.25]],
};
function curveAt(pts, u) {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) {
    const [u0, t0] = pts[i-1], [u1, t1] = pts[i];
    return t0 + (t1 - t0) * (u - u0) / (u1 - u0);
  }
  return pts[pts.length-1][1];
}

/* ---- tuning -> final spec ---- */
export function buildSpec(car, tune = {}) {
  const t = k => tune[k] || 0;
  const hp   = car.hp * (1 + 0.065*t('engine') + 0.085*t('induct'));
  const kg   = car.kg * (1 - 0.035*t('weight'));
  const grip = car.grip * (1 + 0.035*t('tires'));
  const cdA  = car.cdA * (1 - 0.04*t('aero'));
  const shiftTime = [0.30,0.25,0.20,0.16,0.12][t('gearbox')];
  const nitroSec  = car.nitro + 0.8*t('nitro');
  const nitroPow  = 0.28 + 0.03*t('nitro');
  return {
    id: car.id, hp, kg, grip, cdA, shiftTime, nitroSec, nitroPow,
    drive: car.drive, engine: car.engine, redline: car.redline, idle: car.idle,
    gears: car.gears, final: car.final, wheelR: car.wheelR, wf: car.wf,
    isEV: car.engine === 'ev',
  };
}

export class Vehicle {
  constructor(spec) {
    this.s = spec;
    this.curve = CURVES[spec.engine];
    // normalise so that max over rpm of (torque * omega) equals rated power
    let best = 0;
    const top = spec.redline;
    for (let r = Math.max(spec.idle, 500); r <= top; r += top / 200) {
      const p = curveAt(this.curve, r / top) * r * TWO_PI / 60;
      if (p > best) best = p;
    }
    this.tScale = spec.hp * HP / best;                 // N·m at curve==1
    this.reset();
  }
  reset() {
    this.x = 0; this.v = 0; this.a = 0;
    this.gear = 0;                  // index into gears
    this.rpm = this.s.idle || 0;
    this.shiftT = 0;                // >0 while clutch is out
    this.boostT = 0;                // perfect-shift torque bonus timer
    this.nitroLeft = this.s.nitroSec;
    this.nitroOn = false;
    this.throttle = 0;
    this.launched = false;
    this.launchRpm = 0;
    this.slip = 0;                  // 0..1 wheelspin amount (for smoke/sound)
    this.limiter = false;
    this.lastShift = null;          // {quality, rpm}
    this.t = 0;
  }
  get ratio() { return this.s.gears[this.gear] * this.s.final; }
  /** engine rpm implied by wheel speed in current gear */
  get wheelRpm() { return this.v / this.s.wheelR * this.ratio * 60 / TWO_PI; }
  torqueAt(rpm) { return curveAt(this.curve, Math.min(rpm, this.s.redline) / this.s.redline) * this.tScale; }

  /** best launch rpm (highest rpm in 1st gear that doesn't overpower the tyres) */
  idealLaunchRpm(mu = 1) {
    const s = this.s, ratio = s.gears[0] * s.final;
    const fmax = this.tractionLimit(0.45 * G * mu, mu);
    if (s.isEV) return s.redline * 0.12;
    let pick = s.idle + 600;
    for (let r = s.idle + 300; r <= s.redline * 0.9; r += 50) {
      const f = this.torqueAt(r) * ratio * 0.9 / s.wheelR;
      if (f <= fmax * 1.02) pick = r;
    }
    return pick;
  }
  tractionLimit(acc, mu) {
    const s = this.s, m = s.kg;
    const lt = 0.2;                                       // h / wheelbase
    let n;
    if (s.drive === 'AWD') n = m * G;
    else if (s.drive === 'RWD') n = m * G * s.wf + m * acc * lt;
    else n = m * G * (1 - s.wf) - m * acc * lt * 0.8;
    return Math.max(n, 0.1 * m * G) * mu * s.grip;
  }
  /** called when the lights go green */
  launch(rpm) { this.launched = true; this.launchRpm = Math.max(rpm, this.s.idle); }

  upshift(auto = false) {
    if (this.gear >= this.s.gears.length - 1 || this.shiftT > 0 || !this.launched) return false;
    const u = this.rpm / this.s.redline;
    let q = 'ok';
    if (auto) q = 'auto';                    // the automatic gearbox is smooth but never "perfect"
    else if (u >= 0.9 && u <= 0.995) q = 'perfect'; else if (u < 0.72) q = 'early'; else if (u >= 0.995) q = 'late';
    this.gear++;
    this.shiftT = this.s.shiftTime * (q === 'early' ? 1.5 : q === 'perfect' ? 0.85 : q === 'auto' ? 1.2 : 1);
    if (q === 'perfect') this.boostT = 0.6;
    this.lastShift = { quality: q, rpm: this.rpm, auto };
    return true;
  }
  downshift() {
    if (this.gear <= 0 || this.shiftT > 0) return false;
    if (this.v / this.s.wheelR * this.s.gears[this.gear-1] * this.s.final * 60 / TWO_PI > this.s.redline * 0.98) return false;
    this.gear--; this.shiftT = this.s.shiftTime; this.lastShift = { quality:'down', rpm:this.rpm, auto:false };
    return true;
  }

  /** advance by dt. env = { mu, crr, tailwind } */
  step(dt, env = { mu:1, crr:0.015 }) {
    const s = this.s;
    if (this.shiftT > 0) this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.boostT > 0) this.boostT -= dt;

    const wheelRpm = this.wheelRpm;
    let rpm;
    if (!this.launched) {                      // staging: free-revving on a transbrake
      let target = this.throttle > 0.05 ? s.idle + (s.redline * 0.97 - s.idle) * this.throttle : s.idle;
      const rate = this.throttle > 0.05 ? s.redline * 1.5 : s.redline * 2.4;
      if (this.revCap) target = Math.min(target, this.revCap);       // launch assist
      this.rpm += Math.sign(target - this.rpm) * Math.min(Math.abs(target - this.rpm), rate * dt);
      if (s.isEV) this.rpm = Math.min(this.rpm, s.redline * 0.3);
      this.limiter = this.rpm >= s.redline * 0.965 && this.throttle > 0.05;
      return;
    }
    this.t += dt;                               // elapsed time counts from launch
    // clutch slip at launch: engine holds launchRpm until the wheels catch up
    if (this.gear === 0 && !s.isEV) rpm = Math.max(wheelRpm, this.launchRpm * (this.v < 1 ? 1 : 0.999));
    else rpm = Math.max(wheelRpm, s.idle);
    if (s.isEV) rpm = Math.max(wheelRpm, this.launchRpm * (this.v < 1 ? 1 : 0));
    this.rpm = rpm;

    let force = 0;
    this.limiter = rpm >= s.redline;
    const thr = this.throttle;
    if (this.shiftT <= 0 && thr > 0 && !this.limiter) {
      let torque = this.torqueAt(rpm) * thr;
      let mult = 1;
      if (this.nitroOn && this.nitroLeft > 0) mult += s.nitroPow;
      if (this.boostT > 0) mult += 0.05;
      force = torque * mult * this.ratio * 0.9 / s.wheelR;
    }
    // traction
    const fTrac = this.tractionLimit(this.a, env.mu);
    let spinning = false;
    if (force > fTrac) {
      this.slip = Math.min(1, (force / fTrac - 1) * 2.2 + 0.25);
      force = fTrac * 0.94;
      spinning = true;
    } else this.slip = Math.max(0, this.slip - dt * 4);

    const drag = 0.5 * RHO * s.cdA * this.v * this.v;
    const roll = env.crr * s.kg * G * (this.v > 0.2 ? 1 : 0);
    const rot = spinning ? 1.02 : 1.04 + 0.0016 * this.ratio * this.ratio * (s.isEV ? 0.5 : 1);
    this.a = (force - drag - roll) / (s.kg * rot);
    if (this.nitroOn && this.nitroLeft > 0) this.nitroLeft = Math.max(0, this.nitroLeft - dt);
    this.v = Math.max(0, this.v + this.a * dt);
    this.x += this.v * dt;
  }
  get kmh() { return this.v * 3.6; }
}

/* ---- headless run: used for stats, matchmaking and tests ---- */
export function simulate(spec, dist = 402, mu = 1, opts = {}) {
  const v = new Vehicle(spec);
  const auto = opts.shiftAt ?? 0.965;
  v.launch(v.idealLaunchRpm(mu) * (opts.launchK ?? 1));
  v.throttle = 1;
  const dt = 1 / 240; let t100 = 0, tTrap = 0, nitroTrig = opts.nitro ?? false;
  const crr = opts.crr ?? 0.015;
  let prevX = 0, topV = 0;
  while (v.x < dist && v.t < 90) {
    v.nitroOn = nitroTrig && v.t > 1.0;
    if (v.rpm >= spec.redline * auto && v.gear < spec.gears.length - 1) v.upshift(true);
    v.step(dt, { mu, crr });
    if (!t100 && v.kmh >= 100) t100 = v.t;
    topV = Math.max(topV, v.v);
    prevX = v.x;
  }
  return { et: v.t, trap: v.kmh, t100, top: topV * 3.6 };
}
/** scale hp until the car's ET equals target (used to match AI to the player) */
export function matchSpecToET(spec, dist, target, mu = 1) {
  let lo = 0.4, hi = 2.2, best = spec;
  for (let i = 0; i < 14; i++) {
    const k = (lo + hi) / 2;
    const sp = { ...spec, hp: spec.hp * k };
    const r = simulate(sp, dist, mu).et;
    best = sp;
    if (r > target) lo = k; else hi = k;
  }
  return best;
}
