const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../comparison-data.js');
const code = fs.readFileSync(path.join(__dirname, '..', 'comparison-source.js'), 'utf8');
const source = { year: 2026, url: 'https://docs.google.com/spreadsheets/d/test_sheet/edit?gid=123' };
const rows = [
  ['No.', '\u00d3rgano', 'Tipo de Financiamiento', ...Array(28).fill('')],
  ['', '', '', ...Array.from({ length: 28 }, (_, index) => 10000 + index * 1000)],
  ['1', 'Un organismo, con comas y "comillas"', 'FISCALES', ...Array.from({ length: 28 }, (_, index) => index === 0 ? 2 : 0)],
];
const csv = rows.map(row => row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(',')).join('\r\n');
const payload = () => ({ status: 'ok', table: { rows: rows.map(row => ({ c: row.map(v => v === '' ? null : { v }) })) } });

function setup(fetch) {
  const timers = new Map(), scripts = [], requests = [];
  let nextTimer = 0;
  const context = vm.createContext({
    ComparisonData: data, URL, URLSearchParams, AbortController, Date,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    fetch(url, options) { requests.push({ url, options }); return fetch(url, options); },
    document: {
      head: { appendChild(script) { scripts.push(script); script.attached = true; } },
      createElement(tag) { assert.equal(tag, 'script'); return { attached: false, remove() { this.attached = false; } }; },
    },
  });
  vm.runInContext(code, context);
  return { context, timers, scripts, requests, load: context.loadExerciseDataset };
}
async function scriptReady(env) {
  for (let index = 0; index < 30 && !env.scripts.length; index++) await Promise.resolve();
  assert.equal(env.scripts.length, 1, 'Exactly one JSONP fallback script');
  const script = env.scripts[0];
  const url = new URL(script.src);
  const callbackName = url.searchParams.get('tqx').match(/^out:json;responseHandler:([A-Za-z_][A-Za-z0-9_]*)$/)?.[1];
  assert.ok(callbackName, 'Generated callback has a safe identifier');
  assert.equal(url.origin, 'https://docs.google.com');
  assert.equal(url.searchParams.get('headers'), '0');
  assert.equal(url.searchParams.get('range'), 'A1:AE10000');
  assert.equal(url.searchParams.get('sheet'), 'CONCENTRADO POR NIVEL');
  return { script, callbackName, callback: env.context[callbackName] };
}
function clean(env, callbackName) {
  assert.equal(env.timers.size, 0, 'All request timers cleared');
  if (callbackName) assert.equal(Object.prototype.hasOwnProperty.call(env.context, callbackName), false, 'Callback deleted');
  for (const script of env.scripts) assert.equal(script.attached, false, 'Script removed');
}
function fire(env, delay) {
  const timer = Array.from(env.timers.values()).find(timer => timer.delay === delay);
  assert.ok(timer, `Timer ${delay} exists`);
  timer.callback();
}

(async () => {
  let env = setup(async () => ({ ok: true, text: async () => csv }));
  const fetched = await env.load(source);
  assert.equal(fetched.records.length, 1);
  assert.equal(fetched.records[0].quantities[0], 2);
  assert.equal(env.requests[0].options.credentials, 'omit');
  assert.equal(env.requests[0].options.cache, 'no-store');
  assert.equal(new URL(env.requests[0].url).hostname, 'docs.google.com');
  assert.equal(env.scripts.length, 0);
  clean(env);

  env = setup(async () => { throw new TypeError('Failed to fetch'); });
  let pending = env.load(source);
  let jsonp = await scriptReady(env);
  jsonp.callback(payload());
  const fallback = await pending;
  assert.equal(fallback.records[0].organization, rows[2][1], 'Quoted values preserved through JSONP conversion');
  assert.equal(fallback.records[0].quantities[1], 0, 'Zero values preserved');
  clean(env, jsonp.callbackName);

  env = setup(async () => ({ ok: false, status: 404, text: async () => { throw Error('Must not read body'); } }));
  await assert.rejects(env.load(source), /HTTP 404/);
  assert.equal(env.scripts.length, 0, 'HTTP failure must not invoke JSONP');
  clean(env);

  env = setup(async () => ({ ok: true, text: async () => '<html>Sign in</html>' }));
  await assert.rejects(env.load(source), /lectura p/);
  assert.equal(env.scripts.length, 0, 'Invalid dataset must not invoke JSONP');
  clean(env);

  env = setup(async () => ({ ok: true, text: async () => 'unexpected,data' }));
  await assert.rejects(env.load(source), /B1/);
  assert.equal(env.scripts.length, 0, 'Invalid CSV must not invoke JSONP');
  clean(env);

  env = setup(() => new Promise(() => {}));
  const abort = new AbortController();
  pending = env.load(source, { signal: abort.signal });
  let rejected = assert.rejects(pending, { name: 'AbortError' });
  abort.abort();
  await rejected;
  assert.equal(env.requests[0].options.signal.aborted, true);
  assert.equal(env.scripts.length, 0, 'User abort must not invoke JSONP');
  clean(env);

  env = setup(() => new Promise(() => {}));
  pending = env.load(source);
  fire(env, 10000);
  jsonp = await scriptReady(env);
  assert.equal(env.requests[0].options.signal.aborted, true, 'Timed out fetch aborted');
  jsonp.callback(payload());
  assert.equal((await pending).columns.length, 28);
  clean(env, jsonp.callbackName);

  env = setup(async () => { throw new TypeError('CORS'); });
  pending = env.load(source);
  jsonp = await scriptReady(env);
  rejected = assert.rejects(pending, /no respondi/);
  fire(env, 15000);
  await rejected;
  jsonp.callback(payload()); // A stale response cannot settle or recreate anything.
  clean(env, jsonp.callbackName);

  env = setup(async () => { throw new TypeError('CORS'); });
  const jsonpAbort = new AbortController();
  pending = env.load(source, { signal: jsonpAbort.signal });
  jsonp = await scriptReady(env);
  rejected = assert.rejects(pending, { name: 'AbortError' });
  jsonpAbort.abort();
  await rejected;
  jsonp.callback(payload());
  clean(env, jsonp.callbackName);

  for (const response of [{ status: 'error', errors: [{ reason: 'access_denied' }] }, { status: 'ok' },
    { status: 'ok', table: { rows: [{ c: null }] } }, { status: 'ok', table: { rows: [] } }]) {
    env = setup(async () => { throw new TypeError('CORS'); });
    pending = env.load(source);
    jsonp = await scriptReady(env);
    rejected = assert.rejects(pending);
    jsonp.callback(response);
    await rejected;
    clean(env, jsonp.callbackName);
  }

  env = setup(async () => { throw new TypeError('CORS'); });
  pending = env.load(source);
  jsonp = await scriptReady(env);
  rejected = assert.rejects(pending, /lectura p/);
  jsonp.script.onerror();
  await rejected;
  clean(env, jsonp.callbackName);

  env = setup(async () => { throw Error('Must not fetch'); });
  await assert.rejects(env.load({ ...source, url: 'https://evil.test/spreadsheets/d/test/edit' }), /URL/);
  assert.equal(env.requests.length, 0, 'Untrusted source URL rejected before network');
  const alreadyAborted = new AbortController(); alreadyAborted.abort();
  await assert.rejects(env.load(source, { signal: alreadyAborted.signal }), { name: 'AbortError' });
  assert.equal(env.requests.length, 0);
  clean(env);
  console.log('Carga de ejercicios: CSV, respaldo JSONP, errores, cancelaciones y limpieza verificados.');
})().catch(error => { console.error(error); process.exitCode = 1; });
