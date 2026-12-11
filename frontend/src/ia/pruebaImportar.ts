/**
 * Definir una prueba escrita desde un fichero: hoja de cálculo (.xlsx),
 * Markdown (.md) o JSON (.json). Hermano de `rubricaImportar.ts`.
 *
 * El fichero es una tabla con una fila por pregunta:
 *
 *   | Pregunta | Puntos | Criterio | Aspecto | Clave | Corrección |
 *
 * «Criterio» es opcional: si se rellena, cada criterio recibe la nota de sus
 * preguntas. «Aspecto» también: el bloque o tema de la pregunta, para que el
 * informe de la prueba diga qué falla. «Clave» y «Corrección» son la planilla
 * de corrección: la respuesta correcta y cómo se reparten los puntos, para
 * tenerlas delante al corregir. Una planilla de verdad no suele traer columna
 * «Pregunta», solo «N.º», «Clave», «Puntuación e indicadores» y «Máx.»: también
 * se lee. Y la planilla con rúbrica por pregunta, que es la forma oficial de
 * corregir una prueba escrita (ver CORRECCION_PRUEBAS.md): «Ítem», «Columna»
 * (el nombre de la pregunta tal como va en el cuaderno, «CA2.1 · P1 Célula
 * animal (/1)»), «Criterio», «Tipo», «Máximo», «Resposta correcta / clave»,
 * «Puntuación» (el reparto), «Nivel 1»… «Nivel 6» (cada uno «0,75 pt · cómo
 * se reconoce») y «Notas de corrección». Las cabeceras valen en castellano y
 * en gallego. Puede ser .xlsx (se prueba hoja a hoja: la de la clave suele ir
 * detrás de la plantilla del cuaderno) o .csv.
 * Encima de la tabla pueden ir, cada uno en su fila, los ajustes
 * del examen —todos opcionales—:
 *
 *   Tipo          puntos | test | niveles
 *   Reparto       nota única | por criterios
 *   Penalización  0,25            (solo test)
 *   Escala        Correcta (2) | Parcial (1) | En blanco (0)   (solo niveles)
 *
 * Puro. Los fallos se lanzan como `Error` con un mensaje para el docente.
 */
import { celdasDeFila } from './rubricaPrompt'
import { leerXlsxHojas, escribirXlsx } from './xlsxMinimo'
import {
  normalizarPrueba, LETRAS, MAX_OPCIONES,
  type PruebaDef, type TipoPrueba, type RepartoPrueba, type NivelPrueba, type PreguntaPrueba, type NivelCorreccion,
} from '../db/prueba'

export type PruebaImportada = { prueba: PruebaDef; avisos: string[] }

const limpiar = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()

/** «0,25», «25 %» o «1/3» → número. */
function numero(s: unknown): number | undefined {
  if (typeof s === 'number') return Number.isFinite(s) ? s : undefined
  const t = limpiar(s).replace(',', '.')
  const fraccion = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
  if (fraccion) return Number(fraccion[2]) ? Number(fraccion[1]) / Number(fraccion[2]) : undefined
  const pct = t.match(/^(-?\d+(?:\.\d+)?)\s*%$/)
  if (pct) return Number(pct[1]) / 100
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined
}

function tipoDe(texto: string): TipoPrueba | undefined {
  if (/test|acierto/i.test(texto)) return 'test'
  if (/nivel|escala/i.test(texto)) return 'niveles'
  if (/punto/i.test(texto)) return 'puntos'
  return undefined
}

function repartoDe(texto: string): RepartoPrueba | undefined {
  if (/criterio/i.test(texto)) return 'criterios'
  if (/[uú]nica|global|examen/i.test(texto)) return 'unica'
  return undefined
}

function nivelDe(celda: string): NivelPrueba | null {
  const m = celda.match(/^(.+?)\s*\(\s*(\d+(?:[.,]\d+)?)\s*(?:pts?\.?|puntos?)?\s*\)$/i)
  return m ? { nombre: m[1].trim(), valor: Number(m[2].replace(',', '.')) } : null
}

/**
 * Una celda de nivel de corrección: «0,75 pt · Tres dos catro elementos»,
 * «1 punto: todo bien». Sin cifra delante («Non procede») no es un nivel.
 */
export function nivelCorreccionDe(celda: string): NivelCorreccion | null {
  const m = limpiar(celda).match(/^(\d+(?:[.,]\d+)?)\s*(?:pts?\.?|puntos?|punto)?\s*(?:[·:\-–—]\s*)?(.*)$/i)
  if (!m) return null
  return { puntos: Number(m[1].replace(',', '.')), texto: m[2].trim() }
}

/**
 * El nombre de la pregunta tal como va en la columna del cuaderno: «CA2.1 ·
 * P1 Célula animal (/1)» → «P1 Célula animal». El criterio y el máximo ya
 * tienen su columna.
 */
export function nombreDeColumna(celda: string): string {
  return limpiar(celda)
    .replace(/^[A-Za-z]{1,4}\d+(?:\.\d+)*\s*[·\-–—:]\s*/, '')
    .replace(/\s*\(\s*\/\s*\d+(?:[.,]\d+)?\s*\)\s*$/, '')
    .trim()
}

const ES_AJUSTE = /^(tipo|reparto|penalizaci[oó]n|escala)\b/i
const ES_SEPARADOR = /^:?-{2,}:?$/
/** Cabecera de la columna del número de pregunta: «N.º», «Nº», «Núm.», «#». */
const ES_NUMERO_CAB = /^(n\.?\s*[ºo°]\.?|n[uú]m(ero)?\.?|#|[ií]tem)$/i
const ES_PUNTOS_CAB = /^(puntos?|valor|puntuaci[oó]n|m[aá]x|peso)/i
/** «Puntuación e indicadores», «Corrección», «Cómo se puntúa»: la planilla, no los puntos. */
const ES_CORRECCION_CAB = /indicador|correcci[oó]n|c[oó]mo se (punt|corrig|valor)/i
/** «Notas de corrección»: lo que se admite y lo que no; no es el reparto. */
const ES_NOTAS_CAB = /^notas?\b/i
const ES_TOTAL = /^(total|suma)\b/i

/** Una tabla (de hoja de cálculo o de Markdown) → definición de examen. */
export function pruebaDeFilas(filasOriginales: unknown[][], tituloPorDefecto: string): PruebaImportada {
  const filas = filasOriginales.map(f => (f ?? []).map(limpiar))
  const avisos: string[] = []

  // La cabecera es la fila con «Pregunta»; o, en una planilla sin enunciados,
  // la que trae «N.º» y una columna de puntos.
  let iCab = -1, c0 = 0, colNum = -1
  for (let i = 0; i < filas.length && iCab < 0; i++) {
    const j = filas[i].findIndex(c => /^(pregunta|enunciado)/i.test(c))
    const n = filas[i].findIndex(c => ES_NUMERO_CAB.test(c))
    if (j >= 0) { iCab = i; c0 = j; colNum = n }
    else if (n >= 0 && filas[i].some((c, k) => k !== n && ES_PUNTOS_CAB.test(c))) { iCab = i; c0 = n; colNum = n }
  }
  // Sin columna «Pregunta», el nombre de la pregunta puede venir en «Columna»
  // (el del cuaderno de notas, con criterio y máximo dentro, que se quitan).
  const colEnunciado = c0 !== colNum ? c0 : -1
  const colColumna = colEnunciado < 0 ? filas[iCab]?.findIndex(c => /^columna/i.test(c)) ?? -1 : -1
  if (iCab < 0) {
    if (filas.some(f => f.some(c => /^indicador/i.test(c)))) {
      throw new Error('Este fichero parece una rúbrica (tiene una columna «Indicador»), no un examen. Impórtalo desde 📊 Rúbrica.')
    }
    throw new Error('No se encuentra la tabla del examen. Hace falta una fila de cabecera con «Pregunta» y «Puntos», y debajo una fila por pregunta.')
  }

  // Lo que hay encima de la cabecera: el título y los ajustes.
  let titulo = tituloPorDefecto
  let tipo: TipoPrueba | undefined
  let reparto: RepartoPrueba | undefined
  let penalizacion: number | undefined
  let escala: NivelPrueba[] | undefined
  for (let i = 0; i < iCab; i++) {
    const escritas = filas[i].filter(Boolean)
    if (!escritas.length) continue
    const [clave, ...valores] = escritas
    // Un ajuste trae su valor, en otra celda o tras dos puntos. Una celda sola
    // sin valor es el título, aunque empiece por «Tipo…»: «Tipo test» es un
    // nombre de examen perfectamente normal.
    const esAjuste = ES_AJUSTE.test(clave) && (valores.length > 0 || clave.includes(':'))
    if (!esAjuste) {
      if (escritas.length === 1) titulo = clave.replace(/^#+\s*/, '')
      continue
    }
    // «Tipo: test» en una sola celda vale igual que en dos.
    const pegado = clave.split(/:\s*/).slice(1).join(': ')
    const valor = [pegado, ...valores].filter(Boolean)
    if (/^tipo/i.test(clave)) tipo = tipoDe(valor.join(' '))
    else if (/^reparto/i.test(clave)) reparto = repartoDe(valor.join(' '))
    else if (/^penaliz/i.test(clave)) penalizacion = numero(valor[0])
    else if (/^escala/i.test(clave)) {
      const niveles = valor.flatMap(v => v.split(/\s*[|·;]\s*/)).map(nivelDe)
      if (niveles.some(n => !n)) throw new Error('La escala debe llevar los puntos de cada nivel entre paréntesis: «Correcta (2)», «Parcial (1)», «En blanco (0)».')
      escala = niveles as NivelPrueba[]
    }
  }

  const cab = filas[iCab]
  const otra = (j: number) => j !== c0 && j !== colNum
  // Primero la planilla: «Puntuación e indicadores» empieza por «puntuación»
  // y «Criterios de corrección» por «criterio», y no son ni lo uno ni lo otro.
  const colNotas = cab.findIndex((c, j) => otra(j) && ES_NOTAS_CAB.test(c))
  let colCorreccion = cab.findIndex((c, j) => otra(j) && j !== colNotas && ES_CORRECCION_CAB.test(c))
  // Los puntos: «Máximo» manda si está; si no, la primera columna de puntos.
  const colMax = cab.findIndex((c, j) => otra(j) && j !== colCorreccion && /^m[aá]x/i.test(c))
  const colPuntos = colMax >= 0 ? colMax : cab.findIndex((c, j) => otra(j) && j !== colCorreccion && j !== colNotas && ES_PUNTOS_CAB.test(c))
  // Con «Máximo» aparte, «Puntuación» es el reparto («0,25 por cada acerto»), no los puntos.
  if (colCorreccion < 0) colCorreccion = cab.findIndex((c, j) => otra(j) && j !== colPuntos && j !== colNotas && /^puntuaci[oó]n/i.test(c))
  const colsNivel = cab.map((c, j) => (otra(j) && /^nivel\s*\d*$/i.test(c) ? j : -1)).filter(j => j >= 0)
  const colCriterio = cab.findIndex((c, j) => otra(j) && j !== colCorreccion && /^criterio/i.test(c))
  const colAspecto = cab.findIndex((c, j) => otra(j) && /^(aspecto|bloque|tema)/i.test(c))
  // «Unidad»: de qué unidad es la pregunta en un examen que cuenta en varias.
  const colUnidad = cab.findIndex((c, j) => otra(j) && j !== colAspecto && /^(unidade?|ud)\b/i.test(c))
  // Un test con clave: «Opciones» (separadas por «;», «·» o «/») y «Correcta» (la letra).
  const colOpciones = cab.findIndex((c, j) => otra(j) && /^opcion/i.test(c))
  const colCorrecta = cab.findIndex((c, j) => otra(j) && /^correcta/i.test(c))
  // «Clave», «Respuesta» o «Solución»: una letra es la correcta de un test;
  // cualquier otro texto es la clave de la planilla (la respuesta esperada).
  const colClave = cab.findIndex((c, j) => otra(j) && j !== colCorrecta && j !== colCorreccion && j !== colNotas && /^(clave|respuesta|resposta|soluci[oó]n)|\bclave\b/i.test(c))

  const preguntas: Omit<PreguntaPrueba, 'id'>[] = []
  let sinPuntos = 0
  for (let i = iCab + 1; i < filas.length; i++) {
    const f = filas[i]
    const enunciado = colEnunciado >= 0 ? (f[colEnunciado] ?? '') : colColumna >= 0 ? nombreDeColumna(f[colColumna] ?? '') : ''
    const num = colNum >= 0 ? (f[colNum] ?? '') : enunciado
    const puntos = colPuntos >= 0 ? numero(f[colPuntos]) : undefined
    const criterio = colCriterio >= 0 ? (f[colCriterio] ?? '') : ''
    const textoClave = colClave >= 0 ? (f[colClave] ?? '') : ''
    const correccion = colCorreccion >= 0 ? (f[colCorreccion] ?? '') : ''
    const notas = colNotas >= 0 ? (f[colNotas] ?? '') : ''
    const niveles = colsNivel.map(j => nivelCorreccionDe(f[j] ?? '')).filter((n): n is NivelCorreccion => !!n)
    if (ES_SEPARADOR.test(enunciado) || ES_SEPARADOR.test(num)) continue
    // Fila vacía del todo, o una de totales al pie de la hoja: no es una pregunta.
    if (!enunciado && puntos == null && !criterio && !textoClave && !correccion && !notas && !niveles.length) continue
    if (ES_TOTAL.test(enunciado) || ES_TOTAL.test(num)) continue
    if (puntos == null || puntos <= 0) sinPuntos++
    const opciones = colOpciones >= 0 ? (f[colOpciones] ?? '').split(/\s*[;·/]\s*/).map(limpiar).filter(Boolean) : []
    const letraClave = letraAIndice(textoClave)
    const correcta = colCorrecta >= 0 ? letraAIndice(f[colCorrecta] ?? '') : letraClave
    const clave = letraClave == null ? textoClave : ''
    const aspecto = colAspecto >= 0 ? (f[colAspecto] ?? '') : ''
    const unidad = colUnidad >= 0 ? (f[colUnidad] ?? '').trim() : ''
    preguntas.push({
      enunciado, max: puntos != null && puntos > 0 ? puntos : 1, criterio_id: criterio || null,
      ...(aspecto ? { aspecto } : {}),
      ...(unidad && !/^todas?$/i.test(unidad) ? { unidad_texto: unidad } : {}),
      ...(clave ? { clave } : {}),
      ...(correccion ? { correccion } : {}),
      ...(niveles.length ? { niveles } : {}),
      ...(notas ? { notas } : {}),
      ...(opciones.length ? { opciones, correcta } : {}),
    })
  }
  if (colOpciones >= 0 && !tipo) tipo = 'test'
  if (!preguntas.length) throw new Error('El examen no trae preguntas: no hay ninguna fila debajo de la cabecera.')
  if (sinPuntos) avisos.push(`${sinPuntos} pregunta(s) no traían puntos: se les ha puesto 1.`)

  const conCriterio = preguntas.filter(p => p.criterio_id).length
  if (!reparto) reparto = conCriterio > 0 ? 'criterios' : 'unica'
  if (reparto === 'criterios' && conCriterio === 0) {
    avisos.push('El reparto es por criterios pero ninguna pregunta dice cuál evalúa: todas contarán para todos. Asígnalos en el editor.')
  } else if (reparto === 'criterios' && conCriterio < preguntas.length) {
    avisos.push(`${preguntas.length - conCriterio} pregunta(s) sin criterio: contarán para todos los criterios del examen.`)
  }
  if (!tipo) tipo = escala ? 'niveles' : penalizacion != null ? 'test' : 'puntos'

  const prueba = normalizarPrueba({
    titulo, tipo, reparto, penalizacion, escala,
    preguntas: preguntas.map((p, i) => ({ id: `p${i + 1}`, ...p })),
  })
  return { prueba, avisos }
}

/** Markdown → filas. Además de la tabla, admite los ajustes como líneas «Tipo: test». */
export function filasDeMarkdownPrueba(texto: string): string[][] {
  const filas: string[][] = []
  for (const bruta of texto.split('\n')) {
    const linea = bruta.trim().replace(/\*\*|__|`/g, '')
    if (linea.startsWith('#')) filas.push([linea.replace(/^#+\s*/, '')])
    else if (linea.startsWith('|')) filas.push(celdasDeFila(linea))
    else {
      const m = linea.replace(/^[-*]\s+/, '').match(/^(tipo|reparto|penalizaci[oó]n|escala)\s*:\s*(.+)$/i)
      if (m) filas.push([m[1], m[2]])
    }
  }
  return filas
}

/** «B», «b)», «2» → índice de la opción; cualquier otra cosa, null. */
export function letraAIndice(texto: string): number | null {
  const t = limpiar(texto).replace(/[).:]+$/, '').toUpperCase()
  const i = (LETRAS as readonly string[]).indexOf(t)
  if (i >= 0) return i
  return /^[1-9]$/.test(t) ? Number(t) - 1 : null
}

const ES_PREGUNTA = /^(?:\*\*)?(?:pregunta\s+)?(\d{1,3})[.)]\s*(?:\*\*)?\s*(.+?)\s*(?:\*\*)?$/i
const ES_OPCION = /^(?:[-*]\s+)?(?:\[([ xX✓✔])\]\s*)?(?:\*\*|\*|✓|✔|→)?\s*([a-fA-F])[.)]\s*(.+?)\s*$/
const MARCA_CORRECTA = /(\*\*|\*|✓|✔)\s*$|\s*\((?:correcta|correct|verdadera|✓)\)\s*$/i
const ES_CLAVE = /^(?:\*\*)?(?:respuestas?|clave|soluciones?|solucionario)(?:\*\*)?\s*:?\s*(.*)$/i
const ES_CRITERIO_PREGUNTA = /^(?:[-*]\s+)?(?:criterio|ce)\s*:?\s*([A-Za-z]{0,3}\d+(?:\.\d+)*)\s*$/i
const ES_PUNTOS_PREGUNTA = /^(?:[-*]\s+)?puntos?\s*:?\s*(\d+(?:[.,]\d+)?)\s*$/i

/**
 * Un examen escrito como examen —no como tabla—: preguntas numeradas y, bajo
 * cada una, sus opciones a), b), c)… La correcta se marca con un asterisco,
 * un ✓, en negrita, con «[x]» o con «(correcta)»; o va al final en una línea
 * «Respuestas: 1-b, 2-c, 3-a». Es lo que escribe una IA cuando se le pide un
 * test, y lo que un docente escribe a mano sin pensar en formatos.
 *
 * Bajo una pregunta también valen «Criterio: CE1.2», «Puntos: 2» y «Aspecto: Ríos».
 */
export function pruebaDeExamenMarkdown(texto: string, tituloPorDefecto: string): PruebaImportada {
  const avisos: string[] = []
  let titulo = tituloPorDefecto
  let penalizacion: number | undefined
  let reparto: RepartoPrueba | undefined
  const preguntas: Omit<PreguntaPrueba, 'id'>[] = []
  let actual: Omit<PreguntaPrueba, 'id'> | null = null
  const clave = new Map<number, number>()
  let enClave = false

  for (const bruta of texto.split('\n')) {
    const linea = bruta.trim().replace(/`/g, '')
    if (!linea) continue
    if (linea.startsWith('#')) {
      const t = linea.replace(/^#+\s*/, '').replace(/\*\*/g, '')
      if (preguntas.length === 0 && !actual) titulo = t
      enClave = false
      continue
    }
    const ajuste = linea.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').match(/^(penalizaci[oó]n|reparto)\s*:\s*(.+)$/i)
    if (ajuste && !actual) {
      if (/^penaliz/i.test(ajuste[1])) penalizacion = numero(ajuste[2])
      else reparto = repartoDe(ajuste[2])
      continue
    }
    const mClave = linea.match(ES_CLAVE)
    if (mClave) {
      // Bajo una pregunta, «Clave: meridiano de Greenwich» es la respuesta
      // esperada de ESA pregunta, no el solucionario del test («1-b, 2-c»).
      const contenido = mClave[1].replace(/\*\*/g, '').trim()
      if (actual && contenido && !/\d{1,3}\s*[-–:.)]?\s*[a-fA-F]\b/.test(contenido)) { actual.clave = contenido; continue }
      enClave = true
      for (const [, n, l] of mClave[1].matchAll(/(\d{1,3})\s*[-–:.)]?\s*([a-fA-F])\b/g)) {
        const i = letraAIndice(l); if (i != null) clave.set(Number(n), i)
      }
      continue
    }
    if (enClave) {
      // Las líneas siguientes de la clave: «1. b», «2 - c», o varias por línea.
      const pares = [...linea.matchAll(/(\d{1,3})\s*[-–:.)]?\s*([a-fA-F])\b/g)]
      if (pares.length) { for (const [, n, l] of pares) { const i = letraAIndice(l); if (i != null) clave.set(Number(n), i) } continue }
      enClave = false
    }
    const mPregunta = linea.match(ES_PREGUNTA)
    // Una línea «1. …» es pregunta salvo que parezca una opción suelta.
    if (mPregunta && !ES_OPCION.test(linea)) {
      actual = { enunciado: mPregunta[2].replace(/\*\*/g, '').trim(), max: 1, criterio_id: null, opciones: [], correcta: null }
      preguntas.push(actual)
      continue
    }
    if (!actual) continue
    const mCriterio = linea.match(ES_CRITERIO_PREGUNTA)
    if (mCriterio) { actual.criterio_id = mCriterio[1].toUpperCase(); continue }
    const mAspecto = linea.match(/^\s*(?:aspecto|bloque|tema)\s*:\s*(.+?)\s*$/i)
    if (mAspecto) { actual.aspecto = mAspecto[1]; continue }
    const mUnidad = linea.match(/^\s*(?:unidade?|ud)\s*:\s*(.+?)\s*$/i)
    if (mUnidad) { if (!/^todas?$/i.test(mUnidad[1])) actual.unidad_texto = mUnidad[1]; continue }
    const mCorreccion = linea.match(/^\s*(?:correcci[oó]n|indicadores|puntuaci[oó]n)\s*:\s*(.+?)\s*$/i)
    if (mCorreccion) { actual.correccion = mCorreccion[1].replace(/\*\*/g, ''); continue }
    const mNotas = linea.match(/^\s*notas?\s*:\s*(.+?)\s*$/i)
    if (mNotas) { actual.notas = mNotas[1].replace(/\*\*/g, ''); continue }
    const mNivel = linea.match(/^\s*nivel(?:\s*\d+)?\s*:\s*(.+?)\s*$/i)
    if (mNivel) { const n = nivelCorreccionDe(mNivel[1].replace(/\*\*/g, '')); if (n) (actual.niveles ??= []).push(n); continue }
    const mPuntos = linea.match(ES_PUNTOS_PREGUNTA)
    if (mPuntos) { actual.max = numero(mPuntos[1]) ?? 1; continue }
    const mOpcion = linea.match(ES_OPCION)
    if (mOpcion) {
      // La casilla «[x]» puede ir antes o después de la letra.
      const casillaDespues = mOpcion[3].match(/^\[([ xX✓✔])\]\s*/)
      const marcada = !!(mOpcion[1] && mOpcion[1] !== ' ') || !!(casillaDespues && casillaDespues[1] !== ' ')
        || /^(?:[-*]\s+)?(?:\*\*|\*|✓|✔|→)/.test(linea) || MARCA_CORRECTA.test(mOpcion[3])
      const textoOpcion = mOpcion[3].replace(/^\[([ xX✓✔])\]\s*/, '').replace(MARCA_CORRECTA, '').replace(/\*\*/g, '').trim()
      const i = letraAIndice(mOpcion[2])
      const opciones = actual.opciones!
      // La letra manda sobre el orden: una opción «c)» va en la tercera casilla.
      const pos = i != null && i < MAX_OPCIONES ? i : opciones.length
      while (opciones.length <= pos) opciones.push('')
      opciones[pos] = textoOpcion
      if (marcada) actual.correcta = pos
      continue
    }
    // Texto suelto bajo la pregunta: continúa el enunciado.
    if (actual.opciones!.length === 0) actual.enunciado = `${actual.enunciado} ${linea.replace(/\*\*/g, '')}`.trim()
  }

  if (!preguntas.length) throw new Error('No se encuentran preguntas numeradas («1. …») con sus opciones («a) …»).')
  preguntas.forEach((p, i) => {
    const deClave = clave.get(i + 1)
    if (deClave != null && (p.opciones?.length ?? 0) > deClave) p.correcta = deClave
    // Huecos de letras que nadie escribió («a» y «c» sin «b»).
    p.opciones = (p.opciones ?? []).map(o => o || '—')
  })
  const sinOpciones = preguntas.filter(p => (p.opciones?.length ?? 0) < 2).length
  const sinCorrecta = preguntas.filter(p => (p.opciones?.length ?? 0) >= 2 && p.correcta == null).length
  if (sinOpciones === preguntas.length) throw new Error('Las preguntas no traen opciones: para un test hacen falta al menos dos por pregunta («a) …», «b) …»).')
  if (sinOpciones) avisos.push(`${sinOpciones} pregunta(s) con menos de dos opciones.`)
  if (sinCorrecta) avisos.push(`${sinCorrecta} pregunta(s) sin marcar la correcta: márcala en el editor.`)
  const conCriterio = preguntas.filter(p => p.criterio_id).length
  if (!reparto) reparto = conCriterio > 0 ? 'criterios' : 'unica'
  const prueba = normalizarPrueba({
    titulo, tipo: 'test', reparto, penalizacion,
    preguntas: preguntas.map((p, i) => ({ id: `p${i + 1}`, ...p })),
  })
  return { prueba, avisos }
}

/** Hay al menos dos preguntas numeradas seguidas de opciones con letra. */
export function pareceExamenMarkdown(texto: string): boolean {
  let preguntas = 0, opciones = 0
  for (const bruta of texto.split('\n')) {
    const l = bruta.trim()
    if (ES_PREGUNTA.test(l) && !ES_OPCION.test(l)) preguntas++
    else if (ES_OPCION.test(l)) opciones++
  }
  return preguntas >= 1 && opciones >= 2 && !/^\s*\|/m.test(texto)
}

export function pruebaDeJson(texto: string, tituloPorDefecto: string): PruebaImportada {
  let p: any
  try { p = JSON.parse(texto) } catch {
    throw new Error('El fichero no es un JSON válido. Si lo has escrito a mano, revisa comas y comillas.')
  }
  const d = p?.prueba ?? p
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('El JSON no contiene un examen.')
  if (d.formato === 'edumind-rubrica' || Array.isArray(d.indicadores)) {
    throw new Error('Este fichero es una rúbrica, no un examen. Impórtalo desde 📊 Rúbrica.')
  }
  if (d.formato && d.formato !== 'edumind-prueba') throw new Error(`El fichero es de tipo «${d.formato}», no un examen.`)
  if (!Array.isArray(d.preguntas) || !d.preguntas.length) throw new Error('Al JSON le falta la lista «preguntas».')
  const prueba = normalizarPrueba({
    titulo: limpiar(d.titulo) || tituloPorDefecto,
    tipo: tipoDe(String(d.tipo ?? '')) ?? 'puntos',
    reparto: repartoDe(String(d.reparto ?? '')) ?? (d.preguntas.some((q: any) => q?.criterio_id || q?.criterio) ? 'criterios' : 'unica'),
    penalizacion: numero(d.penalizacion),
    generada_ia: d.generada_ia === true,
    escala: Array.isArray(d.escala)
      ? d.escala.map((n: any) => typeof n === 'string' ? nivelDe(limpiar(n)) : { nombre: limpiar(n?.nombre), valor: numero(n?.valor) })
      : undefined,
    preguntas: d.preguntas.map((q: any) => typeof q === 'string'
      ? { enunciado: limpiar(q), max: 1 }
      : {
        id: q?.id, enunciado: limpiar(q?.enunciado ?? q?.pregunta), max: numero(q?.max ?? q?.puntos), criterio_id: limpiar(q?.criterio_id ?? q?.criterio),
        aspecto: limpiar(q?.aspecto ?? q?.bloque),
        unidad_id: q?.unidad_id,
        unidad_texto: typeof q?.unidad === 'string' ? limpiar(q.unidad) : undefined,
        clave: limpiar(q?.clave ?? q?.solucion),
        correccion: limpiar(q?.correccion ?? q?.indicadores ?? q?.puntuacion),
        notas: limpiar(q?.notas),
        niveles: Array.isArray(q?.niveles)
          ? q.niveles.map((n: any) => typeof n === 'string' ? nivelCorreccionDe(n) : { puntos: numero(n?.puntos), texto: limpiar(n?.texto) }).filter(Boolean)
          : undefined,
        opciones: Array.isArray(q?.opciones) ? q.opciones.map(limpiar) : undefined,
        correcta: typeof q?.correcta === 'string' ? letraAIndice(q.correcta) : numero(q?.correcta),
      }),
  } as Partial<PruebaDef>)
  return { prueba, avisos: [] }
}

/** Lee un examen de un fichero. Manda el contenido, no la extensión. */
export async function importarPrueba(nombreFichero: string, datos: ArrayBuffer): Promise<PruebaImportada> {
  const titulo = nombreFichero.replace(/\.[^.]+$/, '').replace(/\.eduprueba$/, '').replace(/[-_]+/g, ' ').trim() || 'Prueba escrita'
  const cabeza = new Uint8Array(datos.slice(0, 8))
  if (cabeza[0] === 0x50 && cabeza[1] === 0x4b) {
    // Hoja a hoja: la planilla puede ir detrás de la plantilla del cuaderno
    // (alumnos en la primera, «Clave e rúbricas» en la segunda). Si ninguna
    // sirve, el error es el de la primera.
    let primerError: unknown
    for (const filas of await leerXlsxHojas(datos)) {
      try { return pruebaDeFilas(filas, titulo) } catch (e) { primerError ??= e }
    }
    throw primerError
  }
  if (cabeza[0] === 0xd0 && cabeza[1] === 0xcf) {
    throw new Error('Es un Excel antiguo (.xls). Ábrelo y usa «Guardar como» → Libro de Excel (.xlsx).')
  }
  return pruebaDeTexto(new TextDecoder().decode(datos), titulo)
}

/**
 * Un texto → examen, sea lo que sea: JSON, un examen escrito como examen o una
 * tabla en Markdown. Es lo que lee la respuesta pegada de una IA, que puede
 * venir de cualquiera de las tres formas.
 */
export function pruebaDeTexto(bruto: string, titulo: string): PruebaImportada {
  const texto = bruto.replace(/^\ufeff/, '')
  if (/^\s*[{[]/.test(texto)) return pruebaDeJson(texto, titulo)
  if (pareceExamenMarkdown(texto)) return pruebaDeExamenMarkdown(texto, titulo)
  if (pareceTsv(texto)) return pruebaDeFilas(filasDeTsv(texto), titulo)
  if (pareceCsv(texto)) return pruebaDeFilas(filasDeCsv(texto), titulo)
  const filas = filasDeMarkdownPrueba(texto)
  if (!filas.some(f => f.length >= 2)) {
    throw new Error('No se reconoce el examen. Sirven una hoja de cálculo (.xlsx), un Markdown (.md) con las preguntas en una tabla, o un JSON (.json).')
  }
  return pruebaDeFilas(filas, titulo)
}

/** Varias líneas con el mismo separador («,» o «;») fuera de comillas, y ninguna tabla Markdown. */
export function pareceCsv(texto: string): boolean {
  if (/^\s*\|/m.test(texto)) return false
  const lineas = texto.split('\n').filter(l => l.trim()).slice(0, 3)
  if (lineas.length < 2) return false
  const sep = separadorCsv(lineas[0])
  return !!sep && lineas.every(l => celdasCsv(l, sep).length >= 2)
}

/**
 * Una tabla copiada ya pintada (de un visor de Markdown, de una web, de Word
 * o de Excel) llega al portapapeles con tabuladores entre celdas y sin «|»:
 * Luis pegó así la planilla de un examen y salía «No se reconoce el examen».
 */
export function pareceTsv(texto: string): boolean {
  if (/^\s*\|/m.test(texto)) return false
  return texto.split('\n').filter(l => l.split('\t').filter(c => c.trim()).length >= 2).length >= 2
}

/** Texto con tabuladores → filas. Una línea sin tabulador (el título) es una fila de una celda. */
export function filasDeTsv(texto: string): string[][] {
  return texto.replace(/^﻿/, '').split('\n')
    .map(l => l.replace(/\r$/, '').split('\t').map(c => c.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/""/g, '"')))
    .filter(f => f.some(c => c))
}

function separadorCsv(linea: string): ',' | ';' | null {
  const fuera = linea.replace(/"(?:[^"]|"")*"/g, '')
  const comas = (fuera.match(/,/g) ?? []).length
  const puntos = (fuera.match(/;/g) ?? []).length
  if (!comas && !puntos) return null
  return puntos > comas ? ';' : ','
}

/** CSV → filas. Comillas dobles para las celdas con separador o salto de línea; «""» es una comilla. */
export function filasDeCsv(texto: string): string[][] {
  const t = texto.replace(/^\ufeff/, '')
  return parsearCsv(t, separadorCsv(t.split('\n').find(l => l.trim()) ?? '') ?? ',')
}

function parsearCsv(t: string, sep: ',' | ';'): string[][] {
  const filas: string[][] = []
  let fila: string[] = [], celda = '', entreComillas = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (entreComillas) {
      if (ch === '"') { if (t[i + 1] === '"') { celda += '"'; i++ } else entreComillas = false }
      else celda += ch
    } else if (ch === '"') entreComillas = true
    else if (ch === sep) { fila.push(celda); celda = '' }
    else if (ch === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = '' }
    else if (ch !== '\r') celda += ch
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila) }
  return filas.filter(f => f.some(c => c.trim()))
}

function celdasCsv(linea: string, sep: ',' | ';'): string[] {
  return parsearCsv(linea, sep)[0] ?? []
}

// ── Exportar y plantillas ────────────────────────────────────────────────

const NOMBRE_TIPO: Record<TipoPrueba, string> = { puntos: 'puntos', test: 'test', niveles: 'niveles' }
const NOMBRE_REPARTO: Record<RepartoPrueba, string> = { unica: 'nota única', criterios: 'por criterios' }

/** Una unidad con su nombre: lo que se escribe en el fichero, porque el id solo vale en este aparato. */
export interface UnidadNombrada { id: number; nombre: string }
const nombresDeUnidad = (unidades: UnidadNombrada[]) => new Map(unidades.map(u => [u.id, u.nombre]))

/** El examen como tabla, con la misma forma que se sabe leer. */
export function filasDePrueba(d: PruebaDef, unidades: UnidadNombrada[] = []): (string | number)[][] {
  const nombre = nombresDeUnidad(unidades)
  const conUnidad = d.preguntas.some(p => p.unidad_id != null && nombre.has(p.unidad_id))
  const conCriterio = d.reparto === 'criterios' || d.preguntas.some(p => p.criterio_id)
  const conAspecto = d.preguntas.some(p => p.aspecto)
  const conPlanilla = d.preguntas.some(p => p.clave || p.correccion)
  const nNiveles = Math.max(0, ...d.preguntas.map(p => p.niveles?.length ?? 0))
  const conNotas = d.preguntas.some(p => p.notas)
  const nivelTexto = (n: NivelCorreccion) => `${String(n.puntos).replace('.', ',')} pt · ${n.texto}`
  const conOpciones = d.tipo === 'test' && d.preguntas.some(p => p.opciones?.length)
  return [
    [d.titulo],
    ['Tipo', NOMBRE_TIPO[d.tipo]],
    ['Reparto', NOMBRE_REPARTO[d.reparto]],
    ...(d.tipo === 'test' ? [['Penalización', d.penalizacion ?? 0]] : []),
    ...(d.tipo === 'niveles' ? [['Escala', ...(d.escala ?? []).map(n => `${n.nombre} (${n.valor})`)]] : []),
    ['Pregunta', 'Puntos', ...(conCriterio ? ['Criterio'] : []), ...(conUnidad ? ['Unidad'] : []), ...(conAspecto ? ['Aspecto'] : []), ...(conPlanilla ? ['Clave', 'Corrección'] : []),
      ...Array.from({ length: nNiveles }, (_, i) => `Nivel ${i + 1}`), ...(conNotas ? ['Notas'] : []), ...(conOpciones ? ['Opciones', 'Correcta'] : [])],
    ...d.preguntas.map((p, i) => [
      p.enunciado || `Pregunta ${i + 1}`, p.max,
      ...(conCriterio ? [p.criterio_id ?? ''] : []),
      ...(conUnidad ? [(p.unidad_id != null && nombre.get(p.unidad_id)) || 'Todas'] : []),
      ...(conAspecto ? [p.aspecto ?? ''] : []),
      ...(conPlanilla ? [p.clave ?? '', p.correccion ?? ''] : []),
      ...Array.from({ length: nNiveles }, (_, i) => (p.niveles?.[i] ? nivelTexto(p.niveles[i]) : '')),
      ...(conNotas ? [p.notas ?? ''] : []),
      ...(conOpciones ? [(p.opciones ?? []).map(o => o.replace(/[;·/]/g, ',')).join(' ; '), p.correcta != null ? LETRAS[p.correcta] : ''] : []),
    ]),
  ]
}

/**
 * El examen tal como lo lee el alumnado: título, preguntas y opciones. Sin la
 * clave, salvo que se pida. Es el mismo formato que se sabe importar.
 */
export function examenAMarkdown(d: PruebaDef, opciones: { conClave?: boolean; unidades?: UnidadNombrada[] } = {}): string {
  const nombre = nombresDeUnidad(opciones.unidades ?? [])
  const lineas = [`# ${d.titulo}`, '']
  if (opciones.conClave && d.penalizacion) lineas.push(`Penalización: ${d.penalizacion}`, '')
  d.preguntas.forEach((p, i) => {
    lineas.push(`${i + 1}. ${p.enunciado || `Pregunta ${i + 1}`}`)
    if (opciones.conClave && p.criterio_id) lineas.push(`   Criterio: ${p.criterio_id}`)
    if (opciones.conClave && p.unidad_id != null && nombre.has(p.unidad_id)) lineas.push(`   Unidad: ${nombre.get(p.unidad_id)}`)
    if (opciones.conClave && p.aspecto) lineas.push(`   Aspecto: ${p.aspecto}`)
    if (opciones.conClave && p.max !== 1) lineas.push(`   Puntos: ${p.max}`)
    if (opciones.conClave && p.clave) lineas.push(`   Clave: ${p.clave}`)
    if (opciones.conClave && p.correccion) lineas.push(`   Corrección: ${p.correccion}`)
    if (opciones.conClave) (p.niveles ?? []).forEach(n => lineas.push(`   Nivel: ${String(n.puntos).replace('.', ',')} pt · ${n.texto}`))
    if (opciones.conClave && p.notas) lineas.push(`   Notas: ${p.notas}`)
    ;(p.opciones ?? []).forEach((o, j) => lineas.push(`   ${LETRAS[j].toLowerCase()}) ${o}`))
    lineas.push('')
  })
  if (opciones.conClave) {
    lineas.push(`Respuestas: ${d.preguntas.map((p, i) => `${i + 1}-${p.correcta != null ? LETRAS[p.correcta].toLowerCase() : '?'}`).join(', ')}`, '')
  }
  return lineas.join('\n')
}

export function pruebaAXlsx(d: PruebaDef, unidades: UnidadNombrada[] = []): Uint8Array<ArrayBuffer> {
  return escribirXlsx(filasDePrueba(d, unidades), 'Examen')
}

export function pruebaAMarkdown(d: PruebaDef, unidades: UnidadNombrada[] = []): string {
  const filas = filasDePrueba(d, unidades)
  const iCab = filas.findIndex(f => f[0] === 'Pregunta')
  const fila = (f: (string | number)[]) => `| ${f.map(c => String(c).replace(/\|/g, '/')).join(' | ')} |`
  const ajustes = filas.slice(1, iCab).map(([clave, ...v]) => `${clave}: ${v.join(' · ')}`)
  const cab = filas[iCab]
  return `# ${filas[0][0]}\n\n${ajustes.join('\n')}\n\n${fila(cab)}\n${fila(cab.map(() => '---'))}\n${filas.slice(iCab + 1).map(fila).join('\n')}\n`
}

export function pruebaAJson(d: PruebaDef, unidades: UnidadNombrada[] = []): string {
  // La unidad de cada pregunta viaja por su nombre («unidad»): el id solo vale
  // en este aparato, y quien lo importe la casa con las suyas.
  const nombre = nombresDeUnidad(unidades)
  const preguntas = d.preguntas.map(p => p.unidad_id != null && nombre.has(p.unidad_id) ? { ...p, unidad: nombre.get(p.unidad_id) } : p)
  return JSON.stringify({ formato: 'edumind-prueba', version: 1, exportado: new Date().toISOString(), ...d, preguntas }, null, 2)
}

/** Examen de muestra para las plantillas: puntos por pregunta, repartido por criterios. */
export const PRUEBA_EJEMPLO: PruebaDef = normalizarPrueba({
  titulo: 'Prueba de la unidad 1',
  tipo: 'puntos',
  reparto: 'criterios',
  preguntas: [
    { id: 'p1', enunciado: '1. Define relieve y pon dos ejemplos', max: 2, criterio_id: 'CE1.1' },
    { id: 'p2', enunciado: '2. Sitúa en el mapa los ríos principales', max: 3, criterio_id: 'CE1.1' },
    { id: 'p3', enunciado: '3. Explica por qué llueve más en la costa', max: 3, criterio_id: 'CE1.2' },
    { id: 'p4', enunciado: '4. Presentación y ortografía', max: 2, criterio_id: null },
  ],
})
