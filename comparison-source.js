/* Fuente pública para GitHub Pages: CSV con fetch; JSONP de Google Visualization como respaldo de CORS. */
(function (root, factory) {
  const data = typeof module === 'object' && module.exports ? require('./comparison-data.js') : root.ComparisonData;
  const load = factory(root, data);
  if (typeof module === 'object' && module.exports) module.exports = load;
  else root.loadExerciseDataset = load;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, data) {
  'use strict';

  let sequence = 0;
  class NetworkFailure extends Error {}
  function abortError() {
    const error = new Error('Se canceló la consulta del ejercicio.');
    error.name = 'AbortError';
    return error;
  }

  function loadCSV(source, signal) {
    return new Promise((resolve, reject) => {
      const controller = new root.AbortController();
      let settled = false;
      const cleanup = () => {
        root.clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const finish = (error, dataset) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (error) reject(error);
        else resolve(dataset);
      };
      const onAbort = () => { controller.abort(); finish(abortError()); };
      const timer = root.setTimeout(() => {
        controller.abort();
        finish(new NetworkFailure('La descarga CSV tardó demasiado.'));
      }, 10000);
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) { onAbort(); return; }
      }
      (async () => {
        let response, text;
        try {
          response = await root.fetch(source.csvUrl, { credentials: 'omit', cache: 'no-store', signal: controller.signal });
        } catch (_) {
          throw signal && signal.aborted ? abortError() : new NetworkFailure('No se pudo descargar el CSV por red o permisos de CORS.');
        }
        if (!response.ok) throw Error(`Google Sheets devolvió HTTP ${response.status}. Revise la URL y que la hoja permita lectura pública.`);
        try { text = await response.text(); }
        catch (_) { throw signal && signal.aborted ? abortError() : new NetworkFailure('No se completó la descarga del CSV.'); }
        if (settled) return;
        return data.parseDataset(text);
      })().then(dataset => { if (dataset) finish(null, dataset); }, error => finish(error));
    });
  }

  function loadJSONP(source, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(abortError()); return; }
      if (!root.document || !root.document.createElement || !root.document.head) {
        reject(Error('No se pudo consultar Google Sheets por red o CORS. Abra la calculadora en un navegador y compruebe la lectura pública de la hoja.'));
        return;
      }
      let callbackName;
      do { callbackName = '__dgdypoQuery' + Date.now() + '_' + (++sequence); }
      while (Object.prototype.hasOwnProperty.call(root, callbackName));
      const script = root.document.createElement('script');
      const url = new URL(source.csvUrl);
      url.searchParams.set('tqx', `out:json;responseHandler:${callbackName}`);
      let settled = false;
      const cleanup = () => {
        root.clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        script.onerror = null;
        script.remove();
        delete root[callbackName];
      };
      const finish = (error, dataset) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (error) reject(error);
        else resolve(dataset);
      };
      const onAbort = () => finish(abortError());
      const timer = root.setTimeout(() => finish(Error('Google Sheets no respondió a tiempo. Compruebe su conexión y que la hoja permita lectura pública.')), 15000);
      root[callbackName] = response => {
        if (settled) return;
        try {
          if (!response || response.status === 'error') throw Error('Google Sheets no permitió leer la pestaña. Revise el nombre de la pestaña y la lectura pública de la hoja.');
          if (!response.table || !Array.isArray(response.table.rows)) throw Error('Google Sheets devolvió una respuesta sin datos de la pestaña.');
          const csv = response.table.rows.map(row => {
            if (!row || !Array.isArray(row.c)) throw Error('Google Sheets devolvió una fila inválida.');
            return Array.from(row.c, cell => '"' + String(cell && cell.v != null ? cell.v : '').replace(/"/g, '""') + '"').join(',');
          }).join('\r\n');
          finish(null, data.parseDataset(csv));
        } catch (error) { finish(error); }
      };
      script.async = true;
      script.src = url.href;
      script.onerror = () => finish(Error('No se pudo consultar Google Sheets. Revise su conexión, el bloqueo de scripts y la lectura pública de la hoja.'));
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) { onAbort(); return; }
      }
      try { root.document.head.appendChild(script); }
      catch (_) { finish(Error('El navegador bloqueó la consulta de Google Sheets. Revise la conexión y los permisos de scripts.')); }
    });
  }

  return async function loadExerciseDataset(source, options = {}) {
    if (!data) throw Error('No se pudo cargar el lector de ejercicios. Recargue la página.');
    const validatedSource = data.parseSource(source);
    const signal = options.signal;
    if (signal && signal.aborted) throw abortError();
    try { return await loadCSV(validatedSource, signal); }
    catch (error) {
      if (signal && signal.aborted) throw abortError();
      if (!(error instanceof NetworkFailure)) throw error;
      return loadJSONP(validatedSource, signal);
    }
  };
});
