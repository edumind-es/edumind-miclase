/**
 * «Nota a mano» en el panel de la casilla (dic 2026, petición de Luis): con
 * examen o rúbrica la nota la pone la herramienta, pero el docente puede
 * poner otra a mano. Va a todos los criterios del examen, la del examen
 * queda debajo como fantasma (`MOTIVO_NOTA_A_MANO`), las respuestas no se
 * tocan, y «Volver a la del examen» la deshace.
 *
 * Siembra común (`sembrarClaseConNotas`): 6ºA, PROENS, tres alumnos y la
 * actividad «Examen» en la primera unidad con dos criterios.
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

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1500, height: 1000 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

/** Las casillas de Ana en el examen: criterio → { valor, anterior, motivo, respuestas }. */
const casillasDeAna = b => p.evaluate(async (b) => {
  const q = await import('/src/db/queries.ts')
  const ana = (await q.getAlumnosByGrupo(b.grupo))[0]
  const out = {}
  for (const c of b.criterios) {
    const cal = await q.getCalificacionUnica(ana.id, b.examen, c, b.trimestre, b.unidad)
    out[c] = { valor: cal?.valor ?? null, anterior: cal?.valor_anterior ?? null, motivo: cal?.anterior_motivo ?? null,
      respuestas: Object.keys(cal?.niveles_rubrica ?? {}).length, notaPrueba: cal?.nota_prueba?.nota ?? null }
  }
  return out
}, b)

try {
  console.log('\n1. Un examen corregido a Ana con un 8')
  const base = await sembrarClaseConNotas(p, BASE)
  await p.evaluate(async (b) => {
    const q = await import('/src/db/queries.ts')
    const als = await q.getAlumnosByGrupo(b.grupo)
    const def = { titulo: 'Examen del relieve', tipo: 'puntos', reparto: 'unica', preguntas: [{ id: 'p1', enunciado: 'Una', max: 10, criterio_id: null }] }
    await q.guardarPrueba(b.examen, b.unidad, def)
    const guardado = await q.getPrueba(b.examen, b.unidad)
    await q.guardarExamenDeAlumno({ alumno_id: als[0].id, instrumento_id: b.examen, trimestre: b.trimestre, unidad_id: b.unidad, def: guardado.def,
      respuestas: { p1: 8 }, destinos: b.criterios, area: { asignatura: 'ciencias_sociales', curso: '6', etapa: 'primaria', comunidad: 'Galicia' } })
  }, base)
  let cas = await casillasDeAna(base)
  ok(base.criterios.every(c => cas[c].valor === 8 && cas[c].respuestas === 1), 'el 8 está en los dos criterios, con su respuesta', JSON.stringify(cas))

  console.log('\n2. El panel ofrece «Nota a mano» junto al examen')
  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}&unidad_id=${base.unidad}`, { waitUntil: 'networkidle' })
  await p.locator('[data-celda-instr][title^="Abad Ríos, Ana · Examen"]').first().click({ timeout: 10000 })
  const panel = p.getByRole('dialog', { name: /^Evaluar / })
  await panel.waitFor({ timeout: 8000 })
  ok(await panel.locator('[data-express-toggle]').count() === 0, 'con examen no hay express (decisión de dic 2026)')
  const abrir = panel.locator('[data-nota-a-mano-abrir]')
  ok(await abrir.count() === 1, 'pero sí «Nota a mano»')
  ok((await panel.locator('[data-nota-actual]').getAttribute('data-nota-de')) === 'examen', 'el recuadro es la nota del examen')
  await abrir.click()
  const mano = panel.locator('[data-nota-a-mano]')
  ok(await mano.count() === 1 && await mano.locator('[data-express-calificativo]').count() === 5, 'abre los cinco calificativos y la nota exacta')
  await p.screenshot({ path: `${TIROS}/nota-a-mano-01.png` })

  console.log('\n3. Poner un 6 a mano')
  await mano.locator('[data-express-exacta]').fill('6')
  await mano.locator('[data-express-exacta]').press('Enter')
  await panel.getByText(/puesto a mano/).waitFor({ timeout: 6000 })
  ok(/Ana/.test(await panel.getAttribute('aria-label')), 'no pasa al alumno siguiente')
  cas = await casillasDeAna(base)
  ok(base.criterios.every(c => cas[c].valor === 6), 'el 6 va a los dos criterios del examen', JSON.stringify(cas))
  ok(base.criterios.every(c => cas[c].anterior === 8 && /a mano/.test(cas[c].motivo ?? '')), 'el 8 del examen queda debajo, con su motivo')
  ok(base.criterios.every(c => cas[c].respuestas === 1), 'la respuesta del examen se conserva')
  ok(base.criterios.every(c => cas[c].notaPrueba == null), 'y el instrumento ya no cuenta la nota del examen')
  await p.waitForFunction(() => document.querySelector('[data-nota-actual]')?.getAttribute('data-nota-de') === 'mano', null, { timeout: 6000 }).catch(() => {})
  ok((await panel.locator('[data-nota-actual]').getAttribute('data-nota-de')) === 'mano', 'el recuadro dice que es una nota a mano')
  ok(/Puesta a mano.*el examen daba 8/.test(await panel.locator('[data-nota-puesta-a-mano]').innerText()), 'y lo que daba el examen', await panel.locator('[data-nota-puesta-a-mano]').innerText())
  await p.screenshot({ path: `${TIROS}/nota-a-mano-02.png` })

  console.log('\n4. Una segunda nota a mano no se lleva la del examen')
  await mano.locator('[data-express-calificativo="NT"]').click()
  await panel.getByText(/7,5 puesto a mano/).waitFor({ timeout: 6000 })
  cas = await casillasDeAna(base)
  ok(base.criterios.every(c => cas[c].valor === 7.5 && cas[c].anterior === 8), 'cuenta 7,5 y debajo sigue el 8', JSON.stringify(cas))

  console.log('\n5. «Volver a la del examen»')
  await panel.locator('[data-nota-a-mano-quitar]').click()
  await panel.getByText(/Vuelve a contar el examen/).waitFor({ timeout: 6000 })
  cas = await casillasDeAna(base)
  ok(base.criterios.every(c => cas[c].valor === 8 && cas[c].anterior == null), 'los dos criterios vuelven al 8, sin fantasma', JSON.stringify(cas))
  ok(base.criterios.every(c => cas[c].notaPrueba === 8), 'y el instrumento vuelve a contar la nota del examen')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  await p.screenshot({ path: `${TIROS}/nota-a-mano-error.png` }).catch(() => {})
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
