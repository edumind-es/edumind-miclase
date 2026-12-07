import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { TRADUCTOR_DIR } from '../config.js'

/**
 * El modelo del traductor castellano → galego (Proxecto Nós, MIT), servido
 * como ficheros estáticos.
 *
 * El servidor NO traduce ni ve ningún texto: la app descarga el modelo una
 * vez, cuando el docente activa el traductor, y traduce en el aparato. Aquí
 * solo se reparten unos 143 MB de pesos públicos que no caben en el
 * repositorio. Viven en una carpeta aparte (`MICLASE_TRADUCTOR_DIR`), que
 * prepara `scripts/preparar_traductor.mjs` con su `manifiesto.json`: nombre,
 * tamaño y huella de cada fichero. Sin esa carpeta, `/disponible` dice que
 * no hay traductor y la app no lo ofrece.
 *
 * Solo se sirve lo que nombra el manifiesto: el nombre que llega en la URL
 * nunca se usa para componer una ruta sin haberlo encontrado antes en él.
 */
let manifiesto = null
let leidoEn = 0

async function leerManifiesto() {
  const ruta = join(TRADUCTOR_DIR, 'manifiesto.json')
  let cuando
  try { cuando = (await stat(ruta)).mtimeMs } catch { manifiesto = null; return null }
  if (manifiesto && cuando === leidoEn) return manifiesto
  try {
    const m = JSON.parse(await readFile(ruta, 'utf8'))
    const ficheros = (Array.isArray(m.ficheros) ? m.ficheros : []).filter(f =>
      f && typeof f.nombre === 'string' && /^[A-Za-z0-9_.-]+$/.test(f.nombre) && !f.nombre.startsWith('.')
      && Number.isInteger(f.bytes) && f.bytes > 0 && /^[0-9a-f]{64}$/.test(f.sha256 ?? ''))
    if (typeof m.version !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(m.version) || !ficheros.length) throw new Error('manifiesto incompleto')
    manifiesto = { version: m.version, motor: String(m.motor ?? ''), ficheros }
    leidoEn = cuando
  } catch {
    manifiesto = null
  }
  return manifiesto
}

export default async function traductorRoutes(app) {
  app.get('/disponible', async (req, reply) => {
    const m = await leerManifiesto()
    reply.header('Cache-Control', 'no-store')
    return m ? { disponible: true, ...m } : { disponible: false }
  })

  // La versión va en la dirección: un modelo nuevo es otra URL y este se puede cachear para siempre
  app.get('/fichero/:version/:nombre', async (req, reply) => {
    const m = await leerManifiesto()
    const f = m && req.params.version === m.version ? m.ficheros.find(x => x.nombre === req.params.nombre) : null
    if (!f) return reply.status(404).send({ error: 'Ese fichero no es del traductor de este servidor.' })
    const ruta = join(TRADUCTOR_DIR, f.nombre)
    let tamano
    try { tamano = (await stat(ruta)).size } catch { tamano = -1 }
    if (tamano !== f.bytes) return reply.status(404).send({ error: 'El fichero del traductor no está o no coincide con su manifiesto.' })
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Length', f.bytes)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(createReadStream(ruta))
  })
}
