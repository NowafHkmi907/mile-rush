// MILE RUSH — computer-controlled opponent. Pure logic (no DOM) so it can be unit-tested.
export class AIDriver {
  constructor(veh, diff, mu) {
    this.v = veh; this.diff = diff;
    const [a, b] = diff.react;
    this.react = a + Math.random() * (b - a);
    const ideal = veh.idealLaunchRpm(mu);
    const err = diff.launchErr;
    this.launchRpm = ideal * (1 - err * Math.random() * 0.9 + (Math.random() < 0.25 ? err * 0.45 : 0));
    this.nitroAt = 0.8 + Math.random() * 2.4;
    this.perfectP = Math.max(0.1, 1 - diff.shiftErr * 3.5);
    this.launched = false;
    this.pickShift();
    this.reactionShown = this.react;
  }
  pickShift() {
    const r = Math.random();
    if (r < this.perfectP) this.shiftU = 0.925 + Math.random() * 0.06;          // perfect window
    else if (r < this.perfectP + (1 - this.perfectP) * 0.55) this.shiftU = 0.74 + Math.random() * 0.15;   // early
    else this.shiftU = 0.998;                                                    // late: bounces the limiter
  }
  /** tg = seconds since the green light */
  update(tg, env) {
    const v = this.v;
    if (!this.launched) {
      if (tg >= this.react) { v.launch(this.launchRpm); this.launched = true; v.throttle = 1; }
      return;
    }
    v.throttle = 1;
    v.nitroOn = v.t >= this.nitroAt && v.nitroLeft > 0;
    if (v.s.gears.length > 1 && v.rpm >= v.s.redline * this.shiftU) { if (v.upshift(false)) this.pickShift(); }
  }
}
