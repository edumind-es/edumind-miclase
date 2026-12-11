/**
 * Fusión a tres bandas de la sincronización.
 * Es la pieza que decide qué se conserva cuando dos dispositivos han tocado
 * el mismo registro, así que conviene tenerla clavada.
 */
import { fusionarTresBandas, esEcoDeLoFundido } from '../frontend/src/db/sync'

let fallos = 0
const ok = (c: boolean, m: string, extra = '') => {
  console.log(`${c ? '  ✓' : '  ✗ FALLO'} ${m}${extra ? ' — ' + extra : ''}`)
  if (!c) fallos++
}

const T = (n: number) => `2026-08-19T10:0${n}:00.000Z`

console.log('\n1. Cambios en campos distintos: se conservan los dos')
{
  const base   = { id: 1, nombre: 'Lucía', apellidos: 'Castro', neae: 0, updated_at: T(0) }
  const local  = { id: 1, nombre: 'Lucía', apellidos: 'Castro Ríos', neae: 0, updated_at: T(1) }
  const remoto = { id: 1, nombre: 'Lucía', apellidos: 'Castro', neae: 1, updated_at: T(2) }
  const { registro, huboFusion } = fusionarTresBandas(base, local, remoto)
  ok(registro.apellidos === 'Castro Ríos', 'se conserva el apellido corregido en el portátil', registro.apellidos)
  ok(registro.neae === 1, 'y también el NEAE marcado en la tablet', String(registro.neae))
  ok(huboFusion, 'se marca como fusión, para devolver el resultado al servidor')
}

console.log('\n2. Mismo campo tocado por los dos: gana el más reciente')
{
  const base   = { id: 1, nombre: '3ºA', updated_at: T(0) }
  const local  = { id: 1, nombre: '3ºA portátil', updated_at: T(1) }
  const remoto = { id: 1, nombre: '3ºA tablet', updated_at: T(2) }
  const { registro } = fusionarTresBandas(base, local, remoto)
  ok(registro.nombre === '3ºA tablet', 'gana el cambio posterior', registro.nombre)
}

console.log('\n3. Mismo campo, pero el local es el más reciente')
{
  const base   = { id: 1, nombre: '3ºA', updated_at: T(0) }
  const local  = { id: 1, nombre: '3ºA portátil', updated_at: T(3) }
  const remoto = { id: 1, nombre: '3ºA tablet', updated_at: T(2) }
  const { registro, huboFusion } = fusionarTresBandas(base, local, remoto)
  ok(registro.nombre === '3ºA portátil', 'se conserva el cambio local', registro.nombre)
  ok(huboFusion, 'y hay que devolvérselo al servidor, que está desactualizado')
}

console.log('\n4. Solo cambió el remoto: se acepta sin más')
{
  const base   = { id: 1, valor: 7, observacion: null, updated_at: T(0) }
  const local  = { id: 1, valor: 7, observacion: null, updated_at: T(0) }
  const remoto = { id: 1, valor: 9, observacion: null, updated_at: T(2) }
  const { registro, huboFusion } = fusionarTresBandas(base, local, remoto)
  ok(registro.valor === 9, 'se coge la nota del otro dispositivo', String(registro.valor))
  ok(!huboFusion, 'no hace falta devolver nada: coincide con el servidor')
  ok(registro.updated_at === T(2), 'y conserva el sello del remoto', registro.updated_at)
}

console.log('\n5. Solo cambió el local: no se pisa')
{
  const base   = { id: 1, valor: 7, updated_at: T(0) }
  const local  = { id: 1, valor: 10, updated_at: T(3) }
  const remoto = { id: 1, valor: 7, updated_at: T(1) }
  const { registro, huboFusion } = fusionarTresBandas(base, local, remoto)
  ok(registro.valor === 10, 'la nota puesta aquí sobrevive', String(registro.valor))
  ok(huboFusion, 'y se reenvía al servidor')
}

console.log('\n6. Un borrado en un lado y una edición en el otro')
{
  const base   = { id: 1, nombre: 'SA 3', deleted_at: null, updated_at: T(0) }
  const local  = { id: 1, nombre: 'SA 3 revisada', deleted_at: null, updated_at: T(1) }
  const remoto = { id: 1, nombre: 'SA 3', deleted_at: T(2), updated_at: T(2) }
  const { registro } = fusionarTresBandas(base, local, remoto)
  ok(registro.deleted_at === T(2), 'el borrado se propaga (solo lo cambió un lado)', String(registro.deleted_at))
  ok(registro.nombre === 'SA 3 revisada', 'y el nombre editado no se pierde por el camino', registro.nombre)
}

console.log('\n7. Campos JSON: se comparan por contenido, no por referencia')
{
  const base   = { id: 1, trimestres: '[1,2,3]', etiquetas: '[]', updated_at: T(0) }
  const local  = { id: 1, trimestres: '[1,2,3]', etiquetas: '["refuerzo"]', updated_at: T(1) }
  const remoto = { id: 1, trimestres: '[1,2]',   etiquetas: '[]', updated_at: T(2) }
  const { registro } = fusionarTresBandas(base, local, remoto)
  ok(registro.trimestres === '[1,2]', 'se coge el cambio de trimestres del remoto', registro.trimestres)
  ok(registro.etiquetas === '["refuerzo"]', 'y se conserva la etiqueta puesta aquí', registro.etiquetas)
}

console.log('\n8. Sin cambios por ninguna parte')
{
  const base   = { id: 1, nombre: 'igual', updated_at: T(0) }
  const local  = { id: 1, nombre: 'igual', updated_at: T(0) }
  const remoto = { id: 1, nombre: 'igual', updated_at: T(1) }
  const { registro, huboFusion } = fusionarTresBandas(base, local, remoto)
  ok(!huboFusion, 'no se inventa una fusión donde no la hay')
  ok(registro.nombre === 'igual', 'y el registro queda como estaba')
}

console.log('\n9. El blob de una evidencia llega solo si aquí no lo teníamos')
{
  const falso = { size: 10 } as any
  const base   = { id: 1, descripcion: 'a', updated_at: T(0) }
  const local  = { id: 1, descripcion: 'a', updated_at: T(0) }
  const remoto = { id: 1, descripcion: 'a', blob: falso, updated_at: T(1) }
  const { registro } = fusionarTresBandas(base, local, remoto)
  ok(registro.blob === falso, 'se adopta el blob del remoto cuando falta el local')

  const local2 = { id: 1, descripcion: 'a', blob: { size: 99 } as any, updated_at: T(0) }
  const r2 = fusionarTresBandas(base, local2, remoto)
  ok(r2.registro.blob.size === 99, 'pero no se pisa el blob que ya está aquí')
}

console.log('\n10. Lo anterior a la última versión común no pisa nada')
{
  const nueva = { id: 1, valor: 9, deleted_at: null, updated_at: T(4) }
  const vieja = { id: 1, valor: 5, deleted_at: null, updated_at: T(1) }
  const r = fusionarTresBandas(nueva, nueva, vieja)
  ok(r.obsoleto === true, 'se reconoce como obsoleto')
  ok(r.registro.valor === 9, 'la nota nueva se queda', String(r.registro.valor))
  const c = fusionarTresBandas(vieja, nueva, vieja)
  ok(c.registro.valor === 9 && !c.obsoleto, 'y si esa versión ES la común, tampoco cambia nada', String(c.registro.valor))
}

console.log('\n11. En una casilla, una nota editada gana al borrado')
{
  const conNota = { notaGanaAlBorrado: true }
  const base    = { id: 1, valor: 5, deleted_at: null, updated_at: T(1) }
  const retirada = { ...base, deleted_at: T(3), updated_at: T(3) }
  const editada  = { ...base, valor: 9, updated_at: T(2) }

  const aqui = fusionarTresBandas(base, retirada, editada, conNota)
  ok(aqui.registro.deleted_at === null && aqui.registro.valor === 9, 'llega la nota sobre una fila retirada: vuelve', `${aqui.registro.valor}`)
  ok(aqui.registro.updated_at === T(2), 'con su fecha, no con la del borrado', aqui.registro.updated_at)

  const alli = fusionarTresBandas(base, editada, retirada, conNota)
  ok(alli.registro.deleted_at === null && alli.registro.valor === 9, 'llega el borrado sobre una nota editada: la nota se queda')

  const sinEditar = fusionarTresBandas(base, base, retirada, conNota)
  ok(!!sinEditar.registro.deleted_at, 'sin nota editada, el borrado se aplica')

  const otraTabla = fusionarTresBandas(base, retirada, editada)
  ok(!!otraTabla.registro.deleted_at, 'y fuera de las notas el borrado sigue mandando')
}

console.log('\n12. Lo local era más reciente y aun así cambia: sello nuevo')
{
  // El iPad pone un 3; el Mac, después, vuelve a guardar el 7 que ya tenía.
  // El resultado toma el 3 (es lo único que cambió) y no puede quedarse con la
  // fecha del 7 del Mac: el iPad ya tiene ese 7 con esa fecha y no lo soltaría.
  const base   = { id: 1, valor: 7, updated_at: T(0) }
  const local  = { id: 1, valor: 7, updated_at: T(2) }
  const remoto = { id: 1, valor: 3, updated_at: T(1) }
  const { registro } = fusionarTresBandas(base, local, remoto)
  ok(registro.valor === 3, 'se toma el único cambio de verdad', String(registro.valor))
  ok(registro.updated_at > T(2), 'con un sello posterior al local', registro.updated_at)
}

console.log('\n13. La versión que una fusión ya superó, devuelta por el otro aparato')
{
  const superada = { id: 1, valor: 7, fecha: 'x', updated_at: T(2) }
  ok(esEcoDeLoFundido(superada, { ...superada }), 'idéntica: es un eco y no se aplica')
  ok(!esEcoDeLoFundido(superada, { ...superada, observacion: 'vista', updated_at: T(4) }), 'editada después allí: es un cambio de verdad')
  ok(!esEcoDeLoFundido(null, superada), 'sin fusión anterior no hay eco')
}

console.log(`\n${fallos === 0 ? '✅ TODO CORRECTO' : `❌ ${fallos} FALLO(S)`}\n`)
process.exit(fallos === 0 ? 0 : 1)
