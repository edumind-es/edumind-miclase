/**
 * Motor de cálculo de calificaciones.
 *
 * Hasta ahora los boletines hacían media aritmética simple: el peso de cada
 * instrumento y el reparto por trimestres de la asignatura se configuraban
 * pero no se usaban. Aquí vive la única definición de «qué nota saca».
 *
 * Jerarquía:
 *   nota de familia (criterio, trimestre) = Σ(nota_hijo · peso_hijo) / Σ(peso_hijo)
 *   nota de criterio (trimestre) = Σ(nota · peso_instrumento) / Σ(peso_instrumento)
 *   nota de área (trimestre), según `ReglaArea`:
 *     'instrumento' (por defecto) = Σ(media de criterios del instrumento · peso_instrumento) / Σ(peso_instrumento)
 *                                   (un examen entra en esa media con SU nota, no con la de cada criterio:
 *                                   `notaParaInstrumento`)
 *     'criterio'                  = Σ(nota_criterio · peso_criterio) / Σ(peso_criterio)
 *   nota de área (final)         = Σ(nota_trimestre · peso_trimestre) / Σ(peso_trimestre)
 *                                  …o la regla que el área declare (`ReglaFinal`)
 *
 * Solo cuentan los trimestres con datos: si un área aún no tiene nada en el
 * 3er trimestre, la nota final es la de lo que sí hay, no un 0 encubierto.
 */
import type { Calificacion, Instrumento, Medida, ReglaArea, ReglaFinal, ReglaUnidades } from './localDb'
import { instrumentosParaAlumno, criteriosExcluidos, medidasVigentes, medidaDe, parsearPesos } from './medidas'
import { aplicarRecuperaciones } from './recuperacion'

export type NotaCriterio = {
  criterio_id: string
  trimestres: Record<number, number | null>
  final: number | null
  /** Detalle de qué instrumentos han intervenido, para el informe */
  aportaciones: { instrumento_id: number; nombre: string; valor: number; peso: number; trimestre: number }[]
}

export type NotaInstrumento = {
  instrumento_id: number
  nombre: string
  /** Peso del instrumento en el área, tal cual lo declara */
  peso: number
  /** Peso con el que entra en cada trimestre: con un refuerzo puede cambiar de uno a otro */
  pesos: Record<number, number>
  /** Media de sus criterios con nota, por trimestre */
  trimestres: Record<number, number | null>
  /** Cuántos criterios con nota entran en cada trimestre */
  criterios: Record<number, number>
  /**
   * Trimestres en los que algún examen ha entrado con su propia nota, distinta
   * de la de sus criterios (`Calificacion.nota_prueba`): para explicarlo.
   */
  con_examen?: Record<number, boolean>
}

export type NotaArea = {
  asignatura_id: number
  trimestres: Record<number, number | null>
  final: number | null
  criterios: NotaCriterio[]
  /** Las familias (instrumentos de primer nivel) con su media de criterios: lo que pondera la regla 'instrumento' */
  instrumentos: NotaInstrumento[]
  /** Con qué regla se ha obtenido la nota del área a partir de los criterios */
  regla_area: ReglaArea
}

const TRIMESTRES = [1, 2, 3]

/**
 * Redondeo de presentación: dos decimales.
 *
 * Se aplica UNA vez, al construir el resultado. Antes se redondeaba en cada
 * escalón —instrumento → criterio → área → final— y cada uno partía de
 * valores ya recortados, así que la desviación se iba acumulando con el
 * número de criterios.
 */
function redondear(n: number): number {
  return Math.round(n * 100) / 100
}

function redondearOpcional(n: number | null): number | null {
  return n == null ? null : redondear(n)
}

/**
 * Media ponderada sin redondear; devuelve null si no hay ningún dato con
 * peso > 0. El redondeo es cosa de quien presenta el número.
 */
function ponderada(items: { valor: number; peso: number }[]): number | null {
  let suma = 0, pesos = 0
  for (const it of items) {
    const p = it.peso > 0 ? it.peso : 0
    if (p === 0) continue
    suma += it.valor * p
    pesos += p
  }
  return pesos > 0 ? suma / pesos : null
}

/**
 * Trimestre del curso escolar al que pertenece una fecha.
 *
 * sep-dic → 1º · ene-mar → 2º · abr-ago → 3º
 *
 * La regla estaba copiada en tres pantallas y no la usaba nadie más; el
 * resumen de asistencia la necesita para no meter en un boletín trimestral
 * las faltas del curso entero.
 */
export function trimestreDeMes(mes: number): number {
  return mes >= 9 ? 1 : mes <= 3 ? 2 : 3
}

/** @param fecha ISO (`2026-11-04` o `2026-11-04T…`) */
export function trimestreDeFecha(fecha: string): number {
  return trimestreDeMes(Number(fecha.slice(5, 7)))
}

export function trimestreActual(): number {
  return trimestreDeMes(new Date().getMonth() + 1)
}

/**
 * Trimestres en los que se usa un instrumento (`Instrumento.trimestres`).
 *
 * Un JSON vacío o roto se interpreta como «los tres»: es lo que el docente
 * espera de un instrumento recién creado, y nunca hace desaparecer una
 * columna del calificador por un dato mal guardado.
 */
export function parsearTrimestresInstrumento(json: string | undefined): number[] {
  try {
    const a = JSON.parse(json || '[1,2,3]')
    const nums = Array.isArray(a) ? a.map(Number).filter(n => TRIMESTRES.includes(n)) : []
    return nums.length ? nums : [...TRIMESTRES]
  } catch {
    return [...TRIMESTRES]
  }
}

/** ¿Este instrumento se usa en este trimestre? */
export function aplicaEnTrimestre(trimestresJson: string | undefined, trimestre: number): boolean {
  return parsearTrimestresInstrumento(trimestresJson).includes(trimestre)
}

/** Las reglas de la nota final, con el texto que ve el docente. */
export const REGLAS_FINAL: { id: ReglaFinal; nombre: string; descripcion: string }[] = [
  { id: 'ponderada', nombre: 'Media ponderada', descripcion: 'Media de los trimestres con nota, cada uno con su porcentaje.' },
  { id: 'continua', nombre: 'Evaluación continua', descripcion: 'Cuenta la nota del último trimestre evaluado: ya recoge lo anterior.' },
  { id: 'maxima', nombre: 'Nota más alta', descripcion: 'La mejor de las notas de trimestre.' },
  { id: 'mediana', nombre: 'Mediana', descripcion: 'La nota central de los trimestres con nota; con dos, su media.' },
]

/** Lo guardado puede venir vacío o de una versión futura: sin reconocer, 'ponderada'. */
export function normalizarReglaFinal(valor: unknown): ReglaFinal {
  return REGLAS_FINAL.some(r => r.id === valor) ? valor as ReglaFinal : 'ponderada'
}

/**
 * Cómo pasa la nota de los criterios a la del área en cada trimestre.
 *
 * 'instrumento': cada familia vale la media de sus criterios con nota y el
 * área es la media de las familias ponderada por su peso (80 % prueba
 * escrita + 20 % tabla de indicadores, tal como lo lee PROENS). Es la de
 * siempre para el docente, y por eso es la que vale sin declarar.
 *
 * 'criterio': el área es la media de los criterios ponderada por su peso,
 * con el instrumento pesando solo DENTRO de cada criterio. Un criterio que
 * evalúa un solo instrumento entra con esa nota entera, así que el 80/20
 * solo se cumple en los criterios que evalúan los dos: con 5 criterios de
 * examen y 20 de tabla, la tabla mandaba en el área. Luis lo vio en el
 * iPad (nov 2026) y lo tomó por una media aritmética.
 */
export const REGLAS_AREA: { id: ReglaArea; nombre: string; descripcion: string }[] = [
  { id: 'instrumento', nombre: 'Por instrumento', descripcion: 'Cada instrumento vale la media de sus criterios (un examen entra con su propia nota) y el área pondera los instrumentos por su peso (80/20).' },
  { id: 'criterio', nombre: 'Por criterio', descripcion: 'El área es la media de los criterios por su peso; el instrumento pesa solo dentro de cada criterio.' },
]

/**
 * Cómo cuentan las unidades de un trimestre. 'iguales' es lo de siempre y lo
 * que vale sin declarar: cada unidad cuenta lo mismo. 'peso': cada unidad
 * por el peso de la programación (el «% Peso» de PROENS: una unidad de 15
 * cuenta más que una de 11). Lo eligió Luis en la auditoría de nov 2026:
 * que se pueda decidir por área.
 */
export const REGLAS_UNIDADES: { id: ReglaUnidades; nombre: string; descripcion: string }[] = [
  { id: 'iguales', nombre: 'Todas las unidades cuentan igual', descripcion: 'La nota de un instrumento en el trimestre es la media simple de sus unidades.' },
  { id: 'peso', nombre: 'Por el peso de cada unidad', descripcion: 'La nota de un instrumento en el trimestre es la media de sus unidades ponderada por el peso que la programación da a cada una.' },
]

export function normalizarReglaUnidades(valor: unknown): ReglaUnidades {
  return REGLAS_UNIDADES.some(r => r.id === valor) ? valor as ReglaUnidades : 'iguales'
}

/** Peso de cada unidad al fundir, y el que vale para una que no lo declara. */
export type PesosUnidad = { porUnidad: Map<number, number>; defecto: number }

/**
 * Los pesos de unidad con los que funde `fundirUnidades`, o `undefined` si
 * todas cuentan igual: la regla es 'iguales' o ninguna unidad declara peso.
 * Una unidad sin peso (hecha a mano, sin PROENS) entra con la media de las
 * que sí lo tienen: ni desaparece ni se come a las demás.
 */
export function pesosDeUnidades(
  regla: unknown, unidades: { id?: number; peso?: number | null }[],
): PesosUnidad | undefined {
  if (normalizarReglaUnidades(regla) !== 'peso') return undefined
  const porUnidad = new Map<number, number>()
  for (const u of unidades) {
    const peso = Number(u.peso)
    if (u.id != null && Number.isFinite(peso) && peso > 0) porUnidad.set(u.id, peso)
  }
  if (!porUnidad.size) return undefined
  const defecto = [...porUnidad.values()].reduce((s, p) => s + p, 0) / porUnidad.size
  return { porUnidad, defecto }
}

/** Lo guardado puede venir vacío o de una versión futura: sin reconocer, 'instrumento'. */
export function normalizarReglaArea(valor: unknown): ReglaArea {
  return REGLAS_AREA.some(r => r.id === valor) ? valor as ReglaArea : 'instrumento'
}

/**
 * La nota final del curso a partir de las de los trimestres, con la regla
 * del área. Es la ÚNICA definición: la usan la final de cada criterio y la
 * del área, así que «Todo el curso», el boletín y «de dónde sale esta nota»
 * dicen lo mismo. Un trimestre sin nota no cuenta en ninguna regla.
 *
 * Ojo: mediana y nota más alta no son lineales. La final del área se calcula
 * con la regla sobre las TRES notas de área, no como media de las finales de
 * los criterios: puede diferir una décima de lo que uno sume a mano desde
 * los criterios. Decidido con Luis; lo explica `ExplicacionNota`.
 */
export function notaFinal(
  trimestres: Record<number, number | null>, pesosTrim: Record<number, number>, regla: ReglaFinal = 'ponderada'
): number | null {
  const conNota = TRIMESTRES.filter(t => trimestres[t] != null)
  if (!conNota.length) return null
  switch (regla) {
    case 'continua':
      return trimestres[conNota[conNota.length - 1]]!
    case 'maxima':
      return Math.max(...conNota.map(t => trimestres[t]!))
    case 'mediana': {
      const v = conNota.map(t => trimestres[t]!).sort((a, b) => a - b)
      const m = Math.floor(v.length / 2)
      return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
    }
    default:
      return ponderada(conNota.map(t => ({ valor: trimestres[t]!, peso: pesosTrim[t] })))
  }
}

export function parsearPesosTrimestres(json: string | undefined): Record<number, number> {
  try {
    const o = JSON.parse(json || '{"1":33,"2":33,"3":34}')
    return { 1: Number(o['1']) || 0, 2: Number(o['2']) || 0, 3: Number(o['3']) || 0 }
  } catch {
    return { 1: 33, 2: 33, 3: 34 }
  }
}

/**
 * Pesos declarados de un instrumento dentro de un criterio concreto.
 *
 * Dos mapas porque el vínculo vive por unidad y las notas se agrupan por
 * trimestre: si el mismo criterio se evalúa en dos unidades con repartos
 * distintos, se usa el de la unidad en la que se puso la nota —que la propia
 * nota guarda en `unidad_id`— y solo cuando no consta se recurre al general.
 */
export type PesosVinculo = {
  /** `criterio|instrumento|unidad` → peso declarado */
  porUnidad: Map<string, number>
  /** `criterio|instrumento` → peso declarado, cuando no se sabe la unidad */
  porCriterio: Map<string, number>
}

export const SIN_PESOS_VINCULO: PesosVinculo = {
  porUnidad: new Map(), porCriterio: new Map(),
}

/**
 * Arma los pesos declarados a partir de la programación ya cargada.
 *
 * Se le pasa lo que devuelve `getUnidades()`; se pide con una forma mínima
 * para que el cálculo no dependa de la capa de base de datos.
 */
export function pesosVinculoDeUnidades(
  unidades: {
    id?: number
    criterios: { criterio_id: string; instrumentos: { instrumento_id: number; peso_criterio?: number | null }[] }[]
  }[]
): PesosVinculo {
  const porUnidad = new Map<string, number>()
  const porCriterio = new Map<string, number>()
  for (const u of unidades) {
    for (const c of u.criterios) {
      for (const i of c.instrumentos) {
        if (i.peso_criterio == null) continue
        if (u.id != null) porUnidad.set(`${c.criterio_id}|${i.instrumento_id}|${u.id}`, i.peso_criterio)
        // El general solo se usa cuando la nota no dice de qué unidad salió.
        // Gana el primero declarado: si dos unidades reparten distinto, sin
        // `unidad_id` en la nota no hay forma de saber cuál le tocaba.
        const clave = `${c.criterio_id}|${i.instrumento_id}`
        if (!porCriterio.has(clave)) porCriterio.set(clave, i.peso_criterio)
      }
    }
  }
  return { porUnidad, porCriterio }
}

/**
 * Peso de cada criterio en la programación: el mayor que le dé cualquier
 * unidad (por defecto 1). Es el mismo cálculo que hacían por su cuenta la
 * ficha de la nota, los informes y Seguimiento; aquí hay una sola copia.
 */
export function pesosCriterioDeUnidades(
  unidades: { criterios: { criterio_id: string; peso?: number | null }[] }[]
): Map<string, number> {
  const pesos = new Map<string, number>()
  for (const u of unidades) {
    for (const c of u.criterios) pesos.set(c.criterio_id, Math.max(pesos.get(c.criterio_id) ?? 0, c.peso || 1))
  }
  return pesos
}

// ─── El examen cuenta para su instrumento con su propia nota ────────────────

/**
 * La nota del examen entero que una casilla lleva anotada, o null si no la
 * lleva o ya no vale: solo cuenta mientras la casilla siga teniendo el valor
 * junto al que se anotó (ver `Calificacion.nota_prueba`).
 */
export function notaDePruebaDe(c: Pick<Calificacion, 'valor' | 'nota_prueba'>): number | null {
  const n = c.nota_prueba
  if (c.valor == null || !n || typeof n.nota !== 'number' || typeof n.valor !== 'number') return null
  return Math.abs(n.valor - c.valor) < 0.005 ? n.nota : null
}

/**
 * Lo que una casilla cuenta para la nota de su INSTRUMENTO: la del examen
 * entero si se puso con uno, y si no la suya. Para el criterio y las
 * competencias clave cuenta siempre `valor`.
 *
 * Decisión de Luis (30/11/2026): un examen de 9,07 que reparte 9,87 · 9,48 ·
 * 9,23 entre sus criterios entraba en el área con la media de esos tres
 * (9,53), porque las preguntas «de todos» cuentan en cada criterio. El
 * examen es una prueba y para la asignatura vale lo que vale.
 */
export function notaParaInstrumento(c: Pick<Calificacion, 'valor' | 'nota_prueba'>): number | null {
  return c.valor == null ? null : notaDePruebaDe(c) ?? c.valor
}

/**
 * Las mismas casillas con, en `valor`, lo que cuentan para la nota de su
 * instrumento, listas para pasar por la MISMA tubería que las de siempre
 * (`aplicarRecuperaciones` → `fundirUnidades` → `fundirHijosEnFamilias`): así
 * recuperaciones, pesos de unidad y pesos dentro del instrumento valen igual
 * para las dos cuentas y no hay una segunda regla que mantener.
 *
 * Devuelve null si ninguna casilla lleva una nota de examen distinta de la
 * suya: no hay nada distinto que calcular y todo sale como siempre.
 */
export function paraLaNotaDelInstrumento(cals: Calificacion[]): Calificacion[] | null {
  let alguna = false
  const salida = cals.map(c => {
    const n = notaDePruebaDe(c)
    if (n == null || n === c.valor) return c
    alguna = true
    return { ...c, valor: n, nota_prueba: null }
  })
  return alguna ? salida : null
}

// ─── Familias e hijos ────────────────────────────────────────────────────────

/** Peso de un hijo dentro de su familia: el suyo, o 1 si no tiene. */
function pesoEnFamilia(ins: Instrumento | undefined): number {
  return ins && ins.peso > 0 ? ins.peso : 1
}

/**
 * Funde las notas de los hijos en la nota de su familia.
 *
 * Una programación oficial trae familias («Proba escrita» 80 %) y el docente
 * cuelga de ellas lo que hace de verdad (el examen de cada unidad). Para el
 * cálculo del área solo existe la familia: por cada alumno, criterio y
 * trimestre, las notas de los hijos —y la nota directa de la familia, si la
 * hay, que cuenta como un hijo más con peso 1— se funden en una sola nota
 * **virtual** con el `instrumento_id` de la familia. Lo demás sale tal cual.
 *
 * Un hijo cuya familia ya no está en la lista se queda como instrumento
 * suelto: su nota no se pierde, cuenta con su propio peso.
 *
/**
 * Funde en una las notas que el mismo alumno tiene en el mismo criterio con
 * el mismo instrumento en VARIAS unidades del trimestre: la media simple o,
 * con `pesosUnidad` (la regla 'peso' del área, `pesosDeUnidades`), la media
 * ponderada por el peso de cada unidad.
 *
 * Es la casilla de «Todo el curso» desde que las unidades son estancas: cada
 * unidad guarda su nota y el resumen del trimestre las promedia. Cada unidad
 * cuenta igual, con su nota ya hecha —decisión de Luis—; el peso lo ponen
 * después los instrumentos y las familias. Una sola fila se devuelve tal
 * cual; la fusión es `virtual`, sin `id`, y no se guarda nunca.
 *
 * El cálculo del área (`calcularNotaArea`) pasa por aquí ANTES de ponderar:
 * si cada fila entrara como aportación con el peso de su instrumento, un
 * instrumento con nota en dos unidades pesaría el doble que uno con nota en
 * una, y el 20/80 de la programación dejaría de cumplirse. Primero la media
 * de unidades, después el peso del instrumento y el de la familia.
 */
export function fundirUnidades(cals: Calificacion[], pesosUnidad?: PesosUnidad): Calificacion[] {
  const pesoDe = (c: Calificacion) =>
    pesosUnidad ? pesosUnidad.porUnidad.get(c.unidad_id) ?? pesosUnidad.defecto : 1
  const grupos = new Map<string, Calificacion[]>()
  for (const c of cals) {
    const k = `${c.alumno_id}:${c.criterio_id}:${c.instrumento_id}:${c.trimestre}`
    grupos.set(k, [...(grupos.get(k) ?? []), c])
  }
  const salida: Calificacion[] = []
  for (const lista of grupos.values()) {
    if (lista.length === 1) { salida.push(lista[0]); continue }
    const conNota = lista.filter(c => c.valor != null)
    const { id: _id, ...base } = conNota[0] ?? lista[0]
    void _id
    salida.push({
      ...base,
      valor: conNota.length
        ? conNota.reduce((s, c) => s + c.valor! * pesoDe(c), 0) / conNota.reduce((s, c) => s + pesoDe(c), 0)
        : null,
      valor_anterior: null, anterior_motivo: null, observacion: null, origen: null,
      // La nota de examen de UNA unidad no es la de la fusión: quien la
      // necesita funde aparte (`paraLaNotaDelInstrumento`).
      niveles_rubrica: null, nota_prueba: null, virtual: true,
    })
  }
  return salida
}

/**
 * Funde las notas de los hijos en la de su familia.
 *
 * Es la única definición de esa fusión: la usan el cálculo del área y la
 * matriz del calificador, para que las dos enseñen el mismo número.
 */
export function fundirHijosEnFamilias(
  calificaciones: Calificacion[], instrumentos: Instrumento[]
): Calificacion[] {
  const instrById = new Map(instrumentos.map(i => [i.id!, i]))
  const familiaDe = (iid: number): number | null => {
    const ins = instrById.get(iid)
    const f = ins?.familia_id ?? null
    return f != null && instrById.has(f) ? f : null
  }
  const conHijos = new Set<number>()
  for (const ins of instrumentos) {
    const f = ins.familia_id ?? null
    if (f != null && instrById.has(f)) conHijos.add(f)
  }
  if (!conHijos.size) return calificaciones

  const salida: Calificacion[] = []
  const grupos = new Map<string, { familia: number; miembros: { c: Calificacion; peso: number }[] }>()
  for (const c of calificaciones) {
    const f = familiaDe(c.instrumento_id)
    const esFamiliaConHijos = conHijos.has(c.instrumento_id)
    if (f == null && !esFamiliaConHijos) { salida.push(c); continue }
    const familia = f ?? c.instrumento_id
    const k = `${c.alumno_id}:${c.criterio_id}:${familia}:${c.trimestre}`
    const g = grupos.get(k) ?? { familia, miembros: [] }
    g.miembros.push({ c, peso: f == null ? 1 : pesoEnFamilia(instrById.get(c.instrumento_id)) })
    grupos.set(k, g)
  }
  for (const g of grupos.values()) {
    const conValor = g.miembros.filter(m => m.c.valor != null)
    const valor = ponderada(conValor.map(m => ({ valor: m.c.valor!, peso: m.peso })))
    // La nota directa de la familia, si la hay, da la forma; si no, el primer hijo.
    const base = g.miembros.find(m => m.c.instrumento_id === g.familia)?.c ?? g.miembros[0].c
    salida.push({
      ...base,
      id: undefined,
      instrumento_id: g.familia,
      valor: valor == null ? null : Math.round(valor * 100) / 100,
      nota_prueba: null,
      virtual: true,
    })
  }
  return salida
}

/** El peso declarado que le toca a esta nota, o null si no hay ninguno. */
function pesoDeclarado(
  pesos: PesosVinculo, criterio_id: string, instrumento_id: number, unidad_id?: number | null
): number | null {
  // Si se sabe de qué unidad salió la nota, manda esa unidad y punto: caer
  // al mapa general heredaría el reparto de OTRA unidad, que es peor que no
  // tener ninguno. Una unidad que no declara reparto usa el peso global.
  if (unidad_id != null) {
    return pesos.porUnidad.get(`${criterio_id}|${instrumento_id}|${unidad_id}`) ?? null
  }
  // Solo las notas antiguas, sin unidad anotada, recurren al general.
  return pesos.porCriterio.get(`${criterio_id}|${instrumento_id}`) ?? null
}

/** Ajustes propios de un alumno: sus medidas de atención a la diversidad. */
export type OpcionesCalculo = {
  medidas?: Medida[]
  /** Pesos de unidad del área (`pesosDeUnidades`); sin ellos, cada unidad cuenta igual. */
  pesosUnidad?: PesosUnidad
}

/**
 * Calcula las notas de un alumno en un área.
 *
 * @param calificaciones notas del alumno en esa área (todos los trimestres)
 * @param instrumentos   instrumentos del área (aportan el peso por defecto)
 * @param pesosCriterio  peso de cada criterio en la programación (por defecto 1)
 * @param pesosVinculo   reparto propio de cada criterio, si lo tiene declarado
 * @param regla          regla de la nota final del curso
 * @param reglaArea      cómo pasa de los criterios al área (ver `REGLAS_AREA`)
 * @param opciones       `medidas`: las del alumno en el área (`db/medidas.ts`).
 *                       Un refuerzo vigente en el trimestre fija el peso de los
 *                       instrumentos que nombra (por encima del reparto del
 *                       criterio y del peso global; 0 = no cuenta) y una
 *                       adaptación retira los criterios que excluye. Sin
 *                       medidas, el cálculo es el de siempre.
 */
export function calcularNotaArea(
  asignatura_id: number,
  calificaciones: Calificacion[],
  instrumentos: Instrumento[],
  pesosTrimestresJson: string | undefined,
  pesosCriterio: Map<string, number> = new Map(),
  pesosVinculo: PesosVinculo = SIN_PESOS_VINCULO,
  regla: ReglaFinal = 'ponderada',
  reglaArea: ReglaArea = 'instrumento',
  opciones: OpcionesCalculo = {}
): NotaArea {
  const medidas = opciones.medidas
  // Los instrumentos como pesan para este alumno en cada trimestre (la
  // medida tiene vigencia por trimestres), y lo que su refuerzo fija a mano.
  const instrumentosEn = new Map<number, Map<number, Instrumento>>()
  const fijadosEn = new Map<number, Map<number, number>>()
  // Primero las unidades (una nota por alumno, criterio e instrumento en el
  // trimestre) y después los hijos en su familia: de aquí en adelante solo
  // hay instrumentos de primer nivel, con su peso en el área.
  const conValor: Calificacion[] = []
  // Lo mismo, pero con cada examen contando con su propia nota: de aquí sale
  // la nota de cada instrumento. Sin exámenes así, es la misma lista.
  const paraInstrumento: Calificacion[] = []
  const conExamen = new Set<string>()
  const familiaDe = new Map(instrumentos.map(i => [i.id!, i.familia_id != null && instrumentos.some(f => f.id === i.familia_id) ? i.familia_id : i.id!]))
  for (const t of TRIMESTRES) {
    const insT = instrumentosParaAlumno(instrumentos, medidas, t)
    const byId = new Map(insT.map(i => [i.id!, i]))
    instrumentosEn.set(t, byId)
    fijadosEn.set(t, parsearPesos(medidaDe(medidasVigentes(medidas, t, 'refuerzo'), 'refuerzo')))
    const ajustado = insT !== instrumentos
    const excluidos = criteriosExcluidos(medidas, t)
    const deT = calificaciones.filter(c =>
      // Solo números de verdad: una nota rota que llegue por una copia o por
      // otro aparato (NaN, un texto) no cuenta, en vez de dejar el área en NaN.
      c.trimestre === t && typeof c.valor === 'number' && Number.isFinite(c.valor) && !excluidos.has(c.criterio_id)
      // Un instrumento que no cuenta para este alumno no entra ni en la
      // fusión de su familia: con peso 0 un hijo contaría como 1.
      && !(ajustado && byId.has(c.instrumento_id) && byId.get(c.instrumento_id)!.peso <= 0))
    // Antes de fundir, las recuperaciones: mejoran la nota del instrumento
    // en su unidad y no entran como una actividad más.
    const fundir = (lista: Calificacion[]) =>
      fundirHijosEnFamilias(fundirUnidades(aplicarRecuperaciones(lista, insT), opciones.pesosUnidad), insT).filter(c => c.valor != null)
    const fundidas = fundir(deT)
    conValor.push(...fundidas)
    const deExamen = paraLaNotaDelInstrumento(deT)
    paraInstrumento.push(...(deExamen ? fundir(deExamen) : fundidas))
    if (deExamen) {
      for (const c of deT) {
        const n = notaDePruebaDe(c)
        if (n != null && n !== c.valor) conExamen.add(`${familiaDe.get(c.instrumento_id) ?? c.instrumento_id}:${t}`)
      }
    }
  }

  // criterio → trimestre → aportaciones
  const porCriterio = new Map<string, Map<number, { valor: number; peso: number }[]>>()
  const aportacionesPorCriterio = new Map<string, NotaCriterio['aportaciones']>()

  for (const c of conValor) {
    const ins = instrumentosEn.get(c.trimestre)?.get(c.instrumento_id)
    // El reparto propio del criterio manda sobre el peso global del
    // instrumento: un criterio de investigación puede evaluarse con prueba,
    // cuaderno y lista de control contando por igual, sin que eso obligue a
    // mover el peso de esos instrumentos en el resto del área.
    const declarado = pesoDeclarado(pesosVinculo, c.criterio_id, c.instrumento_id, c.unidad_id)
    // Lo que fija el refuerzo del alumno manda sobre todo lo demás.
    const fijado = fijadosEn.get(c.trimestre)?.get(c.instrumento_id) ?? null
    // Una nota cuyo instrumento ya no existe conserva valor histórico con peso 1
    const peso = fijado ?? declarado ?? (ins ? (ins.peso > 0 ? ins.peso : 0) : 1)
    if (peso <= 0) continue

    if (!porCriterio.has(c.criterio_id)) porCriterio.set(c.criterio_id, new Map())
    const porTrim = porCriterio.get(c.criterio_id)!
    if (!porTrim.has(c.trimestre)) porTrim.set(c.trimestre, [])
    porTrim.get(c.trimestre)!.push({ valor: c.valor!, peso })

    const aps = aportacionesPorCriterio.get(c.criterio_id) || []
    aps.push({
      instrumento_id: c.instrumento_id,
      nombre: ins?.nombre ?? '(instrumento retirado)',
      valor: c.valor!,
      peso,
      trimestre: c.trimestre,
    })
    aportacionesPorCriterio.set(c.criterio_id, aps)
  }

  const pesosTrim = parsearPesosTrimestres(pesosTrimestresJson)

  const criterios: NotaCriterio[] = [...porCriterio.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }))
    .map(([criterio_id, porTrim]) => {
      const trimestres: Record<number, number | null> = { 1: null, 2: null, 3: null }
      for (const t of TRIMESTRES) {
        trimestres[t] = ponderada(porTrim.get(t) || [])
      }
      const final = notaFinal(trimestres, pesosTrim, regla)
      return {
        criterio_id,
        trimestres,
        final,
        aportaciones: aportacionesPorCriterio.get(criterio_id) || [],
      }
    })

  // Nota de cada instrumento (ya fundidos los hijos en su familia) por
  // trimestre: la media de sus criterios con nota, ponderada por el peso del
  // criterio. Es la misma cuenta que la casilla de «Todo el curso». Un
  // examen entra en cada uno de sus criterios con la nota del examen entero
  // (`paraInstrumento`), no con la que reparte a ese criterio.
  const instrById = new Map(instrumentos.map(i => [i.id!, i]))
  // Peso del instrumento para este alumno en el trimestre: el que fija su
  // refuerzo, si lo hay; si no, el de la clase. Un instrumento retirado
  // conserva su nota con peso 1, como en el criterio.
  const pesoEn = (t: number, id: number): number => {
    const fijado = fijadosEn.get(t)?.get(id)
    if (fijado != null) return fijado
    const ins = instrumentosEn.get(t)?.get(id)
    return ins ? (ins.peso > 0 ? ins.peso : 0) : 1
  }
  const porInstrumento = new Map<number, Map<number, { valor: number; peso: number }[]>>()
  for (const c of paraInstrumento) {
    if (!porInstrumento.has(c.instrumento_id)) porInstrumento.set(c.instrumento_id, new Map())
    const porTrim = porInstrumento.get(c.instrumento_id)!
    if (!porTrim.has(c.trimestre)) porTrim.set(c.trimestre, [])
    porTrim.get(c.trimestre)!.push({ valor: c.valor!, peso: pesosCriterio.get(c.criterio_id) ?? 1 })
  }
  const notasInstrumentos: NotaInstrumento[] = [...porInstrumento.entries()]
    .sort((a, b) => (instrById.get(a[0])?.orden ?? 999) - (instrById.get(b[0])?.orden ?? 999) || a[0] - b[0])
    .map(([instrumento_id, porTrim]) => {
      const ins = instrById.get(instrumento_id)
      const trimestres: Record<number, number | null> = { 1: null, 2: null, 3: null }
      const cuenta: Record<number, number> = { 1: 0, 2: 0, 3: 0 }
      for (const t of TRIMESTRES) {
        trimestres[t] = ponderada(porTrim.get(t) || [])
        cuenta[t] = (porTrim.get(t) || []).length
      }
      // Para enseñarlo: el peso del primer trimestre con nota (con un
      // refuerzo puede cambiar de un trimestre a otro; el cálculo del área
      // usa el de cada trimestre).
      const primero = TRIMESTRES.find(t => trimestres[t] != null)
      return {
        instrumento_id,
        nombre: ins?.nombre ?? '(instrumento retirado)',
        peso: primero != null ? pesoEn(primero, instrumento_id) : (ins ? (ins.peso > 0 ? ins.peso : 0) : 1),
        pesos: { 1: pesoEn(1, instrumento_id), 2: pesoEn(2, instrumento_id), 3: pesoEn(3, instrumento_id) },
        trimestres,
        criterios: cuenta,
        ...(TRIMESTRES.some(t => conExamen.has(`${instrumento_id}:${t}`))
          ? { con_examen: { 1: conExamen.has(`${instrumento_id}:1`), 2: conExamen.has(`${instrumento_id}:2`), 3: conExamen.has(`${instrumento_id}:3`) } }
          : {}),
      }
    })

  // Nota de área por trimestre, con la regla del área. Se calcula sobre los
  // valores SIN redondear.
  //   'instrumento': media de los instrumentos ponderada por su peso en el
  //   área; un instrumento sin nota en el trimestre no cuenta.
  //   'criterio': media de los criterios ponderada por su peso.
  const trimestres: Record<number, number | null> = { 1: null, 2: null, 3: null }
  for (const t of TRIMESTRES) {
    trimestres[t] = reglaArea === 'instrumento'
      ? ponderada(
          notasInstrumentos
            .filter(i => i.trimestres[t] != null)
            .map(i => ({ valor: i.trimestres[t]!, peso: pesoEn(t, i.instrumento_id) }))
        )
      : ponderada(
          criterios
            .filter(c => c.trimestres[t] != null)
            .map(c => ({ valor: c.trimestres[t]!, peso: pesosCriterio.get(c.criterio_id) ?? 1 }))
        )
  }

  const final = notaFinal(trimestres, pesosTrim, regla)

  // Redondeo, ya solo para enseñarlo
  for (const c of criterios) {
    for (const t of TRIMESTRES) c.trimestres[t] = redondearOpcional(c.trimestres[t])
    c.final = redondearOpcional(c.final)
  }
  const trimestresRedondeados: Record<number, number | null> = { 1: null, 2: null, 3: null }
  for (const t of TRIMESTRES) trimestresRedondeados[t] = redondearOpcional(trimestres[t])
  for (const i of notasInstrumentos) for (const t of TRIMESTRES) i.trimestres[t] = redondearOpcional(i.trimestres[t])

  return {
    asignatura_id,
    trimestres: trimestresRedondeados,
    final: redondearOpcional(final),
    criterios,
    instrumentos: notasInstrumentos,
    regla_area: reglaArea,
  }
}

// ─── Competencias específicas ────────────────────────────────────────────────

export type NotaCompetencia = {
  /** Número de la competencia específica: el 2 de «CE2.3» */
  numero: string
  etiqueta: string
  trimestres: Record<number, number | null>
  final: number | null
  criterios: string[]
}

/**
 * Extrae la competencia específica de un código de criterio.
 *
 * El currículo LOMLOE numera los criterios colgando de su competencia
 * específica: CE2.3 es el tercer criterio de la competencia específica 2. Esa
 * convención se respeta en todas las comunidades, así que se puede derivar el
 * perfil competencial sin pedir nada más al servidor.
 */
export function competenciaDeCriterio(criterioId: string): string | null {
  const m = /^\s*(?:CE|CA)?\s*(\d+)\s*[.\-]/i.exec(criterioId)
  return m ? m[1] : null
}

/**
 * Agrupa las notas de criterio en el perfil por competencia específica.
 * Cada competencia pondera sus criterios por igual, salvo que la programación
 * les haya dado pesos distintos.
 */
export function perfilCompetencial(
  criterios: NotaCriterio[],
  pesosCriterio: Map<string, number> = new Map()
): NotaCompetencia[] {
  const grupos = new Map<string, NotaCriterio[]>()
  for (const c of criterios) {
    const comp = competenciaDeCriterio(c.criterio_id)
    if (!comp) continue
    const lista = grupos.get(comp) ?? []
    lista.push(c)
    grupos.set(comp, lista)
  }

  return [...grupos.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([numero, lista]) => {
      const trimestres: Record<number, number | null> = { 1: null, 2: null, 3: null }
      for (const t of TRIMESTRES) {
        trimestres[t] = ponderada(
          lista.filter(c => c.trimestres[t] != null)
               .map(c => ({ valor: c.trimestres[t]!, peso: pesosCriterio.get(c.criterio_id) ?? 1 })))
      }
      const final = ponderada(
        lista.filter(c => c.final != null)
             .map(c => ({ valor: c.final!, peso: pesosCriterio.get(c.criterio_id) ?? 1 })))
      for (const tt of TRIMESTRES) trimestres[tt] = redondearOpcional(trimestres[tt])
      return {
        numero,
        etiqueta: `Competencia específica ${numero}`,
        trimestres,
        final: redondearOpcional(final),
        criterios: lista.map(c => c.criterio_id),
      }
    })
}

// ─── Escalas LOMLOE ──────────────────────────────────────────────────────────

export type Calificativo = { sigla: string; etiqueta: string; color: string }

/** Escala cualitativa de Primaria/ESO a partir de la nota numérica. */
export function calificativo(nota: number | null | undefined): Calificativo {
  if (nota == null) return { sigla: '—', etiqueta: 'Sin datos', color: 'var(--gris-500)' }
  if (nota >= 9) return { sigla: 'SB', etiqueta: 'Sobresaliente', color: 'var(--cal-sobresaliente)' }
  if (nota >= 7) return { sigla: 'NT', etiqueta: 'Notable',       color: 'var(--cal-notable)' }
  if (nota >= 6) return { sigla: 'BI', etiqueta: 'Bien',          color: 'var(--cal-bien)' }
  if (nota >= 5) return { sigla: 'SU', etiqueta: 'Suficiente',    color: 'var(--cal-suficiente)' }
  return { sigla: 'IN', etiqueta: 'Insuficiente', color: 'var(--cal-insuficiente)' }
}

/**
 * Convierte el valor de un nivel de rúbrica a la escala 0-10, anclando la
 * escala en 0: `valor / valorMáximo × 10`.
 *
 * Con niveles 4·3·2·1 → 10 · 7,5 · 5 · 2,5.
 * Con niveles 4·3·2·1·0 → 10 · 7,5 · 5 · 2,5 · 0.
 *
 * Esto revierte a conciencia una decisión anterior. Antes se repartía de
 * extremo a extremo (`(valor − mín) / (máx − mín)`), de modo que el nivel más
 * bajo *presente* valía 0. Se hizo así porque no había otra forma de llegar al
 * cero: los niveles de la rúbrica no se podían editar y siempre eran cuatro.
 *
 * Ahora sí se pueden, así que el cero es un nivel que el docente añade cuando
 * quiere decir algo concreto —«no ejecuta», «no interviene»— y deja de ser un
 * castigo automático al escalón inferior. Un «Insuficiente» describe algo que
 * el alumno SÍ hace, y conserva su parte proporcional.
 *
 * Lo que se guarda es la nota ya convertida, así que ninguna calificación
 * puesta hasta hoy cambia de valor.
 */
export function nivelANota(valor: number, maxNivel: number): number {
  // Una rúbrica cuyo nivel más alto vale 0 no reparte nada: no hay escala.
  if (!Number.isFinite(maxNivel) || maxNivel <= 0) return 0
  const nota = (valor / maxNivel) * 10
  return Math.round(Math.max(0, Math.min(10, nota)) * 10) / 10
}

export type NivelDeRubrica = { nombre: string; valor: number }
/** El peso es opcional: una rúbrica anterior a los pesos reparte a partes iguales. */
export type IndicadorDeRubrica = { nombre: string; peso?: number }

export type NotaDeRubrica = {
  /** Null mientras no se haya marcado ningún indicador. */
  nota: number | null
  evaluados: number
  total: number
}

/**
 * Nota 0-10 de una rúbrica calificada **indicador a indicador**.
 *
 *   nota = Σ(peso × valor) ÷ Σ(peso × valorMáximo) × 10
 *
 * Antes esto no existía: el calificador pedía un único nivel para todo el
 * criterio y los indicadores de la rúbrica —lo que el docente se molesta en
 * redactar— no se leían en ningún momento. Se diseñaba una rúbrica de cinco
 * filas y se calificaba con un clic.
 *
 * Los indicadores sin marcar **no cuentan como cero**: se promedia solo sobre
 * lo observado. Un criterio que se evalúa a medias, porque la sesión se quedó
 * corta, no debe hundir la nota; por eso se devuelve también cuántos van.
 */
export function notaDeRubrica(
  indicadores: IndicadorDeRubrica[],
  niveles: NivelDeRubrica[],
  /** nombre del indicador → valor del nivel marcado */
  elegido: Record<string, number>,
): NotaDeRubrica {
  const total = indicadores.length
  const valorMax = niveles.length ? Math.max(...niveles.map(n => n.valor)) : 0
  if (!Number.isFinite(valorMax) || valorMax <= 0) return { nota: null, evaluados: 0, total }

  // Sin pesos declarados se reparte a partes iguales. Da igual el número que
  // se use mientras sea el mismo para todos: la fórmula normaliza.
  const pesoPorDefecto = total > 0 ? 100 / total : 0

  let suma = 0
  let pesos = 0
  let evaluados = 0
  for (const ind of indicadores) {
    const valor = elegido[ind.nombre]
    if (typeof valor !== 'number') continue
    const peso = typeof ind.peso === 'number' && ind.peso > 0 ? ind.peso : pesoPorDefecto
    suma += peso * valor
    pesos += peso
    evaluados++
  }

  if (evaluados === 0 || pesos <= 0) return { nota: null, evaluados: 0, total }
  const nota = (suma / (pesos * valorMax)) * 10
  return {
    nota: Math.round(Math.max(0, Math.min(10, nota)) * 10) / 10,
    evaluados,
    total,
  }
}

/**
 * Reparte 100 entre los indicadores dejando la suma exacta.
 *
 * Con tres indicadores salen 33,3 y el total daría 99,9: el resto se le da al
 * primero, que es lo que hace que el aviso de «suma 100» no mienta por un
 * decimal de redondeo.
 */
export function pesosAPartesIguales(n: number): number[] {
  if (n <= 0) return []
  const base = Math.floor((100 / n) * 10) / 10
  const pesos = Array(n).fill(base)
  const resto = Math.round((100 - base * n) * 10) / 10
  pesos[0] = Math.round((pesos[0] + resto) * 10) / 10
  return pesos
}

/**
 * Reparto en porcentajes enteros, con suma exacta 100, de los pesos de los
 * hijos de una familia. Es lo que se enseña en todas partes: el docente
 * piensa «el examen es el 60 % de la prueba escrita», no «pesa 3 frente a 2».
 *
 * Un peso sin declarar (0 o negativo) vale 1, como en `pesoEnFamilia`. El
 * resto del redondeo va a las fracciones mayores, para que 1 · 1 · 1 salga
 * 34 · 33 · 33 y no 33 · 33 · 33.
 */
export function porcentajesEnFamilia(pesos: number[]): number[] {
  if (pesos.length === 0) return []
  const limpios = pesos.map(p => (p > 0 ? p : 1))
  const suma = limpios.reduce((a, b) => a + b, 0)
  const exactos = limpios.map(p => (p / suma) * 100)
  const enteros = exactos.map(Math.floor)
  let resto = 100 - enteros.reduce((a, b) => a + b, 0)
  const porFraccion = exactos.map((v, i) => ({ i, f: v - Math.floor(v) })).sort((a, b) => b.f - a.f || a.i - b.i)
  for (const { i } of porFraccion) { if (resto <= 0) break; enteros[i]++; resto-- }
  return enteros
}

/**
 * Los pesos de todos los hijos cuando el docente fija el porcentaje de uno.
 * El que se toca se queda con lo pedido y los demás se reparten el resto
 * guardando la proporción que ya tenían. Devuelve pesos que son porcentajes
 * (suman 100), para que lo guardado y lo enseñado sean el mismo número.
 *
 * Ninguno baja de 1: un hijo con 0 contaría como 1 en el cálculo y el
 * reparto mentiría.
 */
export function pesosAlFijarPorcentaje(pesos: number[], indice: number, porcentaje: number): number[] {
  const n = pesos.length
  if (n === 0 || indice < 0 || indice >= n) return pesos.slice()
  if (n === 1) return [100]
  const fijado = Math.min(100 - (n - 1), Math.max(1, Math.round(porcentaje)))
  const otros = pesos.filter((_, i) => i !== indice)
  const reparto = porcentajesEnFamilia(otros).map(v => (v * (100 - fijado)) / 100)
  // Mismo redondeo con suma exacta que arriba, pero sobre el resto.
  const enteros = reparto.map(v => Math.max(1, Math.floor(v)))
  let resto = (100 - fijado) - enteros.reduce((a, b) => a + b, 0)
  const porFraccion = reparto.map((v, i) => ({ i, f: v - Math.floor(v) })).sort((a, b) => b.f - a.f || a.i - b.i)
  for (const { i } of porFraccion) { if (resto <= 0) break; enteros[i]++; resto-- }
  // Si al forzar el mínimo de 1 se pasó, se quita del mayor.
  while (resto < 0) { const k = enteros.indexOf(Math.max(...enteros)); if (enteros[k] <= 1) break; enteros[k]--; resto++ }
  const resultado: number[] = []
  let j = 0
  for (let i = 0; i < n; i++) resultado.push(i === indice ? fijado : enteros[j++])
  return resultado
}
