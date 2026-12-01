# Calculadora de honorarios por temporalidad

La aplicación tiene dos modos: **Calcular únicamente el programa** conserva la captura y los reportes de honorarios; **Comparar con el ejercicio anterior** agrega una tabla independiente con folios, costos proyectados y diferencias, además de comentarios de análisis.

## Comparar ejercicios

1. Elija **Comparar con el ejercicio anterior** y seleccione el año de referencia. La configuración inicial incluye la [hoja de 2026](https://docs.google.com/spreadsheets/d/1MguY0TIou49ujhDJK5JSD_xXUDq_1uh5zNcjUUKHv0s/edit?gid=781973309).
2. Busque el organismo por nombre o acrónimo y selecciónelo. La búsqueda ignora acentos, mayúsculas y espacios, y conserva la selección actual aunque no coincida con el filtro. Al cargar el ejercicio anterior, también se incorporan sus organismos al selector. Para cada organismo se muestran los financiamientos con antecedente y la opción OTRO; si la selección actual no tiene antecedente, se conserva visible con un aviso para que pueda revisarla. FISCALES, FISCALES_CF y los demás financiamientos se mantienen separados. Los registros ausentes o duplicados se informan y no se convierten en ceros.
3. Al seleccionar el ejercicio anterior, las fechas del programa se ajustan automáticamente al año siguiente conservando mes y día. Para la fuente de 2026, el nuevo programa corresponde a 2027; no hace falta seleccionar un segundo año. Ajuste las fechas de inicio y término dentro de ese periodo.
4. Capture los folios del programa o use **Usar ejercicio anterior como base**. La carga copia las cantidades del organismo y financiamiento seleccionados según sus montos mensuales. Si ya hay una captura distinta, permite conservarla o reemplazarla. Si existen folios en montos sin nivel equivalente, muestra los importes pendientes de revisión y no realiza una copia parcial. La tabla comparativa transforma las 28 columnas de la fuente en filas verticales y muestra sólo los montos con folios en alguno de los dos ejercicios. Los montos en cero en ambos se ocultan; los totales incluyen todos los datos.
5. Guarde comentarios con el nombre de la persona encargada. En modo comparación, **Descargar PDF**, **Descargar Excel** y Ctrl+P incluyen la comparación y los comentarios guardados.

Los campos **Nombre de la persona que valida** y **Nombre de quien firma** se capturan por separado. Puede repetir el mismo nombre en ambos; el nombre de quien firma aparece en el espacio de firma de los reportes.

Antes de generar PDF, Excel o la vista de impresión se comprueban organismo, financiamiento, fechas y cantidades enteras no negativas. Un error indica el campo que debe corregirse. Los decimales, la notación exponencial y los valores capturados que no coincidan con el cálculo se rechazan antes de exportar. Un programa nuevo con cero folios es válido para analizar una reducción total. Las búsquedas y la copia de folios se realizan en el navegador, sin modificar las hojas de Google.

La pestaña configurada debe seguir la estructura **CONCENTRADO POR NIVEL**: B1 = Órgano; C1 = Tipo de Financiamiento; D2:AE2 = montos mensuales; B3:B = organismo; C3:C = financiamiento; D3:AE = cantidades de folios. Se consultan hasta 10,000 filas, sin modificar la hoja. Las hojas deben permitir lectura pública sin iniciar sesión. La carga intenta CSV y, si el navegador restringe esa lectura, usa la respuesta de Google Visualization con un callback de duración limitada.

La equivalencia con los niveles actuales se determina por el monto mensual. Los montos que no tienen nivel equivalente se conservan en filas propias con sus folios anteriores y cero folios nuevos. No se asignan claves de nivel inventadas. Una columna nueva en la calculadora se considera sin folios anteriores si su monto no aparece en la fuente.

**Diferencia = nuevo − anterior.** Ambos costos se proyectan con los mismos días: monto mensual ÷ 30 × folios × días. El costo anterior es una estimación comparable para ese periodo; no es el gasto histórico autorizado o ejercido. Los totales se calculan sin redondeos intermedios; la pantalla presenta dos decimales.

## Administración y respaldos

**Administrar ejercicios** permite agregar, editar, quitar y comprobar URLs por año, además de importar y descargar la configuración. Cada año tiene una sola fuente y un nombre de pestaña configurable. Quitar una fuente no modifica Google Sheets.

La administración es local y no tiene autenticación. Las preferencias se guardan en `localStorage` del navegador; no hay claves, tokens ni un servidor. Si el almacenamiento está bloqueado o lleno, la aplicación informa que los cambios sólo duran esa sesión.

Para compartir nuevas fuentes con todas las personas:

1. Agregue y compruebe la fuente en el panel.
2. Use **Descargar configuración** y reemplace el archivo `exercises.json` en la raíz del repositorio.
3. Publique ese cambio en la rama usada por GitHub Pages.
4. Quien ya tenga una configuración local puede elegir **Restaurar configuración publicada** para usar la del sitio.

Ejemplo de configuración:

```json
{
  "version": 1,
  "sources": [
    {
      "year": 2026,
      "url": "https://docs.google.com/spreadsheets/d/1MguY0TIou49ujhDJK5JSD_xXUDq_1uh5zNcjUUKHv0s/edit?gid=781973309",
      "sheetName": "CONCENTRADO POR NIVEL"
    }
  ]
}
```

Los comentarios se guardan por fuente, organismo, financiamiento y fechas. No se sincronizan entre equipos ni navegadores. **Descargar respaldo del análisis** genera un JSON que puede importarse al seleccionar la misma comparación; la importación agrega comentarios que no estén registrados y conserva los existentes. Descargue respaldos antes de borrar datos del navegador. El comentario que esté escrito en el formulario también se incluye en reportes y respaldos, aunque todavía no se haya guardado; al editar una nota, se exporta la versión que está en el formulario sin duplicarla ni modificar lo guardado.

El diagnóstico de la comparación comprueba las cantidades de folios de cada nivel o monto, no sólo la suma total. **No se observan diferencias** se utiliza únicamente si coinciden todas esas cantidades entre ambos ejercicios. Si una nota contiene exactamente esa frase y las cantidades difieren, se conserva en el almacenamiento y respaldo, pero se omite del reporte. Los demás comentarios se mantienen completos.

## GitHub Pages gratuito

La aplicación es estática y no requiere compilación, servicios de pago ni credenciales. GitHub Pages está disponible para repositorios públicos con GitHub Free; consulte la [documentación oficial](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).

Publique la raíz del repositorio como origen de Pages. Deben incluirse `index.html`, `calculadora_de_honorarios_por_temporalidad_cdmx.html`, `comparison.css`, los archivos `comparison*.js`, `config-admin.js`, `exercises.json`, `organization-picker.js`, `report-excel.js`, `report-filename.js`, `report-validation.js` y la carpeta `vendor/`. Todos los enlaces locales son relativos para admitir sitios alojados bajo una subruta de repositorio. Los datos se consultan directamente en Google; las configuraciones y comentarios locales no se escriben automáticamente al repositorio.

## Desarrollo local

Para ejecutarla localmente con Node.js:

```sh
node scripts/serve-local.cjs
```

Abra http://127.0.0.1:4173. Para usar otro puerto, configure `PORT` antes de iniciar el servidor.

Capture folios en los niveles que necesite. El tabulador muestra todos los niveles desde el inicio. **Descargar PDF** genera directamente una página tamaño Carta con los niveles que tienen folios. **Descargar Excel** genera un `.xlsx` con encabezados, formatos monetarios, fórmulas y totales. Los niveles sin folios no se agregan a las descargas del programa. También se conserva la impresión mediante Ctrl+P.

PDF y Excel comparten el nombre `ACRÓNIMO XX Folios TIPO_FINANCIAMIENTO_$CANTIDAD_del DD-MM-AAAA al DD-MM-AAAA`, con la extensión correspondiente. Por ejemplo: `JGCDMX 10 Folios FISCALES_$5,365,853.33_del 01-01-2027 al 29-12-2027.pdf`. Se usan los folios y el importe del programa nuevo. El acrónimo procede de la columna C del catálogo; si no está disponible, se usa el nombre del organismo. Para financiamiento "OTRO" se usa el texto capturado. Se eliminan caracteres incompatibles con nombres de archivo y se limita la longitud del organismo y del financiamiento para permitir guardar nombres extensos.

Las bibliotecas de exportación están incluidas en `vendor/`. La interfaz utiliza Tailwind, fuentes e iconos externos, y el catálogo de organismos se consulta en la hoja de Google configurada. Si no se puede consultar el catálogo, se puede escribir el organismo manualmente.

Para verificar las exportaciones y generar archivos de ejemplo:

```sh
node scripts/verify-exports.cjs --samples
```

Los ejemplos se guardan en `output/previos/`. Las pruebas comprueban la selección de niveles, los totales, los metadatos y el número de páginas del PDF; también reabren el Excel para verificar sus valores y fórmulas.

Para verificar la comparación y su carga de datos:

```sh
node scripts/verify-comparison.cjs
node scripts/verify-comparison-source.cjs
node scripts/verify-comparison-ui.cjs
node scripts/verify-comparison-reports.cjs
node scripts/verify-report-filenames.cjs
node scripts/verify-organization-picker.cjs
node scripts/verify-report-validation.cjs
```
