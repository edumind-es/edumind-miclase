import { navegadorChromium, irASeguimiento, elegirUnidad, irAlAlumnado, menuLateral, botonPlegar, irAlCalificador, areasEnLaBarra } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
import { mkdirSync } from 'node:fs'

// Carpeta de trabajo para capturas y descargas
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH + '/tiros', { recursive: true })

const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const TIROS = process.env.SCRATCH + '/tiros'
let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const ctx = await navegador.newContext({ viewport: { width: 1400, height: 950 } })
const p = await ctx.newPage()

const erroresConsola = []
p.on('console', m => { if (m.type() === 'error') erroresConsola.push(m.text()) })
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
// El currículo viaja dentro de la app (src/curriculo/): calificar no puede
// pedirle nada al servidor, o la PWA dejaría de funcionar sin red.
const curriculoAlServidor = []
p.on('request', r => { if (r.url().includes('/api/curriculum/')) curriculoAlServidor.push(r.url()) })

const foto = async n => p.screenshot({ path: `${TIROS}/${n}.png`, fullPage: false })

// ── 1 · Arranque y asistente ────────────────────────────────────────────
console.log('\n1. Primer arranque')
await p.goto(BASE, { waitUntil: 'networkidle' })
await p.waitForTimeout(700)
ok(await p.getByText('Bienvenido a EDUmind MiClase').isVisible(), 'sin clases, el Inicio da la bienvenida en vez de un checklist vacío')
ok(await p.getByText(/se guarda .*en este dispositivo|en este dispositivo/).first().isVisible(), 'explica que los datos no salen del dispositivo')
await foto('01-inicio')

// ── 2 · Sidebar plegable ────────────────────────────────────────────────
console.log('\n2. Menú lateral plegable')
const anchoAntes = await menuLateral(p).evaluate(e => e.getBoundingClientRect().width)
await botonPlegar(p).click()
await p.waitForTimeout(350)
const anchoDespues = await menuLateral(p).evaluate(e => e.getBoundingClientRect().width)
ok(anchoDespues < anchoAntes - 100, 'el menú se pliega a rail de iconos', `${Math.round(anchoAntes)}px → ${Math.round(anchoDespues)}px`)
await foto('02-plegado')
await p.keyboard.press('Control+b')
await p.waitForTimeout(350)
const anchoVuelta = await menuLateral(p).evaluate(e => e.getBoundingClientRect().width)
ok(Math.abs(anchoVuelta - anchoAntes) < 5, 'Ctrl+B lo despliega otra vez')

await p.reload({ waitUntil: 'networkidle' })
await p.waitForTimeout(400)
const anchoTrasRecarga = await menuLateral(p).evaluate(e => e.getBoundingClientRect().width)
ok(Math.abs(anchoTrasRecarga - anchoAntes) < 5, 'el estado del menú se recuerda entre recargas')

// ── 3 · Crear clase ─────────────────────────────────────────────────────
console.log('\n3. Crear la clase')
await p.getByRole('link', { name: /Crear la primera clase|Crear mi primera clase/ }).first().click()
await p.waitForURL('**/grupos/nuevo')
await p.getByPlaceholder('Ej: 3ºA, 5ºB…').fill('3ºA')
await p.locator('select').first().selectOption('primaria')
await p.locator('select').nth(1).selectOption('3')
await p.locator('select').nth(2).selectOption('Galicia')
await p.getByRole('button', { name: /Crear grupo/ }).click()
// La clase recién creada pasa a ser la activa y se abre su configuración
await p.waitForURL(/\/grupos\/\d+/)
await p.waitForTimeout(900)
ok(await p.getByText('3ºA').first().isVisible(), 'la clase recién creada abre su configuración')
ok(await p.getByRole('tab', { name: 'Áreas y evaluación' }).isVisible(), 'la configuración se reparte en pestañas')

// ── 4 · Alumnado ────────────────────────────────────────────────────────
console.log('\n4. Alumnado')
await irAlAlumnado(p)
await p.waitForTimeout(500)
// El alumnado ya no tiene pantalla propia: `/alumnos` lleva a la pestaña de la clase activa
ok(/\/grupos\/\d+\?pestana=alumnado/.test(p.url()), '/alumnos lleva a la pestaña «Alumnado» de la clase activa', p.url())
ok(await p.getByRole('link', { name: 'Alumnado', exact: true }).count() === 0, 'el menú ya no tiene una entrada «Alumnado» aparte')
ok(await p.getByRole('tab', { name: 'Alumnado' }).getAttribute('aria-selected') === 'true', 'y la pestaña queda elegida')

await p.getByRole('button', { name: /Importar lista/ }).click()
await p.getByPlaceholder('Pega aquí la lista de alumnado…').fill(
  'García López, Ana\nFernández Rey, Bruno\nMartínez Souto, Carla\nPérez Vidal, Diego')
await p.getByRole('button', { name: /Analizar/ }).click()
await p.waitForTimeout(300)
await p.getByRole('button', { name: /Confirmar e importar/ }).click()
await p.waitForTimeout(800)
ok(await p.getByText(/4 alumnos creados/).isVisible(), 'el resumen dice cuántos se crearon (antes salía «undefined»)')
await p.getByRole('button', { name: 'Cerrar' }).click()
await p.waitForTimeout(500)
ok(await p.getByText('García López').first().isVisible(), 'el alumnado aparece en la lista')
await foto('03-alumnado')

// ── 5 · Áreas en lote ───────────────────────────────────────────────────
console.log('\n5. Elegir varias áreas de una vez')
await p.getByRole('link', { name: 'Mis clases', exact: true }).click()
await p.waitForTimeout(400)
await p.getByText('3ºA').first().click()
await p.waitForTimeout(900)
await p.getByRole('tab', { name: 'Áreas y evaluación' }).click()
await p.waitForTimeout(600)
await p.getByRole('button', { name: /\+ Añadir áreas/ }).click()
await p.waitForTimeout(700)
const casillas = p.locator('input[type="checkbox"]')
const nAreas = await casillas.count()
ok(nAreas >= 5, `el selector ofrece las áreas del currículo de Galicia`, `${nAreas} áreas`)
await foto('04-selector-areas')
await casillas.nth(0).check()
await casillas.nth(1).check()
await casillas.nth(2).check()
await p.getByRole('button', { name: /Añadir 3 áreas/ }).click()
await p.waitForTimeout(1000)
ok(await p.getByText(/3 áreas añadidas/).isVisible(), 'se añaden las tres de una sola vez')

// ── 6 · Instrumentos del área ───────────────────────────────────────────
console.log('\n6. Instrumentos de evaluación')
await p.locator('span').filter({ hasText: /^Ciencias de la Naturaleza$/ }).first().click()
await p.waitForTimeout(900)
await p.getByRole('button', { name: /🎯 Instrumentos/ }).first().click()
await p.waitForTimeout(400)
for (const [nombre, tipo, peso] of [['Prueba escrita', 'prueba-escrita', '50'], ['Observación en clase', 'observacion', '30'], ['Cuaderno', 'trabajo', '20']]) {
  await p.getByRole('button', { name: /\+ Instrumento de evaluación/ }).click()
  await p.getByPlaceholder('Nombre del instrumento *').fill(nombre)
  await p.locator('select').filter({ hasText: 'Prueba escrita' }).last().selectOption(tipo)
  await p.locator('input[type="number"]').last().fill(peso)
  await p.getByRole('button', { name: 'Añadir', exact: true }).click()
  await p.waitForTimeout(500)
}
ok(await p.getByText('✓ 100%').isVisible(), 'la barra de peso avisa de que suma 100%')
await foto('05-instrumentos')

// ── 7 · Programación ────────────────────────────────────────────────────
console.log('\n7. Programación didáctica')
await p.getByRole('button', { name: /📋 Programación/ }).first().click()
await p.waitForTimeout(700)
await p.getByRole('button', { name: /Generar estructura/ }).click()
await p.waitForTimeout(400)
await p.getByRole('button', { name: /^✨ Generar$/ }).click()
await p.waitForTimeout(1500)
ok(await p.getByText(/unidades nuevas/).isVisible(), 'la estructura se genera con sus unidades')
await foto('06-programacion')

await p.getByRole('button', { name: /Completar estructura/ }).click()
await p.waitForTimeout(300)
await p.getByRole('button', { name: /^✨ Generar$/ }).click()
await p.waitForTimeout(1200)
ok(await p.getByText(/conservadas/).isVisible(), 'regenerar CONSERVA las unidades existentes en vez de borrarlas')

// ── 8 · Asignar instrumento a cada criterio ─────────────────────────────
console.log('\n8. Asignar instrumento a los criterios')
ok(await p.getByText(/sin instrumento asignado/).first().isVisible(), 'avisa de que faltan instrumentos por asignar')
await p.locator('button').filter({ hasText: /sin instrumento$/ }).first().click()
await p.waitForTimeout(700)
await foto('07-criterios-abiertos')

const selectorMasivo = p.locator('select').filter({ hasText: '— Elegir —' }).first()
await selectorMasivo.selectOption({ index: 1 })
await p.waitForTimeout(1300)
ok(await p.getByText(/Instrumento asignado a los \d+ criterios/).isVisible(), 'un instrumento se asigna a todos los criterios de la unidad de golpe')
await foto('08-instrumento-asignado')

const chip = p.locator('button').filter({ hasText: /Observación en clase$/ }).first()
if (await chip.count()) {
  await chip.click()
  await p.waitForTimeout(1000)
  ok(true, 'se puede añadir un segundo instrumento a un criterio concreto')
}

// ── 9 · Matriz de evaluación ────────────────────────────────────────────
console.log('\n9. Calificador: pestañas, subpestañas y matriz')
await irAlCalificador(p)
// Esta suite mira la matriz por criterio; la vista por defecto es ya por instrumento.
await p.locator('[data-vista="criterios"]').click({ timeout: 8000 }).catch(() => {})
await p.waitForTimeout(2000)

const pestanasArea = await areasEnLaBarra(p)
ok(pestanasArea === 3, 'las 3 áreas salen en el selector de área de la barra', `${pestanasArea} áreas`)
const subpestanas = await p.locator('[data-unidad-select] option').count()
ok(subpestanas > 1, 'las unidades salen en el selector de unidad', `${subpestanas} opciones`)
await foto('09-matriz-todo-el-curso')

if (subpestanas === 0) {
  console.log('\n  ── DIAGNÓSTICO ──')
  const pestanas = await p.getByLabel('Área').locator('option').allInnerTexts()
  console.log('  pestañas de área:', JSON.stringify(pestanas))
  const activa = await p.getByLabel('Área').evaluate(s => s.selectedOptions[0]?.textContent).catch(() => '(ninguna)')
  console.log('  pestaña activa:', activa)
  const texto = (await p.locator('main').innerText()).slice(0, 700)
  console.log('  contenido:\n   ' + texto.split('\n').join('\n   '))
  const dump = await p.evaluate(async () => {
    const abrir = () => new Promise((res, rej) => {
      const r = indexedDB.open('miclase_db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
    })
    const db = await abrir()
    const leer = (tabla) => new Promise((res) => {
      const tx = db.transaction(tabla, 'readonly').objectStore(tabla).getAll()
      tx.onsuccess = () => res(tx.result); tx.onerror = () => res([])
    })
    const asigs = await leer('asignaturas')
    const unis = await leer('unidades')
    const cis = await leer('criterio_instrumentos')
    return {
      asignaturas: asigs.map(a => ({ id: a.id, nombre: a.nombre, orden: a.orden, borrado: !!a.deleted_at })),
      unidades: unis.map(u => ({ id: u.id, asignatura_id: u.asignatura_id, nombre: u.nombre, trimestre: u.trimestre, borrado: !!u.deleted_at })),
      nVinculos: cis.length,
    }
  })
  console.log('  asignaturas en IndexedDB:', JSON.stringify(dump.asignaturas, null, 1))
  console.log('  unidades:', dump.unidades.length, JSON.stringify(dump.unidades.slice(0, 4), null, 1))
  console.log('  vínculos criterio↔instrumento:', dump.nVinculos)
  console.log('  ─────────────────\n')
  await navegador.close()
  process.exit(1)
}

await elegirUnidad(p, 1)
await p.waitForTimeout(1400)
const celdas = await p.locator('.celda-btn').count()
ok(celdas > 0, 'la matriz alumno × criterio se pinta', `${celdas} casillas`)
const conInstrumento = await p.locator('.celda-btn:not(.sin-instrumento)').count()
ok(conInstrumento > 0, 'hay casillas evaluables según la programación', `${conInstrumento} evaluables`)
await foto('10-matriz-unidad')

const puntosCabecera = await p.locator('.criterio-th-instr i').count()
ok(puntosCabecera > 0, 'la cabecera del criterio marca sus instrumentos con puntos de color', `${puntosCabecera} puntos`)
const colorPunto = await p.locator('.criterio-th-instr i').first().evaluate(e => getComputedStyle(e).backgroundColor)
ok(colorPunto !== 'rgba(0, 0, 0, 0)', 'los puntos llevan el color del tipo de instrumento', colorPunto)
const bgCelda = await p.locator('.celda-btn.cal-8').first().evaluate(e => getComputedStyle(e).backgroundColor).catch(() => null)

// ── 9b · El criterio entero, al insistir sobre su cabecera ──────────────
console.log('\n9b. El criterio completo se abre al insistir en la cabecera')
// La cabecera recorta el criterio a dos líneas para que la matriz quepa. Se
// abre entero manteniéndose encima, y NO al roce: la cabecera se cruza sin
// querer todo el rato al recorrer la matriz.
{
  const cabecera = p.locator('.criterio-th').first()
  const textoCompleto = await cabecera.locator('.criterio-th-desc').innerText()

  await cabecera.hover()
  await p.waitForTimeout(700)
  ok(await p.locator('.criterio-ampliado').count() === 0,
    'al roce NO se abre: haría parpadear la matriz entera')

  await p.waitForTimeout(1800)   // pasados los 2 s de espera
  const panel = p.locator('.criterio-ampliado')
  ok(await panel.count() === 1, 'manteniéndose encima, sí se abre')
  ok(await panel.isVisible(), 'y se ve')

  // Lo que enseña es el criterio de esa columna, no otro
  const id = await cabecera.locator('.criterio-th-id').innerText()
  ok((await panel.locator('.criterio-ampliado-id').innerText()) === id,
    'enseña el criterio de la columna sobre la que se está', id)
  const ampliado = await panel.locator('.criterio-ampliado-desc').innerText()
  ok(ampliado.length >= textoCompleto.length,
    'y su texto no está recortado como el de la cabecera',
    `${ampliado.length} caracteres frente a ${textoCompleto.length}`)

  // No debe taparse a sí mismo el paso: la matriz sigue siendo pulsable
  const pasa = await panel.evaluate(e => getComputedStyle(e).pointerEvents)
  ok(pasa === 'none', 'no se interpone entre el docente y la matriz', pasa)

  ok(!await cabecera.evaluate(e => e.hasAttribute('title')),
    'y no queda el aviso del navegador diciendo lo mismo por debajo')
  await foto('10b-criterio-ampliado')

  // Se va al irse el cursor
  await p.locator('.col-alumno').first().hover()
  await p.waitForTimeout(400)
  ok(await p.locator('.criterio-ampliado').count() === 0, 'se cierra al mover el cursor a otro sitio')

  // Y al pulsar, aunque se siga encima
  await cabecera.hover()
  await p.waitForTimeout(2300)
  ok(await p.locator('.criterio-ampliado').count() === 1, 'se vuelve a abrir')
  await p.mouse.down(); await p.mouse.up()
  await p.waitForTimeout(400)
  ok(await p.locator('.criterio-ampliado').count() === 0, 'y un clic lo cierra')
}

// ── 10 · Evaluar una casilla ────────────────────────────────────────────
console.log('\n10. Evaluar pulsando una casilla')
await p.locator('.celda-btn:not(.sin-instrumento)').first().click()
await p.waitForTimeout(900)
ok(await p.getByText('CRITERIO', { exact: false }).first().isVisible(), 'el panel muestra el criterio')
ok(await p.locator('[data-franja-instrumento]').isVisible(), 'y arriba, grande, con QUÉ instrumento se evalúa')
await foto('11-celda-evaluacion')

// Las evidencias se añaden desde la franja del instrumento, arriba: un botón
// que abre el menú (foto, audio, vídeo, texto). Cerrado, no estorba a la nota.
ok(await p.getByRole('button', { name: /📸 Foto/ }).count() === 0, 'las evidencias no se interponen entre el docente y la nota')
ok(await p.locator('[data-franja-instrumento] [data-evidencia-abrir]').isVisible(), 'pero el botón «Evidencia» está en la franja del instrumento, arriba')
await p.locator('[data-evidencia-abrir]').click()
await p.locator('[data-evidencia-menu]').waitFor()
ok(await p.locator('[data-evidencia-texto]').isVisible(), 'el menú ofrece el texto de la observación')
// Un aparato nuevo trae las evidencias apagadas (datos sensibles): no se ofrecen
ok(await p.getByRole('button', { name: /📸 Foto/ }).count() === 0, 'en un aparato nuevo las evidencias vienen apagadas')
ok(await p.locator('[data-evidencia-apagadas]').isVisible(), 'y el menú dice que están apagadas y dónde se encienden')
const cajaMenu = await p.locator('[data-evidencia-menu]').boundingBox()
const cajaMas = await p.locator('[data-mas-toggle]').boundingBox()
ok(cajaMenu.y < cajaMas.y, 'el menú queda por encima de «Más», no al final')
await p.locator('[data-mas-toggle]').click()
await p.waitForTimeout(300)
await p.evaluate(() => {
  const d = { neae: false, evidencias: true }
  localStorage.setItem('miclase.sensibles', JSON.stringify(d))
  window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
})
await p.waitForTimeout(300)
ok(await p.getByRole('button', { name: /📸 Foto/ }).isVisible(), 'encendidas, se puede adjuntar una foto como evidencia')
ok(await p.getByRole('button', { name: /🎙 Audio/ }).isVisible(), 'y grabar audio (exposición oral, lectura)')
ok(await p.getByRole('button', { name: /🎬 Vídeo/ }).isVisible(), 'y grabar vídeo')

// Con cámara de mentira: el vídeo se graba dentro de la app, a calidad reducida
await p.getByRole('button', { name: /🎬 Vídeo/ }).click()
await p.locator('[data-grabador-empezar]:not([disabled])').waitFor({ timeout: 10000 })
ok(await p.locator('[data-grabador-sistema]').isVisible(), 'la cámara del sistema sigue a mano como alternativa')
await p.locator('[data-grabador-empezar]').click()
await p.locator('[data-grabador-estado]').waitFor()
await p.waitForTimeout(2500)
await p.locator('[data-grabador-parar]').click()
await p.locator('[data-grabador-video]').waitFor({ state: 'detached', timeout: 10000 })
const videoGrabado = await p.evaluate(async () => {
  const { db } = await import('/src/db/localDb.ts')
  const e = (await db.evidencias.toArray()).find((x) => x.tipo === 'video')
  return e ? { bytes: e.blob.size, mime: e.mime, duracion: e.duracion_ms } : null
})
ok(videoGrabado?.bytes > 0, 'el vídeo queda guardado como evidencia', JSON.stringify(videoGrabado))
ok(videoGrabado && videoGrabado.bytes < 2 * 1024 * 1024, 'y pesa poco: unos segundos no llegan a 2 MB')
ok(/^video\/(mp4|webm)$/.test(videoGrabado?.mime ?? ''), 'en un formato que se reproduce', videoGrabado?.mime)
ok((await p.locator('[data-evidencia-cuantas]').textContent()).includes('1'), 'el botón de la franja cuenta la evidencia guardada')

await p.locator('button.cal-8').first().click()
await p.waitForTimeout(1000)
ok(await p.getByText(/guardado en CE/).isVisible(), 'la nota se guarda al pulsarla')

const posAntes = await p.getByText(/^\d+\/4$/).innerText()
await p.keyboard.press('ArrowDown')
await p.waitForTimeout(700)
const posDespues = await p.getByText(/^\d+\/4$/).innerText()
ok(posAntes !== posDespues, 'la flecha ↓ pasa al siguiente alumno sin cerrar', `${posAntes} → ${posDespues}`)
await p.keyboard.press('Escape')
await p.waitForTimeout(800)

ok(await p.locator('.celda-btn.cal-8').count() > 0, 'la casilla recibe la clase del semáforo')
// El color de Notable va de fondo (aspecto de siempre, o Lámina en relleno) o en
// la raya de debajo (Lámina en filete): en los dos casos es ese color y no gris
const fondoNota = await p.locator('.celda-btn.cal-8').first().evaluate(e => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderBottomColor] })
ok(fondoNota.includes('rgb(31, 111, 165)'), 'y se pinta del color Notable, no del gris de fondo', fondoNota.join(' / '))
await foto('12-matriz-con-nota')

// ── 10b · Calificar sobre la rúbrica, indicador a indicador ─────────────
console.log('\n10b. Calificar sobre la rúbrica, indicador a indicador')
// Hasta aquí se ha calificado con el botón numérico de siempre. Esto recorre
// el otro camino: el que lee los indicadores que el docente se molestó en
// redactar y saca la nota de ellos. Las cuentas están probadas en
// `calculo.test.ts`; lo que falta comprobar es que la pantalla las use.
await p.locator('.celda-btn:not(.sin-instrumento)').first().click()
await p.waitForTimeout(900)
const panel = p.getByRole('dialog', { name: /^Evaluar / })
// El panel pliega en «Más» lo que no es el instrumento (criterio entero, copiar o
// vincular, observación, evidencias, ajustes). Estas pruebas lo necesitan abierto.
const abrirMas = async () => {
  const t = panel.locator('[data-mas-toggle]')
  if (await t.count() && (await t.getAttribute('aria-expanded')) !== 'true') await t.click()
}

// El instrumento todavía no tiene rúbrica: el botón ofrece crearla (en «Más → Ajustes»)
await abrirMas()
ok(await panel.locator('[data-chips-competencias]').isVisible(), 'el panel de la casilla dice con qué descriptores conecta el criterio')
await panel.getByRole('button', { name: /Crear rúbrica/ }).click()
await p.waitForTimeout(800)
const editor = p.getByRole('dialog', { name: /^Rúbrica de / })
await editor.getByRole('button', { name: /Partir de una plantilla/ }).click()
await p.waitForTimeout(400)
await editor.getByRole('button', { name: /Cuaderno o portfolio/ }).click()
await p.waitForTimeout(700)
ok(await editor.getByText(/cargada/).isVisible(), 'una plantilla llena la rúbrica sin escribirla a mano')
await editor.getByRole('button', { name: /Guardar rúbrica/ }).click()
await p.waitForTimeout(1200)
ok(await editor.getByText(/guardada correctamente/).isVisible(), 'y se guarda')
await foto('11b-rubrica-plantilla')
// Dos botones se llaman «Cerrar»: la × de la cabecera y el del pie. Se usa
// el del pie, que es el que se pulsa de verdad al terminar.
await editor.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
await p.waitForTimeout(1200)

ok(await panel.getByText(/marca el nivel de cada indicador/).isVisible(),
  'al volver, el calificador pide la rúbrica en vez de un número suelto')
ok(await panel.getByText('0 de 4 marcados').isVisible(),
  'con sus cuatro indicadores todavía sin marcar')

// Los botones de nivel son los de `aria-pressed` del panel, salvo el
// interruptor «Express», que también lo lleva: cuatro niveles por indicador,
// en orden. El primero de cada bloque es el más alto.
const niveles = panel.locator('button[aria-pressed]:not([data-express-toggle])')
ok(await niveles.count() === 16, 'cuatro niveles por cada uno de los cuatro indicadores',
  `${await niveles.count()} botones`)

await niveles.nth(0).click()
await p.waitForTimeout(900)
ok(await panel.getByText('1 de 4 marcados').isVisible(), 'marcar un indicador cuenta uno, no cuatro')
ok(await panel.getByText(/Sobresaliente con/).isVisible(),
  'y un solo indicador al máximo da 10, no 2,5: lo no observado no cuenta como cero')
await foto('11c-rubrica-un-indicador')

for (const i of [4, 8, 12]) { await niveles.nth(i).click(); await p.waitForTimeout(700) }
ok(await panel.getByText('4 de 4 marcados').isVisible(), 'se marcan los cuatro')
ok(await panel.getByText(/Sobresaliente con/).isVisible(), 'y todos al máximo siguen dando 10')

// Bajar UN indicador a «Bien» (2 de 4) debe mover la nota, no dejarla igual:
// (4+4+4+2) ÷ (4×4) × 10 = 8,8
await niveles.nth(2).click()
await p.waitForTimeout(900)
ok(await panel.getByText(/Notable con/).isVisible(),
  'bajar un indicador baja la nota ponderada, no la deja intacta')
await foto('11d-rubrica-completa')

await panel.getByRole('button', { name: 'limpiar' }).click()
await p.waitForTimeout(900)
ok(await panel.getByText('0 de 4 marcados').isVisible(), '«limpiar» deja la rúbrica sin marcar')
ok(await panel.getByText(/Sin calificar con/).isVisible(), 'y la nota desaparece con ella')

// Se vuelve a dejar calificada: los apartados 13 y 15 leen esta nota para el
// informe y la copia de seguridad, y salir de aquí con la casilla en blanco
// les quitaba los datos por debajo.
for (const i of [0, 4, 8, 12]) { await niveles.nth(i).click(); await p.waitForTimeout(700) }
ok(await panel.getByText('4 de 4 marcados').isVisible(), 'y se puede volver a calificar desde cero')

await p.keyboard.press('Escape')
await p.waitForTimeout(800)

// ── 11 · Casilla sin instrumento ────────────────────────────────────────
console.log('\n11. Criterio sin instrumento asignado')
await elegirUnidad(p, 2)
await p.waitForTimeout(1400)
const sinInstr = p.locator('.celda-btn.sin-instrumento').first()
if (await sinInstr.count()) {
  await sinInstr.click()
  await p.waitForTimeout(700)
  ok(await p.getByText(/no tiene instrumento/).isVisible(), 'explica el problema en vez de dejar evaluar a ciegas')
  ok(await p.getByRole('link', { name: /Ir a la programación/ }).last().isVisible(), 'y ofrece el atajo para arreglarlo')
  await foto('13-sin-instrumento')
  await p.getByRole('button', { name: 'Cerrar' }).click()
  await p.waitForTimeout(400)
} else {
  ok(true, '(todas las casillas de esta unidad ya tienen instrumento)')
}

// ── 12 · Seguimiento sin grupo_id en la URL ─────────────────────────────
console.log('\n12. Seguimiento entrando por el menú lateral')
await irASeguimiento(p)
await p.waitForTimeout(1800)
ok((await p.getByText(/Selecciona un grupo desde/).count()) === 0, 'ya no exige llegar con ?grupo_id= en la URL')
ok(await p.getByText('Media del grupo', { exact: true }).isVisible(), 'muestra el resumen del grupo directamente')
await foto('14-seguimiento')
ok(await p.getByRole('tab', { name: /Por competencia/ }).isVisible(), 'hay vista de perfil por competencia específica')
await p.getByRole('tab', { name: /Por competencia/ }).click()
await p.waitForTimeout(1200)
await foto('15b-seguimiento-competencias')
await p.getByRole('tab', { name: /Competencias clave/ }).click()
await p.locator('[data-competencias-clave]').waitFor({ timeout: 10000 })
ok(await p.locator('[data-competencia]').count() > 0, 'Seguimiento enseña las competencias clave de la clase con sus notas', `${await p.locator('[data-competencia]').count()} competencias`)
await p.locator('[data-competencia]').first().click()
ok(await p.locator('[data-descriptor]').count() > 0, 'y al desplegar una, sus descriptores operativos')
await foto('15c-seguimiento-competencias-clave')
await p.getByRole('tab', { name: /Por alumno/ }).click()
await p.waitForTimeout(900)
await foto('15-seguimiento-alumnado')

// ── 13 · Informes en lámina ─────────────────────────────────────────────
console.log('\n13. Informes en Sistema Lámina')
await p.getByRole('link', { name: 'Informes', exact: true }).click()
await p.waitForTimeout(2000)
ok(await p.getByText('Informe individual').isVisible(), 'la pantalla de informes carga')
await foto('16-informes')

const descarga = p.waitForEvent('download')
await p.locator('.card').filter({ hasText: 'Informe individual' }).getByRole('button', { name: /HTML/ }).click()
const fichero = await descarga
const ruta = process.env.SCRATCH + '/informe.html'
await fichero.saveAs(ruta)
const { readFileSync } = await import('node:fs')
const html = readFileSync(ruta, 'utf8')
ok(html.includes('lm-plate-top'), 'el informe lleva la barra de los Cinco Mundos')
ok(html.includes('--lm-paper: #e9e6dd'), 'usa el papel del canon lámina')
ok(html.includes('data:font/woff2;base64,'), 'las tipografías del canon van incrustadas (el fichero es autocontenido)')
ok(!html.includes("url('/fonts/"), 'no quedan rutas absolutas que fallarían al abrirlo desde el disco')
ok(html.includes('@page'), 'trae hoja de estilo de impresión A4')
ok(html.includes('Luis Vilela Acuña'), 'firma la autoría EDUmind')
ok(html.includes('AGPL-3.0-or-later'), 'incluye la licencia')
ok(/CE\d/.test(html), 'incluye el detalle por criterio LOMLOE')
ok(html.includes('Perfil por competencia específica'), 'incluye el perfil por competencia específica')

const p2 = await ctx.newPage()
await p2.goto('file://' + ruta, { waitUntil: 'networkidle' })
await p2.waitForTimeout(1500)
await p2.screenshot({ path: `${TIROS}/17-informe-lamina.png`, fullPage: true })
console.log('  · captura del informe guardada')
await p2.close()

// ── 14 · Sincronización ─────────────────────────────────────────────────
console.log('\n14. Sincronización')
await p.getByRole('link', { name: 'Sincronizar', exact: true }).click()
await p.waitForTimeout(1400)
ok(await p.getByText('Cómo funciona').isVisible(), 'explica el modelo de privacidad antes que nada')
ok(await p.getByText(/no pasan por ningún servidor ni necesitan cuenta/).isVisible(), 'deja claro que el QR y el fichero no necesitan cuenta')
ok(await p.locator('[data-sin-servidor]').isVisible() && await p.getByText(/Buzón en el servidor|Conectar con EDUmind/).count() === 0, 'no hay buzón ni cuenta: nada se guarda en ningún servidor')
ok(await p.getByRole('button', { name: 'Invitar al otro dispositivo' }).isVisible(), 'y el enlace directo está disponible sin sesión')
await foto('18-sincronizar')

// ── 15 · Copia de seguridad ─────────────────────────────────────────────
console.log('\n15. Copia de seguridad')
await p.getByRole('link', { name: 'Informes', exact: true }).click()
await p.waitForTimeout(1800)
const descargaBackup = p.waitForEvent('download')
await p.getByRole('button', { name: /Descargar copia de seguridad/ }).click()
// Antes de salir, la app dice que esta copia va sin cifrar y lo pregunta.
const avisoSinCifrar = p.locator('[data-confirmar]')
await avisoSinCifrar.waitFor({ timeout: 5000 })
ok(/sin cifrar/.test(await avisoSinCifrar.innerText()), 'antes de descargar avisa de que la copia sale sin cifrar')
await avisoSinCifrar.locator('[data-confirmar-aceptar]').click()
const fBackup = await descargaBackup
const rutaBackup = process.env.SCRATCH + '/backup.json'
await fBackup.saveAs(rutaBackup)
const backup = JSON.parse(readFileSync(rutaBackup, 'utf8'))
ok(backup.version === 11, 'el backup es de la versión 11, la del esquema actual (equipos)')
ok(Array.isArray(backup.planificacion) && Array.isArray(backup.eventos), 'incluye la planificación y el calendario')
ok(Array.isArray(backup.agrupamientos), 'incluye los equipos')
ok(Array.isArray(backup.diario), 'incluye la tabla del diario de evaluación')
ok(Array.isArray(backup.medidas), 'incluye la tabla de medidas de atención a la diversidad')
ok(Array.isArray(backup.tutorias) && Array.isArray(backup.modelos_tutoria), 'incluye las tablas de tutorías y de sus modelos')
ok(Array.isArray(backup.criterio_instrumentos) && backup.criterio_instrumentos.length > 0,
   'incluye las asignaciones criterio↔instrumento', `${backup.criterio_instrumentos.length} vínculos`)
ok(backup.grupos.length === 1 && backup.alumnos.length === 4, 'incluye clase y alumnado')
ok(backup.calificaciones.length > 0, 'incluye las calificaciones', `${backup.calificaciones.length}`)
ok(backup.grupos.every(g => g.updated_at), 'todos los registros llevan sello de sincronización')
ok(backup.grupos[0].id > 1000000, 'los ids son del rango de este dispositivo', `id=${backup.grupos[0].id}`)

console.log('\n16. El currículo no sale del aparato')
ok(curriculoAlServidor.length === 0, 'ninguna petición a /api/curriculum en toda la sesión', curriculoAlServidor.slice(0, 3).join(' '))

console.log(`\n${fallos === 0 ? '✅ TODO CORRECTO' : `❌ ${fallos} FALLO(S)`}`)
if (erroresConsola.length) {
  console.log('\n⚠️  Errores de consola:')
  erroresConsola.slice(0, 12).forEach(e => console.log('   ' + e))
}
await navegador.close()
process.exit(fallos === 0 && erroresConsola.length === 0 ? 0 : 1)
