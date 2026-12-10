/**
 * Medios grupos equilibrados: el motor puro (`db/mediosGrupos.ts`), adaptado
 * del Generador de Mitjos Grups de David Cordones (AGPL v3).
 *
 * Lo que se vigila: que las dos mitades sean parejas en tamaño, sexo,
 * autonomía y etiquetas; que los pares «separados» y «juntos» se cumplan y,
 * cuando no se puede (ciclo impar), se diga; que lo fijado se respete; que
 * con la misma semilla salga el mismo reparto; que con un reparto anterior
 * se renueven los compañeros; y que el fichero conserve la cita de autoría.
 */
import { readFileSync } from 'node:fs'
import {
  ciclosImposibles, crearAzar, evaluarReparto, repartirEnDos,
  type AlumnoReparto, type Autonomia,
} from '../frontend/src/db/mediosGrupos'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const niveles: Autonomia[] = ['referente', 'autonomo', 'puntual', 'apoyo']
// 24 alumnos: 12 y 12 de sexo, seis de cada nivel de autonomía.
const clase: AlumnoReparto[] = Array.from({ length: 24 }, (_, i) => ({
  id: i + 1, sexo: i % 2 ? 'M' : 'F', autonomia: niveles[Math.floor(i / 2) % 4],
}))

console.log('\n1. Equilibrio básico')
const r = repartirEnDos(clase, { semilla: 7 })!
ok(r.a.length === 12 && r.b.length === 12, 'dos mitades de 12')
ok(new Set([...r.a, ...r.b]).size === 24, 'todos colocados, nadie repetido')
ok(r.evaluacion.a.sexo.F === 6 && r.evaluacion.b.sexo.F === 6, 'sexo repartido por igual',
  JSON.stringify(r.evaluacion.a.sexo))
ok(niveles.every(k => r.evaluacion.a.autonomia[k] === 3), 'tres de cada nivel de autonomía en cada mitad',
  JSON.stringify(r.evaluacion.a.autonomia))
ok(repartirEnDos(clase.slice(0, 1)) === null, 'con un alumno no hay reparto')
const impar = repartirEnDos(clase.slice(0, 23), { semilla: 3 })!
ok(Math.abs(impar.a.length - impar.b.length) === 1, 'con 23, uno de diferencia')

console.log('\n2. Misma semilla, mismo reparto')
const r2 = repartirEnDos(clase, { semilla: 7 })!
ok(r.a.join() === r2.a.join(), 'se repite con la misma semilla')
const az = crearAzar(5), az2 = crearAzar(5)
ok(az() === az2() && az() === az2(), 'el azar con semilla es determinista')

console.log('\n3. Pares separados y juntos')
const pares = repartirEnDos(clase, { semilla: 11, separados: [[1, 2], [3, 4], [5, 7]], juntos: [[9, 10], [11, 20]] })!
const enA = new Set(pares.a)
const misma = (x: number, y: number) => enA.has(x) === enA.has(y)
ok(!misma(1, 2) && !misma(3, 4) && !misma(5, 7), 'los separados no coinciden')
ok(misma(9, 10) && misma(11, 20), 'los juntos van juntos')
ok(pares.evaluacion.conflictos.length === 0 && pares.evaluacion.juntosRotos.length === 0, 'la evaluación no cuenta incumplidos')
ok(pares.a.length === 12, 'y las mitades siguen parejas')

console.log('\n4. Lo imposible se dice')
ok(ciclosImposibles([1, 2, 3, 4], [[1, 2], [2, 3]]).length === 0, 'una cadena no es un ciclo')
const ciclo = ciclosImposibles([1, 2, 3, 4], [[1, 2], [2, 3], [3, 1]])
ok(ciclo.length === 1 && ciclo[0].slice().sort().join() === '1,2,3', 'tres que no pueden coincidir dos a dos', JSON.stringify(ciclo))
const tri = repartirEnDos(clase, { semilla: 2, separados: [[1, 2], [2, 3], [3, 1]] })!
ok(tri.evaluacion.ciclosImposibles.length === 1 && tri.evaluacion.conflictos.length === 1, 'el reparto lo avisa y deja un solo conflicto')

console.log('\n5. Fijados')
const fijados = clase.map(s => s.id <= 3 ? { ...s, fijo: 1 as const } : s.id === 4 ? { ...s, fijo: 0 as const } : s)
const f = repartirEnDos(fijados, { semilla: 9 })!
ok([1, 2, 3].every(id => f.b.includes(id)) && f.a.includes(4), 'cada fijado está en su mitad')
ok(f.a.length === 12, 'sin romper el tamaño')

console.log('\n6. Etiquetas')
const conEtiquetas = clase.map(s => s.id <= 4 ? { ...s, etiqueta: 'recién llegado' } : s.id <= 6 ? { ...s, etiqueta: 'con auxiliar' } : s)
const e1 = repartirEnDos(conEtiquetas, { semilla: 4 })!
ok(e1.evaluacion.a.etiquetas['recién llegado'] === 2 && e1.evaluacion.a.etiquetas['con auxiliar'] === 1, 'se reparten por igual',
  JSON.stringify(e1.evaluacion.a.etiquetas))
const e2 = repartirEnDos(conEtiquetas, { semilla: 4, juntarEtiqueta: 'con auxiliar' })!
const aux = e2.evaluacion.a.etiquetas['con auxiliar']
ok(aux === 0 || aux === 2, 'o van juntos si se pide', String(aux))

console.log('\n7. Renovación respecto al reparto anterior')
const anterior = { a: clase.slice(0, 12).map(s => s.id), b: clase.slice(12).map(s => s.id) }
const nuevo = repartirEnDos(clase, { semilla: 13, historial: [anterior], pesos: { sexo: 350, autonomia: 400, historial: 240 } })!
const repiten = nuevo.a.filter(id => anterior.a.includes(id)).length
ok(repiten === 6, 'cada mitad nueva toma la mitad de cada mitad anterior', String(repiten))
ok(nuevo.evaluacion.hayAnterior && (nuevo.evaluacion.renovacion ?? 0) >= 50, 'renovación del 50 % o más', String(nuevo.evaluacion.renovacion))
ok(r.evaluacion.renovacion === null && !r.evaluacion.hayAnterior, 'sin anterior no hay cifra')

console.log('\n8. Evaluar un reparto retocado a mano')
const mano = evaluarReparto(clase, clase.filter(s => s.sexo === 'F').map(s => s.id), { separados: [[1, 3]] })
ok(mano.a.sexo.F === 12 && mano.b.sexo.M === 12, 'cuenta lo que hay')
ok(mano.conflictos.length === 1, 'y señala el par que quedó junto')
ok(mano.coste > r.evaluacion.coste, 'con peor coste que el equilibrado')

console.log('\n9. La autoría no se quita')
const fuente = readFileSync('frontend/src/db/mediosGrupos.ts', 'utf8')
ok(fuente.includes('David Cordones') && fuente.includes('github.com/elcordones/generador-mitjos-grups'), 'el fichero cita a David Cordones y su repositorio')
ok(fuente.includes('AGPL v3'), 'y su licencia')

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
