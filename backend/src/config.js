/**
 * Configuración del backend, validada una sola vez al arrancar.
 *
 * Existe por dos motivos concretos:
 *
 *  1. El secreto de sesión estaba duplicado como literal en `plugins/auth.js`
 *     y en `routes/auth.js`, con un valor por defecto que vive en un
 *     repositorio AGPL público. Ese literal mide 34 caracteres, así que
 *     superaba el propio control de longitud del arranque. Quien lo
 *     conociera podía firmarse un JWT con cualquier `docente_id` y abrir el
 *     buzón de sincronización de cualquier docente.
 *
 *  2. El control solo actuaba con NODE_ENV=production. Arrancar el backend a
 *     mano usaba el valor publicado sin un solo aviso.
 *
 * Ahora no hay valor por defecto y la comprobación es incondicional.
 */
import 'dotenv/config'
import { resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

// Ojo: __dirname es backend/src/, así que esto es backend/, no la raíz del
// proyecto. El valor por defecto anterior resolvía a
// <proyecto>/data/miclase.db, un directorio que no existe, y better-sqlite3
// creaba una base vacía en silencio.
export const BACKEND_ROOT = resolve(__dirname, '..')

export const DB_PATH = process.env.DB_PATH || resolve(BACKEND_ROOT, 'data/miclase.db')

/**
 * El buzón de sincronización es un añadido opcional: MiClase funciona entera
 * en el aparato y tiene tres caminos sin servidor (enlace directo, fichero,
 * copia en carpeta). `MICLASE_BUZON=cerrado` lo cierra en esta instalación
 * sin borrar nada: la app deja de ofrecerlo y `/api/sync` solo admite
 * vaciarlo. Abierto por defecto, para que actualizar el servidor no lo
 * cierre por sorpresa; cerrarlo es una decisión expresa de quien lo aloja.
 */
export const BUZON_ABIERTO = (process.env.MICLASE_BUZON || '').trim().toLowerCase() !== 'cerrado'

/**
 * Carpeta con el modelo del traductor castellano → galego (Proxecto Nós):
 * unos 143 MB de pesos públicos que no caben en el repositorio. La prepara
 * `scripts/preparar_traductor.mjs`. Sin ella, `/api/traductor/disponible`
 * dice que no hay traductor y la app no lo ofrece. El servidor solo reparte
 * los ficheros: la traducción ocurre en el aparato.
 */
export const TRADUCTOR_DIR = process.env.MICLASE_TRADUCTOR_DIR || resolve(BACKEND_ROOT, 'data/traductor')

// Valor que estuvo como fallback en el repositorio hasta 2026-08-24.
// Se rechaza de forma explícita: la longitud por sí sola no basta.
const SECRETO_PUBLICADO = 'cambiar_en_produccion_min32chars!!'

const LONGITUD_MINIMA = 32

function exigirJwtSecret() {
  const secreto = process.env.JWT_SECRET || ''

  if (!secreto) {
    abortar('falta JWT_SECRET. Defínelo en el entorno del servicio (o en backend/.env para desarrollo).')
  }
  if (secreto === SECRETO_PUBLICADO) {
    abortar('JWT_SECRET es el valor de ejemplo que está publicado en el repositorio. Genera uno propio: openssl rand -hex 32')
  }
  if (secreto.length < LONGITUD_MINIMA) {
    abortar(`JWT_SECRET es demasiado corto (${secreto.length} caracteres, mínimo ${LONGITUD_MINIMA}). Genera uno propio: openssl rand -hex 32`)
  }

  return secreto
}

function abortar(motivo) {
  console.error(`ERROR de configuración: ${motivo}`)
  console.error('El backend no arranca sin un secreto de sesión válido.')
  process.exit(1)
}

export const JWT_SECRET = exigirJwtSecret()
