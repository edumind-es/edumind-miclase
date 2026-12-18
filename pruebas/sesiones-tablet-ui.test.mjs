/**
 * Pase de lista en tablet: con el iPad en vertical (820 × 1180) la columna
 * del pase de lista se estrechaba y «Todos R» se salía de la tarjeta. Se
 * comprueba en vertical, en horizontal y en escritorio que los cuatro botones
 * «Todos …» quedan dentro de su tarjeta y miden al menos 44 px de alto.
 */
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const errores = []
try {
  const ctx = await navegador.newContext({ viewport: { width: 820, height: 1180 } })
  const p = await ctx.newPage()
  p.on('pageerror', e => errores.push('PAGEERROR: ' + e.message))
  await aceptarConfirmaciones(p)
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  await p.evaluate(async () => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({ nombre: '6ºA', etapa: 'primaria', curso: '6', comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a' })
    for (const [n, a] of [['Uxía', 'Ferreiro'], ['Brais', 'Outeiro'], ['Antía', 'Vidal']]) await q.crearAlumno({ nombre: n, apellidos: a, neae: 0 }, g)
    await q.crearSesion({ grupo_id: g, fecha: '2026-12-18', tipo: 'clase' })
    localStorage.setItem('miclase_clase_activa', String(g))
  })

  // Lámina con su menú plegado o fijado ancho, y el aspecto de siempre, con su menú lateral
  const marcos = [
    ['Lámina', { 'miclase.aspecto': 'lamina' }],
    ['Lámina con el menú ancho', { 'miclase.aspecto': 'lamina', 'miclase.marco.menu': 'ancho' }],
    ['aspecto de siempre', { 'miclase.aspecto': 'clasico' }],
  ]
  const tamanos = [[820, 1180, 'iPad en vertical'], [1180, 820, 'iPad en horizontal'], [1440, 900, 'escritorio']]
  for (const [marco, ajustes] of marcos) for (const [ancho, alto, nombre] of tamanos) {
    console.log(`\n${marco} · ${nombre} (${ancho} × ${alto})`)
    await p.evaluate((a) => { localStorage.removeItem('miclase.marco.menu'); for (const [k, v] of Object.entries(a)) localStorage.setItem(k, v) }, ajustes)
    await p.setViewportSize({ width: ancho, height: alto })
    await p.goto(BASE + '/sesiones', { waitUntil: 'networkidle' })
    await p.locator('[aria-current][role="button"]').filter({ hasText: /18/ }).first().click()
    const grupoBotones = p.locator('[data-marcar-todos]')
    await grupoBotones.waitFor({ timeout: 8000 })
    const medidas = await grupoBotones.evaluate((g) => {
      const tarjeta = g.closest('.card').getBoundingClientRect()
      return [...g.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect()
        return { texto: b.textContent.trim(), dentro: r.left >= tarjeta.left - 0.5 && r.right <= tarjeta.right + 0.5, alto: r.height }
      })
    })
    ok(medidas.length === 4, 'los cuatro botones «Todos …»', medidas.map(m => m.texto).join(' · '))
    const fuera = medidas.filter(m => !m.dentro)
    ok(fuera.length === 0, 'ninguno se sale de su tarjeta', fuera.map(m => m.texto).join(' · '))
    const bajos = medidas.filter(m => m.alto < 44)
    ok(bajos.length === 0, 'todos miden 44 px o más', bajos.map(m => `${m.texto} ${m.alto}px`).join(' · '))
  }
  await ctx.close()
} catch (e) {
  console.error(e)
  fallos++
} finally {
  await navegador.close()
}

if (errores.length) { console.log(errores.join('\n')); fallos++ }
console.log(fallos ? `\n✗ ${fallos} fallo(s)` : '\n✓ pase de lista en tablet bien')
process.exit(fallos ? 1 : 0)
