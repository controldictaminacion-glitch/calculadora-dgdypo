/* Shared export validation. Pure validate/assertValid also work without a DOM.
 * getCurrentProgram reads the live form, preserving strict integer input checks.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReportValidation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  let markedElement = null;
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
  }
  function rawQuantity(value, badInput) {
    if (badInput || typeof value !== 'string') return null;
    const text = value.trim();
    if (!text) return 0;
    if (!/^\d+$/.test(text)) return null;
    const quantity = Number(text);
    return Number.isSafeInteger(quantity) ? quantity : null;
  }
  function validate(data) {
    const errors = [];
    const add = (field, message) => { if (!errors.some(error => error.field === field)) errors.push({ field, message }); };
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { valid: false, errors: [{ field: 'organization', message: 'Capture los datos del programa antes de generar el reporte.' }] };
    if (typeof data.organization !== 'string' || !data.organization.trim()) add(data.organizationField || 'organization', 'Seleccione o escriba el organismo.');
    if (typeof data.funding !== 'string' || !data.funding.trim()) add(data.fundingField || 'fundingType', 'Seleccione o especifique el tipo de financiamiento.');
    const startValid = validDate(data.startDate), endValid = validDate(data.endDate);
    if (!startValid) add('startDate', 'Capture una fecha de inicio válida.');
    if (!endValid) add('endDate', 'Capture una fecha de término válida.');
    if (startValid && endValid && data.endDate < data.startDate) add('endDate', 'La fecha de término debe ser igual o posterior a la fecha de inicio.');
    const targetYear = data.programYear ?? data.targetYear ?? (data.source ? Number(data.source.year) + 1 : null);
    const comparing = data.mode === 'compare' || !!data.source || targetYear != null;
    if (comparing && startValid && endValid) {
      if (data.startDate.slice(0, 4) !== data.endDate.slice(0, 4)) add('endDate', 'Las fechas del programa nuevo deben pertenecer al mismo ejercicio.');
      if (targetYear != null && (!Number.isInteger(targetYear) || targetYear < 1)) add('startDate', 'Seleccione un ejercicio de comparación válido.');
      else if (targetYear != null && (Number(data.startDate.slice(0, 4)) !== targetYear || Number(data.endDate.slice(0, 4)) !== targetYear)) {
        add('startDate', `Las fechas del programa nuevo deben corresponder al ejercicio ${targetYear}.`);
      }
    }
    if (typeof data.days !== 'number' || !Number.isFinite(data.days) || data.days <= 0) add('endDate', 'Seleccione un periodo con días computados mayores que cero.');
    const rows = Array.isArray(data.levels) ? data.levels : data.rows;
    if (!Array.isArray(rows)) add('qty-0', 'No se pudieron verificar los niveles y sus folios.');
    else rows.forEach((row, index) => {
      const field = row && row.field || `qty-${index}`;
      if (!row || typeof row.base !== 'number' || !Number.isFinite(row.base) || row.base <= 0) add(field, 'El monto mensual del nivel debe ser un número mayor que cero.');
      const quantity = row && (Object.prototype.hasOwnProperty.call(row, 'quantity') ? row.quantity : row.currentQuantity);
      if (!Number.isSafeInteger(quantity) || quantity < 0) add(field, 'La cantidad de folios debe ser un entero no negativo, sin decimales ni notación exponencial.');
    });
    if (Array.isArray(data.rawQuantities)) data.rawQuantities.forEach((entry, index) => {
      const field = entry && entry.field || `qty-${index}`;
      const parsed = entry ? rawQuantity(entry.value, entry.badInput) : null;
      if (parsed === null) add(field, 'Capture los folios con dígitos enteros no negativos, sin decimales ni notación exponencial.');
      else if (!Number.isSafeInteger(entry.expectedQuantity) || parsed !== entry.expectedQuantity) add(field, 'La cantidad capturada no coincide con el cálculo. Corrija este campo de folios antes de exportar.');
    });
    return { valid: errors.length === 0, errors };
  }
  function assertValid(data) {
    const result = validate(data);
    if (!result.valid) {
      const error = new Error(result.errors[0].message);
      error.name = 'ReportValidationError'; error.field = result.errors[0].field; error.errors = result.errors;
      throw error;
    }
    return data;
  }
  function getDocument() { return typeof document !== 'undefined' ? document : root.document; }
  function getCurrentProgram() {
    const doc = getDocument();
    const el = id => doc && doc.getElementById(id);
    const value = id => String(el(id)?.value ?? '').trim();
    const sourceLevels = typeof levelsData !== 'undefined' ? levelsData : root.levelsData;
    const storedQuantities = typeof quantities !== 'undefined' ? quantities : root.quantities;
    const rawQuantities = [];
    const levels = Array.isArray(sourceLevels) ? sourceLevels.map((item, index) => {
      const input = el(`qty-${index}`), expectedQuantity = storedQuantities && storedQuantities[index];
      let quantity = expectedQuantity;
      if (input) {
        const raw = String(input.value ?? '');
        const badInput = !!input.validity?.badInput;
        rawQuantities.push({ field: `qty-${index}`, value: raw, badInput, expectedQuantity });
        quantity = rawQuantity(raw, badInput);
      }
      return { ...item, quantity };
    }) : undefined;
    const organization = typeof getOrganizationValue === 'function' ? getOrganizationValue() : value('organizationFallback') || value('organization');
    const funding = typeof getFundingValue === 'function' ? getFundingValue() : value('fundingType') === 'OTRO' ? value('fundingOther') : value('fundingType');
    const fallbackWrap = el('organizationFallbackWrap');
    const fallbackShown = !!fallbackWrap && !fallbackWrap.classList?.contains?.('hidden');
    const data = {
      organization, funding, administrativeUnit: value('administrativeUnit'), startDate: value('startDate'), endDate: value('endDate'),
      days: typeof calculatedDays !== 'undefined' ? calculatedDays : root.calculatedDays,
      levels, rawQuantities,
      programYear: root.ComparisonUI?.getProgramYear?.() ?? null,
      organizationField: fallbackShown ? 'organizationFallback' : 'organization',
      fundingField: value('fundingType') === 'OTRO' ? 'fundingOther' : 'fundingType',
      validatedBy: value('validatedBy'), signatureName: value('signatureName')
    };
    return assertValid(data);
  }
  function showError(error) {
    const doc = getDocument();
    const message = doc?.getElementById('reportValidationMessage');
    if (message) { message.textContent = error?.message || 'Revise los datos del programa antes de generar el reporte.'; message.hidden = false; }
    markedElement?.removeAttribute?.('aria-invalid');
    markedElement = doc?.getElementById(error?.field) || null;
    markedElement?.setAttribute?.('aria-invalid', 'true');
    markedElement?.focus?.();
  }
  function clearError() {
    const message = getDocument()?.getElementById('reportValidationMessage');
    if (message) { message.textContent = ''; message.hidden = true; }
    markedElement?.removeAttribute?.('aria-invalid');
    markedElement = null;
  }
  function connectFeedback() {
    const doc = getDocument();
    doc?.addEventListener?.('input', clearError);
    doc?.addEventListener?.('change', clearError);
  }
  if (root.addEventListener) root.addEventListener('DOMContentLoaded', connectFeedback);
  return Object.freeze({ validate, assertValid, getCurrentProgram, showError, clearError });
});
