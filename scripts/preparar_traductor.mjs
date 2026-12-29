#!/usr/bin/env node
/**
 * Prepara la carpeta del traductor castellano → galego que reparte el
 * servidor como ficheros fijos (`/traductor/`): copia el modelo y escribe su
 * `manifiesto.json`.
 *
 *   node scripts/preparar_traductor.mjs <carpeta-con-el-modelo> [carpeta-de-destino]
 *
 * El modelo es el del Proxecto Nós (`proxectonos/Nos_MT-OpenNMT-es-gl`, MIT)
 * exportado a ONNX y reducido a int8 con `reduce_range`. No viaja en este
 * repositorio (pesa 143 MB): se genera aparte y aquí solo se coloca. Destino
 * por defecto: `traductor/`, en la raíz del proyecto (fuera del repositorio:
 * `.gitignore`). En producción nginx sirve esa carpeta tal cual; en
 * desarrollo, `vite.config.ts`. `MICLASE_TRADUCTOR_DIR` cambia la carpeta.
 *
 * No borra nada: si el destino ya tiene un manifiesto, se niega salvo que se
 * pase `--sustituir`.
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, stat, writeFile, access } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// La versión nombra el modelo en la dirección y en la caché del aparato:
// si cambian los pesos, cambia el número y la app vuelve a descargar.
const VERSION = 'nos-es-gl-int8rr-1'
const MOTOR = 'nos-es-gl-int8rr'
const FICHEROS = ['codificador.onnx', 'decodificador.onnx', 'source_vocabulary.json', 'target_vocabulary.json', 'es.code']
const LICENCIA = 'LICENCIA_NOS-MT.txt'

const args = process.argv.slice(2)
const sustituir = args.includes('--sustituir')
const [origenArg, destinoArg] = args.filter(a => !a.startsWith('--'))
if (!origenArg) {
  console.error('Uso: node scripts/preparar_traductor.mjs <carpeta-con-el-modelo> [carpeta-de-destino] [--sustituir]')
  process.exit(2)
}
const origen = resolve(origenArg)
const destino = resolve(destinoArg ?? join(RAIZ, 'traductor'))

const existe = ruta => access(ruta).then(() => true, () => false)
const huella = ruta => new Promise((hecho, fallo) => {
  const h = createHash('sha256')
  createReadStream(ruta).on('data', d => h.update(d)).on('end', () => hecho(h.digest('hex'))).on('error', fallo)
})

for (const f of [...FICHEROS, LICENCIA]) {
  if (!await existe(join(origen, f))) {
    console.error(`Falta ${f} en ${origen}.`)
    process.exit(1)
  }
}
if (await existe(join(destino, 'manifiesto.json')) && !sustituir) {
  console.error(`${destino} ya tiene un traductor. Pasa --sustituir para cambiarlo.`)
  process.exit(1)
}

await mkdir(destino, { recursive: true })
const ficheros = []
for (const nombre of FICHEROS) {
  await copyFile(join(origen, nombre), join(destino, nombre))
  const bytes = (await stat(join(destino, nombre))).size
  ficheros.push({ nombre, bytes, sha256: await huella(join(destino, nombre)) })
  console.log(`  ${nombre}  ${(bytes / 1e6).toFixed(1)} MB`)
}
// El aviso de licencia va siempre junto al modelo (MIT lo exige)
await copyFile(join(origen, LICENCIA), join(destino, LICENCIA))
// El manifiesto se escribe el último: hasta que está, el backend dice que no hay traductor
await writeFile(join(destino, 'manifiesto.json'), JSON.stringify({ version: VERSION, motor: MOTOR, ficheros }, null, 2) + '\n')
const total = ficheros.reduce((n, f) => n + f.bytes, 0)
console.log(`Traductor ${VERSION} preparado en ${destino} (${(total / 1e6).toFixed(0)} MB).`)
