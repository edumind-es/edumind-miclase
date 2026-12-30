/**
 * El Calificador en el móvil: en la barra, el área no se pisa con el
 * trimestre; en el panel de una casilla, los botones y la nota no tapan el
 * nombre del instrumento ni se salen. Y una clase nueva nace con el curso
 * escolar de la fecha del aparato, no con uno fijo.
 *
 * Se mide lo que se ve (rectángulos del texto ya recortado), no los estilos.
 */
import { mkdirSync } from 'node:fs'
import { navegadorChromium, aceptarConfirmaciones } from './lib/entorno.mjs'
import { sembrarClaseConNotas } from './lib/sembrar.mjs'

const chromium = await navegadorChromium()
const BASE = process.env.BASE || 'http://127.0.0.1:5173'
const TIROS = (process.env.SCRATCH || '/tmp/miclase-pruebas') + '/tiros'
mkdirSync(TIROS, { recursive: true })

let fallos = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

/**
 * Trozos de texto y botones visibles de `raiz` que se pisan entre sí o se
 * salen de ella. Cada texto cuenta con lo que deja ver su caja si recorta.
 */
const medir = (p, raiz) => p.locator(raiz).evaluate((r) => {
  const marco = r.getBoundingClientRect(), piezas = []
  const paseo = document.createTreeWalker(r, NodeFilter.SHOW_TEXT)
  while (paseo.nextNode()) {
    const n = paseo.currentNode
    if (!n.textContent.trim() || getComputedStyle(n.parentElement).visibility === 'hidden') continue
    const rango = document.createRange(); rango.selectNodeContents(n)
    for (const c of rango.getClientRects()) {
      let caja = { l: c.left, r: c.right, t: c.top, b: c.bottom }
      for (let x = n.parentElement; x && x !== r; x = x.parentElement) if (getComputedStyle(x).overflow !== 'visible') {
        const k = x.getBoundingClientRect()
        caja = { l: Math.max(caja.l, k.left), r: Math.min(caja.r, k.right), t: Math.max(caja.t, k.top), b: Math.min(caja.b, k.bottom) }
      }
      if (caja.r - caja.l > 1 && caja.b - caja.t > 1) piezas.push({ que: n.textContent.trim().slice(0, 24), duenyo: n.parentElement.closest('button, a') ?? n.parentElement, ...caja })
    }
  }
  for (const b of r.querySelectorAll('button, a, .sigla-area')) {
    const c = b.getBoundingClientRect()
    if (c.width) piezas.push({ que: `[${(b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24)}]`, duenyo: b, l: c.left, r: c.right, t: c.top, b: c.bottom })
  }
  const pisa = [], sale = []
  piezas.forEach((a, i) => {
    if (a.l < marco.left - 1 || a.r > marco.right + 1) sale.push(a.que)
    for (const o of piezas.slice(i + 1)) {
      if (a.duenyo.contains(o.duenyo) || o.duenyo.contains(a.duenyo)) continue
      if (Math.min(a.r, o.r) - Math.max(a.l, o.l) > 2 && Math.min(a.b, o.b) - Math.max(a.t, o.t) > 3) pisa.push(`${a.que} × ${o.que}`)
    }
  })
  return { pisa: [...new Set(pisa)], sale: [...new Set(sale)] }
})

const navegador = await chromium.launch()
const errores = []
try {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } })
  const p = await ctx.newPage()
  p.on('pageerror', e => errores.push(e.message))
  await aceptarConfirmaciones(p)
  const s = await sembrarClaseConNotas(p, BASE)

  for (const aspecto of ['lamina', 'clasico']) for (const nombre of ['Ciencias Sociales', 'Educación Plástica y Visual']) {
    await p.evaluate(async ([id, n]) => {
      const { db } = await import('/src/db/localDb.ts')
      await db.asignaturas.update(id, { nombre_display: n })
    }, [s.asig, nombre])
    for (const [ancho, alto] of [[360, 740], [390, 844], [430, 932], [820, 1180], [1440, 900]]) {
      await p.setViewportSize({ width: ancho, height: alto })
      await p.goto(`${BASE}/evaluacion?aspecto=${aspecto}&grupo_id=${s.grupo}&asignatura_id=${s.asig}&unidad_id=${s.unidad}`, { waitUntil: 'networkidle' })
      await p.evaluate(() => document.fonts.ready)
      await p.getByRole('button', { name: 'Entendido' }).click({ timeout: 1200 }).catch(() => {})
      const donde = `${aspecto}, «${nombre}», ${ancho} px`
      if (aspecto === 'lamina') {
        const barra = await medir(p, '[data-marco-superior]')
        ok(!barra.pisa.length && !barra.sale.length, `barra sin pisarse (${donde})`, [...barra.pisa, ...barra.sale].join(' | '))
        const sigla = await p.locator('[data-marco-area] .sigla-area').isVisible()
        const voz = await p.locator('[data-marco-area]').getAttribute('aria-label')
        ok(sigla && voz.includes(nombre), `el área se reconoce y su nombre entero se lee en voz alta (${ancho} px)`)
      }
      await p.locator('.matriz .celda-btn').first().click()
      await p.locator('[data-franja-instrumento]').waitFor()
      const franja = await medir(p, '[data-franja-instrumento]')
      ok(!franja.pisa.length && !franja.sale.length, `panel sin taparse ni salirse (${donde})`, [...franja.pisa, ...franja.sale].slice(0, 5).join(' | '))
      const lado = await p.locator('[data-franja-instrumento]').evaluate(f => f.children[1].getBoundingClientRect().top < f.children[0].getBoundingClientRect().bottom)
      if (ancho === 1440) ok(lado, 'en el ordenador, la nota sigue al lado del instrumento')
      await p.screenshot({ path: `${TIROS}/movil-${aspecto}-${ancho}.png` })
      await p.keyboard.press('Escape')
    }
  }
  await ctx.close()

  // Una clase nueva, con el reloj del aparato en dos cursos distintos
  for (const [hoy, curso] of [['2027-08-31T12:00:00', '2026-2027'], ['2027-09-01T00:10:00', '2027-2028']]) {
    const c = await navegador.newContext({ timezoneId: 'Europe/Madrid', locale: 'es-ES' })
    const q = await c.newPage()
    q.on('pageerror', e => errores.push(e.message))
    await q.clock.setFixedTime(new Date(`${hoy}+02:00`))
    await q.goto(BASE + '/grupos/nuevo', { waitUntil: 'networkidle' })
    ok(await q.getByLabel('Curso escolar').inputValue() === curso, `el ${hoy.slice(0, 10)} una clase nueva propone ${curso}`)
    const sinCurso = await q.evaluate(async () => {
      const { useAppStore } = await import('/src/store/useAppStore.ts')
      const { db } = await import('/src/db/localDb.ts')
      return (await db.grupos.get(await useAppStore.getState().crearGrupo({ nombre: '1ºA' }))).curso_escolar
    })
    ok(sinCurso === curso, 'y si se crea sin decirlo, se guarda ese', sinCurso)
    await c.close()
  }
} catch (e) {
  console.error(e)
  fallos++
} finally {
  await navegador.close()
}
ok(errores.length === 0, 'sin errores en la página', errores.slice(0, 3).join(' | '))
console.log(fallos ? `\n✗ ${fallos} fallo(s)` : '\n✓ Calificador en el móvil bien')
process.exit(fallos ? 1 : 0)
