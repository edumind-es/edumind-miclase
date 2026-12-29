/**
 * Medios grupos equilibrados desde la pestaña «Equipos»: el generador
 * adaptado del programa de David Cordones (`db/mediosGrupos.ts`).
 *
 * Lo que se vigila: que la cita de su autoría, con enlace a su programa y a
 * su repositorio, esté a la vista en la pestaña y en el diálogo; que con los
 * datos para agrupar apagados (de serie) el diálogo lo diga, no ofrezca sexo
 * ni autonomía y aun así reparta en dos mitades parejas; que nada se guarde
 * hasta «Usar este reparto»; y que, encendidos, sexo y pares se escriban en
 * la ficha del alumno, el reparto los cumpla y lo imposible se avise.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH, { recursive: true })

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 } })
const p = await ctx.newPage()
const erroresConsola = []
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
const preguntas = []
await aceptarConfirmaciones(p, t => preguntas.push(t))

const agrupamientos = () => p.evaluate(async () => {
  const q = await import('/src/db/localDb.ts')
  return (await q.db.table('agrupamientos').toArray()).filter(a => !a.deleted_at)
})
const alumno = (id) => p.evaluate(async (id) => {
  const q = await import('/src/db/localDb.ts')
  return q.db.table('alumnos').get(id)
}, id)
const hasta = async (leer, cond) => {
  let v = await leer()
  for (let i = 0; i < 20 && !cond(v); i++) { await p.waitForTimeout(200); v = await leer() }
  return v
}

try {
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const ids = await p.evaluate(async () => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({
      nombre: '6ºA', etapa: 'primaria', curso: '6',
      comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a',
    })
    const nombres = [['Uxía', 'Ferreiro'], ['Brais', 'Outeiro'], ['Antía', 'Lois'], ['Xoel', 'Varela'],
      ['Iria', 'Castro'], ['Martiño', 'Rey'], ['Noa', 'Souto'], ['Roi', 'Pazos']]
    const alumnos = []
    for (const [nombre, apellidos] of nombres) alumnos.push(await q.crearAlumno({ nombre, apellidos, neae: 0 }, g))
    localStorage.setItem('miclase_clase_activa', String(g))
    return { g, alumnos }
  })
  await p.goto(`${BASE}/grupos/${ids.g}?pestana=equipos`, { waitUntil: 'networkidle' })
  await p.locator('[data-equipos-clase]').waitFor({ timeout: 8000 })
  await p.locator('[data-agrupamiento-nuevo]').click()
  const tarjeta = p.locator('[data-agrupamiento]').first()
  await tarjeta.waitFor({ timeout: 5000 })

  console.log('\n1. La autoría de David Cordones, a la vista')
  const citaPestana = p.locator('[data-equipos-clase] > [data-credito-medios-grupos]')
  ok(await citaPestana.count() === 1 && (await citaPestana.innerText()).includes('David Cordones'), 'la pestaña cita a David Cordones')
  await tarjeta.locator('[data-medios-grupos-abrir]').click()
  const dialogo = p.locator('[data-medios-grupos]')
  await dialogo.waitFor({ timeout: 5000 })
  const cita = dialogo.locator('[data-credito-medios-grupos]')
  const enlaces = await cita.locator('a').evaluateAll(as => as.map(a => a.getAttribute('href')))
  ok((await cita.innerText()).includes('David Cordones'), 'el diálogo también')
  ok(enlaces.includes('https://elcordones.github.io/generador-mitjos-grups/'), 'con enlace a su programa')
  ok(enlaces.includes('https://github.com/elcordones/generador-mitjos-grups'), 'y a su repositorio')
  ok(enlaces.some(h => h.includes('agpl-3.0')), 'y a su licencia')
  ok(enlaces.includes('https://github.com/elCordones') && (await cita.innerText()).includes('(elCordones)'), 'y a su perfil, como la cita de AulaMap')
  ok((await cita.innerText()).includes('Generador de Medios Grupos'), 'con el nombre del programa en castellano', await cita.innerText())
  const ponerIdioma = i => p.evaluate(async i => (await import('/src/i18n/index.ts')).fijarIdioma(i), i)
  await ponerIdioma('gl')
  await cita.filter({ hasText: 'Xerador de Medios Grupos' }).waitFor({ timeout: 5000 }).catch(() => {})
  ok((await cita.innerText()).includes('Xerador de Medios Grupos, de David Cordones (elCordones)'), 'y en galego, el suyo', await cita.innerText())
  await ponerIdioma('es')

  console.log('\n2. Con los datos para agrupar apagados')
  ok(await dialogo.locator('[data-medios-apagado]').count() === 1, 'lo dice')
  ok(await dialogo.locator('[data-medios-datos]').count() === 0 && await dialogo.locator('[data-medios-pares]').count() === 0,
     'no ofrece sexo, autonomía ni pares')
  await dialogo.locator('[data-medios-generar]').click()
  await dialogo.locator('[data-medios-resultado]').waitFor({ timeout: 5000 })
  ok(await dialogo.locator('[data-medios-mitad="a"] [data-medios-en]').count() === 4
    && await dialogo.locator('[data-medios-mitad="b"] [data-medios-en]').count() === 4, 'propone dos mitades de cuatro')
  let f = await agrupamientos()
  ok(f[0].equipos.length === 4 && f[0].equipos.every(e => e.alumnos.length === 0), 'proponer no guarda nada')
  await dialogo.locator('[data-medios-usar]').click()
  f = await hasta(agrupamientos, x => x[0].equipos.length === 2)
  ok(f[0].equipos.length === 2 && f[0].equipos.every(e => e.alumnos.length === 4), 'usar el reparto deja dos grupos de cuatro',
     JSON.stringify(f[0].equipos.map(e => e.alumnos.length)))
  ok(f[0].equipos[0].nombre === 'Grupo A' && f[0].equipos[1].nombre === 'Grupo B', 'llamados Grupo A y Grupo B')
  ok(preguntas.some(t => t.includes('Sustituye a los 4 equipos')), 'y antes pregunta, porque sustituye a los equipos que había')
  ok(await p.locator('[data-medios-grupos]').count() === 0, 'el diálogo se cierra')

  console.log('\n3. Encendidos: sexo y pares en la ficha, y el reparto los cumple')
  await p.evaluate(() => {
    const d = { neae: false, evidencias: false, salud: false, agrupar: true }
    localStorage.setItem('miclase.sensibles', JSON.stringify(d))
    window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
  })
  await tarjeta.locator('[data-medios-grupos-abrir]').click()
  await dialogo.locator('[data-medios-datos]').waitFor({ timeout: 5000 })
  ok(await dialogo.locator('[data-medios-apagado]').count() === 0, 'ya no avisa de que están apagados')
  // Cuatro niñas y cuatro niños
  for (let i = 0; i < ids.alumnos.length; i++) {
    await dialogo.locator(`[data-medios-alumno="${ids.alumnos[i]}"] [data-medios-sexo]`).selectOption(i % 2 ? 'M' : 'F')
  }
  await dialogo.locator(`[data-medios-alumno="${ids.alumnos[0]}"] [data-medios-autonomia]`).selectOption('referente')
  const a0 = await hasta(() => alumno(ids.alumnos[0]), a => a.autonomia === 'referente')
  ok(a0.sexo === 'F' && a0.autonomia === 'referente', 'sexo y autonomía quedan en la ficha del alumno', JSON.stringify({ sexo: a0.sexo, autonomia: a0.autonomia }))
  // Uxía (0) no con Antía (2): las dos son niñas
  await dialogo.locator('[data-medios-par-uno]').selectOption(String(ids.alumnos[0]))
  await dialogo.locator('[data-medios-par-otro]').selectOption(String(ids.alumnos[2]))
  await dialogo.locator('[data-medios-par-anadir]').click()
  await dialogo.locator('[data-medios-par="separar"]').waitFor({ timeout: 5000 })
  ok(((await alumno(ids.alumnos[0])).separar_de ?? []).includes(ids.alumnos[2]), 'el par «no con» queda en la ficha')
  await dialogo.locator('[data-medios-generar]').click()
  await dialogo.locator('[data-medios-resultado]').waitFor({ timeout: 5000 })
  const enA = await dialogo.locator('[data-medios-mitad="a"] [data-medios-en]').evaluateAll(ls => ls.map(l => Number(l.getAttribute('data-medios-en'))))
  ok(enA.includes(ids.alumnos[0]) !== enA.includes(ids.alumnos[2]), 'las dos separadas van en mitades distintas')
  const cuentaA = await dialogo.locator('[data-medios-mitad="a"] [data-medios-cuenta]').innerText()
  ok(cuentaA.includes('2 niña') && cuentaA.includes('2 niño'), 'cada mitad lleva dos niñas y dos niños', cuentaA)
  ok(await dialogo.locator('[data-medios-conflictos]').count() === 0, 'sin pares incumplidos')

  console.log('\n4. Lo imposible se avisa')
  for (const [x, y] of [[2, 4], [4, 0]]) {
    await dialogo.locator('[data-medios-par-uno]').selectOption(String(ids.alumnos[x]))
    await dialogo.locator('[data-medios-par-otro]').selectOption(String(ids.alumnos[y]))
    await dialogo.locator('[data-medios-par-anadir]').click()
    await p.waitForTimeout(300)
  }
  ok(await dialogo.locator('[data-medios-par="separar"]').count() === 3, 'tres pares «no con»')
  await dialogo.locator('[data-medios-generar]').click()
  await dialogo.locator('[data-medios-imposible]').waitFor({ timeout: 5000 })
  ok((await dialogo.locator('[data-medios-imposible]').innerText()).includes('Uxía'), 'tres que no pueden coincidir dos a dos: lo dice con sus nombres')
  await dialogo.locator('[data-medios-par-quitar]').first().click()
  await hasta(() => dialogo.locator('[data-medios-par="separar"]').count(), n => n === 2)
  ok(await dialogo.locator('[data-medios-par="separar"]').count() === 2, 'un par se puede quitar')

  console.log('\n5. Apagar esconde, no borra')
  await p.evaluate(() => {
    const d = { neae: false, evidencias: false, salud: false, agrupar: false }
    localStorage.setItem('miclase.sensibles', JSON.stringify(d))
    window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
  })
  await dialogo.locator('[data-medios-apagado]').waitFor({ timeout: 5000 })
  ok(await dialogo.locator('[data-medios-datos]').count() === 0, 'el diálogo deja de enseñar los datos')
  ok((await alumno(ids.alumnos[0])).sexo === 'F', 'y lo guardado se conserva')

  ok(erroresConsola.length === 0, 'sin errores de página', erroresConsola.join(' | '))
} catch (e) {
  console.log('  ✗ FALLO inesperado — ' + e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
