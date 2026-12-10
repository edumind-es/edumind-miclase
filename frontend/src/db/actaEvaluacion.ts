/**
 * El borrador de una sesión de evaluación: cómo va el grupo y, de cada
 * alumno, qué áreas no supera, en cuáles destaca y, en las que no supera,
 * sus criterios más flojos. Puro (`pruebas/acta-evaluacion.test.ts`).
 *
 * No calcula ninguna nota: parte de las `NotaArea` de toda la clase en cada
 * área (las del boletín) y de `analizarAlumno`, así que lo que propone
 * coincide con «Todo el curso» y con Seguimiento → Por alumno. Lo que es
 * débil o fuerte lo decide `puntosEnPeriodo`, la misma regla de siempre.
 *
 * Son frases de plantilla, en castellano o galego: no hay IA ni traducción,
 * y cada frase se comprueba contra las notas. Es un BORRADOR para el equipo
 * docente; el docente lo corrige antes de imprimir el acta.
 *
 * Con los exámenes del área (`AreaDeSesion.examenes`) añade, por área, en qué
 * criterios y aspectos falla el alumno EN SUS PRUEBAS y cuánto acierta la
 * clase en esas mismas preguntas. Tampoco calcula nada: es
 * `respuestasDeAlumno` pasado por `paraDestinatario`, que decide qué
 * comparativa lleva cada documento (el acta, todas; lo que firma una
 * familia, solo frente a la clase y con `MINIMO_GRUPO` exámenes).
 */
import type { NotaArea } from './calculo'
import type { Medida } from './localDb'
import { analizarAlumno, puntosEnPeriodo, type Periodo, type ExamenDeArea } from './analisisAlumno'
import { respuestasDeAlumno, paraDestinatario, resumenPorCriterio, resumenPorAspecto, type ResumenDeRespuestas } from './respuestasAlumno'
import { medidasVigentes } from './medidas'

export const EVALUACIONES = ['inicial', '1', '2', '3', 'final'] as const
export type Evaluacion = typeof EVALUACIONES[number]
export const esEvaluacion = (v: unknown): v is Evaluacion => EVALUACIONES.some(e => e === v)

type Idioma = 'es' | 'gl'

export const NOMBRE_EVALUACION: Record<Idioma, Record<Evaluacion, string>> = {
  es: { inicial: 'Inicial', 1: '1.ª evaluación', 2: '2.ª evaluación', 3: '3.ª evaluación', final: 'Final' },
  gl: { inicial: 'Inicial', 1: '1.ª avaliación', 2: '2.ª avaliación', 3: '3.ª avaliación', final: 'Final' },
}

/** De qué periodo salen las notas: la inicial mira lo anotado hasta hoy en el primer trimestre. */
export function periodoDeEvaluacion(e: Evaluacion): Periodo {
  return e === 'inicial' ? '1' : e
}

/** Cuántos criterios flojos se nombran por área no superada. */
export const CRITERIOS_POR_AREA = 3
/** A cuántos caracteres se corta la descripción de un criterio. */
const LARGO_DESCRIPCION = 70
/** Cuántos criterios, y cuántos aspectos, de las pruebas se nombran por área. */
export const RESPUESTAS_POR_AREA = 3

/** Las notas de un área para toda la clase, con lo que hace falta para nombrarla. */
export type AreaDeSesion = {
  id: number
  nombre: string
  /** alumno_id → sus notas del área. */
  notas: Map<number, NotaArea>
  /** alumno_id → sus medidas en el área. */
  medidas?: Map<number, Medida[]>
  /** criterio_id → descripción del currículo. */
  descripciones?: Map<string, string>
  /**
   * Los exámenes corregidos del área (`examenesDeArea`). Sin ellos, el
   * borrador no dice nada de las pruebas. Cada uno cuenta en el trimestre de
   * su unidad (`ExamenDeArea.trimestre`); sin trimestre, en todos.
   */
  examenes?: ExamenDeArea[]
}

const T = {
  es: {
    sinNotas: 'Sin calificaciones en este periodo.',
    grupoSinNotas: 'Todavía no hay calificaciones en este periodo.',
    inicial: 'Con las calificaciones anotadas hasta hoy en el primer trimestre.',
    todas: 'Supera todas las áreas con calificación.',
    noSupera: 'No supera', destaca: 'Destaca en', bajo: 'Aprobada, pero por debajo del grupo',
    flojos: 'criterios más flojos', medidas: 'Con medidas', aci: 'adaptación curricular', refuerzo: 'refuerzo',
    en: 'en', media: 'media', aprueban: 'aprueban', de: 'de',
    pruebas: 'en las pruebas', acierto: 'de acierto', pregunta: 'pregunta', preguntas: 'preguntas',
    laClase: 'la clase', porAspecto: 'Por aspecto',
    porArea: 'Por áreas', reparto: 'Alumnado con calificación',
    cero: 'con todas las áreas superadas', una: 'con un área sin superar', dos: 'con dos', tres: 'con tres o más',
  },
  gl: {
    sinNotas: 'Sen cualificacións neste período.',
    grupoSinNotas: 'Aínda non hai cualificacións neste período.',
    inicial: 'Coas cualificacións anotadas ata hoxe no primeiro trimestre.',
    todas: 'Supera todas as áreas con cualificación.',
    noSupera: 'Non supera', destaca: 'Destaca en', bajo: 'Aprobada, pero por debaixo do grupo',
    flojos: 'criterios máis frouxos', medidas: 'Con medidas', aci: 'adaptación curricular', refuerzo: 'reforzo',
    en: 'en', media: 'media', aprueban: 'aproban', de: 'de',
    pruebas: 'nas probas', acierto: 'de acerto', pregunta: 'pregunta', preguntas: 'preguntas',
    laClase: 'a clase', porAspecto: 'Por aspecto',
    porArea: 'Por áreas', reparto: 'Alumnado con cualificación',
    cero: 'con todas as áreas superadas', una: 'cunha área sen superar', dos: 'con dúas', tres: 'con tres ou máis',
  },
} as const

const cifra = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',')
const deArea = (n: NotaArea | undefined, p: Periodo): number | null =>
  !n ? null : p === 'final' ? n.final : n.trimestres[Number(p)] ?? null

function recortar(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim()
  return t.length <= LARGO_DESCRIPCION ? t : t.slice(0, LARGO_DESCRIPCION - 1).replace(/[\s,;:.]+\S*$/, '') + '…'
}

/**
 * De un resumen de respuestas, lo que merece nombrarse: donde consigue menos
 * de la mitad de los puntos o queda claramente bajo la clase. Primero lo que
 * más lo separa de la clase; sin cifra de la clase, lo que menos acierta.
 */
function loQueFalla(resumen: ResumenDeRespuestas[]): ResumenDeRespuestas[] {
  const distancia = (r: ResumenDeRespuestas) => r.pctClase == null ? null : r.pctClase - r.pctAlumno
  return resumen.filter(r => r.clave != null && (r.flojo || r.bajoLaClase))
    .sort((a, b) => (distancia(b) ?? -Infinity) - (distancia(a) ?? -Infinity) || a.pctAlumno - b.pctAlumno)
    .slice(0, RESPUESTAS_POR_AREA)
}

export type ValoracionDeAlumno = {
  alumno_id: number
  texto: string
  /** Áreas con nota en el periodo. */
  conNota: number
  /** Áreas no superadas. */
  suspensas: number
}

export type BorradorDeSesion = {
  /** La valoración general del grupo, lista para el apartado. */
  general: string
  alumnos: ValoracionDeAlumno[]
  /** Alumnos con alguna nota en el periodo. */
  conDatos: number
}

/**
 * El borrador de la sesión.
 *
 * @param alumnos  ids del alumnado de la clase, en el orden en que se quiere
 * @param opciones `verNeae`: nombrar las medidas de atención a la diversidad.
 *                 `destinatario`: para quién es el texto ('acta' si no se
 *                 dice); decide qué cifras de la clase lleva lo de las pruebas
 */
export function borradorDeSesion(
  areas: AreaDeSesion[], alumnos: number[], evaluacion: Evaluacion, idioma: Idioma = 'es',
  opciones: { verNeae?: boolean; destinatario?: 'acta' | 'familia' } = {},
): BorradorDeSesion {
  const t = T[idioma]
  const periodo = periodoDeEvaluacion(evaluacion)
  const trimestres = periodo === 'final' ? [1, 2, 3] : [Number(periodo)]
  const enPruebas = (r: ResumenDeRespuestas) =>
    `${r.clave} ${r.pctAlumno} % ${t.acierto} ${t.en} ${r.preguntas} ${r.preguntas === 1 ? t.pregunta : t.preguntas}`
    + (r.pctClase != null ? ` (${t.laClase}, ${r.pctClase} %)` : '')

  const valoraciones: ValoracionDeAlumno[] = alumnos.map(alumno_id => {
    const suspensas: string[] = []
    const destaca: string[] = []
    const bajo: string[] = []
    const detalle: string[] = []
    const medidas: string[] = []
    let conNota = 0
    for (const area of areas) {
      if (opciones.verNeae) {
        const vigentes = trimestres.flatMap(tr => medidasVigentes(area.medidas?.get(alumno_id), tr))
        for (const tipo of ['adaptacion', 'refuerzo'] as const) {
          if (vigentes.some(m => m.tipo === tipo)) medidas.push(`${tipo === 'adaptacion' ? t.aci : t.refuerzo} ${t.en} ${area.nombre}`)
        }
      }
      const nota = deArea(area.notas.get(alumno_id), periodo)
      if (nota == null) continue
      conNota++
      const analisis = analizarAlumno(alumno_id, area.notas, area.medidas)
      const diferencia = analisis.area.periodos[periodo].diferencia
      const conCifra = `${area.nombre} (${cifra(nota)})`
      if (nota < 5) {
        suspensas.push(conCifra)
        const flojos = puntosEnPeriodo(analisis.criterios, periodo).debiles.slice(0, CRITERIOS_POR_AREA)
        if (flojos.length) {
          detalle.push(`${area.nombre} — ${t.flojos}: ${flojos.map(c => {
            const d = area.descripciones?.get(c.criterio_id)
            return `${c.criterio_id} (${cifra(c.valor)})${d ? ` ${recortar(d)}` : ''}`
          }).join('; ')}.`)
        }
      } else if (diferencia != null && diferencia >= 1) destaca.push(conCifra)
      else if (diferencia != null && diferencia <= -1) bajo.push(conCifra)
      // Sus pruebas del periodo: en qué criterios y aspectos falla, frente a la clase
      const examenes = (area.examenes ?? []).filter(e => e.trimestre == null || trimestres.includes(e.trimestre))
      if (examenes.length) {
        const respuestas = paraDestinatario(respuestasDeAlumno(examenes, alumno_id), opciones.destinatario ?? 'acta')
        const criterios = loQueFalla(resumenPorCriterio(respuestas))
        const aspectos = loQueFalla(resumenPorAspecto(respuestas))
        if (criterios.length || aspectos.length) {
          detalle.push(`${area.nombre} — ${t.pruebas}: ${[
            ...(criterios.length ? [criterios.map(enPruebas).join('; ')] : []),
            ...(aspectos.length ? [`${t.porAspecto}: ${aspectos.map(enPruebas).join('; ')}`] : []),
          ].join('. ')}.`)
        }
      }
    }
    const lineas: string[] = []
    if (!conNota) lineas.push(t.sinNotas)
    else {
      lineas.push(suspensas.length ? `${t.noSupera}: ${suspensas.join(', ')}.` : t.todas)
      lineas.push(...detalle)
      if (bajo.length) lineas.push(`${t.bajo}: ${bajo.join(', ')}.`)
      if (destaca.length) lineas.push(`${t.destaca}: ${destaca.join(', ')}.`)
    }
    if (medidas.length) lineas.push(`${t.medidas}: ${medidas.join('; ')}.`)
    return { alumno_id, texto: lineas.join('\n'), conNota, suspensas: suspensas.length }
  })

  // El grupo: cada área, y cuántos alumnos dejan áreas sin superar
  const delGrupo = new Set(alumnos)
  const porArea = areas.flatMap(area => {
    const notas = [...area.notas.entries()].filter(([id]) => delGrupo.has(id))
      .map(([, n]) => deArea(n, periodo)).filter((n): n is number => n != null)
    if (!notas.length) return []
    const aprobados = notas.filter(n => n >= 5).length
    const media = notas.reduce((a, b) => a + b, 0) / notas.length
    return [`${area.nombre}: ${t.media} ${cifra(media)} · ${t.aprueban} ${aprobados} ${t.de} ${notas.length} (${Math.round(aprobados / notas.length * 100)} %).`]
  })
  const conDatos = valoraciones.filter(v => v.conNota > 0)
  const cuantos = (f: (n: number) => boolean) => conDatos.filter(v => f(v.suspensas)).length
  const general = !conDatos.length ? t.grupoSinNotas : [
    ...(evaluacion === 'inicial' ? [t.inicial, ''] : []),
    `${t.reparto}: ${conDatos.length}. ${[
      [cuantos(n => n === 0), t.cero], [cuantos(n => n === 1), t.una], [cuantos(n => n === 2), t.dos], [cuantos(n => n >= 3), t.tres],
    ].filter(([n]) => n).map(([n, que]) => `${n} ${que}`).join('; ')}.`,
    '',
    `${t.porArea}:`,
    ...porArea,
  ].join('\n')

  return { general, alumnos: valoraciones, conDatos: conDatos.length }
}
