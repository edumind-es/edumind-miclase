/**
 * El traductor a galego viene APAGADO: quien lo quiere lo enciende en
 * «Configuración» (o en Tutorías → «Modelos»), aparato a aparato.
 *
 * Decisión de Luis (dic 2026): en la administración gallega lo natural es
 * escribir en galego, y un botón «Traducir a galego» a la vista en cada
 * tutoría sugiere lo contrario. El traductor es un APOYO —notas viejas en
 * castellano, alguien que aún no escribe con soltura— y la app no lo propone
 * por su cuenta. Lo que sí hace por defecto es ayudar a escribir en galego:
 * los cuadros de texto de la tutoría llevan el idioma del acta, para que el
 * corrector del navegador subraye en esa lengua.
 *
 * Es una preferencia del aparato (`miclase.traductor`), no se sincroniza.
 * Apagarlo solo esconde el botón: una tutoría ya traducida conserva su
 * aviso, su «Revisada» y su «Volver al castellano».
 */
import { useEffect, useState } from 'react'

export const CLAVE_TRADUCTOR = 'miclase.traductor'
export const EVENTO_TRADUCTOR = 'miclase:traductor'

export function traductorEncendido(): boolean {
  try { return localStorage.getItem(CLAVE_TRADUCTOR) === '1' } catch { return false }
}

export function fijarTraductor(encendido: boolean): void {
  try { if (encendido) localStorage.setItem(CLAVE_TRADUCTOR, '1'); else localStorage.removeItem(CLAVE_TRADUCTOR) } catch { /* sin almacenamiento, no se recuerda */ }
  try { window.dispatchEvent(new Event(EVENTO_TRADUCTOR)) } catch { /* fuera del navegador */ }
}

/** Si el traductor está encendido en este aparato; repinta al cambiar. */
export function useTraductorEncendido(): boolean {
  const [encendido, setEncendido] = useState(traductorEncendido)
  useEffect(() => {
    const mirar = () => setEncendido(traductorEncendido())
    window.addEventListener(EVENTO_TRADUCTOR, mirar)
    return () => window.removeEventListener(EVENTO_TRADUCTOR, mirar)
  }, [])
  return encendido
}
