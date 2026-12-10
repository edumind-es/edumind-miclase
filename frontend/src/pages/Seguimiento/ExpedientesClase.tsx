/**
 * El alumnado de la clase, para abrir el expediente de cada uno desde
 * Seguimiento. Solo lista y enlaza: el expediente es la página de siempre
 * (`/expediente/<alumno>`), que no calcula ni guarda nada.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Alumno } from '@/db/localDb'
import { getAlumnosByGrupo } from '@/db/queries'
import { verNeae } from '@/db/datosSensibles'
import Icono from '@/components/comunes/Icono'
import { useT } from '@/i18n'

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function ExpedientesClase({ grupoId }: { grupoId: number }) {
  const tr = useT()
  const [alumnos, setAlumnos] = useState<Alumno[] | null>(null)
  const [busca, setBusca] = useState('')

  useEffect(() => {
    let vivo = true
    getAlumnosByGrupo(grupoId).then(al => { if (vivo) setAlumnos(al) }).catch(() => { if (vivo) setAlumnos([]) })
    return () => { vivo = false }
  }, [grupoId])

  const lista = useMemo(() => {
    const q = sinAcentos(busca.trim())
    return (alumnos ?? []).filter(a => !q || sinAcentos(`${a.nombre} ${a.apellidos}`).includes(q))
  }, [alumnos, busca])

  if (alumnos === null) return null
  return (
    <section className="card" style={{ padding: 16 }} data-seguimiento-expedientes>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px', marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, flex: '1 1 200px' }}>{tr('seguimiento.expedientesTitulo')} · {alumnos.length}</h2>
        {alumnos.length > 8 && (
          <input type="search" value={busca} onChange={e => setBusca(e.target.value)} data-seguimiento-expedientes-buscar
            placeholder={tr('seguimiento.expedientesBuscar')} aria-label={tr('seguimiento.expedientesBuscar')}
            style={{ flex: '0 1 240px', minHeight: 44 }} />
        )}
      </div>
      {alumnos.length === 0 && <p style={{ fontSize: 13, color: 'var(--gris-600)', margin: 0 }}>{tr('seguimiento.expedientesVacio')}</p>}
      {alumnos.length > 0 && lista.length === 0 && <p style={{ fontSize: 13, color: 'var(--gris-600)', margin: 0 }}>{tr('seguimiento.expedientesNadie')}</p>}
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0 18px' }}>
        {lista.map(a => (
          <li key={a.id} style={{ borderBottom: '1px solid var(--gris-200)' }}>
            <Link to={`/expediente/${a.id}?grupo_id=${grupoId}`} data-seguimiento-expediente={a.id}
              style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '4px 2px', textDecoration: 'none', color: 'inherit', fontSize: 14, fontWeight: 600 }}>
              <span style={{ flex: 1 }}>{a.apellidos}, {a.nombre}
                {a.neae && verNeae() ? <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--ambar-500)', fontWeight: 700 }}>NEAE</span> : null}
              </span>
              <Icono nombre="siguiente" lado={16} />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
