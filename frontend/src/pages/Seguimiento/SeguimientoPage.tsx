/**
 * Seguimiento del grupo: cómo va cada criterio y cada alumno.
 *
 * La clase y el área salen de la barra de contexto (`ClaseActiva`), no de un
 * selector propio: así seguir a un grupo aquí y calificarlo en el calificador
 * es seguir al mismo grupo.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { getResumenPorCriterio, getCalificacionesPorGrupo, getInstrumentos, getUnidades, getMedidasDeAsignatura } from '@/db/queries'
import { useClaseActiva } from '@/contexto/ClaseActiva'
import { useParametrosClase } from '@/contexto/useParametrosClase'
import { calcularNotaArea, calificativo, normalizarReglaArea, normalizarReglaFinal, perfilCompetencial, pesosVinculoDeUnidades, pesosDeUnidades, type NotaCompetencia } from '@/db/calculo'
import type { Alumno, Instrumento, Calificacion } from '@/db/localDb'
import AnalisisAlumno from '@/components/AnalisisAlumno'
import { verNeae } from '@/db/datosSensibles'
import CompetenciasClaveGrupo from '@/components/CompetenciasClaveGrupo'
import Pestanas from '@/components/comunes/Pestanas'
import HubSeguimiento, { VolverASeguimiento, type VistaSeguimiento } from './HubSeguimiento'
import ExpedientesClase from './ExpedientesClase'
import { useAspecto } from '@/useAspecto'
import { numero, useT } from '@/i18n'

type FilaAlumno = {
  alumno: Alumno
  trimestres: Record<number, number | null>
  final: number | null
  evaluados: number
}

export default function SeguimientoPage() {
  useParametrosClase()
  const { grupos, grupoId, asignaturas, asignaturaId, cargando: cargandoClase } = useClaseActiva()
  const [datosCriterios, setDatosCriterios] = useState<any[]>([])
  const [datosCompetencias, setDatosCompetencias] = useState<any[]>([])
  const [filas, setFilas] = useState<FilaAlumno[]>([])
  /** El alumno cuyo análisis frente al grupo está abierto. */
  const [analisisDe, setAnalisisDe] = useState<Alumno | null>(null)
  const [cargando, setCargando] = useState(false)
  // La mirada va en la dirección (`?vista=`): con Lámina, sin ella se está en el hub
  const [params, setParams] = useSearchParams()
  const pedida = params.get('vista')
  const vista: VistaSeguimiento = pedida === 'competencias' || pedida === 'clave' || pedida === 'alumnado' || pedida === 'expedientes' ? pedida : 'criterios'
  const setVista = (v: VistaSeguimiento) => { const p = new URLSearchParams(params); p.set('vista', v); setParams(p, { replace: !!pedida }) }
  const conLamina = useAspecto() === 'lamina'
  const enHub = conLamina && !pedida
  const tr = useT()

  useEffect(() => {
    if (!asignaturaId || !grupoId) { setDatosCriterios([]); setFilas([]); return }
    setCargando(true)

    Promise.all([
      getResumenPorCriterio(asignaturaId),
      getCalificacionesPorGrupo(grupoId),
      getInstrumentos(asignaturaId),
      getUnidades(asignaturaId),
      getMedidasDeAsignatura(asignaturaId),
    ]).then(([rows, { alumnos, calificaciones, asignaturas: asigsDet }, instrumentos, unidades, medidas]) => {
      // Gráfica por criterio
      const mapa: Record<string, any> = {}
      for (const r of rows) {
        if (!mapa[r.criterio_id]) mapa[r.criterio_id] = { criterio: r.criterio_id }
        mapa[r.criterio_id][`${r.trimestre}T`] = Math.round(r.media * 10) / 10
      }
      setDatosCriterios(Object.values(mapa).sort((a: any, b: any) =>
        a.criterio.localeCompare(b.criterio, 'es', { numeric: true })))

      // Tabla por alumno con notas ponderadas de verdad
      const asig = asigsDet.find(a => a.id === asignaturaId)
      const instrIds = new Set(instrumentos.map(i => i.id!))
      const pesosCriterio = new Map<string, number>()
      for (const u of unidades) {
        for (const c of u.criterios) {
          pesosCriterio.set(c.criterio_id, Math.max(pesosCriterio.get(c.criterio_id) ?? 0, c.peso || 1))
        }
      }
      const pesosVinculo = pesosVinculoDeUnidades(unidades)

      // Perfil competencial del grupo: media de las notas de cada alumno
      const acumulado = new Map<string, { etiqueta: string; suma: Record<number, number[]>; final: number[] }>()

      setFilas(alumnos.map(al => {
        const propias: Calificacion[] = calificaciones.filter(
          c => c.alumno_id === al.id && instrIds.has(c.instrumento_id))
        const n = calcularNotaArea(
          asignaturaId, propias, instrumentos as Instrumento[],
          asig?.pesos_trimestres, pesosCriterio, pesosVinculo, normalizarReglaFinal(asig?.regla_final),
          normalizarReglaArea(asig?.regla_area),
          { medidas: medidas.get(al.id!), pesosUnidad: pesosDeUnidades(asig?.regla_unidades, unidades) })

        for (const comp of perfilCompetencial(n.criterios, pesosCriterio) as NotaCompetencia[]) {
          const e = acumulado.get(comp.numero) ??
            { etiqueta: `CE${comp.numero}`, suma: { 1: [], 2: [], 3: [] }, final: [] }
          for (const t of [1, 2, 3]) if (comp.trimestres[t] != null) e.suma[t].push(comp.trimestres[t]!)
          if (comp.final != null) e.final.push(comp.final)
          acumulado.set(comp.numero, e)
        }

        return {
          alumno: al,
          trimestres: n.trimestres,
          final: n.final,
          evaluados: n.criterios.length,
        }
      }))

      const media = (xs: number[]) => xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null
      setDatosCompetencias(
        [...acumulado.entries()]
          .sort((a, b) => Number(a[0]) - Number(b[0]))
          .map(([, e]) => ({
            competencia: e.etiqueta,
            '1T': media(e.suma[1]), '2T': media(e.suma[2]), '3T': media(e.suma[3]),
            Final: media(e.final),
          })))

      setCargando(false)
    }).catch(() => setCargando(false))
  }, [asignaturaId, grupoId])

  const mediaGrupo = useMemo(() => {
    const vals = filas.map(f => f.final).filter((v): v is number => v != null)
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
  }, [filas])

  // Las miradas que no salen de las notas del área elegida
  const sinNotas = vista === 'clave' || vista === 'expedientes'

  const enRiesgo = filas.filter(f => f.final != null && f.final < 5).length

  if (cargandoClase) return <p style={{ color: 'var(--gris-600)' }}>Cargando…</p>

  if (grupos.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--gris-600)' }}>
        Crea una clase para poder hacerle seguimiento.{' '}
        <Link to="/grupos/nuevo" style={{ color: 'var(--azul-500)', fontWeight: 600 }}>Crear clase →</Link>
      </div>
    )
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <h1 className="page-title" style={{ marginBottom: 0 }}>Seguimiento</h1>
      </div>

      {!enHub && conLamina && <VolverASeguimiento titulo={vista === 'expedientes' ? tr('seguimiento.expedientesTitulo')
        : tr('seguimiento.notasDe', { area: asignaturas.find(a => a.id === asignaturaId)?.nombre_display ?? '' })} />}

      {enHub && grupoId ? (
        <HubSeguimiento grupoId={grupoId} area={asignaturas.find(a => a.id === asignaturaId)?.nombre_display ?? asignaturas[0]?.nombre_display ?? null} alAbrir={setVista} />
      ) : vista === 'expedientes' && grupoId && (conLamina || asignaturas.length === 0) ? (
        // Los expedientes son del alumnado, no del área: con Lámina van solos, sin el resumen de notas
        <ExpedientesClase grupoId={grupoId} />
      ) : asignaturas.length === 0 ? (
        <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
          Esta clase no tiene áreas todavía.{' '}
          <Link to={`/grupos/${grupoId}?pestana=areas`} style={{ color: 'var(--azul-500)', fontWeight: 600 }}>Elegir áreas →</Link>
        </div>
      ) : (
        <>
          {/* Resumen */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 18 }}>
            <Tarjeta titulo="Media del grupo" valor={numero(mediaGrupo)}
              color={mediaGrupo != null ? calificativo(mediaGrupo).color : 'var(--gris-500)'}
              pie={mediaGrupo != null ? calificativo(mediaGrupo).etiqueta : 'sin calificaciones'} />
            <Tarjeta titulo="Alumnado evaluado"
              valor={`${filas.filter(f => f.final != null).length}/${filas.length}`} color="var(--azul-700)" />
            <Tarjeta titulo="Por debajo de 5" valor={String(enRiesgo)}
              color={enRiesgo > 0 ? 'var(--rojo-500)' : 'var(--verde-500)'}
              pie={enRiesgo > 0 ? 'necesitan refuerzo' : 'nadie suspende'} />
            <Tarjeta titulo="Criterios con datos" valor={String(datosCriterios.length)} color="var(--gris-600)" />
          </div>

          <Pestanas etiqueta="Qué se mira del seguimiento" style={{ marginBottom: 14 }} activa={vista} alCambiar={setVista}
            pestanas={[
              { id: 'criterios', etiqueta: '📊 Por criterio' },
              { id: 'competencias', etiqueta: '🎯 Por competencia específica' },
              { id: 'clave', etiqueta: '🔑 Competencias clave' },
              { id: 'alumnado', etiqueta: '👥 Por alumno' },
              { id: 'expedientes', etiqueta: tr('seguimiento.expedientes') },
            ]} />

          {/* Mira todas las áreas de la clase: no depende de la que haya elegida */}
          {vista === 'clave' && grupoId && <CompetenciasClaveGrupo grupoId={grupoId} />}
          {vista === 'expedientes' && grupoId && <ExpedientesClase grupoId={grupoId} />}

          {cargando && !sinNotas && <p style={{ color: 'var(--gris-600)' }}>Calculando…</p>}

          {!cargando && !sinNotas && datosCriterios.length === 0 && (
            <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
              Todavía no hay calificaciones en esta área.{' '}
              <Link to="/evaluacion" style={{ color: 'var(--azul-500)', fontWeight: 600 }}>
                Ir al calificador →
              </Link>
            </div>
          )}

          {!cargando && datosCriterios.length > 0 && vista === 'criterios' && (
            <div className="card">
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
                Media por criterio — comparativa trimestral
              </h2>
              <p style={{ fontSize: 12.5, color: 'var(--gris-600)', marginBottom: 18 }}>
                Media del grupo en cada criterio de evaluación. La línea marca el aprobado.
              </p>
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={datosCriterios} margin={{ top: 5, right: 20, left: 0, bottom: 70 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--gris-300)" />
                  <XAxis dataKey="criterio" angle={-45} textAnchor="end" interval={0} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => (typeof v === 'number' ? numero(v) : v)} />
                  <Legend />
                  <ReferenceLine y={5} stroke="var(--rojo-500)" strokeDasharray="4 4" />
                  <Bar dataKey="1T" name="1er trim." fill="#2e6db4" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="2T" name="2º trim."  fill="#27a35a" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="3T" name="3er trim." fill="#e07b10" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {!cargando && datosCompetencias.length > 0 && vista === 'competencias' && (
            <div className="card">
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
                Perfil por competencia específica
              </h2>
              <p style={{ fontSize: 12.5, color: 'var(--gris-600)', marginBottom: 18 }}>
                Media del grupo en cada competencia específica del área, agrupando sus criterios.
                Es la lectura que pide la evaluación competencial LOMLOE.
              </p>
              <ResponsiveContainer width="100%" height={330}>
                <BarChart data={datosCompetencias} margin={{ top: 5, right: 20, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--gris-300)" />
                  <XAxis dataKey="competencia" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => (typeof v === 'number' ? numero(v) : v)} />
                  <Legend />
                  <ReferenceLine y={5} stroke="var(--rojo-500)" strokeDasharray="4 4" />
                  <Bar dataKey="1T" name="1er trim." fill="#2e6db4" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="2T" name="2º trim."  fill="#27a35a" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="3T" name="3er trim." fill="#e07b10" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Final" name="Final"  fill="#0f2d4a" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {!cargando && datosCriterios.length > 0 && vista === 'alumnado' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                <thead>
                  <tr style={{ background: 'var(--azul-900)', color: 'white' }}>
                    <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 600 }}>Alumno</th>
                    <th style={{ padding: '10px', textAlign: 'right', fontWeight: 600, width: 78 }}>1er tr.</th>
                    <th style={{ padding: '10px', textAlign: 'right', fontWeight: 600, width: 78 }}>2º tr.</th>
                    <th style={{ padding: '10px', textAlign: 'right', fontWeight: 600, width: 78 }}>3er tr.</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, width: 96 }}>Final</th>
                    <th style={{ padding: '10px', textAlign: 'right', fontWeight: 600, width: 90 }}>Criterios</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 600 }}>{tr('seguimiento.tutoria')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f, i) => {
                    const c = calificativo(f.final)
                    return (
                      <tr key={f.alumno.id} style={{ background: i % 2 ? 'var(--gris-100)' : 'white' }}>
                        <td style={{ padding: '9px 14px', fontWeight: 500 }}>
                          <button type="button" data-analisis-abrir={f.alumno.id} onClick={() => setAnalisisDe(f.alumno)}
                            title="Ver su análisis frente al grupo"
                            style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 500, color: 'var(--azul-700)', textDecoration: 'underline', cursor: 'pointer', textAlign: 'left' }}>
                            {f.alumno.apellidos}, {f.alumno.nombre}
                          </button>
                          {f.alumno.neae && verNeae() ? <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--ambar-500)', fontWeight: 700 }}>NEAE</span> : null}
                        </td>
                        {[1, 2, 3].map(t => (
                          <td key={t} style={{ padding: '9px 10px', textAlign: 'right', color: 'var(--gris-600)' }}>
                            {numero(f.trimestres[t])}
                          </td>
                        ))}
                        <td style={{ padding: '9px 14px', textAlign: 'right' }}>
                          <span style={{
                            display: 'inline-block', minWidth: 46, padding: '3px 8px', borderRadius: 6,
                            background: f.final == null ? 'var(--gris-100)' : c.color,
                            color: f.final == null ? 'var(--gris-500)' : 'white',
                            fontWeight: 700, fontSize: 13,
                          }}>
                            {numero(f.final)}
                          </span>
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', color: 'var(--gris-500)', fontSize: 12 }}>
                          {f.evaluados}
                        </td>
                        <td style={{ padding: '4px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <Link className="btn-secondary" to={`/expediente/${f.alumno.id}?grupo_id=${grupoId}`} data-seguimiento-expediente={f.alumno.id}
                            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', marginRight: 6, textDecoration: 'none', whiteSpace: 'nowrap', fontSize: 13 }}>
                            {tr('expediente.abrir')}
                          </Link>
                          <Link className="btn-secondary" to={`/tutorias?alumno=${f.alumno.id}&preparar=1`} data-preparar-tutoria={f.alumno.id}
                            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', textDecoration: 'none', whiteSpace: 'nowrap', fontSize: 13 }}>
                            {tr('seguimiento.preparar')}
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {analisisDe && grupoId && (
        <AnalisisAlumno alumno={analisisDe} grupoId={grupoId} asignaturaId={asignaturaId} onCerrar={() => setAnalisisDe(null)} />
      )}
    </>
  )
}

function Tarjeta({ titulo, valor, color, pie }: { titulo: string; valor: string; color: string; pie?: string }) {
  return (
    <div className="card" style={{ padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--gris-500)', marginBottom: 5 }}>
        {titulo}
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color }}>{valor}</div>
      {pie && <div style={{ fontSize: 11.5, color: 'var(--gris-500)', marginTop: 2 }}>{pie}</div>}
    </div>
  )
}
