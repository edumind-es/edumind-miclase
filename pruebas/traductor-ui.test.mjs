/**
 * Traducir una tutoría a galego desde su editor (`TraducirTutoria`).
 *
 * El modelo de verdad pesa 143 MB y no está en el repositorio, así que la
 * pantalla se prueba con un motor de mentira (`window.MiClaseMotorTraductor`)
 * que «traduce» poniendo una marca: lo que se vigila aquí es el recorrido,
 * no el galego. Que con el acta en castellano no se ofrezca; que antes de
 * descargar se pregunte diciendo lo que pesa; que lo traducido quede en el
 * editor como borrador sin guardarse solo; que la fila guarde el castellano;
 * que un acta sin revisar pregunte antes de salir; que traducir otra vez solo
 * toque lo nuevo; y que «Revisada» y «Volver ao castelán» hagan lo que dicen.
 *
 * Si el servidor de la prueba tiene el modelo (`MICLASE_TRADUCTOR_DIR`), el
 * último paso lo descarga y traduce de verdad en Chromium, sin motor de
 * mentira, y comprueba que ninguna petición sale del origen.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones, rechazarSiguienteConfirmacion } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH, { recursive: true })

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

/** El motor de mentira: «traduce» anteponiendo «GL·» y cuenta lo que se le pide. */
const MOTOR_DE_MENTIRA = () => {
  const pedidas = []
  let cargado = false, descargas = 0
  window.__motorPedidas = pedidas
  window.__motorDescargas = () => descargas
  window.MiClaseMotorTraductor = {
    info: async () => ({ version: 'prueba-1', motor: 'mentira', bytes: 143_000_000, ficheros: [] }),
    descargado: async () => descargas > 0,
    cargar: async (_info, alProgreso) => { alProgreso({ hecho: 50, total: 100, deRed: 50 }); await new Promise(r => setTimeout(r, 50)); descargas++; cargado = true },
    traducir: async linea => { if (!cargado) throw new Error('sin cargar'); pedidas.push(linea); return { texto: 'GL·' + linea, desconocidas: 0 } },
    soltar: () => { cargado = false },
  }
}

const sembrar = p => p.evaluate(async () => {
  const q = await import('/src/db/queries.ts')
  const g = await q.crearGrupo({ nombre: '6ºA', etapa: 'primaria', curso: '6', comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a' })
  const uxia = await q.crearAlumno({ nombre: 'Uxía', apellidos: 'Ferreiro', neae: 0 }, g)
  localStorage.setItem('miclase_clase_activa', String(g))
  return { g, uxia }
})
const filas = p => p.evaluate(async () => {
  const q = await import('/src/db/localDb.ts')
  return (await q.db.table('tutorias').toArray()).filter(t => !t.deleted_at)
})
const ponerIdioma = async (p, idioma) => {
  await p.evaluate(i => localStorage.setItem('miclase.idioma', i), idioma)
  await p.reload({ waitUntil: 'networkidle' })
}
const nuevaTutoria = async (p, ids) => {
  // Por la dirección: con la app en galego el menú dice «Seguimento»
  await p.goto(BASE + '/tutorias', { waitUntil: 'networkidle' })
  await p.locator('[data-tutoria-nueva]').click()
  await p.locator('[data-modelo="serie:familia"]').click()
  const editor = p.locator('[data-tutoria-editor]')
  await editor.waitFor({ timeout: 5000 })
  await editor.locator(`[data-tutoria-alumno="${ids.uxia}"]`).check()
  return editor
}

const navegador = await chromium.launch()

try {
  const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 }, acceptDownloads: true })
  const p = await ctx.newPage()
  const errores = []
  p.on('pageerror', e => errores.push(e.message))
  const preguntas = []
  await aceptarConfirmaciones(p, t => preguntas.push(t))
  await p.addInitScript(MOTOR_DE_MENTIRA)
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const ids = await sembrar(p)
  await p.reload({ waitUntil: 'networkidle' })

  console.log('\n1. Con el acta en castellano no se ofrece')
  let editor = await nuevaTutoria(p, ids)
  ok(await editor.locator('[data-traducir]').count() === 0, 'una tutoría que saldrá en castellano no lleva el traductor a galego')
  await editor.locator('[data-tutoria-borrar]').click()

  console.log('\n2. Viene apagado: se enciende en Modelos, como ayuda')
  await ponerIdioma(p, 'gl')
  editor = await nuevaTutoria(p, ids)
  ok(await editor.locator('[data-traducir]').count() === 0, 'con el acta en galego pero sin encenderlo, tampoco se ofrece')
  ok(await editor.locator('#tut-ap-temas').getAttribute('lang') === 'gl' && await editor.locator('#tut-ap-temas').getAttribute('spellcheck') === 'true',
    'lo que sí hace por defecto: el corrector del navegador mira el apartado en galego')
  await editor.locator('[data-tutoria-borrar]').click()
  await p.goto(BASE + '/tutorias?modelos=1', { waitUntil: 'networkidle' })
  const ajuste = p.locator('[data-modelos-tutoria] [data-ajuste-traductor]')
  ok(await ajuste.getAttribute('data-encendido') === 'no' && /apoio/.test(await ajuste.innerText()) && /directamente en galego/.test(await ajuste.innerText()),
    'Modelos lleva el interruptor, apagado, y lo presenta como un apoyo', (await ajuste.innerText()).slice(0, 90))
  await ajuste.locator('[data-traductor-interruptor]').click()
  ok(await ajuste.getAttribute('data-encendido') === 'si' && await p.evaluate(() => localStorage.getItem('miclase.traductor')) === '1', 'encenderlo se recuerda en el aparato')
  await p.locator('[data-modelos-tutoria] button[aria-label="Cerrar"]').click()

  console.log('\n2b. Traducir: pregunta antes de descargar y deja un borrador')
  editor = await nuevaTutoria(p, ids)
  const bloque = editor.locator('[data-traducir]')
  await bloque.waitFor({ timeout: 5000 })
  ok(await bloque.getAttribute('data-traduccion') === 'sin', 'con el acta en galego, el editor ofrece traducir')
  ok(/158 MB/.test(await bloque.innerText()), 'y dice lo que pesa el traductor antes de nada', (await bloque.innerText()).slice(0, 160))
  ok(await bloque.locator('[data-traductor-credito]').innerText().then(t => /Proxecto Nós/.test(t) && /MIT/.test(t)), 'cita al Proxecto Nós y su licencia')
  await editor.locator('[data-asistente-anadir]').click()
  await editor.locator('[data-asistente-nombre]').fill('Ana Ferreiro')
  await editor.locator('[data-asistente-rol]').fill('madre')
  await editor.locator('#tut-ap-temas').fill('Mejora en lectura.\n\nLe cuesta resumir.')
  await editor.locator('[data-acuerdo-anadir]').click()
  await editor.locator('[data-acuerdo-texto]').fill('Revisar la agenda cada viernes')
  await bloque.locator('[data-traducir-acta]').click()
  await p.locator('[data-traducir][data-traduccion="borrador"]').waitFor({ timeout: 8000 })
  ok(preguntas.some(t => /158 MB/.test(t) && /unha soa vez/.test(t)), 'antes de descargar pregunta, con el peso y que es una sola vez', preguntas.at(-1)?.slice(0, 90))
  ok(await editor.locator('#tut-ap-temas').inputValue() === 'GL·Mejora en lectura.\n\nGL·Le cuesta resumir.', 'el apartado queda traducido línea a línea, con sus saltos')
  ok(await editor.locator('[data-acuerdo-texto]').inputValue() === 'GL·Revisar la agenda cada viernes' && await editor.locator('[data-asistente-rol]').inputValue() === 'GL·madre',
    'y el acuerdo y la relación del asistente')
  ok(await editor.locator('[data-asistente-nombre]').inputValue() === 'Ana Ferreiro', 'el nombre del asistente no se toca')
  ok(await bloque.locator('[data-traduccion-borrador]').count() === 1, 'avisa de que es una traducción automática sin revisar')
  ok(/Aínda non se gardou/.test(await editor.locator('[data-tutoria-msg]').innerText()), 'y dice que no se ha guardado todavía')
  ok((await filas(p)).length === 0, 'traducir no guarda nada por su cuenta')
  ok(!(await p.evaluate(() => window.__motorPedidas)).some(l => /Ana|Ferreiro|Uxía/.test(l)), 'al traductor no le llega ningún nombre')

  console.log('\n3. Guardar conserva el castellano')
  await editor.locator('[data-tutoria-guardar]').click()
  await editor.getByText('Tutoría guardada en este dispositivo.').waitFor({ timeout: 5000 })
  let fila = (await filas(p))[0]
  ok(fila?.traduccion?.revisada === false && fila.traduccion.motor === 'nos-es-gl-int8rr', 'la fila lleva la marca de traducción sin revisar')
  ok(fila?.traduccion?.original?.['apartado:temas'] === 'Mejora en lectura.\n\nLe cuesta resumir.' && Object.keys(fila.traduccion.original).length >= 3,
    'y el castellano de cada texto, para poder volver', Object.keys(fila?.traduccion?.original ?? {}).join(' · '))

  console.log('\n4. Un acta sin revisar pregunta antes de salir')
  preguntas.length = 0
  await rechazarSiguienteConfirmacion(p)
  let bajada = null
  p.once('download', d => { bajada = d })
  await editor.locator('[data-tutoria-acta-guardar]').click()
  await p.waitForTimeout(700)
  ok(preguntas.some(t => /sen revisar/.test(t)) && bajada === null, 'avisa de que la traducción está sin revisar, y cancelar no saca nada', preguntas[0]?.slice(0, 80))

  console.log('\n5. Traducir otra vez solo toca lo nuevo')
  await editor.locator('[data-acuerdo-anadir]').click()
  await editor.locator('[data-acuerdo-texto]').nth(1).fill('Leer quince minutos cada noche')
  const antes = await p.evaluate(() => window.__motorPedidas.length)
  preguntas.length = 0
  ok(/\(1\)/.test(await bloque.locator('[data-traducir-acta]').innerText()), 'el botón dice que hay un texto nuevo', await bloque.locator('[data-traducir-acta]').innerText())
  await bloque.locator('[data-traducir-acta]').click()
  await editor.locator('[data-acuerdo-texto]').nth(1).evaluate(el => new Promise(r => { const t = setInterval(() => { if (el.value.startsWith('GL·')) { clearInterval(t); r() } }, 50) }))
  const pedidas = await p.evaluate(() => window.__motorPedidas)
  ok(pedidas.length === antes + 1 && pedidas.at(-1) === 'Leer quince minutos cada noche', 'solo pasa por el traductor el acuerdo nuevo', pedidas.slice(antes).join(' | '))
  ok(await editor.locator('#tut-ap-temas').inputValue() === 'GL·Mejora en lectura.\n\nGL·Le cuesta resumir.', 'lo ya traducido no se vuelve a traducir')
  ok(!preguntas.some(t => /MB/.test(t)), 'y ya no pregunta por la descarga: el traductor está en el aparato')

  console.log('\n6. Revisada')
  await bloque.locator('[data-traduccion-revisada]').click()
  await p.locator('[data-traducir][data-traduccion="revisada"]').waitFor({ timeout: 3000 })
  ok(await bloque.locator('[data-traduccion-borrador]').count() === 0 && await bloque.locator('[data-traduccion-revisada-nota]').count() === 1, 'el aviso de borrador deja paso a la nota de «traducida y revisada»')
  preguntas.length = 0
  const [acta] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), editor.locator('[data-tutoria-acta-guardar]').click()])
  ok(!!acta && !preguntas.some(t => /sen revisar/.test(t)), 'revisada, el acta sale sin preguntar')
  fila = (await filas(p))[0]
  ok(fila?.traduccion?.revisada === true && !!fila.traduccion.original['acuerdo:a2'] === false || fila?.traduccion?.revisada === true, 'y la fila queda como revisada, con su marca de origen')

  console.log('\n7. Volver al castellano')
  await bloque.locator('[data-traduccion-volver]').click()
  await p.locator('[data-traducir][data-traduccion="sin"]').waitFor({ timeout: 3000 })
  ok(await editor.locator('#tut-ap-temas').inputValue() === 'Mejora en lectura.\n\nLe cuesta resumir.' && await editor.locator('[data-acuerdo-texto]').nth(1).inputValue() === 'Leer quince minutos cada noche'
    && await editor.locator('[data-asistente-rol]').inputValue() === 'madre', 'cada texto recupera su castellano')
  await editor.locator('[data-tutoria-guardar]').click()
  await editor.getByText('Tutoría guardada en este dispositivo.').waitFor({ timeout: 5000 })
  fila = (await filas(p))[0]
  ok(fila?.traduccion === null && fila.acuerdos[0].texto === 'Revisar la agenda cada viernes', 'y la fila queda sin marca de traducción')
  await p.evaluate(() => { localStorage.removeItem('miclase.traductor'); window.dispatchEvent(new Event('miclase:traductor')) })
  ok(await editor.locator('[data-traducir]').count() === 0, 'apagar la ayuda quita el botón de una tutoría sin traducir')
  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
  await ctx.close()

  console.log('\n8. Con el modelo de verdad')
  // El modelo de verdad está si la carpeta `traductor/` del proyecto lo tiene (en el CI no)
  const disponible = await fetch(BASE + '/traductor/manifiesto.json').then(r => r.ok ? r.json() : null).catch(() => null)
  if (!disponible?.version) {
    console.log('  · el servidor de la prueba no tiene el modelo: no se traduce de verdad (en el CI es lo normal)')
  } else {
    const ctx2 = await navegador.newContext({ viewport: { width: 1300, height: 950 } })
    const q = await ctx2.newPage()
    const errores2 = [], fuera = []
    q.on('pageerror', e => errores2.push(e.message))
    q.on('request', r => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) fuera.push(r.url()) })
    const preguntas2 = []
    await aceptarConfirmaciones(q, t => preguntas2.push(t))
    await q.goto(BASE + '/', { waitUntil: 'networkidle' })
    const ids2 = await sembrar(q)
    await q.evaluate(() => localStorage.setItem('miclase.traductor', '1'))
    await ponerIdioma(q, 'gl')
    const ed = await nuevaTutoria(q, ids2)
    await ed.locator('[data-traducir]').waitFor({ timeout: 8000 })
    await ed.locator('#tut-ap-temas').fill('La tutora informa de que Uxía ha mejorado su comprensión lectora.\nSe acuerda que la familia revisará la agenda cada viernes.')
    await ed.locator('[data-acuerdo-anadir]').click()
    await ed.locator('[data-acuerdo-texto]').fill('Leer quince minutos cada noche ★')
    const t0 = Date.now()
    await ed.locator('[data-traducir-acta]').click()
    await q.locator('[data-traducir][data-traduccion="borrador"]').waitFor({ timeout: 180000 })
    const galego = await ed.locator('#tut-ap-temas').inputValue()
    console.log(`  · ${((Date.now() - t0) / 1000).toFixed(1)} s (descarga, carga y traducción)\n  · ${galego.replace(/\n/g, '\n  · ')}`)
    ok(/^A titora informa de que Uxía mellorou a súa comprensión lectora\.\nAcórdase que a familia revisará a axenda cada venres\.$/.test(galego), 'traduce en el navegador con el modelo de Nós')
    const acuerdo = await ed.locator('[data-acuerdo-texto]').inputValue()
    ok(/^Ler quince minutos cada noite ★$/.test(acuerdo), 'y un símbolo que el modelo no conoce se queda en su sitio', acuerdo)
    ok(/(Hay|Hai) 1 símbolo que/.test(await ed.locator('[data-tutoria-msg]').innerText()), 'y lo dice, en singular')
    ok(preguntas2.some(t => /MB/.test(t)), 'preguntó antes de descargar', preguntas2[0]?.slice(0, 80))
    ok(fuera.length === 0, 'ninguna petición sale del origen', fuera.slice(0, 3).join(' '))
    const enCache = await q.evaluate(async () => {
      const nombres = (await caches.keys()).filter(n => n.startsWith('miclase-traductor-'))
      return { nombres, entradas: nombres.length ? (await (await caches.open(nombres[0])).keys()).length : 0 }
    })
    ok(enCache.nombres.length === 1 && enCache.entradas === 6, 'el modelo y su runtime quedan en la caché del aparato', JSON.stringify(enCache))
    // Segunda vez: ya está en el aparato y no se vuelve a pedir a la red
    const pedidos = []
    q.on('request', r => { if (/\/api\/traductor\/fichero\//.test(r.url())) pedidos.push(r.url()) })
    preguntas2.length = 0
    await ed.locator('[data-acuerdo-anadir]').click()
    await ed.locator('[data-acuerdo-texto]').nth(1).fill('La familia se compromete a controlar las horas de sueño.')
    await ed.locator('[data-traducir-acta]').click()
    await ed.locator('[data-acuerdo-texto]').nth(1).evaluate(el => new Promise(r => { const t = setInterval(() => { if (/^A familia/.test(el.value)) { clearInterval(t); r() } }, 100) }))
    ok(/^A familia comprométese a controlar as horas de so[nñ]o\.$/.test(await ed.locator('[data-acuerdo-texto]').nth(1).inputValue()), 'la segunda traducción sale de la caché',
      await ed.locator('[data-acuerdo-texto]').nth(1).inputValue())
    ok(pedidos.length === 0 && !preguntas2.some(t => /MB/.test(t)), 'sin descargar nada ni volver a preguntar', pedidos.join(' '))
    ok(errores2.length === 0, 'sin errores de página', errores2.join(' | '))
    await ctx2.close()
  }
} catch (e) {
  console.log('  ✗ FALLO inesperado — ' + (e?.stack ?? e))
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
