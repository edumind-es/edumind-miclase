/**
 * «Qué evalúo», unidad a unidad.
 *
 * Luis: el gestor de instrumentos del área es «complejísimo», todo sale
 * mezclado —pesos, trimestres, actividades y los criterios de todas las
 * unidades a la vez—. Aquí se elige UNA unidad y se ve solo lo que se usa en
 * ella: cada instrumento con sus actividades, con qué se evalúa cada una, qué
 * criterios cubre y cuánto pesa. Una actividad que no se usa en la unidad no
 * sale; «+ actividad en esta unidad» crea una o trae una de otra unidad.
 * «Quitar», en cada actividad y en cada instrumento, la quita de esta unidad
 * o la elimina del área entera: Luis no encontraba cómo borrar desde aquí.
 *
 * No calcula ni guarda nada por su cuenta: las columnas son las mismas que
 * pinta el Calificador (`getMatrizEvaluacion` + `columnasPorInstrumento`) y
 * los criterios se escriben con `asignarCriterioAColumna` /
 * `quitarCriterioDeColumna`, como desde la cabecera de la columna.
 */
import { useEffect, useState } from 'react'
import {
  getUnidades, getMatrizEvaluacion, getHijos, crearInstrumentoHijo, datosDirectosDeFamilia,
  asignarCriterioAColumna, quitarCriterioDeColumna,
  usoDeInstrumento, retirarInstrumentoDeUnidad, eliminarInstrumento,
  type UnidadConCriterios, type MatrizEvaluacion, type CeldaInstrumento, type UsoDeInstrumento,
} from '@/db/queries'
import type { Instrumento } from '@/db/localDb'
import { columnasPorInstrumento, type ColumnaInstrumento } from './MatrizInstrumentos'
import { BotonEditarActividad } from './FichaActividad'
import { esDeObservacion } from './ElegirHerramienta'
import { tiposParaElegir, abreviatura } from '@/ia/instrumentosConfig'
import { confirmar } from '@/utils/confirmar'
import ConvertirFamilia from './ConvertirFamilia'
import PruebaEditor from './PruebaEditor'
import { REGLAS_RECUPERACION, esRecuperacion, type ReglaRecuperacion } from '@/db/recuperacion'
import type { DatosDirectosDeFamilia } from '@/db/queries'
import Boton from './comunes/Boton'
import { describeUso } from './InstrumentosManager'

interface Props {
  asignaturaId: number
  /** Enunciados del currículo, para nombrar cada criterio. */
  criterios: { id: string; descripcion: string }[]
  /** La unidad abierta en el Calificador, si se viene de una. */
  unidadInicial?: number | null
  capa?: string
  /** Lo que es de toda el área (pesos, trimestres) está en la otra pestaña. */
  onIrAPesos: () => void
}

/** Lo que se puede quitar: una actividad (`dentroDe` nombra su instrumento) o un instrumento entero. */
type Quitable = { id: number; nombre: string; dentroDe: string | null }

const cuantos = (n: number, uno: string, varios = uno + 's') => `${n} ${n === 1 ? uno : varios}`

type Anadir = {
  familia: number; cual: string; nombre: string; tipo: string; criterios: string[]; recuperacion: ReglaRecuperacion | null
  /** «+ examen»: la actividad nace para un examen y, creada, se abre su editor. */
  examen?: boolean
}

const boton = { minHeight: 44, fontSize: 14 } as const
const chip = { display: 'inline-block', fontWeight: 700, fontSize: 12.5, color: 'var(--azul-700)', background: 'var(--gris-100)', border: '1px solid var(--gris-300)', padding: '2px 8px', margin: '0 5px 4px 0', borderRadius: 10 } as const

/** Con qué se evalúa una columna, en una palabra. */
export function herramientaDe(ins: Pick<CeldaInstrumento, 'tiene_prueba' | 'tiene_rubrica' | 'tipo'>): 'examen' | 'rúbrica' | 'diario' | 'sin herramienta' {
  return ins.tiene_prueba ? 'examen' : ins.tiene_rubrica ? 'rúbrica' : esDeObservacion(ins.tipo) ? 'diario' : 'sin herramienta'
}

export default function QueEvaluoPorUnidad({ asignaturaId, criterios, unidadInicial = null, capa, onIrAPesos }: Props) {
  const [unidades, setUnidades] = useState<UnidadConCriterios[] | null>(null)
  const [unidadId, setUnidadId] = useState<number | null>(unidadInicial)
  const [matriz, setMatriz] = useState<MatrizEvaluacion | null>(null)
  /** Todas las actividades de cada instrumento, se usen o no en la unidad. */
  const [actividades, setActividades] = useState<Record<number, Instrumento[]>>({})
  /** Instrumentos sin actividades que ya guardan notas, diario, examen o rúbrica a su nombre. */
  const [conDatos, setConDatos] = useState<Record<number, boolean>>({})
  // La primera actividad de un instrumento con notas a su nombre: se pregunta antes.
  const [conversion, setConversion] = useState<{ familia: Instrumento; datos: DatosDirectosDeFamilia } | null>(null)
  const [anadir, setAnadir] = useState<Anadir | null>(null)
  const [editando, setEditando] = useState<number | null>(null)
  /** La actividad recién creada con «+ examen», con el editor de su examen abierto. */
  const [examenDe, setExamenDe] = useState<{ id: number; nombre: string; criterios: string[] } | null>(null)
  /** La actividad o el instrumento cuyo «Quitar» está desplegado, con lo que guarda. */
  const [quitando, setQuitando] = useState<{ id: number; uso: UsoDeInstrumento } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let vigente = true
    ;(async () => {
      const us = await getUnidades(asignaturaId, criterios)
      if (!vigente) return
      setUnidades(us)
      setUnidadId(actual => (actual != null && us.some(u => u.id === actual)) ? actual : us[0]?.id ?? null)
    })()
    return () => { vigente = false }
  }, [asignaturaId, criterios, recarga])

  const unidad = unidades?.find(u => u.id === unidadId) ?? null
  const trimestre = unidad?.trimestre ?? 1

  useEffect(() => {
    if (unidadId == null) { setMatriz(null); return }
    let vigente = true
    ;(async () => {
      const m = await getMatrizEvaluacion(asignaturaId, unidadId, trimestre)
      if (!vigente || !m) return
      const familias = m.instrumentos.filter(i => i.familia_id == null)
      const hijos = await Promise.all(familias.map(async f => [f.id!, await getHijos(f.id!)] as const))
      const datos = await Promise.all(hijos.filter(([, hs]) => hs.length === 0).map(async ([id]) => {
        const d = await datosDirectosDeFamilia(id)
        return [id, d.calificaciones + d.diario + d.examenes + d.rubricas > 0] as const
      }))
      if (!vigente) return
      setMatriz(m); setActividades(Object.fromEntries(hijos)); setConDatos(Object.fromEntries(datos))
    })()
    return () => { vigente = false }
  }, [asignaturaId, unidadId, trimestre, recarga])

  if (unidades == null) return null
  if (!unidad) {
    return <p data-unidad-ninguna style={{ fontSize: 14, color: 'var(--gris-600)' }}>Esta área no tiene unidades todavía: créalas en 📋 Programación.</p>
  }

  const releer = () => setRecarga(r => r + 1)
  const deLaUnidad = unidad.criterios.map(c => ({ id: c.criterio_id, descripcion: c.descripcion ?? '' }))
  const columnas: ColumnaInstrumento[] = matriz ? columnasPorInstrumento(matriz, deLaUnidad) : []
  const familias = matriz?.instrumentos.filter(i => i.familia_id == null) ?? []
  const sinActividad = matriz ? deLaUnidad.filter(c => !(matriz.porCriterio.get(c.id)?.length)) : []
  const area = matriz ? { asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad } : null

  const hacer = async (que: () => Promise<void>, dicho: string) => {
    setError(null)
    try { await que(); setAviso(dicho); releer() }
    catch (e) { setError((e as Error).message) }
  }

  const cambiarCriterio = async (col: ColumnaInstrumento, criterio: string, poner: boolean) => {
    if (poner) {
      await hacer(() => asignarCriterioAColumna(col.ins.instrumento_id, unidad.id!, criterio), `«${col.ins.nombre}» evalúa ahora ${criterio} en esta unidad.`)
      return
    }
    const ultimo = col.criterios.length === 1
    if (!await confirmar({
      texto: `Quitar ${criterio} de «${col.ins.nombre}» en «${unidad.nombre}».\n\nLas notas ya puestas se conservan.${ultimo ? ' Es su último criterio aquí: dejará de usarse en esta unidad.' : ''}`,
      aceptar: 'Quitar criterio',
    })) return
    await hacer(() => quitarCriterioDeColumna(col.ins.instrumento_id, unidad.id!, criterio), `«${col.ins.nombre}» ya no evalúa ${criterio} en esta unidad. Las notas siguen guardadas.`)
    if (ultimo) setEditando(null)
  }

  const abrirQuitar = async (id: number) => {
    setAviso(null); setError(null)
    if (quitando?.id === id) { setQuitando(null); return }
    try { setQuitando({ id, uso: await usoDeInstrumento(id) }); setAnadir(null); setEditando(null) }
    catch (e) { setError((e as Error).message) }
  }

  /** Quitar de ESTA unidad es programación: las notas se conservan y en las demás unidades no cambia nada. */
  const quitarDeUnidad = async (q: Quitable, uso: UsoDeInstrumento) => {
    const aqui = uso.unidades.find(x => x.unidad_id === unidad.id)
    const guarda = aqui ? [
      aqui.calificaciones ? cuantos(aqui.calificaciones, 'nota') : '',
      aqui.diario ? `${cuantos(aqui.diario, 'registro')} del diario` : '',
    ].filter(Boolean).join(' y ') : ''
    if (!await confirmar({
      texto: [
        `Quitar «${q.nombre}» solo de «${unidad.nombre}».`,
        '',
        `Deja de evaluar ${aqui ? cuantos(aqui.criterios, 'criterio') : 'sus criterios'} en esta unidad; en las demás sigue igual.`
          + (uso.hijos ? ' Sus actividades dejan de usarse también aquí.' : '')
          + (guarda ? ` Lo que guarda en esta unidad (${guarda}) se conserva, sin columna hasta que lo vuelvas a añadir.` : ''),
      ].join('\n'),
      aceptar: 'Quitar de esta unidad',
    })) return
    await hacer(async () => { await retirarInstrumentoDeUnidad(q.id, unidad.id!); setQuitando(null) },
      `«${q.nombre}» ya no se usa en «${unidad.nombre}».${guarda ? ' Sus notas de esta unidad siguen guardadas.' : ''}`)
  }

  /** Eliminar es de TODA el área, y la pregunta lo dice con cifras. */
  const eliminarDelArea = async (q: Quitable, uso: UsoDeInstrumento) => {
    if (!await confirmar({
      texto: [
        q.dentroDe
          ? `Eliminar la actividad «${q.nombre}» (de «${q.dentroDe}») del área entera.`
          : `Eliminar el instrumento «${q.nombre}» del área entera.`,
        '',
        `Se retira de TODAS las unidades (${describeUso(uso)}${uso.hijos ? `; se lleva también ${cuantos(uso.hijos, 'actividad', 'actividades')} de dentro` : ''}).`,
        'Las notas quedan guardadas en este aparato, pero sin columna: no se ven ni cuentan. No se puede deshacer desde la app.',
        'Si tiene rúbrica o examen, se conserva una copia en tu banco.',
        ...(q.dentroDe ? [] : ['Los pesos de los instrumentos que quedan se revisan después en «Pesos del área».']),
        '',
        'Si solo sobra en esta unidad, cancela y usa «Quitar de esta unidad».',
      ].join('\n'),
      aceptar: 'Eliminar del área', cancelar: 'No eliminar', peligro: true,
    })) return
    await hacer(async () => { await eliminarInstrumento(q.id); setQuitando(null) },
      `«${q.nombre}» se ha eliminado del área. Sus notas siguen guardadas en este aparato, sin columna.`)
  }

  /** Lo que despliega «Quitar»: las cifras y las dos salidas, cada una con su pregunta. */
  const panelQuitar = (q: Quitable) => {
    if (quitando?.id !== q.id) return null
    const uso = quitando.uso
    const aqui = uso.unidades.find(x => x.unidad_id === unidad.id)
    const usadoAqui = (aqui?.criterios ?? 0) > 0
    return (
      <div data-unidad-quitar-panel data-nombre={q.nombre} role="group" aria-label={`Quitar «${q.nombre}»`}
        style={{ marginTop: 8, padding: '10px 12px', fontSize: 13, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
        <div data-quitar-uso>
          <strong>«{q.nombre}»</strong>
          {usadoAqui && <> · en esta unidad: {cuantos(aqui!.criterios, 'criterio')}, {cuantos(aqui!.calificaciones, 'nota')}{aqui!.diario ? `, ${cuantos(aqui!.diario, 'registro')} del diario` : ''}</>}
          {' '}· en toda el área: {describeUso(uso)}{uso.hijos ? ` · ${cuantos(uso.hijos, 'actividad', 'actividades')} dentro` : ''}.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {usadoAqui && <Boton data-quitar-de-unidad onClick={() => { void quitarDeUnidad(q, uso) }}>Quitar de esta unidad</Boton>}
          <Boton variante="peligro" data-quitar-del-area onClick={() => { void eliminarDelArea(q, uso) }}>Eliminar del área entera</Boton>
          <Boton data-quitar-cancelar onClick={() => setQuitando(null)}>Cancelar</Boton>
        </div>
        <div style={{ marginTop: 6 }}>
          {usadoAqui ? '«Quitar de esta unidad» conserva las notas y no toca las demás unidades. ' : ''}
          «Eliminar del área entera» lo retira de todas y pregunta antes.
        </div>
      </div>
    )
  }

  const abrirAnadir = (f: Instrumento, delInstrumento: string[], recuperacion: ReglaRecuperacion | null = null, examen = false) => {
    setAviso(null); setError(null)
    // Lo normal es que la actividad evalúe lo que su instrumento evalúa en la unidad.
    // Una recuperación que ya existe en otra unidad se trae: es la misma actividad.
    const yaHay = recuperacion ? (actividades[f.id!] ?? []).find(h => esRecuperacion(h)) : undefined
    setAnadir({
      familia: f.id!, cual: yaHay ? String(yaHay.id) : 'nueva', nombre: recuperacion ? 'Recuperación' : '', tipo: examen ? 'prueba-escrita' : f.tipo,
      criterios: delInstrumento.length ? delInstrumento : [], recuperacion, examen,
    })
  }

  /**
   * La primera actividad deja al instrumento sin columna propia. Si ya tiene
   * notas, diario, examen o rúbrica a su nombre, se pregunta aquí mismo con
   * `ConvertirFamilia`, igual que en «Pesos del área»: Luis quería añadir un
   * segundo examen a la unidad y esta pestaña lo mandaba a la otra.
   */
  const aceptarAnadir = async () => {
    if (!anadir) return
    const a = anadir
    if (a.cual === 'nueva' && a.nombre.trim() && a.criterios.length > 0
        && (actividades[a.familia] ?? []).length === 0 && conDatos[a.familia]) {
      const familia = familias.find(f => f.id === a.familia)
      if (familia) {
        try { setConversion({ familia, datos: await datosDirectosDeFamilia(a.familia) }) }
        catch (e) { setError((e as Error).message) }
        return
      }
    }
    await anadirDeVerdad()
  }

  const anadirDeVerdad = async () => {
    if (!anadir) return
    const a = anadir
    const existente = a.cual === 'nueva' ? null : (actividades[a.familia] ?? []).find(h => String(h.id) === a.cual)
    const nombre = existente?.nombre ?? a.nombre.trim()
    if (!nombre || a.criterios.length === 0) return
    let creada: number | null = null
    await hacer(async () => {
      const id = existente?.id ?? await crearInstrumentoHijo(a.familia, { nombre, tipo: a.tipo, recuperacion: a.recuperacion })
      for (const c of a.criterios) await asignarCriterioAColumna(id, unidad.id!, c)
      creada = id
      setAnadir(null)
    }, `«${nombre}» se usa ahora en «${unidad.nombre}» con ${a.criterios.length} criterio${a.criterios.length !== 1 ? 's' : ''}.`)
    // Con «+ examen», lo siguiente es el examen: se abre su editor sin más pasos.
    if (a.examen && creada != null) setExamenDe({ id: creada, nombre, criterios: a.criterios })
  }

  return (
    <div data-que-por-unidad>
      {examenDe && unidad && (
        <PruebaEditor
          instrumentoId={examenDe.id}
          instrumentoNombre={examenDe.nombre}
          asignaturaId={asignaturaId}
          unidadId={unidad.id!}
          unidadNombre={unidad.nombre}
          criterios={criterios.filter(c => examenDe.criterios.includes(c.id))}
          asignaturaNombre={area?.asignatura}
          nivel={area ? `${area.curso}º ${area.etapa}` : undefined}
          capa={capa}
          onCerrar={() => { setExamenDe(null); releer() }}
        />
      )}
      {conversion && anadir && (
        <ConvertirFamilia familia={conversion.familia} datos={conversion.datos} accion={`«${anadir.nombre.trim()}»`} capa={capa}
          onCancelar={() => setConversion(null)}
          onSeguir={() => { setConversion(null); void anadirDeVerdad() }} />
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, fontWeight: 700 }}>
          Unidad
          <select data-que-unidad value={String(unidad.id)} style={{ ...boton, padding: '6px 10px', maxWidth: 'min(420px, 70vw)' }}
            onChange={e => { setUnidadId(Number(e.target.value)); setAnadir(null); setEditando(null); setQuitando(null); setAviso(null); setError(null) }}>
            {unidades.map(u => <option key={u.id} value={String(u.id)}>{u.nombre}{u.trimestre ? ` · ${u.trimestre}.º trim.` : ''}</option>)}
          </select>
        </label>
        <span data-que-unidad-resumen style={{ fontSize: 13, color: 'var(--gris-600)' }}>
          {unidad.trimestre ? `${unidad.trimestre}.º trimestre · ` : ''}{deLaUnidad.length} criterio{deLaUnidad.length !== 1 ? 's' : ''}
        </span>
      </div>

      {aviso && <div data-que-aviso role="status" style={{ fontSize: 13, color: 'var(--bien-tinta)', background: 'var(--bien-fondo)', padding: '8px 10px', marginBottom: 10 }}>{aviso}</div>}
      {error && <div data-que-error role="alert" style={{ fontSize: 13, color: 'var(--mal-tinta)', background: 'var(--mal-fondo)', padding: '8px 10px', marginBottom: 10 }}>{error}</div>}

      {familias.length === 0 && matriz && (
        <p style={{ fontSize: 14, color: 'var(--gris-600)' }}>
          Sin instrumentos todavía. <button type="button" className="btn-secondary" style={boton} onClick={onIrAPesos}>Crear el primero en «Pesos del área»</button>
        </p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {familias.map(f => {
          const cols = columnas.filter(c => (c.ins.familia_id ?? c.ins.instrumento_id) === f.id)
          // Lo que la programación asigna al instrumento en esta unidad: lo que se propone a una actividad nueva.
          const delInstrumento = unidad.criterios.filter(c => c.instrumentos.some(v => v.instrumento_id === f.id)).map(c => c.criterio_id)
          const enUso = new Set(cols.map(c => c.ins.instrumento_id))
          const deOtras = (actividades[f.id!] ?? []).filter(h => !enUso.has(h.id!))
          const form = anadir?.familia === f.id ? anadir : null
          return (
            <section key={f.id} data-unidad-instrumento data-nombre={f.nombre}
              style={{ border: '1px solid var(--gris-300)', borderRadius: 10, padding: '10px 12px', background: 'var(--blanco)' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <h3 style={{ flex: '1 1 220px', fontSize: 15, fontWeight: 700, color: 'var(--azul-900)', margin: 0 }}>
                  {f.nombre} <span style={{ fontWeight: 500, color: 'var(--gris-600)', fontSize: 13 }}>· {f.solo_medidas ? 'solo con medida' : `${f.peso} % del área`}</span>
                </h3>
                <Boton data-unidad-instrumento-quitar aria-expanded={quitando?.id === f.id} style={boton}
                  onClick={() => { void abrirQuitar(f.id!) }}>Quitar instrumento</Boton>
              </div>
              {panelQuitar({ id: f.id!, nombre: f.nombre, dentroDe: null })}

              {cols.length === 0 && (
                <p data-unidad-sin-uso style={{ fontSize: 13, color: 'var(--gris-600)', margin: '6px 0 0' }}>No se usa en esta unidad.</p>
              )}

              {cols.map(col => {
                const ins = col.ins
                const abierto = editando === ins.instrumento_id
                const suyos = new Set(col.criterios.map(c => c.id))
                return (
                  <div key={ins.instrumento_id} data-unidad-actividad data-nombre={ins.nombre}
                    style={{ borderLeft: `5px solid ${ins.color}`, background: 'var(--gris-100)', borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                          <span style={{ background: ins.color, color: '#fff', fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 4, marginRight: 6 }}>{abreviatura(ins.nombre)}</span>
                          {ins.nombre}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--gris-700)', marginTop: 2 }}>
                          <span data-unidad-herramienta>{herramientaDe(ins)}</span>
                          {ins.familia_id == null
                            ? ' · se califica directamente con el instrumento'
                            : ins.recuperacion ? <> · <strong data-unidad-recuperacion-regla={ins.recuperacion}>recuperación</strong>: {REGLAS_RECUPERACION.find(r => r.id === ins.recuperacion)?.nombre.toLowerCase()}</>
                            : ins.pct_familia != null ? <> · <strong data-unidad-pct>{ins.pct_familia} %</strong> del instrumento</> : null}
                        </div>
                      </div>
                      <button type="button" className="btn-secondary" data-unidad-criterios-editar aria-expanded={abierto}
                        onClick={() => setEditando(abierto ? null : ins.instrumento_id)} style={boton}>
                        Criterios ({col.criterios.length})
                      </button>
                      {area && <BotonEditarActividad instrumento={ins} criterios={col.criterios} unidadNombre={unidad.nombre} unidadId={unidad.id} area={area} capa={capa} onCambio={releer} />}
                      {/* La fila directa del instrumento se quita desde su cabecera. */}
                      {ins.familia_id != null && (
                        <Boton data-unidad-quitar aria-expanded={quitando?.id === ins.instrumento_id} style={boton}
                          onClick={() => { void abrirQuitar(ins.instrumento_id) }}>Quitar</Boton>
                      )}
                    </div>
                    {ins.familia_id != null && panelQuitar({ id: ins.instrumento_id, nombre: ins.nombre, dentroDe: f.nombre })}
                    <div data-unidad-criterios data-criterios={col.criterios.map(c => c.id).join(' ')} style={{ marginTop: 6 }}>
                      {!abierto && col.criterios.map(c => <span key={c.id} title={c.descripcion} style={chip}>{c.id}</span>)}
                      {abierto && (
                        <div data-unidad-criterios-lista style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {deLaUnidad.map(c => (
                            <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', minHeight: 44, fontSize: 13, padding: '6px 0', cursor: 'pointer' }}>
                              <input type="checkbox" data-unidad-criterio={c.id} checked={suyos.has(c.id)}
                                onChange={() => { void cambiarCriterio(col, c.id, !suyos.has(c.id)) }} style={{ width: 20, height: 20, marginTop: 2 }} />
                              <span><strong>{c.id}</strong> {c.descripcion}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              {form ? (
                <div data-unidad-anadir-form style={{ marginTop: 10, background: 'var(--gris-100)', borderRadius: 8, padding: 10 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {deOtras.length > 0 && !form.examen && (
                      <select data-unidad-anadir-cual value={form.cual} aria-label="Qué actividad" style={{ ...boton, padding: '6px 8px' }}
                        onChange={e => setAnadir({ ...form, cual: e.target.value })}>
                        <option value="nueva">Una actividad nueva</option>
                        {deOtras.map(h => <option key={h.id} value={String(h.id)}>Traer «{h.nombre}» de otra unidad</option>)}
                      </select>
                    )}
                    {form.cual === 'nueva' && <>
                      <input data-unidad-anadir-nombre value={form.nombre} placeholder={form.examen ? 'Nombre del examen *' : 'Nombre de la actividad *'} aria-label="Nombre de la actividad"
                        onChange={e => setAnadir({ ...form, nombre: e.target.value })} style={{ ...boton, flex: '1 1 180px', padding: '6px 10px' }} />
                      {!form.examen && <select data-unidad-anadir-tipo value={form.tipo} aria-label="Tipo" style={{ ...boton, padding: '6px 8px' }}
                        onChange={e => setAnadir({ ...form, tipo: e.target.value })}>
                        {tiposParaElegir(form.tipo).map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>}
                    </>}
                  </div>
                  {form.recuperacion && (
                    <div data-unidad-anadir-recuperacion style={{ marginTop: 8, fontSize: 13 }}>
                      {form.cual === 'nueva' ? (
                        <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontWeight: 700 }}>
                          Qué nota queda
                          <select data-unidad-anadir-regla value={form.recuperacion} aria-label="Qué nota queda al recuperar" style={{ ...boton, padding: '6px 8px', fontWeight: 400 }}
                            onChange={e => setAnadir({ ...form, recuperacion: e.target.value as ReglaRecuperacion })}>
                            {REGLAS_RECUPERACION.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                          </select>
                        </label>
                      ) : null}
                      <p style={{ margin: '6px 0 0', color: 'var(--gris-700)' }}>
                        {form.cual === 'nueva' ? REGLAS_RECUPERACION.find(r => r.id === form.recuperacion)?.descripcion + ' ' : ''}
                        Mejora solo lo que el alumno sacó con «{f.nombre}» en esta unidad, criterio a criterio, y solo a quien le pongas nota.
                        Las notas de las otras actividades no se tocan.
                      </p>
                    </div>
                  )}
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gris-600)', margin: '10px 0 2px' }}>{form.recuperacion ? 'Qué criterios se pueden recuperar en esta unidad' : 'Qué criterios evalúa en esta unidad'}</div>
                  {deLaUnidad.length === 0 && <div style={{ fontSize: 13, color: 'var(--gris-600)' }}>La unidad no tiene criterios: añádelos en 📋 Programación.</div>}
                  {deLaUnidad.map(c => {
                    const marcado = form.criterios.includes(c.id)
                    return (
                      <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', minHeight: 44, fontSize: 13, padding: '6px 0', cursor: 'pointer' }}>
                        <input type="checkbox" data-unidad-anadir-criterio={c.id} checked={marcado} style={{ width: 20, height: 20, marginTop: 2 }}
                          onChange={() => setAnadir({ ...form, criterios: marcado ? form.criterios.filter(x => x !== c.id) : [...form.criterios, c.id] })} />
                        <span><strong>{c.id}</strong> {c.descripcion}{!delInstrumento.includes(c.id) ? <em style={{ color: 'var(--gris-600)' }}> · «{f.nombre}» no lo evalúa aún en esta unidad: se le añadirá</em> : null}</span>
                      </label>
                    )
                  })}
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn-primary" data-unidad-anadir-aceptar style={boton} onClick={() => { void aceptarAnadir() }}
                      disabled={form.criterios.length === 0 || (form.cual === 'nueva' && !form.nombre.trim())}>{form.examen ? 'Crear y definir el examen' : 'Añadir a la unidad'}</button>
                    <button type="button" className="btn-secondary" style={boton} onClick={() => setAnadir(null)}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  <button type="button" className="btn-secondary" data-unidad-anadir style={boton} onClick={() => abrirAnadir(f, delInstrumento)}>
                    + actividad en esta unidad
                  </button>
                  <button type="button" className="btn-secondary" data-unidad-examen style={boton} onClick={() => abrirAnadir(f, delInstrumento, null, true)}>
                    + examen en esta unidad
                  </button>
                  {cols.length > 0 && !cols.some(c => c.ins.recuperacion) && (
                    <button type="button" className="btn-secondary" data-unidad-recuperacion style={boton}
                      onClick={() => abrirAnadir(f, [...new Set(cols.flatMap(c => c.criterios.map(x => x.id)))], 'mejor')}>
                      + recuperación en esta unidad
                    </button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>

      {sinActividad.length > 0 && (
        <div data-unidad-sin-actividad data-criterios={sinActividad.map(c => c.id).join(' ')}
          style={{ marginTop: 12, fontSize: 13, color: 'var(--aviso-tinta)', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', padding: '8px 10px' }}>
          <strong>{sinActividad.length} criterio{sinActividad.length !== 1 ? 's' : ''} de la unidad sin nada que lo{sinActividad.length !== 1 ? 's' : ''} evalúe:</strong>{' '}
          {sinActividad.map(c => (
            <span key={c.id} title={c.descripcion} style={{ ...chip, color: 'var(--aviso-tinta)' }}>
              {c.id}{matriz?.criteriosFueraDeTrimestre.has(c.id) ? ' (su instrumento no aplica este trimestre)' : ''}
            </span>
          ))}
          <div style={{ marginTop: 2 }}>Pulsa «Criterios» en una actividad, o añade una, para que cuenten.</div>
        </div>
      )}
    </div>
  )
}
