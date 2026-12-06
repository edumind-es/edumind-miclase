/**
 * Lee un `.docx` (Word, LibreOffice) y lo deja como `DocumentoLeido`: los
 * párrafos y las tablas del cuerpo en su orden, el texto del pie, la imagen
 * de la cabecera y los tipos de letra. Sin dependencias: un `.docx` es un ZIP
 * con XML dentro y el lector es el de `ia/xlsxMinimo.ts`.
 *
 * Todo ocurre en el dispositivo. No interpreta estilos ni campos de
 * formulario: solo texto, negrita, color, tablas (no anidadas) e imágenes.
 * El `.doc` antiguo no es un ZIP y no se puede leer: se dice en la pantalla.
 */
import type { ZipAbierto } from '../ia/xlsxMinimo'
import type { Bloque, Celda, DocumentoLeido } from './documento'

const desescapar = (s: string) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** El texto de un fragmento: sus `<w:t>`, con tabuladores y saltos como espacios. */
function texto(xml: string): string {
  let t = ''
  for (const m of xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\b[^>]*\/>|<w:sym\b[^>]*w:char="([0-9A-Fa-f]+)"[^>]*\/>/g)) {
    if (m[1] != null) t += m[1]
    else if (m[2]) t += /^F0(6F|A8|71|72)$/i.test(m[2]) ? '\u2610' : ''   // una casilla de Wingdings
    else t += '   '
  }
  return desescapar(t)
}

/** Negrita: la lleva algún trozo con texto (no `w:val="0"`). */
const negrita = (xml: string) => /<w:b(?:\s+w:val="(?:1|true|on)")?\/>/.test(xml)

function parrafos(xml: string): string[] {
  return [...xml.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g)].map(m => m[0])
}

function celdaDe(xml: string): Celda {
  const ps = parrafos(xml)
  return { texto: ps.map(texto).filter(t => t.trim()).join('\n'), negrita: ps.some(p => texto(p).trim() && negrita(p)) }
}

/** Los bloques del cuerpo, en orden. Una tabla dentro de otra se lee como texto de su celda. */
export function bloquesDeDocumentXml(xml: string): Bloque[] {
  const cuerpo = /<w:body>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? xml
  const bloques: Bloque[] = []
  let pos = 0
  while (pos < cuerpo.length) {
    const tabla = cuerpo.indexOf('<w:tbl>', pos)
    const trozo = cuerpo.slice(pos, tabla < 0 ? cuerpo.length : tabla)
    for (const p of parrafos(trozo)) {
      const color = /<w:color\b[^>]*w:val="([0-9A-Fa-f]{6})"/.exec(p)?.[1]
      bloques.push({ tipo: 'parrafo', texto: texto(p), negrita: negrita(p), ...(color ? { color: color.toLowerCase() } : {}) })
    }
    if (tabla < 0) break
    // El cierre que casa con esta tabla, contando las anidadas
    let nivel = 0, fin = tabla
    for (const m of cuerpo.slice(tabla).matchAll(/<w:tbl>|<\/w:tbl>/g)) {
      nivel += m[0] === '<w:tbl>' ? 1 : -1
      if (nivel === 0) { fin = tabla + m.index! + m[0].length; break }
    }
    if (fin === tabla) break
    const dentro = cuerpo.slice(tabla + 7, fin - 8)
    const filas = [...dentro.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map(f =>
      [...f[1].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map(c => celdaDe(c[1])))
    bloques.push({ tipo: 'tabla', filas })
    pos = fin
  }
  return bloques
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function leerDocx(zip: ZipAbierto): Promise<DocumentoLeido> {
  const documento = await zip.texto('word/document.xml')
  if (!documento) throw new Error('El fichero no es un documento de Word (.docx) válido.')

  // Pie: el más largo de los pies de página
  let pie = ''
  for (const n of zip.nombres.filter(n => /^word\/footer\d*\.xml$/.test(n))) {
    const t = parrafos(await zip.texto(n) ?? '').map(texto).join(' ').trim()
    if (t.length > pie.length) pie = t
  }

  // Cabecera: la imagen más grande de las cabeceras de página
  let cabecera: DocumentoLeido['cabecera']
  for (const n of zip.nombres.filter(n => /^word\/header\d*\.xml$/.test(n))) {
    const xml = await zip.texto(n) ?? ''
    const rels = await zip.texto(n.replace('word/', 'word/_rels/') + '.rels') ?? ''
    for (const m of xml.matchAll(/r:(?:embed|id)="([^"]+)"/g)) {
      const destino = new RegExp(`Id="${m[1]}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${m[1]}"`).exec(rels)
      const ruta = destino?.[1] ?? destino?.[2]
      const mime = MIME[(ruta ?? '').split('.').pop()?.toLowerCase() ?? '']
      if (!ruta || !mime) continue
      const bytes = await zip.bytes('word/' + ruta.replace(/^\.?\/?/, '').replace(/^word\//, ''))
      if (bytes && bytes.length > (cabecera?.bytes.length ?? 0)) cabecera = { mime, bytes }
    }
  }

  const tabla = await zip.texto('word/fontTable.xml') ?? ''
  const fuentes = [...new Set([...tabla.matchAll(/<w:font\b[^>]*w:name="([^"]+)"/g)].map(m => desescapar(m[1])))]

  const colores = [...documento.matchAll(/<w:color\b[^>]*w:val="([0-9A-Fa-f]{6})"/g)].map(m => m[1].toLowerCase())
  return { bloques: bloquesDeDocumentXml(documento), pie, fuentes, colores, ...(cabecera ? { cabecera } : {}) }
}
