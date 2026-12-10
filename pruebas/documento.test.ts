/**
 * Escáner de documentos: el motor puro (`utils/documento.ts`).
 *
 * Lo que se vigila: que una hoja clara sobre una mesa oscura se encuentre con
 * sus cuatro esquinas, también girada; que lo que no es una hoja creíble
 * (todo claro, todo oscuro, una mancha pequeña, una L) NO se detecte, porque
 * una detección dudosa no debe aplicarse sola; que enderezar devuelva la hoja
 * llenando el rectángulo, con lo de dentro en su sitio; y que pixelar tape la
 * zona, solo la zona, sin dejar el detalle legible.
 */
import {
  areaDe, detectarDocumento, enderezar, esquinasPorDefecto, ordenarEsquinas, pixelar, zonaDentro,
  type Imagen,
} from '../frontend/src/utils/documento'
import type { Punto } from '../frontend/src/utils/lectorHoja'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

/** ¿Está el punto dentro del cuadrilátero convexo? */
const dentro = (q: Punto[], x: number, y: number) => {
  let signo = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4]
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
    if (c !== 0) { if (signo && Math.sign(c) !== signo) return false; signo = Math.sign(c) }
  }
  return true
}

/** Una foto: mesa oscura y, si se pide, una hoja clara con una franja negra arriba. */
function foto(ancho: number, alto: number, hoja?: Punto[], fondo = 40): Imagen {
  const datos = new Uint8ClampedArray(ancho * alto * 4)
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const v = hoja && dentro(hoja, x, y) ? 235 : fondo
    const i = (y * ancho + x) * 4
    datos[i] = datos[i + 1] = datos[i + 2] = v; datos[i + 3] = 255
  }
  return { ancho, alto, datos }
}
const cerca = (a: Punto[], b: Punto[], tol: number) => a.every((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) <= tol)

console.log('\n1. Encuentra la hoja')
const recta: Punto[] = [{ x: 200, y: 120 }, { x: 1000, y: 120 }, { x: 1000, y: 780 }, { x: 200, y: 780 }]
const d1 = detectarDocumento(foto(1200, 900, recta))
ok(!!d1 && cerca(d1, recta, 12), 'una hoja recta sobre la mesa', JSON.stringify(d1))
const girada: Punto[] = [{ x: 260, y: 150 }, { x: 980, y: 90 }, { x: 1060, y: 700 }, { x: 180, y: 790 }]
const d2 = detectarDocumento(foto(1200, 900, girada))
ok(!!d2 && cerca(d2, girada, 14), 'una hoja en ángulo, con sus cuatro esquinas', JSON.stringify(d2))
const vertical: Punto[] = [{ x: 150, y: 200 }, { x: 760, y: 240 }, { x: 720, y: 1350 }, { x: 120, y: 1300 }]
const d3 = detectarDocumento(foto(900, 1500, vertical))
ok(!!d3 && cerca(d3, vertical, 16), 'y en una foto en vertical', JSON.stringify(d3))

console.log('\n2. Lo dudoso no se detecta')
ok(detectarDocumento(foto(800, 600)) === null, 'una foto sin hoja')
ok(detectarDocumento(foto(800, 600, undefined, 230)) === null, 'una foto toda clara')
ok(detectarDocumento(foto(800, 600, [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 180 }, { x: 100, y: 180 }])) === null, 'una mancha pequeña')
const ele = foto(800, 600, [{ x: 100, y: 80 }, { x: 700, y: 80 }, { x: 700, y: 520 }, { x: 100, y: 520 }])
for (let y = 80; y < 380; y++) for (let x = 330; x < 700; x++) { const i = (y * 800 + x) * 4; ele.datos[i] = ele.datos[i + 1] = ele.datos[i + 2] = 40 }
ok(detectarDocumento(ele) === null, 'una forma en L, que no llena su cuadrilátero')

console.log('\n3. Esquinas')
const desorden = [girada[2], girada[0], girada[3], girada[1]]
ok(cerca(ordenarEsquinas(desorden), girada, 0), 'se ordenan se toquen como se toquen')
const defecto = esquinasPorDefecto(1000, 500)
ok(defecto[0].x === 80 && defecto[0].y === 40 && defecto[2].x === 920 && defecto[2].y === 460, 'sin detección, la foto con un margen')
ok(Math.round(areaDe(recta)) === 800 * 660, 'el área de un cuadrilátero')

console.log('\n4. Enderezar')
const conFranja = foto(1200, 900, girada)
// Una franja negra en el cuarto superior de la hoja, siguiendo su inclinación
const lerp = (a: Punto, b: Punto, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const enHoja = (fx: number, fy: number) => lerp(lerp(girada[0], girada[1], fx), lerp(girada[3], girada[2], fx), fy)
// No llega a los bordes: una raya de lado a lado partiría la hoja en dos manchas
const franja = [enHoja(0.1, 0.1), enHoja(0.9, 0.1), enHoja(0.9, 0.25), enHoja(0.1, 0.25)]
for (let y = 0; y < 900; y++) for (let x = 0; x < 1200; x++) if (dentro(franja, x, y)) { const i = (y * 1200 + x) * 4; conFranja.datos[i] = conFranja.datos[i + 1] = conFranja.datos[i + 2] = 0 }
const derecha = enderezar(conFranja, detectarDocumento(conFranja)!)!
ok(!!derecha && derecha.ancho > derecha.alto && Math.abs(derecha.ancho / derecha.alto - 1.2) < 0.2, 'sale un rectángulo con la proporción de la hoja', `${derecha?.ancho}×${derecha?.alto}`)
const px = (im: Imagen, fx: number, fy: number) => im.datos[(Math.floor(fy * im.alto) * im.ancho + Math.floor(fx * im.ancho)) * 4]
ok([[0.05, 0.5], [0.95, 0.5], [0.5, 0.95], [0.5, 0.04], [0.04, 0.96], [0.96, 0.96]].every(([x, y]) => px(derecha, x, y) > 200), 'la hoja llena el rectángulo hasta los bordes')
ok(px(derecha, 0.2, 0.17) < 40 && px(derecha, 0.8, 0.17) < 40, 'la franja queda horizontal, arriba')
ok(px(derecha, 0.5, 0.32) > 200 && px(derecha, 0.5, 0.05) > 200 && px(derecha, 0.04, 0.17) > 200, 'y lo de alrededor sigue blanco')
ok(enderezar(conFranja, [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 6 }, { x: 5, y: 6 }]) === null, 'cuatro puntos pegados no se enderezan')
const grande = enderezar(foto(3000, 2400, [{ x: 100, y: 100 }, { x: 2900, y: 100 }, { x: 2900, y: 2300 }, { x: 100, y: 2300 }]), [{ x: 100, y: 100 }, { x: 2900, y: 100 }, { x: 2900, y: 2300 }, { x: 100, y: 2300 }])!
ok(Math.max(grande.ancho, grande.alto) === 1800, 'la salida no pasa de 1800 px de lado')

console.log('\n5. Pixelar')
const texto = foto(400, 300, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }])
// «Letras»: rayas verticales finas en una franja
for (let y = 100; y < 140; y++) for (let x = 100; x < 300; x++) if (x % 6 < 3) { const i = (y * 400 + x) * 4; texto.datos[i] = texto.datos[i + 1] = texto.datos[i + 2] = 0 }
const antes = texto.datos.slice()
ok(pixelar(texto, { x: 95, y: 95, ancho: 210, alto: 50 }), 'tapa la zona')
let fuera = 0, distintos = new Set<number>(), cambios = 0
for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) {
  const i = (y * 400 + x) * 4
  const enZona = x >= 95 && x < 305 && y >= 95 && y < 145
  if (!enZona && texto.datos[i] !== antes[i]) fuera++
  if (enZona && y === 120) { distintos.add(texto.datos[i]); if (x > 95 && texto.datos[i] !== texto.datos[i - 4]) cambios++ }
}
ok(fuera === 0, 'y solo la zona')
ok(cambios <= 16, 'las rayas dejan de distinguirse: pocos bloques gruesos', `${cambios} cambios en la línea`)
ok(!pixelar(texto, { x: 500, y: 500, ancho: 50, alto: 50 }), 'una zona fuera de la imagen no hace nada')
const z = zonaDentro({ ancho: 400, alto: 300 }, { x: 350, y: 250, ancho: -100, alto: 200 })
ok(!!z && z.x === 250 && z.y === 250 && z.ancho === 100 && z.alto === 50, 'una zona arrastrada al revés o que se sale se recorta', JSON.stringify(z))

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
