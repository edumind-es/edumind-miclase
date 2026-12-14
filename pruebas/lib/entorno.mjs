/**
 * Lo común a todas las pruebas: navegador, puertos y procesos.
 *
 * Antes cada fichero traía cableada la ruta de Playwright al node_modules de
 * otro proyecto (`/var/www/pasos_v2`) y los puertos 3999 y 5173 a pelo. Eso
 * hacía que las pruebas de MiClase se rompieran al tocar un proyecto ajeno, y
 * que dos tandas a la vez —o un servidor viejo que se quedó vivo— se pisaran
 * sin avisar. Ya pasó: una tanda dio «todo correcto» contra un backend
 * anterior a los cambios.
 */
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// ─── Navegador ───────────────────────────────────────────────────────────

/**
 * Playwright es dependencia de desarrollo del proyecto. Se busca también en
 * los sitios donde vivía antes, para que una copia del repo sin `npm install`
 * lo diga con claridad en vez de reventar con un error de módulo no
 * encontrado.
 */
export async function navegadorChromium() {
  const candidatos = [
    'playwright',
    resolve(RAIZ, 'node_modules/playwright/index.mjs'),
    '/var/www/pasos_v2/node_modules/playwright/index.mjs',
  ]
  for (const c of candidatos) {
    let mod
    try { mod = await import(c) } catch { continue /* siguiente */ }
    return conIdiomaElegido(mod.chromium)
  }
  throw new Error(
    'No se encuentra Playwright. Ejecuta `npm install` en la raíz del proyecto.')
}

/**
 * La app pregunta el idioma la primera vez que se abre (`ElegirIdioma`), con
 * un diálogo que tapa todo. Las pruebas abren siempre un navegador nuevo, así
 * que cada página nace con el castellano ya elegido. Una prueba que quiera ver
 * la pregunta añade después su propio `addInitScript` que borre
 * `miclase.idioma`: los scripts de inicio corren en el orden en que se añaden.
 */
const IDIOMA_ELEGIDO = () => {
  try { if (!localStorage.getItem('miclase.idioma')) localStorage.setItem('miclase.idioma', 'es') } catch { /* about:blank */ }
}

function conIdiomaElegido(chromium) {
  return new Proxy(chromium, {
    get(destino, prop) {
      if (prop !== 'launch') return Reflect.get(destino, prop)
      return async (...args) => {
        const navegador = await destino.launch(...args)
        const newContext = navegador.newContext.bind(navegador)
        navegador.newContext = async (...a) => {
          const ctx = await newContext(...a)
          await ctx.addInitScript(IDIOMA_ELEGIDO)
          return ctx
        }
        // `browser.newPage()` crea su propio contexto sin pasar por newContext
        const newPage = navegador.newPage.bind(navegador)
        navegador.newPage = async (...a) => {
          const p = await newPage(...a)
          await p.context().addInitScript(IDIOMA_ELEGIDO)
          return p
        }
        return navegador
      }
    },
  })
}

/**
 * Un módulo instalado en el `node_modules` de un subproyecto.
 *
 * Las pruebas los importaban por ruta absoluta (`/var/www/edumind_miclase/...`),
 * que solo funciona en este servidor. Lo destapó la integración continua en su
 * segunda ejecución.
 *
 *   const { SignJWT } = await moduloDe('backend', 'jose/dist/webapi/index.js')
 */
export function moduloDe(subproyecto, ruta) {
  return import(pathToFileURL(resolve(RAIZ, subproyecto, 'node_modules', ruta)).href)
}

// ─── Puertos ─────────────────────────────────────────────────────────────

/**
 * Un puerto que el sistema da por libre en este instante.
 * Con puertos fijos, dos tandas simultáneas —o un proceso que sobrevivió a la
 * anterior— se estorban y el resultado no significa nada.
 */
export function puertoLibre() {
  return new Promise((listo, fallo) => {
    const s = createServer()
    s.on('error', fallo)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => listo(port))
    })
  })
}

// ─── Procesos ────────────────────────────────────────────────────────────

const enMarcha = []

/** Arranca un proceso hijo y lo apunta para poder pararlo al terminar. */
export function arrancar(nombre, comando, args, opciones = {}) {
  const hijo = spawn(comando, args, {
    cwd: opciones.cwd ? resolve(RAIZ, opciones.cwd) : RAIZ,
    env: { ...process.env, ...(opciones.env || {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const registro = { nombre, hijo, salida: [] }
  const guardar = (b) => {
    registro.salida.push(b.toString())
    if (registro.salida.length > 200) registro.salida.shift()
  }
  hijo.stdout.on('data', guardar)
  hijo.stderr.on('data', guardar)
  enMarcha.push(registro)
  return registro
}

/** Para todo lo arrancado. Se llama pase lo que pase. */
export async function pararTodo() {
  for (const { hijo } of enMarcha) {
    try { process.kill(-hijo.pid, 'SIGTERM') } catch { /* ya no está */ }
    try { hijo.kill('SIGTERM') } catch { /* ídem */ }
  }
  enMarcha.length = 0
  await new Promise((r) => setTimeout(r, 300))
}

/** Espera a que una URL conteste, o se rinde con la salida del proceso. */
export async function esperarA(url, { intentos = 60, cada = 500, proceso = null } = {}) {
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (r.ok || r.status === 404) return true
    } catch { /* todavía no */ }
    if (proceso?.hijo.exitCode != null) {
      throw new Error(
        `${proceso.nombre} se ha muerto (código ${proceso.hijo.exitCode}):\n` +
        proceso.salida.slice(-15).join(''))
    }
    await new Promise((r) => setTimeout(r, cada))
  }
  // Sin la salida del proceso, un plantón aquí no dice nada de por qué.
  const cola = proceso ? `\n${proceso.nombre} dijo:\n${proceso.salida.slice(-15).join('')}` : ''
  throw new Error(`${url} no responde después de ${(intentos * cada) / 1000} s${cola}`)
}

/**
 * Abre en el Calificador la unidad que ocupa la posición `n` del selector de
 * unidad: la 0 es «Todo el curso» y las unidades empiezan en la 1, igual que
 * cuando eran pestañas.
 */
export async function elegirUnidad(p, n) {
  const selector = p.locator('[data-unidad-select]')
  await selector.waitFor({ timeout: 10000 })
  const valores = await selector.locator('option').evaluateAll(os => os.map(o => o.value))
  if (n < 0 || n >= valores.length) throw new Error(`No hay unidad en la posición ${n}: el selector tiene ${valores.length} opciones`)
  await selector.selectOption(valores[n])
}

/** La posición elegida en el selector de unidad (0 = «Todo el curso»). */
export async function unidadElegida(p) {
  return p.locator('[data-unidad-select]').evaluate(s => s.selectedIndex)
}

/**
 * «Qué evalúo» abre «Por unidad» en un área con unidades. Las pruebas que
 * trabajan con lo que es de toda el área (pesos, actividades, borrar) llaman
 * a esto ANTES de navegar y el gestor les abre en «Pesos del área», como si
 * el docente la hubiera elegido la última vez. No pisa una elección ya hecha.
 */
export async function gestorEnPesosDelArea(p) {
  await p.addInitScript(() => {
    try { if (!localStorage.getItem('miclase.queevaluo.vista')) localStorage.setItem('miclase.queevaluo.vista', 'pesos') } catch { /* sin almacenamiento */ }
  })
}

/**
 * Acepta las preguntas de la app: las del navegador (`confirm`, que ya casi
 * no quedan) y el diálogo propio (`utils/confirmar.tsx`, `[data-confirmar]`).
 * Hay que llamarla antes de la primera navegación. `alVer` recibe el texto de
 * cada pregunta. Para rechazar la siguiente: `rechazarSiguienteConfirmacion(p)`.
 */
export async function aceptarConfirmaciones(p, alVer) {
  p.on('dialog', d => { alVer?.(d.message()); d.accept() })
  await p.exposeFunction('__confirmacionVista', t => { alVer?.(t) })
  await p.addInitScript(() => {
    const mirar = () => {
      for (const d of document.querySelectorAll('[data-confirmar]:not([data-visto])')) {
        d.setAttribute('data-visto', '')
        const texto = [d.querySelector('[data-confirmar-titulo]')?.textContent, d.querySelector('[data-confirmar-texto]')?.textContent].filter(Boolean).join('\n\n')
        window.__confirmacionVista?.(texto)
        const rechazar = window.__rechazarSiguiente === true
        window.__rechazarSiguiente = false
        const otra = window.__otraSiguiente === true
        window.__otraSiguiente = false
        setTimeout(() => d.querySelector(rechazar ? '[data-confirmar-cancelar]' : otra ? '[data-confirmar-otra]' : '[data-confirmar-aceptar]')?.click(), 0)
      }
    }
    new MutationObserver(mirar).observe(document, { childList: true, subtree: true })
  })
}

/** La próxima pregunta de la app se cancela en vez de aceptarse. */
export async function rechazarSiguienteConfirmacion(p) {
  await p.evaluate(() => { window.__rechazarSiguiente = true })
}

/** En la próxima pregunta con tres salidas (`elegir`) se pulsa la tercera, la recomendada. */
export async function elegirOtraEnSiguienteConfirmacion(p) {
  await p.evaluate(() => { window.__otraSiguiente = true })
}

/**
 * Abre el alumnado de la clase activa. Ya no hay entrada «Alumnado» en el
 * menú: vive en la pestaña de su clase, en «Mis clases», y `/alumnos`
 * redirige a ella. Se navega sin recargar, como hacía el enlace del menú.
 */
export async function irAlAlumnado(p) {
  await p.evaluate(() => {
    history.pushState({}, '', '/alumnos')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await p.locator('[data-alumnado-clase]').waitFor()
}

// ── Los dos marcos ───────────────────────────────────────────────────────
// Mientras conviven el marco de siempre y el de Lámina, estas ayudas hacen lo
// mismo en los dos, para que una prueba valga con cualquiera (se pasa la tanda
// entera con el de siempre con `VITE_ASPECTO=clasico npm test`).

/** ¿Está montado el marco de Lámina? */
export async function enLamina(p) {
  return await p.locator('[data-marco-lamina]').count() > 0
}

/**
 * Entra en Seguimiento por el menú. Con Lámina hay una sola entrada y abre un
 * hub: `destino` es la casilla que se pulsa (criterios · competencias · clave ·
 * alumnado · tutorias · sesiones · modelos). Con el marco de siempre siguen
 * las dos entradas del menú, «Seguimiento» y «Tutorías».
 */
export async function irASeguimiento(p, destino = 'criterios') {
  const lamina = await enLamina(p)
  const deActas = ['tutorias', 'sesiones', 'modelos'].includes(destino)
  await p.getByRole('link', { name: deActas && !lamina ? 'Tutorías' : 'Seguimiento', exact: true }).click()
  if (lamina) await p.locator(`[data-seguimiento-ir="${destino}"] .hub-abre`).click()
}

/** El menú principal, con el marco que haya. */
export function menuPrincipal(p) {
  return p.locator('.sidebar nav, .ml-menu nav')
}

/** El menú lateral entero y el botón que lo pliega. */
export function menuLateral(p) {
  return p.locator('aside.sidebar, aside.ml-menu')
}
export function botonPlegar(p) {
  return p.locator('.sidebar-toggle, [data-marco-plegar]')
}

/** Elige el trimestre en la barra de la clase: desplegable en un marco, conmutador en el otro. */
export async function elegirTrimestre(p, n) {
  if (await enLamina(p)) await p.locator(`[data-marco-trimestre] button[aria-label="Trimestre ${n}"]`).click()
  else await p.getByLabel('Trimestre').selectOption(String(n))
}

/** El trimestre que marca la barra, como texto («1», «2», «3»). */
export async function trimestreElegido(p) {
  if (await enLamina(p)) return (await p.locator('[data-marco-trimestre] button[aria-pressed="true"]').innerText()).replace(/\D/g, '')
  return p.getByLabel('Trimestre').inputValue()
}

/** Cambia el idioma: en el menú con el marco de siempre, en «Acerca de» con Lámina. */
export async function elegirIdioma(p, idioma) {
  if (await p.locator('[data-selector-idioma]').count()) return p.locator(`[data-selector-idioma] [data-idioma="${idioma}"]`).click()
  await p.locator('[data-marco-version]').click()
  await p.locator(`[data-acerca-dialogo] [data-idioma="${idioma}"]`).click()
  await p.keyboard.press('Escape')
  await p.locator('[data-acerca-dialogo]').waitFor({ state: 'detached' })
}

/** ¿Marca el selector ese idioma como elegido? */
export async function idiomaMarcado(p, idioma) {
  if (await p.locator('[data-selector-idioma]').count()) return await p.locator(`[data-selector-idioma] [data-idioma="${idioma}"][aria-pressed="true"]`).count() === 1
  await p.locator('[data-marco-version]').click()
  const si = await p.locator(`[data-acerca-dialogo] [data-idioma="${idioma}"][aria-pressed="true"]`).count() === 1
  await p.keyboard.press('Escape')
  await p.locator('[data-acerca-dialogo]').waitFor({ state: 'detached' })
  return si
}

/** Va a «Instalar MiClase»: entrada del menú en un marco, enlace de «Acerca de» en el otro. */
export async function irAInstalar(p) {
  if (await enLamina(p)) await p.locator('[data-marco-version]').click()
  await p.getByRole('link', { name: /Instalar MiClase/ }).click()
}

/**
 * Entra en el Calificador por el menú. Con Lámina y varias áreas el menú lleva
 * al hub de áreas: se entra en la que la clase tiene activa, que es donde
 * aterriza el marco de siempre.
 */
export async function irAlCalificador(p) {
  await p.getByRole('link', { name: 'Calificador', exact: true }).click()
  if (!await enLamina(p)) return
  const hub = p.locator('[data-hub-areas] [data-hub-area]')
  await Promise.race([hub.first().waitFor({ timeout: 4000 }), p.waitForURL('**/evaluacion', { timeout: 4000 })]).catch(() => {})
  if (!await hub.count()) return
  const activa = await p.evaluate(() => { const g = localStorage.getItem('miclase_clase_activa'); return g ? localStorage.getItem(`miclase_area_activa_${g}`) : null })
  const suya = p.locator(`[data-hub-areas] [data-hub-area="${activa}"] .hub-abre`)
  await (await suya.count() ? suya : p.locator('[data-hub-areas] .hub-abre').first()).click()
  await p.waitForURL('**/evaluacion')
}

/** Cuántas áreas ofrece la barra de la clase: opciones de un desplegable o de la lista propia. */
export async function areasEnLaBarra(p) {
  if (!await enLamina(p)) return p.getByLabel('Área').locator('option').count()
  await p.locator('[data-marco-area]').click()
  const n = await p.locator('[data-lista-abierta] [role="option"] .sigla-area').count()
  await p.keyboard.press('Escape')
  return n
}


/**
 * Espera al editor de examen. Un examen vacío abre preguntando por dónde
 * empezar (`[data-examen-inicio]`, como la rúbrica): se elige «Empezar en
 * blanco», que deja el formulario de siempre. Uno guardado abre directo.
 */
export async function examenListo(editor) {
  const titulo = editor.getByLabel('Título del examen')
  const inicio = editor.locator('[data-examen-inicio]')
  await titulo.or(inicio).first().waitFor({ timeout: 10000 })
  if (await inicio.isVisible().catch(() => false)) await inicio.locator('[data-examen-partida="blanco"] button').click()
  await titulo.waitFor({ timeout: 6000 })
}
