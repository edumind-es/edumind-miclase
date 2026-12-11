/**
 * Sincronización multi-dispositivo cifrada de extremo a extremo.
 *
 * Modelo: cada registro viaja como un sobre independiente cifrado con
 * AES-256-GCM. El servidor almacena y reparte esos sobres sin poder
 * abrirlos; solo ve tabla, id, fecha de modificación y dispositivo, que
 * es lo mínimo para servir sincronizaciones incrementales.
 *
 * Convergencia: last-write-wins por registro comparando `updated_at`.
 * Los borrados viajan como registros con `deleted_at`, nunca como
 * ausencias — un borrado silencioso reaparecería en el siguiente sync.
 *
 * Colisión de identificadores: resuelta aguas arriba en `ids.ts`, donde
 * cada dispositivo genera ids en su propio rango.
 */
import { db, TABLAS_SINC, type TablaSinc } from './localDb'
import { idDispositivo, sello } from './ids'
import { LIMITE_ENVIO, LIMITE_SOBRE, LOTE, enMB } from './limites'
import {
  transporteServidor,
  type Cabeceras, type EstadoSync, type RespuestaPush, type Transporte,
} from './transporte'
import { transporteDirecto, type OpcionesDirecto } from './transporteDirecto'
import {
  transporteFicheroEscritura, transporteFicheroLectura, type PaqueteSync,
} from './transporteFichero'
import type { Enlace } from './enlaceDirecto'

export type { EstadoSync } from './transporte'

/**
 * De dónde salen y a dónde van los sobres.
 *
 * Por ahora siempre el buzón de EDUmind, que es lo que había. Cuando existan
 * los otros transportes —una carpeta del docente, o el otro dispositivo
 * directamente— este es el único sitio donde hay que elegir.
 */
function transporte(headers: Cabeceras): Transporte {
  return transporteServidor(headers)
}

const K_CLAVE       = 'sync_clave'
const K_PULL_SEQ    = 'sync_pull_seq'
const K_PUSH_DESDE  = 'sync_push_desde'
const K_ULTIMA      = 'sync_ultima'
const K_CUARENTENA  = 'sync_cuarentena'
const K_SALT        = 'sync_salt'
const K_VERIFICADOR = 'sync_verificador'

/**
 * Cada transporte lleva sus propios cursores: lo que ya se ha subido al buzón
 * no es lo que ya se le ha pasado a la tablet por enlace directo. Compartirlos
 * haría que un envío por un camino diese por enviado lo del otro.
 *
 * El buzón se queda con los nombres de siempre para no obligar a migrar nada.
 */
function cursor(base: string, canal: Transporte): string {
  return canal.id === 'servidor' ? base : `${base}:${canal.id}`
}

const ITERACIONES = 210_000          // OWASP 2023 para PBKDF2-SHA256
const VERIFICADOR = 'EDUmind MiClase · verificador de contraseña v1'

/**
 * Registros que no se pueden enviar y no se van a poder enviar nunca tal como
 * están: una evidencia que no cabe en un sobre, casi siempre.
 *
 * Sin esto, el cursor de envío avanzaba igualmente y el registro no se
 * reintentaba jamás: se perdía para los demás dispositivos y el docente solo
 * veía «conflictos: 1». Y capar el cursor para reintentarlo habría hecho que
 * cada sincronización volviera a cifrar y reenviar todo lo posterior.
 *
 * Se anota con el `updated_at` que tenía al fallar: si el docente lo edita o
 * sustituye la evidencia, el sello cambia y se vuelve a intentar solo.
 */
type Cuarentena = Record<string, { updated_at: string; motivo: string }>

const MOTIVOS: Record<string, string> = {
  demasiado_grande:  'no cabe en un sobre de sincronización',
  campos_incompletos:'el registro llegó incompleto al servidor',
  tabla_desconocida: 'el servidor no reconoce esa tabla',
  fecha_invalida:    'su fecha de modificación no es válida',
  cuota_registros:   'el buzón del servidor ha llegado a su número máximo de registros',
  cuota_espacio:     'el buzón del servidor no tiene espacio libre',
}

export type ResultadoSync = {
  enviados: number
  recibidos: number
  aplicados: number
  descartados: number
  conflictos: number
  /** Registros que ambos dispositivos habían tocado y se han combinado */
  fusionados: number
  detalleFusion: string[]
  errores: string[]
  /** Sobres recibidos que no se pudieron descifrar: la señal de otra contraseña. */
  sinDescifrar?: number
  /** Cosas que pasaron y conviene decir, sin ser un problema (p. ej. buzón reiniciado). */
  avisos?: string[]
}

// ─── Utilidades binarias ─────────────────────────────────────────────────

function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  const CHUNK = 0x8000  // btoa se atraganta con arrays enormes de golpe
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(s)
}

function desb64(str: string): Uint8Array {
  const bin = atob(str)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function blobABase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve((r.result as string).split(',')[1])
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

function base64ABlob(s: string, mime: string): Blob {
  const bytes = desb64(s)
  return new Blob([bytes.buffer as ArrayBuffer], { type: mime })
}

// ─── Clave ───────────────────────────────────────────────────────────────

async function derivar(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: ITERACIONES, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,                       // no extraíble: ni siquiera el propio JS puede exportarla
    ['encrypt', 'decrypt']
  )
}

async function guardarMeta(clave: string, valor: any) {
  await db.meta.put({ clave, valor })
}

async function leerMeta<T>(clave: string, porDefecto: T): Promise<T> {
  const m = await db.meta.get(clave)
  return (m?.valor ?? porDefecto) as T
}

/** La clave derivada se guarda como CryptoKey no extraíble en IndexedDB. */
export async function claveGuardada(): Promise<CryptoKey | null> {
  const m = await db.meta.get(K_CLAVE)
  return (m?.valor as CryptoKey) ?? null
}

export async function olvidarClave(): Promise<void> {
  await db.meta.delete(K_CLAVE)
}

async function cifrar(clave: CryptoKey, texto: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const datos = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    clave,
    new TextEncoder().encode(texto)
  )
  return { iv: b64(iv), payload: b64(datos) }
}

async function descifrar(clave: CryptoKey, iv: string, payload: string): Promise<string> {
  const claro = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: desb64(iv) as unknown as BufferSource },
    clave,
    desb64(payload) as unknown as BufferSource
  )
  return new TextDecoder().decode(claro)
}

// ─── Diálogo con el transporte ───────────────────────────────────────────

export async function consultarEstado(headers: Cabeceras): Promise<EstadoSync> {
  return transporte(headers).estado()
}

/**
 * Primera vez en esta cuenta: genera sal, deriva la clave y publica el
 * verificador para que los demás dispositivos puedan comprobar que han
 * escrito la contraseña correcta.
 */
export async function iniciarSincronizacion(
  password: string, headers: Cabeceras, reiniciar = false
): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const clave = await derivar(password, salt)
  const { iv, payload } = await cifrar(clave, VERIFICADOR)

  const verificador = `${iv}.${payload}`
  await transporte(headers).configurar(b64(salt), verificador, reiniciar)

  await guardarMeta(K_CLAVE, clave)
  await guardarConfig(b64(salt), verificador)
  await guardarMeta(K_PULL_SEQ, 0)
  await guardarMeta(K_PUSH_DESDE, '')
}

/**
 * Estrenar la sincronización sin buzón y sin sesión.
 *
 * Hasta ahora la contraseña solo se podía crear publicándola en el servidor,
 * así que quien quisiera sincronizar dos aparatos entre ellos tenía que pasar
 * por el servidor al menos una vez. Con esto no hace falta nunca: la sal se
 * genera aquí y el otro dispositivo se la pide al emparejarse.
 */
export async function estrenarSincronizacionLocal(password: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const clave = await derivar(password, salt)
  const { iv, payload } = await cifrar(clave, VERIFICADOR)

  await guardarMeta(K_CLAVE, clave)
  await guardarConfig(b64(salt), `${iv}.${payload}`)
}

/**
 * La sal y el verificador se guardan también aquí, no solo en el buzón.
 *
 * Hacían falta para que un dispositivo nuevo pudiera comprobar la contraseña,
 * y hasta ahora solo vivían en el servidor: sin él no había forma de
 * desbloquear. Guardándolos en cada aparato, dos que se emparejan
 * directamente se los pueden pedir entre ellos y el servidor deja de ser
 * imprescindible. No son secretos: la sal es pública por diseño y el
 * verificador es un texto conocido cifrado con la clave.
 */
async function guardarConfig(salt: string | null, verificador: string | null) {
  await guardarMeta(K_SALT, salt)
  await guardarMeta(K_VERIFICADOR, verificador)
}

/** Lo que este dispositivo le puede contar a otro al emparejarse. */
export async function configLocal(): Promise<{ salt: string | null; verificador: string | null }> {
  return {
    salt: await leerMeta<string | null>(K_SALT, null),
    verificador: await leerMeta<string | null>(K_VERIFICADOR, null),
  }
}

/**
 * ¿Este aparato usa otra contraseña que el buzón?
 *
 * Quien estrena la contraseña por un paquete o por el enlace directo se
 * queda con la sal que trae ese paquete; si después conecta una cuenta cuyo
 * buzón ya tenía otra, nadie lo decía: la pantalla enseñaba «desbloqueado»,
 * cada ciclo bajaba los sobres y ninguno se podía descifrar. Luis se encontró
 * un Mac con las notas del iPad (por AirDrop) y sin la clase (del buzón).
 * La sal es pública: compararla basta y no desvela nada.
 */
export async function contrasenaDistintaDelBuzon(estado: EstadoSync): Promise<boolean> {
  if (!estado.iniciado || !estado.salt) return false
  if (!(await claveGuardada())) return false
  const { salt } = await configLocal()
  return !!salt && salt !== estado.salt
}

/**
 * Publicar en el buzón la contraseña que este dispositivo ya tiene.
 *
 * Quien estrenó la sincronización sin buzón (para AirDrop o el enlace directo)
 * y después conecta su cuenta EDUmind se encontraba con «Sin configurar» y un
 * ciclo que fallaba tabla por tabla con «configura primero la contraseña».
 * Pedirle que escribiera otra sería crear una segunda llave: con esto la sal y
 * el verificador que ya tiene suben al buzón y los demás aparatos lo
 * desbloquean con la misma contraseña de siempre. No viaja ningún secreto.
 */
export async function publicarContrasenaEnBuzon(headers: Cabeceras): Promise<void> {
  const { salt, verificador } = await configLocal()
  if (!salt || !verificador || !(await claveGuardada())) {
    throw new Error('Este dispositivo no tiene contraseña de sincronización que publicar')
  }
  const estado = await transporte(headers).estado()
  if (estado.iniciado) throw new Error('El buzón ya tiene una contraseña: desbloquea con ella')
  await transporte(headers).configurar(salt, verificador, false)
}

/** Dispositivo nuevo: descarga la sal, deriva y comprueba el verificador. */
export async function desbloquear(password: string, headers: Cabeceras): Promise<void> {
  await desbloquearCon(password, await consultarEstado(headers))
}

/** El mismo desbloqueo, con la configuración venga de donde venga. */
async function desbloquearCon(password: string, estado: EstadoSync): Promise<void> {
  if (!estado.iniciado || !estado.salt || !estado.verificador) {
    throw new Error('Esta cuenta todavía no tiene sincronización configurada')
  }
  const clave = await derivar(password, desb64(estado.salt))
  const [iv, payload] = estado.verificador.split('.')
  try {
    const claro = await descifrar(clave, iv, payload)
    if (claro !== VERIFICADOR) throw new Error()
  } catch {
    throw new Error('Contraseña de sincronización incorrecta')
  }
  await guardarMeta(K_CLAVE, clave)
  await guardarConfig(estado.salt, estado.verificador)
}

// ─── Base de la fusión a tres bandas ─────────────────────────────────────

/** Los blobs no participan en la fusión: son inmutables y pesan. */
function sinBlob(reg: any): any {
  if (!reg || typeof reg !== 'object') return reg
  const { blob, ...resto } = reg
  return resto
}

function claveBase(tabla: TablaSinc, id: number | string): string {
  return `${tabla}:${id}`
}

/**
 * `fundido` es la versión local que había justo antes de una fusión que la
 * cambió. El otro aparato puede haberla recibido a la vez (paquetes cruzados,
 * QR) y devolverla después como si fuera suya: ver `esEcoDeLoFundido`.
 */
async function guardarBase(tabla: TablaSinc, reg: any, fundido: any = null): Promise<void> {
  await db.sync_base.put({
    clave: claveBase(tabla, reg.id), datos: sinBlob(reg),
    ...(fundido ? { fundido: sinBlob(fundido) } : {}),
  })
}

/** La versión local que la última fusión de ese registro dejó atrás, si la hubo. */
async function leerFundido(tabla: TablaSinc, id: number | string): Promise<any | null> {
  const b: any = await db.sync_base.get(claveBase(tabla, id))
  return b?.fundido ?? null
}

/**
 * Lo recibido es, tal cual, la versión de este aparato que una fusión ya
 * superó: el otro la adoptó en el mismo intercambio y ahora la devuelve.
 * Aplicarla desharía la fusión —y el otro, a la vez, adoptaría la fusión—: los
 * dos aparatos se intercambiaban la nota en cada sincronización, sin fin (test
 * de estrés, dic 2026).
 */
export function esEcoDeLoFundido(fundido: any, remoto: any): boolean {
  return !!fundido && iguales(sinBlob(fundido), sinBlob(remoto))
}

async function leerBase(tabla: TablaSinc, id: number | string): Promise<any | null> {
  const b = await db.sync_base.get(claveBase(tabla, id))
  return b?.datos ?? null
}

/** Campos que nunca se fusionan campo a campo: los gestiona el propio sync. */
const CAMPOS_DE_CONTROL = new Set(['id', 'updated_at', 'blob'])

function iguales(a: any, b: any): boolean {
  if (a === b) return true
  if (a == null && b == null) return true
  // Los campos JSON (trimestres, etiquetas, niveles…) se comparan como texto
  if (typeof a === 'object' || typeof b === 'object') {
    try { return JSON.stringify(a) === JSON.stringify(b) } catch { return false }
  }
  return false
}

export type ResultadoFusion = {
  registro: any
  huboFusion: boolean
  campos: string[]
  /**
   * El resultado queda borrado y el otro dispositivo había editado campos.
   * La política es que el borrado manda —resucitar registros por una edición
   * concurrente sorprende más—, pero callarse que se ha descartado un cambio
   * es lo que hacía que un apellido corregido desapareciera sin explicación.
   */
  borradoConEdicion: boolean
  /** Lo recibido es anterior a la última versión común: no se aplica. */
  obsoleto?: boolean
}

export type OpcionesFusion = {
  /** Una nota editada gana a un borrado. Solo para `calificaciones`. */
  notaGanaAlBorrado?: boolean
}

/** Lo que el docente ha puesto en una casilla. */
const CAMPOS_DE_NOTA = ['valor', 'observacion', 'niveles_rubrica', 'prueba_id']

const notaDistinta = (a: any, b: any): boolean =>
  CAMPOS_DE_NOTA.some(c => !iguales(a[c], b[c]))

/**
 * Fusión a tres bandas: base (lo último que ambos compartían), local y remoto.
 *
 * Para cada campo:
 *   · solo lo cambió el remoto  → se coge el remoto
 *   · solo lo cambió el local   → se conserva el local
 *   · lo cambiaron los dos      → gana el más reciente (last-write-wins)
 *
 * Así, si en el portátil se corrige el apellido de un alumno y en la tablet se
 * le marca NEAE, no se pierde ninguno de los dos cambios.
 *
 * Dos excepciones, las dos porque se perdían notas sin decir nada:
 *   · Lo anterior a la base no se aplica. «Solo lo cambió el remoto» no distingue
 *     una edición de una versión vieja: un Mac atrasado o un paquete antiguo
 *     devolvían el 9 del iPad a su 5, y además con el sello del 9.
 *   · En una casilla, una nota editada gana al borrado. Esos borrados los hace
 *     sobre todo `reconciliarDuplicados`, no el docente: la nota nueva entraba
 *     en una fila retirada y la casilla seguía enseñando la antigua.
 */
export function fusionarTresBandas(
  base: any, local: any, remoto: any, opciones: OpcionesFusion = {}
): ResultadoFusion {
  if ((remoto.updated_at ?? '') < (base.updated_at ?? '')) {
    return { registro: local, huboFusion: false, campos: [], borradoConEdicion: false, obsoleto: true }
  }

  const remotoEsMasNuevo = (remoto.updated_at ?? '') > (local.updated_at ?? '')
  const salida: any = { ...local }
  const campos: string[] = []

  const claves = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remoto)])
  for (const campo of claves) {
    if (CAMPOS_DE_CONTROL.has(campo)) continue

    const cambioLocal = !iguales(local[campo], base[campo])
    const cambioRemoto = !iguales(remoto[campo], base[campo])

    if (cambioRemoto && !cambioLocal) {
      salida[campo] = remoto[campo]
      campos.push(campo)
    } else if (cambioLocal && cambioRemoto && remotoEsMasNuevo) {
      salida[campo] = remoto[campo]
      campos.push(campo)
    }
    // resto de casos: se queda el valor local
  }

  // Un lado retiró la fila y el otro siguió calificando en ella: vuelve la nota.
  let vuelveLaRemota = false
  if (opciones.notaGanaAlBorrado && !!local.deleted_at !== !!remoto.deleted_at) {
    const viva = local.deleted_at ? remoto : local
    if (notaDistinta(viva, base)) {
      salida.deleted_at = null
      for (const c of CAMPOS_DE_NOTA) salida[c] = viva[c]
      vuelveLaRemota = viva === remoto
    }
  }

  // El blob solo puede venir del remoto si aquí no lo teníamos
  if (remoto.blob && !local.blob) salida.blob = remoto.blob

  // ¿El resultado difiere de lo que hay en el servidor? Entonces hay que
  // devolvérselo, y para eso necesita un sello más reciente.
  const difiereDelRemoto = [...claves].some(
    c => !CAMPOS_DE_CONTROL.has(c) && !iguales(salida[c], remoto[c]))

  // También cuando lo local era más reciente y aun así ha cambiado: esa versión
  // local puede estar ya en el otro aparato, y con su mismo sello el resultado
  // no la sustituiría nunca (dos contenidos distintos con la misma fecha).
  const superaLoLocal = !remotoEsMasNuevo && !vuelveLaRemota && [...claves].some(
    c => !CAMPOS_DE_CONTROL.has(c) && !iguales(salida[c], local[c]))

  salida.updated_at = difiereDelRemoto || superaLoLocal
    ? sello()
    // La nota que vuelve conserva su fecha: el sello del borrado la haría pasar
    // por más reciente que otra puesta después en la misma casilla.
    : (remotoEsMasNuevo || vuelveLaRemota ? remoto.updated_at : local.updated_at)

  // El borrado gana, pero si el otro lado había tocado campos de contenido
  // hay que decirlo: esos cambios ya no se van a ver en ninguna parte.
  const quedaBorrado = !!salida.deleted_at
  const camposDeContenido = campos.filter(c => c !== 'deleted_at')
  const editoElOtroLado = [...claves].some(c =>
    c !== 'deleted_at' && !CAMPOS_DE_CONTROL.has(c) &&
    (!iguales(local[c], base[c]) || !iguales(remoto[c], base[c])))

  return {
    registro: salida,
    huboFusion: difiereDelRemoto,
    campos: camposDeContenido.length ? camposDeContenido : campos,
    borradoConEdicion: quedaBorrado && editoElOtroLado,
  }
}

// ─── Serialización de registros ──────────────────────────────────────────

async function aSobre(tabla: TablaSinc, reg: any): Promise<string> {
  if (tabla === 'evidencias' && reg.blob instanceof Blob) {
    const { blob, ...resto } = reg
    // Una evidencia borrada viaja como aviso: su contenido ya no le sirve a nadie.
    if (reg.deleted_at) return JSON.stringify(resto)
    return JSON.stringify({ ...resto, blob_b64: await blobABase64(blob) })
  }
  return JSON.stringify(reg)
}

function deSobre(tabla: TablaSinc, json: string): any {
  const reg = JSON.parse(json)
  if (tabla === 'evidencias' && reg.blob_b64) {
    const { blob_b64, ...resto } = reg
    return { ...resto, blob: base64ABlob(blob_b64, reg.mime || 'image/jpeg') }
  }
  return reg
}

/**
 * Una evidencia borrada no guarda su contenido. La fila se queda (el borrado
 * es lógico y tiene que viajar) con un blob vacío: el resto del código espera
 * que exista, y sin vaciarlo los vídeos borrados seguían ocupando el aparato.
 */
function sinContenidoSiBorrada(tabla: TablaSinc, reg: any): any {
  if (tabla !== 'evidencias' || !reg.deleted_at) return reg
  return { ...reg, blob: new Blob([], { type: reg.mime || 'application/octet-stream' }) }
}

// ─── Empuje ──────────────────────────────────────────────────────────────

/**
 * Qué se manda en un envío. Por defecto, lo de siempre: todo lo posterior al
 * cursor del camino. `kDesde: null` lo manda entero, sin mirar ni mover cursor.
 */
type PlanEnvio = {
  tablas: readonly TablaSinc[]
  kDesde: string | null
  /** Filtro por registro: `false` es que no hace falta mandarlo. */
  falta?: (reg: any) => boolean
}

/** Todo menos las evidencias: pesa poco y se puede mandar entero cada vez. */
const TABLAS_DATOS = TABLAS_SINC.filter((t) => t !== 'evidencias')

async function empujar(
  clave: CryptoKey, canal: Transporte, res: ResultadoSync,
  plan: PlanEnvio = { tablas: TABLAS_SINC, kDesde: cursor(K_PUSH_DESDE, canal) },
) {
  const { kDesde } = plan
  const kAislados = cursor(K_CUARENTENA, canal)
  const desde: string = kDesde ? await leerMeta(kDesde, '') : ''
  const cuarentena: Cuarentena = await leerMeta(kAislados, {})
  const device_id = idDispositivo()

  let maxSello = desde
  // Sellos de los registros que no llegaron a salir. El cursor no puede pasar
  // del más antiguo de ellos: si lo hiciera, no volverían a leerse nunca.
  const sinEnviar: string[] = []
  const noEnviado = (u: string) => { sinEnviar.push(u) }

  const aislar = (tabla: TablaSinc, reg: any, motivo: string) => {
    cuarentena[`${tabla}:${reg.id}`] = { updated_at: reg.updated_at, motivo }
    res.errores.push(`${tabla}#${reg.id}: ${MOTIVOS[motivo] ?? motivo}`)
  }

  for (const tabla of plan.tablas) {
    const t = db.table(tabla)
    // `updated_at` está indexado: solo se leen los registros tocados
    const pendientes = desde
      ? await t.where('updated_at').aboveOrEqual(desde).toArray()
      : await t.toArray()

    let registros: any[] = []
    let originales: any[] = []
    let bytes = 0

    const enviar = async () => {
      if (!registros.length) return
      const tanda = originales
      let r: RespuestaPush
      try {
        r = await canal.empujar(device_id, registros)
      } catch (e: any) {
        // La tanda no llegó. Se vacía para no arrastrarla —antes seguía
        // acumulando encima de un lote ya fallido, que volvía a fallar— y se
        // frena el cursor para que estos registros se reintenten.
        for (const reg of tanda) noEnviado(reg.updated_at)
        res.errores.push(`${tabla}: no se pudo enviar una tanda de ${tanda.length} registros (${e.message})`)
        registros = []; originales = []; bytes = 0
        return
      }

      res.enviados += r.escritos
      res.conflictos += r.descartados

      // Terreno común es solo lo que el transporte confirma haber guardado.
      // Sellar la base de un registro que se descartó la deja mintiendo, y la
      // siguiente fusión concluye «esto solo lo cambió el remoto» sobre campos
      // que el remoto nunca recibió.
      const aceptados = new Set(r.aceptados.map(a => String(a.registro_id)))
      const motivos = new Map(r.rechazados.map(x => [String(x.registro_id), x.motivo]))

      for (const reg of tanda) {
        const id = String(reg.id)
        if (aceptados.has(id)) {
          await guardarBase(tabla, reg)
          continue
        }
        const motivo = motivos.get(id)
        // `version_anterior` no es un fallo: el servidor ya tiene algo más
        // nuevo y el pull lo traerá. Lo demás no se arregla reintentando.
        if (motivo && motivo !== 'version_anterior') aislar(tabla, reg, motivo)
      }

      registros = []; originales = []; bytes = 0
    }

    for (const reg of pendientes) {
      if (reg.id == null || !reg.updated_at) continue
      if (plan.falta && !plan.falta(reg)) continue

      const aislado = cuarentena[`${tabla}:${reg.id}`]
      if (aislado && aislado.updated_at === reg.updated_at) {
        res.errores.push(`${tabla}#${reg.id}: ${MOTIVOS[aislado.motivo] ?? aislado.motivo} (sin cambios desde el último intento)`)
        continue
      }

      try {
        const sobre = await aSobre(tabla, reg)
        const { iv, payload } = await cifrar(clave, sobre)

        // Se corta con el tope del servidor, no con el de la tanda: enviar
        // algo que el servidor va a rechazar solo sirve para perderlo.
        // Un fichero (paquete o copia en carpeta) no tiene ese tope: aplicarlo
        // dejaba fuera de la copia, en silencio, todo vídeo de más de 4,5 MB.
        const sinTope = canal.id === 'carpeta' || canal.id === 'copia'
        if (!sinTope && payload.length > LIMITE_SOBRE) {
          aislar(tabla, reg, 'demasiado_grande')
          res.errores.push(`${tabla}#${reg.id}: ocupa ${enMB(payload.length)} MB cifrado y el máximo es ${enMB(LIMITE_SOBRE)} MB`)
          continue
        }
        if (bytes + payload.length > LIMITE_ENVIO || registros.length >= LOTE) await enviar()

        registros.push({ tabla, registro_id: String(reg.id), updated_at: reg.updated_at, iv, payload })
        originales.push(reg)
        bytes += payload.length
        if (reg.updated_at > maxSello) maxSello = reg.updated_at
      } catch (e: any) {
        // No se pudo ni cifrar: puede ser transitorio, así que se reintenta.
        noEnviado(reg.updated_at)
        res.errores.push(`${tabla}#${reg.id}: ${e.message}`)
      }
    }
    await enviar()
  }

  if (kDesde && maxSello) {
    const frenado = sinEnviar.length ? sinEnviar.reduce((a, b) => (a < b ? a : b)) : null
    const hasta = frenado && frenado < maxSello ? frenado : maxSello
    await guardarMeta(kDesde, hasta)
  }
  await guardarMeta(kAislados, cuarentena)
}

// ─── Descarga y fusión ───────────────────────────────────────────────────

async function traer(clave: CryptoKey, canal: Transporte, res: ResultadoSync) {
  const device_id = idDispositivo()
  const kSeq = cursor(K_PULL_SEQ, canal)
  let desde: number = await leerMeta(kSeq, 0)
  let hayMas = true
  /** La fecha más antigua de lo que ha entrado aquí: ver `incluirEnLaCopia`. */
  let masAntiguo: string | null = null

  // Un buzón que va por detrás del cursor es un buzón nuevo: «Cambiar y
  // borrar buzón» en otro aparato lo vuelve a numerar desde cero, y este
  // seguía pidiendo lo posterior a un número que ya no existe —«0 recibidos»
  // con miles de sobres a la vista—. Desbloquear con la contraseña nueva no
  // lo arreglaba. Se vuelve al principio y se baja todo: fusionar lo que ya
  // se tenía no cambia nada.
  if (canal.esBuzon && desde > 0) {
    const estado = await canal.estado()
    if (desde > estado.seq) {
      ;(res.avisos ??= []).push(`El buzón se reinició en otro aparato: se bajan de nuevo sus ${estado.seq} sobres`)
      desde = 0
      await guardarMeta(kSeq, 0)
    }
  }

  while (hayMas) {
    const r = await canal.traer(desde, LOTE, device_id)

    res.recibidos += r.registros.length

    for (const fila of r.registros) {
      try {
        const json = await descifrar(clave, fila.iv, fila.payload)
        // La tabla viaja en claro, fuera del cifrado: un sobre manipulado no
        // puede meter una fila en una tabla que no es de sincronización.
        if (!(TABLAS_SINC as readonly string[]).includes(fila.tabla)) throw new Error('tabla desconocida')
        const remoto = deSobre(fila.tabla as TablaSinc, json)
        const aplicado = await fusionar(fila.tabla as TablaSinc, remoto, res)
        aplicado ? res.aplicados++ : res.descartados++
        if (aplicado && remoto.updated_at && (!masAntiguo || remoto.updated_at < masAntiguo)) {
          masAntiguo = remoto.updated_at
        }
      } catch (e: any) {
        // WebCrypto falla al descifrar con un `OperationError` cuyo texto es
        // distinto en cada navegador y no dice nada. Se cuenta aparte: que
        // TODO falle así es la firma de dos contraseñas distintas.
        if (e?.name === 'OperationError') {
          res.sinDescifrar = (res.sinDescifrar ?? 0) + 1
          res.errores.push(`${fila.tabla}#${fila.registro_id}: no se pudo descifrar`)
        } else {
          res.errores.push(`${fila.tabla}#${fila.registro_id}: ${e.message || 'no se pudo aplicar'}`)
        }
      }
    }

    desde = r.seq
    hayMas = r.hay_mas
    await guardarMeta(kSeq, desde)
  }
  if (masAntiguo) await incluirEnLaCopia(masAntiguo)
}

/**
 * Lo recibido conserva la fecha de quien lo escribió, que suele ser anterior a
 * la última copia en carpeta de este aparato: quedaba detrás del cursor y nunca
 * entraba en ella. Las notas del iPad llegaban al Mac, pero no a su copia.
 */
async function incluirEnLaCopia(masAntiguo: string): Promise<void> {
  const kCopia = `${K_PUSH_DESDE}:copia`
  const desde: string = await leerMeta(kCopia, '')
  if (desde && masAntiguo < desde) await guardarMeta(kCopia, masAntiguo)
}

/**
 * Integra un registro remoto en la base local.
 *
 * Con base común disponible, se fusiona campo a campo (ver
 * `fusionarTresBandas`). Sin ella —primer encuentro con ese registro— no hay
 * forma de saber qué cambió cada uno, así que se cae al last-write-wins.
 *
 * `updated_at` se compara como cadena ISO: su orden lexicográfico coincide con
 * el cronológico, así que no hace falta parsear fechas.
 */
async function fusionar(
  tabla: TablaSinc, remoto: any, res: ResultadoSync
): Promise<boolean> {
  const t = db.table(tabla)
  const local: any = await t.get(remoto.id)

  // No lo teníamos: se acepta tal cual
  if (!local) {
    await t.put(sinContenidoSiBorrada(tabla, remoto))
    await guardarBase(tabla, remoto)
    return true
  }

  const base = await leerBase(tabla, remoto.id)
  const esNota = tabla === 'calificaciones'

  if (!base) {
    // Sin terreno común, en una casilla: si un lado retiró la fila y el otro
    // tiene otra nota, se queda la nota (ver `fusionarTresBandas`).
    if (esNota && !!local.deleted_at !== !!remoto.deleted_at && notaDistinta(local, remoto)) {
      if (remoto.deleted_at) return false
      await t.put(remoto)
      await guardarBase(tabla, remoto)
      return true
    }
    // Si no, solo cabe quedarse con el más reciente
    if ((local.updated_at ?? '') >= (remoto.updated_at ?? '')) return false
    // Un borrado no trae blob: el `put` tiene que dejar el vacío, no quedarse sin él.
    await t.put(sinContenidoSiBorrada(tabla, remoto))
    await guardarBase(tabla, remoto)
    return true
  }

  // La versión que una fusión de aquí ya superó, devuelta por el otro aparato.
  const fundido = await leerFundido(tabla, remoto.id)
  if (esEcoDeLoFundido(fundido, remoto)) return false

  const { registro, huboFusion, campos, borradoConEdicion, obsoleto } =
    fusionarTresBandas(base, local, remoto, { notaGanaAlBorrado: esNota })

  // Sin tocar la base: bajarla a una versión vieja reabriría la misma puerta.
  if (obsoleto) return false

  if (borradoConEdicion) {
    res.detalleFusion.push(
      `${tabla}#${remoto.id}: se borró en un dispositivo mientras se editaba en otro. ` +
      'Prevalece el borrado; los cambios de contenido no se aplican.')
  }

  // Nada que cambiar aquí
  if (iguales(sinBlob(registro), sinBlob(local))) {
    await guardarBase(tabla, remoto, fundido)
    return false
  }

  await t.put(sinContenidoSiBorrada(tabla, registro))
  // La base pasa a ser lo que el servidor tiene; si hemos fusionado, nuestro
  // resultado se le devolverá en el siguiente envío. Lo local que queda atrás
  // se recuerda: si era más reciente que lo recibido, el otro lo habrá adoptado.
  const dejaAtras = (local.updated_at ?? '') > (remoto.updated_at ?? '') ? local : fundido
  await guardarBase(tabla, huboFusion ? remoto : registro, dejaAtras)

  if (huboFusion) {
    res.fusionados++
    res.detalleFusion.push(
      `${tabla}#${remoto.id}: se combinaron cambios de los dos dispositivos` +
      (campos.length ? ` (${campos.join(', ')})` : ''))
  }
  return true
}

// ─── Ganchos ─────────────────────────────────────────────────────────────

type TrasAplicar = (res: ResultadoSync) => Promise<void>
const ganchosTrasAplicar: TrasAplicar[] = []

/**
 * Qué debe pasar cuando han entrado cambios de otro aparato (por ejemplo,
 * volver a derivar las notas del diario). Se registra desde fuera porque
 * `queries.ts` importa este módulo y no al revés: importarlo desde aquí
 * sería un ciclo.
 */
export function alAplicarCambios(fn: TrasAplicar): void {
  ganchosTrasAplicar.push(fn)
}

/** Nada de sincronizar se queda callado: un gancho que falla lo dice en `res.errores`. */
async function avisarTrasAplicar(res: ResultadoSync): Promise<void> {
  if (res.aplicados <= 0) return
  for (const fn of ganchosTrasAplicar) {
    try { await fn(res) } catch (e) {
      res.errores.push(`Tras aplicar los cambios: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}

// ─── Ciclo completo ──────────────────────────────────────────────────────

async function ejecutar(
  canal: Transporte,
  enviar: (clave: CryptoKey, res: ResultadoSync) => Promise<void> = (clave, res) => empujar(clave, canal, res),
): Promise<ResultadoSync> {
  const clave = await claveGuardada()
  if (!clave) throw new Error('Este dispositivo no tiene desbloqueada la sincronización')

  const res: ResultadoSync = {
    enviados: 0, recibidos: 0, aplicados: 0, descartados: 0, conflictos: 0,
    fusionados: 0, detalleFusion: [], errores: [],
  }

  // Primero enviar y después recibir: así lo local nunca se pierde por una
  // fusión que llegue antes de haber publicado los propios cambios.
  await enviar(clave, res)
  await traer(clave, canal, res)
  await avisarTrasAplicar(res)

  await guardarMeta(K_ULTIMA, new Date().toISOString())
  return res
}

/** Sincronización contra el buzón del servidor. */
export async function sincronizar(headers: Cabeceras): Promise<ResultadoSync> {
  return ejecutar(transporte(headers))
}

/**
 * Un transporte por enlace, y no uno por llamada.
 *
 * El enlace admite un solo receptor de mensajes, y sobre todo: el otro aparato
 * puede preguntar en cuanto se abre el canal, mucho antes de que aquí se pulse
 * nada. Si el transporte se creara al sincronizar, esas preguntas caerían en
 * el vacío y quien esperase se quedaría colgado hasta agotar el tiempo.
 */
const sesiones = new WeakMap<Enlace, Transporte>()

/**
 * Ponerse a la escucha del otro dispositivo. Hay que llamarla en los dos lados
 * en cuanto el canal se abre, antes de pedirle nada.
 */
export function atenderEnlace(enlace: Enlace, opciones?: OpcionesDirecto): Transporte {
  let canal = sesiones.get(enlace)
  if (!canal) {
    canal = transporteDirecto(enlace, configLocal, { inventario: inventarioDeEvidencias, ...opciones })
    sesiones.set(enlace, canal)
  }
  return canal
}

/**
 * Sincronización directa con el otro dispositivo, sin servidor.
 *
 * Los dos aparatos corren esto a la vez: cada uno manda lo suyo y recoge lo
 * del otro por el mismo canal. Nada queda depositado en ninguna parte.
 */
export async function sincronizarPorEnlace(enlace: Enlace): Promise<ResultadoSync> {
  const canal = atenderEnlace(enlace)
  return ejecutar(canal, async (clave, res) => {
    await empujar(clave, canal, res, { tablas: TABLAS_DATOS, kDesde: null })
    const suyas = await evidenciasDelOtro(canal)
    await empujar(clave, canal, res, {
      tablas: ['evidencias'], kDesde: null,
      falta: (reg) => (suyas.get(String(reg.id)) ?? '') < reg.updated_at,
    })
  })
}

/**
 * Por QR y por paquete los datos van siempre enteros y quien recibe descarta lo
 * que ya tiene. El cursor es de cada camino, no de cada aparato: lo que recibió
 * el Mac mini se daba por enviado y ya no le llegaba al MacBook. Y lo recibido
 * de un tercero conserva su fecha, así que se quedaba detrás del cursor.
 *
 * Las evidencias son otra cosa: pueden ser cientos de megas. Por QR se pregunta
 * al otro cuáles le faltan; un paquete no puede preguntar y lleva solo las
 * posteriores al anterior, salvo que el docente pida todas.
 */
async function inventarioDeEvidencias(): Promise<Array<[string, string]>> {
  return (await db.evidencias.toArray())
    .filter((e) => e.id != null && e.updated_at)
    .map((e) => [String(e.id), e.updated_at!])
}

/** Un aparato sin actualizar no contesta: entonces se le manda todo, como antes. */
async function evidenciasDelOtro(canal: Transporte): Promise<Map<string, string>> {
  try {
    return new Map(await canal.inventarioDelOtro?.() ?? [])
  } catch {
    return new Map()
  }
}

/**
 * Cierre ordenado del enlace directo: avisa al otro y espera su visto bueno
 * antes de colgar, para no cortarle mientras aún está escribiendo.
 */
export async function cerrarEnlace(enlace: Enlace): Promise<void> {
  try { await sesiones.get(enlace)?.despedirse?.() } catch { /* da igual: vamos a colgar */ }
  sesiones.delete(enlace)
  enlace.cerrar()
}

/**
 * Desbloqueo de un dispositivo nuevo sin pasar por el servidor: la sal y el
 * verificador se los pide al aparato con el que se acaba de emparejar.
 */
export async function desbloquearPorEnlace(password: string, enlace: Enlace): Promise<void> {
  await desbloquearCon(password, await atenderEnlace(enlace).estado())
}

/**
 * ¿Tienen los dos aparatos la misma contraseña de sincronización?
 *
 * Se compara la sal, que no es secreta y es única de cada contraseña creada.
 * Sin esta comprobación, dos dispositivos que hubieran creado la contraseña
 * cada uno por su lado —aunque fuese con las mismas letras— sincronizaban
 * «con éxito» sin poder abrir nada del otro, y nadie lo decía.
 */
export type Concordancia =
  | 'igual'      // misma contraseña: se puede sincronizar
  | 'distinta'   // los dos tienen, y no es la misma
  | 'solo-aqui'  // solo este dispositivo tiene contraseña
  | 'solo-alli'  // solo la tiene el otro
  | 'ninguno'    // hay que crearla

export async function compararContrasenaConElOtro(enlace: Enlace): Promise<Concordancia> {
  const canal = atenderEnlace(enlace)
  const remota = await canal.configDelOtro!()
  const propia = await configLocal()
  const aqui = !!(propia.salt && propia.verificador && await claveGuardada())
  const alli = !!(remota.salt && remota.verificador)
  if (aqui && alli) return propia.salt === remota.salt ? 'igual' : 'distinta'
  if (aqui) return 'solo-aqui'
  return alli ? 'solo-alli' : 'ninguno'
}

/**
 * Deja los caminos sin servidor (enlace directo y fichero) como recién
 * estrenados: todo se volverá a enviar y la fusión parte de cero.
 *
 * Hace falta cuando lo enviado no llegó a aplicarse en el otro lado —dos
 * contraseñas distintas, un paquete que se perdió—: los cursores ya habían
 * avanzado y los intentos siguientes decían «no hay nada nuevo que pasar».
 * Reenviar de más no hace daño: lo que el otro ya tenga se descarta al fusionar.
 */
export async function reenviarTodoSinServidor(): Promise<void> {
  for (const id of ['directo', 'carpeta', 'copia']) {
    await guardarMeta(`${K_PUSH_DESDE}:${id}`, '')
    await guardarMeta(`${K_PULL_SEQ}:${id}`, 0)
    await guardarMeta(`${K_CUARENTENA}:${id}`, {})
  }
  await db.sync_base.clear()
}

/**
 * Este dispositivo adopta la contraseña del otro (hay que escribirla: se
 * comprueba contra su verificador) y se prepara para reenviarlo todo, porque
 * lo que mandó con la contraseña vieja el otro no pudo abrirlo.
 */
export async function unificarContrasenaPorEnlace(password: string, enlace: Enlace): Promise<void> {
  const remota = await atenderEnlace(enlace).configDelOtro!()
  await desbloquearCon(password, {
    iniciado: !!(remota.salt && remota.verificador), salt: remota.salt, verificador: remota.verificador,
    seq: 0, registros: 0, actualizado: null,
  })
  await reenviarTodoSinServidor()
}

/** ¿Está el paquete cifrado con una contraseña que no es la de este dispositivo? */
export async function paqueteConOtraContrasena(paquete: PaqueteSync): Promise<boolean> {
  const propia = await configLocal()
  return !!(propia.salt && paquete.salt && propia.salt !== paquete.salt && await claveGuardada())
}

/** Como `unificarContrasenaPorEnlace`, con la sal que trae el paquete. */
export async function unificarContrasenaPorPaquete(password: string, paquete: PaqueteSync): Promise<void> {
  await desbloquearPorPaquete(password, paquete)
  await reenviarTodoSinServidor()
}

// ─── Paquete para otro dispositivo (AirDrop, Quick Share, cable…) ────────

/**
 * Empaqueta los datos en un objeto que se puede guardar como fichero y mandar
 * por donde sea. Para otro aparato van todos los datos y las evidencias nuevas
 * (ver `inventarioDeEvidencias`); para la copia en carpeta, solo lo pendiente.
 *
 * Solo empuja: al escribir un paquete no se recibe nada, y correr también la
 * recogida movería el cursor de lectura sin que hubiera llegado nada.
 *
 * Los sobres van cifrados uno a uno con la contraseña de sincronización, igual
 * que los que se suben al buzón. El fichero enseña lo mismo que ve el
 * servidor: tabla, id y fecha. Nada más.
 */
export async function empaquetarParaOtroDispositivo(opciones: { canal?: 'carpeta' | 'copia'; todasLasEvidencias?: boolean } = {}): Promise<{
  paquete: PaqueteSync
  resultado: ResultadoSync
  /**
   * Deja el cursor de envío donde estaba. Hay que llamarla si el paquete no
   * llega a salir (se cierra la hoja de compartir, falla la descarga): si no,
   * lo empaquetado se da por enviado y el siguiente intento dice que no hay
   * nada nuevo.
   */
  deshacer: () => Promise<void>
}> {
  const clave = await claveGuardada()
  if (!clave) throw new Error('Este dispositivo no tiene desbloqueada la sincronización')

  const canal = transporteFicheroEscritura(opciones.canal ?? 'carpeta')
  const kDesde = cursor(K_PUSH_DESDE, canal)
  const antes: string = await leerMeta(kDesde, '')
  const resultado: ResultadoSync = {
    enviados: 0, recibidos: 0, aplicados: 0, descartados: 0, conflictos: 0,
    fusionados: 0, detalleFusion: [], errores: [],
  }
  if (canal.id === 'carpeta') {
    // El cursor de este camino pasa a contar solo las evidencias.
    if (opciones.todasLasEvidencias) await guardarMeta(kDesde, '')
    await empujar(clave, canal, resultado, { tablas: TABLAS_DATOS, kDesde: null })
    await empujar(clave, canal, resultado, { tablas: ['evidencias'], kDesde })
  } else {
    await empujar(clave, canal, resultado)
  }

  const { salt, verificador } = await configLocal()
  return {
    paquete: {
      formato: 'miclase-sync',
      version: 1,
      device_id: idDispositivo(),
      creado: new Date().toISOString(),
      salt,
      verificador,
      sobres: canal.sobres(),
    },
    resultado,
    deshacer: () => guardarMeta(kDesde, antes),
  }
}

/** Lee un paquete y comprueba que es lo que dice ser. */
export function leerPaquete(json: string): PaqueteSync {
  let p: any
  try { p = JSON.parse(json) } catch { throw new Error('Ese fichero no es un paquete de MiClase') }
  if (p?.formato !== 'miclase-sync') throw new Error('Ese fichero no es un paquete de MiClase')
  if (p.version !== 1) throw new Error('Ese paquete es de una versión más nueva de la app')
  if (!Array.isArray(p.sobres)) throw new Error('El paquete está incompleto o dañado')
  return p as PaqueteSync
}

/** Sal y verificador que trae el paquete, para desbloquear un aparato nuevo. */
export async function desbloquearPorPaquete(password: string, paquete: PaqueteSync): Promise<void> {
  await desbloquearCon(password, await transporteFicheroLectura(paquete).estado())
}

/**
 * Aplica un paquete recibido: descifra sus sobres y los fusiona igual que si
 * hubieran llegado por el buzón o por el enlace directo — misma fusión a tres
 * bandas, mismos borrados lógicos.
 *
 * Solo recoge: un paquete ya escrito no admite nada de vuelta. Para responder,
 * el otro dispositivo genera el suyo.
 */
export async function aplicarPaquete(paquete: PaqueteSync, opciones: { restaurar?: boolean } = {}): Promise<ResultadoSync> {
  const clave = await claveGuardada()
  if (!clave) throw new Error('Este dispositivo no tiene desbloqueada la sincronización')

  // Restaurar una copia es el único caso en que un aparato aplica sus propios
  // paquetes: el almacén se vació y lo que hay en la carpeta es lo suyo.
  if (!opciones.restaurar && paquete.device_id === idDispositivo()) {
    throw new Error('Ese paquete lo generó este mismo dispositivo')
  }

  const canal = transporteFicheroLectura(paquete)
  const res: ResultadoSync = {
    enviados: 0, recibidos: 0, aplicados: 0, descartados: 0, conflictos: 0,
    fusionados: 0, detalleFusion: [], errores: [],
  }
  // Cada paquete es independiente: su cursor de lectura empieza de cero, o el
  // segundo fichero que llegara se daría por leído sin abrirlo.
  await guardarMeta(cursor(K_PULL_SEQ, canal), 0)
  await traer(clave, canal, res)
  await avisarTrasAplicar(res)
  await guardarMeta(K_ULTIMA, new Date().toISOString())
  return res
}

/**
 * Tras restaurar una copia, lo restaurado ya está en la carpeta: el cursor de
 * copia arranca en «ahora» para no volver a escribirlo todo. Lo que se cambie
 * después lleva un sello posterior y sí saldrá.
 */
export async function sellarCursorDeCopia(): Promise<void> {
  await guardarMeta(cursor(K_PUSH_DESDE, transporteFicheroEscritura('copia')), new Date().toISOString())
}

/** Metadatos sueltos (última copia, destino…), para `copia.ts`. */
export const metaSync = { leer: leerMeta, guardar: guardarMeta }

export async function ultimaSincronizacion(): Promise<string | null> {
  return leerMeta<string | null>(K_ULTIMA, null)
}

/** Cuántos registros locales están pendientes de enviar. */
export async function pendientesDeEnvio(): Promise<number> {
  const desde: string = await leerMeta(K_PUSH_DESDE, '')
  if (!desde) {
    let n = 0
    for (const tabla of TABLAS_SINC) n += await db.table(tabla).count()
    return n
  }
  let n = 0
  for (const tabla of TABLAS_SINC) {
    // `aboveOrEqual`, igual que en empujar(): con `above` el contador decía
    // cero mientras aún quedaban registros justo en el límite por enviar.
    n += await db.table(tabla).where('updated_at').aboveOrEqual(desde).count()
  }
  return n
}

/** Olvida los cursores para forzar un envío completo desde cero. */
export async function reenviarTodo(): Promise<void> {
  await guardarMeta(K_PUSH_DESDE, '')
  // También los registros aislados: si el docente pide reenviar todo, quiere
  // que se reintenten hasta los que fallaron.
  await guardarMeta(K_CUARENTENA, {})
}

/**
 * Olvida el cursor de descarga del buzón para volver a bajarlo entero.
 *
 * Es el espejo de `reenviarTodo`: hace falta cuando lo que el buzón ya
 * entregó a este aparato se perdió aquí —una clase que estaba el día 23 y
 * hoy no se ve— y el buzón, con razón, dice «0 recibidos» porque el cursor
 * está al final. No toca la base de fusión: lo que ya se tenga igual se
 * descarta al fusionar, y lo que falte entra como la primera vez.
 */
export async function volverABajarTodo(): Promise<void> {
  await guardarMeta(K_PULL_SEQ, 0)
}

/**
 * Registros que no se están sincronizando y por qué.
 * La pantalla de sincronización los enseña para que el docente sepa que esa
 * evidencia se queda en este dispositivo.
 */
export async function registrosAislados(): Promise<Array<{ clave: string; motivo: string }>> {
  const c: Cuarentena = await leerMeta(K_CUARENTENA, {})
  return Object.entries(c).map(([clave, v]) => ({
    clave,
    motivo: MOTIVOS[v.motivo] ?? v.motivo,
  }))
}

/**
 * Olvida el terreno común. El siguiente ciclo volverá al last-write-wins en
 * los registros afectados, así que solo tiene sentido si la base se ha
 * corrompido o tras cambiar la contraseña y vaciar el buzón.
 */
export async function olvidarBaseDeFusion(): Promise<void> {
  await db.sync_base.clear()
}

/**
 * Deja la sincronización como recién estrenada, conservando la contraseña.
 *
 * Es lo que hay que hacer tras restaurar una copia de seguridad: los ids
 * siguen existiendo pero su contenido es otro, así que la base de fusión
 * apunta a versiones que ya no tienen nada que ver y el merge a tres bandas
 * calcula diferencias falsas. Además el cursor de envío se quedaba en el
 * sello anterior, con lo que lo restaurado —más antiguo— no se subía nunca.
 *
 * No borra `sync_clave`: la contraseña de sincronización sigue siendo la
 * misma y no tiene sentido pedirla otra vez.
 */
export async function reiniciarEstadoDeSincronizacion(): Promise<void> {
  await db.sync_base.clear()
  await guardarMeta(K_PUSH_DESDE, '')
  await guardarMeta(K_PULL_SEQ, 0)
  await guardarMeta(K_CUARENTENA, {})
  await guardarMeta(K_ULTIMA, null)
}
