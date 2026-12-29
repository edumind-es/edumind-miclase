/**
 * «Revisar mis datos»: las comprobaciones de `db/revisionDatos.ts` sobre lo
 * guardado en este aparato. Solo mira; nada sale del aparato si el docente no
 * copia el informe, y el informe no lleva nombres, notas ni texto suyo.
 */
import { useCallback, useEffect, useState } from 'react'
import { revisarMisDatos } from '@/db/queries'
import { informeDeRevision, ordenarHallazgos, type Hallazgo, type Revision } from '@/db/revisionDatos'
import { useT } from '@/i18n'
import type { Clave } from '@/i18n/textos'
import { VERSION } from '@/version'
import Dialogo from './comunes/Dialogo'
import Boton from './comunes/Boton'

export default function RevisarDatos({ onCerrar }: { onCerrar: () => void }) {
  const tr = useT()
  const [revision, setRevision] = useState<Revision | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [verTexto, setVerTexto] = useState(false)

  const revisar = useCallback(() => {
    setRevision(null); setFallo(null); setAviso(null)
    revisarMisDatos().then(setRevision).catch(e => setFallo(e instanceof Error ? e.message : String(e)))
  }, [])
  useEffect(revisar, [revisar])

  const titulo = (h: Hallazgo) => tr(`revision.${h.comprobacion}.titulo` as Clave)
  const filas = revision ? Object.values(revision.revisadas).reduce((s, n) => s + n, 0) : 0
  const hallazgos = revision ? ordenarHallazgos(revision.hallazgos) : []
  const errores = hallazgos.filter(h => h.gravedad === 'error').length
  const texto = revision ? informeDeRevision(revision, titulo, {
    titulo: `MiClase · ${tr('revision.titulo')}`, version: VERSION, fecha: new Date().toISOString().slice(0, 16).replace('T', ' '),
    limpio: tr('revision.limpio', { comprobaciones: revision.comprobaciones, filas }),
    error: tr('revision.error'), aviso: tr('revision.aviso'), revisadas: tr('revision.revisadas'),
  }) : ''

  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setAviso(tr('revision.copiado')) }
    catch { setVerTexto(true); setAviso(tr('revision.noCopiado')) }
  }

  return (
    <Dialogo titulo={tr('revision.titulo')} subtitulo={tr('revision.explica')} onCerrar={onCerrar} ancho={720} anidado
      data-revisar-datos data-revision-estado={!revision ? (fallo ? 'fallo' : 'revisando') : hallazgos.length ? 'hallazgos' : 'limpio'}
      pie={<>
        <Boton onClick={revisar} data-revision-otra-vez disabled={!revision && !fallo}>{tr('revision.otraVez')}</Boton>
        <Boton onClick={() => void copiar()} data-revision-copiar disabled={!revision}>{tr('revision.copiar')}</Boton>
        <Boton variante="primario" onClick={onCerrar}>{tr('revision.cerrar')}</Boton>
      </>}>
      <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--gris-600)' }} data-revision-privacidad>{tr('revision.privacidad')}</p>

      {!revision && !fallo && <p role="status">{tr('revision.revisando')}</p>}
      {fallo && <p role="alert" style={{ color: 'var(--mal-tinta)' }}>{tr('revision.fallo', { motivo: fallo })}</p>}

      {revision && (
        <p role="status" data-revision-resumen style={{ margin: '0 0 12px', fontWeight: 700, color: hallazgos.length ? (errores ? 'var(--mal-tinta)' : 'var(--aviso-tinta)') : 'var(--bien-tinta)' }}>
          {hallazgos.length
            ? tr('revision.resumen', { errores, avisos: hallazgos.length - errores, comprobaciones: revision.comprobaciones, filas })
            : tr('revision.limpio', { comprobaciones: revision.comprobaciones, filas })}
        </p>
      )}

      {hallazgos.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hallazgos.map((h, i) => (
            <li key={`${h.comprobacion}:${h.tabla}:${i}`} data-revision-hallazgo={h.comprobacion} data-gravedad={h.gravedad} data-cuantos={h.cuantos}
              style={{ padding: '10px 12px', border: `1px solid var(${h.gravedad === 'error' ? '--mal-fuerte' : '--aviso-borde'})`, background: `var(${h.gravedad === 'error' ? '--mal-fondo' : '--aviso-fondo'})` }}>
              <div style={{ fontWeight: 700, color: `var(${h.gravedad === 'error' ? '--mal-tinta' : '--aviso-tinta'})` }}>
                {tr(h.gravedad === 'error' ? 'revision.error' : 'revision.aviso')} · {titulo(h)}
              </div>
              <div style={{ fontSize: 12.5, margin: '2px 0 4px' }}>{tr('revision.cuantos', { n: h.cuantos, tabla: h.tabla })}</div>
              <div style={{ fontSize: 13 }}>{tr(`revision.${h.comprobacion}.hacer` as Clave)}</div>
              {h.ids.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--gris-600)', marginTop: 4, wordBreak: 'break-all' }}>
                  {tr('revision.filas', { ids: h.ids.join(', ') + (h.cuantos > h.ids.length ? '…' : '') })}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {aviso && <p role="status" data-revision-aviso style={{ margin: '12px 0 0', fontSize: 13 }}>{aviso}</p>}
      {revision && (
        <div style={{ marginTop: 12 }}>
          <Boton variante="enlace" onClick={() => setVerTexto(v => !v)} aria-expanded={verTexto} data-revision-ver-texto>{tr('revision.verInforme')}</Boton>
          {verTexto && (
            <textarea readOnly data-revision-informe value={texto} rows={Math.min(14, texto.split('\n').length + 1)}
              style={{ width: '100%', marginTop: 8, fontFamily: 'var(--f-mono, monospace)', fontSize: 12 }}
              onFocus={e => e.currentTarget.select()} />
          )}
        </div>
      )}
    </Dialogo>
  )
}
