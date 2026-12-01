const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../comparison-data.js');

const bases = [84300, 65400, 58200, 51000, 45300, 43502.32, 39600, 35380.38, 34300, 34000,
  30615.95, 29100, 27740.83, 24569.95, 24500, 23800, 23765, 21910.66, 21300, 20000,
  19515.45, 19400, 18739.58, 18700, 17168.91, 16975, 16711.22, 16200];
const quantities = [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5, 0, 0, 0, 7, 0, 0, 3, 0, 0, 0, 0, 19, 0, 0, 0, 1];
const organization = 'Jefatura de Gobierno de la Ciudad de México';
const rows = [
  ['No.', 'Órgano', 'Tipo de Financiamiento', ...Array(28).fill('')],
  ['', '', '', ...bases.map(base => '$' + base.toLocaleString('en-US', { minimumFractionDigits: 2 }))],
  ['1', organization, 'FISCALES', ...quantities],
  ['2', 'Órgano de prueba', 'FISCALES_CF', ...Array(28).fill(0)],
];
const csv = sourceRows => sourceRows.map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n');
const copyRows = () => rows.map(row => row.slice());
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} ≈ ${expected}`);

assert.deepEqual(data.parseCSV('\uFEFF"a,b","a""b","uno\r\ndos"\r\n,,0\r\n'), [['a,b', 'a"b', 'uno\r\ndos'], ['', '', '0']]);
assert.deepEqual(data.parseCSV(''), []);
assert.deepEqual(data.parseCSV('""'), [['']]);
assert.deepEqual(data.parseCSV('a,b,'), [['a', 'b', '']]);
assert.throws(() => data.parseCSV('"sin cerrar'), /sin cerrar/);
assert.throws(() => data.parseCSV('a"b'), /comillas/);
assert.throws(() => data.parseCSV('"a"texto'), /después del cierre/);
assert.equal(data.normalizeKey(' \u00a0Órgano   de\tMéxico  '), 'ORGANO DE MEXICO');
assert.equal(data.normalizeKey(' AUTOGENERADOS_PATRIMONIO '), 'AUTOGENERADOS PATRIMONIO');
assert.notEqual(data.normalizeKey('FISCALES'), data.normalizeKey('FISCALES_CF'));

const source = data.parseSource({ year: '2026', url: 'https://docs.google.com/spreadsheets/d/test_document-id/edit?gid=781973309#gid=781973309' });
assert.equal(source.year, 2026);
assert.equal(source.gid, '781973309');
assert.equal(source.sheetName, 'CONCENTRADO POR NIVEL');
assert.equal(new URL(source.csvUrl).searchParams.get('range'), 'A1:AE10000');
assert.equal(new URL(source.csvUrl).searchParams.get('sheet'), 'CONCENTRADO POR NIVEL');
assert.equal(new URL(source.csvUrl).searchParams.get('headers'), '0');
assert.equal(data.parseSource({ year: 2027, url: 'https://docs.google.com/spreadsheets/d/test_document-id/edit#gid=123', sheetName: 'Un concentrado distinto' }).gid, '123');
for (const url of ['http://docs.google.com/spreadsheets/d/test/edit', 'https://example.com/spreadsheets/d/test/edit',
  'https://docs.google.com.evil.test/spreadsheets/d/test/edit', 'https://docs.google.com@evil.test/spreadsheets/d/test/edit',
  'https://user:password@docs.google.com/spreadsheets/d/test/edit', 'https://docs.google.com/spreadsheets/d/test/export',
  'javascript:alert(1)', 'https://docs.google.com/spreadsheets/d/test/edit?gid=bad']) {
  assert.throws(() => data.parseSource({ year: 2026, url }), /URL|enlace|gid/);
}
for (const year of ['', 1899, 2201, 2026.5, 'abc', Infinity]) assert.throws(() => data.parseSource({ year, url: source.url }), /ejercicio/);

const dataset = data.parseDataset('\uFEFF' + csv(rows) + '\r\n' + ','.repeat(30));
assert.equal(dataset.columns.length, 28);
assert.equal(dataset.columns[0].column, 'D');
assert.equal(dataset.columns.at(-1).column, 'AE');
assert.equal(dataset.columns[5].base, 43502.32);
assert.equal(dataset.records.length, 2);
assert.equal(dataset.records[0].row, 3);
assert.equal(dataset.records[0].quantities.reduce((total, quantity) => total + quantity, 0), 38);
const match = data.findRecord(dataset, '  JEFATURA DE GOBIERNO DE LA CIUDAD DE MEXICO ', ' fiscales ');
assert.equal(match.status, 'matched');
assert.equal(match.record, dataset.records[0]);
assert.equal(data.findRecord(dataset, organization, 'FISCALES_CF').status, 'missing');
assert.equal(data.findRecord(dataset, organization, '').status, 'missing');
assert.equal(data.findRecord(dataset, 'No existe', 'FISCALES').status, 'missing');
const duplicates = data.parseDataset(csv([...rows, ['3', organization.toUpperCase(), ' fiscales ', ...quantities]]));
assert.equal(data.findRecord(duplicates, organization, 'FISCALES').status, 'ambiguous');
assert.equal(data.findRecord(duplicates, organization, 'FISCALES').records.length, 2);

const levels = [{ level: '1175', base: 84300 }, { level: '1155', base: 51000 }, { level: '1136', base: 16200 }];
const result = data.compare(dataset, match.record, levels, [3, 0, 2], 359);
assert.equal(result.rows.length, 28);
assert.equal(result.rows[0].level, '1175');
assert.equal(result.rows[5].level, null, 'Special monthly amount is preserved without inventing a level');
assert.equal(result.rows[0].quantityDelta, 2);
assert.equal(result.rows[3].quantityDelta, -1);
assert.equal(result.totals.previousQuantity, 38);
assert.equal(result.totals.currentQuantity, 5);
assert.equal(result.totals.quantityDelta, -33);
close(result.totals.previousMonthly, bases.reduce((sum, base, index) => sum + base * quantities[index], 0));
close(result.totals.currentMonthly, 84300 * 3 + 16200 * 2);
close(result.totals.previousTotal, result.totals.previousMonthly / 30 * 359);
close(result.totals.currentTotal, (84300 / 30 * 3 + 16200 / 30 * 2) * 359);
close(result.totals.totalDelta, result.totals.currentTotal - result.totals.previousTotal);
const short = data.compare(dataset, match.record, levels, [1, 1, 1], 15);
close(short.rows[0].previousTotal, 84300 / 30 * 15);
assert.equal(short.rows[0].totalDelta, 0);

const specialRows = copyRows();
specialRows[2][8] = 2;
const special = data.parseDataset(csv(specialRows));
const withNew = data.compare(special, special.records[0], [...levels, { level: 'nuevo', base: 10000 }], [0, 0, 0, 4], 17);
assert.equal(withNew.rows.length, 29);
assert.equal(withNew.rows[5].level, null);
assert.equal(withNew.rows[5].previousQuantity, 2);
assert.equal(withNew.rows[5].currentQuantity, 0);
assert.equal(withNew.rows.at(-1).sourceColumn, null);
assert.equal(withNew.rows.at(-1).previousQuantity, 0);
assert.equal(withNew.rows.at(-1).currentQuantity, 4);
close(withNew.rows[5].previousTotal, 43502.32 / 30 * 2 * 17);
assert.throws(() => data.compare(dataset, match.record, levels, [1, 0.5, 0], 359), /inválidos/);
assert.throws(() => data.compare(dataset, match.record, levels, [1, 0, 0], 0), /periodo/);
assert.throws(() => data.compare(dataset, match.record, [...levels, levels[0]], [1, 0, 0, 1], 359), /inválidos/);

for (const invalid of ['<html>Login</html>', '<!DOCTYPE html><title>Login</title>']) assert.throws(() => data.parseDataset(invalid), /lectura pública/);
assert.throws(() => data.parseDataset(csv([['incorrecto'], rows[1], rows[2]])), /Órgano en B1/);
for (const invalid of ['#N/A', 'abc', '-1', '1.5', '9,9', '=SUM(A1:A2)', '9007199254740992']) {
  const broken = copyRows(); broken[2][3] = invalid;
  assert.throws(() => data.parseDataset(csv(broken)), /D3/, `Reject invalid count ${invalid}`);
}
for (const invalid of ['', '0', '-100', '#REF!', '100.001']) {
  const broken = copyRows(); broken[1][3] = invalid;
  assert.throws(() => data.parseDataset(csv(broken)), /D2/, `Reject invalid monthly amount ${invalid}`);
}
const repeated = copyRows(); repeated[1][4] = repeated[1][3];
assert.throws(() => data.parseDataset(csv(repeated)), /repetidos/);
const missingKey = copyRows(); missingKey[2][2] = '';
assert.throws(() => data.parseDataset(csv(missingKey)), /Fila 3/);
assert.throws(() => data.parseDataset(csv(rows.slice(0, 2))), /no contiene registros/);

const unchanged = [{ previousQuantity: 3, currentQuantity: 3 }, { previousQuantity: 0, currentQuantity: 0 }];
assert.deepEqual(data.assessQuantities(unchanged), { allEqual: true, changedCount: 0,
  text: 'No se observan diferencias en la cantidad de folios entre ambos ejercicios.' });
const offsetting = [{ previousQuantity: 3, currentQuantity: 1 }, { previousQuantity: 0, currentQuantity: 2 }];
assert.deepEqual(data.assessQuantities(offsetting), { allEqual: false, changedCount: 2,
  text: 'Se observan diferencias en la cantidad de folios en 2 niveles o montos.' });
assert.equal(data.assessQuantities([{ previousQuantity: 0, currentQuantity: 0 }]).allEqual, true);
assert.equal(data.assessQuantities([{ previousQuantity: 0, currentQuantity: 1 }]).text,
  'Se observan diferencias en la cantidad de folios en 1 nivel o monto.');
assert.deepEqual(data.assessQuantities([]), { allEqual: false, changedCount: 0, text: 'No hay folios registrados para comparar.' });
for (const invalid of [undefined, null, NaN, Infinity, -1, 1.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
  assert.throws(() => data.assessQuantities([{ previousQuantity: invalid, currentQuantity: invalid }]), /enteras no negativas/);
}
assert.throws(() => data.assessQuantities([{}]), /enteras no negativas/);
assert.throws(() => data.assessQuantities([null]), /enteras no negativas/);
assert.throws(() => data.assessQuantities(null), /no son válidos/);
for (const phrase of ['no se observan diferencias', ' NO SE OBSERVAN DIFERENCIAS. ', 'Nó\tse\nobservan   diferéncias .']) {
  assert.equal(data.isNoDifferenceComment(phrase), true, phrase);
}
for (const phrase of ['No se observan diferencias en los montos.', 'Si coinciden, no se observan diferencias',
  'No se observan diferencias, salvo en nivel 1175', 'No se observan diferencias..', 'no_se_observan_diferencias', '', null]) {
  assert.equal(data.isNoDifferenceComment(phrase), false, String(phrase));
}
const rawComments = Object.freeze([
  Object.freeze({ id: 'standard', text: 'No se observan diferencias.' }),
  Object.freeze({ id: 'manual', text: 'No se observan diferencias en el trámite; revisar folios.' }),
  Object.freeze({ id: 'other', text: 'Se requiere revisión de la persona encargada.' }),
]);
assert.deepEqual(data.getAnalysisComments(offsetting, rawComments).map(comment => comment.id), ['manual', 'other']);
assert.equal(data.getAnalysisComments(unchanged, rawComments).length, 3, 'Equal quantities preserve the standard note');
assert.equal(data.getAnalysisComments([], rawComments).length, 2, 'No data must not show a positive no-differences note');
const analysisCopy = data.getAnalysisComments(offsetting, rawComments);
analysisCopy[0].text = 'Changed copy';
assert.notEqual(rawComments[1].text, analysisCopy[0].text, 'Filtering returns copies without changing raw comments');
assert.equal(rawComments.length, 3);

const previousPlan = data.preparePreviousProgram(dataset, match.record, [...levels, { level: 'new', base: 10000 }]);
assert.deepEqual(previousPlan.quantities, [1, 1, 1, 0], 'Plans use monthly amounts and reset current-only levels to zero');
assert.equal(previousPlan.totalFolios, 38);
assert.equal(previousPlan.matchedFolios, 3);
assert.equal(previousPlan.unmatched.reduce((sum, item) => sum + item.quantity, 0), 35);
assert.ok(previousPlan.unmatched.every(item => item.quantity > 0), 'Unused special amounts never block copying');
assert.deepEqual(previousPlan.unmatched[0], { base: 34300, quantity: 1, column: 'L' });
const specialPlan = data.preparePreviousProgram(special, special.records[0], levels);
assert.ok(specialPlan.unmatched.some(item => item.base === 43502.32 && item.quantity === 2 && item.column === 'I'));
const zeroSpecialDataset = { columns: [{ base: 51000, column: 'D' }, { base: 12345, column: 'E' }, { base: 84300, column: 'F' }], records: [] };
assert.deepEqual(data.preparePreviousProgram(zeroSpecialDataset, { quantities: [4, 0, 3] }, levels), {
  quantities: [3, 4, 0], matchedFolios: 7, unmatched: [], totalFolios: 7,
}, 'Source order does not affect matching and a zero special amount is harmless');
assert.throws(() => data.preparePreviousProgram(dataset, { quantities: [-1] }, levels), /registro válido/);
assert.throws(() => data.preparePreviousProgram(zeroSpecialDataset, { quantities: [4, -1, 3] }, levels), /folios inválidos/);
assert.throws(() => data.preparePreviousProgram(zeroSpecialDataset, { quantities: [4, 0, 3] }, [...levels, levels[0]]), /repetidos/);
const unchangedRecord = dataset.records[0].quantities.slice();
previousPlan.quantities[0] = 999;
assert.deepEqual(dataset.records[0].quantities, unchangedRecord, 'Preparing and changing a plan never mutate the source record');

const context = vm.createContext({ URL, URLSearchParams });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'comparison-data.js'), 'utf8'), context);
assert.equal(typeof context.ComparisonData.compare, 'function', 'Browser global exists without CommonJS');
assert.equal(context.ComparisonData.parseSource({ year: 2026, url: source.url }).year, 2026);
console.log('Comparación: CSV, fuente, coincidencias, 28 montos, folios, diagnóstico por nivel y notas estándar verificados.');
