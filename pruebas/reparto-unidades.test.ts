/**
 * Cuánto cuenta cada actividad de un instrumento en cada unidad
 * (`repartoPorUnidad`). El caso es el de Luis: cuatro actividades al 25 %
 * en «Pesos del área», pero en cada unidad solo algunas.
 */
import { repartoPorUnidad, type ActividadParaReparto } from '../frontend/src/db/repartoUnidades'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const en = (unidad_id: number, criterios = 3, calificaciones = 0) => ({ unidad_id, nombre: `UD${unidad_id}`, criterios, calificaciones, diario: 0 })
const orden = [1, 2, 3, 4].map(n => ({ unidad_id: n, nombre: `UD${n}` }))

console.log('\n1. Cada unidad reparte entre las que tiene')
{
  const acts: ActividadParaReparto[] = [
    { id: 10, nombre: 'Examenes', peso: 25, unidades: [en(1), en(2), en(3), en(4)] },
    { id: 11, nombre: 'Problemas', peso: 25, unidades: [en(2)] },
    { id: 12, nombre: 'UD2 y 3', peso: 25, unidades: [en(2), en(3)] },
    { id: 13, nombre: 'Recuperación', peso: 25, recuperacion: true, unidades: [en(1), en(3)] },
    { id: 14, nombre: 'Examen 9/12', peso: 25, unidades: [] },
  ]
  const r = repartoPorUnidad(acts, orden)
  const fila = (id: number) => r.filas.find(f => f.id === id)!.casillas
  ok(r.unidades.map(u => u.unidad_id).join() === '1,2,3,4', 'las cuatro unidades, en su orden')
  ok(fila(10)[1] === 100, 'en la UD1 «Examenes» es lo único que reparte: 100 %', JSON.stringify(fila(10)))
  ok(fila(10)[2] === 34 && fila(11)[2] === 33 && fila(12)[2] === 33, 'en la UD2, tres a partes iguales (suman 100)')
  ok(fila(10)[3] === 50 && fila(12)[3] === 50, 'en la UD3, dos al 50 %')
  ok(fila(13)[1] === 'recupera' && fila(13)[3] === 'recupera' && fila(13)[2] === null, 'la recuperación no reparte: recupera, y solo donde está')
  ok(fila(11)[1] === null, 'donde no se usa, nada')
  ok(r.sinUnidad.join() === '14', 'la que no se usa en ninguna unidad se señala')
}

console.log('\n2. Pesos distintos y notas sin criterios')
{
  const acts: ActividadParaReparto[] = [
    { id: 1, nombre: 'A', peso: 60, unidades: [en(1)] },
    { id: 2, nombre: 'B', peso: 20, unidades: [en(1), en(2, 0, 4)] },
  ]
  const r = repartoPorUnidad(acts, orden.slice(0, 1))
  ok(r.filas[0].casillas[1] === 75 && r.filas[1].casillas[1] === 25, 'en la UD1, 60 y 20 son 75 y 25')
  ok(r.filas[1].casillas[2] === 100 && r.unidades.length === 2, 'notas sin criterio asignado también cuentan como uso, y la unidad se añade al final')
  ok(repartoPorUnidad([{ id: 3, nombre: 'C', peso: 1, unidades: [en(1, 0, 0)] }]).sinUnidad.join() === '3', 'una fila sin criterios ni notas no es uso')
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo correcto')
process.exit(fallos ? 1 : 0)
