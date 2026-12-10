/**
 * Prueba escrita con preguntas, de punta a punta.
 *
 * Sobre la programación del PDF gemelo de PROENS —donde «Proba escrita» es un
 * solo instrumento que evalúa varios criterios de la unidad—: se define el
 * examen importando un fichero, se corrige a un alumno pregunta a pregunta y
 * se mira en IndexedDB que cada criterio recibe la nota de SUS preguntas.
 * Después se cambia a test con penalización y nota única, y se comprueba que
 * la misma nota va a todos los criterios del instrumento en la unidad.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { navegadorChromium, elegirUnidad, aceptarConfirmaciones, rechazarSiguienteConfirmacion, elegirOtraEnSiguienteConfirmacion, irAlAlumnado } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH + '/tiros', { recursive: true })
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const TIROS = process.env.SCRATCH + '/tiros'
const PDF = join(process.cwd(), 'pruebas/fixtures/proens_ccss6.pdf')

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true })
const p = await ctx.newPage()
const erroresConsola = []
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
await aceptarConfirmaciones(p)
const foto = async n => p.screenshot({ path: `${TIROS}/${n}.png`, fullPage: true })

/** Lo que hay en la base de datos, leído desde la página. */
const bd = () => p.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('miclase_db'); r.onsuccess = () => res(r.result) })
  const leer = (tabla) => new Promise((res) => {
    const tx = db.transaction(tabla, 'readonly').objectStore(tabla).getAll()
    tx.onsuccess = () => res(tx.result.filter(r => !r.deleted_at))
  })
  const [alumnos, cals, unidades, cis, instrumentos, rubricas] = await Promise.all(
    ['alumnos', 'calificaciones', 'unidades', 'criterio_instrumentos', 'instrumentos', 'rubricas'].map(leer))
  alumnos.sort((a, b) => a.apellidos.localeCompare(b.apellidos))
  unidades.sort((a, b) => a.orden - b.orden)
  const prueba = instrumentos.find(i => i.tipo === 'prueba-escrita')
  // La unidad donde la prueba escrita evalúa más criterios: hacen falta tres
  // para ver el reparto y, además, un criterio que el examen no nombra.
  const criteriosDe = (u) => cis.filter(c => c.unidad_id === u.id && c.instrumento_id === prueba?.id).map(c => c.criterio_id).sort()
  const ud1 = [...unidades].sort((a, b) => criteriosDe(b).length - criteriosDe(a).length)[0]
  // Otra unidad del mismo trimestre en la que la prueba escrita también evalúa
  // algo: para mover el examen y para que cuente en las dos.
  const otra = unidades.find(u => u.id !== ud1.id && u.trimestre === ud1.trimestre && criteriosDe(u).some(c => criteriosDe(ud1).slice(0, 2).includes(c)))
    ?? unidades.find(u => u.id !== ud1.id)
  const notasEn = (u) => alumnos.map(a => Object.fromEntries(cals
    .filter(c => c.alumno_id === a.id && c.instrumento_id === prueba?.id && c.unidad_id === u?.id)
    .map(c => [c.criterio_id, { valor: c.valor, anterior: c.valor_anterior ?? null, respuestas: Object.keys(c.niveles_rubrica || {}).length,
      // La nota del examen entero anotada en la casilla, si sigue valiendo para su valor.
      examen: c.nota_prueba && c.nota_prueba.valor === c.valor ? c.nota_prueba.nota : null }])))
  return {
    instrumento: prueba?.nombre,
    /** Posición de esa unidad entre las pestañas (la 0 es «Todo el curso»). */
    pestana: unidades.indexOf(ud1) + 1,
    /** Criterios que la prueba escrita evalúa en ella. */
    criterios: criteriosDe(ud1),
    /** Por alumno: criterio → { valor, nº de respuestas guardadas }, en la unidad del examen. */
    notas: notasEn(ud1),
    /** Lo mismo en la otra unidad. */
    notasOtra: notasEn(otra),
    // Los del banco (instrumento 0) no son exámenes en uso: van aparte.
    examenes: rubricas.filter(r => r.tipo === 'prueba' && r.instrumento_id !== 0).map(r => ({ id: r.id, titulo: r.titulo, unidad_id: r.unidad_id, def: JSON.parse(r.prueba_json) })),
    banco: rubricas.filter(r => r.tipo === 'prueba' && r.instrumento_id === 0).map(r => r.titulo),
    rubricas: rubricas.filter(r => r.tipo !== 'prueba').length,
    ud1: ud1.id,
    ud1Nombre: ud1.nombre,
    /** Otra unidad del área, para mover el examen y para vincularlo. */
    otraUnidad: otra?.id ?? null,
    otraUnidadNombre: otra?.nombre ?? '',
    otraPestana: unidades.indexOf(otra) + 1,
    /** Criterios que la prueba escrita evalúa en la otra unidad. */
    otrosCriterios: criteriosDe(otra),
  }
})

const panel = p.getByRole('dialog', { name: /^Evaluar / })

// El panel pliega en «Más» lo que no es el instrumento (criterio entero, copiar o

// vincular, observación, evidencias, ajustes). Estas pruebas lo necesitan abierto.

const abrirMas = async () => {

  const t = panel.locator('[data-mas-toggle]')

  if (await t.count() && (await t.getAttribute('aria-expanded')) !== 'true') await t.click()

}
const editor = p.getByRole('dialog', { name: /^Examen de / })
const examen = panel.locator('[data-corregir-prueba]')
const aparece = (loc) => loc.waitFor({ timeout: 6000 }).then(() => true, () => false)

/** Abre la casilla de un alumno (por fila) en la columna de un criterio. */
const abrirCelda = async (fila, criterio) => {
  const ids = await p.locator('th.criterio-th:not(.fantasma) .criterio-th-id').allTextContents()
  const col = ids.findIndex(t => t.trim() === criterio)
  if (col < 0) throw new Error(`No hay columna para ${criterio}: ${ids.join(', ')}`)
  await p.locator('table.matriz tbody tr').nth(fila).locator('td.celda:not(.fantasma)').nth(col).locator('button').click()
  await panel.waitFor({ timeout: 8000 })
  await abrirMas()
  const chip = panel.getByRole('button', { name: /Proba escrita/ })
  if (await chip.count()) await chip.first().click()
  await p.waitForTimeout(300)
}
const cerrarPanel = async () => { await panel.getByRole('button', { name: 'Cerrar' }).click(); await p.waitForTimeout(300) }

try {
  console.log('\n1. Clase con programación de PROENS y dos alumnos')
  await p.goto(BASE + '/grupos/nuevo', { waitUntil: 'networkidle' })
  await p.waitForTimeout(500)
  await p.getByPlaceholder('Ej: 3ºA, 5ºB…').fill('6ºA')
  await p.locator('select').first().selectOption('primaria')
  await p.locator('select').nth(1).selectOption('6')
  await p.locator('select').nth(2).selectOption('Galicia')
  await p.getByRole('button', { name: /Crear grupo/ }).click()
  await p.waitForURL(/\/grupos\/\d+/)
  await p.waitForTimeout(900)
  await p.getByRole('tab', { name: 'Áreas y evaluación' }).click()
  await p.waitForTimeout(600)
  await p.getByRole('button', { name: /\+ Añadir áreas/ }).click()
  await p.waitForTimeout(700)
  await p.locator('label').filter({ hasText: /^Ciencias Sociales$/ }).locator('input[type="checkbox"]').check()
  await p.getByRole('button', { name: /Añadir 1 área/ }).click()
  await p.waitForTimeout(1000)
  await p.locator('span').filter({ hasText: /^Ciencias Sociales$/ }).first().click()
  await p.waitForTimeout(900)
  await p.getByRole('button', { name: /📋 Programación/ }).first().click()
  await p.waitForTimeout(700)
  await p.getByRole('button', { name: /Importar de PROENS/ }).click()
  await p.waitForTimeout(300)
  await p.locator('input[type="file"][accept*="pdf"]').setInputFiles(PDF)
  await p.getByRole('button', { name: /Importar 7 unidades/ }).click({ timeout: 20000 })
  await p.getByText(/Programación importada/).waitFor({ timeout: 15000 })
  await p.getByRole('button', { name: 'Cerrar' }).click()
  await irAlAlumnado(p)
  await p.waitForTimeout(500)
  await p.getByRole('button', { name: /Importar lista/ }).click()
  await p.getByPlaceholder('Pega aquí la lista de alumnado…').fill('Abad Ríos, Ana\nBello Souto, Bruno')
  await p.getByRole('button', { name: /Analizar/ }).click()
  await p.waitForTimeout(300)
  await p.getByRole('button', { name: /Confirmar e importar/ }).click()
  await p.getByText(/2 alumnos creados/).waitFor({ timeout: 8000 })
  await p.getByRole('button', { name: 'Cerrar' }).click()
  await p.getByRole('link', { name: 'Calificador', exact: true }).click()
  // Esta suite mira la matriz por criterio; la vista por defecto es ya por instrumento.
  await p.locator('[data-vista="criterios"]').click({ timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(1500)

  const inicio = await bd()
  const [cA, cB, cC] = inicio.criterios
  await elegirUnidad(p, inicio.pestana)
  await p.waitForTimeout(1200)
  ok(inicio.criterios.length >= 3, 'la prueba escrita evalúa varios criterios en la unidad', inicio.criterios.join(', '))

  console.log('\n2. Definir el examen importando un fichero')
  await abrirCelda(0, cA)
  ok(await aparece(panel.getByText(/¿Corriges por preguntas\?/)), 'sin examen, el panel invita a definirlo')
  await panel.getByRole('button', { name: /Definir examen/ }).click()
  await editor.waitFor({ timeout: 8000 })
  await aparece(editor.getByLabel('Título del examen'))   // el editor carga antes de pintar
  ok(await editor.locator('[data-destino-examen]').getAttribute('data-unidad') === String(inicio.ud1), 'desde una unidad, el examen nace para esa unidad')
  ok(await editor.locator('[data-destino-examen]').getAttribute('data-instrumento') !== '', 'y para el instrumento desde el que se abre')
  ok(await editor.getByLabel('Unidad del examen').count() === 0, 'los selectores que mueven el examen no están a la vista')
  await editor.getByRole('button', { name: /Cómo importar/ }).click()
  ok(await editor.getByText(/una tabla con una fila por pregunta/).isVisible(), 'la ayuda explica la forma del fichero')
  // «Uno» reparte 0,5 por acierto (escalones), «Dos» trae su rúbrica por
  // pregunta (niveles con texto), el resto nada: la casilla de teclear.
  const md = `# Examen de la unidad 1\n\n| Pregunta | Puntos | Criterio | Corrección | Nivel 1 | Nivel 2 | Nivel 3 |\n|---|---|---|---|---|---|---|\n`
    + `| Uno | 2 | ${cA} | 0,5 por cada acierto | | | |\n| Dos | 3 | ${cA} | | 3 pt · Todo bien | 1,5 pt · A medias | 0 pt · Nada |\n`
    + `| Tres | 3 | ${cB} | | | | |\n| Cuatro | 2 | | | | | |\n| Cinco | 1 | CE9.9 | | | | |\n`
  await editor.locator('input[data-uso="examen"]').setInputFiles({ name: 'examen.md', mimeType: 'text/markdown', buffer: Buffer.from(md) })
  ok(await aparece(editor.getByText(/«Examen de la unidad 1» importado: 5 preguntas, 11 puntos/)), 'importa 5 preguntas y 11 puntos')
  ok(await editor.getByLabel('Tipo de examen').count() === 0 && await editor.getByRole('radio', { name: /Puntos por pregunta/ }).isChecked(), 'tipo: puntos por pregunta')
  ok(await editor.getByRole('radio', { name: /Se reparte por criterios/ }).isChecked(), 'con criterios en el fichero, el reparto es por criterios')
  ok(await aparece(editor.getByText(/CE9\.9 no está asignado/)), 'avisa del criterio que la programación no da a este instrumento')
  await foto('prueba-01-editor')
  // El aviso ofrece, por criterio, elegir adónde van sus preguntas entre los que el instrumento sí evalúa.
  const reasignar = editor.locator('[data-reasignar-criterio="CE9.9"] select')
  ok(await reasignar.locator('option').count() >= 2 + 3 && (await reasignar.locator('option').allTextContents()).some(t => t.startsWith(cA + ' ·')) && await editor.locator('[data-reasignar-criterio="CE9.9"]').textContent().then(t => t.includes('1 pregunta · 1 pt')), 'el aviso lista los criterios del instrumento y cuenta las preguntas', await reasignar.locator('option').allTextContents().then(a => a.join(' | ')))
  await reasignar.selectOption(cA)
  ok(await editor.locator('[data-reasignar-criterios]').count() === 0, 'al elegir, el aviso desaparece')
  ok(await editor.getByLabel('Criterio de la pregunta 5').inputValue() === cA, `y la pregunta 5 pasa a ${cA}`)
  await editor.getByRole('button', { name: 'Eliminar la pregunta 5' }).click()
  ok(await aparece(editor.getByText(/4 preguntas · suman 10 puntos/)), 'al quitar la pregunta, el examen suma 10')
  await editor.getByRole('button', { name: /Guardar examen/ }).click()
  ok(await aparece(editor.getByText('✅ Guardado en este dispositivo')), 'se guarda')
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  let d = await bd()
  ok(d.examenes.length === 1 && d.examenes[0].unidad_id === d.ud1 && d.examenes[0].def.preguntas.length === 4,
    'queda un examen, de la unidad, con 4 preguntas', JSON.stringify(d.examenes.map(e => [e.titulo, e.unidad_id])))
  ok(d.rubricas === 0, 'y no cuenta como rúbrica')

  console.log('\n3. Corregir pregunta a pregunta')
  await examen.waitFor({ timeout: 6000 })
  ok(await examen.locator('[data-pregunta]').count() === 4, 'el panel enseña las 4 preguntas en lugar del 0–10')
  ok(await panel.locator('button.cal-8').count() === 0, 'sin los botones de nota a mano')
  const casilla = n => examen.locator(`[data-pregunta="${n}"] input`)
  const niveles = n => examen.locator(`[data-pregunta="${n}"] [data-pregunta-niveles] button`)
  ok(await niveles(1).count() === 5 && await niveles(3).count() === 0, '«0,5 por cada acierto» da cinco escalones; sin reparto, ninguno', `${await niveles(1).count()} · ${await niveles(3).count()}`)
  ok(await niveles(2).count() === 3 && await niveles(2).nth(1).textContent() === '1,5A medias', 'la rúbrica de la pregunta sale como botones con su texto', await niveles(2).nth(1).textContent())
  await examen.locator('[data-pregunta="1"] [data-nivel="2"]').click()
  await aparece(panel.getByText(/^✅ Examen: /))
  await examen.locator('[data-pregunta="2"]').getByRole('button', { name: /1,5 puntos · A medias/ }).click()
  await p.waitForTimeout(500)
  ok(await examen.locator('[data-pregunta="2"] [data-nivel="1,5"]').getAttribute('aria-pressed') === 'true', 'el nivel pulsado queda marcado')
  ok(await casilla(2).inputValue() === '1,5', 'y la casilla enseña sus puntos')
  await examen.locator('[data-pregunta="3"]').getByRole('button', { name: /todos los puntos/ }).click()
  await p.waitForTimeout(500)
  await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /cero puntos/ }).click()
  ok(await aparece(examen.getByText('4 de 4 anotadas · 6,5 / 10 puntos')), 'el resumen suma 6,5 de 10')
  // Una pregunta que no cuenta para ESTE alumno sale de su nota y de su máximo.
  {
    const noCuenta = examen.locator('[data-pregunta="4"] [data-pregunta-no-cuenta]')
    await noCuenta.click()
    ok(await aparece(examen.locator('[data-examen-exentas]')), '«No cuenta» en una pregunta: el corrector dice que a este alumno no le cuenta')
    ok(await aparece(examen.getByText(/3 de 3 anotadas · 6,5 \/ /)), 'y la nota sale de las otras tres', await examen.locator('[data-resumen-prueba]').textContent())
    ok(await examen.locator('[data-pregunta="4"] input').count() === 0, 'la pregunta deja de pedir puntos')
    await p.waitForTimeout(500)
    const con = (await bd()).notas[0][cA]?.examen
    ok(con > 6.5, 'la nota del examen sube al no contar una pregunta con cero', String(con))
    ok(Object.keys((await bd()).notas[1]).length === 0, 'y al otro alumno no le cambia nada')
    // Vuelve a contar y se deja como estaba: el resto de la suite lo espera así.
    await examen.locator('[data-exentas-quitar]').click()
    await p.waitForTimeout(500)
    await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /cero puntos/ }).click()
    ok(await aparece(examen.getByText('4 de 4 anotadas · 6,5 / 10 puntos')), 'al volver a contar, el examen es el de antes')
  }
  await foto('prueba-02-corregir')
  await p.waitForTimeout(400)
  d = await bd()
  // cA: (2 + 1,5 + 0) de 7 → 5 · cB: (3 + 0) de 5 → 6
  ok(d.notas[0][cA]?.valor === 5, `${cA} recibe la nota de sus preguntas más la común: 5`, JSON.stringify(d.notas[0][cA]))
  ok(d.notas[0][cB]?.valor === 6, `${cB}, la de la suya: 6`, JSON.stringify(d.notas[0][cB]))
  ok(Object.keys(d.notas[0]).length === 2, 'y ningún otro criterio recibe nota', Object.keys(d.notas[0]).join(', '))
  ok(d.notas[0][cA].respuestas === 4 && d.notas[0][cB].respuestas === 4, 'las respuestas quedan guardadas en los dos')
  ok(d.notas[0][cA].examen === 6.5 && d.notas[0][cB].examen === 6.5, 'y cada casilla anota la nota del examen entero: 6,5',
    `${d.notas[0][cA].examen} · ${d.notas[0][cB].examen}`)
  ok(Object.keys(d.notas[1]).length === 0, 'el otro alumno no se toca')
  // El recuadro grande es la nota del EXAMEN (6,5) y la del criterio abierto
  // va aparte, con su nombre: Luis leyó la de un criterio como la del examen.
  const recuadro = panel.locator('[data-nota-actual]')
  ok(await recuadro.getAttribute('data-nota-de') === 'examen' && (await recuadro.textContent()).startsWith('6.5'),
    'el recuadro del panel enseña la nota del examen, no la del criterio', await recuadro.textContent())
  ok((await panel.locator('[data-nota-criterio]').textContent()) === `En ${cA} cuenta 5.`,
    `y dice aparte lo que cuenta en ${cA}`, await panel.locator('[data-nota-criterio]').textContent().catch(() => 'no está'))
  await cerrarPanel()

  console.log('\n3b. Preguntas que no cuentan, para varios alumnos de una vez')
  {
    await p.locator('[data-vista="instrumentos"]').click()
    await p.locator('[data-columna-mas]').first().click()
    await p.locator('[data-hoja-columna] [data-no-cuentan-abrir]').click()
    const nc = p.locator('[data-no-cuentan]')
    await nc.waitFor({ timeout: 8000 })
    ok(await aparece(nc.locator('[data-no-cuentan-pregunta]').nth(3)) && await nc.locator('[data-no-cuentan-pregunta]').count() === 4, 'el diálogo lista las 4 preguntas del examen')
    const filas = nc.locator('[data-no-cuentan-alumno]')
    ok(await filas.nth(0).locator('input').isEnabled() && await filas.nth(1).locator('input').isDisabled(), 'solo se puede elegir a quien tiene el examen corregido')
    ok(await nc.locator('[data-no-cuentan-aplicar]').isDisabled(), 'sin preguntas ni alumnos elegidos no se puede aplicar')
    await nc.locator('[data-no-cuentan-pregunta]').nth(3).locator('input').check()
    await filas.nth(0).locator('input').check()
    await nc.locator('[data-no-cuentan-aplicar]').click()
    ok(await aparece(nc.locator('[data-no-cuentan-msg="ok"]')), 'al aceptar dice a cuántos alumnos ha marcado', await nc.locator('[data-no-cuentan-msg]').textContent().catch(() => ''))
    ok(await aparece(filas.nth(0).locator('[data-no-cuentan-exentas]')), 'y la fila del alumno dice que una pregunta no le cuenta')
    let n = await bd()
    ok(n.notas[0][cA]?.examen > 6.5 && Object.keys(n.notas[1]).length === 0, 'su nota sale de las otras tres y al otro alumno no le cambia nada', String(n.notas[0][cA]?.examen))
    await nc.locator('[data-no-cuentan-quitar]').click()
    await p.waitForTimeout(800)
    n = await bd()
    ok(n.notas[0][cA]?.examen === 6.5 && n.notas[0][cA].respuestas === 3, '«Que vuelvan a contar» la deja sin anotar: vale cero, como en cualquier examen', JSON.stringify(n.notas[0][cA]))
    await nc.getByRole('button', { name: 'Cerrar' }).first().click()
    await nc.waitFor({ state: 'detached', timeout: 5000 })
    // Se deja como estaba: el resto de la suite espera las cuatro anotadas.
    await p.locator('[data-vista="criterios"]').click()
    await p.locator('th.criterio-th').first().waitFor({ timeout: 6000 })
    await abrirCelda(0, cA)
    await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /cero puntos/ }).click()
    ok(await aparece(examen.getByText('4 de 4 anotadas · 6,5 / 10 puntos')), 'y corregida de nuevo, el examen es el de antes')
    await p.waitForTimeout(400)
    await cerrarPanel()
  }

  console.log('\n4. Reabrir desde otro criterio')
  await abrirCelda(0, cB)
  ok(await aparece(examen.getByText('4 de 4 anotadas · 6,5 / 10 puntos')), `desde ${cB} el examen sale corregido`)
  await casilla(3).fill('1.5')
  await casilla(3).press('Tab')
  await p.waitForTimeout(600)
  d = await bd()
  ok(d.notas[0][cB]?.valor === 3 && d.notas[0][cA]?.valor === 5, `corregir la pregunta de ${cB} cambia solo su nota`, JSON.stringify(d.notas[0]))
  await cerrarPanel()
  await abrirCelda(0, cC)
  ok(await aparece(panel.getByText(new RegExp(`no tiene ninguna pregunta de ${cC.replace('.', '\\.')}`))), `${cC} no está en el examen: lo dice`)
  ok(await aparece(examen.getByText(/4 de 4 anotadas/)), 'y aun así enseña el examen ya corregido, no uno en blanco')
  ok((await panel.locator('[data-nota-actual]').textContent()).startsWith('5') && (await panel.locator('[data-nota-criterio]').textContent()) === `En ${cC} no pone nota.`,
    'el recuadro da la nota del examen y dice que en ese criterio no pone nota', await panel.locator('[data-nota-criterio]').textContent().catch(() => 'no está'))
  await cerrarPanel()

  console.log('\n4b. Para su instrumento el examen cuenta con su nota, no con la de cada criterio')
  {
    // Ana: el examen vale 5 (2 + 1,5 + 1,5 + 0 de 10); a sus criterios les da
    // 5 y 3. Para «Proba escrita» —y con ella para el área— cuenta el 5 del
    // examen, no la media de los criterios (4). Decisión de Luis, 30/11/2026.
    d = await bd()
    ok(d.notas[0][cA].valor === 5 && d.notas[0][cB].valor === 3 && d.notas[0][cA].examen === 5 && d.notas[0][cB].examen === 5,
      'los criterios guardan 5 y 3, y los dos anotan el 5 del examen', JSON.stringify(d.notas[0]))
    await p.locator('[data-vista="instrumentos"]').click()
    const columna = p.locator('table.matriz tbody tr').nth(0).locator('[data-celda-instr]').first()
    await columna.waitFor({ timeout: 6000 })
    ok((await columna.textContent()).trim().startsWith('5') && await columna.getAttribute('data-con-examen') === '',
      'la columna del instrumento enseña el 5 del examen, no el 4 de la media de criterios', await columna.textContent())
    ok(/el examen cuenta con su nota/.test(await columna.getAttribute('title')), 'y lo dice al pasar por encima')
    await p.locator('[data-vista="criterios"]').click()
    await p.locator('th.criterio-th').first().waitFor({ timeout: 6000 })

    const r = await p.evaluate(async () => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const vivo = (x) => !x.deleted_at
      const ins = (await db.instrumentos.toArray()).filter(vivo).find(i => i.tipo === 'prueba-escrita')
      const ana = (await db.alumnos.toArray()).filter(vivo).sort((a, b) => a.apellidos.localeCompare(b.apellidos))[0]
      const suyas = async () => (await db.calificaciones.where('instrumento_id').equals(ins.id).toArray())
        .filter(c => vivo(c) && c.alumno_id === ana.id && c.valor != null).sort((a, b) => a.criterio_id.localeCompare(b.criterio_id))
      const delArea = async () => {
        const n = (await q.getResumenCurso(ins.asignatura_id)).notas.get(ana.id)
        const i = n.instrumentos.find(x => x.instrumento_id === ins.id)
        const t = [1, 2, 3].find(k => i.trimestres[k] != null)
        return { instrumento: i.trimestres[t], conExamen: i.con_examen?.[t] === true, criterios: n.criterios.map(c => c.trimestres[t]).filter(v => v != null) }
      }
      const conExamen = await delArea()
      // Como estaban las correcciones antes de este cambio: sin la nota del examen.
      const sellos = (await suyas()).map(c => c.updated_at)
      await db.calificaciones.where('instrumento_id').equals(ins.id).modify(c => { delete c.nota_prueba })
      const antes = await delArea()
      // La pasada que se hace al abrir la app y tras sincronizar.
      const anotadas = await q.anotarNotasDePrueba()
      const despues = await delArea()
      const filas = await suyas()
      const otraVez = await q.anotarNotasDePrueba()
      // Una nota tocada fuera del examen (un aparato sin actualizar): la del examen deja de valer.
      await db.calificaciones.update(filas[0].id, { valor: 9 })
      const tocada = await delArea()
      const trasTocar = await q.anotarNotasDePrueba()
      await db.calificaciones.update(filas[0].id, { valor: filas[0].valor })
      return {
        conExamen, antes, despues, anotadas, otraVez, tocada, trasTocar,
        notas: filas.map(c => c.nota_prueba), mismosSellos: filas.every((c, k) => c.updated_at === sellos[k]),
        valores: filas.map(c => c.valor),
      }
    })
    ok(r.conExamen.instrumento === 5 && r.conExamen.conExamen, 'en la nota del área, «Proba escrita» vale el 5 del examen', JSON.stringify(r.conExamen))
    ok(r.conExamen.criterios.join() === '5,3', 'y sus criterios siguen con 5 y 3', r.conExamen.criterios.join())
    ok(r.antes.instrumento === 4 && !r.antes.conExamen, 'una corrección anterior, sin la nota del examen, daba la media de criterios: 4', JSON.stringify(r.antes))
    ok(r.anotadas === 2 && r.despues.instrumento === 5, 'la pasada se la anota a las dos casillas y vuelve a valer 5', `${r.anotadas} · ${r.despues.instrumento}`)
    ok(r.valores.join() === '5,3' && r.notas.every(n => n?.nota === 5), 'sin tocar ninguna nota', JSON.stringify(r.notas))
    ok(r.mismosSellos, 'ni el sello de la fila: no la hace pasar por más reciente de lo que es')
    ok(r.otraVez === 0, 'repetirla no escribe nada')
    // 9 a mano en un criterio y el 5 del examen en el otro: (9 + 5) / 2
    ok(r.tocada.instrumento === 7 && r.trasTocar === 0, 'una nota cambiada sin pasar por el examen cuenta con la suya, y la pasada no la «arregla»',
      `${r.tocada.instrumento} · ${r.trasTocar}`)
  }

  console.log('\n5. «Todo el curso» no corrige: explica de dónde sale la nota del examen')
  await elegirUnidad(p, 0)
  await p.waitForTimeout(1200)
  {
    // La casilla de Ana en el criterio del examen: en el resumen del curso no
    // abre el panel (no hay unidad en la que anotar) sino la ficha de la nota.
    // El resumen arranca plegado por competencia y cada criterio lleva
    // 1T · 2T · 3T · Final: se despliega todo y se pulsa la final de Ana.
    const plegarTodas = p.locator('[data-plegar-todas]')
    if (/Desplegar/.test(await plegarTodas.textContent())) await plegarTodas.click()
    await p.locator('table.matriz tbody tr').nth(0).locator(`[data-celda-resumen][data-criterio="${cA}"][data-trimestre="final"]`).click()
    const ficha = p.locator('[data-explicacion-nota]')
    ok(await aparece(ficha), 'pulsar la casilla abre «de dónde sale esta nota»')
    ok(await panel.count() === 0 && await examen.count() === 0, 'y no el panel de corregir')
    ok(await aparece(ficha.locator('[data-explicacion-fila]').first()), 'la ficha dice con qué instrumento y en qué unidad se puso la nota')
    const textoFicha = await ficha.textContent()
    ok(/anotada en/.test(textoFicha), 'nombrando la unidad', textoFicha.match(/anotada en [^·]*/)?.[0])
    await p.keyboard.press('Escape')
    await ficha.waitFor({ state: 'hidden', timeout: 5000 })
  }
  await elegirUnidad(p, inicio.pestana)
  await p.waitForTimeout(1200)

  console.log('\n6. Cambiar a test con penalización y nota única')
  await abrirCelda(1, cA)
  await panel.getByRole('button', { name: '📝 Examen' }).click()
  await editor.waitFor({ timeout: 8000 })
  ok(await aparece(editor.locator('input[value="Examen de la unidad 1"]')), 'el editor abre el examen guardado')
  await editor.getByRole('radio', { name: /^Test/ }).check()
  await editor.getByLabel('Cada fallo').selectOption({ label: 'Resta 1/4 de la pregunta' })
  await editor.getByRole('radio', { name: /Es una sola/ }).check()
  const [descarga] = await Promise.all([p.waitForEvent('download'), editor.getByRole('button', { name: '⬇ .xlsx' }).click()])
  ok(descarga.suggestedFilename() === 'examen-examen-de-la-unidad-1.xlsx', 'el examen se descarga como hoja de cálculo', descarga.suggestedFilename())
  await editor.getByRole('button', { name: /Guardar examen/ }).click()
  // El examen ya estaba corregido para Ana: pregunta si recalcular (se acepta).
  ok(await aparece(editor.getByText(/Notas recalculadas para 1 alumno/)), 'al cambiar un examen ya corregido ofrece recalcular, y lo hace')
  d = await bd()
  // Lo anotado a Ana (2 · 1,5 · 1,5 · 0) leído como test: tres aciertos y una en blanco → 8 de 10.
  ok(inicio.criterios.every(c => d.notas[0][c]?.valor === 8) && Object.keys(d.notas[0]).length === inicio.criterios.length,
    'sus notas pasan a ser las del examen nuevo, en todos los criterios', JSON.stringify(d.notas[0]))
  ok(d.notas[0][cA].respuestas === 4, 'sin tocar lo anotado en cada pregunta')
  ok(d.notas[0][cA].anterior === 5 && d.notas[0][cB].anterior === 3,
    'y las notas que había (5 y 3) no se pierden: quedan como nota anterior', JSON.stringify(d.notas[0]))
  ok(await aparece(editor.getByText(/2 notas anteriores quedan a la vista/)), 'el editor lo dice')
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await examen.waitFor({ timeout: 6000 })
  for (const n of [1, 2, 3]) {
    await examen.locator(`[data-pregunta="${n}"]`).getByRole('button', { name: /acierto/ }).click()
    await p.waitForTimeout(450)
  }
  await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /fallo/ }).click()
  // Aciertos: 2 + 3 + 3 = 8 · fallo: −0,25 × 2 = −0,5 → 7,5 de 10
  ok(await aparece(examen.getByText('4 de 4 anotadas · 7,5 / 10 puntos')), 'tres aciertos y un fallo que resta: 7,5')
  await p.waitForTimeout(500)
  d = await bd()
  ok(inicio.criterios.every(c => d.notas[1][c]?.valor === 7.5) && Object.keys(d.notas[1]).length === inicio.criterios.length,
    'nota única: el 7,5 va a todos los criterios de la prueba en la unidad', JSON.stringify(d.notas[1]))
  ok(d.notas[0][cA]?.valor === 8, 'y la del otro alumno sigue siendo la recalculada')
  ok(await p.locator('[data-hermanos]').count() === 0, 'con examen no se ofrece copiar ni vincular: el reparto lo decide el examen')
  await foto('prueba-03-test')

  console.log('\n7. De nota única a por criterios: el criterio que el examen ya no nombra')
  await panel.getByRole('button', { name: '📝 Examen' }).click()
  await editor.waitFor({ timeout: 8000 })
  await aparece(editor.getByLabel('Título del examen'))
  await editor.getByRole('radio', { name: /Es una sola/ }).check()
  ok(await editor.locator('[data-aviso-reparto]').isVisible(), 'con varios criterios y nota única, el editor avisa de qué pasa con las competencias')
  await editor.locator('[data-aviso-reparto-activar]').click()
  ok(await editor.getByRole('radio', { name: /Se reparte por criterios/ }).isChecked() && await editor.locator('[data-aviso-reparto]').count() === 0, 'y su botón pasa a repartir por criterios')
  await editor.getByRole('button', { name: /Guardar examen/ }).click()
  ok(await aparece(editor.getByText(/Notas recalculadas para 2 alumnos/)), 'recalcula a los dos alumnos')
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await cerrarPanel()
  d = await bd()
  // Ninguna pregunta nombra cC: deja de recibir nota, pero la que tenía sigue ahí.
  ok(d.notas[0][cC]?.valor == null && d.notas[0][cC]?.anterior === 8,
    `${cC} de Ana se queda sin nota que cuente, con su 8 como nota anterior`, JSON.stringify(d.notas[0][cC]))
  ok(d.notas[1][cC]?.valor == null && d.notas[1][cC]?.anterior === 7.5,
    `y el de Bruno, con su 7,5`, JSON.stringify(d.notas[1][cC]))
  ok(d.notas[1][cA]?.valor === 6.43 && d.notas[1][cA]?.anterior === 7.5,
    `${cA} de Bruno pasa a la nota de sus preguntas (6,43) y guarda la anterior (7,5)`, JSON.stringify(d.notas[1][cA]))
  const cabeceras = await p.locator('th.criterio-th.fantasma .criterio-th-id').allTextContents()
  ok(cabeceras.map(t => t.trim()).includes(cC) && cabeceras.length === inicio.criterios.length,
    'en la matriz, cada criterio con nota anterior duplica su columna, semitranslúcida', cabeceras.join(', '))
  ok(await p.locator('td.celda.fantasma button').first().evaluate(e => getComputedStyle(e).opacity) === '0.4', 'con la nota anterior atenuada')
  await foto('prueba-04-fantasma')

  await abrirCelda(0, cC)
  const caja = panel.locator('[data-fantasma]')
  ok(await aparece(caja.getByText(/Nota anterior: no cuenta/)), 'el panel enseña la nota anterior y dice que no cuenta')
  await caja.getByRole('button', { name: 'Recuperar' }).click()
  ok(await aparece(panel.getByText(new RegExp(`8 recuperado como nota de ${cC.replace('.', '\\.')}`))), 'se puede recuperar')
  await p.waitForTimeout(400)
  d = await bd()
  ok(d.notas[0][cC]?.valor === 8 && d.notas[0][cC]?.anterior == null, 'vuelve a ser la nota que cuenta, sin fantasma', JSON.stringify(d.notas[0][cC]))
  await cerrarPanel()
  await abrirCelda(1, cA)
  await caja.getByRole('button', { name: 'Descartar' }).click()
  await p.waitForTimeout(500)
  d = await bd()
  ok(d.notas[1][cA]?.valor === 6.43 && d.notas[1][cA]?.anterior == null, 'descartar quita la anterior y deja la que cuenta', JSON.stringify(d.notas[1][cA]))

  console.log('\n7a. El informe de la prueba: qué falla la clase')
  {
    await cerrarPanel()
    await p.locator('[data-vista="instrumentos"]').click()
    await p.waitForTimeout(800)
    const toggle = p.locator('[data-cabeceras-toggle]')
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
    await p.locator('[data-informe-abrir]').first().click()
    const informe = p.locator('[data-informe-prueba]')
    ok(await aparece(informe), 'la cabecera abre el informe')
    ok(await aparece(informe.locator('[data-informe-resumen]').getByText(/2 alumnos corregidos/)), 'con los dos alumnos corregidos')
    ok(await informe.locator('[data-informe-lectura] li').count() >= 1, 'y una lectura con frases')
    ok(await informe.locator('svg').count() === 1, 'y el gráfico radial, sin librerías')
    const [fichero] = await Promise.all([p.waitForEvent('download'), informe.locator('[data-informe-guardar]').click()])
    ok(fichero.suggestedFilename() === 'informe-examen-de-la-unidad-1.html', 'se guarda como .html', fichero.suggestedFilename())
    await foto('prueba-05-informe')

    // El mismo informe, de un alumno: su nota, sus etiquetas y lo que falló.
    await informe.locator('[data-informe-de="alumno"]').click()
    const individual = informe.locator('[data-informe-individual]')
    ok(await aparece(individual), '«Un alumno» enseña el informe individual')
    ok(await informe.locator('[data-informe-alumno] option').count() === 2, 'con los dos alumnos corregidos para elegir')
    ok(/Nota\s*\d/.test(await individual.locator('[data-informe-alumno-nota]').textContent()), 'su nota', await individual.locator('[data-informe-alumno-nota]').textContent())
    ok(await individual.locator('[data-informe-ejes] [data-eje]').count() >= 1, 'su acierto por etiqueta o criterio frente a la clase')
    ok(await informe.locator('[data-informe-comparar]').count() === 1, 'y con quién se compara: la clase o media parecida')
    ok(await aparece(informe.locator('[data-informe-pocos]')), 'con dos exámenes avisa de que el documento va sin cifras de la clase')
    const [suyo] = await Promise.all([p.waitForEvent('download'), informe.locator('[data-informe-guardar]').click()])
    ok(/^informe-examen-de-la-unidad-1-.+\.html$/.test(suyo.suggestedFilename()), 'el documento del alumno lleva su nombre en el fichero', suyo.suggestedFilename())
    {
      // Por defecto, la hoja de una página con el nivel de cada pregunta; «Completo», el de cuatro secciones.
      const html = (await import('node:fs')).readFileSync(await suyo.path(), 'utf8')
      ok(html.includes('data-informe-una-pagina') && html.includes('Nivel alcanzado') && (html.match(/class="hoja/g) ?? []).length === 1, 'sale en una página, con el nivel alcanzado en cada pregunta')
      await informe.locator('[data-informe-formato]').selectOption('completo')
      const [completo] = await Promise.all([p.waitForEvent('download'), informe.locator('[data-informe-guardar]').click()])
      ok(!(await import('node:fs')).readFileSync(await completo.path(), 'utf8').includes('data-informe-una-pagina'), '«Completo» guarda el informe de siempre')
      await informe.locator('[data-informe-formato]').selectOption('una')
      ok(await informe.locator('[data-informe-imprimir-clase]').count() === 1, 'y se ofrecen los de toda la clase, una hoja por alumno')
    }
    await foto('prueba-05b-informe-alumno')
    await informe.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await informe.waitFor({ state: 'detached', timeout: 5000 })
  }

  console.log('\n7a2. Las respuestas del alumno en todas sus pruebas, en su análisis')
  {
    // El nombre abre la ficha rápida y de ahí el análisis: sin salir del Calificador.
    await p.locator('[data-alumno-abrir]').first().click()
    const ficha = p.locator('[data-ficha-rapida]')
    await ficha.locator('[data-ficha-rapida-analisis]').click()
    const analisis = p.locator('[data-analisis-alumno]')
    const seccion = analisis.locator('[data-analisis-respuestas]')
    ok(await aparece(seccion), 'el análisis lleva «Lo que dicen sus respuestas»')
    ok(await seccion.locator('[data-respuestas-criterio]').count() >= 1, 'con el resumen por criterio de sus preguntas')
    const verFalladas = seccion.locator('[data-respuestas-falladas-toggle]')
    if (await verFalladas.count()) {
      await verFalladas.click()
      const fallada = seccion.locator('[data-respuesta-fallada]').first()
      ok(await aparece(fallada), 'las preguntas falladas se despliegan')
      ok((await fallada.locator('[data-respuesta-criterios]').getAttribute('data-respuesta-criterios')).trim().length > 0, 'cada una dice a qué criterios va')
      ok(/%/.test(await fallada.locator('[data-respuesta-grupo]').textContent()), 'y cuánto la acierta la clase', await fallada.locator('[data-respuesta-grupo]').textContent())
    } else {
      ok(await aparece(seccion.getByText('No ha fallado ninguna pregunta.')), 'sin falladas, lo dice')
    }
    await foto('prueba-05c-respuestas')
    await analisis.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await analisis.waitFor({ state: 'detached', timeout: 5000 })
    await p.locator('[data-ficha-rapida]').getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await p.locator('[data-ficha-rapida]').waitFor({ state: 'detached', timeout: 5000 })
  }

  console.log('\n7b. Mover el examen a otra unidad desde la cabecera de la columna')
  {
    const toggle = p.locator('[data-cabeceras-toggle]')
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
    await p.locator('[data-editar-examen]').first().click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    ok(await aparece(editor.locator('input[value="Examen de la unidad 1"]')), 'la cabecera abre el editor del examen, sin pasar por una casilla')
    ok(inicio.otraUnidad != null, 'hay otra unidad a la que moverlo', inicio.otraUnidadNombre)
    await editor.locator('[data-mover-examen]').click()
    ok(await aparece(editor.getByText(/Mover se lleva ESTE examen a otro sitio/)), 'mover se pide con un botón y explica qué hace')
    await editor.getByLabel('Unidad del examen').selectOption(String(inicio.otraUnidad))
    ok(await aparece(editor.getByText(/el examen se mueve ahí/)), 'avisa de que al guardar se mueve')
    const antes = (await bd()).notas
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    // Está corregido en origen: pregunta (se acepta) y dice que las notas se quedan.
    const mensaje = editor.locator('[data-mensaje]')
    /** Espera a que el mensaje del editor diga algo concreto (el anterior sigue en pantalla hasta entonces). */
    const mensajeDice = async (re) => {
      for (let i = 0; i < 40; i++) { if (re.test(await mensaje.textContent().catch(() => ''))) return true; await p.waitForTimeout(250) }
      return false
    }
    ok(await mensajeDice(new RegExp(`Movido a .*${inicio.otraUnidadNombre}.*las notas ya puestas se quedan donde estaban`)), 'al guardar lo dice')
    d = await bd()
    ok(d.examenes.length === 1 && d.examenes[0].unidad_id === inicio.otraUnidad, 'el examen pasa a la otra unidad, sin duplicarse', JSON.stringify(d.examenes.map(e => [e.titulo, e.unidad_id])))
    ok(JSON.stringify(d.notas) === JSON.stringify(antes), 'y ninguna nota se mueve ni se pierde')
    // Y vuelve: el resto de la suite lo espera en su unidad.
    await editor.locator('[data-mover-examen]').click()
    await editor.getByLabel('Unidad del examen').selectOption(String(inicio.ud1))
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    // El mensaje del primer movimiento sigue en pantalla: se espera al que nombra la unidad de vuelta.
    ok(await mensajeDice(new RegExp(`Movido a .*${inicio.ud1Nombre}`)), 'se puede volver a mover')
    d = await bd()
    ok(d.examenes.length === 1 && d.examenes[0].unidad_id === inicio.ud1, 'de vuelta en su unidad', JSON.stringify([inicio.ud1, inicio.ud1Nombre, d.examenes.map(e => [e.titulo, e.unidad_id])]))
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await p.locator('[data-vista="criterios"]').click()
    await p.waitForTimeout(800)
    await abrirCelda(1, cA)
  }

  console.log('\n7c. El mismo examen cuenta también en otra unidad')
  {
    // Ana, desde la unidad del examen: se vincula la otra unidad en el editor.
    await cerrarPanel()
    await abrirCelda(0, cA)
    await panel.getByRole('button', { name: '📝 Examen' }).click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    const vinculo = editor.locator(`[data-unidades-vinculadas] input[data-unidad-id="${inicio.otraUnidad}"]`)
    ok(await aparece(vinculo), 'el editor ofrece «También cuenta en» con las demás unidades')
    // Con reparto por criterios, en la otra unidad reciben nota los criterios
    // que alguna pregunta nombra Y que la prueba evalúa allí.
    const esperados = inicio.otrosCriterios.filter(c => [cA, cB].includes(c))
    ok(esperados.length >= 1, 'la prueba escrita evalúa en la otra unidad algún criterio del examen', `${inicio.otraUnidadNombre}: ${inicio.otrosCriterios.join(', ')}`)
    await vinculo.check()
    ok(await aparece(editor.getByText(/la nota se pone también en esas unidades/)), 'y explica lo que pasará al corregir')
    ok(await editor.locator('[data-pregunta-unidad]').count() === 4, 'con otra unidad vinculada, cada pregunta puede decir de cuál es')
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    await aparece(editor.getByText(/Notas recalculadas|Examen guardado/))
    d = await bd()
    ok(d.examenes.length === 1 && JSON.stringify(d.examenes[0].def.unidades_vinculadas) === JSON.stringify([inicio.otraUnidad]),
      'el vínculo se guarda dentro del examen, sin crear otro', JSON.stringify(d.examenes.map(e => [e.unidad_id, e.def.unidades_vinculadas])))
    ok(Object.keys(d.notasOtra[0]).length === 0, 'vincular no pone notas por sí solo: las pone corregir')
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await examen.waitFor({ timeout: 6000 })
    // Corregir una pregunta de Ana: la nota va a las dos unidades.
    await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /fallo/ }).click()
    ok(await aparece(panel.getByText(new RegExp(`también en ${inicio.otraUnidadNombre}`))), 'al corregir dice que la nota va también a la otra unidad')
    await p.waitForTimeout(500)
    d = await bd()
    ok(Object.keys(d.notasOtra[0]).sort().join(',') === esperados.join(','),
      'Ana recibe nota en la otra unidad, en los criterios del examen que la prueba evalúa allí', JSON.stringify(d.notasOtra[0]))
    ok(Object.values(d.notasOtra[0]).every(n => n.respuestas === 4), 'con las mismas respuestas guardadas')
    ok(d.notas[0][cA] != null && Object.keys(d.notasOtra[1]).length === 0, 'la de la unidad del examen sigue, y Bruno no se toca')
    await foto('prueba-06-vinculado')
    await cerrarPanel()
    // Desde la otra unidad: la columna sabe que el examen es de la primera y abre corregido.
    await elegirUnidad(p, inicio.otraPestana)
    await p.waitForTimeout(1200)
    await p.locator('[data-vista="instrumentos"]').click()
    await p.waitForTimeout(800)
    const th = p.locator('[data-instr-th][data-con-examen]').filter({ hasText: /Proba escrita/ }).first()
    ok(await aparece(th) && new RegExp(`examen de «${inicio.ud1Nombre}»`).test(await th.textContent()), 'en la otra unidad la columna dice de qué unidad es el examen', (await th.textContent().catch(() => '')).slice(0, 120))
    await p.locator('[data-vista="criterios"]').click()
    await p.waitForTimeout(800)
    await abrirCelda(0, esperados[0])
    ok(await aparece(examen.getByText(/4 de 4 anotadas/)), 'y desde allí el examen de Ana sale corregido')
    await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /en blanco/ }).click()
    await p.waitForTimeout(600)
    d = await bd()
    // cA de Ana: aciertos en 1 y 2 (2 + 3) y la común en blanco, de 7 → 7,14
    ok(d.notas[0][cA]?.valor === 7.14 && Object.values(d.notasOtra[0]).every(n => n.respuestas === 4),
      `corregir desde la otra unidad cambia también la nota en la del examen (${cA} de Ana pasa a 7,14)`, JSON.stringify(d.notas[0][cA]))
    await cerrarPanel()
    await elegirUnidad(p, inicio.pestana)
    await p.waitForTimeout(1200)
    await abrirCelda(1, cA)
  }

  console.log('\n7d. Cada unidad recibe la nota de sus preguntas')
  {
    // Las preguntas 1, 2 y 3 son de la unidad del examen; la 4, de la otra.
    await cerrarPanel()
    await abrirCelda(0, cA)
    await panel.getByRole('button', { name: '📝 Examen' }).click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    for (const n of [1, 2, 3]) await editor.getByLabel(`Unidad de la pregunta ${n}`).selectOption(String(inicio.ud1))
    await editor.getByLabel('Unidad de la pregunta 4').selectOption(String(inicio.otraUnidad))
    ok(await editor.locator('[data-unidad-sin-preguntas]').count() === 0, 'las dos unidades tienen alguna pregunta: sin aviso')
    // Está corregido para Ana: pregunta si recalcular (se acepta).
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    await aparece(editor.getByText(/Notas recalculadas/))
    d = await bd()
    ok(JSON.stringify(d.examenes[0].def.preguntas.map(q => q.unidad_id ?? null)) === JSON.stringify([inicio.ud1, inicio.ud1, inicio.ud1, inicio.otraUnidad]),
      'la unidad de cada pregunta se guarda dentro del examen', JSON.stringify(d.examenes[0].def.preguntas.map(q => q.unidad_id ?? null)))
    // Ana: aciertos en 1 y 2 y la 4 en blanco. En la unidad del examen la 4 ya
    // no cuenta (5 de 5 → 10); en la otra solo cuenta la 4, en blanco → 0.
    ok(d.notas[0][cA]?.valor === 10, `al recalcular, en la unidad del examen ${cA} sale solo de sus preguntas (10)`, JSON.stringify(d.notas[0][cA]))
    ok(Object.values(d.notasOtra[0]).length >= 1 && Object.values(d.notasOtra[0]).every(n => n.valor === 0 && n.respuestas === 4),
      'y en la otra unidad, solo de la suya (en blanco: 0), con las respuestas enteras', JSON.stringify(d.notasOtra[0]))
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await examen.waitFor({ timeout: 6000 })
    ok(await examen.locator('[data-pregunta="4"] [data-pregunta-otra-unidad]').count() === 1 && await examen.locator('[data-pregunta-otra-unidad]').count() === 1,
      'el corrector marca la pregunta que es de otra unidad')
    // Con preguntas repartidas, el corrector dice las dos notas: la de la
    // unidad y la del examen entero, que es la del papel del alumno.
    const deUnidad = await examen.locator('[data-nota-unidad]').innerText()
    const delEntero = await examen.locator('[data-nota-examen-entero]').innerText()
    ok(/cuentan 3 de las 4 preguntas/.test(deUnidad) && /Examen entero/.test(delEntero) && /de 4 preguntas anotadas/.test(delEntero),
      'el corrector dice la nota de la unidad y la del examen entero', `${deUnidad} | ${delEntero}`)
    // Suspende la unidad del examen (fallos en 1 y 2) y aprueba la otra (acierto en la 4).
    await examen.locator('[data-pregunta="1"]').getByRole('button', { name: /fallo/ }).click()
    await p.waitForTimeout(400)
    await examen.locator('[data-pregunta="2"]').getByRole('button', { name: /fallo/ }).click()
    await p.waitForTimeout(400)
    await examen.locator('[data-pregunta="4"]').getByRole('button', { name: /acierto/ }).click()
    ok(await aparece(panel.getByText(new RegExp(`también en ${inicio.otraUnidadNombre} \\(10\\)`))), 'el aviso dice la nota de la otra unidad cuando es distinta')
    await p.waitForTimeout(500)
    d = await bd()
    ok(d.notas[0][cA]?.valor != null && d.notas[0][cA].valor < 5, `Ana suspende ${cA} en la unidad del examen`, JSON.stringify(d.notas[0][cA]))
    ok(Object.values(d.notasOtra[0]).every(n => n.valor === 10), 'y aprueba en la otra con un 10: un mismo examen, dos notas', JSON.stringify(d.notasOtra[0]))
    ok(Object.keys(d.notasOtra[1]).length === 0, 'Bruno, sin corregir, no se toca')
    await foto('prueba-06b-por-unidad')
    await cerrarPanel()
    await abrirCelda(1, cA)
  }

  console.log('\n7e. Una unidad con examen propio no recibe el de otra que la vincula')
  {
    // El caso de Luis: la UD1 tiene su examen corregido, y el de la UD2
    // «también cuenta en» la UD1. Corregir el de la UD2 no puede tocar la UD1.
    // Aquí la «otra» unidad estrena examen propio y se corrige a Bruno con
    // él; después se le corrige el examen de la primera, que la vincula.
    const r = await p.evaluate(async ({ ud1, otra, criterios, otrosCriterios }) => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const vivo = (x) => !x.deleted_at
      const ins = (await db.instrumentos.toArray()).filter(vivo).find(i => i.tipo === 'prueba-escrita')
      const alumnos = (await db.alumnos.toArray()).filter(vivo).sort((a, b) => a.apellidos.localeCompare(b.apellidos))
      const bruno = alumnos[1]
      const deBruno = async (u) => (await db.calificaciones.where('instrumento_id').equals(ins.id).toArray())
        .filter(c => vivo(c) && c.alumno_id === bruno.id && c.unidad_id === u)
        .sort((a, b) => a.criterio_id.localeCompare(b.criterio_id))
      const enUd1 = await deBruno(ud1)
      const base = enUd1.find(c => Object.keys(c.niveles_rubrica || {}).length)
      if (!base) return { error: 'Bruno no tiene el examen corregido en la primera unidad' }
      const area = { asignatura: base.asignatura, curso: base.curso, etapa: base.etapa, comunidad: base.comunidad }
      const vinculado = await q.getPrueba(ins.id, ud1)
      // Examen propio de la otra unidad: una sola pregunta, sin vínculos.
      const propio = { ...vinculado.def, titulo: 'Examen propio de la otra unidad', unidades_vinculadas: [],
        preguntas: [{ ...vinculado.def.preguntas[0], unidad_id: undefined, criterio: undefined, criterios: undefined }] }
      const propioId = await q.guardarPrueba(ins.id, otra, propio)
      const defPropio = (await q.getPrueba(ins.id, otra)).def
      await q.guardarExamenDeAlumno({
        alumno_id: bruno.id, instrumento_id: ins.id, trimestre: base.trimestre, unidad_id: otra,
        def: defPropio, respuestas: { [defPropio.preguntas[0].id]: defPropio.preguntas[0].puntos ?? 1 }, destinos: otrosCriterios, area,
      })
      const foto = async () => JSON.stringify((await deBruno(otra)).map(c => [c.criterio_id, c.valor, c.niveles_rubrica]))
      const antes = await foto()
      // Ahora el examen de la primera unidad, con lo que Bruno ya tenía.
      const res = await q.guardarExamenDeAlumno({
        alumno_id: bruno.id, instrumento_id: ins.id, trimestre: base.trimestre, unidad_id: ud1,
        def: vinculado.def, respuestas: base.niveles_rubrica, destinos: criterios, area,
      })
      const despues = await foto()
      // Se retira el examen propio: el resto de la suite espera uno solo.
      await db.rubricas.update(propioId, { deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      return { antes, despues, tambien: res.tambien.map(t => t.unidad_id), vinculadas: vinculado.def.unidades_vinculadas ?? [] }
    }, { ud1: inicio.ud1, otra: inicio.otraUnidad, criterios: inicio.criterios, otrosCriterios: inicio.otrosCriterios })
    ok(!r.error, 'el caso se puede montar', r.error ?? '')
    ok(r.vinculadas?.includes(inicio.otraUnidad), 'el examen de la primera unidad sigue vinculando la otra')
    ok(r.antes !== '[]', 'Bruno tiene su examen propio corregido en la otra unidad', r.antes)
    ok(r.antes === r.despues, 'corregir el examen que la vincula no toca ni su nota ni sus respuestas', `${r.antes} → ${r.despues}`)
    ok(r.tambien?.length === 0, 'y no dice haber puesto nota allí', JSON.stringify(r.tambien))
  }

  console.log('\n7f. Cargar otro examen encima de uno corregido pregunta, y el anterior va al banco')
  {
    // Lo que le pasó a Luis: con el examen de la unidad ya corregido, cargó
    // encima el fichero de otro y al guardar el primero desapareció sin aviso.
    await p.evaluate(() => { window.__vistas = []; window.__confirmacionVista = t => { window.__vistas.push(t) } })
    const antes = await bd()
    const tituloAnterior = antes.examenes[0].titulo
    const otroMd = `# Problemas de la unidad\n\n| Pregunta | Puntos |\n|---|---|\n| Problema uno | 5 |\n| Problema dos | 5 |\n`
    const fichero = { name: 'problemas.md', mimeType: 'text/markdown', buffer: Buffer.from(otroMd) }
    await panel.getByRole('button', { name: '📝 Examen' }).click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    // Primero se dice que no: nada cambia.
    await rechazarSiguienteConfirmacion(p)
    await editor.locator('input[data-uso="examen"]').setInputFiles(fichero)
    await p.waitForTimeout(600)
    const pregunta = (await p.evaluate(() => window.__vistas)).join('\n')
    ok(/ya está guardado aquí y corregido para 2 alumnos/.test(pregunta), 'al cargar otro encima, pregunta y dice cuántos hay corregidos', pregunta.slice(0, 140))
    ok(/SEGUNDO examen/.test(pregunta) && /Crear como examen nuevo/.test(pregunta) && /pasará a ser una actividad/.test(pregunta), 'y explica cómo tener un segundo examen en la unidad, y que el instrumento estrenará actividades')
    ok(await editor.getByText(/«Problemas de la unidad» importado/).count() === 0 && await editor.getByLabel('Título del examen').inputValue() === tituloAnterior,
      'si se dice que no, el examen de pantalla sigue siendo el de antes')
    // Ahora que sí, pero las notas se dejan como están (es OTRO examen).
    await editor.locator('input[data-uso="examen"]').setInputFiles(fichero)
    ok(await aparece(editor.getByText(/«Problemas de la unidad» importado: 2 preguntas/)), 'al aceptar, se carga el nuevo')
    await rechazarSiguienteConfirmacion(p)
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    ok(await aparece(editor.getByText(/queda en tu banco de exámenes/)), 'al guardar dice que el anterior queda en el banco')
    ok(await aparece(editor.getByText(/Las notas ya puestas se quedan como estaban/)), 'y las notas no se recalculan con un examen que no es el suyo')
    const vistas = (await p.evaluate(() => window.__vistas)).join('\n')
    ok(/¿Lo que vas a guardar es ese mismo examen, con cambios\?/.test(vistas), 'pregunta si es el mismo examen o es otro antes de guardar')
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    d = await bd()
    ok(d.examenes.length === 1 && d.examenes[0].titulo === 'Problemas de la unidad' && d.examenes[0].id !== antes.examenes[0].id,
      'en la unidad queda el examen nuevo, con ficha propia', JSON.stringify(d.examenes.map(e => e.titulo)))
    ok(d.banco.includes(tituloAnterior), 'y el anterior está en el banco de exámenes', JSON.stringify(d.banco))
    ok(JSON.stringify(d.notas) === JSON.stringify(antes.notas), 'ninguna nota ha cambiado')

    // Las correcciones del examen anterior ya no son del nuevo: llevan anotado el suyo.
    const s = await p.evaluate(async ({ ud1, criterios, viejoId }) => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const vivo = (x) => !x.deleted_at
      const ins = (await db.instrumentos.toArray()).filter(vivo).find(i => i.tipo === 'prueba-escrita')
      const alumnos = (await db.alumnos.toArray()).filter(vivo).sort((a, b) => a.apellidos.localeCompare(b.apellidos))
      const ana = alumnos[0]
      const nuevo = await q.getPrueba(ins.id, ud1)
      const deAna = async () => (await db.calificaciones.where('instrumento_id').equals(ins.id).toArray())
        .filter(c => vivo(c) && c.alumno_id === ana.id && c.unidad_id === ud1 && Object.keys(c.niveles_rubrica || {}).length)
      const antes = await deAna()
      const corregidosAntes = await q.contarCorregidosDeExamen(ins.id, ud1, nuevo.def)
      const respuestasAntes = await q.getRespuestasDeExamen(ana.id, ins.id, antes[0].trimestre, ud1, criterios, nuevo.id)
      // Ahora se corrige a Ana con el examen nuevo.
      const area = { asignatura: antes[0].asignatura, curso: antes[0].curso, etapa: antes[0].etapa, comunidad: antes[0].comunidad }
      await q.guardarExamenDeAlumno({
        alumno_id: ana.id, instrumento_id: ins.id, trimestre: antes[0].trimestre, unidad_id: ud1,
        def: nuevo.def, respuestas: Object.fromEntries(nuevo.def.preguntas.map(x => [x.id, x.max])), destinos: criterios, area,
      })
      const despues = await deAna()
      return {
        selladas: antes.every(c => c.prueba_id === viejoId), corregidosAntes, respuestasAntes: Object.keys(respuestasAntes).length,
        corregidosDespues: await q.contarCorregidosDeExamen(ins.id, ud1, nuevo.def),
        despues: despues.map(c => ({ prueba_id: c.prueba_id, valor: c.valor, anterior: c.valor_anterior ?? null, motivo: c.anterior_motivo ?? null })),
        nuevoId: nuevo.id, notaAntes: antes.map(c => c.valor),
      }
    }, { ud1: inicio.ud1, criterios: inicio.criterios, viejoId: antes.examenes[0].id })
    ok(s.selladas, 'lo corregido con el examen anterior queda anotado como suyo')
    ok(s.corregidosAntes === 0 && s.respuestasAntes === 0, 'el examen nuevo empieza sin nadie corregido y con las preguntas en blanco', JSON.stringify([s.corregidosAntes, s.respuestasAntes]))
    ok(s.corregidosDespues === 1 && s.despues.length > 0 && s.despues.every(c => c.prueba_id === s.nuevoId && c.valor === 10), 'al corregir a Ana con él, su corrección lleva el examen nuevo', JSON.stringify(s.despues))
    ok(s.despues.some(c => c.anterior != null && /examen que había antes/.test(c.motivo ?? '')) || s.notaAntes.every(v => v === 10),
      'y la nota que tenía del examen anterior queda como fantasma', JSON.stringify(s.despues))
  }

  console.log('\n7g. Guardar un examen no revive el que se retiró de ese sitio')
  {
    const r = await p.evaluate(async ({ otra }) => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const ins = (await db.instrumentos.toArray()).filter(x => !x.deleted_at).find(i => i.tipo === 'prueba-escrita')
      const def = (titulo) => ({ titulo, tipo: 'puntos', reparto: 'unica', preguntas: [{ id: 'p1', enunciado: 'Una', max: 10, criterio_id: null }] })
      // X ocupa la otra unidad; Y nace como general y se mueve encima: X se retira.
      const idX = await q.guardarPrueba(ins.id, otra, def('Examen X'))
      const idY = await q.guardarPrueba(ins.id, null, def('Examen Y'))
      await q.guardarPrueba(ins.id, otra, def('Examen Y'), { mover: idY })
      // Un guardado normal del que quedó: antes revivía X y dejaba dos vivos.
      const guardado = await q.guardarPrueba(ins.id, otra, def('Examen Y retocado'))
      const vivos = (await db.rubricas.where('instrumento_id').equals(ins.id).toArray())
        .filter(x => !x.deleted_at && x.tipo === 'prueba' && x.unidad_id === otra)
      const enBanco = (await db.rubricas.where('instrumento_id').equals(0).toArray()).filter(x => !x.deleted_at).map(x => x.titulo)
      // Se retira: el resto de la suite espera un solo examen.
      for (const v of vivos) await db.rubricas.update(v.id, { deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      // Sin ninguno vivo en la plaza, uno nuevo estrena ficha: no revive una retirada.
      const estrenado = await q.guardarPrueba(ins.id, otra, def('Examen Z'))
      await q.eliminarPrueba(estrenado)
      return { idX, idY, guardado, vivos: vivos.map(v => [v.id, v.titulo]), enBanco, reusa: [idX, idY].includes(estrenado) }
    }, { otra: inicio.otraUnidad })
    ok(r.reusa === false, 'y con la plaza vacía, un examen nuevo estrena ficha en vez de revivir una retirada')
    ok(r.vivos.length === 1 && r.vivos[0][0] === r.idY && r.guardado === r.idY, 'queda un solo examen vivo, el que estaba', JSON.stringify(r.vivos))
    ok(r.enBanco.includes('Examen X'), 'y el que se retiró al mover otro encima está en el banco', JSON.stringify(r.enBanco))
  }

  console.log('\n8. Quitar el examen conserva las notas')
  // La nota de Bruno antes de quitar el examen (el paso 7d la recalculó con
  // las preguntas de su unidad): es la que tiene que seguir.
  const notaDeBruno = (await bd()).notas[1][cA]?.valor
  await panel.getByRole('button', { name: '📝 Examen' }).click()
  await editor.waitFor({ timeout: 8000 })
  await editor.getByRole('button', { name: 'Eliminar examen' }).click()
  await aparece(editor.getByText(/Examen eliminado/))
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  ok(await aparece(panel.locator('button.cal-8')), 'el panel vuelve a la nota a mano')
  d = await bd()
  ok(d.examenes.length === 0 && notaDeBruno != null && d.notas[1][cA]?.valor === notaDeBruno, 'sin examen, y la nota sigue ahí', `${notaDeBruno} → ${d.notas[1][cA]?.valor}`)

  console.log('\n8b. Otro examen en un instrumento sin actividades: lo que tenía pasa a ser una actividad')
  {
    await cerrarPanel().catch(() => {})
    const antes = await p.evaluate(async ({ ud }) => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const vivos = l => l.filter(x => !x.deleted_at)
      const familia = vivos(await db.instrumentos.toArray()).find(i => i.tipo === 'prueba-escrita' && i.familia_id == null)
      await q.guardarPrueba(familia.id, ud, { titulo: 'Examen de siempre', tipo: 'puntos', reparto: 'unica', preguntas: [{ id: 'p1', enunciado: 'Una', max: 10, criterio_id: null }] })
      const notas = vivos(await db.calificaciones.where('instrumento_id').equals(familia.id).toArray()).filter(c => c.valor != null).length
      return { familia: familia.id, nombre: familia.nombre, notas, primera: await q.estrenaPrimeraActividad(familia.id) }
    }, { ud: inicio.ud1 })
    ok(antes.primera && antes.notas > 0, 'el instrumento no tiene actividades y guarda notas a su nombre', JSON.stringify(antes))
    await p.goto(BASE + '/escanear', { waitUntil: 'networkidle' })
    const fila = p.locator('[data-examen="Examen de siempre"]').first()
    await fila.waitFor({ timeout: 8000 })
    await fila.locator('[data-examen-editar]').click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    ok(await aparece(editor.locator('[data-otro-examen]')), 'también aquí se ofrece «Otro examen en esta unidad»')
    await editor.locator('[data-otro-examen]').click()
    ok(await aparece(editor.locator('[data-examen-nuevo-primera]')), 'y el aviso dice que lo que el instrumento tenía pasará a ser una actividad')
    await editor.locator('input[data-uso="examen"]').setInputFiles({ name: 'segundo.md', mimeType: 'text/markdown', buffer: Buffer.from('# Segundo examen\n\n| Pregunta | Puntos |\n|---|---|\n| Uno | 5 |\n| Dos | 5 |\n') })
    await p.waitForTimeout(600)
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    ok(await aparece(editor.getByText(/es ahora la actividad/)), 'al guardar lo dice')
    const r = await p.evaluate(async ({ antes }) => {
      const { db } = await import('/src/db/localDb.ts')
      const vivos = l => l.filter(x => !x.deleted_at)
      const ins = vivos(await db.instrumentos.toArray())
      const hijos = ins.filter(i => i.familia_id === antes.familia)
      const convertida = hijos.find(h => h.nombre === antes.nombre)
      const nueva = hijos.find(h => h.nombre === 'Segundo examen')
      const cals = vivos(await db.calificaciones.toArray()).filter(c => c.valor != null)
      const rub = vivos(await db.rubricas.toArray()).filter(x => x.tipo === 'prueba')
      return {
        hijos: hijos.map(h => h.nombre),
        enFamilia: cals.filter(c => c.instrumento_id === antes.familia).length,
        enConvertida: convertida ? cals.filter(c => c.instrumento_id === convertida.id).length : -1,
        examenes: rub.map(x => [x.titulo, x.instrumento_id === convertida?.id ? 'convertida' : x.instrumento_id === nueva?.id ? 'nueva' : 'otro']),
      }
    }, { antes })
    ok(r.hijos.length === 2, 'el instrumento tiene ahora dos actividades', r.hijos.join(' · '))
    ok(r.enFamilia === 0 && r.enConvertida === antes.notas, 'las notas que tenía a su nombre están en la primera, todas', `${r.enFamilia} · ${r.enConvertida} de ${antes.notas}`)
    ok(JSON.stringify(r.examenes.filter(e => e[1] !== 'otro').sort()) === JSON.stringify([['Examen de siempre', 'convertida'], ['Segundo examen', 'nueva']]), 'cada examen en su actividad (los del banco, aparte)', JSON.stringify(r.examenes))
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await editor.waitFor({ state: 'detached', timeout: 5000 })
  }

  console.log('\n9. Un segundo examen en la unidad estrena actividad: no sustituye ni mueve al que hay')
  {
    // Lo que le pasó a Luis (dic 2026): quería un examen más en la UD2 y el
    // editor solo dejaba sustituir el que había, o lo movía al tocar el destino.
    await cerrarPanel().catch(() => {})
    const sem = await p.evaluate(async ({ ud }) => {
      const q = await import('/src/db/queries.ts')
      const { db } = await import('/src/db/localDb.ts')
      const familia = (await db.instrumentos.toArray()).filter(x => !x.deleted_at).find(i => i.tipo === 'prueba-escrita' && i.familia_id == null)
      const criterios = await q.criteriosQueEvalua(familia.id, ud)
      const hijo = await q.crearInstrumentoHijo(familia.id, { nombre: 'Examen A', tipo: 'prueba-escrita' })
      for (const c of criterios) await q.asignarCriterioAColumna(hijo, ud, c)
      const examen = await q.guardarPrueba(hijo, ud, { titulo: 'Examen A', tipo: 'puntos', reparto: 'unica', preguntas: [{ id: 'p1', enunciado: 'Una', max: 10, criterio_id: null }] })
      return { familia: familia.id, hijo, examen, criterios }
    }, { ud: inicio.ud1 })
    await p.goto(BASE + '/escanear', { waitUntil: 'networkidle' })
    const fila = p.locator('[data-examen="Examen A"]').first()
    await fila.waitFor({ timeout: 8000 })
    await fila.locator('[data-examen-editar]').click()
    await editor.waitFor({ timeout: 8000 })
    await aparece(editor.getByLabel('Título del examen'))
    ok(await aparece(editor.locator('[data-otro-examen]')), 'el editor ofrece «Otro examen en esta unidad»')
    await p.evaluate(() => { window.__vistas = []; window.__confirmacionVista = t => { window.__vistas.push(t) } })
    const otroMd = `# Problemas de la unidad\n\n| Pregunta | Puntos |\n|---|---|\n| Problema uno | 5 |\n| Problema dos | 5 |\n`
    await elegirOtraEnSiguienteConfirmacion(p)
    await editor.locator('input[data-uso="examen"]').setInputFiles({ name: 'problemas.md', mimeType: 'text/markdown', buffer: Buffer.from(otroMd) })
    ok(await aparece(editor.locator('[data-examen-nuevo-aviso]')), 'al cargar encima se puede elegir «Crear como examen nuevo», y el editor lo dice')
    const vistas = (await p.evaluate(() => window.__vistas)).join('\n')
    ok(/Crear como examen nuevo/.test(vistas) && /se queda como está/.test(vistas), 'la pregunta explica la tercera salida', vistas.slice(0, 160))
    ok(await editor.locator('[data-mover-examen]').count() === 0, 'y un examen nuevo no ofrece moverse')
    await editor.getByRole('button', { name: /Guardar examen/ }).click()
    ok(await aparece(editor.getByText(/guardado como actividad nueva/)), 'al guardar dice que estrena actividad')
    const r = await p.evaluate(async ({ sem, ud }) => {
      const { db } = await import('/src/db/localDb.ts')
      const vivos = l => l.filter(x => !x.deleted_at)
      const ins = vivos(await db.instrumentos.toArray())
      const nueva = ins.find(i => i.nombre === 'Problemas de la unidad')
      const rub = vivos(await db.rubricas.toArray()).filter(x => x.tipo === 'prueba')
      const cis = vivos(await db.criterio_instrumentos.toArray())
      const de = id => cis.filter(c => c.instrumento_id === id && c.unidad_id === ud).map(c => c.criterio_id).sort()
      return {
        nueva: nueva ? { familia: nueva.familia_id, criterios: de(nueva.id) } : null,
        delViejo: rub.filter(x => x.instrumento_id === sem.hijo).map(x => [x.id, x.titulo, x.unidad_id]),
        delNuevo: nueva ? rub.filter(x => x.instrumento_id === nueva.id).map(x => [x.titulo, x.unidad_id]) : [],
      }
    }, { sem, ud: inicio.ud1 })
    ok(r.nueva?.familia === sem.familia, 'la actividad nueva cuelga del mismo instrumento', JSON.stringify(r.nueva))
    ok(JSON.stringify(r.nueva?.criterios) === JSON.stringify([...sem.criterios].sort()), 'con los mismos criterios en la unidad')
    ok(JSON.stringify(r.delNuevo) === JSON.stringify([['Problemas de la unidad', inicio.ud1]]), 'y su examen, en esa unidad', JSON.stringify(r.delNuevo))
    ok(JSON.stringify(r.delViejo) === JSON.stringify([[sem.examen, 'Examen A', inicio.ud1]]), 'el examen que había sigue en su actividad, sin tocar', JSON.stringify(r.delViejo))
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await editor.waitFor({ state: 'detached', timeout: 5000 })

    // «Nuevo examen» sobre una actividad que ya tiene el suyo: empieza en blanco, para otra actividad.
    await p.locator('[data-examen-nuevo]').click()
    const dialogoNuevo = p.locator('[data-examen-nuevo-dialogo]')
    await dialogoNuevo.waitFor({ timeout: 5000 })
    await p.waitForTimeout(800)
    await dialogoNuevo.locator('select').nth(2).selectOption(String(inicio.ud1))
    await dialogoNuevo.locator('select').nth(3).selectOption({ label: 'Examen A' })
    await dialogoNuevo.locator('[data-examen-nuevo-abrir]').click()
    await editor.waitFor({ timeout: 8000 })
    ok(await aparece(editor.locator('[data-examen-nuevo-aviso]')) && await editor.getByLabel('Título del examen').inputValue() === '', '«Nuevo examen» no abre el que hay para pisarlo: empieza uno nuevo')
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await editor.waitFor({ state: 'detached', timeout: 5000 })

    // El examen general de una actividad no se abre como propio de la unidad.
    await p.evaluate(async ({ sem }) => {
      const q = await import('/src/db/queries.ts')
      await q.eliminarPrueba(sem.examen)
      await q.guardarPrueba(sem.hijo, null, { titulo: 'General de A', tipo: 'puntos', reparto: 'unica', preguntas: [{ id: 'p1', enunciado: 'Una', max: 10, criterio_id: null }] })
    }, { sem })
    await p.goto(BASE + `/evaluacion`, { waitUntil: 'networkidle' })
    await elegirUnidad(p, inicio.pestana)
    await p.waitForTimeout(1000)
    await p.locator('[data-vista="instrumentos"]').click().catch(() => {})
    const toggle = p.locator('[data-cabeceras-toggle]')
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
    await p.locator('th', { hasText: 'Examen A' }).locator('[data-editar-examen]').first().click()
    await editor.waitFor({ timeout: 8000 })
    ok(await aparece(editor.locator('[data-examen-general]')), 'desde una unidad, el general se avisa en vez de abrirse como propio')
    ok(await editor.getByLabel('Título del examen').inputValue() !== 'General de A', 'el editor no lo trae cargado')
    await editor.locator('[data-abrir-general]').click()
    ok(await aparece(editor.locator('[data-editando-general]')) && await editor.getByLabel('Título del examen').inputValue() === 'General de A', 'y se abre si se pide, diciendo que vale para todas las unidades')
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  }

  ok(erroresConsola.length === 0, 'sin errores de página', erroresConsola.join(' | '))
} catch (e) {
  await foto('prueba-error').catch(() => {})
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
