/**
 * El Inicio concuerda cada cifra con su palabra: «1 alumno · 1 área», no
 * «1 alumnos · 1 áreas», con una y con dos, en castellano y en galego.
 */
import { navegadorChromium } from './lib/entorno.mjs'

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
  const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 } })
  const p = await ctx.newPage()
  p.on('pageerror', e => errores.push('PAGEERROR: ' + e.message))
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const g = await p.evaluate(async () => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({ nombre: '5ºA', etapa: 'primaria', curso: '5', comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a' })
    localStorage.setItem('miclase_clase_activa', String(g))
    return g
  })
  const anadir = (alumno, area) => p.evaluate(async ({ g, alumno, area }) => {
    const q = await import('/src/db/queries.ts')
    await q.crearAlumno({ nombre: alumno, apellidos: 'Proba', neae: 0 }, g)
    await q.crearAsignatura({ grupo_id: g, nombre: area, nombre_display: area, comunidad: 'Galicia', pesos_trimestres: JSON.stringify({ t1: 33, t2: 33, t3: 34 }) })
  }, { g, alumno, area })
  const idioma = i => p.evaluate(i => localStorage.setItem('miclase.idioma', i), i)

  const mirar = async (i, cabecera, tarjeta) => {
    await idioma(i)
    await p.reload({ waitUntil: 'networkidle' })
    const datos = p.locator('.home-clase-datos')
    await datos.filter({ hasText: cabecera }).waitFor({ timeout: 8000 }).catch(() => {})
    const texto = await datos.innerText()
    ok(texto.includes(`· ${cabecera} ·`), `${i}: «${cabecera}»`, texto)
    ok((await p.locator('.home-tarjeta-alumnos').first().innerText()).trim() === tarjeta, `${i}: la tarjeta dice «${tarjeta}»`)
  }

  console.log('\n1. Un alumno y un área')
  await anadir('Uxía', 'Matemáticas')
  await mirar('es', '1 alumno · 1 área', '1 alumno')
  await mirar('gl', '1 alumno · 1 área', '1 alumno')

  console.log('\n2. Dos y dos')
  await anadir('Brais', 'Educación Física')
  await mirar('es', '2 alumnos · 2 áreas', '2 alumnos')
  await mirar('gl', '2 alumnos · 2 áreas', '2 alumnos')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  ok(false, 'la prueba se ha caído', e.message)
} finally {
  await navegador.close()
}
console.log(fallos ? `\n✗ ${fallos} fallos` : '\n✓ El Inicio concuerda')
process.exit(fallos ? 1 : 0)
