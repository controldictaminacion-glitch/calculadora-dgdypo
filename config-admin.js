/*
 * Administración estática: init(onChange), getSources() y toggle().
 * exercises.json contiene las fuentes publicadas; localStorage guarda una copia
 * propia del navegador. Descargar el JSON permite publicar esa copia en GitHub.
 * No se almacenan credenciales ni se presenta este panel como acceso protegido.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'dgdypo.exercises.v1';
  const DEFAULTS = {
    version: 1,
    sources: [{
      year: 2026,
      url: 'https://docs.google.com/spreadsheets/d/1MguY0TIou49ujhDJK5JSD_xXUDq_1uh5zNcjUUKHv0s/edit?gid=781973309',
      sheetName: 'CONCENTRADO POR NIVEL'
    }]
  };
  let sources = [], published = [], onChange = function () {}, panel, initialized = false;
  let storageWarning = '', usingLocal = false, checking = false, publishedIsFallback = false;
  const byId = id => document.getElementById(id);
  const buttonClass = 'px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold hover:bg-slate-50';
  const inputClass = 'w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-base';

  function validateConfiguration(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.sources)) {
      throw Error('El archivo debe contener version: 1 y una lista sources.');
    }
    if (value.sources.length > 50) throw Error('Se permiten hasta 50 ejercicios por configuración.');
    const years = new Set();
    return value.sources.map(item => {
      const source = root.ComparisonData.parseSource(item);
      if (years.has(source.year)) throw Error(`El ejercicio ${source.year} está repetido.`);
      years.add(source.year);
      return source;
    }).sort((a, b) => b.year - a.year);
  }

  function serializable(items = sources) {
    return { version: 1, sources: items.map(({ year, url, sheetName }) => ({ year, url, sheetName })) };
  }

  function setMessage(message, error = false) {
    const target = byId('adminMessage');
    if (!target) return;
    target.textContent = message;
    target.className = `text-sm mt-3 ${error ? 'text-red-700' : 'text-slate-700'}`;
    target.setAttribute('role', error ? 'alert' : 'status');
  }

  function renderStorageState() {
    const target = byId('adminStorageState');
    if (!target) return;
    target.textContent = storageWarning || (usingLocal
      ? 'Se está usando su configuración local. Las demás personas siguen viendo exercises.json publicado.'
      : publishedIsFallback ? 'Se está usando la configuración inicial de respaldo; exercises.json no se pudo consultar.'
        : 'Se está usando la configuración publicada en exercises.json.');
    target.className = `text-sm ${storageWarning ? 'text-amber-800' : 'text-slate-600'}`;
  }

  function notify() {
    onChange(getSources());
  }

  function saveLocal() {
    usingLocal = true;
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable()));
      storageWarning = '';
      return true;
    } catch (_) {
      storageWarning = 'El navegador no permite guardar la configuración. Los cambios sólo duran esta sesión; descargue un respaldo.';
      return false;
    } finally {
      renderStorageState();
    }
  }

  function currentFormSource() {
    return root.ComparisonData.parseSource({
      year: byId('adminYear').value,
      url: byId('adminUrl').value,
      sheetName: byId('adminSheetName').value
    });
  }

  function renderSources() {
    const list = byId('adminSourceList');
    if (!list) return;
    list.replaceChildren();
    if (!sources.length) {
      const empty = document.createElement('p');
      empty.className = 'text-sm text-slate-500';
      empty.textContent = 'Aún no hay ejercicios configurados. Agregue uno con el formulario.';
      list.appendChild(empty);
    }
    sources.forEach(source => {
      const article = document.createElement('article');
      article.className = 'admin-source flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200';
      const info = document.createElement('div');
      info.className = 'min-w-0 space-y-1';
      const heading = document.createElement('h3');
      heading.className = 'font-bold text-cdmx-guindaDark';
      heading.textContent = `Ejercicio ${source.year}`;
      const sheet = document.createElement('p');
      sheet.className = 'text-sm text-slate-600';
      sheet.textContent = `Pestaña: ${source.sheetName}`;
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'text-sm underline text-cdmx-guinda break-all';
      link.textContent = 'Abrir hoja de cálculo';
      info.append(heading, sheet, link);
      const actions = document.createElement('div');
      actions.className = 'flex gap-2 flex-shrink-0';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = buttonClass;
      edit.textContent = 'Editar';
      edit.setAttribute('aria-label', `Editar ejercicio ${source.year}`);
      edit.addEventListener('click', () => {
        byId('adminYear').value = source.year;
        byId('adminUrl').value = source.url;
        byId('adminSheetName').value = source.sheetName;
        byId('adminYear').focus();
        setMessage(`Editando ${source.year}. Guardar reemplaza la fuente de ese año; cambiar el año agrega otro ejercicio.`);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = `${buttonClass} text-red-700`;
      remove.textContent = 'Quitar';
      remove.setAttribute('aria-label', `Quitar ejercicio ${source.year} de esta configuración`);
      remove.addEventListener('click', () => {
        sources = sources.filter(item => item.year !== source.year);
        const saved = saveLocal();
        renderSources();
        notify();
        setMessage(`Ejercicio ${source.year} quitado ${saved ? 'de este navegador' : 'durante esta sesión'}. La hoja de Google no se modifica.`);
      });
      actions.append(edit, remove);
      article.append(info, actions);
      list.appendChild(article);
    });
    renderStorageState();
  }

  function saveForm(event) {
    event.preventDefault();
    try {
      const source = currentFormSource();
      const next = sources.filter(item => item.year !== source.year);
      next.push(source);
      sources = validateConfiguration(serializable(next));
      const saved = saveLocal();
      renderSources();
      notify();
      setMessage(`Ejercicio ${source.year} ${saved ? 'guardado en este navegador' : 'disponible durante esta sesión'}. Use “Comprobar acceso” para verificar la hoja.`);
    } catch (error) {
      setMessage(error.message || 'No se pudo guardar el ejercicio.', true);
    }
  }

  async function checkSource() {
    if (checking) return;
    let source;
    try { source = currentFormSource(); }
    catch (error) { setMessage(error.message, true); return; }
    const button = byId('adminCheckSource');
    checking = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    setMessage(`Comprobando acceso público al ejercicio ${source.year}…`);
    try {
      const dataset = await root.loadExerciseDataset(source, { signal: controller.signal });
      setMessage(`Ejercicio ${source.year} accesible: ${dataset.records.length} registros y ${dataset.columns.length} montos mensuales. Esta comprobación no guarda el formulario.`);
    } catch (error) {
      const message = error.name === 'AbortError' ? 'Se agotó el tiempo de consulta.' : error.message;
      setMessage(`${message} Verifique la URL, el nombre de pestaña y que la hoja permita lectura pública sin iniciar sesión.`, true);
    } finally {
      clearTimeout(timer);
      checking = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }

  function downloadConfiguration() {
    const blob = new Blob([JSON.stringify(serializable(), null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'exercises.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Configuración descargada. Para compartirla, reemplace exercises.json en el repositorio y publique los cambios en GitHub Pages.');
  }

  async function importConfiguration(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      if (file.size > 262144) throw Error('El archivo supera el máximo de 256 KB.');
      const next = validateConfiguration(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
      sources = next;
      const saved = saveLocal();
      renderSources();
      notify();
      setMessage(`${sources.length} ejercicios importados ${saved ? 'en este navegador' : 'durante esta sesión'}. Se reemplazó la configuración local completa.`);
    } catch (error) {
      setMessage(`No se importó el archivo. ${error.message || 'Revise su contenido.'}`, true);
    } finally { input.value = ''; }
  }

  function restorePublished() {
    sources = published.map(source => ({ ...source }));
    usingLocal = false;
    try {
      root.localStorage.removeItem(STORAGE_KEY);
      storageWarning = '';
    } catch (_) {
      storageWarning = 'La configuración publicada se restauró sólo durante esta sesión; no fue posible borrar el respaldo local del navegador.';
    }
    renderSources();
    notify();
    setMessage(publishedIsFallback ? 'Se restauraron los ejercicios de la configuración inicial de respaldo.' : 'Se restauraron los ejercicios de la configuración publicada.');
  }

  function renderPanel() {
    panel.className = 'admin-panel card-cdmx rounded-2xl p-5 space-y-5';
    panel.setAttribute('aria-labelledby', 'administrationTitle');
    panel.innerHTML = `
      <div class="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
        <div><h2 id="administrationTitle" class="text-base font-bold text-cdmx-guindaDark">Administración de ejercicios</h2>
        <p class="text-sm text-slate-600 mt-1">Agregue las hojas que usará como referencia para comparar programas.</p></div>
        <button id="adminClose" type="button" class="${buttonClass}">Cerrar</button>
      </div>
      <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
        <p class="text-sm text-slate-700">Administración local, sin autenticación. Los cambios se guardan sólo en este navegador y no modifican las hojas de Google.</p>
        <p class="text-sm text-slate-700">Para que todas las personas usen las nuevas URLs, descargue la configuración y reemplace <strong>exercises.json</strong> en GitHub Pages. Las hojas deben permitir lectura pública.</p>
        <p id="adminStorageState" class="text-sm text-slate-600" aria-live="polite"></p>
      </div>
      <form id="adminSourceForm" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div><label for="adminYear" class="block text-sm font-bold mb-1">Ejercicio de referencia</label><input id="adminYear" type="number" min="1900" max="2200" step="1" required class="${inputClass}" placeholder="2026"></div>
          <div class="sm:col-span-2"><label for="adminSheetName" class="block text-sm font-bold mb-1">Nombre exacto de la pestaña</label><input id="adminSheetName" type="text" maxlength="100" required value="CONCENTRADO POR NIVEL" class="${inputClass}"></div>
        </div>
        <div><label for="adminUrl" class="block text-sm font-bold mb-1">URL de Google Sheets</label><input id="adminUrl" type="url" required class="${inputClass}" placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…" aria-describedby="adminSourceHelp"></div>
        <p id="adminSourceHelp" class="text-sm text-slate-500">Formato: B = órgano, C = financiamiento, D:AE = folios; fila 2 = montos mensuales, datos desde fila 3. Guardar un año existente reemplaza su URL.</p>
        <div class="flex flex-wrap gap-2"><button type="submit" class="px-4 py-2 rounded-lg bg-cdmx-guinda text-white text-sm font-bold">Guardar ejercicio</button><button id="adminCheckSource" type="button" class="${buttonClass}">Comprobar acceso</button></div>
      </form>
      <p id="adminMessage" class="text-sm text-slate-700" aria-live="polite" role="status"></p>
      <div id="adminSourceList" class="space-y-3"></div>
      <div class="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        <button id="adminDownloadConfiguration" type="button" class="${buttonClass}">Descargar configuración</button>
        <button id="adminImportConfiguration" type="button" class="${buttonClass}">Importar configuración</button>
        <input id="adminConfigurationFile" type="file" accept=".json,application/json" hidden aria-label="Archivo de configuración de ejercicios">
        <button id="adminRestorePublished" type="button" class="${buttonClass}">Restaurar configuración publicada</button>
      </div>`;
    byId('adminSourceForm').addEventListener('submit', saveForm);
    byId('adminCheckSource').addEventListener('click', checkSource);
    byId('adminClose').addEventListener('click', toggle);
    byId('adminDownloadConfiguration').addEventListener('click', downloadConfiguration);
    byId('adminImportConfiguration').addEventListener('click', () => byId('adminConfigurationFile').click());
    byId('adminConfigurationFile').addEventListener('change', importConfiguration);
    byId('adminRestorePublished').addEventListener('click', restorePublished);
    if (publishedIsFallback) byId('adminRestorePublished').textContent = 'Restaurar configuración inicial';
    renderSources();
  }

  function getSources() { return sources.map(source => ({ ...source })); }

  function toggle() {
    if (!panel) return;
    panel.hidden = !panel.hidden;
    const button = byId('toggleAdministration');
    if (button) button.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) byId('adminYear').focus();
    else if (button) button.focus();
  }

  async function init(callback) {
    if (initialized) return getSources();
    initialized = true;
    if (typeof callback === 'function') onChange = callback;
    panel = byId('administrationPanel');
    if (!panel) throw Error('No existe el contenedor de administración de ejercicios.');
    let loadWarning = '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('./exercises.json', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      published = validateConfiguration(await response.json());
    } catch (_) {
      published = validateConfiguration(DEFAULTS);
      publishedIsFallback = true;
      loadWarning = 'No se pudo leer exercises.json. Se cargó la fuente inicial de 2026 como respaldo.';
    } finally { clearTimeout(timer); }
    sources = published.map(source => ({ ...source }));
    try {
      const stored = root.localStorage.getItem(STORAGE_KEY);
      if (stored !== null) {
        sources = validateConfiguration(JSON.parse(stored));
        usingLocal = true;
      }
    } catch (_) {
      storageWarning = 'El respaldo local no está disponible o no es válido. Se cargó la configuración publicada.';
    }
    renderPanel();
    const button = byId('toggleAdministration');
    if (button) {
      button.setAttribute('aria-controls', 'administrationPanel');
      button.setAttribute('aria-expanded', String(!panel.hidden));
      button.addEventListener('click', toggle);
    }
    if (loadWarning) setMessage(loadWarning, true);
    notify();
    return getSources();
  }

  root.ConfigAdmin = { init, getSources, toggle };
})(typeof globalThis !== 'undefined' ? globalThis : this);
