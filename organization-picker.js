/* Searchable organism selector. Catalog/reference data and selection live only in memory. */
(function (root) {
  'use strict';
  const state = { catalog: [], reference: [], catalogAvailable: null, selected: '', initialized: false };
  let search, select, status;

  function key(value) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-MX');
  }
  function searchKey(value) { return key(value).replace(/\s/g, ''); }

  function entries() {
    const merged = new Map();
    state.catalog.forEach(entry => merged.set(key(entry.name), { ...entry }));
    state.reference.forEach(name => {
      const normalized = key(name);
      if (!merged.has(normalized)) merged.set(normalized, { name, acronym: '' });
    });
    return Array.from(merged.values());
  }

  function render(preferred = state.selected) {
    if (!state.initialized) return;
    const available = entries();
    const selected = String(preferred || '');
    const selectedKey = key(selected);
    const all = available.slice();
    if (selectedKey && !all.some(entry => key(entry.name) === selectedKey)) all.push({ name: selected, acronym: '' });
    const query = searchKey(search.value);
    const matches = all.filter(entry => !query || searchKey(entry.name).includes(query) || searchKey(entry.acronym).includes(query));
    const visible = all.filter(entry => matches.includes(entry) || (selectedKey && key(entry.name) === selectedKey));
    const retained = !!selectedKey && !matches.some(entry => key(entry.name) === selectedKey);

    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Seleccione un organismo';
    select.appendChild(placeholder);
    visible.forEach(entry => {
      const option = document.createElement('option');
      // A later catalog may use different case/accents for an already selected reference name.
      option.value = selectedKey && key(entry.name) === selectedKey ? selected : entry.name;
      option.textContent = entry.acronym ? `${entry.name} (${entry.acronym})` : entry.name;
      select.appendChild(option);
    });
    select.value = selected;
    state.selected = selected;
    search.disabled = !available.length;
    if (available.length) select.disabled = false;

    let message;
    if (!available.length && state.catalogAvailable === false) {
      message = 'El catálogo no está disponible. Puede escribir el organismo manualmente.';
      if (selected) message += ' Se conserva la selección actual.';
    } else if (!available.length && state.catalogAvailable === null) message = 'Cargando el catálogo de organismos…';
    else if (!matches.length) message = 'No hay organismos que coincidan con la búsqueda. Revise la búsqueda.';
    else if (query) message = `${matches.length} coincidencias de ${all.length} organismos.`;
    else message = `${all.length} organismos disponibles. Busque por nombre o acrónimo.`;
    if (retained) message += ' Se mantiene visible el organismo seleccionado aunque no coincide con la búsqueda.';
    if (state.catalogAvailable === false && available.length) message += ' Se muestran los organismos de la fuente de comparación; el catálogo general no está disponible.';
    status.textContent = message;
  }

  function init() {
    if (state.initialized) return true;
    search = document.getElementById('organizationSearch');
    select = document.getElementById('organization');
    status = document.getElementById('organizationSearchStatus');
    if (!search || !select || !status) return false;
    state.initialized = true;
    state.selected = select.value || state.selected;
    search.setAttribute('aria-controls', 'organization');
    search.setAttribute('autocomplete', 'off');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    search.addEventListener('input', () => render(select.value));
    select.addEventListener('change', () => {
      state.selected = select.value;
      if (state.selected) {
        const fallback = document.getElementById('organizationFallback');
        if (fallback) fallback.value = '';
      }
      render(state.selected);
    }, true);
    render();
    return true;
  }

  function setCatalog(values) {
    const normalized = new Map();
    (Array.isArray(values) ? values : []).forEach(value => {
      if (!value || typeof value.name !== 'string' || !value.name.trim()) return;
      const name = value.name.trim();
      const acronym = typeof value.acronym === 'string' ? value.acronym.trim() : '';
      const existing = normalized.get(key(name));
      if (!existing) normalized.set(key(name), { name, acronym });
      else if (!existing.acronym && acronym) existing.acronym = acronym;
    });
    state.catalog = Array.from(normalized.values());
    state.catalogAvailable = true;
    // The existing loader may have replaced select options before delivering its catalog.
    render(state.selected || select?.value || '');
  }

  function setReferenceOrganizations(values) {
    const normalized = new Map();
    (Array.isArray(values) ? values : []).forEach(value => {
      if (typeof value === 'string' && value.trim() && !normalized.has(key(value))) normalized.set(key(value), value.trim());
    });
    state.reference = Array.from(normalized.values());
    render(select?.value || state.selected);
  }

  function setUnavailable() {
    state.catalog = [];
    state.catalogAvailable = false;
    render(state.selected || select?.value || '');
  }

  root.OrganizationPicker = Object.freeze({ init, setCatalog, setReferenceOrganizations, setUnavailable });
  if (document.readyState === 'interactive' || document.readyState === 'complete') init();
  else root.addEventListener('DOMContentLoaded', init, { once: true });
})(typeof globalThis !== 'undefined' ? globalThis : this);
