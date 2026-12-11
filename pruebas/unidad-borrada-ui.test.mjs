/**
 * Las notas de una unidad eliminada no se quedan contando a escondidas.
 *
 * Eliminar una unidad no borra sus notas (cambiar la programación no borra
 * calificaciones), y seguían entrando en la nota del área sin ninguna columna
 * que las enseñara (test de estrés, dic 2026). Ahora el Calificador lo avisa
 * y deja recuperar la unidad o hacer que esas notas dejen de contar, como
 * nota anterior.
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
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
const preguntas = []
await aceptarConfirmaciones(p, t => preguntas.push(t))

const notaDelArea = (base) => p.evaluate(async ({ asig }) => {
  const q = await import('/src/db/queries.ts')
  const rc = await q.getResumenCurso(asig)
  return rc.alumnos.map(a => rc.notas.get(a.id).trimestres[1])
}, base)
const abrirAvisos = async (base) => {
  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}`, { waitUntil: 'networkidle' })
  await p.locator('[data-avisos-toggle]').waitFor({ timeout: 10000 })
  if (!await p.locator('[data-unidades-borradas]').count()) await p.locator('[data-avisos-toggle]').click()
}

try {
  const base = await sembrarClaseConNotas(p, BASE)
  const antes = await notaDelArea(base)

  console.log('\n1. Eliminar la unidad dice lo que guarda y sus notas siguen contando')
  const datos = await p.evaluate(async ({ unidad }) => {
    const q = await import('/src/db/queries.ts')
    const d = await q.contarDatosDeUnidad(unidad)
    await q.eliminarUnidad(unidad)
    return d
  }, base)
  ok(datos.notas === 5, 'la unidad guarda las cinco notas sembradas', datos.notas)
  ok(JSON.stringify(await notaDelArea(base)) === JSON.stringify(antes), 'eliminada la unidad, la nota del área no cambia')

  console.log('\n2. El Calificador lo avisa')
  await abrirAvisos(base)
  const aviso = p.locator('[data-unidades-borradas]')
  await aviso.waitFor({ timeout: 10000 })
  ok(await aviso.locator('[data-unidad-borrada]').count() === 1, 'una fila por unidad eliminada con notas')
  ok(/5 notas/.test(await aviso.innerText()), 'con cuántas notas guarda', (await aviso.innerText()).slice(0, 120))

  console.log('\n3. «Recuperar la unidad» la devuelve con sus criterios e instrumentos')
  await aviso.locator('[data-unidad-borrada-recuperar]').click()
  await p.locator('[data-unidades-borradas]').waitFor({ state: 'detached', timeout: 10000 })
  const vuelta = await p.evaluate(async ({ asig, unidad, examen }) => {
    const q = await import('/src/db/queries.ts')
    const u = (await q.getUnidades(asig)).find(x => x.id === unidad)
    return { esta: !!u, criterios: u?.criterios.length ?? 0, delExamen: (await q.criteriosDeHijo(unidad, examen)).length }
  }, base)
  ok(vuelta.esta && vuelta.criterios > 0, 'la unidad vuelve con sus criterios', vuelta.criterios)
  ok(vuelta.delExamen === 2, 'y el examen con los dos suyos', vuelta.delExamen)

  console.log('\n4. «Que dejen de contar»: quedan como nota anterior')
  await p.evaluate(async ({ unidad }) => (await import('/src/db/queries.ts')).eliminarUnidad(unidad), base)
  await abrirAvisos(base)
  await p.locator('[data-unidad-borrada-quitar]').click()
  await p.locator('[data-unidades-borradas]').waitFor({ state: 'detached', timeout: 10000 })
  ok(preguntas.some(t => /dejen de contar/.test(t)), 'pregunta antes')
  const despues = await notaDelArea(base)
  ok(despues.every(n => n == null), 'el área se queda sin nota en el trimestre (eran sus únicas notas)', JSON.stringify(despues))
  const filas = await p.evaluate(async ({ unidad }) => {
    const l = await import('/src/db/localDb.ts')
    const cs = (await l.db.calificaciones.toArray()).filter(c => c.unidad_id === unidad && !c.deleted_at)
    return { vivas: cs.length, conValor: cs.filter(c => c.valor != null).length, fantasmas: cs.filter(c => c.valor_anterior != null).length }
  }, base)
  ok(filas.vivas === 5 && filas.conValor === 0 && filas.fantasmas === 5, 'las cinco siguen guardadas como nota anterior', JSON.stringify(filas))

  console.log('\n5. Borrar la clase no deja vivos a su alumnado ni sus medidas')
  const restos = await p.evaluate(async ({ grupo, asig }) => {
    const q = await import('/src/db/queries.ts'), l = await import('/src/db/localDb.ts')
    const als = await q.getAlumnosByGrupo(grupo)
    // Un alumno que también está en otra clase tiene que quedarse.
    const otra = await q.crearGrupo({ nombre: '6ºB', etapa: 'primaria', curso: '6', comunidad: 'Galicia', curso_escolar: '2026-27', docente_id: 1, color: '#000000' })
    await l.db.grupo_alumnos.add({ id: 987654321, grupo_id: otra, alumno_id: als[0].id, activo: 1, fecha_alta: '2026-09-01', updated_at: '2026-09-01T00:00:00.000Z', deleted_at: null })
    await q.guardarMedida({ alumno_id: als[1].id, asignatura_id: asig, tipo: 'refuerzo', descripcion: 'Refuerzo', pesos_json: '{}' })
    await q.eliminarGrupo(grupo)
    const vivos = async t => (await l.db.table(t).toArray()).filter(r => !r.deleted_at)
    return { alumnos: (await vivos('alumnos')).map(a => a.id), elQueSeQueda: als[0].id, medidas: (await vivos('medidas')).length, enLaOtra: (await q.getAlumnosByGrupo(otra)).length }
  }, base)
  ok(restos.alumnos.length === 1 && restos.alumnos[0] === restos.elQueSeQueda, 'solo queda el alumno que está en otra clase', restos.alumnos.length)
  ok(restos.enLaOtra === 1, 'y sigue en ella')
  ok(restos.medidas === 0, 'las medidas de sus áreas se retiran', restos.medidas)

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}

console.log(fallos ? `\n❌ ${fallos} FALLO(S)` : '\n✅ BORRAR UNA UNIDAD O UNA CLASE NO DEJA NADA A ESCONDIDAS')
process.exit(fallos ? 1 : 0)
