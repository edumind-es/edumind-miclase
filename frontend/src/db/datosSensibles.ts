/**
 * Datos sensibles: el indicador NEAE, las evidencias en foto, audio y vídeo,
 * los datos de salud del alumno (alergias, pautas de actuación) y los datos
 * para agrupar (sexo, autonomía y con quién debe o no coincidir).
 *
 * Los cuatro vienen APAGADOS en un aparato nuevo. El indicador NEAE puede revelar
 * salud o discapacidad (art. 9 RGPD) y las evidencias son imagen y voz de
 * menores; el anteproyecto de Lei de educación dixital (arts. 17.4 y 31.5)
 * pide autorización y «extremar precauciones». Quien los necesite los
 * enciende a sabiendas desde Alumnado.
 *
 * Un aparato que ya tenga alumnado marcado o evidencias guardadas los
 * conserva encendidos la primera vez que se resuelve, para que actualizar la
 * app no esconda nada a quien ya los usaba. Desde ahí manda la elección.
 *
 * Apagar no borra nada: la app deja de ofrecer marcar y capturar, y deja de
 * enseñarlos (también en los informes). Los datos se conservan y vuelven a
 * verse al encender. Es una preferencia del aparato, no un dato del aula: no
 * se sincroniza.
 */
import { useEffect, useState } from 'react'
import { db } from './localDb'

export type DatosSensibles = { neae: boolean; evidencias: boolean; salud: boolean; agrupar: boolean }

const CLAVE = 'miclase.sensibles'
const EVENTO = 'miclase:sensibles'
const APAGADOS: DatosSensibles = { neae: false, evidencias: false, salud: false, agrupar: false }

function leer(): DatosSensibles | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) || 'null')
    return v && typeof v === 'object' ? { neae: v.neae === true, evidencias: v.evidencias === true, salud: v.salud === true, agrupar: v.agrupar === true } : null
  } catch { return null }
}

function escribir(d: DatosSensibles) {
  try { localStorage.setItem(CLAVE, JSON.stringify(d)) } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: d }))
}

/** Lo que se sepa ya sin esperar; sin elección guardada, apagados. */
export function datosSensiblesAhora(): DatosSensibles {
  return leer() ?? APAGADOS
}

/**
 * Para pintar el sello NEAE sin montar un hook en cada fila: lee la elección
 * ya resuelta (App la resuelve al arrancar).
 */
export function verNeae(): boolean {
  return datosSensiblesAhora().neae
}

export function verEvidencias(): boolean {
  return datosSensiblesAhora().evidencias
}

export function verSalud(): boolean {
  return datosSensiblesAhora().salud
}

/** Sexo, autonomía y pares «juntos / separados» para formar grupos equilibrados. */
export function verAgrupar(): boolean {
  return datosSensiblesAhora().agrupar
}

/** Lo que hay guardado en este aparato, para decir qué se esconde al apagar. */
export async function contarDatosSensibles(): Promise<{ neae: number; evidencias: number; salud: number; agrupar: number }> {
  const [neae, evidencias, salud, agrupar] = await Promise.all([
    db.alumnos.filter(a => !a.deleted_at && !!a.neae).count(),
    db.evidencias.filter(e => !e.deleted_at).count(),
    db.alumnos.filter(a => !a.deleted_at && !!a.salud?.trim()).count(),
    db.alumnos.filter(a => !a.deleted_at && (!!a.sexo || !!a.autonomia || !!a.separar_de?.length || !!a.juntar_con?.length)).count(),
  ])
  return { neae, evidencias, salud, agrupar }
}

/**
 * La elección del aparato. La primera vez la decide lo que ya hay guardado
 * (encendido si hay algo, apagado si no) y se queda escrita.
 */
export async function resolverDatosSensibles(): Promise<DatosSensibles> {
  const guardado = leer()
  if (guardado) return guardado
  let d = APAGADOS
  try {
    const n = await contarDatosSensibles()
    d = { neae: n.neae > 0, evidencias: n.evidencias > 0, salud: n.salud > 0, agrupar: n.agrupar > 0 }
  } catch { /* sin base todavía: apagados */ }
  escribir(d)
  return d
}

export function fijarDatosSensibles(cambio: Partial<DatosSensibles>) {
  escribir({ ...datosSensiblesAhora(), ...cambio })
}

/** Para las pantallas: se actualiza en todas a la vez al cambiar la elección. */
export function useDatosSensibles(): DatosSensibles {
  const [d, setD] = useState<DatosSensibles>(datosSensiblesAhora)
  useEffect(() => {
    let vivo = true
    resolverDatosSensibles().then(r => { if (vivo) setD(r) })
    const oir = (e: Event) => setD((e as CustomEvent<DatosSensibles>).detail)
    window.addEventListener(EVENTO, oir)
    return () => { vivo = false; window.removeEventListener(EVENTO, oir) }
  }, [])
  return d
}
