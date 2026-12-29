/**
 * El traductor castellano → galego del Proxecto Nós (USC), en el aparato.
 *
 * Modelo `proxectonos/Nos_MT-OpenNMT-es-gl` (MIT, © 2023 Proxecto Nós),
 * reducido a int8 y ejecutado con onnxruntime-web en WebAssembly. Este
 * fichero es la parte que no es el modelo: el tokenizador (port de
 * `tokenizer.perl`, de ProLNat@GE, CiTIUS-USC), el BPE (el `apply_bpe` de
 * subword-nmt, versión de códigos 0.2), la búsqueda en haz y la
 * destokenización. Es puro salvo `TraductorNos`, que recibe el runtime ya
 * cargado: así se prueba en Node sin navegador.
 *
 * Es copia fiel de la tubería de Python con la que se midió la calidad: con
 * los mismos pesos da la MISMA traducción. Un cambio aquí que altere una
 * pieza o el orden de la búsqueda rompe esa equivalencia, y
 * `pruebas/traductor.test.ts` lo vigila.
 */

// ── Tokenizador (tokenizer.perl). En Perl con «use utf8», \w y \s son Unicode ──

const W = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]' // el \w de Perl
const PUNCT = /([,;«»“”'"&$#=()<>!¡?¿\\\[\]{}|^*€·¬…])/gu
const PUNCT_URLS = /([:\/~])(?:\s|$)/gu
const SUSP = '3SUSP012', D1 = '2DOBR111', D2 = '2DOBR222', D3 = '2DOBR333', D4 = '2DOBR444'
const DOTQ = '44DOTQUANT77', COMQ = '44COMMQUANT77', QUOQ = '44QUOTQUANT77'
const GUION_TRAS = new RegExp(`(${W})- `, 'gu')
const GUION_ANTE = new RegExp(` -(${W})`, 'gu')
const GUION_FINAL = new RegExp(`(${W})-$`, 'u')
const GUION_INICIAL = new RegExp(`^-(${W})`, 'u')

export function tokenizar(linea: string): string[] {
  let s = linea.replace(/\n$/, '') // chomp
  s = s.replace(/[ ]*$/, '')
  s = s.split('...').join(` ${SUSP} `)
  s = s.split('<<').join(` ${D1} `)
  s = s.split('>>').join(` ${D2} `)
  s = s.split("''").join(` ${D3} `)
  s = s.split('``').join(` ${D4} `)
  s = s.replace(/([0-9]+)\.([0-9]+)/g, `$1${DOTQ}$2 `)
  s = s.replace(/([0-9]+),([0-9]+)/g, `$1${COMQ}$2 `)
  s = s.replace(/([0-9]+)'([0-9]+)/g, `$1${QUOQ}$2 `)
  s = s.replace(PUNCT, ' $1 ')
  s = s.replace(PUNCT_URLS, ' $1 ')
  s = s.replace(GUION_TRAS, '$1 - ')
  s = s.replace(GUION_ANTE, ' - $1')
  s = s.replace(GUION_FINAL, '$1 -')
  s = s.replace(GUION_INICIAL, '- $1')
  s = s.replace(/\.$/, ' . ')
  // split(" ", …) de Perl: separa por espacios en blanco y descarta los vacíos
  const tokens = s.split(/\s+/u).filter(t => t !== '')
  return tokens.map(t =>
    t.replace(SUSP, '...').replace(D1, '<<').replace(D2, '>>').replace(D3, "''")
      .replace(D4, '``').replace(DOTQ, '.').replace(COMQ, ',').replace(QUOQ, "'"))
}

// ── BPE (subword-nmt apply_bpe, versión 0.2, separador «@@») ──

export class BPE {
  private rango = new Map<string, number>() // «a b» → posición (gana la primera aparición)
  private cache = new Map<string, string[]>()
  private union = new Map<string, [string, string]>() // «ab» → de qué par salió

  constructor(textoCodigos: string) {
    const lineas = textoCodigos.replace(/\n+$/, '').split('\n')
    if (!lineas[0].startsWith('#version:')) throw new Error('Se esperan códigos BPE versión 0.2')
    for (let i = 1; i < lineas.length; i++) {
      const par = lineas[i].replace(/^[\r\n ]+|[\r\n ]+$/g, '')
      if (!this.rango.has(par)) this.rango.set(par, i - 1)
      const [a, b] = par.split(' ')
      if (b && !this.union.has(a + b)) this.union.set(a + b, [a, b])
    }
  }

  codificar(orig: string): string[] {
    const hecha = this.cache.get(orig)
    if (hecha) return hecha
    const letras = Array.from(orig) // por puntos de código, como Python
    if (letras.length === 1) return [orig]
    let palabra = letras.slice(0, -1).concat([letras[letras.length - 1] + '</w>'])
    while (palabra.length > 1) {
      // El par de menor rango; no hay empates (mismo par → mismo rango)
      let mejor = Infinity
      let mejorPar: [string, string] | null = null
      for (let i = 0; i < palabra.length - 1; i++) {
        const r = this.rango.get(palabra[i] + ' ' + palabra[i + 1])
        if (r !== undefined && r < mejor) { mejor = r; mejorPar = [palabra[i], palabra[i + 1]] }
      }
      if (mejorPar === null) break
      const nueva: string[] = []
      let i = 0
      while (i < palabra.length) {
        if (i < palabra.length - 1 && palabra[i] === mejorPar[0] && palabra[i + 1] === mejorPar[1]) {
          nueva.push(mejorPar[0] + mejorPar[1])
          i += 2
        } else {
          nueva.push(palabra[i])
          i += 1
        }
      }
      palabra = nueva
    }
    const ult = palabra[palabra.length - 1]
    if (ult === '</w>') palabra = palabra.slice(0, -1)
    else if (ult.endsWith('</w>')) palabra[palabra.length - 1] = ult.slice(0, -4)
    this.cache.set(orig, palabra)
    return palabra
  }

  /** `process_line()`: las piezas que no cierran palabra llevan «@@». */
  aplicar(tokens: string[]): string[] {
    const salida: string[] = []
    for (const t of tokens) {
      if (!t) continue
      const p = this.codificar(t)
      for (let i = 0; i < p.length - 1; i++) salida.push(p[i] + '@@')
      salida.push(p[p.length - 1])
    }
    return salida
  }

  /**
   * `check_vocab_and_split()` de subword-nmt: una palabra con alguna pieza
   * que el modelo no conoce se intenta escribir con piezas más pequeñas,
   * deshaciendo uniones hasta dar con las que sí («Revisamos» es una sola
   * pieza, pero no está en el vocabulario; «Revis@@ amos», sí). Si aun así
   * queda algo desconocido, devuelve las piezas de siempre.
   */
  conVocabulario(token: string, conocida: (pieza: string) => boolean): string[] {
    const normales = this.aplicar([token])
    if (normales.every(conocida)) return normales
    const partir = (pieza: string, ultima: boolean): string[] => {
      if (conocida(ultima ? pieza : pieza + '@@')) return [pieza]
      const par = this.union.get(ultima ? pieza + '</w>' : pieza)
      if (!par) return [pieza]
      const derecha = ultima ? par[1].slice(0, -'</w>'.length) : par[1]
      // Un par cuya segunda parte es solo el cierre de palabra no parte nada
      if (!derecha) return partir(par[0], true)
      return [...partir(par[0], false), ...partir(derecha, ultima)]
    }
    const enteras = this.codificar(token)
    const partidas = enteras.flatMap((p, i) => partir(p, i === enteras.length - 1))
    const salida = partidas.map((p, i) => i < partidas.length - 1 ? p + '@@' : p)
    return salida.every(conocida) ? salida : normales
  }
}

// ── Destokenización mínima (igual que la de la tubería de referencia) ──

export function destokenizar(texto: string): string {
  texto = texto.split('@@ ').join('').split('@@').join('')
  texto = texto.replace(/ ([,.;:!?)\]}»”…%])/gu, '$1')
  texto = texto.replace(/([(\[{«“¿¡]) /gu, '$1')
  return texto.trim()
}

// ── Búsqueda en haz ──

const DESCONOCIDA = 0, BOS = 2, EOS = 3
export const PIEZA_DESCONOCIDA = '<unk>'

/** Los k índices de mayor valor; a igualdad, el índice menor va delante. */
export function mejoresK(fila: ArrayLike<number>, desde: number, V: number, k: number): number[] {
  const idx: number[] = [], val: number[] = []
  for (let j = 0; j < V; j++) {
    const v = fila[desde + j]
    if (idx.length < k || v > val[idx.length - 1]) {
      let p = Math.min(idx.length, k - 1)
      if (idx.length < k) { idx.push(0); val.push(0) }
      // Los iguales que ya están tienen índice menor: se quedan delante
      while (p > 0 && val[p - 1] < v) { idx[p] = idx[p - 1]; val[p] = val[p - 1]; p-- }
      idx[p] = j; val[p] = v
    }
  }
  return idx
}

type Decodificar = (ultimos: number[], paso: number, origen: number[]) => Promise<{ datos: ArrayLike<number>; V: number }>

export async function buscar(decodificar: Decodificar, K: number, longitudMax: number): Promise<number[]> {
  let vivas: number[][] = [[]], punt = [0.0], origen = [0]
  const terminadas: [number, number[]][] = []
  let completo = false
  for (let paso = 0; paso < longitudMax; paso++) {
    const ultimos = vivas.map(h => (h.length ? h[h.length - 1] : BOS))
    const { datos, V } = await decodificar(ultimos, paso, origen)
    const cand: [number, number, number][] = []
    for (let i = 0; i < vivas.length; i++) {
      for (const t of mejoresK(datos, i * V, V, 2 * K)) cand.push([punt[i] + datos[i * V + t], i, t])
    }
    cand.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2])
    const nuevas: number[][] = [], nuevasP: number[] = []
    origen = []
    for (let r = 0; r < cand.length; r++) {
      const [s, i, t] = cand[r]
      if (t === EOS) {
        if (r < K) terminadas.push([s / (vivas[i].length + 1), vivas[i]])
      } else if (nuevas.length < K) {
        nuevas.push(vivas[i].concat([t]))
        nuevasP.push(s)
        origen.push(i)
      }
    }
    if (cand[0][2] === EOS || terminadas.length >= K) { completo = true; break }
    vivas = nuevas; punt = nuevasP
  }
  if (!completo) vivas.forEach((h, i) => terminadas.push([punt[i] / (h.length + 1), h]))
  // Orden estable, como sorted() de Python
  terminadas.sort((a, b) => b[0] - a[0])
  return terminadas[0][1]
}

/** Reordena la caché [12, N, 16, T, 32] según de qué hipótesis viene cada una. */
function reordenar(datos: Float32Array, nViejo: number, origen: number[], T: number): Float32Array {
  const bloque = 16 * T * 32, n = origen.length
  const out = new Float32Array(12 * n * bloque)
  for (let l = 0; l < 12; l++)
    for (let i = 0; i < n; i++)
      out.set(datos.subarray((l * nViejo + origen[i]) * bloque, (l * nViejo + origen[i] + 1) * bloque),
        (l * n + i) * bloque)
  return out
}

// ── Lo que el modelo no conoce y los párrafos largos ──

/**
 * Aparta lo que el modelo no conoce ANTES de traducir. Ante una pieza fuera
 * de su vocabulario (un emoji, un símbolo raro) el modelo no escribe «<unk>»:
 * se inventa una palabra («fue muy bien ★» salía «foi moi ben vixiada»), y en
 * un acta eso cambia lo que se dijo. Así que la palabra entera que lleva una
 * pieza desconocida no pasa por él: se traduce lo de antes y lo de después, y
 * ella vuelve tal cual a su sitio.
 *
 * Devuelve los tramos en orden: `piezas` para traducir o `literal` para
 * copiar.
 */
export type Tramo = { piezas: string[] } | { literal: string }
export function tramos(tokens: string[], piezasDe: (token: string) => string[], conocida: (pieza: string) => boolean): Tramo[] {
  const lista: Tramo[] = []
  let abierto: string[] | null = null
  for (const token of tokens) {
    const piezas = piezasDe(token)
    if (piezas.every(conocida)) {
      if (!abierto) { abierto = []; lista.push({ piezas: abierto }) }
      abierto.push(...piezas)
    } else {
      lista.push({ literal: token })
      abierto = null
    }
  }
  return lista
}

/** El modelo se entrenó con frases de hasta 150 piezas: más allá se parte. */
export const LIMITE_PIEZAS = 150

/** Abreviaturas corrientes en un acta tras las que suele venir una mayúscula. */
const ABREVIATURAS = new Set(['sr', 'sra', 'srta', 'sres', 'dr', 'dra', 'dña', 'prof', 'profa', 'ud', 'uds', 'vd', 'núm', 'num', 'art', 'tel', 'pág', 'ej', 'aprox', 'dpto', 'avda'])

/**
 * Parte un párrafo en frases: tras punto, cierre de interrogación o
 * exclamación o puntos suspensivos, si lo que sigue empieza una frase
 * (mayúscula, cifra, apertura de signo o comilla). Se hace a mano, sin
 * `(?<=…)`: la app nativa admite iOS 15, que no lo entiende. Cada frase
 * conserva el espacio que la separaba de la siguiente.
 */
export function partirEnFrases(parrafo: string): string[] {
  const frases: string[] = []
  const fin = /[.!?…]/u, abre = /[\p{Lu}\p{N}¿¡«“"(]/u
  let desde = 0
  for (let i = 0; i < parrafo.length; i++) {
    if (!fin.test(parrafo[i])) continue
    // «Sr. Pérez», «D. Luis», «n.º 3»: el punto de una abreviatura o de una inicial no cierra nada
    if (parrafo[i] === '.') {
      const palabra = /[\p{L}\p{M}]+$/u.exec(parrafo.slice(Math.max(0, i - 12), i))?.[0] ?? ''
      if (palabra.length === 1 || ABREVIATURAS.has(palabra.toLowerCase())) continue
    }
    let j = i + 1
    while (j < parrafo.length && /[»”")\]]/u.test(parrafo[j])) j++ // el cierre va con su frase
    let k = j
    while (k < parrafo.length && /\s/u.test(parrafo[k])) k++
    if (k === j || k >= parrafo.length || !abre.test(parrafo[k])) continue
    frases.push(parrafo.slice(desde, k))
    desde = k
    i = k - 1
  }
  if (desde < parrafo.length) frases.push(parrafo.slice(desde))
  return frases
}

/**
 * Los trozos en que se traduce un párrafo: frase a frase, y una frase que no
 * cabe sola, por palabras. Nunca varias frases juntas aunque quepan: el
 * modelo se entrenó con frases sueltas y en un párrafo de frases cortas se
 * come alguna sin avisar («Le cuesta resumir. Lee despacio. La familia ayuda
 * en casa.» salía «A familia axuda en casa.»).
 */
export function trocear(parrafo: string, cuenta: (texto: string) => number, limite = LIMITE_PIEZAS): string[] {
  const piezas: string[] = []
  for (const frase of partirEnFrases(parrafo)) {
    if (cuenta(frase) <= limite) { piezas.push(frase); continue }
    let trozo = ''
    for (const palabra of frase.split(/(?=\s)/u)) {
      if (trozo && cuenta(trozo + palabra) > limite) { piezas.push(trozo); trozo = '' }
      trozo += palabra
    }
    if (trozo) piezas.push(trozo)
  }
  return piezas
}

// ── Traductor ──

/** Lo mínimo del runtime (onnxruntime-web) que se usa: así este fichero no lo importa. */
export interface RuntimeOnnx {
  InferenceSession: { create(modelo: Uint8Array | ArrayBuffer, opciones: unknown): Promise<SesionOnnx> }
  Tensor: new (tipo: string, datos: unknown, dims: number[]) => TensorOnnx
}
interface TensorOnnx { data: unknown; dims: readonly number[] }
interface SesionOnnx { run(entradas: Record<string, TensorOnnx>): Promise<Record<string, TensorOnnx>> }

export interface RecursosNos {
  codificador: Uint8Array | ArrayBuffer
  decodificador: Uint8Array | ArrayBuffer
  /** Vocabulario de origen y de destino: la lista de piezas, en su orden. */
  fuente: string[]
  destino: string[]
  codigosBPE: string
}

export interface Traducido { texto: string; desconocidas: number }

export class TraductorNos {
  private ort!: RuntimeOnnx
  private cod!: SesionOnnx
  private dec!: SesionOnnx
  private fuente!: Map<string, number>
  private destino!: string[]
  private bpe!: BPE
  beam = 2
  longitudMax = 256

  static async crear(ort: RuntimeOnnx, recursos: RecursosNos, opciones: { beam?: number; longitudMax?: number } = {}): Promise<TraductorNos> {
    const t = new TraductorNos()
    const op = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
    t.ort = ort
    t.cod = await ort.InferenceSession.create(recursos.codificador, op)
    t.dec = await ort.InferenceSession.create(recursos.decodificador, op)
    t.fuente = new Map(recursos.fuente.map((p, i) => [p, i]))
    t.destino = recursos.destino
    t.bpe = new BPE(recursos.codigosBPE)
    t.beam = opciones.beam || 2
    t.longitudMax = opciones.longitudMax || 256
    return t
  }

  piezas(parrafo: string): string[] {
    return tokenizar(parrafo).flatMap(t => this.piezasDe(t))
  }

  private piezasDe(token: string): string[] {
    return this.bpe.conVocabulario(token, p => this.fuente.has(p))
  }

  /** Traduce unas piezas ya partidas; devuelve las piezas de destino, sin pegar. */
  private async traducirPiezas(piezas: string[]): Promise<string[]> {
    const ort = this.ort
    const ids = BigInt64Array.from(piezas.map(p => BigInt(this.fuente.get(p) ?? DESCONOCIDA)))
    const enc = await this.cod.run({ ids: new ort.Tensor('int64', ids, [1, ids.length]) })
    const kc = enc.k_cruz, vc = enc.v_cruz
    let k: Float32Array = new Float32Array(0), v: Float32Array = new Float32Array(0), n = 1, T = 0

    const decodificar: Decodificar = async (ultimos, paso, origen) => {
      const kp = reordenar(k, n, origen, T), vp = reordenar(v, n, origen, T)
      const N = ultimos.length
      const r = await this.dec.run({
        token: new ort.Tensor('int64', BigInt64Array.from(ultimos.map(BigInt)), [N, 1]),
        paso: new ort.Tensor('int64', BigInt64Array.from([BigInt(paso)]), [1]),
        k_prev: new ort.Tensor('float32', kp, [12, N, 16, T, 32]),
        v_prev: new ort.Tensor('float32', vp, [12, N, 16, T, 32]),
        k_cruz: kc, v_cruz: vc,
      })
      k = r.k.data as Float32Array; v = r.v.data as Float32Array; n = N; T = T + 1
      return { datos: r.logp.data as Float32Array, V: r.logp.dims[1] }
    }

    const salida = await buscar(decodificar, this.beam, Math.min(this.longitudMax, 1024))
    return salida.map(i => this.destino[i])
  }

  /**
   * Un párrafo (una línea), frase a frase. Lo que el modelo no conoce se
   * copia en su sitio sin pasar por él.
   */
  async traducir(parrafo: string): Promise<Traducido> {
    const cuenta = (texto: string) => this.piezas(texto).length
    if (cuenta(parrafo) === 0) return { texto: '', desconocidas: 0 }
    const hechos: string[] = []
    let desconocidas = 0
    for (const trozo of trocear(parrafo, cuenta)) {
      // «1.» delante de un punto de una lista: sin letras no hay nada que traducir
      if (!/\p{L}/u.test(trozo)) { hechos.push(trozo.trim()); continue }
      const salida: string[] = []
      for (const tramo of tramos(tokenizar(trozo), t => this.piezasDe(t), p => this.fuente.has(p))) {
        if ('literal' in tramo) { salida.push(tramo.literal); desconocidas++ }
        // Por si el modelo escribe «<unk>» por su cuenta: en un acta, mejor nada
        else salida.push(...(await this.traducirPiezas(tramo.piezas)).filter(p => p !== PIEZA_DESCONOCIDA))
      }
      hechos.push(destokenizar(salida.join(' ')))
    }
    return { texto: hechos.filter(Boolean).join(' '), desconocidas }
  }
}
