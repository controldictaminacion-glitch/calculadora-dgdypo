/* Comparison exports use the same validated snapshot as the on-screen comparison.
 * getComparisonReportData() is supplied by comparison.js. No source is modified.
 */
function comparisonReportDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Sin fecha' : new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Mexico_City'
  }).format(date);
}

function comparisonReportFileName(data, extension) {
  return getReportFileName(extension, data);
}

function comparisonReportAnalysis(data) {
  const assessment = ComparisonData.assessQuantities(data.rows);
  const comments = ComparisonData.getAnalysisComments(data.rows, data.comments || []);
  const hasVisibleEqualityNote = assessment.allEqual && comments.some(comment => ComparisonData.isNoDifferenceComment(comment.text));
  return { assessment, comments, diagnostic: hasVisibleEqualityNote ? '' : assessment.text };
}

function comparisonReportRule(data) {
  return `Proyección homogénea: monto mensual / 30 × folios × ${data.days} días. ` +
    'Diferencia = nuevo - anterior. Los costos del ejercicio anterior son una proyección para el periodo seleccionado; no representan gasto efectivamente autorizado.';
}

function comparisonReportLevel(row) {
  return row.level ? `Nivel ${row.level}` : 'Sin equivalencia en el tabulador';
}

function buildComparisonExcelWorkbook(data = getComparisonReportData()) {
  if (typeof ReportValidation !== 'undefined') ReportValidation.assertValid(data);
  if (typeof ExcelJS === 'undefined') throw Error('No se pudo cargar la biblioteca de Excel. Recargue la página.');
  const wb = new ExcelJS.Workbook();
  const analysis = comparisonReportAnalysis(data);
  wb.creator = 'DGDYPO';
  wb.title = `Comparación de honorarios con ${data.source.year}`;
  wb.subject = 'Folios y costos proyectados para una misma temporalidad';
  wb.created = new Date();
  wb.modified = wb.created;
  wb.calcProperties.fullCalcOnLoad = true;
  const colors = { guinda: 'FF691C32', ink: 'FF172033', muted: 'FF596273', light: 'FFF5F6F8', gold: 'FFBC955C', white: 'FFFFFFFF', line: 'FFD9DEE5' };
  const currency = '"$"#,##0.00;[Red]("$"#,##0.00)';
  const sheet = wb.addWorksheet('Comparación', {
    properties: { tabColor: { argb: colors.guinda }, defaultRowHeight: 25 },
    views: [{ state: 'frozen', ySplit: 14, xSplit: 2, showGridLines: false }],
    pageSetup: {
      paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      printTitlesRow: '14:14', horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.15 }
    },
    headerFooter: { oddFooter: '&LDGDYPO · Comparación de honorarios&R&P de &N' }
  });
  sheet.columns = [31, 21, 18, 18, 18, 25, 25, 25, 18].map(width => ({ width }));
  function cellStyle(cell, fill) {
    cell.font = { name: 'Arial', size: 11, color: { argb: colors.ink } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  }
  function merged(row, label, value, height = 28) {
    sheet.getCell(row, 1).value = label;
    cellStyle(sheet.getCell(row, 1));
    sheet.getCell(row, 1).font.bold = true;
    sheet.mergeCells(row, 2, row, 9);
    sheet.getCell(row, 2).value = String(value ?? '');
    cellStyle(sheet.getCell(row, 2));
    sheet.getRow(row).height = height;
  }
  sheet.mergeCells('A1:I1');
  sheet.getCell('A1').value = `Comparación de honorarios con el ejercicio ${data.source.year}`;
  sheet.getCell('A1').font = { name: 'Arial', size: 17, bold: true, color: { argb: colors.guinda } };
  sheet.getRow(1).height = 32;
  sheet.mergeCells('A2:I2');
  sheet.getCell('A2').value = 'DGDYPO · Importes en pesos mexicanos (MXN) · Diferencias: nuevo - anterior';
  cellStyle(sheet.getCell('A2'));
  merged(3, 'Organismo', data.organization, Math.max(28, Math.ceil(String(data.organization).length / 110) * 16 + 8));
  merged(4, 'Financiamiento', data.funding);
  merged(5, 'Ejercicio fuente', `${data.source.year} · ${data.source.sheetName} · Fila ${data.record.row}`);
  merged(6, 'Fuente', data.source.url, 36);
  merged(7, 'Periodo nuevo', `${data.startDate} al ${data.endDate}`);
  sheet.getCell('A8').value = 'Días de proyección';
  sheet.getCell('B8').value = data.days;
  cellStyle(sheet.getCell('A8')); sheet.getCell('A8').font.bold = true;
  cellStyle(sheet.getCell('B8')); sheet.getCell('B8').numFmt = '#,##0';
  merged(9, 'Método', comparisonReportRule(data), 48);
  merged(10, 'Importes especiales', 'Los montos sin equivalencia se conservan; no se les asigna un nivel de la calculadora.', 28);
  merged(11, 'Elaboración', comparisonReportDate(wb.created));
  sheet.mergeCells('A12:I12');
  sheet.getCell('A12').value = `Base mensual: anterior ${formatMXN(data.totals.previousMonthly)} · nuevo ${formatMXN(data.totals.currentMonthly)} · diferencia ${formatMXN(data.totals.monthlyDelta)}`;
  cellStyle(sheet.getCell('A12'), colors.light);
  sheet.getCell('A12').font.bold = true;
  sheet.getRow(12).height = 30;
  sheet.getRow(13).height = 10;
  sheet.getRow(14).values = ['Nivel / equivalencia', 'Monto mensual base', `Folios ${data.source.year}`, 'Folios nuevos', 'Diferencia folios', `Costo proyectado ${data.source.year}`, 'Costo proyectado nuevo', 'Diferencia costo', 'Columna fuente'];
  sheet.getRow(14).height = 40;
  for (let col = 1; col <= 9; col++) {
    const cell = sheet.getCell(14, col);
    cellStyle(cell, colors.guinda);
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: colors.white } };
    cell.alignment.horizontal = col === 1 ? 'left' : 'center';
  }
  data.rows.forEach((item, index) => {
    const number = 15 + index;
    const row = sheet.getRow(number);
    row.values = [
      comparisonReportLevel(item), item.base, item.previousQuantity, item.currentQuantity,
      { formula: `D${number}-C${number}`, result: item.quantityDelta },
      { formula: `B${number}/30*C${number}*$B$8`, result: item.previousTotal },
      { formula: `B${number}/30*D${number}*$B$8`, result: item.currentTotal },
      { formula: `G${number}-F${number}`, result: item.totalDelta },
      item.sourceColumn ? `${item.sourceColumn}${data.record.row}` : 'Sin columna fuente'
    ];
    row.height = item.level ? 26 : 36;
    for (let col = 1; col <= 9; col++) {
      const cell = row.getCell(col);
      cellStyle(cell, index % 2 ? colors.light : colors.white);
      cell.alignment.horizontal = col === 1 ? 'left' : col === 9 ? 'center' : 'right';
      cell.border = { bottom: { style: 'hair', color: { argb: colors.line } } };
      if ([2, 6, 7, 8].includes(col)) cell.numFmt = currency;
      if ([3, 4, 5].includes(col)) cell.numFmt = '#,##0;[Red](#,##0)';
    }
  });
  const lastRow = 14 + data.rows.length;
  const totalRow = lastRow + 1;
  sheet.mergeCells(`A${totalRow}:B${totalRow}`);
  sheet.getCell(totalRow, 1).value = 'TOTAL';
  for (let col = 1; col <= 9; col++) {
    const cell = sheet.getCell(totalRow, col);
    cellStyle(cell, colors.light);
    cell.font.bold = true;
    cell.border = { top: { style: 'medium', color: { argb: colors.gold } } };
    cell.alignment.horizontal = col === 1 ? 'left' : 'right';
  }
  [['C', 'previousQuantity'], ['D', 'currentQuantity'], ['E', 'quantityDelta'], ['F', 'previousTotal'], ['G', 'currentTotal'], ['H', 'totalDelta']].forEach(([col, key]) => {
    const cell = sheet.getCell(`${col}${totalRow}`);
    cell.value = data.rows.length ? { formula: `SUM(${col}15:${col}${lastRow})`, result: data.totals[key] } : 0;
    cell.numFmt = ['C', 'D', 'E'].includes(col) ? '#,##0;[Red](#,##0)' : currency;
  });
  sheet.getRow(totalRow).height = 32;
  if (data.rows.length) sheet.autoFilter = `A14:I${lastRow}`;
  let finalPrintRow = totalRow;
  if (data.validatedBy) {
    merged(totalRow + 2, 'Validado por', data.validatedBy, Math.max(28, Math.ceil(String(data.validatedBy).length / 110) * 16 + 8));
    finalPrintRow = totalRow + 2;
  }
  if (data.validatedBy || data.signatureName) {
    const signatureRow = data.validatedBy ? totalRow + 3 : totalRow + 2;
    merged(signatureRow, 'Firma', '________________________________________________');
    finalPrintRow = signatureRow;
    if (data.signatureName) {
      merged(signatureRow + 1, 'Nombre bajo firma', data.signatureName, Math.max(28, Math.ceil(String(data.signatureName).length / 110) * 16 + 8));
      finalPrintRow = signatureRow + 1;
    }
  }
  sheet.pageSetup.printArea = `A1:I${finalPrintRow}`;

  const notes = wb.addWorksheet('Comentarios', {
    properties: { tabColor: { argb: colors.gold }, defaultRowHeight: 24 },
    views: [{ state: 'frozen', ySplit: 6, showGridLines: false }],
    pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '6:6' }
  });
  notes.columns = [{ width: 28 }, { width: 30 }, { width: 95 }];
  notes.mergeCells('A1:C1'); notes.getCell('A1').value = 'Comentarios de análisis';
  notes.getCell('A1').font = { name: 'Arial', size: 17, bold: true, color: { argb: colors.guinda } };
  notes.getRow(1).height = 32;
  notes.mergeCells('A2:C2'); notes.getCell('A2').value = `${data.organization} · ${data.funding}`;
  notes.mergeCells('A3:C3'); notes.getCell('A3').value = `Ejercicio fuente ${data.source.year} · Periodo nuevo ${data.startDate} al ${data.endDate}`;
  notes.mergeCells('A4:C4'); notes.getCell('A4').value = 'Los comentarios corresponden a la selección de organismo, financiamiento, ejercicio fuente y periodo del reporte.';
  for (let number = 2; number <= 4; number++) { cellStyle(notes.getCell(number, 1)); notes.getRow(number).height = 36; }
  notes.getRow(6).values = ['Fecha y hora (CDMX)', 'Persona encargada', 'Comentario'];
  notes.getRow(6).height = 30;
  for (let col = 1; col <= 3; col++) { cellStyle(notes.getCell(6, col), colors.guinda); notes.getCell(6, col).font.color = { argb: colors.white }; notes.getCell(6, col).font.bold = true; }
  // Split long notes into consecutive rows to respect Excel's row-height limit.
  let noteRow = 7;
  if (analysis.diagnostic) {
    notes.getRow(noteRow).values = ['', 'Análisis automático', analysis.diagnostic];
    for (let col = 1; col <= 3; col++) cellStyle(notes.getCell(noteRow, col), colors.light);
    notes.getRow(noteRow).height = Math.max(42, Math.ceil(analysis.diagnostic.length / 85) * 15 + 10);
    noteRow++;
  }
  for (const comment of analysis.comments) {
    const chunks = [];
    let chunk = '', lineLength = 0, lineCount = 1;
    for (const character of String(comment.text || '')) {
      if (lineCount >= 23 && (character === '\n' || lineLength >= 84)) {
        chunks.push(chunk); chunk = ''; lineLength = 0; lineCount = 1;
      }
      chunk += character;
      if (character === '\n') { lineLength = 0; lineCount++; }
      else if (++lineLength >= 85) { lineLength = 0; lineCount++; }
    }
    if (chunk || !chunks.length) chunks.push(chunk);
    chunks.forEach((chunk, index) => {
      notes.getRow(noteRow).values = [index ? '(continuación)' : comparisonReportDate(comment.createdAt), index ? String(comment.author || '') : String(comment.author || 'Sin nombre'), chunk];
      for (let col = 1; col <= 3; col++) { cellStyle(notes.getCell(noteRow, col), noteRow % 2 ? colors.white : colors.light); notes.getCell(noteRow, col).alignment.vertical = 'top'; }
      const estimatedLines = chunk.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 85)), 0);
      notes.getRow(noteRow).height = Math.min(409, Math.max(42, estimatedLines * 15 + 10));
      noteRow++;
    });
  }
  notes.pageSetup.printArea = `A1:C${noteRow - 1}`;
  return wb;
}

function buildComparisonPDFReport(data = getComparisonReportData()) {
  if (typeof ReportValidation !== 'undefined') ReportValidation.assertValid(data);
  const PDF = window.jspdf && window.jspdf.jsPDF;
  if (!PDF) throw Error('No se pudo cargar la biblioteca PDF. Recargue la página.');
  const doc = new PDF({ orientation: 'landscape', unit: 'mm', format: 'letter', compress: true });
  const analysis = comparisonReportAnalysis(data);
  if (typeof doc.autoTable !== 'function') throw Error('No se pudo cargar el formato de tablas PDF.');
  const guinda = [105, 28, 50], ink = [23, 32, 51], gray = [82, 94, 111];
  const width = doc.internal.pageSize.getWidth(), height = doc.internal.pageSize.getHeight();
  const margin = 12, inner = width - margin * 2, bottom = height - 18;
  const text = (value, x, y, size = 9, color = ink, weight = 'normal', options = {}) => {
    doc.setFont('helvetica', weight); doc.setFontSize(size); doc.setTextColor(...color); doc.text(String(value), x, y, options);
  };
  const plain = value => String(value ?? '').replace(/\u00d7/g, 'x').replace(/[\u2010-\u2015\u2212]/g, '-');
  const wrapped = (value, maxWidth, size = 9, weight = 'normal') => { doc.setFont('helvetica', weight); doc.setFontSize(size); return doc.splitTextToSize(plain(value), maxWidth); };
  doc.setProperties({ title: 'Comparación con ejercicio pasado', author: 'DGDYPO', subject: 'Folios y costos proyectados para una misma temporalidad' });
  text('GOBIERNO DE LA CIUDAD DE MÉXICO · DGDYPO', margin, 10, 7.5, guinda, 'bold');
  text('Comparación con ejercicio pasado', margin, 17, 16, guinda, 'bold');
  doc.autoTable({
    startY: 21, margin: { top: margin, left: margin, right: margin, bottom: 18 }, theme: 'plain', tableWidth: inner,
    body: [
      ['Organismo', data.organization], ['Financiamiento', data.funding],
      ['Periodo nuevo', `${data.startDate} al ${data.endDate} · ${data.days} días`]
    ],
    styles: { font: 'helvetica', fontSize: 8.2, cellPadding: { top: .8, right: 1.5, bottom: .8, left: 1.5 }, textColor: ink, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold', textColor: guinda }, 1: { cellWidth: inner - 30 } },
    alternateRowStyles: { fillColor: [245, 246, 248] }, rowPageBreak: 'avoid'
  });
  let y = doc.lastAutoTable.finalY + 4;
  if (y + 14 > bottom) { doc.addPage(); y = 18; }
  text('Comparativo por monto mensual y nivel', margin, y, 9.5, guinda, 'bold');
  const rows = data.rows.filter(row => row.previousQuantity > 0 || row.currentQuantity > 0);
  const money = value => formatMXN(value);
  const head = [['Nivel / equivalencia', 'Monto mensual', `Folios\n${data.source.year}`, 'Folios\nnuevos', 'Diferencia\nfolios', `Costo ${data.source.year} actual`, 'Costo nuevo', 'Diferencia costo']];
  doc.autoTable({
    startY: y + 3, margin: { top: 15, left: margin, right: margin, bottom: 18 }, tableWidth: inner, theme: 'plain',
    head,
    body: rows.length ? rows.map(row => [
      row.level ? `Nivel ${row.level}` : 'Sin equivalencia',
      money(row.base), String(row.previousQuantity), String(row.currentQuantity), String(row.quantityDelta), money(row.previousTotal), money(row.currentTotal), money(row.totalDelta)
    ]) : [[{ content: 'Sin folios en ninguno de los dos programas.', colSpan: 8, styles: { halign: 'left' } }]],
    foot: [[{ content: 'TOTAL', colSpan: 2, styles: { halign: 'left' } }, String(data.totals.previousQuantity), String(data.totals.currentQuantity), String(data.totals.quantityDelta), money(data.totals.previousTotal), money(data.totals.currentTotal), money(data.totals.totalDelta)]],
    showFoot: 'lastPage', rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: 8, textColor: ink, cellPadding: { top: .4, right: 1.5, bottom: .4, left: 1.5 }, halign: 'right', overflow: 'linebreak' },
    headStyles: { fillColor: guinda, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8, halign: 'center', cellPadding: { top: .9, right: 1, bottom: .9, left: 1 } },
    alternateRowStyles: { fillColor: [245, 246, 248] },
    footStyles: { fillColor: [240, 232, 235], textColor: guinda, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: inner * .13, halign: 'left' }, 1: { cellWidth: inner * .11 }, 2: { cellWidth: inner * .065 }, 3: { cellWidth: inner * .065 }, 4: { cellWidth: inner * .07 }, 5: { cellWidth: inner * .18 }, 6: { cellWidth: inner * .18 }, 7: { cellWidth: inner * .20 } },
    didParseCell: cell => { if (cell.section === 'head') cell.cell.styles.halign = 'center'; }
  });
  y = doc.lastAutoTable.finalY + 5;
  function flow(value, size = 9, color = ink, weight = 'normal', after = 3) {
    const lineHeight = size * .45;
    for (const line of wrapped(value, inner, size, weight)) {
      if (y + lineHeight > bottom) { doc.addPage(); y = 18; }
      text(line, margin, y, size, color, weight); y += lineHeight;
    }
    y += after;
  }
  if (y + 12 > bottom) { doc.addPage(); y = 18; }
  text('Comentarios de Análisis', margin, y, 10, guinda, 'bold');
  y += 6.5;
  for (const comment of analysis.comments) {
    if (y + 16 > bottom) { doc.addPage(); y = 18; }
    flow(`${comment.author || 'Sin nombre'} · ${comparisonReportDate(comment.createdAt)}`, 8, guinda, 'bold', 1);
    flow(comment.text, 8, ink, 'normal', 2);
  }
  if (data.validatedBy || data.signatureName) {
    // The validator and signer are independent. Paginate both columns when a
    // long name exceeds the remaining height, preserving every wrapped line.
    const validatorLineHeight = 8.5 * .45;
    const signatureLineHeight = 8 * .45, signatureNameOffset = 6.4;
    const validatorLines = data.validatedBy ? wrapped(`Validado por: ${data.validatedBy}`, inner - 75, 8.5, 'bold') : [];
    const signatureLines = data.signatureName ? wrapped(data.signatureName, 65, 8) : [];
    let validatorIndex = 0, signatureIndex = 0, firstBand = true;
    while (firstBand || validatorIndex < validatorLines.length || signatureIndex < signatureLines.length) {
      const required = Math.max(7, (validatorLines.length - validatorIndex) * validatorLineHeight,
        signatureIndex < signatureLines.length ? signatureNameOffset + (signatureLines.length - signatureIndex - 1) * signatureLineHeight + 1 : 0);
      if (y + Math.min(required, bottom - 18) > bottom) { doc.addPage(); y = 18; }
      const available = bottom - y;
      const validatorCount = Math.max(0, Math.floor(available / validatorLineHeight));
      const signatureCount = Math.max(0, Math.floor((available - signatureNameOffset - 1) / signatureLineHeight) + 1);
      const validatorChunk = validatorLines.slice(validatorIndex, validatorIndex + validatorCount);
      const signatureChunk = signatureLines.slice(signatureIndex, signatureIndex + signatureCount);
      validatorChunk.forEach((line, index) => text(line, margin, y + index * validatorLineHeight, 8.5, ink, 'bold'));
      doc.setDrawColor(...gray); doc.setLineWidth(.25);
      doc.line(width - margin - 65, y, width - margin, y);
      text('Firma', width - margin - 32.5, y + 3.1, 7.5, gray, 'normal', { align: 'center' });
      signatureChunk.forEach((line, index) => text(line, width - margin - 32.5, y + signatureNameOffset + index * signatureLineHeight, 8, ink, 'normal', { align: 'center' }));
      validatorIndex += validatorChunk.length;
      signatureIndex += signatureChunk.length;
      firstBand = false;
      if (validatorIndex < validatorLines.length || signatureIndex < signatureLines.length) { doc.addPage(); y = 18; }
    }
  }
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page); doc.setDrawColor(215, 221, 229); doc.setLineWidth(.2); doc.line(margin, height - 12, width - margin, height - 12);
    text(`DGDYPO · Comparación ${data.source.year} · ${data.startDate} al ${data.endDate}`, margin, height - 8, 7, gray);
    text(`${page} / ${totalPages}`, width - margin, height - 8, 7, gray, 'normal', { align: 'right' });
  }
  return doc;
}

async function exportComparisonExcel() {
  const button = document.getElementById('exportExcelButton');
  if (button?.disabled) return;
  if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  let objectURL;
  try {
    const data = getComparisonReportData();
    const bytes = await buildComparisonExcelWorkbook(data).xlsx.writeBuffer();
    objectURL = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a'); link.href = objectURL; link.download = comparisonReportFileName(data, 'xlsx');
    document.body.appendChild(link); link.click(); link.remove();
  } catch (error) {
    console.error(error);
    if (error.name === 'ReportValidationError' && typeof ReportValidation !== 'undefined') ReportValidation.showError(error);
    else alert(error.message || 'No se pudo generar la comparación en Excel.');
  } finally {
    if (objectURL) setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
    if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
  }
}

function downloadComparisonPDF() {
  try { const data = getComparisonReportData(); buildComparisonPDFReport(data).save(comparisonReportFileName(data, 'pdf')); }
  catch (error) {
    console.error(error);
    if (error.name === 'ReportValidationError' && typeof ReportValidation !== 'undefined') ReportValidation.showError(error);
    else alert(error.message || 'No se pudo generar la comparación en PDF.');
  }
}

function prepareComparisonPrintReport() {
  let report = document.getElementById('printReport');
  if (!report) { report = document.createElement('article'); report.id = 'printReport'; report.className = 'print-report'; document.body.appendChild(report); }
  report.className = 'print-report comparison-print-report';
  try {
    const data = getComparisonReportData(), esc = reportEscape, analysis = comparisonReportAnalysis(data);
    if (typeof ReportValidation !== 'undefined') ReportValidation.assertValid(data);
    const rows = data.rows.filter(row => row.previousQuantity > 0 || row.currentQuantity > 0);
    const totals = data.totals;
    report.innerHTML = `<style>@media print { @page { size:letter landscape; margin:10mm; } .comparison-print-report .report-heading { padding-bottom:2mm; margin-bottom:2mm; } .comparison-print-report .report-heading h1 { font-size:16pt; } .comparison-print-report .report-parameters { padding:2mm; gap:1mm 3mm; margin-bottom:2mm; } .comparison-print-report .report-parameters dd { font-size:8pt; } .comparison-print-report h2 { font-size:9pt; margin-bottom:1mm; } .comparison-report-table { font-size:8pt; } .comparison-print-report .comparison-report-table thead th { font-size:8pt; text-align:center; padding:1mm; } .comparison-print-report .comparison-report-table td { padding:.65mm 1mm; white-space:normal; overflow-wrap:anywhere; } .comparison-report-note { white-space:pre-wrap; overflow-wrap:anywhere; margin:0 0 2mm; } .comparison-report-author { break-after:avoid; margin:2mm 0 1mm; font-weight:700; } .comparison-print-report .report-validation { margin-top:3mm; } .comparison-print-report .report-signature { margin-top:5mm; } .comparison-print-report .report-signer-name { font-size:8pt; text-align:center; overflow-wrap:anywhere; margin-top:1mm; } }</style>
      <div class="report-heading"><div class="report-brand">GOBIERNO DE LA CIUDAD DE MÉXICO · DGDYPO</div><h1>Comparación con ejercicio pasado</h1><p>Folios y costos proyectados · Importes en pesos mexicanos (MXN)</p></div>
      <dl class="report-parameters"><div class="report-organization"><dt>Organismo</dt><dd>${esc(data.organization)}</dd></div><div class="report-funding"><dt>Tipo de financiamiento</dt><dd>${esc(data.funding)}</dd></div><div><dt>Fecha de inicio</dt><dd>${esc(data.startDate)}</dd></div><div><dt>Fecha de término</dt><dd>${esc(data.endDate)}</dd></div><div><dt>Días de proyección</dt><dd>${data.days}</dd></div></dl>
      <h2>Comparativo por monto mensual y nivel</h2>
      <table class="report-table comparison-report-table"><colgroup><col style="width:14%"><col style="width:13%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:17%"><col style="width:17%"><col style="width:18%"></colgroup><thead><tr><th>Nivel / equivalencia</th><th>Base mensual</th><th>Folios ${esc(data.source.year)}</th><th>Folios nuevos</th><th>Dif. folios</th><th>Costo ${esc(data.source.year)} actual</th><th>Costo nuevo</th><th>Dif. costo</th></tr></thead><tbody>${rows.length ? rows.map(row => `<tr><td>${esc(row.level ? `Nivel ${row.level}` : 'Sin equivalencia')}</td><td>${formatMXN(row.base)}</td><td>${row.previousQuantity}</td><td>${row.currentQuantity}</td><td>${row.quantityDelta}</td><td>${formatMXN(row.previousTotal)}</td><td>${formatMXN(row.currentTotal)}</td><td>${formatMXN(row.totalDelta)}</td></tr>`).join('') : '<tr><td colspan="8">Sin folios en ninguno de los dos programas.</td></tr>'}</tbody><tfoot><tr><td colspan="2">TOTAL</td><td>${totals.previousQuantity}</td><td>${totals.currentQuantity}</td><td>${totals.quantityDelta}</td><td>${formatMXN(totals.previousTotal)}</td><td>${formatMXN(totals.currentTotal)}</td><td>${formatMXN(totals.totalDelta)}</td></tr></tfoot></table>
      <h2>Comentarios de Análisis</h2>${analysis.comments.map(comment => `<p class="comparison-report-author">${esc(comment.author || 'Sin nombre')} · ${esc(comparisonReportDate(comment.createdAt))}</p><p class="comparison-report-note">${esc(comment.text)}</p>`).join('')}
      ${data.validatedBy || data.signatureName ? `<div class="report-validation"><div>${data.validatedBy ? `<h2>Validado por</h2><div class="report-validator">${esc(data.validatedBy)}</div>` : ''}</div><div><div class="report-signature">Firma</div>${data.signatureName ? `<div class="report-signer-name">${esc(data.signatureName)}</div>` : ''}</div></div>` : ''}
      <p class="report-timestamp">Elaborado el ${esc(comparisonReportDate(new Date()))}</p>`;
  } catch (error) {
    if (error.name === 'ReportValidationError' && typeof ReportValidation !== 'undefined') ReportValidation.showError(error);
    // Prevent a stale successful comparison from being printed after a selection change.
    report.innerHTML = `<div class="report-heading"><h1>Comparación no disponible</h1></div><p>${reportEscape(error.message || 'Seleccione una fuente y una coincidencia válidas antes de imprimir.')}</p>`;
  }
}
