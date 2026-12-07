/**
 * El acta de un modelo de centro como documento de Word (.docx), para
 * seguir editándola o archivarla donde el centro guarda sus actas. Lleva lo
 * mismo que `documentoActaCentro` y en el mismo orden: cabecera del centro,
 * título, tabla de campos, una caja por apartado, valoraciones (en una
 * sesión de evaluación), acuerdos, fecha y firmantes.
 *
 * Puro y sin dependencias: un .docx es un ZIP con XML y se escribe con
 * `zip` de `ia/xlsxMinimo.ts`. La tipografía se NOMBRA (Xunta Sans si el
 * modelo la pide), no se incrusta: si el ordenador que lo abre no la tiene,
 * Word o LibreOffice ponen la suya. Las imágenes van solo en PNG o JPEG,
 * que es lo que los dos abren seguro.
 */
import { zip } from '../ia/xlsxMinimo'
import { fechaLegible, type Tutoria } from '../db/tutorias'
import {
  normalizarFormato, normalizarIdentidad, rotulo, valoresDeCabecera, cursoEscolarDe, ayudaDe, fechaLarga,
  type CampoActa,
} from '../db/modeloCentro'
import type { ContextoActaCentro } from './actaCentro'

export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const x = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Un .docx no admite caracteres de control: uno solo lo deja ilegible
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const ANCHO = 10090            // 178 mm de caja de texto, en vigésimas de punto
const MM = 56.7                // vigésimas de punto por milímetro
const EMU_MM = 36000
const MARCADA = '☒', SIN_MARCAR = '☐'

type Imagen = { bytes: Uint8Array; ext: 'png' | 'jpeg'; ancho: number; alto: number }

/** Una imagen `data:` en PNG o JPEG, con sus medidas en píxeles; otra cosa, null. */
export function imagenDeDataURL(url: string | undefined): Imagen | null {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(url ?? '')
  if (!m) return null
  let bin: string
  try { bin = atob(m[2]) } catch { return null }
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const v = new DataView(bytes.buffer)
  if (m[1] === 'png') {
    if (bytes.length < 24) return null
    return { bytes, ext: 'png', ancho: v.getUint32(16), alto: v.getUint32(20) }
  }
  // JPEG: las medidas van en el primer segmento SOF (C0–CF salvo C4, C8 y CC)
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue }
    const marca = bytes[i + 1]
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
      return { bytes, ext: 'jpeg', alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) }
    }
    i += 2 + v.getUint16(i + 2)
  }
  return null
}

type Estilo = { b?: boolean; i?: boolean; color?: string; pt?: number }

export function actaDocx(t: Tutoria, ctx: ContextoActaCentro): Uint8Array<ArrayBuffer> {
  const formato = normalizarFormato(t.formato)
  if (!formato) throw new Error('Esta tutoría no tiene maqueta de centro')
  const identidad = normalizarIdentidad(ctx.identidad).identidad
  const color = (formato.color ?? '#1a1a1a').slice(1).toUpperCase()
  const letra = formato.tipografia === 'xunta-sans' ? 'Xunta Sans' : 'Calibri'
  const r = (clave: string) => rotulo(formato, clave)
  const curso = ctx.cursoEscolar || cursoEscolarDe(t.fecha)
  const alumnos = (t.alumnos ?? []).map(id => ctx.nombresAlumnos.get(id) ?? `Alumno ${id}`)

  // ── Piezas de WordprocessingML ──
  const tramo = (texto: string, e: Estilo = {}) => {
    const props = `<w:rPr><w:rFonts w:ascii="${letra}" w:hAnsi="${letra}" w:cs="${letra}"/>${e.b ? '<w:b/>' : ''}${e.i ? '<w:i/>' : ''}${
      e.color ? `<w:color w:val="${e.color}"/>` : ''}<w:sz w:val="${Math.round((e.pt ?? 10) * 2)}"/></w:rPr>`
    return texto.split('\n').map((linea, k) => `<w:r>${props}${k ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(linea)}</w:t></w:r>`).join('')
  }
  const parrafo = (dentro: string, o: { alinea?: 'center' | 'right'; tras?: number; junto?: boolean; borde?: boolean } = {}) =>
    `<w:p><w:pPr>${o.junto ? '<w:keepNext/>' : ''}${o.borde ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${color}"/></w:pBdr>` : ''
    }<w:spacing w:before="0" w:after="${o.tras ?? 80}"/>${o.alinea ? `<w:jc w:val="${o.alinea}"/>` : ''}</w:pPr>${dentro}</w:p>`
  const BORDE = (['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] as const)
    .map(l => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="${color}"/>`).join('')
  const celda = (dentro: string, ancho: number, o: { fondo?: boolean } = {}) =>
    `<w:tc><w:tcPr><w:tcW w:w="${Math.round(ancho)}" w:type="dxa"/>${o.fondo ? '<w:shd w:val="clear" w:color="auto" w:fill="EFEFEF"/>' : ''}</w:tcPr>${dentro || parrafo('')}</w:tc>`
  const fila = (celdas: string, altoMm = 0) =>
    `<w:tr><w:trPr><w:cantSplit/>${altoMm ? `<w:trHeight w:val="${Math.round(altoMm * MM)}" w:hRule="atLeast"/>` : ''}</w:trPr>${celdas}</w:tr>`
  const tabla = (anchos: number[], filas: string) =>
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:tblBorders>${BORDE}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${
      anchos.map(a => `<w:gridCol w:w="${Math.round(a)}"/>`).join('')}</w:tblGrid>${filas}</w:tbl>${parrafo('', { tras: 160 })}`
  const textoEnParrafos = (texto: string, e: Estilo = {}) => texto.trim().split(/\n{2,}/).map(p => parrafo(tramo(p, e))).join('')
  const lista = (items: string[]) => items.map((it, k) => parrafo(tramo(`${k + 1}. ${it}`))).join('')
  const caja = (titulo: string, dentro: string, ayuda = '') =>
    parrafo(tramo(titulo, { b: true, color, pt: 11.5 }), { junto: true, tras: 40 })
    + (ayuda ? parrafo(tramo(ayuda, { pt: 8.5, color: '555555' }), { junto: true, tras: 40 }) : '')
    + tabla([ANCHO], fila(celda(dentro, ANCHO), dentro ? 14 : 45))

  // ── Imágenes de la cabecera ──
  const imagenes: Imagen[] = []
  const dibujo = (img: Imagen, anchoMm: number) => {
    imagenes.push(img)
    const n = imagenes.length
    const cx = Math.round(anchoMm * EMU_MM), cy = Math.round(cx * img.alto / Math.max(1, img.ancho))
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Imagen ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="imagen${n}.${img.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  }
  /** Un logo, a 14 mm de alto como mucho y 55 de ancho. */
  const logo = (img: Imagen) => dibujo(img, Math.min(55, 14 * img.ancho / Math.max(1, img.alto)))

  const cuerpo: string[] = []
  const banner = imagenDeDataURL(identidad?.cabecera)
  if (banner) cuerpo.push(parrafo(dibujo(banner, 178), { tras: 200 }))
  else if (identidad) {
    const izq = imagenDeDataURL(identidad.logo_izquierda), der = imagenDeDataURL(identidad.logo_derecha)
    const nombre = tramo(identidad.nombre.toUpperCase() + (identidad.codigo ? `\n${identidad.codigo}` : ''), { color, pt: 8.5 })
    if (izq || der || identidad.nombre) {
      cuerpo.push(parrafo(`${izq ? logo(izq) + tramo('   ') : ''}${nombre}${der ? tramo('   ') + logo(der) : ''}`, { tras: 200 }))
    }
  }

  const titulo = formato.titulo.replace(/\{curso\}/g, curso)
  cuerpo.push(parrafo(tramo(titulo.toUpperCase(), { b: true, color, pt: 15 }), { alinea: 'center', tras: 240, borde: true }))

  // Tabla de campos: los marcados como `junto` comparten fila con el anterior
  const valorDe = (campo: CampoActa, valor: string) => campo.tipo === 'opciones'
    ? (campo.opciones ?? []).map(o => `${o} ${o === valor ? MARCADA : SIN_MARCAR}`).join('     ')
    : valor
  const filas: { campo: CampoActa; valor: string }[][] = []
  for (const cv of valoresDeCabecera(t, formato, { alumnos, grupo: ctx.grupo, cursoEscolar: curso, nivel: ctx.nivel })) {
    if (cv.campo.junto && filas.length) filas[filas.length - 1].push(cv)
    else filas.push([cv])
  }
  if (filas.length) {
    const ROT = 46 * MM
    cuerpo.push(tabla([ROT, ANCHO - ROT], filas.map(([primero, ...resto]) => {
      const dentro = tramo(valorDe(primero.campo, primero.valor)) + resto.map(c =>
        tramo('     ') + (c.campo.tipo === 'opciones' ? '' : tramo(`${c.campo.rotulo} `, { color: '555555' })) + tramo(valorDe(c.campo, c.valor))).join('')
      return fila(celda(parrafo(tramo(primero.campo.rotulo, { b: true })), ROT, { fondo: true }) + celda(parrafo(dentro), ANCHO - ROT))
    }).join('')))
  }

  const esSesion = t.tipo === 'evaluacion'
  if (!formato.campos.some(c => c.origen === 'asistentes') && ((t.asistentes ?? []).length || esSesion)) {
    cuerpo.push(caja(r('asistentes'), lista((t.asistentes ?? []).map(a => `${a.nombre || '—'}${a.rol ? ` (${a.rol})` : ''}`)), ayudaDe(formato, 'asistentes')))
  }
  if ((t.orden_dia ?? []).length) {
    cuerpo.push(caja(r('orden_dia'), lista(t.orden_dia.map(p => `${p.texto}${p.tratado ? '' : ` (${r('no_tratado')})`}`))))
  }
  for (const a of t.apartados ?? []) cuerpo.push(caja(a.titulo, (a.texto ?? '').trim() ? textoEnParrafos(a.texto) : ''))

  if (esSesion) {
    const textos = new Map((t.valoraciones ?? []).map(v => [v.alumno_id, v.texto]))
    const clase = [...ctx.nombresAlumnos.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
    const ayuda = ayudaDe(formato, 'valoraciones')
    const QUIEN = 46 * MM
    cuerpo.push(parrafo(tramo(r('valoraciones'), { b: true, color, pt: 11.5 }), { junto: true, tras: 40 })
      + (ayuda ? parrafo(tramo(ayuda, { pt: 8.5, color: '555555' }), { junto: true, tras: 40 }) : '')
      + tabla([QUIEN, ANCHO - QUIEN],
        fila(celda(parrafo(tramo(r('alumno'), { b: true, pt: 8.5 })), QUIEN, { fondo: true }) + celda(parrafo(tramo(r('valoracion'), { b: true, pt: 8.5 })), ANCHO - QUIEN, { fondo: true }))
        + clase.map(([id, nombre]) => {
          const texto = (textos.get(id) ?? '').trim()
          return fila(celda(parrafo(tramo(nombre, { b: true, pt: 9 })), QUIEN) + celda(texto ? textoEnParrafos(texto, { pt: 9 }) : '', ANCHO - QUIEN), texto ? 0 : 14)
        }).join('')))
  }

  if (ctx.revisados?.length) {
    cuerpo.push(caja(r('seguimiento'), lista(ctx.revisados.map(p =>
      `${p.acuerdo.texto} (${fechaLegible(p.fecha_tutoria.slice(0, 10))} · ${r(p.acuerdo.estado)})`))))
  }

  const acuerdos = t.acuerdos ?? []
  const detalle = (a: Tutoria['acuerdos'][number]) => [
    a.responsable ? `${r('responsable')}: ${a.responsable}` : '',
    a.fecha_prevista ? `${r('antes_del')} ${fechaLegible(a.fecha_prevista)}` : '',
  ].filter(Boolean).join(' · ')
  const cita = t.proxima_cita || t.proxima_cita_nota
    ? parrafo(tramo(`${r('proxima_cita')}: `, { b: true }) + tramo(`${fechaLegible(t.proxima_cita) || ''}${t.proxima_cita_nota ? ` ${t.proxima_cita_nota}` : ''}`)) : ''
  cuerpo.push(caja(r('acuerdos'),
    lista(acuerdos.map(a => `${a.texto}${detalle(a) ? ` (${detalle(a)})` : ''}`)) + cita, ayudaDe(formato, 'acuerdos')))

  if (formato.localidad) cuerpo.push(parrafo(tramo(`${formato.localidad}, ${fechaLarga(t.fecha, formato.idioma)}`), { alinea: 'right', tras: 120, junto: true }))
  const firmantes = formato.firmantes.length ? formato.firmantes : [r('tutor')]
  const anchoFirma = ANCHO / firmantes.length
  cuerpo.push(tabla(firmantes.map(() => anchoFirma),
    fila(firmantes.map(f => celda(parrafo(tramo(f, { b: true, pt: 9.5 }), { alinea: 'center' }), anchoFirma)).join(''), 24)))
  cuerpo.push(parrafo(tramo(`${formato.pie ?? titulo} · ${fechaLegible(t.fecha.slice(0, 10))}`, { pt: 8, color })))

  const margen = Math.round(16 * MM)
  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${cuerpo.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${margen}" w:right="${margen}" w:bottom="${margen}" w:left="${margen}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`

  const tipos = [...new Set(imagenes.map(i => i.ext))]
  return zip([
    { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${
      tipos.map(e => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { nombre: 'word/document.xml', texto: documento },
    { nombre: 'word/_rels/document.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${
      imagenes.map((i, k) => `<Relationship Id="rImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imagen${k + 1}.${i.ext}"/>`).join('')}</Relationships>` },
    ...imagenes.map((i, k) => ({ nombre: `word/media/imagen${k + 1}.${i.ext}`, bytes: i.bytes })),
  ])
}
