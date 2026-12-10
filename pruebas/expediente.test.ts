/**
 * El expediente impreso de un alumno, según a quién va.
 *
 * Lo que se vigila: qué secciones se ofrecen y salen marcadas para cada
 * destinatario; que el documento no lleva una sección que ese destinatario
 * no puede llevar aunque se pida; y las comparativas: ninguna para el
 * alumnado, solo la clase (y con cinco notas o más) para la familia, y
 * todas —con el grupo de media parecida— para el docente y el acta.
 */
import { seccionesPara, seccionesValidas, comparaCon, SECCIONES } from '../frontend/src/db/expediente'
import { documentoExpediente, type DatosExpediente } from '../frontend/src/informes/expediente'
import { analizarAlumno, type ExamenDeArea } from '../frontend/src/db/analisisAlumno'
import { respuestasDeAlumno, type Destinatario } from '../frontend/src/db/respuestasAlumno'
import { normalizarPrueba, ACIERTO, FALLO } from '../frontend/src/db/prueba'
import type { NotaArea } from '../frontend/src/db/calculo'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

console.log('\n1. Qué secciones lleva cada destinatario')
ok(seccionesPara('alumnado').ofrecidas.join() === 'notas,respuestas', 'al alumnado, sus notas y sus respuestas')
ok(!seccionesPara('familia').ofrecidas.includes('datos') && !seccionesPara('familia').marcadas.includes('medidas') && seccionesPara('familia').ofrecidas.includes('medidas'),
  'a la familia no se le ofrecen las observaciones del docente; las medidas, solo si se marcan')
ok(seccionesPara('docente').marcadas.join() === 'notas,analisis,respuestas,tutorias,medidas,datos' && seccionesPara('docente').ofrecidas.includes('salud'), 'al docente, todo marcado menos la salud, que hay que pedirla', seccionesPara('docente').marcadas.join())
ok(!seccionesPara('familia').ofrecidas.includes('salud') && !seccionesPara('alumnado').ofrecidas.includes('salud') && !seccionesPara('acta').marcadas.includes('salud'), 'la salud no se ofrece al alumnado ni a la familia, y en el acta no sale marcada')
ok(!seccionesPara('docente', SECCIONES.filter(s => s !== 'salud')).ofrecidas.includes('salud'), 'con la salud apagada en el aparato, no se ofrece a nadie')
ok(seccionesPara('acta').marcadas.join() === 'notas,analisis,respuestas,medidas', 'para el acta, lo académico marcado', seccionesPara('acta').marcadas.join())
ok(!seccionesPara('docente', SECCIONES.filter(s => s !== 'medidas')).ofrecidas.includes('medidas'), 'con NEAE apagado en el aparato, las medidas no se ofrecen a nadie')
ok(seccionesValidas('alumnado', ['datos', 'respuestas', 'notas', 'tutorias']).join() === 'notas,respuestas', 'lo que no le toca se descarta aunque se pida, y sale en el orden del documento')

// Ocho alumnos; Ana (1) suspende CE1.1 y falla la pregunta 1, que la clase acierta.
const criterio = (criterio_id: string, v: number) => ({ criterio_id, trimestres: { 1: v, 2: null, 3: null }, final: v, aportaciones: [] })
const nota = (v: number, c11: number): NotaArea => ({
  asignatura_id: 1, trimestres: { 1: v, 2: null, 3: null }, final: v, criterios: [criterio('CE1.1', c11)], instrumentos: [], regla_area: 'instrumento',
} as unknown as NotaArea)
const notas = new Map<number, NotaArea>([[1, nota(4, 3)], [2, nota(5, 6)], [3, nota(4.5, 7)], [4, nota(5, 8)], [5, nota(9, 9)], [6, nota(9.5, 9)], [7, nota(4.2, 7)], [8, nota(4.8, 6)]])
const def = normalizarPrueba({
  titulo: 'A nosa saúde', tipo: 'test', reparto: 'criterios',
  preguntas: [
    { id: 'p1', enunciado: 'Los huesos <b>', max: 1, criterio_id: 'CE1.1', opciones: ['Sostienen', 'Bombean'], correcta: 0 },
    { id: 'p2', enunciado: 'Los músculos', max: 1, criterio_id: 'CE1.1', opciones: ['a', 'b'], correcta: 0 },
  ],
})
const ex = (ids: number[]): ExamenDeArea => ({
  instrumento: 'Proba escrita', unidad_id: 1, unidad: 'UD1', def, destinos: ['CE1.1'],
  respuestas: ids.map(id => ({ alumno_id: id, nombre: `Alumno ${id}`, respuestas: { p1: id === 1 || id === 6 ? FALLO : ACIERTO, p2: ACIERTO } })),
})
const datos = (destinatario: Destinatario, ids = [1, 2, 3, 4, 5, 6, 7, 8], secciones = [...SECCIONES]): DatosExpediente => {
  const dentro = new Map([...notas].filter(([id]) => ids.includes(id)))
  return {
    alumno: 'Abad <Ríos>, Ana', clase: '6.º A', cursoEscolar: '2026-27', destinatario, secciones,
    areas: [{
      nombre: 'Ciencias', nota: notas.get(1)!, analisis: analizarAlumno(1, dentro),
      respuestas: respuestasDeAlumno([ex(ids)], 1, new Map([...dentro].map(([id, n]) => [id, n.final]))),
      descripciones: new Map([['CE1.1', 'Conocer el cuerpo']]), medidas: ['ACI · todo el curso'],
    }],
    tutorias: [{ fecha: '3 de noviembre de 2026', tipo: 'Con la familia', acuerdos: [{ texto: 'Leer veinte minutos al día', estado: 'Pendiente' }] }],
    observaciones: 'Se sienta delante.', nacimiento: '4 de marzo de 2015', contacto: 'Su abuela, por las tardes', salud: 'Alergia a los frutos secos',
  }
}

console.log('\n2. Para el docente: todo, con todas las comparativas')
{
  const doc = documentoExpediente(datos('docente'))
  ok(doc.includes('Abad &lt;Ríos&gt;, Ana') && doc.includes('Los huesos &lt;b&gt;') && !doc.includes('<Ríos>'), 'el nombre y los enunciados van escapados')
  ok(['notas', 'analisis', 'respuestas', 'tutorias', 'medidas', 'salud', 'datos'].every(s => doc.includes(`data-expediente-doc="${s}"`)), 'pidiéndolo todo, lleva las siete secciones')
  ok(doc.includes('Alergia a los frutos secos') && doc.includes('Su abuela, por las tardes') && doc.includes('4 de marzo de 2015'), 'con la salud, el contacto y la fecha de nacimiento')
  const sinSalud = documentoExpediente(datos('docente', undefined, SECCIONES.filter(s => s !== 'salud')))
  ok(!sinSalud.includes('Alergia a los frutos secos') && sinSalud.includes('Su abuela'), 'sin marcar la salud, no sale ni una palabra de ella')
  ok(doc.includes('la clase la acierta en un 75 %'.replace('la clase', 'La clase')) && doc.includes('los de media parecida, en un'), 'cada fallada, con la clase y con los de media parecida')
  ok(doc.includes('med. ') && doc.includes('Media parecida'), 'y las notas con la mediana del grupo')
  ok(doc.includes('Respuesta correcta: A) Sostienen') && doc.includes('Criterio: CE1.1'), 'con la respuesta correcta y el criterio de la pregunta')
  ok(doc.includes('Se sienta delante.') && doc.includes('Leer veinte minutos al día') && doc.includes('ACI · todo el curso'), 'y observaciones, acuerdos y medidas')
  const pocos = documentoExpediente(datos('docente', [1, 2, 3]))
  ok(pocos.includes('med. ') && /La clase la acierta en un \d+ %/.test(pocos), 'al docente se le dan las cifras aunque el grupo sea de tres')
}

console.log('\n3. Para la familia: frente a la clase, sin media parecida ni observaciones')
{
  const doc = documentoExpediente(datos('familia'))
  ok(doc.includes('La clase la acierta en un 75 %') && doc.includes('med. '), 'con la comparación frente a la clase')
  ok(!doc.includes('media parecida') && !doc.includes('Media parecida'), 'sin el grupo de media parecida')
  ok(!doc.includes('Se sienta delante.') && !doc.includes('data-expediente-doc="datos"'), 'sin las observaciones del docente, aunque se pidan')
  ok(!doc.includes('Alergia a los frutos secos') && !doc.includes('Su abuela'), 'y sin la salud ni el contacto, aunque se pidan')
  ok(doc.includes('Leer veinte minutos al día'), 'con los acuerdos de tutoría')
  const pocos = documentoExpediente(datos('familia', [1, 2, 3]))
  ok(!pocos.includes('med. ') && !pocos.includes('La clase la acierta'), 'con un grupo de tres no se da ninguna cifra de la clase')
  ok(pocos.includes('Los huesos') && pocos.includes('Respuesta correcta'), 'pero sí lo que falló y su corrección')
}

console.log('\n4. Para el alumnado: lo suyo, sin comparar')
{
  const doc = documentoExpediente(datos('alumnado'))
  ok(doc.includes('data-expediente-doc="notas"') && doc.includes('data-expediente-doc="respuestas"'), 'sus notas y sus respuestas')
  ok(!doc.includes('La clase la acierta') && !doc.includes('med. ') && !doc.toLowerCase().includes('media parecida') && !doc.includes('>Clase<'), 'ninguna comparativa')
  ok(!doc.includes('Alergia') && !['analisis', 'tutorias', 'medidas', 'salud', 'datos'].some(s => doc.includes(`data-expediente-doc="${s}"`)), 'y ninguna otra sección, aunque se pidan todas')
  ok(doc.includes('Respuesta correcta: A) Sostienen'), 'con la respuesta correcta de lo que falló')
}

console.log('\n5. Solo las secciones pedidas')
{
  const doc = documentoExpediente(datos('acta', undefined, ['notas']))
  ok(doc.includes('data-expediente-doc="notas"') && !doc.includes('data-expediente-doc="respuestas"') && !doc.includes('data-expediente-doc="analisis"'), 'una sección suelta sale sola')
  ok(doc.includes('data-expediente-para="acta"') && doc.includes('Para la sesión de evaluación'), 'y el documento dice para quién es')
  ok(documentoExpediente(datos('docente', undefined, [])).includes('No se ha pedido ninguna sección'), 'sin secciones, lo dice')
  const c = analizarAlumno(1, notas).area.periodos.final
  ok(comparaCon('docente', c) && comparaCon('familia', c) && !comparaCon('alumnado', c), 'la misma regla, a mano: quién ve la mediana del grupo')
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
