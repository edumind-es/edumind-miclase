/**
 * El modelo del traductor a galego, servido por el backend (`routes/traductor.js`).
 *
 * Se prueba con una carpeta de mentira (ficheros de unos bytes) preparada con
 * el guion de verdad, `scripts/preparar_traductor.mjs`. Lo que se vigila: que
 * el guion escriba un manifiesto con tamaños y huellas y no pise uno que ya
 * hay; que el servidor anuncie lo que tiene sin sesión; que cada fichero
 * llegue entero, con su tamaño y cacheable; que SOLO se sirva lo que nombra
 * el manifiesto (ni la licencia, ni el propio manifiesto, ni nada de fuera
 * de la carpeta); y que un fichero cambiado por debajo deje de servirse.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const API = process.env.API_TRADUCTOR
const DIR = process.env.DIR_TRADUCTOR

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const NOMBRES = ['codificador.onnx', 'decodificador.onnx', 'source_vocabulary.json', 'target_vocabulary.json', 'es.code']
const preparar = (...args) => {
  try { return { bien: true, salida: execFileSync('node', ['scripts/preparar_traductor.mjs', ...args], { encoding: 'utf8', stdio: 'pipe' }) } }
  catch (e) { return { bien: false, salida: String(e.stderr ?? e.message) } }
}

console.log('\n1. Sin carpeta, no hay traductor')
let r = await fetch(`${API}/api/traductor/disponible`)
ok(r.status === 200 && (await r.json()).disponible === false, 'el servidor dice que no lo tiene, sin error y sin sesión')
ok((await fetch(`${API}/api/traductor/fichero/x/codificador.onnx`)).status === 404, 'y no sirve ningún fichero')

console.log('\n2. El guion prepara la carpeta')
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

console.log('\n3. El servidor lo anuncia y lo sirve')
r = await fetch(`${API}/api/traductor/disponible`)
const m = await r.json()
ok(m.disponible === true && m.version === manifiesto.version && m.ficheros.length === 5 && /no-store/.test(r.headers.get('cache-control') ?? ''),
  'anuncia versión y ficheros, sin sesión y sin caché', m.version)
r = await fetch(`${API}/api/traductor/fichero/${m.version}/codificador.onnx`)
ok(r.status === 200 && await r.text() === 'contenido de codificador.onnx\n', 'el fichero llega entero')
ok(r.headers.get('content-length') === '30' && /immutable/.test(r.headers.get('cache-control') ?? ''), 'con su tamaño (para la barra de progreso) y cacheable para siempre')

console.log('\n4. Solo lo que nombra el manifiesto')
const no = async ruta => (await fetch(`${API}/api/traductor/fichero/${ruta}`)).status === 404
ok(await no(`${m.version}/manifiesto.json`) && await no(`${m.version}/LICENCIA_NOS-MT.txt`), 'ni el manifiesto ni la licencia salen por la ruta de ficheros')
ok(await no(`${m.version}/..%2Fprueba-cerrado.db`) && await no(`${m.version}/%2e%2e%2f%2e%2e%2fpackage.json`) && await no(`${m.version}/.env`),
  'ni nada de fuera de la carpeta')
ok(await no(`otra-version/codificador.onnx`), 'ni un fichero pedido con otra versión')

console.log('\n5. Un fichero cambiado por debajo deja de servirse')
writeFileSync(join(DIR, 'es.code'), 'otro contenido, de otro tamaño\n')
ok(await no(`${m.version}/es.code`), 'si el tamaño no es el del manifiesto, 404 en vez de un fichero que no es')

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
