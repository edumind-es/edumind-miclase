/**
 * El membrete del centro en los informes de Lámina: la cabecera del modelo
 * de centro (su imagen entera, o sus logos y su nombre) al principio de cada
 * hoja y, si el modelo la pide, su tipografía.
 *
 * Qué modelo presta su identidad lo elige el docente en Tutorías → «Modelos»
 * y es una preferencia del aparato (`miclase.membrete`, sin sincronizar):
 * los logos viven en el modelo, no se copian a ningún sitio. Sin elegir
 * ninguno, los informes salen como siempre.
 *
 * `conMembrete` es puro: recibe el documento ya compuesto y lo devuelve con
 * el membrete. Solo toca documentos de Lámina (los que llevan la franja de
 * los Cinco Mundos): el acta de centro ya trae su cabecera y las hojas de
 * respuestas no llevan nada que estorbe al escáner.
 */
import { normalizarIdentidad, TIPOGRAFIAS_ACTA, type IdentidadCentro, type FormatoActa } from '../db/modeloCentro'

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const K = 'miclase.membrete'
export const EVENTO_MEMBRETE = 'miclase:membrete'

/** El id del modelo de centro que presta su cabecera a los informes, o null. */
export function modeloDeMembrete(): number | null {
  try { return Number(localStorage.getItem(K)) || null } catch { return null }
}

export function fijarModeloDeMembrete(id: number | null): void {
  try { if (id) localStorage.setItem(K, String(id)); else localStorage.removeItem(K) } catch { /* sin almacenamiento, no se recuerda */ }
  try { window.dispatchEvent(new Event(EVENTO_MEMBRETE)) } catch { /* fuera del navegador */ }
}

const CSS = `
.membrete { margin: 0 0 5mm; padding-bottom: 3mm; border-bottom: .3mm solid var(--lm-ink, #1a1a1a); }
.membrete img.banner { display: block; width: 100%; height: auto; }
.membrete .centro { display: flex; align-items: center; gap: 5mm; }
.membrete .centro img { max-height: 14mm; max-width: 55mm; display: block; }
.membrete .centro .nombre { flex: 1; font-size: 8.5pt; line-height: 1.25; text-transform: uppercase; letter-spacing: .04em; }
`

function tipografia(t: FormatoActa['tipografia']): string {
  if (t !== 'xunta-sans') return ''
  const cara = (fichero: string, peso: number, estilo: string) =>
    `@font-face { font-family: 'Xunta Sans'; font-style: ${estilo}; font-weight: ${peso}; font-display: swap; src: url('/fonts/XuntaSans-${fichero}.woff2') format('woff2'); }`
  return `/* ${TIPOGRAFIAS_ACTA['xunta-sans'].credito} Licenza CC BY-ND 4.0. */
${[cara('Regular', 400, 'normal'), cara('Italic', 400, 'italic'), cara('Bold', 700, 'normal'), cara('BoldItalic', 700, 'italic')].join('\n')}
:root { --lm-display: 'Xunta Sans', 'Helvetica Neue', Arial, sans-serif; --lm-body: 'Xunta Sans', 'Helvetica Neue', Arial, sans-serif; }
`
}

/** El documento con el membrete del centro en cada hoja. Sin identidad, o si no es de Lámina, tal cual. */
export function conMembrete(html: string, identidadCruda: IdentidadCentro | null | undefined, tipo?: FormatoActa['tipografia']): string {
  const identidad = normalizarIdentidad(identidadCruda).identidad
  if (!identidad || !html.includes('class="lm-plate-top"') || html.includes('data-membrete')) return html
  const dentro = identidad.cabecera
    ? `<img class="banner" src="${esc(identidad.cabecera)}" alt="${esc(identidad.nombre)}">`
    : `<div class="centro">${identidad.logo_izquierda ? `<img src="${esc(identidad.logo_izquierda)}" alt="">` : ''}
        <div class="nombre">${esc(identidad.nombre)}${identidad.codigo ? `<br>${esc(identidad.codigo)}` : ''}</div>
        ${identidad.logo_derecha ? `<img src="${esc(identidad.logo_derecha)}" alt="">` : ''}</div>`
  const membrete = `<div class="membrete" data-membrete>${dentro}</div>`
  return html
    .replace('</style>', `${CSS}${tipografia(tipo)}</style>`)
    .split('<div class="wrap">').join(`<div class="wrap">${membrete}`)
}
