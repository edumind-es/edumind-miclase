/**
 * El expediente de un alumno en papel (Lámina): sus notas, el análisis de
 * cada área, lo que dicen sus respuestas, las tutorías, las medidas y sus
 * datos, o solo las secciones que se pidan.
 *
 * Puro. No calcula nada: recibe lo que ya dan `getResumenCurso`,
 * `analizarAlumno` y `respuestasDeAlumno`. Lo que cambia con el
 * destinatario lo deciden `db/expediente.ts` (qué secciones puede llevar y
 * cuándo se dan cifras del grupo) y `paraDestinatario` (las comparativas de
 * cada pregunta): este fichero no decide por su cuenta.
 */
import { documento, hoja, cabecera, pie, seccion, esc, nota, tinta } from './lamina'
import type { NotaArea } from '../db/calculo'
import type { AnalisisAlumno, Comparacion } from '../db/analisisAlumno'
import { PERIODOS, ETIQUETA_PERIODO } from '../db/analisisAlumno'
import {
  paraDestinatario, resumenPorCriterio, falladasDe,
  type Destinatario, type RespuestaDeAlumno, type ResumenDeRespuestas,
} from '../db/respuestasAlumno'
import { comparaCon, seccionesValidas, type SeccionExpediente } from '../db/expediente'

export type AreaDeExpediente = {
  nombre: string
  nota: NotaArea | null
  analisis: AnalisisAlumno | null
  /** Todas sus respuestas del área, SIN filtrar: el documento las pasa por `paraDestinatario`. */
  respuestas: RespuestaDeAlumno[]
  /** criterio_id → descripción del currículo. */
  descripciones: Map<string, string>
  /** Sus medidas en el área, ya en texto («ACI · 1T y 2T»). */
  medidas: string[]
}

export type TutoriaDeExpediente = {
  fecha: string
  tipo: string
  acuerdos: { texto: string; estado: string }[]
}

export type DatosExpediente = {
  alumno: string
  clase: string
  cursoEscolar?: string
  destinatario: Destinatario
  secciones: SeccionExpediente[]
  areas: AreaDeExpediente[]
  tutorias: TutoriaDeExpediente[]
  observaciones?: string
  /** Fecha de nacimiento ya legible, y con quién hablar de la familia. */
  nacimiento?: string
  contacto?: string
  /** Alergias y pautas de actuación. Solo sale en la sección `salud`, si se pide. */
  salud?: string
}

const PARA: Record<Destinatario, string> = {
  alumnado: 'Para el alumno o la alumna', familia: 'Para la familia', docente: 'Para el docente', acta: 'Para la sesión de evaluación',
}
const PIE: Record<Destinatario, string> = {
  alumnado: 'Son tus notas y la corrección de tus exámenes.',
  familia: 'Documento con datos personales de un menor. «med.» es la mediana de la clase; las cifras de la clase solo se dan cuando salen de cinco notas o más.',
  docente: 'Documento de trabajo del docente, con datos personales de un menor: no es para entregar. «med.» es la mediana del grupo.',
  acta: 'Documento para el equipo docente, con datos personales de un menor: no es para entregar. «med.» es la mediana del grupo.',
}
const mono = 'font-family:var(--lm-mono);font-size:7.5pt;color:var(--lm-ink-2)'
const signo = (n: number | null) => n == null ? '' : `${n > 0 ? '+' : ''}${nota(n)}`
const pct = (n: number | null) => n == null ? '—' : `${n} %`
const cifra = (v: number | null | undefined) => v == null ? '—' : `<b style="color:${tinta(v)}">${nota(v)}</b>`

function celda(d: Destinatario, c: Comparacion): string {
  if (c.valor == null) return '<td class="n">—</td>'
  const grupo = comparaCon(d, c) ? `<br><span style="${mono}">med. ${nota(c.grupo!.mediana)}${c.diferencia != null ? ` (${signo(c.diferencia)})` : ''}</span>` : ''
  return `<td class="n">${cifra(c.valor)}${grupo}</td>`
}

function tablaNotas(areas: AreaDeExpediente[]): string {
  return `<table data-expediente-doc="notas"><thead><tr><th>Área</th><th class="n">1T</th><th class="n">2T</th><th class="n">3T</th><th class="n">Final</th></tr></thead><tbody>${
    areas.map(a => `<tr><td>${esc(a.nombre)}</td>${[1, 2, 3].map(t => `<td class="n">${cifra(a.nota?.trimestres[t])}</td>`).join('')}<td class="n">${cifra(a.nota?.final)}</td></tr>`).join('')
  }</tbody></table>`
}

function analisisDeArea(d: Destinatario, a: AreaDeExpediente): string {
  const an = a.analisis!
  const fila = `<table><thead><tr><th>Nota del área</th>${PERIODOS.map(p => `<th class="n">${ETIQUETA_PERIODO[p]}</th>`).join('')}</tr></thead>
    <tbody><tr><td>${esc(a.nombre)}</td>${PERIODOS.map(p => celda(d, an.area.periodos[p])).join('')}</tr></tbody></table>`
  const debiles = an.debiles.length
    ? `<p style="font-size:9pt;margin-top:3mm"><b>Dónde necesita más apoyo</b></p>
      <table><thead><tr><th style="width:20mm">Criterio</th><th>Descripción</th><th class="n">Nota</th><th class="n">Mediana</th></tr></thead><tbody>${
        an.debiles.map(p => {
          const c = an.criterios.find(x => x.id === p.criterio_id)!.periodos.final
          return `<tr><td class="criterio-id">${esc(p.criterio_id)}</td><td class="desc">${esc(a.descripciones.get(p.criterio_id) || '—')}</td>
            <td class="n">${cifra(p.valor)}</td><td class="n">${comparaCon(d, c) ? nota(c.grupo!.mediana) : '—'}</td></tr>`
        }).join('')
      }</tbody></table>`
    : `<p class="vacio">Ningún criterio suspenso ni claramente por debajo del grupo.</p>`
  const fuertes = an.fuertes.length
    ? `<p style="font-size:9pt;margin-top:2mm"><b>Destaca en:</b> ${an.fuertes.slice(0, 6).map(p => `${esc(p.criterio_id)} (${nota(p.valor)})`).join(' · ')}</p>` : ''
  return `<div data-expediente-doc="analisis">${fila}${debiles}${fuertes}</div>`
}

function tablaCriterios(filas: ResumenDeRespuestas[], descripciones: Map<string, string>): string {
  const conClase = filas.some(f => f.pctClase != null), conParecidos = filas.some(f => f.pctParecidos != null)
  return `<table><thead><tr><th>Criterio</th><th class="n">Preguntas</th><th class="n">Falladas</th><th class="n">Acierto</th>${
    conClase ? '<th class="n">Clase</th>' : ''}${conParecidos ? '<th class="n">Media parecida</th>' : ''}</tr></thead><tbody>${
    filas.map(f => `<tr><td>${f.clave == null ? '<i>Sin criterio propio</i>'
      : `<span class="criterio-id">${esc(f.clave)}</span> <span class="desc">${esc(descripciones.get(f.clave) ?? '')}</span>`}</td>
      <td class="n">${f.preguntas}</td><td class="n">${f.falladas}</td><td class="n"><b>${pct(f.pctAlumno)}</b></td>${
      conClase ? `<td class="n">${pct(f.pctClase)}</td>` : ''}${conParecidos ? `<td class="n">${pct(f.pctParecidos)}</td>` : ''}</tr>`).join('')
  }</tbody></table>`
}

function respuestasDeArea(d: Destinatario, a: AreaDeExpediente): string {
  const rs = paraDestinatario(a.respuestas, d)
  const falladas = falladasDe(rs)
  const lista = falladas.length
    ? `<p style="font-size:9pt;margin-top:3mm"><b>Preguntas falladas</b></p><ul style="margin:0 0 0 5mm;font-size:9pt;line-height:1.5">${
        falladas.map(r => {
          const grupo = [r.clase ? `la clase la acierta en un ${r.clase.pct} %` : '', r.parecidos ? `los de media parecida, en un ${r.parecidos.pct} %` : ''].filter(Boolean).join('; ')
          return `<li data-fallada><b>${esc(r.enunciado || `Pregunta ${r.numero}`)}</b>
            <span style="${mono}"> · n.º ${r.numero} de «${esc(r.titulo)}»${r.unidad ? ` · ${esc(r.unidad)}` : ''} · ${nota(r.obtenido, 2)} de ${nota(r.max, 2)}</span>
            ${grupo ? `<br>${esc(grupo[0].toUpperCase() + grupo.slice(1))}.` : ''}
            ${r.clave ? `<br>Respuesta correcta: ${esc(r.clave)}` : ''}
            <br><span style="color:var(--lm-ink-2)">${r.criterioPropio ? 'Criterio' : 'Cuenta en todos los criterios del examen'}: ${esc(r.criterios.join(' · '))}</span></li>`
        }).join('')
      }</ul>`
    : `<p class="vacio">No ha fallado ninguna pregunta.</p>`
  return `<div data-expediente-doc="respuestas">${tablaCriterios(resumenPorCriterio(rs), a.descripciones)}${lista}</div>`
}

export function documentoExpediente(datos: DatosExpediente): string {
  const d = datos.destinatario
  const pedidas = seccionesValidas(d, datos.secciones)
  const lleva = (s: SeccionExpediente) => pedidas.includes(s)
  let n = 0
  const num = () => String(++n).padStart(2, '0')
  const general: string[] = []

  if (lleva('notas')) general.push(seccion(num(), 'Calificaciones', datos.areas.length ? tablaNotas(datos.areas) : '<p class="vacio">La clase no tiene áreas.</p>'))

  // Cada área con datos: su análisis y lo que dicen sus respuestas.
  const deArea: string[] = []
  for (const a of datos.areas) {
    const conAnalisis = lleva('analisis') && a.analisis && PERIODOS.some(p => a.analisis!.area.periodos[p].valor != null)
    const conRespuestas = lleva('respuestas') && a.respuestas.length > 0
    if (conAnalisis) deArea.push(seccion(num(), `${a.nombre} · frente al grupo`, analisisDeArea(d, a)))
    if (conRespuestas) deArea.push(seccion(num(), `${a.nombre} · lo que dicen sus respuestas`, respuestasDeArea(d, a)))
  }

  const resto: string[] = []
  if (lleva('tutorias')) {
    resto.push(seccion(num(), 'Tutorías y acuerdos', datos.tutorias.length
      ? `<div data-expediente-doc="tutorias">${datos.tutorias.map(t => `<p style="font-size:9.5pt;margin-top:2mm"><b>${esc(t.fecha)}</b> · ${esc(t.tipo)}</p>${
          t.acuerdos.length ? `<ul style="margin:0 0 0 5mm;font-size:9pt;line-height:1.5">${t.acuerdos.map(ac => `<li>${esc(ac.texto)} <span style="${mono}">(${esc(ac.estado)})</span></li>`).join('')}</ul>` : ''}`).join('')}</div>`
      : '<p class="vacio">No hay tutorías registradas.</p>'))
  }
  if (lleva('medidas')) {
    const con = datos.areas.filter(a => a.medidas.length)
    resto.push(seccion(num(), 'Medidas de atención a la diversidad', con.length
      ? `<ul data-expediente-doc="medidas" style="margin:0 0 0 5mm;font-size:9.5pt;line-height:1.6">${con.map(a => `<li><b>${esc(a.nombre)}</b>: ${esc(a.medidas.join(' · '))}</li>`).join('')}</ul>`
      : '<p class="vacio">No tiene ninguna medida.</p>'))
  }
  if (lleva('salud')) {
    resto.push(seccion(num(), 'Salud: alergias y pautas de actuación', datos.salud?.trim()
      ? `<p data-expediente-doc="salud" style="font-size:9.5pt;white-space:pre-wrap">${esc(datos.salud.trim())}</p>`
      : '<p class="vacio">No hay nada anotado.</p>'))
  }
  if (lleva('datos')) {
    const filas = [['Fecha de nacimiento', datos.nacimiento], ['Contacto de la familia', datos.contacto], ['Observaciones', datos.observaciones]]
      .filter(([, v]) => v?.trim())
    resto.push(seccion(num(), 'Datos y observaciones del docente', filas.length
      ? `<div data-expediente-doc="datos">${filas.map(([k, v]) => `<p style="font-size:9.5pt;white-space:pre-wrap;margin-top:1.5mm"><b>${esc(k)}:</b> ${esc(v!.trim())}</p>`).join('')}</div>`
      : '<p class="vacio">Ninguno.</p>'))
  }

  const contenido = `<div data-expediente-para="${d}">
    ${cabecera(PARA[d])}
    <p class="kicker">Expediente del alumno</p>
    <h1 class="display">${esc(datos.alumno)}</h1>
    <div class="subtitulo">${esc(datos.clase)}${datos.cursoEscolar ? ` · Curso ${esc(datos.cursoEscolar)}` : ''}</div>
    ${[...general, ...deArea, ...resto].join('\n') || '<p class="vacio">No se ha pedido ninguna sección.</p>'}
    ${pie(PIE[d])}
  </div>`
  return documento(`Expediente · ${datos.alumno}`, [hoja(contenido)])
}
