/**
 * Una copia de EDUmind Hilo inventada, con la forma de las de verdad
 * (`formato: 'edumind-hilo'`), para las pruebas del puente. Ocho alumnos en
 * «6ºA» y dos en otro grupo; una toma con elecciones y rechazos conocidos.
 */
export const NOMBRES = ['Uxía Ferreiro', 'Brais Outeiro', 'Antía Lois', 'Xoel Varela', 'Iria Castro', 'Martiño Rey', 'Noa Souto', 'Roi Pazos']

/** [de, a, situación, signo]: índices sobre NOMBRES. */
export const ELECCIONES = [
  [0, 1, 'equipo', 1], [1, 0, 'equipo', 1], [0, 1, 'recreo', 1],   // Uxía ↔ Brais
  [2, 3, 'equipo', 1], [3, 2, 'equipo', 1],                        // Antía ↔ Xoel
  [4, 5, 'equipo', 1], [5, 4, 'recreo', 1],                        // Iria ↔ Martiño
  [6, 0, 'equipo', 1],                                              // Noa → Uxía, sin vuelta
  [7, 2, 'equipo', 1],                                              // Roi → Antía, sin vuelta
  [0, 7, 'espejo', 1],                                              // percepción: no cuenta
  [1, 2, 'equipo', -1],                                             // Brais rechaza a Antía
  [3, 6, 'equipo', -1], [6, 3, 'equipo', -1],                      // Xoel ✕ Noa, mutuo
]

const sello = { created_at: '2026-11-20T10:00:00.000Z', updated_at: '2026-11-20T10:00:00.000Z', deleted_at: null }

/** `codigos[i]`, si se da, es el código de MiClase del alumno i. */
export function copiaHiloInventada(codigos = []) {
  const alumnos = NOMBRES.map((nombre, i) => ({ id: `al${i}`, grupo_id: 'g1', nombre, codigo: codigos[i] ?? `ZZZZ${i}`, neae: false, ...sello }))
  return {
    formato: 'edumind-hilo', version: 1, exportado: '2026-12-01T09:00:00.000Z',
    grupos: [
      { id: 'g1', nombre: '6ºA', etapa: 'secundaria', curso: '2026-2027', idioma: 'gl', ...sello },
      { id: 'g2', nombre: '5ºB', etapa: 'primaria', curso: '2026-2027', idioma: 'gl', ...sello },
    ],
    alumnos: [...alumnos,
      { id: 'ot0', grupo_id: 'g2', nombre: 'Sabela Otero', codigo: 'YYYY0', neae: false, ...sello },
      { id: 'ot1', grupo_id: 'g2', nombre: 'Anxo Mariño', codigo: 'YYYY1', neae: false, ...sello }],
    tomas: [
      { id: 't0', grupo_id: 'g1', titulo: 'Toma de octubre', etapa: 'secundaria', idioma: 'gl', situaciones: ['equipo'], preguntas: [], max_elecciones: 3, negativas: false, estado: 'cerrada', inicio: '2026-10-05T09:00:00.000Z', fin: null, ...sello },
      { id: 't1', grupo_id: 'g1', titulo: 'Toma de novembro', etapa: 'secundaria', idioma: 'gl', situaciones: ['equipo', 'recreo', 'espejo'], preguntas: [], max_elecciones: 3, negativas: true, estado: 'cerrada', inicio: '2026-11-20T09:00:00.000Z', fin: null, ...sello },
    ],
    respuestas: [
      ...ELECCIONES.map(([de, a, situacion, signo], i) => ({ id: `r${i}`, toma_id: 't1', situacion, de_alumno: `al${de}`, a_alumno: `al${a}`, signo, origen: 'dispositivo', ...sello })),
      // Una elección borrada en Hilo: no cuenta
      { id: 'rb', toma_id: 't1', situacion: 'equipo', de_alumno: 'al4', a_alumno: 'al7', signo: -1, origen: 'dispositivo', ...sello, deleted_at: '2026-11-21T10:00:00.000Z' },
    ],
    participaciones: [], eventos: [], notas: [],
  }
}

/** La misma copia cifrada como lo hace Hilo (PBKDF2 210.000 → AES-256-GCM). */
export async function cifrarComoHilo(copia, contrasena) {
  const b64 = b => Buffer.from(b).toString('base64')
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveKey'])
  const clave = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, new TextEncoder().encode(JSON.stringify(copia)))
  return { formato: 'edumind-hilo-cifrado', version: 1, salt: b64(salt), iv: b64(iv), datos: b64(new Uint8Array(datos)) }
}
