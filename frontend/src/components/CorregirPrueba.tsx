/**
 * Corregir una prueba escrita pregunta a pregunta.
 *
 * Se anota lo que saca el alumno en cada pregunta —puntos, acierto/fallo o
 * nivel, según el tipo de examen— y la nota sale sola. Quien guarda es el
 * panel de la celda: aquí solo se decide qué respuestas hay.
 */
import { useEffect, useState } from 'react'
import {
  notaDePrueba, pruebaDeUnidad, puntosDePregunta, escalonesDePregunta, ACIERTO, FALLO, EN_BLANCO, NO_CUENTA, LETRAS,
  type PruebaDef, type PreguntaPrueba,
} from '@/db/prueba'
import { calificativo } from '@/db/calculo'

interface Props {
  def: PruebaDef
  /** Pregunta → lo anotado. Una pregunta que no está es una pregunta sin anotar. */
  respuestas: Record<string, number>
  /** Criterios en los que este examen pone nota, según la programación. */
  destinos: string[]
  criterioActual: string
  /**
   * La unidad desde la que se corrige. Si el examen etiqueta sus preguntas
   * por unidad, la nota que se enseña es la de las preguntas de esta; las
   * demás se corrigen igual (el examen es uno) y se marcan.
   */
  unidadId?: number | null
  guardando: boolean
  onCambio: (respuestas: Record<string, number>) => void
}

const formato = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

export default function CorregirPrueba({ def, respuestas, destinos, criterioActual, unidadId, guardando, onCambio }: Props) {
  // Lo que se está tecleando en cada casilla de puntos, antes de darlo por bueno.
  const [borrador, setBorrador] = useState<Record<string, string>>({})
  useEffect(() => { setBorrador({}) }, [respuestas])

  const propia = pruebaDeUnidad(def, unidadId)
  const deEstaUnidad = new Set(propia.preguntas.map(p => p.id))
  const r = notaDePrueba(propia, respuestas, destinos)
  // Si el examen reparte sus preguntas por unidad, la nota de arriba es solo
  // la de esta unidad: al lado se dice la del examen entero, que es la que
  // el docente escribe en el papel del alumno. Solo pinta; no se guarda.
  const repartido = propia.preguntas.length < def.preguntas.length
  const entero = repartido ? notaDePrueba(def, respuestas, destinos) : null

  const poner = (id: string, valor: number | undefined) => {
    const siguiente = { ...respuestas }
    if (valor === undefined) delete siguiente[id]; else siguiente[id] = valor
    onCambio(siguiente)
  }
  /** Volver a pulsar lo ya marcado lo desmarca, como en la rúbrica. */
  const alternar = (id: string, valor: number) => poner(id, respuestas[id] === valor ? undefined : valor)

  /** Da por bueno lo tecleado: coma o punto, y dentro de lo que vale la pregunta. */
  const confirmar = (p: PreguntaPrueba) => {
    const texto = borrador[p.id]
    if (texto === undefined) return
    const limpio = texto.trim().replace(',', '.')
    if (limpio === '') { if (respuestas[p.id] !== undefined) poner(p.id, undefined); else setBorrador({}); return }
    const n = Number(limpio)
    if (!Number.isFinite(n)) { setBorrador(b => { const { [p.id]: _fuera, ...resto } = b; return resto }); return }
    const valor = Math.round(Math.max(0, Math.min(p.max, n)) * 100) / 100
    if (valor !== respuestas[p.id]) poner(p.id, valor); else setBorrador({})
  }

  const todoBien = () => {
    const tope = Math.max(0, ...(def.escala ?? []).map(n => n.valor))
    // Las que no cuentan para este alumno siguen sin contar.
    onCambio(Object.fromEntries(def.preguntas.map(p =>
      [p.id, respuestas[p.id] === NO_CUENTA ? NO_CUENTA : def.tipo === 'test' ? ACIERTO : def.tipo === 'niveles' ? tope : p.max])))
  }

  // ── Preguntas que no cuentan para este alumno ──────────────────────────
  const exentas = def.preguntas.filter(p => respuestas[p.id] === NO_CUENTA)
  const sinAnotar = def.preguntas.filter(p => typeof respuestas[p.id] !== 'number')
  /** Las que están sin anotar dejan de contar: la nota sale solo de las anotadas. */
  const sinAnotarNoCuentan = () => onCambio({ ...respuestas, ...Object.fromEntries(sinAnotar.map(p => [p.id, NO_CUENTA])) })
  /** Todas vuelven a contar; las que no tenían nada anotado, como sin anotar (cero). */
  const queCuentenTodas = () => onCambio(Object.fromEntries(Object.entries(respuestas).filter(([, v]) => v !== NO_CUENTA)))

  const btn = (activo: boolean, color = 'var(--azul-700)') => ({
    minWidth: 40, minHeight: 36, padding: '4px 9px', borderRadius: 8, cursor: 'pointer', fontSize: 12.5, fontWeight: 700,
    border: `2px solid ${activo ? color : 'var(--gris-300)'}`,
    background: activo ? color : 'white', color: activo ? 'white' : 'var(--gris-900)',
  } as const)

  return (
    <div data-corregir-prueba style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gris-600)', letterSpacing: '.06em', textTransform: 'uppercase' }}>
          Examen — {def.titulo}
        </div>
        <div style={{ flex: 1 }} />
        <span data-resumen-prueba style={{ fontSize: 11.5, fontWeight: 600, color: r.anotadas === r.total ? 'var(--verde-500)' : 'var(--gris-500)' }}>
          {r.anotadas} de {r.total} anotadas · {formato(r.obtenido)} / {formato(r.maximo)} puntos
        </span>
        {r.anotadas > 0 && sinAnotar.length > 0 && (
          <button onClick={sinAnotarNoCuentan} disabled={guardando} data-sin-anotar-no-cuentan
            title="Las preguntas sin anotar dejan de contar para este alumno: su nota sale solo de las anotadas, en vez de valer cero"
            style={{ background: 'none', border: 'none', color: 'var(--azul-500)', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>
            las sin anotar no cuentan
          </button>
        )}
        <button onClick={todoBien} disabled={guardando}
          title="Anota todas las preguntas con la puntuación máxima; luego corriges las que no"
          style={{ background: 'none', border: 'none', color: 'var(--azul-500)', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>
          todo bien
        </button>
        {r.anotadas > 0 && (
          <button onClick={() => onCambio({})} disabled={guardando}
            style={{ background: 'none', border: 'none', color: 'var(--rojo-500)', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>
            limpiar
          </button>
        )}
      </div>

      {exentas.length > 0 && (
        <div data-examen-exentas style={{ padding: '8px 12px', fontSize: 12, lineHeight: 1.45, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', marginBottom: 8 }}>
          <strong>Para este alumno no {exentas.length === 1 ? 'cuenta 1 pregunta' : `cuentan ${exentas.length} preguntas`}</strong> de
          las {def.preguntas.length}: ni suman ni restan, y la nota sale de las demás ({formato(r.obtenido)} de {formato(r.maximo)} puntos).
          Solo vale para él; el resto de la clase se corrige con el examen entero.{' '}
          <button onClick={queCuentenTodas} disabled={guardando} data-exentas-quitar
            style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 12, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>
            Que vuelvan a contar todas
          </button>
        </div>
      )}

      {entero && (
        <div data-notas-examen style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <div data-nota-unidad style={{ flex: '1 1 200px', padding: '8px 12px', border: '1px solid var(--gris-300)', borderLeft: '4px solid var(--azul-500)', fontSize: 12, lineHeight: 1.4, color: 'var(--gris-700)' }}>
            <div style={{ fontWeight: 700, color: 'var(--gris-900)' }}>
              En esta unidad: <span style={{ fontSize: 16 }}>{r.nota == null ? '—' : formato(r.nota)}</span> sobre 10
            </div>
            {formato(r.obtenido)} de {formato(r.maximo)} puntos · cuentan {propia.preguntas.length} de las {def.preguntas.length} preguntas. Es la que va al cuaderno.
          </div>
          <div data-nota-examen-entero style={{ flex: '1 1 200px', padding: '8px 12px', border: '1px solid var(--gris-300)', borderLeft: '4px solid var(--gris-900)', fontSize: 12, lineHeight: 1.4, color: 'var(--gris-700)' }}>
            <div style={{ fontWeight: 700, color: 'var(--gris-900)' }}>
              Examen entero: <span style={{ fontSize: 16 }}>{entero.nota == null ? '—' : formato(entero.nota)}</span> sobre 10
            </div>
            {formato(entero.obtenido)} de {formato(entero.maximo)} puntos · {entero.anotadas} de {entero.total} preguntas anotadas. Es la del papel del alumno.
          </div>
        </div>
      )}

      {/* A qué criterios va la nota, y cuánto a cada uno si se reparte. */}
      <div data-destinos-prueba style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--gris-600)', marginBottom: 8 }}>
        <span>{def.reparto === 'criterios' ? 'Nota por criterio:' : 'La misma nota va a:'}</span>
        {destinos.filter(c => c in r.porCriterio).map(c => {
          const nota = r.porCriterio[c]
          return (
            <span key={c} style={{
              padding: '2px 8px', borderRadius: 999, fontWeight: 700,
              border: `1px solid ${c === criterioActual ? 'var(--azul-700)' : 'var(--gris-300)'}`,
              background: nota == null ? 'white' : calificativo(nota).color, color: nota == null ? 'var(--gris-700)' : 'white',
            }}>
              {c}{nota != null ? ` ${formato(nota)}` : ''}
            </span>
          )
        })}
      </div>
      {!(criterioActual in r.porCriterio) && (
        <div style={{ padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', marginBottom: 8 }}>
          Este examen no tiene ninguna pregunta de <strong>{criterioActual}</strong>: corregirlo pone nota en los demás criterios, no en este.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {def.preguntas.map((p, i) => {
          const resp = respuestas[p.id]
          const exenta = resp === NO_CUENTA
          const anotada = typeof resp === 'number' && !exenta
          return (
            <div key={p.id} data-pregunta={i + 1} data-exenta={exenta ? '' : undefined} style={{
              display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
              border: '1px solid var(--gris-300)', borderRadius: 9, padding: '6px 10px',
              background: exenta ? 'var(--gris-100)' : anotada ? 'var(--azul-100)' : 'white',
            }}>
              <div style={{ flex: '1 1 160px', minWidth: 0, fontSize: 12.5, lineHeight: 1.35, opacity: exenta ? 0.6 : 1 }}>
                <strong style={{ color: 'var(--azul-900)' }}>{p.enunciado || `Pregunta ${i + 1}`}</strong>
                {def.reparto === 'criterios' && (
                  <span style={{ marginLeft: 6, fontSize: 10.5, color: 'var(--gris-500)', fontWeight: 700 }}>
                    {p.criterio_id || 'todos'}
                  </span>
                )}
                {!deEstaUnidad.has(p.id) && (
                  <span data-pregunta-otra-unidad style={{ marginLeft: 6, fontSize: 10.5, color: 'var(--gris-500)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    de otra unidad · no cuenta en esta
                  </span>
                )}
                {/* La planilla de corrección, delante mientras se corrige: la
                    respuesta esperada y cómo se reparten los puntos. */}
                {p.clave && (
                  <div data-pregunta-clave style={{ fontSize: 11.5, color: 'var(--bien-tinta)', marginTop: 2 }}>
                    <span aria-hidden="true">🔑 </span>{p.clave}
                  </div>
                )}
                {p.correccion && (
                  <div data-pregunta-correccion style={{ fontSize: 11.5, color: 'var(--gris-600)', marginTop: 2 }}>
                    {p.correccion}
                  </div>
                )}
                {p.notas && (
                  <div data-pregunta-notas style={{ fontSize: 11, color: 'var(--gris-500)', marginTop: 2, fontStyle: 'italic' }}>
                    {p.notas}
                  </div>
                )}
              </div>

              {!exenta && def.tipo === 'puntos' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {/* No se desactiva mientras guarda: al pasar con el tabulador
                      a la siguiente, la casilla recién enfocada perdería el foco
                      y habría que volver a pulsar en cada pregunta. */}
                  <input inputMode="decimal"
                    value={borrador[p.id] ?? (anotada ? formato(resp) : '')}
                    onChange={e => setBorrador(b => ({ ...b, [p.id]: e.target.value }))}
                    onBlur={() => confirmar(p)}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    aria-label={`Puntos en ${p.enunciado || `la pregunta ${i + 1}`}`}
                    placeholder="—"
                    style={{ width: 62, fontSize: 14, fontWeight: 700, textAlign: 'center', padding: '5px 4px' }} />
                  <span style={{ fontSize: 12, color: 'var(--gris-600)', minWidth: 34 }}>/ {formato(p.max)}</span>
                  <button style={btn(anotada && resp === p.max, 'var(--verde-500)')} disabled={guardando}
                    onClick={() => alternar(p.id, p.max)} title="Pregunta entera" aria-label={`Pregunta ${i + 1}: todos los puntos`}>✓</button>
                  <button style={btn(anotada && resp === 0, 'var(--rojo-500)')} disabled={guardando}
                    onClick={() => alternar(p.id, 0)} title="Cero puntos" aria-label={`Pregunta ${i + 1}: cero puntos`}>0</button>
                </div>
              )}
              {/* Los niveles de corrección de la pregunta, de un toque: con
                  rúbrica propia, cada nivel con su texto; sin ella, los
                  escalones que deja el reparto («0,25 por cada acerto»). */}
              {!exenta && def.tipo === 'puntos' && (() => {
                const escalones = escalonesDePregunta(p)
                if (!escalones.length) return null
                const conTexto = !!p.niveles?.length
                return (
                  <div data-pregunta-niveles style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                    {escalones.map(puntos => {
                      const nivel = p.niveles?.find(n => n.puntos === puntos)
                      const marcado = anotada && resp === puntos
                      return (
                        <button key={puntos} type="button" disabled={guardando}
                          data-nivel={formato(puntos)} aria-pressed={marcado}
                          title={nivel?.texto || `${formato(puntos)} puntos`}
                          aria-label={`Pregunta ${i + 1}: ${formato(puntos)} puntos${nivel?.texto ? ` · ${nivel.texto}` : ''}`}
                          onClick={() => alternar(p.id, puntos)}
                          style={{
                            ...btn(marcado, puntos === p.max ? 'var(--verde-500)' : puntos === 0 ? 'var(--rojo-500)' : 'var(--azul-500)'),
                            flex: conTexto ? '1 1 150px' : '0 0 auto', textAlign: 'left', lineHeight: 1.3,
                            padding: conTexto ? '5px 8px' : undefined, whiteSpace: 'normal',
                          }}>
                          <strong>{formato(puntos)}</strong>
                          {nivel?.texto && <span style={{ fontWeight: 400, fontSize: 11, marginLeft: 5 }}>{nivel.texto}</span>}
                        </button>
                      )
                    })}
                  </div>
                )
              })()}

              {!exenta && def.tipo === 'test' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {p.correcta != null && p.opciones?.[p.correcta] != null && (
                    <span title={p.opciones[p.correcta]} style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--verde-500)', marginRight: 2 }}>
                      {LETRAS[p.correcta]}
                    </span>
                  )}
                  <button style={btn(resp === ACIERTO, 'var(--verde-500)')} disabled={guardando}
                    onClick={() => alternar(p.id, ACIERTO)} aria-pressed={resp === ACIERTO} aria-label={`Pregunta ${i + 1}: acierto`}>✓ Acierto</button>
                  <button style={btn(resp === FALLO, 'var(--rojo-500)')} disabled={guardando}
                    onClick={() => alternar(p.id, FALLO)} aria-pressed={resp === FALLO} aria-label={`Pregunta ${i + 1}: fallo`}>✗ Fallo</button>
                  <button style={btn(resp === EN_BLANCO, 'var(--gris-600)')} disabled={guardando}
                    onClick={() => alternar(p.id, EN_BLANCO)} aria-pressed={resp === EN_BLANCO} aria-label={`Pregunta ${i + 1}: en blanco`}>En blanco</button>
                </div>
              )}

              {!exenta && def.tipo === 'niveles' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  {(def.escala ?? []).map(n => (
                    <button key={n.nombre} style={btn(resp === n.valor)} disabled={guardando}
                      onClick={() => alternar(p.id, n.valor)} aria-pressed={resp === n.valor}
                      title={`${n.nombre}: ${formato(puntosDePregunta(def, p, n.valor))} de ${formato(p.max)} puntos`}>
                      {n.nombre}
                    </button>
                  ))}
                </div>
              )}

              {!exenta && def.tipo !== 'puntos' && (
                <span style={{ fontSize: 11.5, color: 'var(--gris-600)', minWidth: 56, textAlign: 'right' }}>
                  {anotada ? formato(puntosDePregunta(def, p, resp)) : '—'} / {formato(p.max)}
                </span>
              )}
              {/* Esta pregunta no cuenta para ESTE alumno: sale de su nota y de
                  su máximo. Volver a pulsar la deja sin anotar. */}
              <button type="button" style={btn(exenta, 'var(--gris-600)')} disabled={guardando} data-pregunta-no-cuenta aria-pressed={exenta}
                title={exenta ? 'Vuelve a contar para este alumno (queda sin anotar)' : 'Que esta pregunta no cuente para este alumno: ni suma ni entra en el máximo'}
                aria-label={`Pregunta ${i + 1}: no cuenta para este alumno`}
                onClick={() => alternar(p.id, NO_CUENTA)}>
                {exenta ? 'No cuenta' : 'No cuenta…'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
