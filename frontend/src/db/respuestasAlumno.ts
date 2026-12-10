/**
 * Lo que un alumno ha respondido en TODOS sus exámenes de un área, pregunta a
 * pregunta: qué se preguntaba, cuánto sacó, cuánto acierta la clase y cuánto
 * los compañeros de media parecida, y a qué criterios va cada pregunta. Y,
 * cruzando exámenes, el resumen por criterio y por aspecto: «en CE2.1 ha
 * fallado 5 de 8 preguntas en tres pruebas».
 *
 * Puro (`pruebas/respuestas-alumno.test.ts`). No calcula ninguna nota ni
 * inventa estadística: cada pregunta sale de `analizarExamen`, la misma
 * función del informe de una prueba, pasada dos veces (la clase y los de
 * media parecida).
 *
 * La comparativa depende de a QUIÉN va el documento, no del dato (decisión de
 * Luis, 10/12/2026): lo que se entrega al alumnado no compara; el informe
 * para la familia, el del docente y el acta de evaluación sí. Eso lo decide
 * aquí una sola función, `paraDestinatario`, para que la pantalla y los
 * documentos no puedan discrepar.
 */
import { analizarExamen, alumnosDeMediaParecida, MINIMO_GRUPO, type ExamenDeArea, type PreguntaAnalizada } from './analisisAlumno'

/** A quién va lo que se enseña o se imprime de un alumno. */
export const DESTINATARIOS = ['alumnado', 'familia', 'docente', 'acta'] as const
export type Destinatario = typeof DESTINATARIOS[number]

/** Acierto de un grupo en una pregunta (0-100) y de cuántos exámenes corregidos sale. */
export type AciertoDeGrupo = { pct: number; n: number }

export type RespuestaDeAlumno = {
  /** Posición del examen en la lista que se analizó, para agrupar y para abrir su informe. */
  examen: number
  titulo: string
  instrumento: string
  unidad: string | null
  numero: number
  enunciado: string
  /** Criterios a los que va la pregunta: el suyo o, si es «de todos», los del examen. */
  criterios: string[]
  /** La pregunta nombra un criterio que el examen evalúa; si no, cuenta en todos. */
  criterioPropio: boolean
  aspecto: string | null
  max: number
  obtenido: number
  /** Parte de la pregunta que consigue, 0-100. */
  pctAlumno: number
  /** Menos de la mitad de los puntos. */
  fallada: boolean
  anotada: boolean
  nivel: string | null
  clave: string | null
  /** La clase entera (con él). Null si el destinatario no la lleva. */
  clase: AciertoDeGrupo | null
  /** Los compañeros de media parecida (con él). Null si no hay o no se lleva. */
  parecidos: AciertoDeGrupo | null
  /** La falló y la mayoría de la clase la acertó. Sin clase, false. */
  falloDestacado: boolean
}

const deGrupo = (p: PreguntaAnalizada | undefined): AciertoDeGrupo | null => p ? { pct: p.pctGrupo, n: p.nGrupo } : null

/**
 * Todas las preguntas que el alumno tiene corregidas en los exámenes dados,
 * en el orden de los exámenes y de sus preguntas. Las que no le cuentan
 * (`NO_CUENTA`) no salen, como en el informe de la prueba.
 *
 * @param notasArea alumno_id → nota del área, para el grupo de media parecida
 *                  (`alumnosDeMediaParecida`); sin ella, no hay ese grupo.
 */
export function respuestasDeAlumno(
  examenes: ExamenDeArea[], alumno_id: number, notasArea?: Map<number, number | null | undefined>,
): RespuestaDeAlumno[] {
  const salida: RespuestaDeAlumno[] = []
  examenes.forEach((ex, examen) => {
    const a = analizarExamen(ex, alumno_id)
    if (!a) return
    const corregidos = ex.respuestas.filter(r => Object.keys(r.respuestas ?? {}).length).map(r => r.alumno_id)
    const parecidos = notasArea ? alumnosDeMediaParecida(alumno_id, notasArea, corregidos) : []
    const conParecidos = parecidos.length ? analizarExamen(ex, alumno_id, { solo: parecidos }) : null
    for (const p of a.preguntas) {
      const propio = p.criterio_id != null && ex.destinos.includes(p.criterio_id)
      salida.push({
        examen, titulo: a.titulo, instrumento: a.instrumento, unidad: a.unidad,
        numero: p.numero, enunciado: p.enunciado,
        criterios: propio ? [p.criterio_id!] : [...ex.destinos], criterioPropio: propio,
        aspecto: p.aspecto, max: p.max, obtenido: p.obtenido, pctAlumno: p.pctAlumno,
        fallada: p.pctAlumno < 50, anotada: p.anotada, nivel: p.nivel, clave: p.clave,
        clase: deGrupo(p),
        parecidos: deGrupo(conParecidos?.preguntas.find(x => x.numero === p.numero)),
        falloDestacado: p.falloDestacado,
      })
    }
  })
  return salida
}

/**
 * Las mismas respuestas con las comparativas que le corresponden a quien las
 * va a leer:
 * - alumnado: ninguna. Su corrección y nada más.
 * - familia: solo frente a la clase, y sin cifra si sale de menos de
 *   `MINIMO_GRUPO` exámenes (de tres se deducen los de los compañeros). El
 *   grupo de media parecida no va: son cinco compañeros.
 * - docente y acta: todas.
 */
export function paraDestinatario(respuestas: RespuestaDeAlumno[], destinatario: Destinatario): RespuestaDeAlumno[] {
  if (destinatario === 'docente' || destinatario === 'acta') return respuestas
  return respuestas.map(r => {
    const clase = destinatario === 'familia' && r.clase && r.clase.n >= MINIMO_GRUPO ? r.clase : null
    return { ...r, clase, parecidos: null, falloDestacado: clase ? r.falloDestacado : false }
  })
}

/** Puntos de acierto por debajo de la clase a partir de los cuales se señala. */
export const MARGEN_BAJO_CLASE = 20

export type ResumenDeRespuestas = {
  /** El criterio o el aspecto. Null: las preguntas sin criterio propio, que cuentan en todos. */
  clave: string | null
  preguntas: number
  falladas: number
  /** En cuántos exámenes distintos se le ha preguntado. */
  examenes: number
  /** Puntos que consigue sobre los posibles, 0-100. */
  pctAlumno: number
  /** Lo mismo para la clase y para los de media parecida; null si alguna pregunta no lo lleva. */
  pctClase: number | null
  pctParecidos: number | null
  /** Consigue menos de la mitad de los puntos. */
  flojo: boolean
  /** Queda `MARGEN_BAJO_CLASE` puntos o más por debajo de la clase. */
  bajoLaClase: boolean
}

function resumir(clave: string | null, rs: RespuestaDeAlumno[]): ResumenDeRespuestas {
  const max = rs.reduce((t, r) => t + r.max, 0)
  // Cada pregunta pesa lo que vale: el acierto es de puntos, no de preguntas.
  const ponderado = (de: (r: RespuestaDeAlumno) => number | null) =>
    !max || rs.some(r => de(r) == null) ? null : Math.round(rs.reduce((t, r) => t + de(r)! * r.max, 0) / max)
  const pctAlumno = ponderado(r => r.pctAlumno) ?? 0
  const pctClase = ponderado(r => r.clase?.pct ?? null)
  return {
    clave, preguntas: rs.length, falladas: rs.filter(r => r.fallada).length,
    examenes: new Set(rs.map(r => r.examen)).size,
    pctAlumno, pctClase, pctParecidos: ponderado(r => r.parecidos?.pct ?? null),
    flojo: pctAlumno < 50, bajoLaClase: pctClase != null && pctClase - pctAlumno >= MARGEN_BAJO_CLASE,
  }
}

function agrupar(respuestas: RespuestaDeAlumno[], claveDe: (r: RespuestaDeAlumno) => string | null): ResumenDeRespuestas[] {
  const grupos = new Map<string | null, RespuestaDeAlumno[]>()
  for (const r of respuestas) {
    const k = claveDe(r)
    grupos.set(k, [...(grupos.get(k) ?? []), r])
  }
  return [...grupos.entries()].map(([k, rs]) => resumir(k, rs))
    .sort((a, b) => (a.clave == null ? 1 : 0) - (b.clave == null ? 1 : 0) || (a.clave ?? '').localeCompare(b.clave ?? '', 'es', { numeric: true }))
}

/**
 * Por criterio, a través de todos los exámenes. Una pregunta entra en SU
 * criterio; las que no nombran ninguno (cuentan en todos los del examen) van
 * juntas al final con `clave: null`, para no inflar cada criterio con ellas.
 */
export function resumenPorCriterio(respuestas: RespuestaDeAlumno[]): ResumenDeRespuestas[] {
  return agrupar(respuestas, r => r.criterioPropio ? r.criterios[0] : null)
}

/** Por aspecto (la etiqueta libre de cada pregunta). Las preguntas sin aspecto no salen. */
export function resumenPorAspecto(respuestas: RespuestaDeAlumno[]): ResumenDeRespuestas[] {
  return agrupar(respuestas.filter(r => r.aspecto), r => r.aspecto)
}

/** Las falladas, primero las que la clase más acierta (las más suyas); sin clase, en su orden. */
export function falladasDe(respuestas: RespuestaDeAlumno[]): RespuestaDeAlumno[] {
  return respuestas.filter(r => r.fallada)
    .sort((a, b) => (b.clase?.pct ?? -1) - (a.clase?.pct ?? -1) || a.examen - b.examen || a.numero - b.numero)
}
