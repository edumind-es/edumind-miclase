/**
 * Lanza todas las pruebas de MiClase con un solo comando.
 *
 *   npm test              todo
 *   npm run test:rapido   solo lo que no necesita navegador (unos segundos)
 *   npm run test:prod     comprobación contra https://miclase.edumind.es
 *   npm test -- --solo=<nombre> --conservar   una suite, y guarda sus capturas
 *
 * Qué resuelve, que antes había que hacer a mano y salía mal:
 *  - Monta el backend y el servidor de desarrollo en puertos libres, espera a
 *    que respondan de verdad y los mata al terminar. Con puertos fijos y `&`
 *    quedaban procesos vivos entre tandas: una llegó a dar «todo correcto»
 *    contra un backend anterior a los cambios.
 *  - Copia la base de datos a un directorio temporal y **se niega a arrancar**
 *    si alguien apunta a la de producción.
 *  - Da un resumen al final, no un muro de texto donde el fallo se pierde.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { arrancar, esperarA, pararTodo, puertoLibre, RAIZ } from './lib/entorno.mjs'

const SECRETO = 'clave_de_pruebas_de_al_menos_32_caracteres'
const BD_PRODUCCION = resolve(RAIZ, 'backend/data/miclase.db')

const argumentos = new Set(process.argv.slice(2))
const soloRapidas = argumentos.has('--rapido')
const soloProduccion = argumentos.has('--produccion')
// Una suite suelta, por nombre parcial: `npm test -- --solo=escáner`.
// Cazar una prueba inestable exige repetirla veinte veces, y sin esto había
// que pasar la tanda entera —tres minutos y medio— en cada intento.
const soloEste = [...argumentos].find((a) => a.startsWith('--solo='))?.slice(7)
// Conservar el temporal aunque todo pase: para mirar las capturas de una
// pantalla nueva sin tener que provocar un fallo.
const conservar = argumentos.has('--conservar')
// Repetir la selección: `--veces=20` para ver si una suite es inestable.
const veces = Number([...argumentos].find((a) => a.startsWith('--veces='))?.slice(8) || 1)

const scratch = mkdtempSync(join(tmpdir(), 'miclase-pruebas-'))
// Algunas pruebas guardan capturas de pantalla ahí
mkdirSync(join(scratch, 'tiros'), { recursive: true })
process.env.SCRATCH = scratch
const resultados = []

const color = (c, t) => (process.stdout.isTTY ? `\x1b[${c}m${t}\x1b[0m` : t)
const verde = (t) => color(32, t)
const rojo = (t) => color(31, t)
const gris = (t) => color(90, t)

/** Ejecuta un comando y devuelve si ha ido bien, guardando la salida. */
function correr(comando, args, env = {}) {
  return new Promise((listo) => {
    const hijo = spawn(comando, args, {
      cwd: RAIZ,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let salida = ''
    hijo.stdout.on('data', (b) => { salida += b })
    hijo.stderr.on('data', (b) => { salida += b })
    hijo.on('close', (codigo) => listo({ bien: codigo === 0, salida }))
  })
}

/** ¿Entra esta suite en la selección? Comparación laxa, sin tildes ni mayúsculas. */
function seleccionada(nombre) {
  if (!soloEste) return true
  const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return plano(nombre).includes(plano(soloEste))
}

async function suite(nombre, comando, args, env = {}) {
  if (!seleccionada(nombre)) return true
  let todoBien = true
  for (let i = 1; i <= veces; i++) {
    const etiqueta = veces > 1 ? `${nombre} (${i}/${veces})` : nombre
    process.stdout.write(gris(`  ${etiqueta}… `))
    const inicio = Date.now()
    const { bien, salida } = await correr(comando, args, env)
    const seg = ((Date.now() - inicio) / 1000).toFixed(1)
    console.log(bien ? verde(`✓ ${seg}s`) : rojo(`✗ ${seg}s`))
    resultados.push({ nombre: etiqueta, bien, salida, seg })
    if (!bien) todoBien = false
  }
  return todoBien
}

/** Empaqueta un módulo TypeScript para poder ejecutarlo con node. */
function paquete(entrada, destino, extra = []) {
  return correr('npx', [
    '--prefix', 'frontend', 'esbuild', entrada,
    '--bundle', `--outfile=${destino}`, ...extra,
  ])
}

async function principal() {
  console.log(`\nPruebas de EDUmind MiClase ${gris(`(temporales en ${scratch})`)}\n`)

  // ── Lo que no necesita nada montado ────────────────────────────────
  if (!soloProduccion) {
    console.log('Sin servicios')
    await suite('tipos', 'npx', ['--prefix', 'frontend', 'tsc', '-b', 'frontend'])

    const calculo = join(scratch, 'calculo.mjs')
    await paquete('pruebas/calculo.test.ts', calculo, ['--platform=node', '--format=esm'])
    await suite('cálculo de notas', 'node', [calculo])

    const fusion = join(scratch, 'fusion.mjs')
    await paquete('pruebas/fusion.test.ts', fusion, ['--platform=node', '--format=esm'])
    await suite('fusión a tres bandas', 'node', [fusion])

    const paqueteFichero = join(scratch, 'paquete-fichero.mjs')
    await paquete('pruebas/paquete-fichero.test.ts', paqueteFichero, ['--platform=node', '--format=esm'])
    await suite('paquete por fichero (AirDrop)', 'node', [paqueteFichero])

    const copia = join(scratch, 'copia.mjs')
    await paquete('pruebas/copia.test.ts', copia, ['--platform=node', '--format=esm'])
    await suite('copia automática en carpeta', 'node', [copia])

    const taxonomias = join(scratch, 'taxonomias.mjs')
    await paquete('pruebas/taxonomias.test.ts', taxonomias, ['--platform=node', '--format=esm'])
    await suite('sugerencia de instrumentos', 'node', [taxonomias])

    const cobertura = join(scratch, 'cobertura.mjs')
    await paquete('pruebas/cobertura.test.ts', cobertura, ['--platform=node', '--format=esm'])
    await suite('competencias y cobertura', 'node', [cobertura])

    const resumenCurso = join(scratch, 'resumen-curso.mjs')
    await paquete('pruebas/resumen-curso.test.ts', resumenCurso, ['--platform=node', '--format=esm'])
    await suite('«Todo el curso» por familia', 'node', [resumenCurso])

    const pegar = join(scratch, 'pegar-notas.mjs')
    await paquete('pruebas/pegar-notas.test.ts', pegar, ['--platform=node', '--format=esm'])
    await suite('columna de notas pegada de Excel', 'node', [pegar])

    const moodle = join(scratch, 'importar-moodle.mjs')
    await paquete('pruebas/importar-moodle.test.ts', moodle, ['--platform=node', '--format=esm'])
    await suite('CSV de calificaciones de Edixgal (Moodle)', 'node', [moodle])

    const familias = join(scratch, 'familias.mjs')
    await paquete('pruebas/familias.test.ts', familias, ['--platform=node', '--format=esm'])
    await suite('plantillas de hijos por familia', 'node', [familias])

    const familiasSinCriterio = join(scratch, 'familias-sin-criterio.mjs')
    await paquete('pruebas/familias-sin-criterio.test.ts', familiasSinCriterio, ['--platform=node', '--format=esm'])
    await suite('familias sin criterio en la unidad', 'node', [familiasSinCriterio])

    const rubrica = join(scratch, 'rubrica.mjs')
    await paquete('pruebas/rubrica.test.ts', rubrica, ['--platform=node', '--format=esm'])
    await suite('parseo de rúbricas', 'node', [rubrica])

    const hojaOmr = join(scratch, 'hoja-omr.mjs')
    await paquete('pruebas/hoja-omr.test.ts', hojaOmr, ['--platform=node', '--format=esm'])
    await suite('hoja de respuestas: geometría y QR', 'node', [hojaOmr])

    const rubricaImportar = join(scratch, 'rubrica-importar.mjs')
    await paquete('pruebas/rubrica-importar.test.ts', rubricaImportar, ['--platform=node', '--format=esm'])
    await suite('importar rúbricas (xlsx, md, json)', 'node', [rubricaImportar])

    const pruebaEscrita = join(scratch, 'prueba-escrita.mjs')
    await paquete('pruebas/prueba-escrita.test.ts', pruebaEscrita, ['--platform=node', '--format=esm'])
    await suite('prueba escrita: nota e importación', 'node', [pruebaEscrita])

    const competencias = join(scratch, 'competencias-clave.mjs')
    await paquete('pruebas/competencias-clave.test.ts', competencias, ['--platform=node', '--format=esm'])
    await suite('competencias clave: niveles e informe', 'node', [competencias])
    await suite('conexión con los descriptores operativos', 'node', ['pruebas/conexiones.test.mjs'])

    const curriculoEmpaquetado = join(scratch, 'curriculo-empaquetado.mjs')
    await paquete('pruebas/curriculo-empaquetado.test.ts', curriculoEmpaquetado, ['--platform=node', '--format=esm'])
    await suite('currículo empaquetado en la app', 'node', [curriculoEmpaquetado])

    const informePrueba = join(scratch, 'informe-prueba.mjs')
    await paquete('pruebas/informe-prueba.test.ts', informePrueba, ['--platform=node', '--format=esm'])
    await suite('informe de una prueba corregida', 'node', [informePrueba])

    const medidas = join(scratch, 'medidas.mjs')
    await paquete('pruebas/medidas.test.ts', medidas, ['--platform=node', '--format=esm'])
    await suite('medidas: adaptación curricular y refuerzo en el cálculo', 'node', [medidas])

    const analisisAlumno = join(scratch, 'analisis-alumno.mjs')
    await paquete('pruebas/analisis-alumno.test.ts', analisisAlumno, ['--platform=node', '--format=esm'])
    await suite('análisis de un alumno frente al grupo', 'node', [analisisAlumno])
    const respuestasAlumno = join(scratch, 'respuestas-alumno.mjs')
    await paquete('pruebas/respuestas-alumno.test.ts', respuestasAlumno, ['--platform=node', '--format=esm'])
    await suite('respuestas de un alumno en todas sus pruebas', 'node', [respuestasAlumno])
    const expediente = join(scratch, 'expediente.mjs')
    await paquete('pruebas/expediente.test.ts', expediente, ['--platform=node', '--format=esm'])
    await suite('expediente impreso: secciones y comparativas por destinatario', 'node', [expediente])
    const informeActividad = join(scratch, 'informe-actividad.mjs')
    await paquete('pruebas/informe-actividad.test.ts', informeActividad, ['--platform=node', '--format=esm'])
    await suite('informe de un alumno en una actividad', 'node', [informeActividad])

    const informeMinimos = join(scratch, 'informe-minimos.mjs')
    await paquete('pruebas/informe-minimos.test.ts', informeMinimos, ['--platform=node', '--format=esm'])
    await suite('mínimos de consecución en el informe individual', 'node', [informeMinimos])

    const tutorias = join(scratch, 'tutorias.mjs')
    await paquete('pruebas/tutorias.test.ts', tutorias, ['--platform=node', '--format=esm'])
    await suite('tutorías: modelos, acuerdos y acta', 'node', [tutorias])
    const modeloCentro = join(scratch, 'modelo-centro.mjs')
    await paquete('pruebas/modelo-centro.test.ts', modeloCentro, ['--platform=node', '--format=esm'])
    await suite('modelo de acta de centro: fichero y maqueta', 'node', [modeloCentro])
    const modeloDocumento = join(scratch, 'modelo-documento.mjs')
    await paquete('pruebas/modelo-documento.test.ts', modeloDocumento, ['--platform=node', '--format=esm'])
    await suite('modelo de acta de centro: del .docx y el .odt al modelo', 'node', [modeloDocumento])
    const traductor = join(scratch, 'traductor.mjs')
    await paquete('pruebas/traductor.test.ts', traductor, ['--platform=node', '--format=esm'])
    await suite('traductor a galego: piezas, frases y tutoría', 'node', [traductor])
    const actaEvaluacion = join(scratch, 'acta-evaluacion.mjs')
    await paquete('pruebas/acta-evaluacion.test.ts', actaEvaluacion, ['--platform=node', '--format=esm'])
    await suite('sesión de evaluación: borrador desde las notas y acta', 'node', [actaEvaluacion])
    const equipos = join(scratch, 'equipos.mjs')
    await paquete('pruebas/equipos.test.ts', equipos, ['--platform=node', '--format=esm'])
    await suite('equipos y agrupamientos: reparto y alcance', 'node', [equipos])
    const revisionDatos = join(scratch, 'revision-datos.mjs')
    await paquete('pruebas/revision-datos.test.ts', revisionDatos, ['--platform=node', '--format=esm'])
    await suite('revisar mis datos: comprobaciones e informe sin datos personales', 'node', [revisionDatos])
    const mediosGrupos = join(scratch, 'medios-grupos.mjs')
    await paquete('pruebas/medios-grupos.test.ts', mediosGrupos, ['--platform=node', '--format=esm'])
    await suite('medios grupos equilibrados: motor adaptado de David Cordones', 'node', [mediosGrupos])
    const documento = join(scratch, 'documento.mjs')
    await paquete('pruebas/documento.test.ts', documento, ['--platform=node', '--format=esm'])
    await suite('escáner de documentos: detectar, enderezar y tapar', 'node', [documento])
    const hilo = join(scratch, 'hilo.mjs')
    await paquete('pruebas/hilo.test.ts', hilo, ['--platform=node', '--format=esm'])
    await suite('puente con Hilo: copia, pares y equipos por afinidad', 'node', [hilo])

    const recuperacion = join(scratch, 'recuperacion.mjs')
    await paquete('pruebas/recuperacion.test.ts', recuperacion, ['--platform=node', '--format=esm'])
    await suite('recuperación por criterio: reglas y nota del área', 'node', [recuperacion])
    const planificacion = join(scratch, 'planificacion-semanal.mjs')
    await paquete('pruebas/planificacion-semanal.test.ts', planificacion, ['--platform=node', '--format=esm'])
    await suite('planificación semanal: volcado de un .md', 'node', [planificacion])

    const migracionUnidades = join(scratch, 'migracion-unidades.mjs')
    await paquete('pruebas/migracion-unidades.test.ts', migracionUnidades, ['--platform=node', '--format=esm'])
    await suite('unidades estancas: colocar notas antiguas', 'node', [migracionUnidades])

    const vinculos = join(scratch, 'vinculos.mjs')
    await paquete('pruebas/vinculos.test.ts', vinculos, ['--platform=node', '--format=esm'])
    await suite('criterios vinculados', 'node', [vinculos])

    const diario = join(scratch, 'diario.mjs')
    await paquete('pruebas/diario.test.ts', diario, ['--platform=node', '--format=esm'])
    await suite('diario de evaluación', 'node', [diario])

    const proens = join(scratch, 'proens.mjs')
    await paquete('pruebas/proens.test.ts', proens, ['--platform=node', '--format=esm'])
    await suite('lectura de programaciones PROENS', 'node', [proens])

    const proensNavegador = join(scratch, 'proens-navegador.mjs')
    await paquete('pruebas/proens-navegador.test.ts', proensNavegador, ['--platform=node', '--format=esm'])
    await suite('PROENS leído en el aparato (pdf.js)', 'node', [proensNavegador])

    const bloques = join(scratch, 'bloques-familia.mjs')
    await paquete('pruebas/bloques-familia.test.ts', bloques, ['--platform=node', '--format=esm'])
    await suite('bloques de lo que una familia guarda a su nombre', 'node', [bloques])
    const nombreActividad = join(scratch, 'nombre-actividad.mjs')
    await paquete('pruebas/nombre-actividad.test.ts', nombreActividad, ['--platform=node', '--format=esm'])
    await suite('nombre de una actividad por unidad', 'node', [nombreActividad])

    const directo = join(scratch, 'transporte-directo.mjs')
    await paquete('pruebas/transporte-directo.test.ts', directo, ['--platform=node', '--format=esm'])
    await suite('transporte del enlace directo', 'node', [directo])

    const planoAulaMap = join(scratch, 'plano-aulamap.mjs')
    await paquete('pruebas/plano-aulamap.test.ts', planoAulaMap, ['--platform=node', '--format=esm'])
    await suite('plano de clase con AulaMap', 'node', [planoAulaMap])

    const idiomas = join(scratch, 'idiomas.mjs')
    await paquete('pruebas/idiomas.test.ts', idiomas, ['--platform=node', '--format=esm'])
    await suite('idiomas: castellano y galego', 'node', [idiomas])

    const aspecto = join(scratch, 'aspecto.mjs')
    await paquete('pruebas/aspecto.test.ts', aspecto, ['--platform=node', '--format=esm'])
    await suite('aspecto: el interruptor de Lámina', 'node', [aspecto])

    const areas = join(scratch, 'areas.mjs')
    await paquete('pruebas/areas.test.ts', areas, ['--platform=node', '--format=esm'])
    await suite('áreas: sigla y color', 'node', [areas])

    const reparto = join(scratch, 'reparto.mjs')
    await paquete('pruebas/reparto.test.ts', reparto, ['--platform=node', '--format=esm'])
    await suite('pestañas: las que no caben pasan a «Más»', 'node', [reparto])

    // En CommonJS: react-dom/server hace `require('util')` y empaquetado como
    // módulo ES no arranca
    const iconos = join(scratch, 'iconos.cjs')
    await paquete('pruebas/iconos.test.ts', iconos, ['--platform=node', '--format=cjs'])
    await suite('iconos: la familia y su pieza', 'node', [iconos])

    await suite('lector de QR', 'node', ['pruebas/lectorqr.test.mjs'])
    await suite('empaquetado nativo', 'node', ['pruebas/empaquetado-nativo.test.mjs'])
    await suite('trinquete de Lámina: lo que se retira no vuelve', 'node', ['pruebas/trinquete.test.mjs'])
    await suite('emoji de Lámina: todos tienen icono de línea', 'node', ['pruebas/emoji-lamina.test.mjs'])
    await suite('versión: un número, con su entrada en el CHANGELOG', 'node', ['pruebas/version.test.mjs'])
    await suite('versión descargable: página, lanzadores y guion coinciden', 'node', ['pruebas/descargable.test.mjs'])
  }

  // ── Con navegador, pero sin servidor ───────────────────────────────
  if (!soloRapidas && !soloProduccion) {
    console.log('\nCon navegador')
    const enlace = join(scratch, 'enlace.js')
    await paquete('frontend/src/db/enlaceDirecto.ts', enlace,
      ['--format=iife', '--global-name=Enlace'])
    await suite('enlace directo', 'node', ['pruebas/enlace-directo.test.mjs'],
      { BUNDLE: enlace })

    // El escáner de hojas: el lector como IIFE para el navegador y la hoja de
    // muestra como CommonJS para Node (qrcode usa require por dentro).
    const lectorHoja = join(scratch, 'lector-hoja.js')
    await paquete('frontend/src/utils/lectorHoja.ts', lectorHoja, ['--format=iife', '--global-name=LectorHoja'])
    const hojaDemo = join(scratch, 'hoja-demo.cjs')
    await paquete('pruebas/lib/hojaDemo.ts', hojaDemo, ['--platform=node', '--format=cjs'])
    await suite('escáner de hojas de respuestas', 'node', ['pruebas/hoja-escaner.test.mjs'],
      { BUNDLE_LECTOR: lectorHoja, HOJA_DEMO: hojaDemo })
  }

  // ── Con backend y servidor de desarrollo ───────────────────────────
  if (!soloRapidas && !soloProduccion) {
    console.log('\nCon backend y servidor de desarrollo')

    const bd = join(scratch, 'prueba.db')
    if (resolve(bd) === BD_PRODUCCION) throw new Error('jamás contra la BD de producción')
    cpSync(BD_PRODUCCION, bd)
    // La copia se vuelve a sembrar con el currículo del árbol de trabajo: si
    // no, las pruebas verían el de producción, anterior a los cambios. Va
    // siempre, también con --solo: las suites del currículo dependen de ella.
    {
      const inicio = Date.now()
      const { bien, salida } = await correr('node', ['backend/src/db/seed.js'], { DB_PATH: bd })
      const seg = ((Date.now() - inicio) / 1000).toFixed(1)
      console.log(gris('  carga del currículo (seed)… ') + (bien ? verde(`✓ ${seg}s`) : rojo(`✗ ${seg}s`)))
      if (!bien) resultados.push({ nombre: 'carga del currículo (seed)', bien, salida, seg })
    }

    const puertoApi = await puertoLibre()
    const api = `http://127.0.0.1:${puertoApi}`
    const backend = arrancar('backend de pruebas', 'node', ['backend/src/index.js'], {
      env: { PORT: String(puertoApi), DB_PATH: bd, NODE_ENV: 'development', JWT_SECRET: SECRETO },
    })
    await esperarA(`${api}/api/health`, { proceso: backend })

    const puertoWeb = await puertoLibre()
    const base = `http://127.0.0.1:${puertoWeb}`
    // Vite directamente, no por `npm run`: los argumentos que pasan por npm
    // los interpreta npm como configuración suya y el puerto se ignoraba.
    // Y `--host 127.0.0.1` explícito: por defecto escucha en «localhost», que
    // en algunas máquinas —los runners de GitHub, sin ir más lejos— resuelve
    // primero a IPv6, y entonces nadie contesta en 127.0.0.1.
    const web = arrancar('servidor de desarrollo', 'npx',
      ['vite', '--host', '127.0.0.1', '--port', String(puertoWeb), '--strictPort'],
      { cwd: 'frontend', env: { VITE_API_TARGET: api } })
    // Margen amplio: en una máquina limpia, la primera vez que arranca vite
    // tiene que preparar las dependencias y tarda bastante más que aquí.
    await esperarA(base, { proceso: web, intentos: 240 })
    console.log(gris(`  api ${api} · web ${base}`))

    const entorno = { SYNC_API: `${api}/api/sync`, API: api, BASE: base }
    await suite('buzón del servidor', 'node', ['pruebas/sync.test.mjs'], entorno)
    await suite('competencias clave en el currículo del servidor', 'node', ['pruebas/competencias-clave-api.test.mjs'], entorno)
    const curriculoVsServidor = join(scratch, 'curriculo-vs-servidor.mjs')
    await paquete('pruebas/curriculo-vs-servidor.test.ts', curriculoVsServidor, ['--platform=node', '--format=esm'])
    await suite('currículo empaquetado frente al servidor', 'node', [curriculoVsServidor], entorno)

    // Un segundo backend, sobre su propia copia, con el buzón cerrado.
    const bdCerrado = join(scratch, 'prueba-cerrado.db')
    cpSync(BD_PRODUCCION, bdCerrado)
    const puertoCerrado = await puertoLibre()
    const dirTraductor = join(scratch, 'traductor-de-mentira')
    const apiCerrado = `http://127.0.0.1:${puertoCerrado}`
    const cerrado = arrancar('backend con el buzón cerrado', 'node', ['backend/src/index.js'], {
      // De paso, con una carpeta del traductor propia y vacía: la llena su prueba
      env: { PORT: String(puertoCerrado), DB_PATH: bdCerrado, NODE_ENV: 'development', JWT_SECRET: SECRETO, MICLASE_BUZON: 'cerrado', MICLASE_TRADUCTOR_DIR: dirTraductor },
    })
    await esperarA(`${apiCerrado}/api/health`, { proceso: cerrado })
    await suite('buzón cerrado por configuración', 'node', ['pruebas/buzon-cerrado.test.mjs'],
      { ...entorno, API_CERRADO: apiCerrado, JWT_SECRET: SECRETO })
    await suite('modelo del traductor a galego en el servidor', 'node', ['pruebas/traductor-api.test.mjs'],
      { ...entorno, API_TRADUCTOR: apiCerrado, DIR_TRADUCTOR: dirTraductor })
    await suite('texto de un PDF de PROENS', 'node', ['pruebas/proens-api.test.mjs'], entorno)
    await suite('importar PROENS desde la interfaz', 'node', ['pruebas/proens-ui.test.mjs'], entorno)
    await suite('importar rúbrica desde la interfaz', 'node', ['pruebas/rubrica-importar-ui.test.mjs'], entorno)
    await suite('banco de rúbricas', 'node', ['pruebas/rubrica-banco-ui.test.mjs'], entorno)
    await suite('banco de pruebas', 'node', ['pruebas/prueba-banco-ui.test.mjs'], entorno)
    await suite('copiar y vincular criterios', 'node', ['pruebas/copiar-vincular-ui.test.mjs'], entorno)
    await suite('modo express del panel de la casilla', 'node', ['pruebas/nota-express-ui.test.mjs'], entorno)
    await suite('copia automática en carpeta, de punta a punta', 'node', ['pruebas/copia-ui.test.mjs'], entorno)
    await suite('diario de evaluación desde la interfaz', 'node', ['pruebas/diario-ui.test.mjs'], entorno)
    await suite('calificador por instrumento', 'node', ['pruebas/calificador-instrumentos-ui.test.mjs'], entorno)
    await suite('vaciar o mover una columna en una unidad', 'node', ['pruebas/columna-unidad-ui.test.mjs'], entorno)
    await suite('familias e hijos desde el gestor', 'node', ['pruebas/familias-ui.test.mjs'], entorno)
    await suite('«Qué evalúo» unidad a unidad', 'node', ['pruebas/que-evaluo-unidad-ui.test.mjs'], entorno)
    await suite('«Exámenes y pruebas» por área', 'node', ['pruebas/examenes-area-ui.test.mjs'], entorno)
    await suite('rúbrica propia por unidad y modelos', 'node', ['pruebas/rubrica-unidad-ui.test.mjs'], entorno)
    await suite('informe de un alumno en una actividad, en pantalla', 'node', ['pruebas/informe-actividad-ui.test.mjs'], entorno)
    await suite('familias e hijos en el calificador', 'node', ['pruebas/familias-calificador-ui.test.mjs'], entorno)
    await suite('convertir lo que ya hay en una familia en su primer hijo', 'node', ['pruebas/familias-convertir-ui.test.mjs'], entorno)
    await suite('diálogos que no se cierran solos', 'node', ['pruebas/dialogos-velo-ui.test.mjs'], entorno)
    await suite('aterrizaje desde Excel','node', ['pruebas/aterrizaje-ui.test.mjs'], entorno)
    await suite('aspecto Lámina: apagado no cambia nada','node', ['pruebas/aspecto-ui.test.mjs'], entorno)
    await suite('marco Lámina: menú, barra, lista y Acerca de','node', ['pruebas/marco-lamina-ui.test.mjs'], entorno)
    await suite('nada cortado en cuatro tamaños','node', ['pruebas/nada-cortado-ui.test.mjs'], entorno)
    await suite('Calificador en Lámina: filete y relleno','node', ['pruebas/calificador-lamina-ui.test.mjs'], entorno)
    await suite('expediente del alumno: una página con todo lo suyo', 'node', ['pruebas/expediente-ui.test.mjs'], entorno)
    await suite('datos sensibles (NEAE y evidencias) apagados por defecto', 'node', ['pruebas/datos-sensibles-ui.test.mjs'], entorno)
    await suite('evidencias desde una pasada de clase', 'node', ['pruebas/evidencias-pasada-ui.test.mjs'], entorno)
    await suite('escanear un documento como evidencia', 'node', ['pruebas/escaner-documento-ui.test.mjs'], entorno)
    await suite('plegado por competencia y cobertura', 'node', ['pruebas/cobertura-ui.test.mjs'], entorno)
    await suite('importar backup reconoce un paquete', 'node', ['pruebas/importar-paquete-ui.test.mjs'], entorno)
    await suite('«Todo el curso»: los tres trimestres a la vez', 'node', ['pruebas/resumen-curso-ui.test.mjs'], entorno)
    await suite('medidas de atención a la diversidad desde la interfaz', 'node', ['pruebas/medidas-ui.test.mjs'], entorno)
    await suite('ficha rápida del alumno desde el Calificador', 'node', ['pruebas/ficha-rapida-ui.test.mjs'], entorno)
    await suite('seguimiento de tutorías desde la interfaz', 'node', ['pruebas/tutorias-ui.test.mjs'], entorno)
    await suite('modelo de acta de centro desde la interfaz', 'node', ['pruebas/modelo-centro-ui.test.mjs'], entorno)
    await suite('sesión de evaluación desde la interfaz', 'node', ['pruebas/sesion-evaluacion-ui.test.mjs'], entorno)
    await suite('traducir una tutoría a galego desde la interfaz', 'node', ['pruebas/traductor-ui.test.mjs'], entorno)
    await suite('equipos de la clase desde la interfaz', 'node', ['pruebas/equipos-ui.test.mjs'], entorno)
    await suite('medios grupos equilibrados desde la interfaz', 'node', ['pruebas/medios-grupos-ui.test.mjs'], entorno)
    await suite('traer pares y equipos de Hilo desde la interfaz', 'node', ['pruebas/hilo-ui.test.mjs'], entorno)
    await suite('recuperar notas de una copia sin importarla', 'node', ['pruebas/recuperar-copia-ui.test.mjs'], entorno)
    await suite('revisar mis datos desde la interfaz', 'node', ['pruebas/revisar-datos-ui.test.mjs'], entorno)
    await suite('auditoría: importar, observaciones y unidad recuperada', 'node', ['pruebas/auditoria-ui.test.mjs'], entorno)
    await suite('supresión real de un alumno', 'node', ['pruebas/suprimir-alumno-ui.test.mjs'], entorno)
    await suite('borrados: unidad eliminada y clase eliminada', 'node', ['pruebas/unidad-borrada-ui.test.mjs'], entorno)
    await suite('equipos: la nota de un alumno a su equipo', 'node', ['pruebas/equipos-nota-ui.test.mjs'], entorno)
    await suite('recuperación por criterio desde la interfaz', 'node', ['pruebas/recuperacion-ui.test.mjs'], entorno)
    await suite('planificación semanal y calendario desde la interfaz', 'node', ['pruebas/planificacion-ui.test.mjs'], entorno)
    await suite('prueba escrita desde la interfaz', 'node', ['pruebas/prueba-escrita-ui.test.mjs'], entorno)
    await suite('planilla de corrección desde la interfaz', 'node', ['pruebas/planilla-ui.test.mjs'], entorno)
    const hojaDemoUi = join(scratch, 'hoja-demo-ui.cjs')
    await paquete('pruebas/lib/hojaDemo.ts', hojaDemoUi, ['--platform=node', '--format=cjs'])
    await suite('corregir por cámara desde la interfaz', 'node', ['pruebas/escaner-ui.test.mjs'], { ...entorno, HOJA_DEMO: hojaDemoUi })
    await suite('evaluación rápida: vínculos y examen', 'node', ['pruebas/evaluacion-rapida-examen.test.mjs'], entorno)
    await suite('plano de clase con AulaMap desde la interfaz', 'node', ['pruebas/plano-aulamap-ui.test.mjs'], entorno)
    await suite('castellano o galego, e instalar MiClase', 'node', ['pruebas/idioma-ui.test.mjs'], entorno)
    await suite('interfaz', 'node', ['pruebas/e2e.test.mjs'], entorno)
    await suite('migración de esquema', 'node', ['pruebas/migracion.test.mjs'], entorno)
    await suite('escáner sin detector nativo', 'node', ['pruebas/escaner-sin-detector.test.mjs'], entorno)
    await suite('sync por buzón, dos dispositivos', 'node', ['pruebas/sync-dos-dispositivos.test.mjs'], entorno)
    await suite('buzón: publicar la contraseña creada sin él', 'node', ['pruebas/buzon-publicar-ui.test.mjs'], entorno)
    await suite('sync directa, sin servidor', 'node', ['pruebas/sync-directo.test.mjs'], entorno)
    await suite('emparejamiento por pantalla', 'node', ['pruebas/emparejar-ui.test.mjs'], entorno)
    await suite('sincronizar sin silencios', 'node', ['pruebas/sync-sin-silencios.test.mjs'], entorno)
    await suite('notas entre tres aparatos', 'node', ['pruebas/sync-varios-aparatos.test.mjs'], entorno)
    await suite('fotos y vídeos: lo que viaja y lo que ocupa', 'node', ['pruebas/evidencias-peso.test.mjs'], entorno)
  }

  // ── Contra producción ──────────────────────────────────────────────
  if (soloProduccion) {
    console.log('Contra producción')
    await suite('emparejamiento en producción', 'node', ['pruebas/emparejar-produccion.test.mjs'])
    // El .zip de «Instalar MiClase» vive en GitHub: que responda y sea de esta versión
    await suite('versión descargable publicada en GitHub', 'bash', ['scripts/empaquetar_descargable.sh', '--comprobar'])
  }
}

let salida = 0
try {
  await principal()
} catch (e) {
  console.log(rojo(`\n✗ No se han podido lanzar las pruebas: ${e.message}`))
  salida = 1
} finally {
  await pararTodo()
}

const fallidas = resultados.filter((r) => !r.bien)

if (fallidas.length) {
  console.log(rojo(`\n${'─'.repeat(60)}`))
  for (const f of fallidas) {
    console.log(rojo(`\n✗ ${f.nombre}`))
    console.log(f.salida.trimEnd().split('\n').slice(-(Number(process.env.LINEAS) || 40)).join('\n'))
  }
}

const total = resultados.length
const bien = total - fallidas.length
console.log(
  fallidas.length || salida
    ? rojo(`\n${bien}/${total} suites correctas · ${fallidas.map((f) => f.nombre).join(', ')}`)
    : verde(`\n${bien}/${total} suites correctas`))

if (fallidas.length || salida || conservar) {
  console.log(gris(`\nCapturas y temporales en ${scratch}`))
} else {
  rmSync(scratch, { recursive: true, force: true })
}
process.exit(fallidas.length || salida ? 1 : 0)
