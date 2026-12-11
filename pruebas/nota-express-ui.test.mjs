/**
 * Modo express del panel de la casilla (dic 2026): IN · SU · BI · NT · SB y
 * una nota exacta; cada pulsación guarda y pasa al alumno siguiente, repetir
 * el calificativo quita la nota, el interruptor se recuerda en el aparato y
 * apagado vuelve la herramienta de siempre.
 *
 * Misma clase de partida que copiar-vincular: la programación gemela de
 * PROENS y tres alumnos. Lo guardado se comprueba en IndexedDB.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { navegadorChromium, elegirUnidad, irAlAlumnado } from './lib/entorno.mjs'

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
const ctx = await navegador.newContext({ viewport: { width: 1500, height: 1000 } })
const p = await ctx.newPage()
const erroresConsola = []
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
const foto = async n => p.screenshot({ path: `${TIROS}/${n}.png`, fullPage: true })

/** Notas vivas: alumno (por orden de lista) → criterio → valor. */
const notas = () => p.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('miclase_db'); r.onsuccess = () => res(r.result) })
  const leer = (tabla) => new Promise((res) => {
    const tx = db.transaction(tabla, 'readonly').objectStore(tabla).getAll()
    tx.onsuccess = () => res(tx.result.filter(r => !r.deleted_at))
  })
  const alumnos = (await leer('alumnos')).sort((a, b) => a.apellidos.localeCompare(b.apellidos))
  const cals = (await leer('calificaciones')).filter(c => c.valor != null)
  return alumnos.map(a => Object.fromEntries(
    cals.filter(c => c.alumno_id === a.id).map(c => [c.criterio_id, c.valor]).sort()))
})

const panel = p.getByRole('dialog', { name: /^Evaluar / })

try {
  console.log('\n1. Clase con programación de PROENS y tres alumnos')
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
  await p.getByPlaceholder('Pega aquí la lista de alumnado…').fill('Abad Ríos, Ana\nBello Souto, Bruno\nCasal Vidal, Carla')
  await p.getByRole('button', { name: /Analizar/ }).click()
  await p.waitForTimeout(300)
  await p.getByRole('button', { name: /Confirmar e importar/ }).click()
  await p.getByText(/3 alumnos creados/).waitFor({ timeout: 8000 })
  await p.getByRole('button', { name: 'Cerrar' }).click()

  await p.getByRole('link', { name: 'Calificador', exact: true }).click()
  // Esta suite mira la matriz por criterio; la vista por defecto es ya por instrumento.
  await p.locator('[data-vista="criterios"]').click({ timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(1500)
  await elegirUnidad(p, 1)
  await p.waitForTimeout(1200)
  await p.locator('tbody tr').first().locator('.celda-btn:not(.sin-instrumento)').first().click()
  await panel.waitFor({ timeout: 8000 })
  const criterioDe = async () => (await panel.getByText(/^CRITERIO /).textContent()).replace('CRITERIO ', '').trim()
  const origen = await criterioDe()
  const titulo = async () => (await panel.getAttribute('aria-label')) || ''
  const guardado = texto => panel.getByText(texto).waitFor({ timeout: 6000 }).then(() => true, () => false)
  const toggle = panel.locator('[data-express-toggle]')

  console.log('\n2. Encender el modo express')
  ok(await toggle.count() === 1 && (await toggle.getAttribute('aria-pressed')) === 'false', 'sin examen, el panel ofrece «Express», apagado')
  ok(await panel.locator('button.cal-5').count() === 1, 'apagado, la nota directa de siempre está a la vista')
  await toggle.click()
  ok(await panel.locator('[data-nota-express]').count() === 1, 'encendido, salen los calificativos')
  ok(await panel.locator('[data-express-calificativo]').count() === 5, 'IN · SU · BI · NT · SB')
  ok(await panel.locator('button.cal-5').count() === 0 && await panel.locator('[data-sin-herramienta]').count() === 0
    && await panel.locator('[data-diario]').count() === 0, 'y la herramienta se aparta mientras está encendido')
  await foto('nota-express-01')

  console.log('\n3. Un calificativo guarda y pasa al siguiente')
  ok(/Ana/.test(await titulo()), 'empieza por el primer alumno', await titulo())
  await panel.locator('[data-express-calificativo="NT"]').click()
  ok(await guardado(/^✅ 7\.5 guardado/), 'NT guarda un 7,5')
  await p.waitForFunction(() => /Bruno/.test(document.querySelector('[role="dialog"][aria-label^="Evaluar "]')?.getAttribute('aria-label') || ''), null, { timeout: 6000 }).catch(() => {})
  ok(/Bruno/.test(await titulo()), 'y el panel pasa solo al alumno siguiente', await titulo())
  let n = await notas()
  ok(n[0][origen] === 7.5, `Ana tiene 7,5 en ${origen}`, JSON.stringify(n[0]))

  console.log('\n4. La nota exacta')
  await panel.locator('[data-express-exacta]').fill('6,25')
  await panel.locator('[data-express-exacta]').press('Enter')
  ok(await guardado(/^✅ 6\.25 guardado/), 'una nota exacta con coma se guarda')
  await p.waitForFunction(() => /Carla/.test(document.querySelector('[role="dialog"][aria-label^="Evaluar "]')?.getAttribute('aria-label') || ''), null, { timeout: 6000 }).catch(() => {})
  ok(/Carla/.test(await titulo()), 'y pasa a la última alumna', await titulo())
  n = await notas()
  ok(n[1][origen] === 6.25, `Bruno tiene 6,25 en ${origen}`, JSON.stringify(n[1]))

  console.log('\n5. Repetir el calificativo quita la nota; en la última no se avanza')
  await panel.locator('[data-express-calificativo="SB"]').click()
  ok(await guardado(/^✅ 9\.5 guardado/), 'SB guarda un 9,5')
  ok(/Carla/.test(await titulo()), 'en la última alumna el panel se queda')
  ok((await panel.locator('[data-express-calificativo="SB"]').getAttribute('aria-pressed')) === 'true', 'el calificativo puesto se ve marcado')
  await panel.locator('[data-express-calificativo="SB"]').click()
  ok(await guardado(/^✅ Nota borrada/), 'pulsarlo otra vez borra la nota')
  n = await notas()
  ok(n[2][origen] == null, 'Carla se queda sin nota', JSON.stringify(n[2]))

  console.log('\n6. El interruptor se recuerda y se apaga')
  await p.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden', timeout: 5000 })
  await p.locator('tbody tr').first().locator('.celda-btn:not(.sin-instrumento)').first().click()
  await panel.waitFor({ timeout: 8000 })
  ok((await toggle.getAttribute('aria-pressed')) === 'true', 'al reabrir el panel sigue encendido')
  await toggle.click()
  ok(await panel.locator('[data-nota-express]').count() === 0 && await panel.locator('button.cal-5').count() === 1, 'apagado, vuelve la nota directa de siempre')

  ok(erroresConsola.length === 0, 'sin errores de página', erroresConsola.join(' | '))
} catch (e) {
  await foto('nota-express-error').catch(() => {})
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
