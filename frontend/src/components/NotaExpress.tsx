/**
 * Modo express del panel de la casilla: los cinco calificativos de la escala
 * rápida (IN 3 · SU 5 · BI 6 · NT 7,5 · SB 9,5, los mismos de «Calificar» en
 * una columna sin herramienta) y una nota exacta. Pulsar guarda y pasa al
 * alumno siguiente; repetir el calificativo quita la nota.
 *
 * No guarda por su cuenta: llama a `guardarNota` del panel, así que la nota
 * va a los mismos criterios que la parrilla de siempre y pasa por
 * `saveCalificaciones` (fantasma, vínculos, nota a mano sobre el diario).
 * Con examen no se ofrece: se corrige con el examen (decisión de Luis,
 * dic 2026). El interruptor es una comodidad del aparato
 * (`miclase.calificador.express`), no un dato.
 */
import { useState } from 'react'
import { ESCALA_RAPIDA } from './SesionNota'
import { calificativo } from '@/db/calculo'
import { useT } from '@/i18n'

const CLAVE = 'miclase.calificador.express'

export function leerExpress(): boolean {
  try { return localStorage.getItem(CLAVE) === '1' } catch { return false }
}

export function guardarExpress(activo: boolean) {
  try { activo ? localStorage.setItem(CLAVE, '1') : localStorage.removeItem(CLAVE) } catch { /* sin almacenamiento */ }
}

const formato = (n: number) => String(n).replace('.', ',')

interface Props {
  valor: number | null
  deshabilitado: boolean
  /** Guarda la nota (null la quita). Devuelve si se guardó. */
  onNota: (valor: number | null) => Promise<boolean>
  /** Pasa al alumno siguiente; sin él (el último) se queda. */
  onSiguiente?: () => void
  /**
   * 'mano': la nota a mano sobre un examen o una rúbrica (`ponerNotaAMano`).
   * Los mismos botones, con su texto, sin pasar de alumno y sin quitar la
   * nota al repetir: quitarla es recuperar la del examen, desde el fantasma.
   */
  modo?: 'express' | 'mano'
}

export default function NotaExpress({ valor, deshabilitado, onNota, onSiguiente, modo = 'express' }: Props) {
  const aMano = modo === 'mano'
  const t = useT()
  // El panel lo monta con `key` por alumno: lo escrito para otro no se arrastra.
  const [exacta, setExacta] = useState('')

  const poner = async (v: number | null) => {
    // Si no se guardó, el panel ya lo dice y no se pasa de alumno.
    if (await onNota(v) && v != null && !aMano) onSiguiente?.()
  }

  const ponerExacta = async () => {
    const n = Number(exacta.trim().replace(',', '.'))
    if (!exacta.trim() || !Number.isFinite(n) || n < 0 || n > 10) return
    await poner(Math.round(n * 100) / 100)
  }

  return (
    <div {...(aMano ? { 'data-nota-a-mano': '' } : { 'data-nota-express': '' })} style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, color: 'var(--gris-600)', marginBottom: 8, lineHeight: 1.5 }}>
        {aMano ? t('celda.mano.ayuda') : t('celda.express.ayuda')}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {ESCALA_RAPIDA.map(e => {
          const marcado = valor === e.nota
          return (
            <button key={e.sigla} type="button" data-express-calificativo={e.sigla} aria-pressed={marcado} disabled={deshabilitado}
              title={`${e.etiqueta}: ${formato(e.nota)}`}
              onClick={() => { if (!(aMano && marcado)) void poner(marcado ? null : e.nota) }}
              style={{
                flex: '1 1 64px', minWidth: 56, minHeight: 52, cursor: 'pointer', fontWeight: 800, fontSize: 16,
                border: `2px solid ${marcado ? calificativo(e.nota).color : 'var(--gris-300)'}`,
                background: marcado ? calificativo(e.nota).color : 'white', color: marcado ? 'white' : 'var(--gris-900)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.1,
              }}>
              {e.sigla}
              <span style={{ fontSize: 11, fontWeight: 600, opacity: .8 }}>{formato(e.nota)}</span>
            </button>
          )
        })}
        <input type="text" inputMode="decimal" data-express-exacta aria-label={t('celda.express.exacta')}
          placeholder={t('celda.express.exacta')} value={exacta} disabled={deshabilitado}
          onChange={e => setExacta(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void ponerExacta() } }}
          style={{ width: 110, minHeight: 52, textAlign: 'center', fontSize: 15 }} />
        <button type="button" data-express-poner className="btn-secondary" disabled={deshabilitado || !exacta.trim()}
          onClick={() => void ponerExacta()} style={{ minHeight: 52 }}>
          {t('celda.express.poner')}
        </button>
      </div>
    </div>
  )
}
