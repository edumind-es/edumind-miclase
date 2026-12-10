/**
 * Imprimir el expediente de un alumno: primero PARA QUIÉN es y después qué
 * secciones entran. El destinatario decide qué se puede llevar y con qué
 * comparativas (`db/expediente.ts`, `paraDestinatario`): lo que no le
 * corresponde no se ofrece. Decisión de Luis (10/12/2026): lo que se entrega
 * al alumnado no compara; familia, docente y actas, sí.
 *
 * Se abre con todo lo que ese destinatario lleva marcado, o con una sola
 * sección si se pidió desde ella. No guarda nada.
 */
import { useMemo, useState } from 'react'
import type { Alumno, Asignatura, Grupo } from '@/db/localDb'
import { DESTINATARIOS, type Destinatario } from '@/db/respuestasAlumno'
import { SECCIONES, seccionesPara, type SeccionExpediente } from '@/db/expediente'
import { documentoExpediente } from '@/informes/expediente'
import { reunirExpediente } from '@/informes/expedienteDatos'
import { imprimir, descargarHTML } from '@/informes/lamina'
import { useDatosSensibles } from '@/db/datosSensibles'
import { useT, type Clave } from '@/i18n'
import Dialogo from './comunes/Dialogo'

interface Props {
  alumno: Alumno
  grupo: Grupo
  areas: Asignatura[]
  /** Pedido desde una sección: salen solo esas marcadas (las que el destinatario lleve). */
  soloSecciones?: SeccionExpediente[] | null
  onCerrar: () => void
}

export default function ImprimirExpediente({ alumno, grupo, areas, soloSecciones, onCerrar }: Props) {
  const tr = useT()
  const sensibles = useDatosSensibles()
  const disponibles = useMemo(() => SECCIONES.filter(s => (s !== 'medidas' || sensibles.neae) && (s !== 'salud' || sensibles.salud)), [sensibles.neae, sensibles.salud])
  const marcadasDe = (d: Destinatario) => {
    const r = seccionesPara(d, disponibles)
    return soloSecciones ? r.ofrecidas.filter(s => soloSecciones.includes(s)) : r.marcadas
  }
  // Por defecto, el docente: es quien está delante. Para entregar, se elige.
  const [destinatario, setDestinatario] = useState<Destinatario>('docente')
  const [marcadas, setMarcadas] = useState<SeccionExpediente[]>(() => marcadasDe('docente'))
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const ofrecidas = seccionesPara(destinatario, disponibles).ofrecidas

  const elegir = (d: Destinatario) => { setDestinatario(d); setMarcadas(marcadasDe(d)); setAviso(null) }
  const alternar = (s: SeccionExpediente) => setMarcadas(m => m.includes(s) ? m.filter(x => x !== s) : [...m, s])

  const sacar = async (como: 'imprimir' | 'guardar') => {
    setTrabajando(true); setAviso(null)
    try {
      const html = documentoExpediente(await reunirExpediente({ alumno, grupo, areas, destinatario, secciones: marcadas, verNeae: sensibles.neae, verSalud: sensibles.salud }))
      const nombre = `expediente-${alumno.apellidos}-${alumno.nombre}-${destinatario}`.replace(/\s+/g, '-').toLowerCase()
      if (como === 'guardar') { await descargarHTML(html, nombre); setAviso(tr('imprimirExp.guardado')) }
      else setAviso(await imprimir(html, nombre) ? null : tr('imprimirExp.noImpreso'))
    } catch (e) {
      setAviso(tr('expediente.noSePudo', { motivo: (e as Error).message }))
    } finally { setTrabajando(false) }
  }

  const sinNada = marcadas.filter(s => ofrecidas.includes(s)).length === 0
  return (
    <Dialogo ancho={560} antetitulo={tr('imprimirExp.antetitulo')} titulo={`${alumno.apellidos}, ${alumno.nombre}`} onCerrar={onCerrar} data-imprimir-expediente
      pie={<>
        <button type="button" className="btn-secondary" style={{ minHeight: 44 }} data-imprimir-exp-guardar disabled={trabajando || sinNada} onClick={() => sacar('guardar')}>{tr('imprimirExp.guardar')}</button>
        <button type="button" className="btn-primary" style={{ minHeight: 44 }} data-imprimir-exp-imprimir disabled={trabajando || sinNada} onClick={() => sacar('imprimir')}>
          {trabajando ? tr('imprimirExp.preparando') : tr('imprimirExp.imprimir')}
        </button>
      </>}>
      <fieldset style={{ border: 0, padding: 0, margin: '12px 0' }}>
        <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{tr('imprimirExp.paraQuien')}</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {DESTINATARIOS.map(d => (
            <button key={d} type="button" className={d === destinatario ? 'btn-primary' : 'btn-secondary'} aria-pressed={d === destinatario}
              data-imprimir-exp-para={d} style={{ minHeight: 44 }} onClick={() => elegir(d)}>
              {tr(`imprimirExp.para.${d}` as Clave)}
            </button>
          ))}
        </div>
        <p data-imprimir-exp-explica style={{ fontSize: 13, color: 'var(--gris-600)', margin: '8px 0 0' }}>{tr(`imprimirExp.explica.${destinatario}` as Clave)}</p>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: '12px 0 4px' }}>
        <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{tr('imprimirExp.queEntra')}</legend>
        {ofrecidas.map(s => (
          <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14 }}>
            <input type="checkbox" data-imprimir-exp-seccion={s} checked={marcadas.includes(s)} onChange={() => alternar(s)} />
            {tr(`imprimirExp.seccion.${s}` as Clave)}
          </label>
        ))}
      </fieldset>
      {aviso && <div role="status" data-imprimir-exp-aviso style={{ fontSize: 13, color: 'var(--aviso-tinta)', marginTop: 6 }}>{aviso}</div>}
    </Dialogo>
  )
}
