/**
 * Idiomas de la app: castellano y galego.
 *
 * Lo que se vigila: que el galego tenga todas las claves del castellano (el
 * tipo ya lo exige, pero aquí se ve con nombre), que ninguna traducción esté
 * vacía ni pierda o invente una variable `{…}`, que las variables se
 * sustituyan, y que la propuesta de la primera vez siga los idiomas del
 * navegador.
 */
import { TEXTOS, IDIOMAS, traducir, variablesDe, idiomaPropuesto, esIdioma, NOMBRE_IDIOMA, escribirNumero, SEPARADOR_DECIMAL } from '../frontend/src/i18n/textos'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

console.log('\n── Diccionarios ──')
const claves = Object.keys(TEXTOS.es)
for (const idioma of IDIOMAS) {
  const faltan = claves.filter(c => !(c in TEXTOS[idioma]))
  ok(faltan.length === 0, `${NOMBRE_IDIOMA[idioma]} tiene las ${claves.length} claves`, faltan.join(', '))
  const sobran = Object.keys(TEXTOS[idioma]).filter(c => !(c in TEXTOS.es))
  ok(sobran.length === 0, `${NOMBRE_IDIOMA[idioma]} no trae claves que no existen`, sobran.join(', '))
  const vacias = claves.filter(c => !(TEXTOS[idioma] as Record<string, string>)[c]?.trim())
  ok(vacias.length === 0, `${NOMBRE_IDIOMA[idioma]} sin textos vacíos`, vacias.join(', '))
  const malas = claves.filter(c =>
    variablesDe((TEXTOS[idioma] as Record<string, string>)[c] ?? '').join() !== variablesDe((TEXTOS.es as Record<string, string>)[c]).join())
  ok(malas.length === 0, `${NOMBRE_IDIOMA[idioma]} con las mismas variables que el castellano`, malas.join(', '))
}
const sinTraducir = claves.filter(c =>
  (TEXTOS.gl as Record<string, string>)[c] === (TEXTOS.es as Record<string, string>)[c] && /[a-záéíóú]{4,}/i.test((TEXTOS.es as Record<string, string>)[c]))
console.log(`  · ${sinTraducir.length} textos iguales en los dos idiomas (normal en «Aula», «Informes»…)`)

console.log('\n── Traducir ──')
ok(traducir('gl', 'menu.calificador') === 'Cualificador', 'galego: Calificador → Cualificador')
ok(traducir('es', 'inicio.alumnos', { n: 24 }) === '24 alumnos', 'sustituye {n}')
ok(traducir('gl', 'marcha.falta', { clase: '6ºA', paso: 2, total: 6 }) === 'Falta configurar 6ºA — paso 2 de 6', 'sustituye varias variables')
ok(traducir('es', 'inicio.alumnos', { n: 1 }) === '1 alumno' && traducir('es', 'inicio.areas', { n: 1 }) === '1 área' && traducir('es', 'inicio.areas', { n: 0 }) === '0 áreas', 'cada cifra concuerda con su palabra')
ok(traducir('gl', 'inicio.criteriosSinInstrumento', { n: 1 }) === '1 criterio sen instrumento' && traducir('gl', 'marcha.p6.detalle', { n: 2 }) === '2 cualificacións rexistradas', 'también en galego')
ok(traducir('es', 'traducir.hechoConDesconocidas', { n: 1, palabras: 1 }).startsWith('Traducido 1 texto a galego. Hay 1 símbolo que el traductor no conoce y se ha dejado como estaba: revísalo.'), 'traductor: «Traducido 1 texto», «1 símbolo… revísalo»')
ok(traducir('gl', 'traducir.hechoConDesconocidas', { n: 2, palabras: 1 }).startsWith('Traducidos 2 textos a galego. Hai 1 símbolo que o tradutor non coñece e deixouse como estaba: revísao.'), 'y en galego, cada cifra por su cuenta')
const conPlural = /\{(\w+)\|([^|{}]*)\|([^|{}]*)\}/g
const rotos = (['es', 'gl'] as const).flatMap(i => claves.filter(c => {
  const texto = (TEXTOS[i] as Record<string, string>)[c]
  return /[{}|]/.test(texto.replace(conPlural, '').replace(/\{\w+\}/g, '')) && texto.includes('{')
}))
ok(rotos.length === 0, 'ningún plural mal escrito', rotos.join(', '))
ok(traducir('es', 'menu.ver' as any) === 'menu.ver' && traducir('es', 'hub.sinUnidades').includes('{t}'), 'sin variables deja la plantilla')
ok(traducir('gl', 'marcha.p4.detalle', { unidades: 3 }).includes('{criterios}'), 'una variable que no llega se queda visible, no desaparece')

console.log('\n── Idioma propuesto ──')
ok(idiomaPropuesto(['gl-ES', 'es-ES']) === 'gl', 'gl-ES primero → galego')
ok(idiomaPropuesto(['es-ES', 'gl']) === 'es', 'es-ES primero → castellano')
ok(idiomaPropuesto(['en-GB', 'gl']) === 'gl', 'inglés y luego galego → galego')
ok(idiomaPropuesto(['fr-FR']) === 'es', 'sin ninguno de los dos → castellano')
ok(idiomaPropuesto([]) === 'es', 'sin idiomas → castellano')
ok(esIdioma('gl') && esIdioma('es') && !esIdioma('pt') && !esIdioma(null), 'esIdioma reconoce solo es y gl')

console.log('\n── Cifras con decimales ──')
for (const idioma of IDIOMAS) {
  ok(SEPARADOR_DECIMAL[idioma] === ',', `${NOMBRE_IDIOMA[idioma]}: los decimales van con coma`)
  ok(escribirNumero(idioma, 8.43) === '8,43' && escribirNumero(idioma, 7.5) === '7,5' && escribirNumero(idioma, 8) === '8', `${NOMBRE_IDIOMA[idioma]}: la cifra tal cual, con coma y sin ceros de relleno`)
}
ok(escribirNumero('es', 8.43, 1) === '8,4' && escribirNumero('es', 6.96, 1) === '7' && escribirNumero('es', 6.25, 1) === '6,3', 'con decimales, redondea y no rellena: 8,4 · 7 · 6,3')
ok(escribirNumero('es', 6.96, 1, true) === '7,0' && escribirNumero('es', 8.4, 2, true) === '8,40', 'con «fijos», siempre los mismos decimales: 7,0 · 8,40')
ok(escribirNumero('es', null) === '—' && escribirNumero('gl', undefined, 1) === '—' && escribirNumero('es', NaN) === '—', 'sin cifra, una raya')
ok(!escribirNumero('es', 10).includes(',') && escribirNumero('es', 0) === '0', 'los enteros no llevan coma: 10 · 0')

console.log(fallos ? `\n✗ ${fallos} fallos` : '\n✓ Idiomas: todo bien')
process.exit(fallos ? 1 : 0)
