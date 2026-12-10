/**
 * Lo que el borrador de una sesión de evaluación necesita de la clase: las
 * notas de cada alumno en cada área, sus medidas y la descripción de los
 * criterios, y los exámenes corregidos de cada área. No calcula nada por su cuenta: son las notas del boletín
 * (`reunirDatosGrupo` + `notasDeAlumno`). El borrador en sí es puro
 * (`db/actaEvaluacion.ts`).
 */
import { reunirDatosGrupo, notasDeAlumno } from './datos'
import { examenesDeArea } from '@/db/queries'
import type { AreaDeSesion } from '@/db/actaEvaluacion'
import type { NotaArea } from '@/db/calculo'
import type { Medida } from '@/db/localDb'

export async function areasDeSesion(grupoId: number): Promise<AreaDeSesion[]> {
  const datos = await reunirDatosGrupo(grupoId, () => ({}), null)
  const areas: AreaDeSesion[] = await Promise.all(datos.areas.map(async a => ({
    id: a.asig.id!, nombre: a.asig.nombre_display,
    notas: new Map<number, NotaArea>(), medidas: new Map<number, Medida[]>(), descripciones: a.descripciones,
    examenes: await examenesDeArea(a.asig.id!),
  })))
  for (const alumno of datos.alumnos) {
    notasDeAlumno(datos, alumno.id!).forEach(({ nota }, i) => {
      areas[i].notas.set(alumno.id!, nota)
      const medidas = datos.medidas.get(`${alumno.id}:${areas[i].id}`)
      if (medidas?.length) areas[i].medidas!.set(alumno.id!, medidas)
    })
  }
  return areas
}
