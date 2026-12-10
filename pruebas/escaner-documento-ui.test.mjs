/**
 * Escanear un documento como evidencia, de punta a punta: desde el diálogo de
 * evidencias de una pasada de clase, con una «foto» de una hoja en ángulo
 * sobre una mesa oscura.
 *
 *  · la hoja se encuentra sola y sus cuatro esquinas salen en su sitio;
 *  · enderezada, llena el lienzo;
 *  · arrastrar tapa una zona, «Deshacer» la devuelve;
 *  · lo que se guarda es UNA evidencia de tipo foto, en JPEG, del alumno;
 *  · una foto sin hoja no se endereza sola: lo dice y deja las esquinas a mano.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

const chromium = await navegadorChromium()
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH + '/tiros', { recursive: true })
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const TIROS = process.env.SCRATCH + '/tiros'

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1180, height: 900 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

const HOJA = [[260, 150], [980, 90], [1060, 700], [180, 790]]
/** Una «foto» de 1200×900: mesa oscura y, si se pide, una hoja clara en ángulo con algo escrito. */
const foto = (conHoja) => p.evaluate(({ hoja, conHoja }) => {
  const c = document.createElement('canvas')
  c.width = 1200; c.height = 900
  const x = c.getContext('2d')
  x.fillStyle = '#2b2b2b'; x.fillRect(0, 0, 1200, 900)
  if (conHoja) {
    x.fillStyle = '#f2f2f2'
    x.beginPath(); hoja.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill()
    x.fillStyle = '#111'
    x.font = '36px sans-serif'
    x.fillText('Nome: Uxía Ferreiro', 330, 230)
    for (let i = 0; i < 6; i++) x.fillRect(330, 300 + i * 55, 560, 6)
  }
  return c.toDataURL('image/png').split(',')[1]
}, { hoja: HOJA, conHoja })

try {
  const base = await sembrarClaseConNotas(p, BASE)
  await p.evaluate(async (b) => {
    const q = await import('/src/db/queries.ts')
    const taboa = (await q.getFamilias(b.asig)).find(f => f.tipo !== 'prueba-escrita')
    const unidad = (await q.getUnidades(b.asig)).find(u => u.id === b.unidad)
    const criterio = unidad.criterios.find(c => c.instrumentos.some(v => v.instrumento_id === taboa.id)).criterio_id
    const cuaderno = await q.crearInstrumentoHijo(taboa.id, { nombre: 'Cuaderno', tipo: 'portfolio' })
    await q.asignarCriterioAColumna(cuaderno, unidad.id, criterio)
    const d = { neae: false, evidencias: true }
    localStorage.setItem('miclase.sensibles', JSON.stringify(d))
  }, base)
  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}&unidad_id=${base.unidad}`, { waitUntil: 'networkidle' })
  await p.locator('[data-nota-abrir]').first().click()
  await p.locator('[data-nota-directa] [data-evidencia-clase-abrir]').click()
  const evidencias = p.locator('[data-evidencia-clase]')
  await evidencias.waitFor()

  console.log('\n1. «Escanear» está junto a foto, audio y vídeo')
  const boton = evidencias.locator('[data-escanear-documento]')
  ok(await boton.isVisible(), 'el botón sale en la captura de evidencias')
  await boton.click()
  const esc = p.locator('[data-escaner-doc]')
  await esc.waitFor()
  ok(await esc.getAttribute('data-paso') === 'foto', 'empieza pidiendo la foto')

  console.log('\n2. Una foto sin hoja no se endereza sola')
  await esc.locator('[data-escaner-doc-fichero]').setInputFiles({ name: 'mesa.png', mimeType: 'image/png', buffer: Buffer.from(await foto(false), 'base64') })
  await esc.locator('[data-escaner-doc-deteccion]').waitFor({ timeout: 10000 })
  ok(await esc.locator('[data-escaner-doc-deteccion]').getAttribute('data-escaner-doc-deteccion') === 'manual', 'dice que no la ha encontrado')
  ok(await esc.locator('[data-escaner-doc-esquina]').count() === 4, 'y deja las cuatro esquinas para ponerlas a mano')
  await esc.locator('[data-escaner-doc-otra]').click()

  console.log('\n3. La hoja en ángulo se encuentra sola')
  await esc.locator('[data-escaner-doc-fichero]').setInputFiles({ name: 'hoja.png', mimeType: 'image/png', buffer: Buffer.from(await foto(true), 'base64') })
  await esc.locator('[data-escaner-doc-deteccion="auto"]').waitFor({ timeout: 10000 })
  ok(true, 'dice que la ha encontrado')
  const lienzo = esc.locator('[data-escaner-doc-lienzo]')
  const caja = await lienzo.boundingBox()
  const esquinas = []
  for (let i = 0; i < 4; i++) {
    const b = await esc.locator(`[data-escaner-doc-esquina="${i}"]`).boundingBox()
    esquinas.push([(b.x + b.width / 2 - caja.x) * 1200 / caja.width, (b.y + b.height / 2 - caja.y) * 900 / caja.height])
  }
  ok(esquinas.every(([x, y], i) => Math.hypot(x - HOJA[i][0], y - HOJA[i][1]) < 20), 'con las cuatro esquinas en su sitio', JSON.stringify(esquinas.map(e => e.map(Math.round))))
  ok((await esc.locator('[data-escaner-doc-esquina="0"]').boundingBox()).width >= 44, 'cada esquina mide 44 px para el dedo')
  await p.screenshot({ path: `${TIROS}/escaner-documento-esquinas.png` })

  console.log('\n4. Enderezada, la hoja llena el lienzo')
  await esc.locator('[data-escaner-doc-enderezar]').click()
  await esc.locator('[data-escaner-doc-tapadas]').waitFor()
  const leer = () => lienzo.evaluate(c => {
    const x = c.getContext('2d')
    const px = (fx, fy) => x.getImageData(Math.floor(fx * c.width), Math.floor(fy * c.height), 1, 1).data[0]
    return { ancho: c.width, alto: c.height, bordes: [px(0.03, 0.03), px(0.97, 0.03), px(0.97, 0.97), px(0.03, 0.97)], nombre: (() => {
      // ¿Cuántos píxeles oscuros hay en la franja del nombre?
      const d = x.getImageData(0, 0, c.width, Math.floor(c.height * 0.3)).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) if (d[i] < 60) n++
      return n
    })() }
  })
  const derecha = await leer()
  ok(derecha.bordes.every(v => v > 200), 'papel hasta las cuatro esquinas, sin mesa', JSON.stringify(derecha.bordes))
  ok(derecha.ancho > derecha.alto && Math.abs(derecha.ancho / derecha.alto - 1.2) < 0.2, 'con la proporción de la hoja', `${derecha.ancho}×${derecha.alto}`)
  ok(derecha.nombre > 300, 'y lo escrito se lee', String(derecha.nombre))

  console.log('\n5. Tapar y deshacer')
  const c2 = await lienzo.boundingBox()
  const arrastrar = async () => {
    await p.mouse.move(c2.x + c2.width * 0.12, c2.y + c2.height * 0.06)
    await p.mouse.down()
    await p.mouse.move(c2.x + c2.width * 0.5, c2.y + c2.height * 0.15, { steps: 4 })
    await p.mouse.move(c2.x + c2.width * 0.75, c2.y + c2.height * 0.24, { steps: 4 })
    await p.mouse.up()
  }
  await arrastrar()
  await esc.locator('[data-escaner-doc-tapadas="1"]').waitFor({ timeout: 5000 })
  const tapada = await leer()
  ok(tapada.nombre < derecha.nombre * 0.2, 'el nombre deja de leerse', `${derecha.nombre} → ${tapada.nombre}`)
  await esc.locator('[data-escaner-doc-deshacer]').click()
  await esc.locator('[data-escaner-doc-tapadas="0"]').waitFor({ timeout: 5000 })
  ok((await leer()).nombre === derecha.nombre, '«Deshacer» lo devuelve tal como estaba')
  await arrastrar()
  await esc.locator('[data-escaner-doc-tapadas="1"]').waitFor({ timeout: 5000 })
  ok(await esc.locator('[data-escaner-doc-deshacer]').isEnabled(), 'con una zona tapada, «Deshacer» sigue disponible')
  await p.screenshot({ path: `${TIROS}/escaner-documento-tapado.png` })

  console.log('\n6. Se guarda como una evidencia de foto')
  await esc.locator('[data-escaner-doc-guardar]').click()
  await esc.waitFor({ state: 'detached', timeout: 10000 })
  await evidencias.locator('[data-evidencia-clase-aviso]').waitFor({ timeout: 10000 })
  const guardada = await p.evaluate(async () => {
    const l = await import('/src/db/localDb.ts')
    const evs = (await l.db.evidencias.toArray()).filter(e => !e.deleted_at)
    return { n: evs.length, tipo: evs[0]?.tipo, mime: evs[0]?.mime, peso: evs[0]?.blob?.size, alumno: evs[0]?.alumno_id }
  })
  ok(guardada.n === 1 && guardada.tipo === 'foto' && guardada.mime === 'image/jpeg' && guardada.peso > 2000 && !!guardada.alumno,
    'una sola evidencia, de tipo foto, en JPEG y de un alumno', JSON.stringify(guardada))
  ok(guardada.peso < 600_000, 'y ligera', `${Math.round(guardada.peso / 1024)} KB`)

  ok(errores.length === 0, 'sin errores en la página', errores.slice(0, 3).join(' | '))
} catch (e) {
  console.log('  ✗ FALLO inesperado — ' + e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n${fallos} fallos` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
