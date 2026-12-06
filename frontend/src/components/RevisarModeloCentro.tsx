/**
 * La maqueta del acta de un centro, a la vista y editable: lo que la app ha
 * entendido de un documento (`modelos/documento.ts`) antes de guardarlo, y
 * también la de un modelo de centro ya guardado.
 *
 * Nada se guarda hasta pulsar «Guardar modelo». Lo que se edita es un
 * `ModeloTutoria` con `formato` e `identidad`; al guardar pasa por
 * `normalizarFormato`, igual que un fichero importado.
 */
import { useState } from 'react'
import type { ModeloTutoria, CampoActa, FormatoActa } from '@/db/localDb'
import { guardarModeloTutoria } from '@/db/queries'
import { normalizarFormato, TIPOGRAFIAS_ACTA } from '@/db/modeloCentro'
import { APARTADO_GENERAL, claveNueva } from '@/db/tutorias'
import Boton from '@/components/comunes/Boton'
import Lista, { type OpcionLista } from '@/components/comunes/Lista'
import { useT, type Clave } from '@/i18n'

export type BorradorModelo = Omit<ModeloTutoria, 'updated_at' | 'deleted_at' | 'created_at'>

/** De dónde sale el valor de un campo: lo escribe el docente o lo da la tutoría. */
type Fuente = 'texto' | 'texto_largo' | 'hora' | 'opciones' | 'numero' | NonNullable<CampoActa['origen']>
const FUENTES: Fuente[] = ['texto', 'texto_largo', 'hora', 'opciones', 'numero', 'alumnado', 'fecha', 'hora_tutoria' as Fuente, 'asistentes', 'curso', 'clase', 'nivel', 'evaluacion']

const fuenteDe = (c: CampoActa): Fuente =>
  c.origen === 'hora' ? 'hora_tutoria' as Fuente : c.origen ?? (c.sugerir ? 'numero' : c.tipo)

function conFuente(c: CampoActa, f: Fuente): CampoActa {
  const base = { clave: c.clave, rotulo: c.rotulo, ...(c.junto ? { junto: true } : {}) }
  switch (f) {
    case 'texto': case 'texto_largo': case 'hora': return { ...base, tipo: f, ...(c.inicial ? { inicial: c.inicial } : {}) }
    case 'opciones': return { ...base, tipo: 'opciones', opciones: c.opciones?.length ? c.opciones : ['Sí', 'No'] }
    case 'numero': return { ...base, tipo: 'texto', sugerir: 'numero_reunion' }
    case 'hora_tutoria' as Fuente: return { ...base, tipo: 'hora', origen: 'hora' }
    case 'asistentes': return { ...base, tipo: 'texto_largo', origen: 'asistentes' }
    default: return { ...base, tipo: 'texto', origen: f as NonNullable<CampoActa['origen']> }
  }
}

const FORMATO_VACIO: FormatoActa = { titulo: '', idioma: 'es', campos: [], firmantes: [], rotulos: {} }

export default function RevisarModeloCentro({ inicial, avisos = [], onCerrar, onGuardado }: {
  inicial: BorradorModelo
  /** Lo que la lectura del documento no tuvo claro. */
  avisos?: string[]
  onCerrar: () => void
  onGuardado: (nombre: string) => void
}) {
  const tr = useT()
  const [m, setM] = useState<BorradorModelo>(inicial)
  const [msg, setMsg] = useState('')
  const f = m.formato ?? FORMATO_VACIO
  const ponerF = (c: Partial<FormatoActa>) => setM(v => ({ ...v, formato: { ...(v.formato ?? FORMATO_VACIO), ...c } }))
  const ponerCampo = (i: number, c: CampoActa) => ponerF({ campos: f.campos.map((x, j) => j === i ? c : x) })
  const ponerRotulo = (clave: string, valor: string) => ponerF({ rotulos: { ...f.rotulos, [clave]: valor } })
  const esSesion = m.tipo === 'evaluacion'

  const opcionesFuente: OpcionLista<Fuente>[] = FUENTES.map(valor => ({ valor, texto: tr(`maqueta.fuente.${valor}` as Clave) }))

  const mover = (i: number, d: -1 | 1) => {
    const l = [...f.campos]; const j = i + d
    if (j < 0 || j >= l.length) return
    ;[l[i], l[j]] = [l[j], l[i]]
    ponerF({ campos: l })
  }

  const guardar = async () => {
    if (!m.nombre.trim()) { setMsg(tr('maqueta.faltaNombre')); return }
    const formato = normalizarFormato({ ...f, titulo: f.titulo.trim() || m.nombre.trim() })
    if (!formato) { setMsg(tr('maqueta.vacia')); return }
    // Una sesión de evaluación necesita el apartado que recibe la valoración del grupo
    const apartados = m.apartados.filter(a => a.titulo.trim())
    await guardarModeloTutoria({ ...m, apartados, formato, identidad: m.identidad ?? null })
    onGuardado(m.nombre.trim())
  }

  const etiqueta = { fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 } as const
  const bloque = { marginBottom: 16 } as const
  const fila = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } as const

  return (
    <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
      <div className="card" role="dialog" aria-modal="true" aria-label={tr('maqueta.titulo')} data-revisar-modelo
        style={{ width: 'min(820px, 96vw)', maxHeight: '92vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{tr('maqueta.titulo')}</h2>
          <button onClick={onCerrar} aria-label={tr('maqueta.cerrar')} style={{ marginLeft: 'auto', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--gris-600)', margin: '0 0 12px', lineHeight: 1.45 }}>{tr('maqueta.ayuda')}</p>

        {avisos.length > 0 && (
          <ul data-maqueta-avisos style={{ fontSize: 13, color: 'var(--aviso-tinta)', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', padding: '8px 8px 8px 26px', margin: '0 0 14px' }}>
            {avisos.map(a => <li key={a}>{a}</li>)}
          </ul>
        )}

        {m.identidad?.cabecera && (
          <div style={bloque} data-maqueta-cabecera>
            <span style={etiqueta}>{tr('maqueta.cabecera')}</span>
            <img src={m.identidad.cabecera} alt="" style={{ display: 'block', maxWidth: '100%', border: '1px solid var(--gris-200)', background: '#fff' }} />
            <Boton variante="enlace" data-maqueta-cabecera-quitar onClick={() => setM(v => ({ ...v, identidad: null }))}>{tr('maqueta.cabeceraQuitar')}</Boton>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, ...bloque }}>
          <div>
            <label htmlFor="maq-nombre" style={etiqueta}>{tr('maqueta.nombre')}</label>
            <input id="maq-nombre" value={m.nombre} data-maqueta-nombre onChange={e => setM({ ...m, nombre: e.target.value })} style={{ width: '100%' }} />
          </div>
          <div>
            <label htmlFor="maq-titulo" style={etiqueta}>{tr('maqueta.tituloActa')}</label>
            <input id="maq-titulo" value={f.titulo} data-maqueta-titulo onChange={e => ponerF({ titulo: e.target.value })} style={{ width: '100%' }} />
          </div>
        </div>

        <div style={{ ...fila, ...bloque }}>
          <div role="group" aria-label={tr('maqueta.tipo')} style={fila} data-maqueta-tipo>
            <Boton variante={!esSesion ? 'primario' : 'secundario'} aria-pressed={!esSesion} data-maqueta-tipo-elegir="familia"
              onClick={() => setM({ ...m, tipo: 'familia' })}>{tr('maqueta.tipoTutoria')}</Boton>
            <Boton variante={esSesion ? 'primario' : 'secundario'} aria-pressed={esSesion} data-maqueta-tipo-elegir="evaluacion"
              onClick={() => setM({ ...m, tipo: 'evaluacion' })}>{tr('maqueta.tipoSesion')}</Boton>
          </div>
          <div role="group" aria-label={tr('maqueta.idioma')} style={fila} data-maqueta-idioma>
            {(['es', 'gl'] as const).map(i => (
              <Boton key={i} variante={f.idioma === i ? 'primario' : 'secundario'} aria-pressed={f.idioma === i}
                data-maqueta-idioma-elegir={i} onClick={() => ponerF({ idioma: i })}>{i === 'es' ? 'Castellano' : 'Galego'}</Boton>
            ))}
          </div>
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', minHeight: 44 }}>
            <input type="checkbox" checked={f.tipografia === 'xunta-sans'} data-maqueta-tipografia
              onChange={e => ponerF({ tipografia: e.target.checked ? 'xunta-sans' : undefined })} />
            {tr('maqueta.tipografia', { nombre: TIPOGRAFIAS_ACTA['xunta-sans'].nombre })}
          </label>
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', minHeight: 44 }}>
            {tr('maqueta.color')}
            <input type="color" value={f.color ?? '#1a1a1a'} data-maqueta-color onChange={e => ponerF({ color: e.target.value })} />
          </label>
        </div>

        <div style={bloque} data-maqueta-campos>
          <span style={etiqueta}>{tr('maqueta.campos')}</span>
          <p style={{ fontSize: 12, color: 'var(--gris-600)', margin: '0 0 8px' }}>{tr('maqueta.camposAyuda')}</p>
          {f.campos.map((c, i) => (
            <div key={c.clave} data-maqueta-campo={c.clave} style={{ ...fila, padding: '6px 0', borderBottom: '1px solid var(--gris-200)' }}>
              <input value={c.rotulo} aria-label={tr('maqueta.rotuloDe', { n: i + 1 })} data-maqueta-campo-rotulo
                onChange={e => ponerCampo(i, { ...c, rotulo: e.target.value })} style={{ flex: '1 1 160px', minWidth: 0, fontWeight: 600 }} />
              <Lista etiqueta={tr('maqueta.fuenteDe', { rotulo: c.rotulo })} opciones={opcionesFuente} valor={fuenteDe(c)}
                data-maqueta-campo-fuente={fuenteDe(c)} alElegir={v => ponerCampo(i, conFuente(c, v))} />
              {c.tipo === 'opciones' && (
                <input value={(c.opciones ?? []).join(', ')} aria-label={tr('maqueta.opcionesDe', { rotulo: c.rotulo })} data-maqueta-campo-opciones
                  onChange={e => ponerCampo(i, { ...c, opciones: e.target.value.split(',').map(x => x.trimStart()) })}
                  style={{ flex: '1 1 140px', minWidth: 0 }} />
              )}
              <label style={{ fontSize: 12.5, display: 'flex', gap: 4, alignItems: 'center' }}>
                <input type="checkbox" checked={!!c.junto} disabled={i === 0} onChange={e => ponerCampo(i, { ...c, junto: e.target.checked || undefined })} />
                {tr('maqueta.junto')}
              </label>
              <Boton aria-label={tr('maqueta.subir', { n: i + 1 })} disabled={i === 0} onClick={() => mover(i, -1)}>↑</Boton>
              <Boton aria-label={tr('maqueta.bajar', { n: i + 1 })} disabled={i === f.campos.length - 1} onClick={() => mover(i, 1)}>↓</Boton>
              <Boton aria-label={tr('maqueta.quitarCampo', { rotulo: c.rotulo })} data-maqueta-campo-quitar
                onClick={() => ponerF({ campos: f.campos.filter((_, j) => j !== i) })}>×</Boton>
            </div>
          ))}
          <Boton data-maqueta-campo-anadir style={{ marginTop: 8 }}
            onClick={() => ponerF({ campos: [...f.campos, { clave: claveNueva(f.campos.map(c => c.clave), 'campo'), rotulo: '', tipo: 'texto' }] })}>
            {tr('maqueta.campoAnadir')}
          </Boton>
        </div>

        <div style={bloque} data-maqueta-apartados>
          <span style={etiqueta}>{tr('maqueta.apartados')}</span>
          {m.apartados.map((a, i) => (
            <div key={a.clave} data-maqueta-apartado={a.clave} style={{ ...fila, marginBottom: 6 }}>
              <input value={a.titulo} aria-label={tr('maqueta.apartadoDe', { n: i + 1 })}
                onChange={e => setM({ ...m, apartados: m.apartados.map((x, j) => j === i ? { ...x, titulo: e.target.value } : x) })}
                style={{ flex: 1, minWidth: 0 }} />
              {a.clave === APARTADO_GENERAL && <span style={{ fontSize: 12, color: 'var(--gris-600)' }}>{tr('maqueta.apartadoGeneral')}</span>}
              <Boton aria-label={tr('maqueta.quitarApartado', { n: i + 1 })}
                onClick={() => setM({ ...m, apartados: m.apartados.filter((_, j) => j !== i) })}>×</Boton>
            </div>
          ))}
          <Boton data-maqueta-apartado-anadir
            onClick={() => setM({ ...m, apartados: [...m.apartados, { clave: claveNueva(m.apartados.map(a => a.clave)), titulo: '', texto: '' }] })}>
            {tr('maqueta.apartadoAnadir')}
          </Boton>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, ...bloque }}>
          <div>
            <label htmlFor="maq-firmantes" style={etiqueta}>{tr('maqueta.firmantes')}</label>
            <textarea id="maq-firmantes" rows={3} value={f.firmantes.join('\n')} data-maqueta-firmantes
              onChange={e => ponerF({ firmantes: e.target.value.split('\n') })} style={{ width: '100%' }} />
          </div>
          <div>
            <label htmlFor="maq-acuerdos" style={etiqueta}>{tr('maqueta.rotuloAcuerdos')}</label>
            <input id="maq-acuerdos" value={f.rotulos.acuerdos ?? ''} onChange={e => ponerRotulo('acuerdos', e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
            <label htmlFor="maq-asistentes" style={etiqueta}>{tr('maqueta.rotuloAsistentes')}</label>
            <input id="maq-asistentes" value={f.rotulos.asistentes ?? ''} onChange={e => ponerRotulo('asistentes', e.target.value)} style={{ width: '100%' }} />
          </div>
          {esSesion && (
            <div>
              <label htmlFor="maq-valoraciones" style={etiqueta}>{tr('maqueta.rotuloValoraciones')}</label>
              <input id="maq-valoraciones" value={f.rotulos.valoraciones ?? ''} onChange={e => ponerRotulo('valoraciones', e.target.value)} style={{ width: '100%' }} />
            </div>
          )}
          <div>
            <label htmlFor="maq-localidad" style={etiqueta}>{tr('maqueta.localidad')}</label>
            <input id="maq-localidad" value={f.localidad ?? ''} data-maqueta-localidad onChange={e => ponerF({ localidad: e.target.value })} style={{ width: '100%', marginBottom: 8 }} />
            <label htmlFor="maq-pie" style={etiqueta}>{tr('maqueta.pie')}</label>
            <input id="maq-pie" value={f.pie ?? ''} onChange={e => ponerF({ pie: e.target.value })} style={{ width: '100%' }} />
          </div>
        </div>

        {msg && <div role="status" data-maqueta-msg style={{ fontSize: 13, color: 'var(--mal-tinta)', marginBottom: 10 }}>{msg}</div>}
        <div style={fila}>
          <Boton variante="primario" data-maqueta-guardar onClick={guardar}>{tr('maqueta.guardar')}</Boton>
          <Boton onClick={onCerrar}>{tr('maqueta.cancelar')}</Boton>
        </div>
      </div>
    </div>
  )
}
