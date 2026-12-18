/**
 * Los mensajes de la copia de seguridad concuerdan cada cifra con su palabra:
 * «1 clase y 1 alumno», no «1 grupos y 1 alumnos». Se exporta con una clase,
 * se importa ese fichero y se vuelve a exportar con dos.
 */
import { readFileSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const navegador = await chromium.launch()
const errores = []
try {
  const ctx = await navegador.newContext({ viewport: { width: 1300, height: 950 }, acceptDownloads: true })
  const p = await ctx.newPage()
  p.on('pageerror', e => errores.push('PAGEERROR: ' + e.message))
  await aceptarConfirmaciones(p)
  await p.goto(BASE + '/', { waitUntil: 'networkidle' })

  const nuevaClase = (nombre, alumno) => p.evaluate(async ({ nombre, alumno }) => {
    const q = await import('/src/db/queries.ts')
    const g = await q.crearGrupo({ nombre, etapa: 'primaria', curso: '6', comunidad: 'Galicia', curso_escolar: '2026-2027', color: '#1a4a7a' })
    await q.crearAlumno({ nombre: alumno, apellidos: 'Proba', neae: 0 }, g)
    localStorage.setItem('miclase_clase_activa', String(g))
  }, { nombre, alumno })

  const CLAVE = 'clave-de-proba'
  const exportar = async () => {
    await p.getByTitle('Exportar / Importar copia de seguridad').first().click()
    await p.getByRole('button', { name: /Exportar mis datos/ }).click()
    await p.getByPlaceholder('Contraseña de cifrado (mín. 6 caracteres)').fill(CLAVE)
    await p.getByPlaceholder('Confirmar contraseña').fill(CLAVE)
    const [descarga] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Exportar y descargar/ }).click()])
    const aviso = p.getByText(/exportada con/)
    await aviso.waitFor({ timeout: 10000 })
    const texto = await aviso.innerText()
    const ruta = await descarga.path()
    await p.getByRole('button', { name: 'Cerrar' }).first().click()
    return { texto, contenido: readFileSync(ruta, 'utf8') }
  }

  console.log('\n1. Con una clase y un alumno, en singular')
  await nuevaClase('6ºA', 'Uxía')
  await p.reload({ waitUntil: 'networkidle' })
  const una = await exportar()
  ok(/con 1 clase y 1 alumno, sin fotos/.test(una.texto), 'al exportar: «1 clase y 1 alumno»', una.texto)
  ok(!/grupos|1 alumnos/.test(una.texto), 'ni «grupos» ni «1 alumnos»', una.texto)

  console.log('\n2. Al importar ese fichero, también en singular')
  await p.getByTitle('Exportar / Importar copia de seguridad').first().click()
  await p.getByRole('button', { name: /Importar backup existente/ }).click()
  await p.locator('input[type="file"][accept*=".miclase"]').setInputFiles({ name: 'copia.miclase', mimeType: 'application/json', buffer: Buffer.from(una.contenido) })
  await p.getByPlaceholder('Contraseña del backup').fill(CLAVE)
  await p.getByRole('button', { name: /Descifrar e importar/ }).click()
  const importada = p.getByText(/Importación completada/)
  await importada.waitFor({ timeout: 10000 })
  const textoImp = await importada.innerText()
  ok(/1 clase, 1 alumno y 0 calificaciones/.test(textoImp), 'al importar: «1 clase, 1 alumno y 0 calificaciones»', textoImp)
  await p.getByRole('button', { name: 'Cerrar' }).first().click()

  console.log('\n3. Con dos clases y dos alumnos, en plural')
  await nuevaClase('6ºB', 'Brais')
  await p.reload({ waitUntil: 'networkidle' })
  const dos = await exportar()
  ok(/con 2 clases y 2 alumnos/.test(dos.texto), 'al exportar: «2 clases y 2 alumnos»', dos.texto)

  await ctx.close()
} catch (e) {
  console.error(e)
  fallos++
} finally {
  await navegador.close()
}

if (errores.length) { console.log(errores.join('\n')); fallos++ }
console.log(fallos ? `\n✗ ${fallos} fallo(s)` : '\n✓ mensajes de la copia bien')
process.exit(fallos ? 1 : 0)
