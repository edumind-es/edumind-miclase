/**
 * Qué entra en el expediente impreso de un alumno según a quién va.
 *
 * Puro (`pruebas/expediente.test.ts`). Las comparativas las decide
 * `paraDestinatario` (`db/respuestasAlumno.ts`); aquí se decide qué
 * SECCIONES se ofrecen a cada destinatario y cuáles salen marcadas. Lo que
 * no se ofrece no se puede imprimir para ese destinatario: las observaciones
 * del docente son notas para él y no van ni al alumnado ni a la familia, y
 * los datos de salud no se imprimen para nadie salvo que se marquen.
 */
import type { Comparacion } from './analisisAlumno'
import { grupoPublicable } from './analisisAlumno'
import type { Destinatario } from './respuestasAlumno'

export const SECCIONES = ['notas', 'analisis', 'respuestas', 'tutorias', 'medidas', 'salud', 'datos'] as const
export type SeccionExpediente = typeof SECCIONES[number]

const REPARTO: Record<Destinatario, { ofrecidas: SeccionExpediente[]; marcadas: SeccionExpediente[] }> = {
  // Lo suyo: sus notas y la corrección de sus exámenes.
  alumnado: { ofrecidas: ['notas', 'respuestas'], marcadas: ['notas', 'respuestas'] },
  // Todo salvo las observaciones del docente; las medidas, solo si se piden.
  familia: { ofrecidas: ['notas', 'analisis', 'respuestas', 'tutorias', 'medidas'], marcadas: ['notas', 'analisis', 'respuestas', 'tutorias'] },
  // Los datos de salud no salen nunca solos: hay que marcarlos, y solo se ofrecen al docente y al acta.
  docente: { ofrecidas: [...SECCIONES], marcadas: SECCIONES.filter(s => s !== 'salud') },
  // Para la sesión de evaluación: lo académico. Tutorías y observaciones, si se piden.
  acta: { ofrecidas: [...SECCIONES], marcadas: ['notas', 'analisis', 'respuestas', 'medidas'] },
}

/**
 * Las secciones que se ofrecen a un destinatario y las que salen marcadas.
 * `disponibles` quita las que el aparato no enseña (medidas con NEAE apagado).
 */
export function seccionesPara(destinatario: Destinatario, disponibles: readonly SeccionExpediente[] = SECCIONES) {
  const r = REPARTO[destinatario]
  return {
    ofrecidas: r.ofrecidas.filter(s => disponibles.includes(s)),
    marcadas: r.marcadas.filter(s => disponibles.includes(s)),
  }
}

/** Las pedidas que ese destinatario puede llevar, en el orden del documento. */
export function seccionesValidas(destinatario: Destinatario, pedidas: readonly SeccionExpediente[]): SeccionExpediente[] {
  return SECCIONES.filter(s => pedidas.includes(s) && REPARTO[destinatario].ofrecidas.includes(s))
}

/**
 * ¿Se dan las cifras del grupo de una nota a este destinatario? Al alumnado,
 * nunca; a la familia, con `MINIMO_GRUPO` notas o más; al docente y en el
 * acta, siempre que las haya.
 */
export function comparaCon(destinatario: Destinatario, c: Comparacion): boolean {
  if (!c.grupo || destinatario === 'alumnado') return false
  return destinatario === 'familia' ? grupoPublicable(c) : true
}
