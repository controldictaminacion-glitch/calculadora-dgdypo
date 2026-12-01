/* Interfaz y análisis locales. Las fuentes publicadas se administran en exercises.json. */
(function () {
  'use strict';
  const STORAGE_KEY = 'dgdypo.analysis.v1';
  const state = { mode: 'program', sources: [], source: null, dataset: null, loading: false, error: '', request: 0, controller: null, comments: Object.create(null), drafts: Object.create(null), contextKey: '', editing: null, storageWarning: '', initialized: false,
    generalFunding: [], fundingSignature: '', referenceNamesSignature: '', previousPreview: null };
  const el = id => document.getElementById(id);
  const escape = value => reportEscape(value);
  const signed = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('es-MX')}`;
  const moneyDelta = value => `${value > .000001 ? '+' : value < -.000001 ? '−' : ''}${formatMXN(Math.abs(value) < .000001 ? 0 : Math.abs(value))}`;
  const deltaClass = value => value > .000001 ? 'delta-up' : value < -.000001 ? 'delta-down' : '';
  const dateTime = value => new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(new Date(value));

  function selection() {
    return { source: state.source && { year: state.source.year, url: state.source.url, sheetName: state.source.sheetName }, organization: getOrganizationValue(), funding: getFundingValue(), startDate: el('startDate').value, endDate: el('endDate').value };
  }
  function keyFor(context) {
    if (!context.source || !context.organization || !context.funding) return '';
    return JSON.stringify([context.source.year, context.source.url, context.source.sheetName, ComparisonData.normalizeKey(context.organization), ComparisonData.normalizeKey(context.funding), context.startDate, context.endDate]);
  }
  function isLeapYear(year) { return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0); }
  function validDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const monthDays = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= monthDays[month - 1];
  }
  function getProgramYear() { return state.mode === 'compare' && state.source ? state.source.year + 1 : null; }
  function syncComparisonDates() {
    const year = getProgramYear();
    if (!year) return false;
    let changed = false;
    for (const id of ['startDate', 'endDate']) {
      const value = el(id).value;
      // Una fecha vacía o inválida conserva su error; sólo se cambia el año de fechas válidas.
      if (!validDate(value)) continue;
      let suffix = value.slice(4);
      if (suffix === '-02-29' && !isLeapYear(year)) suffix = '-02-28';
      const updated = `${year}${suffix}`;
      if (value !== updated) { el(id).value = updated; changed = true; }
    }
    return changed;
  }
  function periodError() {
    const { startDate, endDate } = selection();
    if (!validDate(startDate) || !validDate(endDate) || endDate < startDate || calculatedDays <= 0) return 'Seleccione fechas válidas para el programa nuevo.';
    const year = getProgramYear();
    if (Number(startDate.slice(0, 4)) !== year || Number(endDate.slice(0, 4)) !== year) return `Las fechas del programa nuevo deben corresponder a ${year}, el año siguiente al ejercicio ${state.source.year}.`;
    return '';
  }
  function updateReferenceOrganizations() {
    const names = state.mode === 'compare' && state.dataset && !state.loading
      ? Array.from(new Map(state.dataset.records.map(record => [ComparisonData.normalizeKey(record.organization), record.organization])).values()) : [];
    const signature = JSON.stringify(names);
    if (signature === state.referenceNamesSignature) return;
    state.referenceNamesSignature = signature;
    if (typeof OrganizationPicker !== 'undefined' && typeof OrganizationPicker.setReferenceOrganizations === 'function') OrganizationPicker.setReferenceOrganizations(names);
  }
  function updateFundingCompatibility() {
    const select = el('fundingType'), message = el('fundingCompatibilityMessage');
    const selected = select.value;
    const existing = Array.from(select.options || []).find(option => option.value === selected);
    const original = state.generalFunding;
    const isReady = state.mode === 'compare' && state.dataset && !state.loading;
    const organizationKey = ComparisonData.normalizeKey(getOrganizationValue());
    const matching = isReady && organizationKey ? state.dataset.records.filter(record => ComparisonData.normalizeKey(record.organization) === organizationKey) : [];
    const available = new Map();
    matching.forEach(record => {
      const key = ComparisonData.normalizeKey(record.funding);
      if (!available.has(key)) available.set(key, record.funding);
    });
    let options;
    if (isReady && organizationKey) {
      options = [original.find(option => !option.value) || { value: '', text: 'Seleccione una opción' }];
      available.forEach((funding, key) => {
        if (key === 'OTRO') return;
        const known = original.find(option => ComparisonData.normalizeKey(option.value) === key);
        options.push(known || { value: funding, text: funding });
      });
      if (selected && selected !== 'OTRO' && !options.some(option => option.value === selected)) options.push({ value: selected, text: existing?.textContent || selected });
      options.push(original.find(option => option.value === 'OTRO') || { value: 'OTRO', text: 'OTRO' });
    } else {
      options = original.slice();
      if (selected && !options.some(option => option.value === selected)) options.push({ value: selected, text: existing?.textContent || selected });
    }
    const signature = JSON.stringify(options);
    if (signature !== state.fundingSignature) {
      state.fundingSignature = signature;
      select.innerHTML = '';
      options.forEach(item => { const option = document.createElement('option'); option.value = item.value; option.textContent = item.text; select.appendChild(option); });
      select.value = selected;
    }
    if (!message) return;
    message.hidden = state.mode !== 'compare';
    message.dataset.state = '';
    if (!isReady) message.textContent = 'Los financiamientos disponibles se mostrarán al cargar el ejercicio anterior.';
    else if (!organizationKey) message.textContent = 'Seleccione un organismo para consultar sus financiamientos disponibles.';
    else if (!available.size) { message.textContent = 'El organismo seleccionado no tiene financiamientos registrados en este ejercicio. La selección actual se conserva para su revisión.'; message.dataset.state = 'error'; }
    else if (getFundingValue() && !available.has(ComparisonData.normalizeKey(getFundingValue()))) {
      message.textContent = 'El financiamiento seleccionado no tiene coincidencia para este organismo. Se conserva la selección; elija un financiamiento disponible para comparar.';
      message.dataset.state = 'error';
    } else message.textContent = `${available.size} ${available.size === 1 ? 'financiamiento disponible' : 'financiamientos disponibles'} para este organismo. La opción OTRO permite capturar otro financiamiento.`;
  }
  function copyStateKey() {
    const match = state.dataset && ComparisonData.findRecord(state.dataset, getOrganizationValue(), getFundingValue());
    return JSON.stringify([state.mode, keyFor(selection()), state.request, quantities, match?.record ? [match.record.row, match.record.quantities] : null]);
  }
  function copyStatus(text, kind = '') {
    const message = el('usePreviousProgramStatus');
    if (message) { message.textContent = text; message.dataset.state = kind; }
  }
  function clearPreviousPreview(message = '') {
    const hadPreview = !!state.previousPreview;
    state.previousPreview = null;
    if (el('previousProgramConfirmation')) el('previousProgramConfirmation').hidden = true;
    if (message && hadPreview) copyStatus(message, 'error');
  }
  function previousPlan(data) {
    const plan = ComparisonData.preparePreviousProgram(state.dataset, data.record, levelsData);
    if (plan.unmatched.length) throw Error(`No se copió ningún folio: hay montos sin nivel equivalente en el tabulador actual: ${plan.unmatched.map(item => `${formatMXN(item.base)} (${item.quantity.toLocaleString('es-MX')} folios)`).join('; ')}.`);
    return plan;
  }
  function applyPreviousProgram(plan, expectedKey) {
    const data = dataForReport();
    if (copyStateKey() !== expectedKey) throw Error('La selección o las cantidades cambiaron. Revise nuevamente el ejercicio anterior antes de copiar.');
    const currentPlan = previousPlan(data);
    if (JSON.stringify(plan.quantities) !== JSON.stringify(currentPlan.quantities)) throw Error('Los datos anteriores cambiaron. Actualice la revisión antes de copiar.');
    clearPreviousPreview();
    quantities.splice(0, quantities.length, ...currentPlan.quantities);
    currentPlan.quantities.forEach((quantity, index) => { const input = el(`qty-${index}`); if (input) input.value = quantity || ''; });
    updateTotals();
    copyStatus(`Se copiaron ${currentPlan.matchedFolios.toLocaleString('es-MX')} folios del ejercicio ${data.source.year} como base del programa nuevo. Puede modificar las cantidades.`, 'success');
  }
  function usePreviousProgram() {
    clearPreviousPreview();
    try {
      const data = dataForReport(), plan = previousPlan(data), key = copyStateKey();
      if (plan.quantities.every((quantity, index) => quantity === quantities[index])) { copyStatus('El programa nuevo ya tiene las mismas cantidades que el ejercicio anterior. No se realizaron cambios.', 'success'); return; }
      if (quantities.some(quantity => quantity > 0)) {
        state.previousPreview = { plan, key };
        if (el('previousProgramConfirmation')) el('previousProgramConfirmation').hidden = false;
        copyStatus(`Se reemplazarán las cantidades capturadas por ${plan.matchedFolios.toLocaleString('es-MX')} folios del ejercicio ${data.source.year}. Confirme para continuar.`);
      } else applyPreviousProgram(plan, key);
    } catch (error) { clearPreviousPreview(); copyStatus(error.message, 'error'); }
  }
  function confirmPreviousProgram() {
    const preview = state.previousPreview;
    if (!preview) { copyStatus('La revisión anterior ya no está vigente. Vuelva a seleccionar “Usar ejercicio anterior como base”.', 'error'); return; }
    try { applyPreviousProgram(preview.plan, preview.key); }
    catch (error) { clearPreviousPreview(); copyStatus(error.message, 'error'); }
  }
  function dataForReport() {
    if (state.mode !== 'compare') throw Error('Seleccione el modo de comparación.');
    if (!state.source) throw Error('Agregue o seleccione una fuente del ejercicio anterior.');
    if (state.loading) throw Error('Espere a que termine de cargar el ejercicio anterior.');
    if (!state.dataset) throw Error(state.error || 'Actualice la fuente del ejercicio anterior.');
    if (!getOrganizationValue() || !getFundingValue()) throw Error('Seleccione organismo y tipo de financiamiento.');
    const match = ComparisonData.findRecord(state.dataset, getOrganizationValue(), getFundingValue());
    if (match.status === 'missing') throw Error('No hay una coincidencia de organismo y financiamiento en el ejercicio anterior.');
    if (match.status === 'ambiguous') throw Error('Hay varias filas para el mismo organismo y financiamiento. Corrija la fuente para evitar duplicar folios.');
    const error = periodError();
    if (error) throw Error(error);
    if (typeof ReportValidation !== 'undefined' && typeof ReportValidation.getCurrentProgram === 'function') ReportValidation.getCurrentProgram();
    const context = selection();
    const organizationKey = typeof normalizeOrganizationName === 'function' ? normalizeOrganizationName(context.organization)
      : String(context.organization).trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-MX');
    const acronym = typeof organizationAcronyms !== 'undefined' && typeof organizationAcronyms.get === 'function'
      ? organizationAcronyms.get(organizationKey) || '' : '';
    return { ...context, ...ComparisonData.compare(state.dataset, match.record, levelsData, quantities, calculatedDays), record: match.record,
      comments: commentsForReport(context), validatedBy: el('validatedBy').value.trim(), signatureName: el('signatureName').value.trim(), acronym };
  }
  function status(text, kind = '') {
    el('comparisonLoadStatus').textContent = text;
    el('comparisonLoadStatus').dataset.state = kind;
  }
  function newCommentId() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  function rememberDraft() {
    if (!state.contextKey) return;
    const previous = state.drafts[state.contextKey] || {};
    const author = el('analysisAuthor').value, text = el('analysisText').value, editing = state.editing;
    const draft = { author, text, editing };
    if (text.trim()) {
      const continuing = previous.id && previous.editing === editing;
      const changed = previous.author !== author || previous.text !== text || previous.editing !== editing;
      const now = new Date().toISOString();
      draft.id = continuing ? previous.id : newCommentId();
      draft.createdAt = continuing ? previous.createdAt : now;
      draft.updatedAt = changed ? now : previous.updatedAt || now;
    }
    state.drafts[state.contextKey] = draft;
  }
  function commentsForReport(context) {
    const key = keyFor(context);
    const comments = (state.comments[key] || []).map(comment => ({ ...comment }));
    // refresh lee el contexto nuevo antes de restaurar su formulario: no mezclar el borrador anterior.
    if (key !== state.contextKey || !el('analysisText').value.trim()) return comments;
    rememberDraft();
    const draft = state.drafts[key];
    const author = draft.author.trim() || el('validatedBy').value.trim() || el('signatureName').value.trim() || 'Persona encargada';
    const text = draft.text.trim();
    if (draft.editing) {
      const index = comments.findIndex(comment => comment.id === draft.editing);
      if (index < 0) throw Error('No se encontró el comentario que desea editar.');
      if (comments[index].author !== author || comments[index].text !== text) {
        comments[index] = { ...comments[index], author, text, updatedAt: draft.updatedAt };
      }
    } else {
      const index = comments.findIndex(comment => comment.id === draft.id);
      if (index < 0) comments.push({ id: draft.id, author, text, createdAt: draft.createdAt });
      else if (comments[index].author !== author || comments[index].text !== text) {
        comments[index] = { ...comments[index], author, text, updatedAt: draft.updatedAt };
      }
    }
    return validateComments(comments);
  }
  function switchAnalysis(contextKey) {
    if (contextKey === state.contextKey) return;
    rememberDraft();
    state.contextKey = contextKey;
    const draft = state.drafts[contextKey] || {};
    el('analysisAuthor').value = draft.author || '';
    el('analysisText').value = draft.text || '';
    state.editing = draft.editing || null;
    el('saveAnalysis').textContent = state.editing ? 'Guardar cambios' : 'Guardar comentario';
    el('cancelAnalysisEdit').hidden = !state.editing;
    el('analysisStorageStatus').textContent = state.storageWarning;
    el('analysisStorageStatus').dataset.state = state.storageWarning ? 'error' : '';
    renderComments();
  }
  function refresh() {
    if (!state.initialized) return;
    updateReferenceOrganizations();
    updateFundingCompatibility();
    if (state.previousPreview && state.previousPreview.key !== copyStateKey()) clearPreviousPreview('La selección o las cantidades cambiaron. Revise nuevamente antes de reemplazar los folios.');
    if (el('usePreviousProgram')) el('usePreviousProgram').disabled = true;
    el('comparisonControls').hidden = state.mode !== 'compare';
    el('comparisonResults').hidden = true;
    el('analysisPanel').hidden = true;
    const start = el('startDate').value, end = el('endDate').value;
    if (state.mode !== 'compare') { switchAnalysis(''); return; }
    if (!state.source) { status('No hay fuentes configuradas. Abra “Administrar ejercicios” para agregar una.'); switchAnalysis(''); return; }
    if (state.loading) { status(`Cargando el ejercicio ${state.source.year}…`); switchAnalysis(''); return; }
    if (state.error) { status(state.error, 'error'); switchAnalysis(''); return; }
    if (!state.dataset) { status('Actualice la fuente para consultar el ejercicio anterior.'); switchAnalysis(''); return; }
    let data;
    try { data = dataForReport(); } catch (error) { clearPreviousPreview('La comparación cambió o dejó de ser válida. Revise nuevamente antes de reemplazar los folios.'); status(error.message, 'error'); switchAnalysis(''); return; }
    if (el('usePreviousProgram')) el('usePreviousProgram').disabled = false;
    status(`Coincidencia encontrada en la fila ${data.record.row}. ${state.dataset.records.length} registros disponibles en la fuente.`, 'success');
    el('comparisonResults').hidden = false;
    el('analysisPanel').hidden = false;
    el('previousQuantityHeading').textContent = `Folios ${data.source.year}`;
    el('previousCostHeading').textContent = `Costo ${data.source.year} actual`;
    const visibleRows = data.rows.filter(row => row.previousQuantity > 0 || row.currentQuantity > 0);
    el('comparisonTableCaption').textContent = visibleRows.length
      ? `Se muestran ${visibleRows.length} montos con folios en alguno de los dos ejercicios. Las filas en cero en ambos ejercicios se ocultan.`
      : 'No hay folios en ninguno de los dos ejercicios para esta selección.';
    const t = data.totals;
    el('comparisonSummary').innerHTML = `<article><span>Ejercicio anterior ${data.source.year}</span><strong>${formatMXN(t.previousTotal)}</strong><span>${t.previousQuantity.toLocaleString('es-MX')} folios · costo proyectado</span></article><article><span>Programa nuevo ${start.slice(0, 4)}</span><strong>${formatMXN(t.currentTotal)}</strong><span>${t.currentQuantity.toLocaleString('es-MX')} folios · ${data.days} días</span></article><article><span>Diferencia: nuevo − anterior</span><strong>${moneyDelta(t.totalDelta)}</strong><span>${signed(t.quantityDelta)} folios · ${Math.abs(t.totalDelta) < .000001 ? 'sin cambio de costo' : t.totalDelta > 0 ? 'incremento de costo' : 'reducción de costo'}</span></article>`;
    el('comparisonTableBody').innerHTML = visibleRows.length ? visibleRows.map(row => {
      const origin = row.sourceColumn ? `Columna ${row.sourceColumn}, fila ${data.record.row}` : 'Monto nuevo sin columna en la fuente';
      return `<tr><td>${row.level ? `Nivel ${escape(row.level)}` : 'Sin nivel equivalente'}<small>${escape(origin)}</small></td><td>${formatMXN(row.base)}</td><td>${row.previousQuantity.toLocaleString('es-MX')}</td><td>${row.currentQuantity.toLocaleString('es-MX')}</td><td class="${deltaClass(row.quantityDelta)}">${signed(row.quantityDelta)}</td><td>${formatMXN(row.previousTotal)}</td><td>${formatMXN(row.currentTotal)}</td><td class="${deltaClass(row.totalDelta)}">${moneyDelta(row.totalDelta)}</td></tr>`;
    }).join('') : '<tr><td colspan="8">Sin folios en ninguno de los dos ejercicios.</td></tr>';
    el('comparisonTableFoot').innerHTML = `<tr><td colspan="2">TOTALES</td><td>${t.previousQuantity.toLocaleString('es-MX')}</td><td>${t.currentQuantity.toLocaleString('es-MX')}</td><td>${signed(t.quantityDelta)}</td><td>${formatMXN(t.previousTotal)}</td><td>${formatMXN(t.currentTotal)}</td><td>${moneyDelta(t.totalDelta)}</td></tr>`;
    const special = visibleRows.filter(row => !row.level);
    el('specialAmountsNotice').textContent = `${special.length} montos de la fuente no tienen nivel equivalente en el tabulador actual. Se conservan con sus folios anteriores y cero folios nuevos; sus diferencias están incluidas en los totales. La equivalencia se determina por el monto mensual, ya que la hoja no contiene claves de nivel.`;
    el('specialAmountsNotice').hidden = !special.length;
    switchAnalysis(keyFor(data));
    el('analysisContext').textContent = `${data.source.year} / ${start.slice(0, 4)} · ${data.organization} · ${data.funding} · ${start} al ${end}.`;
  }
  async function loadReference() {
    state.controller?.abort();
    const request = ++state.request;
    state.source = state.sources.find(source => String(source.year) === el('referenceYear').value) || null;
    state.dataset = null; state.error = ''; state.loading = !!state.source;
    if (syncComparisonDates()) calculateDays();
    refresh();
    if (!state.source || state.mode !== 'compare') { state.loading = false; return; }
    const controller = new AbortController(); state.controller = controller;
    try {
      const dataset = await loadExerciseDataset(state.source, { signal: controller.signal });
      if (request !== state.request) return;
      state.dataset = dataset;
    } catch (error) {
      if (request !== state.request) return;
      state.error = error.name === 'AbortError' ? 'La consulta se canceló. Puede actualizar la fuente.' : `No se pudo cargar el ejercicio. ${error.message}`;
    } finally {
      if (request === state.request) { state.loading = false; refresh(); }
    }
  }
  function sourcesChanged(sources) {
    const old = el('referenceYear').value;
    state.sources = sources.slice().sort((a, b) => b.year - a.year);
    el('referenceYear').innerHTML = '';
    state.sources.forEach(source => { const option = document.createElement('option'); option.value = source.year; option.textContent = source.year; el('referenceYear').appendChild(option); });
    if (state.sources.some(source => String(source.year) === old)) el('referenceYear').value = old;
    state.source = state.sources.find(source => String(source.year) === el('referenceYear').value) || state.sources[0] || null;
    if (state.source) el('referenceYear').value = state.source.year;
    if (state.mode === 'compare') loadReference();
    else refresh();
  }
  function saveComments() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.comments));
      state.storageWarning = '';
      el('analysisStorageStatus').textContent = 'Análisis guardado en este navegador. Descargue un respaldo para conservarlo en otro equipo.';
      el('analysisStorageStatus').dataset.state = 'success';
    } catch (_) {
      state.storageWarning = 'El navegador no pudo guardar el análisis de forma persistente. Se conserva durante esta sesión; descargue un respaldo antes de cerrar.';
      el('analysisStorageStatus').textContent = state.storageWarning;
      el('analysisStorageStatus').dataset.state = 'error';
    }
  }
  function validateComments(comments) {
    if (!Array.isArray(comments) || comments.length > 500) throw Error('El respaldo debe contener hasta 500 comentarios.');
    const ids = new Set();
    return comments.map((comment, index) => {
      if (!comment || typeof comment.author !== 'string' || typeof comment.text !== 'string' || !comment.author.trim() || !comment.text.trim() || comment.author.length > 120 || comment.text.length > 5000 || !Number.isFinite(Date.parse(comment.createdAt))) throw Error(`El comentario ${index + 1} no es válido.`);
      const id = String(comment.id || `import-${index}-${Date.now()}`);
      if (ids.has(id)) throw Error('El respaldo contiene identificadores repetidos.');
      ids.add(id);
      return { id, author: comment.author, text: comment.text, createdAt: new Date(comment.createdAt).toISOString(), ...(comment.updatedAt && Number.isFinite(Date.parse(comment.updatedAt)) ? { updatedAt: new Date(comment.updatedAt).toISOString() } : {}) };
    });
  }
  function renderComments() {
    const comments = state.comments[state.contextKey] || [];
    el('analysisComments').innerHTML = comments.length ? comments.map(comment => `<article><strong>${escape(comment.author)}</strong><br><small>${escape(dateTime(comment.createdAt))}${comment.updatedAt ? ` · Editado ${escape(dateTime(comment.updatedAt))}` : ''}</small><p>${escape(comment.text)}</p><div class="comparison-actions"><button class="comparison-button secondary" type="button" data-edit-comment="${escape(comment.id)}">Editar</button><button class="comparison-button secondary" type="button" data-remove-comment="${escape(comment.id)}">Eliminar</button></div></article>`).join('') : '<p class="comparison-help">Aún no hay comentarios guardados para esta comparación.</p>';
  }
  function resetForm() {
    state.editing = null; el('analysisText').value = ''; el('saveAnalysis').textContent = 'Guardar comentario'; el('cancelAnalysisEdit').hidden = true; rememberDraft();
  }
  function downloadAnalysis() {
    try {
      const data = dataForReport();
      const bytes = JSON.stringify({ version: 1, context: selection(), comments: data.comments }, null, 2);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `Analisis_${data.source.year}_${data.startDate}_${data.endDate}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { alert(error.message); }
  }
  async function importAnalysis(event) {
    const file = event.target.files?.[0]; if (!file) return;
    const targetKey = state.contextKey;
    try {
      dataForReport();
      if (file.size > 4000000) throw Error('El respaldo supera el tamaño permitido de 4 MB.');
      const backup = JSON.parse(await file.text());
      if (backup.version !== 1 || keyFor(backup.context || {}) !== targetKey) throw Error('El respaldo pertenece a otra fuente, organismo, financiamiento o periodo. Seleccione la comparación correspondiente antes de importarlo.');
      const comments = validateComments(backup.comments);
      if (state.contextKey !== targetKey) throw Error('La comparación cambió durante la importación. Intente de nuevo.');
      const combined = new Map((state.comments[targetKey] || []).map(comment => [comment.id, comment]));
      comments.forEach(comment => { if (!combined.has(comment.id)) combined.set(comment.id, comment); });
      if (combined.size > 500) throw Error('La comparación no puede contener más de 500 comentarios.');
      state.comments[targetKey] = Array.from(combined.values()); saveComments(); renderComments();
    } catch (error) { el('analysisStorageStatus').textContent = `No se pudo importar: ${error.message}`; el('analysisStorageStatus').dataset.state = 'error'; }
    finally { event.target.value = ''; }
  }
  async function init() {
    if (state.initialized) return;
    state.initialized = true;
    state.generalFunding = Array.from(el('fundingType').options || []).map(option => ({ value: option.value, text: option.textContent }));
    clearPreviousPreview();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw Error('Formato de almacenamiento inválido');
      const recovered = Object.create(null);
      for (const [key, comments] of Object.entries(saved)) recovered[key] = validateComments(comments);
      state.comments = recovered;
    } catch (_) { state.storageWarning = 'No se pudo recuperar el análisis local. Puede importar un respaldo; los nuevos comentarios estarán disponibles durante esta sesión.'; el('analysisStorageStatus').textContent = state.storageWarning; el('analysisStorageStatus').dataset.state = 'error'; }
    document.querySelectorAll('input[name="workMode"]').forEach(input => input.addEventListener('change', () => {
      rememberDraft(); state.mode = input.value;
      if (state.mode === 'compare') loadReference();
      else { state.controller?.abort(); state.request++; state.loading = false; refresh(); }
    }));
    ['organization', 'organizationFallback', 'fundingType', 'fundingOther'].forEach(id => { el(id).addEventListener('change', refresh); if (id.includes('Fallback') || id === 'fundingOther') el(id).addEventListener('input', refresh); });
    ['startDate', 'endDate'].forEach(id => el(id).addEventListener('change', () => {
      if (state.mode === 'compare') { syncComparisonDates(); calculateDays(); }
      refresh();
    }));
    el('referenceYear').addEventListener('change', loadReference);
    el('reloadReference').addEventListener('click', loadReference);
    el('usePreviousProgram')?.addEventListener('click', usePreviousProgram);
    el('confirmUsePreviousProgram')?.addEventListener('click', confirmPreviousProgram);
    el('cancelUsePreviousProgram')?.addEventListener('click', () => { clearPreviousPreview(); copyStatus('Se canceló la copia. Las cantidades capturadas se conservaron.'); });
    el('analysisForm').addEventListener('submit', event => {
      event.preventDefault();
      try {
        dataForReport();
        const author = el('analysisAuthor').value.trim(), text = el('analysisText').value.trim();
        if (!author || !text) throw Error('Escriba el nombre de la persona y un comentario.');
        const comments = state.comments[state.contextKey] || (state.comments[state.contextKey] = []);
        if (state.editing) {
          const comment = comments.find(comment => comment.id === state.editing);
          if (!comment) throw Error('No se encontró el comentario que desea editar.');
          Object.assign(comment, { author, text, updatedAt: new Date().toISOString() });
        } else {
          const draft = state.drafts[state.contextKey];
          const previous = comments.find(comment => comment.id === draft?.id);
          if (previous) Object.assign(previous, { author, text, updatedAt: new Date().toISOString() });
          else {
            if (comments.length >= 500) throw Error('Puede guardar hasta 500 comentarios por comparación.');
            comments.push({ id: draft?.id || newCommentId(), author, text, createdAt: draft?.createdAt || new Date().toISOString() });
          }
        }
        saveComments(); resetForm(); renderComments();
      } catch (error) { el('analysisStorageStatus').textContent = error.message; el('analysisStorageStatus').dataset.state = 'error'; }
    });
    el('analysisComments').addEventListener('click', event => {
      const edit = event.target.closest('[data-edit-comment]'), remove = event.target.closest('[data-remove-comment]');
      const comments = state.comments[state.contextKey] || [];
      if (edit) {
        const comment = comments.find(comment => comment.id === edit.dataset.editComment); if (!comment) return;
        state.editing = comment.id; el('analysisAuthor').value = comment.author; el('analysisText').value = comment.text; el('saveAnalysis').textContent = 'Guardar cambios'; el('cancelAnalysisEdit').hidden = false; el('analysisText').focus();
      } else if (remove && confirm('¿Eliminar este comentario del análisis local? Puede recuperarlo si ya descargó un respaldo.')) {
        state.comments[state.contextKey] = comments.filter(comment => comment.id !== remove.dataset.removeComment); if (state.editing === remove.dataset.removeComment) resetForm(); saveComments(); renderComments();
      }
    });
    el('cancelAnalysisEdit').addEventListener('click', resetForm);
    el('analysisAuthor').addEventListener('input', rememberDraft); el('analysisText').addEventListener('input', rememberDraft);
    el('downloadAnalysis').addEventListener('click', downloadAnalysis);
    el('importAnalysisButton')?.addEventListener('click', () => el('importAnalysis').click());
    el('importAnalysis').addEventListener('change', importAnalysis);
    await ConfigAdmin.init(sourcesChanged);
    refresh();
  }
  window.getComparisonReportData = dataForReport;
  window.exportActiveExcel = () => state.mode === 'compare' ? exportComparisonExcel() : exportExcel();
  window.downloadActivePDF = () => state.mode === 'compare' ? downloadComparisonPDF() : downloadPDF();
  window.ComparisonUI = Object.freeze({ refresh, isComparing: () => state.mode === 'compare', getProgramYear, init });
  window.addEventListener('DOMContentLoaded', init);
})();
