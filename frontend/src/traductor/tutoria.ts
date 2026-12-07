/**
 * Qué se traduce de una tutoría y cómo se vuelve atrás (puro).
 *
 * Se traduce lo que el docente escribió: apartados, acuerdos (texto,
 * responsable y nota de revisión), valoraciones, orden del día, el «para
 * qué» de la próxima cita, la relación de cada asistente y los campos de
 * texto de la cabecera del centro. No se tocan los nombres, las fechas, las
 * opciones de una casilla ni los rótulos, que son de la maqueta.
 *
 * Lo traducido es un BORRADOR: `Tutoria.traduccion` dice con qué motor y
 * cuándo, guarda el castellano de cada texto para poder volver y lleva
 * `revisada` en falso hasta que la persona tutora la da por buena. La marca
 * no se quita al revisar: dice que el texto salió de una traducción
 * automática (AI Act, art. 50.2), igual que `generada_ia` en una rúbrica.
 */
import type { Tutoria, TraduccionTutoria } from '../db/localDb'
import { camposEditables } from '../db/modeloCentro'
import { MOTOR_NOS } from '../db/tutorias'

export type { TraduccionTutoria }
export { MOTOR_NOS }

type ConTraduccion = Pick<Tutoria, 'apartados' | 'acuerdos' | 'orden_dia' | 'asistentes'>
  & Partial<Pick<Tutoria, 'valoraciones' | 'campos' | 'formato' | 'proxima_cita_nota'>>
  & { traduccion?: TraduccionTutoria | null }

export interface TextoDeTutoria { ruta: string; texto: string }

/** Cada texto libre de la tutoría con la ruta que lo nombra. Los vacíos no salen. */
export function textosDeTutoria(t: ConTraduccion): TextoDeTutoria[] {
  const lista: TextoDeTutoria[] = []
  const poner = (ruta: string, texto: string | null | undefined) => { if ((texto ?? '').trim()) lista.push({ ruta, texto: texto! }) }
  for (const c of camposEditables(t.formato)) {
    if (c.tipo === 'texto' || c.tipo === 'texto_largo') poner(`campo:${c.clave}`, t.campos?.[c.clave])
  }
  t.asistentes.forEach((a, i) => poner(`rol:${i}`, a.rol))
  t.orden_dia.forEach((p, i) => poner(`orden:${i}`, p.texto))
  for (const a of t.apartados) poner(`apartado:${a.clave}`, a.texto)
  for (const v of t.valoraciones ?? []) poner(`valoracion:${v.alumno_id}`, v.texto)
  for (const a of t.acuerdos) {
    poner(`acuerdo:${a.clave}`, a.texto)
    poner(`responsable:${a.clave}`, a.responsable)
    poner(`nota:${a.clave}`, a.nota_revision)
  }
  poner('proxima', t.proxima_cita_nota)
  return lista
}

/**
 * Lo que falta por traducir: todo en una tutoría sin traducir, y en una ya
 * traducida solo los textos escritos después (los que no guardan original).
 * Volver a pasar por el traductor un texto que ya está en galego lo estropea.
 */
export function pendientesDeTraducir(t: ConTraduccion): TextoDeTutoria[] {
  const hechas = t.traduccion?.original ?? {}
  return textosDeTutoria(t).filter(x => !(x.ruta in hechas))
}

/** La tutoría con un texto cambiado en su ruta. Una ruta que ya no existe no hace nada. */
function conTexto<T extends ConTraduccion>(t: T, ruta: string, texto: string): T {
  const corte = ruta.indexOf(':')
  const tipo = corte < 0 ? ruta : ruta.slice(0, corte)
  const clave = corte < 0 ? '' : ruta.slice(corte + 1)
  switch (tipo) {
    case 'campo': return { ...t, campos: { ...(t.campos ?? {}), [clave]: texto } }
    case 'rol': return { ...t, asistentes: t.asistentes.map((a, i) => String(i) === clave ? { ...a, rol: texto } : a) }
    case 'orden': return { ...t, orden_dia: t.orden_dia.map((p, i) => String(i) === clave ? { ...p, texto } : p) }
    case 'apartado': return { ...t, apartados: t.apartados.map(a => a.clave === clave ? { ...a, texto } : a) }
    case 'valoracion': return { ...t, valoraciones: (t.valoraciones ?? []).map(v => String(v.alumno_id) === clave ? { ...v, texto } : v) }
    case 'acuerdo': return { ...t, acuerdos: t.acuerdos.map(a => a.clave === clave ? { ...a, texto } : a) }
    case 'responsable': return { ...t, acuerdos: t.acuerdos.map(a => a.clave === clave ? { ...a, responsable: texto } : a) }
    case 'nota': return { ...t, acuerdos: t.acuerdos.map(a => a.clave === clave ? { ...a, nota_revision: texto } : a) }
    case 'proxima': return { ...t, proxima_cita_nota: texto }
    default: return t
  }
}

/**
 * La tutoría con sus textos en galego. `traducidos` va por ruta; de cada uno
 * se guarda el castellano que había (una vez: si ya se guardó, no se pisa con
 * el galego). Traducir algo nuevo deja la tutoría otra vez sin revisar.
 */
export function conTraduccion<T extends ConTraduccion>(t: T, traducidos: Record<string, string>, cuando: string): T {
  const original = { ...(t.traduccion?.original ?? {}) }
  const antes = new Map(textosDeTutoria(t).map(x => [x.ruta, x.texto]))
  let hecha = t
  for (const [ruta, texto] of Object.entries(traducidos)) {
    const previo = antes.get(ruta)
    if (previo === undefined || !texto.trim()) continue
    if (!(ruta in original)) original[ruta] = previo
    hecha = conTexto(hecha, ruta, texto)
  }
  if (!Object.keys(original).length) return t
  return { ...hecha, traduccion: { motor: MOTOR_NOS, idioma: 'gl', fecha: cuando, revisada: false, original } }
}

/** La persona tutora da la traducción por buena. La marca de origen se queda. */
export function darPorRevisada<T extends ConTraduccion>(t: T): T {
  return t.traduccion ? { ...t, traduccion: { ...t.traduccion, revisada: true } } : t
}

/**
 * De vuelta al castellano: cada texto traducido recupera el que tenía, y la
 * marca desaparece. Lo corregido a mano sobre el galego se pierde (por eso
 * la pantalla pregunta); lo escrito después de traducir, que no tiene
 * original, se queda como está.
 */
export function volverAlOriginal<T extends ConTraduccion>(t: T): T {
  if (!t.traduccion) return t
  let hecha = t
  for (const [ruta, texto] of Object.entries(t.traduccion.original)) hecha = conTexto(hecha, ruta, texto)
  return { ...hecha, traduccion: null }
}

/**
 * Traduce un texto de varias líneas, línea a línea: los saltos y la sangría
 * se conservan, y una línea sin letras (una raya, un número) pasa tal cual.
 * `traducirLinea` es el motor; aquí no se sabe cuál.
 */
export async function traducirTexto(
  texto: string,
  traducirLinea: (linea: string) => Promise<{ texto: string; desconocidas: number }>,
): Promise<{ texto: string; desconocidas: number }> {
  let desconocidas = 0
  const lineas: string[] = []
  for (const linea of texto.split('\n')) {
    const m = /^(\s*)(.*?)(\s*)$/su.exec(linea)!
    if (!/\p{L}/u.test(m[2])) { lineas.push(linea); continue }
    const r = await traducirLinea(m[2])
    desconocidas += r.desconocidas
    lineas.push(m[1] + (r.texto || m[2]) + m[3])
  }
  return { texto: lineas.join('\n'), desconocidas }
}
