/**
 * La evidencia en una pasada de clase («Evaluar hoy», la rúbrica, la nota
 * directa, la recuperación): un botón «Evidencia» en la cabecera, junto a
 * «Editar», que abre un diálogo donde se elige al alumno y se le añade una
 * foto, un audio o un vídeo con su texto.
 *
 * Luis: las evidencias tienen que estar en el propio instrumento, arriba,
 * también cuando se califica a toda la clase de una vez. Va en la cabecera y
 * no en cada fila porque las filas ya van justas en el iPad.
 *
 * No guarda nada por su cuenta: `crearEvidencia` y `eliminarEvidencia`, como
 * el panel de la casilla. Con las evidencias apagadas en el aparato no sale.
 */
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  crearEvidencia, getEvidenciasAlumno, eliminarEvidencia, asignaturaDeInstrumento,
} from '@/db/queries'
import type { Alumno, Evidencia } from '@/db/localDb'
import { claveUnidad } from '@/db/migracionUnidades'
import { verEvidencias } from '@/db/datosSensibles'
import { confirmar } from '@/utils/confirmar'
import { useT } from '@/i18n'
import CapturaEvidencia, { type EvidenciaCapturada } from './CapturaEvidencia'
import MiniaturaEvidencia from './MiniaturaEvidencia'
import Boton from './comunes/Boton'
import Dialogo from './comunes/Dialogo'
import Icono from './comunes/Icono'
import Lista from './comunes/Lista'

interface Props {
  instrumento: { instrumento_id: number; nombre: string }
  criterios: { id: string }[]
  alumnos: Alumno[]
  trimestre: number
  unidadId: number | null
  /** El alumno por el que va la pasada, si la pantalla lo sabe. */
  alumnoActual?: number | null
}

export function BotonEvidenciaClase(props: Props) {
  const [abierto, setAbierto] = useState(false)
  const t = useT()
  if (!verEvidencias() || props.alumnos.length === 0) return null
  return (
    <>
      <Boton data-evidencia-clase-abrir title={t('celda.evidencia.titulo')} onClick={() => setAbierto(true)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', minHeight: 44, fontSize: 14 }}>
        <Icono nombre="anadir" lado={18} />
        {t('celda.evidencia')}
      </Boton>
      {abierto && createPortal(<EvidenciaDeClase {...props} onCerrar={() => setAbierto(false)} />, document.body)}
    </>
  )
}

function EvidenciaDeClase({ instrumento, criterios, alumnos, trimestre, unidadId, alumnoActual, onCerrar }: Props & { onCerrar: () => void }) {
  const t = useT()
  const [alumnoId, setAlumnoId] = useState<number>(alumnoActual ?? alumnos[0].id!)
  const [texto, setTexto] = useState('')
  const [evidencias, setEvidencias] = useState<Evidencia[]>([])
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ error?: boolean; texto: string } | null>(null)
  const alumno = alumnos.find(a => a.id === alumnoId) ?? alumnos[0]
  const unidad = claveUnidad(unidadId)

  // Esc cierra este diálogo y solo este: la pasada de debajo también lo escucha.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[data-confirmar], [data-grabador-video], [data-lista-abierta]')) return
      e.stopPropagation(); onCerrar()
    }
    window.addEventListener('keydown', alTeclear, true)
    return () => window.removeEventListener('keydown', alTeclear, true)
  }, [onCerrar])

  // Lo que este alumno ya tiene con este instrumento en esta unidad
  const recargar = useCallback(() => {
    getEvidenciasAlumno(alumno.id!).then(evs =>
      setEvidencias(evs.filter(e => e.instrumento_id === instrumento.instrumento_id && claveUnidad(e.unidad_id) === unidad)))
  }, [alumno.id, instrumento.instrumento_id, unidad])
  useEffect(recargar, [recargar])

  const guardar = async (ev: EvidenciaCapturada) => {
    setGuardando(true)
    try {
      await crearEvidencia({
        alumno_id: alumno.id!, asignatura_id: await asignaturaDeInstrumento(instrumento.instrumento_id),
        criterio_id: criterios[0]?.id ?? null, instrumento_id: instrumento.instrumento_id,
        unidad_id: unidad, trimestre,
        tipo: ev.tipo, mime: ev.mime, blob: ev.blob, duracion_ms: ev.duracion_ms ?? null,
        descripcion: texto.trim() || undefined,
      })
      setTexto('')
      recargar()
      setAviso({ texto: t('evidencia.clase.guardada', { alumno: `${alumno.apellidos}, ${alumno.nombre}` }) })
    } catch {
      setAviso({ error: true, texto: t('evidencia.clase.error') })
    } finally { setGuardando(false) }
  }

  const borrar = async (id: number) => {
    if (!await confirmar({ texto: '¿Eliminar esta evidencia?', aceptar: 'Eliminar', peligro: true })) return
    await eliminarEvidencia(id)
    recargar()
  }

  return (
    <Dialogo data-evidencia-clase anidado ancho={560} onCerrar={onCerrar}
      antetitulo={instrumento.nombre} titulo={t('evidencia.clase.titulo')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Lista data-evidencia-clase-alumno etiqueta={t('evidencia.clase.alumno')} valor={alumno.id!}
          opciones={alumnos.map(a => ({ valor: a.id!, texto: `${a.apellidos}, ${a.nombre}` }))}
          alElegir={v => { setAlumnoId(v); setAviso(null) }} />
        <input data-evidencia-clase-texto value={texto} onChange={e => setTexto(e.target.value)}
          placeholder={t('evidencia.clase.texto')} aria-label={t('evidencia.clase.texto')}
          style={{ width: '100%', minHeight: 44 }} />
        <CapturaEvidencia onCapturada={guardar} deshabilitado={guardando} />
        {aviso && (
          <div data-evidencia-clase-aviso role="status" style={{ fontSize: 13, color: aviso.error ? 'var(--mal-tinta)' : 'var(--bien-tinta)' }}>
            {aviso.texto}
          </div>
        )}
        {evidencias.length > 0 && (
          <div data-evidencia-clase-guardadas style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {evidencias.map(ev => <MiniaturaEvidencia key={ev.id} evidencia={ev} onBorrar={() => borrar(ev.id!)} />)}
          </div>
        )}
      </div>
    </Dialogo>
  )
}
