/**
 * «Revisar mis datos»: cada comprobación encuentra lo suyo, una base sana no
 * da nada y el informe no lleva ningún dato personal.
 */
import { revisarDatos, informeDeRevision, ordenarHallazgos, COMPROBACIONES, GRAVEDAD, type TablasRevision } from '../frontend/src/db/revisionDatos'

let fallos = 0
const ok = (c: boolean, m: string, extra: unknown = '') => {
  console.log(`${c ? '  ✓' : '  ✗ FALLO'} ${m}${extra !== '' ? ' — ' + String(extra) : ''}`)
  if (!c) fallos++
}
const S = '2026-12-11T10:00:00.000Z'
const f = (o: Record<string, unknown>) => ({ updated_at: S, deleted_at: null, ...o })

/** Una clase sana: dos alumnos, un área, un instrumento con una actividad, una unidad con un criterio. */
const sana = (): Record<string, any[]> => ({
  grupos: [f({ id: 1, nombre: 'CLASE-SECRETA' })],
  alumnos: [f({ id: 10, nombre: 'NOMBRE-SECRETO', apellidos: 'APELLIDO-SECRETO' }), f({ id: 11, nombre: 'Otro', apellidos: 'Más' })],
  grupo_alumnos: [f({ id: 20, grupo_id: 1, alumno_id: 10, activo: 1 }), f({ id: 21, grupo_id: 1, alumno_id: 11, activo: 0 })],
  asignaturas: [f({ id: 30, grupo_id: 1, nombre: 'matematicas' })],
  instrumentos: [f({ id: 40, asignatura_id: 30, nombre: 'Proba', tipo: 'prueba-escrita', peso: 100 }), f({ id: 41, asignatura_id: 30, familia_id: 40, nombre: 'Examen', tipo: 'prueba-escrita', peso: 1 }),
    f({ id: 42, asignatura_id: 30, nombre: 'Propio', tipo: 'observacion', peso: 50, solo_medidas: 1 })],
  unidades: [f({ id: 50, asignatura_id: 30, nombre: 'UD1', trimestre: 1 })],
  unidad_criterios: [f({ id: 60, unidad_id: 50, criterio_id: 'CE1.1' })],
  criterio_instrumentos: [f({ id: 70, unidad_id: 50, criterio_id: 'CE1.1', instrumento_id: 40 }), f({ id: 71, unidad_id: 50, criterio_id: 'CE1.1', instrumento_id: 41 })],
  rubricas: [f({ id: 80, instrumento_id: 41, unidad_id: 50, tipo: 'prueba' }), f({ id: 81, instrumento_id: 0, tipo: 'prueba' }), f({ id: 82, instrumento_id: 0, tipo: 'prueba' })],
  calificaciones: [f({ id: 90, alumno_id: 10, instrumento_id: 41, criterio_id: 'CE1.1', trimestre: 1, unidad_id: 50, valor: 7, prueba_id: 80, observacion: 'OBSERVACION-SECRETA' }),
    f({ id: 91, alumno_id: 11, instrumento_id: 41, criterio_id: 'CE1.1', trimestre: 1, unidad_id: 50, valor: null })],
  diario: [], medidas: [],
})
const de = (t: TablasRevision) => revisarDatos(t).hallazgos
const solo = (t: TablasRevision, c: string) => { const h = de(t); return h.length === 1 && h[0].comprobacion === c ? h[0] : null }

console.log('\n1. Una base sana no da nada')
{
  const r = revisarDatos(sana())
  ok(r.hallazgos.length === 0, 'cero hallazgos', JSON.stringify(r.hallazgos))
  ok(r.revisadas.calificaciones === 2 && r.comprobaciones === COMPROBACIONES.length, 'y dice cuánto ha mirado')
  ok(COMPROBACIONES.every(c => GRAVEDAD[c] === 'error' || GRAVEDAD[c] === 'aviso'), 'cada comprobación tiene su gravedad')
}

console.log('\n2. Cada defecto, su hallazgo')
{
  const casos: [string, (t: Record<string, any[]>) => void, number?][] = [
    ['sinSello', t => { delete t.unidades[0].updated_at }],
    ['casillasDuplicadas', t => { t.calificaciones.push({ ...t.calificaciones[0], id: 99 }) }],
    ['programacionDuplicada', t => { t.criterio_instrumentos.push({ ...t.criterio_instrumentos[0], id: 79 }) }],
    ['notaSinAlumno', t => { t.calificaciones[1].alumno_id = 555 }],
    ['actividadFueraDeSuInstrumento', t => { t.criterio_instrumentos[0].deleted_at = S }],
    ['notaImposible', t => { t.calificaciones[0].valor = 11 }],
    ['notaImposible', t => { t.calificaciones[0].valor = '7' }],
    ['notaImposible', t => { t.calificaciones[1].trimestre = 7 }],
    ['notaSinUnidad', t => { delete t.calificaciones[1].unidad_id }],
    ['notaEnOtroTrimestre', t => { t.calificaciones[0].trimestre = 2 }],
    ['alumnoSinClase', t => { t.alumnos.push(f({ id: 12, nombre: 'X', apellidos: 'Y' })) }],
    ['examenesRepetidos', t => { t.rubricas.push(f({ id: 83, instrumento_id: 41, unidad_id: 50, tipo: 'prueba' })) }],
    ['correccionSinExamen', t => { t.rubricas[0].deleted_at = S }],
    ['derivadaSinRegistros', t => { t.calificaciones[0].origen = 'diario' }],
    ['registrosSinNota', t => { t.diario.push(f({ id: 100, alumno_id: 11, instrumento_id: 41, trimestre: 1, unidad_id: 50, criterios_json: '["CE1.1"]' })) }],
    ['pesosNoSuman', t => { t.instrumentos[0].peso = 80 }],
    ['medidaHuerfana', t => { t.medidas.push(f({ id: 110, alumno_id: 10, asignatura_id: 999 })) }],
    ['notaDirectaConActividades', t => { t.calificaciones.push(f({ id: 96, alumno_id: 11, instrumento_id: 40, criterio_id: 'CE1.1', trimestre: 1, unidad_id: 50, valor: 4 })) }],
  ]
  for (const [esperado, romper] of casos) {
    const t = sana(); romper(t)
    const h = solo(t, esperado)
    ok(!!h && h.cuantos === 1, esperado, JSON.stringify(de(t).map(x => `${x.comprobacion}×${x.cuantos}`)))
  }
  // Lo que arrastra a otros: se mira que esté el suyo
  const tiene = (romper: (t: Record<string, any[]>) => void, c: string) => { const t = sana(); romper(t); return de(t).some(h => h.comprobacion === c) }
  ok(tiene(t => { t.instrumentos[1].deleted_at = S }, 'notaSinInstrumento'), 'notaSinInstrumento')
  ok(tiene(t => { t.instrumentos[0].deleted_at = S }, 'actividadSinInstrumento'), 'actividadSinInstrumento')
  ok(tiene(t => { t.unidades[0].deleted_at = S }, 'notaDeUnidadEliminada'), 'notaDeUnidadEliminada')
  ok(tiene(t => { t.unidades[0].deleted_at = S }, 'programacionHuerfana'), 'programacionHuerfana')
  ok(tiene(t => { t.criterio_instrumentos[1].deleted_at = S }, 'notaSinColumna'), 'notaSinColumna')
  ok(tiene(t => { t.grupo_alumnos[0].deleted_at = S }, 'notaDeAlumnoAjeno'), 'notaDeAlumnoAjeno')
  ok(tiene(t => { t.unidades.push(f({ id: 51, asignatura_id: 31 })); t.calificaciones[0].unidad_id = 51 }, 'notaDeOtraArea'), 'notaDeOtraArea')
  ok(tiene(t => { t.instrumentos[1].deleted_at = S }, 'examenHuerfano'), 'examenHuerfano')
}

console.log('\n3. Lo que NO es un defecto')
{
  const t = sana()
  ok(!de(t).some(h => h.comprobacion === 'notaDeAlumnoAjeno'), 'un alumno dado de baja no es ajeno a su clase')
  ok(!de(t).some(h => h.comprobacion === 'examenesRepetidos' || h.comprobacion === 'examenHuerfano'), 'los exámenes del banco no son repetidos ni huérfanos')
  t.calificaciones.push(f({ id: 95, alumno_id: 10, instrumento_id: 41, criterio_id: 'CE9.9', trimestre: 1, unidad_id: 0, valor: 5 }))
  ok(de(t).length === 0, 'una nota de un área sin unidades (cajón 0) no es una nota sin columna', JSON.stringify(de(t)))
}

console.log('\n4. El informe: recuentos e ids, ningún dato personal')
{
  const t = sana()
  t.calificaciones[0].valor = 11
  t.alumnos.push(f({ id: 12, nombre: 'NOMBRE-SECRETO', apellidos: 'APELLIDO-SECRETO' }))
  const r = revisarDatos(t)
  const texto = informeDeRevision(r, h => h.comprobacion, { titulo: 'Revisión', version: '9.9.9', fecha: 'hoy', limpio: 'Nada', error: 'ERROR', aviso: 'aviso', revisadas: 'Filas' })
  ok(!/SECRET/.test(JSON.stringify(r)), 'el resultado no lleva nombres, clase ni observaciones')
  ok(!/SECRET/.test(texto), 'el texto para copiar tampoco')
  ok(/\[ERROR\] notaImposible — 1 \(calificaciones: 90\)/.test(texto), 'dice qué, cuántas y qué filas', texto)
  ok(ordenarHallazgos(r.hallazgos)[0].gravedad === 'error', 'los errores van primero')
  ok(/Nada/.test(informeDeRevision(revisarDatos(sana()), h => h.comprobacion, { titulo: 'R', version: 'v', fecha: 'f', limpio: 'Nada', error: 'E', aviso: 'a', revisadas: 'F' })), 'y una base sana lo dice')
  const muchas = sana(); for (let i = 0; i < 60; i++) muchas.alumnos.push(f({ id: 200 + i }))
  ok(revisarDatos(muchas).hallazgos[0].ids.length === 20 && revisarDatos(muchas).hallazgos[0].cuantos === 60, 'con muchas filas, veinte de ejemplo y el recuento entero')
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
