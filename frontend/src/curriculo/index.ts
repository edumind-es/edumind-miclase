/**
 * La única puerta al currículo LOMLOE para las pantallas.
 *
 * El currículo viaja dentro de la app: `frontend/public/curriculo/` (índice,
 * descriptores por etapa y un paquete de criterios por comunidad y etapa),
 * generado en cada build por `scripts/empaquetar_curriculo.mjs` y precacheado
 * por el service worker. Así la PWA califica sin red y sin servidor, con
 * cualquier comunidad de `curriculum/`.
 *
 * No hay servidor de reserva (se retiró el 12/12/2026): si la comunidad no
 * está en el índice o un paquete no se puede leer, cada función lanza, para
 * que la pantalla lo diga (`errorCurriculo`). La app no le pide el currículo
 * a nadie.
 */
import {
  asignaturasDelIndice, clavePaquete, comunidadesDelIndice, criteriosDelPaquete, cursosDelIndice,
  normalizarCurso, saberesDelPaquete, VERSION_PAQUETE,
  type AsignaturaCurriculo, type CriterioCurriculo, type CursoCurriculo, type DescriptoresCurriculo,
  type Indice, type PaqueteCriterios, type PaqueteSaberes, type SaberesCurriculo,
} from './fuente'

export type {
  AsignaturaCurriculo, CriterioCurriculo, CursoCurriculo, DescriptoresCurriculo, SaberesCurriculo,
} from './fuente'
export { normalizarCurso } from './fuente'

/** Carpeta de los paquetes, relativa al origen de la app (en nativo, dentro del contenedor). */
export const RUTA_PAQUETES = '/curriculo'

/** Leído una vez por sesión: el índice y cada paquete, ya parseados. */
const memoria = new Map<string, Promise<unknown>>()

async function leerJson<T>(ruta: string): Promise<T> {
  const r = await fetch(ruta)
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`)
  return r.json()
}

function recordar<T>(clave: string, cargar: () => Promise<T>): Promise<T> {
  let p = memoria.get(clave) as Promise<T> | undefined
  if (!p) {
    p = cargar()
    memoria.set(clave, p)
    // Un fallo no se recuerda: la siguiente llamada vuelve a intentarlo
    p.catch(() => memoria.delete(clave))
  }
  return p
}

async function indice(): Promise<Indice> {
  return recordar('indice', async () => {
    const i = await leerJson<Indice>(`${RUTA_PAQUETES}/indice.json`)
    if (i?.version !== VERSION_PAQUETE || !i.comunidades) throw new Error('índice del currículo de otra versión')
    return i
  })
}

async function paqueteCriterios(clave: string): Promise<PaqueteCriterios> {
  return recordar(`criterios:${clave}`, () => leerJson<PaqueteCriterios>(`${RUTA_PAQUETES}/criterios/${clave}.json`))
}

async function paqueteSaberes(clave: string): Promise<PaqueteSaberes> {
  return recordar(`saberes:${clave}`, () => leerJson<PaqueteSaberes>(`${RUTA_PAQUETES}/saberes/${clave}.json`))
}

/**
 * Del paquete que viaja con la app, y de ningún otro sitio. Hasta la 2.19
 * había un servidor de reserva; se retiró (12/12/2026): la app no le pide
 * nada a nadie. Una comunidad que no está en el índice no tiene currículo.
 */
async function conReserva<T>(local: (i: Indice) => Promise<T | null>): Promise<T> {
  const r = await local(await indice())
  if (r === null) throw new Error('Esa comunidad o etapa no tiene currículo en la app.')
  return r
}

/** Comunidades con currículo empaquetado, como las escribe cada JSON («MADRID», «CyL»…). */
export async function comunidades(): Promise<string[]> {
  try { return comunidadesDelIndice(await indice()) } catch { return [] }
}

/** Áreas con currículo para una etapa y comunidad. */
export function asignaturas(etapa: string, comunidad: string): Promise<AsignaturaCurriculo[]> {
  return conReserva(
    async i => i.comunidades[comunidad] ? asignaturasDelIndice(i, etapa, comunidad) : null)
}

/** Cursos con currículo para un área. */
export function cursos(asignatura: string, etapa: string, comunidad: string): Promise<CursoCurriculo[]> {
  return conReserva(
    async i => i.comunidades[comunidad] ? cursosDelIndice(i, asignatura, etapa, comunidad) : null)
}

/**
 * Los criterios de un área y curso, con sus descriptores y competencias
 * clave. El curso se normaliza («4» → «4º»). Lanza si no hay de dónde leer.
 */
export function criterios(
  asignatura: string, curso: string | number, etapa: string, comunidad: string
): Promise<CriterioCurriculo[]> {
  const cursoNorm = normalizarCurso(curso)
  return conReserva(
    async i => {
      const clave = clavePaquete(i, comunidad, etapa)
      return clave ? criteriosDelPaquete(await paqueteCriterios(clave), asignatura, cursoNorm) : null
    })
}

/** Competencias clave y descriptores operativos de la etapa. */
export function descriptores(etapa: string, comunidad: string): Promise<DescriptoresCurriculo> {
  return conReserva(
    async () => recordar(`descriptores:${etapa}`,
      () => leerJson<DescriptoresCurriculo>(`${RUTA_PAQUETES}/descriptores/${etapa}.json`)))
}

/** Bloques y saberes de un área y curso. No se precachean: se bajan al pedirlos. */
export function saberes(
  asignatura: string, curso: string | number, etapa: string, comunidad: string
): Promise<SaberesCurriculo> {
  const cursoNorm = normalizarCurso(curso)
  return conReserva(
    async i => {
      const clave = clavePaquete(i, comunidad, etapa)
      return clave ? saberesDelPaquete(await paqueteSaberes(clave), asignatura, cursoNorm) : null
    })
}
