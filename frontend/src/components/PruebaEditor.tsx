/**
 * Editor de una prueba escrita: tipo de examen, preguntas y lo que vale cada una.
 *
 * Hermano del editor de rúbricas. El examen se define una vez —a mano o desde
 * un fichero— y después, al abrir a cada alumno, se anota pregunta a pregunta
 * y la nota sale sola.
 *
 * Un mismo instrumento («Prueba escrita») suele usarse en varias unidades, y
 * cada una tiene su examen: por eso el examen se guarda para una unidad, o
 * como general del instrumento si vale para todas.
 */
import { numero } from '@/i18n'
import { useEffect, useRef, useState } from 'react'
import {
  getPruebasDeInstrumento, guardarPrueba, eliminarPrueba,
  contarCorregidosDeExamen, recalcularNotasDeExamen, getBancoPruebas, guardarPruebaEnBanco,
  getUnidades, getInstrumentos, criteriosQueEvalua,
  type PruebaGuardada, type PruebaDeBanco,
  familiaParaOtroExamen, crearActividadDeExamen, estrenaPrimeraActividad,
} from '@/db/queries'
import type { Instrumento, Unidad } from '@/db/localDb'
import {
  pruebaVacia, normalizarPrueba, puntosTotales, criteriosSinDestino, reasignarCriterio, idDePreguntaNueva, preguntasSinClave,
  TIPOS_PRUEBA, ESCALA_POR_DEFECTO, LETRAS, MAX_OPCIONES,
  unidadesDelExamen, casarUnidades, pruebaDeUnidad, tieneUnidadesPorPregunta, sinUnidadesAjenas, resolverExamen,
  type PruebaDef, type PreguntaPrueba, type TipoPrueba, type RepartoPrueba,
} from '@/db/prueba'
import {
  importarPrueba, pruebaAXlsx, pruebaAMarkdown, pruebaAJson, PRUEBA_EJEMPLO,
  pruebaDeTexto, examenAMarkdown,
} from '@/ia/pruebaImportar'
import { generarPromptTest, generarPromptPlanilla } from '@/ia/pruebaPrompt'
import { useLocalAI, hasWebGPU } from '@/ia/useLocalAI'
import { TIPO_XLSX } from './AyudaImportarRubrica'
import { descargarFichero } from '@/utils/compartir'
import BancoPruebas from './BancoPruebas'
import { BotonPartida } from './RubricaEditor'
import { AvisoContextoIA, AvisoBorradorIA, AvisoLimitesIALocal } from './AvisoIA'

import { confirmar, elegir } from '@/utils/confirmar'
interface Props {
  instrumentoId: number
  instrumentoNombre: string
  /** Área del instrumento: de ella salen las unidades e instrumentos a los que se puede mover el examen. */
  asignaturaId: number
  /** Unidad desde la que se abre, o null si se abre desde el gestor de instrumentos. */
  unidadId: number | null
  unidadNombre?: string
  /** Criterios que el instrumento evalúa aquí: los que se pueden asignar a las preguntas. */
  criterios: { id: string; descripcion: string }[]
  /** Área y curso, para que el prompt de la IA no sea genérico. */
  asignaturaNombre?: string
  nivel?: string
  onCerrar: () => void
  capa?: string
  /**
   * Un examen del banco elegido antes de abrir (desde la ficha de la
   * actividad): si aquí no hay examen propio, el editor abre con su COPIA,
   * sin guardar nada.
   */
  modelo?: PruebaDef
  /**
   * Se viene a hacer un examen NUEVO («Nuevo examen»): si la actividad ya
   * tiene el suyo en esta unidad, no se abre para pisarlo; el editor empieza
   * en blanco y al guardar estrena actividad.
   */
  nuevo?: boolean
}

/** Dónde vive el examen: instrumento y unidad (null = general del instrumento). */
type Destino = { instrumentoId: number; unidadId: number | null }
const mismoDestino = (a: Destino, b: Destino) => a.instrumentoId === b.instrumentoId && a.unidadId === b.unidadId

// Por `descargarFichero`, nunca por un `<a download>`: en la app nativa ese
// enlace no hace nada y el examen exportado no saldría.
function descargar(nombre: string, contenido: BlobPart, tipo: string) {
  descargarFichero(nombre, new Blob([contenido], { type: tipo }), tipo, nombre).catch(() => {})
}

const PENALIZACIONES = [
  { valor: 0, texto: 'No resta' },
  { valor: 0.25, texto: 'Resta 1/4 de la pregunta' },
  { valor: 1 / 3, texto: 'Resta 1/3 de la pregunta' },
  { valor: 0.5, texto: 'Resta 1/2 de la pregunta' },
  { valor: 1, texto: 'Resta la pregunta entera' },
]

export default function PruebaEditor({
  instrumentoId, instrumentoNombre, asignaturaId, unidadId, unidadNombre, criterios, asignaturaNombre, nivel, onCerrar, capa = 'var(--z-modal-anidado)', modelo, nuevo,
}: Props) {
  /** `modelo` y `nuevo` valen para la primera apertura, no al volver al examen que había. */
  const estreno = useRef(true)
  const [cargando, setCargando] = useState(true)
  const [def, setDef] = useState<PruebaDef>(pruebaVacia(instrumentoNombre))
  const [guardadas, setGuardadas] = useState<PruebaGuardada[]>([])
  /** Fila de la que salió lo que hay en pantalla, si salió de alguna, y dónde vive. */
  const [cargadaId, setCargadaId] = useState<number | null>(null)
  const [cargadaEn, setCargadaEn] = useState<Destino>({ instrumentoId, unidadId })
  // Destino del examen: desde donde se abrió, salvo que el docente lo mueva.
  const [destino, setDestino] = useState<Destino>({ instrumentoId, unidadId })
  const [unidades, setUnidades] = useState<Unidad[]>([])
  const [instrumentos, setInstrumentos] = useState<Instrumento[]>([])
  /** Criterios del destino elegido cuando no es el de apertura: se leen de la programación. */
  const [criteriosDeDestino, setCriteriosDeDestino] = useState<{ id: string; descripcion: string }[] | null>(null)
  const [sucio, setSucio] = useState(false)
  /**
   * Sobre el examen guardado se ha cargado OTRO (fichero, texto, banco): al
   * guardar no es una edición, es una sustitución. Se pregunta al cargar y
   * el anterior va al banco al guardar.
   */
  const [sustituye, setSustituye] = useState(false)
  /** El examen tal como está guardado en la fila `cargadaId`: lo que una carga encima sustituiría. */
  const [guardadoDef, setGuardadoDef] = useState<PruebaDef | null>(null)
  /** La unidad no tiene examen propio y se corrige con el de otra que la vincula. */
  const [deOtraUnidad, setDeOtraUnidad] = useState<PruebaGuardada | null>(null)
  /**
   * La unidad no tiene examen propio y le llega el GENERAL de la actividad.
   * No se abre como si fuera suyo: editarlo o cargar otro encima lo cambiaba
   * para todas las unidades sin que nada lo dijera. Se dice, y se abre si se pide.
   */
  const [general, setGeneral] = useState<PruebaGuardada | null>(null)
  /** Los selectores de destino, que MUEVEN el examen: cerrados hasta que se piden. */
  const [moverAbierto, setMoverAbierto] = useState(false)
  /** Lo que hay en pantalla se guardará como examen NUEVO, en una actividad propia. */
  const [nuevaActividad, setNuevaActividad] = useState(false)
  /** Desde esta actividad y unidad se puede crear otra actividad para un segundo examen. */
  const [puedeOtro, setPuedeOtro] = useState(false)
  // El instrumento aún no tiene actividades: el examen nuevo estrena la primera.
  const [primeraActividad, setPrimeraActividad] = useState(false)
  const [recarga, setRecarga] = useState(0)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [ayuda, setAyuda] = useState(false)
  /**
   * El docente ya eligió por dónde empezar un examen vacío (en blanco, con IA
   * o pegando). Mientras no, el editor pregunta como la rúbrica.
   */
  const [partida, setPartida] = useState(false)
  /** Exámenes en el banco: el inicio recomienda elegir de él si hay alguno. */
  const [bancoCuantos, setBancoCuantos] = useState(0)
  /** «Pegar el examen»: al abrirse el bloque, el foco va al cuadro de la respuesta. */
  const [focoPegar, setFocoPegar] = useState(false)
  // Generador: cuántas preguntas y cuánto suma el examen.
  const [genN, setGenN] = useState(10)
  const [genTotal, setGenTotal] = useState(10)
  const importRef = useRef<HTMLInputElement>(null)
  // Generar el test con IA: contexto, tamaño, y la respuesta pegada o generada aquí.
  const [iaAbierta, setIaAbierta] = useState(false)
  const [iaContexto, setIaContexto] = useState(unidadNombre ?? '')
  const [iaN, setIaN] = useState(10)
  const [iaOpciones, setIaOpciones] = useState(4)
  const [iaRespuesta, setIaRespuesta] = useState('')
  const [iaError, setIaError] = useState('')
  const [promptCopiado, setPromptCopiado] = useState(false)
  /**
   * ¿Lo que se pega en la caja lo escribió una IA? Marca la casilla
   * `[data-pegado-ia]`: se marca sola al copiar el prompt, al entrar por
   * «Generar con IA» o al generar aquí, y no al entrar por «Pegar el examen».
   * El docente la corrige. Decide la marca del AI Act (art. 50.2).
   */
  const [pegadoIA, setPegadoIA] = useState(false)
  const ai = useLocalAI()
  /** Preguntas del test con las opciones desplegadas. */
  const [opcionesAbiertas, setOpcionesAbiertas] = useState<Set<string>>(new Set())
  // La columna «Aspecto» (bloque o tema de cada pregunta, para el informe): a
  // la vista si alguna pregunta lo trae; si no, tras un botón, que no estorbe.
  const [conAspectos, setConAspectos] = useState(false)
  // Las columnas «Clave» y «Corrección» (la planilla de corrección): a la vista
  // si alguna pregunta las trae; si no, tras un botón.
  const [conPlanilla, setConPlanilla] = useState(false)
  const tienePlanilla = (d: PruebaDef) => d.preguntas.some(p => p.clave || p.correccion)
  // El banco de pruebas: los exámenes de todas las clases, para copiar uno aquí.
  const [bancoAbierto, setBancoAbierto] = useState(false)
  const [refrescoBanco, setRefrescoBanco] = useState(0)

  const cerrar = async () => {
    if (sucio && !await confirmar({ texto: 'Tienes cambios sin guardar en este examen. Si sales ahora se pierden.\n\n¿Salir de todos modos?', aceptar: 'Salir sin guardar', cancelar: 'Seguir editando' })) return
    onCerrar()
  }

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar, sucio])

  /** Pone en pantalla un examen guardado de esta actividad, para editarlo donde vive. */
  const abrirGuardada = (elegida: PruebaGuardada) => {
    setDef(elegida.def)
    setConAspectos(elegida.def.preguntas.some(p => p.aspecto))
    setConPlanilla(tienePlanilla(elegida.def))
    setCargadaId(elegida.id)
    setGuardadoDef(elegida.def)
    setCargadaEn({ instrumentoId, unidadId: elegida.unidad_id })
    setDestino({ instrumentoId, unidadId: elegida.unidad_id })
    setGenN(elegida.def.preguntas.length)
    setGenTotal(puntosTotales(elegida.def))
    setSucio(false)
  }

  // Se abre el examen propio de la unidad si lo tiene; si no, uno nuevo. El de
  // otra unidad o el general que le lleguen se dicen, no se abren.
  useEffect(() => {
    getPruebasDeInstrumento(instrumentoId).then(todas => {
      setGuardadas(todas)
      // Con la misma regla que el corrector. El de otra unidad que vincula a
      // esta NO se abre aquí —editarlo desde aquí invitaría a moverlo—: se
      // dice, y lo que se guarde será el examen propio de la unidad.
      const toca = resolverExamen(todas, unidadId)
      setDeOtraUnidad(toca?.via === 'vinculado' ? toca.prueba : null)
      // El general, abierto desde una unidad, tampoco: se avisa y se abre si se pide.
      const esGeneralAjeno = toca?.via === 'general' && unidadId != null
      setGeneral(esGeneralAjeno ? toca!.prueba : null)
      const elegida = toca && toca.via !== 'vinculado' && !esGeneralAjeno ? toca.prueba : undefined
      setNuevaActividad(false)
      setSustituye(false)
      setMoverAbierto(false)
      const primera = estreno.current
      estreno.current = false
      const enBlanco = () => {
        setDef(pruebaVacia(instrumentoNombre))
        setCargadaId(null)
        setGuardadoDef(null)
        setCargadaEn({ instrumentoId, unidadId })
        setDestino({ instrumentoId, unidadId })
      }
      if (elegida && primera && nuevo && unidadId != null) {
        // «Nuevo examen» sobre una actividad que ya tiene el suyo: en blanco,
        // para una actividad nueva, si aquí se puede crear; si no, el que hay.
        familiaParaOtroExamen(instrumentoId).then(f => {
          if (f == null) { abrirGuardada(elegida); return }
          enBlanco()
          setDef(pruebaVacia(''))
          setNuevaActividad(true)
          return getBancoPruebas().then(banco => setBancoCuantos(banco.length))
        }).catch(() => abrirGuardada(elegida)).finally(() => setCargando(false))
        return
      }
      if (elegida) {
        abrirGuardada(elegida)
        setCargando(false)
        return
      }
      enBlanco()
      if (primera && modelo) {
        ponerCopia(modelo)
        setPartida(true)
        setMsg({ tipo: 'ok', texto: `«${modelo.titulo}» copiado de tu banco. Adáptalo si hace falta y pulsa «Guardar examen».` })
        setCargando(false)
        return
      }
      // Sin examen aquí todavía: si el banco tiene alguno, elegirlo es lo
      // primero que se ofrece, antes que definir uno de cero.
      getBancoPruebas()
        .then(banco => setBancoCuantos(banco.filter(b => b.enBanco || b.instrumentoIds.some(id => id !== instrumentoId)).length))
        .catch(() => {})
        .finally(() => setCargando(false))
    }).catch((e: unknown) => {
      // Antes se callaba: el editor abría vacío sin decir que el examen guardado no se había podido leer.
      setCargando(false)
      setMsg({ tipo: 'error', texto: `No se ha podido leer el examen guardado: ${e instanceof Error ? e.message : String(e)}. Lo que guardes ahora lo sustituirá.` })
    })
  }, [instrumentoId, unidadId, recarga])

  // Unidades e instrumentos de prueba escrita del área: adonde se puede mover el examen.
  useEffect(() => {
    getUnidades(asignaturaId).then(setUnidades).catch(() => {})
    getInstrumentos(asignaturaId).then(setInstrumentos).catch(() => {})
  }, [asignaturaId, recarga])

  // ¿Se puede crear aquí otra actividad para un segundo examen?
  useEffect(() => {
    let vigente = true
    if (unidadId == null) { setPuedeOtro(false); setPrimeraActividad(false); return }
    familiaParaOtroExamen(instrumentoId).then(f => { if (vigente) setPuedeOtro(f != null) }).catch(() => {})
    estrenaPrimeraActividad(instrumentoId).then(si => { if (vigente) setPrimeraActividad(si) }).catch(() => {})
    return () => { vigente = false }
  }, [instrumentoId, unidadId, recarga])

  // Con otro destino, los criterios que se pueden asignar a las preguntas son
  // los que ESE instrumento evalúa en ESA unidad, no los de apertura.
  const abiertoEn: Destino = { instrumentoId, unidadId }
  useEffect(() => {
    if (mismoDestino(destino, abiertoEn)) { setCriteriosDeDestino(null); return }
    let vigente = true
    const descripciones = new Map(criterios.map(c => [c.id, c.descripcion]))
    criteriosQueEvalua(destino.instrumentoId, destino.unidadId)
      .then(ids => { if (vigente) setCriteriosDeDestino(ids.map(id => ({ id, descripcion: descripciones.get(id) ?? '' }))) })
      .catch(() => {})
    return () => { vigente = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino.instrumentoId, destino.unidadId, instrumentoId, unidadId])
  const criteriosActivos = criteriosDeDestino ?? criterios
  const instrumentoDestino = instrumentos.find(i => i.id === destino.instrumentoId)
  const nombreInstrumento = instrumentoDestino?.nombre ?? instrumentoNombre
  const unidadDestinoObj = destino.unidadId != null ? unidades.find(u => u.id === destino.unidadId) : undefined
  const nombreUnidad = unidadDestinoObj?.nombre ?? (destino.unidadId === unidadId ? unidadNombre : undefined)
  const seMueve = cargadaId != null && !mismoDestino(destino, cargadaEn)
  /** Instrumentos entre los que se puede mover: los de prueba escrita. */
  const instrumentosDeExamen = instrumentos.filter(i => i.tipo === 'prueba-escrita')
  const moverVisible = !nuevaActividad && (moverAbierto || seMueve || (cargadaId == null && !mismoDestino(destino, abiertoEn)))

  /**
   * Lo que se cargue o escriba a partir de ahora será un examen NUEVO, con su
   * propia actividad: el que estaba guardado aquí se queda como está.
   */
  const empezarNuevo = () => {
    setCargadaId(null)
    setGuardadoDef(null)
    setSustituye(false)
    setCargadaEn({ instrumentoId, unidadId })
    setDestino({ instrumentoId, unidadId })
    setMoverAbierto(false)
    setNuevaActividad(true)
  }
  /** «＋ Otro examen en esta unidad»: editor en blanco, sin tocar el guardado. */
  const otroExamen = async () => {
    if (sucio && !await confirmar({ texto: 'Tienes cambios sin guardar en este examen. Si empiezas otro se pierden.\n\n¿Empezar otro de todos modos?', aceptar: 'Empezar otro', cancelar: 'Seguir editando' })) return
    empezarNuevo()
    setDef(pruebaVacia(''))
    setSucio(false)
    setMsg(null)
    setPartida(false)
    getBancoPruebas().then(banco => setBancoCuantos(banco.length)).catch(() => {})
  }

  const editar = (fn: (d: PruebaDef) => PruebaDef) => { setSucio(true); setDef(fn) }

  /**
   * Antes de cargar otro examen encima del que hay en pantalla. Si el de
   * pantalla ya está guardado, cargar otro lo SUSTITUYE: se dice, con cuántos
   * alumnos tiene corregidos, y se explica cómo tener los dos. Antes solo se
   * preguntaba si había cambios sin guardar, y un examen corregido se perdía
   * al cargar encima el fichero de otro (le pasó a Luis, nov 2026).
   */
  const puedeCargarEncima = async (preguntarSiSucio: boolean): Promise<boolean> => {
    const guardado = cargadaId != null && !sustituye ? guardadoDef : null
    if (!guardado) {
      return !(preguntarSiSucio && sucio) || confirmar('Tienes cambios sin guardar en este examen. Si cargas otro encima se pierden.\n\n¿Cargarlo de todos modos?')
    }
    let corregidos = 0
    try { corregidos = await contarCorregidosDeExamen(cargadaEn.instrumentoId, cargadaEn.unidadId, guardado) } catch { /* sin la cuenta se pregunta igual */ }
    const pregunta = {
      titulo: `«${guardado.titulo}» ya está guardado aquí${corregidos ? ` y corregido para ${corregidos} alumno${corregidos !== 1 ? 's' : ''}` : ''}. ¿Sustituirlo por el que vas a cargar?`,
      texto: 'Cargar otro examen encima lo sustituye: sus preguntas dejan de estar en esta actividad.'
        + (corregidos ? ' Las notas ya puestas se conservan, pero lo anotado en cada pregunta era del examen anterior.' : '')
        + (sucio ? ' Los cambios sin guardar se pierden.' : '')
        + '\n\nAl guardar, el examen de ahora queda en tu banco de exámenes.'
        + (corregidos ? ' Si lo que cargas es el mismo examen con cambios, al guardar podrás decirlo y conservará sus correcciones.' : '')
        + (puedeOtro
          ? `\n\nSi es un SEGUNDO examen de esta unidad, elige «Crear como examen nuevo»: tendrá su propia actividad y su columna, con los mismos criterios, y «${guardado.titulo}» se queda como está.${primeraActividad ? ` Como «${instrumentoNombre}» aún no tiene actividades, lo que guarda a su nombre (sus notas y sus exámenes, de todas las unidades) pasará a ser una actividad dentro de él; las notas no cambian.` : ''}`
          : '\n\nSi lo que quieres es un SEGUNDO examen en esta unidad, no lo cargues aquí: crea otra actividad en «Qué evalúo → Por unidad» («+ actividad en esta unidad») y define el examen en ella.'),
      aceptar: 'Sustituir el examen', cancelar: 'No cargar', peligro: corregidos > 0,
    }
    if (puedeOtro) {
      const salida = await elegir({ ...pregunta, otra: 'Crear como examen nuevo' })
      if (salida === 'otra') { empezarNuevo(); return true }
      if (salida === 'aceptar') setSustituye(true)
      return salida === 'aceptar'
    }
    const ok = await confirmar(pregunta)
    if (ok) setSustituye(true)
    return ok
  }

  const setTipo = (tipo: TipoPrueba) => editar(d => ({
    ...d, tipo,
    penalizacion: tipo === 'test' ? d.penalizacion ?? 0 : undefined,
    escala: tipo === 'niveles' ? d.escala?.length ? d.escala : ESCALA_POR_DEFECTO : undefined,
  }))
  const setReparto = (reparto: RepartoPrueba) => editar(d => ({ ...d, reparto }))

  /**
   * Las unidades en las que cuenta el examen (la suya y las vinculadas), para
   * decir de cuál es cada pregunta. Con una sola no hay nada que repartir.
   */
  const unidadesNombradas = unidades.filter(u => u.id != null).map(u => ({ id: u.id!, nombre: u.nombre }))
  const unidadesDeEsteExamen = unidadesDelExamen(destino.unidadId, def)
    .map(id => unidades.find(u => u.id === id)).filter((u): u is NonNullable<typeof u> => !!u)
    .map(u => ({ id: u.id!, nombre: u.nombre }))
  /** Unidades del examen que, con las preguntas etiquetadas, se quedan sin ninguna. */
  const unidadesSinPreguntas = tieneUnidadesPorPregunta(def)
    ? unidadesDeEsteExamen.filter(u => pruebaDeUnidad(def, u.id).preguntas.length === 0)
    : []
  const setPregunta = (i: number, cambios: Partial<PreguntaPrueba>) =>
    editar(d => ({ ...d, preguntas: d.preguntas.map((p, j) => j === i ? { ...p, ...cambios } : p) }))
  const addPregunta = () => editar(d => ({
    ...d, preguntas: [...d.preguntas, { id: idDePreguntaNueva(d.preguntas), enunciado: '', max: 1, criterio_id: null }],
  }))
  const removePregunta = (i: number) => editar(d => ({ ...d, preguntas: d.preguntas.filter((_, j) => j !== i) }))

  /**
   * Deja N preguntas que suman el total. Las que ya había conservan su
   * enunciado, su criterio y su id —y con el id, las respuestas ya anotadas—;
   * solo cambian los puntos.
   */
  const repartir = () => editar(d => {
    const n = Math.max(1, Math.min(200, Math.round(genN) || 1))
    const max = Math.round(((genTotal > 0 ? genTotal : n) / n) * 100) / 100
    const preguntas = d.preguntas.slice(0, n).map(p => ({ ...p, max }))
    while (preguntas.length < n) preguntas.push({ id: idDePreguntaNueva(preguntas), enunciado: '', max, criterio_id: null })
    return { ...d, preguntas }
  })

  const setEscala = (i: number, cambios: Partial<{ nombre: string; valor: number }>) =>
    editar(d => ({ ...d, escala: (d.escala ?? []).map((n, j) => j === i ? { ...n, ...cambios } : n) }))

  // ── Opciones del test ──────────────────────────────────────────────────

  const setOpcion = (i: number, j: number, texto: string) => editar(d => ({
    ...d, preguntas: d.preguntas.map((p, k) => {
      if (k !== i) return p
      const opciones = [...(p.opciones ?? [])]
      while (opciones.length <= j) opciones.push('')
      opciones[j] = texto
      return { ...p, opciones }
    }),
  }))
  const addOpcion = (i: number) => editar(d => ({
    ...d, preguntas: d.preguntas.map((p, k) => k !== i || (p.opciones?.length ?? 0) >= MAX_OPCIONES ? p : { ...p, opciones: [...(p.opciones ?? []), ''] }),
  }))
  const quitarOpcion = (i: number, j: number) => editar(d => ({
    ...d, preguntas: d.preguntas.map((p, k) => {
      if (k !== i) return p
      const opciones = (p.opciones ?? []).filter((_, m) => m !== j)
      const correcta = p.correcta == null ? null : p.correcta === j ? null : p.correcta > j ? p.correcta - 1 : p.correcta
      return { ...p, opciones, correcta }
    }),
  }))
  /** Todas las preguntas del test con N opciones vacías, sin tocar las que ya las tienen. */
  const darOpcionesATodas = (n: number) => editar(d => ({
    ...d, preguntas: d.preguntas.map(p => (p.opciones?.length ?? 0) >= 2 ? p : { ...p, opciones: Array.from({ length: n }, (_, j) => p.opciones?.[j] ?? '') }),
  }))
  const alternarOpciones = (id: string) => setOpcionesAbiertas(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  // ── Generar con IA ─────────────────────────────────────────────────────

  // Un test se GENERA desde un tema; un examen de puntos o niveles ya existe
  // (el docente lo tiene en papel) y lo que se pide es su planilla de corrección.
  const esTest = def.tipo === 'test'
  /**
   * Examen nuevo, sin tocar y sin elegir aún por dónde empezar: se pregunta.
   * (Un examen nuevo ya trae diez preguntas de plantilla: se mira si está
   * guardado o tocado, no si tiene preguntas.)
   */
  const enInicio = !cargando && cargadaId == null && !sucio && !partida
  useEffect(() => {
    if (!focoPegar || !iaAbierta) return
    setFocoPegar(false)
    document.getElementById('ia-respuesta')?.focus()
  }, [focoPegar, iaAbierta])
  const prompt = esTest
    ? generarPromptTest({
      asignatura: asignaturaNombre ?? instrumentoNombre, nivel: nivel ?? 'Educación Primaria',
      contexto: iaContexto, nPreguntas: iaN, nOpciones: iaOpciones,
      criterios: def.reparto === 'criterios' ? criteriosActivos : undefined,
      unidades: unidadesDeEsteExamen.map(u => u.nombre),
    })
    : generarPromptPlanilla({
      asignatura: asignaturaNombre ?? instrumentoNombre, nivel: nivel ?? 'Educación Primaria',
      examen: iaContexto, puntosTotales: genTotal,
      criterios: def.reparto === 'criterios' ? criteriosActivos : undefined,
      unidades: unidadesDeEsteExamen.map(u => u.nombre),
    })
  /**
   * Lo importado puede decir de qué unidad es cada pregunta, por su nombre:
   * se casa con las unidades del área y se dice lo que se ha hecho con ello.
   */
  const conUnidadesCasadas = (prueba: PruebaDef, avisos: string[]) => {
    const r = casarUnidades(prueba, unidadesNombradas, destino.unidadId)
    const nombreDe = (id: number) => unidadesNombradas.find(u => u.id === id)?.nombre ?? String(id)
    const mas: string[] = []
    if (r.vinculadas.length) mas.push(`El fichero reparte preguntas por unidad: el examen cuenta ahora también en ${r.vinculadas.map(id => `«${nombreDe(id)}»`).join(', ')}.`)
    if (r.sinCasar.length) mas.push(`No hay ninguna unidad en el área que se llame ${r.sinCasar.map(t => `«${t}»`).join(', ')}: esas preguntas cuentan en todas.`)
    return { prueba: r.def, avisos: [...avisos, ...mas] }
  }
  const copiarPrompt = async () => {
    // Se marca antes de esperar al portapapeles: quien copia el prompt va a pegar lo de una IA
    setPegadoIA(true)
    await navigator.clipboard.writeText(prompt)
    setPromptCopiado(true)
    setTimeout(() => setPromptCopiado(false), 2000)
  }
  /**
   * Lo pegado —el examen del docente o la respuesta de una IA— o lo generado
   * aquí pasa a ser el examen en pantalla. `deIA` decide la marca: solo lleva
   * `generada_ia` lo que viene de una IA.
   */
  const cargarRespuesta = async (texto: string, deIA: boolean) => {
    setIaError('')
    try {
      // La respuesta puede venir como test escrito, como tabla o como JSON: se lee lo que sea.
      const leida = pruebaDeTexto(texto, def.titulo || instrumentoNombre)
      // Leída sin error: ahora sí, antes de ponerla encima de un examen guardado.
      if (!await puedeCargarEncima(false)) return
      const { prueba, avisos } = conUnidadesCasadas(leida.prueba, leida.avisos)
      setDef({ ...prueba, titulo: prueba.titulo || def.titulo, penalizacion: prueba.tipo === 'test' ? def.penalizacion ?? prueba.penalizacion : undefined, generada_ia: deIA ? true : undefined })
      setSucio(true)
      setGenN(prueba.preguntas.length)
      setGenTotal(puntosTotales(prueba))
      setOpcionesAbiertas(new Set())
      if (tienePlanilla(prueba)) setConPlanilla(true)
      if (prueba.preguntas.some(p => p.aspecto)) setConAspectos(true)
      setMsg({ tipo: 'ok', texto: `${prueba.tipo === 'test' ? 'Test' : 'Examen'} cargado: ${prueba.preguntas.length} preguntas, ${numero(puntosTotales(prueba))} puntos.${avisos.length ? ` Ojo: ${avisos.join(' ')}` : ''} Revísalo y pulsa «Guardar examen».` })
    } catch (e: any) {
      setIaError(e.message || 'No se reconoce el examen en la respuesta.')
    }
  }
  const generarConIA = async () => {
    if (!iaContexto.trim()) { setIaError('Di de qué va el examen: la unidad, el tema o el texto.'); return }
    setIaError('')
    setIaRespuesta('')
    try {
      const respuesta = await ai.generate(prompt, setIaRespuesta)
      if (!respuesta.trim()) { setIaError('Generación detenida: no dio tiempo a escribir nada.'); return }
      // Generado en la app: siempre es de la IA.
      setPegadoIA(true)
      await cargarRespuesta(respuesta, true)
    } catch (e: any) {
      setIaError(e.message || 'La IA local no ha podido generar el test.')
    }
  }

  // ── Banco de pruebas ───────────────────────────────────────────────────

  /** Pone en pantalla la copia de un examen del banco; no guarda nada. */
  function ponerCopia(origen: PruebaDef): { prueba: PruebaDef; sueltas: number } {
    const validos = criteriosDeDestino ?? criterios
    const conocidos = new Set(validos.map(c => c.id))
    let sueltas = 0
    // La unidad de cada pregunta es de la clase de origen: aquí no vale.
    const preguntas = origen.preguntas.map(({ unidad_id: _deOtraClase, ...p }) => {
      if (!p.criterio_id || !validos.length || conocidos.has(p.criterio_id)) return p
      sueltas++
      return { ...p, criterio_id: null }
    })
    const { unidades_vinculadas: _deOtraClase, ...resto } = origen
    const prueba = normalizarPrueba({ ...resto, preguntas })
    setDef(prueba)
    if (tienePlanilla(prueba)) setConPlanilla(true)
    setSucio(true)
    setGenN(prueba.preguntas.length)
    setGenTotal(puntosTotales(prueba))
    setOpcionesAbiertas(new Set())
    setBancoAbierto(false)
    return { prueba, sueltas }
  }

  /**
   * Elegir un examen del banco lo COPIA aquí: adaptarlo no toca el original.
   * Las preguntas que nombran un criterio que este instrumento no evalúa
   * quedan en «Todos» (si el examen viene de otra área, ninguno casará).
   */
  const cargarDelBanco = async (origen: PruebaDeBanco) => {
    if (!await puedeCargarEncima(true)) return
    const { prueba, sueltas } = ponerCopia(origen.def)
    setMsg({
      tipo: 'ok',
      texto: `«${prueba.titulo}» copiado de tu banco.`
        + (sueltas ? ` ${sueltas} pregunta${sueltas !== 1 ? 's' : ''} nombraba${sueltas !== 1 ? 'n' : ''} un criterio que «${nombreInstrumento}» no evalúa aquí y queda${sueltas !== 1 ? 'n' : ''} en «Todos».` : '')
        + ' Adáptalo si hace falta y pulsa «Guardar examen».',
    })
  }

  /** Copia aparte en el banco. Los exámenes en uso ya salen en él, pero la copia sobrevive al borrado de la clase. */
  const guardarEnMiBanco = async () => {
    if (def.preguntas.length === 0) { setMsg({ tipo: 'error', texto: 'Añade al menos una pregunta.' }); return }
    try {
      const { yaEstaba } = await guardarPruebaEnBanco(normalizarPrueba(def), { area: asignaturaNombre, nivel })
      setRefrescoBanco(n => n + 1)
      setMsg({
        tipo: 'ok',
        texto: yaEstaba
          ? `«${def.titulo}» ya estaba en tu banco, tal cual.`
          : `«${def.titulo}» guardado en tu banco. Seguirá ahí aunque borres este instrumento o la clase.`,
      })
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar en el banco.' })
    }
  }

  // ── Guardar ────────────────────────────────────────────────────────────

  const unidadDestino = destino.unidadId
  const idInstrumentoDestino = destino.instrumentoId

  const guardar = async () => {
    if (def.preguntas.length === 0) { setMsg({ tipo: 'error', texto: 'Añade al menos una pregunta.' }); return }
    // Examen NUEVO: estrena actividad (y columna) en esta unidad, con los
    // criterios de la actividad desde la que se creó. No toca ningún otro.
    if (nuevaActividad && unidadId != null) {
      const nombre = def.titulo.trim()
      if (!nombre) { setMsg({ tipo: 'error', texto: 'Ponle un título al examen: será también el nombre de su actividad.' }); return }
      setGuardando(true)
      try {
        const limpia = normalizarPrueba(def)
        const { id: nuevoId, convertida } = await crearActividadDeExamen(instrumentoId, unidadId, nombre)
        const id = await guardarPrueba(nuevoId, unidadId, limpia)
        const sitio = { instrumentoId: nuevoId, unidadId }
        setInstrumentos(await getInstrumentos(asignaturaId))
        setDef(limpia)
        setCargadaId(id)
        setGuardadoDef(limpia)
        setCargadaEn(sitio)
        setDestino(sitio)
        setNuevaActividad(false)
        setPrimeraActividad(false)
        setSucio(false)
        setMsg({ tipo: 'ok', texto: `Examen guardado como actividad nueva${unidadNombre ? ` en «${unidadNombre}»` : ''}, con los mismos criterios que «${instrumentoNombre}» y su propia columna en el Calificador. ${convertida ? `Lo que «${instrumentoNombre}» tenía a su nombre es ahora la actividad «${convertida.nombre}», con sus notas y su examen.` : `El examen que había en «${instrumentoNombre}» sigue como estaba.`} La actividad nueva entra con el peso medio de las demás: se cambia en «Qué evalúo».` })
      } catch (e) {
        setMsg({ tipo: 'error', texto: `No se pudo crear el examen nuevo: ${e instanceof Error ? e.message : String(e)}` })
      } finally { setGuardando(false) }
      return
    }
    // Guardar sobre el examen de otro ámbito lo sustituye: se pregunta.
    const enDestino = idInstrumentoDestino === instrumentoId ? guardadas : await getPruebasDeInstrumento(idInstrumentoDestino)
    const yaHay = enDestino.find(p => p.unidad_id === unidadDestino)
    if (yaHay && yaHay.id !== cargadaId && !await confirmar(
      `Ya hay un examen ${unidadDestino == null ? `general de «${nombreInstrumento}»` : `de «${nombreInstrumento}» para ${nombreUnidad ? `«${nombreUnidad}»` : 'esa unidad'}`} («${yaHay.def.titulo}»).\n\n¿Sustituirlo por este?\n\nEl que hay se guarda antes en tu banco de exámenes.`)) return
    // Mover un examen ya corregido: las notas se quedan donde se pusieron.
    if (seMueve) {
      const corregidosOrigen = await contarCorregidosDeExamen(cargadaEn.instrumentoId, cargadaEn.unidadId, def)
      if (corregidosOrigen > 0 && !await confirmar(
        `Este examen ya está corregido para ${corregidosOrigen} alumno${corregidosOrigen !== 1 ? 's' : ''} donde estaba.\n\nAl moverlo, esas notas se quedan en su instrumento y unidad de origen (no se pierden ni se mueven) y en el nuevo sitio el examen empieza sin corregir.\n\n¿Mover el examen?`)) return
    }
    // Con otro examen cargado encima: ¿es OTRO examen, o el mismo con cambios
    // (una errata, los puntos, el reparto)? Sin correcciones hechas da igual
    // y cuenta como otro. Con ellas se pregunta, porque de eso depende que
    // sigan siendo suyas. Esc (cancelar) es «otro»: no toca ninguna nota.
    let anterior = sustituye && cargadaId != null ? guardadoDef : null
    let corregidosDelAnterior = 0
    if (anterior) {
      try { corregidosDelAnterior = await contarCorregidosDeExamen(cargadaEn.instrumentoId, cargadaEn.unidadId, anterior) } catch { /* sin la cuenta, es otro examen */ }
      if (corregidosDelAnterior > 0 && await confirmar({
        titulo: `Hay ${corregidosDelAnterior} alumno${corregidosDelAnterior !== 1 ? 's' : ''} corregido${corregidosDelAnterior !== 1 ? 's' : ''} con «${anterior.titulo}». ¿Lo que vas a guardar es ese mismo examen, con cambios?`,
        texto: 'Si es el MISMO examen (has corregido una errata, los puntos o el reparto), sus correcciones siguen con él y después podrás recalcular las notas.\n\nSi es OTRO examen, el anterior queda en tu banco de exámenes, sus notas se quedan como están y el nuevo empieza sin corregir.',
        aceptar: 'Es el mismo examen', cancelar: 'Es otro examen',
      })) anterior = null
    }
    setGuardando(true)
    try {
      const limpia = normalizarPrueba(def)
      const id = await guardarPrueba(idInstrumentoDestino, unidadDestino, limpia, {
        ...(seMueve ? { mover: cargadaId! } : {}), ...(anterior ? { sustituye: true } : {}),
      })
      setDef(limpia)
      setCargadaId(id)
      setGuardadoDef(limpia)
      setSustituye(false)
      setMoverAbierto(false)
      const movido = seMueve
      setCargadaEn({ instrumentoId: idInstrumentoDestino, unidadId: unidadDestino })
      setGuardadas(await getPruebasDeInstrumento(instrumentoId))
      setSucio(false)
      // Un examen ya corregido que cambia deja notas que no salen del examen
      // nuevo. Se ofrece recalcularlas; no se hace sin preguntar, porque son
      // notas ya puestas.
      const corregidos = await contarCorregidosDeExamen(idInstrumentoDestino, unidadDestino, limpia)
      // Otro examen: estrena ficha y empieza sin corregir; el de antes queda
      // en el banco y sus notas, donde estaban.
      let recalculo = anterior
        ? ` «${anterior.titulo}», el que había, queda en tu banco de exámenes.`
          + (corregidosDelAnterior ? ' Las notas ya puestas se quedan como estaban y este empieza sin corregir.' : '')
        : ''
      if (corregidos > 0) {
        if (await confirmar({ texto: `Este examen ya está corregido para ${corregidos} alumno${corregidos !== 1 ? 's' : ''}.\n\n¿Recalcular sus notas con el examen tal como queda ahora?\n\nNo se pierde nada: lo anotado en cada pregunta no se toca, y cada nota que cambie deja la anterior a la vista, en gris y sin contar.`, aceptar: 'Recalcular las notas', cancelar: 'Dejarlas como están' })) {
          const hoy = new Date().toLocaleDateString('es-ES')
          const r = await recalcularNotasDeExamen(idInstrumentoDestino, unidadDestino, limpia,
            `Nota de «${limpia.titulo}» antes de cambiar el examen el ${hoy}`)
          recalculo += ` Notas recalculadas para ${r.alumnos} alumno${r.alumnos !== 1 ? 's' : ''}.`
            + (r.fantasmas ? ` ${r.fantasmas} nota${r.fantasmas !== 1 ? 's' : ''} anterior${r.fantasmas !== 1 ? 'es quedan' : ' queda'} a la vista en el calificador, sin contar.` : '')
        } else {
          recalculo += ' Las notas ya puestas se quedan como estaban.'
        }
      }
      const donde = movido ? ` Movido a «${nombreInstrumento}»${unidadDestino == null ? ' (general)' : nombreUnidad ? ` · ${nombreUnidad}` : ''}; las notas ya puestas se quedan donde estaban.` : ''
      setMsg({ tipo: 'ok', texto: `Examen guardado.${donde}${recalculo || ' Al abrir a un alumno lo corregirás pregunta a pregunta.'}` })
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar el examen.' })
    } finally { setGuardando(false) }
  }

  const borrar = async () => {
    if (cargadaId == null) return
    if (!await confirmar({ texto: '¿Eliminar la definición de este examen?\n\nLas notas ya puestas se conservan, pero dejarán de poder corregirse por preguntas.', aceptar: 'Eliminar el examen', peligro: true })) return
    await eliminarPrueba(cargadaId)
    setGuardadas(await getPruebasDeInstrumento(instrumentoId))
    setDef(pruebaVacia(instrumentoNombre))
    setCargadaId(null)
    setGuardadoDef(null)
    setSustituye(false)
    setSucio(false)
    setMsg({ tipo: 'ok', texto: 'Examen eliminado.' })
  }

  // ── Importar / exportar ────────────────────────────────────────────────

  const importar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!await puedeCargarEncima(true)) return
    try {
      const leida = await importarPrueba(file.name, await file.arrayBuffer())
      const { prueba, avisos } = conUnidadesCasadas(leida.prueba, leida.avisos)
      setDef(prueba)
      if (tienePlanilla(prueba)) setConPlanilla(true)
      setSucio(true)
      setAyuda(false)
      setGenN(prueba.preguntas.length)
      setGenTotal(puntosTotales(prueba))
      setMsg({
        tipo: 'ok',
        texto: `Examen «${prueba.titulo}» importado: ${prueba.preguntas.length} preguntas, ${numero(puntosTotales(prueba))} puntos. `
          + (avisos.length ? `Ojo: ${avisos.join(' ')} ` : '') + 'Revísalo y pulsa «Guardar examen».',
      })
    } catch (err: any) {
      setMsg({ tipo: 'error', texto: `${err.message || 'No se pudo leer el fichero.'} Mira «Cómo importar» para ver la forma que debe tener.` })
    }
  }

  const nombreFichero = (def.titulo || instrumentoNombre).replace(/\s+/g, '-').toLowerCase()
  const total = puntosTotales(def)
  const sinDestino = criteriosActivos.length ? criteriosSinDestino(def, criteriosActivos.map(c => c.id)) : []
  const etiqueta = { fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4, color: 'var(--gris-700)' } as const

  return (
    <div role="dialog" aria-modal="true" aria-label={`Examen de ${instrumentoNombre}`}
      onClick={e => { if (e.target === e.currentTarget) cerrar() }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: capa,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '20px 16px', overflowY: 'auto',
      }}>
      <div style={{
        background: 'white', borderRadius: 12, width: '100%', maxWidth: 820,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ background: 'var(--azul-700)', color: 'white', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 12, opacity: .8, marginBottom: 2 }}>Prueba escrita</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              {nombreInstrumento}{nombreUnidad ? ` · ${nombreUnidad}` : ''}
            </div>
          </div>
          <button onClick={cerrar} aria-label="Cerrar" style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer', lineHeight: 1, padding: '0 4px' }}>×</button>
        </div>

        <input ref={importRef} type="file" style={{ display: 'none' }} onChange={importar}
          data-uso="examen" accept=".xlsx,.csv,.md,.markdown,.txt,.json" />

        {cargando ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--gris-600)', fontSize: 13 }}>Cargando…</div>
        ) : (<>
          <div style={{ padding: 20, overflowY: 'auto', flex: 1, minHeight: 0 }}>
            {msg && (
              <div data-mensaje={msg.tipo} style={{
                marginBottom: 14, padding: '10px 14px', borderRadius: 8, fontSize: 13,
                background: msg.tipo === 'ok' ? 'var(--bien-fondo)' : 'var(--mal-fondo)', color: msg.tipo === 'ok' ? 'var(--bien-tinta)' : 'var(--mal-tinta)',
              }}>
                {msg.tipo === 'ok' ? '✅ ' : '❌ '}{msg.texto}
              </div>
            )}

            {ayuda && <AyudaImportarPrueba onCerrar={() => setAyuda(false)} />}

            {/* El banco se mira en lugar del formulario, no encima: cerrarlo vuelve
                a donde se estaba (dic 2026, «el banco tapaba todo»). */}
            {bancoAbierto ? (
              <BancoPruebas instrumentoId={instrumentoId} refresco={refrescoBanco}
                onElegir={cargarDelBanco} onCerrar={() => setBancoAbierto(false)} />
            ) : (<>

            {def.generada_ia && <div style={{ marginBottom: 14 }}><AvisoBorradorIA que="examen" /></div>}

            {/* Dónde vive el examen. Cambiarlo y guardar lo MUEVE: misma fila,
                otro instrumento o unidad; las notas ya puestas no se mueven. */}
            {deOtraUnidad && cargadaId == null && (
              <div data-examen-de-otra-unidad style={{ marginBottom: 14, padding: '9px 12px', borderRadius: 7, fontSize: 12.5, lineHeight: 1.5, background: 'var(--azul-100)', border: '1px solid var(--azul-500)', color: 'var(--azul-700)' }}>
                <strong>Esta unidad se corrige ahora con «{deOtraUnidad.def.titulo}»</strong>, el examen
                de {unidades.find(u => u.id === deOtraUnidad.unidad_id)?.nombre ? `«${unidades.find(u => u.id === deOtraUnidad.unidad_id)!.nombre}»` : 'otra unidad'}, que
                también cuenta aquí. Para cambiar ese examen, ábrelo desde su unidad. Si guardas uno aquí,
                esta unidad pasará a corregirse con el suyo y el otro dejará de contar en ella; las notas ya
                puestas se conservan.
              </div>
            )}
            {general && cargadaId == null && !nuevaActividad && (
              <div data-examen-general style={{ marginBottom: 14, padding: '9px 12px', fontSize: 12.5, lineHeight: 1.5, background: 'var(--azul-100)', border: '1px solid var(--azul-500)', color: 'var(--azul-700)' }}>
                <strong>Esta unidad se corrige ahora con «{general.def.titulo}»</strong>, el examen general
                de «{instrumentoNombre}»: vale para todas las unidades que no tienen el suyo. Si guardas uno aquí,
                será el propio de esta unidad y el general seguirá en las demás; las notas ya puestas se conservan.
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn-secondary" data-abrir-general style={{ fontSize: 13, minHeight: 44 }}
                    onClick={async () => {
                      if (sucio && !await confirmar({ texto: 'Tienes cambios sin guardar. Si abres el examen general se pierden.\n\n¿Abrirlo de todos modos?', aceptar: 'Abrir el general', cancelar: 'Seguir editando' })) return
                      abrirGuardada(general)
                    }}>
                    Abrir el examen general
                  </button>
                </div>
              </div>
            )}
            {cargadaId != null && cargadaEn.unidadId == null && unidadId != null && !seMueve && (
              <div data-editando-general style={{ marginBottom: 14, padding: '9px 12px', fontSize: 12.5, lineHeight: 1.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
                <strong>Estás editando el examen general de «{nombreInstrumento}».</strong> Lo que cambies vale para
                todas las unidades que no tienen examen propio, no solo para {unidadNombre ? `«${unidadNombre}»` : 'esta'}.
              </div>
            )}
            {nuevaActividad && (
              <div data-examen-nuevo-aviso style={{ marginBottom: 14, padding: '9px 12px', fontSize: 12.5, lineHeight: 1.5, background: 'var(--bien-fondo)', border: '1px solid var(--bien-tinta)', color: 'var(--bien-tinta)' }}>
                <strong>Examen nuevo.</strong> Al guardar se crea una actividad con el título del examen
                {unidadNombre ? <> en «{unidadNombre}»</> : null}, con los mismos criterios que «{instrumentoNombre}» y
                su propia columna. El examen que ya había en «{instrumentoNombre}» no se toca.
                {primeraActividad && (
                  <div data-examen-nuevo-primera style={{ marginTop: 6 }}>
                    «{instrumentoNombre}» aún no tiene actividades: al guardar, lo que guarda a su nombre (sus notas y
                    sus exámenes, de todas las unidades) pasa a ser una actividad dentro de él, con su misma columna.
                    Las notas no cambian.
                  </div>
                )}
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn-secondary" data-examen-nuevo-cancelar style={{ fontSize: 13, minHeight: 44 }}
                    onClick={async () => {
                      if (sucio && !await confirmar({ texto: 'Lo que has cargado o escrito para el examen nuevo se pierde.\n\n¿Volver al examen que había?', aceptar: 'Volver al que había', cancelar: 'Seguir con el nuevo' })) return
                      setMsg(null)
                      setCargando(true)
                      setRecarga(n => n + 1)
                    }}>
                    Volver al examen que había
                  </button>
                </div>
              </div>
            )}
            {/* Examen vacío: la misma pregunta que la rúbrica, «¿por dónde empiezo?». */}
            {enInicio ? (
              <InicioExamen
                esTest={esTest}
                bancoCuantos={bancoCuantos}
                onImportar={() => importRef.current?.click()}
                onPegar={() => { setPartida(true); setIaAbierta(true); setFocoPegar(true); setPegadoIA(false) }}
                onIA={() => { setPartida(true); setIaAbierta(true); setPegadoIA(true) }}
                onBanco={() => setBancoAbierto(true)}
                onBlanco={() => setPartida(true)}
                ayuda={ayuda}
                onAyuda={() => setAyuda(v => !v)}
              />
            ) : (<>
            {/* Lo que se hace con el examen entero, arriba y no al fondo. */}
            <div data-examen-barra style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
              <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => setBancoAbierto(v => !v)} aria-expanded={bancoAbierto}
                title="Elegir un examen ya definido en cualquiera de tus clases: se copia aquí">
                📚 Mi banco
              </button>
              <button className="btn-secondary" style={{ fontSize: 12 }} onClick={guardarEnMiBanco} disabled={def.preguntas.length === 0}
                title="Guardar una copia en tu banco, que no desaparece si borras el instrumento o la clase">
                ⭐ Guardar en mi banco
              </button>
              <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => importRef.current?.click()}
                title="Definir el examen desde una hoja de cálculo (.xlsx o .csv), un Markdown (.md) o un JSON (.json)">
                📥 Importar
              </button>
              <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => setAyuda(v => !v)} aria-expanded={ayuda}
                title="Qué forma debe tener el fichero, con plantillas para descargar">
                ❓ Cómo importar
              </button>
              <button className="btn-secondary" style={{ fontSize: 12 }} disabled={def.preguntas.length === 0}
                onClick={() => descargar(`examen-${nombreFichero}.xlsx`, pruebaAXlsx(normalizarPrueba(def), unidadesNombradas), TIPO_XLSX)}
                title="Descargar el examen como hoja de cálculo">
                ⬇ .xlsx
              </button>
              <button className="btn-secondary" style={{ fontSize: 12 }} disabled={def.preguntas.length === 0}
                onClick={() => descargar(`examen-${nombreFichero}.md`, pruebaAMarkdown(normalizarPrueba(def), unidadesNombradas), 'text/markdown;charset=utf-8')}>
                ⬇ .md
              </button>
              {def.tipo === 'test' && def.preguntas.some(p => p.opciones?.length) && (
                <button className="btn-secondary" style={{ fontSize: 12 }}
                  onClick={() => descargar(`examen-${nombreFichero}-alumnado.md`, examenAMarkdown(normalizarPrueba(def)), 'text/markdown;charset=utf-8')}
                  title="El examen con sus opciones, sin la clave, para el alumnado">
                  ⬇ Para el alumnado
                </button>
              )}
              <button className="btn-secondary" style={{ fontSize: 12 }} disabled={def.preguntas.length === 0}
                onClick={() => descargar(`${nombreFichero}.eduprueba.json`, pruebaAJson(normalizarPrueba(def), unidadesNombradas), 'application/json')}
                title="Guardar el examen en un fichero para compartirlo con otro docente">
                📤 Compartir
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={etiqueta}>Título del examen</label>
              <input value={def.titulo} onChange={e => editar(d => ({ ...d, titulo: e.target.value }))}
                aria-label="Título del examen" style={{ width: '100%', fontSize: 15, fontWeight: 600 }} />
            </div>

            <div style={{ marginBottom: 14 }} data-destino-examen data-instrumento={destino.instrumentoId} data-unidad={destino.unidadId ?? ''}>
              <span style={etiqueta}>Este examen es de</span>
              {!nuevaActividad && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 14 }}>
                  <span data-destino-texto>
                    <strong>{nombreInstrumento}</strong> · {destino.unidadId == null ? 'todas las unidades (general)' : nombreUnidad ?? 'esta unidad'}
                  </span>
                  {!moverVisible && (
                    <button type="button" className="btn-secondary" data-mover-examen style={{ fontSize: 13, minHeight: 44 }}
                      onClick={() => setMoverAbierto(true)}>
                      {cargadaId != null ? 'Mover este examen…' : 'Guardarlo en otro sitio…'}
                    </button>
                  )}
                  {cargadaId != null && puedeOtro && !seMueve && (
                    <button type="button" className="btn-secondary" data-otro-examen style={{ fontSize: 13, minHeight: 44 }}
                      onClick={() => { void otroExamen() }}>
                      ＋ Otro examen en esta unidad
                    </button>
                  )}
                </div>
              )}
              {moverVisible && (
                <div data-mover-panel style={{ marginTop: 8, padding: 10, border: '1px solid var(--aviso-borde)', background: 'var(--aviso-fondo)' }}>
                  <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--aviso-tinta)', marginBottom: 8 }}>
                    {cargadaId != null
                      ? <><strong>Mover se lleva ESTE examen a otro sitio</strong>: deja de estar donde está ahora. No hace una copia ni crea un examen nuevo. Las notas ya puestas se quedan en su sitio de origen.</>
                      : <>El examen se guardará en la actividad y la unidad que elijas aquí.</>}
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: '1 1 200px', fontSize: 11.5, color: 'var(--gris-600)' }}>
                      Instrumento
                      <select aria-label="Instrumento del examen" value={destino.instrumentoId}
                        onChange={e => { setDestino(d => ({ ...d, instrumentoId: Number(e.target.value) })); setSucio(true) }}
                        style={{ fontSize: 13 }}>
                        {!instrumentosDeExamen.some(i => i.id === destino.instrumentoId) && <option value={destino.instrumentoId}>{nombreInstrumento}</option>}
                        {instrumentosDeExamen.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
                      </select>
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: '1 1 200px', fontSize: 11.5, color: 'var(--gris-600)' }}>
                      Unidad
                      <select aria-label="Unidad del examen" value={destino.unidadId ?? ''}
                        onChange={e => { setDestino(d => ({ ...d, unidadId: e.target.value === '' ? null : Number(e.target.value) })); setSucio(true) }}
                        style={{ fontSize: 13 }}>
                        {/* El general ya no se ofrece para un examen nuevo: se colaba en todas
                            las unidades. Sigue para el que ya lo es y en áreas sin unidades. */}
                        {(unidades.length === 0 || destino.unidadId == null || cargadaEn.unidadId == null) && (
                          <option value="">Todas las unidades que usan «{nombreInstrumento}»</option>
                        )}
                        {unidades.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                        {destino.unidadId != null && !unidades.some(u => u.id === destino.unidadId) && <option value={destino.unidadId}>{nombreUnidad ?? 'Esta unidad'}</option>}
                      </select>
                    </label>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                    {seMueve && (
                      <span style={{ fontSize: 12.5, color: 'var(--aviso-tinta)' }}>
                        Al guardar, el examen se <strong>mueve</strong> ahí.
                      </span>
                    )}
                    <button type="button" className="btn-secondary" data-mover-cancelar style={{ fontSize: 13, minHeight: 44 }}
                      onClick={() => { setDestino(cargadaId != null ? cargadaEn : abiertoEn); setMoverAbierto(false) }}>
                      {seMueve ? 'No moverlo' : 'Cerrar'}
                    </button>
                  </div>
                </div>
              )}

              {/* El mismo examen puede contar en otras unidades: al corregirlo,
                  la nota va también a ellas, con los criterios que el
                  instrumento evalúa en cada una. Solo en un examen de unidad. */}
              {destino.unidadId != null && unidades.some(u => u.id !== destino.unidadId) && (
                <div style={{ marginTop: 10 }} data-unidades-vinculadas>
                  <span style={{ ...etiqueta, fontSize: 11.5 }}>También cuenta en</span>
                  <div style={{ display: 'flex', gap: '6px 14px', flexWrap: 'wrap', fontSize: 13 }}>
                    {unidades.filter(u => u.id !== destino.unidadId).map(u => {
                      const marcada = (def.unidades_vinculadas ?? []).includes(u.id!)
                      const conExamenPropio = destino.instrumentoId === instrumentoId && guardadas.some(g => g.unidad_id === u.id)
                      return (
                        <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', opacity: conExamenPropio && !marcada ? 0.6 : 1 }}
                          title={conExamenPropio ? 'Esta unidad ya tiene su propio examen: manda el suyo' : undefined}>
                          <input type="checkbox" data-unidad-id={u.id} checked={marcada}
                            onChange={e => editar(d => {
                              const con = {
                                ...d,
                                unidades_vinculadas: e.target.checked
                                  ? [...(d.unidades_vinculadas ?? []), u.id!]
                                  : (d.unidades_vinculadas ?? []).filter(x => x !== u.id),
                              }
                              // Al desvincular una unidad, sus preguntas vuelven a «Todas».
                              return sinUnidadesAjenas(con, unidadesDelExamen(destino.unidadId, con))
                            })} />
                          {u.nombre}{conExamenPropio ? ' (tiene examen propio)' : ''}
                        </label>
                      )
                    })}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--gris-500)', marginTop: 3 }}>
                    {(def.unidades_vinculadas ?? []).some(u => u !== destino.unidadId)
                      ? <>Al corregir a un alumno, la nota se pone también en esas unidades, en los criterios que «{nombreInstrumento}» evalúa en cada una. Es la misma en todas salvo que digas de qué unidad es cada pregunta (columna «Unidad»): entonces cada unidad recibe la nota de las suyas, y una pregunta en «Todas» cuenta en todas. Se corrige desde cualquiera de ellas.</>
                      : <>Marca otra unidad si este examen recoge también lo suyo: la nota se pondrá en las dos a la vez.</>}
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 14 }}>
              <span style={etiqueta}>Tipo de examen</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                {TIPOS_PRUEBA.map(t => (
                  <label key={t.valor} style={{
                    display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', padding: '9px 11px', borderRadius: 9,
                    border: `2px solid ${def.tipo === t.valor ? 'var(--azul-700)' : 'var(--gris-300)'}`,
                    background: def.tipo === t.valor ? 'var(--azul-100)' : 'white',
                  }}>
                    <input type="radio" name="tipo-examen" checked={def.tipo === t.valor} onChange={() => setTipo(t.valor)} style={{ marginTop: 3 }} />
                    <span>
                      <span style={{ display: 'block', fontWeight: 700, fontSize: 13, color: 'var(--azul-900)' }}>{t.nombre}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: 'var(--gris-600)', lineHeight: 1.45 }}>{t.explicacion}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {def.tipo === 'test' && (
              <div style={{ marginBottom: 14 }}>
                <label style={etiqueta} htmlFor="penalizacion-examen">Cada fallo</label>
                <select id="penalizacion-examen" value={String(PENALIZACIONES.find(p => Math.abs(p.valor - (def.penalizacion ?? 0)) < 0.01)?.valor ?? def.penalizacion ?? 0)}
                  onChange={e => editar(d => ({ ...d, penalizacion: Number(e.target.value) }))} style={{ fontSize: 13 }}>
                  {PENALIZACIONES.map(p => <option key={p.valor} value={String(p.valor)}>{p.texto}</option>)}
                </select>
                <span style={{ fontSize: 11.5, color: 'var(--gris-500)', marginLeft: 8 }}>En blanco ni suma ni resta.</span>
                {/* Con opciones y correcta en todas, el test se imprime y se corrige por cámara. */}
                {def.preguntas.length > 0 && (() => {
                  const faltan = preguntasSinClave(def)
                  return (
                    <div data-estado-clave={faltan.length ? 'incompleta' : 'completa'}
                      style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12, lineHeight: 1.5,
                        background: faltan.length ? 'var(--aviso-fondo)' : 'var(--bien-fondo)', border: `1px solid ${faltan.length ? 'var(--aviso-borde)' : '#86efac'}`, color: faltan.length ? 'var(--aviso-tinta)' : 'var(--bien-tinta)' }}>
                      {faltan.length
                        ? <><strong>{faltan.length} de {def.preguntas.length} pregunta{def.preguntas.length !== 1 ? 's' : ''}</strong> sin opciones o sin la correcta. Con todas completas, el test se podrá imprimir y corregir por cámara.{' '}
                            <button className="btn-secondary" style={{ fontSize: 11.5, marginLeft: 4 }} onClick={() => darOpcionesATodas(4)}>Dar 4 opciones a todas</button></>
                        : <><strong>Test con clave completa:</strong> opciones y correcta en las {def.preguntas.length} preguntas.</>}
                    </div>
                  )
                })()}
              </div>
            )}

            {/* Con IA: en un test, generarlo desde un tema; en un examen de puntos o
                niveles, volcar el que el docente ya tiene (o su planilla) como
                planilla de corrección: clave y reparto de puntos por pregunta. La
                IA local del navegador o cualquier otra, copiando el prompt. */}
            {(
              <div data-ia-bloque={esTest ? 'test' : 'planilla'} style={{ marginBottom: 14, border: '1px solid var(--azul-300)', borderRadius: 10, background: iaAbierta ? 'var(--azul-100)' : 'white' }}>
                <button type="button" data-ia-toggle aria-expanded={iaAbierta} onClick={() => setIaAbierta(a => !a)}
                  style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '9px 14px', fontSize: 13, fontWeight: 700, color: 'var(--azul-900)', cursor: 'pointer' }}>
                  {iaAbierta ? '▾' : '▸'} {esTest ? '🤖 Generar el test con IA' : '🤖 Volcar mi examen como planilla de corrección con IA'}
                  <span style={{ fontWeight: 400, color: 'var(--gris-600)', marginLeft: 8 }}>
                    {esTest
                      ? 'desde la unidad, un tema o un texto; con la IA local o pegando la respuesta de otra'
                      : 'pega el examen que ya tienes y vuelve con la clave y el reparto de puntos de cada pregunta'}
                  </span>
                </button>
                {iaAbierta && (
                  <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: esTest ? '1fr 90px 90px' : '1fr', gap: 10 }}>
                      <div>
                        <label style={etiqueta} htmlFor="ia-contexto">{esTest ? 'De qué va el examen *' : 'Tu examen, tal cual *'}</label>
                        <textarea id="ia-contexto" value={iaContexto} onChange={e => setIaContexto(e.target.value)} rows={esTest ? 3 : 7}
                          style={{ width: '100%', fontSize: 13, resize: 'vertical' }}
                          placeholder={esTest
                            ? 'La unidad, el tema o el texto del que salen las preguntas. Ejemplo: «Os ríos de Galicia: nacemento, afluentes e desembocadura. Texto do libro, páxinas 42-47».'
                            : 'Pega aquí las preguntas del examen que ya has hecho, con sus puntos si los tienen; o la planilla de corrección que ya hayas escrito. La IA no inventa nada: ordena lo tuyo en una fila por pregunta con la respuesta correcta y cómo se reparten los puntos.'} />
                        <AvisoContextoIA />
                      </div>
                      {esTest && <div>
                        <label style={etiqueta} htmlFor="ia-n">Preguntas</label>
                        <input id="ia-n" type="number" min={1} max={60} value={iaN} onChange={e => setIaN(Number(e.target.value))} style={{ width: '100%', fontSize: 13, textAlign: 'center' }} />
                      </div>}
                      {esTest && <div>
                        <label style={etiqueta} htmlFor="ia-opciones">Opciones</label>
                        <select id="ia-opciones" value={iaOpciones} onChange={e => setIaOpciones(Number(e.target.value))} style={{ width: '100%', fontSize: 13 }}>
                          {[2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>}
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button className="btn-secondary" style={{ fontSize: 12.5 }} onClick={copiarPrompt} disabled={!iaContexto.trim()} data-ia-copiar>
                        {promptCopiado ? '✅ Copiado' : '📋 Copiar prompt'}
                      </button>
                      <span style={{ fontSize: 12, color: 'var(--gris-500)' }}>→ pégalo en ChatGPT, Claude o Gemini y trae aquí la respuesta</span>
                      {hasWebGPU() && (
                        <>
                          <div style={{ flex: 1 }} />
                          {ai.isReady || ai.status === 'generando' ? (
                            ai.status === 'generando'
                              ? <button className="btn-secondary" style={{ fontSize: 12.5 }} onClick={ai.cancelar}>✋ Detener</button>
                              : <button className="btn-primary" style={{ fontSize: 12.5 }} onClick={generarConIA} disabled={!iaContexto.trim()}>⚡ Generar con IA local</button>
                          ) : (
                            <button className="btn-primary" style={{ fontSize: 12.5, background: 'var(--bien-tinta)' }} onClick={ai.cargarModelo}
                              disabled={ai.status === 'descargando' || ai.status === 'cargando'}>
                              {ai.status === 'descargando' && `⬇ Descargando Phi-3.5 (${ai.progress}%)`}
                              {ai.status === 'cargando' && '⏳ Cargando modelo…'}
                              {ai.status === 'idle' && '⬇ Descargar IA local (Phi-3.5 · ~2GB)'}
                              {ai.status === 'error' && 'Error — reintentar'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {hasWebGPU() && <AvisoLimitesIALocal que={esTest ? 'examen' : 'planilla'} />}
                    <div>
                      <label style={etiqueta} htmlFor="ia-respuesta">La respuesta de la IA</label>
                      <textarea id="ia-respuesta" data-ia-respuesta value={iaRespuesta} onChange={e => setIaRespuesta(e.target.value)} rows={6}
                        style={{ width: '100%', fontSize: 12, fontFamily: 'ui-monospace, monospace', resize: 'vertical' }}
                        placeholder={esTest
                          ? 'Pega aquí el test. Formato:\n\n1. ¿Onde nace o río Miño?\n   a) Na serra de Meira *\n   b) Nos Ancares\n   c) No Courel\n\nLa correcta lleva un asterisco, o va al final en «Respuestas: 1-a, 2-c…».'
                          : 'Pega aquí la tabla que devuelve la IA. Formato:\n\n| Ítem | Pregunta | Criterio | Tipo | Máximo | Clave | Puntuación | Nivel 1 | … | Notas |\n|---|---|---|---|---|---|---|---|---|---|\n| 1 | Relaciona cada termo | CE1.1 | Respuesta cerrada | 1 | 1-d · 2-e · 3-a | 0,2 cada acerto | | | |\n\nTambién vale la tabla corta: | Pregunta | Puntos | Criterio | Clave | Corrección |'} />
                    </div>
                    {iaError && <div style={{ color: 'var(--mal-tinta)', fontSize: 12.5 }}>❌ {iaError}</div>}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button className="btn-primary" style={{ fontSize: 12.5 }} onClick={() => cargarRespuesta(iaRespuesta, pegadoIA)} disabled={!iaRespuesta.trim()} data-ia-cargar>
                        📥 Cargar como examen
                      </button>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, minHeight: 44, cursor: 'pointer' }}>
                        <input type="checkbox" data-pegado-ia checked={pegadoIA} onChange={e => setPegadoIA(e.target.checked)} />
                        Lo ha escrito una IA
                      </label>
                      <span style={{ fontSize: 11.5, color: 'var(--gris-500)', alignSelf: 'center' }}>Sustituye las preguntas de abajo. Después, revisa y guarda.{esTest ? '' : ' Al corregir, cada pregunta enseña su clave y su reparto.'}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {def.tipo === 'niveles' && (
              <div style={{ marginBottom: 14 }}>
                <span style={etiqueta}>Escala con la que se valora cada pregunta</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {(def.escala ?? []).map((n, i) => (
                    <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input value={n.nombre} onChange={e => setEscala(i, { nombre: e.target.value })}
                        aria-label={`Nombre del nivel ${i + 1}`} style={{ flex: '1 1 160px', fontSize: 13 }} />
                      <input type="number" min={0} step={0.5} value={n.valor} onChange={e => setEscala(i, { valor: Number(e.target.value) })}
                        aria-label={`Puntos del nivel ${n.nombre}`} style={{ width: 64, fontSize: 13, textAlign: 'center' }} />
                      <span style={{ fontSize: 11.5, color: 'var(--gris-500)' }}>pts</span>
                      {(def.escala ?? []).length > 2 && (
                        <button onClick={() => editar(d => ({ ...d, escala: (d.escala ?? []).filter((_, j) => j !== i) }))}
                          aria-label={`Quitar el nivel ${n.nombre}`}
                          style={{ background: 'none', border: 'none', color: 'var(--rojo-500)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
                      )}
                    </div>
                  ))}
                </div>
                <button className="btn-secondary" style={{ fontSize: 12, marginTop: 6 }}
                  onClick={() => editar(d => ({ ...d, escala: [...(d.escala ?? []), { nombre: `Nivel ${(d.escala ?? []).length + 1}`, valor: 0 }] }))}>
                  + Añadir nivel
                </button>
                <div style={{ fontSize: 11.5, color: 'var(--gris-500)', marginTop: 4 }}>
                  El nivel con más puntos da la pregunta entera; los demás, su parte proporcional.
                </div>
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <span style={etiqueta}>La nota del examen</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13 }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 6, cursor: 'pointer' }}>
                  <input type="radio" name="reparto-examen" checked={def.reparto === 'unica'} onChange={() => setReparto('unica')} style={{ marginTop: 3 }} />
                  <span><strong>Es una sola</strong> y va a todos los criterios que evalúa esta prueba.</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 6, cursor: 'pointer' }}>
                  <input type="radio" name="reparto-examen" checked={def.reparto === 'criterios'} onChange={() => setReparto('criterios')} style={{ marginTop: 3 }} />
                  <span><strong>Se reparte por criterios</strong>: cada pregunta dice cuál evalúa y cada criterio recibe la nota de las suyas. Una pregunta de «Todos» cuenta para cada criterio del examen.</span>
                </label>
              </div>
              {def.reparto === 'unica' && criteriosActivos.length > 1 && (
                <div data-aviso-reparto style={{ marginTop: 8, padding: '9px 13px', borderRadius: 8, fontSize: 12, lineHeight: 1.45, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
                  Con una sola nota, los {criteriosActivos.length} criterios de este examen y sus competencias clave reciben lo mismo. Para que cada pregunta cuente en su criterio, reparte por criterios.
                  <button type="button" className="btn-secondary" data-aviso-reparto-activar onClick={() => setReparto('criterios')} style={{ marginLeft: 8, fontSize: 12 }}>
                    Repartir por criterios
                  </button>
                </div>
              )}
            </div>

            {/* Generador: el punto de partida habitual es «10 preguntas de un punto». */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 10, padding: '10px 12px', background: 'var(--gris-50)', borderRadius: 9, border: '1px solid var(--gris-200)' }}>
              <div>
                <label style={etiqueta} htmlFor="gen-n">N.º de preguntas</label>
                <input id="gen-n" type="number" min={1} max={200} value={genN} onChange={e => setGenN(Number(e.target.value))} style={{ width: 80, fontSize: 13, textAlign: 'center' }} />
              </div>
              <div>
                <label style={etiqueta} htmlFor="gen-total">Puntos del examen</label>
                <input id="gen-total" type="number" min={1} step={0.5} value={genTotal} onChange={e => setGenTotal(Number(e.target.value))} style={{ width: 80, fontSize: 13, textAlign: 'center' }} />
              </div>
              <button className="btn-secondary" style={{ fontSize: 12.5 }} onClick={repartir}
                title="Deja ese número de preguntas, todas con los mismos puntos. Las que ya hay conservan su texto y su criterio.">
                ⚖ Repartir a partes iguales
              </button>
              <button className="btn-secondary" style={{ fontSize: 12.5 }} data-aspectos-toggle aria-pressed={conAspectos}
                onClick={() => setConAspectos(v => !v)}
                title="Un aspecto por pregunta («Ríos», «Cálculo»…): el informe de la prueba dirá qué aspectos falla la clase. No cuenta para la nota.">
                🏷 Aspectos
              </button>
              <button className="btn-secondary" style={{ fontSize: 12.5 }} data-planilla-toggle aria-pressed={conPlanilla}
                onClick={() => setConPlanilla(v => !v)}
                title="La planilla de corrección: la respuesta correcta de cada pregunta y cómo se reparten sus puntos. Se enseña al corregir; no cuenta para la nota.">
                🔑 Clave y corrección
              </button>
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--azul-900)' }}>
                {def.preguntas.length} pregunta{def.preguntas.length !== 1 ? 's' : ''} · suman {numero(total)} puntos
              </span>
            </div>

            {/* Los aspectos ya escritos se ofrecen al teclear, para repetirlos igual. */}
            {conAspectos && (
              <datalist id={`aspectos-${instrumentoId}`}>
                {[...new Set(def.preguntas.map(p => p.aspecto).filter((a): a is string => !!a))].map(a => <option key={a} value={a} />)}
              </datalist>
            )}
            {unidadesSinPreguntas.length > 0 && (
              <div data-unidad-sin-preguntas style={{ padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', marginBottom: 8 }}>
                {unidadesSinPreguntas.map(u => `«${u.nombre}»`).join(', ')} no {unidadesSinPreguntas.length === 1 ? 'tiene' : 'tienen'} ninguna pregunta: este examen no le{unidadesSinPreguntas.length === 1 ? '' : 's'} pondrá nota. Asígnale alguna o déjalas en «Todas».
              </div>
            )}
            <div style={{ overflowX: 'auto', marginBottom: 10 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: 'var(--azul-700)', color: 'white' }}>
                    <th style={{ padding: '7px 8px', textAlign: 'center', width: 34 }}>N.º</th>
                    <th style={{ padding: '7px 8px', textAlign: 'left' }}>Pregunta <span style={{ fontWeight: 400, opacity: .8 }}>(opcional: para reconocerla al corregir)</span></th>
                    <th style={{ padding: '7px 8px', textAlign: 'center', width: 84 }}>{def.tipo === 'niveles' ? 'Vale' : 'Puntos'}</th>
                    {def.reparto === 'criterios' && <th style={{ padding: '7px 8px', textAlign: 'left', width: 170 }}>Criterio</th>}
                    {unidadesDeEsteExamen.length > 1 && <th style={{ padding: '7px 8px', textAlign: 'left', width: 150 }}>Unidad</th>}
                    {conAspectos && <th style={{ padding: '7px 8px', textAlign: 'left', width: 150 }}>Aspecto</th>}
                    {conPlanilla && <th style={{ padding: '7px 8px', textAlign: 'left', minWidth: 160 }}>Clave <span style={{ fontWeight: 400, opacity: .8 }}>(respuesta correcta)</span></th>}
                    {conPlanilla && <th style={{ padding: '7px 8px', textAlign: 'left', minWidth: 160 }}>Corrección <span style={{ fontWeight: 400, opacity: .8 }}>(cómo se puntúa)</span></th>}
                    <th style={{ width: 30 }} />
                  </tr>
                </thead>
                <tbody>
                  {def.preguntas.map((p, i) => (
                    <tr key={p.id} style={{ background: i % 2 === 0 ? 'white' : '#f8fafc' }}>
                      <td style={{ padding: 5, textAlign: 'center', color: 'var(--gris-600)', fontWeight: 700 }}>{i + 1}</td>
                      <td style={{ padding: 5 }}>
                        <input value={p.enunciado} onChange={e => setPregunta(i, { enunciado: e.target.value })}
                          aria-label={`Enunciado de la pregunta ${i + 1}`} placeholder={`Pregunta ${i + 1}`}
                          style={{ width: '100%', fontSize: 12.5 }} />
                      </td>
                      <td style={{ padding: 5 }}>
                        <input type="number" min={0.05} step={0.25} value={p.max}
                          onChange={e => setPregunta(i, { max: Number(e.target.value) })}
                          aria-label={`Puntos de la pregunta ${i + 1}`}
                          style={{ width: '100%', fontSize: 12.5, fontWeight: 700, textAlign: 'center' }} />
                      </td>
                      {def.reparto === 'criterios' && (
                        <td style={{ padding: 5 }}>
                          {criteriosActivos.length ? (
                            <select value={p.criterio_id ?? ''} onChange={e => setPregunta(i, { criterio_id: e.target.value || null })}
                              aria-label={`Criterio de la pregunta ${i + 1}`} style={{ width: '100%', fontSize: 12 }}>
                              <option value="">Todos</option>
                              {criteriosActivos.map(c => <option key={c.id} value={c.id} title={c.descripcion}>{c.id}</option>)}
                              {p.criterio_id && !criteriosActivos.some(c => c.id === p.criterio_id) && (
                                <option value={p.criterio_id}>{p.criterio_id} (no asignado)</option>
                              )}
                            </select>
                          ) : (
                            <input value={p.criterio_id ?? ''} onChange={e => setPregunta(i, { criterio_id: e.target.value.trim() || null })}
                              aria-label={`Criterio de la pregunta ${i + 1}`} placeholder="CE1.1 (vacío = todos)"
                              style={{ width: '100%', fontSize: 12 }} />
                          )}
                        </td>
                      )}
                      {unidadesDeEsteExamen.length > 1 && (
                        <td style={{ padding: 5 }}>
                          <select value={p.unidad_id ?? ''} data-pregunta-unidad
                            onChange={e => setPregunta(i, { unidad_id: e.target.value ? Number(e.target.value) : null })}
                            aria-label={`Unidad de la pregunta ${i + 1}`} style={{ width: '100%', fontSize: 12 }}>
                            <option value="">Todas</option>
                            {unidadesDeEsteExamen.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                          </select>
                        </td>
                      )}
                      {conAspectos && (
                        <td style={{ padding: 5 }}>
                          <input value={p.aspecto ?? ''} onChange={e => setPregunta(i, { aspecto: e.target.value || null })}
                            aria-label={`Aspecto de la pregunta ${i + 1}`} placeholder="Ríos, cálculo…" list={`aspectos-${instrumentoId}`}
                            style={{ width: '100%', fontSize: 12 }} />
                        </td>
                      )}
                      {conPlanilla && (
                        <td style={{ padding: 5 }}>
                          <textarea value={p.clave ?? ''} onChange={e => setPregunta(i, { clave: e.target.value || null })} rows={2}
                            aria-label={`Clave de la pregunta ${i + 1}`} placeholder="1-d · 2-e · 3-a"
                            style={{ width: '100%', fontSize: 12, resize: 'vertical', lineHeight: 1.35 }} />
                        </td>
                      )}
                      {conPlanilla && (
                        <td style={{ padding: 5 }}>
                          <textarea value={p.correccion ?? ''} onChange={e => setPregunta(i, { correccion: e.target.value || null })} rows={2}
                            aria-label={`Corrección de la pregunta ${i + 1}`} placeholder="0,25 cada acierto · parcial 0,1"
                            style={{ width: '100%', fontSize: 12, resize: 'vertical', lineHeight: 1.35 }} />
                        </td>
                      )}
                      <td style={{ padding: 3, textAlign: 'center' }}>
                        <button onClick={() => removePregunta(i)} title="Eliminar pregunta" aria-label={`Eliminar la pregunta ${i + 1}`}
                          style={{ background: 'none', border: 'none', color: 'var(--rojo-500)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
                      </td>
                    </tr>
                  )).flatMap((fila, i) => {
                    if (def.tipo !== 'test') return [fila]
                    const p = def.preguntas[i]
                    const opciones = p.opciones ?? []
                    const abierta = opcionesAbiertas.has(p.id) || opciones.length === 0
                    const resumen = opciones.length
                      ? `${opciones.length} opciones · correcta: ${p.correcta != null ? LETRAS[p.correcta] : '—'}`
                      : 'sin opciones'
                    return [fila, (
                      <tr key={`${p.id}-opciones`} data-opciones-de={p.id} style={{ background: i % 2 === 0 ? 'white' : '#f8fafc' }}>
                        <td />
                        <td colSpan={(def.reparto === 'criterios' ? 4 : 3) + (unidadesDeEsteExamen.length > 1 ? 1 : 0) + (conAspectos ? 1 : 0) + (conPlanilla ? 2 : 0)} style={{ padding: '0 5px 8px' }}>
                          <button type="button" onClick={() => alternarOpciones(p.id)} aria-expanded={abierta}
                            style={{ background: 'none', border: 'none', padding: 0, fontSize: 11.5, color: p.correcta != null ? 'var(--verde-500)' : 'var(--aviso-tinta)', cursor: 'pointer', fontWeight: 600 }}>
                            {abierta ? '▾' : '▸'} {resumen}
                          </button>
                          {abierta && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                              {opciones.map((o, j) => (
                                <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <input type="radio" name={`correcta-${p.id}`} checked={p.correcta === j} onChange={() => setPregunta(i, { correcta: j })}
                                    aria-label={`Opción ${LETRAS[j]} de la pregunta ${i + 1} es la correcta`} title="Marcar como correcta" />
                                  <span style={{ fontSize: 12, fontWeight: 800, width: 16, color: p.correcta === j ? 'var(--verde-500)' : 'var(--gris-600)' }}>{LETRAS[j]}</span>
                                  <input value={o} onChange={e => setOpcion(i, j, e.target.value)} aria-label={`Opción ${LETRAS[j]} de la pregunta ${i + 1}`}
                                    placeholder={`Opción ${LETRAS[j]}`} style={{ flex: 1, fontSize: 12 }} />
                                  <button onClick={() => quitarOpcion(i, j)} aria-label={`Quitar la opción ${LETRAS[j]} de la pregunta ${i + 1}`}
                                    style={{ background: 'none', border: 'none', color: 'var(--gris-500)', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}>×</button>
                                </div>
                              ))}
                              {opciones.length < MAX_OPCIONES && (
                                <button className="btn-secondary" style={{ fontSize: 11, alignSelf: 'flex-start' }} onClick={() => addOpcion(i)}>
                                  + opción{opciones.length === 0 ? ' (marca la correcta con el redondel)' : ''}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )]
                  })}
                </tbody>
              </table>
            </div>

            {/* El fichero trae criterios que el instrumento no evalúa en esta
                unidad (el examen pregunta por CA2.2 y PROENS solo le da CA2.1):
                sus preguntas no pondrían nota en ningún sitio. Se elige, por
                criterio y de una vez, adónde van: a uno de los que el
                instrumento sí evalúa o a todos. La otra salida es arreglar la
                programación, que es la que manda. */}
            {sinDestino.length > 0 && (
              <div data-reasignar-criterios style={{ padding: '9px 13px', borderRadius: 8, fontSize: 12, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', marginBottom: 10 }}>
                <div style={{ marginBottom: 6 }}>
                  <strong>{sinDestino.join(', ')}</strong> {sinDestino.length === 1 ? 'no está asignado' : 'no están asignados'} a «{nombreInstrumento}» en la
                  programación{nombreUnidad ? ` de «${nombreUnidad}»` : ''}: sus preguntas no pondrán nota en ningún sitio. Elige a cuál de los criterios del instrumento van, o asígnale el criterio al instrumento en 📋 Programación.
                </div>
                {sinDestino.map(c => {
                  const suyas = def.preguntas.filter(p => p.criterio_id === c)
                  const puntos = suyas.reduce((t, p) => t + p.max, 0)
                  return (
                    <div key={c} data-reasignar-criterio={c} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                      <strong style={{ minWidth: 60 }}>{c}</strong>
                      <span style={{ color: '#78350f' }}>{suyas.length} pregunta{suyas.length === 1 ? '' : 's'} · {numero(puntos, 2)} pt</span>
                      <span aria-hidden="true">→</span>
                      <select value="" aria-label={`Adónde van las preguntas de ${c}`} style={{ fontSize: 12 }}
                        onChange={e => {
                          const v = e.target.value
                          if (v === '') return
                          editar(d => reasignarCriterio(d, c, v === '*' ? null : v))
                        }}>
                        <option value="">Elegir criterio…</option>
                        <option value="*">Todos los del examen</option>
                        {criteriosActivos.map(o => <option key={o.id} value={o.id} title={o.descripcion}>{o.id} · {o.descripcion.slice(0, 60)}{o.descripcion.length > 60 ? '…' : ''}</option>)}
                      </select>
                    </div>
                  )
                })}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn-secondary" style={{ fontSize: 12 }} onClick={addPregunta}>+ Añadir pregunta</button>
            </div>
            </>)}</>)}
          </div>

          <div style={{
            flexShrink: 0, borderTop: '1px solid var(--gris-200)', background: 'var(--gris-50)',
            padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          }}>
            <div style={{ flex: 1, minWidth: 140, fontSize: 12, color: sucio ? 'var(--aviso-tinta)' : 'var(--gris-500)', fontWeight: sucio ? 700 : 400 }}>
              {sucio ? '● Cambios sin guardar' : cargadaId != null ? '✅ Guardado en este dispositivo' : 'Todavía sin guardar'}
            </div>
            {cargadaId != null && (
              <button onClick={borrar}
                style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, cursor: 'pointer', background: 'var(--mal-fondo)', color: 'var(--mal-tinta)', border: '1px solid #fca5a5', fontWeight: 600 }}>
                Eliminar examen
              </button>
            )}
            <button className="btn-secondary" style={{ fontSize: 13 }} onClick={cerrar}>Cerrar</button>
            <button className="btn-primary" style={{ fontSize: 13, padding: '8px 20px' }}
              onClick={guardar} disabled={guardando || def.preguntas.length === 0}>
              {guardando ? 'Guardando…' : '💾 Guardar examen'}
            </button>
          </div>
        </>)}
      </div>
    </div>
  )
}

/** Qué forma debe tener el fichero de un examen, con plantillas. */
function AyudaImportarPrueba({ onCerrar }: { onCerrar: () => void }) {
  const celda = { border: '1px solid var(--gris-300)', padding: '4px 7px', fontSize: 11, textAlign: 'left' as const }
  const cab = { ...celda, background: 'var(--gris-100)', fontWeight: 700 }
  return (
    <div style={{ border: '1px solid var(--azul-300)', background: 'var(--azul-100)', borderRadius: 10, padding: '14px 16px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 13.5, color: 'var(--azul-900)', flex: 1 }}>Cómo preparar el fichero del examen</strong>
        <button onClick={onCerrar} aria-label="Cerrar la ayuda"
          style={{ background: 'none', border: 'none', fontSize: 16, cursor: 'pointer', color: 'var(--gris-600)', lineHeight: 1 }}>×</button>
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--gris-700)', lineHeight: 1.55, marginBottom: 10 }}>
        El examen es <strong>una tabla con una fila por pregunta</strong>, en una hoja de cálculo (.xlsx o .csv) o en Markdown (.md).
        Se lee en este dispositivo y no se sube a ningún sitio.
      </p>
      <div style={{ overflowX: 'auto', marginBottom: 10 }}>
        <table style={{ borderCollapse: 'collapse', background: 'white' }}>
          <tbody>
            <tr><td style={celda}>Prueba de la unidad 1</td><td style={celda} /><td style={celda} /></tr>
            <tr><td style={celda}>Tipo</td><td style={celda}>puntos</td><td style={celda} /></tr>
            <tr><td style={cab}>Pregunta</td><td style={cab}>Puntos</td><td style={cab}>Criterio</td></tr>
            <tr><td style={celda}>1. Define relieve</td><td style={celda}>2</td><td style={celda}>CE1.1</td></tr>
            <tr><td style={celda}>2. Sitúa los ríos</td><td style={celda}>3</td><td style={celda}>CE1.1</td></tr>
            <tr><td style={celda}>3. Presentación</td><td style={celda}>1</td><td style={celda} /></tr>
          </tbody>
        </table>
      </div>
      <ul style={{ fontSize: 12, color: 'var(--gris-700)', lineHeight: 1.6, margin: '0 0 12px 18px', padding: 0 }}>
        <li>La cabecera lleva <strong>Pregunta</strong> y <strong>Puntos</strong>. Los puntos pueden sumar lo que quieras (10, 20, 100…): la nota se pasa sola a 0–10.</li>
        <li><strong>Criterio</strong> es opcional. Si lo rellenas, cada criterio recibe la nota de sus preguntas; una pregunta sin criterio cuenta para todos los criterios del examen.</li>
        <li>Encima de la tabla, cada uno en su fila y todos opcionales: <strong>Tipo</strong> (puntos, test o niveles), <strong>Reparto</strong> (nota única o por criterios),
          {' '}<strong>Penalización</strong> para el test (0,25 o 1/3) y <strong>Escala</strong> para los niveles («Correcta (2)», «Parcial (1)», «En blanco (0)», una por celda).</li>
        <li>Una celda suelta arriba del todo es el título del examen.</li>
        <li>La <strong>planilla con rúbrica por pregunta</strong> (la que devuelve la IA con el prompt de corrección) también se lee tal cual: <strong>Ítem</strong>, <strong>Columna</strong>, <strong>Criterio</strong>, <strong>Máximo</strong>, <strong>Clave</strong>, <strong>Puntuación</strong>, <strong>Nivel 1…6</strong> («0,75 pt · cómo se reconoce») y <strong>Notas</strong>. Al corregir, cada nivel es un botón. En un .xlsx se busca la hoja que tenga la planilla, aunque no sea la primera.</li>
        <li>Un <strong>test con clave</strong> lleva además <strong>Opciones</strong> (separadas por «;») y <strong>Correcta</strong> (la letra). O se escribe como examen en un .md: «1. Pregunta», debajo «a) …», «b) …», y la correcta con un asterisco al final o en una línea «Respuestas: 1-b, 2-c».</li>
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn-secondary" style={{ fontSize: 11.5 }}
          onClick={() => descargar('plantilla-examen.xlsx', pruebaAXlsx(PRUEBA_EJEMPLO), TIPO_XLSX)}>⬇ Plantilla .xlsx</button>
        <button className="btn-secondary" style={{ fontSize: 11.5 }}
          onClick={() => descargar('plantilla-examen.md', pruebaAMarkdown(PRUEBA_EJEMPLO), 'text/markdown;charset=utf-8')}>⬇ Plantilla .md</button>
        <button className="btn-secondary" style={{ fontSize: 11.5 }}
          onClick={() => descargar('ejemplo.eduprueba.json', pruebaAJson(PRUEBA_EJEMPLO), 'application/json')}>⬇ Ejemplo .json</button>
      </div>
    </div>
  )
}

/**
 * Por dónde empezar un examen vacío: los mismos caminos y la misma forma que
 * la rúbrica (`BotonPartida`), para que examen y rúbrica no se parezcan solo
 * en el nombre. Importar va primero: es lo que el docente ya tiene hecho.
 */
function InicioExamen({ esTest, bancoCuantos, onImportar, onPegar, onIA, onBanco, onBlanco, ayuda, onAyuda }: {
  esTest: boolean; bancoCuantos: number
  onImportar: () => void; onPegar: () => void; onIA: () => void; onBanco: () => void; onBlanco: () => void
  ayuda: boolean; onAyuda: () => void
}) {
  return (
    <div data-examen-inicio>
      <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.6, margin: '0 0 14px' }}>
        Este examen todavía está vacío. Elige por dónde empezar:
      </p>
      <div style={{ display: 'grid', gap: 10 }}>
        <span data-examen-partida="importar" style={{ display: 'contents' }}>
          <BotonPartida icono="📥" titulo="Importar un fichero" recomendado={bancoCuantos === 0}
            texto="Tu examen o tu planilla de corrección tal cual: Markdown (.md), hoja de cálculo (.xlsx o .csv) o el .json que te pasó otro docente."
            onClick={onImportar} />
        </span>
        <span data-examen-partida="pegar" style={{ display: 'contents' }}>
          <BotonPartida icono="📋" titulo="Pegar el examen"
            texto="Copia el texto o la tabla de tu documento, o lo que te devolvió una IA, y pégalo: se lee pregunta a pregunta."
            onClick={onPegar} />
        </span>
        <span data-examen-partida="ia" style={{ display: 'contents' }}>
          <BotonPartida icono="🤖" titulo={esTest ? 'Generar el test con IA' : 'Volcarlo con IA'}
            texto={esTest
              ? 'Desde la unidad, un tema o un texto. Copias el prompt, o lo genera la IA local si tu aparato puede.'
              : 'Pegas el examen que ya tienes y la IA lo ordena en una planilla con la clave y el reparto de puntos de cada pregunta.'}
            onClick={onIA} />
        </span>
        <span data-examen-partida="banco" style={{ display: 'contents' }}>
          <BotonPartida icono="📚" titulo={`Elegir de mi banco${bancoCuantos ? ` · ${bancoCuantos}` : ''}`} recomendado={bancoCuantos > 0}
            texto="Los exámenes que ya tienes, de cualquier clase y área. Se copia aquí y lo adaptas."
            onClick={onBanco} />
        </span>
        <span data-examen-partida="blanco" style={{ display: 'contents' }}>
          <BotonPartida icono="✏️" titulo="Empezar en blanco"
            texto="Escribes tú las preguntas y sus puntos, una a una."
            onClick={onBlanco} />
        </span>
      </div>
      <button type="button" onClick={onAyuda} aria-expanded={ayuda}
        style={{ background: 'none', border: 'none', color: 'var(--azul-500)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '10px 0', textDecoration: 'underline', minHeight: 44 }}>
        ¿Cómo preparo el fichero para importarlo?
      </button>
    </div>
  )
}
