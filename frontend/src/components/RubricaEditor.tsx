import { numero } from '@/i18n'
import { useEffect, useRef, useState } from 'react'
import { getRubrica, guardarRubrica, eliminarRubrica, guardarEnBanco, type RubricaDeBanco } from '@/db/queries'
import {
  parsearRespuestaIA, generarPromptRubrica,
  rubricaVacia, NIVELES_DEFAULT,
  type RubricaParsed, type RubricaIndicador, type RubricaNivel,
} from '@/ia/rubricaPrompt'
import { importarRubrica, rubricaAXlsx, rubricaAMarkdown, rubricaAJson } from '@/ia/rubricaImportar'
import AyudaImportarRubrica, { TIPO_XLSX } from './AyudaImportarRubrica'
import BancoRubricas from './BancoRubricas'
import { PLANTILLAS_RUBRICA, rubricaDesdePlantilla, herramientaInicial, type HerramientaSimple } from '@/ia/rubricaPlantillas'
import { pesosAPartesIguales, nivelANota, calificativo } from '@/db/calculo'
import { useLocalAI, hasWebGPU } from '@/ia/useLocalAI'
import { descargarFichero } from '@/utils/compartir'
import { AvisoContextoIA, AvisoBorradorIA, AvisoLimitesIALocal } from './AvisoIA'

import { confirmar } from '@/utils/confirmar'
interface Props {
  instrumentoId: number
  instrumentoNombre: string
  asignaturaNombre: string
  nivel: string  // e.g. "6º Primaria"
  onCerrar: () => void
  /**
   * Capa en la que se dibuja. Por defecto el primer piso de anidamiento, que
   * es como se abre desde el gestor de instrumentos. Cuando el gestor viene a
   * su vez de otro modal (el panel de celda del calificador) hace falta subir
   * un piso más o la rúbrica sale por debajo de quien la abrió.
   */
  capa?: string
  /**
   * Con qué forma arrancar si el instrumento aún no tiene rúbrica: lista de
   * control (Sí/No) o escala de estimación (niveles sin descriptores). Lo
   * elige el docente en el panel de la casilla; sin esto se ofrece de dónde
   * partir, como siempre. Si ya hay rúbrica, se abre esa y esto no cuenta.
   */
  inicio?: HerramientaSimple
  /**
   * La unidad desde la que se abre. Con ella el editor carga la rúbrica de
   * esa unidad (o la general, si no tiene propia) y deja elegir para qué
   * vale lo que se guarde; sin ella es siempre la general.
   */
  unidadId?: number | null
  unidadNombre?: string
  /** Un modelo que se COPIA al abrir: nada se guarda hasta pulsar «Guardar rúbrica». */
  modelo?: { rubrica: RubricaParsed; nombre: string; generadaIA?: boolean }
}

/**
 * El color de un nivel es el de la nota a la que equivale.
 *
 * Antes se pintaba por posición de columna —la cuarta siempre en rojo— y con
 * los niveles ya editables eso mentiría: al añadir un quinto nivel, el rojo se
 * quedaba en el cuarto y el 0 salía verde. Derivarlo del valor lo hace
 * coherente con los colores de la matriz del calificador.
 */
function colorNivel(valor: number, maxNivel: number): string {
  return calificativo(nivelANota(valor, maxNivel)).color
}

type Tab = 'diseniar' | 'ia'
/** Antes de editar hay que decidir de dónde parte la rúbrica. */
type Modo = 'cargando' | 'elegir' | 'editar'

export default function RubricaEditor({ instrumentoId, instrumentoNombre, asignaturaNombre, nivel, onCerrar, capa = 'var(--z-modal-anidado)', inicio, unidadId = null, unidadNombre, modelo }: Props) {
  // Para qué vale lo que se guarde: todas las unidades o solo la que se mira.
  const [alcance, setAlcance] = useState<'general' | 'unidad'>('general')
  const [hayGeneral, setHayGeneral] = useState(false)
  const unidadDeGuardado = alcance === 'unidad' && unidadId ? unidadId : null
  const [tab, setTab] = useState<Tab>('diseniar')
  const [modo, setModo] = useState<Modo>('cargando')
  const [plantillasAbiertas, setPlantillasAbiertas] = useState(false)
  const [rubrica, setRubrica] = useState<RubricaParsed>(rubricaVacia(instrumentoNombre))
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [tieneDatos, setTieneDatos] = useState(false)
  // Trabajo hecho y todavía no guardado. Sin esto, cerrar con Esc, con la ✕ o
  // pulsando fuera tiraba en silencio una rúbrica entera: ya pasó con una
  // generada con IA que se dio por hecha y quedó en nada.
  const [sucio, setSucio] = useState(false)
  /** Si el contenido actual salió de una IA, para que quede registrado al guardar. */
  const [vieneDeIA, setVieneDeIA] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  /** La explicación de cómo debe venir el fichero, plegada hasta que se pide. */
  const [ayudaImportar, setAyudaImportar] = useState(false)
  const [bancoAbierto, setBancoAbierto] = useState(false)
  const [refrescoBanco, setRefrescoBanco] = useState(0)

  // IA
  const ai = useLocalAI()
  const [iaContexto, setIaContexto] = useState('')
  const [iaRespuesta, setIaRespuesta] = useState('')
  const [iaNIndicadores, setIaNIndicadores] = useState(4)
  const [iaError, setIaError] = useState('')
  const [promptCopiado, setPromptCopiado] = useState(false)
  // La generación local tarda minutos. Sin un segundero que se mueva, la
  // pantalla quieta se lee como app colgada.
  const [iaSegundos, setIaSegundos] = useState(0)

  // Ningún camino de salida descarta trabajo sin preguntar: ni la ✕, ni Esc,
  // ni el clic fuera del modal.
  const cerrar = async () => {
    if (sucio && !await confirmar({ texto: 'Tienes cambios sin guardar en esta rúbrica. Si sales ahora se pierden.\n\n¿Salir de todos modos?', aceptar: 'Salir sin guardar', cancelar: 'Seguir editando' })) return
    onCerrar()
  }

  // Cerrar con Esc, como el resto de los modales de la app. Este era el único
  // que no lo hacía, y es el más grande de todos.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar, sucio])

  // Segundero de la generación local.
  useEffect(() => {
    if (ai.status !== 'generando') { setIaSegundos(0); return }
    const t0 = Date.now()
    const id = setInterval(() => setIaSegundos(Math.round((Date.now() - t0) / 1000)), 1000)
    return () => clearInterval(id)
  }, [ai.status])

  // Una rúbrica que ya existe se abre para editarla. Una que no existe abría
  // antes una tabla con «Indicador 1», «Indicador 2» y ocho celdas en blanco:
  // el docente se encontraba el trabajo por hacer y sin pistas de por dónde.
  // Ahora se le ofrece de dónde partir.
  useEffect(() => {
    getRubrica(instrumentoId, unidadId).then(r => {
      const propia = !!unidadId && r?.unidad_id === unidadId
      setAlcance(propia ? 'unidad' : 'general')
      // Con la propia abierta hay que saber si detrás queda una general: es lo que dice el aviso al eliminarla.
      if (propia) getRubrica(instrumentoId).then(g => setHayGeneral(!!g)).catch(() => {})
      else setHayGeneral(!!r)
      if (modelo) {
        // Un modelo elegido se copia encima de lo que hubiera; se guarda al pulsar «Guardar».
        setTieneDatos(!!r)
        setRubrica({ ...modelo.rubrica, titulo: modelo.rubrica.titulo || instrumentoNombre })
        setVieneDeIA(!!modelo.generadaIA)
        setSucio(true)
        setTab('diseniar')
        setModo('editar')
        setMsg({ tipo: 'ok', texto: `«${modelo.nombre}» copiado${r ? ' encima de la rúbrica que había (no se cambia hasta guardar)' : ''}. Adáptalo si hace falta y pulsa «Guardar rúbrica».` })
        return
      }
      if (r) {
        setTieneDatos(true)
        setRubrica({
          titulo: r.titulo,
          niveles: JSON.parse(r.niveles_json),
          indicadores: JSON.parse(r.indicadores_json),
        })
        // Sin esto, volver a guardar una rúbrica de la IA le quitaba la marca.
        setVieneDeIA(!!r.generada_ia)
        setModo('editar')
      } else if (inicio) {
        setRubrica(herramientaInicial(inicio, instrumentoNombre))
        setSucio(true)
        setTab('diseniar')
        setModo('editar')
        setMsg({ tipo: 'ok', texto: inicio === 'lista'
          ? 'Lista de control: cada ítem se cumple (Sí) o no (No). Escribe los ítems y guárdala.'
          : 'Escala de estimación: gradúa cada aspecto sin descriptores. Escribe los aspectos y guárdala.' })
      } else {
        setModo('elegir')
      }
    }).catch(() => setModo('elegir'))
  }, [instrumentoId])

  const empezarEnBlanco = () => { setTab('diseniar'); setModo('editar') }
  const empezarConIA = () => { setTab('ia'); setModo('editar') }
  const empezarDesdePlantilla = (id: string) => {
    const pl = PLANTILLAS_RUBRICA.find(p => p.id === id)
    if (!pl) return
    setRubrica(rubricaDesdePlantilla(pl, instrumentoNombre))
    setSucio(true)
    setTab('diseniar')
    setModo('editar')
    setMsg({ tipo: 'ok', texto: `Plantilla «${pl.nombre}» cargada. Ajústala a tu clase y guárdala.` })
  }

  // ── Edición manual ─────────────────────────────────────────────────────

  /** Toda edición pasa por aquí: así no hay forma de cambiar algo sin que quede marcado. */
  const editar = (fn: (r: RubricaParsed) => RubricaParsed) => {
    setSucio(true)
    setRubrica(fn)
  }

  const setTitulo = (titulo: string) => editar(r => ({ ...r, titulo }))

  const setIndicadorNombre = (idx: number, nombre: string) =>
    editar(r => {
      const indicadores = [...r.indicadores]
      indicadores[idx] = { ...indicadores[idx], nombre }
      return { ...r, indicadores }
    })

  const setDescriptor = (indIdx: number, nivelNombre: string, texto: string) =>
    editar(r => {
      const indicadores = [...r.indicadores]
      indicadores[indIdx] = {
        ...indicadores[indIdx],
        descriptores: { ...indicadores[indIdx].descriptores, [nivelNombre]: texto },
      }
      return { ...r, indicadores }
    })

  const setIndicadorPeso = (idx: number, peso: number) =>
    editar(r => {
      const indicadores = [...r.indicadores]
      indicadores[idx] = { ...indicadores[idx], peso }
      return { ...r, indicadores }
    })

  /** Reparte 100 entre todos los indicadores, que es como nace una rúbrica. */
  const repartirPesos = () =>
    editar(r => {
      const pesos = pesosAPartesIguales(r.indicadores.length)
      return { ...r, indicadores: r.indicadores.map((ind, i) => ({ ...ind, peso: pesos[i] })) }
    })

  // ── Niveles ────────────────────────────────────────────────────────────
  // Hasta ahora no se podían tocar: eran siempre los cuatro de
  // NIVELES_DEFAULT. Eso dejaba fuera el nivel 0 («no ejecuta», «no
  // interviene»), que es justo el que distingue no hacer la tarea de hacerla
  // mal, y obligaba a falsear la escala para poder poner un cero.

  /** Renombrar un nivel arrastra su descriptor en todos los indicadores. */
  const setNivelNombre = (idx: number, nombre: string) =>
    editar(r => {
      const viejo = r.niveles[idx].nombre
      if (nombre === viejo) return r
      const niveles = r.niveles.map((n, i) => i === idx ? { ...n, nombre } : n)
      const indicadores = r.indicadores.map(ind => {
        const { [viejo]: texto, ...resto } = ind.descriptores
        return { ...ind, descriptores: { ...resto, [nombre]: texto ?? '' } }
      })
      return { ...r, niveles, indicadores }
    })

  const setNivelValor = (idx: number, valor: number) =>
    editar(r => ({ ...r, niveles: r.niveles.map((n, i) => i === idx ? { ...n, valor } : n) }))

  const addNivel = () =>
    editar(r => {
      // El nuevo entra por abajo, que es donde hace falta: por arriba ya está
      // el máximo y lo que se echa en falta es el escalón inferior.
      const minimo = Math.min(...r.niveles.map(n => n.valor), 1)
      const nombre = `Nivel ${minimo - 1 >= 0 ? minimo - 1 : r.niveles.length + 1}`
      return {
        ...r,
        niveles: [...r.niveles, { nombre, valor: Math.max(0, minimo - 1) }],
        indicadores: r.indicadores.map(ind => ({
          ...ind, descriptores: { ...ind.descriptores, [nombre]: '' },
        })),
      }
    })

  const removeNivel = (idx: number) =>
    editar(r => {
      if (r.niveles.length <= 1) return r   // sin niveles no hay rúbrica
      const fuera = r.niveles[idx].nombre
      return {
        ...r,
        niveles: r.niveles.filter((_, i) => i !== idx),
        indicadores: r.indicadores.map(ind => {
          const { [fuera]: _quitado, ...resto } = ind.descriptores
          return { ...ind, descriptores: resto }
        }),
      }
    })

  const addIndicador = () =>
    editar(r => ({
      ...r,
      indicadores: [
        ...r.indicadores,
        {
          nombre: `Indicador ${r.indicadores.length + 1}`,
          descriptores: Object.fromEntries(r.niveles.map(n => [n.nombre, ''])),
        },
      ],
    }))

  const removeIndicador = (idx: number) =>
    editar(r => ({
      ...r,
      indicadores: r.indicadores.filter((_, i) => i !== idx),
    }))

  // ── Guardar ────────────────────────────────────────────────────────────

  const guardar = async (generadaIA = false) => {
    if (rubrica.indicadores.length === 0) { setMsg({ tipo: 'error', texto: 'Añade al menos un indicador.' }); return }
    setGuardando(true)
    try {
      await guardarRubrica({
        instrumento_id: instrumentoId,
        titulo: rubrica.titulo,
        niveles_json: JSON.stringify(rubrica.niveles),
        indicadores_json: JSON.stringify(rubrica.indicadores),
        generada_ia: generadaIA ? 1 : 0,
        contexto: iaContexto || undefined,
        unidad_id: unidadDeGuardado,
      })
      setMsg({ tipo: 'ok', texto: unidadDeGuardado != null
        ? `Rúbrica guardada solo para ${unidadNombre ?? 'esta unidad'}: las demás unidades siguen con la general.`
        : 'Rúbrica guardada correctamente.' })
      if (unidadDeGuardado == null) setHayGeneral(true)
      setTieneDatos(true)
      setSucio(false)
    } catch {
      setMsg({ tipo: 'error', texto: 'Error al guardar la rúbrica.' })
    } finally { setGuardando(false) }
  }

  const borrar = async () => {
    const deUnidad = unidadDeGuardado != null
    if (!await confirmar({ texto: deUnidad
      ? `¿Eliminar la rúbrica propia de ${unidadNombre ?? 'esta unidad'}? ${hayGeneral ? 'La unidad volverá a usar la general.' : 'La unidad se quedará sin rúbrica.'} No se puede deshacer.`
      : '¿Eliminar esta rúbrica? No se puede deshacer.', aceptar: 'Eliminar la rúbrica', peligro: true })) return
    // Solo la que se está editando: la de la unidad o la general, nunca las de otras unidades.
    await eliminarRubrica(instrumentoId, unidadDeGuardado)
    if (!deUnidad) setHayGeneral(false)
    setRubrica(rubricaVacia(instrumentoNombre))
    setTieneDatos(false)
    setSucio(false)
    setMsg({ tipo: 'ok', texto: 'Rúbrica eliminada.' })
  }

  // ── Import / Export ────────────────────────────────────────────────────

  const nombreFichero = instrumentoNombre.replace(/\s+/g, '-').toLowerCase()

  // Sale por `descargarFichero`, nunca por un `<a download>`: en la app nativa
  // ese enlace no hace nada y el docente creería haber exportado sin que
  // saliera nada. Devuelve el resultado para que quien llama sepa si el
  // docente cerró la hoja de compartir sin elegir destino.
  const descargar = (nombre: string, contenido: BlobPart, tipo: string) =>
    descargarFichero(nombre, new Blob([contenido], { type: tipo }), tipo, `Rúbrica · ${instrumentoNombre}`)

  const avisarFallo = (e: any) =>
    setMsg({ tipo: 'error', texto: e?.message || 'No se pudo exportar la rúbrica.' })

  // Los dos llevan la columna de pesos y se vuelven a importar sin perder nada
  // salvo el contexto, que solo viaja en el formato propio.
  const exportarMD = () =>
    descargar(`rubrica-${nombreFichero}.md`, rubricaAMarkdown(rubrica), 'text/markdown;charset=utf-8').catch(avisarFallo)

  const exportarXlsx = () =>
    descargar(`rubrica-${nombreFichero}.xlsx`, rubricaAXlsx(rubrica), TIPO_XLSX).catch(avisarFallo)

  /**
   * Intercambio fiel entre docentes.
   *
   * La hoja de cálculo y el Markdown son cómodos de leer y de retocar, pero
   * son tablas: este formato guarda la rúbrica tal cual, con su contexto, para
   * que compartirla entre compañeros no degrade nada. Es un fichero: no pasa
   * por ningún servidor.
   */
  const exportarRubrica = () => {
    descargar(`${nombreFichero}.edurubrica.json`,
      rubricaAJson(rubrica, { area: asignaturaNombre, nivel, contexto: iaContexto, generada_ia: vieneDeIA }), 'application/json')
      .then(r => {
        if (r === 'cancelado') return
        setMsg({ tipo: 'ok', texto: 'Rúbrica exportada. Puedes pasársela a quien quieras: es un fichero, no sube a ningún sitio.' })
      })
      .catch(avisarFallo)
  }

  /**
   * Importar o cargar del banco sustituye lo que hay en el editor. Si eso es
   * trabajo sin guardar, se pregunta: es la misma regla que al cerrar.
   */
  const puedeReemplazar = async () =>
    !sucio || await confirmar('Tienes cambios sin guardar en esta rúbrica. Si cargas otra encima se pierden.\n\n¿Cargarla de todos modos?')

  /** Elegir una rúbrica del banco la COPIA aquí: adaptarla no toca la original. */
  const cargarDelBanco = async (elegida: RubricaParsed, origen: RubricaDeBanco) => {
    if (!await puedeReemplazar()) return
    setRubrica(elegida)
    setSucio(true)
    setVieneDeIA(!!origen.generada_ia)
    if (origen.contexto) setIaContexto(origen.contexto)
    setTab('diseniar')
    setModo('editar')
    setBancoAbierto(false)
    setMsg({ tipo: 'ok', texto: `«${elegida.titulo}» copiada de tu banco. Adáptala si hace falta y pulsa «Guardar rúbrica».` })
  }

  /**
   * Copia aparte en el banco. Las rúbricas en uso ya salen en él, pero
   * desaparecen con su instrumento o su clase; esta no.
   */
  const guardarEnMiBanco = async () => {
    if (rubrica.indicadores.length === 0) return
    try {
      const { yaEstaba } = await guardarEnBanco({
        titulo: rubrica.titulo,
        niveles_json: JSON.stringify(rubrica.niveles),
        indicadores_json: JSON.stringify(rubrica.indicadores),
        contexto: iaContexto || undefined,
        generada_ia: vieneDeIA ? 1 : 0,
        area: asignaturaNombre, nivel,
      })
      setRefrescoBanco(n => n + 1)
      setMsg({
        tipo: 'ok',
        texto: yaEstaba
          ? `«${rubrica.titulo}» ya estaba en tu banco, tal cual.`
          : `«${rubrica.titulo}» guardada en tu banco. Seguirá ahí aunque borres este instrumento o la clase.`,
      })
    } catch {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar en el banco.' })
    }
  }

  /**
   * Un solo botón para los tres formatos (.xlsx, .md, .json): el tipo se
   * decide mirando el contenido, no la extensión. Antes había dos botones, uno
   * por formato, y ninguno decía qué forma debía tener el fichero.
   *
   * Lo importado se carga en el editor sin guardar: hay que poder revisarlo.
   */
  const importarFichero = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !await puedeReemplazar()) return
    try {
      const { rubrica: leida, avisos, contexto, area, generada_ia } = await importarRubrica(file.name, await file.arrayBuffer())
      setRubrica(leida)
      setSucio(true)
      setVieneDeIA(!!generada_ia)
      if (contexto) setIaContexto(contexto)
      setTab('diseniar')
      setModo('editar')
      setAyudaImportar(false)
      const de = area && area !== asignaturaNombre ? ` (venía de ${area})` : ''
      setMsg({
        tipo: 'ok',
        texto: `Rúbrica «${leida.titulo}» importada con ${leida.indicadores.length} indicadores y ${leida.niveles.length} niveles${de}. `
          + (avisos.length ? `Ojo: ${avisos.join(' ')} ` : '')
          + 'Revísala y pulsa «Guardar rúbrica».',
      })
    } catch (err: any) {
      setMsg({ tipo: 'error', texto: `${err.message || 'No se pudo leer el fichero.'} Mira «Cómo importar» para ver la forma que debe tener.` })
    }
  }

  // ── Generación con IA ──────────────────────────────────────────────────

  const prompt = generarPromptRubrica({
    asignatura: asignaturaNombre, nivel, objetivo: instrumentoNombre,
    contexto: iaContexto, nIndicadores: iaNIndicadores,
  })

  const copiarPrompt = async () => {
    await navigator.clipboard.writeText(prompt)
    setPromptCopiado(true)
    setTimeout(() => setPromptCopiado(false), 2000)
  }

  const cargarRespuesta = () => {
    setIaError('')
    const parsed = parsearRespuestaIA(iaRespuesta)
    if (!parsed) { setIaError('No se encontró una tabla markdown válida. Asegúrate de pegar la respuesta completa.'); return }
    setRubrica(parsed)
    setSucio(true)
    setVieneDeIA(true)
    setTab('diseniar')
    setMsg({ tipo: 'ok', texto: `Rúbrica cargada: "${parsed.titulo}". Revísala y guárdala.` })
  }

  const generarConIA = async () => {
    if (!iaContexto.trim()) { setIaError('Describe la situación o criterio a evaluar.'); return }
    setIaError('')
    setIaRespuesta('')
    try {
      // El texto se va viendo en el cuadro de respuesta según lo escribe el
      // modelo: es la única prueba de que sigue trabajando.
      const respuesta = await ai.generate(prompt, setIaRespuesta)
      if (!respuesta.trim()) { setIaError('Generación detenida: no dio tiempo a escribir nada.'); return }
      const parsed = parsearRespuestaIA(respuesta)
      if (parsed) {
        setRubrica(parsed)
        setSucio(true)
        setVieneDeIA(true)
        setTab('diseniar')
        setMsg({ tipo: 'ok', texto: `Rúbrica generada con IA: "${parsed.titulo}". Revísala y pulsa «Guardar rúbrica».` })
      } else {
        setIaError('El modelo escribió texto pero no una tabla completa. Revísalo abajo, corrígelo si hace falta y pulsa «Cargar en editor».')
      }
    } catch (e: any) {
      setIaError(e.message || 'Error generando con IA.')
    }
  }

  // El nivel más alto es el que fija la escala: la nota de un nivel es su
  // parte proporcional de ese máximo, no de la distancia al más bajo.
  const maxNivel = rubrica.niveles.length ? Math.max(...rubrica.niveles.map(n => n.valor)) : 0
  const pesoRepartido = rubrica.indicadores.length
    ? Math.round((100 / rubrica.indicadores.length) * 10) / 10
    : 0
  // Solo se suman los pesos puestos a mano; los que están en blanco se reparten.
  const pesoTotal = Math.round(
    rubrica.indicadores.reduce((t, i) => t + (i.peso ?? pesoRepartido), 0) * 10) / 10
  const pesosCuadran = Math.abs(pesoTotal - 100) < 0.5

  // ──────────────────────────────────────────────────────────────────────
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Rúbrica de ${instrumentoNombre}`}
      onClick={e => { if (e.target === e.currentTarget) cerrar() }}
      style={{
        // Anidado: se abre desde el gestor de instrumentos, que es otro modal
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: capa,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: '20px 16px', overflowY: 'auto',
      }}>
      {/* Columna: cabecera arriba, cuerpo que rueda en medio y pie siempre a la
          vista. El botón de guardar vivía al final del cuerpo, detrás de la
          tabla entera y de cuatro botones de importar/exportar: con cinco
          indicadores había que bajar mucho para encontrarlo, y en la pestaña
          de IA no existía. */}
      <div style={{
        background: 'white', borderRadius: 12, width: '100%', maxWidth: 900,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
      }}>
        {/* Cabecera */}
        <div style={{ background: 'var(--azul-700)', color: 'white', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 12, opacity: .8, marginBottom: 2 }}>Rúbrica de evaluación</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{instrumentoNombre}</div>
          </div>
          <button onClick={cerrar} aria-label="Cerrar" style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer', lineHeight: 1, padding: '0 4px' }}>×</button>
        </div>

        {/* Fuera de los modos: importar vale tanto al empezar como ya editando. */}
        <input ref={importRef} type="file" style={{ display: 'none' }} onChange={importarFichero}
          accept=".xlsx,.md,.markdown,.txt,.json,application/json,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />

        {!!unidadId && modo !== 'cargando' && (
          <label data-rubrica-alcance={alcance} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 24px', fontSize: 13, background: 'var(--gris-100)', borderBottom: '1px solid var(--gris-300)' }}>
            <span style={{ fontWeight: 700, color: 'var(--gris-700)' }}>Esta rúbrica vale para</span>
            <select data-rubrica-alcance-select value={alcance} onChange={e => { setAlcance(e.target.value as 'general' | 'unidad'); setSucio(true) }}
              style={{ minHeight: 44, fontSize: 14, padding: '6px 10px' }}>
              <option value="general">Todas las unidades (la general)</option>
              <option value="unidad">Solo {unidadNombre ?? 'esta unidad'}</option>
            </select>
            <span style={{ color: 'var(--gris-600)' }}>
              {alcance === 'unidad'
                ? 'Se guarda aparte: las demás unidades siguen con la general.'
                : 'Una unidad con rúbrica propia sigue usando la suya.'}
            </span>
          </label>
        )}

        {modo === 'cargando' && (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--gris-600)', fontSize: 13 }}>Cargando…</div>
        )}

        {modo === 'elegir' && (
          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {msg?.tipo === 'error' && (
            <div style={{ margin: '16px 24px 0', padding: '10px 14px', borderRadius: 8, fontSize: 13, background: 'var(--mal-fondo)', color: 'var(--mal-tinta)' }}>
              ❌ {msg.texto}
            </div>
          )}
          <PuntoDePartida
            asignaturaNombre={asignaturaNombre}
            nivel={nivel}
            plantillasAbiertas={plantillasAbiertas}
            onPlantillas={() => setPlantillasAbiertas(v => !v)}
            onIA={empezarConIA}
            onPlantilla={empezarDesdePlantilla}
            onBlanco={empezarEnBlanco}
            onImportar={() => importRef.current?.click()}
            ayudaImportar={ayudaImportar}
            onAyudaImportar={() => setAyudaImportar(v => !v)}
            onBanco={() => setBancoAbierto(v => !v)}
          />
          {bancoAbierto && (
            <div style={{ padding: '0 24px 8px' }}>
              <BancoRubricas instrumentoId={instrumentoId} refresco={refrescoBanco}
                onElegir={cargarDelBanco} onCerrar={() => setBancoAbierto(false)} />
            </div>
          )}
          </div>
        )}

        {modo === 'editar' && (<>
        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--gris-200)', background: 'var(--gris-50)', flexShrink: 0 }}>
          {(['diseniar', 'ia'] as Tab[]).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '10px 20px', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              borderBottom: tab === t ? '2px solid var(--azul-700)' : '2px solid transparent',
              background: 'transparent',
              color: tab === t ? 'var(--azul-700)' : 'var(--gris-600)',
            }}>
              {t === 'diseniar' ? '✏️ Diseñar rúbrica' : '🤖 Generar con IA'}
            </button>
          ))}
        </div>

        <div style={{ padding: 20, overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {msg && (
            <div style={{
              marginBottom: 14, padding: '10px 14px', borderRadius: 8, fontSize: 13,
              background: msg.tipo === 'ok' ? 'var(--bien-fondo)' : 'var(--mal-fondo)',
              color: msg.tipo === 'ok' ? 'var(--bien-tinta)' : 'var(--mal-tinta)',
            }}>
              {msg.tipo === 'ok' ? '✅ ' : '❌ '}{msg.texto}
            </div>
          )}

          {/* ── TAB: DISEÑAR ── */}
          {tab === 'diseniar' && (
            <>
              {vieneDeIA && <div style={{ marginBottom: 14 }}><AvisoBorradorIA que="rúbrica" /></div>}
              {ayudaImportar && <AyudaImportarRubrica onCerrar={() => setAyudaImportar(false)} />}
              {bancoAbierto && (
                <BancoRubricas instrumentoId={instrumentoId} refresco={refrescoBanco}
                  onElegir={cargarDelBanco} onCerrar={() => setBancoAbierto(false)} />
              )}

              {/* Título */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4, color: 'var(--gris-700)' }}>Título de la rúbrica</label>
                <input
                  value={rubrica.titulo}
                  onChange={e => setTitulo(e.target.value)}
                  style={{ width: '100%', fontSize: 15, fontWeight: 600 }}
                  placeholder="Título de la rúbrica"
                />
              </div>

              {/* Tabla de indicadores */}
              <div style={{ overflowX: 'auto', marginBottom: 14 }}>
                <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ background: 'var(--azul-700)', color: 'white', padding: '8px 10px', textAlign: 'left', minWidth: 160, borderRadius: '4px 0 0 0' }}>
                        Indicador
                        <div style={{ fontSize: 10, fontWeight: 400, opacity: .8, marginTop: 2 }}>y cuánto pesa</div>
                      </th>
                      {rubrica.niveles.map((n, ni) => (
                        <th key={ni} style={{
                          background: colorNivel(n.valor, maxNivel), color: 'white',
                          padding: '6px 8px', textAlign: 'center', minWidth: 150,
                          borderRadius: ni === rubrica.niveles.length - 1 ? '0 4px 0 0' : 0,
                        }}>
                          <input
                            value={n.nombre}
                            onChange={e => setNivelNombre(ni, e.target.value)}
                            aria-label={`Nombre del nivel ${ni + 1}`}
                            style={{
                              width: '100%', fontWeight: 700, fontSize: 12, textAlign: 'center',
                              background: 'rgba(255,255,255,.15)', color: 'white',
                              border: '1px solid rgba(255,255,255,.35)', borderRadius: 4, padding: '3px 4px',
                            }} />
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 4 }}>
                            <input
                              type="number" min={0} max={100} step={1} value={n.valor}
                              onChange={e => setNivelValor(ni, Number(e.target.value))}
                              aria-label={`Puntos del nivel ${n.nombre}`}
                              style={{
                                width: 46, fontSize: 11, fontWeight: 700, textAlign: 'center',
                                background: 'rgba(255,255,255,.15)', color: 'white',
                                border: '1px solid rgba(255,255,255,.35)', borderRadius: 4, padding: '2px 3px',
                              }} />
                            <span style={{ fontSize: 10, opacity: .85 }}>pts → {numero(nivelANota(n.valor, maxNivel))}</span>
                            {rubrica.niveles.length > 1 && (
                              <button onClick={() => removeNivel(ni)} title={`Quitar el nivel ${n.nombre}`}
                                aria-label={`Quitar el nivel ${n.nombre}`}
                                style={{ background: 'none', border: 'none', color: 'white', opacity: .8, cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: 0 }}>×</button>
                            )}
                          </div>
                        </th>
                      ))}
                      <th style={{ background: 'var(--gris-200)', width: 36 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {rubrica.indicadores.map((ind, ii) => (
                      <tr key={ii} style={{ background: ii % 2 === 0 ? 'white' : '#f8fafc' }}>
                        <td style={{ padding: 6, borderRight: '1px solid var(--gris-200)', verticalAlign: 'top' }}>
                          <textarea
                            value={ind.nombre}
                            onChange={e => setIndicadorNombre(ii, e.target.value)}
                            rows={2}
                            style={{ width: '100%', fontSize: 12, fontWeight: 600, resize: 'vertical', border: '1px solid var(--gris-300)', borderRadius: 4, padding: 4 }}
                            placeholder={`Indicador ${ii + 1}`}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                            <input
                              type="number" min={0} max={100} step={0.1}
                              value={ind.peso ?? pesoRepartido}
                              onChange={e => setIndicadorPeso(ii, Number(e.target.value))}
                              aria-label={`Peso del indicador ${ii + 1}`}
                              style={{ width: 58, fontSize: 11, fontWeight: 700, textAlign: 'center', border: '1px solid var(--gris-300)', borderRadius: 4, padding: '3px 2px' }} />
                            <span style={{ fontSize: 10, color: 'var(--gris-600)' }}>
                              %{ind.peso == null ? ' (repartido)' : ''}
                            </span>
                          </div>
                        </td>
                        {rubrica.niveles.map((n, ni) => (
                          <td key={ni} style={{ padding: 6, borderRight: '1px solid var(--gris-200)', verticalAlign: 'top' }}>
                            <textarea
                              value={ind.descriptores[n.nombre] || ''}
                              onChange={e => setDescriptor(ii, n.nombre, e.target.value)}
                              rows={3}
                              style={{ width: '100%', fontSize: 11, resize: 'vertical', border: '1px solid var(--gris-300)', borderRadius: 4, padding: 4 }}
                              placeholder="Describe el nivel de desempeño…"
                            />
                          </td>
                        ))}
                        <td style={{ padding: 4, textAlign: 'center', verticalAlign: 'top' }}>
                          <button onClick={() => removeIndicador(ii)}
                            title="Eliminar indicador"
                            style={{ background: 'none', border: 'none', color: 'var(--rojo-500)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={addIndicador}>
                  + Añadir indicador
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={addNivel}
                  title="Añade un escalón por debajo. Es la forma de tener un nivel 0 para «no ejecuta» o «no interviene».">
                  + Añadir nivel
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={repartirPesos}
                  disabled={rubrica.indicadores.length === 0}
                  title="Pone el mismo peso a todos los indicadores">
                  ⚖ Repartir pesos
                </button>
                <span style={{ fontSize: 11, fontWeight: 700, color: pesosCuadran ? 'var(--verde-500)' : 'var(--ambar-500)' }}>
                  {numero(pesoTotal)}%{pesosCuadran ? ' ✓' : pesoTotal > 100 ? ' (excede 100)' : ` (falta ${numero(100 - pesoTotal, 1)})`}
                </span>
                <div style={{ flex: 1 }} />
                <button className="btn-secondary" style={{ fontSize: 12 }}
                  onClick={() => setBancoAbierto(v => !v)} aria-expanded={bancoAbierto}
                  title="Elegir una de tus rúbricas, de cualquier clase y área">
                  📚 Mi banco
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={guardarEnMiBanco}
                  disabled={rubrica.indicadores.length === 0}
                  title="Guardar una copia en tu banco, que no desaparece si borras el instrumento o la clase">
                  ⭐ Guardar en mi banco
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }}
                  onClick={() => importRef.current?.click()}
                  title="Cargar una rúbrica desde una hoja de cálculo (.xlsx), un Markdown (.md) o un fichero de rúbrica (.json)">
                  📥 Importar
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }}
                  onClick={() => setAyudaImportar(v => !v)} aria-expanded={ayudaImportar}
                  title="Qué forma debe tener el fichero, con plantillas para descargar">
                  ❓ Cómo importar
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={exportarRubrica}
                  disabled={rubrica.indicadores.length === 0}
                  title="Guardar la rúbrica en un fichero para compartirla con otro docente">
                  📤 Compartir rúbrica
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={exportarXlsx}
                  disabled={rubrica.indicadores.length === 0}
                  title="Descargar la rúbrica como hoja de cálculo, para retocarla o imprimirla">
                  ⬇ .xlsx
                </button>
                <button className="btn-secondary" style={{ fontSize: 12 }} onClick={exportarMD}
                  disabled={rubrica.indicadores.length === 0}
                  title="Descargar la rúbrica como tabla Markdown">
                  ⬇ .md
                </button>
              </div>
            </>
          )}

          {/* ── TAB: IA ── */}
          {tab === 'ia' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                    Situación de Aprendizaje, Unidad Didáctica o criterio a evaluar *
                  </label>
                  <textarea
                    value={iaContexto}
                    onChange={e => setIaContexto(e.target.value)}
                    rows={4}
                    style={{ width: '100%', fontSize: 13, resize: 'vertical' }}
                    placeholder="Describe lo que quieres evaluar. Ejemplo: 'SA 3 — Juegos populares y tradicionales gallegos. El alumno diseña y presenta un juego de su comunidad, argumentando sus reglas...'"
                  />
                  <AvisoContextoIA />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>N.º indicadores</label>
                  <select value={iaNIndicadores} onChange={e => setIaNIndicadores(Number(e.target.value))} style={{ width: '100%' }}>
                    {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
              </div>

              {/* Botones de generación */}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="btn-secondary" style={{ fontSize: 13 }} onClick={copiarPrompt} disabled={!iaContexto.trim()}>
                  {promptCopiado ? '✅ Copiado' : '📋 Copiar prompt'}
                </button>
                <span style={{ fontSize: 12, color: 'var(--gris-500)' }}>→ pega en ChatGPT, Claude o Gemini</span>
                {hasWebGPU() && (
                  <>
                    <div style={{ flex: 1 }} />
                    {ai.isReady || ai.status === 'generando' ? (
                      ai.status === 'generando' ? (
                        <button className="btn-secondary" style={{ fontSize: 13 }} onClick={ai.cancelar}>
                          ✋ Detener generación
                        </button>
                      ) : (
                        <button className="btn-primary" style={{ fontSize: 13 }} onClick={generarConIA}
                          disabled={!iaContexto.trim()}>
                          ⚡ Generar con IA local
                        </button>
                      )
                    ) : (
                      <button className="btn-primary" style={{ fontSize: 13, background: 'var(--bien-tinta)' }}
                        onClick={ai.cargarModelo}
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

              {hasWebGPU() && <AvisoLimitesIALocal que="rúbrica" />}

              {/* Que el modelo tarde minutos no es un fallo; que la pantalla no lo
                  diga, sí. Segundero, caracteres recibidos y el aviso de que el
                  equipo va a ir lento mientras tanto. */}
              {ai.status === 'generando' && (
                <div style={{ padding: '10px 14px', background: 'var(--azul-100)', borderRadius: 8, fontSize: 12, color: 'var(--azul-900)', border: '1px solid var(--azul-300)' }}>
                  <strong>⚡ Escribiendo la rúbrica… {iaSegundos}s</strong>
                  {iaRespuesta.length > 0 && ` · ${iaRespuesta.length} caracteres`}
                  <div style={{ marginTop: 4, color: 'var(--gris-600)' }}>
                    Suele tardar entre uno y tres minutos y el equipo irá más lento
                    mientras tanto: la app no está parada. Verás el texto aparecer
                    abajo según lo escribe el modelo.
                  </div>
                </div>
              )}

              {/* El motivo real del fallo. `useLocalAI` lo exponía en `error`
                  y nadie lo leía: el botón se limitaba a poner «Error —
                  reintentar» y el docente no sabía si era su navegador, la
                  red o el servidor. */}
              {ai.status === 'error' && ai.error && (
                <div style={{ padding: '10px 14px', background: 'var(--rojo-100)', borderRadius: 8, fontSize: 12, color: 'var(--mal-tinta)', border: '1px solid var(--rojo-500)' }}>
                  <strong>No se pudo cargar el modelo.</strong> {ai.error}
                  <div style={{ marginTop: 4, color: 'var(--gris-600)' }}>
                    Puedes seguir copiando el prompt y pegándolo en una IA externa: el
                    resultado se pega abajo igual.
                  </div>
                </div>
              )}

              {!hasWebGPU() && (
                <div style={{ padding: '10px 14px', background: '#fef3c7', borderRadius: 8, fontSize: 12, color: 'var(--aviso-tinta)' }}>
                  ⚠️ Tu navegador no soporta IA local (requiere Chrome o Edge con WebGPU). Copia el prompt y pégalo en cualquier IA externa.
                </div>
              )}

              {/* Información sobre el modelo */}
              {hasWebGPU() && !ai.isReady && ai.status === 'idle' && (
                <div style={{ padding: '10px 14px', background: '#f0fdf4', borderRadius: 8, fontSize: 12, color: 'var(--bien-tinta)', border: '1px solid #bbf7d0' }}>
                  ℹ️ <strong>Phi-3.5-mini</strong> de Microsoft — se descarga una vez (~2 GB) desde
                  Hugging Face y queda guardado en tu navegador. A partir de ahí genera rúbricas sin
                  conexión y sin pasar por ningún servidor: ni el texto que escribes ni la rúbrica
                  salen de este equipo. Solo en Chrome o Edge de escritorio; en el iPad no hay WebGPU.
                </div>
              )}

              {/* Área para pegar respuesta externa */}
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Pegar respuesta de la IA (markdown con tabla)
                </label>
                <textarea
                  value={iaRespuesta}
                  onChange={e => setIaRespuesta(e.target.value)}
                  rows={8}
                  style={{ width: '100%', fontSize: 11, fontFamily: 'monospace', resize: 'vertical' }}
                  placeholder={`Pega aquí la respuesta de ChatGPT, Claude o Gemini. La tabla debe tener este formato:\n\n| Indicador | Excelente (4) | Notable (3) | Bien (2) | Insuficiente (1) |\n|---|---|---|---|---|\n| Indicador 1 | Descriptor... | ...`}
                />
              </div>

              {iaError && (
                <div style={{ padding: '8px 12px', background: 'var(--mal-fondo)', borderRadius: 6, fontSize: 12, color: 'var(--mal-tinta)' }}>
                  ❌ {iaError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn-primary" onClick={cargarRespuesta} disabled={!iaRespuesta.trim()}>
                  📥 Cargar en editor
                </button>
                <span style={{ fontSize: 12, color: 'var(--gris-500)', alignSelf: 'center' }}>
                  Parsea la tabla markdown y abre el editor para revisar y guardar
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Pie: guardar está aquí, fuera del cuerpo que rueda, y vale para las
            dos pestañas. Una rúbrica generada con IA se guarda sin buscar nada. */}
        <div style={{
          flexShrink: 0, borderTop: '1px solid var(--gris-200)', background: 'var(--gris-50)',
          padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        }}>
          <div style={{
            flex: 1, minWidth: 140, fontSize: 12,
            color: msg?.tipo === 'error' ? 'var(--mal-tinta)' : sucio ? 'var(--aviso-tinta)' : 'var(--gris-500)',
            fontWeight: msg?.tipo === 'error' || sucio ? 700 : 400,
          }}>
            {msg?.tipo === 'error'
              ? `❌ ${msg.texto}`
              : sucio
                ? '● Cambios sin guardar'
                : tieneDatos ? '✅ Guardada en este dispositivo' : 'Todavía sin guardar'}
          </div>
          {tieneDatos && (
            <button onClick={borrar}
              style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, cursor: 'pointer', background: 'var(--mal-fondo)', color: 'var(--mal-tinta)', border: '1px solid #fca5a5', fontWeight: 600 }}>
              Eliminar rúbrica
            </button>
          )}
          <button className="btn-secondary" style={{ fontSize: 13 }} onClick={cerrar}>Cerrar</button>
          <button className="btn-primary" style={{ fontSize: 13, padding: '8px 20px' }}
            onClick={() => guardar(vieneDeIA)} disabled={guardando || rubrica.indicadores.length === 0}>
            {guardando ? 'Guardando…' : '💾 Guardar rúbrica'}
          </button>
        </div>
        </>)}
      </div>
    </div>
  )
}

/**
 * Punto de partida de una rúbrica nueva.
 *
 * El docente elige de dónde arranca en vez de encontrarse una tabla vacía.
 * El contexto (área y nivel) se enseña aquí porque es lo que la app va a
 * meter sola en el prompt: así se ve antes de generar nada.
 */
function PuntoDePartida({ asignaturaNombre, nivel, plantillasAbiertas, onPlantillas, onIA, onPlantilla, onBlanco, onImportar, ayudaImportar, onAyudaImportar, onBanco }: {
  asignaturaNombre: string
  nivel: string
  plantillasAbiertas: boolean
  onPlantillas: () => void
  onIA: () => void
  onPlantilla: (id: string) => void
  onBlanco: () => void
  onImportar: () => void
  ayudaImportar: boolean
  onAyudaImportar: () => void
  onBanco: () => void
}) {
  return (
    <div style={{ padding: 24 }}>
      <p style={{ fontSize: 13.5, color: 'var(--gris-600)', lineHeight: 1.6, marginBottom: 4 }}>
        Esta rúbrica todavía está vacía. Elige por dónde empezar:
      </p>
      <div style={{ fontSize: 12, color: 'var(--gris-500)', marginBottom: 18 }}>
        Contexto que se usará: <strong>{asignaturaNombre}</strong> · <strong>{nivel}</strong>
      </div>

      <div style={{ display: 'grid', gap: 10, marginBottom: plantillasAbiertas ? 14 : 0 }}>
        <BotonPartida
          icono="🤖" titulo="Generar con IA" recomendado
          texto="Describes qué quieres evaluar y la IA propone los indicadores y sus cuatro niveles. El área y el curso van solos en la petición."
          onClick={onIA}
        />
        <BotonPartida
          icono="📋" titulo="Partir de una plantilla"
          texto="Cuaderno, exposición oral, trabajo en equipo o producción práctica. Vienen rellenas y se ajustan."
          onClick={onPlantillas}
        />
        <BotonPartida
          icono="📚" titulo="Elegir de mi banco"
          texto="Las rúbricas que ya tienes, de cualquier clase y área. Se copia aquí y la adaptas."
          onClick={onBanco}
        />
        <BotonPartida
          icono="📥" titulo="Importar de un fichero"
          texto="Una rúbrica que ya tienes en una hoja de cálculo (.xlsx), en Markdown (.md) o que te ha pasado otro docente (.json)."
          onClick={onImportar}
        />
        <BotonPartida
          icono="✏️" titulo="Empezar en blanco"
          texto="Escribes tú los indicadores y los descriptores, uno a uno."
          onClick={onBlanco}
        />
      </div>

      <button onClick={onAyudaImportar} aria-expanded={ayudaImportar}
        style={{ background: 'none', border: 'none', color: 'var(--azul-500)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '10px 0', textDecoration: 'underline' }}>
        ¿Cómo preparo el fichero para importarlo?
      </button>
      {ayudaImportar && <AyudaImportarRubrica onCerrar={onAyudaImportar} />}

      {plantillasAbiertas && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          {PLANTILLAS_RUBRICA.map(pl => (
            <button key={pl.id} onClick={() => onPlantilla(pl.id)}
              style={{
                textAlign: 'left', background: 'white', border: '1px solid var(--gris-300)',
                borderRadius: 10, padding: '12px 14px', cursor: 'pointer',
              }}>
              <div style={{ fontSize: 20, marginBottom: 4 }} aria-hidden="true">{pl.icono}</div>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--azul-900)' }}>{pl.nombre}</div>
              <div style={{ fontSize: 12, color: 'var(--gris-600)', marginTop: 3, lineHeight: 1.5 }}>{pl.descripcion}</div>
              <div style={{ fontSize: 11, color: 'var(--gris-500)', marginTop: 6 }}>
                {pl.filas.length} indicadores · 4 niveles
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function BotonPartida({ icono, titulo, texto, recomendado, onClick }: {
  icono: string; titulo: string; texto: string; recomendado?: boolean; onClick: () => void
}) {
  return (
    <button onClick={onClick}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 14, textAlign: 'left',
        background: 'white', border: `1px solid ${recomendado ? 'var(--azul-300)' : 'var(--gris-300)'}`,
        borderRadius: 10, padding: '14px 16px', cursor: 'pointer', width: '100%',
      }}>
      <span style={{ fontSize: 22, lineHeight: 1.1 }} aria-hidden="true">{icono}</span>
      <span>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 14.5, color: 'var(--azul-900)' }}>
          {titulo}
          {recomendado && (
            <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: 'var(--azul-500)' }}>recomendado</span>
          )}
        </span>
        <span style={{ display: 'block', fontSize: 12.5, color: 'var(--gris-600)', marginTop: 3, lineHeight: 1.55 }}>
          {texto}
        </span>
      </span>
    </button>
  )
}
