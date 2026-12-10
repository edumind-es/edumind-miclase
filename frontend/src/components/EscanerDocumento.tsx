/**
 * Escanear un documento como evidencia: foto → esquinas → enderezar → tapar.
 *
 * La hoja se busca sola en la foto (`detectarDocumento`); si se encuentra,
 * las cuatro esquinas salen puestas y el docente las corrige arrastrando; si
 * no, salen en los márgenes y lo dice: una detección dudosa no se aplica
 * sola. Después se endereza y, antes de guardar, se puede tapar con un
 * pixelado grueso lo que no deba verse (el nombre de otro alumno, una cara).
 *
 * Todo ocurre en el aparato y sobre píxeles en memoria: la foto original no
 * se guarda, solo la hoja ya enderezada y tapada, como una evidencia de tipo
 * foto. No calcula nada por su cuenta: detectar, enderezar y pixelar son de
 * `utils/documento.ts` (puro). Tapar viene del Depurador LOPD de EDUmind.
 */
import { useEffect, useRef, useState } from 'react'
import {
  detectarDocumento, enderezar, esquinasPorDefecto, pixelar, zonaDentro,
  type Imagen, type Zona,
} from '@/utils/documento'
import type { Punto } from '@/utils/lectorHoja'
import { useT } from '@/i18n'
import Dialogo from './comunes/Dialogo'
import Boton from './comunes/Boton'

/** Lado máximo con el que se trabaja la foto: de sobra para una hoja, y cabe en la memoria de una tablet. */
const LADO_FOTO = 2400
const DESHACER_MAXIMO = 10

async function leerImagen(fichero: Blob): Promise<Imagen> {
  const url = URL.createObjectURL(fichero)
  try {
    const el = new Image()
    el.src = url
    await el.decode()
    const escala = Math.min(1, LADO_FOTO / Math.max(el.naturalWidth, el.naturalHeight))
    const ancho = Math.max(1, Math.round(el.naturalWidth * escala)), alto = Math.max(1, Math.round(el.naturalHeight * escala))
    const lienzo = document.createElement('canvas')
    lienzo.width = ancho
    lienzo.height = alto
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(el, 0, 0, ancho, alto)
    return { ancho, alto, datos: ctx.getImageData(0, 0, ancho, alto).data }
  } finally { URL.revokeObjectURL(url) }
}

function pintar(lienzo: HTMLCanvasElement | null, img: Imagen | null) {
  if (!lienzo || !img) return
  lienzo.width = img.ancho
  lienzo.height = img.alto
  lienzo.getContext('2d')!.putImageData(new ImageData(img.datos as Uint8ClampedArray<ArrayBuffer>, img.ancho, img.alto), 0, 0)
}

function aJpeg(img: Imagen): Promise<Blob> {
  const lienzo = document.createElement('canvas')
  pintar(lienzo, img)
  return new Promise((resolve, reject) =>
    lienzo.toBlob(b => b ? resolve(b) : reject(new Error('sin imagen')), 'image/jpeg', 0.85))
}

export default function EscanerDocumento({ onGuardar, onCerrar }: {
  onGuardar: (blob: Blob) => void | Promise<void>
  onCerrar: () => void
}) {
  const tr = useT()
  const [paso, setPaso] = useState<'foto' | 'esquinas' | 'revisar'>('foto')
  const [esquinas, setEsquinas] = useState<Punto[]>([])
  const [detectada, setDetectada] = useState(false)
  const [tapadas, setTapadas] = useState(0)
  const [marca, setMarca] = useState<Zona | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const foto = useRef<Imagen | null>(null)
  const hoja = useRef<Imagen | null>(null)
  const anteriores = useRef<Uint8ClampedArray[]>([])
  const lienzo = useRef<HTMLCanvasElement>(null)
  const fotoRef = useRef<HTMLInputElement>(null)
  const ficheroRef = useRef<HTMLInputElement>(null)
  const arrastre = useRef<{ esquina?: number; inicio?: Punto } | null>(null)

  useEffect(() => { pintar(lienzo.current, paso === 'esquinas' ? foto.current : paso === 'revisar' ? hoja.current : null) }, [paso, tapadas])

  const cargar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichero = e.target.files?.[0]
    e.target.value = ''
    if (!fichero) return
    setError(null)
    setTrabajando(true)
    try {
      const img = await leerImagen(fichero)
      const halladas = detectarDocumento(img)
      foto.current = img
      setDetectada(!!halladas)
      setEsquinas(halladas ?? esquinasPorDefecto(img.ancho, img.alto))
      setPaso('esquinas')
    } catch { setError(tr('escaner.noImagen')) } finally { setTrabajando(false) }
  }

  /** Del puntero a píxeles de la imagen que se ve en el lienzo. */
  const enImagen = (ev: { clientX: number; clientY: number }, img: Imagen): Punto => {
    const r = lienzo.current!.getBoundingClientRect()
    return {
      x: Math.min(img.ancho, Math.max(0, (ev.clientX - r.left) * img.ancho / r.width)),
      y: Math.min(img.alto, Math.max(0, (ev.clientY - r.top) * img.alto / r.height)),
    }
  }

  const moverEsquina = (i: number, p: Punto) => setEsquinas(es => es.map((e, k) => k === i ? p : e))

  const teclaEsquina = (i: number, ev: React.KeyboardEvent) => {
    const img = foto.current!
    const paso = Math.max(img.ancho, img.alto) / 100
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]
    if (!d) return
    ev.preventDefault()
    const e = esquinas[i]
    moverEsquina(i, { x: Math.min(img.ancho, Math.max(0, e.x + d[0] * paso)), y: Math.min(img.alto, Math.max(0, e.y + d[1] * paso)) })
  }

  const aRevisar = (puntos: Punto[]) => {
    const img = foto.current!
    const derecha = enderezar(img, puntos)
    if (!derecha) { setError(tr('escaner.esquinasMal')); return }
    setError(null)
    hoja.current = derecha
    anteriores.current = []
    setTapadas(0)
    setPaso('revisar')
  }

  const tapar = (zona: Zona) => {
    const img = hoja.current!
    if (!zonaDentro(img, zona)) return
    anteriores.current.push(img.datos.slice())
    if (anteriores.current.length > DESHACER_MAXIMO) anteriores.current.shift()
    pixelar(img, zona)
    setTapadas(n => n + 1)
  }

  const deshacer = () => {
    const previo = anteriores.current.pop()
    if (!previo || !hoja.current) return
    hoja.current = { ...hoja.current, datos: previo }
    setTapadas(n => n - 1)
  }

  const guardar = async () => {
    if (!hoja.current) return
    setTrabajando(true)
    try {
      await onGuardar(await aJpeg(hoja.current))
      onCerrar()
    } catch { setError(tr('escaner.noGuardado')); setTrabajando(false) }
  }

  // ── Tapar: se arrastra un rectángulo sobre la hoja ───────────────────────
  const empezarZona = (ev: React.PointerEvent) => {
    if (paso !== 'revisar' || !hoja.current) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    arrastre.current = { inicio: enImagen(ev, hoja.current) }
  }
  const seguirZona = (ev: React.PointerEvent) => {
    const inicio = arrastre.current?.inicio
    if (!inicio || !hoja.current) return
    const p = enImagen(ev, hoja.current)
    setMarca({ x: inicio.x, y: inicio.y, ancho: p.x - inicio.x, alto: p.y - inicio.y })
  }
  const soltarZona = () => {
    if (marca && arrastre.current?.inicio) tapar(marca)
    arrastre.current = null
    setMarca(null)
  }

  const img = paso === 'esquinas' ? foto.current : paso === 'revisar' ? hoja.current : null
  const pct = (v: number, total: number) => `${(v / total) * 100}%`
  const zonaVista = marca && img ? zonaDentro(img, marca) : null

  return (
    <Dialogo data-escaner-doc data-paso={paso} titulo={tr('escaner.titulo')} onCerrar={onCerrar} ancho={900} anidado
      pie={paso === 'esquinas' ? <>
        <Boton data-escaner-doc-otra onClick={() => setPaso('foto')}>{tr('escaner.otraFoto')}</Boton>
        <Boton data-escaner-doc-entera onClick={() => aRevisar(esquinasPorDefecto(foto.current!.ancho, foto.current!.alto, 0))}>{tr('escaner.entera')}</Boton>
        <Boton variante="primario" data-escaner-doc-enderezar onClick={() => aRevisar(esquinas)}>{tr('escaner.enderezar')}</Boton>
      </> : paso === 'revisar' ? <>
        <Boton data-escaner-doc-volver onClick={() => setPaso('esquinas')}>{tr('escaner.volver')}</Boton>
        <Boton data-escaner-doc-deshacer onClick={deshacer} disabled={tapadas === 0}>{tr('escaner.deshacer')}</Boton>
        <Boton variante="primario" data-escaner-doc-guardar onClick={guardar} disabled={trabajando}>{tr('escaner.guardar')}</Boton>
      </> : undefined}>

      {error && <p role="alert" data-escaner-doc-error style={{ color: 'var(--mal-tinta)', fontSize: 13.5 }}>{error}</p>}

      {paso === 'foto' && (
        <div>
          <p style={{ fontSize: 14, lineHeight: 1.5, margin: '0 0 14px' }}>{tr('escaner.explica')}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Boton variante="primario" disabled={trabajando} onClick={() => fotoRef.current?.click()}>{tr('escaner.hacerFoto')}</Boton>
            <Boton disabled={trabajando} onClick={() => ficheroRef.current?.click()}>{tr('escaner.elegir')}</Boton>
          </div>
          <input ref={fotoRef} data-escaner-doc-foto type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={cargar} />
          <input ref={ficheroRef} data-escaner-doc-fichero type="file" accept="image/*" style={{ display: 'none' }} onChange={cargar} />
          <p style={{ fontSize: 12.5, color: 'var(--gris-600)', margin: '14px 0 0', lineHeight: 1.5 }}>{tr('escaner.privacidad')}</p>
        </div>
      )}

      {paso === 'esquinas' && (
        <p data-escaner-doc-deteccion={detectada ? 'auto' : 'manual'} role="status"
          style={{ fontSize: 13.5, margin: '0 0 10px', color: detectada ? 'var(--bien-tinta)' : 'var(--aviso-tinta)' }}>
          {tr(detectada ? 'escaner.detectada' : 'escaner.noDetectada')}
        </p>
      )}
      {paso === 'revisar' && (
        <p data-escaner-doc-tapadas={tapadas} role="status" style={{ fontSize: 13.5, margin: '0 0 10px' }}>
          {tr('escaner.tapar')}{tapadas > 0 && <> <strong>{tr('escaner.tapadas', { n: tapadas })}</strong></>}
        </p>
      )}

      {img && (
        <div style={{ textAlign: 'center' }}>
          <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', lineHeight: 0, touchAction: 'none' }}>
            <canvas ref={lienzo} data-escaner-doc-lienzo
              style={{ maxWidth: '100%', maxHeight: '58vh', border: '1px solid var(--gris-300)', cursor: paso === 'revisar' ? 'crosshair' : 'default' }}
              onPointerDown={empezarZona} onPointerMove={seguirZona} onPointerUp={soltarZona} onPointerCancel={soltarZona} />

            {paso === 'revisar' && zonaVista && (
              <div aria-hidden style={{
                position: 'absolute', pointerEvents: 'none', border: '2px dashed var(--mal-fuerte)', background: 'rgba(0,0,0,.25)',
                left: pct(zonaVista.x, img.ancho), top: pct(zonaVista.y, img.alto),
                width: pct(zonaVista.ancho, img.ancho), height: pct(zonaVista.alto, img.alto),
              }} />
            )}

            {paso === 'esquinas' && esquinas.length === 4 && (<>
              <svg aria-hidden viewBox={`0 0 ${img.ancho} ${img.alto}`} preserveAspectRatio="none"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                <polygon points={esquinas.map(p => `${p.x},${p.y}`).join(' ')} strokeWidth={3} vectorEffect="non-scaling-stroke"
                  style={{ stroke: 'var(--azul-500)', fill: 'var(--azul-500)', fillOpacity: 0.15 }} />
              </svg>
              {esquinas.map((p, i) => (
                <button key={i} type="button" data-escaner-doc-esquina={i} aria-label={tr('escaner.esquina', { n: i + 1 })}
                  style={{
                    position: 'absolute', left: pct(p.x, img.ancho), top: pct(p.y, img.alto), transform: 'translate(-50%, -50%)',
                    width: 44, height: 44, border: '3px solid var(--azul-500)', background: 'rgba(255,255,255,.75)',
                    cursor: 'grab', padding: 0, touchAction: 'none',
                  }}
                  onPointerDown={ev => { ev.currentTarget.setPointerCapture(ev.pointerId); arrastre.current = { esquina: i } }}
                  onPointerMove={ev => { if (arrastre.current?.esquina === i) moverEsquina(i, enImagen(ev, img)) }}
                  onPointerUp={() => { arrastre.current = null }}
                  onPointerCancel={() => { arrastre.current = null }}
                  onKeyDown={ev => teclaEsquina(i, ev)} />
              ))}
            </>)}
          </div>
        </div>
      )}
    </Dialogo>
  )
}
