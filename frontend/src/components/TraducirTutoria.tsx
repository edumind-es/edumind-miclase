/**
 * Traducir una tutoría a galego, dentro de su editor.
 *
 * Traduce en el aparato con el modelo del Proxecto Nós (`traductor/`): lo
 * escrito no sale de aquí. El modelo no viaja con la app; la primera vez se
 * descarga, y antes se pregunta diciendo lo que pesa.
 *
 * Lo traducido es un borrador. No se guarda solo —queda en el editor, como
 * todo lo demás— y la tutoría lleva el aviso hasta que la persona tutora
 * pulsa «Revisada». El castellano se conserva dentro de la tutoría para
 * poder volver. Esta pieza no calcula nada: qué se traduce y cómo se vuelve
 * lo decide `traductor/tutoria.ts`.
 */
import { useEffect, useRef, useState } from 'react'
import Boton from '@/components/comunes/Boton'
import { useT } from '@/i18n'
import { confirmar } from '@/utils/confirmar'
import { motor, type InfoTraductor } from '@/traductor/motor'
import {
  pendientesDeTraducir, conTraduccion, darPorRevisada, volverAlOriginal, traducirTexto,
} from '@/traductor/tutoria'
import type { BorradorTutoria } from './TutoriaEditor'

/** Lo que pesa el runtime, que no está en el manifiesto del modelo. */
const BYTES_RUNTIME = 15_000_000
const megas = (bytes: number) => String(Math.round(bytes / 1e6))

export default function TraducirTutoria({ tutoria, alCambiar, alDecir }: {
  tutoria: BorradorTutoria
  /** Cambia la tutoría del editor sobre su valor de ese momento (la traducción tarda). */
  alCambiar: (cambio: (t: BorradorTutoria) => BorradorTutoria) => void
  alDecir: (mensaje: string) => void
}) {
  const tr = useT()
  const [info, setInfo] = useState<InfoTraductor | null>(null)
  const [descargado, setDescargado] = useState(false)
  const [fase, setFase] = useState<'reposo' | 'cargando' | 'traduciendo'>('reposo')
  const [progreso, setProgreso] = useState(0)
  const [avance, setAvance] = useState({ hecho: 0, total: 0 })
  const vivo = useRef(true)

  useEffect(() => {
    vivo.current = true
    ;(async () => {
      const i = await motor().info()
      if (!vivo.current) return
      setInfo(i)
      if (i) setDescargado(await motor().descargado(i))
    })()
    // Al cerrar el editor se suelta el hilo: ocupa cientos de megas de memoria
    return () => { vivo.current = false; motor().soltar() }
  }, [])

  const marca = tutoria.traduccion ?? null
  const pendientes = pendientesDeTraducir(tutoria)
  if (!info && !marca) return null

  const traducir = async () => {
    if (!info || !pendientes.length) return
    if (!descargado && !await confirmar({
      titulo: tr('traducir.descargarTitulo'),
      texto: tr('traducir.descargarTexto', { mb: megas(info.bytes + BYTES_RUNTIME) }),
      aceptar: tr('traducir.descargar'),
    })) return
    alDecir('')
    setProgreso(0)
    setFase('cargando')
    try {
      await motor().cargar(info, p => { if (vivo.current) setProgreso(p.total ? p.hecho / p.total : 0) })
      if (!vivo.current) return
      setDescargado(true)
      setFase('traduciendo')
      setAvance({ hecho: 0, total: pendientes.length })
      const traducidos: Record<string, string> = {}
      let desconocidas = 0
      for (let i = 0; i < pendientes.length; i++) {
        const r = await traducirTexto(pendientes[i].texto, linea => motor().traducir(linea))
        if (!vivo.current) return
        traducidos[pendientes[i].ruta] = r.texto
        desconocidas += r.desconocidas
        setAvance({ hecho: i + 1, total: pendientes.length })
      }
      alCambiar(t => conTraduccion(t, traducidos, new Date().toISOString()))
      alDecir(tr(desconocidas ? 'traducir.hechoConDesconocidas' : 'traducir.hecho', { n: pendientes.length, palabras: desconocidas }))
    } catch (e: any) {
      if (vivo.current) alDecir(tr('traducir.fallo', { motivo: e?.message ?? String(e) }))
    } finally {
      motor().soltar()
      if (vivo.current) setFase('reposo')
    }
  }

  const revisada = () => {
    alCambiar(darPorRevisada)
    alDecir(tr('traducir.revisadaHecho'))
  }

  const volver = async () => {
    if (!await confirmar({ titulo: tr('traducir.volverTitulo'), texto: tr('traducir.volverTexto'), aceptar: tr('traducir.volver') })) return
    alCambiar(volverAlOriginal)
    alDecir(tr('traducir.vuelto'))
  }

  const ocupado = fase !== 'reposo'
  const dia = marca?.fecha ? new Date(marca.fecha).toLocaleDateString() : ''

  return (
    <div data-traducir data-traduccion={marca ? (marca.revisada ? 'revisada' : 'borrador') : 'sin'}
      style={{ marginBottom: 16, padding: '10px 12px', border: '1px solid var(--borde-suave)' }}>
      {marca && !marca.revisada && (
        <p data-traduccion-borrador style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--aviso-tinta)', lineHeight: 1.45 }}>
          <strong>{tr('traducir.borradorTitulo')}</strong> {tr('traducir.borradorTexto')}
        </p>
      )}
      {marca?.revisada && (
        <p data-traduccion-revisada-nota style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--gris-600)', lineHeight: 1.45 }}>
          {tr('traducir.revisadaNota', { dia })}
        </p>
      )}
      {!marca && (
        <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--gris-600)', lineHeight: 1.45 }}>
          {tr(descargado ? 'traducir.ayuda' : 'traducir.ayudaSinDescargar', { mb: megas((info?.bytes ?? 0) + BYTES_RUNTIME) })}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {info && (!marca || pendientes.length > 0) && (
          <Boton variante={marca ? 'secundario' : 'primario'} data-traducir-acta disabled={ocupado || !pendientes.length} onClick={traducir}>
            {tr(marca ? 'traducir.loNuevo' : 'traducir.boton', { n: pendientes.length })}
          </Boton>
        )}
        {marca && !marca.revisada && (
          <Boton variante="primario" data-traduccion-revisada disabled={ocupado} onClick={revisada}>{tr('traducir.revisada')}</Boton>
        )}
        {marca && <Boton data-traduccion-volver disabled={ocupado} onClick={volver}>{tr('traducir.volver')}</Boton>}
      </div>
      {fase === 'cargando' && (
        <div data-traductor-progreso role="status" style={{ marginTop: 8, fontSize: 12.5 }}>
          <progress value={progreso} max={1} style={{ width: '100%' }} aria-label={tr('traducir.preparando')} />
          {tr('traducir.preparandoPct', { pct: Math.round(progreso * 100) })}
        </div>
      )}
      {fase === 'traduciendo' && (
        <div data-traductor-avance role="status" style={{ marginTop: 8, fontSize: 12.5 }}>
          {tr('traducir.avance', { hecho: avance.hecho, total: avance.total })}
        </div>
      )}
      <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--gris-600)' }} data-traductor-credito>{tr('traducir.credito')}</p>
    </div>
  )
}
