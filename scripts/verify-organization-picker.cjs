// Focused DOM checks for lookup/selection behavior; no network or persistent storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'organization-picker.js'), 'utf8');

function harness({ readyState = 'loading' } = {}) {
  const elements = new Map(), created = [], windowListeners = new Map(), observedChanges = [];
  class Element {
    constructor(tagName) {
      this.tagName = tagName; this.children = []; this.attributes = {}; this.listeners = [];
      this._value = ''; this.textContent = ''; this.disabled = false;
      created.push(this);
    }
    set value(value) {
      const text = String(value);
      this._value = this.tagName === 'select' && !this.children.some(child => child.value === text) ? '' : text;
    }
    get value() { return this._value; }
    get options() { return this.children; }
    set innerHTML(_) { throw Error('Use safe DOM construction, not HTML interpolation.'); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, callback, options) { this.listeners.push({ type, callback, capture: options === true || !!options?.capture }); }
    appendChild(child) { this.children.push(child); if (this.tagName === 'select' && this.children.length === 1) this._value = child.value; return child; }
    replaceChildren(...children) { this.children = []; this._value = ''; children.forEach(child => this.appendChild(child)); }
    fire(type) {
      const event = { type, target: this };
      this.listeners.filter(listener => listener.type === type).sort((a, b) => Number(b.capture) - Number(a.capture)).forEach(listener => listener.callback(event));
    }
  }
  for (const [id, tag] of [['organizationSearch', 'input'], ['organization', 'select'], ['organizationSearchStatus', 'p'], ['organizationFallback', 'input']]) {
    elements.set(id, new Element(tag));
  }
  const get = id => elements.get(id);
  function placeholder() { const option = new Element('option'); option.value = ''; option.textContent = 'Seleccione un organismo'; return option; }
  get('organization').appendChild(placeholder());
  get('organization').addEventListener('change', () => observedChanges.push({ value: get('organization').value, fallback: get('organizationFallback').value }));
  const context = vm.createContext({
    document: { readyState, getElementById: get, createElement: tag => new Element(tag) },
    addEventListener(type, callback) { windowListeners.set(type, callback); },
    fetch() { throw Error('The picker must not perform network requests.'); },
    console,
  });
  Object.defineProperty(context, 'localStorage', { get() { throw Error('The picker must not use persistent storage.'); } });
  vm.runInContext(source, context, { filename: 'organization-picker.js' });
  return {
    api: context.OrganizationPicker, get, created, observedChanges,
    domReady() { windowListeners.get('DOMContentLoaded')?.(); },
    options: () => get('organization').options,
    search(value) { get('organizationSearch').value = value; get('organizationSearch').fire('input'); },
    choose(value) { get('organization').value = value; get('organization').fire('change'); },
    resetSelectLikeLoader() { get('organization').replaceChildren(placeholder()); },
  };
}

const catalog = [
  { name: 'Jefatura de Gobierno de la Ciudad de México', acronym: 'JGCDMX' },
  { name: 'Secretaría de Administración y Finanzas', acronym: 'SAF' },
  { name: 'Organismo, "de prueba" <img src=x onerror=alert(1)>', acronym: 'XSS' },
  { name: 'Organismo sin acrónimo', acronym: '' },
  { name: '  SECRETARIA   DE ADMINISTRACION Y FINANZAS ', acronym: '' },
];
const h = harness();
h.api.setCatalog(catalog); // Data arriving before DOMContentLoaded is retained.
assert.equal(h.options().length, 1);
h.domReady();
assert.equal(h.options().length, 5, 'Catalog names deduplicate case, accents and repeated spaces');
assert.equal(h.get('organization').value, '', 'Loading data never selects the first organism');
assert.equal(h.options()[0].value, '', 'A placeholder is always present');
assert.equal(h.get('organizationSearch').attributes['aria-controls'], 'organization');
assert.equal(h.get('organizationSearchStatus').attributes.role, 'status');
assert.equal(h.get('organizationSearchStatus').attributes['aria-live'], 'polite');
assert.equal(h.get('organizationSearchStatus').attributes['aria-atomic'], 'true');
assert.equal(h.get('organizationSearch').disabled, false);
assert.ok(h.options().some(option => option.textContent === `${catalog[0].name} (JGCDMX)`));
assert.equal(h.options().find(option => option.value === catalog[3].name).textContent, catalog[3].name, 'Missing acronyms stay absent');
assert.equal(h.api.init(), true, 'Initialization is idempotent');

h.search(' j g c d m x ');
assert.equal(h.options().length, 2, 'Acronym searches ignore spaces and case');
assert.equal(h.options()[1].value, catalog[0].name, 'Values retain original names');
assert.equal(h.get('organization').value, '', 'Searching does not auto-select a result');
h.search('administracionyFINANZAS');
assert.equal(h.options().length, 2, 'Name searches ignore accents/case/spaces');
assert.equal(h.options()[1].value, catalog[1].name);
h.get('organizationFallback').value = 'ORGANISMO MANUAL ANTERIOR';
h.choose(catalog[1].name);
assert.deepEqual(h.observedChanges, [{ value: catalog[1].name, fallback: '' }], 'Fallback clears before existing change listeners run, without a second event');
h.search('nada coincide');
assert.equal(h.options().length, 2, 'An unmatched selection stays visible beside the placeholder');
assert.equal(h.get('organization').value, catalog[1].name);
assert.match(h.get('organizationSearchStatus').textContent, /No hay organismos.*Revise la búsqueda/);
assert.match(h.get('organizationSearchStatus').textContent, /seleccionado aunque no coincide/);
assert.equal(h.observedChanges.length, 1, 'Filtering emits no synthetic change events');
h.choose('');
assert.equal(h.options().length, 1, 'A no-match search with no selection has only the placeholder');
assert.equal(h.get('organization').value, '');
h.search('');
assert.equal(h.options().length, 5);

h.api.setReferenceOrganizations(['Secretaria de Administracion y Finanzas', 'Órgano de referencia', '  ORGANO\u00a0DE   REFERENCIA ']);
assert.equal(h.options().length, 6, 'Reference names merge with the catalog without inventing acronyms');
const reference = h.options().find(option => option.value === 'Órgano de referencia');
assert.equal(reference.textContent, 'Órgano de referencia');
h.choose(reference.value);
const changesBeforeRender = h.observedChanges.length;
h.api.setReferenceOrganizations([]);
assert.equal(h.get('organization').value, reference.value, 'Clearing reference data preserves the current selection');
assert.ok(h.options().some(option => option.value === reference.value));
h.resetSelectLikeLoader();
h.api.setCatalog(catalog);
assert.equal(h.get('organization').value, reference.value, 'A later catalog survives the legacy loader replacing select options');
assert.equal(h.observedChanges.length, changesBeforeRender);

h.search('XSS');
const unsafe = h.options().find(option => option.value === catalog[2].name);
assert.equal(unsafe.textContent, `${catalog[2].name} (XSS)`, 'Untrusted names remain literal option text');
assert.ok(h.created.every(element => ['input', 'select', 'p', 'option'].includes(element.tagName)), 'No markup or executable element is created from names');

// Reference selection first, then a differently accented/cased catalog entry.
const earlyReference = harness();
earlyReference.domReady();
earlyReference.api.setReferenceOrganizations(['ORGANO DE REFERENCIA']);
earlyReference.choose('ORGANO DE REFERENCIA');
earlyReference.resetSelectLikeLoader();
earlyReference.api.setCatalog([{ name: 'Órgano de referencia', acronym: 'REF' }]);
assert.equal(earlyReference.get('organization').value, 'ORGANO DE REFERENCIA');
assert.equal(earlyReference.options().length, 2);
assert.equal(earlyReference.options()[1].textContent, 'Órgano de referencia (REF)');
assert.equal(earlyReference.observedChanges.length, 1);

// A failed general catalog can still use organism names from the live comparison.
const unavailable = harness({ readyState: 'complete' });
unavailable.api.setUnavailable();
assert.equal(unavailable.get('organizationSearch').disabled, true);
assert.match(unavailable.get('organizationSearchStatus').textContent, /no está disponible.*manualmente/);
unavailable.api.setReferenceOrganizations(['Órgano alternativo', 'Segundo organismo']);
assert.equal(unavailable.get('organizationSearch').disabled, false);
unavailable.search('organoalternativo');
assert.equal(unavailable.options().length, 2);
unavailable.get('organizationFallback').value = 'NOMBRE ANTERIOR';
unavailable.choose('Órgano alternativo');
assert.equal(unavailable.observedChanges.at(-1).fallback, '');
unavailable.api.setUnavailable();
assert.equal(unavailable.get('organization').value, 'Órgano alternativo');
assert.equal(unavailable.get('organizationSearch').disabled, false, 'Reference data keeps search available after a catalog failure');
unavailable.api.setReferenceOrganizations([]);
assert.equal(unavailable.get('organizationSearch').disabled, true);
assert.equal(unavailable.get('organization').value, 'Órgano alternativo');
assert.equal(unavailable.options()[0].value, '');
assert.match(unavailable.get('organizationSearchStatus').textContent, /conserva la selección actual/);
unavailable.api.setCatalog([{ name: 'Nuevo organismo', acronym: 'NVO' }]);
assert.equal(unavailable.get('organizationSearch').disabled, false);
assert.equal(unavailable.get('organization').value, 'Órgano alternativo');

console.log('Organization picker OK: accessible counts, name/acronym search, accents/spaces, safe DOM, preserved selections, async catalog/reference merging, failed catalogs and fallback clearing; no storage/network.');
