/**
 * La ficha de una actividad (o de un instrumento), abierta desde donde se
 * califica: una hoja que sube desde abajo con lo que el docente quiere tocar
 * sin salir de la pasada de clase —nombre, tipo, con qué se evalúa y cómo se
 * funden varios registros— y lo que conviene tener a la vista: cuánto pesa y
 * qué criterios evalúa en la unidad.
 *
 * Luis: en «Evaluar hoy» editar el instrumento costaba, escondido en un
 * desplegable pequeño. `BotonEditarActividad` pone un «Editar» de 44 px en la
 * cabecera de cada pantalla de calificar y abre esta ficha.
 *
 * No guarda nada por su cuenta: nombre, tipo y agregación van por
 * `actualizarInstrumento`; la rúbrica, por el `RubricaEditor` de siempre. El
 * peso y los criterios se enseñan, y se cambian donde ya se cambiaban («Qué
 * evalúo» y el «Más» de la columna).
 */
import { REGLAS_RECUPERACION } from '@/db/recuperacion'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { actualizarInstrumento, renombrarInstrumento, asignaturaDeInstrumento, type CeldaInstrumento, type DatosDeArea } from '@/db/queries'
import PruebaEditor from './PruebaEditor'
import type { PruebaDef } from '@/db/prueba'
import RubricaEditor from './RubricaEditor'
import { BotonesHerramienta, esDeObservacion } from './ElegirHerramienta'
import type { HerramientaSimple } from '@/ia/rubricaPlantillas'
import type { RubricaParsed } from '@/ia/rubricaPrompt'
import ElegirModelo from './ElegirModelo'
import { AGREGACIONES } from '@/db/diario'
import type { Agregacion } from '@/db/localDb'
import { tiposParaElegir, abreviatura } from '@/ia/instrumentosConfig'

interface Props {
  instrumento: CeldaInstrumento
  /** Los criterios que evalúa en la unidad que se mira. */
  criterios: { id: string; descripcion: string }[]
  unidadNombre?: string
  /** La unidad que se mira: la rúbrica que se edita es la suya (o la general). */
  unidadId?: number | null
  area: DatosDeArea
  /** Se ha guardado algo del instrumento: quien abre tiene que releer. */
  onCambio: () => void
  /** Ha cambiado la herramienta (rúbrica): la pasada puede ser otra. Si no se da, se llama a `onCambio`. */
  onHerramienta?: () => void
  /** Definir o editar el examen, si quien abre sabe dónde. */
  onExamen?: () => void
  /** Capa de la hoja cuando se abre desde un diálogo que ya está por encima de los normales. */
  capa?: string
}

const campo = { minHeight: 44, fontSize: 15, padding: '6px 10px', width: '100%' } as const
const rotulo = { fontSize: 12, fontWeight: 700, color: 'var(--gris-600)', display: 'block', marginBottom: 4 } as const

export default function FichaActividad({ instrumento, criterios, unidadNombre, unidadId, area, onCambio, onHerramienta, onExamen, capa, onCerrar }: Props & { onCerrar: () => void }) {
  const [nombre, setNombre] = useState(instrumento.nombre)
  const [tipo, setTipo] = useState(instrumento.tipo)
  const [agregacion, setAgregacion] = useState<Agregacion>(instrumento.agregacion ?? 'media')
  const [editor, setEditor] = useState<{ inicio?: HerramientaSimple; modelo?: { rubrica: RubricaParsed; nombre: string; generadaIA?: boolean } } | null>(null)
  const [modelos, setModelos] = useState(false)
  /**
   * El editor de examen abierto desde la propia ficha: cuando quien abre no
   * sabe dónde definirlo («Qué evalúo» no sabía, y mandaba a «Exámenes y
   * pruebas») o cuando se elige un examen del banco como modelo.
   */
  const [examen, setExamen] = useState<{ asignaturaId: number; modelo?: PruebaDef } | null>(null)
  const definirExamen = async (modelo?: PruebaDef) => {
    if (onExamen && !modelo) { onExamen(); onCerrar(); return }
    const asignaturaId = await asignaturaDeInstrumento(instrumento.instrumento_id)
    if (asignaturaId == null) { setAviso('No se encuentra el área de esta actividad.'); return }
    setModelos(false)
    setExamen({ asignaturaId, modelo })
  }
  const [aviso, setAviso] = useState<string | null>(null)
  const esActividad = instrumento.familia_id != null

  // Esc cierra la ficha y nada más: sin esto la tecla llegaba a la pantalla
  // de debajo (la pasada de clase o «Qué evalúo») y se cerraban las dos.
  useEffect(() => {
    if (editor || examen) return
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[data-confirmar]')) return
      e.stopPropagation(); onCerrar()
    }
    window.addEventListener('keydown', alTeclear, true)
    return () => window.removeEventListener('keydown', alTeclear, true)
  }, [editor, examen, onCerrar])

  const guardar = async (campos: Parameters<typeof actualizarInstrumento>[1], dicho: string) => {
    try { await actualizarInstrumento(instrumento.instrumento_id, campos); setAviso(dicho); onCambio() }
    catch (e) { setAviso(`No se pudo guardar: ${(e as Error).message}`) }
  }
  // Dentro de una unidad el nombre cambia solo en ella («lo que se edita en
  // una unidad se queda en esa unidad»); llevarlo a todas es un botón aparte.
  const renombrar = async (texto: string, unidad: number | null, dicho: string) => {
    try { await renombrarInstrumento(instrumento.instrumento_id, texto, unidad); setAviso(dicho); onCambio() }
    catch (e) { setAviso(`No se pudo guardar: ${(e as Error).message}`) }
  }
  const guardarNombre = () => {
    const limpio = nombre.trim()
    if (!limpio) { setNombre(instrumento.nombre); return }
    if (limpio === instrumento.nombre) return
    void renombrar(limpio, unidadId || null, unidadId
      ? `Nombre guardado solo en ${unidadNombre ? `«${unidadNombre}»` : 'esta unidad'}.`
      : 'Nombre guardado.')
  }

  if (examen) {
    return (
      <PruebaEditor
        instrumentoId={instrumento.instrumento_id}
        instrumentoNombre={nombre.trim() || instrumento.nombre}
        asignaturaId={examen.asignaturaId}
        unidadId={unidadId ?? null}
        unidadNombre={unidadNombre}
        criterios={criterios}
        asignaturaNombre={area.asignatura}
        nivel={`${area.curso}º ${area.etapa}`}
        modelo={examen.modelo}
        capa={capa ?? 'var(--z-modal)'}
        onCerrar={() => { setExamen(null); (onHerramienta ?? onCambio)(); onCerrar() }}
      />
    )
  }
  if (editor) {
    return (
      <RubricaEditor
        inicio={editor.inicio}
        modelo={editor.modelo}
        unidadId={unidadId}
        unidadNombre={unidadNombre}
        instrumentoId={instrumento.instrumento_id}
        instrumentoNombre={nombre.trim() || instrumento.nombre}
        asignaturaNombre={area.asignatura}
        nivel={`${area.curso}º ${area.etapa}`}
        capa={capa ?? 'var(--z-modal)'}
        onCerrar={() => { setEditor(null); (onHerramienta ?? onCambio)(); onCerrar() }}
      />
    )
  }

  const herramienta = instrumento.tiene_prueba ? 'examen'
    : instrumento.tiene_rubrica ? 'rubrica'
    : esDeObservacion(tipo) ? 'diario' : 'ninguna'

  return createPortal(
    <div className="modal-overlay hoja-velo" style={capa ? { zIndex: capa } : undefined} onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
      <div className="hoja-columna" role="dialog" aria-modal="true" aria-label={`Editar «${instrumento.nombre}»`}
        data-ficha-actividad style={{ borderTop: `6px solid ${instrumento.color}`, maxHeight: '88vh', overflowY: 'auto' }}>
        <div className="hoja-cabecera">
          <div className="hoja-titulo">
            <span className="abrev" style={{ background: instrumento.color }}>{abreviatura(nombre || instrumento.nombre)}</span>
            Editar {esActividad ? 'la actividad' : 'el instrumento'}
          </div>
          <button type="button" className="modal-close" data-ficha-cerrar aria-label="Cerrar" onClick={onCerrar}>✕</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 10 }}>
          <label>
            <span style={rotulo}>Nombre</span>
            <input data-ficha-nombre value={nombre} onChange={e => setNombre(e.target.value)} onBlur={guardarNombre}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} style={campo} />
            {unidadId ? (
              <span data-ficha-nombre-alcance={instrumento.nombre_propio ? 'unidad' : 'general'} style={{ display: 'block', fontSize: 12.5, color: 'var(--gris-600)', marginTop: 4 }}>
                {instrumento.nombre_propio
                  ? <>Se llama así solo en {unidadNombre ? `«${unidadNombre}»` : 'esta unidad'}. En las demás, «{instrumento.nombre_general}».</>
                  : <>Si lo cambias aquí, cambia solo en {unidadNombre ? `«${unidadNombre}»` : 'esta unidad'}.</>}
              </span>
            ) : null}
            {unidadId && instrumento.nombre_propio ? (
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                <button type="button" className="btn-secondary" data-ficha-nombre-todas style={{ minHeight: 44, fontSize: 13 }}
                  onClick={() => void renombrar(instrumento.nombre, null, `«${instrumento.nombre}» se llama así en todas las unidades.`)}>
                  Ponerlo en todas las unidades
                </button>
                <button type="button" className="btn-secondary" data-ficha-nombre-general style={{ minHeight: 44, fontSize: 13 }}
                  onClick={() => { setNombre(instrumento.nombre_general); void renombrar(instrumento.nombre_general, unidadId, 'Vuelve a llamarse como en las demás unidades.') }}>
                  Volver a «{instrumento.nombre_general}»
                </button>
              </span>
            ) : null}
          </label>
          <label>
            <span style={rotulo}>Qué es</span>
            <select data-ficha-tipo value={tipo} style={campo}
              onChange={e => { setTipo(e.target.value); void guardar({ tipo: e.target.value }, 'Tipo guardado.') }}>
              {tiposParaElegir(tipo).map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        </div>

        <div data-ficha-herramienta={herramienta} style={{ marginTop: 14 }}>
          <span style={rotulo}>Con qué la corriges</span>
          {herramienta === 'examen' && (
            <div style={{ fontSize: 13.5 }}>
              Con un <strong>examen</strong>{instrumento.prueba_de_unidad ? ` (el de «${instrumento.prueba_de_unidad}»)` : ''}: se corrige pregunta a pregunta.{' '}
              <button type="button" className="btn-secondary" data-ficha-examen onClick={() => { void definirExamen() }} style={{ minHeight: 44, fontSize: 14, marginTop: 6 }}>Editar el examen</button>
            </div>
          )}
          {herramienta === 'rubrica' && (
            <div style={{ fontSize: 13.5 }}>
              Con su <strong>rúbrica</strong> (o lista de control o escala).
              {unidadId ? <> {instrumento.rubrica_propia ? <>La de <strong>{unidadNombre ?? 'esta unidad'}</strong>, propia.</> : <>La general, que vale en todas las unidades.</>}</> : null}
              <div><button type="button" className="btn-primary" data-ficha-rubrica onClick={() => setEditor({})} style={{ minHeight: 44, fontSize: 14, marginTop: 6 }}>Editar la rúbrica</button></div>
            </div>
          )}
          {(herramienta === 'diario' || herramienta === 'ninguna') && (
            <div style={{ fontSize: 13.5 }}>
              <div style={{ marginBottom: 8 }}>
                {herramienta === 'diario'
                  ? <>Con el <strong>diario de observación</strong>: cuatro niveles por registro. Si prefieres otra herramienta, elígela:</>
                  : <>Todavía <strong>sin herramienta</strong>: nota directa. Elige una y se usará cada vez que califiques con ella:</>}
              </div>
              <BotonesHerramienta tipo={tipo} onRubrica={inicio => setEditor({ inicio })} onExamen={() => { void definirExamen() }} />
            </div>
          )}
        </div>

        {herramienta !== 'examen' && (
          <div style={{ marginTop: 8 }}>
            <button type="button" className="btn-secondary" data-ficha-modelos aria-expanded={modelos} onClick={() => setModelos(v => !v)} style={{ minHeight: 44, fontSize: 14 }}>
              {modelos ? 'Ocultar los modelos' : 'Elegir de mis modelos'}
            </button>
            {modelos && <ElegirModelo onElegir={modelo => { setModelos(false); setEditor({ modelo }) }}
              onExamen={tipo === 'prueba-escrita' ? def => { void definirExamen(def) } : undefined} />}
          </div>
        )}

        {!instrumento.tiene_prueba && !instrumento.tiene_rubrica && (
          <label style={{ display: 'block', marginTop: 14 }}>
            <span style={rotulo}>Si un alumno tiene varios registros del diario, su nota es</span>
            <select data-ficha-agregacion value={agregacion} style={{ ...campo, maxWidth: 320 }}
              onChange={e => { const a = e.target.value as Agregacion; setAgregacion(a); void guardar({ agregacion: a }, 'Regla guardada: las notas del diario se han recalculado.') }}>
              {AGREGACIONES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
        )}

        <div data-ficha-peso style={{ marginTop: 12, fontSize: 13.5, color: 'var(--gris-700)' }}>
          <span style={rotulo}>Cuánto pesa</span>
          {esActividad && instrumento.recuperacion
            ? <span data-ficha-recuperacion>No reparte porcentaje: es la <strong>recuperación</strong> de «{instrumento.familia_nombre}». Queda {REGLAS_RECUPERACION.find(r => r.id === instrumento.recuperacion)?.nombre.toLowerCase()}.</span>
            : esActividad
            ? <>{instrumento.pct_familia != null ? <><strong>{instrumento.pct_familia} %</strong> dentro de </> : 'Dentro de '}«{instrumento.familia_nombre}», que vale el <strong>{instrumento.familia_peso} %</strong> del área.</>
            : <><strong>{instrumento.peso} %</strong> del área.</>}
          <span style={{ color: 'var(--gris-600)' }}> Se cambia en «Qué evalúo».</span>
        </div>

        <div data-ficha-criterios style={{ marginTop: 14, fontSize: 13.5 }}>
          <span style={rotulo}>Criterios que evalúa{unidadNombre ? ` en ${unidadNombre}` : ''} ({criterios.length})</span>
          {criterios.length === 0
            ? <span style={{ color: 'var(--gris-600)' }}>Ninguno todavía.</span>
            : criterios.map(c => <span key={c.id} title={c.descripcion} style={{ display: 'inline-block', fontWeight: 700, color: 'var(--azul-700)', background: 'var(--gris-100)', border: '1px solid var(--gris-300)', padding: '3px 9px', margin: '0 6px 6px 0' }}>{c.id}</span>)}
          <div style={{ color: 'var(--gris-600)', fontSize: 12.5 }}>Se añaden o quitan en «Qué evalúo» → Por unidad, o en el «Más» de su columna.</div>
        </div>

        {aviso && <div data-ficha-aviso role="status" style={{ marginTop: 12, fontSize: 13, color: 'var(--bien-tinta)', background: 'var(--bien-fondo)', padding: '8px 10px' }}>{aviso}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn-primary" data-ficha-hecho onClick={onCerrar} style={{ minHeight: 44, fontSize: 14 }}>Hecho</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** El «Editar» de la cabecera de una pantalla de calificar, con su ficha. */
export function BotonEditarActividad(props: Props) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <button type="button" className="btn-secondary" data-editar-actividad onClick={() => setAbierta(true)}
        // El nombre accesible es «Editar» a secas: con el del instrumento se confundía
        // con la pastilla que lo elige en el panel. El instrumento va en la descripción.
        title={`Editar «${props.instrumento.nombre}»: nombre, tipo y con qué se evalúa`}
        style={{ minHeight: 44, fontSize: 14, whiteSpace: 'nowrap' }}>
        Editar
      </button>
      {abierta && <FichaActividad {...props} onCerrar={() => setAbierta(false)} />}
    </>
  )
}
