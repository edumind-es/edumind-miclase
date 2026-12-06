/**
 * El borrador de una sesión de evaluación (`db/actaEvaluacion.ts`) y su acta.
 *
 * Lo que se vigila: que cada alumno salga con sus áreas no superadas, los
 * criterios más flojos de cada una (del peor al menos malo, con su
 * descripción recortada), las áreas en las que destaca o queda bajo el
 * grupo, y nada inventado si no tiene notas; que el periodo mande (la
 * inicial mira el primer trimestre, la final la nota final); que el resumen
 * del grupo cuente medias, aprobados y reparto de áreas sin superar; que las
 * medidas solo se nombren con NEAE a la vista; que salga en castellano y en
 * galego; que la tutoría de tipo evaluación nazca sin alumnado y con su
 * evaluación; y que el acta (de centro y Lámina) lleve una fila por alumno
 * de la clase, con hueco si no hay texto y todo escapado.
 */
import {
  borradorDeSesion, periodoDeEvaluacion, NOMBRE_EVALUACION, esEvaluacion, CRITERIOS_POR_AREA, type AreaDeSesion,
} from '../frontend/src/db/actaEvaluacion'
import {
  MODELOS_DE_SERIE, tutoriaDesdeModelo, normalizarTutoria, evaluacionPorFecha, sinAlumnado, APARTADO_GENERAL,
} from '../frontend/src/db/tutorias'
import { modeloDeFichero, modeloAFichero, fechaLarga, valoresDeCabecera } from '../frontend/src/db/modeloCentro'
import { documentoActaCentro } from '../frontend/src/informes/actaCentro'
import { documentoActaTutoria } from '../frontend/src/informes/actaTutoria'
import type { NotaArea } from '../frontend/src/db/calculo'
import type { Tutoria, Medida } from '../frontend/src/db/localDb'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

/** Una nota de área con sus criterios, en el primer trimestre y en la final. */
const nota = (t1: number | null, final: number | null, criterios: Record<string, number> = {}): NotaArea => ({
  asignatura_id: 1, trimestres: { 1: t1, 2: null, 3: null }, final,
  criterios: Object.entries(criterios).map(([criterio_id, v]) => ({ criterio_id, trimestres: { 1: v, 2: null, 3: null }, final: v })),
  instrumentos: [],
} as unknown as NotaArea)

// Seis alumnos. 1: suspende Mates con tres criterios flojos y destaca en Lingua.
// 2-5: aprueban todo. 6: sin notas. 3 lleva una adaptación en Mates.
const mates: AreaDeSesion = {
  id: 1, nombre: 'Matemáticas',
  notas: new Map([
    [1, nota(3.5, 4, { 'CE1.1': 2, 'CE1.2': 4, 'CE2.1': 4.5, 'CE2.2': 4.8, 'CE3.1': 6 })],
    [2, nota(6, 6, { 'CE1.1': 6, 'CE1.2': 6, 'CE2.1': 6, 'CE2.2': 6, 'CE3.1': 6 })],
    [3, nota(6.5, 6.5, { 'CE1.1': 7, 'CE1.2': 6, 'CE2.1': 6, 'CE2.2': 7, 'CE3.1': 6 })],
    [4, nota(7, 7, { 'CE1.1': 7, 'CE1.2': 7, 'CE2.1': 7, 'CE2.2': 7, 'CE3.1': 7 })],
    [5, nota(5, 5, { 'CE1.1': 5, 'CE1.2': 5, 'CE2.1': 5, 'CE2.2': 5, 'CE3.1': 5 })],
    [6, nota(null, null)],
  ]),
  medidas: new Map([[3, [{ alumno_id: 3, asignatura_id: 1, tipo: 'adaptacion', trimestres: '[1,2,3]', criterios_json: '{}' } as Medida]]]),
  descripciones: new Map([
    ['CE1.1', 'Interpretar <problemas> da vida cotiá, comprendendo as preguntas formuladas a través de diferentes estratexias e ferramentas'],
    ['CE1.2', 'Elaborar representacións matemáticas'],
  ]),
}
const lingua: AreaDeSesion = {
  id: 2, nombre: 'Lingua galega',
  notas: new Map([
    [1, nota(8.5, 8.5)], [2, nota(6, 6)], [3, nota(6, 6)], [4, nota(6.5, 6.5)], [5, nota(4.9, 5.2)], [6, nota(null, null)],
  ]),
}
const CLASE = [1, 2, 3, 4, 5, 6]
const de = (b: ReturnType<typeof borradorDeSesion>, id: number) => b.alumnos.find(v => v.alumno_id === id)!.texto

console.log('\n1. La valoración de cada alumno')
const b = borradorDeSesion([mates, lingua], CLASE, '1', 'es')
const uno = de(b, 1).split('\n')
ok(uno[0] === 'No supera: Matemáticas (3,5).', 'nombra el área no superada con su nota', uno[0])
ok(uno[1].startsWith('Matemáticas — criterios más flojos: CE1.1 (2,0)') && uno[1].includes('CE1.2 (4,0) Elaborar representacións matemáticas; CE2.1 (4,5)'),
   'y sus criterios más flojos, del peor al menos malo', uno[1])
ok((uno[1].match(/CE\d\.\d \(/g) ?? []).length === CRITERIOS_POR_AREA && !uno[1].includes('CE2.2'), `como mucho ${CRITERIOS_POR_AREA} por área`)
ok(uno[1].includes('Interpretar <problemas> da vida cotiá') && uno[1].includes('…') && !uno[1].includes('ferramentas'), 'con la descripción del criterio recortada')
ok(uno[2] === 'Destaca en: Lingua galega (8,5).', 'y el área en la que destaca sobre el grupo', uno[2])
ok(de(b, 2) === 'Supera todas las áreas con calificación.', 'quien aprueba todo sin destacar, una línea', de(b, 2))
ok(de(b, 5).includes('No supera: Lingua galega (4,9).') && de(b, 5).includes('Aprobada, pero por debajo del grupo: Matemáticas (5,0).'),
   'un aprobado un punto bajo la mediana se señala aparte', de(b, 5))
ok(de(b, 6) === 'Sin calificaciones en este periodo.', 'sin notas no se inventa nada')
ok(b.conDatos === 5 && b.alumnos.length === 6 && b.alumnos.map(v => v.alumno_id).join() === CLASE.join(), 'una valoración por alumno, en el orden pedido')

console.log('\n2. El periodo manda')
ok(periodoDeEvaluacion('inicial') === '1' && periodoDeEvaluacion('final') === 'final' && periodoDeEvaluacion('2') === '2', 'la inicial mira el primer trimestre')
const fin = borradorDeSesion([mates, lingua], CLASE, 'final', 'es')
ok(de(fin, 1).startsWith('No supera: Matemáticas (4,0).') && de(fin, 5) .startsWith('Supera todas'), 'en la final cuenta la nota final', de(fin, 5))
const segundo = borradorDeSesion([mates, lingua], CLASE, '2', 'es')
ok(segundo.conDatos === 0 && segundo.general === 'Todavía no hay calificaciones en este periodo.', 'un trimestre sin notas lo dice y no cuenta ceros')
ok(borradorDeSesion([mates, lingua], CLASE, 'inicial', 'es').general.startsWith('Con las calificaciones anotadas hasta hoy'), 'la inicial avisa de dónde salen las notas')

console.log('\n3. El grupo')
const g = b.general.split('\n')
ok(g[0] === 'Alumnado con calificación: 5. 3 con todas las áreas superadas; 2 con un área sin superar.', 'cuántos dejan áreas sin superar', g[0])
ok(b.general.includes('Matemáticas: media 5,6 · aprueban 4 de 5 (80 %).') && b.general.includes('Lingua galega: media 6,4 · aprueban 4 de 5 (80 %).'),
   'media y aprobados de cada área', b.general)
const soloDos = borradorDeSesion([mates, lingua], [1, 2], '1', 'es')
ok(soloDos.general.includes('Matemáticas: media 4,8 · aprueban 1 de 2 (50 %).'), 'el grupo son los alumnos pedidos, no todos los del área')

console.log('\n4. Medidas e idioma')
ok(!de(b, 3).includes('adaptación'), 'las medidas no se nombran con NEAE escondido')
const conNeae = borradorDeSesion([mates, lingua], CLASE, '1', 'es', { verNeae: true })
ok(de(conNeae, 3).endsWith('Con medidas: adaptación curricular en Matemáticas.'), 'con NEAE a la vista, sí', de(conNeae, 3))
const gl = borradorDeSesion([mates, lingua], CLASE, '1', 'gl', { verNeae: true })
ok(de(gl, 1).startsWith('Non supera: Matemáticas (3,5).') && de(gl, 1).includes('criterios máis frouxos') && de(gl, 1).includes('Destaca en: Lingua galega'),
   'en galego, las mismas frases', de(gl, 1).split('\n')[0])
ok(gl.general.includes('aproban 4 de 5') && gl.general.includes('cunha área sen superar') && de(gl, 6) === 'Sen cualificacións neste período.', 'también el grupo y el alumno sin notas')
ok(NOMBRE_EVALUACION.gl[1] === '1.ª avaliación' && esEvaluacion('final') && !esEvaluacion('4'), 'nombres y validez de la evaluación')

console.log('\n5. La tutoría de tipo evaluación')
const serie = MODELOS_DE_SERIE.find(m => m.clave === 'serie:evaluacion')!
const t0 = tutoriaDesdeModelo(serie, { grupo_id: 1, alumnos: [1, 2], fecha: '2026-12-09T16:00' })
ok(t0.tipo === 'evaluacion' && sinAlumnado(t0.tipo) && t0.alumnos.length === 0, 'nace sin alumnado: no entra en el historial de cada alumno')
ok(t0.evaluacion === '1' && t0.apartados[0].clave === APARTADO_GENERAL, 'con su evaluación por la fecha y el apartado del grupo')
ok(evaluacionPorFecha('2026-10-07') === 'inicial' && evaluacionPorFecha('2027-03-20') === '2' && evaluacionPorFecha('2027-06-18') === 'final', 'la evaluación propuesta sigue el calendario')
const limpia = normalizarTutoria({ ...t0, valoraciones: [{ alumno_id: 1, texto: ' Bien ' }, { alumno_id: 1, texto: 'repetida' }, { alumno_id: 2, texto: '  ' }] })
ok(JSON.stringify(limpia.valoraciones) === '[{"alumno_id":1,"texto":"Bien"}]', 'las valoraciones se guardan limpias: sin vacías ni repetidas')

console.log('\n6. El acta')
const fichero = JSON.stringify({
  miclase_modelo: 1, documento: 'evaluacion', nombre: 'Acta de avaliación · CEIP de Proba',
  apartados: [{ clave: 'general', titulo: '1 Valoración xeral do grupo', texto: '' }],
  formato: {
    titulo: 'Acta da sesión de avaliación', idioma: 'gl', localidad: 'Vilaproba',
    campos: [
      { rotulo: 'Nivel', origen: 'nivel' }, { rotulo: 'Grupo', origen: 'clase', junto: true },
      { rotulo: 'Avaliación', origen: 'evaluacion' }, { rotulo: 'Motivo da reunión', inicial: 'Sesión da avaliación' },
    ],
    firmantes: ['O/A titor/a'],
    rotulos: {
      asistentes: 'Profesorado asistente', asistentes_ayuda: 'Indicar todo o profesorado que asiste á avaliación',
      valoraciones: '2 Valoracións individualizadas do alumnado', valoraciones_ayuda: 'Códigos: T. · I. · AL', acuerdos: '3 Acordos',
    },
  },
})
const { modelo } = modeloDeFichero(fichero)
ok(modelo.tipo === 'evaluacion' && JSON.parse(modeloAFichero(modelo)).documento === 'evaluacion', 'un modelo de evaluación se importa y se exporta como tal')
ok(modelo.formato?.localidad === 'Vilaproba' && modelo.formato.rotulos.valoraciones_ayuda === 'Códigos: T. · I. · AL', 'con su localidad y sus líneas de ayuda')
const t = {
  ...tutoriaDesdeModelo({ ...modelo, clave: 'propio:9', serie: false }, { grupo_id: 1, fecha: '2026-12-09T16:00' }), id: 5, updated_at: 'x', deleted_at: null,
  valoraciones: [{ alumno_id: 1, texto: 'Non supera: Matemáticas (3,5).\nCE1.1 <frouxo>' }],
} as Tutoria
ok(t.campos?.motivo_da_reunion === 'Sesión da avaliación', 'el campo con valor de partida nace relleno', JSON.stringify(t.campos))
const cab = Object.fromEntries(valoresDeCabecera(t, t.formato!, { alumnos: [], grupo: '6ºA', nivel: '6.º' }).map(v => [v.campo.rotulo, v.valor]))
ok(cab.Nivel === '6.º' && cab.Grupo === '6ºA' && cab['Avaliación'] === '1.ª avaliación', 'nivel, grupo y evaluación salen de la sesión', JSON.stringify(cab))
ok(fechaLarga('2026-12-09T16:00', 'gl') === '9 de decembro de 2026' && fechaLarga('2026-06-01', 'es') === '1 de junio de 2026', 'la fecha larga, en su idioma')
const nombres = new Map([[2, 'Bello Souto, Bruno'], [1, 'Abad Ríos, Ana']])
const html = documentoActaCentro(t, { grupo: '6ºA', nivel: '6.º', nombresAlumnos: nombres })
ok(html.includes('2 Valoracións individualizadas do alumnado') && html.includes('Códigos: T. · I. · AL'), 'lleva el apartado de valoraciones con su ayuda')
ok(html.indexOf('Abad Ríos, Ana') < html.indexOf('Bello Souto, Bruno') && html.indexOf('Abad Ríos, Ana') > 0, 'una fila por alumno de la clase, por orden')
ok(html.includes('CE1.1 &lt;frouxo&gt;') && /Bello Souto, Bruno<\/td><td class="hueco"><\/td>/.test(html), 'su texto escapado, y hueco para quien no lo tiene')
ok(html.includes('Profesorado asistente') && html.includes('Indicar todo o profesorado'), 'la caja del profesorado sale aunque esté vacía')
ok(html.includes('Vilaproba, 9 de decembro de 2026') && html.includes('<td>O/A titor/a</td>'), 'y la línea de localidad y fecha antes de la firma')
const lamina = documentoActaTutoria({ ...t, formato: null }, { grupo: '6ºA', nombresAlumnos: nombres })
ok(lamina.includes('Acta de la sesión de evaluación') && lamina.includes('Valoraciones individualizadas del alumnado') && lamina.includes('Abad Ríos, Ana') && lamina.includes('CE1.1 &lt;frouxo&gt;'),
   'sin modelo de centro, la Lámina también lleva las valoraciones')
const familia = documentoActaCentro({ ...t, tipo: 'familia' }, { grupo: '6ºA', nombresAlumnos: nombres })
ok(!familia.includes('data-acta-valoraciones'), 'una tutoría que no es de evaluación no lleva esa tabla')

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
