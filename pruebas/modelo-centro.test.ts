/**
 * El modelo de acta de centro (`db/modeloCentro.ts`) y su maqueta
 * (`informes/actaCentro.ts`), con un centro inventado.
 *
 * Lo que se vigila: que el fichero se lea entero (campos, firmantes,
 * identidad) y vuelva a salir igual; que lo que no es un modelo, o es de una
 * versión más nueva, se rechace con un mensaje; que un fichero no cuele tipos
 * de campo, colores, logos ni HTML que la app no sepa pintar; que la tutoría
 * nazca con COPIA de la maqueta y sin los logos; que los campos que salen de
 * la tutoría (alumnado, fecha, hora, asistentes) no se escriban a mano; que
 * el número de reunión cuente solo las anteriores del curso; y que el acta
 * lleve cabecera del centro, campos, casillas, cajas, acuerdos y los
 * firmantes del modelo, en su idioma y con el texto escapado.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  modeloDeFichero, modeloAFichero, normalizarFormato, normalizarIdentidad, camposEditables,
  valoresDeCabecera, numeroDeReunion, cursoEscolarDe, cursoEscolarActual, rotulo, nombreFicheroModelo, LIMITE_LOGO,
} from '../frontend/src/db/modeloCentro'
import { tutoriaDesdeModelo, normalizarTutoria, modelosElegibles, pasarAModelo, modelosParaPasar, MODELOS_DE_SERIE } from '../frontend/src/db/tutorias'
import { documentoActaCentro } from '../frontend/src/informes/actaCentro'
import { actaDocx, imagenDeDataURL } from '../frontend/src/informes/actaDocx'
import { conMembrete } from '../frontend/src/informes/membrete'
import { abrirZip } from '../frontend/src/ia/xlsxMinimo'
import type { Tutoria, ModeloTutoria } from '../frontend/src/db/localDb'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const falla = (f: () => unknown): string => { try { f(); return '' } catch (e: any) { return e.message } }

const FICHERO = readFileSync('pruebas/fixtures/modelo_centro_inventado.miclase-modelo.json', 'utf8')

console.log('\n1. Leer el fichero')
const { modelo, avisos } = modeloDeFichero(FICHERO)
ok(modelo.nombre === 'Acta de titoría · CEIP de Proba' && modelo.tipo === 'familia', 'nombre y tipo')
ok(modelo.apartados.map(a => a.clave).join() === 'temas,resumo', 'los apartados, en su orden')
ok(modelo.formato?.idioma === 'gl' && modelo.formato.campos.length === 10, 'la maqueta con sus diez campos')
ok(modelo.formato?.color === '#0b6fb3', 'el color, en minúsculas')
ok(modelo.formato?.tipografia === 'xunta-sans', 'y la tipografía que pide')
ok(modelo.formato?.firmantes.join('|') === 'O/A titor/a|O/A mestre/a especialista', 'los firmantes fijos')
ok(modelo.identidad?.nombre.includes('Proba') === true && !!modelo.identidad?.logo_izquierda, 'la identidad con su logo')
ok(avisos.length === 0, 'sin avisos', avisos.join(' · '))
const vuelta = modeloDeFichero(modeloAFichero(modelo))
ok(JSON.stringify(vuelta.modelo) === JSON.stringify(modelo), 'exportado y vuelto a leer, es el mismo')
ok(nombreFicheroModelo(modelo.nombre) === 'acta-de-titoria-ceip-de-proba.miclase-modelo.json', 'el fichero se llama por el modelo')

console.log('\n2. Lo que no es un modelo se rechaza')
ok(falla(() => modeloDeFichero('hola')).includes('no es un modelo'), 'un texto cualquiera')
ok(falla(() => modeloDeFichero('{"clases":[]}')).includes('no es un modelo'), 'otro JSON (una copia de seguridad)')
ok(falla(() => modeloDeFichero('{"miclase_modelo":99,"nombre":"x"}')).includes('más nueva'), 'uno de una versión más nueva')
ok(falla(() => modeloDeFichero('{"miclase_modelo":1,"documento":"avaliacion"}')).includes('todavía no'), 'uno de otro documento')

console.log('\n3. Un fichero no cuela lo que la app no sabe pintar')
const raro = normalizarFormato({
  titulo: '<b>Acta</b>', idioma: 'fr', color: 'red;} body{display:none', tipografia: 'https://ejemplo.es/fuente.woff2',
  campos: [
    { rotulo: 'A', tipo: 'html' }, { rotulo: 'A', tipo: 'opciones', opciones: ['solo una'] },
    { rotulo: '', tipo: 'texto' }, 'nada', { rotulo: 'B', origen: 'servidor', sugerir: 'numero_reunion' },
  ],
  firmantes: ['Titor', 7, ''], rotulos: { acuerdos: 'Acordos', inventado: 'x' },
})!
ok(raro.idioma === 'es' && raro.color === undefined && raro.tipografia === undefined, 'idioma, color y tipografía desconocidos se descartan')
ok(raro.campos.length === 3 && raro.campos.every(c => c.tipo === 'texto'), 'tipos desconocidos pasan a texto; sin rótulo, fuera')
ok(new Set(raro.campos.map(c => c.clave)).size === 3, 'las claves no se repiten', raro.campos.map(c => c.clave).join())
ok(raro.campos[2].origen === undefined && raro.campos[2].sugerir === 'numero_reunion', 'un origen desconocido se quita')
ok(raro.firmantes.join() === 'Titor' && Object.keys(raro.rotulos).join() === 'acuerdos', 'firmantes y rótulos, solo los que valen')
ok(normalizarFormato({}) === null && normalizarFormato('x') === null, 'una maqueta vacía no es maqueta')
const idRara = normalizarIdentidad({
  nombre: 'Centro', logo_izquierda: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pg==',
  logo_derecha: 'data:image/png;base64,' + 'A'.repeat(LIMITE_LOGO),
})
ok(!idRara.identidad?.logo_izquierda && !idRara.identidad?.logo_derecha && idRara.avisos.length === 2,
   'un SVG o un logo enorme no entran, y se dice', idRara.avisos.join(' · '))
ok(normalizarIdentidad({ logo_izquierda: 'https://ejemplo.es/logo.png' }).identidad === null, 'ni una imagen de fuera')

console.log('\n4. La tutoría nace con copia de la maqueta')
const propio = { ...modelo, id: 7, updated_at: 'x', deleted_at: null } as ModeloTutoria
const elegible = modelosElegibles([propio]).find(m => m.clave === 'propio:7')!
ok(!!elegible.formato && !!elegible.identidad, 'el modelo elegible conserva maqueta e identidad')
const borrador = tutoriaDesdeModelo(elegible, { grupo_id: 1, alumnos: [10], fecha: '2026-11-12T16:30' })
ok(borrador.formato?.titulo === modelo.formato!.titulo && borrador.formato !== elegible.formato, 'lleva su copia de la maqueta')
ok(!('identidad' in borrador), 'y no los logos, que se quedan en el modelo')
elegible.formato!.titulo = 'Otro'
ok(borrador.formato!.titulo !== 'Otro', 'cambiar el modelo no cambia la tutoría')
const editables = camposEditables(borrador.formato).map(c => c.clave)
ok(editables.join() === 'lugar,caracter,numero,remate,titor,proposito', 'solo se escriben los campos sin origen', editables.join())
const guardada = normalizarTutoria({ ...borrador, campos: { lugar: ' Aula 6 ', remate: '', caracter: 'Urxente' } })
ok(JSON.stringify(guardada.campos) === '{"lugar":"Aula 6","caracter":"Urxente"}', 'los campos se guardan limpios y sin vacíos')

console.log('\n5. Valores de la cabecera y número de reunión')
const t = {
  ...guardada, id: 3, updated_at: 'x', deleted_at: null,
  asistentes: [{ nombre: 'Ana Ferreiro', rol: 'Nai' }, { nombre: 'Luis', rol: '' }],
  apartados: [{ clave: 'temas', titulo: 'Temas tratados', texto: 'Lectura <na casa>.' }, { clave: 'resumo', titulo: 'Resumo da reunión', texto: '' }],
  acuerdos: [{ clave: 'a1', texto: 'Ler 20 minutos', responsable: 'Familia', fecha_prevista: '2026-11-30', estado: 'pendiente' as const }],
} as Tutoria
const valores = Object.fromEntries(valoresDeCabecera(t, t.formato!, { alumnos: ['Ferreiro, Uxía'], grupo: '6ºA' }).map(v => [v.campo.clave, v.valor]))
ok(valores.familia === 'Ferreiro, Uxía' && valores.data === '12/11/2026' && valores.inicio === '16:30', 'alumnado, fecha y hora salen de la tutoría')
ok(valores.asistentes === 'Ana Ferreiro (Nai)\nLuis' && valores.lugar === 'Aula 6' && valores.remate === '', 'asistentes de la lista; lo escrito, tal cual')
ok(cursoEscolarDe('2026-11-12T16:30') === '2026-2027' && cursoEscolarDe('2027-06-01') === '2026-2027' && cursoEscolarDe('2027-09-01') === '2027-2028', 'el curso va de septiembre a agosto')
ok(cursoEscolarActual(new Date(2027, 7, 31, 23, 59)) === '2026-2027' && cursoEscolarActual(new Date(2027, 8, 1, 0, 1)) === '2027-2028', 'el curso de hoy cambia el 1 de septiembre, con la hora del aparato')
const otras = [
  { id: 1, fecha: '2026-06-10T10:00', deleted_at: null }, { id: 2, fecha: '2026-10-01T10:00', deleted_at: null },
  { id: 4, fecha: '2026-10-20T10:00', deleted_at: 'x' }, { id: 5, fecha: '2026-12-01T10:00', deleted_at: null }, { id: 3, fecha: '2026-11-12T16:30', deleted_at: null },
]
ok(numeroDeReunion(otras, t) === 2, 'número de reunión: las anteriores vivas de su curso, más una', String(numeroDeReunion(otras, t)))
ok(rotulo(t.formato!, 'acuerdos') === 'Acordos:' && rotulo(t.formato!, 'proxima_cita') === 'Próxima cita' && rotulo(t.formato!, 'orden_dia') === 'Orde do día',
   'rótulos: el del modelo, y si no el de su idioma')

console.log('\n6. El acta con la maqueta del centro')
const html = documentoActaCentro(t, { grupo: '6ºA', nombresAlumnos: new Map([[10, 'Ferreiro, Uxía']]), identidad: modelo.identidad })
ok(html.includes('<html lang="gl">') && html.includes('Acta de rexistro de titoría. Curso 2026-2027'), 'en galego y con el curso en el título')
ok(html.includes('Colexio de Educación Primaria de Proba') && html.includes('Código 00000000') && html.includes('<img src="data:image/png;base64,'), 'cabecera del centro con su logo')
ok(html.includes('Familia convocada') && html.includes('Ferreiro, Uxía') && html.includes('Aula 6'), 'la tabla de campos con sus valores')
ok(/Urxente<span class="cas si">/.test(html) && /Ordinaria<span class="cas">/.test(html), 'la casilla elegida va marcada')
ok(html.includes('Lectura &lt;na casa&gt;.') && !html.includes('<na casa>'), 'el texto va escapado')
ok(/Resumo da reunión<\/h2><div class="caja vacia">/.test(html), 'un apartado sin texto deja hueco para escribir a mano')
ok(html.includes('Acordos:') && html.includes('Ler 20 minutos') && html.includes('Responsable: Familia · antes do 30/11/2026'), 'los acuerdos con responsable y fecha')
ok(html.includes('<td>O/A titor/a</td><td>O/A mestre/a especialista</td>') && !html.includes('Ana Ferreiro · Nai'), 'firman los del modelo, no cada asistente')
ok(html.includes('#0b6fb3'), 'con el color del centro')
ok(html.includes(`font-family: 'Xunta Sans'`) && ['Regular', 'Italic', 'Bold', 'BoldItalic'].every(f => html.includes(`url('/fonts/XuntaSans-${f}.woff2')`)) && !html.includes('Outfit'),
   'con Xunta Sans en sus cuatro estilos, y sin pedir Outfit')
ok(html.includes('Xunta Sans, NM type – Xunta de Galicia 2020.'), 'y el crédito de sus autores viaja con el documento')
const sinTipo = documentoActaCentro({ ...t, formato: { ...t.formato!, tipografia: undefined } }, { grupo: '6ºA', nombresAlumnos: new Map() })
ok(sinTipo.includes('Outfit-Variable') && !sinTipo.includes('XuntaSans'), 'un modelo que no la pide sale con Outfit')
const sinLogos = documentoActaCentro(t, { grupo: '6ºA', nombresAlumnos: new Map() })
ok(!sinLogos.includes('<img') && sinLogos.includes('Alumno 10'), 'sin el modelo en el aparato, sale sin logos')
ok(falla(() => documentoActaCentro({ ...t, formato: null }, { grupo: '6ºA', nombresAlumnos: new Map() })).includes('maqueta'), 'sin maqueta no hay acta de centro')

console.log('\n6b. El acta en Word (.docx)')
{
  const bytes = actaDocx(t, { grupo: '6ºA', nombresAlumnos: new Map([[10, 'Ferreiro, Uxía']]), identidad: modelo.identidad })
  const z = abrirZip(bytes.buffer)
  ok(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels'].every(n => z.nombres.includes(n)), 'es un .docx con sus partes')
  const doc = await z.texto('word/document.xml')
  ok(doc.includes('ACTA DE REXISTRO DE TITORÍA. CURSO 2026-2027') && doc.includes('Familia convocada') && doc.includes('Ferreiro, Uxía') && doc.includes('Aula 6'), 'con el título y la tabla de campos')
  ok(doc.includes('Urxente \u2612') && doc.includes('Ordinaria \u2610'), 'las casillas, marcada la elegida')
  ok(doc.includes('Lectura &lt;na casa&gt;.') && doc.includes('Ler 20 minutos') && doc.includes('Responsable: Familia · antes do 30/11/2026'), 'los apartados y los acuerdos, con el texto escapado')
  ok(doc.includes('O/A titor/a') && doc.includes('O/A mestre/a especialista') && doc.includes('w:ascii="Xunta Sans"') && doc.includes('w:val="0B6FB3"'), 'firmantes, tipografía y color del centro')
  ok(z.nombres.some(n => /^word\/media\/imagen1\.png$/.test(n)) && (await z.texto('word/_rels/document.xml.rels')).includes('media/imagen1.png') && doc.includes('r:embed="rImg1"'), 'y el logo dentro')
  const sinNada = actaDocx(t, { grupo: '6ºA', nombresAlumnos: new Map() })
  ok(!abrirZip(sinNada.buffer).nombres.some(n => n.startsWith('word/media/')), 'sin el modelo en el aparato, sale sin imágenes')
  ok(imagenDeDataURL('data:image/svg+xml;base64,AAAA') === null && imagenDeDataURL('data:image/webp;base64,AAAA') === null, 'solo entran PNG y JPEG')
  ok(falla(() => actaDocx({ ...t, formato: null }, { grupo: '6ºA', nombresAlumnos: new Map() })).includes('maqueta'), 'sin maqueta no hay acta en Word')
  if (process.env.SCRATCH) writeFileSync(process.env.SCRATCH + '/acta-inventada.docx', bytes)
}

console.log('\n6c. La cabecera del centro en los informes de Lámina')
{
  const lamina = '<html><head><style>body{}</style></head><body><div class="hoja"><div class="lm-plate-top"></div><div class="wrap"><h1>Uno</h1></div></div><div class="hoja"><div class="lm-plate-top"></div><div class="wrap"><h1>Dos</h1></div></div></body></html>'
  const con = conMembrete(lamina, modelo.identidad, 'xunta-sans')
  ok((con.match(/data-membrete/g) ?? []).length === 2 && con.includes('Colexio de Educación Primaria de Proba') && con.includes('<img src="data:image/png'), 'cada hoja lleva la cabecera del centro')
  ok(con.includes("font-family: 'Xunta Sans'") && con.includes("url('/fonts/XuntaSans-Regular.woff2')") && con.includes('NM type – Xunta de Galicia 2020'), 'con su tipografía y el crédito, si el modelo la pide')
  ok(!conMembrete(lamina, modelo.identidad).includes('Xunta Sans'), 'y sin ella si no')
  ok(conMembrete(con, modelo.identidad) === con, 'no se pone dos veces')
  ok(conMembrete(lamina, null) === lamina && conMembrete(html, modelo.identidad) === html, 'sin identidad, o en un documento que no es de Lámina, no toca nada')
  const banner = conMembrete(lamina, { nombre: 'Centro', cabecera: modelo.identidad!.logo_izquierda })
  ok(banner.includes('<img class="banner"'), 'con la cabecera entera del documento del centro, va esa imagen')
}

console.log('\n7. Xunta Sans va tal cual sale del paquete de la Xunta')
// CC BY-ND 4.0: los ficheros no se pueden modificar, recortar ni convertir.
const OFICIALES: Record<string, string> = {
  'XuntaSans-BoldItalic.woff2': '47510dbfe024ad872f1c5615432b55b3943f8b73291c166792a81da8d9db4e85',
  'XuntaSans-Bold.woff2': 'c31800b730ef4b7cf157d2581f86e589905462eff38bcb036902b8706da9f689',
  'XuntaSans-Italic.woff2': 'aebf0f9509c5b9a2904c38d1c3612fe367658297307b797cd83bccd8475bd938',
  'XuntaSans-Regular.woff2': '8f769b18e8ff5ed07cdecc656ee223b2312e3ca8b30ef9214e342ffd599db56e',
}
for (const [fichero, huella] of Object.entries(OFICIALES)) {
  const suya = createHash('sha256').update(readFileSync('frontend/public/fonts/' + fichero)).digest('hex')
  ok(suya === huella, `${fichero} es el fichero oficial, sin tocar`)
}
ok(readFileSync('NOTICE', 'utf8').includes('Xunta Sans      NM type – Xunta de Galicia 2020.'), 'y el NOTICE cita a sus autores y su licencia')

console.log('\n8. Una tutoría ya escrita pasa a otro modelo')
{
  const serie = MODELOS_DE_SERIE.find(m => m.clave === 'serie:familia')!
  const hecha = {
    ...tutoriaDesdeModelo(serie, { grupo_id: 1, alumnos: [10], fecha: '2026-10-06T17:00' }),
    asistentes: [{ nombre: 'Ana', rol: 'Nai' }],
    acuerdos: [{ clave: 'a1', texto: 'Ler', responsable: '', fecha_prevista: null, estado: 'pendiente' as const }],
  }
  hecha.apartados = hecha.apartados.map(a => a.clave === 'temas' ? { ...a, texto: 'Convivencia.' } : a.clave === 'familia' ? { ...a, texto: 'Piden lectura.' } : a)
  const r = pasarAModelo(hecha, elegible)
  ok(r.tutoria.modelo_clave === 'propio:7' && !!r.tutoria.formato && r.tutoria.formato !== elegible.formato, 'toma la maqueta del modelo, en copia')
  ok(r.tutoria.apartados.map(a => a.clave).join() === 'temas,resumo,familia', 'los apartados del modelo y, detrás, lo escrito que no casa', r.tutoria.apartados.map(a => a.clave).join())
  ok(r.tutoria.apartados[0].texto === 'Convivencia.' && r.tutoria.apartados[2].texto === 'Piden lectura.', 'sin perder ningún texto')
  ok(r.conservados.join() === 'Aportaciones de la familia', 'y dice cuáles se quedan detrás', r.conservados.join())
  ok(r.tutoria.asistentes.length === 1 && r.tutoria.acuerdos.length === 1 && r.tutoria.alumnos.join() === '10' && r.tutoria.fecha === hecha.fecha, 'asistentes, acuerdos, alumnado y fecha no se tocan')
  const porTitulo = pasarAModelo({ apartados: [{ clave: 'x9', titulo: 'RESUMO da reunión:', texto: 'Ben.' }] }, elegible)
  ok(porTitulo.tutoria.apartados.find(a => a.clave === 'resumo')?.texto === 'Ben.' && !porTitulo.conservados.length, 'un apartado casa también por su título')
  const vuelta = pasarAModelo({ ...r.tutoria, campos: { lugar: 'Aula' } }, serie)
  ok(vuelta.tutoria.formato === undefined && vuelta.tutoria.campos === undefined, 'a un modelo sin maqueta, la maqueta se quita')
  ok(vuelta.tutoria.apartados.find(a => a.clave === 'familia')?.texto === 'Piden lectura.' && vuelta.tutoria.apartados.length === 4, 'y los textos vuelven a su apartado')
  const otraVez = pasarAModelo({ ...r.tutoria, campos: { lugar: 'Aula', sobra: 'x' } }, elegible)
  ok(JSON.stringify(otraVez.tutoria.campos) === '{"lugar":"Aula"}', 'los campos escritos se conservan si el modelo los tiene')
  const sesion = modelosParaPasar({ tipo: 'evaluacion', modelo_clave: 'serie:evaluacion' }, [...MODELOS_DE_SERIE, elegible])
  const familia = modelosParaPasar({ tipo: 'familia', modelo_clave: 'serie:familia' }, [...MODELOS_DE_SERIE, elegible])
  ok(sesion.length === 0 && familia.some(m => m.clave === 'propio:7') && !familia.some(m => m.clave === 'serie:familia' || m.tipo === 'evaluacion'),
     'una sesión de evaluación solo pasa a otra de evaluación, y nadie a su propio modelo')
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
