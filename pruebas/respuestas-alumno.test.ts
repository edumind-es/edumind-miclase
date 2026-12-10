/**
 * Las respuestas de un alumno a través de todos sus exámenes de un área.
 *
 * Lo que se vigila: cada pregunta con su acierto de la clase y de los de
 * media parecida; a qué criterios va (el suyo o, si no nombra ninguno que el
 * examen evalúe, todos); el resumen por criterio y por aspecto cruzando
 * exámenes, ponderado por los puntos de cada pregunta; y que cada
 * destinatario recibe solo las comparativas que le tocan.
 */
import {
  respuestasDeAlumno, paraDestinatario, resumenPorCriterio, resumenPorAspecto, falladasDe, DESTINATARIOS,
} from '../frontend/src/db/respuestasAlumno'
import type { ExamenDeArea } from '../frontend/src/db/analisisAlumno'
import { normalizarPrueba, ACIERTO, FALLO, NO_CUENTA } from '../frontend/src/db/prueba'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

// Un test de la UD1 y un examen de puntos de la UD2. Ocho alumnos; Ana es la 1.
const test = normalizarPrueba({
  titulo: 'A nosa saúde', tipo: 'test', reparto: 'criterios',
  preguntas: [
    { id: 'p1', enunciado: 'Los huesos', max: 1, criterio_id: 'CE1.1', aspecto: 'Cuerpo', opciones: ['a', 'b'], correcta: 0 },
    { id: 'p2', enunciado: 'Los músculos', max: 1, criterio_id: 'CE1.1', aspecto: 'Cuerpo', opciones: ['a', 'b'], correcta: 0 },
    { id: 'p3', enunciado: 'La dieta', max: 1, criterio_id: 'CE1.2', aspecto: 'Salud', opciones: ['a', 'b'], correcta: 0 },
    { id: 'p4', enunciado: 'El descanso', max: 1, opciones: ['a', 'b'], correcta: 0 },
  ],
})
const puntos = normalizarPrueba({
  titulo: 'Problemas', tipo: 'puntos', reparto: 'criterios',
  preguntas: [
    { id: 'p1', enunciado: 'El problema largo', max: 2, criterio_id: 'CE1.1' },
    { id: 'p2', enunciado: 'El cálculo', max: 1, criterio_id: 'CE1.3' },
    { id: 'p3', enunciado: 'De otro curso', max: 1, criterio_id: 'CE9.9' },
  ],
})
const A = ACIERTO, F = FALLO
const fila = (alumno_id: number, ...v: number[]) =>
  ({ alumno_id, nombre: `Alumno ${alumno_id}`, respuestas: Object.fromEntries(v.map((x, i) => [`p${i + 1}`, x])) })
const exTest: ExamenDeArea = {
  instrumento_id: 10, instrumento: 'Proba escrita', unidad_id: 1, unidad: 'UD1', def: test, destinos: ['CE1.1', 'CE1.2'],
  respuestas: [fila(1, F, A, F, A), fila(2, A, A, A, A), fila(3, A, A, A, A), fila(4, A, A, F, A), fila(5, A, A, F, A), fila(6, F, A, F, A), fila(7, A, A, F, A), fila(8, A, A, F, A)],
}
const exPuntos: ExamenDeArea = {
  instrumento_id: 10, instrumento: 'Proba escrita', unidad_id: 2, unidad: 'UD2', def: puntos, destinos: ['CE1.1', 'CE1.3'],
  respuestas: [fila(1, 0.5, 1, 1), ...[2, 3, 4, 5, 6, 7, 8].map(id => fila(id, 2, 1, 0))],
}
// Notas del área: 2, 3, 4, 7 y 8 están a un punto o menos de Ana; 5 y 6, lejos.
const notasArea = new Map<number, number | null>([[1, 5], [2, 5.5], [3, 6], [4, 4.5], [5, 9], [6, 9.5], [7, 5.2], [8, 4.8]])

console.log('\n1. Cada pregunta, con la clase y con los de media parecida')
const todas = respuestasDeAlumno([exTest, exPuntos], 1, notasArea)
const de = (examen: number, numero: number) => todas.find(r => r.examen === examen && r.numero === numero)!
ok(todas.length === 7, 'siete preguntas en dos exámenes', String(todas.length))
{
  const r = de(0, 1)
  ok(r.titulo === 'A nosa saúde' && r.unidad === 'UD1' && r.enunciado === 'Los huesos' && r.fallada && r.pctAlumno === 0,
    'la 1 del test: qué se preguntaba, de qué examen y unidad, y que la falló')
  ok(r.clase?.pct === 75 && r.clase.n === 8, 'la clase la acierta en un 75 % (seis de ocho)', JSON.stringify(r.clase))
  ok(r.parecidos?.pct === 83 && r.parecidos.n === 6, 'los de media parecida, en un 83 % (cinco de seis, con ella)', JSON.stringify(r.parecidos))
  ok(r.falloDestacado && !de(0, 3).falloDestacado, 'fallo destacado si la mayoría acierta; la 3, que falla casi toda la clase, no')
}
ok(de(1, 1).pctAlumno === 25 && de(1, 1).clase?.pct === 91 && de(1, 1).parecidos?.pct === 88, 'en un examen de puntos: su 0,5 de 2 frente al 91 % de la clase', JSON.stringify(de(1, 1)))
ok(respuestasDeAlumno([exTest], 1).every(r => r.parecidos === null), 'sin las notas del área no hay grupo de media parecida')
ok(respuestasDeAlumno([exTest, exPuntos], 99, notasArea).length === 0, 'un alumno sin exámenes corregidos no tiene respuestas')

console.log('\n2. A qué criterios va cada pregunta')
ok(de(0, 1).criterioPropio && de(0, 1).criterios.join() === 'CE1.1', 'la que nombra un criterio va a ese')
ok(!de(0, 4).criterioPropio && de(0, 4).criterios.join() === 'CE1.1,CE1.2', 'la que no nombra ninguno va a todos los del examen')
ok(!de(1, 3).criterioPropio && de(1, 3).criterios.join() === 'CE1.1,CE1.3', 'y la que nombra uno que el examen no evalúa, también', de(1, 3).criterios.join())

console.log('\n3. Por criterio, cruzando los dos exámenes')
const porCriterio = resumenPorCriterio(todas)
const c11 = porCriterio.find(c => c.clave === 'CE1.1')!
ok(porCriterio.map(c => c.clave).join() === 'CE1.1,CE1.2,CE1.3,', 'un resumen por criterio y, al final, las preguntas sin criterio propio', porCriterio.map(c => c.clave).join())
ok(c11.preguntas === 3 && c11.falladas === 2 && c11.examenes === 2, 'CE1.1: tres preguntas en dos exámenes, dos falladas', JSON.stringify(c11))
ok(c11.pctAlumno === 38 && c11.pctClase === 89 && c11.pctParecidos === 90, 'ponderado por los puntos: 38 % frente al 89 % de la clase y el 90 % de los parecidos', JSON.stringify(c11))
ok(c11.flojo && c11.bajoLaClase, 'flojo (menos de la mitad) y claramente por debajo de la clase')
{
  const c13 = porCriterio.find(c => c.clave === 'CE1.3')!, sin = porCriterio.find(c => c.clave === null)!
  ok(c13.pctAlumno === 100 && !c13.flojo && !c13.bajoLaClase, 'CE1.3: lo tiene')
  ok(sin.preguntas === 2 && sin.examenes === 2, 'las dos preguntas «de todos» van juntas y no inflan cada criterio')
}
const porAspecto = resumenPorAspecto(todas)
ok(porAspecto.map(a => `${a.clave}:${a.preguntas}:${a.pctAlumno}`).join() === 'Cuerpo:2:50,Salud:1:0', 'por aspecto, solo las preguntas que lo llevan', JSON.stringify(porAspecto))
ok(falladasDe(todas).map(r => `${r.examen}.${r.numero}`).join() === '1.1,0.1,0.3', 'las falladas, primero las que la clase más acierta', falladasDe(todas).map(r => `${r.examen}.${r.numero}`).join())

console.log('\n4. Cada destinatario, con sus comparativas')
ok(DESTINATARIOS.join() === 'alumnado,familia,docente,acta', 'cuatro destinatarios')
{
  const alumnado = paraDestinatario(todas, 'alumnado')
  ok(alumnado.every(r => r.clase === null && r.parecidos === null && !r.falloDestacado), 'al alumnado, ninguna comparativa')
  ok(alumnado[0].fallada && alumnado[0].clave === de(0, 1).clave && alumnado[0].pctAlumno === 0, 'pero sí su corrección')
  const rc = resumenPorCriterio(alumnado).find(c => c.clave === 'CE1.1')!
  ok(rc.pctAlumno === 38 && rc.pctClase === null && rc.pctParecidos === null && rc.flojo && !rc.bajoLaClase, 'y su resumen no dice nada de la clase', JSON.stringify(rc))

  const familia = paraDestinatario(todas, 'familia')
  ok(familia.every(r => r.clase !== null && r.parecidos === null), 'a la familia, frente a la clase y sin el grupo de media parecida')
  ok(familia.find(r => r.examen === 0 && r.numero === 1)!.falloDestacado, 'con la clase a la vista, el fallo destacado se mantiene')
  const pocos = { ...exTest, respuestas: exTest.respuestas.slice(0, 3) }
  const familiaPocos = paraDestinatario(respuestasDeAlumno([pocos], 1, notasArea), 'familia')
  ok(familiaPocos.length === 4 && familiaPocos.every(r => r.clase === null && !r.falloDestacado), 'con tres exámenes corregidos, a la familia no se le da ninguna cifra de la clase')
  ok(paraDestinatario(respuestasDeAlumno([pocos], 1, notasArea), 'docente').every(r => r.clase?.n === 3), 'al docente sí, sea el grupo que sea')

  ok(paraDestinatario(todas, 'docente') === todas && paraDestinatario(todas, 'acta') === todas, 'docente y acta lo llevan todo')
}

console.log('\n5. Una pregunta que no le cuenta no sale')
{
  const exenta = { ...exTest, respuestas: exTest.respuestas.map(r => r.alumno_id === 1 ? { ...r, respuestas: { ...r.respuestas, p4: NO_CUENTA } } : r) }
  const rs = respuestasDeAlumno([exenta], 1, notasArea)
  ok(rs.length === 3 && !rs.some(r => r.numero === 4), 'la pregunta exenta no está entre sus respuestas')
  ok(respuestasDeAlumno([exenta], 2, notasArea).find(r => r.numero === 4)!.clase!.n === 7, 'y a los demás se les compara sin ella', JSON.stringify(respuestasDeAlumno([exenta], 2, notasArea).find(r => r.numero === 4)!.clase))
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
