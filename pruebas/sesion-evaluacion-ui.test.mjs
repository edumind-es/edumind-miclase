/**
 * La sesión de evaluación de punta a punta, sobre una clase con notas de
 * verdad (pruebas/lib/sembrar.mjs): crearla desde el modelo de serie, que
 * nazca sin alumnado y con su evaluación, proponer el borrador desde las
 * notas (áreas no superadas y sus criterios más flojos, el resumen del
 * grupo), que lo escrito a mano no se pise sin pedirlo, guardarla sin que
 * entre en el historial de tutorías de cada alumno, y su acta con una fila
 * por alumno. Ver frontend/src/db/actaEvaluacion.ts.
 */
import { readFileSync, mkdirSync } from 'node:fs'
import { navegadorChromium, elegirTrimestre, aceptarConfirmaciones, rechazarSiguienteConfirmacion, enLamina } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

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
const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 }, acceptDownloads: true })
const p = await ctx.newPage()
const erroresConsola = []
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
const preguntas = []
await aceptarConfirmaciones(p, texto => preguntas.push(texto))

const editor = p.locator('[data-tutoria-editor]')
const msg = editor.locator('[data-tutoria-msg]')
const valoracion = (id) => editor.locator(`[data-valoracion="${id}"]`)

try {
  const base = await sembrarClaseConNotas(p, BASE)
  // Carla pasa a suspender el área: 2 y 4 en los dos criterios del examen
  const clase = await p.evaluate(async (base) => {
    const q = await import('/src/db/queries.ts')
    const als = await q.getAlumnosByGrupo(base.grupo)
    const carla = als.find(a => a.nombre === 'Carla')
    await q.saveCalificaciones(base.criterios.map((criterio_id, k) => ({
      alumno_id: carla.id, instrumento_id: base.examen, criterio_id, asignatura: 'ciencias_sociales',
      curso: '6', etapa: 'primaria', comunidad: 'Galicia', trimestre: base.trimestre, valor: [2, 4][k], unidad_id: base.unidad,
    })), { sinVinculos: true })
    return Object.fromEntries(als.map(a => [a.nombre, a.id]))
  }, base)

  await p.goto(BASE + '/tutorias?tipo=evaluacion', { waitUntil: 'networkidle' })
  await p.locator('[data-tutoria-nueva]').waitFor({ timeout: 8000 })
  const escrituras = []
  p.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/')) escrituras.push(`${r.method()} ${r.url()}`) })

  console.log('\n1. Una sesión de evaluación desde el modelo de serie')
  ok(await p.locator('[data-tutorias-de="sesiones"] h1').innerText() === 'Sesiones de evaluación'
     && (await p.locator('[data-tutoria-nueva]').innerText()).includes('Nueva sesión'), 'la pantalla es la de las sesiones, con su «Nueva sesión»')
  ok(await p.locator('[data-filtro-alumno], [data-filtro-tipo]').count() === 0, 'sin filtro de alumno ni de tipo')
  await p.locator('[data-tutoria-nueva]').click()
  await editor.waitFor({ timeout: 5000 })
  ok(await p.locator('[data-elegir-modelo]').count() === 0, 'con un solo modelo de evaluación no pregunta cuál')
  ok((await editor.locator('h2').first().innerText()) === 'Nueva sesión de evaluación', 'el editor se titula como sesión de evaluación')
  ok(await editor.locator('[data-sesion-evaluacion]').count() === 1 && await editor.locator('[data-tutoria-alumnos]').count() === 0,
     'pide la evaluación y no pide elegir alumnado')
  ok(await editor.locator('[data-valoracion]').count() === 3, 'trae una valoración por alumno de la clase')
  await editor.locator('[data-tutoria-fecha]').fill('2026-12-09T16:00')
  await editor.locator(`[data-evaluacion-elegir="${base.trimestre}"]`).click()
  ok(await editor.locator(`[data-evaluacion-elegir="${base.trimestre}"]`).getAttribute('aria-pressed') === 'true', 'la evaluación elegida queda marcada')

  console.log('\n2. El borrador desde las notas')
  await editor.locator('[data-borrador-proponer]').click()
  await msg.getByText(/Borrador propuesto/).waitFor({ timeout: 15000 })
  const carla = await valoracion(clase.Carla).inputValue()
  ok(/^No supera: Ciencias Sociales \(3,0\)\./.test(carla), 'Carla: el área no superada con su nota', carla.split('\n')[0])
  ok(carla.includes('criterios más flojos') && carla.includes(`${base.criterios[0]} (2,0)`) && carla.includes(`${base.criterios[1]} (4,0)`),
     'y sus dos criterios, del peor al menos malo', carla.split('\n')[1]?.slice(0, 120))
  const ana = await valoracion(clase.Ana).inputValue()
  ok(ana.startsWith('Supera todas las áreas'), 'Ana supera el área', ana.split('\n')[0])
  const general = await editor.locator('#tut-ap-general').inputValue()
  ok(general.includes('Alumnado con calificación: 3.') && /Ciencias Sociales: media \d,\d · aprueban 2 de 3 \(67 %\)\./.test(general),
     'el apartado del grupo lleva el reparto y cada área', general.replace(/\n/g, ' | '))
  ok((await msg.innerText()).includes('3 de 3') && preguntas.length === 0, 'dice para cuántos lo ha propuesto, sin preguntar si no había nada escrito', await msg.innerText())

  console.log('\n3. Lo escrito a mano no se pisa sin pedirlo')
  await valoracion(clase.Ana).fill('Texto de la tutora sobre Ana.')
  await valoracion(clase.Carla).fill('')
  await rechazarSiguienteConfirmacion(p)
  await editor.locator('[data-borrador-proponer]').click()
  await msg.getByText(/solo en lo que estaba vacío/).waitFor({ timeout: 15000 })
  ok(await valoracion(clase.Ana).inputValue() === 'Texto de la tutora sobre Ana.', 'al conservar, el texto escrito sigue')
  ok((await valoracion(clase.Carla).inputValue()).startsWith('No supera'), 'y el borrador rellena lo que estaba vacío')
  await editor.locator('[data-borrador-proponer]').click()
  await msg.getByText(/Borrador propuesto/).waitFor({ timeout: 15000 })
  ok((await valoracion(clase.Ana).inputValue()).startsWith('Supera todas'), 'al aceptar, el borrador lo sustituye')
  ok(preguntas.some(t => t.includes('Sustituir lo que ya está escrito')), 'y antes lo pregunta', preguntas.at(-1)?.slice(0, 60))
  await valoracion(clase.Ana).fill('Texto de la tutora sobre Ana.')

  console.log('\n4. Guardarla')
  await editor.locator('[data-tutoria-guardar]').click()
  await editor.getByText('Sesión de evaluación guardada en este dispositivo.').waitFor({ timeout: 5000 })
  const guardada = await p.evaluate(async (ana) => {
    const l = await import('/src/db/localDb.ts')
    const q = await import('/src/db/queries.ts')
    const t = (await l.db.tutorias.toArray()).find(x => !x.deleted_at)
    return { t, historial: (await q.getTutoriasDeAlumno(ana)).length }
  }, clase.Ana)
  ok(guardada.t?.tipo === 'evaluacion' && guardada.t?.evaluacion === String(base.trimestre) && guardada.t?.id > 1000000, 'queda como sesión de evaluación, con su evaluación')
  ok(guardada.t?.alumnos?.length === 0 && guardada.historial === 0, 'sin alumnado: no entra en el historial de tutorías de Ana')
  ok(guardada.t?.valoraciones?.length === 3 && guardada.t.valoraciones.find(v => v.alumno_id === clase.Ana)?.texto === 'Texto de la tutora sobre Ana.',
     'con las tres valoraciones, la de Ana como se escribió')

  console.log('\n5. El acta')
  const descarga = p.waitForEvent('download')
  await editor.locator('[data-tutoria-acta-guardar]').click()
  const fichero = await descarga
  const ruta = process.env.SCRATCH + '/acta-evaluacion.html'
  await fichero.saveAs(ruta)
  const acta = readFileSync(ruta, 'utf8')
  ok(acta.includes('Acta de la sesión de evaluación') && acta.includes('Valoraciones individualizadas del alumnado'), 'se titula como acta de la sesión')
  ok(['Abad Ríos, Ana', 'Bello Souto, Bruno', 'Casal Vidal, Carla'].every(n => acta.includes(n)), 'lleva una fila por alumno')
  ok(acta.includes('Texto de la tutora sobre Ana.') && acta.includes('No supera: Ciencias Sociales (3,0).') && acta.includes('aprueban 2 de 3'), 'con sus valoraciones y la del grupo')
  await editor.getByRole('button', { name: 'Cerrar' }).click()
  ok(/evaluación · /.test(await p.locator(`[data-tutoria-fila="${guardada.t.id}"]`).innerText()), 'en la lista sale con su evaluación y la clase',
     await p.locator(`[data-tutoria-fila="${guardada.t.id}"]`).innerText())
  if (await enLamina(p)) {
    await p.goto(BASE + '/tutorias', { waitUntil: 'networkidle' })
    await p.locator('[data-tutorias-lista]').waitFor({ timeout: 8000 })
    ok(await p.locator(`[data-tutoria-fila="${guardada.t.id}"]`).count() === 0, 'con Lámina, la pantalla de tutorías no lista las sesiones')
    await p.locator('[data-tutoria-nueva]').click()
    ok(await p.locator('[data-elegir-modelo] [data-modelo="serie:evaluacion"]').count() === 0
       && await p.locator('[data-elegir-modelo] [data-modelo="serie:familia"]').count() === 1, 'ni ofrece el modelo de evaluación para una tutoría')
    await p.getByRole('button', { name: 'Cancelar' }).click()
  }

  console.log('\n6. «Preparar tutoría» desde Seguimiento → Por alumno')
  await p.goto(BASE + '/seguimiento?vista=alumnado', { waitUntil: 'networkidle' })
  await elegirTrimestre(p, base.trimestre)
  const preparar = p.locator(`[data-preparar-tutoria="${clase.Carla}"]`)
  await preparar.waitFor({ timeout: 10000 })
  await preparar.click()
  await p.locator('[data-elegir-modelo]').waitFor({ timeout: 5000 })
  ok(p.url().includes(`alumno=${clase.Carla}`) && !p.url().includes('preparar'), 'lleva a las tutorías de ese alumno y pide el modelo')
  await p.locator('[data-modelo="serie:familia"]').click()
  await editor.waitFor({ timeout: 8000 })
  ok(await editor.locator(`[data-tutoria-alumno="${clase.Carla}"]`).isChecked(), 'la tutoría nace con el alumno elegido')
  const partida = await editor.locator('#tut-ap-temas').inputValue()
  ok(partida.includes('No supera: Ciencias Sociales (3,0).'), 'con el borrador de sus notas en «Temas tratados»', partida.slice(0, 120))
  ok(await editor.locator('#tut-ap-motivo').inputValue() === '', 'y el resto de apartados, en blanco')
  const cuantas = await p.evaluate(async () => (await (await import('/src/db/localDb.ts')).db.tutorias.toArray()).filter(x => !x.deleted_at).length)
  ok(cuantas === 1, 'sin guardar nada hasta pedirlo', String(cuantas))
  await editor.getByRole('button', { name: 'Cerrar' }).click()

  console.log('\n7. «Rellenar desde sus notas» desde el propio formulario de la tutoría')
  await p.goto(BASE + '/tutorias', { waitUntil: 'networkidle' })
  await p.locator('[data-tutoria-nueva]').click()
  await p.locator('[data-modelo="serie:familia"]').click()
  await editor.waitFor({ timeout: 8000 })
  const rellenar = editor.locator('[data-tutoria-rellenar]')
  ok(await rellenar.isDisabled(), 'sin alumno elegido, el botón está apagado')
  await editor.locator(`[data-tutoria-alumno="${clase.Carla}"]`).check()
  ok(await rellenar.isEnabled(), 'con un alumno, se puede pulsar')
  await rellenar.click()
  await p.waitForFunction(() => document.querySelector('#tut-ap-temas')?.value.includes('No supera'), null, { timeout: 8000 })
  const relleno = await editor.locator('#tut-ap-temas').inputValue()
  ok(relleno.includes('No supera: Ciencias Sociales (3,0).'), 'pone el borrador de sus notas en «Temas tratados»', relleno.slice(0, 120))
  await rellenar.click()
  await p.waitForTimeout(500)
  ok((await editor.locator('#tut-ap-temas').inputValue()) === relleno
     && (await editor.locator('textarea').evaluateAll(t => t.filter(x => x.value.includes('No supera')).length)) === 1,
     'pulsar otra vez no lo duplica')
  ok(await rellenar.isEnabled(), 'y sigue disponible')
  const alumnosOtro = Object.values(clase).find(id => id !== clase.Carla)
  await editor.locator(`[data-tutoria-alumno="${alumnosOtro}"]`).check()
  ok(await rellenar.isDisabled(), 'con dos alumnos, se apaga')
  const cuantas2 = await p.evaluate(async () => (await (await import('/src/db/localDb.ts')).db.tutorias.toArray()).filter(x => !x.deleted_at).length)
  ok(cuantas2 === 1, 'y no guarda nada', String(cuantas2))
  await editor.getByRole('button', { name: 'Cerrar' }).click()
  ok(escrituras.length === 0, 'y nada ha escrito en el servidor', escrituras.join(' '))
} catch (e) {
  console.error(e)
  fallos++
} finally {
  await navegador.close()
}

if (erroresConsola.length) { console.log(erroresConsola.join('\n')); fallos++ }
console.log(fallos ? `\n✗ ${fallos} fallo(s)` : '\n✓ sesión de evaluación bien')
process.exit(fallos ? 1 : 0)
