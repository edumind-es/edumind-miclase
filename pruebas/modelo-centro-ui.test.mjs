/**
 * El modelo de acta de centro de punta a punta, con un centro inventado:
 * importarlo desde «Modelos» (se guarda como modelo propio, con maqueta e
 * identidad, sin ninguna petición al servidor), rechazar un fichero que no lo
 * es, exportarlo, editarlo sin perder la maqueta, crear una tutoría con él
 * (campos del centro, casillas, número de reunión propuesto), su acta con la
 * cabecera y los firmantes del centro, y lo que pasa al borrar el modelo: la
 * tutoría conserva su maqueta y el acta sale sin logos, diciéndolo.
 * Ver frontend/src/db/modeloCentro.ts.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
process.env.SCRATCH ||= '/tmp/miclase-pruebas'
mkdirSync(process.env.SCRATCH, { recursive: true })
const FIXTURE = 'pruebas/fixtures/modelo_centro_inventado.miclase-modelo.json'

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 }, acceptDownloads: true })
const p = await ctx.newPage()
const erroresConsola = []
p.on('pageerror', e => erroresConsola.push('PAGEERROR: ' + e.message))
const escrituras = []
p.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/')) escrituras.push(`${r.method()} ${r.url()}`) })
await aceptarConfirmaciones(p)

const filas = (tabla) => p.evaluate(async (tabla) => {
  const q = await import('/src/db/localDb.ts')
  return q.db.table(tabla).toArray()
}, tabla)
const vivos = async (tabla) => (await filas(tabla)).filter(x => !x.deleted_at)
const editor = p.locator('[data-tutoria-editor]')
const dialogo = p.locator('[data-modelos-tutoria]')
const msg = dialogo.locator('[data-modelos-msg]')

try {
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const ids = await p.evaluate(async () => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({
      nombre: '6ºA', etapa: 'primaria', curso: '6',
      comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a',
    })
    const uxia = await q.crearAlumno({ nombre: 'Uxía', apellidos: 'Ferreiro', neae: 0 }, g)
    localStorage.setItem('miclase_clase_activa', String(g))
    return { g, uxia }
  })
  await p.goto(BASE + '/tutorias', { waitUntil: 'networkidle' })
  await p.locator('[data-tutoria-nueva]').waitFor({ timeout: 8000 })
  escrituras.length = 0

  console.log('\n1. Importar el modelo del centro')
  await p.locator('[data-modelos-abrir]').click()
  ok(await dialogo.locator('[data-modelo-importar]').count() === 1, '«Modelos» ofrece importar el modelo de centro')
  await dialogo.locator('[data-modelo-importar-fichero]').setInputFiles(FIXTURE)
  await msg.getByText(/importado/).waitFor({ timeout: 5000 })
  let mods = await vivos('modelos_tutoria')
  const mod = mods[0]
  ok(mods.length === 1 && mod.nombre === 'Acta de titoría · CEIP de Proba', 'queda como modelo propio', mod?.nombre)
  ok(mod?.id > 1000000 && !!mod?.updated_at, 'con id del aparato y sello (pasa por nuevo())', `id=${mod?.id}`)
  ok(mod?.formato?.campos?.length === 10 && mod?.identidad?.logo_izquierda?.startsWith('data:image/png'), 'con su maqueta y su logo')
  ok(await dialogo.locator(`[data-modelo-fila="propio:${mod.id}"] [data-modelo-de-centro]`).count() === 1, 'y se marca «de centro» en la lista')
  ok(escrituras.length === 0, 'sin escribir nada en el servidor', escrituras.join(' '))

  console.log('\n2. Un fichero que no es un modelo')
  const falso = process.env.SCRATCH + '/no-es-modelo.json'
  writeFileSync(falso, JSON.stringify({ clases: [], alumnos: [] }))
  await dialogo.locator('[data-modelo-importar-fichero]').setInputFiles(falso)
  await msg.getByText(/No se pudo importar/).waitFor({ timeout: 5000 })
  ok((await msg.innerText()).includes('no es un modelo'), 'se rechaza y se dice por qué', await msg.innerText())
  ok((await vivos('modelos_tutoria')).length === 1, 'y no se guarda nada')

  console.log('\n3. Exportarlo y editarlo')
  const descarga = p.waitForEvent('download')
  await dialogo.locator(`[data-modelo-fila="propio:${mod.id}"] [data-modelo-exportar]`).click()
  const fichero = await descarga
  const ruta = process.env.SCRATCH + '/modelo-exportado.json'
  await fichero.saveAs(ruta)
  const exportado = JSON.parse(readFileSync(ruta, 'utf8'))
  ok(fichero.suggestedFilename() === 'acta-de-titoria-ceip-de-proba.miclase-modelo.json', 'el fichero se llama por el modelo', fichero.suggestedFilename())
  ok(exportado.miclase_modelo === 1 && exportado.formato.firmantes.length === 2 && exportado.identidad.codigo === 'Código 00000000', 'y lleva maqueta e identidad')
  await dialogo.locator(`[data-modelo-fila="propio:${mod.id}"] [data-modelo-editar]`).click()
  await dialogo.locator('[data-modelo-nombre]').fill('Acta de titoría do centro')
  await dialogo.locator('[data-modelo-guardar]').click()
  await msg.getByText(/guardado/).waitFor({ timeout: 5000 })
  const editado = (await vivos('modelos_tutoria'))[0]
  ok(editado.nombre === 'Acta de titoría do centro' && editado.formato?.campos?.length === 10 && !!editado.identidad?.logo_izquierda,
     'editar el modelo no le quita la maqueta ni el logo')
  await dialogo.getByRole('button', { name: 'Cerrar' }).click()

  console.log('\n4. Una tutoría con el modelo del centro')
  await p.locator('[data-tutoria-nueva]').click()
  await p.locator(`[data-modelo="propio:${mod.id}"]`).click()
  await editor.waitFor({ timeout: 5000 })
  const campos = await editor.locator('[data-campo-centro]').evaluateAll(els => els.map(e => e.getAttribute('data-campo-centro')))
  ok(campos.join() === 'lugar,caracter,numero,remate,titor,proposito', 'el editor pide solo los campos que no salen de la tutoría', campos.join())
  ok((await editor.locator('[data-acta-de-centro]').innerText()).includes('Acta de titoría do centro'), 'y dice con qué maqueta saldrá el acta')
  await editor.locator('[data-tutoria-fecha]').fill('2026-11-12T16:30')
  await editor.locator(`[data-tutoria-alumno="${ids.uxia}"]`).check()
  await editor.locator('#tut-campo-lugar').fill('Aula de 6.º')
  await editor.locator('[data-campo-centro="caracter"] [data-campo-opcion="Urxente"]').click()
  ok(await editor.locator('[data-campo-opcion="Urxente"]').getAttribute('aria-pressed') === 'true', 'la casilla elegida queda marcada')
  await editor.locator('[data-campo-sugerir]').waitFor({ timeout: 4000 })
  ok((await editor.locator('[data-campo-sugerir]').innerText()).trim() === 'Poner 1', 'propone el número de reunión', await editor.locator('[data-campo-sugerir]').innerText())
  await editor.locator('[data-campo-sugerir]').click()
  await editor.locator('#tut-campo-remate').fill('17:15')
  await editor.locator('[data-asistente-anadir]').click()
  await editor.locator('[data-asistente-nombre]').fill('Ana Ferreiro')
  await editor.locator('[data-asistente-rol]').fill('Nai')
  await editor.locator('#tut-ap-temas').fill('Lectura na casa.')
  await editor.locator('[data-acuerdo-anadir]').click()
  await editor.locator('[data-acuerdo-texto]').fill('Ler 20 minutos cada día')
  await editor.locator('[data-tutoria-guardar]').click()
  await editor.getByText('Tutoría guardada en este dispositivo.').waitFor({ timeout: 5000 })
  const tut = (await vivos('tutorias'))[0]
  ok(tut?.formato?.titulo?.includes('rexistro de titoría') && tut?.modelo_clave === `propio:${mod.id}`, 'la tutoría lleva su copia de la maqueta')
  ok(JSON.stringify(tut?.campos) === JSON.stringify({ lugar: 'Aula de 6.º', caracter: 'Urxente', numero: '1', remate: '17:15' }),
     'y los campos escritos, por su clave', JSON.stringify(tut?.campos))
  ok(!('identidad' in tut), 'sin los logos, que se quedan en el modelo')

  console.log('\n5. El acta con la maqueta del centro')
  const bajarActa = async (nombre) => {
    const d = p.waitForEvent('download')
    await editor.locator('[data-tutoria-acta-guardar]').click()
    const f = await d
    await f.saveAs(process.env.SCRATCH + '/' + nombre)
    return { nombre: f.suggestedFilename(), html: readFileSync(process.env.SCRATCH + '/' + nombre, 'utf8') }
  }
  const acta = await bajarActa('acta-centro.html')
  ok(acta.nombre.startsWith('acta-titoria-2026-11-12'), 'se llama por la fecha', acta.nombre)
  ok(acta.html.includes('data-acta-centro') && acta.html.includes('<html lang="gl">'), 'sale con la maqueta del centro, en galego')
  ok(acta.html.includes('Colexio de Educación Primaria de Proba') && acta.html.includes('<img src="data:image/png'), 'con el nombre y el logo del centro')
  ok(acta.html.includes('Ferreiro, Uxía') && acta.html.includes('Aula de 6.º') && acta.html.includes('17:15') && acta.html.includes('Ana Ferreiro (Nai)'),
     'con los campos de la cabecera')
  ok(/Urxente<span class="cas si">/.test(acta.html), 'la casilla «Urxente» marcada')
  ok(acta.html.includes('Ler 20 minutos cada día') && acta.html.includes('O/A mestre/a especialista'), 'los acuerdos y los firmantes del centro')
  ok(acta.html.includes('data:font/woff2') && !acta.html.includes("url('/fonts/"), 'y las fuentes dentro, sin depender de la app')
  ok(acta.html.includes("font-family: 'Xunta Sans'") && acta.html.includes('NM type – Xunta de Galicia 2020'), 'en Xunta Sans, con el crédito de sus autores')
  await editor.getByRole('button', { name: 'Cerrar' }).click()

  console.log('\n6. Borrar el modelo no cambia la tutoría')
  await p.locator('[data-modelos-abrir]').click()
  await dialogo.locator(`[data-modelo-fila="propio:${mod.id}"] [data-modelo-borrar]`).click()
  await msg.getByText(/borrado/).waitFor({ timeout: 5000 })
  await dialogo.getByRole('button', { name: 'Cerrar' }).click()
  await p.locator(`[data-tutoria-fila="${tut.id}"]`).click()
  await editor.waitFor({ timeout: 5000 })
  await editor.locator('[data-acta-sin-logos]').waitFor({ timeout: 4000 }).catch(() => {})
  ok(await editor.locator('[data-acta-sin-logos]').count() === 1, 'el editor avisa de que el acta saldrá sin logos')
  ok(await editor.locator('[data-campo-centro]').count() === 6 && await editor.locator('#tut-campo-lugar').inputValue() === 'Aula de 6.º',
     'los campos del centro siguen ahí, con lo escrito')
  const sinLogos = await bajarActa('acta-centro-sin-logos.html')
  ok(sinLogos.html.includes('data-acta-centro') && !sinLogos.html.includes('<img') && sinLogos.html.includes('Aula de 6.º'),
     'y el acta sale con la maqueta, sin logos')
  ok(escrituras.length === 0, 'nada de todo esto ha escrito en el servidor', escrituras.join(' '))
} catch (e) {
  console.error(e)
  fallos++
} finally {
  await navegador.close()
}

if (erroresConsola.length) { console.log(erroresConsola.join('\n')); fallos++ }
console.log(fallos ? `\n✗ ${fallos} fallo(s)` : '\n✓ modelo de acta de centro bien')
process.exit(fallos ? 1 : 0)
