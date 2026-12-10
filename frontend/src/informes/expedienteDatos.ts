/**
 * Reúne lo que necesita el expediente impreso de un alumno: de cada área de
 * la clase, su nota, su análisis frente al grupo y sus respuestas; sus
 * tutorías y sus observaciones. No calcula nada: llama a lo de siempre.
 */
import type { Alumno, Asignatura, Grupo } from '@/db/localDb'
import { getResumenCurso, examenesDeArea, getTutoriasDeAlumno } from '@/db/queries'
import { analizarAlumno } from '@/db/analisisAlumno'
import { respuestasDeAlumno, type Destinatario } from '@/db/respuestasAlumno'
import { etiquetaMedida, medidasDelAlumno } from '@/db/medidas'
import { filtrarTutorias, fechaLegible, nombreTipo, nombreEstado } from '@/db/tutorias'
import type { SeccionExpediente } from '@/db/expediente'
import * as curriculo from '@/curriculo'
import type { AreaDeExpediente, DatosExpediente } from './expediente'

export async function reunirExpediente(o: {
  alumno: Alumno; grupo: Grupo; areas: Asignatura[]
  destinatario: Destinatario; secciones: SeccionExpediente[]
  /** ¿Se enseñan las medidas en este aparato? Sin esto no salen aunque se pidan. */
  verNeae: boolean
  /** Lo mismo para los datos de salud. */
  verSalud: boolean
}): Promise<DatosExpediente> {
  const id = o.alumno.id!
  const conExamenes = o.secciones.includes('respuestas')
  const areas: AreaDeExpediente[] = []
  for (const a of o.areas) {
    const [resumen, examenes, lista] = await Promise.all([
      getResumenCurso(a.id!),
      conExamenes ? examenesDeArea(a.id!) : Promise.resolve([]),
      curriculo.criterios(a.nombre, o.grupo.curso, o.grupo.etapa, a.comunidad || o.grupo.comunidad).catch(() => []) as Promise<{ id: string; descripcion: string }[]>,
    ])
    const notasArea = new Map([...(resumen?.notas ?? new Map())].map(([al, n]) => [al, n.final] as const))
    areas.push({
      nombre: a.nombre_display || a.nombre,
      nota: resumen?.notas.get(id) ?? null,
      analisis: resumen ? analizarAlumno(id, resumen.notas, resumen.medidas) : null,
      respuestas: respuestasDeAlumno(examenes, id, notasArea),
      descripciones: new Map(lista.map(c => [c.id, c.descripcion])),
      medidas: o.verNeae ? medidasDelAlumno(resumen?.medidas.get(id)).map(m => etiquetaMedida(m).texto) : [],
    })
  }
  const tutorias = o.secciones.includes('tutorias') ? filtrarTutorias(await getTutoriasDeAlumno(id)) : []
  return {
    alumno: `${o.alumno.apellidos}, ${o.alumno.nombre}`,
    clase: o.grupo.nombre, cursoEscolar: o.grupo.curso_escolar,
    destinatario: o.destinatario,
    secciones: o.secciones.filter(s => (s !== 'medidas' || o.verNeae) && (s !== 'salud' || o.verSalud)),
    areas,
    tutorias: tutorias.map(t => ({
      fecha: fechaLegible(t.fecha.slice(0, 10)), tipo: nombreTipo(t.tipo),
      acuerdos: (t.acuerdos ?? []).map(ac => ({ texto: ac.texto, estado: nombreEstado(ac.estado) })),
    })),
    observaciones: o.alumno.observaciones,
    nacimiento: o.alumno.fecha_nacimiento ? fechaLegible(o.alumno.fecha_nacimiento) : undefined,
    contacto: o.alumno.contacto_familia,
    salud: o.verSalud ? o.alumno.salud : undefined,
  }
}
