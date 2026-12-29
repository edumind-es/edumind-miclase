/**
 * «Revisar mis datos» desde la pantalla: una clase sana no señala errores, un
 * defecto metido a mano se encuentra, y el informe que se copia no lleva ni
 * un nombre.
 */
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra !== '' ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)
const dialogo = p.locator('[data-revisar-datos]')
const hecho = () => dialogo.and(p.locator('[data-revision-estado="limpio"], [data-revision-estado="hallazgos"]')).waitFor({ timeout: 15000 })

try {
  const base = await sembrarClaseConNotas(p, BASE)
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })

  console.log('\n1. Se abre junto a la copia de seguridad y dice que nada sale del aparato')
  await p.getByTitle('Exportar / Importar copia de seguridad').first().click()
  await p.locator('[data-revisar-abrir]').click()
  await hecho()
  ok(/aparato/.test(await dialogo.locator('[data-revision-privacidad]').innerText()), 'lo dice a la vista')
  ok(await dialogo.locator('[data-revision-hallazgo][data-gravedad="error"]').count() === 0, 'una clase recién montada no tiene errores',
    (await dialogo.locator('[data-revision-hallazgo]').evaluateAll(es => es.map(e => e.dataset.revisionHallazgo))).join(','))

  console.log('\n2. Un defecto metido a mano se encuentra')
  await p.evaluate(async ({ grupo }) => {
    const l = await import('/src/db/localDb.ts'), q = await import('/src/db/queries.ts')
    const c = (await l.db.calificaciones.toArray()).find(x => x.valor != null)
    await l.db.calificaciones.update(c.id, { valor: 23 })                      // una nota imposible, sin pasar por saveCalificaciones
    const u = (await q.getUnidades((await q.getAsignaturas(grupo))[0].id))[1]
    await q.saveCalificaciones([{ ...c, id: undefined, valor: 6, unidad_id: u.id, trimestre: u.trimestre ?? 1 }], { sinVinculos: true })
    await q.eliminarUnidad(u.id)                                                // y una nota en una unidad que se elimina
  }, base)
  await dialogo.locator('[data-revision-otra-vez]').click()
  await dialogo.and(p.locator('[data-revision-estado="hallazgos"]')).waitFor({ timeout: 15000 })
  ok(await dialogo.locator('[data-revision-hallazgo="notaImposible"][data-gravedad="error"]').count() === 1, 'la nota imposible sale como error')
  ok(await dialogo.locator('[data-revision-hallazgo="notaDeUnidadEliminada"][data-gravedad="aviso"]').count() === 1, 'la nota de la unidad eliminada, como aviso')
  ok(/1 error/.test(await dialogo.locator('[data-revision-resumen]').innerText()), 'y el resumen los cuenta', await dialogo.locator('[data-revision-resumen]').innerText())

  console.log('\n3. El informe se copia y no lleva datos personales')
  await dialogo.locator('[data-revision-copiar]').click()
  await dialogo.locator('[data-revision-aviso]').waitFor({ timeout: 5000 })
  const copiado = await p.evaluate(() => navigator.clipboard.readText())
  await dialogo.locator('[data-revision-ver-texto]').click()
  const texto = await dialogo.locator('[data-revision-informe]').inputValue()
  ok(copiado === texto && texto.length > 80, 'lo copiado es el informe que se ve')
  ok(/\[Error\] .+ — 1 \(calificaciones: \d+\)/.test(texto), 'con qué, cuántas y qué filas', texto.split('\n')[3])
  ok(!/Abad|Ríos|Ana|Bello|Souto|Bruno|Casal|Vidal|Carla|6ºA/.test(texto), 'sin nombres de alumnado ni de la clase')

  console.log('\n4. En galego')
  await p.evaluate(() => localStorage.setItem('miclase.idioma', 'gl'))
  await p.reload({ waitUntil: 'networkidle' })
  await p.locator('[title*="copia de seg"]').first().click()
  await p.locator('[data-revisar-abrir]').click()
  await hecho()
  ok(/Revisar os meus datos/.test(await dialogo.innerText()), 'el diálogo sale en galego')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n❌ ${fallos} FALLO(S)` : '\n✅ REVISAR MIS DATOS FUNCIONA Y NO SACA NADA PERSONAL')
process.exit(fallos ? 1 : 0)
