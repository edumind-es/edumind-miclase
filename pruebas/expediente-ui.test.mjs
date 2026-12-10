/**
 * El expediente de un alumno: una página con todo lo suyo.
 *
 * Sobre la clase sembrada (pruebas/lib/sembrar.mjs) se mira que:
 *  · se abre desde el alumnado de la clase y desde la ficha rápida del Calificador;
 *  · lleva sus notas de todas las áreas (las del boletín), el análisis del
 *    área, las tutorías y sus datos;
 *  · con los datos sensibles apagados no enseña medidas ni evidencias;
 *  · se pasa de un alumno al siguiente, se edita la ficha sin salir, y un
 *    alumno que no es de la clase lo dice en vez de quedarse en blanco.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones, irAlAlumnado, enLamina, irASeguimiento } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'
import { medirCortes } from './lib/nadaCortado.mjs'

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
const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 } })
const p = await ctx.newPage()
const errores = []
p.on('pageerror', e => errores.push(e.message))
await aceptarConfirmaciones(p)

try {
  console.log('\n1. Desde el alumnado de la clase')
  const base = await sembrarClaseConNotas(p, BASE)
  await p.goto(`${BASE}/?aspecto=lamina`, { waitUntil: 'networkidle' })
  await irAlAlumnado(p)
  const abrir = p.locator('[data-expediente-abrir]')
  await abrir.first().waitFor({ timeout: 8000 })
  ok(await abrir.count() === 3, 'cada alumno de la clase tiene su «Expediente»')
  const primero = await abrir.first().getAttribute('data-expediente-abrir')
  await abrir.first().click()
  const exp = p.locator('[data-expediente]')
  await exp.waitFor({ timeout: 8000 })
  ok(new URL(p.url()).pathname === `/expediente/${primero}`, 'abre su página', p.url())
  const nombre = (await exp.locator('[data-expediente-nombre]').innerText()).trim()
  ok(/,/.test(nombre), 'con su nombre en grande', nombre)

  console.log('\n2. Lo que lleva')
  const fila = exp.locator(`[data-expediente-area="${base.asig}"]`)
  await fila.waitFor({ timeout: 8000 })
  await p.waitForFunction(() => /\d,\d\d/.test(document.querySelector('[data-expediente-final]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {})
  ok(/\d,\d\d/.test(await fila.locator('[data-expediente-final]').innerText()), 'la nota final del área, la del boletín', await fila.innerText())
  const analisis = exp.locator('[data-expediente-seccion="area"] [data-analisis-alumno]')
  await analisis.locator('[data-analisis-fila="area"]').waitFor({ timeout: 10000 })
  ok(await analisis.locator('[data-analisis-fila="area"]').count() === 1, 'el análisis del área frente al grupo, dentro de la página')
  ok(await p.locator('.modal-overlay').count() === 0, 'sin abrir ningún diálogo')
  ok(await exp.locator('[data-expediente-seccion="tutorias"] [data-expediente-preparar]').count() === 1, 'las tutorías, con «Preparar tutoría»')
  ok(await exp.locator('[data-expediente-seccion="datos"] [data-expediente-editar]').count() === 1, 'y sus datos, con «Editar la ficha»')
  ok(await exp.locator('[data-expediente-seccion="medidas"], [data-expediente-seccion="evidencias"]').count() === 0, 'con los datos sensibles apagados no hay medidas ni evidencias')
  const lamina = await enLamina(p)
  if (lamina) ok(await p.locator('[aria-current="page"]').first().innerText().then(t => /seguim/i.test(t)).catch(() => false), 'el menú marca «Seguimiento»')
  await p.screenshot({ path: `${TIROS}/expediente-01.png`, fullPage: true })
  {
    const mc = await medirCortes(p)
    ok(mc.desborda.length === 0 && mc.sale.length === 0 && mc.corta.length === 0, 'nada desborda ni se corta a 1440', [...mc.desborda, ...mc.sale, ...mc.corta].slice(0, 3).join(' | '))
    await p.setViewportSize({ width: 390, height: 844 })
    await p.waitForTimeout(400)
    const movil = await medirCortes(p)
    ok(movil.desborda.length === 0 && movil.corta.length === 0, 'ni en un móvil', [...movil.desborda, ...movil.corta].slice(0, 3).join(' | '))
    await p.screenshot({ path: `${TIROS}/expediente-02-movil.png`, fullPage: true })
    await p.setViewportSize({ width: 1440, height: 900 })
  }

  console.log('\n2b. Imprimir: primero para quién, después qué entra')
  {
    await exp.locator('[data-expediente-imprimir]').click()
    const dlg = p.locator('[data-imprimir-expediente]')
    await dlg.waitFor({ timeout: 5000 })
    const secciones = () => dlg.locator('[data-imprimir-exp-seccion]').evaluateAll(els => els.map(e => `${e.getAttribute('data-imprimir-exp-seccion')}:${e.checked ? 1 : 0}`).join())
    ok(await dlg.locator('[data-imprimir-exp-para="docente"]').getAttribute('aria-pressed') === 'true', 'abre «para mí»')
    ok(await secciones() === 'notas:1,analisis:1,respuestas:1,tutorias:1,datos:1', 'con todo marcado (sin medidas: NEAE está apagado)', await secciones())
    await dlg.locator('[data-imprimir-exp-para="familia"]').click()
    ok(await secciones() === 'notas:1,analisis:1,respuestas:1,tutorias:1', 'a la familia no se le ofrecen las observaciones del docente', await secciones())
    await dlg.locator('[data-imprimir-exp-para="alumnado"]').click()
    ok(await secciones() === 'notas:1,respuestas:1', 'al alumno, sus notas y sus respuestas', await secciones())
    ok(/sin ninguna comparaci/i.test(await dlg.locator('[data-imprimir-exp-explica]').innerText()), 'y se dice que va sin comparar con la clase')
    const [fichero] = await Promise.all([p.waitForEvent('download'), dlg.locator('[data-imprimir-exp-guardar]').click()])
    ok(/^expediente-.+-alumnado\.html$/.test(fichero.suggestedFilename()), 'se guarda con su nombre y para quién es', fichero.suggestedFilename())
    const html = (await import('node:fs')).readFileSync(await fichero.path(), 'utf8')
    ok(html.includes('data-expediente-para="alumnado"') && html.includes('data-expediente-doc="notas"') && !html.includes('med. '), 'el documento del alumno lleva sus notas y ninguna mediana del grupo')
    await dlg.locator('[data-imprimir-exp-seccion="notas"]').uncheck()
    await dlg.locator('[data-imprimir-exp-seccion="respuestas"]').uncheck()
    ok(await dlg.locator('[data-imprimir-exp-imprimir]').isDisabled(), 'sin ninguna sección no se puede imprimir')
    await dlg.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await dlg.waitFor({ state: 'detached', timeout: 5000 })

    // Desde una sección: sale solo esa.
    await exp.locator('[data-expediente-imprimir-seccion="tutorias"]').click()
    await dlg.waitFor({ timeout: 5000 })
    ok(await secciones() === 'notas:0,analisis:0,respuestas:0,tutorias:1,datos:0', '«Imprimir» en una sección la trae sola marcada', await secciones())
    const [suelta] = await Promise.all([p.waitForEvent('download'), dlg.locator('[data-imprimir-exp-guardar]').click()])
    const htmlSuelta = (await import('node:fs')).readFileSync(await suelta.path(), 'utf8')
    ok(htmlSuelta.includes('Tutorías y acuerdos') && !htmlSuelta.includes('data-expediente-doc="notas"') && htmlSuelta.includes('data-expediente-para="docente"'), 'y el documento lleva solo las tutorías')
    await p.screenshot({ path: `${TIROS}/expediente-03-imprimir.png` })
    await dlg.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await dlg.waitFor({ state: 'detached', timeout: 5000 })
  }

  console.log('\n3. Editar la ficha sin salir')
  await exp.locator('[data-expediente-editar]').click()
  const ficha = p.getByRole('dialog', { name: 'Editar alumno' })
  await ficha.getByLabel('Observaciones').fill('Se sienta delante.')
  await ficha.getByRole('button', { name: 'Guardar' }).click()
  await ficha.waitFor({ state: 'detached', timeout: 5000 })
  await exp.locator('[data-expediente-observaciones]', { hasText: 'Se sienta delante.' }).waitFor({ timeout: 5000 }).catch(() => {})
  ok((await exp.locator('[data-expediente-observaciones]').innerText()).includes('Se sienta delante.'), 'la observación nueva sale en sus datos')

  console.log('\n3b. Datos personales y de salud')
  {
    await exp.locator('[data-expediente-editar]').click()
    ok(await ficha.locator('[data-ficha-salud]').count() === 0 && await ficha.locator('[data-ficha-contacto]').count() === 1, 'con la salud apagada, la ficha no la ofrece; el contacto sí')
    await ficha.locator('[data-ficha-nacimiento]').fill('2015-03-04')
    await ficha.locator('[data-ficha-contacto]').fill('Su abuela, por las tardes')
    await ficha.getByRole('button', { name: 'Guardar' }).click()
    await ficha.waitFor({ state: 'detached', timeout: 5000 })
    await exp.locator('[data-expediente-contacto]').waitFor({ timeout: 5000 })
    ok((await exp.locator('[data-expediente-contacto]').innerText()).includes('Su abuela') && /2015/.test(await exp.locator('[data-expediente-nacimiento]').innerText()), 'el contacto y la fecha de nacimiento salen en sus datos')
    ok(await exp.locator('[data-expediente-salud]').count() === 0, 'y de salud no se enseña nada')

    // Se enciende la salud en el aparato, como desde «Datos sensibles».
    await p.evaluate(() => {
      const d = { neae: false, evidencias: false, salud: true }
      localStorage.setItem('miclase.sensibles', JSON.stringify(d))
      window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
    })
    await exp.locator('[data-expediente-salud]').waitFor({ timeout: 5000 })
    await exp.locator('[data-expediente-editar]').click()
    ok(await ficha.locator('[data-aviso-salud]').count() === 1, 'encendida, la ficha la ofrece pidiendo anotar solo lo necesario')
    await ficha.locator('[data-ficha-salud]').fill('Alergia a los frutos secos')
    await ficha.getByRole('button', { name: 'Guardar' }).click()
    await ficha.waitFor({ state: 'detached', timeout: 5000 })
    await exp.locator('[data-expediente-salud]', { hasText: 'Alergia' }).waitFor({ timeout: 5000 }).catch(() => {})
    ok((await exp.locator('[data-expediente-salud]').innerText()).includes('Alergia a los frutos secos'), 'y sale en sus datos')

    await exp.locator('[data-expediente-imprimir]').click()
    const dlg = p.locator('[data-imprimir-expediente]')
    const salud = dlg.locator('[data-imprimir-exp-seccion="salud"]')
    ok(await salud.count() === 1 && !(await salud.isChecked()), 'al imprimir se ofrece la salud, sin marcar')
    const [sin] = await Promise.all([p.waitForEvent('download'), dlg.locator('[data-imprimir-exp-guardar]').click()])
    const fs = await import('node:fs')
    ok(!fs.readFileSync(await sin.path(), 'utf8').includes('Alergia') && fs.readFileSync(await sin.path(), 'utf8').includes('Su abuela'), 'sin marcarla, el documento no dice nada de salud')
    await salud.check()
    const [con] = await Promise.all([p.waitForEvent('download'), dlg.locator('[data-imprimir-exp-guardar]').click()])
    ok(fs.readFileSync(await con.path(), 'utf8').includes('Alergia a los frutos secos'), 'marcándola, sí')
    await dlg.locator('[data-imprimir-exp-para="familia"]').click()
    ok(await salud.count() === 0, 'y a la familia no se le ofrece')
    await dlg.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await dlg.waitFor({ state: 'detached', timeout: 5000 })

    // Apagar esconde, no borra: guardar la ficha con la salud escondida la conserva.
    await p.evaluate(() => {
      const d = { neae: false, evidencias: false, salud: false }
      localStorage.setItem('miclase.sensibles', JSON.stringify(d))
      window.dispatchEvent(new CustomEvent('miclase:sensibles', { detail: d }))
    })
    await exp.locator('[data-expediente-salud]').waitFor({ state: 'detached', timeout: 5000 })
    await exp.locator('[data-expediente-editar]').click()
    await ficha.getByRole('button', { name: 'Guardar' }).click()
    await ficha.waitFor({ state: 'detached', timeout: 5000 })
    const guardada = await p.evaluate(async id => (await import('/src/db/localDb.ts')).db.alumnos.get(Number(id)).then(a => a?.salud), primero)
    ok(guardada === 'Alergia a los frutos secos', 'apagada y vuelta a guardar la ficha, la salud se conserva', String(guardada))
  }

  console.log('\n4. De un alumno a otro')
  ok(await exp.locator('[data-expediente-anterior]').count() === 0, 'el primero de la lista no tiene anterior')
  await exp.locator('[data-expediente-siguiente]').click()
  await p.waitForFunction(n => document.querySelector('[data-expediente-nombre]')?.textContent?.trim() !== n, nombre, { timeout: 8000 }).catch(() => {})
  const otro = (await exp.locator('[data-expediente-nombre]').innerText()).trim()
  ok(otro !== nombre && await exp.locator('[data-expediente-anterior]').count() === 1, '«siguiente» pasa al de después, que sí tiene anterior', otro)
  ok(!(await exp.locator('[data-expediente-observaciones]').innerText()).includes('Se sienta delante.'), 'con sus datos, no los del anterior')
  await exp.locator('[data-expediente-volver]').click()
  if (lamina) {
    await p.locator('[data-seguimiento-expedientes]').waitFor({ timeout: 8000 })
    ok(await p.locator('[data-seguimiento-expediente]').count() >= 2, '«Expedientes» vuelve a la lista de Seguimiento, con toda la clase')
  } else {
    await p.locator('[data-alumnado-clase]').waitFor({ timeout: 8000 })
    ok(true, '«Alumnado de la clase» vuelve a la lista')
  }

  console.log('\n4a. Los expedientes, desde Seguimiento')
  {
    await p.goto(BASE + '/', { waitUntil: 'networkidle' })
    if (lamina) await irASeguimiento(p, 'expedientes')
    else { await p.goto(BASE + '/seguimiento?vista=expedientes', { waitUntil: 'networkidle' }) }
    await p.locator(`[data-seguimiento-expediente="${primero}"]`).first().click()
    await p.locator(`[data-expediente="${primero}"]`).waitFor({ timeout: 8000 })
    ok((await exp.locator('[data-expediente-nombre]').innerText()).trim().startsWith(nombre.split(',')[0]), 'la lista de Seguimiento abre el expediente de ese alumno')
    await p.goto(BASE + '/seguimiento?vista=alumnado', { waitUntil: 'networkidle' })
    ok(await p.locator(`[data-seguimiento-expediente="${primero}"]`).waitFor({ timeout: 10000 }).then(() => true).catch(() => false), 'y «Por alumno» lleva también el enlace al expediente')
  }

  console.log('\n4b. Calificar solo a ese alumno')
  {
    await p.goto(`${BASE}/expediente/${primero}?grupo_id=${base.grupo}`, { waitUntil: 'networkidle' })
    await exp.locator(`[data-expediente-calificar="${base.asig}"]`).click()
    const solo = p.locator('[data-solo-alumno]')
    await solo.waitFor({ timeout: 10000 })
    ok(await solo.getAttribute('data-solo-alumno') === primero && /solo a/i.test(await solo.innerText()), 'el Calificador se abre diciendo a quién se califica', (await solo.innerText()).replace(/\s+/g, ' ').slice(0, 80))
    await p.locator('[data-alumno-abrir]').first().waitFor({ timeout: 10000 })
    ok(await p.locator('[data-alumno-abrir]').count() === 1 && await p.locator(`[data-alumno-abrir="${primero}"]`).count() === 1, 'con solo su fila en la tabla')
    await p.screenshot({ path: `${TIROS}/expediente-04-solo.png` })
    await solo.locator('[data-solo-alumno-quitar]').click()
    await p.waitForFunction(() => document.querySelectorAll('[data-alumno-abrir]').length === 3, null, { timeout: 8000 }).catch(() => {})
    ok(await p.locator('[data-alumno-abrir]').count() === 3 && await solo.count() === 0, '«Ver toda la clase» devuelve a los tres y quita el aviso')
    await p.goto(`${BASE}/evaluacion?alumno=${primero}`, { waitUntil: 'networkidle' })
    await solo.locator('[data-solo-alumno-expediente]').click()
    await exp.waitFor({ timeout: 8000 })
    ok(new URL(p.url()).pathname === `/expediente/${primero}`, 'y «Volver a su expediente» vuelve a su página')
  }

  console.log('\n5. Desde la ficha rápida del Calificador')
  await p.goto(`${BASE}/evaluacion?grupo_id=${base.grupo}&asignatura_id=${base.asig}&unidad_id=${base.unidad}`, { waitUntil: 'networkidle' })
  await p.locator('[data-alumno-abrir]').first().click()
  const rapida = p.locator('[data-ficha-rapida]')
  await rapida.getByRole('tab', { name: 'Todas las áreas' }).click()
  await rapida.locator('[data-ficha-rapida-expediente]').click()
  await exp.waitFor({ timeout: 8000 })
  ok(/\/expediente\/\d+/.test(p.url()) && await p.locator('[data-ficha-rapida]').count() === 0, 'la ficha rápida lleva al expediente')

  console.log('\n6. Un alumno que no es de la clase')
  await p.goto(`${BASE}/expediente/99999999?grupo_id=${base.grupo}`, { waitUntil: 'networkidle' })
  ok(await p.locator('[data-expediente-vacio]').waitFor({ timeout: 8000 }).then(() => true).catch(() => false), 'lo dice y ofrece volver, en vez de quedarse en blanco')

  ok(errores.length === 0, 'sin errores en la página', errores.slice(0, 3).join(' | '))
} catch (e) {
  await p.screenshot({ path: `${TIROS}/expediente-error.png` }).catch(() => {})
  console.log('  ✗ EXCEPCIÓN', e.message)
  fallos++
} finally {
  await navegador.close()
}
console.log(fallos ? `\n${fallos} fallos` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
