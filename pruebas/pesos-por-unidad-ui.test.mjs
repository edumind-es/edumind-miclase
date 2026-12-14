/**
 * «Pesos del área» enseña cuánto cuenta cada actividad en cada unidad
 * (dic 2026, petición de Luis: los pesos se veían como un solo bloque). Con
 * unidades: rejilla `[data-reparto-unidades]`, aviso de las actividades que
 * no se usan en ninguna unidad, «+ Actividad en una unidad» lleva a «Por
 * unidad», y ya no están los botones del examen y la rúbrica GENERALES.
 *
 * Siembra común (`sembrarClaseConNotas`): la actividad «Examen» en la UD1.
 * Se añaden «Problemas» (UD1 y UD2) y «Examen 9/12» (sin unidad).
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones, gestorEnPesosDelArea } from './lib/entorno.mjs'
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

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1400, height: 1000 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)
await gestorEnPesosDelArea(p)

try {
  console.log('\n1. Tres actividades en la prueba escrita')
  const base = await sembrarClaseConNotas(p, BASE)
  const extra = await p.evaluate(async (b) => {
    const q = await import('/src/db/queries.ts')
    const unidades = await q.getUnidades(b.asig)
    const proba = (await q.getFamilias(b.asig)).find(f => f.tipo === 'prueba-escrita')
    const deProba = u => u.criterios.filter(c => c.instrumentos.some(v => v.instrumento_id === proba.id)).map(c => c.criterio_id)
    const [u1, u2] = unidades.filter(u => deProba(u).length > 0)
    // Una actividad nueva no evalúa nada hasta que se le asignan criterios.
    const problemas = await q.crearInstrumentoHijo(proba.id, { nombre: 'Problemas', tipo: 'prueba-escrita' })
    await q.asignarCriterioAColumna(problemas, u1.id, deProba(u1)[0])
    await q.asignarCriterioAColumna(problemas, u2.id, deProba(u2)[0])
    await q.crearInstrumentoHijo(proba.id, { nombre: 'Examen 9/12', tipo: 'prueba-escrita' })
    return { u1: u1.nombre, u2: u2.nombre }
  }, base)

  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}&unidad_id=${base.unidad}`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: /⚙ Instrumentos/ }).click()
  const gestor = p.getByRole('dialog', { name: 'Gestionar instrumentos de evaluación' })
  await gestor.waitFor({ timeout: 8000 })
  const proba = gestor.locator('[data-familia-hijos]').first()
  const rejilla = proba.locator('[data-reparto-unidades]')
  await rejilla.waitFor({ timeout: 8000 })
  await p.screenshot({ path: `${TIROS}/pesos-por-unidad-01.png`, fullPage: true })

  console.log('\n2. La rejilla por unidad')
  const casilla = (nombre, n) => rejilla.locator(`[data-reparto-fila="${nombre}"] [data-reparto-casilla]`).nth(n).innerText()
  ok(await rejilla.locator('[data-reparto-fila]').count() === 2, 'una fila por actividad que se usa')
  ok(await casilla('Examen', 0) === '50 %' && await casilla('Problemas', 0) === '50 %', `en ${extra.u1}, Examen y Problemas a partes iguales`,
    `${await casilla('Examen', 0)} · ${await casilla('Problemas', 0)}`)
  ok(await casilla('Problemas', 1) === '100 %', `en ${extra.u2}, Problemas es lo único: 100 %`, await casilla('Problemas', 1))
  ok(/^UD\d$/.test((await rejilla.locator('th').nth(1).innerText()).trim()), 'cada unidad con su etiqueta corta', await rejilla.locator('th').nth(1).innerText())
  ok(await rejilla.locator('[data-reparto-fila="Examen 9/12"]').count() === 0, 'la que no se usa no sale en la rejilla')
  const aviso = proba.locator('[data-actividades-sin-unidad]')
  ok(await aviso.count() === 1 && (await aviso.innerText()).includes('Examen 9/12'), 'se avisa de que no se usa en ninguna unidad')

  console.log('\n3. Cada botón dice qué toca')
  ok(await proba.locator('[data-hijo-nuevo]').innerText() === '+ Actividad en todas las unidades', '«+ Actividad» dice que es para todas las unidades')
  ok(await gestor.getByRole('button', { name: '📝 Examen' }).count() === 0 && await gestor.getByRole('button', { name: '📊 Rúbrica' }).count() === 0,
    'sin los botones del examen y la rúbrica generales')
  await proba.locator('[data-ir-por-unidad]').click()
  ok(await gestor.locator('[data-que-por-unidad]').waitFor({ timeout: 8000 }).then(() => true, () => false), '«+ Actividad en una unidad» lleva a «Por unidad»')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  await p.screenshot({ path: `${TIROS}/pesos-por-unidad-error.png`, fullPage: true }).catch(() => {})
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
