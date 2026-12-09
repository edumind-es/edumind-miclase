/**
 * Preguntas de un examen que no cuentan para VARIOS alumnos, de una vez.
 *
 * En el corrector se marca alumno a alumno; aquí se eligen las preguntas y
 * los alumnos y se marca todo junto. Luis: al alumnado que contestó en el
 * examen de la UD1 preguntas que se reevalúan en el de la UD2 hay que
 * quitárselas a media clase (dic 2026).
 *
 * No calcula ni guarda por su cuenta: cambia la marca `NO_CUENTA` en las
 * respuestas de cada alumno y las guarda con `guardarExamenDeAlumno`, igual
 * que el corrector. Solo se ofrece a quien ya tiene el examen corregido.
 */
import { useEffect, useMemo, useState } from 'react'
import { getPrueba, getRespuestasDeExamen, guardarExamenDeAlumno, type CeldaInstrumento, type DatosDeArea, type PruebaGuardada } from '@/db/queries'
import { conExentas, sinMarcaDeExenta, esExenta, notaDePrueba, pruebaDeUnidad } from '@/db/prueba'
import type { Alumno } from '@/db/localDb'
import { claveUnidad } from '@/db/migracionUnidades'
import { confirmar } from '@/utils/confirmar'
import Dialogo from './comunes/Dialogo'
import Boton from './comunes/Boton'

interface Props {
  instrumento: CeldaInstrumento
  unidadId: number | null
  unidadNombre?: string
  trimestre: number
  alumnos: Alumno[]
  /** Criterios que el instrumento evalúa en lo que se está viendo. */
  criterios: { id: string; descripcion: string }[]
  area: DatosDeArea
  onGuardado: () => void
  onCerrar: () => void
}

const formato = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

export default function PreguntasNoCuentan({ instrumento, unidadId, unidadNombre, trimestre, alumnos, criterios, area, onGuardado, onCerrar }: Props) {
  const [prueba, setPrueba] = useState<PruebaGuardada | null | undefined>(undefined)
  /** alumno → sus respuestas; solo los que tienen el examen corregido. */
  const [respuestas, setRespuestas] = useState<Map<number, Record<string, number>>>(new Map())
  const [preguntas, setPreguntas] = useState<Set<string>>(new Set())
  const [elegidos, setElegidos] = useState<Set<number>>(new Set())
  const [trabajando, setTrabajando] = useState(false)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [recarga, setRecarga] = useState(0)

  const destinos = useMemo(() => criterios.map(c => c.id), [criterios])
  const unidad = claveUnidad(unidadId)

  useEffect(() => {
    let vigente = true
    ;(async () => {
      const p = await getPrueba(instrumento.instrumento_id, unidadId)
      const mapa = new Map<number, Record<string, number>>()
      if (p) {
        for (const a of alumnos) {
          const r = await getRespuestasDeExamen(a.id!, instrumento.instrumento_id, trimestre, unidad, destinos, p.id)
          if (Object.keys(r).length) mapa.set(a.id!, r)
        }
      }
      if (vigente) { setPrueba(p); setRespuestas(mapa) }
    })().catch(e => { if (vigente) { setPrueba(null); setMsg({ tipo: 'error', texto: `No se ha podido leer el examen: ${e instanceof Error ? e.message : String(e)}` }) } })
    return () => { vigente = false }
  }, [instrumento.instrumento_id, unidadId, trimestre, unidad, destinos, alumnos, recarga])

  const def = prueba?.def
  const propia = useMemo(() => def ? pruebaDeUnidad(def, unidadId) : null, [def, unidadId])
  const corregidos = alumnos.filter(a => respuestas.has(a.id!))

  const alternar = <T,>(conjunto: Set<T>, valor: T) => { const s = new Set(conjunto); if (s.has(valor)) s.delete(valor); else s.add(valor); return s }
  const todos = corregidos.length > 0 && corregidos.every(a => elegidos.has(a.id!))

  /** Marca o quita la marca en las preguntas elegidas de los alumnos elegidos. */
  const aplicar = async (marcar: boolean) => {
    if (!def) return
    const ids = [...preguntas]
    const quienes = corregidos.filter(a => elegidos.has(a.id!))
    // Solo se guarda a quien le cambia algo.
    const cambios = quienes.map(a => {
      const antes = respuestas.get(a.id!)!
      const despues = marcar ? conExentas(antes, ids) : sinMarcaDeExenta(antes, ids)
      return { alumno: a, antes, despues, cambia: ids.some(id => antes[id] !== despues[id]) }
    }).filter(c => c.cambia)
    if (!cambios.length) {
      setMsg({ tipo: 'ok', texto: marcar ? 'Esas preguntas ya no contaban para esos alumnos: no ha cambiado nada.' : 'Ninguna de esas preguntas estaba marcada como «no cuenta» para esos alumnos: no ha cambiado nada.' })
      return
    }
    const n = cambios.length
    const pierden = marcar ? cambios.filter(c => ids.some(id => typeof c.antes[id] === 'number' && !esExenta(c.antes[id]))).length : 0
    const ok = await confirmar(marcar ? {
      titulo: `¿Que ${ids.length === 1 ? 'esa pregunta no cuente' : `esas ${ids.length} preguntas no cuenten`} para ${n} alumno${n !== 1 ? 's' : ''}?`,
      texto: 'Salen de sus puntos y de su máximo: su nota se calcula solo con las demás preguntas.'
        + (pierden ? `\n\n${pierden} de ellos tiene${pierden !== 1 ? 'n' : ''} algo anotado en esas preguntas: la marca lo sustituye y no se recupera al quitarla.` : '')
        + '\n\nLa nota que cambie deja la anterior a la vista, como fantasma.',
      aceptar: 'Que no cuenten', cancelar: 'No cambiar nada', peligro: pierden > 0,
    } : {
      titulo: `¿Que ${ids.length === 1 ? 'esa pregunta vuelva' : `esas ${ids.length} preguntas vuelvan`} a contar para ${n} alumno${n !== 1 ? 's' : ''}?`,
      texto: 'Quedan sin anotar, que en un examen vale cero, hasta que las corrijas.',
      aceptar: 'Que vuelvan a contar', cancelar: 'No cambiar nada',
    })
    if (!ok) return
    setTrabajando(true); setMsg(null)
    let hechos = 0
    try {
      for (const c of cambios) {
        await guardarExamenDeAlumno({
          alumno_id: c.alumno.id!, instrumento_id: instrumento.instrumento_id, trimestre, unidad_id: unidad,
          def, respuestas: c.despues, destinos, area,
        })
        hechos++
      }
      setMsg({ tipo: 'ok', texto: `${marcar ? 'Marcadas como «no cuenta»' : 'Vuelven a contar'} para ${hechos} alumno${hechos !== 1 ? 's' : ''}. Sus notas se han recalculado.` })
    } catch (e) {
      setMsg({ tipo: 'error', texto: `Se ha guardado a ${hechos} de ${n} alumnos y después ha fallado: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setTrabajando(false)
      setRecarga(r => r + 1)
      if (hechos) onGuardado()
    }
  }

  const listo = preguntas.size > 0 && elegidos.size > 0 && !trabajando
  const fila = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '4px 8px', borderBottom: '1px solid var(--borde-suave)', cursor: 'pointer' } as const
  const titulo = { fontSize: 11, fontWeight: 700, color: 'var(--gris-600)', letterSpacing: '.06em', textTransform: 'uppercase', margin: '0 0 6px' } as const

  return (
    <Dialogo data-no-cuentan titulo="Preguntas que no cuentan" antetitulo={instrumento.nombre}
      subtitulo={def ? `${def.titulo}${unidadNombre ? ` · ${unidadNombre}` : ''}` : undefined}
      onCerrar={onCerrar} ancho={860}
      pie={<>
        <Boton data-no-cuentan-quitar disabled={!listo} onClick={() => { void aplicar(false) }}>Que vuelvan a contar</Boton>
        <Boton variante="primario" data-no-cuentan-aplicar disabled={!listo} onClick={() => { void aplicar(true) }}>Que no cuenten</Boton>
      </>}>
      {prueba === undefined && <p style={{ fontSize: 13 }}>Leyendo el examen…</p>}
      {prueba === null && !msg && <p style={{ fontSize: 13 }}>Esta actividad no tiene examen en esta unidad.</p>}
      {def && propia && (
        <>
          <p style={{ fontSize: 13, lineHeight: 1.5, margin: '0 0 12px' }}>
            Elige las preguntas y los alumnos. Para ellos, esas preguntas salen de los puntos y del máximo, y su nota se
            calcula con las demás. El resto de la clase sigue con el examen entero.
          </p>
          {corregidos.length === 0 && (
            <p data-no-cuentan-nadie style={{ fontSize: 13, padding: '9px 12px', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
              Nadie tiene este examen corregido todavía en este trimestre: corrígelo antes.
            </p>
          )}
          {msg && (
            <p data-no-cuentan-msg={msg.tipo} role="status" style={{ fontSize: 13, padding: '9px 12px', margin: '0 0 12px',
              background: msg.tipo === 'ok' ? 'var(--bien-fondo)' : 'var(--mal-fondo)', border: `1px solid ${msg.tipo === 'ok' ? 'var(--bien-tinta)' : 'var(--mal-tinta)'}`,
              color: msg.tipo === 'ok' ? 'var(--bien-tinta)' : 'var(--mal-tinta)' }}>{msg.texto}</p>
          )}
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <h3 style={titulo}>Preguntas ({preguntas.size} elegida{preguntas.size !== 1 ? 's' : ''})</h3>
              {def.preguntas.map((p, i) => {
                const cuantos = corregidos.filter(a => esExenta(respuestas.get(a.id!)![p.id])).length
                return (
                  <label key={p.id} style={fila} data-no-cuentan-pregunta={p.id}>
                    <input type="checkbox" checked={preguntas.has(p.id)} disabled={trabajando}
                      onChange={() => setPreguntas(s => alternar(s, p.id))} style={{ width: 20, height: 20 }} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                      <strong>{i + 1}.</strong> {p.enunciado || `Pregunta ${i + 1}`}
                    </span>
                    {cuantos > 0 && <span data-no-cuentan-cuantos style={{ fontSize: 11.5, color: 'var(--gris-600)', whiteSpace: 'nowrap' }}>no cuenta a {cuantos}</span>}
                  </label>
                )
              })}
            </div>
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <h3 style={titulo}>Alumnado ({elegidos.size} elegido{elegidos.size !== 1 ? 's' : ''})</h3>
              {corregidos.length > 1 && (
                <label style={{ ...fila, fontWeight: 700, fontSize: 13 }}>
                  <input type="checkbox" checked={todos} disabled={trabajando} data-no-cuentan-todos
                    onChange={() => setElegidos(todos ? new Set() : new Set(corregidos.map(a => a.id!)))} style={{ width: 20, height: 20 }} />
                  Todos los corregidos
                </label>
              )}
              {alumnos.map(a => {
                const r = respuestas.get(a.id!)
                const res = r ? notaDePrueba(propia, r, destinos) : null
                return (
                  <label key={a.id} style={{ ...fila, cursor: r ? 'pointer' : 'default', color: r ? undefined : 'var(--gris-500)' }} data-no-cuentan-alumno={a.id}>
                    <input type="checkbox" checked={elegidos.has(a.id!)} disabled={!r || trabajando}
                      onChange={() => setElegidos(s => alternar(s, a.id!))} style={{ width: 20, height: 20 }} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{a.apellidos}, {a.nombre}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--gris-600)', whiteSpace: 'nowrap' }}>
                      {res ? <>{res.nota != null ? formato(res.nota) : '—'}{res.exentas ? <span data-no-cuentan-exentas> · {res.exentas} no cuenta{res.exentas !== 1 ? 'n' : ''}</span> : null}</> : 'sin corregir'}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        </>
      )}
    </Dialogo>
  )
}
