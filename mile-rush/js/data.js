// MILE RUSH — static game data: cars, tuning parts, environments, career, credits.
// All values below are original game-design numbers.

export const ASSET_BASE = '../assets/';      // where the .glb files + textures live
export const SAVE_KEY = 'mileRush.save.v1';

/* ---------- CARS ---------- */
// model:  file / up axis / yaw (so the nose points +Z) / real length in metres
//         paint, glass, tyre, rim  = material-name regexes     hide = parts to remove (badges, plates…)
export const CARS = [
  { id:'pico', name:'PICO S', cls:'COMPACT', price:0,
    hp:90, kg:1020, drive:'FWD', engine:'na', redline:6800, idle:900,
    gears:[3.7,2.1,1.45,1.05,0.82], final:4.1, wheelR:0.29, cdA:0.62, grip:0.92, wf:0.40, nitro:2.2,
    model:{ file:'cars/bestune.glb', up:'z', yaw:0, L:3.0, paint:/^carpaint$/, glass:/glass/i, tyre:/^tire$/, rim:/^material$/, hide:/licplate/i },
    color:'#00b2ff', finish:'gloss' },

  { id:'brawler', name:'BRAWLER 87', cls:'CLASSIC', price:3200,
    hp:215, kg:1700, drive:'RWD', engine:'na', redline:5600, idle:800,
    gears:[2.95,1.94,1.34,1.0], final:3.08, wheelR:0.33, cdA:0.96, grip:0.9, wf:0.48, nitro:2.5,
    model:{ file:'cars/caprice.glb', up:'y', yaw:-Math.PI/2, L:5.4, paint:/^(Paint7Mtl|Paintb1Mtl)$/, glass:/^Glass1Mtl$/, tyre:/^Wheel1Mtl$/, rim:/^Hubcap1Mtl$/, hide:/^(Plateholder1Mtl|Platepart2Mtl|Meshpart4Mtl|Meshpart1Mtl|Guages1Mtl|Guages2Mtl|Meshpart3Mtl|Blue1Mtl|Thing1Mtl)$/, noMap:true },
    color:'#c8452c', finish:'gloss' },

  { id:'vanta', name:'VANTA X', cls:'CROSSOVER', price:7500,
    hp:241, kg:1620, drive:'AWD', engine:'turbo', redline:6600, idle:850,
    gears:[3.6,2.19,1.41,1.0,0.83,0.66], final:3.6, wheelR:0.34, cdA:0.84, grip:1.0, wf:0.5, nitro:2.5,
    model:{ file:'cars/x2.glb', up:'y', yaw:0, L:4.36, paint:/^Carro_Pintura$/, glass:/Vidro/i, tyre:/^Carro_Pneu$/, rim:/^Carro_Roda/, hide:/^Carro_Logos$/ },
    color:'#7d5cff', finish:'metallic' },

  { id:'stratos', name:'STRATOS C', cls:'SPORT SEDAN', price:12500,
    hp:310, kg:1650, drive:'RWD', engine:'turbo', redline:6800, idle:850,
    gears:[4.7,3.14,2.1,1.67,1.29,1.0,0.84], final:2.9, wheelR:0.335, cdA:0.7, grip:1.02, wf:0.5, nitro:2.8,
    model:{ file:'cars/w206.glb', up:'z', yaw:0, L:4.75, paint:/^w206_paint$/, glass:/glass/i, tyre:/^w206_tyr1/, hide:/badge|lettering|symbols|amg|text_01/i, fixPBR:true,
      // this export keeps every wheel variant stacked at one point: keep one set, clone it to the 4 corners
      wheelRig:{ keep:['_1','_3','_24'], drop:['_2','_140','_160'], rimMat:/color1$/, axleF:1.455, axleR:-1.405, half:0.80, clearance:0.14 } },
    color:'#16c79a', finish:'metallic' },

  { id:'rampage', name:'RAMPAGE R', cls:'MUSCLE', price:21000,
    hp:485, kg:1900, drive:'RWD', engine:'turbo', redline:6400, idle:800,
    gears:[3.62,2.19,1.54,1.0,0.8,0.64], final:3.2, wheelR:0.35, cdA:0.88, grip:1.0, wf:0.5, nitro:3.0,
    model:{ file:'cars/charger.glb', up:'y', yaw:0, L:5.04, paint:/MidnightBlue/i, glass:/glass/i, tyre:/^0137_Black$/, rim:/^0131_Silver/, hide:/^edge_color/ },
    color:'#ff7a1a', finish:'gloss' },

  { id:'kensei', name:'KENSEI GT', cls:'GT COUPE', price:32000,
    hp:480, kg:1700, drive:'RWD', engine:'na', redline:7600, idle:900,
    gears:[3.54,2.28,1.65,1.24,1.0,0.85,0.69,0.6], final:3.15, wheelR:0.345, cdA:0.72, grip:1.05, wf:0.52, nitro:3.0,
    model:{ file:'cars/lc500.glb', up:'y', yaw:0, L:4.77, paint:/^body$/, glass:/^(material_0|hlgl|tlgl)$/, tyre:/^generic_(tyre3|tread2)$/, rim:/^(material_38|material_39|wheel_bl)$/ },
    color:'#f4f1e8', finish:'pearl' },

  { id:'ridgeback', name:'RIDGEBACK Z', cls:'OFF-ROAD', price:42000,
    hp:620, kg:2450, drive:'AWD', engine:'turbo', redline:6200, idle:800,
    gears:[4.7,3.14,2.1,1.67,1.29,1.0,0.84,0.67], final:3.2, wheelR:0.4, cdA:1.2, grip:1.12, wf:0.5, nitro:3.2,
    model:{ file:'cars/defender.glb', up:'y', yaw:0, L:5.02, paint:/body_[12]$/, noMap:true, glass:/glass/i, tyre:/tire_mat1/, rim:/rims_bump$/, hide:/logo/i },
    color:'#4a4c4f', finish:'matte' },

  { id:'aurelia', name:'AURELIA 900', cls:'LUXURY', price:60000,
    hp:560, kg:2050, drive:'AWD', engine:'turbo', redline:6500, idle:800,
    gears:[5.35,3.24,2.25,1.64,1.21,1.0,0.87,0.72,0.6], final:2.8, wheelR:0.355, cdA:0.78, grip:1.08, wf:0.5, nitro:3.2,
    model:{ file:'cars_lite/w223.glb', up:'y', yaw:0, L:5.18, paint:/remap_body/, glass:/^Windows$/, tyre:/_tyre$/, rim:/^Chrome$/, hide:/Philippine|plate/i, flatWhite:true },
    color:'#101114', finish:'gloss' },

  { id:'voltra', name:'VOLTRA i9', cls:'ELECTRIC', price:85000,
    hp:680, kg:2400, drive:'AWD', engine:'ev', redline:16000, idle:0,
    gears:[1.0], final:7.4, wheelR:0.36, cdA:0.7, grip:1.1, wf:0.5, nitro:3.5,
    model:{ file:'cars/g70.glb', up:'y', yaw:0, L:5.39, vcBody:[0.27,0.40] },
    color:'#e5e7ea', finish:'metallic' },
];
export const carById = id => CARS.find(c => c.id === id);

/* ---------- TUNING ---------- */
export const PARTS = [
  { id:'engine', name:'ENGINE',       desc:'More horsepower',                  max:5, base:900,  evName:'MOTOR' },
  { id:'induct', name:'TURBO',        desc:'Forced induction / battery boost', max:3, base:2200, evName:'BATTERY' },
  { id:'gearbox',name:'TRANSMISSION', desc:'Faster, cleaner shifts',           max:4, base:1100, evName:'INVERTER' },
  { id:'tires',  name:'TIRES',        desc:'More grip off the line',           max:5, base:700 },
  { id:'weight', name:'WEIGHT',       desc:'Lighter body',                     max:4, base:1300 },
  { id:'nitro',  name:'NITRO',        desc:'Bigger bottle, harder kick',       max:4, base:1000 },
  { id:'aero',   name:'AERO',         desc:'Lower drag, higher top speed',     max:3, base:1500 },
];
export const partCost = (part, level) => Math.round(part.base * Math.pow(level + 1, 1.45) / 50) * 50; // cost to go from `level` to level+1

/* ---------- ENVIRONMENTS ---------- */
export const TRACKS = [
  { id:'dunes',  name:'MOJAVE DUNES',   sub:'Desert highway · dry heat',     grip:0.98, accent:'#ff9a3d',
    sky:{top:'#2d6fb6', mid:'#f2b98a', bot:'#f7d9b0'}, fog:'#e8c49a', fogD:0.0016, sun:{c:'#ffe2b8', i:2.6, dir:[-0.5,0.55,0.3]}, exposure:1.05, ground:'sand' },
  { id:'frost',  name:'FROSTPEAK PASS', sub:'Alpine snow · icy tarmac',      grip:0.80, accent:'#8fdcff',
    sky:{top:'#7aa6d6', mid:'#c9def2', bot:'#eef5fb'}, fog:'#dbe8f3', fogD:0.0030, sun:{c:'#fff4e6', i:1.9, dir:[0.4,0.5,0.4]}, exposure:1.1, ground:'snow', snow:true },
  { id:'pines',  name:'EMERALD PINES',  sub:'Misty forest · damp asphalt',   grip:0.90, accent:'#7ee27a',
    sky:{top:'#5a7f8f', mid:'#aac0bd', bot:'#c9d8d0'}, fog:'#a9bdb5', fogD:0.0042, sun:{c:'#e9f2d6', i:1.5, dir:[-0.3,0.6,0.25]}, exposure:1.0, ground:'grass', wet:true },
  { id:'neon',   name:'NEON HARBOR',    sub:'Night city · glass towers',     grip:0.97, accent:'#ff4fd8',
    sky:{top:'#05060f', mid:'#1a1240', bot:'#3a1a5a'}, fog:'#1a1236', fogD:0.0024, sun:{c:'#7f8cff', i:0.55, dir:[0.2,0.6,-0.3]}, exposure:1.15, ground:'concrete', night:true, wet:true },
  { id:'coast',  name:'SUNSET COAST',   sub:'Ocean road · golden hour',      grip:0.96, accent:'#ff6f61',
    sky:{top:'#35508f', mid:'#ff8a5b', bot:'#ffd29a'}, fog:'#f0a47c', fogD:0.0018, sun:{c:'#ffb27a', i:2.3, dir:[0.7,0.28,0.5]}, exposure:1.05, ground:'sand', sea:true },
];
export const trackById = id => TRACKS.find(t => t.id === id);

export const DISTANCES = [
  { m:402,  label:'¼ MILE' },
  { m:805,  label:'½ MILE' },
  { m:1609, label:'FULL MILE' },
];

export const DIFFICULTY = {
  easy:   { label:'EASY',   et:1.05, react:[0.28,0.45], launchErr:0.28, shiftErr:0.20, reward:0.8 },
  normal: { label:'NORMAL', et:1.00, react:[0.18,0.30], launchErr:0.15, shiftErr:0.10, reward:1.0 },
  hard:   { label:'HARD',   et:0.965,react:[0.12,0.22], launchErr:0.07, shiftErr:0.05, reward:1.4 },
};

/* ---------- CAREER: one 3-round cup per environment ---------- */
export const CAREER = TRACKS.map((t, i) => ({
  id:'cup_'+t.id, track:t.id, name: ['DUNE CUP','FROST CUP','PINE CUP','NEON CUP','COAST CUP'][i],
  rounds:[
    { label:'ROUND 1', dist:402,  diff:'easy',   reward:900  + i*350 },
    { label:'ROUND 2', dist:805,  diff:'normal', reward:1500 + i*500 },
    { label:'FINAL',   dist:1609, diff:'hard',   reward:2600 + i*900 },
  ],
}));

/* ---------- Paint palette ---------- */
export const SWATCHES = ['#e53935','#ff7a1a','#ffc400','#7ee27a','#16c79a','#00b2ff','#2f6bff','#7d5cff','#ff4fd8','#f4f1e8','#9aa0a6','#2b2d31','#101114'];
export const FINISHES = [
  { id:'gloss',    name:'GLOSS' },
  { id:'metallic', name:'METALLIC' },
  { id:'pearl',    name:'PEARL' },
  { id:'matte',    name:'MATTE' },
  { id:'chrome',   name:'CHROME' },
];
export const GLOW_COLORS = ['#00f0ff','#ff4fd8','#7ee27a','#ffc400','#ff3b30','#7d5cff','#ffffff'];

/* ---------- Required attributions for the 3D models (CC BY 4.0, via Sketchfab) ---------- */
export const CREDITS = [
  ['PICO S', '"Bestune Pony" — UZBEK 3D (CC BY)'],
  ['BRAWLER 87', '"1987 Chevrolet Caprice Classic" — maregajavier (CC BY 4.0)'],
  ['VANTA X', '"2020 BMW X2" — tonielpro520 (CC BY 4.0)'],
  ['STRATOS C', '"Mercedes-Benz C-Class (W206) 2022" — Merc_TV (CC BY 4.0)'],
  ['RAMPAGE R', '"My 2015 Dodge Charger" — Emmanual Robinson, Jr. (CC BY 4.0)'],
  ['KENSEI GT', '"Lexus LC-500" — Socksthecat (CC BY 4.0)'],
  ['RIDGEBACK Z', '"2021 Land Rover Defender 110" — David_Holiday (CC BY 4.0)'],
  ['AURELIA 900', '"2021 Mercedes-Benz S500" — tonielpro520 (CC BY 4.0)'],
  ['VOLTRA i9', '"2023 BMW i7 G70" — Nazh Design (CC BY 4.0)'],
  ['TEXTURES', 'Road, sand and concrete surfaces — Poly Haven (CC0)'],
  ['ENGINE', 'Three.js (MIT)'],
];
