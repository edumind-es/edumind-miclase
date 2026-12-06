/**
 * Del fichero que sube el docente a una propuesta de modelo, en el aparato.
 *
 * `.docx` y `.odt` se leen (`docx.ts`, `odt.ts`) y se proponen
 * (`documento.ts`); la imagen de su cabecera pasa a `identidad.cabecera`,
 * reducida si pesa demasiado. `.doc` y `.pdf` no se leen, y se dice qué
 * hacer: el `.doc` antiguo no es un ZIP y un PDF no guarda la estructura del
 * documento. Nada sale del dispositivo.
 */
import { abrirZip } from '@/ia/xlsxMinimo'
import { LIMITE_CABECERA } from '@/db/modeloCentro'
import { leerDocx } from './docx'
import { leerOdt } from './odt'
import { proponerModelo, type Propuesta, type DocumentoLeido } from './documento'

export const EXTENSIONES_DOCUMENTO = ['.docx', '.odt'] as const

export type TipoFichero = 'modelo' | 'docx' | 'odt' | 'doc' | 'pdf' | 'otro'

export function tipoDeFichero(nombre: string): TipoFichero {
  const n = nombre.toLowerCase()
  if (n.endsWith('.json')) return 'modelo'
  if (n.endsWith('.docx')) return 'docx'
  if (n.endsWith('.odt')) return 'odt'
  if (n.endsWith('.doc') || n.endsWith('.rtf')) return 'doc'
  if (n.endsWith('.pdf')) return 'pdf'
  return 'otro'
}

function aDataURL(mime: string, bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${mime};base64,${btoa(bin)}`
}

/** Reduce una imagen a `ancho` píxeles sobre blanco, como JPEG. Null si el navegador no puede. */
async function reducir(dataUrl: string, ancho: number): Promise<string | null> {
  try {
    const img = new Image()
    await new Promise<void>((bien, mal) => { img.onload = () => bien(); img.onerror = () => mal(new Error('imagen')); img.src = dataUrl })
    const escala = Math.min(1, ancho / img.naturalWidth)
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(img.naturalWidth * escala)
    lienzo.height = Math.round(img.naturalHeight * escala)
    const ctx = lienzo.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, lienzo.width, lienzo.height)
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height)
    return lienzo.toDataURL('image/jpeg', 0.9)
  } catch { return null }
}

/** La imagen de cabecera lista para guardar: tal cual si cabe; si no, reducida. */
export async function cabeceraDe(doc: DocumentoLeido): Promise<{ cabecera?: string; aviso?: string }> {
  if (!doc.cabecera) return {}
  let url = aDataURL(doc.cabecera.mime, doc.cabecera.bytes)
  for (const ancho of [1800, 1400, 1000]) {
    if (url.length <= LIMITE_CABECERA) return { cabecera: url }
    const menor = await reducir(url, ancho)
    if (!menor) break
    url = menor
  }
  return url.length <= LIMITE_CABECERA ? { cabecera: url }
    : { aviso: 'La imagen de la cabecera pesa demasiado y no se ha podido reducir: el acta saldrá sin ella.' }
}

/** Lee un `.docx` o un `.odt` y propone su modelo, con la cabecera ya puesta. */
export async function propuestaDeDocumento(fichero: File): Promise<Propuesta> {
  const tipo = tipoDeFichero(fichero.name)
  let doc: DocumentoLeido
  try {
    const zip = abrirZip(await fichero.arrayBuffer())
    doc = tipo === 'odt' ? await leerOdt(zip) : await leerDocx(zip)
  } catch (e: any) {
    const propio = /\.(docx|odt)\)? válido/.test(e?.message ?? '')
    throw new Error(propio ? e.message : 'El documento no se puede abrir: puede estar dañado o protegido con contraseña.')
  }
  const propuesta = proponerModelo(doc, fichero.name)
  const { cabecera, aviso } = await cabeceraDe(doc)
  if (aviso) propuesta.avisos.push(aviso)
  if (cabecera) propuesta.modelo.identidad = { nombre: '', cabecera }
  return propuesta
}
