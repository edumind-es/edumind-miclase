/**
 * Lee un `.odt` (LibreOffice, OpenOffice) y lo deja como `DocumentoLeido`,
 * igual que `docx.ts` con un `.docx`: párrafos y tablas del cuerpo en su
 * orden, el pie, la imagen de la cabecera y los tipos de letra. Sin
 * dependencias: un `.odt` es un ZIP con `content.xml` y `styles.xml`.
 *
 * Todo ocurre en el dispositivo. La negrita y el color están en los estilos
 * automáticos, así que primero se leen estos y después el texto.
 */
import type { ZipAbierto } from '../ia/xlsxMinimo'
import type { Bloque, Celda, DocumentoLeido } from './documento'

const desescapar = (s: string) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

type Estilos = { negrita: Set<string>; color: Map<string, string> }

/** Qué estilos van en negrita y cuáles llevan color. */
function estilosDe(xml: string, e: Estilos = { negrita: new Set(), color: new Map() }): Estilos {
  for (const m of xml.matchAll(/<style:style\b[^>]*style:name="([^"]+)"[^>]*>([\s\S]*?)<\/style:style>/g)) {
    if (/fo:font-weight="bold"/.test(m[2])) e.negrita.add(m[1])
    const color = /fo:color="#([0-9A-Fa-f]{6})"/.exec(m[2])?.[1]
    if (color) e.color.set(m[1], color.toLowerCase())
  }
  return e
}

/** El texto de un párrafo, sin etiquetas: espacios repetidos, tabuladores y saltos como espacios. */
function texto(xml: string): string {
  return desescapar(xml
    .replace(/<text:s\b[^>]*text:c="(\d+)"[^>]*\/>/g, (_, n) => ' '.repeat(Number(n)))
    .replace(/<text:s\b[^>]*\/>/g, ' ')
    .replace(/<text:tab\b[^>]*\/>|<text:line-break\b[^>]*\/>/g, '   ')
    .replace(/<draw:frame\b[\s\S]*?<\/draw:frame>/g, '')
    .replace(/<[^>]+>/g, ''))
}

const estilosUsados = (xml: string) => [...xml.matchAll(/text:style-name="([^"]+)"/g)].map(m => m[1])

function parrafos(xml: string): string[] {
  return [...xml.matchAll(/<text:(p|h)\b[^>]*>[\s\S]*?<\/text:\1>|<text:(?:p|h)\b[^>]*\/>/g)].map(m => m[0])
}

function celdaDe(xml: string, e: Estilos): Celda {
  const ps = parrafos(xml).filter(p => texto(p).trim())
  return { texto: ps.map(texto).join('\n'), negrita: ps.some(p => estilosUsados(p).some(s => e.negrita.has(s))) }
}

/** Los bloques del cuerpo, en orden. Una tabla dentro de otra se lee como texto de su celda. */
export function bloquesDeContentXml(xml: string, e: Estilos = estilosDe(xml)): Bloque[] {
  const cuerpo = /<office:text\b[^>]*>([\s\S]*)<\/office:text>/.exec(xml)?.[1] ?? xml
  const bloques: Bloque[] = []
  let pos = 0
  while (pos < cuerpo.length) {
    const tabla = cuerpo.indexOf('<table:table ', pos)
    const trozo = cuerpo.slice(pos, tabla < 0 ? cuerpo.length : tabla)
    for (const p of parrafos(trozo)) {
      const usados = estilosUsados(p)
      const color = usados.map(s => e.color.get(s)).find(Boolean)
      bloques.push({ tipo: 'parrafo', texto: texto(p), negrita: usados.some(s => e.negrita.has(s)), ...(color ? { color } : {}) })
    }
    if (tabla < 0) break
    let nivel = 0, fin = tabla
    for (const m of cuerpo.slice(tabla).matchAll(/<table:table |<\/table:table>/g)) {
      nivel += m[0] === '<table:table ' ? 1 : -1
      if (nivel === 0) { fin = tabla + m.index! + m[0].length; break }
    }
    if (fin === tabla) break
    const dentro = cuerpo.slice(tabla, fin)
    const filas = [...dentro.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)].map(f =>
      [...f[1].matchAll(/<table:table-cell\b[^>]*?(?:\/>|>([\s\S]*?)<\/table:table-cell>)/g)].map(c => celdaDe(c[1] ?? '', e)))
    bloques.push({ tipo: 'tabla', filas })
    pos = fin
  }
  return bloques
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function leerOdt(zip: ZipAbierto): Promise<DocumentoLeido> {
  const contenido = await zip.texto('content.xml')
  if (!contenido) throw new Error('El fichero no es un documento de texto (.odt) válido.')
  const estilosXml = await zip.texto('styles.xml') ?? ''
  const e = estilosDe(contenido, estilosDe(estilosXml))

  // Pie y cabecera de página viven en la página maestra, en styles.xml
  let pie = ''
  for (const m of estilosXml.matchAll(/<style:footer(?:-left|-first)?\b[^>]*>([\s\S]*?)<\/style:footer(?:-left|-first)?>/g)) {
    const t = parrafos(m[1]).map(texto).join(' ').trim()
    if (t.length > pie.length) pie = t
  }
  let cabecera: DocumentoLeido['cabecera']
  for (const m of estilosXml.matchAll(/<style:header(?:-left|-first)?\b[^>]*>([\s\S]*?)<\/style:header(?:-left|-first)?>/g)) {
    for (const img of m[1].matchAll(/<draw:image\b[^>]*xlink:href="([^"]+)"/g)) {
      const mime = MIME[img[1].split('.').pop()?.toLowerCase() ?? '']
      if (!mime) continue
      const bytes = await zip.bytes(img[1].replace(/^\.\//, ''))
      if (bytes && bytes.length > (cabecera?.bytes.length ?? 0)) cabecera = { mime, bytes }
    }
  }

  const fuentes = [...new Set([...(contenido + estilosXml).matchAll(/<style:font-face\b[^>]*style:name="([^"]+)"/g)].map(m => desescapar(m[1])))]
  const colores = [...contenido.matchAll(/fo:color="#([0-9A-Fa-f]{6})"/g)].map(m => m[1].toLowerCase())
  return { bloques: bloquesDeContentXml(contenido, e), pie, fuentes, colores, ...(cabecera ? { cabecera } : {}) }
}
