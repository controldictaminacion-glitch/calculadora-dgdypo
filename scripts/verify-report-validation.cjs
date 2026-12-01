const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ReportValidation = require('../report-validation.js');

const valid = {
  organization: 'ORGANISMO', funding: 'FISCALES', startDate: '2027-01-01', endDate: '2027-12-29', days: 359,
  levels: [{ level: '1175', base: 84300, quantity: 0 }, { level: '1136', base: 16200, quantity: 2 }]
};
assert.equal(ReportValidation.validate(valid).valid, true);
assert.equal(ReportValidation.assertValid(valid), valid, 'Validation preserves the caller snapshot');
assert.equal(ReportValidation.validate({ ...valid, levels: valid.levels.map(row => ({ ...row, quantity: 0 })) }).valid, true, 'Zero new folios remain a valid reduction');
assert.equal(ReportValidation.validate({ ...valid, levels: [] }).valid, true);
for (const [change, field] of [
  [{ organization: '  ' }, 'organization'], [{ funding: '' }, 'fundingType'],
  [{ startDate: '2027-02-29' }, 'startDate'], [{ startDate: '2028-02-30' }, 'startDate'],
  [{ endDate: '2027-04-31' }, 'endDate'], [{ endDate: '2026-12-29' }, 'endDate'],
  [{ startDate: '0000-01-01' }, 'startDate'], [{ startDate: '2027-1-01' }, 'startDate'],
  [{ days: 0 }, 'endDate'], [{ days: NaN }, 'endDate'], [{ days: Infinity }, 'endDate'],
  [{ days: '359' }, 'endDate'], [{ levels: [{ base: 84300, quantity: 1.5 }] }, 'qty-0'],
  [{ levels: [{ base: 84300, quantity: -1 }] }, 'qty-0'],
  [{ levels: [{ base: 84300, quantity: Number.MAX_SAFE_INTEGER + 1 }] }, 'qty-0'],
  [{ levels: [{ base: 0, quantity: 1 }] }, 'qty-0'], [{ levels: [{ base: Infinity, quantity: 1 }] }, 'qty-0']
]) {
  const data = { ...valid, ...change };
  assert.equal(ReportValidation.validate(data).valid, false);
  assert.throws(() => ReportValidation.assertValid(data), error => error.name === 'ReportValidationError' && error.field === field && error.errors.length > 0);
}
assert.equal(ReportValidation.validate({ ...valid, startDate: '2028-02-29', endDate: '2028-03-01', days: 2 }).valid, true, 'Leap-year calendar date accepted');
assert.equal(ReportValidation.validate({ ...valid, source: { year: 2026 } }).valid, true);
assert.equal(ReportValidation.validate({ ...valid, source: { year: 2025 } }).valid, false, 'Comparison dates follow source year');
assert.equal(ReportValidation.validate({ ...valid, mode: 'compare', endDate: '2028-01-01' }).valid, false, 'Comparison dates stay in one exercise');
assert.equal(ReportValidation.validate({ ...valid, programYear: 2028 }).valid, false);
assert.equal(ReportValidation.validate({ ...valid, targetYear: 2027 }).valid, true);
assert.equal(ReportValidation.validate({ ...valid, levels: undefined, rows: [{ base: 84300, currentQuantity: 0 }] }).valid, true, 'Comparison rows validate current quantities');

const elements = new Map();
let focused = '';
function element(id, value = '') {
  const attributes = new Map();
  const item = { id, value, textContent: '', hidden: true, validity: { badInput: false }, focus() { focused = id; }, classList: { contains: () => true },
    setAttribute: (name, text) => attributes.set(name, text), removeAttribute: name => attributes.delete(name), getAttribute: name => attributes.get(name) ?? null };
  elements.set(id, item); return item;
}
for (const [id, value] of [
  ['organization', 'ORGANISMO'], ['organizationFallback', ''], ['fundingType', 'FISCALES'], ['fundingOther', ''],
  ['startDate', '2027-01-01'], ['endDate', '2027-12-29'], ['validatedBy', 'VALIDA'], ['signatureName', 'FIRMA'],
  ['qty-0', ''], ['qty-1', '2'], ['reportValidationMessage', ''], ['organizationFallbackWrap', '']
]) element(id, value);
const events = new Map(), ready = new Map();
const document = { getElementById: id => elements.get(id) || null, addEventListener: (name, fn) => events.set(name, fn) };
const context = vm.createContext({ document, console, addEventListener: (name, fn) => ready.set(name, fn) });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'report-validation.js'), 'utf8'), context);
vm.runInContext("const levelsData=[{level:'1175',base:84300},{level:'1136',base:16200}]; let quantities=[0,2]; let calculatedDays=359;", context);
ready.get('DOMContentLoaded')();
let snapshot = context.ReportValidation.getCurrentProgram();
assert.deepEqual(Array.from(snapshot.levels, row => row.quantity), [0, 2]);
assert.equal(snapshot.validatedBy, 'VALIDA'); assert.equal(snapshot.signatureName, 'FIRMA');
elements.get('organization').value = 'OTRO ORGANISMO';
elements.get('qty-1').value = '3';
assert.equal(snapshot.organization, 'ORGANISMO', 'Captured snapshots do not change with the form');
assert.equal(snapshot.levels[1].quantity, 2);
assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.field === 'qty-1', 'Raw value and calculated array mismatch cannot export silently');
for (const text of ['1.5', '-1', 'abc', '1e2', String(Number.MAX_SAFE_INTEGER + 1)]) {
  elements.get('qty-1').value = text;
  assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.name === 'ReportValidationError' && error.field === 'qty-1', `Reject raw ${text}`);
}
elements.get('qty-1').value = '';
assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.field === 'qty-1', 'Cleared quantity cannot retain an old nonzero count');
vm.runInContext('quantities=[0,0]', context);
assert.equal(context.ReportValidation.getCurrentProgram().levels[1].quantity, 0, 'Empty field means zero when the current array also contains zero');
elements.get('qty-1').validity.badInput = true;
assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.field === 'qty-1', 'Browser badInput state rejects an empty normalized invalid number');
elements.get('qty-1').validity.badInput = false;
elements.get('qty-1').value = '0';
assert.equal(context.ReportValidation.getCurrentProgram().levels[1].quantity, 0);
context.ComparisonUI = { getProgramYear: () => 2028 };
assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.field === 'startDate');
context.ComparisonUI = { getProgramYear: () => null };
elements.get('fundingType').value = 'OTRO';
assert.throws(() => context.ReportValidation.getCurrentProgram(), error => error.field === 'fundingOther');
elements.get('fundingOther').value = 'PROPIOS';
assert.equal(context.ReportValidation.getCurrentProgram().funding, 'PROPIOS');
const feedback = elements.get('reportValidationMessage');
context.ReportValidation.showError({ field: 'qty-1', message: '<b>Revise folios</b>' });
assert.equal(feedback.textContent, '<b>Revise folios</b>', 'Feedback uses literal text');
assert.equal(feedback.hidden, false); assert.equal(focused, 'qty-1');
assert.equal(elements.get('qty-1').getAttribute('aria-invalid'), 'true');
events.get('input')(); assert.equal(feedback.hidden, true); assert.equal(feedback.textContent, '');
assert.equal(elements.get('qty-1').getAttribute('aria-invalid'), null, 'Editing clears the previous invalid marker');
context.ReportValidation.showError({ field: 'startDate', message: 'Revise fechas' });
assert.equal(elements.get('startDate').getAttribute('aria-invalid'), 'true');
events.get('change')(); assert.equal(feedback.hidden, true);
assert.equal(elements.get('startDate').getAttribute('aria-invalid'), null);

console.log('Report validation passed: required fields, real dates, comparison year, strict live raw quantities, zero folios, detached snapshots and focused feedback.');
