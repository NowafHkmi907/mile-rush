// MILE RUSH — menus: quick race, career, garage, settings, credits, result.
import { CARS, PARTS, partCost, TRACKS, trackById, DISTANCES, DIFFICULTY, CAREER, SWATCHES, FINISHES, GLOW_COLORS, CREDITS, carById } from './data.js';
import { buildSpec, simulate } from './physics.js';
import { Save } from './save.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');
const FRONT = ['menu', 'quick', 'career', 'garage', 'settings', 'credits'];

export function createUI(game) {
  const S = () => Save.d;
  const st = { quick: { track: 'dunes', dist: 402, diff: 'normal', mode: 'ai' }, gi: 0, tab: 'tune', cur: 'boot' };

  /* ---------- screen switching ---------- */
  function show(name) {
    st.cur = name;
    document.querySelectorAll('.screen').forEach(s => { if (!['loading', 'result', 'pause'].includes(s.id)) s.classList.toggle('on', s.id === name); });
    ['quick', 'career', 'settings', 'credits'].forEach(n => $(n).classList.toggle('solid', true));
    document.body.classList.toggle('racing', name === 'hud');
    $('vignette').style.display = name === 'hud' ? 'none' : '';
    if (FRONT.includes(name)) game.setMode('front', name);
    wallet();
    if (name === 'menu') renderMenu();
    if (name === 'quick') renderQuick();
    if (name === 'career') renderCareer();
    if (name === 'garage') { renderGarage(); }
    if (name === 'settings') renderSettings();
    if (name === 'credits') renderCredits();
    Audio.music(FRONT.includes(name) && S().settings.music > 0);
  }
  const wallet = () => document.querySelectorAll('[data-wallet]').forEach(e => e.textContent = fmt(S().credits));
  function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => e.classList.remove('on'), 1600); }
  const selCar = () => carById(S().selected);

  /* ---------- menu ---------- */
  function renderMenu() {
    const c = selCar(); $('menu-car').textContent = c.name;
    const spec = buildSpec(c, Save.tuneOf(c.id));
    $('menu-car-sub').textContent = `${c.cls} · ${Math.round(spec.hp)} HP · ${c.drive}`;
    const done = CAREER.filter(cp => (S().career[cp.id] || {}).round >= 3).length;
    $('menu-career-sub').textContent = `${done}/${CAREER.length} cups complete`;
    game.showroomShow(c);
  }

  /* ---------- quick race ---------- */
  const seg = (el, items, cur, fn) => {
    el.innerHTML = items.map(i => `<button data-v="${i.v}" class="${String(i.v) === String(cur) ? 'on' : ''}">${i.t}</button>`).join('');
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; Audio.tick(); fn(b.dataset.v); };
  };
  function renderQuick() {
    const q = st.quick;
    $('q-tracks').innerHTML = TRACKS.map(t => {
      const best = S().best[`${t.id}|${q.dist}`];
      return `<button class="card ${t.id === q.track ? 'on' : ''}" data-t="${t.id}" style="background:linear-gradient(160deg,${t.sky.top},${t.sky.mid} 62%,${t.sky.bot})"><b>${t.name}</b><small>${t.sub}</small><span class="chip">GRIP ${Math.round(t.grip * 100)}%${best ? ' · BEST ' + best.et.toFixed(2) : ''}</span></button>`;
    }).join('');
    $('q-tracks').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { Audio.tick(); q.track = b.dataset.t; renderQuick(); } };
    seg($('q-dist'), DISTANCES.map(d => ({ v: d.m, t: d.label })), q.dist, v => { q.dist = +v; renderQuick(); });
    seg($('q-diff'), Object.entries(DIFFICULTY).map(([k, d]) => ({ v: k, t: d.label })), q.diff, v => { q.diff = v; renderQuick(); });
    seg($('q-mode'), [{ v: 'ai', t: 'VS RIVAL' }, { v: 'ghost', t: 'GHOST' }], q.mode, v => { q.mode = v; renderQuick(); });
    const c = selCar(), gh = S().ghosts[`${q.track}|${q.dist}|${c.id}`];
    $('q-car').innerHTML = `<b>${c.name}</b><small>${c.cls} · ${c.drive}</small>` + (q.mode === 'ghost' ? `<small>${gh ? 'Ghost: ' + gh.et.toFixed(2) + ' s' : 'No ghost yet - run once to create it'}</small>` : '');
    $('q-start').onclick = () => { Audio.init(); game.startRace({ trackId: q.track, dist: q.dist, diffId: q.diff, mode: q.mode, carId: c.id }); };
  }

  /* ---------- career ---------- */
  function renderCareer() {
    $('c-list').innerHTML = CAREER.map((cp, i) => {
      const t = trackById(cp.track), done = (S().career[cp.id] || {}).round || 0;
      const locked = i > 0 && ((S().career[CAREER[i - 1].id] || {}).round || 0) < 3;
      const rounds = cp.rounds.map((r, k) => `<div class="rd ${k < done ? 'done' : k === done ? 'now' : ''}"><span>${k < done ? '✓ ' : ''}${r.label} · ${DISTANCES.find(d => d.m === r.dist).label}</span><span>${DIFFICULTY[r.diff].label} · ${fmt(r.reward)}</span></div>`).join('');
      const label = locked ? 'LOCKED' : done >= 3 ? 'REPLAY FINAL' : `START ${cp.rounds[done].label}`;
      return `<div class="cup ${locked ? 'locked' : ''}" style="background:linear-gradient(160deg,${t.sky.top}cc,${t.sky.mid}99 60%,rgba(8,12,22,.9))"><h4>${cp.name}</h4><small>${t.name}</small><div class="rounds">${rounds}</div><button class="btn ${locked ? 'off' : 'primary'}" data-cup="${i}">${label}</button></div>`;
    }).join('');
    $('c-list').onclick = e => {
      const b = e.target.closest('[data-cup]'); if (!b) return;
      const cp = CAREER[+b.dataset.cup], done = (S().career[cp.id] || {}).round || 0, ri = Math.min(done, 2), r = cp.rounds[ri];
      Audio.init();
      game.startRace({ trackId: cp.track, dist: r.dist, diffId: r.diff, mode: 'ai', carId: S().selected, career: { cup: cp, round: ri } });
    };
  }

  /* ---------- garage ---------- */
  const garageCar = () => CARS[st.gi];
  function estimate(car) {
    const sp = buildSpec(car, Save.tuneOf(car.id));
    const a = simulate(sp, 402, 1), top = simulate(sp, 1609, 1, { nitro: false }).top;
    return { sp, et: a.et, t100: a.t100, top, trap: a.trap };
  }
  function renderGarage() {
    const car = garageCar(), owned = !!S().owned[car.id];
    $('g-name').textContent = car.name; $('g-cls').textContent = `${car.cls} · ${car.drive} · ${car.engine === 'ev' ? 'ELECTRIC' : car.engine === 'turbo' ? 'TURBO' : 'NATURALLY ASPIRATED'}`;
    const e = estimate(car), sp = e.sp;
    const bar = (n, v, txt) => `<div class="stat"><div><span>${n}</span><span>${txt}</span></div><i><u style="width:${Math.min(100, Math.max(4, v * 100)).toFixed(0)}%"></u></i></div>`;
    $('g-stats').innerHTML = bar('POWER', sp.hp / 1100, Math.round(sp.hp) + ' HP') + bar('GRIP', sp.grip / 1.6, (sp.grip * 100).toFixed(0)) + bar('WEIGHT', 1 - sp.kg / 3200, fmt(sp.kg) + ' KG') + bar('NITRO', sp.nitroSec / 7, sp.nitroSec.toFixed(1) + ' S');
    const mph = S().settings.units === 'mph';
    $('g-est').innerHTML = `<div>0-100 KM/H<b>${e.t100.toFixed(1)} s</b></div><div>¼ MILE<b>${e.et.toFixed(2)} s</b></div><div>TRAP SPEED<b>${Math.round(e.trap * (mph ? 0.6214 : 1))} ${mph ? 'MPH' : 'KM/H'}</b></div><div>TOP SPEED<b>${Math.round(e.top * (mph ? 0.6214 : 1))}</b></div>`;
    const act = $('g-action'); const sel = S().selected === car.id;
    if (!owned) { const need = car.price - S().credits; act.textContent = need > 0 ? `NEED ${fmt(need)} MORE` : `BUY  ·  ${fmt(car.price)}`; act.className = 'btn big ' + (need > 0 ? 'off' : 'hot'); }
    else if (sel) { act.textContent = 'SELECTED ✓'; act.className = 'btn big off'; }
    else { act.textContent = 'SELECT'; act.className = 'btn big primary'; }
    act.onclick = () => {
      if (!owned) { if (S().credits < car.price) return; S().credits -= car.price; S().owned[car.id] = true; S().selected = car.id; Save.persist(); Audio.ok(); toast('PURCHASED ' + car.name); }
      else { S().selected = car.id; Save.persist(); Audio.ok(); }
      wallet(); renderGarage();
    };
    game.showroomShow(car).then(() => { if (st.cur === 'garage') renderGarageBody(); });
    renderGarageBody();
    document.querySelectorAll('#g-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
  }
  function renderGarageBody() {
    const car = garageCar(), owned = !!S().owned[car.id], body = $('g-body'), look = Save.lookOf(car.id, car);
    if (!owned) { body.innerHTML = `<div class="lock">🔒 Buy this car to upgrade and customise it.</div><div class="note">Price: ${fmt(car.price)} credits. Win races to earn more.</div>`; return; }
    if (st.tab === 'tune') {
      const tune = Save.tuneOf(car.id);
      body.innerHTML = PARTS.filter(p => !(car.engine === 'na' && p.id === 'induct' && false)).map(p => {
        const lv = tune[p.id] || 0, max = lv >= p.max, cost = partCost(p, lv);
        const name = car.engine === 'ev' && p.evName ? p.evName : p.id === 'induct' && car.engine === 'na' ? 'SUPERCHARGER' : p.name;
        return `<div class="part ${max ? 'maxed' : ''}"><div class="info"><b>${name}</b><small>${p.desc}</small><div class="pips">${Array.from({ length: p.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div><button class="btn ${max ? 'off' : S().credits >= cost ? 'primary' : 'off'}" data-part="${p.id}">${max ? 'MAX' : fmt(cost)}</button></div>`;
      }).join('') + `<div class="note">Every upgrade changes the real simulation: power, grip, shift speed, weight, nitro and drag all matter on the strip.</div>`;
      body.onclick = e => {
        const b = e.target.closest('[data-part]'); if (!b) return; const p = PARTS.find(x => x.id === b.dataset.part), lv = tune[p.id] || 0;
        if (lv >= p.max) return; const cost = partCost(p, lv); if (S().credits < cost) { toast('NOT ENOUGH CREDITS'); return; }
        S().credits -= cost; tune[p.id] = lv + 1; Save.persist(); Audio.ok(); wallet(); renderGarage();
      };
    } else if (st.tab === 'paint') {
      const hasRim = game.showroom.model && game.showroom.model.rimMats.length > 0;
      body.innerHTML = `<h3 style="margin:0 0 8px;font-size:12px;letter-spacing:.3em;color:var(--cyan)">BODY COLOUR</h3><div class="sw" id="sw-body">${SWATCHES.map(c => `<button style="background:${c}" data-c="${c}" class="${look.color.toLowerCase() === c ? 'on' : ''}"></button>`).join('')}<input type="color" id="sw-custom" value="${look.color}"></div>
        <h3 style="margin:0 0 8px;font-size:12px;letter-spacing:.3em;color:var(--cyan)">FINISH</h3><div class="seg" id="sg-fin"></div>
        ${hasRim ? `<h3 style="margin:16px 0 8px;font-size:12px;letter-spacing:.3em;color:var(--cyan)">WHEELS</h3><div class="sw" id="sw-rim">${['#c9ced6', '#101114', '#ffc400', '#ff5a2a', '#22e6ff', '#e53935', '#f4f1e8'].map(c => `<button style="background:${c}" data-r="${c}" class="${look.rim === c ? 'on' : ''}"></button>`).join('')}</div>` : '<div class="note">This model keeps its original wheels.</div>'}`;
      seg($('sg-fin'), FINISHES.map(f => ({ v: f.id, t: f.name })), look.finish, v => { look.finish = v; Save.persist(); game.showroomLook(car); renderGarageBody(); });
      $('sw-body').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; look.color = b.dataset.c; Save.persist(); game.showroomLook(car); renderGarageBody(); };
      $('sw-custom').oninput = e => { look.color = e.target.value; game.showroomLook(car); };
      $('sw-custom').onchange = () => { Save.persist(); renderGarageBody(); };
      if (hasRim) $('sw-rim').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; look.rim = b.dataset.r; Save.persist(); game.showroomLook(car); renderGarageBody(); };
    } else {
      body.innerHTML = `<h3 style="margin:0 0 8px;font-size:12px;letter-spacing:.3em;color:var(--cyan)">WINDOW TINT</h3><div class="seg" id="sg-tint"></div>
        <h3 style="margin:16px 0 8px;font-size:12px;letter-spacing:.3em;color:var(--cyan)">UNDERGLOW</h3><div class="seg" id="sg-glow"></div>
        <div class="sw" id="sw-glow" style="margin-top:12px">${GLOW_COLORS.map(c => `<button style="background:${c}" data-g="${c}" class="${look.glow === c ? 'on' : ''}"></button>`).join('')}</div>
        <div class="note">Underglow shows on the strip too. Night tracks make it pop.</div>`;
      seg($('sg-tint'), [{ v: 0, t: 'LIGHT' }, { v: 1, t: 'MEDIUM' }, { v: 2, t: 'DARK' }, { v: 3, t: 'LIMO' }], look.tint, v => { look.tint = +v; Save.persist(); game.showroomLook(car); renderGarageBody(); });
      seg($('sg-glow'), [{ v: 0, t: 'OFF' }, { v: 1, t: 'ON' }], look.glowOn ? 1 : 0, v => { look.glowOn = v === '1'; Save.persist(); game.showroomLook(car); renderGarageBody(); });
      $('sw-glow').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; look.glow = b.dataset.g; look.glowOn = true; Save.persist(); game.showroomLook(car); renderGarageBody(); };
    }
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    const s = S().settings;
    const row = (label, id) => `<div class="row"><span>${label}</span><div class="seg" id="${id}"></div></div>`;
    $('s-body').innerHTML = row('UNITS', 'st-units') + row('TRANSMISSION', 'st-trans') + row('TOUCH LAYOUT', 'st-layout') + row('LAUNCH ASSIST', 'st-assist') + row('HAPTICS', 'st-hap') + row('DEFAULT CAMERA', 'st-cam') + row('GRAPHICS', 'st-q') + row('FPS COUNTER', 'st-fps') +
      `<div class="row"><span>SOUND EFFECTS</span><input type="range" id="st-sfx" min="0" max="1" step="0.05" value="${s.sfx}"></div><div class="row"><span>MUSIC</span><input type="range" id="st-mus" min="0" max="1" step="0.05" value="${s.music}"></div>
      <div class="row"><span>SAVE DATA</span><button class="btn hot" id="st-reset">RESET PROGRESS</button></div>
      <p class="note"><b style="color:var(--cyan)">CONTROLS</b> — Keyboard: <b>↑ / W / Space</b> gas · <b>E / →</b> shift up · <b>Q / ←</b> shift down · <b>N / Shift / ↓</b> nitro · <b>C</b> camera · <b>R</b> restart · <b>Esc</b> pause. Gamepad: <b>RT</b> gas · <b>RB / A</b> shift up · <b>LB</b> down · <b>X / LT</b> nitro · <b>Y</b> camera.<br>
      <b style="color:var(--cyan)">HOW TO LAUNCH</b> — Hold gas during staging and keep the needle inside the green zone when the light turns green. Perfect launches and perfect shifts (gold arc) pay bonus credits.<br>
      <b style="color:var(--cyan)">LAYOUTS</b> — Standard: all buttons. Left-handed: mirrored. One-thumb: gas + nitro only, automatic gearbox.</p>`;
    const set = (k, fn) => v => { s[k] = fn ? fn(v) : v; Save.persist(); Audio.tick(); apply(); renderSettings(); };
    seg($('st-units'), [{ v: 'kmh', t: 'KM/H' }, { v: 'mph', t: 'MPH' }], s.units, set('units'));
    seg($('st-trans'), [{ v: 'auto', t: 'AUTO' }, { v: 'manual', t: 'MANUAL' }], s.trans, set('trans'));
    seg($('st-layout'), [{ v: 'standard', t: 'STANDARD' }, { v: 'lefty', t: 'LEFT-HANDED' }, { v: 'simple', t: 'ONE-THUMB' }], s.layout, set('layout'));
    seg($('st-assist'), [{ v: 1, t: 'ON' }, { v: 0, t: 'OFF' }], s.assist ? 1 : 0, set('assist', v => v === '1'));
    seg($('st-hap'), [{ v: 1, t: 'ON' }, { v: 0, t: 'OFF' }], s.haptics ? 1 : 0, set('haptics', v => v === '1'));
    seg($('st-cam'), [{ v: 0, t: 'CHASE' }, { v: 1, t: 'HOOD' }, { v: 2, t: 'FAR' }, { v: 3, t: 'SIDE' }], s.cam, set('cam', v => +v));
    seg($('st-q'), [{ v: 'auto', t: 'AUTO' }, { v: 'low', t: 'LOW' }, { v: 'med', t: 'MED' }, { v: 'high', t: 'HIGH' }], s.quality, set('quality'));
    seg($('st-fps'), [{ v: 0, t: 'OFF' }, { v: 1, t: 'ON' }], s.showFps ? 1 : 0, set('showFps', v => v === '1'));
    $('st-sfx').oninput = e => { s.sfx = +e.target.value; Audio.setVolumes(s.sfx, s.music); }; $('st-sfx').onchange = () => Save.persist();
    $('st-mus').oninput = e => { s.music = +e.target.value; Audio.setVolumes(s.sfx, s.music); Audio.music(s.music > 0); }; $('st-mus').onchange = () => Save.persist();
    $('st-reset').onclick = () => { if (confirm('Erase all MILE RUSH progress on this device?')) { Save.reset(); game.showroom.carId = null; apply(); wallet(); toast('PROGRESS RESET'); renderSettings(); } };
  }
  function apply() { game.applySettings(); }

  /* ---------- credits ---------- */
  function renderCredits() {
    $('cr-body').innerHTML = CREDITS.map(([a, b]) => `<div class="cr-row"><b>${a}</b><span>${b}</span></div>`).join('') +
      `<p class="note">MILE RUSH is an original game. All gameplay code, physics, audio synthesis and interface were written from scratch with Three.js. Vehicle models are third-party works licensed under Creative Commons Attribution 4.0 (CC BY 4.0) and credited above; car names inside the game are fictional. Ground and road surfaces are CC0 by Poly Haven.</p>`;
  }

  /* ---------- result ---------- */
  function showResult(res) {
    const mph = S().settings.units === 'mph', k = mph ? 0.621371 : 1, u = mph ? 'MPH' : 'KM/H';
    const t = $('r-title'); t.textContent = res.ghostMode ? (res.win ? 'GHOST BEATEN' : 'GHOST WINS') : res.win ? 'VICTORY' : 'DEFEAT'; t.className = 'res-title ' + (res.win ? 'win' : 'lose');
    $('r-sub').textContent = `${res.track.name} · ${DISTANCES.find(d => d.m === res.dist)?.label || res.dist + ' m'} · vs ${res.oppName}`;
    const cell = (l, v, c = '') => `<div>${l}<b class="${c}">${v}</b></div>`;
    const dEt = res.o ? res.p.et - res.o.et : 0;
    $('r-grid').innerHTML = cell('ELAPSED TIME', res.p.et.toFixed(3) + ' s', res.newBest ? 'good' : '') + cell('TRAP SPEED', Math.round(res.p.trap * k) + ' ' + u) + cell('REACTION', res.p.react.toFixed(3) + ' s', res.p.react > 0.25 ? 'bad' : '') +
      cell('LAUNCH', res.launch ? res.launch.label.replace(' LAUNCH', '') : '—', res.launch && res.launch.perfect ? 'good' : '') + cell('PERFECT SHIFTS', `${res.perfectShifts} / ${res.shifts}`) +
      (res.o ? cell(res.ghostMode ? 'GHOST TIME' : 'RIVAL TIME', res.o.et.toFixed(3) + ' s', dEt > 0 ? 'bad' : 'good') : '') + (res.newBest ? cell('RECORD', 'NEW BEST!', 'good') : '');
    $('r-rewards').innerHTML = res.rows.map(([a, b]) => `<div><span>${a}</span><span>+${fmt(b)}</span></div>`).join('') + `<div class="tot"><span>TOTAL</span><span>+${fmt(res.total)} CR</span></div>`;
    const btns = [];
    if (res.cfg.career && res.win && res.career && !res.career.cleared) btns.push(`<button class="btn primary" data-res="next">NEXT ROUND</button>`);
    else if (res.cfg.career && res.win && res.career && res.career.cleared) btns.push(`<button class="btn primary" data-res="career">CUP COMPLETE · CAREER</button>`);
    btns.push(`<button class="btn ${res.win ? '' : 'primary'}" data-res="retry">${res.win ? 'RACE AGAIN' : 'RETRY'}</button><button class="btn" data-res="garage">GARAGE</button><button class="btn" data-res="menu">MENU</button>`);
    $('r-btns').innerHTML = btns.join('');
    $('r-btns').onclick = e => { const b = e.target.closest('[data-res]'); if (!b) return; Audio.tick(); game.resultAction(b.dataset.res, res); };
    $('result').classList.add('on'); wallet();
  }

  /* ---------- static wiring ---------- */
  function init() {
    document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { Audio.init(); Audio.tick(); show(b.dataset.go); }));
    $('g-prev').onclick = () => { st.gi = (st.gi + CARS.length - 1) % CARS.length; Audio.tick(); renderGarage(); };
    $('g-next').onclick = () => { st.gi = (st.gi + 1) % CARS.length; Audio.tick(); renderGarage(); };
    $('g-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; st.tab = b.dataset.tab; Audio.tick(); document.querySelectorAll('#g-tabs button').forEach(x => x.classList.toggle('on', x === b)); renderGarageBody(); game.showroom.setZoom(st.tab === 'paint' ? 0.85 : 1); };
    st.gi = Math.max(0, CARS.findIndex(c => c.id === S().selected));
    document.querySelectorAll('[data-pause]').forEach(b => b.addEventListener('click', () => game.pauseAction(b.dataset.pause)));
  }
  return { show, init, toast, showResult, st, wallet, renderGarage, garageCar, refreshSelected() { st.gi = Math.max(0, CARS.findIndex(c => c.id === S().selected)); } };
}
