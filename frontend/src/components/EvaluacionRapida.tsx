/**
 * Panel de evaluación rápida táctil: se abre tras escanear el QR de la mesa
 * de un alumno (o al tocarlo en el plano de clase). Pensado para tablet:
 * botones grandes, guardado inmediato, evidencia fotográfica en un toque.
 *
 * Al igual que el calificador, obedece a la programación: al elegir un
 * criterio se ofrece el instrumento que la programación le ha asignado,
 * no una lista suelta de instrumentos del área.
 */
import { numero } from '@/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getGruposDeAlumno, getAsignaturas, getInstrumentos, getUnidades,
  getRubrica, getCalificacionUnica, saveCalificaciones,
  crearEvidencia, contarEvidenciasAlumno,
  getMapaCriterioInstrumento, getMapaCriterioInstrumentoAsignatura, type VinculoInstrumento,
  getPrueba, getPruebasDeInstrumento, guardarExamenDeAlumno, getRespuestasDeExamen,
  type UnidadConCriterios, type PruebaGuardada,
} from '@/db/queries'
import CorregirPrueba from './CorregirPrueba'
import { notaDeRubrica, nivelANota, calificativo } from '@/db/calculo'
import { getInstrConfig } from '@/ia/instrumentosConfig'
import * as curriculo from '@/curriculo'
import type { Alumno, Grupo, Asignatura, Instrumento } from '@/db/localDb'
import InstrumentosManager from './InstrumentosManager'
import CapturaEvidencia, { type EvidenciaCapturada } from './CapturaEvidencia'
import { trimestreActual, aplicaEnTrimestre } from '@/db/calculo'
import { claveUnidad } from '@/db/migracionUnidades'
import { verNeae, verEvidencias } from '@/db/datosSensibles'

type Criterio = { id: string; descripcion: string }
type NivelRubrica = { nombre: string; valor: number; descripcion?: string }
type IndicadorRubrica = { nombre: string; peso?: number; descriptores?: Record<string, string> }

const CFG_KEY = 'miclase_evalrapida_cfg'

function leerCfg(): Record<string, any> {
  try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}') } catch { return {} }
}

interface Props {
  alumno: Alumno
  onCerrar: () => void
  onSiguiente?: () => void
}

export default function EvaluacionRapida({ alumno, onCerrar, onSiguiente }: Props) {
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [grupo, setGrupo] = useState<Grupo | null>(null)
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([])
  const [asignaturaId, setAsignaturaId] = useState<number | null>(null)
  const [instrumentos, setInstrumentos] = useState<Instrumento[]>([])
  const [unidades, setUnidades] = useState<UnidadConCriterios[]>([])
  const [unidadId, setUnidadId] = useState<number | null>(null)
  const [trimestre, setTrimestre] = useState<number>(() => leerCfg().trimestre || trimestreActual())
  const [criterios, setCriterios] = useState<Criterio[]>([])
  const [criterioId, setCriterioId] = useState<string>('')
  const [mapaInstr, setMapaInstr] = useState<Map<string, VinculoInstrumento[]>>(new Map())
  const [instrumentoId, setInstrumentoId] = useState<number | null>(null)
  const [niveles, setNiveles] = useState<NivelRubrica[]>([])
  const [indicadores, setIndicadores] = useState<IndicadorRubrica[]>([])
  /** nombre del indicador → valor del nivel marcado. */
  const [marcado, setMarcado] = useState<Record<string, number>>({})
  const [valorActual, setValorActual] = useState<number | null>(null)
  const [observacion, setObservacion] = useState('')
  const [nEvidencias, setNEvidencias] = useState(0)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [managerAbierto, setManagerAbierto] = useState(false)
  const [refrescoInstr, setRefrescoInstr] = useState(0)
  /** El examen con el que se corrige, si el instrumento es una prueba escrita y lo tiene. */
  const [prueba, setPrueba] = useState<PruebaGuardada | null>(null)
  const [pruebaSoloPorUnidad, setPruebaSoloPorUnidad] = useState(false)

  const asig = asignaturas.find(a => a.id === asignaturaId) || null
  const instrById = useMemo(() => new Map(instrumentos.map(i => [i.id!, i])), [instrumentos])

  // Instrumentos que la programación asigna al criterio elegido, filtrados por
  // el trimestre en curso igual que en el calificador: si los dos sitios no
  // aplican la misma regla, la misma casilla ofrece instrumentos distintos
  // según por dónde se entre.
  // Sin programación, se ofrecen todos los del área para no bloquear.
  const instrumentosDelCriterio = useMemo(() => {
    const candidatos = (mapaInstr.get(criterioId) || [])
      .map(x => instrById.get(x.instrumento_id))
      .filter((i): i is Instrumento => !!i)
      .filter(i => aplicaEnTrimestre(i.trimestres, trimestre))
    // Misma regla que la matriz: si un hijo evalúa el criterio, se califica
    // con el hijo y la familia solo resume.
    const conHijo = new Set(candidatos.map(i => i.familia_id).filter((f): f is number => f != null))
    const asignados = candidatos.filter(i => !conHijo.has(i.id!))
    // Sin programación, solo lo de primer nivel: los hijos no tienen criterios propios fuera de ella.
    const sueltos = instrumentos.filter(i => i.familia_id == null && aplicaEnTrimestre(i.trimestres, trimestre))
    return { lista: asignados.length ? asignados : sueltos, segunProgramacion: asignados.length > 0 }
  }, [mapaInstr, criterioId, instrById, instrumentos, trimestre])

  const instrumentoSel = instrumentosDelCriterio.lista.find(i => i.id === instrumentoId) || null

  // Criterios en los que un examen pone nota: los que la programación da a
  // este instrumento en la unidad elegida (o en toda el área), igual que en el
  // calificador. Si los dos sitios no repartieran a los mismos, corregir el
  // mismo examen daría notas distintas según por dónde se entrase.
  const destinosPrueba = useMemo(() => {
    const otros = [...mapaInstr.entries()]
      .filter(([c, lista]) => c !== criterioId && lista.some(x => x.instrumento_id === instrumentoId))
      .map(([c]) => c)
    return criterioId ? [criterioId, ...otros.sort()] : []
  }, [mapaInstr, criterioId, instrumentoId])

  // 1) Grupos del alumno → grupo activo (preferir el de la última configuración)
  useEffect(() => {
    getGruposDeAlumno(alumno.id!).then(gs => {
      setGrupos(gs)
      const cfg = leerCfg()
      setGrupo(gs.find(g => g.id === cfg.grupo_id) || gs[0] || null)
    })
    contarEvidenciasAlumno(alumno.id!).then(setNEvidencias)
  }, [alumno.id])

  // 2) Áreas del grupo
  useEffect(() => {
    if (!grupo?.id) { setAsignaturas([]); setAsignaturaId(null); return }
    getAsignaturas(grupo.id).then(d => {
      setAsignaturas(d)
      const cfg = leerCfg()
      setAsignaturaId((d.find(a => a.id === cfg.asignatura_id) || d[0])?.id ?? null)
    })
  }, [grupo?.id])

  // 3) Instrumentos y unidades del área
  useEffect(() => {
    if (!asignaturaId) { setInstrumentos([]); setUnidades([]); return }
    const cfg = leerCfg()
    getInstrumentos(asignaturaId).then(setInstrumentos)
    getUnidades(asignaturaId).then(us => {
      setUnidades(us)
      // La casilla lleva la unidad en la clave: con unidades hay que estar en
      // una. Se recuerda la última; si no vale, la primera del trimestre.
      const delTrimestre = us.filter(u => u.trimestre == null || u.trimestre === trimestre)
      setUnidadId(us.some(u => u.id === cfg.unidad_id) ? cfg.unidad_id : (delTrimestre[0] ?? us[0])?.id ?? null)
    })
  }, [asignaturaId, refrescoInstr])

  // 4) Mapa criterio → instrumento, según la unidad activa
  useEffect(() => {
    if (!asignaturaId) { setMapaInstr(new Map()); return }
    const p = unidadId
      ? getMapaCriterioInstrumento(unidadId)
      : getMapaCriterioInstrumentoAsignatura(asignaturaId)
    p.then(m => setMapaInstr(m as Map<string, VinculoInstrumento[]>))
  }, [asignaturaId, unidadId, refrescoInstr])

  // 5) Criterios del currículo, filtrados por la unidad activa
  useEffect(() => {
    if (!asig || !grupo) { setCriterios([]); return }
    curriculo.criterios(asig.nombre, grupo.curso, grupo.etapa, asig.comunidad || grupo.comunidad)
      .then((lista: Criterio[]) => {
        if (unidadId) {
          const u = unidades.find(u => u.id === unidadId)
          const ids = new Set((u?.criterios || []).map(c => c.criterio_id))
          const filtrados = lista.filter(c => ids.has(c.id))
          setCriterios(filtrados.length ? filtrados : lista)
        } else {
          setCriterios(lista)
        }
      })
      .catch(() => setCriterios([]))
  }, [asig?.id, unidadId, unidades])

  // Criterio por defecto al cambiar la lista
  useEffect(() => {
    setCriterioId(prev => criterios.some(c => c.id === prev) ? prev : (criterios[0]?.id || ''))
  }, [criterios])

  // Instrumento por defecto al cambiar de criterio
  useEffect(() => {
    const lista = instrumentosDelCriterio.lista
    setInstrumentoId(prev => (prev && lista.some(i => i.id === prev)) ? prev : (lista[0]?.id ?? null))
  }, [criterioId, instrumentosDelCriterio.lista])

  // Rúbrica del instrumento elegido: niveles E indicadores. Aquí pasaba lo
  // mismo que en el calificador — solo se leían los niveles, así que la
  // rúbrica se despachaba con un clic y sus indicadores no salían nunca.
  useEffect(() => {
    if (!instrumentoId) { setNiveles([]); setIndicadores([]); return }
    getRubrica(instrumentoId, unidadId).then(r => {
      if (!r) { setNiveles([]); setIndicadores([]); return }
      try {
        const nvs = JSON.parse(r.niveles_json) as NivelRubrica[]
        setNiveles(nvs.filter(n => typeof n.valor === 'number'))
        const inds = JSON.parse(r.indicadores_json) as IndicadorRubrica[]
        setIndicadores(Array.isArray(inds) ? inds.filter(i => i?.nombre) : [])
      } catch { setNiveles([]); setIndicadores([]) }
    })
  }, [instrumentoId, unidadId])

  // Examen del instrumento para la unidad elegida (o el general)
  const esPruebaEscrita = instrumentoSel?.tipo === 'prueba-escrita'
  useEffect(() => {
    if (!instrumentoId || !esPruebaEscrita) { setPrueba(null); setPruebaSoloPorUnidad(false); return }
    let vigente = true
    Promise.all([getPrueba(instrumentoId, unidadId), getPruebasDeInstrumento(instrumentoId)]).then(([p, todas]) => {
      if (!vigente) return
      setPrueba(p)
      setPruebaSoloPorUnidad(!p && todas.length > 0)
    })
    return () => { vigente = false }
  }, [instrumentoId, esPruebaEscrita, unidadId, refrescoInstr])

  // Nota ya registrada
  useEffect(() => {
    if (!instrumentoId || !criterioId) { setValorActual(null); return }
    let vigente = true
    ;(async () => {
      const c = await getCalificacionUnica(alumno.id!, instrumentoId, criterioId, trimestre, claveUnidad(unidadId))
      let marcas = c?.niveles_rubrica ?? {}
      // El examen puede estar corregido aunque este criterio no tenga nota suya.
      // Y solo las de ESTE examen, no las del que ocupó antes el sitio.
      if (prueba) {
        marcas = await getRespuestasDeExamen(alumno.id!, instrumentoId, trimestre, claveUnidad(unidadId), [criterioId, ...destinosPrueba], prueba.id)
      }
      if (!vigente) return
      setValorActual(c?.valor ?? null)
      setObservacion(c?.observacion ?? '')
      setMarcado(marcas)
    })()
    return () => { vigente = false }
  }, [alumno.id, instrumentoId, criterioId, trimestre, prueba])

  // Recordar la configuración para el siguiente escaneo
  useEffect(() => {
    if (!grupo || !asignaturaId) return
    localStorage.setItem(CFG_KEY, JSON.stringify({
      grupo_id: grupo.id, asignatura_id: asignaturaId, unidad_id: unidadId, trimestre,
    }))
  }, [grupo?.id, asignaturaId, unidadId, trimestre])

  const guardarNota = async (valor: number | null, niveles_rubrica?: Record<string, number> | null) => {
    if (!asig || !grupo || !instrumentoId || !criterioId) return
    setGuardando(true)
    try {
      const vinculadas = await saveCalificaciones([{
        alumno_id: alumno.id!, instrumento_id: instrumentoId, criterio_id: criterioId,
        asignatura: asig.nombre, curso: grupo.curso, etapa: grupo.etapa,
        comunidad: asig.comunidad || grupo.comunidad, trimestre,
        valor, observacion: observacion.trim() || null, unidad_id: claveUnidad(unidadId),
        ...(niveles_rubrica !== undefined ? { niveles_rubrica } : {}),
      }])
      setValorActual(valor)
      // Un vínculo puesto en el calificador vale también aquí, y se dice.
      const tambien = vinculadas > 0 ? ` y en ${vinculadas} criterio${vinculadas !== 1 ? 's' : ''} vinculado${vinculadas !== 1 ? 's' : ''}` : ''
      setMsg({ tipo: 'ok', texto: valor == null ? `Nota borrada${tambien}` : `${numero(valor)} guardado en ${criterioId}${tambien}` })
      setTimeout(() => setMsg(null), 2200)
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar la nota' })
    } finally { setGuardando(false) }
  }

  /** Igual que en el calificador: la nota la calcula la rúbrica, no se teclea. */
  const marcarIndicador = async (nombre: string, valor: number) => {
    const siguiente = { ...marcado }
    if (siguiente[nombre] === valor) delete siguiente[nombre]
    else siguiente[nombre] = valor
    setMarcado(siguiente)
    const { nota } = notaDeRubrica(indicadores, niveles, siguiente)
    await guardarNota(nota, siguiente)
  }

  /** Corregir el examen: mismo reparto que en el calificador (`guardarExamenDeAlumno`). */
  const guardarRespuestas = async (respuestas: Record<string, number>) => {
    if (!asig || !grupo || !instrumentoId || !criterioId || !prueba) return
    setMarcado(respuestas)
    setGuardando(true)
    try {
      const r = await guardarExamenDeAlumno({
        alumno_id: alumno.id!, instrumento_id: instrumentoId, trimestre, unidad_id: claveUnidad(unidadId),
        def: prueba.def, respuestas, destinos: destinosPrueba,
        area: { asignatura: asig.nombre, curso: grupo.curso, etapa: grupo.etapa, comunidad: asig.comunidad || grupo.comunidad },
        observacion: { criterio_id: criterioId, texto: observacion.trim() || null },
      })
      if (criterioId in r.porCriterio) setValorActual(r.porCriterio[criterioId])
      const tambien = r.tambien.length ? ` · también en ${r.tambien.map(t => t.nota != null && t.nota !== r.nota ? `${t.nombre} (${numero(t.nota)})` : t.nombre).join(', ')}` : ''
      setMsg({
        tipo: 'ok',
        texto: r.nota == null
          ? `Examen sin anotar: nota borrada${tambien}`
          : `Examen: ${numero(r.nota)}${r.criterios.length > 1 ? ` · nota puesta en ${r.criterios.join(', ')}` : ` guardado en ${criterioId}`}${tambien}`,
      })
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar el examen' })
    } finally { setGuardando(false) }
  }

  const resumen = notaDeRubrica(indicadores, niveles, marcado)
  const maxNivel = niveles.length ? Math.max(...niveles.map(n => n.valor)) : 0
  /** Con niveles e indicadores, la rúbrica pone la nota; si no, se teclea. */
  const calificaPorPrueba = !!prueba
  const calificaPorRubrica = !calificaPorPrueba && niveles.length > 0 && indicadores.length > 0

  const guardarEvidencia = async (ev: EvidenciaCapturada) => {
    setGuardando(true)
    try {
      await crearEvidencia({
        alumno_id: alumno.id!, asignatura_id: asignaturaId, criterio_id: criterioId || null,
        instrumento_id: instrumentoId, unidad_id: unidadId, trimestre,
        tipo: ev.tipo, mime: ev.mime, blob: ev.blob, duracion_ms: ev.duracion_ms ?? null,
        descripcion: observacion.trim() || undefined,
      })
      setNEvidencias(n => n + 1)
      const nombre = ev.tipo === 'foto' ? 'Foto' : ev.tipo === 'audio' ? 'Audio' : 'Vídeo'
      setMsg({ tipo: 'ok', texto: `${nombre} guardado como evidencia` })
      setTimeout(() => setMsg(null), 2200)
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar la evidencia' })
    } finally { setGuardando(false) }
  }

  const criterioSel = criterios.find(c => c.id === criterioId)
  const cal = calificativo(valorActual)

  return (
    <div className="card" style={{ maxWidth: 760 }}>
      {/* Cabecera con el alumno */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--azul-900)' }}>
            {alumno.apellidos}, {alumno.nombre}
            {alumno.neae && verNeae() ? <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--ambar-500)', fontWeight: 700 }}>NEAE</span> : null}
          </div>
          <div style={{ fontSize: 13, color: 'var(--gris-600)' }}>
            {grupo ? `${grupo.nombre} · ${grupo.curso_escolar}` : 'Sin clase activa'}
            {nEvidencias > 0 && verEvidencias() && ` · ${nEvidencias} evidencia${nEvidencias !== 1 ? 's' : ''}`}
          </div>
        </div>
        <button onClick={onCerrar} className="modal-close" aria-label="Cerrar panel">✕</button>
      </div>

      {grupos.length === 0 && (
        <div style={{ padding: 16, background: 'var(--ambar-100)', borderRadius: 8, fontSize: 13, color: 'var(--ambar-500)' }}>
          Este alumno no pertenece a ninguna clase activa.
        </div>
      )}

      {grupo && (
        <>
          {/* Configuración — se recuerda entre escaneos */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {grupos.length > 1 && (
              <select value={grupo.id} onChange={e => setGrupo(grupos.find(g => g.id === Number(e.target.value)) || null)}>
                {grupos.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
              </select>
            )}
            <select value={asignaturaId ?? ''} onChange={e => setAsignaturaId(Number(e.target.value) || null)}>
              {asignaturas.length === 0 && <option value="">Sin áreas</option>}
              {asignaturas.map(a => <option key={a.id} value={a.id}>{a.nombre_display}</option>)}
            </select>
            {unidades.length > 0 && (
              <select value={unidadId ?? ''} onChange={e => setUnidadId(e.target.value ? Number(e.target.value) : null)} aria-label="Unidad">
                {unidades.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
              </select>
            )}
            <select value={trimestre} onChange={e => setTrimestre(Number(e.target.value))}>
              <option value={1}>1er trim.</option>
              <option value={2}>2º trim.</option>
              <option value={3}>3er trim.</option>
            </select>
            <button onClick={() => setManagerAbierto(true)} className="btn-secondary"
              title="Gestionar instrumentos de esta área" aria-label="Gestionar instrumentos"
              style={{ fontSize: 13, padding: '6px 10px' }}>⚙</button>
          </div>

          {/* Criterios */}
          {criterios.length > 0 ? (
            <>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {criterios.map(c => {
                  const conInstr = (mapaInstr.get(c.id) || []).length > 0
                  const activo = criterioId === c.id
                  return (
                    <button key={c.id} onClick={() => setCriterioId(c.id)} title={c.descripcion}
                      style={{
                        padding: '8px 12px', borderRadius: 18, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                        border: '2px solid', minHeight: 42,
                        borderColor: activo ? 'var(--azul-700)' : conInstr ? 'var(--gris-300)' : '#fed7aa',
                        background: activo ? 'var(--azul-700)' : 'white',
                        color: activo ? 'white' : conInstr ? 'var(--gris-600)' : 'var(--aviso-fuerte)',
                      }}>
                      {c.id}
                      {!conInstr && <span style={{ marginLeft: 4, fontSize: 10 }}>⚠</span>}
                    </button>
                  )
                })}
              </div>
              {criterioSel && (
                <div style={{ fontSize: 12.5, color: 'var(--gris-600)', marginBottom: 12, lineHeight: 1.5 }}>
                  {criterioSel.descripcion}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--gris-600)', marginBottom: 12 }}>
              No hay criterios disponibles (¿sin conexión con el servidor de currículo?).
              {verEvidencias() && ' Puedes guardar evidencias igualmente.'}
            </div>
          )}

          {/* Instrumento que la programación asigna a este criterio */}
          {criterioId && (
            instrumentosDelCriterio.lista.length > 0 ? (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gris-600)', letterSpacing: '.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                  {instrumentosDelCriterio.segunProgramacion
                    ? 'Se evalúa con'
                    : 'Sin instrumento en la programación — elige uno'}
                </div>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {instrumentosDelCriterio.lista.map(ins => {
                    const c = getInstrConfig(ins.tipo)
                    const activo = ins.id === instrumentoId
                    return (
                      <button key={ins.id} onClick={() => setInstrumentoId(ins.id!)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px',
                          borderRadius: 9, cursor: 'pointer', fontSize: 13, fontWeight: 700, minHeight: 46,
                          background: activo ? c.color : c.bg,
                          color: activo ? 'white' : c.color,
                          border: `2px solid ${activo ? c.color : 'transparent'}`,
                        }}>
                        <span style={{ fontSize: 17 }}>{c.icon}</span>{ins.nombre}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
                Esta área no tiene instrumentos de evaluación todavía.{' '}
                <button onClick={() => setManagerAbierto(true)}
                  style={{ background: 'none', border: 'none', color: 'var(--azul-500)', fontWeight: 700, cursor: 'pointer', fontSize: 12.5, padding: 0, textDecoration: 'underline' }}>
                  Crear uno ahora →
                </button>
              </div>
            )
          )}

          {/* Nota actual */}
          {instrumentoId && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, fontSize: 12.5, color: 'var(--gris-600)' }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                minWidth: 40, height: 30, padding: '0 7px', borderRadius: 7, fontWeight: 800, fontSize: 15,
                background: valorActual == null ? 'var(--gris-100)' : cal.color,
                color: valorActual == null ? 'var(--gris-500)' : 'white',
              }}>
                {numero(valorActual)}
              </span>
              {valorActual == null
                ? <>Sin calificar con <strong>{instrumentoSel?.nombre}</strong></>
                : <>{cal.etiqueta} con <strong>{instrumentoSel?.nombre}</strong></>}
            </div>
          )}

          {/* Con examen definido se corrige pregunta a pregunta, como en el calificador. */}
          {calificaPorPrueba && prueba && criterioId && (
            <CorregirPrueba
              def={prueba.def}
              respuestas={marcado}
              destinos={destinosPrueba}
              criterioActual={criterioId}
              unidadId={unidadId}
              guardando={guardando}
              onCambio={guardarRespuestas}
            />
          )}

          {/* La rúbrica se califica indicador a indicador, igual que en el
              calificador. La nota sale de lo marcado y sus pesos. */}
          {calificaPorRubrica && criterioId && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 7, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gris-600)', letterSpacing: '.06em', textTransform: 'uppercase' }}>
                  Rúbrica — marca cada indicador
                </div>
                <div style={{ flex: 1 }} />
                <span style={{ fontSize: 11.5, fontWeight: 600, color: resumen.evaluados === resumen.total ? 'var(--verde-500)' : 'var(--gris-500)' }}>
                  {resumen.evaluados} de {resumen.total}
                </span>
                {resumen.evaluados > 0 && (
                  <button onClick={() => { setMarcado({}); guardarNota(null, {}) }} disabled={guardando}
                    style={{ background: 'none', border: 'none', color: 'var(--rojo-500)', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>
                    limpiar
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {indicadores.map((ind, ii) => (
                  <div key={ind.nombre + ii} style={{
                    border: '1px solid var(--gris-300)', borderRadius: 10, padding: '9px 11px',
                    background: marcado[ind.nombre] != null ? 'var(--azul-100)' : 'white',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 7 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--azul-900)', flex: 1, lineHeight: 1.35 }}>
                        {ind.nombre}
                      </div>
                      <span style={{ fontSize: 10.5, color: 'var(--gris-500)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {ind.peso ?? Math.round((100 / indicadores.length) * 10) / 10}%
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {niveles.map(n => {
                        const activo = marcado[ind.nombre] === n.valor
                        const descriptor = ind.descriptores?.[n.nombre] || n.descripcion
                        return (
                          <button key={n.nombre}
                            onClick={() => marcarIndicador(ind.nombre, n.valor)}
                            disabled={guardando}
                            title={descriptor ? `${n.nombre} (${numero(n.valor)} pts): ${descriptor}` : `${n.nombre} — ${numero(n.valor)} pts`}
                            aria-pressed={activo}
                            style={{
                              // Más alto que en el calificador: aquí se pulsa de
                              // pie, con la tablet en una mano y el patio detrás.
                              flex: '1 1 120px', minHeight: 56, borderRadius: 10, padding: '7px 9px',
                              fontSize: 13, fontWeight: 700, cursor: 'pointer', textAlign: 'left',
                              border: `2px solid ${activo ? 'var(--azul-900)' : 'var(--gris-300)'}`,
                              background: activo ? 'var(--azul-700)' : 'white',
                              color: activo ? 'white' : 'var(--gris-900)',
                            }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span>{n.nombre}</span>
                              <span style={{ fontWeight: 500, opacity: .75 }}>{numero(nivelANota(n.valor, maxNivel))}</span>
                            </div>
                            {descriptor && (
                              <div style={{
                                fontSize: 10.5, fontWeight: 400, marginTop: 2, lineHeight: 1.3,
                                opacity: activo ? .9 : .65,
                                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                              }}>
                                {descriptor}
                              </div>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Teclado de notas 0-10 — solo cuando no hay rúbrica que aplicar */}
          {!calificaPorRubrica && !calificaPorPrueba && criterioId && instrumentoId && pruebaSoloPorUnidad && (
            <div style={{ fontSize: 12.5, color: 'var(--gris-600)', marginBottom: 8, lineHeight: 1.5 }}>
              Los exámenes de «{instrumentoSel?.nombre}» están definidos por unidad: elige la unidad arriba para corregir pregunta a pregunta.
            </div>
          )}
          {!calificaPorRubrica && !calificaPorPrueba && criterioId && instrumentoId && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', gap: 6, marginBottom: 12 }}>
              {Array.from({ length: 11 }, (_, v) => (
                <button key={v} onClick={() => guardarNota(v)} disabled={guardando}
                  className={`cal-${v}`}
                  style={{
                    minHeight: 52, borderRadius: 10, fontSize: 17, fontWeight: 800, cursor: 'pointer',
                    border: valorActual === v ? '3px solid var(--gris-900)' : '2px solid transparent',
                  }}>
                  {v}
                </button>
              ))}
            </div>
          )}

          {/* Observación + evidencia */}
          <div style={{ marginBottom: 12 }}>
            <input value={observacion} onChange={e => setObservacion(e.target.value)}
              placeholder="Observación (se adjunta a la próxima nota o evidencia)…"
              style={{ width: '100%', minHeight: 44, marginBottom: 8 }} />
            <CapturaEvidencia onCapturada={guardarEvidencia} deshabilitado={guardando} />
          </div>

          {msg && (
            <div style={{
              padding: '10px 14px', borderRadius: 8, fontSize: 14, fontWeight: 600, marginBottom: 12,
              background: msg.tipo === 'ok' ? 'var(--verde-100)' : 'var(--rojo-100)',
              color: msg.tipo === 'ok' ? 'var(--verde-500)' : 'var(--rojo-500)',
            }}>
              {msg.tipo === 'ok' ? '✅ ' : '❌ '}{msg.texto}
            </div>
          )}

          {asignaturas.length === 0 && (
            <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', marginBottom: 12 }}>
              Esta clase no tiene áreas configuradas.{' '}
              <Link to={`/grupos/${grupo.id}?pestana=areas`} style={{ color: 'var(--azul-500)', fontWeight: 700 }}>Configurarla →</Link>
            </div>
          )}
        </>
      )}

      <div style={{ display: 'flex', gap: 10 }}>
        {onSiguiente && (
          <button className="btn-primary" onClick={onSiguiente} style={{ minHeight: 48, fontSize: 15, flex: 1 }}>
            📷 Escanear siguiente
          </button>
        )}
        <button className="btn-secondary" onClick={onCerrar} style={{ minHeight: 48 }}>Cerrar</button>
      </div>

      {managerAbierto && asig && grupo && (
        <InstrumentosManager
          asignaturaId={asig.id!}
          asignaturaNombre={asig.nombre_display}
          nivel={`${grupo.curso}º ${grupo.etapa}`}
          onClose={() => { setManagerAbierto(false); setRefrescoInstr(k => k + 1) }}
        />
      )}
    </div>
  )
}
