/**
 * Puente con EDUmind Hilo (el sociograma): leer su copia y sacar de ella lo
 * que sirve para agrupar. Puro, salvo `descifrarCopiaHilo` (Web Crypto). Se
 * prueba en `hilo.test.ts`; la pantalla es `components/ImportarHilo.tsx`.
 *
 * Hilo y MiClase son dos apps con dos bases: no se hablan. Lo único que pasa
 * de una a otra es el fichero que el docente exporta en Hilo (Ajustes →
 * copia) y abre aquí. De ese fichero MiClase mira grupos, alumnos, tomas y
 * respuestas, EN MEMORIA, y no guarda nada de él: solo lo que el docente
 * marque después —pares «junto a» / «no con» y equipos ya formados—. Las
 * elecciones de cada alumno, su posición en el sociograma y las notas de
 * Hilo se quedan en Hilo.
 *
 * El alumnado se casa por el código de MiClase, que Hilo conserva al
 * importar la clase, y si no por el nombre completo; quien no casa se dice y
 * no entra en nada.
 */

// ─── El fichero ─────────────────────────────────────────────────────────────

interface FilaHilo { id: string; deleted_at?: string | null }
export interface AlumnoHilo extends FilaHilo { grupo_id: string; nombre: string; codigo?: string }
export interface TomaHilo extends FilaHilo {
  grupo_id: string
  titulo: string
  situaciones: string[]
  preguntas?: { id: string; tipo?: string }[]
  inicio?: string
}
export interface RespuestaHilo extends FilaHilo {
  toma_id: string
  situacion: string
  de_alumno: string
  a_alumno: string
  signo: 1 | -1
}
export interface CopiaHilo {
  formato: 'edumind-hilo'
  version: number
  grupos: (FilaHilo & { nombre: string })[]
  alumnos: AlumnoHilo[]
  tomas: TomaHilo[]
  respuestas: RespuestaHilo[]
}
export interface CopiaHiloCifrada { formato: 'edumind-hilo-cifrado'; version: 1; salt: string; iv: string; datos: string }

export function esCopiaHiloCifrada(x: unknown): x is CopiaHiloCifrada {
  return typeof x === 'object' && x !== null && (x as { formato?: unknown }).formato === 'edumind-hilo-cifrado'
}

export function esCopiaHilo(x: unknown): x is CopiaHilo {
  const c = x as Partial<CopiaHilo> | null
  return typeof c === 'object' && c !== null && c.formato === 'edumind-hilo'
    && Array.isArray(c.grupos) && Array.isArray(c.alumnos) && Array.isArray(c.tomas) && Array.isArray(c.respuestas)
}

/** La copia cifrada de Hilo: PBKDF2-SHA256 (210.000 vueltas) → AES-256-GCM. */
export async function descifrarCopiaHilo(c: CopiaHiloCifrada, contrasena: string): Promise<unknown> {
  const bytes = (s: string) => Uint8Array.from(atob(s), ch => ch.charCodeAt(0))
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveKey'])
  const clave = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: bytes(c.salt) as BufferSource, iterations: 210_000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  )
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(c.iv) as BufferSource }, clave, bytes(c.datos) as BufferSource)
  return JSON.parse(new TextDecoder().decode(claro))
}

// ─── Grupos y tomas ─────────────────────────────────────────────────────────

export interface GrupoDeHilo {
  id: string
  nombre: string
  alumnos: AlumnoHilo[]
  /** De la más reciente a la más antigua, con cuántas elecciones lleva cada una. */
  tomas: { id: string; titulo: string; inicio: string; respuestas: number }[]
}

const vivo = (f: FilaHilo) => !f.deleted_at

/** Los grupos de la copia que tienen alumnado, con sus tomas. */
export function gruposDeHilo(copia: CopiaHilo): GrupoDeHilo[] {
  const respuestas = new Map<string, number>()
  for (const r of copia.respuestas) if (vivo(r)) respuestas.set(r.toma_id, (respuestas.get(r.toma_id) ?? 0) + 1)
  return copia.grupos.filter(vivo).map(g => ({
    id: g.id,
    nombre: String(g.nombre ?? ''),
    alumnos: copia.alumnos.filter(a => vivo(a) && a.grupo_id === g.id),
    tomas: copia.tomas.filter(t => vivo(t) && t.grupo_id === g.id)
      .map(t => ({ id: t.id, titulo: String(t.titulo ?? ''), inicio: String(t.inicio ?? ''), respuestas: respuestas.get(t.id) ?? 0 }))
      .sort((a, b) => b.inicio.localeCompare(a.inicio)),
  })).filter(g => g.alumnos.length > 0)
}

// ─── Casar al alumnado ──────────────────────────────────────────────────────

export interface AlumnoDeClase { id: number; nombre: string; apellidos: string; codigo_cifrado?: string }

const llano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
const palabras = (s: string) => llano(s).split(' ').filter(Boolean).sort().join(' ')

export interface Casado {
  /** id de Hilo → id de MiClase. */
  porHilo: Map<string, number>
  /** Nombres de Hilo que no se han encontrado en la clase. */
  sinCasar: string[]
}

/**
 * Casa al alumnado de un grupo de Hilo con el de la clase: por el código de
 * MiClase y, si no, por el nombre completo (las mismas palabras, en
 * cualquier orden). Dos de Hilo nunca casan con el mismo alumno, y un nombre
 * que vale para dos no casa con ninguno.
 */
export function casarAlumnado(deHilo: AlumnoHilo[], deClase: AlumnoDeClase[]): Casado {
  const porHilo = new Map<string, number>()
  const usados = new Set<number>()
  const porCodigo = new Map(deClase.filter(a => a.codigo_cifrado).map(a => [a.codigo_cifrado!.toUpperCase(), a.id]))
  for (const h of deHilo) {
    const id = h.codigo ? porCodigo.get(h.codigo.toUpperCase()) : undefined
    if (id !== undefined && !usados.has(id)) { porHilo.set(h.id, id); usados.add(id) }
  }
  const porNombre = new Map<string, number[]>()
  for (const a of deClase) {
    if (usados.has(a.id)) continue
    const k = palabras(`${a.nombre} ${a.apellidos}`)
    porNombre.set(k, [...(porNombre.get(k) ?? []), a.id])
  }
  const sinCasar: string[] = []
  for (const h of deHilo) {
    if (porHilo.has(h.id)) continue
    const candidatos = (porNombre.get(palabras(h.nombre)) ?? []).filter(id => !usados.has(id))
    if (candidatos.length === 1) { porHilo.set(h.id, candidatos[0]); usados.add(candidatos[0]) }
    else sinCasar.push(h.nombre)
  }
  return { porHilo, sinCasar }
}

/** De los grupos de la copia, el que más alumnado comparte con la clase. */
export function grupoQueMasCasa(grupos: GrupoDeHilo[], deClase: AlumnoDeClase[]): GrupoDeHilo | null {
  let mejor: GrupoDeHilo | null = null, cuantos = 0
  for (const g of grupos) {
    const n = casarAlumnado(g.alumnos, deClase).porHilo.size
    if (n > cuantos) { mejor = g; cuantos = n }
  }
  return mejor
}

// ─── Elecciones y pares ─────────────────────────────────────────────────────

export type Par = [number, number]

export interface Elecciones {
  /** «de» elige a «a», con ids de MiClase; `veces` = en cuántas preguntas. */
  positivas: { de: number; a: number; veces: number }[]
  negativas: { de: number; a: number; veces: number }[]
}

/**
 * Las elecciones de una toma entre alumnado casado. Las preguntas de
 * percepción («¿quién crees que te elegiría?») no son preferencias y no
 * cuentan.
 */
export function eleccionesDeToma(copia: CopiaHilo, toma_id: string, casado: Casado): Elecciones {
  const toma = copia.tomas.find(t => t.id === toma_id)
  const percepcion = new Set<string>(['espejo', ...(toma?.preguntas ?? []).filter(p => p.tipo === 'percepcion').map(p => p.id)])
  const suma = (m: Map<string, { de: number; a: number; veces: number }>, de: number, a: number) => {
    const k = `${de}>${a}`
    const e = m.get(k)
    if (e) e.veces++; else m.set(k, { de, a, veces: 1 })
  }
  const pos = new Map<string, { de: number; a: number; veces: number }>()
  const neg = new Map<string, { de: number; a: number; veces: number }>()
  for (const r of copia.respuestas) {
    if (!vivo(r) || r.toma_id !== toma_id || percepcion.has(r.situacion)) continue
    const de = casado.porHilo.get(r.de_alumno), a = casado.porHilo.get(r.a_alumno)
    if (de === undefined || a === undefined || de === a) continue
    suma(r.signo === -1 ? neg : pos, de, a)
  }
  return { positivas: [...pos.values()], negativas: [...neg.values()] }
}

export interface ParPropuesto {
  par: Par
  /** Los dos se eligen (o se rechazan) entre sí. */
  mutuo: boolean
  /** Cuántas elecciones lo sostienen, sumando los dos sentidos. */
  fuerza: number
}

const ordenado = (x: number, y: number): Par => x < y ? [x, y] : [y, x]

/**
 * Los pares que se proponen al docente: «junto a», los que se eligen entre
 * sí; «no con», cualquier rechazo, sea mutuo o de uno solo. Del más
 * sostenido al menos. Son propuestas: nada se guarda sin marcarlo.
 */
export function paresPropuestos(e: Elecciones): { juntos: ParPropuesto[]; separados: ParPropuesto[] } {
  const reunir = (lista: Elecciones['positivas']) => {
    const m = new Map<string, { par: Par; sentidos: Set<number>; fuerza: number }>()
    for (const x of lista) {
      const par = ordenado(x.de, x.a)
      const k = par.join('-')
      const v = m.get(k) ?? { par, sentidos: new Set<number>(), fuerza: 0 }
      v.sentidos.add(x.de)
      v.fuerza += x.veces
      m.set(k, v)
    }
    return [...m.values()].map(v => ({ par: v.par, mutuo: v.sentidos.size === 2, fuerza: v.fuerza }))
      .sort((a, b) => Number(b.mutuo) - Number(a.mutuo) || b.fuerza - a.fuerza || a.par[0] - b.par[0] || a.par[1] - b.par[1])
  }
  const separados = reunir(e.negativas)
  const rechazados = new Set(separados.map(p => p.par.join('-')))
  // Un par que además se rechaza no se propone como «junto a».
  const juntos = reunir(e.positivas).filter(p => p.mutuo && !rechazados.has(p.par.join('-')))
  return { juntos, separados }
}

// ─── Equipos por afinidad ───────────────────────────────────────────────────

export interface Equipos {
  equipos: number[][]
  /** Quien eligió a alguien y no tiene en su equipo a nadie de los que eligió. */
  sinElegidos: number[]
  /** Pares con un rechazo que han quedado en el mismo equipo. */
  rechazosJuntos: Par[]
}

function azarCon(semilla: number): () => number {
  let a = (semilla >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Reparte la clase en `cuantos` equipos parejos (uno de diferencia como
 * mucho) buscando, por este orden: que ningún rechazo quede en el mismo
 * equipo, que cada alumno tenga cerca a alguien que eligió, y que haya
 * cuantas más elecciones cumplidas mejor. Quien no eligió ni fue elegido
 * entra igual: se reparte entre los equipos.
 *
 * Es una búsqueda con intercambios y varios arranques, de MiClase (Hilo no
 * forma equipos). Con la misma semilla da el mismo reparto.
 */
export function equiposPorAfinidad(ids: number[], e: Elecciones, cuantos: number, semilla = 1): Equipos {
  const n = ids.length
  const k = Math.max(1, Math.min(Math.floor(cuantos) || 1, Math.max(1, n)))
  const indice = new Map(ids.map((id, i) => [id, i]))
  const elige: number[][] = Array.from({ length: n }, () => [])
  const peso = Array.from({ length: n }, () => new Float64Array(n))
  const rechazo = Array.from({ length: n }, () => new Uint8Array(n))
  for (const x of e.positivas) {
    const i = indice.get(x.de), j = indice.get(x.a)
    if (i === undefined || j === undefined) continue
    elige[i].push(j)
    peso[i][j] += 1; peso[j][i] += 1
  }
  for (const x of e.negativas) {
    const i = indice.get(x.de), j = indice.get(x.a)
    if (i === undefined || j === undefined) continue
    rechazo[i][j] = 1; rechazo[j][i] = 1
  }

  const valor = (de: Int32Array): number => {
    let v = 0
    for (let i = 0; i < n; i++) {
      let conElegido = elige[i].length === 0
      for (const j of elige[i]) if (de[j] === de[i]) { conElegido = true; break }
      if (!conElegido) v -= 6
      for (let j = i + 1; j < n; j++) {
        if (de[i] !== de[j]) continue
        v += rechazo[i][j] ? -40 : peso[i][j]
      }
    }
    return v
  }

  const azar = azarCon(semilla)
  let mejor: Int32Array | null = null, mejorValor = -Infinity
  for (let arranque = 0; arranque < 12; arranque++) {
    const orden = ids.map((_, i) => i)
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]] }
    const de = new Int32Array(n)
    orden.forEach((i, pos) => { de[i] = pos % k })
    let actual = valor(de)
    let mejorado = true
    while (mejorado) {
      mejorado = false
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        if (de[i] === de[j]) continue
        const a = de[i], b = de[j]
        de[i] = b; de[j] = a
        const v = valor(de)
        if (v > actual + 1e-9) { actual = v; mejorado = true } else { de[i] = a; de[j] = b }
      }
    }
    if (actual > mejorValor) { mejorValor = actual; mejor = de.slice() }
  }

  const de = mejor ?? new Int32Array(n)
  const equipos: number[][] = Array.from({ length: k }, () => [])
  ids.forEach((id, i) => equipos[de[i]].push(id))
  const sinElegidos = ids.filter((_, i) => elige[i].length > 0 && !elige[i].some(j => de[j] === de[i]))
  const rechazosJuntos: Par[] = []
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (de[i] === de[j] && rechazo[i][j]) rechazosJuntos.push([ids[i], ids[j]])
  return { equipos, sinElegidos, rechazosJuntos }
}
