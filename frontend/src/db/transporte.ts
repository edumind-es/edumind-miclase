/**
 * Transporte de la sincronización.
 *
 * `sync.ts` sabe cifrar, fusionar a tres bandas y llevar los cursores, pero no
 * debe saber *dónde* viven los sobres. Todo eso pasa por esta interfaz, que es
 * el único punto de contacto con el exterior.
 *
 * Hay dos familias, y ninguna deja nada en un servidor: el enlace directo
 * entre dos aparatos (`transporteDirecto.ts`) y un fichero —paquete o copia en
 * carpeta— (`transporteFichero.ts`). El buzón de EDUmind, que fue la primera
 * implementación, se retiró el 12/12/2026.
 *
 * Contrato que cualquier transporte debe cumplir:
 *  - Los sobres son opacos: `iv` y `payload` van cifrados y no se tocan.
 *  - `traer()` es incremental y ordenado por `seq` creciente: un mismo `desde`
 *    devuelve siempre lo mismo, y `seq` solo crece.
 *  - `empujar()` dice qué ha aceptado y qué ha rechazado, registro a registro.
 *    Un contador a secas no vale: sin saber cuál falló, `sync.ts` no puede
 *    decidir si mover el cursor, y una evidencia se perdería en silencio.
 */

/** Sobre tal como sale de este dispositivo. */
export type SobreEnvio = {
  tabla: string
  registro_id: string
  updated_at: string
  iv: string
  payload: string
}

/** Sobre tal como llega de otro dispositivo. */
export type SobreRecibido = {
  tabla: string
  registro_id: string
  iv: string
  payload: string
}

export type Rechazo = { tabla: string; registro_id: string; motivo: string }

export type RespuestaPush = {
  escritos: number
  descartados: number
  /** Los que han quedado guardados. Solo con estos se sella la base de fusión. */
  aceptados: Array<{ tabla: string; registro_id: string }>
  rechazados: Rechazo[]
  cuota?: { registros: number; bytes: number; max_registros: number; max_bytes: number }
}

export type RespuestaPull = {
  registros: SobreRecibido[]
  seq: number
  hay_mas: boolean
}

/** Lo que hace falta saber antes de poder sincronizar. */
export type EstadoSync = {
  iniciado: boolean
  salt: string | null
  verificador: string | null
  seq: number
  registros: number
  actualizado: string | null
}

export interface Transporte {
  /** Identificador estable; se guarda en `meta` para recordar la elección. */
  readonly id: 'servidor' | 'carpeta' | 'directo' | 'copia'
  /** Cómo se le llama al docente en la pantalla de sincronización. */
  readonly nombre: string
  /** ¿Guarda los sobres fuera de este dispositivo de forma duradera? */
  readonly esBuzon: boolean

  estado(): Promise<EstadoSync>
  /** Publica sal y verificador. `reiniciar` descarta el buzón anterior. */
  configurar(salt: string, verificador: string, reiniciar: boolean): Promise<void>
  empujar(deviceId: string, registros: SobreEnvio[]): Promise<RespuestaPush>
  traer(desde: number, limite: number, excluirDevice: string): Promise<RespuestaPull>
  /** Vacía el buzón. No toca los datos locales. */
  vaciar(): Promise<void>
  /**
   * Cierre ordenado, para los transportes que hablan con alguien al otro lado.
   * El buzón no lo necesita —no hay nadie esperando— pero el enlace directo sí:
   * sin despedirse, el primero que termina corta el canal y deja al otro a
   * medias. Opcional a propósito: quien no tenga con quién despedirse, no lo
   * implementa.
   */
  despedirse?(): Promise<void>
  /**
   * La sal y el verificador que tiene el OTRO aparato, sin mezclar con los
   * propios. Solo el enlace directo tiene a quién preguntar. Hace falta para
   * saber si los dos dispositivos tienen la misma contraseña antes de
   * intercambiar nada: `estado()` los funde y no deja verlo.
   */
  configDelOtro?(): Promise<{ salt: string | null; verificador: string | null }>
  /** `[id, updated_at]` de las evidencias que ya tiene el OTRO aparato. */
  inventarioDelOtro?(): Promise<Array<[string, string]>>
}
