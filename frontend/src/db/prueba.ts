/**
 * Prueba escrita con preguntas: definición y cálculo de la nota.
 *
 * Hasta ahora una prueba escrita era un instrumento sin estructura: el docente
 * corregía en papel, sumaba aparte y tecleaba un número del 0 al 10. Aquí el
 * examen se define una vez —tipo, preguntas y lo que vale cada una— y al
 * corregir se anota cada pregunta: la nota sale sola y queda guardado de dónde
 * viene.
 *
 * Puro: ni base de datos ni pantalla. Lo que se guarda por alumno son las
 * respuestas (`Calificacion.niveles_rubrica`, pregunta → número) y la nota ya
 * calculada, igual que con las rúbricas.
 */

/**
 * - `puntos`: cada pregunta vale unos puntos y se anota cuántos saca (con decimales).
 * - `test`: cada pregunta es acierto, fallo o en blanco; el fallo puede restar.
 * - `niveles`: cada pregunta se valora con una escala propia del examen.
 */
export type TipoPrueba = 'puntos' | 'test' | 'niveles'

/**
 * - `unica`: el examen da una nota, que va a todos los criterios que evalúa.
 * - `criterios`: cada pregunta dice qué criterio evalúa y cada criterio recibe
 *   la nota de sus preguntas. Una pregunta sin criterio cuenta para todos los
 *   criterios que el examen nombra.
 */
export type RepartoPrueba = 'unica' | 'criterios'

export interface PreguntaPrueba {
  /** Estable: es la clave de las respuestas guardadas. No se reutiliza al borrar. */
  id: string
  enunciado: string
  /** Lo que vale la pregunta, en puntos del examen. */
  max: number
  criterio_id?: string | null
  /**
   * Unidad a la que pertenece la pregunta, en un examen que cuenta en varias
   * (`unidades_vinculadas`): un examen de la UD1 y la UD2 pone en cada unidad
   * la nota de SUS preguntas, y un alumno puede suspender una y aprobar la
   * otra. Sin unidad, la pregunta cuenta en todas (decisión de Luis, nov
   * 2026), como una sin criterio cuenta para todos. Opcional y sin índice,
   * dentro del JSON del examen. Un aparato sin actualizar la ignora al leer
   * y la BORRA si vuelve a guardar el examen: hay que actualizar todos.
   */
  unidad_id?: number | null
  /**
   * Aspecto o bloque que trabaja la pregunta («Ríos», «Comprensión»,
   * «Cálculo»), texto libre del docente. No cuenta para la nota: sirve al
   * informe de la prueba para decir QUÉ falla la clase, más fino que el
   * criterio. Opcional y sin índice: va dentro del JSON del examen.
   */
  aspecto?: string | null
  /**
   * Solo de paso, al importar: lo que el fichero dice de la unidad de la
   * pregunta («UD1», «A nosa saúde»). `casarUnidades` lo convierte en
   * `unidad_id` y lo quita; nunca se guarda.
   */
  unidad_texto?: string
  /**
   * La planilla de corrección de la pregunta, para tenerla delante al
   * corregir: `clave` es la respuesta correcta («1-d · 2-e · 3-a», «meridiano
   * de Greenwich») y `correccion` cómo se reparten los puntos («completo 0,25 ·
   * parcial 0,1 · incorrecto 0»). Texto libre, sin índice, dentro del JSON
   * del examen; no cuentan para la nota: la nota la pone el docente mirándolas.
   */
  clave?: string | null
  correccion?: string | null
  /**
   * Solo `puntos`: los niveles de corrección de la pregunta, de más a menos
   * puntos («1 pt · las tres partes bien situadas», «0,75 pt · tres de los
   * cuatro elementos»). El corrector los enseña como botones: pulsar uno pone
   * esos puntos. Texto libre dentro del JSON del examen; una pregunta de
   * respuesta cerrada no los trae y el corrector deduce los escalones del
   * reparto (`escalonesDePregunta`).
   */
  niveles?: NivelCorreccion[]
  /** Notas de corrección: qué se admite y qué no («admítese "sangue" en C»). */
  notas?: string | null
  /**
   * Solo `test`: las opciones entre las que elige el alumno, en orden (A, B,
   * C…). Con ellas el examen se puede imprimir y corregir por cámara.
   */
  opciones?: string[]
  /** Solo `test`: índice de la opción correcta en `opciones`. Sin ella no hay clave. */
  correcta?: number | null
}

/** Letras de las opciones de un test, en el orden de `opciones`. */
export const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export const MAX_OPCIONES = LETRAS.length

export interface NivelPrueba { nombre: string; valor: number }
/** Un nivel de corrección de una pregunta de puntos: lo que vale y cómo se reconoce. */
export interface NivelCorreccion { puntos: number; texto: string }

export interface PruebaDef {
  titulo: string
  tipo: TipoPrueba
  reparto: RepartoPrueba
  preguntas: PreguntaPrueba[]
  /** Solo `test`: parte del valor de la pregunta que resta un fallo (0,25 = un cuarto). */
  penalizacion?: number
  /** Solo `niveles`: la escala con la que se valora cada pregunta. */
  escala?: NivelPrueba[]
  /**
   * Otras unidades en las que este examen también cuenta: un examen de la
   * UD2 que recoge lo de la UD1 pone la misma nota en las dos, cada una con
   * los criterios que el instrumento evalúa allí. Solo en un examen de una
   * unidad (nunca en el general) y nunca incluye la suya. Va dentro del JSON,
   * sin índice ni cambio de esquema; una versión anterior lo ignora.
   */
  unidades_vinculadas?: number[]
  /**
   * El examen salió de una IA (generado o volcado por ella), aunque el docente
   * lo haya retocado después. Marca legible por máquina del AI Act (art. 50.2):
   * viaja en el JSON exportado y en el banco. Dentro del JSON, sin esquema.
   */
  generada_ia?: boolean
}

/** Respuesta en un test. En blanco no suma ni resta. */
export const ACIERTO = 1
export const FALLO = -1
export const EN_BLANCO = 0

/**
 * La pregunta NO CUENTA para este alumno: ni suma puntos ni entra en el
 * máximo, y su nota sale de las demás. Va en las respuestas del alumno, como
 * cualquier otra marca (`niveles_rubrica`, sin esquema nuevo), con un valor
 * que ninguna corrección puede dar.
 *
 * Luis (dic 2026): parte del alumnado había contestado en el examen de la UD1
 * preguntas que se vuelven a evaluar en el de la UD2, y quería que a esos
 * alumnos el primero les contase solo con las que les deja. «Sin anotar»
 * sigue valiendo cero; esto es otra cosa y se marca a propósito.
 *
 * Un aparato sin actualizar no conoce la marca: la lee como un cero (o un
 * fallo en un test) y, si vuelve a corregir a ese alumno, recalcula así.
 */
export const NO_CUENTA = -9999
export const esExenta = (respuesta: number | null | undefined): boolean => respuesta === NO_CUENTA

/**
 * Las respuestas de un alumno con esas preguntas marcadas como «no cuenta».
 * La marca ocupa el sitio de lo anotado: lo que tuviera en ellas se pierde.
 */
export function conExentas(respuestas: Record<string, number>, preguntas: string[]): Record<string, number> {
  return { ...respuestas, ...Object.fromEntries(preguntas.map(id => [id, NO_CUENTA])) }
}

/** Esas preguntas vuelven a contar donde estaban marcadas: quedan sin anotar (cero). Lo anotado no se toca. */
export function sinMarcaDeExenta(respuestas: Record<string, number>, preguntas: string[]): Record<string, number> {
  const fuera = new Set(preguntas)
  return Object.fromEntries(Object.entries(respuestas).filter(([id, v]) => !(fuera.has(id) && v === NO_CUENTA)))
}

/** El examen tal como cuenta para un alumno: sin las preguntas que no le cuentan. */
export function sinExentas(def: PruebaDef, respuestas: Record<string, number> | null | undefined): PruebaDef {
  const r = respuestas ?? {}
  if (!def.preguntas.some(p => esExenta(r[p.id]))) return def
  return { ...def, preguntas: def.preguntas.filter(p => !esExenta(r[p.id])) }
}

export const ESCALA_POR_DEFECTO: NivelPrueba[] = [
  { nombre: 'Correcta', valor: 2 },
  { nombre: 'Parcial', valor: 1 },
  { nombre: 'Incorrecta o en blanco', valor: 0 },
]

export const TIPOS_PRUEBA: { valor: TipoPrueba; nombre: string; explicacion: string }[] = [
  { valor: 'puntos', nombre: 'Puntos por pregunta', explicacion: 'Cada pregunta vale unos puntos y anotas cuántos saca, con decimales.' },
  { valor: 'test', nombre: 'Test', explicacion: 'Cada pregunta es acierto, fallo o en blanco. El fallo puede restar.' },
  { valor: 'niveles', nombre: 'Preguntas por niveles', explicacion: 'Cada pregunta se valora con una escala propia del examen: correcta, parcial…' },
]

const redondear2 = (n: number) => Math.round(n * 100) / 100

/** Id nuevo para una pregunta: el siguiente número libre, para no pisar respuestas ya guardadas. */
export function idDePreguntaNueva(preguntas: PreguntaPrueba[]): string {
  const usados = preguntas.map(p => Number(/^p(\d+)$/.exec(p.id)?.[1] ?? 0))
  return `p${Math.max(0, ...usados) + 1}`
}

/** N preguntas iguales que suman `total` puntos: el punto de partida habitual. */
export function preguntasIguales(n: number, total: number): PreguntaPrueba[] {
  const cuantas = Math.max(1, Math.min(200, Math.round(n)))
  const max = redondear2(total / cuantas)
  return Array.from({ length: cuantas }, (_, i) => ({ id: `p${i + 1}`, enunciado: '', max, criterio_id: null }))
}

export function pruebaVacia(titulo = 'Prueba escrita'): PruebaDef {
  return { titulo, tipo: 'puntos', reparto: 'unica', preguntas: preguntasIguales(10, 10) }
}

/**
 * Deja una definición en condiciones, venga de un fichero, de otra versión o
 * de la sincronización: ids únicos, puntos positivos, y cada tipo con lo suyo.
 */
export function normalizarPrueba(d: Partial<PruebaDef> | null | undefined): PruebaDef {
  const tipo: TipoPrueba = d?.tipo === 'test' || d?.tipo === 'niveles' ? d.tipo : 'puntos'
  const crudas = Array.isArray(d?.preguntas) ? d!.preguntas! : []
  // Un id que falta o está repetido se sustituye por uno libre, sin quitarle
  // el suyo a ninguna pregunta que venga detrás.
  const reservados = new Set(crudas.map(p => p?.id).filter((id): id is string => typeof id === 'string' && !!id))
  const vistos = new Set<string>()
  let n = 0
  const idLibre = () => { do { n++ } while (reservados.has(`p${n}`) || vistos.has(`p${n}`)); return `p${n}` }
  const preguntas: PreguntaPrueba[] = []
  for (const p of crudas) {
    const id = typeof p?.id === 'string' && p.id && !vistos.has(p.id) ? p.id : idLibre()
    vistos.add(id)
    const max = Number(p?.max)
    // Las opciones solo tienen sentido en un test; en otro tipo se descartan
    // para que un examen de puntos no arrastre una clave que nadie ve.
    const opciones = tipo === 'test' && Array.isArray(p?.opciones)
      ? p.opciones.slice(0, MAX_OPCIONES).map(o => String(o ?? '').trim())
      : []
    // `null` no es «la primera»: Number(null) da 0 y pondría correcta donde no la hay.
    const correcta = p?.correcta == null ? NaN : Number(p.correcta)
    const unidadPregunta = p?.unidad_id == null ? NaN : Number(p.unidad_id)
    const aspecto = typeof p?.aspecto === 'string' ? p.aspecto.replace(/\s+/g, ' ').trim() : ''
    const unidadTexto = typeof p?.unidad_texto === 'string' ? p.unidad_texto.replace(/\s+/g, ' ').trim() : ''
    const clave = typeof p?.clave === 'string' ? p.clave.replace(/\s+/g, ' ').trim() : ''
    const correccion = typeof p?.correccion === 'string' ? p.correccion.replace(/\s+/g, ' ').trim() : ''
    const notas = typeof p?.notas === 'string' ? p.notas.replace(/\s+/g, ' ').trim() : ''
    const maxLimpio = Number.isFinite(max) && max > 0 ? redondear2(max) : 1
    // Los niveles solo tienen sentido con puntos; se ordenan de más a menos y
    // ninguno puede valer más que la pregunta.
    const niveles: NivelCorreccion[] = tipo === 'puntos' && Array.isArray(p?.niveles)
      ? p.niveles
        .map((n: any) => ({ puntos: Number(n?.puntos), texto: String(n?.texto ?? '').replace(/\s+/g, ' ').trim() }))
        .filter((n: NivelCorreccion) => Number.isFinite(n.puntos) && n.puntos >= 0 && n.puntos <= maxLimpio)
        .map((n: NivelCorreccion) => ({ ...n, puntos: redondear2(n.puntos) }))
        .sort((a: NivelCorreccion, b: NivelCorreccion) => b.puntos - a.puntos)
      : []
    preguntas.push({
      id,
      enunciado: String(p?.enunciado ?? '').trim(),
      max: maxLimpio,
      criterio_id: typeof p?.criterio_id === 'string' && p.criterio_id.trim() ? p.criterio_id.trim() : null,
      ...(Number.isInteger(unidadPregunta) && unidadPregunta > 0 ? { unidad_id: unidadPregunta } : {}),
      ...(aspecto ? { aspecto } : {}),
      ...(unidadTexto ? { unidad_texto: unidadTexto } : {}),
      ...(clave ? { clave } : {}),
      ...(correccion ? { correccion } : {}),
      ...(niveles.length ? { niveles } : {}),
      ...(notas ? { notas } : {}),
      ...(opciones.length ? { opciones } : {}),
      ...(opciones.length && Number.isInteger(correcta) && correcta >= 0 && correcta < opciones.length ? { correcta } : {}),
    })
  }
  const pen = Number(d?.penalizacion)
  const vinculadas = [...new Set((Array.isArray(d?.unidades_vinculadas) ? d!.unidades_vinculadas! : [])
    .map(u => Number(u)).filter(u => Number.isInteger(u) && u > 0))]
  const escala = (Array.isArray(d?.escala) ? d!.escala! : [])
    .filter(n => n && String(n.nombre ?? '').trim() && Number.isFinite(Number(n.valor)))
    .map(n => ({ nombre: String(n.nombre).trim(), valor: Number(n.valor) }))
  return {
    titulo: String(d?.titulo ?? '').trim() || 'Prueba escrita',
    tipo,
    reparto: d?.reparto === 'criterios' ? 'criterios' : 'unica',
    preguntas,
    ...(tipo === 'test' ? { penalizacion: Number.isFinite(pen) && pen > 0 ? Math.min(1, pen) : 0 } : {}),
    ...(tipo === 'niveles' ? { escala: escala.some(n => n.valor > 0) ? escala : ESCALA_POR_DEFECTO } : {}),
    ...(vinculadas.length ? { unidades_vinculadas: vinculadas } : {}),
    ...(d?.generada_ia === true ? { generada_ia: true } : {}),
  }
}

/** ¿Alguna pregunta dice de qué unidad es? Sin eso, el examen da la misma nota en todas. */
export function tieneUnidadesPorPregunta(def: PruebaDef): boolean {
  return def.preguntas.some(p => p.unidad_id != null)
}

/**
 * El examen tal como cuenta en una unidad: sus preguntas y las que no dicen
 * unidad. Es lo que se le pasa a `notaDePrueba` para la nota de esa unidad;
 * las respuestas no se tocan (se guardan enteras en todas). Sin unidad, o sin
 * ninguna pregunta etiquetada, es el examen entero: lo de siempre.
 */
export function pruebaDeUnidad(def: PruebaDef, unidad_id: number | null | undefined): PruebaDef {
  if (!unidad_id || !tieneUnidadesPorPregunta(def)) return def
  return { ...def, preguntas: def.preguntas.filter(p => p.unidad_id == null || p.unidad_id === unidad_id) }
}

/**
 * Quita de las preguntas las unidades que no son del examen (`validas`): la
 * de una unidad que se desvinculó, o las de otra clase en un examen del banco.
 */
export function sinUnidadesAjenas(def: PruebaDef, validas: number[]): PruebaDef {
  if (!tieneUnidadesPorPregunta(def) && !def.preguntas.some(p => p.unidad_texto)) return def
  const ok = new Set(validas)
  return {
    ...def,
    preguntas: def.preguntas.map(p => {
      // El texto de paso de una importación no se guarda nunca.
      const { unidad_texto: _texto, ...q } = p
      if (q.unidad_id == null || ok.has(q.unidad_id)) return q
      const { unidad_id: _fuera, ...resto } = q
      return resto
    }),
  }
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** El número de unidad que lleva escrito un texto: «UD2», «Unidad 2», «2», «2. Os ríos». */
function numeroDeUnidad(texto: string): number | null {
  const t = sinTildes(texto)
  const m = t.match(/^(?:ud|unidad|unidade|u)?\s*0*(\d{1,2})\b/) ?? t.match(/\b(?:ud|unidad|unidade)\s*0*(\d{1,2})\b/)
  return m ? Number(m[1]) : null
}

/** La unidad que nombra un texto, entre las del área: por nombre y, si no, por el número escrito. Nunca por orden. */
export function unidadDeTexto(texto: string, unidades: { id: number; nombre: string }[]): number | null {
  const t = sinTildes(texto)
  if (!t) return null
  const exacta = unidades.filter(u => sinTildes(u.nombre) === t)
  if (exacta.length === 1) return exacta[0].id
  // Solo un número («UD2», «2»): la unidad que lo lleva escrito en su nombre.
  if (/^(?:ud|unidad|unidade|u)?\s*\d{1,2}$/.test(t)) {
    const n = numeroDeUnidad(t)
    const porNumero = unidades.filter(u => numeroDeUnidad(u.nombre) === n)
    return porNumero.length === 1 ? porNumero[0].id : null
  }
  // Un trozo del nombre, si solo cabe en una.
  if (t.length >= 4) {
    const contiene = unidades.filter(u => { const n = sinTildes(u.nombre); return n.includes(t) || t.includes(n) })
    if (contiene.length === 1) return contiene[0].id
  }
  return null
}

export interface UnidadesCasadas {
  def: PruebaDef
  /** Unidades que el fichero nombra y el examen aún no vinculaba: quedan vinculadas. */
  vinculadas: number[]
  /** Textos de unidad que no casan con ninguna del área: esas preguntas cuentan en todas. */
  sinCasar: string[]
}

/**
 * Convierte la unidad escrita en un fichero (`unidad_texto`) en la unidad
 * del área. Una pregunta de otra unidad que no es la del examen la deja
 * vinculada: sin eso la etiqueta no valdría para nada. El examen general
 * (sin unidad) no reparte, así que ahí el texto solo se quita. Los
 * `unidad_id` que no son del área (un JSON de otra clase) también se quitan.
 */
export function casarUnidades(def: PruebaDef, unidades: { id: number; nombre: string }[], propia: number | null): UnidadesCasadas {
  const delArea = new Set(unidades.map(u => u.id))
  const yaVinculadas = new Set(unidadesDelExamen(propia, def))
  const vinculadas: number[] = []
  const sinCasar: string[] = []
  const preguntas = def.preguntas.map(p => {
    const { unidad_texto, ...q } = p
    if (q.unidad_id != null && !delArea.has(q.unidad_id)) delete q.unidad_id
    if (!unidad_texto || propia == null) return q
    const id = unidadDeTexto(unidad_texto, unidades)
    if (id == null) { if (!sinCasar.includes(unidad_texto)) sinCasar.push(unidad_texto); return q }
    if (!yaVinculadas.has(id)) { yaVinculadas.add(id); vinculadas.push(id) }
    return { ...q, unidad_id: id }
  })
  const todas = [...(def.unidades_vinculadas ?? []).filter(u => delArea.has(u) && u !== propia), ...vinculadas]
  const { unidades_vinculadas: _antes, ...resto } = def
  return { def: { ...resto, preguntas, ...(todas.length ? { unidades_vinculadas: todas } : {}) }, vinculadas, sinCasar }
}

/**
 * Unidades en las que corrige un examen: la suya y las vinculadas. El general
 * (sin unidad) no vincula nada: ya vale para todas por separado.
 */
export function unidadesDelExamen(unidad_id: number | null, def: PruebaDef): number[] {
  if (unidad_id == null) return []
  return [unidad_id, ...(def.unidades_vinculadas ?? []).filter(u => u !== unidad_id)]
}

// ─── Qué examen toca en cada unidad, y de qué examen es cada corrección ─────

/** Un examen guardado, con lo justo para saber dónde está y cuál es. */
export type ExamenEnSuSitio = {
  id: number
  /** Unidad del examen, o null si es el general del instrumento. */
  unidad_id: number | null
  def: PruebaDef
  /** Sello de la última modificación de su ficha. */
  actualizado?: string
}

/** Por qué camino llega un examen a una unidad. */
export type ViaExamen = 'propio' | 'vinculado' | 'general'

/**
 * De varios exámenes vivos en la MISMA plaza (dos aparatos que crearon uno
 * cada uno antes de sincronizar), el que cuenta: el más reciente y, a
 * igualdad, el de menor id. La misma regla que con las notas duplicadas,
 * para que todos los aparatos elijan el mismo.
 */
export function elQueCuenta<T extends ExamenEnSuSitio>(lista: T[]): T | undefined {
  let mejor: T | undefined
  for (const p of lista) {
    if (!mejor) { mejor = p; continue }
    const a = p.actualizado ?? '', b = mejor.actualizado ?? ''
    if (a > b || (a === b && p.id < mejor.id)) mejor = p
  }
  return mejor
}

/**
 * El examen con el que se corrige en una unidad, de entre los de UN
 * instrumento: el suyo; si no, el de otra unidad que la vincula
 * (`unidades_vinculadas`; si son varios, el de menor id); si no, el general.
 * Sin unidad («Todo el curso»), solo el general.
 *
 * Es la ÚNICA regla: la usan el corrector, la matriz, el editor y la cuenta
 * de correcciones. Antes cada uno tenía la suya y el editor ignoraba el
 * vínculo (auditoría de nov 2026).
 */
export function resolverExamen<T extends ExamenEnSuSitio>(
  todas: T[], unidad_id: number | null | undefined,
): { prueba: T; via: ViaExamen } | null {
  const enPlaza = (u: number | null) => elQueCuenta(todas.filter(p => (p.unidad_id ?? null) === u))
  if (unidad_id != null) {
    const propio = enPlaza(unidad_id)
    if (propio) return { prueba: propio, via: 'propio' }
    const plazas = [...new Set(todas.filter(p => p.unidad_id != null).map(p => p.unidad_id!))]
    const vinculado = plazas.map(u => enPlaza(u)!)
      .filter(p => unidadesDelExamen(p.unidad_id, p.def).includes(unidad_id))
      .sort((a, b) => a.id - b.id)[0]
    if (vinculado) return { prueba: vinculado, via: 'vinculado' }
  }
  const general = enPlaza(null)
  return general ? { prueba: general, via: 'general' } : null
}

/**
 * ¿Lo anotado en una casilla es de ESTE examen? Cada corrección guarda el id
 * del examen con el que se hizo (`Calificacion.prueba_id`). Las de antes de
 * que eso existiera no lo traen y se dan por buenas para el examen que ocupe
 * su sitio, que es lo que pasaba siempre; cuando un examen deja su sitio se
 * les anota el suyo para que el siguiente no las tome por propias.
 */
export function esDeEsteExamen(c: { prueba_id?: number | null }, prueba_id: number): boolean {
  return c.prueba_id == null || c.prueba_id === prueba_id
}

/**
 * Lo que anota una marca en un test con clave: la letra marcada contra la
 * correcta. `null` es dejar la pregunta en blanco. Así la corrección por
 * cámara y la de a mano guardan exactamente lo mismo (`ACIERTO`, `FALLO`,
 * `EN_BLANCO`) y la nota sale por el mismo camino.
 */
export function respuestaDeMarca(p: PreguntaPrueba, marcada: number | null | undefined): number {
  if (marcada == null) return EN_BLANCO
  if (p.correcta == null) throw new Error(`La pregunta «${p.enunciado || p.id}» no tiene opción correcta.`)
  return marcada === p.correcta ? ACIERTO : FALLO
}

/** Un test con opciones y correcta en todas sus preguntas: se puede imprimir y corregir por cámara. */
/**
 * Los puntos que se pueden poner de un toque en una pregunta de puntos, de
 * más a menos. Con niveles de corrección son los suyos; sin ellos se deducen
 * del reparto («0,25 por cada acerto», «0,1 por acerto»): el escalón es la
 * cifra más pequeña del texto que divide el máximo en partes iguales, hasta
 * diez. Si no hay forma de saberlo, nada: queda la casilla de teclear.
 */
export function escalonesDePregunta(p: PreguntaPrueba): number[] {
  if (p.niveles?.length) {
    return [...new Set(p.niveles.map(n => n.puntos))].sort((a, b) => b - a)
  }
  const cifras = ((p.correccion ?? '').match(/\d+(?:[.,]\d+)?/g) ?? []).map(c => Number(c.replace(',', '.')))
  // Apartados con valor propio («a) 0,3 · b) 0,3 · c) 0,4»): si suman el
  // máximo, se puede poner cualquier combinación de ellos.
  const partes = cifras.filter(n => n > 0 && n < p.max)
  if (partes.length >= 2 && partes.length <= 6 && Math.abs(partes.reduce((a, b) => a + b, 0) - p.max) < 0.001) {
    let sumas = new Set<number>([0])
    for (const parte of partes) sumas = new Set([...sumas, ...[...sumas].map(x => redondear2(x + parte))])
    return [...sumas].sort((a, b) => b - a)
  }
  const paso = cifras
    .filter(n => n > 0 && n < p.max && Math.abs(Math.round(p.max / n) - p.max / n) < 0.001 && Math.round(p.max / n) <= 10)
    .sort((a, b) => a - b)[0]
  if (!paso) return []
  const n = Math.round(p.max / paso)
  return Array.from({ length: n + 1 }, (_, i) => redondear2(p.max - i * paso))
}

export function tieneClave(def: PruebaDef): boolean {
  return def.tipo === 'test' && def.preguntas.length > 0
    && def.preguntas.every(p => (p.opciones?.length ?? 0) >= 2 && p.correcta != null)
}

/** Las preguntas de un test a las que les falta algo para tener clave. */
export function preguntasSinClave(def: PruebaDef): number[] {
  if (def.tipo !== 'test') return []
  return def.preguntas.map((p, i) => ((p.opciones?.length ?? 0) >= 2 && p.correcta != null) ? -1 : i).filter(i => i >= 0)
}

/** Suma de lo que valen las preguntas: la escala del propio examen (10, 20, 100…). */
export function puntosTotales(def: PruebaDef): number {
  return redondear2(def.preguntas.reduce((t, p) => t + p.max, 0))
}

/**
 * Puntos que saca el alumno en una pregunta, según el tipo de examen.
 * `respuesta` sin definir es una pregunta todavía sin anotar: vale 0.
 */
export function puntosDePregunta(def: PruebaDef, p: PreguntaPrueba, respuesta: number | undefined): number {
  if (typeof respuesta !== 'number' || !Number.isFinite(respuesta) || esExenta(respuesta)) return 0
  if (def.tipo === 'test') {
    if (respuesta > 0) return p.max
    if (respuesta < 0) return -(def.penalizacion ?? 0) * p.max
    return 0
  }
  if (def.tipo === 'niveles') {
    const tope = Math.max(0, ...(def.escala ?? []).map(n => n.valor))
    if (tope <= 0) return 0
    return p.max * Math.max(0, Math.min(1, respuesta / tope))
  }
  return Math.max(0, Math.min(p.max, respuesta))
}

/**
 * El texto del nivel que el docente marcó en una pregunta, para los informes:
 * el nivel de corrección (rúbrica de la pregunta), el de la escala del examen
 * o acierto/fallo en un test. Null si no se anotó o si se puso una cifra que
 * no es ningún nivel. Solo lee: la nota sigue saliendo de `puntosDePregunta`.
 */
export function nivelAlcanzado(def: PruebaDef, p: PreguntaPrueba, respuesta: number | undefined): string | null {
  if (typeof respuesta !== 'number' || !Number.isFinite(respuesta) || esExenta(respuesta)) return null
  if (def.tipo === 'test') return respuesta > 0 ? 'Correcta' : respuesta < 0 ? 'Incorrecta' : 'En blanco'
  if (def.tipo === 'niveles') return (def.escala ?? ESCALA_POR_DEFECTO).find(n => Math.abs(n.valor - respuesta) < 1e-6)?.nombre ?? null
  return p.niveles?.find(n => Math.abs(n.puntos - respuesta) < 1e-6)?.texto || null
}

export type ResultadoPrueba = {
  /** Nota 0-10 del examen entero. Null mientras no se haya anotado ninguna pregunta. */
  nota: number | null
  obtenido: number
  maximo: number
  anotadas: number
  /** Preguntas que cuentan para este alumno (sin las exentas). */
  total: number
  /** Preguntas que no le cuentan (`NO_CUENTA`). */
  exentas: number
  /** Criterio → nota 0-10 que le toca. Solo los criterios de destino que reciben alguna pregunta. */
  porCriterio: Record<string, number | null>
}

/**
 * Nota del examen y lo que le toca a cada criterio.
 *
 *   nota = puntos obtenidos ÷ puntos posibles × 10
 *
 * Una pregunta sin anotar cuenta como cero —al revés que un indicador de
 * rúbrica sin marcar—: en un examen, lo que no está contestado no puntúa. Por
 * eso se devuelve también cuántas van anotadas: a medio corregir, la nota es
 * provisional y hay que poder verlo.
 *
 * En un test la suma puede salir negativa por las penalizaciones; la nota no
 * baja de 0.
 *
 * `criteriosDestino` son los criterios que el instrumento evalúa según la
 * programación. Un criterio que aparece en una pregunta pero no está ahí no
 * recibe nota: la programación manda.
 */
export function notaDePrueba(
  def: PruebaDef,
  respuestas: Record<string, number> | null | undefined,
  criteriosDestino: string[],
): ResultadoPrueba {
  const r = respuestas ?? {}
  const a10 = (obtenido: number, maximo: number) =>
    maximo > 0 ? redondear2(Math.max(0, Math.min(1, obtenido / maximo)) * 10) : null

  // Las preguntas que no cuentan para este alumno (`NO_CUENTA`) salen del
  // examen entero: ni puntos, ni máximo, ni «anotadas».
  const preguntas = def.preguntas.filter(p => !esExenta(r[p.id]))
  const exentas = def.preguntas.length - preguntas.length
  let obtenido = 0, maximo = 0, anotadas = 0
  for (const p of preguntas) {
    maximo += p.max
    obtenido += puntosDePregunta(def, p, r[p.id])
    if (typeof r[p.id] === 'number') anotadas++
  }
  const nota = anotadas > 0 ? a10(obtenido, maximo) : null

  // Criterios que alguna pregunta nombra. Si ninguna nombra ninguno, el
  // reparto por criterios no tiene con qué repartir y el examen da nota única.
  const nombrados = new Set(def.preguntas.map(p => p.criterio_id).filter(Boolean))
  const unica = def.reparto === 'unica' || nombrados.size === 0

  const porCriterio: Record<string, number | null> = {}
  for (const criterio of criteriosDestino) {
    if (unica) { porCriterio[criterio] = nota; continue }
    // Un criterio que ninguna pregunta nombra no recibe nota: las preguntas
    // comunes («Presentación») acompañan a los criterios del examen, no
    // califican por sí solas a los que el examen no toca.
    if (!nombrados.has(criterio)) continue
    // Si a este alumno no le cuenta ninguna de las preguntas que nombran el
    // criterio, el examen no se lo evalúa: queda sin nota, no con la de las
    // preguntas comunes.
    if (exentas && !preguntas.some(p => p.criterio_id === criterio)) { porCriterio[criterio] = null; continue }
    let o = 0, m = 0
    for (const p of preguntas) {
      if (p.criterio_id && p.criterio_id !== criterio) continue
      m += p.max
      o += puntosDePregunta(def, p, r[p.id])
    }
    porCriterio[criterio] = anotadas > 0 ? a10(o, m) : null
  }

  return { nota, obtenido: redondear2(obtenido), maximo: redondear2(maximo), anotadas, total: preguntas.length, exentas, porCriterio }
}

/**
 * La nota del examen entero que le toca anotar a cada casilla de UNA
 * corrección ya hecha (un alumno, un trimestre, una unidad): criterio → nota
 * del examen en esa unidad. Puro.
 *
 * Es para las correcciones anteriores a que la casilla guardase la nota de
 * su examen (`Calificacion.nota_prueba`) y para las que llegan de un aparato
 * sin actualizar. Solo entra una casilla cuya nota ES la que este examen da
 * a su criterio con esas respuestas: si el examen cambió después sin
 * recalcular, o la nota se tocó a mano, no se sabe qué examen la puso y se
 * deja como está —para su instrumento seguirá contando la nota del criterio,
 * que es lo que contaba—.
 */
export function notasDePruebaParaAnotar(
  def: PruebaDef,
  unidad_id: number,
  respuestas: Record<string, number> | null | undefined,
  casillas: { criterio_id: string; valor?: number | null }[],
  criteriosDestino: string[],
): Map<string, number> {
  const salida = new Map<string, number>()
  const deUnidad = pruebaDeUnidad(def, unidad_id)
  if (!deUnidad.preguntas.length) return salida
  const destinos = [...new Set([...criteriosDestino, ...casillas.map(c => c.criterio_id)])]
  const r = notaDePrueba(deUnidad, respuestas, destinos)
  if (r.nota == null) return salida
  for (const c of casillas) {
    const suya = r.porCriterio[c.criterio_id]
    if (c.valor == null || suya == null || Math.abs(suya - c.valor) >= 0.005) continue
    salida.set(c.criterio_id, r.nota)
  }
  return salida
}

/**
 * Cambia de criterio todas las preguntas que nombran `de`: a otro criterio
 * (`a`) o a «todos» (`null`, cuentan para todos los del examen). Es lo que
 * hace el docente cuando el fichero trae un criterio que el instrumento no
 * evalúa en esa unidad: elige, del listado de los que sí evalúa, adónde va.
 */
export function reasignarCriterio(def: PruebaDef, de: string, a: string | null): PruebaDef {
  return { ...def, preguntas: def.preguntas.map(p => p.criterio_id === de ? { ...p, criterio_id: a } : p) }
}

/** Criterios nombrados en las preguntas que el instrumento no evalúa: no recibirán nota. */
export function criteriosSinDestino(def: PruebaDef, criteriosDestino: string[]): string[] {
  if (def.reparto !== 'criterios') return []
  const destino = new Set(criteriosDestino)
  return [...new Set(def.preguntas.map(p => p.criterio_id).filter((c): c is string => !!c && !destino.has(c)))].sort()
}
