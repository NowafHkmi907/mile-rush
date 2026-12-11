'use strict';
/* MILE RUSH — مشغّل Render + Turso (بدون أي اعتماديات خارجية)
   الفكرة: لعبتك تحفظ كل شي في ملف db.json. Render المجاني يمسح القرص عند كل إيقاف،
   فهذا الملف يسحب النسخة من Turso قبل التشغيل، ويرفع كل تغيير بعده، ويرفع نسخة أخيرة عند الإيقاف.
   لا يعدّل كود اللعبة نفسه: يشغّل app.js (أو يجمع d2..dN.txt لو قسّمته).

   المتغيرات (Environment في Render):
     TURSO_URL    مثل  libsql://اسم-قاعدتك-حسابك.turso.io
     TURSO_TOKEN  توكن القاعدة
     (اختياري) PUSH_EVERY_MS  أقل فاصل بين الرفعات، الافتراضي 45000
   بقية متغيرات اللعبة (لا شي إضافي لهذي اللعبة). */

const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(os.tmpdir(), 'mr-data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const TURSO_URL = (process.env.TURSO_URL || process.env.TURSO_DATABASE_URL || '').trim().replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '');
const TURSO_TOKEN = (process.env.TURSO_TOKEN || process.env.TURSO_AUTH_TOKEN || '').trim();
const REMOTE = !!(TURSO_URL && TURSO_TOKEN);
const PUSH_EVERY = Math.max(15e3, +process.env.PUSH_EVERY_MS || 45e3);
const PART = 700 * 1024; // طول الجزء الواحد (base64) في الصف الواحد
const log = (...a) => console.log('[launcher]', ...a);
const err = (...a) => console.error('[launcher]', ...a);
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Turso عبر HTTP (Hrana /v2/pipeline) ---------- */
const T = (v) => ({ type: 'text', value: String(v) });
async function pipe(stmts, timeoutMs = 25000) {
  const body = { requests: stmts.map((s) => ({ type: 'execute', stmt: s })).concat([{ type: 'close' }]) };
  const r = await fetch(TURSO_URL + '/v2/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TURSO_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error('turso http ' + r.status + (j && j.error ? ' ' + (j.error.message || j.error) : ''));
  const out = [];
  for (const x of j.results || []) {
    if (x.type === 'error') throw new Error('turso sql: ' + ((x.error && x.error.message) || 'unknown'));
    if (x.response && x.response.type === 'execute') out.push(x.response.result);
  }
  return out;
}

async function pull() {
  await pipe([{ sql: 'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)' }]);
  const [cur] = await pipe([{ sql: "SELECT v FROM kv WHERE k='cur'" }]);
  if (!cur.rows.length) return null; // قاعدة جديدة: لا توجد بيانات سابقة
  const [gen, nStr] = String(cur.rows[0][0].value).split(':'); const n = +nStr;
  if (!gen || !(n > 0)) throw new Error('bad cur marker');
  const res = await pipe(Array.from({ length: n }, (_, i) => ({ sql: 'SELECT v FROM kv WHERE k=?', args: [T('p:' + gen + ':' + i)] })), 60000);
  let b64 = '';
  for (let i = 0; i < n; i++) { if (!res[i].rows.length) throw new Error('missing part ' + i); b64 += res[i].rows[0][0].value; }
  const text = zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  JSON.parse(text); // تحقق أنه JSON سليم قبل ما نعتمده
  return text;
}

async function push(text, timeoutMs) {
  const gz = zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 6 }).toString('base64');
  const gen = Date.now(), parts = [];
  for (let i = 0; i < gz.length; i += PART) parts.push(gz.slice(i, i + PART));
  for (let i = 0; i < parts.length; i += 3) {
    await pipe(parts.slice(i, i + 3).map((p, j) => ({ sql: 'INSERT OR REPLACE INTO kv (k,v) VALUES (?,?)', args: [T('p:' + gen + ':' + (i + j)), T(p)] })), timeoutMs);
  }
  // أخيرًا: نبدّل المؤشر للنسخة الجديدة، ثم نحذف القديمة. لو انقطع الاتصال قبل هذه الخطوة تبقى النسخة السابقة سليمة.
  await pipe([
    { sql: "INSERT OR REPLACE INTO kv (k,v) VALUES ('cur',?)", args: [T(gen + ':' + parts.length)] },
    { sql: "DELETE FROM kv WHERE k LIKE 'p:%' AND k NOT LIKE ?", args: [T('p:' + gen + ':%')] },
  ], timeoutMs);
}

/* ---------- جمع ملف اللعبة من d2..dN ---------- */
function assemble() {
  const single = path.join(ROOT, 'app.js');
  if (fs.existsSync(single)) return fs.readFileSync(single, 'utf8');
  const names = fs.readdirSync(ROOT).map((f) => ({ f, m: /^d(\d+)\.txt$/.exec(f) })).filter((x) => x.m && +x.m[1] >= 2).sort((a, b) => +a.m[1] - +b.m[1]);
  if (!names.length) throw new Error('لم أجد ملفات d2.txt وما بعدها بجانب server.js');
  const nums = names.map((x) => +x.m[1]);
  for (let i = 0; i < nums.length; i++) if (nums[i] !== i + 2) throw new Error('ملف ناقص: المتوقع d' + (i + 2) + '.txt');
  log('chunks: d2..d' + nums[nums.length - 1] + ' (' + nums.length + ' ملف)');
  return names.map((x) => fs.readFileSync(path.join(ROOT, x.f), 'utf8')).join('');
}

/* ---------- رفع التغييرات ---------- */
let lastHash = '', lastPush = 0, inflight = null;
async function maybePush(force, timeoutMs) {
  if (!REMOTE) return;
  if (inflight) { if (!force) return; await inflight.catch(() => {}); }
  let text; try { text = fs.readFileSync(DB_FILE, 'utf8'); } catch (_) { return; }
  const h = sha(text); if (h === lastHash) return;
  if (!force && Date.now() - lastPush < PUSH_EVERY) return;
  inflight = (async () => {
    try { JSON.parse(text); await push(text, timeoutMs); lastHash = h; lastPush = Date.now(); }
    catch (e) { err('push failed:', e.message); }
  })();
  await inflight; inflight = null;
}

(async () => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!REMOTE) err('تنبيه: TURSO_URL / TURSO_TOKEN غير مضبوطين — البيانات ستُمسح عند كل إيقاف أو إعادة تشغيل.');
  else {
    let text = null, ok = false;
    for (let i = 1; i <= 6 && !ok; i++) {
      try { text = await pull(); ok = true; } catch (e) { err('pull ' + i + '/6 failed:', e.message); await sleep(i * 2000); }
    }
    // مهم: لو فشل السحب لا نشغّل اللعبة بقاعدة فاضية، لأنها بعدها كانت بترفع الفاضي فوق بياناتك.
    if (!ok) { err('تعذّر الاتصال بـ Turso — إيقاف بدل المخاطرة بالبيانات.'); process.exit(1); }
    if (text) { fs.writeFileSync(DB_FILE, text); lastHash = sha(text); log('تم استرجاع البيانات من Turso (' + Math.round(text.length / 1024) + ' KB)'); }
    else log('Turso فاضية — بداية جديدة.');
  }

  let code = assemble();
  let appFile = path.join(ROOT, '.mr-app.js');
  try { fs.writeFileSync(appFile, code); }
  catch (e) { appFile = path.join(os.tmpdir(), 'mr-app.js'); fs.writeFileSync(appFile, code); err('المجلد للقراءة فقط، شغّلت من ' + appFile + ' (ملفات الموسيقى بجانب server.js قد لا تُقرأ)'); }
  code = null;

  const child = spawn(process.execPath, [appFile], { stdio: 'inherit', env: Object.assign({}, process.env, { DATA_DIR, APP_ROOT: ROOT }) });
  const exited = new Promise((res) => child.once('exit', (c, s) => res({ c, s })));
  let stopping = false;

  const timer = setInterval(() => { maybePush(false, 25000).catch(() => {}); }, 5000);

  async function finish(exitCode) {
    clearInterval(timer);
    try { await Promise.race([maybePush(true, 14000), sleep(15000)]); } catch (_) {}
    process.exit(exitCode);
  }
  async function stop(sig) {
    if (stopping) return; stopping = true;
    try { child.kill(sig); } catch (_) {}
    await Promise.race([exited, sleep(10000)]);
    await finish(0);
  }
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
  exited.then(({ c }) => { if (!stopping) { err('اللعبة توقفت (code ' + c + ')'); finish(c || 1); } });
})().catch((e) => { err('fatal:', e && e.stack || e); process.exit(1); });
