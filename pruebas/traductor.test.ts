/**
 * El traductor castellano → galego (`frontend/src/traductor/`).
 *
 * Lo que se vigila: que el tokenizador y el BPE den las MISMAS piezas que el
 * motor con el que se midió la calidad (los resultados esperados salen de
 * él; con una pieza distinta el modelo traduce otra cosa); que un párrafo
 * largo se parta por frases sin perder ni una letra; que lo que el modelo no
 * conoce vuelva a su sitio en vez de salir como «<unk>»; que de una tutoría
 * se traduzca lo escrito y no los nombres; que el castellano se guarde una
 * vez y se pueda volver; que traducir otra vez solo toque lo nuevo; y que la
 * marca sobreviva a guardar.
 *
 * Con el modelo en el servidor (`MICLASE_TRADUCTOR_DIR`, o
 * `traductor/`) traduce además las 25 actas inventadas y exige el
 * mismo galego que la referencia, letra a letra. En el CI no hay modelo
 * (pesa 143 MB y no está en el repositorio): esa parte se salta y se dice.
 */
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import {
  tokenizar, BPE, destokenizar, partirEnFrases, trocear, tramos, TraductorNos, LIMITE_PIEZAS,
} from '../frontend/src/traductor/nos'
import {
  textosDeTutoria, pendientesDeTraducir, conTraduccion, darPorRevisada, volverAlOriginal, traducirTexto, MOTOR_NOS,
} from '../frontend/src/traductor/tutoria'
import { normalizarTutoria } from '../frontend/src/db/tutorias'
import type { Tutoria } from '../frontend/src/db/localDb'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}
const F = 'pruebas/fixtures/traductor/'
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

console.log('1. Las mismas piezas que el motor de referencia')
{
  const esperado: { linea: string; tokens: string[]; piezas: string[] }[] = JSON.parse(readFileSync(F + 'esperado.json', 'utf8'))
  const bpe = new BPE(readFileSync(F + 'es.recortado.code', 'utf8'))
  const malTokens = esperado.filter(e => !igual(tokenizar(e.linea), e.tokens))
  ok(malTokens.length === 0, `el tokenizador coincide en las ${esperado.length} líneas (casos raros y actas)`, malTokens[0]?.linea ?? '')
  const malPiezas = esperado.filter(e => !igual(bpe.aplicar(tokenizar(e.linea)), e.piezas))
  ok(malPiezas.length === 0, 'y el BPE parte cada palabra igual', malPiezas[0]?.linea ?? '')
  ok(igual(tokenizar('La nota es 7,25 y hay 1.250 puntos...'), ['La', 'nota', 'es', '7,25', 'y', 'hay', '1.250', 'puntos', '...']),
    'los decimales y los puntos suspensivos no se rompen')
  ok(destokenizar('Acór@@ dase que ( si pode ) virá , ¿ non ?') === 'Acórdase que (si pode) virá, ¿non?', 'al pegar las piezas la puntuación vuelve a su sitio')
  let rechaza = false
  try { new BPE('e n\ne r\n') } catch { rechaza = true }
  ok(rechaza, 'unos códigos sin su cabecera de versión se rechazan')
}

console.log('2. Párrafos largos: por frases y sin perder nada')
{
  const p = 'La tutora informa de la evolución. ¿Hay acuerdo? Sí: se revisará el 3 de marzo. El Sr. Pérez asistirá… Después se verá.'
  const frases = partirEnFrases(p)
  ok(frases.join('') === p, 'las frases, juntas, son el párrafo entero')
  ok(frases.length === 5 && frases[1] === '¿Hay acuerdo? ' && frases[3] === 'El Sr. Pérez asistirá… ', 'corta tras punto, interrogación y puntos suspensivos, no tras «Sr.»', JSON.stringify(frases))
  ok(partirEnFrases('Asiste D. Luis Rial. Firma Dña. Ana.').length === 2, 'ni tras una inicial o «Dña.»')
  ok(partirEnFrases('Acude a las 9.30 h con el 5.º curso y obtiene un 6,5.').length === 1, 'un punto dentro de una cifra o de «5.º curso» no corta')
  ok(partirEnFrases('Dijo «vale.» Y se fue.').length === 2 && partirEnFrases('Dijo «vale.» Y se fue.')[0] === 'Dijo «vale.» ', 'el cierre de comillas va con su frase')
  const palabras = (t: string) => t.trim().split(/\s+/).filter(Boolean).length
  ok(igual(trocear('Una frase corta.', palabras, 5), ['Una frase corta.']), 'una frase que cabe va entera')
  ok(trocear('Le cuesta resumir. Lee despacio. La familia ayuda en casa.', palabras).length === 3, 'un párrafo que cabe se parte igual por frases: juntas, el modelo se come alguna')
  const largo = 'Uno dos tres cuatro. Cinco seis. Siete ocho nueve diez once doce trece. Fin.'
  const trozos = trocear(largo, palabras, 6)
  ok(trozos.join('') === largo && trozos.every(t => palabras(t) <= 6), 'lo que no cabe se parte en trozos que caben, sin perder texto', JSON.stringify(trozos))
  ok(trozos[0] === 'Uno dos tres cuatro. ' && trozos[1] === 'Cinco seis. ', 'y no junta frases')
  ok(LIMITE_PIEZAS === 150, 'el límite es el del entrenamiento del modelo: 150 piezas')
}

console.log('3. Lo que el modelo no conoce')
{
  const conocidas = new Set(['fue', 'muy', 'bien', 'y', 'se', 'repi@@', 'te'])
  const piezasDe = (t: string) => t === 'repite' ? ['repi@@', 'te'] : t === 'café★' ? ['café@@', '★'] : [t]
  const r = tramos(['fue', 'muy', 'bien', '★', 'y', 'se', 'repite', 'café★'], piezasDe, p => conocidas.has(p))
  ok(igual(r, [{ piezas: ['fue', 'muy', 'bien'] }, { literal: '★' }, { piezas: ['y', 'se', 'repi@@', 'te'] }, { literal: 'café★' }]),
    'un símbolo desconocido no pasa por el modelo: se traduce lo de antes y lo de después', JSON.stringify(r))
  ok(igual(tramos(['fue', 'bien'], piezasDe, p => conocidas.has(p)), [{ piezas: ['fue', 'bien'] }]), 'sin nada raro, un solo tramo: la frase entera')
  ok(igual(tramos(['★', '★'], piezasDe, p => conocidas.has(p)), [{ literal: '★' }, { literal: '★' }]) && tramos([], piezasDe, () => true).length === 0, 'y solo símbolos, o nada, no pide traducir nada')
}

{
  // Códigos de juguete: «rev»+«is» y «revis»+«amos» forman «revisamos», que no está en el vocabulario
  const bpe = new BPE('#version: 0.2\nr e\nre v\ni s\nrev is\na m\no s</w>\nam os</w>\nrevis amos</w>\n')
  const voc = new Set(['revis@@', 'amos', 'r@@', 'e@@'])
  const conocida = (p: string) => voc.has(p)
  ok(igual(bpe.aplicar(['revisamos']), ['revisamos']), 'el BPE, solo, deja «revisamos» en una pieza')
  ok(igual(bpe.conVocabulario('revisamos', conocida), ['revis@@', 'amos']), 'con el vocabulario se escribe con las piezas que el modelo conoce')
  ok(igual(bpe.conVocabulario('★', conocida), ['★']) && igual(bpe.conVocabulario('revisamos★', conocida), bpe.aplicar(['revisamos★'])), 'un símbolo sigue siendo desconocido, y la palabra que lo lleva, entera')
  ok(igual(bpe.conVocabulario('revisamos', () => true), ['revisamos']), 'y una palabra que ya conoce no se toca')
}

console.log('4. Qué se traduce de una tutoría')
const tut = (extra: Partial<Tutoria> = {}): Tutoria => ({
  id: 1, grupo_id: 1, fecha: '2026-12-01T16:00', tipo: 'familia', modalidad: 'presencial', alumnos: [10],
  asistentes: [{ nombre: 'Marta Iglesias Couto', rol: 'madre' }, { nombre: 'Xoán Rial', rol: '' }],
  orden_dia: [{ texto: 'Evolución del trimestre', tratado: true }],
  apartados: [{ clave: 'temas', titulo: 'Temas tratados', texto: 'Mejora en lectura.\nLe cuesta resumir.' }, { clave: 'obs', titulo: 'Observaciones', texto: '' }],
  acuerdos: [{ clave: 'a1', texto: 'Revisar la agenda cada viernes', responsable: 'La familia', estado: 'pendiente', nota_revision: null }],
  proxima_cita_nota: 'Revisar los acuerdos',
  formato: { titulo: 'Acta', idioma: 'gl', campos: [
    { clave: 'lugar', rotulo: 'Lugar', tipo: 'texto' }, { clave: 'hora', rotulo: 'Hora', tipo: 'hora' },
    { clave: 'via', rotulo: 'Vía', tipo: 'opciones', opciones: ['Presencial', 'Teléfono'] },
  ] } as any,
  campos: { lugar: 'Aula de sexto', hora: '16:00', via: 'Presencial' },
  updated_at: '2026-12-01T16:00:00Z', deleted_at: null, ...extra,
})
{
  const rutas = textosDeTutoria(tut()).map(x => x.ruta)
  ok(igual(rutas, ['campo:lugar', 'rol:0', 'orden:0', 'apartado:temas', 'acuerdo:a1', 'responsable:a1', 'proxima']),
    'apartados, acuerdos, orden del día, relación del asistente, campo de texto y próxima cita', rutas.join(' · '))
  ok(!rutas.some(r => r === 'campo:hora' || r === 'campo:via' || r === 'apartado:obs'), 'ni la hora, ni una casilla de opciones, ni un apartado vacío')
  ok(!textosDeTutoria(tut()).some(x => /Iglesias|Xoán/.test(x.texto)), 'los nombres de los asistentes no pasan por el traductor')
  const sesion = tut({ tipo: 'evaluacion', valoraciones: [{ alumno_id: 10, texto: 'Progresa bien.' }] })
  ok(textosDeTutoria(sesion).some(x => x.ruta === 'valoracion:10'), 'en una sesión de evaluación, la valoración de cada alumno')
}

console.log('5. Traducir, revisar y volver')
{
  const t0 = tut()
  const mayus = Object.fromEntries(textosDeTutoria(t0).map(x => [x.ruta, 'GL ' + x.texto]))
  const t1 = conTraduccion(t0, mayus, '2026-12-07T10:00:00.000Z')
  ok(t1.apartados[0].texto === 'GL Mejora en lectura.\nLe cuesta resumir.' && t1.acuerdos[0].texto === 'GL Revisar la agenda cada viernes'
    && t1.acuerdos[0].responsable === 'GL La familia' && t1.orden_dia[0].texto === 'GL Evolución del trimestre'
    && t1.asistentes[0].rol === 'GL madre' && t1.campos?.lugar === 'GL Aula de sexto' && t1.proxima_cita_nota === 'GL Revisar los acuerdos',
    'cada texto queda con su traducción')
  ok(t1.asistentes[0].nombre === 'Marta Iglesias Couto' && t1.campos?.hora === '16:00' && t1.campos?.via === 'Presencial' && t1.acuerdos[0].estado === 'pendiente',
    'y nombres, hora, casillas y estado, como estaban')
  ok(t1.traduccion?.motor === MOTOR_NOS && t1.traduccion.revisada === false && t1.traduccion.idioma === 'gl' && t1.traduccion.fecha === '2026-12-07T10:00:00.000Z',
    'la tutoría queda marcada como traducción sin revisar, con su motor y su fecha')
  ok(t1.traduccion?.original['apartado:temas'] === 'Mejora en lectura.\nLe cuesta resumir.' && Object.keys(t1.traduccion.original).length === 7,
    'y guarda el castellano de cada texto')
  ok(t0.apartados[0].texto === 'Mejora en lectura.\nLe cuesta resumir.' && !t0.traduccion, 'sin tocar la tutoría de partida')
  ok(pendientesDeTraducir(t0).length === 7 && pendientesDeTraducir(t1).length === 0, 'una tutoría traducida no tiene nada pendiente')

  const t2 = { ...t1, acuerdos: [...t1.acuerdos, { clave: 'a2', texto: 'Leer quince minutos cada noche', responsable: '', estado: 'pendiente' as const }] }
  ok(igual(pendientesDeTraducir(t2).map(x => x.ruta), ['acuerdo:a2']), 'lo escrito después es lo único que queda por traducir')
  const t3 = conTraduccion(darPorRevisada(t2), { 'acuerdo:a2': 'GL Leer quince minutos cada noche', 'apartado:temas': 'OTRA VEZ' }, '2026-12-08T09:00:00.000Z')
  ok(t3.traduccion?.original['apartado:temas'] === 'Mejora en lectura.\nLe cuesta resumir.', 'el castellano guardado no se pisa con el galego al traducir de nuevo')
  ok(t3.traduccion?.revisada === false && t3.traduccion.original['acuerdo:a2'] === 'Leer quince minutos cada noche', 'y traducir algo nuevo la deja otra vez sin revisar')
  ok(darPorRevisada(t1).traduccion?.revisada === true && !!darPorRevisada(t1).traduccion?.original['proxima'], '«Revisada» quita el aviso pero no la marca ni el castellano')

  const corregida = { ...t3, apartados: t3.apartados.map(a => a.clave === 'temas' ? { ...a, texto: 'Corregido a man.' } : a) }
  const vuelta = volverAlOriginal(corregida)
  ok(igual(textosDeTutoria(vuelta), [...textosDeTutoria(t0), { ruta: 'acuerdo:a2', texto: 'Leer quince minutos cada noche' }].sort((a, b) => textosDeTutoria(vuelta).findIndex(x => x.ruta === a.ruta) - textosDeTutoria(vuelta).findIndex(x => x.ruta === b.ruta)))
    && vuelta.traduccion === null, 'volver recupera el castellano de todo y quita la marca')
  const sinAcuerdo = volverAlOriginal({ ...t1, acuerdos: [] })
  ok(sinAcuerdo.acuerdos.length === 0 && sinAcuerdo.apartados[0].texto === 'Mejora en lectura.\nLe cuesta resumir.', 'un texto que ya no existe no reaparece al volver')
  ok(conTraduccion(t0, {}, 'x') === t0 && conTraduccion(t0, { 'apartado:nada': 'x', 'apartado:temas': '  ' }, 'x') === t0, 'sin nada traducido no se marca')

  const guardada = normalizarTutoria(t1)
  ok(guardada.traduccion?.revisada === false && guardada.traduccion.original['acuerdo:a1'] === 'Revisar la agenda cada viernes', 'la marca sobrevive a guardar')
  ok(normalizarTutoria({ ...t0, traduccion: { original: {} } as any }).traduccion === null && normalizarTutoria({ ...t0, traduccion: 'x' as any }).traduccion === null,
    'y algo que no es una traducción no se guarda como tal')
  ok(!('traduccion' in normalizarTutoria(t0)), 'una tutoría sin traducir no gana el campo')
}

console.log('6. Un texto de varias líneas')
{
  const pedidas: string[] = []
  const r = await traducirTexto('  - Hace las tareas.\n\n---\n3\nLee cada noche  ', async l => { pedidas.push(l); return { texto: l.toUpperCase(), desconocidas: l.includes('Lee') ? 2 : 0 } })
  ok(r.texto === '  - HACE LAS TAREAS.\n\n---\n3\nLEE CADA NOCHE  ', 'conserva saltos, sangría y líneas sin letras', JSON.stringify(r.texto))
  ok(igual(pedidas, ['- Hace las tareas.', 'Lee cada noche']) && r.desconocidas === 2, 'al motor solo le llegan las líneas con texto, sin sus espacios')
  const vacio = await traducirTexto('Hola', async () => ({ texto: '', desconocidas: 0 }))
  ok(vacio.texto === 'Hola', 'si el motor no devuelve nada, la línea se queda como estaba')
}

console.log('7. Con el modelo de verdad')
{
  const carpeta = process.env.MICLASE_TRADUCTOR_DIR || 'traductor'
  if (!existsSync(join(carpeta, 'manifiesto.json'))) {
    console.log(`  · sin modelo en ${carpeta}: no se traduce (en el CI es lo normal)`)
  } else {
    const ort = createRequire(join(process.cwd(), 'frontend/'))('onnxruntime-web')
    ort.env.wasm.numThreads = 1
    const leer = (n: string) => readFileSync(join(carpeta, n))
    const t = await TraductorNos.crear(ort, {
      codificador: leer('codificador.onnx'), decodificador: leer('decodificador.onnx'),
      fuente: JSON.parse(leer('source_vocabulary.json').toString('utf8')),
      destino: JSON.parse(leer('target_vocabulary.json').toString('utf8')),
      codigosBPE: leer('es.code').toString('utf8'),
    }, { beam: 2 })
    const es = readFileSync(F + 'actas.es.txt', 'utf8').trim().split('\n')
    const gl = readFileSync(F + 'actas.gl.txt', 'utf8').trim().split('\n')
    const distintas: string[] = []
    for (let i = 0; i < es.length; i++) {
      const r = await t.traducir(es[i].trim())
      if (r.texto !== gl[i].trim()) distintas.push(`${i + 1}: ${r.texto}`)
    }
    ok(distintas.length === 0, `las ${es.length} actas inventadas salen como en la referencia de Nós completo`, distintas[0] ?? '')
    const raro = await t.traducir('La reunión fue muy bien ★ y se acuerda repetirla.')
    ok(raro.texto === 'A reunión foi moi ben ★ e acórdase repetila.' && raro.desconocidas === 1, 'un símbolo que el modelo no conoce se queda en su sitio y no se inventa nada', raro.texto)
    for (const [es, gl] of [
      ['Revisamos los acuerdos del trimestre anterior.', 'Revisamos os acordos do trimestre anterior.'],
      ['Revisamos los acuerdos. Quedamos en vernos en febrero. La familia está conforme.', 'Revisamos os acordos. Quedamos en vernos en febreiro. A familia está conforme.'],
      ['Le cuesta resumir. Lee despacio. La familia ayuda en casa.', 'Cústalle resumir. Le devagar. A familia axuda na casa.'],
    ]) {
      const r = await t.traducir(es)
      ok(r.texto === gl && r.desconocidas === 0, `«${es}» sale entero y sin avisos`, r.texto)
    }
    const lista = await t.traducir('1. Revisar la agenda.')
    ok(lista.texto.startsWith('1. ') && /axenda/.test(lista.texto), 'el número de un punto de una lista se queda delante', lista.texto)
    const largo = Array.from({ length: 12 }, (_, i) => `En la reunión número ${i + 1} la familia y la tutora revisan los acuerdos del trimestre anterior y proponen otros nuevos.`).join(' ')
    const rl = await t.traducir(largo)
    ok(t.piezas(largo).length > LIMITE_PIEZAS && (rl.texto.match(/reunión número/g) ?? []).length === 12 && rl.texto.includes('número 12'),
      'un párrafo de más de 150 piezas se traduce entero, por frases', `${t.piezas(largo).length} piezas`)
  }
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
