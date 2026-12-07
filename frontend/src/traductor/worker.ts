/// <reference lib="webworker" />
/**
 * El traductor a galego, en su propio hilo: descarga (o saca de la caché) el
 * modelo, monta las dos sesiones de onnxruntime-web y traduce línea a línea.
 * Va en un worker porque cada párrafo son décimas de segundo de cálculo y la
 * pantalla no puede quedarse parada.
 *
 * El runtime (su WebAssembly) viaja con la app; el modelo, no: llega de
 * `/api/traductor` la primera vez y se guarda en una caché propia, fuera del
 * service worker, para que siga ahí sin red. Cada fichero se comprueba con
 * la huella de su manifiesto antes de usarlo.
 */
import * as ort from 'onnxruntime-web/wasm'
import urlWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { TraductorNos, type RuntimeOnnx } from './nos'

export interface FicheroModelo { nombre: string; url: string; bytes: number; sha256: string }
export type Peticion =
  | { tipo: 'cargar'; cache: string; ficheros: FicheroModelo[] }
  | { tipo: 'traducir'; id: number; linea: string }
export type Respuesta =
  | { tipo: 'progreso'; hecho: number; total: number; deRed: number }
  | { tipo: 'listo'; deRed: number }
  | { tipo: 'traducida'; id: number; texto: string; desconocidas: number }
  | { tipo: 'error'; id?: number; mensaje: string }

const hilo = self as unknown as DedicatedWorkerGlobalScope
const decir = (r: Respuesta) => hilo.postMessage(r)
let traductor: TraductorNos | null = null

async function huella(datos: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', datos)
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Un fichero: de la caché si está y es el bueno; si no, de la red, comprobado y guardado. */
async function obtener(cache: Cache | null, url: string, sha256: string | null, alLlegar: (bytes: number, deRed: boolean) => void): Promise<ArrayBuffer> {
  if (cache) {
    const guardado = await cache.match(url)
    if (guardado) {
      const datos = await guardado.arrayBuffer()
      if (!sha256 || await huella(datos) === sha256) { alLlegar(datos.byteLength, false); return datos }
      await cache.delete(url) // una descarga cortada o un fichero cambiado: se pide de nuevo
    }
  }
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error(`No se pudo descargar ${url.split('/').pop()} (${r.status})`)
  const lector = r.body.getReader()
  const trozos: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    trozos.push(value); n += value.byteLength; alLlegar(value.byteLength, true)
  }
  const datos = new Uint8Array(n)
  let o = 0
  for (const t of trozos) { datos.set(t, o); o += t.byteLength }
  if (sha256 && await huella(datos.buffer) !== sha256) throw new Error(`${url.split('/').pop()} ha llegado incompleto o cambiado`)
  if (cache) {
    // Sin sitio en el aparato se sigue: traduce igual, y la próxima vez se vuelve a bajar
    try { await cache.put(url, new Response(datos, { headers: { 'Content-Type': 'application/octet-stream' } })) } catch { /* cuota */ }
  }
  return datos.buffer
}

async function cargar(p: Extract<Peticion, { tipo: 'cargar' }>) {
  let cache: Cache | null = null
  try { cache = await caches.open(p.cache) } catch { /* sin Cache API: se descarga cada vez */ }
  // El WebAssembly del runtime pesa unos 15 MB que no están en el manifiesto
  const total0 = p.ficheros.reduce((n, f) => n + f.bytes, 0)
  let total = total0 + 15_000_000, hecho = 0, deRed = 0
  const alLlegar = (bytes: number, red: boolean) => {
    hecho += bytes
    if (red) deRed += bytes
    decir({ tipo: 'progreso', hecho, total: Math.max(total, hecho), deRed })
  }
  const wasm = await obtener(cache, new URL(urlWasm, hilo.location.href).href, null, alLlegar)
  total = total0 + wasm.byteLength
  const datos = new Map<string, ArrayBuffer>()
  for (const f of p.ficheros) datos.set(f.nombre, await obtener(cache, f.url, f.sha256, alLlegar))
  const falta = ['codificador.onnx', 'decodificador.onnx', 'source_vocabulary.json', 'target_vocabulary.json', 'es.code'].find(n => !datos.has(n))
  if (falta) throw new Error(`Al traductor de este servidor le falta ${falta}`)

  ort.env.wasm.wasmBinary = wasm
  // Un hilo: varios exigirían aislar la página entera (COOP/COEP), y no lo vale
  ort.env.wasm.numThreads = 1
  const texto = (nombre: string) => new TextDecoder().decode(datos.get(nombre)!)
  traductor = await TraductorNos.crear(ort as unknown as RuntimeOnnx, {
    codificador: new Uint8Array(datos.get('codificador.onnx')!),
    decodificador: new Uint8Array(datos.get('decodificador.onnx')!),
    fuente: JSON.parse(texto('source_vocabulary.json')),
    destino: JSON.parse(texto('target_vocabulary.json')),
    codigosBPE: texto('es.code'),
  }, { beam: 2 })
  decir({ tipo: 'listo', deRed })
}

hilo.onmessage = async (e: MessageEvent<Peticion>) => {
  const p = e.data
  try {
    if (p.tipo === 'cargar') await cargar(p)
    else if (p.tipo === 'traducir') {
      if (!traductor) throw new Error('El traductor no está cargado')
      const r = await traductor.traducir(p.linea)
      decir({ tipo: 'traducida', id: p.id, texto: r.texto, desconocidas: r.desconocidas })
    }
  } catch (err: any) {
    decir({ tipo: 'error', id: p.tipo === 'traducir' ? p.id : undefined, mensaje: String(err?.message ?? err) })
  }
}
