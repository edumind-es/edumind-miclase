/**
 * Calificador — matriz alumno × criterio.
 *
 * Organización: pestañas por área, subpestañas por unidad de la programación.
 * Cada celda muestra la nota y el instrumento con el que la programación dice
 * que se evalúa ese criterio; al pulsarla se abre el panel de evaluación.
 * Un criterio sin instrumento asignado sale rayado y explica cómo arreglarlo.
 *
 * Dos vistas de los mismos datos: por criterio (la matriz LOMLOE, 40 columnas
 * en un área real) y por instrumento (una columna por examen, cuaderno o
 * billete de salida, que es como el docente corrige de verdad). El panel de la
 * casilla es el mismo en las dos; lo que cambia es por dónde se entra.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  getUnidades, getMatrizEvaluacion, getResumenCurso, actualizarInstrumento, renombrarInstrumento,
  contarColumna, vaciarColumna, dejarDeContarSinColumna, reasignarCriteriosSinColumna, unidadesBorradasConNotas, recuperarUnidad, dejarDeContarUnidadBorrada, type UnidadBorradaConNotas, deshacerVaciado, asignarCriterioAColumna, quitarCriterioDeColumna, type Vaciado,
  type MatrizEvaluacion, type UnidadConCriterios, type CeldaInstrumento, type ResumenCurso as DatosResumen,
} from '@/db/queries'
import { calificativo } from '@/db/calculo'
import { agruparPorCompetencia, calcularCobertura, mediaDe } from '@/db/cobertura'
import { miniTendencia } from '@/db/diario'
import { useClaseActiva } from '@/contexto/ClaseActiva'
import { useT } from '@/i18n'
import { useParametrosClase } from '@/contexto/useParametrosClase'
import { abreviatura } from '@/ia/instrumentosConfig'
import * as curriculo from '@/curriculo'
import InstrumentosManager from '@/components/InstrumentosManager'
import CeldaEvaluacion from '@/components/CeldaEvaluacion'
import PruebaEditor from '@/components/PruebaEditor'
import InformePrueba from '@/components/InformePrueba'
import InformeActividad from '@/components/InformeActividad'
import MatrizInstrumentos, { columnasPorInstrumento, familiasSinCriterio, type ColumnaInstrumento } from '@/components/MatrizInstrumentos'
import SesionNota from '@/components/SesionNota'
import SesionRecuperacion from '@/components/SesionRecuperacion'
import SesionInstrumento from '@/components/SesionInstrumento'
import ElegirHerramienta from '@/components/ElegirHerramienta'
import PegarColumna from '@/components/PegarColumna'
import MoverColumna from '@/components/MoverColumna'
import ImportarMoodle from '@/components/ImportarMoodle'
import ImprimirTest from '@/components/ImprimirTest'
import EscanerHojas from '@/components/EscanerHojas'
import PreguntasNoCuentan from '@/components/PreguntasNoCuentan'
import PresentacionCalificador from '@/components/PresentacionCalificador'
import ExplicacionNota from '@/components/ExplicacionNota'
import ResumenCurso, { type PeticionExplicacion } from '@/components/ResumenCurso'
import type { Alumno } from '@/db/localDb'
import { trimestreActual } from '@/db/calculo'
import { verNeae } from '@/db/datosSensibles'
import type { ConexionDeCriterio } from '@/db/competenciasClave'
import { estadoCasilla } from '@/db/medidasVista'
import SelloMedida from '@/components/SelloMedida'
import FichaRapidaAlumno, { NombreAlumno } from '@/components/FichaRapidaAlumno'
import MedidasAlumno from '@/components/MedidasAlumno'

import { confirmar } from '@/utils/confirmar'
type Criterio = { id: string; descripcion: string; objetivo_id?: string | null; peso?: number } & ConexionDeCriterio

/** Lo que hace falta para pintar el criterio ampliado donde toca. */
type CriterioAmpliado = {
  criterio: Criterio
  /** Rectángulo de la cabecera, en coordenadas de ventana. */
  ancla: { left: number; right: number; bottom: number }
}

/**
 * Cuánto hay que insistir para que se abra el criterio completo.
 *
 * Dos segundos, y no menos: la cabecera se cruza constantemente al recorrer la
 * matriz con el ratón, y abrirse al roce convertiría el calificador en un
 * parpadeo. Quien lo abre es porque ha ido a buscarlo.
 */
const ESPERA_AMPLIAR = 2000

type Vista = 'criterios' | 'instrumentos'
/** La vista elegida se recuerda en este aparato: es una comodidad, no un dato. */
const CLAVE_VISTA = 'miclase.calificador.vista'
/** Sin elección guardada, null: se decide con los datos (hay instrumentos → por instrumento). */
function vistaGuardada(): Vista | null {
  try {
    const v = localStorage.getItem(CLAVE_VISTA)
    return v === 'instrumentos' || v === 'criterios' ? v : null
  } catch { return null }
}
/**
 * La última unidad abierta en cada área. Sin esto se aterrizaba siempre en
 * «Todo el curso», que es de solo lectura, y había que volver a buscar la
 * unidad cada vez que se entraba a calificar. Se recuerda en el aparato: es
 * comodidad, no dato. Elegir «Todo el curso» a propósito la olvida.
 */
const CLAVE_UNIDAD = 'miclase.calificador.unidad'
function unidadRecordada(asignaturaId: number): number | null {
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_UNIDAD) || '{}') as Record<string, number>
    return typeof todo[asignaturaId] === 'number' ? todo[asignaturaId] : null
  } catch { return null }
}
function recordarUnidad(asignaturaId: number, unidadId: number | null) {
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_UNIDAD) || '{}') as Record<string, number>
    if (unidadId === null) delete todo[asignaturaId]
    else todo[asignaturaId] = unidadId
    localStorage.setItem(CLAVE_UNIDAD, JSON.stringify(todo))
  } catch { /* sin almacenamiento: se olvida y ya */ }
}
/**
 * El número de la unidad: el que lleve en el nombre («UD 3», «Unidade 3.»,
 * «3. Terror na cociña») y, si no lleva ninguno, su posición en la programación.
 */
function numeroDeUnidad(nombre: string, posicion: number): number {
  const m = nombre.match(/^\s*(?:u\.?\s*d\.?|unidade?|ud|tema|t)?\s*(\d{1,2})\b/i)
  return m ? Number(m[1]) : posicion + 1
}
/** Competencias plegadas por área, en este aparato. */
const CLAVE_PLEGADAS = 'miclase.calificador.plegadas'
function plegadasGuardadas(asignaturaId: number | null): Set<string> {
  if (!asignaturaId) return new Set()
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_PLEGADAS) || '{}') as Record<string, string[]>
    return new Set(todo[String(asignaturaId)] ?? [])
  } catch { return new Set() }
}
function guardarPlegadas(asignaturaId: number, plegadas: Set<string>, clave = String(asignaturaId)) {
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_PLEGADAS) || '{}') as Record<string, string[]>
    todo[clave] = [...plegadas]
    localStorage.setItem(CLAVE_PLEGADAS, JSON.stringify(todo))
  } catch { /* sin almacenamiento: se olvida y ya */ }
}
/**
 * Las plegadas de «Todo el curso» van aparte (`<área>:curso`) y, sin
 * elección guardada, son TODAS: el resumen arranca al nivel de la
 * competencia, con quince criterios por cuatro columnas no cabe en un iPad,
 * y se despliega lo que se quiere mirar. Null = aún no ha elegido.
 */
function plegadasCursoGuardadas(asignaturaId: number | null): Set<string> | null {
  if (!asignaturaId) return null
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_PLEGADAS) || '{}') as Record<string, string[]>
    const v = todo[`${asignaturaId}:curso`]
    return v ? new Set(v) : null
  } catch { return null }
}
/** Áreas cuya tarjeta de presentación ya se cerró en este aparato. */
const CLAVE_PRESENTADO = 'miclase.calificador.presentado'
function yaPresentada(asignaturaId: number): boolean {
  try { return (JSON.parse(localStorage.getItem(CLAVE_PRESENTADO) || '[]') as number[]).includes(asignaturaId) } catch { return false }
}
function marcarPresentada(asignaturaId: number) {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_PRESENTADO) || '[]') as number[]
    if (!lista.includes(asignaturaId)) localStorage.setItem(CLAVE_PRESENTADO, JSON.stringify([...lista, asignaturaId]))
  } catch { /* sin almacenamiento: saldrá otra vez, y ya */ }
}

function claseNota(v: number | null | undefined) {
  if (v == null) return ''
  return `cal-${Math.round(v)}`
}

export default function EvaluacionPage() {
  const [params] = useSearchParams()
  const tr = useT()
  // «Calificar solo a este alumno», desde su expediente (`?alumno=`): la tabla
  // se queda en su fila. Se lee una vez; quitarlo devuelve a toda la clase.
  const [soloAlumnoId, setSoloAlumnoId] = useState<number | null>(() => Number(params.get('alumno')) || null)

  // La clase, el área y el trimestre son del contexto: la barra de arriba y
  // las pestañas de área de esta pantalla mueven lo mismo.
  useParametrosClase()
  const {
    grupos, grupo, grupoId, asignaturas, asignatura: asigActual, asignaturaId,
    trimestre, elegirAsignatura, elegirTrimestre, cargando: cargandoClase,
  } = useClaseActiva()

  const [unidades, setUnidades] = useState<UnidadConCriterios[]>([])
  const [unidadId, setUnidadId] = useState<number | null>(null)
  const [matriz, setMatriz] = useState<MatrizEvaluacion | null>(null)
  const [criterios, setCriterios] = useState<Criterio[]>([])
  const [cargando, setCargando] = useState(false)
  const [errorCurriculo, setErrorCurriculo] = useState(false)
  const [managerAbierto, setManagerAbierto] = useState(false)
  /** Alumno cuyas medidas de atención a la diversidad se editan (desde el sello de la fila). */
  const [medidasDe, setMedidasDe] = useState<Alumno | null>(null)
  /** Alumno con la ficha rápida abierta (se abre desde su nombre). */
  const [fichaDe, setFichaDe] = useState<Alumno | null>(null)
  const [refresco, setRefresco] = useState(0)
  /**
   * Casilla abierta. Con `instrumentoId`, se entró desde la vista por
   * instrumento: el panel se centra en ese instrumento y en los criterios
   * que cubre, en vez de en un criterio y sus instrumentos.
   */
  const [celda, setCelda] = useState<{ alumnoIdx: number; criterio: Criterio; instrumentoId?: number } | null>(null)
  /**
   * Casilla de «Todo el curso» que pide explicación. En esa pestaña no se
   * califica: no hay unidad en la que anotar y la casilla es un resumen, así
   * que pulsarla abre «de dónde sale esta nota» en vez del panel de edición.
   */
  const [explicar, setExplicar] = useState<PeticionExplicacion | null>(null)
  const resumenDelCurso = unidadId === null && unidades.length > 0
  /** Los tres trimestres y la final, solo en «Todo el curso». */
  const [resumen, setResumen] = useState<DatosResumen | null>(null)
  const [vistaElegida, setVistaElegida] = useState<Vista | null>(vistaGuardada)
  /** Los avisos de la programación van tras un contador: no empujan la matriz. */
  const [avisosAbiertos, setAvisosAbiertos] = useState(false)
  const [sesion, setSesion] = useState<ColumnaInstrumento | null>(null)
  /** Columna sin herramienta cuya cabecera ha pedido definirla. */
  const [definirEn, setDefinirEn] = useState<ColumnaInstrumento | null>(null)
  /** Columna sin herramienta que se está calificando con nota directa, toda la clase. */
  const [notaEn, setNotaEn] = useState<ColumnaInstrumento | null>(null)
  const [pegarEn, setPegarEn] = useState<ColumnaInstrumento | null>(null)
  /** Columna cuyas notas de esta unidad se van a llevar a otro instrumento. */
  const [moverEn, setMoverEn] = useState<ColumnaInstrumento | null>(null)
  /**
   * Resultado de vaciar o mover una columna, para decirlo y, en el vaciado,
   * poder deshacerlo mientras la pantalla siga abierta. Las notas vaciadas
   * quedan además como fantasma, recuperables casilla a casilla.
   */
  const [columnaAviso, setColumnaAviso] = useState<{ texto: string; vaciado?: Vaciado; renombrado?: { id: number; nombre: string } } | null>(null)
  /** Importador del CSV de Edixgal (Moodle) abierto. */
  const [importarMoodle, setImportarMoodle] = useState(false)
  const [imprimirEn, setImprimirEn] = useState<ColumnaInstrumento | null>(null)
  const [editarExamenEn, setEditarExamenEn] = useState<ColumnaInstrumento | null>(null)
  const [informeEn, setInformeEn] = useState<ColumnaInstrumento | null>(null)
  const [informeActividadEn, setInformeActividadEn] = useState<ColumnaInstrumento | null>(null)
  const [escanearEn, setEscanearEn] = useState<ColumnaInstrumento | null>(null)
  const [noCuentanEn, setNoCuentanEn] = useState<ColumnaInstrumento | null>(null)
  const [presentacionCerrada, setPresentacionCerrada] = useState(false)
  /** Competencias (CE1, CE2…) plegadas a una sola columna en la vista por criterio. */
  const [plegadas, setPlegadas] = useState<Set<string>>(() => plegadasGuardadas(null))
  const [coberturaAbierta, setCoberturaAbierta] = useState(false)
  useEffect(() => { setPlegadas(plegadasGuardadas(asignaturaId)); setPlegadasCurso(plegadasCursoGuardadas(asignaturaId)) }, [asignaturaId])
  const alternarPlegada = (numero: string) => setPlegadas(prev => {
    const s = new Set(prev)
    if (s.has(numero)) s.delete(numero); else s.add(numero)
    if (asignaturaId) guardarPlegadas(asignaturaId, s)
    return s
  })
  /** Competencias plegadas en «Todo el curso»: aparte de las de las unidades. */
  const [plegadasCurso, setPlegadasCurso] = useState<Set<string> | null>(() => plegadasCursoGuardadas(null))
  const competenciasDelArea = useMemo(() => agruparPorCompetencia(criterios).map(g => g.numero), [criterios])
  const plegadasCursoEfectivas = plegadasCurso ?? new Set(competenciasDelArea)
  const fijarPlegadasCurso = (s: Set<string>) => {
    setPlegadasCurso(s)
    if (asignaturaId) guardarPlegadas(asignaturaId, s, `${asignaturaId}:curso`)
  }
  const alternarPlegadaCurso = (numero: string) => {
    const s = new Set(plegadasCursoEfectivas)
    if (s.has(numero)) s.delete(numero); else s.add(numero)
    fijarPlegadasCurso(s)
  }
  const todasPlegadasCurso = competenciasDelArea.every(n => plegadasCursoEfectivas.has(n))

  const cambiarVista = (v: Vista) => {
    setVistaElegida(v)
    try { localStorage.setItem(CLAVE_VISTA, v) } catch { /* sin almacenamiento: se olvida y ya */ }
  }

  // ── Criterio ampliado ───────────────────────────────────────────────────
  // La cabecera recorta el criterio a dos líneas. Insistiendo sobre ella —con
  // el ratón quieto o manteniendo el dedo— se abre entero, porque para decidir
  // con qué evaluar hay que leerlo completo y no a trozos.
  const [ampliado, setAmpliado] = useState<CriterioAmpliado | null>(null)
  const relojAmpliar = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelarAmpliar = () => {
    if (relojAmpliar.current) { clearTimeout(relojAmpliar.current); relojAmpliar.current = null }
  }
  const cerrarAmpliado = () => { cancelarAmpliar(); setAmpliado(null) }

  /** Arranca la cuenta atrás. El rectángulo se mide al abrir, no al empezar:
   *  entre medias se puede haber desplazado la tabla de lado. */
  const empezarAmpliar = (criterio: Criterio, th: HTMLElement) => {
    cancelarAmpliar()
    relojAmpliar.current = setTimeout(() => {
      const r = th.getBoundingClientRect()
      setAmpliado({ criterio, ancla: { left: r.left, right: r.right, bottom: r.bottom } })
    }, ESPERA_AMPLIAR)
  }

  // Se va con cualquier gesto que diga «ya no estoy mirando esto»: un clic, la
  // tecla de escape, o mover la tabla debajo —si no, quedaría flotando sobre
  // una columna que ya no es la suya—.
  useEffect(() => {
    if (!ampliado) return
    const fuera = () => cerrarAmpliado()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrarAmpliado() }
    window.addEventListener('click', fuera)
    window.addEventListener('keydown', tecla)
    window.addEventListener('scroll', fuera, true)   // true: también al rodar la tabla
    window.addEventListener('resize', fuera)
    return () => {
      window.removeEventListener('click', fuera)
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('scroll', fuera, true)
      window.removeEventListener('resize', fuera)
    }
  }, [ampliado])

  // Un temporizador a medias cuando la pantalla se desmonta abriría el panel
  // sobre otra cosa, o sobre nada.
  useEffect(() => cancelarAmpliar, [])

  // La unidad sigue siendo de esta pantalla: es una subdivisión del
  // calificador, no del contexto de trabajo.
  const unidadParam = params.get('unidad_id')

  // ── Carga en cascada ──────────────────────────────────────────────────

  // Al cambiar de área, la unidad activa deja de tener sentido:
  // conservarla dejaba la matriz vacía sin explicar por qué.
  useEffect(() => {
    if (!asignaturaId) { setUnidades([]); setUnidadId(null); return }
    getUnidades(asignaturaId).then(us => {
      setUnidades(us)
      const pedida = unidadParam ? Number(unidadParam) : null
      if (pedida && us.some(u => u.id === pedida)) { setUnidadId(pedida); return }
      // Sin unidad en la URL, la última que se abrió en esta área, pero solo
      // si es del trimestre de la barra: la casilla lleva el trimestre de la
      // barra, y abrir en enero la unidad de diciembre invitaría a poner las
      // notas nuevas en una unidad del trimestre pasado.
      const recordada = us.find(u => u.id === unidadRecordada(asignaturaId))
      setUnidadId(recordada && (!recordada.trimestre || recordada.trimestre === trimestre) ? recordada.id! : null)
    })
  }, [asignaturaId, unidadParam])

  // Criterios del currículo (empaquetado en la app; el servidor, de reserva)
  useEffect(() => {
    const asig = asignaturas.find(a => a.id === asignaturaId)
    if (!asig || !grupo) { setCriterios([]); return }

    curriculo.criterios(asig.nombre, grupo.curso, grupo.etapa, asig.comunidad || grupo.comunidad)
      .then((all: Criterio[]) => { setCriterios(all); setErrorCurriculo(false) })
      .catch(() => { setCriterios([]); setErrorCurriculo(true) })
  }, [asignaturaId, asignaturas, grupo])

  // Matriz local. En «Todo el curso» se cargan los tres trimestres de golpe
  // (`getResumenCurso`) y `matriz` pasa a ser la del trimestre de la barra,
  // para que avisos y cobertura sigan leyendo lo de siempre.
  useEffect(() => {
    if (!asignaturaId) { setMatriz(null); setResumen(null); return }
    setCargando(true)
    let vigente = true
    const carga = resumenDelCurso
      ? getResumenCurso(asignaturaId).then(r => { if (!vigente) return; setResumen(r); setMatriz(r ? r.porTrimestre[trimestre] ?? r.porTrimestre[1] : null) })
      : getMatrizEvaluacion(asignaturaId, unidadId, trimestre).then(m => { if (!vigente) return; setResumen(null); setMatriz(m) })
    carga.then(() => { if (vigente) setCargando(false) }).catch(() => { if (vigente) setCargando(false) })
    // Una carga que llega tarde no pisa a la siguiente: al abrir directamente
    // en una unidad, la matriz de «todo el curso» (más lenta) llegaba después
    // y la pantalla enseñaba una unidad con los datos de otra vista.
    return () => { vigente = false }
  }, [asignaturaId, unidadId, trimestre, refresco, resumenDelCurso])

  // ── Derivados ─────────────────────────────────────────────────────────

  const columnas = useMemo(() => {
    if (!matriz) return []
    if (matriz.criteriosDeUnidad) {
      return criterios.filter(c => matriz.criteriosDeUnidad!.has(c.id))
    }
    return criterios
  }, [criterios, matriz])

  const todosLosAlumnos: Alumno[] = matriz?.alumnos ?? []
  // Si el alumno pedido no es de esta clase, se enseña la clase entera.
  const soloAlumno = soloAlumnoId != null ? todosLosAlumnos.find(a => a.id === soloAlumnoId) ?? null : null
  const alumnos: Alumno[] = soloAlumno ? [soloAlumno] : todosLosAlumnos
  const unidadActual = unidades.find(u => u.id === unidadId)
  /** Abrir una unidad (o «Todo el curso») desde las pestañas: se recuerda. */
  const elegirUnidad = (id: number | null) => {
    setUnidadId(id)
    if (asignaturaId) recordarUnidad(asignaturaId, id)
  }
  // Al cambiar de área vuelve a decidirse si toca presentarla.
  useEffect(() => { setPresentacionCerrada(false) }, [asignaturaId])

  /** Las columnas de la vista por instrumento: cada uno con los criterios que cubre aquí. */
  const columnasInstr = useMemo(
    () => (matriz ? columnasPorInstrumento(matriz, columnas) : []),
    [matriz, columnas])

  /**
   * Vaciar una columna en la unidad y trimestre que se miran. Se cuenta antes
   * y el `confirm` dice unidad, instrumento y cifras; nada se hace sin él.
   */
  const vaciarColumnaActual = async (col: ColumnaInstrumento) => {
    if (!unidadId || !unidadActual) return
    const n = await contarColumna(col.ins.instrumento_id, unidadId, trimestre)
    if (n.calificaciones + n.diario === 0) {
      setColumnaAviso({ texto: `«${col.ins.nombre}» no tiene nada en «${unidadActual.nombre}» (${trimestre}º trimestre).` })
      return
    }
    const partes = [
      `${n.calificaciones} nota${n.calificaciones !== 1 ? 's' : ''}`,
      n.con_respuestas ? `${n.con_respuestas} con respuestas de examen` : '',
      n.diario ? `${n.diario} registro${n.diario !== 1 ? 's' : ''} del diario` : '',
    ].filter(Boolean).join(', ')
    if (!await confirmar({ texto: `Vaciar «${col.ins.nombre}» solo en «${unidadActual.nombre}» (${trimestre}º trimestre):\n· ${partes}, de ${n.alumnos} alumno${n.alumnos !== 1 ? 's' : ''}.\n\nLas notas no se borran: quedan como nota anterior (fantasma), sin contar, y se recuperan desde la casilla o con «Deshacer». Las demás unidades y el instrumento no cambian.`, aceptar: 'Vaciar la columna', peligro: true })) return
    const v = await vaciarColumna(col.ins.instrumento_id, unidadId, trimestre)
    setColumnaAviso({ texto: `Vaciada «${col.ins.nombre}» en «${unidadActual.nombre}»: ${partes}. Siguen como nota anterior en cada casilla.`, vaciado: v })
    setRefresco(r => r + 1)
  }
  const deshacerVaciadoActual = async () => {
    if (!columnaAviso?.vaciado) return
    await deshacerVaciado(columnaAviso.vaciado)
    setColumnaAviso({ texto: 'Vaciado deshecho: las notas vuelven a contar.' })
    setRefresco(r => r + 1)
  }
  // Cambiar de unidad o de área deja el aviso sin sentido.
  useEffect(() => { setColumnaAviso(null) }, [asignaturaId, unidadId, trimestre])

  /**
   * Notas que cuentan sin columna en la unidad que se mira: o la programación
   * vuelve a asignar sus criterios al instrumento (y vuelven a verse), o
   * dejan de contar y quedan como nota anterior. Nada sin que el docente lo pida.
   */
  /** Unidades eliminadas del área cuyas notas siguen contando, sin columna que las enseñe. */
  const [unidadesBorradas, setUnidadesBorradas] = useState<UnidadBorradaConNotas[]>([])
  useEffect(() => {
    let vigente = true
    if (!asignaturaId) { setUnidadesBorradas([]); return }
    unidadesBorradasConNotas(asignaturaId).then(u => { if (vigente) setUnidadesBorradas(u) }).catch(() => { if (vigente) setUnidadesBorradas([]) })
    return () => { vigente = false }
  }, [asignaturaId, refresco])

  const resolverUnidadBorrada = async (u: UnidadBorradaConNotas, que: 'recuperar' | 'quitar') => {
    try {
      if (que === 'recuperar') {
        await recuperarUnidad(u.unidad_id)
        setColumnaAviso({ texto: tr('unidadBorrada.recuperada', { nombre: u.nombre }) })
      } else {
        if (!await confirmar({
          titulo: tr('unidadBorrada.preguntaTitulo', { notas: u.notas, nombre: u.nombre }),
          texto: tr('unidadBorrada.preguntaTexto'), aceptar: tr('unidadBorrada.quitar'), peligro: true,
        })) return
        const { quitadas } = await dejarDeContarUnidadBorrada(u.unidad_id)
        setColumnaAviso({ texto: tr('unidadBorrada.quitadas', { notas: quitadas, nombre: u.nombre }) })
      }
      setRefresco(r => r + 1)
    } catch (e) {
      setColumnaAviso({ texto: `No se ha podido: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  const resolverSinColumna = async (f: { instrumento_id: number; nombre: string; notas: number; criterios: string[] }, que: 'asignar' | 'quitar') => {
    if (!unidadId || !unidadActual) return
    try {
      if (que === 'asignar') {
        const hechos = await reasignarCriteriosSinColumna(f.instrumento_id, unidadId, trimestre)
        setColumnaAviso({ texto: `«${f.nombre}» vuelve a evaluar ${hechos.join(', ')} en «${unidadActual.nombre}»: sus notas ya tienen columna.` })
      } else {
        if (!await confirmar({
          titulo: `¿Que las ${f.notas} nota${f.notas !== 1 ? 's' : ''} de «${f.nombre}» sin columna dejen de contar?`,
          texto: `Solo en «${unidadActual.nombre}» (${trimestre}º trimestre), en ${f.criterios.join(', ')}.\n\nNo se borran: quedan como nota anterior, sin contar. Si más adelante vuelves a asignar el criterio al instrumento, saldrán en su columna y podrás recuperarlas desde la casilla.`,
          aceptar: 'Que dejen de contar', peligro: true,
        })) return
        const { quitadas: n, delDiario } = await dejarDeContarSinColumna(f.instrumento_id, unidadId, trimestre)
        setColumnaAviso({
          texto: `${n} nota${n !== 1 ? 's' : ''} de «${f.nombre}» ya no cuenta${n !== 1 ? 'n' : ''} en «${unidadActual.nombre}». Sigue${n !== 1 ? 'n' : ''} guardada${n !== 1 ? 's' : ''} como nota anterior.`
            + (delDiario ? ` ${delDiario} sale${delDiario !== 1 ? 'n' : ''} del diario de evaluación y sigue${delDiario !== 1 ? 'n' : ''} contando: mientras existan sus registros la nota se vuelve a calcular. Vuelve a asignar el criterio para verla${delDiario !== 1 ? 's' : ''} y gestionar los registros.` : ''),
        })
      }
      setRefresco(r => r + 1)
    } catch (e) {
      setColumnaAviso({ texto: `No se ha podido: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  /** Abrir el panel de un alumno centrado en un instrumento. */
  const abrirPorInstrumento = (alumnoIdx: number, col: ColumnaInstrumento) =>
    setCelda({ alumnoIdx, criterio: col.criterios[0], instrumentoId: col.ins.instrumento_id })
  /** Abrir una casilla por criterio. En «Todo el curso» las casillas son de `ResumenCurso` y explican. */
  const abrirPorCriterio = (alumnoIdx: number, criterio: Criterio) => setCelda({ alumnoIdx, criterio })

  // Sin elección guardada, la vista por instrumento en cuanto hay con qué:
  // es la que habla el idioma del aula. La matriz LOMLOE queda a un clic.
  const vista: Vista = vistaElegida ?? (columnasInstr.length > 0 ? 'instrumentos' : 'criterios')
  const mostrarPresentacion = !!asignaturaId && !presentacionCerrada && !yaPresentada(asignaturaId)
    && !!matriz && alumnos.length > 0 && columnasInstr.length > 0
  const cerrarPresentacion = () => { if (asignaturaId) marcarPresentada(asignaturaId); setPresentacionCerrada(true) }

  // Dos motivos distintos para que una casilla salga rayada, y el docente
  // arregla cada uno en un sitio: uno en la programación, el otro cambiando
  // de pestaña de trimestre.
  const sinInstrumento = useMemo(() => {
    if (!matriz) return 0
    // En «Todo el curso» cuenta lo que no se evalúa en ningún trimestre.
    if (resumen) return columnas.filter(c => ![1, 2, 3].some(t => resumen.porTrimestre[t]?.porCriterio.get(c.id)?.length)).length
    return columnas.filter(c =>
      !(matriz.porCriterio.get(c.id)?.length) && !matriz.criteriosFueraDeTrimestre.has(c.id)
    ).length
  }, [columnas, matriz, resumen])

  // En el resumen se ven los tres trimestres: no hay «fuera de trimestre».
  const fueraDeTrimestre = useMemo(() => {
    if (!matriz || resumen) return 0
    return columnas.filter(c => matriz.criteriosFueraDeTrimestre.has(c.id)).length
  }, [columnas, matriz, resumen])

  /** Familias con peso que no tienen columna en esta unidad: el gestor dice 20 %
   *  y la matriz no lo enseña, porque ningún criterio las tiene asignadas. */
  const sinColumna = useMemo(
    () => (matriz && unidadId ? familiasSinCriterio(matriz, columnasInstr, trimestre) : []),
    [matriz, columnasInstr, trimestre, unidadId])
  /** Avisos de la programación que hay ahora mismo, para el contador de la barra. */
  const nAvisos = (sinInstrumento > 0 ? 1 : 0) + (fueraDeTrimestre > 0 ? 1 : 0)
    + (vista === 'instrumentos' && sinColumna.length > 0 ? 1 : 0)
    + (vista === 'instrumentos' && matriz?.familiasConDatosEscondidos.length ? 1 : 0)
    + (matriz?.notasSinColumna.length ? 1 : 0)
    + (unidadesBorradas.length ? 1 : 0)
    + (matriz?.examenesRepetidos.length ? 1 : 0)

  /** Nota fantasma de una casilla (la anterior a un recálculo), si la tiene. */
  const fantasmaCelda = (alumnoId: number, criterioId: string, instrs: CeldaInstrumento[]) => {
    if (!matriz) return null
    for (const ins of instrs) {
      const c = matriz.calificaciones[`${alumnoId}:${criterioId}:${ins.instrumento_id}:${trimestre}`]
      if (c?.valor_anterior != null) return { valor: c.valor_anterior, motivo: c.anterior_motivo ?? '' }
    }
    return null
  }

  // Criterios con alguna nota fantasma: su columna se duplica. La copia va
  // delante, semitranslúcida, con la nota anterior; la de siempre es la que cuenta.
  const conFantasma = useMemo(() => {
    const ids = new Set<string>()
    if (matriz) for (const c of Object.values(matriz.calificaciones)) if (c.valor_anterior != null) ids.add(c.criterio_id)
    return ids
  }, [matriz])

  /**
   * Lo que pesa en el área de cada casilla: las familias (o instrumentos
   * sueltos), una vez, con su color. Los hijos quedan dentro de la suya.
   */
  const cabecerasDe = (instrs: CeldaInstrumento[]) => {
    const vistos = new Map<number, { id: number; nombre: string; peso: number; color: string; hijos: CeldaInstrumento[] }>()
    for (const i of instrs) {
      const id = i.familia_id ?? i.instrumento_id
      const cab = vistos.get(id) ?? { id, nombre: i.familia_nombre ?? i.nombre, peso: i.familia_peso, color: i.color, hijos: [] }
      if (i.familia_id != null) cab.hijos.push(i)
      else cab.color = i.color
      vistos.set(id, cab)
    }
    // El color de una familia con hijos es el del primero: la columna de la familia no existe como tal.
    for (const cab of vistos.values()) if (cab.hijos.length && !instrs.some(i => i.instrumento_id === cab.id)) cab.color = cab.hijos[0].color
    return [...vistos.values()]
  }

  const notaCelda = (alumnoId: number, criterioId: string, instrs: CeldaInstrumento[]) => {
    if (!matriz || !instrs.length) return null
    // La media ponderada de las familias con nota: la de una familia con hijos
    // es la nota virtual que funde a sus hijos, la misma del boletín.
    let suma = 0, pesos = 0
    for (const cab of cabecerasDe(instrs)) {
      const c = matriz.calificaciones[`${alumnoId}:${criterioId}:${cab.id}:${trimestre}`]
      if (c?.valor == null) continue
      const p = cab.peso > 0 ? cab.peso : 1
      suma += c.valor * p
      pesos += p
    }
    return pesos > 0 ? Math.round((suma / pesos) * 10) / 10 : null
  }

  /** Las columnas por competencia; cada grupo sabe si está plegado. */
  const competencias = useMemo(() => agruparPorCompetencia(columnas).map(g => ({ ...g, plegada: plegadas.has(g.numero) })), [columnas, plegadas])

  /** Qué queda por evaluar en lo que se mira, con la misma nota que pinta la casilla.
   *  En «Todo el curso», la nota final del criterio: lo evaluable es lo de cualquier trimestre. */
  const cobertura = useMemo(() => {
    if (!matriz) return null
    if (resumen) {
      const evaluables = columnas.filter(c => [1, 2, 3].some(t => resumen.porTrimestre[t]?.porCriterio.get(c.id)?.length)).map(c => c.id)
      return calcularCobertura(alumnos.map(a => a.id!), evaluables,
        (a, c) => resumen.notas.get(a)?.criterios.find(x => x.criterio_id === c)?.final ?? null)
    }
    const evaluables = columnas.filter(c => (matriz.porCriterio.get(c.id)?.length ?? 0) > 0).map(c => c.id)
    return calcularCobertura(alumnos.map(a => a.id!), evaluables,
      (a, c) => notaCelda(a, c, matriz.porCriterio.get(c) ?? []))
  }, [matriz, resumen, columnas, alumnos, trimestre])

  /** Cabecera de una competencia plegada: una sola columna. */
  const thPlegado = (g: typeof competencias[number]) => (
    <th key={`plegado-${g.numero}`} scope="col" className="criterio-th plegado" data-plegado={g.etiqueta}
      onClick={() => alternarPlegada(g.numero)} title={`${g.etiqueta}: ${g.criterios.map(c => c.id).join(', ')}. Pulsa para desplegar.`}>
      <div className="criterio-th-id">{g.etiqueta} ▸</div>
      <div className="criterio-th-desc">{g.criterios.length} criterios plegados · media</div>
    </th>
  )
  /** Casilla de una competencia plegada: la media del alumno en sus criterios. */
  const tdPlegado = (al: Alumno, g: typeof competencias[number]) => {
    const { media, conNota } = mediaDe(g.criterios.map(c => notaCelda(al.id!, c.id, matriz?.porCriterio.get(c.id) ?? [])))
    return (
      <td key={`plegado-${g.numero}`} className="celda plegado">
        <button type="button" className={`celda-btn ${claseNota(media)}`} data-celda-plegada
          onClick={() => alternarPlegada(g.numero)}
          title={`${al.apellidos}, ${al.nombre} · ${g.etiqueta}: media de ${conNota} de ${g.criterios.length} criterios. Pulsa para desplegar.`}>
          <span>{media == null ? '·' : media}</span>
          {conNota > 0 && conNota < g.criterios.length && <span className="celda-instr"><b>{conNota}/{g.criterios.length}</b></span>}
        </button>
      </td>
    )
  }

  // ── Estados vacíos ────────────────────────────────────────────────────

  if (cargandoClase) return <p style={{ color: 'var(--gris-600)' }}>Cargando…</p>

  if (grupos.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48 }}>
        <div style={{ fontSize: 34, marginBottom: 10 }}>👥</div>
        <p style={{ color: 'var(--gris-600)', marginBottom: 16 }}>
          Todavía no tienes ninguna clase. Créala y podrás evaluar.
        </p>
        <Link to="/grupos/nuevo" className="btn-primary" style={{ padding: '10px 20px', borderRadius: 8, background: 'var(--azul-700)', color: 'white', fontWeight: 600 }}>
          Crear mi primera clase →
        </Link>
      </div>
    )
  }

  return (
    <>
      {/* A la vista, no plegado: con un solo alumno en la tabla hay que saber por qué y cómo volver */}
      {soloAlumno && (
        <div data-solo-alumno={soloAlumno.id} role="status"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', margin: '14px 0 0', padding: '10px 14px', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', fontSize: 14 }}>
          <span style={{ flex: '1 1 260px' }}>
            <strong>{tr('soloAlumno.titulo', { nombre: `${soloAlumno.nombre} ${soloAlumno.apellidos}` })}</strong>{' '}
            {tr('soloAlumno.columnas')}
          </span>
          <button type="button" className="btn-secondary" data-solo-alumno-quitar style={{ minHeight: 44, padding: '0 14px' }} onClick={() => setSoloAlumnoId(null)}>
            {tr('soloAlumno.todaLaClase')}
          </button>
          <Link className="btn-secondary" to={`/expediente/${soloAlumno.id}${grupoId ? `?grupo_id=${grupoId}` : ''}`} data-solo-alumno-expediente
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', textDecoration: 'none' }}>
            {tr('soloAlumno.expediente')}
          </Link>
        </div>
      )}
      {/* Cabecera: la unidad y lo poco que no es la matriz, en una sola fila */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0', flexWrap: 'wrap', gap: 10 }}>
        {/* El título no ocupa fila: la barra de arriba ya dice clase y área, y lo
            que importa aquí es la unidad. Sigue en el documento para el lector de pantalla. */}
        <h1 className="page-title" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', margin: 0 }}>Calificador</h1>
        {asignaturaId && unidades.length > 0 ? (
          <label className="unidad-selector">
            <span>Unidad</span>
            <select data-unidad-select aria-label="Unidad" value={unidadId ?? ''}
              onChange={e => elegirUnidad(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Todo el curso · resumen, solo lectura</option>
              {unidades.map((u, i) => (
                <option key={u.id} value={u.id} data-unidad-nombre={u.nombre}>
                  {/^\s*UD\s*\d/i.test(u.nombre) ? u.nombre : `UD${numeroDeUnidad(u.nombre, i)} · ${u.nombre}`}{u.trimestre ? ` · T${u.trimestre}` : ''} · {u.criterios.length} crit.
                </option>
              ))}
            </select>
          </label>
        ) : <span />}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {nAvisos > 0 && (
            <button type="button" className="btn-secondary" data-avisos-toggle aria-expanded={avisosAbiertos}
              onClick={() => setAvisosAbiertos(v => !v)} style={{ fontSize: 13, borderColor: 'var(--aviso-fuerte)', color: 'var(--aviso-tinta)' }}
              title="Cosas de la programación que conviene revisar; no impiden calificar">
              {avisosAbiertos ? '▴' : '▾'} {nAvisos} aviso{nAvisos !== 1 ? 's' : ''}
            </button>
          )}
          {asignaturaId && (
            <div className="vista-conmutador" role="group" aria-label="Vista del calificador">
              <button type="button" data-vista="criterios" aria-pressed={vista === 'criterios'}
                onClick={() => cambiarVista('criterios')}
                title="Una columna por criterio de evaluación">
                Por criterio
              </button>
              <button type="button" data-vista="instrumentos" aria-pressed={vista === 'instrumentos'}
                onClick={() => cambiarVista('instrumentos')}
                title="Una columna por instrumento: examen, cuaderno, billete de salida…">
                Por instrumento
              </button>
            </div>
          )}
          {asignaturaId && vista === 'instrumentos' && columnasInstr.length > 0 && alumnos.length > 0 && !resumenDelCurso && (
            <button className="btn-secondary" data-importar-moodle-abrir style={{ fontSize: 13 }}
              onClick={() => setImportarMoodle(true)}
              title="Traer las notas del libro de calificaciones de Edixgal (CSV exportado de Moodle)">
              📥 Importar CSV de Edixgal
            </button>
          )}
          {asignaturaId && (
            <button className="btn-secondary" style={{ fontSize: 13 }}
              onClick={() => setManagerAbierto(true)}
              title="Gestionar instrumentos: nombre, tipo, peso, trimestres y rúbrica">
              ⚙ Instrumentos
            </button>
          )}
        </div>
      </div>

      {/* Sin áreas configuradas */}
      {asignaturas.length === 0 ? (
        <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
          <div style={{ fontSize: 30, marginBottom: 8 }}>📚</div>
          <strong style={{ display: 'block', marginBottom: 6, color: 'var(--gris-900)' }}>
            Esta clase aún no tiene áreas
          </strong>
          Elige las áreas que impartes y aparecerán aquí como pestañas, cada una con sus criterios LOMLOE.{' '}
          <Link to={`/grupos/${grupoId}?pestana=areas`} style={{ color: 'var(--azul-500)', fontWeight: 600 }}>
            Elegir áreas →
          </Link>
        </div>
      ) : (
        <>
          {resumenDelCurso && (
            <div className="unidad-actual resumen-curso" data-resumen-curso>
              <span>
                <strong>Todo el curso</strong> · solo lectura: los tres trimestres (1T · 2T · 3T) y la nota final, {vista === 'criterios' ? 'por criterio' : 'por instrumento'}.
                <span className="trim"> El trimestre de la barra no manda aquí. Pulsa una casilla para ver de dónde sale; para calificar, entra en una unidad.</span>
              </span>
              {vista === 'criterios' && competenciasDelArea.length > 0 && (
                <button type="button" className="tab-unidad-modo" data-plegar-todas aria-pressed={todasPlegadasCurso}
                  onClick={() => fijarPlegadasCurso(todasPlegadasCurso ? new Set() : new Set(competenciasDelArea))}
                  title={todasPlegadasCurso ? 'Ver todos los criterios, uno a uno' : 'Una columna por competencia, con la media'}>
                  {todasPlegadasCurso ? '▾ Desplegar todas' : '▸ Plegar todas'}
                </button>
              )}
            </div>
          )}
          {unidades.length > 0 ? null : (
            <div className="card" style={{ margin: '14px 0', padding: '14px 18px', fontSize: 13, color: 'var(--aviso-tinta)', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', boxShadow: 'none' }}>
              <strong>Esta área no tiene programación todavía.</strong>{' '}
              Sin unidades puedes calificar sobre todos los criterios, pero no sabrás con qué instrumento evaluar cada uno.{' '}
              <Link to={`/grupos/${grupoId}?pestana=areas`} style={{ color: 'var(--azul-500)', fontWeight: 600 }}>
                Montar la programación →
              </Link>
            </div>
          )}

          {/* Avisos */}
          {errorCurriculo && (
            <div className="card" style={{ padding: 18, background: 'var(--ambar-100)', color: 'var(--ambar-500)', marginBottom: 12, boxShadow: 'none' }}>
              ⚠️ No se ha podido cargar el currículo del servidor. Comprueba la conexión —
              tus calificaciones están a salvo en este dispositivo.
            </div>
          )}

          {/* A la vista, no tras el contador: lleva a calificar en el trimestre equivocado. */}
          {unidadActual?.trimestre != null && unidadActual.trimestre !== trimestre && (
            <div data-unidad-otro-trimestre role="status" style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, lineHeight: 1.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 320px' }}>
                <strong>«{unidadActual.nombre}» es del {unidadActual.trimestre}º trimestre y la barra está en el {trimestre}º.</strong>{' '}
                Lo que califiques ahora se guarda en el {trimestre}º trimestre, aparte de lo que la unidad
                tenga en el {unidadActual.trimestre}º, y cuenta en la nota del {trimestre}º.
              </span>
              <button type="button" className="btn-secondary" data-ir-al-trimestre
                onClick={() => elegirTrimestre(unidadActual.trimestre!)}>
                Ir al {unidadActual.trimestre}º trimestre
              </button>
            </div>
          )}

          {avisosAbiertos && sinInstrumento > 0 && (
            <div data-aviso-sin-instrumento style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
              <strong>{sinInstrumento} criterio{sinInstrumento !== 1 ? 's' : ''} sin instrumento</strong> — salen rayados.
              Asígnales uno en la programación y podrás evaluarlos.{' '}
              <Link to={`/grupos/${grupoId}?pestana=areas`} style={{ color: 'var(--azul-500)', fontWeight: 700 }}>
                Ir a la programación →
              </Link>
            </div>
          )}

          {avisosAbiertos && vista === 'instrumentos' && sinColumna.length > 0 && (
            <div data-familias-sin-criterio style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
              <strong>
                {sinColumna.map(f => `«${f.nombre}» (${f.peso} %)`).join(', ')} no evalúa{sinColumna.length !== 1 ? 'n' : ''} ningún criterio en {unidadActual?.nombre ?? 'esta unidad'}
              </strong> — sin criterios asignados no hay columna, y su peso no entra en esta unidad.
              Asígnale{sinColumna.length !== 1 ? 's' : ''} criterios en la programación y aparecerá{sinColumna.length !== 1 ? 'n' : ''} aquí.{' '}
              <Link to={`/grupos/${grupoId}?pestana=areas&area=${asignaturaId}&seccion=programacion`} style={{ color: 'var(--azul-500)', fontWeight: 700 }}>
                Ir a la programación →
              </Link>
            </div>
          )}

          {columnaAviso && (
            <div data-columna-aviso role="status" style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--azul-100)', border: '1px solid var(--azul-500)', color: 'var(--azul-700)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: 1 }}>{columnaAviso.texto}</span>
              {columnaAviso.renombrado && (
                <button type="button" data-renombrar-todas className="btn-secondary" style={{ fontSize: 12, minHeight: 44 }}
                  onClick={async () => {
                    const { id, nombre } = columnaAviso.renombrado!
                    await renombrarInstrumento(id, nombre, null)
                    setColumnaAviso({ texto: `«${nombre}» se llama así en todas las unidades.` })
                    setRefresco(r => r + 1)
                  }}>
                  Ponerlo en todas las unidades
                </button>
              )}
              {columnaAviso.vaciado && (
                <button type="button" data-vaciado-deshacer className="btn-secondary" style={{ fontSize: 12 }} onClick={deshacerVaciadoActual}>
                  ↩ Deshacer
                </button>
              )}
              <button type="button" aria-label="Cerrar aviso" onClick={() => setColumnaAviso(null)}
                style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', fontSize: 14 }}>✕</button>
            </div>
          )}

          {avisosAbiertos && vista === 'instrumentos' && !!matriz?.familiasConDatosEscondidos.length && (
            <div data-familias-escondidas style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)' }}>
              {matriz.familiasConDatosEscondidos.map(f => (
                <div key={f.id}>
                  <strong>«{f.nombre}» guarda a su nombre {[
                    f.examenes ? `${f.examenes} ${f.examenes !== 1 ? 'exámenes' : 'examen'}` : '',
                    f.calificaciones ? `${f.calificaciones} nota${f.calificaciones !== 1 ? 's' : ''}` : '',
                    f.diario ? `${f.diario} registro${f.diario !== 1 ? 's' : ''} del diario` : '',
                  ].filter(Boolean).join(', ')}</strong> que ninguna columna enseña: con actividades dentro, el instrumento solo resume.
                </div>
              ))}
              Las notas siguen contando. Muévelo al instrumento que lo hizo desde{' '}
              <button type="button" data-familias-escondidas-gestor onClick={() => setManagerAbierto(true)}
                style={{ background: 'none', border: 0, padding: 0, color: 'var(--azul-500)', fontWeight: 700, cursor: 'pointer', font: 'inherit' }}>
                ⚙ Instrumentos →
              </button>
            </div>
          )}

          {avisosAbiertos && !!matriz?.examenesRepetidos.length && (
            <div data-examenes-repetidos style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', lineHeight: 1.5 }}>
              <strong>Hay más de un examen en el mismo sitio:</strong>{' '}
              {matriz.examenesRepetidos.map((e, i) => (
                <span key={e.instrumento_id} data-repetido-instrumento={e.instrumento_id}>
                  {i > 0 ? '; ' : ''}«{e.nombre}» se corrige con «{e.titulos[0]}», el más reciente, y no con {e.titulos.slice(1).map(t => `«${t}»`).join(' ni ')}
                </span>
              ))}. Suele pasar cuando dos aparatos crean un examen cada uno antes de sincronizar. Elige con cuál te quedas
              en <Link to="/escanear" style={{ color: 'var(--azul-500)', fontWeight: 700 }}>Exámenes y pruebas →</Link>
            </div>
          )}

          {avisosAbiertos && !!matriz?.notasSinColumna.length && (
            <div data-notas-sin-columna style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', lineHeight: 1.5 }}>
              <strong>Hay notas que cuentan y no tienen columna {unidadId ? 'en esta unidad' : 'en el área'}.</strong>{' '}
              La programación ya no asigna esos criterios a su instrumento aquí, pero las notas siguen entrando en el
              cálculo.{unidadId ? ' Decide en cada caso:' : ' Entra en cada unidad para decidir qué hacer con ellas.'}
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {matriz.notasSinColumna.map(f => (
                  <li key={f.instrumento_id} data-sin-columna-instrumento={f.instrumento_id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 260px' }}>{f.notas} nota{f.notas !== 1 ? 's' : ''} de «{f.nombre}» ({f.criterios.join(', ')})</span>
                    {!!unidadId && (
                      <>
                        <button type="button" className="btn-secondary" data-sin-columna-asignar style={{ minHeight: 44, fontSize: 12.5 }}
                          onClick={() => void resolverSinColumna(f, 'asignar')}>
                          Volver a asignar {f.criterios.length !== 1 ? 'los criterios' : 'el criterio'}
                        </button>
                        <button type="button" className="btn-secondary" data-sin-columna-quitar style={{ minHeight: 44, fontSize: 12.5 }}
                          onClick={() => void resolverSinColumna(f, 'quitar')}>
                          Que dejen de contar
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {avisosAbiertos && unidadesBorradas.length > 0 && (
            <div data-unidades-borradas style={{ marginBottom: 12, padding: '9px 14px', fontSize: 12.5, background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', color: 'var(--aviso-tinta)', lineHeight: 1.5 }}>
              <strong>{tr('unidadBorrada.titulo')}</strong>{' '}{tr('unidadBorrada.explica')}
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {unidadesBorradas.map(u => (
                  <li key={u.unidad_id} data-unidad-borrada={u.unidad_id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 260px' }}>{tr('unidadBorrada.fila', { nombre: u.nombre, notas: u.notas })}</span>
                    <button type="button" className="btn-secondary" data-unidad-borrada-recuperar style={{ minHeight: 44, fontSize: 12.5 }}
                      onClick={() => void resolverUnidadBorrada(u, 'recuperar')}>
                      {tr('unidadBorrada.recuperar')}
                    </button>
                    <button type="button" className="btn-secondary" data-unidad-borrada-quitar style={{ minHeight: 44, fontSize: 12.5 }}
                      onClick={() => void resolverUnidadBorrada(u, 'quitar')}>
                      {tr('unidadBorrada.quitar')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {avisosAbiertos && fueraDeTrimestre > 0 && (
            <div data-aviso-fuera-trimestre style={{ marginBottom: 12, padding: '9px 14px', borderRadius: 7, fontSize: 12.5, background: 'var(--azul-100)', border: '1px solid var(--azul-500)', color: 'var(--azul-700)' }}>
              <strong>{fueraDeTrimestre} criterio{fueraDeTrimestre !== 1 ? 's' : ''} no se evalúa{fueraDeTrimestre !== 1 ? 'n' : ''} en el {trimestre}º trimestre</strong> —
              su instrumento está configurado para otros. No hay nada que arreglar:
              cambia de trimestre o edita el instrumento en <strong>⚙ Instrumentos</strong>.
            </div>
          )}

          {cargando && <p style={{ color: 'var(--gris-600)' }}>Cargando calificador…</p>}

          {!cargando && cobertura && alumnos.length > 0 && cobertura.evaluables > 0 && (
            <div data-cobertura className={`cobertura${cobertura.sinNota.length === 0 && cobertura.alumnosSinNota.length === 0 ? ' completa' : ''}`}>
              <button type="button" className="cobertura-resumen" data-cobertura-toggle aria-expanded={coberturaAbierta}
                onClick={() => setCoberturaAbierta(a => !a)}>
                <span className="cobertura-barra" aria-hidden="true">
                  <i style={{ width: `${cobertura.casillas.total ? Math.round((cobertura.casillas.conNota / cobertura.casillas.total) * 100) : 0}%` }} />
                </span>
                <strong>{cobertura.conAlgunaNota} de {cobertura.evaluables}</strong> criterios con alguna nota
                {cobertura.sinNota.length > 0 && <> · <strong>{cobertura.sinNota.length}</strong> sin ninguna</>}
                {cobertura.alumnosSinNota.length > 0 && <> · <strong>{cobertura.alumnosSinNota.length}</strong> alumno{cobertura.alumnosSinNota.length !== 1 ? 's' : ''} sin nada</>}
                <span className="cobertura-flecha">{coberturaAbierta ? '▴' : '▾'}</span>
              </button>
              {coberturaAbierta && (
                <div className="cobertura-detalle" data-cobertura-detalle>
                  {cobertura.sinNota.length > 0 && (
                    <div><span className="cobertura-rotulo">Sin ninguna nota</span>
                      {cobertura.sinNota.map(id => (
                        <button key={id} type="button" className="cobertura-chip" title={columnas.find(c => c.id === id)?.descripcion}
                          onClick={() => {
                            cambiarVista('criterios')
                            const n = agruparPorCompetencia([{ id }])[0].numero
                            if (resumen) { if (plegadasCursoEfectivas.has(n)) alternarPlegadaCurso(n) }
                            else if (plegadas.has(n)) alternarPlegada(n)
                          }}>
                          {id}
                        </button>
                      ))}
                    </div>
                  )}
                  {cobertura.aMedias.length > 0 && (
                    <div><span className="cobertura-rotulo">A medias</span>
                      {cobertura.aMedias.map(x => (
                        <span key={x.id} className="cobertura-chip suave" title={`${x.conNota} de ${alumnos.length} alumnos con nota`}>{x.id} <small>{x.conNota}/{alumnos.length}</small></span>
                      ))}
                    </div>
                  )}
                  {cobertura.alumnosSinNota.length > 0 && (
                    <div><span className="cobertura-rotulo">Alumnado sin ninguna nota</span>
                      <span style={{ fontSize: 12 }}>{alumnos.filter(a => cobertura.alumnosSinNota.includes(a.id!)).map(a => `${a.apellidos}, ${a.nombre}`).join(' · ')}</span>
                    </div>
                  )}
                  {cobertura.sinNota.length === 0 && cobertura.alumnosSinNota.length === 0 && (
                    <div style={{ fontSize: 12.5, color: 'var(--verde-500)', fontWeight: 600 }}>Todo lo evaluable tiene al menos una nota.</div>
                  )}
                </div>
              )}
            </div>
          )}

          {!cargando && mostrarPresentacion && (
            <PresentacionCalificador
              area={asigActual?.nombre_display ?? ''}
              columnas={columnasInstr}
              onAjustar={() => { setManagerAbierto(true) }}
              onCerrar={cerrarPresentacion}
            />
          )}

          {/* Matriz */}
          {!cargando && matriz && (
            alumnos.length === 0 ? (
              <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
                Esta clase todavía no tiene alumnado.{' '}
                <Link to="/alumnos" style={{ color: 'var(--azul-500)', fontWeight: 600 }}>
                  Añadir alumnado →
                </Link>
              </div>
            ) : columnas.length === 0 ? (
              <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
                {unidadId
                  ? 'Esta unidad no tiene criterios vinculados. Añádeselos desde la programación.'
                  : 'No hay criterios disponibles para esta área en el currículo de tu comunidad.'}
              </div>
            ) : resumenDelCurso && !resumen ? (
              // Mientras llega el resumen no se pinta la matriz de la unidad
              // que se acaba de dejar: en un aparato lento salían un instante
              // sus botones de calificar dentro de «Todo el curso».
              <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }} data-resumen-cargando>Calculando el curso…</div>
            ) : resumen ? (
              <ResumenCurso
                onMedidas={al => setMedidasDe(al)}
                onAlumno={al => setFichaDe(al)}
                datos={soloAlumno && resumen ? { ...resumen, alumnos: resumen.alumnos.filter(a => a.id === soloAlumno.id) } : resumen}
                criterios={columnas}
                vista={vista}
                plegadas={plegadasCursoEfectivas}
                alternarPlegada={alternarPlegadaCurso}
                onExplicar={setExplicar}
                onSinInstrumento={cr => setCelda({ alumnoIdx: 0, criterio: cr })}
              />
            ) : vista === 'instrumentos' ? (
              columnasInstr.length === 0 ? (
                <div className="card" style={{ padding: 32, color: 'var(--gris-600)' }}>
                  Ningún instrumento evalúa estos criterios en el {trimestre}º trimestre.{' '}
                  {sinInstrumento > 0
                    ? <>Asigna instrumentos a los criterios en la programación y aparecerán aquí como columnas.</>
                    : <>Cambia de trimestre o revisa en <strong>⚙ Instrumentos</strong> en qué trimestres se usa cada uno.</>}
                </div>
              ) : (
                <MatrizInstrumentos
                  onMedidas={al => setMedidasDe(al)}
                onAlumno={al => setFichaDe(al)}
                  matriz={matriz}
                  columnas={columnasInstr}
                  alumnos={alumnos}
                  trimestre={trimestre}
                  onCelda={abrirPorInstrumento}
                  onSesion={col => setSesion(col)}
                  onCorregir={col => abrirPorInstrumento(0, col)}
                  onPegar={col => setPegarEn(col)}
                  onDefinir={col => setDefinirEn(col)}
                  onNota={unidadId ? col => setNotaEn(col) : undefined}
                  onRenombrar={async (col, nombre) => {
                    // Dentro de una unidad el nombre cambia solo en ella; el aviso ofrece llevarlo a todas.
                    try {
                      await renombrarInstrumento(col.ins.instrumento_id, nombre, unidadId)
                      if (unidadId) {
                        const limpio = nombre.trim()
                        setColumnaAviso(limpio === col.ins.nombre_general
                          ? { texto: `«${limpio}» vuelve a llamarse igual que en las demás unidades.` }
                          : { texto: `Ahora se llama «${limpio}» solo en «${unidadActual?.nombre ?? 'esta unidad'}». En las demás sigue siendo «${col.ins.nombre_general}».`, renombrado: { id: col.ins.instrumento_id, nombre: limpio } })
                      }
                    } catch (e) { setColumnaAviso({ texto: e instanceof Error ? e.message : 'No se pudo cambiar el nombre' }) }
                    setRefresco(r => r + 1)
                  }}
                  onImprimir={col => setImprimirEn(col)}
                  onEscanear={col => setEscanearEn(col)}
                  onEditarExamen={col => setEditarExamenEn(col)}
                  onInforme={col => setInformeEn(col)}
                  onNoCuentan={col => setNoCuentanEn(col)}
                  onInformeActividad={unidadId ? col => setInformeActividadEn(col) : undefined}
                  onVaciar={unidadId ? vaciarColumnaActual : undefined}
                  criteriosUnidad={unidadId ? columnas : undefined}
                  onAsignarCriterio={unidadId ? async (col, cr) => {
                    try {
                      await asignarCriterioAColumna(col.ins.instrumento_id, unidadId, cr)
                      setColumnaAviso({ texto: `«${col.ins.nombre}» evalúa también ${cr} en «${unidadActual?.nombre ?? 'esta unidad'}».` })
                    } catch (e) { setColumnaAviso({ texto: e instanceof Error ? e.message : 'No se pudo asociar el criterio' }) }
                    setRefresco(r => r + 1)
                  } : undefined}
                  onQuitarCriterio={unidadId ? async (col, cr) => {
                    if (!await confirmar({ texto: `«${col.ins.nombre}» dejará de evaluar ${cr} en «${unidadActual?.nombre ?? 'esta unidad'}».\n\nLas notas ya puestas se conservan (quedan sin columna hasta volver a asociarlo). Las demás unidades no cambian.`, aceptar: 'Quitar el criterio' })) return
                    try {
                      await quitarCriterioDeColumna(col.ins.instrumento_id, unidadId, cr)
                      setColumnaAviso({ texto: `«${col.ins.nombre}» ya no evalúa ${cr} en «${unidadActual?.nombre ?? 'esta unidad'}». Las notas se conservan.` })
                    } catch (e) { setColumnaAviso({ texto: e instanceof Error ? e.message : 'No se pudo quitar el criterio' }) }
                    setRefresco(r => r + 1)
                  } : undefined}
                  onMover={unidadId ? col => setMoverEn(col) : undefined}
                />
              )
            ) : (
              <div className="matriz-wrap">
                <table className="matriz matriz-criterios">
                  <thead>
                    {/* Fila de competencias: pulsar una pliega sus criterios a una columna.
                        Con 40 criterios, ver CE1 · CE2 · CE3 de un vistazo es lo que
                        permite llegar a la columna buscada sin recorrerlas todas. */}
                    <tr className="fila-competencias">
                      <th className="col-alumno" scope="col" rowSpan={2}>
                        Alumno
                        <div style={{ fontSize: 10, fontWeight: 400, opacity: .7, marginTop: 2 }}>
                          {alumnos.length} · {columnas.length} criterios
                        </div>
                      </th>
                      {competencias.map(g => (
                        <th key={g.numero} scope="colgroup" data-competencia-th={g.etiqueta} aria-pressed={g.plegada}
                          colSpan={g.plegada ? 1 : g.criterios.reduce((s, c) => s + (conFantasma.has(c.id) ? 2 : 1), 0)}
                          onClick={() => alternarPlegada(g.numero)}
                          title={g.plegada ? `Desplegar ${g.etiqueta}` : `Plegar ${g.etiqueta} en una sola columna con la media`}>
                          <span className="comp-flecha">{g.plegada ? '▸' : '▾'}</span> {g.etiqueta}
                          <span className="peso">{g.criterios.length}</span>
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {competencias.flatMap(g => g.plegada ? [thPlegado(g)] : g.criterios.map(cr => {
                        const instrs = matriz.porCriterio.get(cr.id) ?? []
                        return (<Fragment key={cr.id}>
                          {conFantasma.has(cr.id) && (
                            <th scope="col" className="criterio-th fantasma" style={{ opacity: .45 }}
                              title={`Notas anteriores de ${cr.id}: se conservan a la vista, pero no cuentan`}>
                              <div className="criterio-th-id">{cr.id}</div>
                              <div className="criterio-th-desc">nota anterior · no cuenta</div>
                            </th>
                          )}
                          {/* Sin `title`: el aviso del navegador saldría a la vez
                              que el panel y diría lo mismo, recortado y peor puesto. */}
                          <th scope="col" className="criterio-th"
                            onMouseEnter={e => empezarAmpliar(cr, e.currentTarget)}
                            onMouseLeave={cerrarAmpliado}
                            // Con el dedo no hay «pasar por encima»: vale mantener
                            // pulsado. Se cancela en cuanto se desliza, que es lo
                            // que pasa al rodar la tabla de lado.
                            onTouchStart={e => empezarAmpliar(cr, e.currentTarget)}
                            onTouchEnd={cancelarAmpliar}
                            onTouchMove={cerrarAmpliado}
                            onTouchCancel={cerrarAmpliado}>
                            {/* Franja de identidad: un segmento por familia, con su color,
                                y debajo la abreviatura, para que el color no sea la única pista. */}
                            {instrs.length > 0 && (
                              <div className="criterio-th-franja" aria-hidden="true">
                                {cabecerasDe(instrs).map(cab => <span key={cab.id} style={{ background: cab.color }} />)}
                              </div>
                            )}
                            <div className="criterio-th-id">{cr.id}</div>
                            <div className="criterio-th-desc">{cr.descripcion}</div>
                            {!!cr.competencias_clave?.length && (
                              <div className="criterio-th-comp" data-criterio-competencias={cr.id}
                                title={cr.descriptores?.join(' ') || undefined}>
                                {cr.competencias_clave.join(' · ')}
                              </div>
                            )}
                            <div className="criterio-th-instr">
                              {instrs.length === 0
                                ? <span className="aviso" title="Sin instrumento asignado en la programación">⚠</span>
                                : cabecerasDe(instrs).map(cab => (
                                    <i key={cab.id} className="abrev" style={{ background: cab.color }}
                                      title={`${cab.nombre} · ${cab.peso}%${cab.hijos.length ? `\nDentro: ${cab.hijos.map(h => h.nombre).join(', ')}` : ''}`}>
                                      {abreviatura(cab.nombre)}
                                    </i>
                                  ))}
                              {instrs.some(i => i.vinculados.length > 0) && (
                                <span className="vinculo" style={{ fontSize: 9, lineHeight: 1 }}
                                  title={instrs.filter(i => i.vinculados.length > 0)
                                    .map(i => `${i.nombre}: vinculado con ${i.vinculados.join(', ')}`).join('\n')}>🔗</span>
                              )}
                            </div>
                          </th>
                        </Fragment>)
                      }))}
                    </tr>
                  </thead>
                  <tbody>
                    {alumnos.map((al, idx) => (
                      <tr key={al.id}>
                        <td className="col-alumno">
                          <NombreAlumno alumno={al} onAbrir={setFichaDe} />
                          {al.neae && verNeae() ? <span style={{ marginLeft: 6, fontSize: 9.5, color: 'var(--ambar-500)', fontWeight: 700 }}>NEAE</span> : null}
                          <SelloMedida medidas={matriz.medidas.get(al.id!)} onClick={() => setMedidasDe(al)} />
                        </td>
                        {competencias.flatMap(g => g.plegada ? [tdPlegado(al, g)] : g.criterios.map(cr => {
                          const instrs = matriz.porCriterio.get(cr.id) ?? []
                          const valor = notaCelda(al.id!, cr.id, instrs)
                          const nEvid = matriz.evidencias.get(`${al.id}:${cr.id}`) ?? 0
                          const sinInstr = instrs.length === 0
                          // Con una medida: criterio excluido o sustituido, o
                          // ningún instrumento que cuente para este alumno.
                          const medida = estadoCasilla(matriz.instrumentos, matriz.medidas.get(al.id!), cr.id, instrs.map(i => i.instrumento_id), trimestre)
                          // Registros del diario del primer instrumento que los tenga
                          const diario = instrs.map(i => matriz.diario[`${al.id}:${cr.id}:${i.instrumento_id}`]).find(Boolean)

                          const anterior = conFantasma.has(cr.id) ? fantasmaCelda(al.id!, cr.id, instrs) : null
                          return (<Fragment key={cr.id}>
                            {conFantasma.has(cr.id) && (
                              <td className="celda fantasma">
                                {anterior && (
                                  <button className={`celda-btn ${claseNota(anterior.valor)}`} style={{ opacity: .4 }}
                                    onClick={() => abrirPorCriterio(idx, cr)}
                                    title={`Nota anterior de ${cr.id}: ${anterior.valor}. No cuenta.\n${anterior.motivo}\nPulsa para recuperarla o descartarla.`}>
                                    <span>{anterior.valor}</span>
                                  </button>
                                )}
                              </td>
                            )}
                            <td className="celda">
                              <button
                                className={`celda-btn ${sinInstr ? 'sin-instrumento' : claseNota(valor)}${medida.noCuenta ? ' no-cuenta' : ''}${medida.adaptado ? ' adaptado' : ''}`}
                                data-no-cuenta={medida.noCuenta ? '' : undefined}
                                data-criterio-adaptado={medida.adaptado ? '' : undefined}
                                onClick={() => sinInstr ? setCelda({ alumnoIdx: idx, criterio: cr }) : abrirPorCriterio(idx, cr)}
                                title={sinInstr
                                  ? `${cr.id} — sin instrumento asignado. Pulsa para saber cómo arreglarlo.`
                                  : `${al.apellidos}, ${al.nombre} · ${cr.id}${medida.adaptado ? ` (adaptado: ${medida.adaptado.descripcion})` : ''}\nSe evalúa con: ${cabecerasDe(instrs).map(c => c.hijos.length ? `${c.nombre} (${c.hijos.map(h => h.nombre).join(', ')})` : c.nombre).join(', ')}${valor != null ? `\nNota: ${valor}` : '\nSin calificar'}${medida.noCuenta ? `\n${medida.noCuenta}` : ''}`}
                              >
                                {sinInstr ? (
                                  <span>sin instr.</span>
                                ) : (
                                  <>
                                    <span>{valor == null ? '·' : valor}</span>
                                    <span className="celda-instr">
                                      {cabecerasDe(instrs).map(cab => (
                                        <i key={cab.id} style={{ background: cab.color }} />
                                      ))}
                                      {nEvid > 0 && <b title={`${nEvid} evidencia(s) adjunta(s)`}>{nEvid}</b>}
                                      {diario && (
                                        <small className="celda-diario" title={`${diario.n} registro(s) del diario: ${diario.niveles.join(' · ')}`}>
                                          {miniTendencia(diario.niveles)}
                                        </small>
                                      )}
                                    </span>
                                  </>
                                )}
                              </button>
                            </td>
                          </Fragment>)
                        }))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* Leyenda */}
          {!cargando && matriz && columnas.length > 0 && alumnos.length > 0 && (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 12, fontSize: 11.5, color: 'var(--gris-600)', alignItems: 'center' }}>
              <span>{resumen
                ? `Todo el curso es un resumen: aquí no se califica. Cada ${vista === 'criterios' ? 'criterio' : 'instrumento'} lleva sus tres trimestres${vista === 'criterios' ? ' y la final' : ''}; la nota de un trimestre es la media de las unidades y después la ponderación por instrumento y familia. Pulsa una casilla para ver de dónde sale.`
                : vista === 'instrumentos' ? 'Cada columna es un instrumento; la casilla es la media del alumno con él. Pulsa para corregir.' : 'Pulsa una casilla para evaluar.'}</span>
              {[10, 8, 6, 5, 3].map(v => {
                const c = calificativo(v)
                return (
                  <span key={v} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 13, height: 13, borderRadius: 3, background: c.color, display: 'inline-block' }} />
                    {c.etiqueta}
                  </span>
                )
              })}
              {vista === 'criterios' ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ display: 'inline-flex', gap: 2 }}>
                    <i style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--gris-500)', display: 'inline-block' }} />
                  </span>
                  cada color es un instrumento de la programación; sus siglas van en la cabecera
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <b style={{ fontSize: 11 }}>2/3</b> criterios con nota de los que cubre
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <b style={{ fontSize: 11 }}>2</b> evidencias adjuntas
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <small style={{ fontFamily: 'monospace', fontSize: 10 }}>2·3·4</small> registros del diario
              </span>
            </div>
          )}
        </>
      )}

      {/* Criterio completo, al insistir sobre su cabecera.
          Va fijo a la ventana y no dentro de la tabla: la tabla rueda de lado
          y tiene la cabecera pegada, así que cualquier posición relativa
          acababa recortada por el propio `overflow`. */}
      {ampliado && (() => {
        const ANCHO = 320
        const MARGEN = 10
        // Centrado sobre su columna, pero sin salirse de la pantalla: las
        // últimas columnas quedan pegadas al borde derecho.
        const centro = (ampliado.ancla.left + ampliado.ancla.right) / 2
        const izquierda = Math.max(
          MARGEN,
          Math.min(centro - ANCHO / 2, window.innerWidth - ANCHO - MARGEN),
        )
        return (
          <div className="criterio-ampliado" role="tooltip"
            style={{ left: izquierda, top: ampliado.ancla.bottom + 6, width: ANCHO }}>
            <div className="criterio-ampliado-id">{ampliado.criterio.id}</div>
            <div className="criterio-ampliado-desc">{ampliado.criterio.descripcion}</div>
            {!!ampliado.criterio.descriptores?.length && (
              <div data-criterio-ampliado-competencias style={{ marginTop: 4, fontSize: 12, fontWeight: 700 }}>
                {ampliado.criterio.descriptores.join(' · ')}
              </div>
            )}
          </div>
        )
      })()}

      {/* Panel de evaluación de una celda */}
      {celda && matriz && (() => {
        const al = alumnos[celda.alumnoIdx]
        if (!al) return null
        const todos = matriz.porCriterio.get(celda.criterio.id) ?? []
        // Desde la vista por instrumento solo interesa ese: los demás que
        // evalúen el mismo criterio se corrigen desde su propia columna.
        const instrs = celda.instrumentoId != null
          ? todos.filter(i => i.instrumento_id === celda.instrumentoId)
          : todos

        if (instrs.length === 0) {
          const soloOtroTrimestre = matriz.criteriosFueraDeTrimestre.has(celda.criterio.id)
          return (
            <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setCelda(null) }}>
              <div className="card" style={{ width: 'min(460px, 94vw)', padding: 24 }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: soloOtroTrimestre ? 'var(--azul-700)' : 'var(--ambar-500)', marginBottom: 10 }}>
                  {soloOtroTrimestre
                    ? `${celda.criterio.id} no se evalúa en el ${trimestre}º trimestre`
                    : `⚠️ ${celda.criterio.id} no tiene instrumento`}
                </h2>
                <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.6, marginBottom: 8 }}>
                  {celda.criterio.descripcion}
                </p>
                <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.6, marginBottom: 18 }}>
                  {soloOtroTrimestre
                    ? 'Sí tiene instrumento asignado, pero está configurado para otros trimestres. Cambia de trimestre para calificarlo, o edita en qué trimestres se usa desde ⚙ Instrumentos.'
                    : 'Tu programación no dice todavía con qué se evalúa este criterio. Asígnale un instrumento (prueba, rúbrica, observación…) y la casilla quedará lista para calificar.'}
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Link to={`/grupos/${grupoId}?pestana=areas`} className="btn-primary"
                    style={{ padding: '9px 16px', borderRadius: 8, background: 'var(--azul-700)', color: 'white', fontWeight: 600, fontSize: 13.5 }}>
                    Ir a la programación →
                  </Link>
                  <button className="btn-secondary" onClick={() => setCelda(null)}>Cerrar</button>
                </div>
              </div>
            </div>
          )
        }

        return (
          <CeldaEvaluacion
            alumno={al}
            criterio={celda.criterio}
            conexion={criterios.find(c => c.id === celda.criterio.id)}
            instrumentos={instrs}
            grupo={matriz.grupo}
            asig={matriz.asig}
            trimestre={trimestre}
            unidadId={unidadId}
            unidadNombre={unidadActual?.nombre}
            instrumentosArea={matriz.instrumentos}
            medidas={matriz.medidas.get(al.id!)}
            posicion={`${celda.alumnoIdx + 1}/${alumnos.length}`}
            onGuardado={() => setRefresco(r => r + 1)}
            onCerrar={() => setCelda(null)}
            alumnoIds={alumnos.map(a => a.id!)}
            enfoque={celda.instrumentoId != null ? 'instrumento' : 'criterio'}
            onElegirCriterio={celda.instrumentoId != null
              ? c => setCelda(prev => prev && { ...prev, criterio: { id: c.id, descripcion: c.descripcion } })
              : undefined}
            hermanosDe={iid => columnas
              .filter(c => c.id !== celda.criterio.id
                && (matriz.porCriterio.get(c.id) ?? []).some(i => i.instrumento_id === iid))
              .map(c => ({ id: c.id, descripcion: c.descripcion }))}
            onAnterior={celda.alumnoIdx > 0
              ? () => setCelda(c => c && { ...c, alumnoIdx: c.alumnoIdx - 1 })
              : undefined}
            onSiguiente={celda.alumnoIdx < alumnos.length - 1
              ? () => setCelda(c => c && { ...c, alumnoIdx: c.alumnoIdx + 1 })
              : undefined}
          />
        )
      })()}

      {fichaDe && asignaturaId && grupo && (
        <FichaRapidaAlumno alumno={fichaDe} grupo={grupo} asignaturaId={asignaturaId}
          onCerrar={() => setFichaDe(null)} onCambio={() => setRefresco(r => r + 1)} />
      )}

      {medidasDe && matriz && (
        <MedidasAlumno alumno={medidasDe} grupo={matriz.grupo} asignaturaId={asignaturaId}
          onCerrar={() => setMedidasDe(null)} onCambio={() => setRefresco(r => r + 1)} />
      )}

      {explicar && resumen && resumen.alumnos[explicar.alumnoIdx] && (
        <ExplicacionNota
          alumno={resumen.alumnos[explicar.alumnoIdx]}
          asig={resumen.asig}
          trimestre={explicar.trimestre}
          instrumentos={resumen.instrumentos}
          unidades={resumen.unidades}
          medidas={resumen.medidas.get(resumen.alumnos[explicar.alumnoIdx].id!)}
          criterio={explicar.criterio}
          instrumento={explicar.instrumento}
          onCerrar={() => setExplicar(null)}
        />
      )}

      {sesion && matriz && (
        <SesionInstrumento
          instrumento={columnasInstr.find(c => c.ins.instrumento_id === sesion.ins.instrumento_id)?.ins ?? sesion.ins}
          criterios={sesion.criterios}
          alumnos={alumnos}
          trimestre={trimestre}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onCambio={() => setRefresco(r => r + 1)}
          onCerrar={() => setSesion(null)}
        />
      )}

      {notaEn && matriz && notaEn.ins.recuperacion && (
        <SesionRecuperacion
          columna={columnasInstr.find(c => c.ins.instrumento_id === notaEn.ins.instrumento_id) ?? notaEn}
          matriz={matriz}
          alumnos={alumnos}
          trimestre={trimestre}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onCambio={() => setRefresco(r => r + 1)}
          onCerrar={() => setNotaEn(null)}
        />
      )}

      {notaEn && matriz && !notaEn.ins.recuperacion && (
        <SesionNota
          columna={columnasInstr.find(c => c.ins.instrumento_id === notaEn.ins.instrumento_id) ?? notaEn}
          matriz={matriz}
          alumnos={alumnos}
          trimestre={trimestre}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onCambio={() => setRefresco(r => r + 1)}
          onCerrar={() => setNotaEn(null)}
          onDefinir={() => { const col = notaEn; setNotaEn(null); setDefinirEn(col) }}
        />
      )}

      {definirEn && matriz && (
        <ElegirHerramienta
          instrumento={definirEn.ins}
          asignaturaNombre={matriz.asig.nombre_display}
          nivel={`${matriz.grupo.curso}º ${matriz.grupo.etapa}`}
          onCambio={() => setRefresco(r => r + 1)}
          onCerrar={() => setDefinirEn(null)}
          onExamen={() => { const col = definirEn; setDefinirEn(null); abrirPorInstrumento(0, col) }}
        />
      )}

      {escanearEn && matriz && (
        <EscanerHojas
          instrumento={escanearEn.ins}
          criterios={escanearEn.criterios}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          trimestre={trimestre}
          alumnos={alumnos}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onGuardado={() => setRefresco(r => r + 1)}
          onCerrar={() => setEscanearEn(null)}
        />
      )}

      {noCuentanEn && matriz && (
        <PreguntasNoCuentan
          instrumento={noCuentanEn.ins}
          criterios={noCuentanEn.criterios}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          trimestre={trimestre}
          alumnos={alumnos}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onGuardado={() => setRefresco(r => r + 1)}
          onCerrar={() => setNoCuentanEn(null)}
        />
      )}

      {informeActividadEn && matriz && unidadId && (
        <InformeActividad
          asignaturaId={matriz.asig.id!}
          instrumentoId={informeActividadEn.ins.instrumento_id}
          instrumentoNombre={informeActividadEn.ins.nombre}
          unidadId={unidadId}
          trimestre={trimestre}
          grupoNombre={matriz.grupo.nombre}
          areaNombre={matriz.asig.nombre_display}
          onCerrar={() => setInformeActividadEn(null)}
        />
      )}

      {informeEn && matriz && (
        <InformePrueba
          instrumentoId={informeEn.ins.instrumento_id}
          instrumentoNombre={informeEn.ins.nombre}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          criterios={informeEn.criterios}
          grupo={matriz.grupo}
          asig={matriz.asig}
          grupoNombre={matriz.grupo.nombre}
          areaNombre={matriz.asig.nombre_display}
          onCerrar={() => setInformeEn(null)}
        />
      )}

      {editarExamenEn && matriz && (
        <PruebaEditor
          instrumentoId={editarExamenEn.ins.instrumento_id}
          instrumentoNombre={editarExamenEn.ins.nombre}
          asignaturaId={matriz.asig.id!}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          criterios={editarExamenEn.criterios}
          asignaturaNombre={matriz.asig.nombre_display}
          nivel={`${matriz.grupo.curso}º ${matriz.grupo.etapa}`}
          capa="var(--z-modal)"
          onCerrar={() => { setEditarExamenEn(null); setRefresco(r => r + 1) }}
        />
      )}

      {imprimirEn && matriz && (
        <ImprimirTest
          instrumento={imprimirEn.ins}
          unidadId={unidadId}
          unidadNombre={unidadActual?.nombre}
          alumnos={alumnos}
          grupoNombre={matriz.grupo.nombre}
          areaNombre={matriz.asig.nombre_display}
          onCerrar={() => setImprimirEn(null)}
        />
      )}

      {pegarEn && matriz && (
        <PegarColumna
          instrumento={pegarEn.ins}
          criterios={pegarEn.criterios}
          alumnos={alumnos}
          trimestre={trimestre}
          unidadId={unidadId}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onGuardado={() => { setPegarEn(null); setRefresco(r => r + 1) }}
          onCerrar={() => setPegarEn(null)}
        />
      )}

      {moverEn && matriz && unidadId && unidadActual && (
        <MoverColumna
          origen={moverEn}
          instrumentos={matriz.instrumentos}
          columnas={columnasInstr}
          unidadId={unidadId}
          unidadNombre={unidadActual.nombre}
          trimestre={trimestre}
          onMovido={(r, destino) => {
            const quedan = r.noMovidos.sinCriterio + r.noMovidos.ocupadas + r.noMovidos.diario
            setColumnaAviso({ texto: `Movidas a «${destino.nombre}» ${r.calificaciones} nota${r.calificaciones !== 1 ? 's' : ''}${r.diario ? ` y ${r.diario} registro${r.diario !== 1 ? 's' : ''} del diario` : ''} de «${unidadActual.nombre}».${quedan ? ` Se quedan en «${moverEn.ins.nombre}» ${quedan} que no encajan${r.criteriosSinDestino.length ? ` (${r.criteriosSinDestino.join(', ')}: el destino no los evalúa aquí)` : ''}.` : ''}` })
            setMoverEn(null)
            setRefresco(x => x + 1)
          }}
          onCerrar={() => setMoverEn(null)}
        />
      )}

      {importarMoodle && matriz && (
        <ImportarMoodle
          columnas={columnasInstr}
          alumnos={alumnos}
          trimestre={trimestre}
          unidadId={unidadId}
          area={{ asignatura: matriz.asig.nombre, curso: matriz.grupo.curso, etapa: matriz.grupo.etapa, comunidad: matriz.asig.comunidad || matriz.grupo.comunidad }}
          onGuardado={() => setRefresco(r => r + 1)}
          onCerrar={() => setImportarMoodle(false)}
        />
      )}

      {managerAbierto && asigActual && (
        <InstrumentosManager
          asignaturaId={asigActual.id!}
          asignaturaNombre={asigActual.nombre_display}
          nivel={`${grupo?.curso}º ${grupo?.etapa}`}
          unidadActual={unidadActual ? { id: unidadActual.id!, nombre: unidadActual.nombre } : null}
          onClose={() => { setManagerAbierto(false); setRefresco(r => r + 1) }}
        />
      )}
    </>
  )
}
