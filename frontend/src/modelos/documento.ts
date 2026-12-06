/**
 * Del documento de un centro a una propuesta de modelo de acta. Puro.
 *
 * `docx.ts` y `odt.ts` leen el fichero y lo dejan en una forma común
 * (`DocumentoLeido`: párrafos y tablas en su orden, el pie, la imagen de la
 * cabecera, los tipos de letra); aquí se decide qué es cada cosa:
 *
 * - el primer párrafo con texto es el **título** (el curso «2026-2027» pasa
 *   a ser `{curso}`);
 * - una tabla de dos o más columnas con el rótulo a la izquierda da los
 *   **campos** de la cabecera; una celda «Rótulo: valor» también es un campo;
 * - un párrafo corto seguido de una caja (tabla de una columna), o una caja
 *   cuya primera fila es un título, es un **apartado** —o los acuerdos, los
 *   asistentes o las valoraciones por alumno, si se llama así—;
 * - las celdas cortas del final son los **firmantes**.
 *
 * Es una PROPUESTA: acierta con los modelos corporativos de Galicia que se
 * han probado y fallará con otros. Por eso nunca se guarda sin que el docente
 * la revise (`RevisarModeloCentro`), y cada duda va en `avisos`.
 * Se prueba en `pruebas/modelo-documento.test.ts` con documentos inventados.
 */
import type { ModeloTutoria, CampoActa, FormatoActa } from '../db/localDb'
import { normalizarFormato, cursoEscolarDe } from '../db/modeloCentro'
import { APARTADO_GENERAL } from '../db/tutorias'

export type Celda = { texto: string; negrita: boolean }
export type Bloque =
  | { tipo: 'parrafo'; texto: string; negrita: boolean; color?: string }
  | { tipo: 'tabla'; filas: Celda[][] }

export type DocumentoLeido = {
  bloques: Bloque[]
  /** Texto del pie de página, si lo hay. */
  pie?: string
  /** Nombres de los tipos de letra que declara el documento. */
  fuentes: string[]
  /** Los colores de texto que usa, 'rrggbb', con repeticiones (el más usado suele ser el del centro). */
  colores?: string[]
  /** La imagen de la cabecera de página (logos y nombre del centro), en bruto. */
  cabecera?: { mime: string; bytes: Uint8Array }
}

export type Propuesta = {
  modelo: Omit<ModeloTutoria, 'id' | 'updated_at' | 'deleted_at' | 'created_at'>
  avisos: string[]
}

const limpio = (s: string) => s.replace(/[ \t]/g, ' ').replace(/ +/g, ' ').trim()
const sinDosPuntos = (s: string) => limpio(s).replace(/\s*:\s*$/, '')
// Las casillas de un formulario (vacías o marcadas), por su código: no son texto de la interfaz
const CASILLA = /[\u2610\u2611\u2612\u25a1\u25a2\u25fb\u274f\u2751]/
const CURSO = /\b(20\d\d)\s*[-–/ ]\s*(20\d\d)\b/

const esAcuerdos = (t: string) => /\bac[ou]r?[de]?[rd]?os?\b|acuerdos?|acordos?/i.test(t) && t.length < 40
const esAsistentes = (t: string) => /asistent|profesorado/i.test(t)
const esValoraciones = (t: string) => /individual/i.test(t) && /valoraci|alumn/i.test(t)
const esFirma = (t: string) => /titor|tutor|mestr|maestr|director|xefatur|jefatur|orientador|secretari|asinado|firmado|^o\/a\b|^el\/la\b/i.test(t)

/** De qué dato de la tutoría sale un campo, por su rótulo (castellano y galego). */
export function origenPorRotulo(rotulo: string): Pick<CampoActa, 'origen' | 'sugerir' | 'tipo'> {
  const r = rotulo.toLowerCase()
  if (/n\.?\s?[ºo°]\s*(de |da )?(reuni|sesi)/.test(r) || /^n[úu]mero de (reuni|sesi)/.test(r)) return { tipo: 'texto', sugerir: 'numero_reunion' }
  if (/hora (de )?(inicio|comezo|comienzo)/.test(r)) return { tipo: 'hora', origen: 'hora' }
  if (/hora (de )?(remate|fin|final|t[eé]rmino|finalizaci)/.test(r)) return { tipo: 'hora' }
  if (/^(data|fecha|d[ií]a)$/.test(r)) return { tipo: 'texto', origen: 'fecha' }
  if (/asistent|profesorado/.test(r)) return { tipo: 'texto_largo', origen: 'asistentes' }
  if (/familia|alumn|convocad/.test(r)) return { tipo: 'texto', origen: 'alumnado' }
  if (/^nivel$|^curso$/.test(r)) return { tipo: 'texto', origen: 'nivel' }
  if (/^(grupo|clase|aula)$/.test(r)) return { tipo: 'texto', origen: 'clase' }
  if (/^(avaliaci[oó]n|evaluaci[oó]n)$/.test(r)) return { tipo: 'texto', origen: 'evaluacion' }
  if (/curso (acad[eé]mico|escolar)/.test(r)) return { tipo: 'texto', origen: 'curso' }
  if (/prop[oó]sito|motivo|observaci/.test(r)) return { tipo: 'texto_largo' }
  return { tipo: 'texto' }
}

/** Las partes de una celda de valor: «Ordinaria [ ] Urxente [ ]» o «Data   Hora inicio   Hora remate». */
function subcampos(texto: string): Partial<CampoActa>[] {
  const t = texto.replace(/ |\t/g, ' ')
  if (CASILLA.test(t)) {
    const opciones = t.split(CASILLA).map(limpio).filter(Boolean)
    return opciones.length >= 2 ? [{ rotulo: opciones.join(' / '), tipo: 'opciones', opciones }] : []
  }
  const trozos = t.split(/ {3,}/).map(limpio).filter(Boolean)
  return trozos.length >= 2 && trozos.every(x => x.length <= 30)
    ? trozos.map(rotulo => ({ rotulo, ...origenPorRotulo(rotulo) }))
    : []
}

/** Una celda «Rótulo: valor de partida» (o solo «Rótulo:»). */
function rotuloConValor(texto: string): { rotulo: string; valor: string } | null {
  const m = /^([^:]{2,40}):\s*(.*)$/.exec(limpio(texto))
  return m ? { rotulo: limpio(m[1]), valor: limpio(m[2]) } : null
}

/**
 * El valor de partida de un campo: se descarta lo que es un hueco del
 * formulario («º», «/10/2026») y lo que la tutoría ya sabe.
 */
function inicialUtil(valor: string, campo: Partial<CampoActa>): string | undefined {
  const v = limpio(valor)
  if (!v || campo.origen || !/[a-záéíóúñ]{3}/i.test(v)) return undefined
  return v
}

export function proponerModelo(doc: DocumentoLeido, nombreFichero = ''): Propuesta {
  const avisos: string[] = []
  const bloques = doc.bloques.filter(b => b.tipo === 'tabla' || limpio(b.texto).replace(/^[.\-–_]+$/, ''))
  const todoElTexto = bloques.map(b => b.tipo === 'parrafo' ? b.texto : b.filas.flat().map(c => c.texto).join(' ')).join(' ')

  // Título: el primer párrafo con texto
  const iTitulo = bloques.findIndex(b => b.tipo === 'parrafo')
  const parrafoTitulo = iTitulo >= 0 ? bloques[iTitulo] as Extract<Bloque, { tipo: 'parrafo' }> : null
  let titulo = parrafoTitulo ? limpio(parrafoTitulo.texto) : ''
  if (!titulo) avisos.push('No se ha encontrado el título del acta: escríbelo.')
  titulo = CURSO.test(titulo) ? titulo.replace(CURSO, '{curso}') : titulo
  const esEvaluacion = /avaliaci|evaluaci/i.test(titulo)
  const idioma: FormatoActa['idioma'] = /\b(titor|titoría|acordos?|avaliación|rexistro|mestre|remate|xeral|reunións?|asinado|profesorado asistente que incide)\b/i.test(todoElTexto) ? 'gl' : 'es'

  const campos: Partial<CampoActa>[] = []
  const apartados: { clave: string; titulo: string; texto: string }[] = []
  const rotulos: Record<string, string> = {}
  let firmantes: string[] = []
  let localidad = ''
  const anadirCampo = (c: Partial<CampoActa>, junto: boolean) => campos.push({ ...c, ...(junto ? { junto: true } : {}) })

  /** Un título de caja: apartado propio, o una de las partes fijas del acta. */
  const titular = (bruto: string, ayuda = '') => {
    const t = sinDosPuntos(bruto)
    if (!t) return
    const fija = esValoraciones(t) ? 'valoraciones' : esAcuerdos(t) ? 'acuerdos' : esAsistentes(t) ? 'asistentes' : null
    if (fija) {
      rotulos[fija] = limpio(bruto)
      if (ayuda) rotulos[`${fija}_ayuda`] = limpio(ayuda)
      return
    }
    const general = esEvaluacion && /xeral|general/i.test(t) && !apartados.some(a => a.clave === APARTADO_GENERAL)
    apartados.push({ clave: general ? APARTADO_GENERAL : `ap${apartados.length + 1}`, titulo: limpio(bruto), texto: '' })
  }

  let pendiente = ''   // un párrafo corto que puede ser el título de la caja que viene
  const cerrarPendiente = () => {
    if (!pendiente) return
    const m = /^([A-ZÁÉÍÓÚÑ][\wáéíóúñü. ]{2,40}),\s+(?:a\s+)?(?:\d{0,2}\s*)?de\s+\w*/.exec(pendiente)
    if (m) localidad = limpio(m[1])
    else if (esFirma(pendiente) && pendiente.length < 60) firmantes.push(pendiente)
    pendiente = ''
  }

  bloques.forEach((b, i) => {
    if (i === iTitulo) return
    if (b.tipo === 'parrafo') {
      cerrarPendiente()
      const t = limpio(b.texto)
      if (/^curso (acad[eé]mico|escolar)\b/i.test(t) && CURSO.test(t)) { if (!titulo.includes('{curso}')) titulo = `${titulo}. ${t.replace(CURSO, '{curso}')}`; return }
      if (/^continuaci[oó]n\b/i.test(t) || t === sinDosPuntos(titulo) || t.toLowerCase() === (parrafoTitulo ? limpio(parrafoTitulo.texto).toLowerCase() : '')) return
      if (t.length <= 80) pendiente = t
      return
    }
    const filas = b.filas.map(f => f.map(c => ({ ...c, texto: c.texto.replace(/ /g, ' ') }))).filter(f => f.length)
    if (!filas.length) return
    const columnas = Math.max(...filas.map(f => f.length))

    // Caja de una columna: un apartado. Su título es el párrafo de antes o su primera fila.
    if (columnas === 1) {
      const textos = filas.map(f => limpio(f[0].texto))
      // Una caja que empieza por su propio título («1 VALORACIÓN XERAL DO
      // GRUPO») no toma el del párrafo de antes, que es el de la sección.
      const propio = !!textos[0] && textos[0].length <= 80
        && (/^\d+[\s.)]/.test(textos[0]) || textos[0] === textos[0].toUpperCase() || filas[0][0].negrita)
      if (pendiente && !esFirma(pendiente) && !propio) { titular(pendiente, textos.find(Boolean)); pendiente = ''; return }
      if (propio) pendiente = ''
      cerrarPendiente()
      if (textos[0]) titular(textos[0], textos.slice(1).find(Boolean))
      return
    }

    // Firmantes: filas de celdas cortas sin valor al lado, al final de una caja
    // «Titor/a | (hueco)» en la tabla de campos es un campo, no una firma: una
    // fila suelta solo firma si toda la tabla son firmas y cajas vacías, o si
    // trae dos firmantes o más.
    const posible = (f: Celda[]) => { const t = f.map(c => limpio(c.texto)).filter(Boolean); return t.length >= 1 && t.every(x => x.length < 50 && esFirma(x)) ? t : null }
    const soloFirmas = filas.every(f => posible(f) || f.every(c => !limpio(c.texto)))
    const firma = (f: Celda[]) => { const t = posible(f); return t && (soloFirmas || t.length >= 2) ? t : null }
    const deFirmas = filas.map(firma)
    if (deFirmas.some(Boolean)) {
      // La caja que precede a las firmas dentro de la misma tabla (los acuerdos)
      if (pendiente) { titular(pendiente); pendiente = '' }
      firmantes.push(...deFirmas.flatMap(x => x ?? []))
      if (deFirmas.every((x, k) => x || filas[k].every(c => !limpio(c.texto)))) return
    }
    if (pendiente) cerrarPendiente()

    // Tabla de campos
    for (const fila of filas) {
      if (firma(fila)) continue
      const celdas = fila.map(c => c.texto)
      const pares = celdas.map(rotuloConValor)
      if (pares.filter(Boolean).length >= 2 || (pares[0] && celdas.slice(1).every(c => !limpio(c)))) {
        // «Nivel: º | Grupo: | Data: /10/2026»: cada celda es un campo
        let primero = true
        for (const par of pares) {
          if (!par) continue
          const campo: Partial<CampoActa> = { rotulo: par.rotulo, ...origenPorRotulo(par.rotulo) }
          const inicial = inicialUtil(par.valor, campo)
          anadirCampo({ ...campo, ...(inicial ? { inicial } : {}) }, !primero)
          primero = false
        }
        continue
      }
      const rotulo = sinDosPuntos(celdas[0])
      if (!rotulo) continue
      const valor = celdas.slice(1).join('   ')
      const partes = subcampos(valor)
      const campo: Partial<CampoActa> = { rotulo, ...origenPorRotulo(rotulo) }
      const inicial = partes.length ? undefined : inicialUtil(valor, campo)
      anadirCampo({ ...campo, ...(inicial ? { inicial } : {}) }, false)
      for (const p of partes) anadirCampo(p, true)
    }
  })
  cerrarPendiente()

  firmantes = [...new Set(firmantes.map(limpio).filter(Boolean))]
  if (!campos.length) avisos.push('No se han encontrado los campos de la cabecera (una tabla con el rótulo a la izquierda): añádelos a mano.')
  if (!apartados.length && !esEvaluacion) avisos.push('No se han encontrado apartados de texto: añádelos a mano.')
  if (!firmantes.length) avisos.push('No se ha encontrado quién firma: el acta llevará solo la firma del tutor o tutora.')
  if (esEvaluacion && !rotulos.valoraciones) avisos.push('No se ha encontrado el apartado de valoraciones por alumno: el acta lo llevará con su nombre por defecto.')
  if (!doc.cabecera) avisos.push('El documento no trae imagen en la cabecera: el acta saldrá sin los logos del centro.')

  const pie = limpio((doc.pie ?? '').replace(/p[áa][xg]\.?\s*\d*\s*\/?\s*\d*/i, ''))
  // El color del centro: el del título si no es un gris; si no, el más usado que no lo sea
  const conTono = (c: string) => { const [r, g, b] = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) > 40 }
  const cuenta = new Map<string, number>()
  for (const c of doc.colores ?? []) if (conTono(c)) cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
  const color = parrafoTitulo?.color && conTono(parrafoTitulo.color) ? parrafoTitulo.color
    : [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const formato = normalizarFormato({
    titulo: titulo || 'Acta', idioma, campos, firmantes, rotulos,
    ...(color ? { color: `#${color}` } : {}),
    ...(pie ? { pie } : {}),
    ...(localidad ? { localidad } : {}),
    ...(doc.fuentes.some(f => /^xunta sans$/i.test(f.trim())) ? { tipografia: 'xunta-sans' } : {}),
  })

  const nombreDelTitulo = limpio(titulo.replace(/[.,]?\s*(curso( acad[eé]mico| escolar)?)?\s*\{curso\}/i, ''))
  const nombre = nombreDelTitulo
    ? nombreDelTitulo[0].toUpperCase() + nombreDelTitulo.slice(1).toLowerCase()
    : nombreFichero.replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ') || 'Acta de centro'

  return {
    modelo: {
      nombre, tipo: esEvaluacion ? 'evaluacion' : 'familia', modalidad: 'presencial',
      orden_dia: [], apartados, con_seguimiento: false,
      formato, identidad: null,
    },
    avisos,
  }
}

/** Solo para las pruebas y los mensajes: el curso de hoy, como saldrá en el título. */
export const tituloDeHoy = (titulo: string, fecha: string) => titulo.replace(/\{curso\}/g, cursoEscolarDe(fecha))
