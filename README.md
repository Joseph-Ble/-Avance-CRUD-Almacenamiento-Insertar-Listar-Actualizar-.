# 🐜 Gastos Hormiga

Web estática para cazar tus **gastos hormiga**: el cafecito, el snack, el taxi, el delivery. Registras en segundos y la app te dice cuánto suman por **día, semana, mes y año**, con gráficas, una hoja tipo Excel y un botón para **exportar a Excel** con fórmulas.

No necesita servidor ni base de datos: todo se guarda en tu navegador y funciona sin internet.

## Qué trae

**Registrar**
- Monto grande con **fórmulas tipo Excel**: escribe `3.5*2` o `=12+4.50` y ves el resultado al toque. Acepta `3,50` o `3.50`.
- Categorías con emoji, medio de pago (Yape/Plin, efectivo, tarjeta), fecha, hora y nota.
- **Atajos de un toque**: tus compras más repetidas aparecen solas; las tocas y quedan registradas.
- «Deshacer» en cada acción.

**Resumen** (por día, semana, mes, año, todo o un rango)
- Total del período y comparación contra el período anterior. Si el mes va por la mitad, compara contra el **mismo tramo** del mes pasado para que sea justo.
- Presupuesto mensual con medidor, cuánto te queda por día y aviso si a tu ritmo te vas a pasar.
- Promedio diario, proyección al cierre, gasto más alto y días sin gastos (con racha).
- Conclusiones automáticas: tu categoría top, tu compra más repetida, tu día y tu hora más caros.
- Gráficas: gasto por día/semana/mes, acumulado vs. período anterior y presupuesto, ranking por categoría (con límites), calendario de calor, día de la semana y franja horaria. Cada gráfica tiene «Ver tabla».

**Hoja (tipo Excel)**
- Edición en celda: haces clic y escribes, Enter guarda, Esc cancela, Tab avanza, flechas para moverte.
- Filtros por día de la semana, franja horaria, categoría, medio, nota y **criterios de monto** (`>5`, `<=10`, `3-8`, `<>4.5`).
- Orden por cualquier columna, total con Suma/Promedio/Mín/Máx/Recuento.
- Marca filas y ves su suma, promedio, mínimo y máximo (como la barra de estado de Excel).
- `Ctrl+C` copia las filas para pegarlas en Excel, `Ctrl+Z` deshace, `Ctrl+D` duplica, `Supr` elimina las marcadas, `Alt+N` fila nueva.

**Análisis**
- **Tabla dinámica**: filas y columnas por categoría, día, semana, mes, día de la semana, franja o medio; valor como suma, recuento, promedio, máximo o mínimo; mostrar como valor o % del total, de la fila o de la columna.
- ¿En qué gastaste más o menos que el período anterior?
- Simulador de recorte (cuánto ahorras si bajas X% una categoría) y calculadora hormiga (lo que cuesta un gustito al mes, al año y en 5 años, con interés).

**Exportar a Excel** (botón arriba a la derecha y al final de cada página)

Un `.xlsx` con 7 hojas: **Resumen**, **Gastos**, **Por día**, **Por semana**, **Por mes**, **Categoría x Mes** y tu **Tabla dinámica**. Los totales son fórmulas (`SUMIFS`, `COUNTIFS`…): si editas la hoja Gastos en Excel, todo se recalcula. Trae formato de soles, filtros, encabezados fijos y escalas de color. Puedes exportar el período, todo el historial o solo lo filtrado en la hoja.

## Tus datos

- Se guardan **solo en este navegador** (`localStorage`). Nadie más los ve.
- Si borras los datos del navegador o cambias de celular, se pierden. Por eso en **Ajustes → Tus datos** puedes descargar un **respaldo `.json`** y restaurarlo cuando quieras (combinando o reemplazando). La app te avisa si hace mucho que no respaldas.
- También puedes **importar un Excel o CSV** con columnas «Fecha» y «Monto» (opcionales: Hora, Categoría, Nota, Medio de pago). El Excel que exporta la app sirve para volver a importarlo; los repetidos se omiten.
- ¿Quieres probar? «Probar con datos de ejemplo» carga 75 días inventados que puedes quitar sin tocar tus datos reales.

## Usarla

**En tu computadora:** abre `index.html` con doble clic, o mejor levanta un servidor local (así también funciona el modo sin conexión):

```bash
python3 -m http.server 8080
# y abre http://localhost:8080
```

**Publicarla gratis en GitHub Pages:**

1. Sube estos archivos a la rama `main` del repositorio.
2. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, elige `main` y la carpeta `/ (root)`, y guarda.
3. En un par de minutos estará en `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

**Instalarla en el celular:** ábrela en Chrome (Android) → menú ⋮ → «Instalar app», o en Safari (iPhone) → compartir → «Agregar a inicio». Queda como app y funciona sin internet.

## Estructura

```
index.html              Página única con las 5 vistas
css/styles.css          Estilos (claro y oscuro)
js/util.js              Fechas, soles, fórmulas y criterios tipo Excel
js/store.js             Datos: guardado, deshacer, respaldo, importación, ejemplo
js/metrics.js           Cálculos: períodos, comparaciones, presupuesto, tabla dinámica, insights
js/charts.js            Gráficas (Chart.js) y piezas en HTML (ranking, calendario, medidor)
js/excel.js             Exportar a .xlsx con fórmulas e importar Excel/CSV
js/ui.js                Avisos, diálogos, exportar/importar
js/views/*.js           Resumen, Registrar, Hoja, Análisis y Ajustes
js/app.js               Rutas, período global, tema y modo sin conexión
sw.js                   Service worker (offline)
vendor/                 Chart.js y ExcelJS (licencias en vendor/LICENSES.md)
tests/                  Pruebas de cálculos, importación y datos
```

Sin frameworks ni build: HTML, CSS y JavaScript puro.

## Pruebas

```bash
npm test   # usa el runner integrado de Node 18+, sin dependencias
```
