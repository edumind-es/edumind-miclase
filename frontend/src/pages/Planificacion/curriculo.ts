/**
 * Ids de criterio del currículo de un área, para casar los «CA6.5» de una
 * planificación. Sale del currículo empaquetado en la app (`src/curriculo/`),
 * como en el resto de pantallas: antes lo pedía al servidor por su cuenta y
 * sin red, o en la versión descargable, los criterios no casaban.
 */
import { criterios } from '@/curriculo'
import type { Asignatura, Grupo } from '@/db/localDb'

const cache = new Map<string, string[]>()

export async function idsDeCriterios(
  grupo: Pick<Grupo, 'curso' | 'etapa' | 'comunidad'>, asig: Pick<Asignatura, 'nombre' | 'comunidad'>,
  _headers?: Record<string, string>,
): Promise<string[] | null> {
  const comunidad = asig.comunidad || grupo.comunidad
  const clave = `${asig.nombre}|${grupo.curso}|${grupo.etapa}|${comunidad}`
  if (cache.has(clave)) return cache.get(clave)!
  try {
    const ids = (await criterios(asig.nombre, grupo.curso, grupo.etapa, comunidad)).map(c => c.id)
    cache.set(clave, ids)
    return ids
  } catch {
    return null
  }
}
