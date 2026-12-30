/**
 * El modelo de acta de un centro: el fichero que el docente importa y lo que
 * el acta necesita para salir con la maqueta del centro. Puro.
 *
 * Un modelo de centro es un modelo de tutoría (`ModeloTutoria`) con dos
 * añadidos opcionales: `formato` (título, campos de cabecera, firmantes,
 * rótulos, idioma) e `identidad` (nombre, código y logos del centro). Viaja
 * en un fichero `.miclase-modelo.json` que es SOLO datos: no admite HTML ni
 * nada que se ejecute, todo lo que trae se escapa al pintarlo y los logos
 * solo pueden ser imágenes de mapa de bits incrustadas.
 *
 * El modelo de un centro concreto no vive en el código ni en el repositorio:
 * entra por `modeloDeFichero` y se queda en el aparato de quien lo importa.
 * Se prueba en `pruebas/modelo-centro.test.ts` con un centro inventado.
 */
import type {
  ModeloTutoria, Tutoria, FormatoActa, IdentidadCentro, CampoActa,
} from './localDb'
import { normalizarModelo } from './tutorias'
import { NOMBRE_EVALUACION, esEvaluacion } from './actaEvaluacion'

export type { FormatoActa, IdentidadCentro, CampoActa }

export const EXTENSION_MODELO = '.miclase-modelo.json'
/** Versión del fichero. Uno más nuevo que esta no se importa: se dice. */
export const VERSION_FICHERO_MODELO = 1
/** Tope de cada logo, en caracteres de su `data:` (unos 150 KB de imagen). */
export const LIMITE_LOGO = 200_000
/** Tope de la cabecera entera como imagen (unos 450 KB). */
export const LIMITE_CABECERA = 600_000

/** Rótulos de las partes fijas del acta, por idioma. Un modelo puede cambiar cualquiera. */
export const ROTULOS_ACTA: Record<'es' | 'gl', Record<string, string>> = {
  es: {
    curso: 'Curso', asistentes: 'Asistentes', orden_dia: 'Orden del día', acuerdos: 'Acuerdos',
    seguimiento: 'Seguimiento de acuerdos anteriores', proxima_cita: 'Próxima cita',
    pagina: 'Pág.', no_tratado: 'no tratado', responsable: 'Responsable', antes_del: 'antes del',
    pendiente: 'Pendiente', cumplido: 'Cumplido', no_cumplido: 'No cumplido', tutor: 'Tutor/a',
    valoraciones: 'Valoraciones individualizadas del alumnado', alumno: 'Alumno/a', valoracion: 'Valoración',
    asistentes_ayuda: '', valoraciones_ayuda: '', acuerdos_ayuda: '',
  },
  gl: {
    curso: 'Curso', asistentes: 'Asistentes', orden_dia: 'Orde do día', acuerdos: 'Acordos',
    seguimiento: 'Seguimento de acordos anteriores', proxima_cita: 'Próxima cita',
    pagina: 'Páx.', no_tratado: 'non tratado', responsable: 'Responsable', antes_del: 'antes do',
    pendiente: 'Pendente', cumplido: 'Cumprido', no_cumplido: 'Non cumprido', tutor: 'O/A titor/a',
    valoraciones: 'Valoracións individualizadas do alumnado', alumno: 'Alumno/a', valoracion: 'Valoración',
    asistentes_ayuda: '', valoraciones_ayuda: '', acuerdos_ayuda: '',
  },
}

/** El rótulo de una parte fija: el del modelo si lo trae; si no, el de su idioma. */
export function rotulo(formato: Pick<FormatoActa, 'idioma' | 'rotulos'>, clave: string): string {
  return formato.rotulos?.[clave] || ROTULOS_ACTA[formato.idioma]?.[clave] || ROTULOS_ACTA.es[clave] || clave
}

/**
 * Las tipografías que un modelo puede pedir para su acta. Un fichero solo
 * elige de esta lista: no puede traer una fuente ni apuntar a una de fuera.
 * Xunta Sans es la oficial de los modelos de Galicia (CC BY-ND 4.0: los
 * ficheros van tal cual salen del paquete de la Xunta y se cita a sus autores).
 */
export const TIPOGRAFIAS_ACTA = {
  'xunta-sans': {
    nombre: 'Xunta Sans',
    credito: 'Xunta Sans, NM type – Xunta de Galicia 2020.',
  },
} as const

/** La línea de ayuda de una parte fija («Anotar as conclusións…»), si el modelo la trae. */
export function ayudaDe(formato: Pick<FormatoActa, 'rotulos'>, clave: string): string {
  return formato.rotulos?.[`${clave}_ayuda`] ?? ''
}

const MESES: Record<'es' | 'gl', string[]> = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  gl: ['xaneiro', 'febreiro', 'marzo', 'abril', 'maio', 'xuño', 'xullo', 'agosto', 'setembro', 'outubro', 'novembro', 'decembro'],
}

/** «9 de decembro de 2026», para la línea de fecha que precede a la firma. */
export function fechaLarga(fecha: string, idioma: 'es' | 'gl'): string {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number)
  return a && m && d ? `${d} de ${MESES[idioma][m - 1]} de ${a}` : ''
}

const TIPOS_CAMPO: CampoActa['tipo'][] = ['texto', 'texto_largo', 'hora', 'opciones']
const ORIGENES: NonNullable<CampoActa['origen']>[] = ['alumnado', 'fecha', 'hora', 'asistentes', 'curso', 'clase', 'nivel', 'evaluacion']

const texto = (v: unknown, tope = 300): string => (typeof v === 'string' ? v.trim().slice(0, tope) : '')
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Una clave de campo que no choque con las ya usadas. */
function claveDeCampo(propuesta: string, rotuloCampo: string, usadas: Set<string>): string {
  const base = (propuesta || rotuloCampo).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'campo'
  let clave = base
  for (let i = 2; usadas.has(clave); i++) clave = `${base}_${i}`
  usadas.add(clave)
  return clave
}

/**
 * Deja un formato listo para guardar, o null si no hay nada que valga. Lo
 * que no se reconoce se descarta: un fichero no puede colar un tipo de campo
 * ni un color que la app no sepa pintar.
 */
export function normalizarFormato(f: unknown): FormatoActa | null {
  if (!esObjeto(f)) return null
  const usadas = new Set<string>()
  const campos: CampoActa[] = (Array.isArray(f.campos) ? f.campos : []).flatMap((c): CampoActa[] => {
    if (!esObjeto(c)) return []
    const rot = texto(c.rotulo, 120)
    if (!rot) return []
    const origen = ORIGENES.find(o => o === c.origen)
    let tipo = TIPOS_CAMPO.find(t => t === c.tipo) ?? 'texto'
    const opciones = (Array.isArray(c.opciones) ? c.opciones : []).map(o => texto(o, 80)).filter(Boolean).slice(0, 8)
    if (tipo === 'opciones' && opciones.length < 2) tipo = 'texto'
    return [{
      clave: claveDeCampo(texto(c.clave, 40), rot, usadas), rotulo: rot, tipo,
      ...(tipo === 'opciones' ? { opciones } : {}),
      ...(origen ? { origen } : {}),
      ...(c.junto === true ? { junto: true } : {}),
      ...(!origen && texto(c.inicial, 200) ? { inicial: texto(c.inicial, 200) } : {}),
      ...(c.sugerir === 'numero_reunion' && !origen ? { sugerir: 'numero_reunion' as const } : {}),
    }]
  }).slice(0, 30)
  const firmantes = (Array.isArray(f.firmantes) ? f.firmantes : []).map(x => texto(x, 80)).filter(Boolean).slice(0, 8)
  const titulo = texto(f.titulo, 160)
  if (!titulo && !campos.length && !firmantes.length) return null
  const rotulos: Record<string, string> = {}
  if (esObjeto(f.rotulos)) {
    for (const clave of Object.keys(ROTULOS_ACTA.es)) {
      const v = texto(f.rotulos[clave], 200)
      if (v) rotulos[clave] = v
    }
  }
  const color = texto(f.color, 7)
  const pie = texto(f.pie, 200)
  const localidad = texto(f.localidad, 80)
  const tipografia = Object.keys(TIPOGRAFIAS_ACTA).find(k => k === f.tipografia) as FormatoActa['tipografia']
  return {
    titulo: titulo || 'Acta', idioma: f.idioma === 'gl' ? 'gl' : 'es', campos, firmantes, rotulos,
    ...(/^#[0-9a-f]{6}$/i.test(color) ? { color: color.toLowerCase() } : {}),
    ...(pie ? { pie } : {}),
    ...(tipografia ? { tipografia } : {}),
    ...(localidad ? { localidad } : {}),
  }
}

const LOGO_VALIDO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/

/** La identidad del centro lista para guardar, y lo que hubo que dejar fuera. */
export function normalizarIdentidad(i: unknown): { identidad: IdentidadCentro | null; avisos: string[] } {
  if (!esObjeto(i)) return { identidad: null, avisos: [] }
  const avisos: string[] = []
  const imagen = (v: unknown, cual: string, tope: number, kb: number): string | undefined => {
    if (typeof v !== 'string' || !v) return undefined
    if (v.length > tope) { avisos.push(`${cual} pesa demasiado y no se ha importado (máximo, unos ${kb} KB).`); return undefined }
    if (!LOGO_VALIDO.test(v)) { avisos.push(`${cual} no es una imagen PNG, JPEG o WebP incrustada y no se ha importado.`); return undefined }
    return v
  }
  const logo = (v: unknown, cual: string) => imagen(v, `El logo ${cual}`, LIMITE_LOGO, 150)
  const cabecera = imagen(i.cabecera, 'La imagen de cabecera', LIMITE_CABECERA, 450)
  const nombre = texto(i.nombre, 160)
  const codigo = texto(i.codigo, 40)
  const izq = logo(i.logo_izquierda, 'de la izquierda')
  const der = logo(i.logo_derecha, 'de la derecha')
  if (!nombre && !codigo && !izq && !der && !cabecera) return { identidad: null, avisos }
  return {
    identidad: {
      nombre, ...(codigo ? { codigo } : {}),
      ...(izq ? { logo_izquierda: izq } : {}), ...(der ? { logo_derecha: der } : {}),
      ...(cabecera ? { cabecera } : {}),
    },
    avisos,
  }
}

type ModeloSinSellos = Omit<ModeloTutoria, 'id' | 'updated_at' | 'deleted_at' | 'created_at'>

/** El fichero de un modelo: lo que se comparte con un compañero o se guarda aparte. */
export function modeloAFichero(m: ModeloSinSellos): string {
  const n = normalizarModelo(m)
  return JSON.stringify({
    miclase_modelo: VERSION_FICHERO_MODELO,
    documento: n.tipo === 'evaluacion' ? 'evaluacion' : 'tutoria',
    nombre: n.nombre, tipo: n.tipo, modalidad: n.modalidad,
    orden_dia: n.orden_dia,
    apartados: n.apartados.map(a => ({ clave: a.clave, titulo: a.titulo, texto: a.texto })),
    con_seguimiento: n.con_seguimiento,
    ...(m.formato ? { formato: m.formato } : {}),
    ...(m.identidad ? { identidad: m.identidad } : {}),
  }, null, 2)
}

/** Nombre del fichero de un modelo: sin acentos ni espacios, con su extensión. */
export function nombreFicheroModelo(nombre: string): string {
  const base = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'modelo'
  return base + EXTENSION_MODELO
}

/**
 * Lee el fichero de un modelo. Falla con un mensaje que se puede enseñar tal
 * cual si el fichero no es un modelo o es de una versión más nueva; lo demás
 * que no entienda lo descarta y lo cuenta en `avisos`.
 */
export function modeloDeFichero(contenido: string): { modelo: ModeloSinSellos; avisos: string[] } {
  let datos: unknown
  try { datos = JSON.parse(contenido) } catch { throw new Error('El fichero no se puede leer: no es un modelo de MiClase.') }
  if (!esObjeto(datos) || typeof datos.miclase_modelo !== 'number') {
    throw new Error('El fichero no es un modelo de acta de MiClase.')
  }
  if (datos.miclase_modelo > VERSION_FICHERO_MODELO) {
    throw new Error('Este modelo está hecho con una versión más nueva de MiClase. Actualiza la app para importarlo.')
  }
  if (datos.documento && datos.documento !== 'tutoria' && datos.documento !== 'evaluacion') {
    throw new Error('Este modelo no es de un acta de tutoría ni de evaluación y esta versión de MiClase todavía no sabe usarlo.')
  }
  const avisos: string[] = []
  const apartados = (Array.isArray(datos.apartados) ? datos.apartados : []).filter(esObjeto).map((a, i) => ({
    clave: texto(a.clave, 40) || `ap${i + 1}`, titulo: texto(a.titulo, 160), texto: typeof a.texto === 'string' ? a.texto.slice(0, 5000) : '',
  })).filter(a => a.titulo).slice(0, 20)
  const base = normalizarModelo({
    nombre: texto(datos.nombre, 120),
    tipo: (datos.documento === 'evaluacion' ? 'evaluacion' : datos.tipo) as ModeloTutoria['tipo'], modalidad: datos.modalidad as ModeloTutoria['modalidad'],
    apartados,
    orden_dia: (Array.isArray(datos.orden_dia) ? datos.orden_dia : []).map(x => texto(x, 200)).filter(Boolean).slice(0, 30),
    con_seguimiento: datos.con_seguimiento === true,
  })
  if (!texto(datos.nombre)) avisos.push('El modelo venía sin nombre.')
  const formato = normalizarFormato(datos.formato)
  if (datos.formato && !formato) avisos.push('La maqueta del acta venía vacía y no se ha importado.')
  const { identidad, avisos: deIdentidad } = normalizarIdentidad(datos.identidad)
  avisos.push(...deIdentidad)
  return {
    modelo: {
      nombre: base.nombre, tipo: base.tipo, modalidad: base.modalidad,
      apartados: base.apartados, orden_dia: base.orden_dia, con_seguimiento: base.con_seguimiento,
      formato, identidad,
    },
    avisos,
  }
}

/** Los campos de cabecera que el docente escribe (los que no salen solos de la tutoría). */
export function camposEditables(formato: FormatoActa | null | undefined): CampoActa[] {
  return (formato?.campos ?? []).filter(c => !c.origen)
}

/** Curso escolar de una fecha: «2026-2027» de septiembre a agosto. */
export function cursoEscolarDe(fecha: string): string {
  const [a, m] = fecha.split('-').map(Number)
  if (!a || !m) return ''
  const inicio = m >= 9 ? a : a - 1
  return `${inicio}-${inicio + 1}`
}

/** El curso escolar de hoy, con la fecha del aparato (no la UTC: el 1 de septiembre a medianoche ya es el nuevo). */
export function cursoEscolarActual(hoy = new Date()): string {
  return cursoEscolarDe(`${hoy.getFullYear()}-${hoy.getMonth() + 1}-${hoy.getDate()}`)
}

/**
 * Qué número de reunión le toca a una tutoría: las anteriores del mismo
 * alumnado en su curso escolar, más una. Solo es una propuesta para el campo.
 */
export function numeroDeReunion(
  otras: Pick<Tutoria, 'id' | 'fecha' | 'deleted_at'>[], t: Pick<Tutoria, 'id' | 'fecha'>,
): number {
  const curso = cursoEscolarDe(t.fecha)
  return otras.filter(o => !o.deleted_at && o.id !== t.id && o.fecha < t.fecha && cursoEscolarDe(o.fecha) === curso).length + 1
}

export type ContextoCabecera = {
  /** «Apellidos, Nombre» del alumnado de la tutoría, en su orden. */
  alumnos: string[]
  grupo: string
  cursoEscolar?: string
  /** Curso de la clase («6.º»), si se sabe. */
  nivel?: string
}

/**
 * El valor de cada campo de cabecera, en su orden: el que sale de la tutoría
 * (`origen`) o el que escribió el docente. Lo usan el acta y las pruebas.
 */
export function valoresDeCabecera(
  t: Pick<Tutoria, 'fecha' | 'asistentes' | 'campos' | 'evaluacion'>, formato: FormatoActa, ctx: ContextoCabecera,
): { campo: CampoActa; valor: string }[] {
  const [dia, hora] = (t.fecha ?? '').split('T')
  const [a, m, d] = (dia ?? '').split('-')
  const derivado = (o: NonNullable<CampoActa['origen']>): string => {
    switch (o) {
      case 'alumnado': return ctx.alumnos.join(' · ')
      case 'fecha': return a && m && d ? `${d}/${m}/${a}` : ''
      case 'hora': return (hora ?? '').slice(0, 5)
      case 'asistentes': return (t.asistentes ?? [])
        .map(x => x.rol ? `${x.nombre || '—'} (${x.rol})` : x.nombre).filter(Boolean).join('\n')
      case 'curso': return ctx.cursoEscolar || cursoEscolarDe(t.fecha ?? '')
      case 'clase': return ctx.grupo
      case 'nivel': return ctx.nivel ?? ''
      case 'evaluacion': return esEvaluacion(t.evaluacion) ? NOMBRE_EVALUACION[formato.idioma][t.evaluacion] : ''
    }
  }
  return formato.campos.map(campo => ({
    campo, valor: campo.origen ? derivado(campo.origen) : (t.campos?.[campo.clave] ?? '').trim(),
  }))
}
