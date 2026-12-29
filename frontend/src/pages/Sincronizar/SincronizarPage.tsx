/**
 * Sincronización entre dispositivos, sin servidor.
 *
 * Tres caminos, y ninguno deja nada depositado en ningún sitio: el enlace
 * directo por QR, un paquete en un fichero y la copia en una carpeta del
 * docente. Lo que viaja va cifrado con la contraseña de sincronización, que
 * nunca sale del aparato.
 *
 * Hasta la 2.19 había un cuarto, el buzón en el servidor de EDUmind, con
 * cuenta. Se retiró (decisión de Luis, 12/12/2026): la app es local y el
 * servidor solo reparte ficheros.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { claveGuardada } from '@/db/sync'
import AlmacenamientoLocal from '@/components/AlmacenamientoLocal'
import EmparejarDirecto from '@/components/EmparejarDirecto'
import CompartirPaquete from '@/components/CompartirPaquete'
import CopiaCarpeta from '@/components/CopiaCarpeta'

export default function SincronizarPage() {
  const [desbloqueado, setDesbloqueado] = useState(false)
  const refrescar = async () => { setDesbloqueado(!!(await claveGuardada())) }
  useEffect(() => { void refrescar() }, [])

  return (
    <>
      <h1 className="page-title">Sincronizar entre dispositivos</h1>

      <div className="card" style={{ marginBottom: 18, borderLeft: '4px solid var(--azul-700)' }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--azul-700)', marginBottom: 8 }}>
          🔐 Cómo funciona
        </h2>
        <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.65, marginBottom: 10 }}>
          Tus datos viven en este dispositivo. Para tenerlos también en otro hay dos caminos que{' '}
          <strong>no pasan por ningún servidor ni necesitan cuenta</strong>: el enlace directo por
          QR (los dos aparatos en la misma wifi) y un fichero por AirDrop. En los dos, lo que viaja
          va cifrado con tu contraseña de sincronización.
        </p>
        <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.65 }}>
          Esa contraseña <strong>no se envía nunca</strong> y no se puede recuperar: es la misma en
          todos tus dispositivos y la creas una sola vez. Sigue descargando tu{' '}
          <Link to="/informes" style={{ color: 'var(--azul-500)', fontWeight: 600 }}>copia de seguridad</Link> de vez en cuando.
        </p>
      </div>

      <AlmacenamientoLocal />

      {/* Enlace directo: los dos aparatos se hablan entre sí, en la misma wifi. */}
      <EmparejarDirecto onCambio={refrescar} />

      {/* La otra vía sin servidor, y la única que no depende de la wifi: un
          fichero cifrado que sale por AirDrop o por donde el docente quiera.
          Muchas redes de centro aíslan los aparatos entre sí y dejan el
          emparejamiento por QR sin conexión posible. */}
      <CompartirPaquete onCambio={refrescar} desbloqueado={desbloqueado} />

      {/* La copia fuera del aparato que no depende de nadie: una carpeta del
          docente, escrita sola. Misma contraseña, mismos sobres cifrados. */}
      <CopiaCarpeta onCambio={refrescar} desbloqueado={desbloqueado} />

      <div className="card" data-sin-servidor style={{ padding: '14px 20px', color: 'var(--gris-600)', fontSize: 13, lineHeight: 1.6 }}>
        <strong style={{ color: 'var(--gris-700)' }}>MiClase no guarda nada en ningún servidor ni necesita cuenta.</strong>{' '}
        Tus datos solo salen de este aparato por los tres caminos de arriba, y siempre cifrados con tu contraseña.
      </div>
    </>
  )
}
