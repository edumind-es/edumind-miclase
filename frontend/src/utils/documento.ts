/**
 * Escanear un documento con la cámara: encontrar la hoja en la foto,
 * enderezarla y tapar lo que no deba verse. Puro: trabaja sobre píxeles
 * (RGBA) y no toca ni la pantalla ni la base; la pantalla es
 * `components/EscanerDocumento.tsx`. Se prueba en `documento.test.ts`.
 *
 * La detección es sencilla a propósito, sin modelos ni librerías: una hoja
 * clara sobre una mesa más oscura. Separa claro de oscuro con Otsu, se queda
 * con la mancha clara más grande y toma sus cuatro esquinas. Si no encuentra
 * una hoja creíble devuelve null y la pantalla deja las esquinas para
 * ponerlas a mano: una detección dudosa nunca se aplica sola.
 *
 * Enderezar y tapar vienen del Depurador LOPD de EDUmind
 * (`perspectiva.js`, `canvas.js`), pasados a TypeScript sin lienzo.
 */
import { aGris, aplicar, homografia, umbralOtsu, type Gris, type Punto } from './lectorHoja'

export type Imagen = { ancho: number; alto: number; datos: Uint8ClampedArray }
/** Zona en píxeles de la imagen. */
export type Zona = { x: number; y: number; ancho: number; alto: number }

/** Lado al que se reduce la foto para buscar la hoja: de sobra para cuatro esquinas. */
const LADO_DETECCION = 320
/** La hoja tiene que ocupar al menos esta parte de la foto. */
const AREA_MINIMA = 0.12
/** Y la mancha, llenar al menos esta parte del cuadrilátero de sus esquinas. */
const RELLENO_MINIMO = 0.9
/** Lado máximo de la hoja enderezada: una evidencia no necesita más. */
export const LADO_SALIDA = 1800

function reducir(g: Gris, ladoMaximo: number): { gris: Gris; factor: number } {
  const factor = Math.max(1, Math.ceil(Math.max(g.ancho, g.alto) / ladoMaximo))
  if (factor === 1) return { gris: g, factor }
  const ancho = Math.floor(g.ancho / factor), alto = Math.floor(g.alto / factor)
  const datos = new Uint8Array(ancho * alto)
  const n = factor * factor
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    let s = 0
    for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) s += g.datos[(y * factor + dy) * g.ancho + x * factor + dx]
    datos[y * ancho + x] = s / n
  }
  return { gris: { ancho, alto, datos }, factor }
}

/** Área de un polígono (fórmula del cordón). */
export function areaDe(p: Punto[]): number {
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length]
    s += a.x * b.y - b.x * a.y
  }
  return Math.abs(s) / 2
}

/**
 * Ordena cuatro puntos como arriba-izquierda, arriba-derecha, abajo-derecha
 * y abajo-izquierda, se toquen en el orden que se toquen.
 */
export function ordenarEsquinas(puntos: Punto[]): Punto[] {
  const cx = puntos.reduce((s, p) => s + p.x, 0) / puntos.length
  const cy = puntos.reduce((s, p) => s + p.y, 0) / puntos.length
  const orden = [...puntos].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let inicio = 0
  orden.forEach((p, i) => { if (p.x + p.y < orden[inicio].x + orden[inicio].y) inicio = i })
  return [...orden.slice(inicio), ...orden.slice(0, inicio)]
}

/** Las esquinas de partida cuando no se detecta nada: la foto con un margen. */
export function esquinasPorDefecto(ancho: number, alto: number, margen = 0.08): Punto[] {
  const mx = ancho * margen, my = alto * margen
  return [{ x: mx, y: my }, { x: ancho - mx, y: my }, { x: ancho - mx, y: alto - my }, { x: mx, y: alto - my }]
}

/**
 * Busca la hoja en la foto. Devuelve sus cuatro esquinas ordenadas, en
 * píxeles de la imagen, o null si no hay una hoja creíble.
 */
export function detectarDocumento(img: Imagen): Punto[] | null {
  const { gris: g, factor } = reducir(aGris(img.datos, img.ancho, img.alto), LADO_DETECCION)
  const { ancho, alto, datos } = g
  const umbral = umbralOtsu(g)
  // Cada píxel claro, con el número de su mancha (0 = sin visitar)
  const visto = new Int32Array(ancho * alto)
  let etiqueta = 0
  let mejor: { n: number; etiqueta: number; esquinas: Punto[] } | null = null
  const pila = new Int32Array(ancho * alto)

  for (let inicio = 0; inicio < datos.length; inicio++) {
    if (visto[inicio] || datos[inicio] <= umbral) continue
    // Mancha clara: se recorre y se guardan sus extremos en las dos diagonales.
    let n = 0, tope = 0
    let minS = Infinity, maxS = -Infinity, minD = Infinity, maxD = -Infinity
    let tl = 0, br = 0, tr = 0, bl = 0
    etiqueta++
    pila[tope++] = inicio
    visto[inicio] = etiqueta
    while (tope > 0) {
      const i = pila[--tope]
      const x = i % ancho, y = (i - x) / ancho
      n++
      const s = x + y, d = x - y
      if (s < minS) { minS = s; tl = i }
      if (s > maxS) { maxS = s; br = i }
      if (d > maxD) { maxD = d; tr = i }
      if (d < minD) { minD = d; bl = i }
      if (x > 0 && !visto[i - 1] && datos[i - 1] > umbral) { visto[i - 1] = etiqueta; pila[tope++] = i - 1 }
      if (x < ancho - 1 && !visto[i + 1] && datos[i + 1] > umbral) { visto[i + 1] = etiqueta; pila[tope++] = i + 1 }
      if (y > 0 && !visto[i - ancho] && datos[i - ancho] > umbral) { visto[i - ancho] = etiqueta; pila[tope++] = i - ancho }
      if (y < alto - 1 && !visto[i + ancho] && datos[i + ancho] > umbral) { visto[i + ancho] = etiqueta; pila[tope++] = i + ancho }
    }
    if (!mejor || n > mejor.n) {
      const punto = (i: number): Punto => ({ x: i % ancho, y: Math.floor(i / ancho) })
      mejor = { n, etiqueta, esquinas: [punto(tl), punto(tr), punto(br), punto(bl)] }
    }
  }

  if (!mejor || mejor.n < ancho * alto * AREA_MINIMA) return null
  const area = areaDe(mejor.esquinas)
  // Lo que ocupa la mancha contando lo oscuro de dentro (texto, dibujos): fila
  // a fila, de su primer píxel al último. Una hoja escrita sigue llenando su
  // cuadrilátero; una forma que no es una hoja, o varias cosas claras, no.
  let ocupado = 0
  for (let y = 0; y < alto; y++) {
    let primero = -1, ultimo = -1
    for (let x = 0; x < ancho; x++) {
      if (visto[y * ancho + x] === mejor.etiqueta) { if (primero < 0) primero = x; ultimo = x }
    }
    if (primero >= 0) ocupado += ultimo - primero + 1
  }
  if (area <= 0 || ocupado / area < RELLENO_MINIMO || ocupado / area > 1.15) return null
  // Toda la foto clara: no hay borde que encontrar.
  if (mejor.n > ancho * alto * 0.97) return null
  return ordenarEsquinas(mejor.esquinas.map(p => ({ x: (p.x + 0.5) * factor, y: (p.y + 0.5) * factor })))
}

/**
 * Endereza la hoja: proyecta el cuadrilátero de las cuatro esquinas sobre un
 * rectángulo. Devuelve una imagen nueva, o null si las esquinas no forman un
 * cuadrilátero válido.
 */
export function enderezar(img: Imagen, esquinas: Punto[], ladoMaximo = LADO_SALIDA): Imagen | null {
  if (esquinas.length !== 4) return null
  const [tl, tr, br, bl] = ordenarEsquinas(esquinas)
  const dist = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y)
  let ancho = Math.max(dist(tl, tr), dist(bl, br))
  let alto = Math.max(dist(tl, bl), dist(tr, br))
  if (ancho < 8 || alto < 8) return null
  const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto))
  ancho = Math.max(1, Math.round(ancho * escala))
  alto = Math.max(1, Math.round(alto * escala))

  // Del rectángulo de salida a la foto: para cada píxel, de dónde se lee.
  const H = homografia(
    [{ x: 0, y: 0 }, { x: ancho, y: 0 }, { x: ancho, y: alto }, { x: 0, y: alto }],
    [tl, tr, br, bl],
  )
  if (!H) return null

  const s = img.datos, sw = img.ancho, sh = img.alto
  const d = new Uint8ClampedArray(ancho * alto * 4)
  let o = 0
  for (let v = 0; v < alto; v++) {
    for (let u = 0; u < ancho; u++) {
      const p = aplicar(H, { x: u + 0.5, y: v + 0.5 })
      const x = Math.min(sw - 1.001, Math.max(0, p.x - 0.5))
      const y = Math.min(sh - 1.001, Math.max(0, p.y - 0.5))
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4
      for (let c = 0; c < 4; c++) {
        const arriba = s[i00 + c] + (s[i10 + c] - s[i00 + c]) * fx
        const abajo = s[i01 + c] + (s[i11 + c] - s[i01 + c]) * fx
        d[o + c] = arriba + (abajo - arriba) * fy
      }
      o += 4
    }
  }
  return { ancho, alto, datos: d }
}

/** La zona recortada a la imagen y con medidas enteras; null si queda en nada. */
export function zonaDentro(img: { ancho: number; alto: number }, z: Zona): Zona | null {
  const x0 = Math.max(0, Math.floor(Math.min(z.x, z.x + z.ancho)))
  const y0 = Math.max(0, Math.floor(Math.min(z.y, z.y + z.alto)))
  const x1 = Math.min(img.ancho, Math.ceil(Math.max(z.x, z.x + z.ancho)))
  const y1 = Math.min(img.alto, Math.ceil(Math.max(z.y, z.y + z.alto)))
  return x1 - x0 >= 2 && y1 - y0 >= 2 ? { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 } : null
}

/**
 * Tapa una zona pixelándola EN la imagen (no devuelve otra). Los bloques son
 * gruesos a propósito —tres por el lado corto como mucho—: un pixelado fino
 * de un nombre o de una cara se puede leer.
 */
export function pixelar(img: Imagen, zona: Zona): boolean {
  const z = zonaDentro(img, zona)
  if (!z) return false
  const bloque = Math.max(12, Math.ceil(Math.min(z.ancho, z.alto) / 3))
  const d = img.datos
  for (let by = z.y; by < z.y + z.alto; by += bloque) {
    for (let bx = z.x; bx < z.x + z.ancho; bx += bloque) {
      const x1 = Math.min(bx + bloque, z.x + z.ancho), y1 = Math.min(by + bloque, z.y + z.alto)
      let r = 0, g = 0, b = 0, n = 0
      for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) {
        const i = (y * img.ancho + x) * 4
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++
      }
      r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n)
      for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) {
        const i = (y * img.ancho + x) * 4
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255
      }
    }
  }
  return true
}
