/**
 * Evidencias desde una pasada de clase: el botón «Evidencia» de la cabecera
 * (junto a «Editar») abre un diálogo donde se elige al alumno y se le añade
 * una foto, un audio o un vídeo con su texto.
 *
 *  · con las evidencias apagadas en el aparato, el botón no sale;
 *  · encendidas, sale arriba, propone al alumno por el que va la pasada y
 *    deja cambiarlo;
 *  · la foto queda guardada con alumno, instrumento, unidad, trimestre, área
 *    y el texto escrito;
 *  · Esc cierra el diálogo y no la pasada de debajo.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

const chromium = await navegadorChromium()
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH + '/tiros', { recursive: true })
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const TIROS = process.env.SCRATCH + '/tiros'

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
// Un PNG de 1×1: lo mínimo que la app acepta como foto
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1180, height: 820 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

const sensibles = (evidencias) => p.evaluate((e) => {
  const d = { neae: false, evidencias: e }
  localStorage.setItem('miclase.sensibles', JSON.stringify(d))
  window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
}, evidencias)
const abrirPasada = async () => {
  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}&unidad_id=${base.unidad}`, { waitUntil: 'networkidle' })
  await p.locator('[data-nota-abrir]').first().click()
  await p.locator('[data-nota-directa]').waitFor({ timeout: 10000 })
}

console.log('\n1. Con las evidencias apagadas, la pasada no las ofrece')
const base = await sembrarClaseConNotas(p, BASE)
// Una actividad sin examen ni rúbrica: su «Calificar» abre la nota directa de la clase
Object.assign(base, await p.evaluate(async (b) => {
  const q = await import('/src/db/queries.ts')
  const taboa = (await q.getFamilias(b.asig)).find(f => f.tipo !== 'prueba-escrita')
  const unidad = (await q.getUnidades(b.asig)).find(u => u.id === b.unidad)
  const criterio = unidad.criterios.find(c => c.instrumentos.some(v => v.instrumento_id === taboa.id)).criterio_id
  const cuaderno = await q.crearInstrumentoHijo(taboa.id, { nombre: 'Cuaderno', tipo: 'portfolio' })
  await q.asignarCriterioAColumna(cuaderno, unidad.id, criterio)
  return { cuaderno, criterioCuaderno: criterio }
}, base))
await sensibles(false)
await abrirPasada()
ok(await p.locator('[data-evidencia-clase-abrir]').count() === 0, 'no hay botón «Evidencia»')

console.log('\n2. Encendidas, el botón está en la cabecera de la pasada')
await sensibles(true)
await abrirPasada()
const boton = p.locator('[data-nota-directa] [data-evidencia-clase-abrir]')
ok(await boton.isVisible(), 'junto a «Editar»')
const cajaBoton = await boton.boundingBox()
const cajaFila = await p.locator('[data-fila-nota]').first().boundingBox()
ok(cajaBoton.y < cajaFila.y, 'por encima de la lista de la clase')
ok(cajaBoton.height >= 44, 'y mide 44 px', String(cajaBoton.height))
await boton.click()
const dialogo = p.locator('[data-evidencia-clase]')
await dialogo.waitFor()
ok((await dialogo.locator('[data-evidencia-clase-alumno]').textContent()).includes('Abad Ríos, Ana'), 'propone al alumno por el que va la pasada')
ok(await dialogo.getByRole('button', { name: /Foto/ }).isVisible() && await dialogo.getByRole('button', { name: /Audio/ }).isVisible() && await dialogo.getByRole('button', { name: /Vídeo/ }).isVisible(), 'ofrece foto, audio y vídeo')

console.log('\n3. Se elige otro alumno y se le guarda una foto con su texto')
await dialogo.locator('[data-evidencia-clase-alumno]').click()
await p.locator('[data-lista-abierta]').getByRole('option', { name: /Bello Souto, Bruno/ }).click()
ok((await dialogo.locator('[data-evidencia-clase-alumno]').textContent()).includes('Bello Souto, Bruno'), 'la lista de alumnos se abre por encima del diálogo y elige')
await dialogo.locator('[data-evidencia-clase-texto]').fill('Mapa de la unidad')
await dialogo.locator('input[accept="image/*"]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG })
await dialogo.locator('[data-evidencia-clase-aviso]').waitFor({ timeout: 10000 })
ok((await dialogo.locator('[data-evidencia-clase-aviso]').textContent()).includes('Bello Souto, Bruno'), 'dice de quién es la evidencia guardada')
ok(await dialogo.locator('[data-evidencia-clase-guardadas]').isVisible(), 'y la enseña en miniatura')
await p.screenshot({ path: `${TIROS}/evidencia-pasada.png` })
const guardada = await p.evaluate(async () => {
  const l = await import('/src/db/localDb.ts')
  const evs = (await l.db.evidencias.toArray()).filter(e => !e.deleted_at)
  const al = await l.db.alumnos.get(evs[0]?.alumno_id ?? -1)
  return { n: evs.length, alumno: al?.nombre, ...evs[0], blob: evs[0]?.blob?.size }
})
ok(guardada.n === 1 && guardada.alumno === 'Bruno' && guardada.tipo === 'foto' && guardada.blob > 0, 'una foto, de Bruno, con contenido', JSON.stringify({ n: guardada.n, alumno: guardada.alumno, tipo: guardada.tipo }))
ok(guardada.instrumento_id === base.cuaderno && guardada.unidad_id === base.unidad && guardada.trimestre === base.trimestre && guardada.asignatura_id === base.asig,
  'anotada con el instrumento, la unidad, el trimestre y el área', JSON.stringify([guardada.instrumento_id, guardada.unidad_id, guardada.trimestre, guardada.asignatura_id]))
ok(guardada.criterio_id === base.criterioCuaderno, 'y con un criterio del instrumento', guardada.criterio_id)
ok(guardada.descripcion === 'Mapa de la unidad', 'el texto va con ella', guardada.descripcion)

console.log('\n4. Esc cierra el diálogo, no la pasada')
await p.keyboard.press('Escape')
await dialogo.waitFor({ state: 'detached' })
ok(await p.locator('[data-nota-directa]').isVisible(), 'la pasada sigue abierta')

ok(errores.length === 0, 'sin errores en la página', errores.slice(0, 3).join(' | '))
await navegador.close()
console.log(fallos ? `\n${fallos} fallos` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
