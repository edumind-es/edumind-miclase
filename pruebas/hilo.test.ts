/**
 * Puente con EDUmind Hilo: el lector puro de su copia (`hilo/copiaHilo.ts`).
 *
 * Lo que se vigila: que se reconozca la copia, en claro y cifrada; que el
 * alumnado case por código y, si no, por nombre, sin casar nunca a dos con
 * el mismo ni adivinar; que de una toma salgan solo las preferencias (la
 * percepción y lo borrado no cuentan); que se propongan como «junto a» solo
 * los que se eligen entre sí y como «no con» cualquier rechazo; y que los
 * equipos por afinidad sean parejos, no junten rechazos y dejen a cada uno
 * con alguien que eligió cuando se puede.
 */
// @ts-ignore: fixture en JavaScript
import { copiaHiloInventada, cifrarComoHilo, NOMBRES } from './lib/copiaHiloInventada.mjs'
import {
  casarAlumnado, descifrarCopiaHilo, eleccionesDeToma, equiposPorAfinidad, esCopiaHilo, esCopiaHiloCifrada,
  grupoQueMasCasa, gruposDeHilo, paresPropuestos, type AlumnoDeClase, type CopiaHilo,
} from '../frontend/src/hilo/copiaHilo'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

// La clase en MiClase: ids 101…108, apellidos aparte, y códigos propios
const clase: AlumnoDeClase[] = (NOMBRES as string[]).map((n, i) => {
  const [nombre, apellidos] = n.split(' ')
  return { id: 101 + i, nombre, apellidos, codigo_cifrado: `MC${i}AB` }
})
const copia = copiaHiloInventada(clase.map(a => a.codigo_cifrado)) as CopiaHilo

console.log('\n1. Reconocer la copia')
ok(esCopiaHilo(copia) && !esCopiaHiloCifrada(copia), 'una copia en claro')
ok(!esCopiaHilo({ version: 5, grupos: [], alumnos: [], grupo_alumnos: [] }), 'una copia de MiClase no es de Hilo')
const cifrada = await cifrarComoHilo(copia, 'secreto1')
ok(esCopiaHiloCifrada(cifrada) && !esCopiaHilo(cifrada), 'una copia cifrada')
const abierta = await descifrarCopiaHilo(cifrada, 'secreto1')
ok(esCopiaHilo(abierta) && (abierta as CopiaHilo).respuestas.length === copia.respuestas.length, 'se abre con su contraseña')
let rechazada = false
try { await descifrarCopiaHilo(cifrada, 'otra-cosa') } catch { rechazada = true }
ok(rechazada, 'y con otra contraseña no')

console.log('\n2. Grupos y tomas')
const grupos = gruposDeHilo(copia)
ok(grupos.length === 2 && grupos[0].alumnos.length === 8, 'dos grupos; el primero con ocho alumnos')
ok(grupos[0].tomas.map(t => t.id).join() === 't1,t0' && grupos[0].tomas[0].respuestas === 13, 'las tomas, la más reciente primero, con sus elecciones vivas',
  JSON.stringify(grupos[0].tomas.map(t => [t.id, t.respuestas])))
ok(grupoQueMasCasa(grupos, clase)?.id === 'g1', 'el grupo de esta clase se encuentra solo')
ok(grupoQueMasCasa(grupos, [{ id: 1, nombre: 'Nadie', apellidos: 'Conocido' }]) === null, 'y si nadie casa, ninguno')

console.log('\n3. Casar al alumnado')
const porCodigo = casarAlumnado(grupos[0].alumnos, clase)
ok(porCodigo.porHilo.size === 8 && porCodigo.porHilo.get('al0') === 101 && porCodigo.sinCasar.length === 0, 'por el código de MiClase')
const sinCodigos = gruposDeHilo(copiaHiloInventada() as CopiaHilo)[0].alumnos
const porNombre = casarAlumnado(sinCodigos, clase.map(a => ({ ...a, nombre: a.nombre.toUpperCase() })))
ok(porNombre.porHilo.size === 8 && porNombre.porHilo.get('al3') === 104, 'sin código, por el nombre completo, sin mirar mayúsculas ni tildes')
const conDoble = [...clase.slice(0, 7), { id: 108, nombre: 'Roi', apellidos: 'Pazos' }, { id: 109, nombre: 'Roi', apellidos: 'Pazos' }]
const dudoso = casarAlumnado(sinCodigos, conDoble)
ok(dudoso.porHilo.size === 7 && dudoso.sinCasar.join() === 'Roi Pazos', 'un nombre que vale para dos no casa con ninguno, y se dice')
const falta = casarAlumnado(sinCodigos, clase.slice(0, 6))
ok(falta.porHilo.size === 6 && falta.sinCasar.length === 2, 'quien no está en la clase queda fuera')

console.log('\n4. Elecciones y pares')
const e = eleccionesDeToma(copia, 't1', porCodigo)
ok(e.positivas.length === 8 && e.negativas.length === 3, 'ocho preferencias y tres rechazos: ni la percepción ni lo borrado', `${e.positivas.length} / ${e.negativas.length}`)
ok(e.positivas.find(x => x.de === 101 && x.a === 102)?.veces === 2, 'una elección repetida en dos preguntas cuenta dos veces')
const pares = paresPropuestos(e)
ok(pares.juntos.map(p => p.par.join('-')).join() === '101-102,103-104,105-106', '«junto a»: solo los que se eligen entre sí', JSON.stringify(pares.juntos.map(p => p.par)))
ok(pares.juntos[0].fuerza === 3, 'el más sostenido primero')
ok(pares.separados.map(p => p.par.join('-')).join() === '104-107,102-103' && pares.separados[0].mutuo && !pares.separados[1].mutuo,
  '«no con»: cualquier rechazo, el mutuo primero', JSON.stringify(pares.separados))
ok(eleccionesDeToma(copia, 't1', falta).positivas.every(x => x.de <= 106 && x.a <= 106), 'quien no casó no aparece en ninguna elección')

console.log('\n5. Equipos por afinidad')
const ids = clase.map(a => a.id)
const cuatro = equiposPorAfinidad(ids, e, 4, 7)
ok(cuatro.equipos.length === 4 && cuatro.equipos.every(q => q.length === 2), 'cuatro equipos de dos')
ok(new Set(cuatro.equipos.flat()).size === 8, 'todos colocados, nadie repetido')
ok(cuatro.rechazosJuntos.length === 0, 'ningún rechazo en el mismo equipo')
const juntos = (x: number, y: number, eq: number[][]) => eq.some(q => q.includes(x) && q.includes(y))
ok(juntos(101, 102, cuatro.equipos) && juntos(103, 104, cuatro.equipos) && juntos(105, 106, cuatro.equipos), 'los que se eligen entre sí van juntos')
const dos = equiposPorAfinidad(ids, e, 2, 7)
// Con estos datos no cabe todo: tres parejas, dos que eligen a alguien de dos de ellas y dos rechazos
// obligan a dejar a uno sin su elegido si los equipos son de cuatro. Uno, no más, y se dice quién.
ok(dos.equipos.every(q => q.length === 4) && dos.rechazosJuntos.length === 0 && dos.sinElegidos.length === 1,
  'en dos equipos de cuatro, sin rechazos juntos y con uno solo sin su elegido, que se dice', JSON.stringify(dos))
const tres = equiposPorAfinidad(ids, e, 3, 7)
ok(tres.equipos.map(q => q.length).sort().join() === '2,3,3', 'en tres equipos, uno de diferencia como mucho')
ok(JSON.stringify(equiposPorAfinidad(ids, e, 3, 7)) === JSON.stringify(tres), 'con la misma semilla, el mismo reparto')
const sinDatos = equiposPorAfinidad(ids, { positivas: [], negativas: [] }, 3, 1)
ok(sinDatos.equipos.flat().length === 8 && sinDatos.sinElegidos.length === 0, 'sin elecciones también reparte')

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
