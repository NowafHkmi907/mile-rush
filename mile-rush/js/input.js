// MILE RUSH — unified input: keyboard, touch buttons and gamepad.
const KEYS = {
  gas:   ['ArrowUp', 'KeyW', 'Space'],
  nitro: ['KeyN', 'ShiftLeft', 'ShiftRight', 'ArrowDown', 'KeyS'],
  up:    ['KeyE', 'ArrowRight', 'KeyD'],
  down:  ['KeyQ', 'ArrowLeft', 'KeyA'],
};
export const Input = {
  gas: 0, nitro: false,
  _keys: new Set(), _touch: { gas: false, nitro: false }, _pad: { gas: 0, nitro: false },
  _up: false, _down: false, _cam: false, _pause: false, _restart: false, _padPrev: {},
  init() {
    addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this._keys.add(e.code);
      if (KEYS.up.includes(e.code)) this._up = true;
      if (KEYS.down.includes(e.code)) this._down = true;
      if (e.code === 'KeyC') this._cam = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this._pause = true;
      if (e.code === 'KeyR') this._restart = true;
    });
    addEventListener('keyup', e => this._keys.delete(e.code));
    addEventListener('blur', () => { this._keys.clear(); this._touch.gas = this._touch.nitro = false; });
    const hold = (id, fn) => {
      const el = document.getElementById(id); if (!el) return;
      const on = e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } el.classList.add('press'); fn(true); };
      const off = e => { e.preventDefault(); el.classList.remove('press'); fn(false); };
      el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
      el.addEventListener('contextmenu', e => e.preventDefault());
    };
    hold('t-gas', v => this._touch.gas = v);
    hold('t-nitro', v => this._touch.nitro = v);
    hold('t-shift', v => { if (v) this._up = true; });
    hold('t-down', v => { if (v) this._down = true; });
    document.getElementById('h-pause').addEventListener('pointerdown', e => { e.preventDefault(); this._pause = true; });
    document.getElementById('h-cam').addEventListener('pointerdown', e => { e.preventDefault(); this._cam = true; });
  },
  poll() {
    const k = this._keys, any = list => list.some(c => k.has(c));
    // gamepad
    let gas = 0, nitro = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const b = i => p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0;
      gas = Math.max(gas, b(7));
      nitro = nitro || b(2) > 0.5 || b(6) > 0.5;
      const edge = (i, name, fn) => { const now = b(i) > 0.5; if (now && !this._padPrev[name]) fn(); this._padPrev[name] = now; };
      edge(5, 'rb', () => { this._up = true; }); edge(0, 'a', () => { this._up = true; });
      edge(4, 'lb', () => { this._down = true; }); edge(3, 'y', () => { this._cam = true; }); edge(9, 'start', () => { this._pause = true; });
    }
    this.gas = Math.max(any(KEYS.gas) ? 1 : 0, this._touch.gas ? 1 : 0, gas);
    this.nitro = any(KEYS.nitro) || this._touch.nitro || nitro;
  },
  takeUp() { const v = this._up; this._up = false; return v; },
  takeDown() { const v = this._down; this._down = false; return v; },
  takeCam() { const v = this._cam; this._cam = false; return v; },
  takePause() { const v = this._pause; this._pause = false; return v; },
  takeRestart() { const v = this._restart; this._restart = false; return v; },
  clearEdges() { this._up = this._down = this._cam = this._pause = this._restart = false; },
};
