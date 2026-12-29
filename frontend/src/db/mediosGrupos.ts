/**
 * Medios grupos equilibrados: reparte una clase en dos mitades (A y B).
 *
 * AUTORÍA. Este fichero es una adaptación a TypeScript del algoritmo del
 * «Generador de Mitjos Grups de Desdoblament», de David Cordones (2026):
 *
 *   https://elcordones.github.io/generador-mitjos-grups/
 *   https://github.com/elcordones/generador-mitjos-grups
 *
 * que a su vez se inspira en GeCo (Generador d'Equips Cooperatius), de Juan
 * José de Haro. De David Cordones son la función de coste (pesos y
 * penalizaciones), la búsqueda (recocido simulado con reinicios y mejora
 * final por intercambios), la detección de ciclos impares y el generador de
 * azar con semilla. Su código se publica bajo GNU AGPL v3, y este fichero,
 * como obra derivada, se queda en AGPL v3 SOLO: la opción EUPL-1.2 de
 * MiClase no lo cubre (ver LICENSE y NOTICE).
 *
 * Cambios de MiClase respecto al original (dic 2026): tipos y nombres en
 * castellano; ids numéricos; las etiquetas son las que diga quien llama, no
 * una lista fija; el grupo del trimestre anterior sale solo del historial
 * (el original admite además un campo por alumno); sin interfaz ni
 * almacenamiento, que en MiClase van aparte.
 *
 * Puro: sin base de datos ni pantalla. Se prueba en `medios-grupos.test.ts`.
 */

export type Sexo = 'F' | 'M' | 'X'

/** Cuatro niveles, de más a menos autonomía (los del original). */
export type Autonomia = 'referente' | 'autonomo' | 'puntual' | 'apoyo'

export const AUTONOMIAS: Autonomia[] = ['referente', 'autonomo', 'puntual', 'apoyo']

const PUNTOS_AUTONOMIA: Record<Autonomia, number> = { referente: 3, autonomo: 2, puntual: 1, apoyo: 0 }

export interface AlumnoReparto {
  id: number
  sexo?: Sexo | null
  autonomia?: Autonomia | null
  /** Una etiqueta que se quiere repartir por igual (o juntar: `juntarEtiqueta`). */
  etiqueta?: string | null
  /** Fijado a una mitad: 0 = A, 1 = B. Sin fijar, lo decide el reparto. */
  fijo?: 0 | 1 | null
}

/** Un reparto anterior: quién estuvo en cada mitad. */
export interface RepartoAnterior { a: number[]; b: number[] }

export type Par = [number, number]

export interface Pesos {
  sexo: number
  autonomia: number
  historial: number
}

/** Los cuatro preajustes del original. */
export const PREAJUSTES: Record<'equilibrado' | 'mezcla' | 'autonomia' | 'sexo', Pesos> = {
  equilibrado: { sexo: 500, autonomia: 500, historial: 100 },
  mezcla: { sexo: 350, autonomia: 400, historial: 240 },
  autonomia: { sexo: 400, autonomia: 850, historial: 90 },
  sexo: { sexo: 850, autonomia: 450, historial: 90 },
}

export interface OpcionesReparto {
  /** Pares que no deben coincidir en la misma mitad. */
  separados?: Par[]
  /** Pares que deben ir juntos. */
  juntos?: Par[]
  /** Repartos anteriores, del más antiguo al más reciente. */
  historial?: RepartoAnterior[]
  pesos?: Partial<Pesos>
  /** Contar todo el historial y no solo el último reparto. Por defecto, sí. */
  todoElHistorial?: boolean
  /** Etiqueta cuyos alumnos van todos a la misma mitad en vez de repartirse. */
  juntarEtiqueta?: string | null
  /** Semilla: con la misma, el mismo reparto. */
  semilla?: number
}

export interface CuentaDeMitad {
  total: number
  sexo: Record<Sexo, number>
  autonomia: Record<Autonomia, number>
  puntosAutonomia: number
  etiquetas: Record<string, number>
}

export interface Evaluacion {
  coste: number
  a: CuentaDeMitad
  b: CuentaDeMitad
  /** Pares «separados» que han quedado juntos. */
  conflictos: Par[]
  /** Pares «juntos» que han quedado separados. */
  juntosRotos: Par[]
  /** Hay reparto anterior con el que comparar. */
  hayAnterior: boolean
  /** Media de compañeros nuevos respecto al reparto anterior (0-100), o null. */
  renovacion: number | null
  /** Ciclos impares de «separados»: imposibles de cumplir con dos mitades. */
  ciclosImposibles: number[][]
}

export interface Reparto {
  a: number[]
  b: number[]
  semilla: number
  evaluacion: Evaluacion
}

/** Azar con semilla (mulberry32, como el original). */
export function crearAzar(semilla: number): () => number {
  let a = (semilla >>> 0) || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Ciclos impares en los pares «separados»: tres alumnos que no pueden
 * coincidir dos a dos no caben en dos mitades. Devuelve el primero que
 * encuentra (lista de ids), o ninguno.
 */
export function ciclosImposibles(ids: number[], separados: Par[] = []): number[][] {
  const ady = new Map<number, number[]>(ids.map(id => [id, []]))
  for (const [x, y] of separados) {
    if (ady.has(x) && ady.has(y) && x !== y) {
      ady.get(x)!.push(y)
      ady.get(y)!.push(x)
    }
  }
  const color = new Map<number, number>()
  const padre = new Map<number, number | null>()
  for (const inicio of ids) {
    if (color.has(inicio)) continue
    color.set(inicio, 0)
    padre.set(inicio, null)
    const cola = [inicio]
    while (cola.length > 0) {
      const u = cola.shift()!
      for (const v of ady.get(u)!) {
        if (!color.has(v)) {
          color.set(v, 1 - color.get(u)!)
          padre.set(v, u)
          cola.push(v)
        } else if (color.get(v) === color.get(u)) {
          const caminoU: number[] = []
          const caminoV: number[] = []
          let cur: number | null = u
          while (cur !== null) { caminoU.push(cur); cur = padre.get(cur) ?? null }
          cur = v
          while (cur !== null) { caminoV.push(cur); cur = padre.get(cur) ?? null }
          const enU = new Set(caminoU)
          const comun = caminoV.find(x => enU.has(x))
          const ciclo: number[] = []
          for (const x of caminoU) { ciclo.push(x); if (x === comun) break }
          const resto: number[] = []
          for (const x of caminoV) { if (x === comun) break; resto.push(x) }
          return [ciclo.concat(resto.reverse())]
        }
      }
    }
  }
  return []
}

interface Contexto {
  n: number
  sexo: number[]
  autonomia: number[]
  puntos: number[]
  etiqueta: number[]
  nEtiquetas: number
  etiquetaJunta: number
  nombresEtiqueta: string[]
  adySeparados: number[][]
  adyJuntos: number[][]
  coincidencias: Float64Array[]
  mitadAnterior: number[]          // -1 sin dato, 0 = A, 1 = B
  companerosAnteriores: number[][]
  pesos: Pesos
}

function preparar(alumnos: AlumnoReparto[], o: OpcionesReparto): Contexto {
  const n = alumnos.length
  const indice = new Map(alumnos.map((s, i) => [s.id, i]))
  const adyacencia = (pares: Par[] = []) => {
    const ady: number[][] = Array.from({ length: n }, () => [])
    for (const [x, y] of pares) {
      const i = indice.get(x), j = indice.get(y)
      if (i !== undefined && j !== undefined && i !== j) { ady[i].push(j); ady[j].push(i) }
    }
    return ady
  }

  const nombresEtiqueta = [...new Set(alumnos.map(s => s.etiqueta).filter((e): e is string => !!e))]
  const historial = o.historial ?? []
  const ultimo = historial.length ? historial[historial.length - 1] : null
  const mitadAnterior = alumnos.map(s => ultimo ? (ultimo.a.includes(s.id) ? 0 : ultimo.b.includes(s.id) ? 1 : -1) : -1)

  const coincidencias = Array.from({ length: n }, () => new Float64Array(n))
  const companerosAnteriores: number[][] = Array.from({ length: n }, () => [])
  // El reparto inmediatamente anterior pesa el triple que los más antiguos.
  for (let i = 0; i < n; i++) {
    if (mitadAnterior[i] < 0) continue
    for (let j = i + 1; j < n; j++) {
      if (mitadAnterior[i] === mitadAnterior[j]) {
        coincidencias[i][j] += 3
        coincidencias[j][i] += 3
        companerosAnteriores[i].push(j)
        companerosAnteriores[j].push(i)
      }
    }
  }
  if (o.todoElHistorial !== false) {
    for (const reparto of historial.slice(0, -1)) {
      for (const ids of [reparto.a, reparto.b]) {
        const idx = ids.map(id => indice.get(id)).filter((i): i is number => i !== undefined)
        for (let x = 0; x < idx.length; x++) {
          for (let y = x + 1; y < idx.length; y++) {
            coincidencias[idx[x]][idx[y]] += 1
            coincidencias[idx[y]][idx[x]] += 1
          }
        }
      }
    }
  }

  return {
    n,
    sexo: alumnos.map(s => s.sexo === 'F' ? 0 : s.sexo === 'M' ? 1 : 2),
    autonomia: alumnos.map(s => s.autonomia ? AUTONOMIAS.indexOf(s.autonomia) : -1),
    puntos: alumnos.map(s => s.autonomia ? PUNTOS_AUTONOMIA[s.autonomia] ?? 0 : 0),
    etiqueta: alumnos.map(s => s.etiqueta ? nombresEtiqueta.indexOf(s.etiqueta) : -1),
    nEtiquetas: nombresEtiqueta.length,
    etiquetaJunta: o.juntarEtiqueta ? nombresEtiqueta.indexOf(o.juntarEtiqueta) : -1,
    nombresEtiqueta,
    adySeparados: adyacencia(o.separados),
    adyJuntos: adyacencia(o.juntos),
    coincidencias,
    mitadAnterior,
    companerosAnteriores,
    pesos: {
      sexo: o.pesos?.sexo ?? PREAJUSTES.equilibrado.sexo,
      autonomia: o.pesos?.autonomia ?? PREAJUSTES.equilibrado.autonomia,
      historial: o.pesos?.historial ?? PREAJUSTES.equilibrado.historial,
    },
  }
}

/** El coste de un reparto (0 = A, 1 = B): cuanto más bajo, mejor. */
function coste(c: Contexto, mitad: ArrayLike<number>): number {
  const { n } = c
  const cuenta = [0, 0]
  const sexo = [[0, 0, 0], [0, 0, 0]]
  const auto = [[0, 0, 0, 0], [0, 0, 0, 0]]
  const etiq = [new Int16Array(c.nEtiquetas), new Int16Array(c.nEtiquetas)]
  const puntos = [0, 0]

  for (let i = 0; i < n; i++) {
    const m = mitad[i]
    cuenta[m]++
    sexo[m][c.sexo[i]]++
    if (c.autonomia[i] >= 0) auto[m][c.autonomia[i]]++
    if (c.etiqueta[i] >= 0) etiq[m][c.etiqueta[i]]++
    puntos[m] += c.puntos[i]
  }

  let conflictos = 0, rotos = 0, historial = 0, exceso = 0
  for (let i = 0; i < n; i++) {
    const m = mitad[i]
    for (const j of c.adySeparados[i]) if (j > i && mitad[j] === m) conflictos++
    for (const j of c.adyJuntos[i]) if (j > i && mitad[j] !== m) rotos++
    if (c.mitadAnterior[i] >= 0) {
      const comp = c.companerosAnteriores[i]
      let mismos = 0
      for (let k = 0; k < comp.length; k++) if (mitad[comp[k]] === m) mismos++
      const ideal = Math.ceil(comp.length / 2)
      if (mismos > ideal) exceso += (mismos - ideal) ** 2
    }
    for (let j = i + 1; j < n; j++) if (mitad[j] === m) historial += c.coincidencias[i][j]
  }

  let difSexo = 0
  for (let k = 0; k < 3; k++) difSexo += (sexo[0][k] - sexo[1][k]) ** 2
  let difAuto = 0.4 * (puntos[0] - puntos[1]) ** 2
  for (let k = 0; k < 4; k++) difAuto += (auto[0][k] - auto[1][k]) ** 2
  let penaEtiquetas = 0
  for (let t = 0; t < c.nEtiquetas; t++) {
    if (t === c.etiquetaJunta) penaEtiquetas += etiq[0][t] > 0 && etiq[1][t] > 0 ? 4000 : 0
    else penaEtiquetas += (etiq[0][t] - etiq[1][t]) ** 2 * 280
  }
  const sobraTamano = Math.max(0, Math.abs(cuenta[0] - cuenta[1]) - (n % 2))

  return conflictos * 200000
    + rotos * 120000
    + sobraTamano * 50000
    + difSexo * c.pesos.sexo
    + difAuto * c.pesos.autonomia
    + penaEtiquetas
    + (historial + exceso * 1.5) * c.pesos.historial
}

function cuentaVacia(etiquetas: string[]): CuentaDeMitad {
  return {
    total: 0,
    sexo: { F: 0, M: 0, X: 0 },
    autonomia: { referente: 0, autonomo: 0, puntual: 0, apoyo: 0 },
    puntosAutonomia: 0,
    etiquetas: Object.fromEntries(etiquetas.map(e => [e, 0])),
  }
}

/**
 * Evalúa un reparto ya hecho (también uno retocado a mano): cuentas de cada
 * mitad, pares incumplidos y cuánto renueva respecto al anterior.
 */
export function evaluarReparto(
  alumnos: AlumnoReparto[], a: number[], opciones: OpcionesReparto = {},
): Evaluacion {
  const c = preparar(alumnos, opciones)
  const enA = new Set(a)
  const mitad = alumnos.map(s => enA.has(s.id) ? 0 : 1)
  const cuentas = [cuentaVacia(c.nombresEtiqueta), cuentaVacia(c.nombresEtiqueta)]
  alumnos.forEach((s, i) => {
    const g = cuentas[mitad[i]]
    g.total++
    g.sexo[s.sexo === 'F' ? 'F' : s.sexo === 'M' ? 'M' : 'X']++
    if (s.autonomia && s.autonomia in PUNTOS_AUTONOMIA) {
      g.autonomia[s.autonomia]++
      g.puntosAutonomia += PUNTOS_AUTONOMIA[s.autonomia]
    }
    if (s.etiqueta) g.etiquetas[s.etiqueta]++
  })

  const indice = new Map(alumnos.map((s, i) => [s.id, i]))
  const incumplidos = (pares: Par[] = [], juntos: boolean) => pares.filter(([x, y]) => {
    const i = indice.get(x), j = indice.get(y)
    return i !== undefined && j !== undefined && i !== j && (mitad[i] === mitad[j]) !== juntos
  })

  let suma = 0, contados = 0
  for (let i = 0; i < c.n; i++) {
    if (c.mitadAnterior[i] < 0) continue
    const tamano = cuentas[mitad[i]].total
    if (tamano <= 1) continue
    const repetidos = c.companerosAnteriores[i].filter(j => mitad[j] === mitad[i]).length
    suma += (tamano - 1 - repetidos) / (tamano - 1)
    contados++
  }

  return {
    coste: coste(c, mitad),
    a: cuentas[0],
    b: cuentas[1],
    conflictos: incumplidos(opciones.separados, false),
    juntosRotos: incumplidos(opciones.juntos, true),
    hayAnterior: c.mitadAnterior.some(m => m >= 0),
    renovacion: contados ? Math.round((suma / contados) * 100) : null,
    ciclosImposibles: ciclosImposibles(alumnos.map(s => s.id), opciones.separados),
  }
}

const REINICIOS = 24
const PASOS = 1100

/**
 * Reparte la clase en dos mitades lo más equilibradas posible. Con menos de
 * dos alumnos no hay nada que repartir (null).
 */
export function repartirEnDos(alumnos: AlumnoReparto[], opciones: OpcionesReparto = {}): Reparto | null {
  const n = alumnos.length
  if (n < 2) return null
  const semilla = opciones.semilla ?? Date.now()
  const azar = crearAzar(semilla)
  const c = preparar(alumnos, opciones)

  const fijo = alumnos.map(s => s.fijo === 0 ? 0 : s.fijo === 1 ? 1 : -1)
  const fijosA = fijo.filter(f => f === 0).length
  const fijosB = fijo.filter(f => f === 1).length
  const mitadBaja = Math.floor(n / 2), mitadAlta = Math.ceil(n / 2)
  let paraA = mitadBaja
  if (fijosA > mitadBaja) paraA = Math.max(mitadAlta, fijosA)
  else if (fijosB > mitadAlta) paraA = n - fijosB
  const libres: number[] = []
  for (let i = 0; i < n; i++) if (fijo[i] === -1) libres.push(i)

  let mejor: Int8Array | null = null
  let mejorCoste = Infinity

  for (let r = 0; r < REINICIOS; r++) {
    const mitad = new Int8Array(n)
    const barajados = libres.slice()
    for (let i = barajados.length - 1; i > 0; i--) {
      const j = Math.floor(azar() * (i + 1))
      ;[barajados[i], barajados[j]] = [barajados[j], barajados[i]]
    }
    for (let i = 0; i < n; i++) if (fijo[i] !== -1) mitad[i] = fijo[i]
    let quedanA = paraA - fijosA
    for (const i of barajados) {
      if (quedanA > 0) { mitad[i] = 0; quedanA-- } else mitad[i] = 1
    }

    let actual = coste(c, mitad)
    let mejorVuelta = mitad.slice()
    let mejorCosteVuelta = actual

    if (libres.length >= 2) {
      // Recocido simulado: se intercambia uno de A con uno de B.
      for (let paso = 0; paso < PASOS; paso++) {
        const temperatura = 2500 * Math.pow(0.992, paso)
        const libresA: number[] = [], libresB: number[] = []
        for (const i of libres) (mitad[i] === 0 ? libresA : libresB).push(i)
        if (libresA.length === 0 || libresB.length === 0) break
        const iA = libresA[Math.floor(azar() * libresA.length)]
        const iB = libresB[Math.floor(azar() * libresB.length)]
        mitad[iA] = 1
        mitad[iB] = 0
        const siguiente = coste(c, mitad)
        const delta = siguiente - actual
        if (delta <= 0 || azar() < Math.exp(-delta / Math.max(1, temperatura))) {
          actual = siguiente
          if (actual < mejorCosteVuelta) { mejorCosteVuelta = actual; mejorVuelta = mitad.slice() }
        } else {
          mitad[iA] = 0
          mitad[iB] = 1
        }
      }
    }

    // Con número impar, probar a pasar uno suelto a la mitad pequeña.
    if (n % 2 === 1) {
      const prueba = mejorVuelta.slice()
      for (const i of libres) {
        const enA = prueba.reduce((s, x) => s + (x === 0 ? 1 : 0), 0)
        if (prueba[i] === 1 && Math.abs(enA + 1 - (n - enA - 1)) <= 1) {
          prueba[i] = 0
          const k = coste(c, prueba)
          if (k < mejorCosteVuelta) { mejorCosteVuelta = k; mejorVuelta = prueba.slice() }
          else prueba[i] = 1
        }
      }
    }

    if (mejorCosteVuelta < mejorCoste) { mejorCoste = mejorCosteVuelta; mejor = mejorVuelta }
  }

  // Mejora final: cualquier intercambio que baje el coste.
  const final = mejor!
  let mejorado = true
  while (mejorado && libres.length >= 2) {
    mejorado = false
    for (let p = 0; p < libres.length; p++) {
      for (let q = p + 1; q < libres.length; q++) {
        const i = libres[p], j = libres[q]
        if (final[i] === final[j]) continue
        const vi = final[i], vj = final[j]
        final[i] = vj
        final[j] = vi
        const k = coste(c, final)
        if (k < mejorCoste - 1e-6) { mejorCoste = k; mejorado = true }
        else { final[i] = vi; final[j] = vj }
      }
    }
  }

  const a: number[] = [], b: number[] = []
  alumnos.forEach((s, i) => (final[i] === 0 ? a : b).push(s.id))
  return { a, b, semilla, evaluacion: evaluarReparto(alumnos, a, opciones) }
}
