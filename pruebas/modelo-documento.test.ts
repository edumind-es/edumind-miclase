/**
 * Del documento de un centro al modelo (`frontend/src/modelos/`), con dos
 * documentos inventados (`lib/documentoInventado.mjs`).
 *
 * Lo que se vigila: que un `.docx` de tutoría dé su título con `{curso}`,
 * sus campos —el que sale de la tutoría, el que se escribe, las casillas y
 * los que comparten fila—, sus apartados, los acuerdos, los firmantes (sin
 * confundir el campo «Titor/a» con una firma), el pie, el color, la
 * tipografía y la imagen de cabecera; que un `.odt` de sesión de evaluación
 * dé las celdas «Rótulo: valor», el valor de partida, el apartado del grupo,
 * las tres partes fijas con su ayuda, la localidad y la firma; que lo
 * propuesto pase por `normalizarFormato` y sirva para crear una tutoría y su
 * acta; y que lo que no es un documento falle con un mensaje.
 */
import { abrirZip, zip } from '../frontend/src/ia/xlsxMinimo'
import { leerDocx, bloquesDeDocumentXml } from '../frontend/src/modelos/docx'
import { leerOdt } from '../frontend/src/modelos/odt'
import { proponerModelo, origenPorRotulo } from '../frontend/src/modelos/documento'
import { tipoDeFichero } from '../frontend/src/modelos/leerFichero'
import { modeloDeFichero, modeloAFichero, normalizarIdentidad, LIMITE_CABECERA } from '../frontend/src/db/modeloCentro'
import { tutoriaDesdeModelo, APARTADO_GENERAL } from '../frontend/src/db/tutorias'
import { documentoActaCentro } from '../frontend/src/informes/actaCentro'
import type { Tutoria } from '../frontend/src/db/localDb'
// @ts-expect-error módulo de pruebas sin tipos
import { ficherosDocx, ficherosOdt, PNG_1X1 } from './lib/documentoInventado.mjs'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const empaquetar = (ficheros: { nombre: string; texto?: string; base64?: string }[]) => {
  const bytes = zip(ficheros.map(f => ({ nombre: f.nombre, ...(f.base64 ? { bytes: new Uint8Array(Buffer.from(f.base64, 'base64')) } : { texto: f.texto }) })))
  return abrirZip(bytes.buffer)
}

console.log('\n1. Un .docx de tutoría')
const docx = await leerDocx(empaquetar(ficherosDocx()))
ok(docx.bloques.filter(b => b.tipo === 'tabla').length === 4 && docx.fuentes.includes('Xunta Sans'), 'lee sus cuatro tablas y sus tipos de letra')
ok(docx.cabecera?.mime === 'image/png' && Buffer.from(docx.cabecera.bytes).toString('base64') === PNG_1X1, 'y la imagen de la cabecera de página, entera')
const t = proponerModelo(docx, 'modelo.docx')
const ft = t.modelo.formato!
ok(ft.titulo === 'ACTA DE REXISTRO DE TITORÍA. CURSO {curso}' && t.modelo.nombre === 'Acta de rexistro de titoría', 'título con {curso} y nombre del modelo', ft.titulo)
ok(t.modelo.tipo === 'familia' && ft.idioma === 'gl' && ft.tipografia === 'xunta-sans' && ft.color === '#0b6fb3', 'tipo, idioma, tipografía y color del centro')
const campo = (r: string) => ft.campos.find(c => c.rotulo === r)!
ok(ft.campos.map(c => c.rotulo).join('|') === 'Familia convocada|Lugar de reunión|Ordinaria / Urxente|Nº de reunión|Data|Hora inicio|Hora remate|Titor/a|Propósito|Asistentes/as',
   'los campos, en su orden', ft.campos.map(c => c.rotulo).join('|'))
ok(campo('Familia convocada').origen === 'alumnado' && campo('Data').origen === 'fecha' && campo('Hora inicio').origen === 'hora' && campo('Asistentes/as').origen === 'asistentes',
   'los que salen solos de la tutoría')
ok(!campo('Lugar de reunión').origen && !campo('Hora remate').origen && campo('Hora remate').tipo === 'hora' && campo('Nº de reunión').sugerir === 'numero_reunion',
   'los que se escriben, con la hora de remate como hora y el número propuesto')
ok(campo('Ordinaria / Urxente').tipo === 'opciones' && campo('Ordinaria / Urxente').opciones!.join() === 'Ordinaria,Urxente' && campo('Ordinaria / Urxente').junto === true,
   'las casillas, en la fila de su campo')
ok(campo('Data').junto === true && campo('Hora remate').junto === true && !campo('Nº de reunión').junto, 'los que comparten fila')
ok(!!campo('Titor/a') && campo('Titor/a').tipo === 'texto', '«Titor/a» de la tabla es un campo, no una firma')
ok(t.modelo.apartados.map(a => a.titulo).join('|') === 'Temas tratados:|Resumo da Reunión:', 'los apartados de texto', t.modelo.apartados.map(a => a.titulo).join('|'))
ok(ft.rotulos.acuerdos === 'Acordos:' && ft.firmantes.join('|') === 'O/A titor/a|O/A mestre/a especialista', 'los acuerdos con su nombre y los firmantes', ft.firmantes.join('|'))
ok(ft.pie === 'Acta de rexistro de titoría' && t.avisos.length === 0, 'el pie sin el número de página, y sin avisos', t.avisos.join(' · '))

console.log('\n2. Un .odt de sesión de evaluación')
const odt = await leerOdt(empaquetar(ficherosOdt()))
ok(!!odt.cabecera && odt.pie!.startsWith('Acta de avaliación'), 'lee la cabecera y el pie de la página maestra')
const e = proponerModelo(odt, 'acta.odt')
const fe = e.modelo.formato!
ok(e.modelo.tipo === 'evaluacion' && fe.titulo === 'ACTA DA SESIÓN DE AVALIACIÓN. Curso académico {curso}', 'es una sesión de evaluación, con el curso en el título', fe.titulo)
ok(fe.campos.map(c => `${c.junto ? '+' : ''}${c.rotulo}:${c.origen ?? c.tipo}`).join('|') === 'Nivel:nivel|+Grupo:clase|+Data:fecha|Hora de comezo:hora|+Hora de remate:hora|+Avaliación:evaluacion|Motivo da reunión:texto_largo',
   'las celdas «Rótulo: valor» son campos, cada fila junta', fe.campos.map(c => `${c.junto ? '+' : ''}${c.rotulo}:${c.origen ?? c.tipo}`).join('|'))
ok(fe.campos.find(c => c.rotulo === 'Motivo da reunión')!.inicial === 'Sesión da avaliación' && !fe.campos.find(c => c.rotulo === 'Nivel')!.inicial,
   'el valor escrito es el de partida; un hueco del formulario («º») no')
ok(e.modelo.apartados.length === 1 && e.modelo.apartados[0].clave === APARTADO_GENERAL && e.modelo.apartados[0].titulo === '1 VALORACIÓN XERAL DO GRUPO',
   'el apartado del grupo, y el título de sección no se toma por apartado', e.modelo.apartados.map(a => a.titulo).join('|'))
ok(fe.rotulos.asistentes === 'PROFESORADO ASISTENTE QUE INCIDE NO GRUPO-CLASE' && fe.rotulos.asistentes_ayuda === 'Indicar todo o profesorado que asiste á avaliación',
   'el profesorado asistente con su ayuda')
ok(fe.rotulos.valoraciones === '2 VALORACIÓNS INDIVIDUALIZADAS DO ALUMNADO' && fe.rotulos.valoraciones_ayuda!.startsWith('Códigos para as anotacións'), 'las valoraciones por alumno con sus códigos')
ok(fe.rotulos.acuerdos === '3 ACORDOS' && fe.rotulos.acuerdos_ayuda!.startsWith('Anotar as conclusións'), 'los acuerdos con su ayuda')
ok(fe.localidad === 'Vilaproba' && fe.firmantes.join() === 'O/A titor/a' && fe.color === '#006099', 'la localidad, quien firma y el color', `${fe.localidad} · ${fe.firmantes.join()} · ${fe.color}`)
ok(e.avisos.length === 0, 'sin avisos', e.avisos.join(' · '))

console.log('\n3. Lo propuesto sirve')
const vuelta = modeloDeFichero(modeloAFichero(t.modelo))
ok(JSON.stringify(vuelta.modelo.formato) === JSON.stringify(ft), 'pasa por el fichero de modelo sin cambiar')
const identidad = normalizarIdentidad({ nombre: '', cabecera: `data:image/png;base64,${PNG_1X1}` })
ok(identidad.identidad?.cabecera?.startsWith('data:image/png') === true && identidad.avisos.length === 0, 'la cabecera como imagen única vale de identidad')
ok(normalizarIdentidad({ cabecera: 'data:image/png;base64,' + 'A'.repeat(LIMITE_CABECERA) }).identidad === null, 'una enorme no entra')
const tut = { ...tutoriaDesdeModelo({ ...e.modelo, clave: 'propio:3', serie: false }, { grupo_id: 1, fecha: '2026-12-16T16:30' }), id: 9, updated_at: 'x', deleted_at: null } as Tutoria
const html = documentoActaCentro(tut, { grupo: '6ºA', nivel: '6.º', nombresAlumnos: new Map([[1, 'Abad, Ana']]), identidad: identidad.identidad })
ok(html.includes('<img class="banner" src="data:image/png') && !html.includes('class="centro"'), 'el acta pinta la cabecera a todo el ancho')
ok(html.includes('2 VALORACIÓNS INDIVIDUALIZADAS DO ALUMNADO') && html.includes('Abad, Ana') && html.includes('Vilaproba, 16 de decembro de 2026') && html.includes('Sesión da avaliación'),
   'y sale un acta de evaluación completa con lo leído del documento')

console.log('\n4. Lo que no se entiende')
const vacio = proponerModelo({ bloques: [{ tipo: 'parrafo', texto: 'Un texto cualquiera', negrita: false }], fuentes: [] })
ok(vacio.avisos.length >= 3 && vacio.modelo.formato?.titulo === 'Un texto cualquiera', 'un documento sin tablas se propone con avisos, no se inventa nada', `${vacio.avisos.length} avisos`)
let error = ''
try { await leerDocx(empaquetar(ficherosOdt())) } catch (x: any) { error = x.message }
ok(error.includes('.docx'), 'un .odt leído como .docx falla diciéndolo', error)
try { abrirZip(new TextEncoder().encode('%PDF-1.7 esto no es un zip').buffer as ArrayBuffer); error = '' } catch (x: any) { error = x.message }
ok(!!error, 'lo que no es un ZIP (un .doc antiguo, un PDF) no se abre')
ok(tipoDeFichero('Acta.DOCX') === 'docx' && tipoDeFichero('a.odt') === 'odt' && tipoDeFichero('a.doc') === 'doc' && tipoDeFichero('a.pdf') === 'pdf' && tipoDeFichero('m.miclase-modelo.json') === 'modelo' && tipoDeFichero('a.png') === 'otro',
   'cada fichero se reconoce por su extensión')
ok(origenPorRotulo('Fecha').origen === 'fecha' && origenPorRotulo('Hora de finalización').tipo === 'hora' && origenPorRotulo('Alumno/a').origen === 'alumnado' && origenPorRotulo('Teléfono').tipo === 'texto',
   'los rótulos en castellano también se reconocen')
ok(bloquesDeDocumentXml('<w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>dentro</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:tc></w:tr></w:tbl></w:body>').length === 1,
   'una tabla dentro de otra no descuadra la lectura')

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
