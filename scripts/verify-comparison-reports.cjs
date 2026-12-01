// End-to-end report checks: real export libraries, PDF pagination, and XLSX reopen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ComparisonData = require('../comparison-data.js');

const root = path.resolve(__dirname, '..');
const jsPDF = require('../vendor/jspdf.umd.min.js').jsPDF;
require('../vendor/jspdf.plugin.autotable.min.js').applyPlugin(jsPDF);
const elements = new Map();
class Element {
  constructor() { this.innerHTML = ''; }
  set id(value) { this._id = value; elements.set(value, this); }
  get id() { return this._id; }
}
const document = {
  getElementById(id) { return elements.get(id) || null; },
  createElement() { return new Element(); },
  body: { appendChild() {} }
};
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const context = vm.createContext({
  document, console, Intl, Date, setTimeout, clearTimeout, setImmediate, clearImmediate,
  TextEncoder, TextDecoder, jspdf: { jsPDF }, ComparisonData,
  formatMXN: value => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value),
  reportEscape: escapeHTML
});
context.window = context;
for (const file of ['vendor/exceljs.min.js', 'report-filename.js', 'report-validation.js', 'comparison-report.js']) {
  new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file }).runInContext(context);
}
context.getReportFileName = (extension, snapshot) => context.ReportFilename.build({
  acronym: snapshot.acronym, organization: snapshot.organization, funding: snapshot.funding,
  folios: snapshot.totals.currentQuantity, total: snapshot.totals.currentTotal,
  startDate: snapshot.startDate, endDate: snapshot.endDate
}, extension);

const bases = [84300, 65400, 58200, 51000, 45300, 43502.32, 39600, 35380.38, 34300, 34000,
  30615.95, 29100, 27740.83, 24569.95, 24500, 23800, 23765, 21910.66, 21300, 20000,
  19515.45, 19400, 18739.58, 18700, 17168.91, 16975, 16711.22, 16200];
const columns = bases.map((base, index) => ({ base, column: index < 23 ? String.fromCharCode(68 + index) : 'A' + String.fromCharCode(65 + index - 23) }));
const previousQuantities = bases.map((_, index) => index % 5 === 0 ? 0 : index + 1);
const record = { organization: 'ORGANISMO DE PRUEBA', funding: 'FISCALES', row: 3, quantities: previousQuantities };
const levels = [{ level: '1175', base: 84300 }, { level: '1155', base: 51000 }, { level: '1136', base: 16200 }];
const currentQuantities = [3, 0, 2];
const result = ComparisonData.compare({ columns }, record, levels, currentQuantities, 359);
const continuousText = 'X'.repeat(5000);
const multilineText = Array.from({ length: 140 }, (_, index) => `Línea ${index + 1}: análisis y observación de la persona encargada.`).join('\n') + '\nFIN_MULTILINEA';
const data = {
  source: ComparisonData.parseSource({ year: 2026, url: 'https://docs.google.com/spreadsheets/d/fixture-report-test/edit?gid=781973309' }),
  organization: record.organization, funding: record.funding, record,
  startDate: '2027-01-01', endDate: '2027-12-29', ...result,
  validatedBy: 'PERSONA QUE VALIDA EL REPORTE',
  signatureName: 'PERSONA QUE FIRMA EL REPORTE',
  comments: [
    { author: 'CONTINUO', text: continuousText, createdAt: '2026-11-30T19:00:00Z' },
    { author: 'MULTILINEA', text: multilineText, createdAt: '2026-11-30T19:01:00Z' },
    { author: '=SUM(1,2)', text: '=HYPERLINK("https://example.invalid","texto literal")', createdAt: '2026-11-30T19:02:00Z' }
  ]
};
context.getComparisonReportData = () => data;
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.000001, `${label}: ${actual} != ${expected}`);
const pdfTextCommands = pdf => pdf.internal.pages.slice(1).map(page => page.join('\n')).join('\n').replace(/\\([()\\])/g, '$1');
function checkCompactContent(content) {
  for (const removed of ['Fuente', 'fuente', 'Método', 'Base mensual consolidada', 'Los montos sin equivalencia', '(D)', '(AE)']) {
    assert.ok(!content.includes(removed), `${removed} was removed from PDF and print view`);
  }
}
function analysisViews(snapshot) {
  const pdf = pdfTextCommands(context.buildComparisonPDFReport(snapshot));
  context.getComparisonReportData = () => snapshot;
  context.prepareComparisonPrintReport();
  const print = document.getElementById('printReport').innerHTML;
  const sheet = context.buildComparisonExcelWorkbook(snapshot).worksheets[1];
  const noteRows = [];
  sheet.eachRow(row => { noteRows.push(row.values.map(value => String(value ?? '')).join(' ')); });
  return { pdf, print, excel: noteRows.join('\n') };
}

async function main() {
  const workbook = context.buildComparisonExcelWorkbook();
  const bytes = await workbook.xlsx.writeBuffer();
  const reopened = new context.ExcelJS.Workbook();
  await reopened.xlsx.load(bytes);
  assert.deepEqual(Array.from(reopened.worksheets, sheet => sheet.name), ['Comparación', 'Comentarios']);
  const sheet = reopened.worksheets[0];
  assert.equal(sheet.getCell('B8').value, 359);
  assert.equal(sheet.getCell('B6').value, data.source.url);
  assert.ok(sheet.getCell('B5').value.includes('Fila 3'));
  assert.equal(sheet.getCell('I42').value, 'AE3', 'Last horizontal source column remains traceable');
  assert.equal(sheet.getCell('A20').value, 'Sin equivalencia en el tabulador', 'Special amounts have no invented level');
  data.rows.forEach((row, index) => {
    const number = 15 + index;
    assert.equal(sheet.getCell(`E${number}`).formula, `D${number}-C${number}`);
    assert.equal(sheet.getCell(`F${number}`).formula, `B${number}/30*C${number}*$B$8`);
    assert.equal(sheet.getCell(`G${number}`).formula, `B${number}/30*D${number}*$B$8`);
    assert.equal(sheet.getCell(`H${number}`).formula, `G${number}-F${number}`);
    close(sheet.getCell(`E${number}`).result, row.currentQuantity - row.previousQuantity, 'Quantity delta');
    close(sheet.getCell(`F${number}`).result, row.base / 30 * row.previousQuantity * 359, 'Previous projection');
    close(sheet.getCell(`G${number}`).result, row.base / 30 * row.currentQuantity * 359, 'New projection');
    close(sheet.getCell(`H${number}`).result, (row.currentQuantity - row.previousQuantity) * row.base / 30 * 359, 'Cost delta');
  });
  const totalRow = 15 + bases.length;
  assert.equal(sheet.getCell(`C${totalRow}`).formula, 'SUM(C15:C42)');
  assert.equal(sheet.getCell(`H${totalRow}`).formula, 'SUM(H15:H42)');
  close(sheet.getCell(`C${totalRow}`).result, previousQuantities.reduce((sum, value) => sum + value, 0), 'Previous total folios');
  close(sheet.getCell(`D${totalRow}`).result, 5, 'New total folios');
  const expectedPrevious = bases.reduce((sum, base, index) => sum + base / 30 * previousQuantities[index] * 359, 0);
  const expectedCurrent = (84300 / 30 * 3 + 16200 / 30 * 2) * 359;
  close(sheet.getCell(`F${totalRow}`).result, expectedPrevious, 'Previous total cost');
  close(sheet.getCell(`G${totalRow}`).result, expectedCurrent, 'New total cost');
  close(sheet.getCell(`H${totalRow}`).result, expectedCurrent - expectedPrevious, 'Total cost delta');
  assert.equal(sheet.getCell(`B${totalRow + 2}`).value, data.validatedBy);
  assert.equal(sheet.getCell(`B${totalRow + 4}`).value, data.signatureName);
  assert.equal(sheet.pageSetup.printArea, `A1:I${totalRow + 4}`);

  const comments = reopened.worksheets[1];
  const recovered = new Map();
  comments.eachRow((row, number) => {
    if (number <= 6) return;
    const author = row.getCell(2).value;
    recovered.set(author, (recovered.get(author) || '') + row.getCell(3).value);
    assert.ok(row.height < 409, 'Comment does not exceed Excel maximum visible row height');
    assert.equal(row.getCell(3).type, 3, 'Comment remains a literal string');
    assert.equal(row.getCell(2).type, 3, 'Author remains a literal string');
    const lines = String(row.getCell(3).value).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 85)), 0);
    assert.ok(row.height >= lines * 15, 'All wrapped comment lines have visible row height');
  });
  for (const comment of data.comments) assert.equal(recovered.get(comment.author), comment.text, 'Long comment preserved exactly through XLSX roundtrip');
  assert.equal(recovered.get('Análisis automático'), ComparisonData.assessQuantities(data.rows).text);

  const pdf = context.buildComparisonPDFReport();
  const count = pdf.getNumberOfPages();
  assert.ok(count >= 4, 'Long comments and all data paginate');
  close(pdf.internal.pageSize.getWidth(), 279.4, 'Landscape Letter width');
  close(pdf.internal.pageSize.getHeight(), 215.9, 'Landscape Letter height');
  const commands = pdf.internal.pages.slice(1).map(page => page.join('\n'));
  assert.ok(pdf.output().includes('/Title (Comparación con ejercicio pasado)'), 'PDF metadata keeps the exact visible title');
  assert.ok(pdfTextCommands(pdf).includes('Comparación con ejercicio pasado'));
  assert.ok(pdfTextCommands(pdf).includes('Comentarios de Análisis'));
  assert.ok(!pdfTextCommands(pdf).includes(ComparisonData.assessQuantities(data.rows).text));
  checkCompactContent(pdfTextCommands(pdf));
  assert.ok(commands.join('\n').includes('FIN_MULTILINEA'), 'Final multiline comment reaches PDF');
  assert.ok(commands.join('\n').includes(data.validatedBy), 'Validator reaches PDF after long comments');
  assert.ok(commands.join('\n').includes(data.signatureName), 'Independent signer reaches PDF after long comments');
  for (let index = 0; index < commands.length; index++) {
    const page = commands[index];
    assert.ok(page.includes(`${index + 1} / ${count}`), 'Each page has final page count');
    for (const match of page.matchAll(/([-\d.]+) ([-\d.]+) Td/g)) {
      const baseline = Number(match[2]);
      assert.ok(baseline >= 15 && baseline <= 600, `Text baseline fits landscape Letter: ${baseline}`);
    }
  }

  const activeRecord = { ...record, quantities: bases.map((_, index) => index + 1) };
  const compactData = { ...data, ...ComparisonData.compare({ columns }, activeRecord, levels, currentQuantities, 359), record: activeRecord, comments: [] };
  const compactPDF = context.buildComparisonPDFReport(compactData);
  assert.equal(compactPDF.getNumberOfPages(), 1, 'All 28 active rows, totals and validator fit one Letter page');
  assert.equal(compactPDF.lastAutoTable.body.length, 28, 'No active source amount is removed to fit the page');
  assert.equal(compactPDF.lastAutoTable.pageNumber, 1, 'Table ends on the first page');
  assert.ok(pdfTextCommands(compactPDF).includes(compactData.validatedBy));
  assert.equal(compactPDF.lastAutoTable.head[0].raw[5], 'Costo 2026 actual');
  assert.equal(compactPDF.lastAutoTable.head[0].raw[6], 'Costo nuevo');
  for (const cell of Object.values(compactPDF.lastAutoTable.head[0].cells)) assert.equal(cell.styles.halign, 'center', 'All column titles are centered');
  for (const row of compactPDF.lastAutoTable.body) {
    for (const cell of Object.values(row.cells)) {
      assert.equal(cell.text.length, 1, 'Amounts remain on one readable line');
      assert.ok(cell.styles.fontSize >= 8, 'Compaction preserves legible amount size');
    }
  }
  checkCompactContent(pdfTextCommands(compactPDF));
  const nextYearPDF = context.buildComparisonPDFReport({ ...compactData, startDate: '2031-01-01', endDate: '2031-12-29', source: { ...compactData.source, year: 2030 } });
  assert.equal(nextYearPDF.lastAutoTable.head[0].raw[5], 'Costo 2030 actual', 'Actual cost title follows selected source year');
  const shortComments = [{ author: 'PERSONA ENCARGADA', text: 'Se revisaron los folios y las diferencias por monto mensual.', createdAt: '2026-11-30T19:00:00Z' }];
  const shortPDF = context.buildComparisonPDFReport({ ...compactData, comments: shortComments });
  assert.equal(shortPDF.getNumberOfPages(), 1, '28 active amounts, short comment and compact signature band fit one page');
  assert.ok(pdfTextCommands(shortPDF).includes(shortComments[0].text));
  assert.ok(pdfTextCommands(shortPDF).includes(compactData.validatedBy));
  assert.ok(pdfTextCommands(shortPDF).includes(compactData.signatureName));
  const longValidatorPDF = context.buildComparisonPDFReport({ ...compactData, validatedBy: 'NOMBRE DE VALIDACION '.repeat(600) + 'FIN_VALIDACION' });
  assert.ok(longValidatorPDF.getNumberOfPages() > 1, 'Very long validator continues on additional pages');
  assert.ok(pdfTextCommands(longValidatorPDF).includes('FIN_VALIDACION'), 'Long validator reaches the last segment');
  for (const page of longValidatorPDF.internal.pages.slice(1)) {
    for (const match of page.join('\n').matchAll(/([-\d.]+) ([-\d.]+) Td/g)) {
      assert.ok(Number(match[2]) >= 15 && Number(match[2]) <= 600, 'Long validator and signature stay inside printable page');
    }
  }
  const signatureOnlyData = { ...compactData, validatedBy: '', signatureName: 'FIRMANTE_INDEPENDIENTE' };
  const signatureOnlyPDF = context.buildComparisonPDFReport(signatureOnlyData);
  assert.ok(pdfTextCommands(signatureOnlyPDF).includes(signatureOnlyData.signatureName), 'Signer is shown when validator is empty');
  assert.ok(!pdfTextCommands(signatureOnlyPDF).includes('Validado por:'), 'No invented validator for signer-only report');
  const signatureOnlyWorkbook = context.buildComparisonExcelWorkbook(signatureOnlyData);
  assert.equal(signatureOnlyWorkbook.worksheets[0].getCell(`B${totalRow + 3}`).value, signatureOnlyData.signatureName);
  assert.equal(signatureOnlyWorkbook.worksheets[0].pageSetup.printArea, `A1:I${totalRow + 3}`);
  const longSignerPDF = context.buildComparisonPDFReport({ ...signatureOnlyData, signatureName: 'NOMBRE LARGO DE PERSONA '.repeat(400) + 'FIN_FIRMA_LARGA' });
  assert.ok(longSignerPDF.getNumberOfPages() > 1, 'Long signer can paginate independently');
  assert.ok(pdfTextCommands(longSignerPDF).includes('FIN_FIRMA_LARGA'), 'Long signer reaches its last segment');
  for (const page of longSignerPDF.internal.pages.slice(1)) {
    for (const match of page.join('\n').matchAll(/([-\d.]+) ([-\d.]+) Td/g)) {
      assert.ok(Number(match[2]) >= 15 && Number(match[2]) <= 600, 'Long signer and signature label stay inside printable page');
    }
  }

  context.getComparisonReportData = () => signatureOnlyData;
  context.prepareComparisonPrintReport();
  assert.ok(document.getElementById('printReport').innerHTML.includes(`<div class="report-signer-name">${signatureOnlyData.signatureName}</div>`));
  assert.ok(!document.getElementById('printReport').innerHTML.includes('<div class="report-validator">'));

  context.getComparisonReportData = () => compactData;
  context.prepareComparisonPrintReport();
  const compactPrint = document.getElementById('printReport').innerHTML;
  assert.equal(compactPrint.match(/<h1>(.*?)<\/h1>/)[1], 'Comparación con ejercicio pasado');
  checkCompactContent(compactPrint);
  assert.ok(compactPrint.includes('Costo 2026 actual'));
  assert.ok(compactPrint.includes('text-align:center'));
  assert.ok(compactPrint.includes('size:letter landscape'));
  assert.ok(!compactPrint.includes(escapeHTML(ComparisonData.assessQuantities(compactData.rows).text)));
  assert.equal((compactPrint.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g) || []).length, 28, 'Print includes all active amounts');

  const standardNote = { author: 'NOTA_ESTANDAR', text: ' no se observan diferencias. ', createdAt: '2026-11-30T19:00:00Z' };
  const authoredNote = { author: 'NOTA_PERSONAL', text: 'No se observan diferencias en el calendario; se requiere revisar el reparto de los folios.', createdAt: '2026-11-30T19:01:00Z' };
  const draftNote = { author: 'BORRADOR', text: 'BORRADOR CAPTURADO SIN GUARDAR', createdAt: '2026-11-30T19:02:00Z', draft: true };
  const manualNotes = [standardNote, authoredNote, draftNote];
  const originalNotes = JSON.stringify(manualNotes);
  const mismatchViews = analysisViews({ ...compactData, comments: manualNotes });
  for (const [view, content] of Object.entries(mismatchViews)) {
    assert.ok(content.includes(view === 'excel' ? 'Comentarios de análisis' : 'Comentarios de Análisis'), 'Every export includes its exact analysis heading');
    assert.equal(content.includes(ComparisonData.assessQuantities(compactData.rows).text), view === 'excel', 'Automatic diagnosis appears only in Excel');
    assert.ok(!content.includes('NOTA_ESTANDAR'), 'False standard equality note is omitted when a row differs');
    assert.ok(content.includes(authoredNote.text), 'Longer authored observation is preserved');
    assert.ok(content.includes(draftNote.text), 'Snapshot draft is exported without requiring storage');
  }
  assert.equal(JSON.stringify(manualNotes), originalNotes, 'Export filtering does not mutate comments or backups');
  const equalRecord = { ...record, quantities: bases.map(base => base === 84300 ? 2 : base === 51000 ? 1 : base === 16200 ? 3 : 0) };
  const equalResult = ComparisonData.compare({ columns }, equalRecord, levels, [2, 1, 3], 359);
  const equalData = { ...compactData, ...equalResult, record: equalRecord, comments: manualNotes };
  const equalViews = analysisViews(equalData);
  const equalDiagnosis = ComparisonData.assessQuantities(equalData.rows).text;
  for (const content of Object.values(equalViews)) {
    assert.ok(content.includes('NOTA_ESTANDAR'), 'Exact equality note is visible only after all row quantities agree');
    assert.ok(!content.includes(equalDiagnosis), 'Equal standard note is not duplicated by automatic diagnosis');
    assert.ok(content.includes(authoredNote.text));
    assert.ok(content.includes(draftNote.text));
  }
  for (const [view, content] of Object.entries(analysisViews({ ...equalData, comments: [] }))) {
    assert.ok(content.includes(view === 'excel' ? 'Comentarios de análisis' : 'Comentarios de Análisis'));
    assert.equal(content.includes(equalDiagnosis), view === 'excel', 'Only Excel retains equal-quantity automatic diagnosis');
  }
  const offsetResult = ComparisonData.compare({ columns }, equalRecord, levels, [3, 0, 3], 359);
  assert.equal(offsetResult.totals.quantityDelta, 0, 'Fixture changes distribution while total folios agree');
  assert.equal(ComparisonData.assessQuantities(offsetResult.rows).allEqual, false);
  for (const [view, content] of Object.entries(analysisViews({ ...equalData, ...offsetResult }))) {
    assert.ok(!content.includes('NOTA_ESTANDAR'), 'Offsetting level changes cannot claim equality');
    assert.equal(content.includes(ComparisonData.assessQuantities(offsetResult.rows).text), view === 'excel');
    assert.ok(!content.includes(equalDiagnosis));
  }
  const namedData = { ...compactData, acronym: 'JGCDMX', funding: 'FISCALES', totals: { ...compactData.totals, currentQuantity: 10, currentTotal: 5365853.33 } };
  for (const extension of ['pdf', 'xlsx']) {
    assert.equal(context.comparisonReportFileName(namedData, extension), `JGCDMX 10 Folios FISCALES_$5,365,853.33_del 01-01-2027 al 29-12-2027.${extension}`);
  }
  for (const invalid of [
    { ...compactData, organization: '' }, { ...compactData, funding: '' },
    { ...compactData, startDate: '2027-02-29' }, { ...compactData, endDate: '2026-12-29' },
    { ...compactData, days: 0 },
    { ...compactData, rows: [{ ...compactData.rows[0], currentQuantity: 1.5 }] }
  ]) {
    for (const build of [context.buildComparisonPDFReport, context.buildComparisonExcelWorkbook]) {
      assert.throws(() => build(invalid), error => error.name === 'ReportValidationError' && typeof error.field === 'string', 'Both comparison exports stop before generating invalid report data');
    }
  }

  if (process.argv.includes('--samples')) {
    const sampleDirectory = path.join(root, 'tmp', 'pdfs');
    fs.mkdirSync(sampleDirectory, { recursive: true });
    fs.writeFileSync(path.join(sampleDirectory, 'comparacion-compacta.pdf'), Buffer.from(shortPDF.output('arraybuffer')));
    console.log(`Compact sample: ${shortPDF.getNumberOfPages()} page(s), 28 active amounts, short comment and validator.`);
    const livePath = path.join(root, 'tmp', 'comparison-live.csv');
    if (fs.existsSync(livePath)) {
      const live = ComparisonData.parseDataset(fs.readFileSync(livePath, 'utf8'));
      const liveRecord = live.records.find(item => ComparisonData.normalizeKey(item.organization).startsWith('JEFATURA DE GOBIERNO') && item.funding === 'FISCALES');
      assert.ok(liveRecord, 'Real source sample finds Jefatura');
      const calculatorHTML = fs.readFileSync(path.join(root, 'calculadora_de_honorarios_por_temporalidad_cdmx.html'), 'utf8');
      const declaredLevels = calculatorHTML.match(/const levelsData=(\[[\s\S]*?\]);/)[1];
      const sampleLevels = Array.from(declaredLevels.matchAll(/level:\s*['"]([^'"]+)['"],\s*base:\s*([\d.]+)/g), match => ({ level: match[1], base: Number(match[2]) }));
      assert.equal(sampleLevels.length, 12, 'Real sample uses all current calculator levels');
      const liveData = { ...data, ...ComparisonData.compare(live, liveRecord, sampleLevels, sampleLevels.map(() => 0), 359), organization: liveRecord.organization, funding: liveRecord.funding, record: liveRecord, comments: [{ author: 'PERSONA ENCARGADA', text: 'Se revisaron los 38 folios del ejercicio anterior.', createdAt: '2026-11-30T19:00:00Z' }], source: { ...data.source, url: 'https://docs.google.com/spreadsheets/d/1MguY0TIou49ujhDJK5JSD_xXUDq_1uh5zNcjUUKHv0s/edit?gid=781973309' } };
      assert.equal(liveData.totals.previousQuantity, 38);
      close(liveData.totals.previousMonthly, 917100, 'Jefatura monthly amount');
      const livePDF = context.buildComparisonPDFReport(liveData);
      assert.equal(livePDF.getNumberOfPages(), 1);
      fs.writeFileSync(path.join(sampleDirectory, 'comparacion-jefatura-2026.pdf'), Buffer.from(livePDF.output('arraybuffer')));
      console.log('Real sample: Jefatura, 38 previous folios, $917,100 monthly base, 0 new folios, 1 page.');
    }
  }

  const attack = '<img src=x onerror="alert(1)">&\'\"';
  const unsafeData = {
    ...data, organization: attack, funding: attack, validatedBy: attack, signatureName: attack,
    source: { ...data.source, sheetName: attack, url: data.source.url + '&unsafe=' + attack },
    rows: [{ ...data.rows[0], level: attack, sourceColumn: attack }],
    comments: [{ author: attack, text: attack, createdAt: '2026-11-30T19:00:00Z' }]
  };
  context.getComparisonReportData = () => unsafeData;
  context.prepareComparisonPrintReport();
  const report = document.getElementById('printReport');
  assert.ok(report.innerHTML.includes(escapeHTML(attack)));
  assert.ok(!report.innerHTML.includes('<img'), 'Dynamic metadata and comments cannot add markup to printed report');
  assert.ok(!report.innerHTML.includes(attack), 'Every dynamic text field is escaped');
  assert.ok(report.innerHTML.includes('report-validator'), 'Print report retains validation block');
  assert.ok(report.innerHTML.includes(`<div class="report-signer-name">${escapeHTML(attack)}</div>`), 'Signer is independently escaped');
  context.getComparisonReportData = () => { throw Error(attack); };
  context.prepareComparisonPrintReport();
  assert.ok(report.innerHTML.includes('Comparación no disponible'));
  assert.ok(report.innerHTML.includes(escapeHTML(attack)));
  assert.ok(!report.innerHTML.includes('comparison-report-table'), 'Failed selection cannot print a stale successful comparison');

  const emptyData = { ...data, rows: [], comments: [], validatedBy: '', signatureName: '', totals: Object.fromEntries(Object.keys(data.totals).map(key => [key, 0])) };
  const emptyPDF = context.buildComparisonPDFReport(emptyData);
  assert.ok(emptyPDF.internal.pages[1].join('\n').includes('Sin folios en ninguno de los dos programas.'));
  const emptyWorkbook = context.buildComparisonExcelWorkbook(emptyData);
  assert.equal(emptyWorkbook.worksheets[0].getCell('C15').value, 0);
  assert.equal(emptyWorkbook.worksheets[1].getCell('C7').value, ComparisonData.assessQuantities([]).text);
  console.log(`Comparison report checks passed: 28 source columns, ${count} PDF pages, XLSX roundtrip, long comments, validation and print escaping.`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
