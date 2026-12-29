/**
 * «Revisar mis datos»: las comprobaciones del test de estrés (dic 2026), para
 * que cada docente las pase sobre SUS datos sin que salgan del aparato.
 *
 * Puro: recibe las tablas tal como están en IndexedDB y devuelve hallazgos
 * con recuentos e identificadores internos de fila. NUNCA nombres, apellidos,
 * observaciones ni ningún texto escrito por el docente: el informe se puede
 * copiar y enviar, y no debe llevar datos personales. Quien añada una
 * comprobación mantiene esa regla (`revision-datos.test.ts` la vigila).
 *
 * Solo mira: no arregla nada. Cada hallazgo dice dónde se resuelve.
 */

export type Gravedad = 'error' | 'aviso'

export const COMPROBACIONES = [
  'sinSello', 'casillasDuplicadas', 'programacionDuplicada', 'notaSinInstrumento',
  'notaSinAlumno', 'diarioHuerfano', 'programacionHuerfana', 'actividadSinInstrumento',
  'examenHuerfano', 'medidaHuerfana', 'actividadFueraDeSuInstrumento', 'notaImposible',
  'notaSinUnidad', 'notaDeOtraArea', 'notaEnOtroTrimestre', 'notaDeAlumnoAjeno',
  'notaSinColumna', 'notaDeUnidadEliminada', 'alumnoSinClase', 'examenesRepetidos',
  'correccionSinExamen', 'derivadaSinRegistros', 'registrosSinNota', 'pesosNoSuman',
  'notaDirectaConActividades',
] as const
export type Comprobacion = typeof COMPROBACIONES[number]

export const GRAVEDAD: Record<Comprobacion, Gravedad> = {
  sinSello: 'error', casillasDuplicadas: 'error', programacionDuplicada: 'error', notaSinInstrumento: 'error',
  notaSinAlumno: 'error', diarioHuerfano: 'error', programacionHuerfana: 'error', actividadSinInstrumento: 'error',
  examenHuerfano: 'aviso', medidaHuerfana: 'aviso', actividadFueraDeSuInstrumento: 'error', notaImposible: 'error',
  notaSinUnidad: 'error', notaDeOtraArea: 'error', notaEnOtroTrimestre: 'aviso', notaDeAlumnoAjeno: 'aviso',
  notaSinColumna: 'aviso', notaDeUnidadEliminada: 'aviso', alumnoSinClase: 'aviso', examenesRepetidos: 'aviso',
  correccionSinExamen: 'aviso', derivadaSinRegistros: 'error', registrosSinNota: 'error', pesosNoSuman: 'aviso',
  notaDirectaConActividades: 'aviso',
}

export type Hallazgo = {
  comprobacion: Comprobacion
  gravedad: Gravedad
  /** Cuántas filas (o casillas, o áreas) están así. */
  cuantos: number
  /** Tabla de las filas de ejemplo. */
  tabla: string
  /** Hasta `MAX_EJEMPLOS` ids internos de fila: números, nunca nombres. */
  ids: number[]
}

export type Revision = {
  /** Filas vivas miradas en cada tabla. */
  revisadas: Record<string, number>
  hallazgos: Hallazgo[]
  /** Comprobaciones pasadas, con hallazgo o sin él. */
  comprobaciones: number
}

export const MAX_EJEMPLOS = 20

type Fila = Record<string, any>
export type TablasRevision = Record<string, Fila[] | undefined>

const vivo = (r: Fila) => !r.deleted_at
const BANCO = 0, SIN_UNIDAD = 0

export function revisarDatos(tablas: TablasRevision): Revision {
  const T = (n: string): Fila[] => tablas[n] ?? []
  const V = (n: string): Fila[] => T(n).filter(vivo)
  const porId = (n: string) => new Map<number, Fila>(T(n).map(r => [r.id, r]))
  const hallazgos: Hallazgo[] = []
  const anotar = (comprobacion: Comprobacion, tabla: string, filas: Fila[], cuantos = filas.length) => {
    if (!cuantos) return
    const ids = filas.map(f => f.id).filter((id): id is number => typeof id === 'number' && Number.isFinite(id)).slice(0, MAX_EJEMPLOS)
    hallazgos.push({ comprobacion, gravedad: GRAVEDAD[comprobacion], cuantos, tabla, ids })
  }
  const estaVivo = (m: Map<number, Fila>, id: unknown) => { const r = m.get(id as number); return !!r && vivo(r) }

  const I = porId('instrumentos'), U = porId('unidades'), A = porId('alumnos'), AS = porId('asignaturas'), G = porId('grupos'), R = porId('rubricas')
  const cals = V('calificaciones'), diario = V('diario'), ci = V('criterio_instrumentos'), instr = V('instrumentos')

  // ── Sellos: sin ellos una fila no sincroniza bien ──
  for (const [nombre, filas] of Object.entries(tablas)) {
    anotar('sinSello', nombre, (filas ?? []).filter(r => !Number.isInteger(r.id) || typeof r.updated_at !== 'string'))
  }

  // ── Duplicados ──
  const repetidas = (filas: Fila[], clave: (r: Fila) => string): Fila[] => {
    const m = new Map<string, Fila[]>()
    for (const r of filas) { const k = clave(r); m.set(k, [...(m.get(k) ?? []), r]) }
    // de cada clave repetida, una fila de ejemplo; el recuento es de claves
    return [...m.values()].filter(v => v.length > 1).map(v => v[0])
  }
  const claveCasilla = (c: Fila) => `${c.alumno_id}:${c.instrumento_id}:${c.criterio_id}:${c.trimestre}:${c.unidad_id}`
  anotar('casillasDuplicadas', 'calificaciones', repetidas(cals, claveCasilla))
  anotar('programacionDuplicada', 'criterio_instrumentos', repetidas(ci, r => `${r.unidad_id}:${r.criterio_id}:${r.instrumento_id}`))
  anotar('programacionDuplicada', 'unidad_criterios', repetidas(V('unidad_criterios'), r => `${r.unidad_id}:${r.criterio_id}`))

  // ── Huérfanos ──
  anotar('notaSinInstrumento', 'calificaciones', cals.filter(c => !estaVivo(I, c.instrumento_id)))
  anotar('notaSinAlumno', 'calificaciones', cals.filter(c => !estaVivo(A, c.alumno_id)))
  anotar('diarioHuerfano', 'diario', diario.filter(r => !estaVivo(I, r.instrumento_id) || !estaVivo(A, r.alumno_id)))
  anotar('programacionHuerfana', 'criterio_instrumentos', ci.filter(r => !estaVivo(U, r.unidad_id) || !estaVivo(I, r.instrumento_id)))
  anotar('programacionHuerfana', 'unidad_criterios', V('unidad_criterios').filter(r => !estaVivo(U, r.unidad_id)))
  anotar('actividadSinInstrumento', 'instrumentos', instr.filter(i => i.familia_id != null && !estaVivo(I, i.familia_id)))
  anotar('examenHuerfano', 'rubricas', V('rubricas').filter(r => r.instrumento_id !== BANCO && !estaVivo(I, r.instrumento_id)))
  anotar('medidaHuerfana', 'medidas', V('medidas').filter(m => !estaVivo(AS, m.asignatura_id) || !estaVivo(A, m.alumno_id)))

  // ── Programación: la actividad no se sale de su instrumento ──
  const asignado = new Set(ci.map(r => `${r.unidad_id}:${r.criterio_id}:${r.instrumento_id}`))
  anotar('actividadFueraDeSuInstrumento', 'criterio_instrumentos', ci.filter(r => {
    const i = I.get(r.instrumento_id)
    return !!i && vivo(i) && i.familia_id != null && estaVivo(I, i.familia_id) && !asignado.has(`${r.unidad_id}:${r.criterio_id}:${i.familia_id}`)
  }))

  // ── Notas ──
  const esNota = (v: unknown) => v == null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10)
  anotar('notaImposible', 'calificaciones', cals.filter(c => !esNota(c.valor) || ![1, 2, 3].includes(c.trimestre)))
  anotar('notaSinUnidad', 'calificaciones', cals.filter(c => typeof c.unidad_id !== 'number'))
  const conUnidad = cals.filter(c => typeof c.unidad_id === 'number' && c.unidad_id !== SIN_UNIDAD && estaVivo(I, c.instrumento_id))
  anotar('notaDeOtraArea', 'calificaciones', conUnidad.filter(c => {
    const u = U.get(c.unidad_id)
    return !!u && u.asignatura_id !== I.get(c.instrumento_id)!.asignatura_id
  }))
  const conValor = conUnidad.filter(c => c.valor != null)
  anotar('notaEnOtroTrimestre', 'calificaciones', conValor.filter(c => {
    const u = U.get(c.unidad_id)
    return !!u && vivo(u) && u.trimestre != null && u.trimestre !== c.trimestre
  }))
  anotar('notaDeUnidadEliminada', 'calificaciones', conValor.filter(c => { const u = U.get(c.unidad_id); return !u || !vivo(u) }))
  anotar('notaSinColumna', 'calificaciones', conValor.filter(c => estaVivo(U, c.unidad_id) && !asignado.has(`${c.unidad_id}:${c.criterio_id}:${c.instrumento_id}`)))
  // Un alumno dado de baja sigue teniendo su fila en la clase: no es ajeno.
  const enClase = new Set(V('grupo_alumnos').map(r => `${r.grupo_id}:${r.alumno_id}`))
  anotar('notaDeAlumnoAjeno', 'calificaciones', cals.filter(c => {
    const i = I.get(c.instrumento_id), a = i && AS.get(i.asignatura_id)
    return !!a && vivo(a) && estaVivo(A, c.alumno_id) && !enClase.has(`${a.grupo_id}:${c.alumno_id}`)
  }))

  // ── Alumnado sin clase ──
  const conClase = new Set(V('grupo_alumnos').filter(r => estaVivo(G, r.grupo_id)).map(r => r.alumno_id))
  anotar('alumnoSinClase', 'alumnos', V('alumnos').filter(a => !conClase.has(a.id)))

  // ── Exámenes ──
  const examenes = V('rubricas').filter(r => r.tipo === 'prueba' && r.instrumento_id !== BANCO && estaVivo(I, r.instrumento_id))
  anotar('examenesRepetidos', 'rubricas', repetidas(examenes, r => `${r.instrumento_id}:${r.unidad_id ?? 'general'}`))
  anotar('correccionSinExamen', 'calificaciones', cals.filter(c => c.prueba_id != null && !estaVivo(R, c.prueba_id)))

  // ── Diario: lo derivado y sus registros van juntos ──
  const criteriosDe = (r: Fila): string[] => { try { const x = JSON.parse(r.criterios_json || '[]'); return Array.isArray(x) ? x : [] } catch { return [] } }
  const conRegistros = new Set<string>()
  for (const r of diario) for (const c of criteriosDe(r)) conRegistros.add(`${r.alumno_id}:${r.instrumento_id}:${c}:${r.trimestre}:${r.unidad_id}`)
  anotar('derivadaSinRegistros', 'calificaciones', cals.filter(c => c.origen === 'diario' && c.valor != null && !conRegistros.has(claveCasilla(c))))
  const conNota = new Set(cals.filter(c => c.valor != null).map(claveCasilla))
  const sinNota = diario.filter(r => estaVivo(I, r.instrumento_id) && criteriosDe(r).some(c => !conNota.has(`${r.alumno_id}:${r.instrumento_id}:${c}:${r.trimestre}:${r.unidad_id}`)))
  anotar('registrosSinNota', 'diario', sinNota)

  // ── Pesos: los instrumentos de un área suman 100 ──
  const areasMal = V('asignaturas').filter(a => {
    const suyos = instr.filter(i => i.asignatura_id === a.id && i.familia_id == null && !i.solo_medidas)
    if (!suyos.length) return false
    const suma = suyos.reduce((s, i) => s + (typeof i.peso === 'number' && Number.isFinite(i.peso) ? i.peso : 0), 0)
    return Math.abs(suma - 100) > 0.01
  })
  anotar('pesosNoSuman', 'asignaturas', areasMal)

  // ── Notas puestas al instrumento que además tiene actividades ──
  // Cuentan como una actividad más (peso medio de las actividades). Hasta la
  // 2.18.1 contaban con un 1 fijo: donde las actividades pesan en porcentajes,
  // la nota del instrumento ha cambiado al actualizar.
  const conActividades = new Set(instr.filter(i => i.familia_id != null && !i.recuperacion && estaVivo(I, i.familia_id)).map(i => i.familia_id))
  anotar('notaDirectaConActividades', 'calificaciones', cals.filter(c => c.valor != null && conActividades.has(c.instrumento_id)))

  const revisadas: Record<string, number> = {}
  for (const [nombre, filas] of Object.entries(tablas)) { const n = (filas ?? []).filter(vivo).length; if (n) revisadas[nombre] = n }
  return { revisadas, hallazgos, comprobaciones: COMPROBACIONES.length }
}

/** Errores primero, y dentro de cada grupo lo que más filas afecta. */
export function ordenarHallazgos(h: Hallazgo[]): Hallazgo[] {
  return [...h].sort((a, b) => (a.gravedad === b.gravedad ? b.cuantos - a.cuantos : a.gravedad === 'error' ? -1 : 1))
}

/**
 * El informe en texto, para copiar. Recibe los rótulos ya traducidos; de los
 * datos solo pone recuentos, nombres de tabla e ids de fila.
 */
export function informeDeRevision(
  r: Revision,
  rotulo: (h: Hallazgo) => string,
  cabecera: { titulo: string; version: string; fecha: string; limpio: string; error: string; aviso: string; revisadas: string },
): string {
  const lineas = [`${cabecera.titulo} · ${cabecera.version} · ${cabecera.fecha}`,
    `${cabecera.revisadas}: ${Object.entries(r.revisadas).map(([t, n]) => `${t} ${n}`).join(' · ') || '0'}`, '']
  if (!r.hallazgos.length) lineas.push(cabecera.limpio)
  for (const h of ordenarHallazgos(r.hallazgos)) {
    lineas.push(`[${h.gravedad === 'error' ? cabecera.error : cabecera.aviso}] ${rotulo(h)} — ${h.cuantos} (${h.tabla}${h.ids.length ? `: ${h.ids.join(', ')}` : ''})`)
  }
  return lineas.join('\n')
}
