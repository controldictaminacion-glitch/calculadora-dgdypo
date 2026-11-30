// Integration checks for comparison state and local analysis. No browser/network needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ComparisonData = require('../comparison-data.js');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'calculadora_de_honorarios_por_temporalidad_cdmx.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'comparison.js'), 'utf8');
const source2026 = ComparisonData.parseSource({ year: 2026, url: 'https://docs.google.com/spreadsheets/d/test_2026/edit' });
const source2025 = ComparisonData.parseSource({ year: 2025, url: 'https://docs.google.com/spreadsheets/d/test_2025/edit' });
const dataset = {
  columns: [{ column: 'D', base: 84300 }, { column: 'E', base: 51000 }, { column: 'F', base: 43502.32 }],
  records: [
    { organization: 'Órgano A', funding: 'FISCALES', quantities: [1, 2, 3], row: 3 },
    { organization: 'Órgano B', funding: 'FISCALES', quantities: [2, 0, 1], row: 4 },
  ],
};
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

function harness({ saved = {}, storageBlocked = false } = {}) {
  const elements = new Map(), pending = [], blobs = new Map(), downloads = [], alerts = [];
  const storage = new Map(Object.entries(saved));
  let updateSources;
  let blocked = storageBlocked;
  let calculations = 0;
  class Element {
    constructor(tagName = 'div') {
      this.tagName = tagName.toLowerCase(); this.children = []; this.listeners = new Map();
      this.dataset = {}; this.hidden = false; this._value = ''; this._html = ''; this.textContent = '';
      this.files = [];
    }
    set id(value) { this._id = value; elements.set(value, this); }
    get id() { return this._id; }
    set value(value) { this._value = String(value); }
    get value() { return this._value; }
    set innerHTML(value) { this._html = value; this.children = []; if (this.tagName === 'select') this.value = ''; }
    get innerHTML() { return this._html; }
    appendChild(child) {
      this.children.push(child);
      if (this.tagName === 'select' && this.children.length === 1) this.value = child.value;
      return child;
    }
    setAttribute(name, value) { this[name] = value; }
    removeAttribute(name) { delete this[name]; }
    addEventListener(name, callback) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(callback);
    }
    async fire(name, event = {}) {
      for (const callback of this.listeners.get(name) || []) await callback({ target: this, preventDefault() {}, ...event });
    }
    focus() {}
    click() { if (this.tagName === 'a') downloads.push(this); }
    remove() {}
    closest() { return null; }
  }
  for (const match of html.matchAll(/<([a-z]+)\b[^>]*\bid="([^"]+)"/g)) {
    if (!elements.has(match[2])) { const element = new Element(match[1]); element.id = match[2]; }
  }
  const modes = ['program', 'compare'].map(value => { const element = new Element('input'); element.value = value; return element; });
  const document = {
    getElementById: id => elements.get(id) || null,
    createElement: tag => new Element(tag),
    querySelectorAll: selector => selector === 'input[name="workMode"]' ? modes : [],
    body: new Element('body'),
  };
  const get = id => document.getElementById(id);
  for (const [id, value] of Object.entries({ startDate: '2026-01-01', endDate: '2026-12-29', organization: 'Órgano A', fundingType: 'FISCALES', validatedBy: 'Persona que valida', signatureName: 'Persona que firma' })) get(id).value = value;
  const context = vm.createContext({
    document, ComparisonData, console, Intl, Date, Blob, AbortController,
    URL: { createObjectURL(blob) { const url = `blob:test-${blobs.size}`; blobs.set(url, blob); return url; }, revokeObjectURL() {} },
    setTimeout() { return 0; }, clearTimeout() {},
    alert: message => alerts.push(message), confirm: () => true,
    levelsData: [{ level: '1175', base: 84300 }, { level: '1155', base: 51000 }],
    quantities: [2, 1], calculatedDays: 359,
    formatMXN: value => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0),
    reportEscape: value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])),
    getOrganizationValue: () => get('organizationFallback').value || get('organization').value,
    getFundingValue: () => get('fundingType').value === 'OTRO' ? get('fundingOther').value.trim() : get('fundingType').value,
    calculateDays: () => {
      calculations++;
      context.calculatedDays = !get('startDate').value || !get('endDate').value || get('endDate').value < get('startDate').value ? 0 : 359;
      context.ComparisonUI.refresh();
    },
    localStorage: {
      getItem(key) { if (blocked) throw Error('Storage blocked'); return storage.get(key) ?? null; },
      setItem(key, value) { if (blocked) throw Error('Storage blocked'); storage.set(key, value); },
    },
    ConfigAdmin: { async init(callback) { updateSources = callback; callback([source2026, source2025]); } },
    loadExerciseDataset(source, options) {
      const request = { ...deferred(), source, signal: options.signal };
      pending.push(request); return request.promise;
    },
  });
  context.window = context;
  context.addEventListener = () => {};
  vm.runInContext(script, context, { filename: 'comparison.js' });
  return {
    context, get, pending, storage, blobs, downloads, alerts,
    init: () => context.ComparisonUI.init(),
    mode: value => modes.find(mode => mode.value === value).fire('change'),
    report: () => context.getComparisonReportData(),
    updateSources: sources => updateSources(sources),
    calculations: () => calculations,
    blockStorage: value => { blocked = value; },
    async change(id, value) { get(id).value = value; await get(id).fire('change'); },
    async submit(author, text) { get('analysisAuthor').value = author; get('analysisText').value = text; await get('analysisForm').fire('submit'); },
    async import(backup) {
      const input = get('importAnalysis'); input.files = [{ size: 100, text: async () => JSON.stringify(backup) }];
      await input.fire('change');
    },
  };
}

async function ready(h) {
  await h.init(); await h.mode('compare'); h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.get('comparisonResults').hidden, false);
}

async function verifyAutomaticYears() {
  const h = harness();
  await h.init();
  assert.equal(h.context.ComparisonUI.getProgramYear(), null, 'Standalone program mode has no forced exercise');
  h.get('startDate').value = '2024-02-29';
  h.get('endDate').value = '2024-11-20';
  await h.mode('compare');
  assert.equal(h.context.ComparisonUI.getProgramYear(), 2027);
  assert.equal(h.get('startDate').value, '2027-02-28', 'A leap date moves to February 28 in a non-leap exercise');
  assert.equal(h.get('endDate').value, '2027-11-20', 'Entering comparison preserves month and day');
  h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.report().startDate, '2027-02-28');
  const calculations = h.calculations();
  h.context.ComparisonUI.refresh(); h.context.ComparisonUI.refresh();
  assert.equal(h.calculations(), calculations, 'Refreshing never recalculates or normalizes dates recursively');

  h.get('referenceYear').value = '2025'; void h.get('referenceYear').fire('change');
  assert.equal(h.context.ComparisonUI.getProgramYear(), 2026);
  assert.equal(h.get('startDate').value, '2026-02-28');
  assert.equal(h.get('endDate').value, '2026-11-20');
  h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.report().source.year, 2025);
  await h.change('startDate', '2040-03-14');
  assert.equal(h.get('startDate').value, '2026-03-14', 'Manual year edits stay in the following exercise');
  await h.change('endDate', '2030-12-29');
  assert.equal(h.get('endDate').value, '2026-12-29');
  assert.equal(h.report().endDate, '2026-12-29');

  // A configuration update also selects the following year and preserves leap dates when possible.
  const source2023 = ComparisonData.parseSource({ year: 2023, url: 'https://docs.google.com/spreadsheets/d/test_2023/edit' });
  h.get('startDate').value = '2028-02-29';
  h.get('endDate').value = '2028-12-31';
  h.updateSources([source2023]);
  assert.equal(h.get('startDate').value, '2024-02-29');
  assert.equal(h.get('endDate').value, '2024-12-31');
  h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.report().source.year, 2023);

  await h.change('startDate', '2023-02-29');
  assert.equal(h.get('startDate').value, '2023-02-29', 'Invalid dates are never converted into invented valid dates');
  assert.throws(h.report, /fechas válidas/);
  await h.change('startDate', '');
  assert.equal(h.get('startDate').value, '', 'Cleared dates retain a visible validation error');
  assert.throws(h.report, /fechas válidas/);
  void h.get('reloadReference').fire('click');
  h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.get('startDate').value, '', 'Reloading a source does not fill an empty date');
  await h.change('startDate', '2028-03-01');
  assert.equal(h.get('startDate').value, '2024-03-01');

  h.get('validatedBy').value = '  Validador separado  ';
  h.get('signatureName').value = '  Firmante separado  ';
  assert.equal(h.report().validatedBy, 'Validador separado');
  assert.equal(h.report().signatureName, 'Firmante separado');
  h.get('validatedBy').value = 'Otro validador';
  assert.equal(h.report().signatureName, 'Firmante separado', 'Signature name is independent of the validator');

  await h.mode('program');
  await h.change('startDate', '2032-04-05');
  assert.equal(h.get('startDate').value, '2032-04-05', 'Standalone mode keeps a manually selected year');
  assert.equal(h.context.ComparisonUI.getProgramYear(), null);
}

async function verifyVisibleRows() {
  const h = harness();
  await h.init();
  h.context.quantities = [0, 4];
  await h.mode('compare');
  const sparse = {
    columns: [...clone(dataset.columns), { column: 'G', base: 65400 }],
    records: [{ organization: 'Órgano A', funding: 'FISCALES', quantities: [2, 0, 3, 0], row: 3 }],
  };
  h.pending.at(-1).resolve(sparse); await tick();
  const rows = () => h.get('comparisonTableBody').innerHTML.match(/<tr>[\s\S]*?<\/tr>/g) || [];
  let rendered = rows();
  assert.equal(rendered.length, 3, 'Only rows with folios in at least one exercise are visible');
  assert.ok(rendered.some(row => row.includes('Columna D, fila 3') && row.includes('<td>2</td><td>0</td>')), 'An existing folio row remains visible after removal from the new program');
  assert.ok(rendered.some(row => row.includes('Columna E, fila 3') && row.includes('<td>0</td><td>4</td>')), 'A new folio row remains visible without previous folios');
  assert.ok(rendered.some(row => row.includes('Columna F, fila 3') && row.includes('Sin nivel equivalente') && row.includes('<td>3</td><td>0</td>')), 'A special amount with previous folios remains visible');
  assert.ok(!rendered.some(row => row.includes('Columna G, fila 3')), 'A row with zero previous and new folios is omitted');
  assert.match(h.get('comparisonTableCaption').textContent, /3 montos/);
  assert.equal(h.get('specialAmountsNotice').hidden, false);
  assert.equal(h.get('previousCostHeading').textContent, 'Costo 2026 actual');
  const expected = ComparisonData.compare(sparse, sparse.records[0], h.context.levelsData, h.context.quantities, h.context.calculatedDays);
  assert.deepEqual(clone(h.report().rows), clone(expected.rows), 'Display filtering preserves the complete report data');
  assert.equal(h.report().rows.length, 4);
  assert.deepEqual(clone(h.report().totals), clone(expected.totals), 'Display filtering does not alter full totals');

  // Source headings follow the selected reference year after asynchronous loading.
  h.get('referenceYear').value = '2025'; void h.get('referenceYear').fire('change');
  h.pending.at(-1).resolve(sparse); await tick();
  assert.equal(h.get('previousCostHeading').textContent, 'Costo 2025 actual');
  assert.equal(h.get('previousQuantityHeading').textContent, 'Folios 2025');

  const empty = clone(sparse);
  empty.records[0].quantities.fill(0);
  h.context.quantities = [0, 0];
  void h.get('reloadReference').fire('click'); h.pending.at(-1).resolve(empty); await tick();
  assert.equal(h.get('comparisonResults').hidden, false, 'An all-zero match still has an explicit result');
  assert.equal(rows().length, 1, 'An all-zero comparison renders one empty-state row');
  assert.match(h.get('comparisonTableBody').innerHTML, /Sin folios en ninguno de los dos ejercicios/);
  assert.match(h.get('comparisonTableCaption').textContent, /No hay folios/);
  assert.ok(Object.values(h.report().totals).every(value => value === 0));
  assert.equal(h.report().rows.length, 4, 'All-zero report data still preserves each source column');
  assert.equal(h.get('specialAmountsNotice').hidden, true);
  assert.match(h.get('comparisonTableFoot').innerHTML, /<td>0<\/td><td>0<\/td><td>0<\/td>/);

  // Editing current quantities reintroduces rows immediately, without another load.
  const requestsBefore = h.pending.length;
  h.context.quantities = [1, 0];
  h.context.ComparisonUI.refresh();
  rendered = rows();
  assert.equal(rendered.length, 1);
  assert.ok(rendered[0].includes('Columna D, fila 3'));
  assert.ok(rendered[0].includes('<td>0</td><td>1</td>'));
  assert.equal(h.pending.length, requestsBefore);
  assert.equal(h.report().rows.length, 4);
  assert.equal(h.report().totals.previousQuantity, 0);
  assert.equal(h.report().totals.currentQuantity, 1);
  assert.equal(h.report().totals.quantityDelta, 1);
  assert.equal(h.get('specialAmountsNotice').hidden, true, 'Zero special amounts do not leave an irrelevant notice');
}

async function verifyPendingComments() {
  const h = harness();
  await ready(h);
  const storageKey = 'dgdypo.analysis.v1';
  h.get('analysisAuthor').value = 'Sólo un autor';
  assert.equal(h.report().comments.length, 0, 'An author without text is not a pending comment');
  assert.equal(h.storage.has(storageKey), false);

  h.context.organizationAcronyms = new Map([['ÓRGANO A', 'OA']]);
  h.get('analysisAuthor').value = '  Autora pendiente  ';
  h.get('analysisText').value = '  Comentario pendiente de guardar.  ';
  const pending = clone(h.report().comments[0]);
  assert.equal(pending.author, 'Autora pendiente');
  assert.equal(pending.text, 'Comentario pendiente de guardar.');
  assert.ok(pending.id);
  assert.ok(Number.isFinite(Date.parse(pending.createdAt)));
  assert.equal(h.report().comments[0].id, pending.id, 'Repeated snapshots reuse the draft ID');
  assert.equal(h.report().comments[0].createdAt, pending.createdAt);
  assert.equal(h.report().comments.length, 1);
  assert.equal(h.report().acronym, 'OA', 'The catalog acronym is included in the export snapshot');
  assert.equal(h.storage.has(storageKey), false, 'Export snapshots do not write pending comments to storage');
  assert.equal(h.get('analysisText').value, '  Comentario pendiente de guardar.  ', 'Export snapshots preserve the live draft');
  const alteredCopy = h.report(); alteredCopy.comments[0].text = 'External mutation';
  assert.equal(h.report().comments[0].text, pending.text);

  h.get('analysisAuthor').value = '';
  assert.equal(h.report().comments[0].author, 'Persona que valida');
  h.get('validatedBy').value = '';
  assert.equal(h.report().comments[0].author, 'Persona que firma');
  h.get('signatureName').value = '';
  assert.equal(h.report().comments[0].author, 'Persona encargada');
  assert.equal(h.report().comments[0].id, pending.id);
  await h.get('downloadAnalysis').fire('click');
  const backup = JSON.parse(await h.blobs.get(h.downloads.at(-1).href).text());
  assert.equal(backup.comments[0].id, pending.id, 'Downloaded backups include a valid pending comment');
  assert.equal(backup.comments[0].author, 'Persona encargada');
  assert.equal(h.storage.has(storageKey), false);

  await h.import(backup);
  assert.equal(h.report().comments.length, 1, 'Importing a backup containing the current draft does not duplicate it');
  await h.submit('Autora confirmada', pending.text);
  assert.equal(h.report().comments.length, 1, 'Saving an imported draft updates the existing comment');
  assert.equal(h.report().comments[0].id, pending.id);
  assert.equal(h.get('analysisText').value, '');
  let saved = JSON.parse(h.storage.get(storageKey));
  const contextKey = Object.keys(saved)[0];
  assert.equal(saved[contextKey].length, 1);
  assert.equal(saved[contextKey][0].author, 'Autora confirmada');

  await h.get('analysisComments').fire('click', { target: { closest(selector) { return selector === '[data-edit-comment]' ? { dataset: { editComment: pending.id } } : null; } } });
  h.get('analysisAuthor').value = 'Editora sin guardar';
  h.get('analysisText').value = 'Edición pendiente del comentario.';
  const editing = h.report();
  assert.equal(editing.comments.length, 1, 'An unsaved edit replaces only the snapshot copy');
  assert.equal(editing.comments[0].id, pending.id);
  assert.equal(editing.comments[0].createdAt, pending.createdAt);
  assert.equal(editing.comments[0].text, 'Edición pendiente del comentario.');
  assert.ok(editing.comments[0].updatedAt);
  saved = JSON.parse(h.storage.get(storageKey));
  assert.equal(saved[contextKey][0].text, pending.text, 'Pending edits do not overwrite storage');
  await h.change('organization', 'Órgano B');
  assert.equal(h.report().comments.length, 0, 'Pending edits do not leak to another context');
  await h.change('organization', 'Órgano A');
  assert.equal(h.get('analysisText').value, 'Edición pendiente del comentario.');
  assert.equal(h.report().comments.length, 1);
  assert.equal(h.report().comments[0].id, pending.id);
  await h.submit('Editora', 'Edición guardada');
  assert.equal(h.report().comments.length, 1);
  assert.equal(h.report().comments[0].text, 'Edición guardada');

  h.get('analysisText').value = 'Segundo comentario pendiente';
  const secondId = h.report().comments[1].id;
  assert.notEqual(secondId, pending.id, 'A new draft after saving has a new identity');
  assert.equal(h.report().comments.length, 2);
  await h.get('downloadAnalysis').fire('click');
  const secondBackup = JSON.parse(await h.blobs.get(h.downloads.at(-1).href).text());
  await h.submit('Autora', 'Segundo comentario pendiente');
  assert.equal(h.report().comments.length, 2, 'Saving a draft does not leave a second pending copy');
  assert.equal(h.report().comments[1].id, secondId);
  await h.import(secondBackup);
  assert.equal(h.report().comments.length, 2, 'Export draft, save, then import its earlier backup stays idempotent');
  assert.equal(h.report().comments[1].author, 'Autora', 'Importing an earlier draft backup does not overwrite the saved comment');

  h.get('analysisText').value = 'Borrador A';
  const thirdId = h.report().comments[2].id;
  await h.change('organization', 'Órgano B');
  h.get('analysisText').value = 'Borrador B';
  assert.equal(h.report().comments.length, 1);
  assert.equal(h.report().comments[0].text, 'Borrador B');
  await h.change('organization', 'Órgano A');
  assert.equal(h.report().comments.length, 3);
  assert.equal(h.report().comments[2].id, thirdId);
  assert.equal(h.report().comments[2].text, 'Borrador A');
  assert.ok(!h.report().comments.some(comment => comment.text === 'Borrador B'));
}

async function main() {
  for (const id of ['newExerciseLabel', 'useFollowingYear', 'comparisonSourceDescription', 'comparisonMatchDescription']) {
    assert.ok(!script.includes(id), `Comparison code no longer references ${id}`);
    assert.ok(!html.includes(`id="${id}"`), `Simplified HTML no longer contains ${id}`);
  }
  const sectionOrder = ['work-mode-title', 'organization-title', 'period-title', 'comparison-controls-title']
    .map(id => html.indexOf(`aria-labelledby="${id}"`));
  assert.ok(sectionOrder.every(position => position >= 0), 'All four parameter sections are present');
  assert.ok(sectionOrder.every((position, index) => index === 0 || position > sectionOrder[index - 1]), 'Sections follow mode, organization/funding, temporal period and comparison exercises');
  await verifyVisibleRows();
  await verifyAutomaticYears();
  await verifyPendingComments();
  // The period presets keep the selected new year while comparing exercises.
  const presetFunction = html.match(/function setPreset\(t\)\{[^\n]+\}/)?.[0];
  assert.ok(presetFunction, 'Expected the existing setPreset entry point');
  const presetDates = { startDate: { value: '2027-01-01' }, endDate: { value: '2027-12-29' } };
  let comparing = true;
  const presetContext = vm.createContext({ Date, document: { getElementById: id => presetDates[id] }, calculateDays() {}, ComparisonUI: { getProgramYear: () => comparing ? 2027 : null } });
  presetContext.window = presetContext;
  vm.runInContext(presetFunction, presetContext);
  vm.runInContext("setPreset('mes1')", presetContext);
  assert.equal(presetDates.startDate.value, '2027-01-01');
  assert.equal(presetDates.endDate.value, '2027-01-30');
  presetDates.startDate.value = ''; presetDates.endDate.value = '';
  vm.runInContext("setPreset('semestre')", presetContext);
  assert.equal(presetDates.startDate.value, '2027-01-01', 'Presets use the implicit exercise even after dates were cleared');
  assert.equal(presetDates.endDate.value, '2027-06-30');
  comparing = false;
  vm.runInContext("setPreset('anual')", presetContext);
  assert.equal(presetDates.startDate.value, `${new Date().getFullYear()}-01-01`);

  const h = harness();
  await h.init();
  assert.equal(h.get('comparisonControls').hidden, true, 'Program mode starts without a reference request');
  assert.equal(h.pending.length, 0);
  await h.mode('compare');
  assert.equal(h.get('startDate').value, '2027-01-01', 'Selecting reference 2026 automatically selects new exercise 2027');
  assert.equal(h.get('endDate').value, '2027-12-29');
  const abandoned = h.pending.at(-1);
  assert.equal(h.get('comparisonResults').hidden, true);
  await h.mode('program');
  assert.equal(abandoned.signal.aborted, true);
  assert.equal(h.get('analysisPanel').hidden, true);
  await h.mode('compare');
  const active = h.pending.at(-1);
  abandoned.resolve(clone(dataset)); await tick();
  assert.equal(h.get('comparisonResults').hidden, true, 'Abandoned load cannot reveal old results');
  assert.throws(h.report, /termine de cargar/);
  active.resolve(clone(dataset)); await tick();
  assert.equal(h.report().totals.previousQuantity, 6);

  // Two rapid year changes must keep the newest response even if it resolves first.
  h.get('referenceYear').value = '2025'; void h.get('referenceYear').fire('change');
  const olderRequest = h.pending.at(-1);
  h.get('referenceYear').value = '2026'; void h.get('referenceYear').fire('change');
  const newerRequest = h.pending.at(-1), newerData = clone(dataset);
  newerData.records[0].quantities = [9, 0, 0];
  newerRequest.resolve(newerData); await tick(); olderRequest.resolve(clone(dataset)); await tick();
  assert.equal(h.report().totals.previousQuantity, 9);
  assert.equal(h.report().source.year, 2026);

  // Replacing the URL for the same year invalidates the previous dataset immediately.
  const replacement = ComparisonData.parseSource({ ...source2026, url: 'https://docs.google.com/spreadsheets/d/replacement_2026/edit' });
  h.updateSources([replacement, source2025]);
  assert.equal(h.get('comparisonResults').hidden, true);
  assert.throws(h.report, /termine de cargar/);
  h.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(h.report().source.url, replacement.url);

  await h.change('organization', 'Sin registro');
  assert.equal(h.get('comparisonResults').hidden, true);
  assert.equal(h.get('analysisPanel').hidden, true);
  assert.throws(h.report, /No hay una coincidencia/);
  await h.change('organization', 'Órgano A');
  await h.change('fundingType', 'FISCALES_CF');
  assert.equal(h.get('comparisonResults').hidden, true, 'Funding must match as well as organization');
  await h.change('fundingType', 'FISCALES');
  h.get('startDate').value = '2026-01-01'; h.get('endDate').value = '2026-12-29';
  h.context.ComparisonUI.refresh();
  assert.throws(h.report, /corresponder a 2027/, 'Report validation independently enforces the immediately following exercise');
  await h.get('startDate').fire('change');
  assert.equal(h.get('startDate').value, '2027-01-01');
  assert.equal(h.get('endDate').value, '2027-12-29');
  assert.equal(h.get('comparisonResults').hidden, false);

  await h.submit('Persona A', '<script>observación de A</script>');
  assert.equal(h.report().comments.length, 1);
  assert.equal(h.get('analysisStorageStatus').dataset.state, 'success');
  assert.ok(h.get('analysisComments').innerHTML.includes('&lt;script&gt;'));
  const original = clone(h.report().comments[0]);
  h.report().comments[0].text = 'Mutación externa';
  assert.equal(h.report().comments[0].text, original.text, 'Exported comments are copies');
  const saved = JSON.parse(h.storage.get('dgdypo.analysis.v1'));
  assert.equal(Object.keys(saved).length, 1);
  assert.equal(saved[Object.keys(saved)[0]][0].text, original.text);

  h.get('analysisText').value = 'Borrador sin guardar para A';
  await h.get('analysisText').fire('input');
  await h.change('organization', 'Órgano B');
  assert.equal(h.report().comments.length, 0);
  assert.equal(h.get('analysisText').value, '', 'A draft must not leak to another organization');
  assert.equal(h.get('analysisStorageStatus').textContent, '', 'A previous context success must not appear in the next context');
  await h.change('organization', 'Órgano A');
  assert.equal(h.get('analysisText').value, 'Borrador sin guardar para A');
  assert.equal(h.report().comments.length, 2, 'The saved comment and the restored unsaved draft are both exportable');

  // Editing retains an ID and affects the data sent to PDF/Excel/export.
  await h.get('analysisComments').fire('click', { target: { closest(selector) { return selector === '[data-edit-comment]' ? { dataset: { editComment: original.id } } : null; } } });
  assert.equal(h.get('cancelAnalysisEdit').hidden, false);
  await h.submit('Persona A editada', 'Comentario corregido');
  assert.equal(h.report().comments[0].id, original.id);
  assert.equal(h.report().comments[0].text, 'Comentario corregido');
  assert.ok(h.report().comments[0].updatedAt);
  await h.get('downloadAnalysis').fire('click');
  const downloaded = JSON.parse(await h.blobs.get(h.downloads.at(-1).href).text());
  assert.equal(downloaded.comments[0].text, 'Comentario corregido');
  assert.equal(downloaded.context.source.url, replacement.url);

  const validImport = { ...original, id: 'imported-1', text: 'Comentario desde respaldo' };
  await h.import({ ...downloaded, comments: [validImport, { ...validImport, id: 'invalid', text: '' }] });
  assert.equal(h.report().comments.length, 1, 'An invalid comment rejects the entire import');
  assert.equal(h.get('analysisStorageStatus').dataset.state, 'error');
  await h.import({ ...downloaded, context: { ...downloaded.context, funding: 'OTRO' }, comments: [validImport] });
  assert.equal(h.report().comments.length, 1, 'A backup for another funding source cannot be imported');
  await h.import({ ...downloaded, comments: [validImport] });
  assert.equal(h.report().comments.length, 2);
  await h.import({ ...downloaded, comments: [validImport] });
  assert.equal(h.report().comments.length, 2, 'Reimport is idempotent by comment ID');

  const slowFile = deferred(), importInput = h.get('importAnalysis');
  importInput.files = [{ size: 100, text: () => slowFile.promise }];
  const importing = importInput.fire('change');
  await h.change('organization', 'Órgano B');
  slowFile.resolve(JSON.stringify({ ...downloaded, comments: [{ ...validImport, id: 'raced' }] }));
  await importing;
  assert.equal(h.report().comments.length, 0, 'A context change during file read cannot attach comments to another context');
  await h.change('organization', 'Órgano A');
  assert.equal(h.report().comments.length, 2);

  // A storage failure keeps exportable in-session data and stays visible across contexts.
  h.blockStorage(true);
  await h.submit('Persona A', 'Guardado sólo en memoria');
  assert.equal(h.report().comments.length, 3);
  assert.equal(h.get('analysisStorageStatus').dataset.state, 'error');
  assert.match(h.get('analysisStorageStatus').textContent, /persistente/);
  await h.change('organization', 'Órgano B');
  assert.match(h.get('analysisStorageStatus').textContent, /persistente/);
  h.blockStorage(false);
  await h.submit('Persona B', 'Almacenamiento recuperado');
  assert.equal(h.get('analysisStorageStatus').dataset.state, 'success');
  await h.change('organization', 'Órgano A');
  assert.equal(h.get('analysisStorageStatus').textContent, '');
  assert.equal(h.report().comments.length, 3);

  // A corrupted saved entry must not leave a partial recovery from earlier entries.
  const contextKey = Object.keys(JSON.parse(h.storage.get('dgdypo.analysis.v1')))[0];
  const broken = harness({ saved: { 'dgdypo.analysis.v1': JSON.stringify({ [contextKey]: [original], invalid: [{}] }) } });
  await ready(broken);
  // Use the same replacement URL as the stored context before checking recovery.
  broken.updateSources([replacement]); broken.pending.at(-1).resolve(clone(dataset)); await tick();
  assert.equal(broken.report().comments.length, 0, 'Recovery is atomic if any stored entry is corrupt');
  assert.equal(broken.get('analysisStorageStatus').dataset.state, 'error');

  const duplicates = clone(dataset);
  duplicates.records.push({ ...duplicates.records[0], row: 5 });
  void h.get('reloadReference').fire('click'); h.pending.at(-1).resolve(duplicates); await tick();
  assert.equal(h.get('comparisonResults').hidden, true);
  assert.throws(h.report, /varias filas/);
  await h.mode('program');
  assert.equal(h.get('comparisonControls').hidden, true);
  assert.equal(h.get('analysisPanel').hidden, true);
  console.log('Comparison UI OK: simplified controls, automatic following years/leap dates, independent signature name, section order, zero-row filtering/full totals, headings, request races, matching, comment contexts, backups and storage failures.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
