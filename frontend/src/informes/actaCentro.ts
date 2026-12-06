/**
 * Acta de una tutoría con la maqueta de un centro: cabecera con sus logos,
 * título, tabla de campos, una caja por apartado, los acuerdos y los
 * firmantes que diga el modelo. Es la alternativa a la Lámina de
 * `actaTutoria.ts` para la tutoría que nació de un modelo de centro
 * (`Tutoria.formato`, ver `db/modeloCentro.ts`).
 *
 * Puro: recibe la tutoría, los nombres ya resueltos y la identidad del
 * centro (que vive en el modelo, no en la tutoría) y devuelve HTML. Todo
 * texto se escapa; formato e identidad se vuelven a normalizar aquí, porque
 * el color acaba en el CSS y los logos en un `src`. Una caja sin texto se
 * deja con hueco: el acta en blanco se puede imprimir y rellenar a mano.
 */
import { esc } from './lamina'
import { fechaLegible, type Tutoria, type AcuerdoPendiente } from '../db/tutorias'
import {
  normalizarFormato, normalizarIdentidad, rotulo, valoresDeCabecera, cursoEscolarDe, TIPOGRAFIAS_ACTA, ayudaDe, fechaLarga,
  type IdentidadCentro, type CampoActa, type FormatoActa,
} from '../db/modeloCentro'

export type ContextoActaCentro = {
  grupo: string
  cursoEscolar?: string
  /** Curso de la clase («6.º»), para el campo «Nivel». */
  nivel?: string
  nombresAlumnos: Map<number, string>
  revisados?: AcuerdoPendiente[]
  identidad?: IdentidadCentro | null
}

/** El color del modelo aclarado hacia el blanco, para el fondo de los rótulos. */
function aclarar(hex: string, cuanto: number): string {
  const n = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  return '#' + n.map(c => Math.round(c + (255 - c) * cuanto).toString(16).padStart(2, '0')).join('')
}

/**
 * La tipografía del acta: la que pida el modelo o, sin ella, Outfit. Las
 * rutas son las que `incrustarFuentes` sabe sustituir por la fuente entera
 * al guardar el .html; el crédito de Xunta Sans viaja con ella (CC BY-ND).
 */
function fuentes(tipografia: FormatoActa['tipografia']): { caras: string; familia: string } {
  if (tipografia === 'xunta-sans') {
    const cara = (fichero: string, peso: number, estilo: string) => `@font-face {
  font-family: 'Xunta Sans'; font-style: ${estilo}; font-weight: ${peso};
  font-display: swap; src: url('/fonts/XuntaSans-${fichero}.woff2') format('woff2');
}`
    return {
      caras: `/* ${TIPOGRAFIAS_ACTA['xunta-sans'].credito} Licenza CC BY-ND 4.0. */\n`
        + [cara('Regular', 400, 'normal'), cara('Italic', 400, 'italic'), cara('Bold', 700, 'normal'), cara('BoldItalic', 700, 'italic')].join('\n'),
      familia: `'Xunta Sans', system-ui, sans-serif`,
    }
  }
  return {
    caras: `@font-face {
  font-family: 'Outfit'; font-style: normal; font-weight: 100 900;
  font-display: swap; src: url('/fonts/Outfit-Variable.woff2') format('woff2');
}`,
    familia: `'Outfit', system-ui, sans-serif`,
  }
}

const css = (color: string, tipografia: FormatoActa['tipografia']) => `
${fuentes(tipografia).caras}
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: ${fuentes(tipografia).familia}; font-size: 10pt; line-height: 1.45; color: #1a1a1a; background: #fff; }
.hoja { width: 210mm; margin: 0 auto; padding: 14mm 16mm; background: #fff; }
table.marco { width: 100%; border-collapse: collapse; }
table.marco > thead > tr > td { padding-bottom: 8mm; }
table.marco > tfoot > tr > td { padding-top: 6mm; }
.centro { display: flex; align-items: center; gap: 5mm; }
.centro img { max-height: 16mm; max-width: 60mm; display: block; }
img.banner { display: block; width: 100%; height: auto; }
.centro .nombre { flex: 1; font-size: 8.5pt; line-height: 1.25; text-transform: uppercase; letter-spacing: .04em; color: ${color}; }
.centro .nombre.con-logo { border-left: .4mm solid ${color}; padding-left: 4mm; }
h1 { font-size: 15pt; font-weight: 700; color: ${color}; text-align: center; text-transform: uppercase;
     padding-bottom: 2mm; border-bottom: .5mm solid ${color}; margin-bottom: 6mm; }
table.campos { width: 100%; border-collapse: collapse; margin-bottom: 6mm; }
table.campos td { border: .25mm solid ${aclarar(color, 0.65)}; padding: 2mm 3mm; vertical-align: top; }
table.campos td.rot { width: 46mm; font-weight: 700; background: ${aclarar(color, 0.9)}; }
.valor { white-space: pre-line; }
.linea { display: flex; flex-wrap: wrap; gap: 1mm 8mm; align-items: baseline; }
.ops { display: inline-flex; gap: 6mm; white-space: nowrap; }
.linea .sub { color: #555; margin-right: 2mm; }
.cas { display: inline-block; width: 3.2mm; height: 3.2mm; border: .3mm solid #1a1a1a; margin-left: 1.5mm; vertical-align: -0.4mm; }
.cas.si { background: #1a1a1a; }
.apartado { break-inside: avoid; margin-bottom: 6mm; }
.apartado h2 { font-size: 11.5pt; font-weight: 700; color: ${color}; margin-bottom: 1.5mm; }
.caja { border: .25mm solid ${aclarar(color, 0.65)}; padding: 3mm; min-height: 14mm; }
.caja.vacia { min-height: 45mm; }
.caja p { margin-bottom: 2mm; white-space: pre-line; }
.caja ol { margin-left: 5mm; }
.caja li { margin-bottom: 1.5mm; }
.menor { font-size: 8.5pt; color: #555; }
.ayuda { font-size: 8.5pt; color: #555; margin: -0.5mm 0 1.5mm; }
table.valoraciones { width: 100%; border-collapse: collapse; margin-bottom: 6mm; }
table.valoraciones th { text-align: left; font-size: 8.5pt; font-weight: 700; padding: 1.5mm 3mm; background: ${aclarar(color, 0.9)}; border: .25mm solid ${aclarar(color, 0.65)}; }
table.valoraciones td { border: .25mm solid ${aclarar(color, 0.65)}; padding: 2mm 3mm; vertical-align: top; font-size: 9pt; white-space: pre-line; }
table.valoraciones td.quien { width: 46mm; font-weight: 700; white-space: normal; }
table.valoraciones tr { break-inside: avoid; }
table.valoraciones td.hueco { height: 14mm; }
.fecha-firma { text-align: right; margin: 4mm 0 3mm; break-after: avoid; }
table.firmas { width: 100%; border-collapse: collapse; break-inside: avoid; table-layout: fixed; }
table.firmas td { border: .25mm solid ${aclarar(color, 0.65)}; height: 24mm; vertical-align: top; text-align: center; padding: 2mm; font-weight: 700; font-size: 9.5pt; }
.pie { font-size: 8pt; color: ${color}; border-top: .4mm solid ${color}; padding-top: 1.5mm; display: flex; justify-content: space-between; gap: 6mm; }
@page { size: A4; margin: 12mm 0; }
@media print { .hoja { padding-top: 0; padding-bottom: 0; } }
@media screen { body { background: #e9e9e6; padding: 12px; } }
`

function parrafos(texto: string): string {
  return texto.trim().split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join('')
}

function caja(titulo: string, contenido: string, ayuda = ''): string {
  return `<div class="apartado"><h2>${esc(titulo)}</h2>${ayuda ? `<p class="ayuda">${esc(ayuda)}</p>` : ''}<div class="caja${contenido ? '' : ' vacia'}">${contenido}</div></div>`
}

/** Un campo dentro de su celda: casillas, o su valor tal cual. */
function valorDeCampo(campo: CampoActa, valor: string): string {
  if (campo.tipo === 'opciones') {
    return `<span class="ops">${(campo.opciones ?? []).map(o =>
      `<span>${esc(o)}<span class="cas${o === valor ? ' si' : ''}"></span></span>`).join('')}</span>`
  }
  return `<span class="valor">${esc(valor)}</span>`
}

export function nombreFicheroActaCentro(t: Tutoria): string {
  return `acta-titoria-${t.fecha.slice(0, 10)}`
}

export function documentoActaCentro(t: Tutoria, ctx: ContextoActaCentro): string {
  const formato = normalizarFormato(t.formato)
  if (!formato) throw new Error('Esta tutoría no tiene maqueta de centro')
  const identidad = normalizarIdentidad(ctx.identidad).identidad
  const color = formato.color ?? '#1a1a1a'
  const r = (clave: string) => rotulo(formato, clave)
  const curso = ctx.cursoEscolar || cursoEscolarDe(t.fecha)
  const alumnos = (t.alumnos ?? []).map(id => ctx.nombresAlumnos.get(id) ?? `Alumno ${id}`)

  // Cabecera del centro: logo · nombre y código · logo
  const centro = identidad?.cabecera ? `<img class="banner" src="${esc(identidad.cabecera)}" alt="${esc(identidad.nombre)}">`
    : identidad ? `<div class="centro">
    ${identidad.logo_izquierda ? `<img src="${esc(identidad.logo_izquierda)}" alt="">` : ''}
    <div class="nombre${identidad.logo_izquierda ? ' con-logo' : ''}">${esc(identidad.nombre)}${
      identidad.codigo ? `<br>${esc(identidad.codigo)}` : ''}</div>
    ${identidad.logo_derecha ? `<img src="${esc(identidad.logo_derecha)}" alt="">` : ''}
  </div>` : ''

  // Tabla de campos: los marcados como `junto` comparten fila con el anterior
  const filas: { campo: CampoActa; valor: string }[][] = []
  for (const cv of valoresDeCabecera(t, formato, { alumnos, grupo: ctx.grupo, cursoEscolar: curso, nivel: ctx.nivel })) {
    if (cv.campo.junto && filas.length) filas[filas.length - 1].push(cv)
    else filas.push([cv])
  }
  const campos = filas.length ? `<table class="campos">${filas.map(fila => {
    const [primero, ...resto] = fila
    const celda = resto.length
      ? `<span class="linea"><span>${valorDeCampo(primero.campo, primero.valor)}</span>${resto.map(x =>
          `<span>${x.campo.tipo === 'opciones' ? '' : `<span class="sub">${esc(x.campo.rotulo)}</span>`}${valorDeCampo(x.campo, x.valor)}</span>`).join('')}</span>`
      : valorDeCampo(primero.campo, primero.valor)
    return `<tr><td class="rot">${esc(primero.campo.rotulo)}</td><td>${celda}</td></tr>`
  }).join('')}</table>` : ''

  const partes: string[] = []

  // Sin campo de asistentes en la cabecera, van como apartado: no se pierden
  // (en una sesión de evaluación la caja sale siempre: el profesorado asistente es parte del acta)
  const esSesion = t.tipo === 'evaluacion'
  if (!formato.campos.some(c => c.origen === 'asistentes') && ((t.asistentes ?? []).length || esSesion)) {
    partes.push(caja(r('asistentes'), (t.asistentes ?? []).length ? `<ol>${t.asistentes.map(a =>
      `<li>${esc(a.nombre || '—')}${a.rol ? ` <span class="menor">(${esc(a.rol)})</span>` : ''}</li>`).join('')}</ol>` : '', ayudaDe(formato, 'asistentes')))
  }
  if ((t.orden_dia ?? []).length) {
    partes.push(caja(r('orden_dia'), `<ol>${t.orden_dia.map(p =>
      `<li>${esc(p.texto)}${p.tratado ? '' : ` <span class="menor">(${esc(r('no_tratado'))})</span>`}</li>`).join('')}</ol>`))
  }
  for (const a of t.apartados ?? []) partes.push(caja(a.titulo, (a.texto ?? '').trim() ? parrafos(a.texto) : ''))

  // Sesión de evaluación: una fila por alumno de la clase, con su valoración
  // o con hueco para escribirla a mano.
  if (esSesion) {
    const textos = new Map((t.valoraciones ?? []).map(v => [v.alumno_id, v.texto]))
    const clase = [...ctx.nombresAlumnos.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
    const ayuda = ayudaDe(formato, 'valoraciones')
    partes.push(`<div class="apartado" style="break-inside:auto"><h2>${esc(r('valoraciones'))}</h2>${ayuda ? `<p class="ayuda">${esc(ayuda)}</p>` : ''}
      <table class="valoraciones" data-acta-valoraciones><thead><tr><th>${esc(r('alumno'))}</th><th>${esc(r('valoracion'))}</th></tr></thead><tbody>${
        clase.map(([id, nombre]) => {
          const texto = (textos.get(id) ?? '').trim()
          return `<tr><td class="quien">${esc(nombre)}</td><td${texto ? '' : ' class="hueco"'}>${esc(texto)}</td></tr>`
        }).join('')}</tbody></table></div>`)
  }

  if (ctx.revisados?.length) {
    partes.push(caja(r('seguimiento'), `<ol>${ctx.revisados.map(x =>
      `<li>${esc(x.acuerdo.texto)} <span class="menor">(${esc(fechaLegible(x.fecha_tutoria.slice(0, 10)))} · ${esc(r(x.acuerdo.estado))})</span></li>`).join('')}</ol>`))
  }

  const acuerdos = t.acuerdos ?? []
  const detalle = (a: Tutoria['acuerdos'][number]) => [
    a.responsable ? `${r('responsable')}: ${a.responsable}` : '',
    a.fecha_prevista ? `${r('antes_del')} ${fechaLegible(a.fecha_prevista)}` : '',
  ].filter(Boolean).join(' · ')
  const cita = t.proxima_cita || t.proxima_cita_nota
    ? `<p style="margin-top:3mm"><b>${esc(r('proxima_cita'))}:</b> ${esc(fechaLegible(t.proxima_cita) || '')}${
        t.proxima_cita_nota ? ` ${esc(t.proxima_cita_nota)}` : ''}</p>` : ''
  partes.push(caja(r('acuerdos'), acuerdos.length || cita
    ? `${acuerdos.length ? `<ol>${acuerdos.map(a =>
        `<li>${esc(a.texto)}${detalle(a) ? ` <span class="menor">(${esc(detalle(a))})</span>` : ''}</li>`).join('')}</ol>` : ''}${cita}`
    : '', ayudaDe(formato, 'acuerdos')))

  const firmantes = formato.firmantes.length ? formato.firmantes : [r('tutor')]
  const fechaFirma = formato.localidad
    ? `<p class="fecha-firma">${esc(formato.localidad)}, ${esc(fechaLarga(t.fecha, formato.idioma))}</p>` : ''
  const firmas = `${fechaFirma}<table class="firmas"><tr>${firmantes.map(f => `<td>${esc(f)}</td>`).join('')}</tr></table>`

  const titulo = formato.titulo.replace(/\{curso\}/g, curso)
  const pie = `<div class="pie"><span>${esc(formato.pie ?? titulo)}</span><span>${esc(fechaLegible(t.fecha.slice(0, 10)))}</span></div>`

  return `<!doctype html>
<html lang="${formato.idioma}">
<head>
<meta charset="utf-8">
<title>${esc(titulo)} · ${esc(fechaLegible(t.fecha))}</title>
<style>${css(color, formato.tipografia)}</style>
</head>
<body>
<div class="hoja" data-acta-centro>
<table class="marco">
<thead><tr><td>${centro}</td></tr></thead>
<tfoot><tr><td>${pie}</td></tr></tfoot>
<tbody><tr><td>
<h1>${esc(titulo)}</h1>
${campos}
${partes.join('\n')}
${firmas}
</td></tr></tbody>
</table>
</div>
</body>
</html>`
}
