/**
 * Arreglos de la auditoría de dic 2026 que necesitan la base de verdad:
 *  · importar solo acepta copias de seguridad (un paquete de AirDrop vaciaba el aparato);
 *  · una observación se puede borrar, y no viaja a toda la clase al copiar la nota;
 *  · recuperar una unidad eliminada no devuelve lo que se había quitado antes.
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
const p = await (await navegador.newContext()).newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

try {
  const base = await sembrarClaseConNotas(p, BASE)

  console.log('\n1. Importar solo acepta una copia de seguridad')
  const r = await p.evaluate(async () => {
    const q = await import('/src/db/queries.ts'), l = await import('/src/db/localDb.ts'), sync = await import('/src/db/sync.ts')
    await sync.estrenarSincronizacionLocal('melocoton-bicicleta-42')
    const paquete = JSON.stringify((await sync.empaquetarParaOtroDispositivo()).paquete)
    const cuenta = async () => `${await l.db.grupos.count()}/${await l.db.alumnos.count()}/${await l.db.calificaciones.count()}`
    const antes = await cuenta(), out = {}
    const casos = {
      paquete, cifrada: '{"version":1,"salt":"x","iv":"y","datos":"z"}', soloVersion: '{"version":3}', hilo: '{"formato":"edumind-hilo","version":1}',
      noJson: 'hola', lista: '[1,2]', tablaRota: '{"version":11,"grupos":[],"alumnos":"x","calificaciones":[]}', filaRota: '{"version":11,"grupos":[null],"alumnos":[],"calificaciones":[]}',
    }
    for (const [n, json] of Object.entries(casos)) {
      try { await q.importarDatos(json); out[n] = 'IMPORTADO' } catch (e) { out[n] = /is not a function|Cannot read|Unexpected token/.test(e.message) ? 'error crudo: ' + e.message : 'rechazado' }
      if (await cuenta() !== antes) out[n] += ' Y HA CAMBIADO LA BASE'
    }
    // Y una copia de verdad, con una nota rota dentro, sí entra
    const copia = JSON.parse(await q.exportarDatos(l.db, { sinEvidencias: true }))
    copia.calificaciones[0].valor = 'abc'; copia.calificaciones[1].valor = '7,5'
    const ids = [copia.calificaciones[0].id, copia.calificaciones[1].id]
    await q.importarDatos(JSON.stringify(copia))
    const despues = await cuenta()
    return { out, antes, despues, rota: (await l.db.calificaciones.get(ids[0])).valor, texto: (await l.db.calificaciones.get(ids[1])).valor }
  })
  for (const [n, v] of Object.entries(r.out)) ok(v === 'rechazado', `${n}: se rechaza con un mensaje claro y sin tocar la base`, v)
  ok(r.antes === r.despues, 'una copia de verdad sí se importa', `${r.antes} → ${r.despues}`)
  ok(r.rota === null && r.texto === 7.5, 'con la nota ilegible sin valor y la escrita como texto convertida', `${r.rota} · ${r.texto}`)

  console.log('\n2. La observación se borra, y no viaja a toda la clase')
  const o = await p.evaluate(async ({ grupo, unidad, trimestre, examen, criterios }) => {
    const q = await import('/src/db/queries.ts')
    const als = await q.getAlumnosByGrupo(grupo), c = criterios[0]
    const area = { asignatura: 'ciencias_sociales', curso: '6', etapa: 'primaria', comunidad: 'Galicia' }
    const item = (alumno_id, extra) => ({ alumno_id, instrumento_id: examen, criterio_id: c, ...area, trimestre, unidad_id: unidad, ...extra })
    const obs = async a => (await q.getCalificacionUnica(a, examen, c, trimestre, unidad))?.observacion ?? null
    await q.saveCalificaciones([item(als[0].id, { valor: 4, observacion: 'Hablar con la familia' }), item(als[1].id, { valor: 7, observacion: 'La suya' })], { sinVinculos: true })
    await q.saveCalificaciones([item(als[0].id, { valor: 5 })], { sinVinculos: true })
    const seConserva = await obs(als[0].id)
    await q.copiarNotasACriterios({ instrumento_id: examen, origen: c, destinos: [c], trimestre, unidad_id: unidad, alumno_ids: als.map(a => a.id), desde_alumno_id: als[0].id, sobrescribir: true })
    const delCompanero = await obs(als[1].id), notaCompanero = (await q.getCalificacionUnica(als[1].id, examen, c, trimestre, unidad))?.valor
    await q.saveCalificaciones([item(als[0].id, { valor: 5, observacion: null })], { sinVinculos: true })
    return { seConserva, delCompanero, notaCompanero, borrada: await obs(als[0].id) }
  }, base).catch(e => ({ error: e.message }))
  ok(!o.error, 'sin excepción', o.error ?? '')
  ok(o.seConserva === 'Hablar con la familia', 'guardar una nota sin decir observación la conserva', o.seConserva)
  ok(o.notaCompanero === 5 && o.delCompanero === 'La suya', '«la misma nota a toda la clase» copia la nota y deja a cada uno su observación', `${o.notaCompanero} · ${o.delCompanero}`)
  ok(o.borrada === null, 'y una observación vaciada se borra', String(o.borrada))

  console.log('\n3. Recuperar una unidad eliminada no devuelve lo que se había quitado antes')
  const u = await p.evaluate(async ({ asig, unidad }) => {
    const q = await import('/src/db/queries.ts')
    const de = async () => (await q.getUnidades(asig)).find(x => x.id === unidad)?.criterios.map(c => c.criterio_id) ?? null
    const antes = await de(), quitado = antes[antes.length - 1]
    await q.desvincularCriterio(unidad, quitado)
    await q.eliminarUnidad(unidad)
    await q.recuperarUnidad(unidad)
    return { antes: antes.length, despues: await de(), quitado }
  }, base)
  ok(u.despues?.length === u.antes - 1 && !u.despues.includes(u.quitado), 'el criterio retirado sigue retirado', `${u.antes} → ${u.despues?.length}`)

  ok(errores.length === 0, 'sin errores de página', errores.join(' | '))
} catch (e) {
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n❌ ${fallos} FALLO(S)` : '\n✅ ARREGLOS DE LA AUDITORÍA EN PIE')
process.exit(fallos ? 1 : 0)
