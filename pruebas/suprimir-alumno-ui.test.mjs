/**
 * Supresión real de un alumno (art. 17 RGPD): «Eliminar definitivamente» deja
 * todo lo suyo marcado y VACÍO en el aparato, y el otro aparato lo pierde
 * también al sincronizar. Antes solo existía «quitar de la clase», que lo
 * conservaba todo (auditoría de dic 2026).
 */
import { navegadorChromium, aceptarConfirmaciones, irAlAlumnado } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const PASS = 'melocoton-bicicleta-42'
let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra !== '' ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const navegador = await chromium.launch()
const errores = []
const pagina = async () => { const p = await (await navegador.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); p.on('pageerror', e => errores.push(e.message)); return p }
const A = await pagina(), B = await pagina()
const preguntas = []
await aceptarConfirmaciones(A, t => preguntas.push(t))

/** Todo lo que el aparato guarda, como texto: ahí no puede quedar nada suyo. */
const volcado = (p) => p.evaluate(async () => {
  const l = await import('/src/db/localDb.ts')
  const out = {}
  for (const t of [...l.TABLAS_SINC, 'sync_base']) {
    const filas = await l.db.table(t).toArray()
    out[t] = JSON.stringify(filas.map(({ blob, ...r }) => ({ ...r, _bytes: blob?.size ?? 0 })))
  }
  return out
})
const SECRETOS = /Abad|R[ií]os|SECRETO/
const empaquetar = (p) => p.evaluate(async () => (await (await import('/src/db/sync.ts')).empaquetarParaOtroDispositivo({ todasLasEvidencias: true })).paquete)
const aplicar = (p, pq) => p.evaluate(async ([pq, pass]) => {
  const sync = await import('/src/db/sync.ts')
  if (!(await sync.claveGuardada())) await sync.desbloquearPorPaquete(pass, pq)
  return (await sync.aplicarPaquete(pq)).errores
}, [pq, PASS])

try {
  const base = await sembrarClaseConNotas(A, BASE)
  await B.goto(BASE, { waitUntil: 'domcontentloaded' })

  // Ana (Abad Ríos) con de todo: ficha, evidencia, medida, tutorías, equipo y par
  const ids = await A.evaluate(async ({ grupo, asig, unidad, trimestre, examen, criterios }) => {
    const q = await import('/src/db/queries.ts'), sync = await import('/src/db/sync.ts')
    const als = await q.getAlumnosByGrupo(grupo)
    const ana = als.find(a => /Abad/.test(a.apellidos)), bruno = als.find(a => a.id !== ana.id)
    await q.actualizarAlumno(ana.id, { observaciones: 'SECRETO observación', salud: 'SECRETO alergia', contacto_familia: 'SECRETO teléfono', neae: 1 })
    await q.actualizarAlumno(bruno.id, { juntar_con: [ana.id] })
    await q.saveCalificaciones([{ alumno_id: ana.id, instrumento_id: examen, criterio_id: criterios[0], asignatura: 'ciencias_sociales', curso: '6', etapa: 'primaria', comunidad: 'Galicia', trimestre, unidad_id: unidad, valor: 4, observacion: 'SECRETO nota' }], { sinVinculos: true })
    await q.crearEvidencia({ alumno_id: ana.id, tipo: 'foto', mime: 'image/jpeg', blob: new Blob([new Uint8Array(5000)], { type: 'image/jpeg' }), descripcion: 'SECRETO foto' })
    await q.guardarMedida({ alumno_id: ana.id, asignatura_id: asig, tipo: 'refuerzo', descripcion: 'SECRETO refuerzo', pesos_json: '{}' })
    const tut = { grupo_id: grupo, fecha: '2026-12-01', tipo: 'familia', modalidad: 'presencial', asistentes: [{ nombre: 'SECRETO madre', relacion: 'madre' }], orden_dia: [], acuerdos: [], apartados: [{ clave: 'temas', titulo: 'Temas', texto: 'SECRETO acta' }] }
    await q.guardarTutoria({ ...tut, alumnos: [ana.id] })
    const compartida = await q.guardarTutoria({ ...tut, asistentes: [], apartados: [{ clave: 'temas', titulo: 'Temas', texto: 'Conflicto en el patio' }], alumnos: [ana.id, bruno.id] })
    const equipos = await q.guardarAgrupamiento({ grupo_id: grupo, nombre: 'Equipos', equipos: [{ clave: 'a', nombre: 'A', alumnos: [ana.id, bruno.id] }] })
    await sync.estrenarSincronizacionLocal('melocoton-bicicleta-42')
    return { ana: ana.id, bruno: bruno.id, compartida, equipos }
  }, base)
  await aplicar(B, await empaquetar(A))
  ok(SECRETOS.test(JSON.stringify(await volcado(B))), 'de partida, el segundo aparato tiene sus datos')

  console.log('\n1. «Eliminar definitivamente» desde la ficha')
  await irAlAlumnado(A)
  await A.locator('[title="Editar los datos del alumno"]').first().waitFor({ timeout: 10000 })
  const tarjetas = A.locator('[title="Editar los datos del alumno"]')
  for (let i = 0; i < await tarjetas.count(); i++) {
    await tarjetas.nth(i).click()
    const ficha = A.locator('[aria-label="Editar alumno"]')
    await ficha.waitFor()
    if (/Abad/.test(await ficha.locator('#ed-apellidos').inputValue())) break
    await ficha.getByRole('button', { name: 'Cancelar' }).click()
  }
  await A.locator('[data-alumno-suprimir]').click()
  await A.locator('[aria-label="Editar alumno"]').waitFor({ state: 'detached', timeout: 10000 })
  ok(preguntas.some(t => /No se puede deshacer/.test(t) && /copias de seguridad/.test(t)), 'pregunta antes, con lo que se borra y lo que no alcanza', preguntas.length)

  console.log('\n2. En el aparato no queda nada suyo')
  const va = await volcado(A)
  for (const [t, json] of Object.entries(va)) if (SECRETOS.test(json)) ok(false, `queda contenido suyo en «${t}»`, json.match(/.{0,40}(Abad|R[ií]os|SECRETO).{0,40}/)?.[0])
  ok(!SECRETOS.test(JSON.stringify(va)), 'ni nombre, ni observaciones, ni salud, ni actas, ni en la base de la fusión')
  const r = await A.evaluate(async ({ ids, base }) => {
    const q = await import('/src/db/queries.ts'), l = await import('/src/db/localDb.ts')
    const cals = (await l.db.calificaciones.where('alumno_id').equals(ids.ana).toArray())
    const ev = (await l.db.evidencias.where('alumno_id').equals(ids.ana).toArray())
    const comp = await l.db.tutorias.get(ids.compartida), eq = await l.db.agrupamientos.get(ids.equipos), bruno = await l.db.alumnos.get(ids.bruno)
    const rc = await q.getResumenCurso(base.asig)
    return { calsVivas: cals.filter(c => !c.deleted_at).length, conValor: cals.filter(c => c.valor != null).length, bytes: ev.reduce((s, e) => s + e.blob.size, 0), evVivas: ev.filter(e => !e.deleted_at).length,
      compartida: [comp.deleted_at, comp.alumnos, comp.apartados[0].texto], equipo: eq.equipos[0].alumnos, par: bruno.juntar_con, enClase: (await q.getAlumnosByGrupo(base.grupo)).length, enResumen: rc.alumnos.length,
      brunoConNota: rc.notas.get(ids.bruno).trimestres[base.trimestre] }
  }, { ids, base })
  ok(r.calsVivas === 0 && r.conValor === 0, 'sus notas quedan retiradas y sin valor', `${r.calsVivas} vivas · ${r.conValor} con valor`)
  ok(r.evVivas === 0 && r.bytes === 0, 'sus evidencias, sin contenido', `${r.bytes} bytes`)
  ok(!r.compartida[0] && r.compartida[1].length === 1 && r.compartida[1][0] === ids.bruno && r.compartida[2] === 'Conflicto en el patio', 'la tutoría compartida sigue, sin él', JSON.stringify(r.compartida))
  ok(r.equipo.length === 1 && r.equipo[0] === ids.bruno && r.par.length === 0, 'sale de su equipo y de los pares de sus compañeros')
  ok(r.enClase === 2 && r.enResumen === 2 && r.brunoConNota != null, 'la clase sigue con los otros dos y sus notas', `${r.enClase} · ${r.brunoConNota}`)

  console.log('\n3. El otro aparato lo pierde al sincronizar, y uno atrasado no lo devuelve')
  const viejo = await empaquetar(B)                      // lo que B tenía ANTES de enterarse
  const erroresB = await aplicar(B, await empaquetar(A))
  ok(erroresB.length === 0, 'el paquete se aplica sin errores', erroresB.join(' | '))
  const vb = await volcado(B)
  for (const [t, json] of Object.entries(vb)) if (SECRETOS.test(json)) ok(false, `en el otro aparato queda contenido suyo en «${t}»`, json.match(/.{0,40}(Abad|R[ií]os|SECRETO).{0,40}/)?.[0])
  ok(!SECRETOS.test(JSON.stringify(vb)), 'en el otro aparato tampoco queda nada')
  await aplicar(A, viejo)
  ok(!SECRETOS.test(JSON.stringify(await volcado(A))), 'y un paquete de antes de la supresión no lo devuelve a este')

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n❌ ${fallos} FALLO(S)` : '\n✅ UN ALUMNO SE PUEDE SUPRIMIR DE VERDAD')
process.exit(fallos ? 1 : 0)
