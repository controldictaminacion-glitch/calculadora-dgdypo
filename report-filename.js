/* Shared PDF/Excel naming. No DOM dependencies; the caller supplies one report snapshot. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReportFilename = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PART_LIMIT = 60;

  function safePart(value, funding = false) {
    let part = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 _-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (funding) part = part.toUpperCase().replace(/\s+/g, '_');
    return part.slice(0, PART_LIMIT).replace(/[ _-]+$/g, '');
  }

  function datePart(value, fallback, label) {
    if (value == null || String(value).trim() === '') return fallback;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error(`${label}: use una fecha válida con formato AAAA-MM-DD.`);
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(`${value}T00:00:00Z`);
    if (year < 1 || !Number.isFinite(date.getTime()) || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
      throw Error(`${label}: la fecha indicada no existe.`);
    }
    return `${value.slice(8, 10)}-${value.slice(5, 7)}-${value.slice(0, 4)}`;
  }

  function build(data = {}, extension = 'pdf') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Indique los datos del reporte para nombrar el archivo.');
    const suffix = String(extension).trim().toLowerCase();
    if (!['pdf', 'xlsx'].includes(suffix)) throw Error('La extensión del reporte debe ser pdf o xlsx.');
    const folios = data.folios ?? 0, total = data.total ?? 0;
    if (!Number.isSafeInteger(folios) || folios < 0) throw Error('La cantidad de folios debe ser un entero no negativo.');
    if (typeof total !== 'number' || !Number.isFinite(total) || total < 0 || total > Number.MAX_SAFE_INTEGER) throw Error('El importe total debe ser un número válido no negativo.');
    const start = datePart(data.startDate, 'Sin_fecha_inicio', 'Fecha de inicio');
    const end = datePart(data.endDate, 'Sin_fecha_fin', 'Fecha de término');
    if (String(data.startDate ?? '').trim() && String(data.endDate ?? '').trim() && data.endDate < data.startDate) throw Error('La fecha de término no puede ser anterior a la fecha de inicio.');
    const identifier = safePart(data.acronym) || safePart(data.organization) || 'SIN_ORGANISMO';
    const funding = safePart(data.funding, true) || 'SIN_FINANCIAMIENTO';
    const amount = '$' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }).format(total === 0 ? 0 : total);
    return `${identifier} ${folios} Folios ${funding}_${amount}_del ${start} al ${end}.${suffix}`;
  }

  return Object.freeze({ build });
});
