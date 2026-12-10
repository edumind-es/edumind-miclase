/**
 * El expediente de un alumno: una página con todo lo suyo en un solo sitio,
 * en vez de tres diálogos (ficha rápida, análisis frente al grupo y ficha de
 * edición). Petición de Luis (10/12/2026): «cuando accedes a un alumno puedes
 * ver toda su historia».
 *
 * No calcula ni guarda nada por su cuenta. Las notas son las de
 * `getResumenCurso` —las del boletín—; el análisis por área es
 * `AnalisisAlumno` montado en la página (`enPagina`); y para editar abre lo
 * de siempre (`EditarAlumno`, `MedidasAlumno`, `EvidenciasGaleria`).
 *
 * La clase es la de `?grupo_id=` o, si no, la activa: como la pestaña
 * «Alumnado», el expediente puede ser de otra clase que la de la barra. Es
 * una pantalla del docente: enseña todas las comparativas.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAspecto } from '@/useAspecto'
import type { Alumno, Asignatura, Grupo, Medida } from '@/db/localDb'
import type { NotaArea } from '@/db/calculo'
import { calificativo } from '@/db/calculo'
import { getAlumnosByGrupo, getAsignaturas, getEvidenciasAlumno, getGrupo, getResumenCurso } from '@/db/queries'
import { etiquetaMedida, medidasDelAlumno } from '@/db/medidas'
import { useDatosSensibles } from '@/db/datosSensibles'
import { fechaLegible } from '@/db/tutorias'
import { useClaseActiva } from '@/contexto/ClaseActiva'
import { useT } from '@/i18n'
import Icono from '@/components/comunes/Icono'
import AnalisisAlumno from '@/components/AnalisisAlumno'
import HistorialTutorias from '@/components/HistorialTutorias'
import MedidasAlumno from '@/components/MedidasAlumno'
import EvidenciasGaleria from '@/components/EvidenciasGaleria'
import { EditarAlumno } from '@/components/AlumnadoClase'
import ImprimirExpediente from '@/components/ImprimirExpediente'
import type { SeccionExpediente } from '@/db/expediente'

const TRIMESTRES = [1, 2, 3] as const
const cifra = (v: number | null | undefined) => v == null ? '—' : v.toFixed(2).replace('.', ',')
const boton = { display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, minWidth: 44, justifyContent: 'center', padding: '0 14px', fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' } as const
const th = { textAlign: 'right', padding: '6px 10px', fontSize: 12, color: 'var(--gris-600)' } as const
const td = { textAlign: 'right', padding: '8px 10px', fontVariantNumeric: 'tabular-nums' } as const
const tituloSeccion = { fontSize: 17, fontWeight: 700, margin: '0 0 10px' } as const

type Abierto = 'ficha' | 'medidas' | 'evidencias' | null

/** Una sección del expediente, con su ancla: la fase de imprimir las recorre por `data-expediente-seccion`. */
function Seccion({ id, titulo, alImprimir, children }: { id: string; titulo: string; alImprimir?: () => void; children: React.ReactNode }) {
  const tr = useT()
  return (
    <section className="card" id={`expediente-${id}`} data-expediente-seccion={id} style={{ padding: '16px 18px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <h2 style={{ ...tituloSeccion, margin: 0, flex: '1 1 200px' }}>{titulo}</h2>
        {alImprimir && (
          <button type="button" className="btn-secondary" data-expediente-imprimir-seccion={id} style={{ ...boton, fontSize: 13 }} onClick={alImprimir}>
            <Icono nombre="informes" lado={16} /> {tr('imprimirExp.abrirSeccion')}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

export default function ExpedientePage() {
  const tr = useT()
  const navegar = useNavigate()
  const sensibles = useDatosSensibles()
  const conLamina = useAspecto() === 'lamina'
  const { alumnoId: alumnoParam } = useParams()
  const [params] = useSearchParams()
  const activa = useClaseActiva()
  const alumnoId = Number(alumnoParam)
  const pedida = Number(params.get('grupo_id'))
  const grupoId = pedida > 0 ? pedida : activa.grupoId

  const [grupo, setGrupo] = useState<Grupo | null>(null)
  const [alumnos, setAlumnos] = useState<Alumno[] | null>(null)
  const [areas, setAreas] = useState<Asignatura[]>([])
  const [notas, setNotas] = useState<Map<number, NotaArea | null>>(new Map())
  const [medidas, setMedidas] = useState<Map<number, Medida[]>>(new Map())
  const [evidencias, setEvidencias] = useState<number | null>(null)
  const [areaId, setAreaId] = useState<number | null>(null)
  const [abierto, setAbierto] = useState<Abierto>(null)
  // undefined: cerrado · null: el expediente entero · una lista: solo esas secciones
  const [imprimiendo, setImprimiendo] = useState<SeccionExpediente[] | null | undefined>(undefined)
  const [aviso, setAviso] = useState<string | null>(null)
  // Sube al cerrar un editor: el nombre, las notas o las medidas pueden haber cambiado.
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (!grupoId) return
    let vigente = true
    Promise.all([getGrupo(grupoId), getAlumnosByGrupo(grupoId), getAsignaturas(grupoId)]).then(([g, als, as]) => {
      if (!vigente) return
      setGrupo(g ?? null); setAlumnos(als); setAreas(as)
      setAreaId(id => id != null && as.some(a => a.id === id) ? id : as[0]?.id ?? null)
    }).catch(e => { if (vigente) setAviso(tr('expediente.noSePudo', { motivo: (e as Error).message })) })
    return () => { vigente = false }
  }, [grupoId, vuelta]) // eslint-disable-line react-hooks/exhaustive-deps

  // Las notas de todas las áreas: las del boletín. Cada área llega cuando está.
  useEffect(() => {
    if (!areas.length || !alumnoId) return
    let vigente = true
    setNotas(new Map()); setMedidas(new Map())
    for (const a of areas) {
      getResumenCurso(a.id!).then(r => {
        if (!vigente) return
        setNotas(antes => new Map(antes).set(a.id!, r?.notas.get(alumnoId) ?? null))
        setMedidas(antes => new Map(antes).set(a.id!, r?.medidas.get(alumnoId) ?? []))
      }).catch(e => { if (vigente) setAviso(tr('expediente.noSePudo', { motivo: (e as Error).message })) })
    }
    return () => { vigente = false }
  }, [areas, alumnoId, vuelta]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sensibles.evidencias || !alumnoId) { setEvidencias(null); return }
    let vigente = true
    getEvidenciasAlumno(alumnoId).then(es => { if (vigente) setEvidencias(es.length) }).catch(() => { if (vigente) setEvidencias(null) })
    return () => { vigente = false }
  }, [alumnoId, sensibles.evidencias, vuelta])

  const posicion = useMemo(() => alumnos?.findIndex(a => a.id === alumnoId) ?? -1, [alumnos, alumnoId])
  const alumno = posicion >= 0 ? alumnos![posicion] : null
  const anterior = posicion > 0 ? alumnos![posicion - 1] : null
  const siguiente = alumnos && posicion >= 0 && posicion < alumnos.length - 1 ? alumnos[posicion + 1] : null
  const ruta = (a: Alumno) => `/expediente/${a.id}?grupo_id=${grupoId}`
  // Con Lámina el expediente es de Seguimiento y vuelve a su lista; con el aspecto de siempre, al alumnado de la clase
  const alAlumnado = conLamina ? '/seguimiento?vista=expedientes' : grupoId ? `/alumnos?grupo_id=${grupoId}` : '/grupos'
  const rotuloVolver = tr(conLamina ? 'expediente.volverSeguimiento' : 'expediente.volver')
  const conMedidas = sensibles.neae
    ? areas.map(a => ({ area: a, lista: medidasDelAlumno(medidas.get(a.id!)) })).filter(x => x.lista.length)
    : []

  if (activa.cargando || (grupoId && alumnos === null && !aviso)) return <p style={{ color: 'var(--gris-600)' }}>{tr('expediente.cargando')}</p>
  if (!grupoId || !alumno || !grupo) {
    return (
      <div className="card" data-expediente-vacio style={{ padding: 24 }}>
        <p style={{ margin: '0 0 12px' }}>{aviso ?? tr('expediente.noEsta')}</p>
        <Link className="btn-secondary" to={alAlumnado} style={boton}>{rotuloVolver}</Link>
      </div>
    )
  }

  const nombre = `${alumno.apellidos}, ${alumno.nombre}`
  const cerrarEditor = () => { setAbierto(null); setVuelta(v => v + 1) }

  return (
    <div data-expediente={alumno.id}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 14px', marginBottom: 14 }}>
        <div style={{ flex: '1 1 240px' }}>
          <div style={{ fontSize: 12, letterSpacing: 1, color: 'var(--gris-600)' }}>{tr('expediente.antetitulo')} · {grupo.nombre}</div>
          <h1 className="page-title" data-expediente-nombre style={{ margin: 0 }}>
            {nombre}
            {alumno.neae && sensibles.neae ? <span className="badge" style={{ marginLeft: 10, fontSize: 11, verticalAlign: 'middle' }}>NEAE</span> : null}
          </h1>
        </div>
        <button type="button" className="btn-primary" data-expediente-imprimir style={boton} onClick={() => setImprimiendo(null)}>
          <Icono nombre="informes" lado={16} /> {tr('imprimirExp.abrir')}
        </button>
        <Link className="btn-secondary" to={alAlumnado} data-expediente-volver style={boton}>
          <Icono nombre="alumnado" lado={16} /> {rotuloVolver}
        </Link>
        {anterior
          ? <Link className="btn-secondary" to={ruta(anterior)} data-expediente-anterior aria-label={tr('expediente.anterior')} title={`${anterior.apellidos}, ${anterior.nombre}`} style={boton}><Icono nombre="anterior" lado={16} /></Link>
          : null}
        {siguiente
          ? <Link className="btn-secondary" to={ruta(siguiente)} data-expediente-siguiente aria-label={tr('expediente.siguiente')} title={`${siguiente.apellidos}, ${siguiente.nombre}`} style={boton}><Icono nombre="siguiente" lado={16} /></Link>
          : null}
      </div>

      {aviso && <div role="alert" style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--mal-tinta)' }}>{aviso}</div>}

      <Seccion id="notas" titulo={tr('expediente.notas')} alImprimir={() => setImprimiendo(['notas'])}>
        {areas.length === 0 ? <p style={{ margin: 0, color: 'var(--gris-600)' }}>{tr('expediente.sinAreas')}</p> : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: 'left' }}>{tr('expediente.area')}</th>
                    {TRIMESTRES.map(t => <th key={t} style={th}>{tr('expediente.trimestre', { n: t })}</th>)}
                    <th style={th}>{tr('expediente.final')}</th>
                    <th style={th} aria-label={tr('expediente.verArea')} />
                  </tr>
                </thead>
                <tbody>
                  {areas.map(a => {
                    const n = notas.get(a.id!)
                    const lista = notas.has(a.id!)
                    const nota = (v: number | null | undefined) => !lista ? '…'
                      : <span style={{ color: v == null ? 'var(--gris-500)' : calificativo(v).color, fontWeight: 600 }}>{cifra(v)}</span>
                    return (
                      <tr key={a.id} data-expediente-area={a.id} aria-current={a.id === areaId ? 'true' : undefined}
                        style={{ borderTop: '1px solid var(--gris-200)', fontWeight: a.id === areaId ? 700 : 400 }}>
                        <td style={{ padding: '8px 10px' }}>{a.nombre_display || a.nombre}</td>
                        {TRIMESTRES.map(t => <td key={t} style={td}>{nota(n?.trimestres[t])}</td>)}
                        <td style={td} data-expediente-final>{nota(n?.final)}</td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>
                          <Link className="btn-secondary" to={`/evaluacion?grupo_id=${grupoId}&asignatura_id=${a.id}&alumno=${alumno.id}`}
                            data-expediente-calificar={a.id} title={tr('expediente.calificarNota')}
                            aria-label={tr('expediente.calificarEn', { area: a.nombre_display || a.nombre })}
                            style={{ ...boton, fontSize: 13, marginRight: 6 }}>
                            {tr('expediente.calificar')}
                          </Link>
                          <button type="button" className="btn-secondary" data-expediente-ver-area={a.id} style={{ ...boton, fontSize: 13 }}
                            onClick={() => { setAreaId(a.id!); document.getElementById('expediente-area')?.scrollIntoView({ block: 'start' }) }}>
                            {tr('expediente.verArea')}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--gris-600)', margin: '8px 0 0' }}>{tr('expediente.notasNota')}</p>
          </>
        )}
      </Seccion>

      {areaId != null && (
        <Seccion id="area" titulo={tr('expediente.porArea')} alImprimir={() => setImprimiendo(['analisis', 'respuestas'])}>
          <AnalisisAlumno key={`${alumno.id}:${vuelta}`} enPagina alumno={alumno} grupoId={grupoId} asignaturaId={areaId} onCerrar={() => {}} />
        </Seccion>
      )}

      <Seccion id="tutorias" titulo={tr('expediente.tutorias')} alImprimir={() => setImprimiendo(['tutorias'])}>
        <HistorialTutorias key={alumno.id} alumnoId={alumno.id!} grupoId={grupoId} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Link className="btn-secondary" to={`/tutorias?alumno=${alumno.id}`} data-expediente-tutorias style={boton}>{tr('expediente.verTutorias')}</Link>
          <Link className="btn-secondary" to={`/tutorias?alumno=${alumno.id}&preparar=1`} data-expediente-preparar style={boton}>{tr('seguimiento.preparar')}</Link>
        </div>
      </Seccion>

      {sensibles.neae && (
        <Seccion id="medidas" titulo={tr('expediente.medidas')} alImprimir={() => setImprimiendo(['medidas'])}>
          {conMedidas.length === 0
            ? <p style={{ margin: '0 0 10px', color: 'var(--gris-600)' }}>{tr('expediente.sinMedidas')}</p>
            : (
              <ul style={{ margin: '0 0 10px', paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
                {conMedidas.map(({ area, lista }) => (
                  <li key={area.id} data-expediente-medida={area.id}>
                    <strong>{area.nombre_display || area.nombre}</strong>: {lista.map(m => etiquetaMedida(m).texto).join(' · ')}
                  </li>
                ))}
              </ul>
            )}
          <button type="button" className="btn-secondary" data-expediente-medidas-abrir style={boton} onClick={() => setAbierto('medidas')}>
            {tr('expediente.editarMedidas')}
          </button>
        </Seccion>
      )}

      {sensibles.evidencias && (
        <Seccion id="evidencias" titulo={tr('expediente.evidencias')}>
          <p style={{ margin: '0 0 10px', fontSize: 14 }} data-expediente-evidencias-cuantas>
            {evidencias == null ? '…' : evidencias === 0 ? tr('expediente.sinEvidencias') : tr('expediente.cuantasEvidencias', { n: evidencias })}
          </p>
          <button type="button" className="btn-secondary" data-expediente-evidencias-abrir style={boton} onClick={() => setAbierto('evidencias')}>
            {tr('expediente.verEvidencias')}
          </button>
        </Seccion>
      )}

      <Seccion id="datos" titulo={tr('expediente.datos')} alImprimir={() => setImprimiendo(['datos'])}>
        <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', margin: '0 0 12px', fontSize: 14 }}>
          <dt style={{ color: 'var(--gris-600)' }}>{tr('expediente.clase')}</dt><dd style={{ margin: 0 }}>{grupo.nombre}</dd>
          {alumno.codigo_cifrado && <><dt style={{ color: 'var(--gris-600)' }}>{tr('expediente.codigo')}</dt><dd style={{ margin: 0, fontFamily: 'var(--f-mono, monospace)' }}>{alumno.codigo_cifrado}</dd></>}
          {alumno.fecha_nacimiento && <><dt style={{ color: 'var(--gris-600)' }}>{tr('ficha.nacimiento')}</dt><dd style={{ margin: 0 }} data-expediente-nacimiento>{fechaLegible(alumno.fecha_nacimiento)}</dd></>}
          {alumno.contacto_familia?.trim() && <><dt style={{ color: 'var(--gris-600)' }}>{tr('ficha.contacto')}</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }} data-expediente-contacto>{alumno.contacto_familia}</dd></>}
          {sensibles.salud && <>
            <dt style={{ color: 'var(--gris-600)' }}>{tr('ficha.salud')}</dt>
            <dd style={{ margin: 0, whiteSpace: 'pre-wrap' }} data-expediente-salud>
              {alumno.salud?.trim() || <span style={{ color: 'var(--gris-600)' }}>{tr('ficha.saludNada')}</span>}
            </dd>
          </>}
          <dt style={{ color: 'var(--gris-600)' }}>{tr('expediente.observaciones')}</dt>
          <dd style={{ margin: 0, whiteSpace: 'pre-wrap' }} data-expediente-observaciones>
            {alumno.observaciones?.trim() || <span style={{ color: 'var(--gris-600)' }}>{tr('expediente.sinObservaciones')}</span>}
          </dd>
        </dl>
        <button type="button" className="btn-secondary" data-expediente-editar style={boton} onClick={() => setAbierto('ficha')}>
          <Icono nombre="editar" lado={16} /> {tr('expediente.editarFicha')}
        </button>
      </Seccion>

      {abierto === 'ficha' && (
        // Guardar puede quitarlo de la clase: si ya no está, la página lo dice y ofrece volver.
        <EditarAlumno alumno={alumno} grupoId={grupoId} onCerrar={() => setAbierto(null)} onGuardado={cerrarEditor} />
      )}
      {abierto === 'medidas' && <MedidasAlumno alumno={alumno} grupo={grupo} onCerrar={cerrarEditor} onCambio={() => setVuelta(v => v + 1)} />}
      {imprimiendo !== undefined && (
        <ImprimirExpediente alumno={alumno} grupo={grupo} areas={areas} soloSecciones={imprimiendo} onCerrar={() => setImprimiendo(undefined)} />
      )}
      {abierto === 'evidencias' && <EvidenciasGaleria alumno={alumno} onClose={cerrarEditor} />}
    </div>
  )
}
