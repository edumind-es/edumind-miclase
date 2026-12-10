/**
 * La entrada de Seguimiento con Lámina: un hub como el de «Exámenes y
 * pruebas». Arriba, las cuatro miradas de las notas del área; después, los
 * expedientes del alumnado (todo lo de cada alumno en una página); debajo, las
 * tutorías, las sesiones de evaluación y los modelos de acta; y al final lo
 * que está pendiente (acuerdos sin revisar y próximas citas), con un botón
 * que abre su tutoría.
 *
 * No calcula ni guarda nada: cuenta lo que ya hay en `tutorias` y lleva a la
 * pantalla que lo enseña.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Alumno } from '@/db/localDb'
import { getAlumnosByGrupo, getTutorias, getModelosTutoria } from '@/db/queries'
import { acuerdosPendientes, proximasCitas, fechaLegible, diaLocal, type Tutoria } from '@/db/tutorias'
import Icono from '@/components/comunes/Icono'
import type { NombreIcono } from '@/iconos'
import { useT } from '@/i18n'
import type { Clave } from '@/i18n/textos'

export type VistaSeguimiento = 'criterios' | 'competencias' | 'clave' | 'alumnado' | 'expedientes'

const NOTAS: { vista: VistaSeguimiento; nombre: Clave; dato: Clave }[] = [
  { vista: 'criterios', nombre: 'seguimiento.porCriterio', dato: 'seguimiento.porCriterioDato' },
  { vista: 'competencias', nombre: 'seguimiento.porCompetencia', dato: 'seguimiento.porCompetenciaDato' },
  { vista: 'clave', nombre: 'seguimiento.clave', dato: 'seguimiento.claveDato' },
  { vista: 'alumnado', nombre: 'seguimiento.porAlumno', dato: 'seguimiento.porAlumnoDato' },
]

const color = (c: string) => ({ '--c': c, '--cp': 'transparent' }) as React.CSSProperties

export default function HubSeguimiento({ grupoId, area, alAbrir }: {
  grupoId: number
  /** El área de la barra, o null si la clase no tiene ninguna: sin área no hay notas que mirar. */
  area: string | null
  alAbrir: (vista: VistaSeguimiento) => void
}) {
  const tr = useT()
  const [tutorias, setTutorias] = useState<Tutoria[]>([])
  const [alumnos, setAlumnos] = useState<Alumno[]>([])
  const [modelos, setModelos] = useState(0)

  useEffect(() => {
    let vivo = true
    Promise.all([getTutorias(grupoId), getAlumnosByGrupo(grupoId), getModelosTutoria()]).then(([tu, al, mo]) => {
      if (!vivo) return
      setTutorias(tu); setAlumnos(al); setModelos(mo.filter(m => !m.deleted_at).length)
    }).catch(() => {})
    return () => { vivo = false }
  }, [grupoId])

  const nombre = useMemo(() => {
    const porId = new Map(alumnos.map(a => [a.id!, `${a.nombre} ${a.apellidos}`]))
    return (ids: number[]) => ids.map(id => porId.get(id)).filter(Boolean).join(', ') || tr('seguimiento.todaLaClase')
  }, [alumnos, tr])

  const sesiones = tutorias.filter(t => t.tipo === 'evaluacion').length
  const deTutoria = tutorias.length - sesiones
  const pendientes = useMemo(() => acuerdosPendientes(tutorias, diaLocal()), [tutorias])
  const citas = useMemo(() => proximasCitas(tutorias).slice(0, 5), [tutorias])
  const cuantas = (n: number, una: Clave, varias: Clave, ninguna: Clave) => n === 0 ? tr(ninguna) : n === 1 ? tr(una) : tr(varias, { n })

  const actas: { id: string; to: string; icono: NombreIcono; nombre: Clave; dato: string }[] = [
    { id: 'tutorias', to: '/tutorias', icono: 'tutorias', nombre: 'seguimiento.tutorias',
      dato: cuantas(deTutoria, 'seguimiento.unaTutoria', 'seguimiento.nTutorias', 'seguimiento.sinTutorias') },
    { id: 'sesiones', to: '/tutorias?tipo=evaluacion', icono: 'informes', nombre: 'seguimiento.sesiones',
      dato: cuantas(sesiones, 'seguimiento.unaSesion', 'seguimiento.nSesiones', 'seguimiento.sinSesiones') },
    { id: 'modelos', to: '/tutorias?modelos=1', icono: 'ajustes', nombre: 'seguimiento.modelos',
      dato: cuantas(modelos, 'seguimiento.unModelo', 'seguimiento.nModelos', 'seguimiento.sinModelos') },
  ]

  return (
    <div data-seguimiento-hub>
      {area && (
        <>
          <p className="hub-rotulo"><span>{tr('seguimiento.notasDe', { area })}</span><span>{tr('seguimiento.notasAyuda')}</span></p>
          <ol className="hub-mosaico">
            {NOTAS.map(n => (
              <li key={n.vista} className="hub-casilla" data-seguimiento-ir={n.vista} style={color('var(--mundo-mental)')}>
                <button type="button" className="hub-abre" onClick={() => alAbrir(n.vista)}>
                  <Icono nombre="seguimiento" lado={28} />
                  <span className="hub-nombre"><b>{tr(n.nombre)}</b><span className="hub-dato">{tr(n.dato)}</span></span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      <p className="hub-rotulo"><span>{tr('seguimiento.alumnado')}</span><span>{tr('seguimiento.alumnadoAyuda')}</span></p>
      <ol className="hub-mosaico">
        <li className="hub-casilla" data-seguimiento-ir="expedientes" style={color('var(--mundo-interior)')}>
          <button type="button" className="hub-abre" onClick={() => alAbrir('expedientes')}>
            <Icono nombre="alumnado" lado={28} />
            <span className="hub-nombre"><b>{tr('seguimiento.expedientes')}</b>
              <span className="hub-dato">{alumnos.length ? `${alumnos.length} · ` : ''}{tr('seguimiento.expedientesDato')}</span></span>
          </button>
        </li>
      </ol>

      <p className="hub-rotulo"><span>{tr('seguimiento.actas')}</span><span>{tr('seguimiento.actasAyuda')}</span></p>
      <ol className="hub-mosaico">
        {actas.map(a => (
          <li key={a.id} className="hub-casilla" data-seguimiento-ir={a.id} style={color('var(--mundo-social)')}>
            <Link to={a.to} className="hub-abre" style={{ textDecoration: 'none' }}>
              <Icono nombre={a.icono} lado={28} />
              <span className="hub-nombre"><b>{tr(a.nombre)}</b><span className="hub-dato">{a.dato}</span></span>
            </Link>
          </li>
        ))}
      </ol>

      {pendientes.length > 0 && (
        <>
          <p className="hub-rotulo"><span>{tr('seguimiento.pendientes', { n: pendientes.length })}</span><span>{tr('seguimiento.pendientesAyuda')}</span></p>
          <ol className="hub-cola" data-seguimiento-pendientes>
            {pendientes.slice(0, 8).map(p => (
              <li key={`${p.tutoria_id}:${p.acuerdo.clave}`} data-seguimiento-acuerdo style={color(p.vencido ? 'var(--mundo-fisico)' : 'var(--mundo-social)')}>
                <span className="hub-nombre"><b>{p.acuerdo.texto}</b>
                  <span className="hub-dato">
                    {nombre(p.alumnos)} · {fechaLegible(p.fecha_tutoria.slice(0, 10))}
                    {p.acuerdo.fecha_prevista ? ` · ${tr('seguimiento.previsto', { fecha: fechaLegible(p.acuerdo.fecha_prevista) })}` : ''}
                    {p.vencido ? ` · ${tr('seguimiento.vencido')}` : ''}
                  </span></span>
                <span className="hub-cola-acciones">
                  <Link className="btn-secondary" to={`/tutorias?abrir=${p.tutoria_id}`} data-seguimiento-abrir
                    style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{tr('seguimiento.abrirTutoria')}</Link>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}

      {citas.length > 0 && (
        <>
          <p className="hub-rotulo"><span>{tr('seguimiento.citas', { n: citas.length })}</span><span /></p>
          <ol className="hub-cola" data-seguimiento-citas>
            {citas.map(t => (
              <li key={t.id} style={color('var(--mundo-emocional)')}>
                <span className="hub-nombre"><b>{fechaLegible(t.proxima_cita)}{t.proxima_cita_nota ? ` · ${t.proxima_cita_nota}` : ''}</b>
                  <span className="hub-dato">{nombre(t.alumnos)}</span></span>
                <span className="hub-cola-acciones">
                  <Link className="btn-secondary" to={`/tutorias?abrir=${t.id}`}
                    style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{tr('seguimiento.abrirTutoria')}</Link>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

/** La franja «estás dentro de Seguimiento», con el botón que vuelve al hub. */
export function VolverASeguimiento({ titulo }: { titulo: string }) {
  const tr = useT()
  return (
    <div className="hub-dentro" data-seguimiento-dentro style={color('var(--mundo-mental)')}>
      <b>{titulo}</b>
      <Link className="btn-secondary" to="/seguimiento" data-seguimiento-volver style={{ textDecoration: 'none' }}>
        <Icono nombre="anterior" lado={16} /> {tr('seguimiento.volver')}
      </Link>
    </div>
  )
}
