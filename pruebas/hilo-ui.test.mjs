/**
 * Traer de EDUmind Hilo, de punta a punta, desde la pestaña «Equipos»: se
 * abre una copia de Hilo (inventada, cifrada) y pasan a MiClase solo los
 * pares que se marcan y los equipos que se piden.
 *
 *  · un fichero que no es de Hilo se rechaza; la copia cifrada pide su
 *    contraseña y con otra no se abre;
 *  · el grupo de la clase se encuentra solo y el alumnado casa por nombre;
 *  · con los datos para agrupar apagados los pares no se pueden guardar,
 *    pero los equipos sí se proponen y se crean como un agrupamiento;
 *  · encendidos, solo los pares marcados van a la ficha, y el generador de
 *    medios grupos los ve;
 *  · de la copia no queda nada más en el aparato.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'
import { copiaHiloInventada, cifrarComoHilo, NOMBRES } from './lib/copiaHiloInventada.mjs'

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
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

const sensibles = (agrupar) => p.evaluate((agrupar) => {
  const d = { neae: false, evidencias: false, salud: false, agrupar }
  localStorage.setItem('miclase.sensibles', JSON.stringify(d))
  window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
}, agrupar)
const fichero = (nombre, obj) => ({ name: nombre, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) })
const guardado = () => p.evaluate(async () => {
  const q = await import('/src/db/localDb.ts')
  return {
    agrupamientos: (await q.db.table('agrupamientos').toArray()).filter(a => !a.deleted_at),
    alumnos: await q.db.table('alumnos').toArray(),
  }
})

try {
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const ids = await p.evaluate(async (nombres) => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({ nombre: '6ºA', etapa: 'primaria', curso: '6', comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a' })
    const alumnos = []
    for (const n of nombres) { const [nombre, apellidos] = n.split(' '); alumnos.push(await q.crearAlumno({ nombre, apellidos, neae: 0 }, g)) }
    localStorage.setItem('miclase_clase_activa', String(g))
    return { g, alumnos }
  }, NOMBRES)
  await sensibles(false)
  await p.goto(`${BASE}/grupos/${ids.g}?pestana=equipos`, { waitUntil: 'networkidle' })
  await p.locator('[data-equipos-clase]').waitFor({ timeout: 8000 })

  console.log('\n1. Abrir la copia')
  await p.locator('[data-hilo-abrir]').click()
  const d = p.locator('[data-importar-hilo]')
  await d.waitFor()
  ok((await d.locator('[data-hilo-privacidad]').innerText()).includes('no se guarda'), 'dice que el fichero no se guarda')
  await d.locator('[data-hilo-fichero]').setInputFiles(fichero('miclase.json', { version: 11, grupos: [], alumnos: [], grupo_alumnos: [] }))
  await d.locator('[data-hilo-error]').waitFor({ timeout: 5000 })
  ok(true, 'un fichero que no es de Hilo se rechaza')
  const copia = copiaHiloInventada()
  await d.locator('[data-hilo-fichero]').setInputFiles(fichero('hilo-copia.json', await cifrarComoHilo(copia, 'secreto1')))
  await d.locator('[data-hilo-cifrada]').waitFor({ timeout: 5000 })
  await d.locator('[data-hilo-contrasena]').fill('equivocada')
  await d.locator('[data-hilo-descifrar]').click()
  await d.locator('[data-hilo-error]').waitFor({ timeout: 10000 })
  ok(await d.locator('[data-hilo-casados]').count() === 0, 'con otra contraseña no se abre')
  await d.locator('[data-hilo-contrasena]').fill('secreto1')
  await d.locator('[data-hilo-descifrar]').click()
  await d.locator('[data-hilo-casados]').waitFor({ timeout: 10000 })
  ok(await d.locator('[data-hilo-casados]').getAttribute('data-hilo-casados') === '8', 'con la suya, los ocho alumnos casan por nombre')
  ok(await d.locator('[data-hilo-grupo]').inputValue() === 'g1' && await d.locator('[data-hilo-toma]').inputValue() === 't1', 'elige solo el grupo de la clase y su toma con respuestas')
  ok(await d.locator('[data-hilo-sin-casar]').count() === 0, 'sin nadie por encontrar')

  console.log('\n2. Con los datos para agrupar apagados')
  ok(await d.locator('[data-hilo-par="separar"]').count() === 2 && await d.locator('[data-hilo-par="juntar"]').count() === 3, 'propone dos «no con» y tres «junto a»')
  ok(await d.locator('[data-hilo-agrupar-apagado]').count() === 1 && await d.locator('[data-hilo-par-marcar]').first().isDisabled() && await d.locator('[data-hilo-pares-guardar]').isDisabled(),
     'los pares no se pueden marcar ni guardar, y dice por qué')
  await d.locator('[data-hilo-proponer]').click()
  await d.locator('[data-hilo-propuesta]').waitFor()
  ok(await d.locator('[data-hilo-equipo]').count() === 4 && await d.locator('[data-hilo-en]').count() === 8, 'pero sí propone cuatro equipos con los ocho')
  ok(await d.locator('[data-hilo-rechazos]').count() === 0, 'sin rechazos en el mismo equipo')
  let g = await guardado()
  ok(g.agrupamientos.length === 0, 'proponer no crea nada')
  await d.locator('[data-hilo-equipos-crear]').click()
  await d.locator('[data-hilo-dicho]').waitFor({ timeout: 5000 })
  g = await guardado()
  const nuevo = g.agrupamientos[0]
  ok(g.agrupamientos.length === 1 && nuevo.nombre === 'Hilo · Toma de novembro' && nuevo.equipos.length === 4 && nuevo.equipos.flatMap(e => e.alumnos).length === 8,
     'se crea el agrupamiento «Hilo · Toma de novembro» con cuatro equipos', nuevo?.nombre)
  const mismoEquipo = (x, y) => nuevo.equipos.some(e => e.alumnos.includes(ids.alumnos[x]) && e.alumnos.includes(ids.alumnos[y]))
  ok(mismoEquipo(0, 1) && mismoEquipo(2, 3) && mismoEquipo(4, 5), 'los que se eligen entre sí están juntos')
  ok(!mismoEquipo(3, 6) && !mismoEquipo(1, 2), 'y los rechazos, separados')
  ok(g.alumnos.every(a => !a.separar_de?.length && !a.juntar_con?.length), 'ningún par ha entrado en las fichas')

  console.log('\n3. Encendidos: solo los pares marcados van a la ficha')
  await sensibles(true)
  await d.locator('[data-hilo-agrupar-apagado]').waitFor({ state: 'detached', timeout: 5000 })
  await d.locator('[data-hilo-par="separar"] [data-hilo-par-marcar]').first().check()   // Xoel ✕ Noa
  await d.locator('[data-hilo-par="juntar"] [data-hilo-par-marcar]').first().check()    // Uxía ↔ Brais
  await d.locator('[data-hilo-pares-guardar]').click()
  await d.locator('[data-hilo-dicho]').filter({ hasText: '2 pares' }).waitFor({ timeout: 5000 })
  g = await guardado()
  const de = (i) => g.alumnos.find(a => a.id === ids.alumnos[i])
  ok((de(3).separar_de ?? []).includes(ids.alumnos[6]), 'Xoel «no con» Noa')
  ok((de(0).juntar_con ?? []).includes(ids.alumnos[1]), 'Uxía «junto a» Brais')
  const total = g.alumnos.reduce((n, a) => n + (a.separar_de?.length ?? 0) + (a.juntar_con?.length ?? 0), 0)
  ok(total === 2, 'y ninguno más', String(total))

  console.log('\n4. De la copia no queda nada más')
  const restos = await p.evaluate(async () => {
    const q = await import('/src/db/localDb.ts')
    let n = 0
    for (const t of q.db.tables) for (const fila of await t.toArray()) if (JSON.stringify(fila).includes('edumind-hilo') || JSON.stringify(fila).includes('de_alumno')) n++
    return { n, local: Object.keys(localStorage).filter(k => (localStorage.getItem(k) ?? '').includes('edumind-hilo')).length }
  })
  ok(restos.n === 0 && restos.local === 0, 'ni en la base ni en el almacenamiento del navegador')
  await p.keyboard.press('Escape')
  await d.waitFor({ state: 'detached' })

  console.log('\n5. El generador de medios grupos ve los pares traídos')
  ok((await p.locator('[data-equipos-aviso]').innerText()).includes('2 pares'), 'la pestaña dice lo último que se guardó')
  await p.locator('[data-agrupamiento] [data-medios-grupos-abrir]').first().click()
  const m = p.locator('[data-medios-grupos]')
  await m.waitFor()
  ok(await m.locator('[data-medios-par="separar"]').count() === 1 && await m.locator('[data-medios-par="juntar"]').count() === 1, 'un «no con» y un «junto a»')
  await m.locator('[data-medios-generar]').click()
  await m.locator('[data-medios-resultado]').waitFor()
  const enA = await m.locator('[data-medios-mitad="a"] [data-medios-en]').evaluateAll(ls => ls.map(l => Number(l.getAttribute('data-medios-en'))))
  ok(enA.includes(ids.alumnos[3]) !== enA.includes(ids.alumnos[6]) && enA.includes(ids.alumnos[0]) === enA.includes(ids.alumnos[1]), 'y el reparto los cumple')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  console.log('  ✗ FALLO inesperado — ' + e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
