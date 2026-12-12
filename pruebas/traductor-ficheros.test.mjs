/**
 * El modelo del traductor a galego, repartido como ficheros fijos (`/traductor/`).
 *
 * No hay programa en el servidor: nginx sirve una carpeta. Se vigila que el
 * guion `scripts/preparar_traductor.mjs` la prepare bien (manifiesto con
 * tamaños y huellas, licencia, no pisar lo que hay) y que la app solo dé por
 * bueno un manifiesto de verdad: sin carpeta, con la respuesta de una SPA
 * (un HTML con 200) o con un manifiesto manipulado, no ofrece el traductor.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { navegadorChromium } from './lib/entorno.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const DIR = join(process.env.SCRATCH || '/tmp/miclase-pruebas', 'traductor-de-mentira')

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra !== '' ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const NOMBRES = ['codificador.onnx', 'decodificador.onnx', 'source_vocabulary.json', 'target_vocabulary.json', 'es.code']
const preparar = (...args) => {
  try { return { bien: true, salida: execFileSync('node', ['scripts/preparar_traductor.mjs', ...args], { encoding: 'utf8', stdio: 'pipe' }) } }
  catch (e) { return { bien: false, salida: String(e.stderr ?? e.message) } }
}

console.log('\n1. El guion prepara la carpeta')
const origen = join(DIR, '..', 'origen-traductor')
mkdirSync(origen, { recursive: true })
for (const n of NOMBRES) writeFileSync(join(origen, n), `contenido de ${n}\n`)
ok(!preparar(origen, DIR).bien, 'sin el aviso de licencia junto al modelo, se niega')
writeFileSync(join(origen, 'LICENCIA_NOS-MT.txt'), 'MIT License\nCopyright (c) 2023 Proxecto Nós\n')
const hecho = preparar(origen, DIR)
ok(hecho.bien, 'con todo en su sitio, copia el modelo', hecho.salida.trim().split('\n').at(-1))
const manifiesto = JSON.parse(readFileSync(join(DIR, 'manifiesto.json'), 'utf8'))
const cod = manifiesto.ficheros.find(f => f.nombre === 'codificador.onnx')
ok(manifiesto.ficheros.length === 5 && cod?.bytes === 30 && cod.sha256 === createHash('sha256').update('contenido de codificador.onnx\n').digest('hex'),
  'y escribe el manifiesto con el tamaño y la huella de cada fichero')
ok(existsSync(join(DIR, 'LICENCIA_NOS-MT.txt')), 'la licencia viaja con el modelo')
ok(!preparar(origen, DIR).bien && preparar(origen, DIR, '--sustituir').bien, 'no pisa un traductor que ya está, salvo que se le diga')

console.log('\n2. La app solo da por bueno un manifiesto de verdad')
const chromium = await navegadorChromium()
const navegador = await chromium.launch()
try {
  const p = await (await navegador.newContext()).newPage()
  const pedidas = []
  /** Lo que «el servidor» contesta a /traductor/manifiesto.json en cada caso. */
  let respuesta = { status: 404, body: 'no encontrado', contentType: 'text/plain' }
  await p.route(u => u.pathname.startsWith('/traductor/'), r => { pedidas.push(new URL(r.request().url()).pathname); r.fulfill(respuesta) })
  await p.goto(BASE, { waitUntil: 'domcontentloaded' })
  const info = () => p.evaluate(async () => {
    localStorage.removeItem('miclase.traductor.info')
    const { motor } = await import('/src/traductor/motor.ts')
    return motor().info()
  })
  ok(await info() === null, 'sin carpeta en el servidor (404), no hay traductor')
  respuesta = { status: 200, body: '<!doctype html><html><body>la app</body></html>', contentType: 'text/html' }
  ok(await info() === null, 'la respuesta de una SPA (un HTML con 200) no es un manifiesto')
  const con = (cambio) => { const m = JSON.parse(JSON.stringify(manifiesto)); cambio(m); respuesta = { status: 200, body: JSON.stringify(m), contentType: 'application/json' } }
  con(m => { m.ficheros[0].nombre = '../../etc/passwd' })
  ok(await info() === null, 'un nombre de fichero que sale de la carpeta invalida el manifiesto')
  con(m => { m.ficheros[1].sha256 = 'abc' })
  ok(await info() === null, 'una huella que no lo es, también')
  con(m => { m.version = 'una versión/rara' })
  ok(await info() === null, 'y una versión con caracteres raros')
  con(() => {})
  const buena = await info()
  ok(buena?.version === manifiesto.version && buena.ficheros.length === 5 && buena.bytes === manifiesto.ficheros.reduce((n, f) => n + f.bytes, 0),
    'un manifiesto correcto se acepta, con su versión y sus ficheros', buena?.version)
  ok(buena?.ficheros.every(f => new URL(f.url).pathname === `/traductor/${f.nombre}` && new URL(f.url).searchParams.get('v') === manifiesto.version),
    'cada fichero se pide en /traductor/, con la versión en la dirección')
  ok(pedidas.every(u => u === '/traductor/manifiesto.json'), 'y solo con preguntar no se descarga nada del modelo', [...new Set(pedidas)].join(' '))
} catch (e) {
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n❌ ${fallos} FALLO(S)` : '\n✅ EL TRADUCTOR SE REPARTE COMO FICHEROS Y SE COMPRUEBA EN LA APP')
process.exit(fallos ? 1 : 0)
