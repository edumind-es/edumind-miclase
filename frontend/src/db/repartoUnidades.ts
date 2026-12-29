/**
 * Cuánto cuenta cada actividad de un instrumento en cada unidad.
 *
 * «Pesos del área» enseñaba el reparto de las actividades de un instrumento
 * como si estuvieran todas en todas las unidades (25 · 25 · 25 · 25 %), y no
 * lo están: en la UD1 de Luis solo había «Examenes» y «Recuperación», así que
 * allí «Examenes» contaba el 100 % de la prueba escrita (dic 2026). El
 * cálculo ya funde las actividades que hay en cada casilla
 * (`fundirHijosEnFamilias`); esto solo lo pone a la vista, unidad a unidad,
 * con los mismos porcentajes de `porcentajesEnFamilia` sobre las actividades
 * que se usan en esa unidad.
 *
 * Una actividad «se usa» en una unidad si la programación le asigna algún
 * criterio allí o si guarda notas o registros de esa unidad. Una recuperación
 * no reparte porcentaje: mejora lo de su instrumento («recupera»).
 *
 * Puro: no toca la base ni calcula ninguna nota.
 */
import { porcentajesEnFamilia } from './calculo'

export type ActividadParaReparto = {
  id: number
  nombre: string
  peso: number
  /** Es una recuperación: no reparte, recupera. */
  recuperacion?: boolean
  /** Las unidades donde se usa, con lo que guarda en cada una. */
  unidades: { unidad_id: number; nombre: string; criterios: number; calificaciones: number; diario: number }[]
}

export type CasillaReparto = number | 'recupera' | null

export type RepartoPorUnidad = {
  /** Las unidades donde se usa alguna actividad, en el orden dado (y luego por aparición). */
  unidades: { unidad_id: number; nombre: string }[]
  /** Una fila por actividad: unidad → porcentaje dentro del instrumento, 'recupera' o null. */
  filas: { id: number; nombre: string; casillas: Record<number, CasillaReparto> }[]
  /** Actividades que no se usan en ninguna unidad. */
  sinUnidad: number[]
}

/**
 * El número de la unidad: el que lleve en el nombre («UD 3», «Unidade 3.»,
 * «3. Terror na cociña») y, si no lleva ninguno, su posición en la programación.
 */
export function numeroDeUnidad(nombre: string, posicion: number): number {
  const m = nombre.match(/^\s*(?:u\.?\s*d\.?|unidade?|ud|tema|t)?\s*(\d{1,2})\b/i)
  return m ? Number(m[1]) : posicion + 1
}

/** «UD3»: la etiqueta corta de una unidad para una cabecera estrecha. */
export function etiquetaCortaDeUnidad(nombre: string, posicion: number): string {
  return `UD${numeroDeUnidad(nombre, posicion)}`
}

const seUsa = (u: ActividadParaReparto['unidades'][number]) => u.criterios > 0 || u.calificaciones > 0 || u.diario > 0

export function repartoPorUnidad(
  actividades: ActividadParaReparto[],
  /** Orden de las unidades del área (las del instrumento, por ejemplo). */
  ordenUnidades: { unidad_id: number; nombre: string }[] = [],
): RepartoPorUnidad {
  const unidades = [...ordenUnidades.map(u => ({ unidad_id: u.unidad_id, nombre: u.nombre }))]
  const conocida = new Set(unidades.map(u => u.unidad_id))
  const usadas = new Set<number>()
  for (const a of actividades) {
    for (const u of a.unidades) {
      if (!seUsa(u)) continue
      usadas.add(u.unidad_id)
      if (!conocida.has(u.unidad_id)) { conocida.add(u.unidad_id); unidades.push({ unidad_id: u.unidad_id, nombre: u.nombre }) }
    }
  }
  const visibles = unidades.filter(u => usadas.has(u.unidad_id))
  const filas = actividades.map(a => ({ id: a.id, nombre: a.nombre, casillas: {} as Record<number, CasillaReparto> }))
  for (const u of visibles) {
    const aqui = actividades.map((a, i) => ({ a, i })).filter(({ a }) => a.unidades.some(x => x.unidad_id === u.unidad_id && seUsa(x)))
    const reparten = aqui.filter(({ a }) => !a.recuperacion)
    const pct = porcentajesEnFamilia(reparten.map(({ a }) => a.peso))
    for (const f of filas) f.casillas[u.unidad_id] = null
    reparten.forEach(({ i }, k) => { filas[i].casillas[u.unidad_id] = pct[k] })
    for (const { a, i } of aqui) if (a.recuperacion) filas[i].casillas[u.unidad_id] = 'recupera'
  }
  const sinUnidad = actividades.filter(a => !a.unidades.some(seUsa)).map(a => a.id)
  return { unidades: visibles, filas, sinUnidad }
}
