/**
 * Traer de EDUmind Hilo, desde la pestaña «Equipos»: el docente abre aquí la
 * copia que exportó en Hilo y elige qué pasa a MiClase.
 *
 * El fichero se lee en memoria y no se guarda. Lo que entra en MiClase es
 * solo lo que se pulsa: los pares «junto a» / «no con» que se marquen (van a
 * la ficha del alumno, tras el interruptor de datos para agrupar) y un
 * agrupamiento con los equipos propuestos. Las elecciones de cada alumno se
 * quedan en Hilo. Leer, casar y proponer es de `hilo/copiaHilo.ts` (puro).
 */
import { useMemo, useRef, useState } from 'react'
import { actualizarAlumno, guardarAgrupamiento } from '@/db/queries'
import type { Alumno, Equipo } from '@/db/localDb'
import {
  casarAlumnado, descifrarCopiaHilo, eleccionesDeToma, equiposPorAfinidad, esCopiaHilo, esCopiaHiloCifrada,
  grupoQueMasCasa, gruposDeHilo, paresPropuestos,
  type CopiaHilo, type CopiaHiloCifrada, type Equipos, type ParPropuesto,
} from '@/hilo/copiaHilo'
import { useDatosSensibles } from '@/db/datosSensibles'
import { useT } from '@/i18n'
import Dialogo from './comunes/Dialogo'
import Boton from './comunes/Boton'

export const URL_HILO = 'https://hilos.edumind.es'
const campo = { minHeight: 44, fontSize: 14 } as const

export default function ImportarHilo({ grupoId, alumnos, onHecho, onCerrar }: {
  grupoId: number
  alumnos: Alumno[]
  /** Se ha guardado algo: quien abre relee y lo dice. */
  onHecho: (dicho: string) => void
  onCerrar: () => void
}) {
  const tr = useT()
  const sensibles = useDatosSensibles()
  const ficheroRef = useRef<HTMLInputElement>(null)
  const [copia, setCopia] = useState<CopiaHilo | null>(null)
  const [cifrada, setCifrada] = useState<CopiaHiloCifrada | null>(null)
  const [contrasena, setContrasena] = useState('')
  const [grupoHilo, setGrupoHilo] = useState('')
  const [tomaId, setTomaId] = useState('')
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [cuantos, setCuantos] = useState('4')
  const [semilla, setSemilla] = useState(1)
  const [propuesta, setPropuesta] = useState<Equipos | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dicho, setDicho] = useState<string | null>(null)

  const deClase = useMemo(() => alumnos.map(a => ({ id: a.id!, nombre: a.nombre, apellidos: a.apellidos, codigo_cifrado: a.codigo_cifrado })), [alumnos])
  const nombre = (id: number) => { const a = alumnos.find(x => x.id === id); return a ? `${a.nombre} ${a.apellidos}` : `${id}` }

  const grupos = useMemo(() => copia ? gruposDeHilo(copia) : [], [copia])
  const grupo = grupos.find(g => g.id === grupoHilo) ?? null
  const casado = useMemo(() => grupo ? casarAlumnado(grupo.alumnos, deClase) : null, [grupo, deClase])
  const elecciones = useMemo(() => copia && casado && tomaId ? eleccionesDeToma(copia, tomaId, casado) : null, [copia, casado, tomaId])
  const pares = useMemo(() => elecciones ? paresPropuestos(elecciones) : null, [elecciones])

  const abrir = (c: CopiaHilo) => {
    const gs = gruposDeHilo(c)
    const g = grupoQueMasCasa(gs, deClase)
    setCopia(c); setCifrada(null); setContrasena('')
    setGrupoHilo(g?.id ?? ''); setTomaId(g?.tomas.find(t => t.respuestas > 0)?.id ?? g?.tomas[0]?.id ?? '')
    setMarcados(new Set()); setPropuesta(null)
    if (!g) setError(tr('hilo.nadieCasa'))
  }

  const cargar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichero = e.target.files?.[0]
    e.target.value = ''
    if (!fichero) return
    setError(null); setDicho(null)
    try {
      const bruto = JSON.parse(await fichero.text())
      if (esCopiaHiloCifrada(bruto)) { setCifrada(bruto); setCopia(null); return }
      if (!esCopiaHilo(bruto)) { setError(tr('hilo.noEsHilo')); return }
      abrir(bruto)
    } catch { setError(tr('hilo.noEsHilo')) }
  }

  const descifrar = async () => {
    if (!cifrada) return
    setError(null)
    try {
      const bruto = await descifrarCopiaHilo(cifrada, contrasena)
      if (!esCopiaHilo(bruto)) { setError(tr('hilo.noEsHilo')); return }
      abrir(bruto)
    } catch { setError(tr('hilo.contrasenaMal')) }
  }

  const elegirGrupo = (id: string) => {
    const g = grupos.find(x => x.id === id)
    setGrupoHilo(id); setTomaId(g?.tomas.find(t => t.respuestas > 0)?.id ?? g?.tomas[0]?.id ?? '')
    setMarcados(new Set()); setPropuesta(null)
  }

  const clave = (tipo: 'j' | 's', p: ParPropuesto) => `${tipo}:${p.par[0]}-${p.par[1]}`
  const marcar = (k: string, si: boolean) => setMarcados(m => { const n = new Set(m); if (si) n.add(k); else n.delete(k); return n })

  const guardarPares = async () => {
    if (!pares || marcados.size === 0) return
    try {
      // Se suman a lo que cada ficha ya tuviera, sin repetir
      const cambios = new Map<number, { separar_de: Set<number>; juntar_con: Set<number> }>()
      const de = (id: number) => {
        if (!cambios.has(id)) {
          const a = alumnos.find(x => x.id === id)
          cambios.set(id, { separar_de: new Set(a?.separar_de ?? []), juntar_con: new Set(a?.juntar_con ?? []) })
        }
        return cambios.get(id)!
      }
      for (const p of pares.juntos) if (marcados.has(clave('j', p))) de(p.par[0]).juntar_con.add(p.par[1])
      for (const p of pares.separados) if (marcados.has(clave('s', p))) de(p.par[0]).separar_de.add(p.par[1])
      for (const [id, c] of cambios) await actualizarAlumno(id, { separar_de: [...c.separar_de], juntar_con: [...c.juntar_con] })
      const n = marcados.size
      setMarcados(new Set())
      setDicho(tr('hilo.paresGuardados', { n }))
      onHecho(tr('hilo.paresGuardados', { n }))
    } catch (e) { setError(tr('hilo.noGuardado', { error: (e as Error).message })) }
  }

  const proponer = () => {
    if (!elecciones) return
    setPropuesta(equiposPorAfinidad(deClase.map(a => a.id), elecciones, Number(cuantos) || 1, semilla))
    setSemilla(s => s + 1)
  }

  const crearEquipos = async () => {
    if (!propuesta || !grupo) return
    try {
      const toma = grupo.tomas.find(t => t.id === tomaId)
      const equipos: Equipo[] = propuesta.equipos.map((q, i) => ({ clave: `e${i + 1}`, nombre: tr('hilo.equipoN', { n: i + 1 }), alumnos: q }))
      const titulo = tr('hilo.agrupamiento', { toma: toma?.titulo ?? 'Hilo' })
      await guardarAgrupamiento({ grupo_id: grupoId, nombre: titulo, asignatura_id: null, unidad_id: null, equipos })
      setPropuesta(null)
      setDicho(tr('hilo.equiposCreados', { nombre: titulo, n: equipos.length }))
      onHecho(tr('hilo.equiposCreados', { nombre: titulo, n: equipos.length }))
    } catch (e) { setError(tr('hilo.noGuardado', { error: (e as Error).message })) }
  }

  const filaPar = (tipo: 'j' | 's', p: ParPropuesto) => {
    const k = clave(tipo, p)
    return (
      <li key={k} data-hilo-par={tipo === 'j' ? 'juntar' : 'separar'}>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, fontSize: 14, cursor: sensibles.agrupar ? 'pointer' : 'default' }}>
          <input type="checkbox" data-hilo-par-marcar checked={marcados.has(k)} disabled={!sensibles.agrupar} onChange={e => marcar(k, e.target.checked)} />
          <span>{nombre(p.par[0])} <strong>{tr(tipo === 'j' ? 'medios.con' : 'medios.noCon')}</strong> {nombre(p.par[1])}
            <span style={{ color: 'var(--gris-600)', fontSize: 12 }}> · {tr(tipo === 'j' ? 'hilo.seEligen' : p.mutuo ? 'hilo.rechazoMutuo' : 'hilo.rechazoUno')}</span>
          </span>
        </label>
      </li>
    )
  }

  return (
    <Dialogo data-importar-hilo titulo={tr('hilo.titulo')} onCerrar={onCerrar} ancho={860}
      pie={<Boton onClick={onCerrar}>{tr('medios.cerrar')}</Boton>}>
      <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 6px' }}>
        {tr('hilo.explica')} <a href={URL_HILO} target="_blank" rel="noopener noreferrer">EDUmind Hilo</a>.
      </p>
      <p data-hilo-privacidad style={{ fontSize: 12.5, color: 'var(--gris-600)', lineHeight: 1.5, margin: '0 0 12px' }}>{tr('hilo.privacidad')}</p>

      <Boton variante={copia ? 'secundario' : 'primario'} onClick={() => ficheroRef.current?.click()}>{tr(copia ? 'hilo.otroFichero' : 'hilo.abrir')}</Boton>
      <input ref={ficheroRef} data-hilo-fichero type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={cargar} />

      {error && <p role="alert" data-hilo-error style={{ color: 'var(--mal-tinta)', fontSize: 13.5 }}>{error}</p>}
      {dicho && <p role="status" data-hilo-dicho style={{ color: 'var(--bien-tinta)', fontSize: 13.5 }}>{dicho}</p>}

      {cifrada && (
        <div data-hilo-cifrada style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 12 }}>
          <label style={{ flex: '1 1 240px', fontSize: 12, color: 'var(--gris-600)' }}>
            {tr('hilo.contrasena')}
            <input type="password" data-hilo-contrasena value={contrasena} autoComplete="off" style={{ ...campo, display: 'block', width: '100%' }}
              onChange={e => setContrasena(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') descifrar() }} />
          </label>
          <Boton variante="primario" data-hilo-descifrar onClick={descifrar} disabled={!contrasena}>{tr('hilo.descifrar')}</Boton>
        </div>
      )}

      {copia && grupo && casado && (<>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0 6px' }}>
          <label style={{ flex: '1 1 200px', fontSize: 12, color: 'var(--gris-600)' }}>
            {tr('hilo.grupo')}
            <select data-hilo-grupo value={grupoHilo} style={{ ...campo, display: 'block', width: '100%' }} onChange={e => elegirGrupo(e.target.value)}>
              {grupos.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
            </select>
          </label>
          <label style={{ flex: '1 1 240px', fontSize: 12, color: 'var(--gris-600)' }}>
            {tr('hilo.toma')}
            <select data-hilo-toma value={tomaId} style={{ ...campo, display: 'block', width: '100%' }}
              onChange={e => { setTomaId(e.target.value); setMarcados(new Set()); setPropuesta(null) }}>
              {grupo.tomas.map(t => <option key={t.id} value={t.id}>{t.titulo} · {t.inicio.slice(0, 10)}</option>)}
            </select>
          </label>
        </div>
        <p data-hilo-casados={casado.porHilo.size} style={{ fontSize: 13.5, margin: '0 0 4px' }}>
          {tr('hilo.casados', { n: casado.porHilo.size, total: grupo.alumnos.length })}
        </p>
        {casado.sinCasar.length > 0 && (
          <p data-hilo-sin-casar style={{ fontSize: 13, color: 'var(--aviso-tinta)', margin: '0 0 4px' }}>
            {tr('hilo.sinCasar', { nombres: casado.sinCasar.join(', ') })}
          </p>
        )}
        {grupo.tomas.length === 0 && <p data-hilo-sin-tomas style={{ fontSize: 13.5 }}>{tr('hilo.sinTomas')}</p>}

        {pares && elecciones && (<>
          <section data-hilo-pares style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>{tr('hilo.pares')}</h3>
            {!sensibles.agrupar && (
              <p data-hilo-agrupar-apagado style={{ fontSize: 13, color: 'var(--aviso-tinta)', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', padding: '8px 10px', margin: '6px 0' }}>
                {tr('hilo.agruparApagado')}
              </p>
            )}
            {pares.juntos.length + pares.separados.length === 0
              ? <p data-hilo-sin-pares style={{ fontSize: 13.5 }}>{tr('hilo.sinPares')}</p>
              : <>
                <p style={{ fontSize: 12.5, color: 'var(--gris-600)', margin: '0 0 4px' }}>{tr('hilo.paresAviso')}</p>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {pares.separados.map(p => filaPar('s', p))}
                  {pares.juntos.map(p => filaPar('j', p))}
                </ul>
                <Boton variante="primario" data-hilo-pares-guardar onClick={guardarPares} disabled={!sensibles.agrupar || marcados.size === 0}>
                  {tr('hilo.paresGuardar', { n: marcados.size })}
                </Boton>
              </>}
          </section>

          <section data-hilo-equipos style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>{tr('hilo.equipos')}</h3>
            <p style={{ fontSize: 12.5, color: 'var(--gris-600)', margin: '0 0 8px' }}>{tr('hilo.equiposAviso')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ fontSize: 13 }}>
                {tr('hilo.cuantos')}{' '}
                <input data-hilo-cuantos type="number" inputMode="numeric" min={1} max={Math.max(1, alumnos.length)} value={cuantos}
                  onChange={e => { setCuantos(e.target.value); setPropuesta(null) }} style={{ ...campo, width: 72 }} />
              </label>
              <Boton data-hilo-proponer onClick={proponer} disabled={alumnos.length < 2}>{tr(propuesta ? 'medios.otra' : 'hilo.proponer')}</Boton>
              {propuesta && <Boton variante="primario" data-hilo-equipos-crear onClick={crearEquipos}>{tr('hilo.crear')}</Boton>}
            </div>
            {propuesta && (
              <div data-hilo-propuesta style={{ marginTop: 10 }}>
                {propuesta.rechazosJuntos.length > 0 && (
                  <p data-hilo-rechazos style={{ fontSize: 13.5, color: 'var(--mal-tinta)' }}>
                    {tr('medios.conflictos', { pares: propuesta.rechazosJuntos.map(([x, y]) => `${nombre(x)} – ${nombre(y)}`).join('; ') })}
                  </p>
                )}
                {propuesta.sinElegidos.length > 0 && (
                  <p data-hilo-sin-elegidos style={{ fontSize: 13.5, color: 'var(--aviso-tinta)' }}>
                    {tr('hilo.sinElegidos', { nombres: propuesta.sinElegidos.map(nombre).join(', ') })}
                  </p>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                  {propuesta.equipos.map((q, i) => (
                    <div key={i} data-hilo-equipo={i} style={{ border: '1px solid var(--gris-300)', padding: 10 }}>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>{tr('hilo.equipoN', { n: i + 1 })}</div>
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 14 }}>
                        {q.map(id => <li key={id} data-hilo-en={id}>{nombre(id)}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>)}
      </>)}
    </Dialogo>
  )
}
