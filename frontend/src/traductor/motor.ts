/**
 * El traductor a galego visto desde la pantalla: si el servidor lo tiene, si
 * ya está en el aparato, cargarlo con su progreso y traducir una línea.
 *
 * Nada se descarga hasta que alguien lo pide (`cargarTraductor`): son unos
 * 159 MB la primera vez. El modelo queda en una caché propia del aparato
 * (`miclase-traductor-<versión>`) y se pide al navegador que no la borre.
 * El hilo se suelta al terminar (`soltarTraductor`): ocupa más de 500 MB de
 * memoria y volver a montarlo desde la caché es cosa de un segundo.
 *
 * Lo que se traduce no sale del aparato: al servidor solo se le piden los
 * ficheros del modelo.
 */
import { api } from '@/api'
import type { FicheroModelo, Peticion, Respuesta } from './worker'

export interface InfoTraductor {
  version: string
  motor: string
  /** Lo que pesa el modelo, sin el runtime (unos 15 MB más). */
  bytes: number
  ficheros: FicheroModelo[]
}
export interface Progreso { hecho: number; total: number; deRed: number }
export interface Traducido { texto: string; desconocidas: number }

/** Un motor que traduce líneas. El de verdad es el worker; las pruebas de pantalla ponen el suyo. */
export interface MotorTraductor {
  info(): Promise<InfoTraductor | null>
  descargado(info: InfoTraductor): Promise<boolean>
  cargar(info: InfoTraductor, alProgreso: (p: Progreso) => void): Promise<void>
  traducir(linea: string): Promise<Traducido>
  soltar(): void
}

/** Carpeta del servidor con el modelo: ficheros fijos que reparte nginx. */
export const RUTA_TRADUCTOR = '/traductor'
const PREFIJO_CACHE = 'miclase-traductor-'
const cacheDe = (info: InfoTraductor) => PREFIJO_CACHE + info.version

let hilo: Worker | null = null
let siguiente = 1
const esperando = new Map<number, { hecho: (t: Traducido) => void; fallo: (e: Error) => void }>()

const real: MotorTraductor = {
  /** Lo que ofrece el servidor, o null si no tiene traductor (o no hay red y no se sabe). */
  async info() {
    try {
      // Ficheros fijos del servidor, sin programa detrás: el manifiesto y, al
      // lado, cada fichero del modelo. Un servidor sin traductor contesta 404
      // (o la propia app, si es una SPA): entonces no se ofrece.
      const r = await fetch(api(`${RUTA_TRADUCTOR}/manifiesto.json`), { cache: 'no-store' })
      if (!r.ok) return null
      let m: any
      try { m = JSON.parse(await r.text()) } catch { return null }
      const nombreValido = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_.-]+$/.test(x) && !x.startsWith('.')
      if (!nombreValido(m?.version) || !Array.isArray(m.ficheros)) return null
      const validos = m.ficheros.filter((f: any) => f && nombreValido(f.nombre) && Number.isInteger(f.bytes) && f.bytes > 0 && /^[0-9a-f]{64}$/.test(f.sha256 ?? ''))
      if (!validos.length || validos.length !== m.ficheros.length) return null
      // La versión va en la dirección: un modelo nuevo es otra URL y este se puede guardar para siempre
      const ficheros: FicheroModelo[] = validos.map((f: any) => ({
        nombre: f.nombre, bytes: f.bytes, sha256: f.sha256,
        url: new URL(api(`${RUTA_TRADUCTOR}/${encodeURIComponent(f.nombre)}?v=${encodeURIComponent(m.version)}`), location.href).href,
      }))
      const info = { version: String(m.version), motor: String(m.motor ?? ''), bytes: ficheros.reduce((n, f) => n + f.bytes, 0), ficheros }
      try { localStorage.setItem(K_INFO, JSON.stringify(info)) } catch { /* sin almacenamiento */ }
      return info
    } catch {
      // Sin red: si el modelo ya está en el aparato, se traduce con lo que se sabía
      try { return JSON.parse(localStorage.getItem(K_INFO) ?? 'null') } catch { return null }
    }
  },

  async descargado(info) {
    try {
      const cache = await caches.open(cacheDe(info))
      for (const f of info.ficheros) if (!await cache.match(f.url)) return false
      return true
    } catch { return false }
  },

  cargar(info, alProgreso) {
    real.soltar()
    return new Promise<void>((hecho, fallo) => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      hilo = w
      w.onerror = e => { real.soltar(); fallo(new Error(e.message || 'El traductor no ha podido arrancar en este navegador')) }
      w.onmessage = (e: MessageEvent<Respuesta>) => {
        const r = e.data
        if (r.tipo === 'progreso') alProgreso(r)
        else if (r.tipo === 'listo') {
          limpiarVersionesViejas(info).catch(() => {})
          // Que el navegador no borre el modelo por su cuenta; si dice que no, se sigue
          try { navigator.storage?.persist?.().catch(() => {}) } catch { /* sin API */ }
          hecho()
        } else if (r.tipo === 'traducida') {
          esperando.get(r.id)?.hecho({ texto: r.texto, desconocidas: r.desconocidas })
          esperando.delete(r.id)
        } else if (r.tipo === 'error') {
          if (r.id != null) { esperando.get(r.id)?.fallo(new Error(r.mensaje)); esperando.delete(r.id) }
          else { real.soltar(); fallo(new Error(r.mensaje)) }
        }
      }
      const peticion: Peticion = { tipo: 'cargar', cache: cacheDe(info), ficheros: info.ficheros }
      w.postMessage(peticion)
    })
  },

  traducir(linea) {
    return new Promise<Traducido>((hecho, fallo) => {
      if (!hilo) { fallo(new Error('El traductor no está cargado')); return }
      const id = siguiente++
      esperando.set(id, { hecho, fallo })
      const peticion: Peticion = { tipo: 'traducir', id, linea }
      hilo.postMessage(peticion)
    })
  },

  soltar() {
    hilo?.terminate()
    hilo = null
    for (const e of esperando.values()) e.fallo(new Error('El traductor se cerró antes de terminar'))
    esperando.clear()
  },
}

const K_INFO = 'miclase.traductor.info'

/** Un modelo nuevo deja al anterior ocupando sitio: se borra en cuanto el nuevo ha cargado. */
async function limpiarVersionesViejas(info: InfoTraductor): Promise<void> {
  for (const nombre of await caches.keys()) {
    if (nombre.startsWith(PREFIJO_CACHE) && nombre !== cacheDe(info)) await caches.delete(nombre)
  }
}

/** Quita el modelo del aparato y libera lo que ocupa. */
export async function borrarTraductor(): Promise<void> {
  motor().soltar()
  for (const nombre of await caches.keys()) if (nombre.startsWith(PREFIJO_CACHE)) await caches.delete(nombre)
}

/**
 * El motor en uso. Las pruebas de pantalla dejan uno de mentira en
 * `window.MiClaseMotorTraductor` antes de abrir la app: el modelo de verdad
 * pesa 143 MB y no está en el repositorio.
 */
export function motor(): MotorTraductor {
  return (globalThis as any).MiClaseMotorTraductor ?? real
}
