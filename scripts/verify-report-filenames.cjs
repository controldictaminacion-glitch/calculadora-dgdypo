const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ReportFilename = require('../report-filename.js');

const sample = {
  acronym: 'JGCDMX', organization: 'Jefatura de Gobierno de la Ciudad de México',
  funding: 'FISCALES', folios: 10, total: 5365853.33,
  startDate: '2027-01-01', endDate: '2027-12-29',
};
const exact = 'JGCDMX 10 Folios FISCALES_$5,365,853.33_del 01-01-2027 al 29-12-2027.pdf';
assert.equal(ReportFilename.build(sample, 'pdf'), exact);
assert.equal(ReportFilename.build(sample, 'xlsx'), exact.replace(/\.pdf$/, '.xlsx'));
assert.equal(ReportFilename.build(sample, 'PDF'), exact);
assert.equal(ReportFilename.build(sample), exact);
assert.equal(ReportFilename.build({ ...sample, folios: 1000 }, 'pdf'), exact.replace('10 Folios', '1000 Folios'), 'Folio counts do not have separators');
assert.equal(ReportFilename.build({ ...sample, folios: 0, total: 0 }, 'pdf'), 'JGCDMX 0 Folios FISCALES_$0.00_del 01-01-2027 al 29-12-2027.pdf');
assert.equal(ReportFilename.build({ ...sample, total: -0 }, 'pdf'), exact.replace('$5,365,853.33', '$0.00'));
assert.equal(ReportFilename.build({ ...sample, total: 1234.567 }, 'xlsx'), exact.replace('$5,365,853.33', '$1,234.57').replace(/\.pdf$/, '.xlsx'));

const custom = ReportFilename.build({ ...sample, funding: '  ÁREAS / "PROPIAS": <>?*  ' }, 'pdf');
assert.equal(custom, exact.replace('FISCALES', 'AREAS_PROPIAS'), 'Custom OTRO funding uses the actual entered value');
assert.equal(ReportFilename.build({ ...sample, funding: ' AUTOGENERADOS_PATRIMONIO ' }, 'pdf'), exact.replace('FISCALES', 'AUTOGENERADOS_PATRIMONIO'));
assert.equal(ReportFilename.build({ ...sample, funding: 'Participaciones en Ingresos Federales' }, 'pdf'), exact.replace('FISCALES', 'PARTICIPACIONES_EN_INGRESOS_FEDERALES'));
assert.equal(ReportFilename.build({ ...sample, acronym: '', organization: 'Órgano de Prueba' }, 'pdf'), exact.replace('JGCDMX', 'Organo de Prueba'), 'Missing acronyms use the full organism name');
assert.equal(ReportFilename.build({ ...sample, acronym: '  ADIP   CDMX  ' }, 'pdf'), exact.replace('JGCDMX', 'ADIP CDMX'));
assert.equal(ReportFilename.build({ ...sample, acronym: '../\\', organization: 'Órgano de Prueba' }, 'pdf'), exact.replace('JGCDMX', 'Organo de Prueba'));
assert.equal(ReportFilename.build({ ...sample, acronym: null, organization: null, funding: null }, 'pdf'), exact.replace('JGCDMX', 'SIN_ORGANISMO').replace('FISCALES', 'SIN_FINANCIAMIENTO'));
assert.equal(ReportFilename.build({}, 'pdf'), 'SIN_ORGANISMO 0 Folios SIN_FINANCIAMIENTO_$0.00_del Sin_fecha_inicio al Sin_fecha_fin.pdf');
assert.equal(ReportFilename.build({ ...sample, startDate: ' ', endDate: '' }, 'pdf'), exact.replace('01-01-2027', 'Sin_fecha_inicio').replace('29-12-2027', 'Sin_fecha_fin'));

for (const name of ['../..\\CARPETA:<"/\\|?*\x00\r\n', '.', '..', 'CON', 'AUX', 'NUL', 'COM1', 'LPT9']) {
  const filename = ReportFilename.build({ ...sample, acronym: '', organization: name, funding: name }, 'pdf');
  assert.ok(!/[<>:"/\\|?*\x00-\x1f\x7f]/.test(filename), `Safe Windows path characters for ${JSON.stringify(name)}`);
  assert.ok(!filename.includes('..'), 'No traversal segments');
  assert.ok(!/[. ]$/.test(filename), 'No Windows trailing dot or space');
  assert.ok(!/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(filename), 'Complete filename is not a reserved Windows device');
}
const bounded = ReportFilename.build({ acronym: 'A'.repeat(400), funding: 'B'.repeat(400), folios: Number.MAX_SAFE_INTEGER, total: Number.MAX_SAFE_INTEGER }, 'xlsx');
assert.ok(bounded.length < 220, `Bounded Windows filename length: ${bounded.length}`);
assert.ok(bounded.startsWith('A'.repeat(60) + ' '));
assert.ok(bounded.includes('B'.repeat(60) + '_$'));
assert.ok(!bounded.includes('undefined'));

assert.equal(ReportFilename.build({ ...sample, startDate: '2028-02-29', endDate: '2028-12-29' }, 'pdf'), exact.replace('01-01-2027', '29-02-2028').replace('29-12-2027', '29-12-2028'));
for (const date of ['2027-02-29', '2028-02-30', '2027-04-31', '2027-13-01', '2027-00-01', '2027-01-00', '2027-1-01', '2027/01/01', '0000-01-01', '2027-01-01T00:00:00Z', ' 2027-01-01']) {
  assert.throws(() => ReportFilename.build({ ...sample, startDate: date }, 'pdf'), /fecha/i, `Invalid start date ${date}`);
  assert.throws(() => ReportFilename.build({ ...sample, endDate: date }, 'pdf'), /fecha/i, `Invalid end date ${date}`);
}
assert.throws(() => ReportFilename.build({ ...sample, endDate: '2026-12-29' }, 'pdf'), /anterior/);
for (const extension of ['csv', '.pdf', 'pdf.exe', '../xlsx', '', null]) assert.throws(() => ReportFilename.build(sample, extension), /extensión/);
for (const folios of [-1, 1.5, '10', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => ReportFilename.build({ ...sample, folios }, 'pdf'), /folios/);
for (const total of [-1, '100', NaN, Infinity, Number.MAX_VALUE]) assert.throws(() => ReportFilename.build({ ...sample, total }, 'pdf'), /importe/);
assert.throws(() => ReportFilename.build(null, 'pdf'), /datos/);

// Browser and CommonJS expose the same dependency-free API.
const browser = vm.createContext({ Intl, Date, console });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'report-filename.js'), 'utf8'), browser);
assert.equal(browser.ReportFilename.build(sample, 'pdf'), exact);
assert.equal(browser.ReportFilename.build(sample, 'xlsx'), ReportFilename.build(sample, 'xlsx'));
console.log('Report filenames OK: exact shared PDF/Excel names, acronym/fallback, OTRO, amounts, folios, strict dates/extensions and Windows-safe bounds.');
