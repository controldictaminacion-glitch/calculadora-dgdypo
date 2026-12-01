/*
 * Datos de comparación, sin dependencias ni acceso a red/almacenamiento.
 * parseSource({year,url,sheetName}) -> fuente validada con csvUrl.
 * parseDataset(csv) -> {columns:[{column,base}],records:[{organization,funding,quantities,row}]}.
 * findRecord(dataset,organization,funding) -> {status:'matched'|'missing'|'ambiguous',record?,records}.
 * compare(dataset,record,levels,quantities,days) -> {rows,totals,days}.
 * assessQuantities(rows) -> {allEqual,changedCount,text}; getAnalysisComments(rows,comments) -> copias filtradas.
 * Las diferencias son siempre programa nuevo menos ejercicio de referencia.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ComparisonData = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SHEET = 'CONCENTRADO POR NIVEL';

  function normalizeKey(value) {
    return String(value == null ? '' : value).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\s_]+/g, ' ').trim().toLocaleUpperCase('es-MX');
  }

  function parseCSV(value) {
    const text = String(value == null ? '' : value).replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    function commitField() { row.push(field); field = ''; closed = false; }
    function commitRow() { commitField(); rows.push(row); row = []; }
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (quoted) {
        if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
        else if (char === '"') { quoted = false; closed = true; }
        else field += char;
      } else if (char === ',') commitField();
      else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[index + 1] === '\n') index++;
        commitRow();
      } else if (char === '"') {
        if (field.length || closed) throw Error('El CSV contiene comillas fuera de una celda válida.');
        quoted = true;
      } else {
        if (closed) throw Error('El CSV contiene caracteres después del cierre de una celda.');
        field += char;
      }
    }
    if (quoted) throw Error('El CSV contiene una celda con comillas sin cerrar.');
    if (field.length || row.length || closed) commitRow();
    return rows;
  }

  function parseSource(config) {
    if (!config || typeof config !== 'object') throw Error('La fuente debe contener un año y una URL de Google Sheets.');
    const year = Number(config.year);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) throw Error('Indique un ejercicio entre 1900 y 2200.');
    let url;
    try { url = new URL(String(config.url || '').trim()); }
    catch (_) { throw Error('Indique una URL válida de Google Sheets.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password) {
      throw Error('La URL debe comenzar con https://docs.google.com/spreadsheets/d/.');
    }
    const path = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/(?:edit|view|preview))?\/?$/);
    if (!path) throw Error('Use el enlace de edición o vista de una hoja de Google Sheets.');
    const sheetName = String(config.sheetName || DEFAULT_SHEET).trim();
    if (!sheetName || sheetName.length > 100 || /[\x00-\x1f\x7f]/.test(sheetName)) throw Error('Indique un nombre de pestaña válido.');
    const fragment = new URLSearchParams(url.hash.slice(1));
    const gid = url.searchParams.get('gid') || fragment.get('gid') || '';
    if (gid && !/^\d+$/.test(gid)) throw Error('El identificador de pestaña gid debe ser numérico.');
    const csv = new URL(`https://docs.google.com/spreadsheets/d/${path[1]}/gviz/tq`);
    csv.searchParams.set('tqx', 'out:csv');
    csv.searchParams.set('headers', '0');
    csv.searchParams.set('range', 'A1:AE10000');
    // El nombre explícito evita que un enlace abierto en otra pestaña lea datos incorrectos.
    csv.searchParams.set('sheet', sheetName);
    const canonical = new URL(`https://docs.google.com/spreadsheets/d/${path[1]}/edit`);
    if (gid) canonical.searchParams.set('gid', gid);
    return { year, url: canonical.href, sheetName, gid, csvUrl: csv.href };
  }

  function columnName(index) {
    let result = '';
    for (let value = index + 1; value; value = Math.floor((value - 1) / 26)) result = String.fromCharCode(65 + (value - 1) % 26) + result;
    return result;
  }

  function parseNumber(value, label, allowBlank) {
    const text = String(value == null ? '' : value).replace(/\u00A0/g, ' ').trim();
    if (!text && allowBlank) return 0;
    const numberText = text.replace(/^\$\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(numberText)) throw Error(`${label}: se esperaba un número positivo en formato 1,234.56.`);
    const number = Number(numberText.replace(/,/g, ''));
    if (!Number.isFinite(number)) throw Error(`${label}: el número no es válido.`);
    return number;
  }

  function parseDataset(csv) {
    const text = String(csv == null ? '' : csv);
    if (/^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(text) || /accounts\.google\.com\/(?:ServiceLogin|v3\/signin)/i.test(text)) {
      throw Error('Google devolvió una página de acceso. La hoja debe permitir lectura pública para usarla desde GitHub Pages.');
    }
    const rows = parseCSV(text);
    if (rows.length < 2 || normalizeKey(rows[0][1]) !== 'ORGANO' || normalizeKey(rows[0][2]) !== 'TIPO DE FINANCIAMIENTO') {
      throw Error('La pestaña debe tener Órgano en B1, Tipo de Financiamiento en C1 y montos mensuales en D2:AE2.');
    }
    const columns = [], amounts = new Set();
    for (let index = 3; index <= 30; index++) {
      const column = columnName(index);
      const base = parseNumber(rows[1][index], `${column}2`, false);
      if (!(base > 0) || Math.abs(base * 100 - Math.round(base * 100)) > 0.000001) throw Error(`${column}2: el monto debe ser mayor que cero y tener hasta dos decimales.`);
      const key = Math.round(base * 100);
      if (amounts.has(key)) throw Error(`${column}2: hay montos mensuales repetidos; no se puede establecer una comparación inequívoca.`);
      amounts.add(key);
      columns.push({ column, base });
    }
    const records = [];
    for (let index = 2; index < rows.length; index++) {
      const cells = rows[index];
      if (cells.slice(0, 31).every(value => !String(value == null ? '' : value).trim())) continue;
      const organization = String(cells[1] || '').trim();
      const funding = String(cells[2] || '').trim();
      if (!organization || !funding) throw Error(`Fila ${index + 1}: falta el órgano o el tipo de financiamiento. Revise que el rango no incluya filas de totales.`);
      const quantities = columns.map(({ column }, offset) => {
        const quantity = parseNumber(cells[offset + 3], `${column}${index + 1}`, true);
        if (!Number.isSafeInteger(quantity) || quantity < 0) throw Error(`${column}${index + 1}: los folios deben ser enteros no negativos.`);
        return quantity;
      });
      records.push({ organization, funding, quantities, row: index + 1 });
    }
    if (!records.length) throw Error('La pestaña no contiene registros de órganos desde la fila 3.');
    return { columns, records };
  }

  function findRecord(dataset, organization, funding) {
    const organizationKey = normalizeKey(organization), fundingKey = normalizeKey(funding);
    const records = !organizationKey || !fundingKey ? [] : dataset.records.filter(record =>
      normalizeKey(record.organization) === organizationKey && normalizeKey(record.funding) === fundingKey);
    return { status: records.length === 1 ? 'matched' : records.length ? 'ambiguous' : 'missing',
      ...(records.length === 1 ? { record: records[0] } : {}), records };
  }

  function compare(dataset, record, levels, quantities, days) {
    if (!record || !dataset.columns || record.quantities.length !== dataset.columns.length) throw Error('Seleccione un registro válido para comparar.');
    if (!Number.isFinite(days) || days <= 0) throw Error('Seleccione un periodo válido para comparar.');
    const current = new Map();
    levels.forEach((item, index) => {
      const base = Number(item.base), quantity = Number(quantities[index] || 0), key = Math.round(base * 100);
      if (!Number.isFinite(base) || base <= 0 || !Number.isSafeInteger(quantity) || quantity < 0 || current.has(key)) throw Error('El programa contiene un nivel o una cantidad de folios inválidos.');
      current.set(key, { base, level: String(item.level), quantity });
    });
    const rows = dataset.columns.map((column, index) => {
      const key = Math.round(column.base * 100), matching = current.get(key);
      current.delete(key);
      return { base: column.base, level: matching ? matching.level : null, previousQuantity: record.quantities[index],
        currentQuantity: matching ? matching.quantity : 0, sourceColumn: column.column };
    });
    for (const item of current.values()) rows.push({ base: item.base, level: item.level, previousQuantity: 0, currentQuantity: item.quantity, sourceColumn: null });
    const totals = { previousQuantity: 0, currentQuantity: 0, quantityDelta: 0, previousMonthly: 0, currentMonthly: 0,
      monthlyDelta: 0, previousTotal: 0, currentTotal: 0, totalDelta: 0 };
    for (const row of rows) {
      if (!Number.isSafeInteger(row.previousQuantity) || row.previousQuantity < 0) throw Error('El ejercicio de referencia contiene una cantidad de folios inválida.');
      row.quantityDelta = row.currentQuantity - row.previousQuantity;
      row.previousMonthly = row.base * row.previousQuantity;
      row.currentMonthly = row.base * row.currentQuantity;
      row.monthlyDelta = row.currentMonthly - row.previousMonthly;
      row.previousTotal = row.base / 30 * row.previousQuantity * days;
      row.currentTotal = row.base / 30 * row.currentQuantity * days;
      row.totalDelta = row.currentTotal - row.previousTotal;
      for (const key of Object.keys(totals)) totals[key] += row[key];
    }
    // Restar los totales evita acumular diferencias de redondeo de las filas.
    totals.quantityDelta = totals.currentQuantity - totals.previousQuantity;
    totals.monthlyDelta = totals.currentMonthly - totals.previousMonthly;
    totals.totalDelta = totals.currentTotal - totals.previousTotal;
    return { rows, totals, days };
  }

  function assessQuantities(rows) {
    if (!Array.isArray(rows)) throw Error('Los datos de folios para el análisis no son válidos.');
    if (!rows.length) return { allEqual: false, changedCount: 0, text: 'No hay folios registrados para comparar.' };
    let changedCount = 0;
    for (const row of rows) {
      if (!row || !Number.isSafeInteger(row.previousQuantity) || row.previousQuantity < 0 ||
          !Number.isSafeInteger(row.currentQuantity) || row.currentQuantity < 0) {
        throw Error('El análisis requiere cantidades de folios enteras no negativas en ambos ejercicios.');
      }
      if (row.previousQuantity !== row.currentQuantity) changedCount++;
    }
    const allEqual = changedCount === 0;
    return { allEqual, changedCount, text: allEqual
      ? 'No se observan diferencias en la cantidad de folios entre ambos ejercicios.'
      : `Se observan diferencias en la cantidad de folios en ${changedCount} ${changedCount === 1 ? 'nivel o monto' : 'niveles o montos'}.` };
  }

  function preparePreviousProgram(dataset, record, levels) {
    if (!dataset || !Array.isArray(dataset.columns) || !record || !Array.isArray(record.quantities) ||
        record.quantities.length !== dataset.columns.length || !Array.isArray(levels)) throw Error('Seleccione un registro válido del ejercicio anterior.');
    const indexes = new Map();
    levels.forEach((item, index) => {
      const base = item && Number(item.base), key = Math.round(base * 100);
      if (!Number.isFinite(base) || base <= 0 || Math.abs(base * 100 - key) > .000001 || indexes.has(key)) throw Error('El tabulador contiene montos inválidos o repetidos.');
      indexes.set(key, index);
    });
    const quantities = levels.map(() => 0), unmatched = [], seen = new Set();
    let matchedFolios = 0, totalFolios = 0;
    dataset.columns.forEach((column, index) => {
      const base = column && Number(column.base), key = Math.round(base * 100), quantity = record.quantities[index];
      if (!Number.isFinite(base) || base <= 0 || Math.abs(base * 100 - key) > .000001 || seen.has(key)) throw Error('El ejercicio anterior contiene montos inválidos o repetidos.');
      if (!Number.isSafeInteger(quantity) || quantity < 0) throw Error('El ejercicio anterior contiene folios inválidos.');
      seen.add(key);
      totalFolios += quantity;
      if (indexes.has(key)) { quantities[indexes.get(key)] = quantity; matchedFolios += quantity; }
      else if (quantity > 0) unmatched.push({ base, quantity, column: column.column });
    });
    if (!Number.isSafeInteger(totalFolios)) throw Error('La cantidad total de folios del ejercicio anterior no es válida.');
    return { quantities, matchedFolios, unmatched, totalFolios };
  }

  function isNoDifferenceComment(text) {
    if (typeof text !== 'string') return false;
    const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ').trim().replace(/\.$/, '').trim().toLocaleUpperCase('es-MX');
    return normalized === 'NO SE OBSERVAN DIFERENCIAS';
  }

  function getAnalysisComments(rows, comments) {
    const assessment = assessQuantities(rows);
    if (!Array.isArray(comments)) throw Error('Los comentarios del análisis deben ser una lista.');
    return comments.filter(comment => {
      if (!comment || typeof comment !== 'object' || typeof comment.text !== 'string') throw Error('El análisis contiene un comentario inválido.');
      return assessment.allEqual || !isNoDifferenceComment(comment.text);
    }).map(comment => ({ ...comment }));
  }

  return Object.freeze({ DEFAULT_SHEET, normalizeKey, parseCSV, parseSource, parseDataset, findRecord, compare,
    assessQuantities, isNoDifferenceComment, getAnalysisComments, preparePreviousProgram });
});
