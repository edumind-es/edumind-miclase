/**
 * Medios grupos equilibrados: el diálogo que reparte la clase en dos mitades
 * desde la pestaña «Equipos».
 *
 * El reparto es de `db/mediosGrupos.ts`, adaptación del «Generador de Mitjos
 * Grups de Desdoblament» de David Cordones (AGPL v3). Su autoría va siempre a
 * la vista en este diálogo (`[data-credito-medios-grupos]`): no se quita.
 *
 * No guarda el reparto por su cuenta: lo propone, y solo «Usar este reparto»
 * lo entrega a la pestaña, que es quien guarda. Lo que sí se escribe al
 * momento son los datos para agrupar de cada alumno (sexo, autonomía, pares),
 * y solo con su interruptor encendido en el aparato; apagado, el reparto
 * iguala el tamaño y renueva compañeros, sin más datos.
 */
import { useMemo, useState } from 'react'
import { actualizarAlumno } from '@/db/queries'
import type { Agrupamiento, Alumno, Equipo } from '@/db/localDb'
import {
  AUTONOMIAS, PREAJUSTES, repartirEnDos,
  type AlumnoReparto, type Par, type Reparto,
} from '@/db/mediosGrupos'
import { useDatosSensibles } from '@/db/datosSensibles'
import { useT } from '@/i18n'
import Dialogo from './comunes/Dialogo'
import Boton from './comunes/Boton'

export const URL_GENERADOR = 'https://elcordones.github.io/generador-mitjos-grups/'
export const URL_AUTOR_GENERADOR = 'https://github.com/elCordones'
export const URL_FUENTE_GENERADOR = 'https://github.com/elcordones/generador-mitjos-grups'

const SEXOS = ['F', 'M', 'X'] as const
type Preajuste = keyof typeof PREAJUSTES
const campo = { minHeight: 44, fontSize: 14 } as const

/** La cita de autoría: va en el diálogo y junto al botón que lo abre. */
export function CreditoMediosGrupos() {
  const tr = useT()
  return (
    <p data-credito-medios-grupos style={{ fontSize: 12, color: 'var(--gris-600)', margin: '6px 0 0', lineHeight: 1.5 }}>
      {tr('medios.creditoAntes')}{' '}
      <a href={URL_GENERADOR} target="_blank" rel="noopener noreferrer">{tr('medios.creditoPrograma')}</a>
      {tr('medios.creditoDe')} David Cordones
      {' '}(<a href={URL_AUTOR_GENERADOR} target="_blank" rel="noopener noreferrer">elCordones</a>).{' '}
      {tr('medios.creditoLicencia')}{' '}
      <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener noreferrer">AGPL v3</a>
      {' '}· <a href={URL_FUENTE_GENERADOR} target="_blank" rel="noopener noreferrer">{tr('medios.creditoFuente')}</a>.
    </p>
  )
}

export default function GenerarMediosGrupos({ agrupamiento, alumnos, otros, onUsar, onAlumnos, onCerrar }: {
  agrupamiento: Agrupamiento
  alumnos: Alumno[]
  /** Otros agrupamientos de la clase con dos equipos: sirven de reparto anterior. */
  otros: Agrupamiento[]
  onUsar: (equipos: Equipo[], dicho: string) => void
  /** Se ha cambiado un dato de un alumno: quien abre relee. */
  onAlumnos: () => void
  onCerrar: () => void
}) {
  const tr = useT()
  const sensibles = useDatosSensibles()
  const [datos, setDatos] = useState(() => new Map(alumnos.map(a => [a.id!, a])))
  const [preajuste, setPreajuste] = useState<Preajuste>('equilibrado')
  const [anterior, setAnterior] = useState('')
  const [neae, setNeae] = useState(false)
  const [par, setPar] = useState({ uno: '', otro: '', tipo: 'separar' as 'separar' | 'juntar' })
  const [reparto, setReparto] = useState<Reparto | null>(null)
  const [error, setError] = useState<string | null>(null)

  const lista = alumnos.map(a => datos.get(a.id!) ?? a)
  const ids = new Set(lista.map(a => a.id!))
  const nombre = (id: number) => { const a = datos.get(id); return a ? `${a.nombre} ${a.apellidos}` : `${id}` }

  /** Los pares, una vez cada uno, los anote el alumno que los anote. */
  const pares = useMemo(() => {
    const de = (clave: 'separar_de' | 'juntar_con'): Par[] => {
      const vistos = new Set<string>()
      const out: Par[] = []
      for (const a of lista) {
        for (const otro of a[clave] ?? []) {
          if (!ids.has(otro) || otro === a.id) continue
          const k = a.id! < otro ? `${a.id}-${otro}` : `${otro}-${a.id}`
          if (!vistos.has(k)) { vistos.add(k); out.push([a.id!, otro]) }
        }
      }
      return out
    }
    return { separados: de('separar_de'), juntos: de('juntar_con') }
  }, [datos])

  /** Escribe en la ficha del alumno y lo refleja aquí. */
  const escribir = async (id: number, cambio: Partial<Alumno>) => {
    try {
      await actualizarAlumno(id, cambio)
      setDatos(m => new Map(m).set(id, { ...m.get(id)!, ...cambio }))
      setReparto(null)
      onAlumnos()
    } catch (e) { setError(tr('medios.noGuardado', { error: (e as Error).message })) }
  }

  const anadirPar = async () => {
    const uno = Number(par.uno), otro = Number(par.otro)
    if (!uno || !otro || uno === otro) return
    const clave = par.tipo === 'separar' ? 'separar_de' : 'juntar_con'
    const ya = datos.get(uno)?.[clave] ?? []
    if (!ya.includes(otro)) await escribir(uno, { [clave]: [...ya, otro] })
    setPar(p => ({ ...p, uno: '', otro: '' }))
  }

  const quitarPar = async ([x, y]: Par, clave: 'separar_de' | 'juntar_con') => {
    for (const [de, a] of [[x, y], [y, x]]) {
      const ya = datos.get(de)?.[clave] ?? []
      if (ya.includes(a)) await escribir(de, { [clave]: ya.filter(i => i !== a) })
    }
  }

  const generar = () => {
    setError(null)
    const previo = otros.find(o => String(o.id) === anterior)
    const paraRepartir: AlumnoReparto[] = lista.map(a => ({
      id: a.id!,
      sexo: sensibles.agrupar ? a.sexo ?? null : null,
      autonomia: sensibles.agrupar ? a.autonomia ?? null : null,
      etiqueta: neae && sensibles.neae && a.neae ? 'neae' : null,
    }))
    const r = repartirEnDos(paraRepartir, {
      separados: sensibles.agrupar ? pares.separados : [],
      juntos: sensibles.agrupar ? pares.juntos : [],
      historial: previo ? [{ a: previo.equipos[0].alumnos, b: previo.equipos[1].alumnos }] : [],
      pesos: PREAJUSTES[preajuste],
    })
    if (!r) setError(tr('medios.pocos'))
    setReparto(r)
  }

  const usar = () => {
    if (!reparto) return
    const [e1, e2] = agrupamiento.equipos.length === 2 ? agrupamiento.equipos : []
    const equipos: Equipo[] = [
      { clave: e1?.clave ?? 'e1', nombre: e1?.nombre ?? tr('medios.grupoA'), alumnos: reparto.a },
      { clave: e2?.clave ?? 'e2', nombre: e2?.nombre ?? tr('medios.grupoB'), alumnos: reparto.b },
    ]
    onUsar(equipos, tr('medios.usado', { a: reparto.a.length, b: reparto.b.length }))
  }

  const ev = reparto?.evaluacion
  const cuenta = (m: NonNullable<typeof ev>['a']) => {
    const trozos = [tr('medios.alumnos', { n: m.total })]
    if (sensibles.agrupar) {
      if (m.sexo.F + m.sexo.M > 0) trozos.push(SEXOS.filter(k => m.sexo[k] > 0).map(k => `${m.sexo[k]} ${tr(`agrupar.sexo.${k}`).toLowerCase()}`).join(' · '))
      const auto = AUTONOMIAS.filter(k => m.autonomia[k] > 0).map(k => `${m.autonomia[k]} ${tr(`agrupar.autonomia.${k}`).toLowerCase()}`)
      if (auto.length) trozos.push(auto.join(' · '))
    }
    if (m.etiquetas.neae) trozos.push(`${m.etiquetas.neae} NEAE`)
    return trozos
  }

  const opcionesAlumno = lista.map(a => <option key={a.id} value={a.id}>{a.apellidos}, {a.nombre}</option>)

  return (
    <Dialogo data-medios-grupos titulo={tr('medios.titulo')} subtitulo={agrupamiento.nombre} onCerrar={onCerrar} ancho={860}
      pie={<>
        <Boton onClick={onCerrar}>{tr('medios.cerrar')}</Boton>
        <Boton data-medios-generar variante={reparto ? 'secundario' : 'primario'} onClick={generar} disabled={lista.length < 2}>
          {reparto ? tr('medios.otra') : tr('medios.generar')}
        </Boton>
        {reparto && <Boton variante="primario" data-medios-usar onClick={usar}>{tr('medios.usar')}</Boton>}
      </>}>
      <p style={{ fontSize: 13.5, margin: '0 0 4px', lineHeight: 1.5 }}>{tr('medios.explica')}</p>
      <CreditoMediosGrupos />

      {error && <p role="alert" data-medios-error style={{ color: 'var(--mal-tinta)', fontSize: 13.5 }}>{error}</p>}

      {!sensibles.agrupar && (
        <p data-medios-apagado style={{ fontSize: 13, color: 'var(--aviso-tinta)', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', padding: '8px 10px', margin: '12px 0' }}>
          {tr('medios.apagado')}
        </p>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', margin: '14px 0' }}>
        <label style={{ flex: '1 1 200px', fontSize: 12, color: 'var(--gris-600)' }}>
          {tr('medios.prioridad')}
          <select data-medios-preajuste value={preajuste} style={{ ...campo, display: 'block', width: '100%' }}
            onChange={e => { setPreajuste(e.target.value as Preajuste); setReparto(null) }}>
            {(Object.keys(PREAJUSTES) as Preajuste[]).map(k => <option key={k} value={k}>{tr(`medios.preajuste.${k}`)}</option>)}
          </select>
        </label>
        {otros.length > 0 && (
          <label style={{ flex: '1 1 220px', fontSize: 12, color: 'var(--gris-600)' }}>
            {tr('medios.renovar')}
            <select data-medios-anterior value={anterior} style={{ ...campo, display: 'block', width: '100%' }}
              onChange={e => { setAnterior(e.target.value); setReparto(null) }}>
              <option value="">{tr('medios.renovarNada')}</option>
              {otros.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </select>
          </label>
        )}
        {sensibles.neae && lista.some(a => a.neae) && (
          <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
            <input type="checkbox" data-medios-neae checked={neae} onChange={e => { setNeae(e.target.checked); setReparto(null) }} />
            {tr('medios.neae')}
          </label>
        )}
      </div>

      {sensibles.agrupar && (<>
        <details data-medios-datos open={!reparto}>
          <summary style={{ fontSize: 14, fontWeight: 700, cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>
            {tr('medios.datos', { n: lista.filter(a => a.sexo || a.autonomia).length, total: lista.length })}
          </summary>
          <p style={{ fontSize: 12, color: 'var(--gris-600)', margin: '0 0 8px' }}>{tr('medios.datosAviso')}</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {lista.map(a => (
              <li key={a.id} data-medios-alumno={a.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 14 }}>
                <span style={{ flex: '2 1 180px' }}>{a.apellidos}, {a.nombre}</span>
                <select data-medios-sexo aria-label={`${tr('agrupar.sexo')}: ${nombre(a.id!)}`} value={a.sexo ?? ''} style={{ ...campo, flex: '1 1 110px' }}
                  onChange={e => escribir(a.id!, { sexo: (e.target.value || null) as Alumno['sexo'] })}>
                  <option value="">{tr('agrupar.sexo')}…</option>
                  {SEXOS.map(k => <option key={k} value={k}>{tr(`agrupar.sexo.${k}`)}</option>)}
                </select>
                <select data-medios-autonomia aria-label={`${tr('agrupar.autonomia')}: ${nombre(a.id!)}`} value={a.autonomia ?? ''} style={{ ...campo, flex: '1 1 170px' }}
                  onChange={e => escribir(a.id!, { autonomia: (e.target.value || null) as Alumno['autonomia'] })}>
                  <option value="">{tr('agrupar.autonomia')}…</option>
                  {AUTONOMIAS.map(k => <option key={k} value={k}>{tr(`agrupar.autonomia.${k}`)}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </details>

        <div data-medios-pares style={{ margin: '14px 0' }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{tr('medios.pares')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select data-medios-par-uno aria-label={tr('medios.parUno')} value={par.uno} style={{ ...campo, flex: '1 1 160px' }}
              onChange={e => setPar({ ...par, uno: e.target.value })}>
              <option value="">{tr('medios.parUno')}…</option>{opcionesAlumno}
            </select>
            <select data-medios-par-tipo aria-label={tr('medios.parTipo')} value={par.tipo} style={{ ...campo, flex: '0 1 150px' }}
              onChange={e => setPar({ ...par, tipo: e.target.value as 'separar' | 'juntar' })}>
              <option value="separar">{tr('medios.separar')}</option>
              <option value="juntar">{tr('medios.juntar')}</option>
            </select>
            <select data-medios-par-otro aria-label={tr('medios.parOtro')} value={par.otro} style={{ ...campo, flex: '1 1 160px' }}
              onChange={e => setPar({ ...par, otro: e.target.value })}>
              <option value="">{tr('medios.parOtro')}…</option>{opcionesAlumno}
            </select>
            <Boton data-medios-par-anadir onClick={anadirPar} disabled={!par.uno || !par.otro || par.uno === par.otro}>{tr('medios.parAnadir')}</Boton>
          </div>
          <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
            {([['separar_de', pares.separados, 'medios.noCon'], ['juntar_con', pares.juntos, 'medios.con']] as const).flatMap(([clave, deEstos, texto]) =>
              deEstos.map(p => (
                <li key={`${clave}-${p[0]}-${p[1]}`} data-medios-par={clave === 'separar_de' ? 'separar' : 'juntar'}
                  style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, minHeight: 44 }}>
                  <span style={{ flex: 1 }}>{nombre(p[0])} <strong>{tr(texto)}</strong> {nombre(p[1])}</span>
                  <Boton variante="enlace" data-medios-par-quitar onClick={() => quitarPar(p, clave)}>{tr('medios.parQuitar')}</Boton>
                </li>
              )))}
          </ul>
        </div>
      </>)}

      {reparto && ev && (
        <div data-medios-resultado>
          {ev.ciclosImposibles.length > 0 && (
            <p role="alert" data-medios-imposible style={{ fontSize: 13.5, color: 'var(--mal-tinta)' }}>
              {tr('medios.imposible', { nombres: ev.ciclosImposibles[0].map(nombre).join(', ') })}
            </p>
          )}
          {ev.conflictos.length > 0 && (
            <p data-medios-conflictos style={{ fontSize: 13.5, color: 'var(--mal-tinta)' }}>
              {tr('medios.conflictos', { pares: ev.conflictos.map(([x, y]) => `${nombre(x)} – ${nombre(y)}`).join('; ') })}
            </p>
          )}
          {ev.juntosRotos.length > 0 && (
            <p data-medios-rotos style={{ fontSize: 13.5, color: 'var(--aviso-tinta)' }}>
              {tr('medios.rotos', { pares: ev.juntosRotos.map(([x, y]) => `${nombre(x)} – ${nombre(y)}`).join('; ') })}
            </p>
          )}
          {ev.renovacion != null && (
            <p data-medios-renovacion style={{ fontSize: 13.5 }}>{tr('medios.renovacion', { pct: ev.renovacion })}</p>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            {([['a', reparto.a, ev.a, 'medios.grupoA'], ['b', reparto.b, ev.b, 'medios.grupoB']] as const).map(([k, quienes, m, titulo]) => (
              <div key={k} data-medios-mitad={k} style={{ border: '1px solid var(--gris-300)', padding: 10 }}>
                <div style={{ fontWeight: 700 }}>{tr(titulo)}</div>
                <div data-medios-cuenta style={{ fontSize: 12, color: 'var(--gris-600)', margin: '2px 0 8px' }}>{cuenta(m).join(' · ')}</div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 14 }}>
                  {quienes.map(id => <li key={id} data-medios-en={id}>{nombre(id)}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </Dialogo>
  )
}
