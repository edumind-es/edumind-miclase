import {
  calcularNotaArea, calificativo, nivelANota, notaDeRubrica, pesosAPartesIguales,
  parsearPesosTrimestres,
  parsearTrimestresInstrumento, aplicaEnTrimestre, trimestreDeFecha, trimestreDeMes,
  pesosVinculoDeUnidades, fundirHijosEnFamilias, fundirUnidades,
  porcentajesEnFamilia, pesosAlFijarPorcentaje,
  notaFinal, normalizarReglaFinal, REGLAS_FINAL,
  normalizarReglaArea, REGLAS_AREA,
  pesosDeUnidades, normalizarReglaUnidades, REGLAS_UNIDADES,
  notaDePruebaDe, notaParaInstrumento, paraLaNotaDelInstrumento,
} from '../frontend/src/db/calculo'

let fallos = 0
const ok = (cond: boolean, msg: string, extra = '') => {
  console.log(`${cond ? '  ✓' : '  ✗ FALLO'} ${msg}${extra ? ' — ' + extra : ''}`)
  if (!cond) fallos++
}

const instr = (id: number, nombre: string, peso: number) =>
  ({ id, asignatura_id: 1, nombre, tipo: 'prueba-escrita', peso, trimestres: '[1,2,3]', orden: 0 } as any)

const cal = (alumno: number, instrumento: number, criterio: string, trimestre: number, valor: number) =>
  ({ alumno_id: alumno, instrumento_id: instrumento, criterio_id: criterio, trimestre, valor,
     asignatura: 'x', curso: '3', etapa: 'primaria', comunidad: 'Galicia' } as any)

console.log('\n1. Ponderación por peso de instrumento')
{
  // Examen 70% con un 10, observación 30% con un 5 → 8.5, no 7.5 (que sería la media simple)
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.1', 1, 10), cal(1, 20, 'CE1.1', 1, 5)],
    [instr(10, 'Examen', 70), instr(20, 'Observación', 30)],
    '{"1":100,"2":0,"3":0}')
  ok(r.criterios[0].trimestres[1] === 8.5, 'pondera 70/30 correctamente', `da ${r.criterios[0].trimestres[1]} (media simple daría 7.5)`)
}

console.log('\n1b. Reparto propio del criterio, por encima del peso global')
{
  // El caso real que lo motiva: un criterio de investigación evaluado con
  // prueba escrita, cuaderno y lista de control. Con los pesos globales del
  // área (50/30/20) la prueba arrastraría la nota. El docente quiere que las
  // tres cuenten por igual EN ESTE criterio, sin tocar el resto del área.
  const instrs = [instr(10, 'Prueba escrita', 50), instr(20, 'Cuaderno', 30), instr(30, 'Lista de control', 20)]
  const cals = [
    cal(1, 10, 'CE1.2', 1, 10), cal(1, 20, 'CE1.2', 1, 7), cal(1, 30, 'CE1.2', 1, 4),
  ]

  const global = calcularNotaArea(1, cals, instrs, '{"1":100,"2":0,"3":0}')
  // (10·50 + 7·30 + 4·20) / 100 = 7.9
  ok(global.criterios[0].trimestres[1] === 7.9,
    'sin declarar nada, sigue mandando el peso global del instrumento', String(global.criterios[0].trimestres[1]))

  const aPartesIguales = pesosVinculoDeUnidades([{
    id: 5,
    criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: 33.4 },
      { instrumento_id: 20, peso_criterio: 33.3 },
      { instrumento_id: 30, peso_criterio: 33.3 },
    ] }],
  }])
  const medio = calcularNotaArea(1, cals, instrs, '{"1":100,"2":0,"3":0}', new Map(), aPartesIguales)
  // Media aritmética de 10, 7 y 4 = 7
  ok(medio.criterios[0].trimestres[1] === 7,
    'declarado a partes iguales, sale la media aritmética', String(medio.criterios[0].trimestres[1]))

  // Y el peso global de esos mismos instrumentos sigue mandando en OTRO criterio
  const otro = calcularNotaArea(1,
    [...cals, cal(1, 10, 'CE1.5', 1, 10), cal(1, 20, 'CE1.5', 1, 5)],
    instrs, '{"1":100,"2":0,"3":0}', new Map(), aPartesIguales)
  const ce15 = otro.criterios.find(c => c.criterio_id === 'CE1.5')
  // (10·50 + 5·30) / 80 = 8.125 → 8.13
  ok(ce15?.trimestres[1] === 8.13,
    'y el criterio de al lado conserva el reparto global', String(ce15?.trimestres[1]))
}

console.log('\n1c. El reparto se busca en la unidad donde se puso la nota')
{
  const instrs = [instr(10, 'Prueba escrita', 50), instr(20, 'Cuaderno', 50)]
  // El mismo criterio en dos unidades del mismo trimestre, con repartos distintos
  const pesos = pesosVinculoDeUnidades([
    { id: 7, criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: 90 }, { instrumento_id: 20, peso_criterio: 10 }] }] },
    { id: 8, criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: 10 }, { instrumento_id: 20, peso_criterio: 90 }] }] },
  ])

  const enSiete = [
    { ...cal(1, 10, 'CE1.2', 1, 10), unidad_id: 7 },
    { ...cal(1, 20, 'CE1.2', 1, 0), unidad_id: 7 },
  ] as any[]
  const r7 = calcularNotaArea(1, enSiete, instrs, '{"1":100,"2":0,"3":0}', new Map(), pesos)
  ok(r7.criterios[0].trimestres[1] === 9,
    'con la nota puesta en la unidad 7 manda el reparto 90/10', String(r7.criterios[0].trimestres[1]))

  const enOcho = [
    { ...cal(1, 10, 'CE1.2', 1, 10), unidad_id: 8 },
    { ...cal(1, 20, 'CE1.2', 1, 0), unidad_id: 8 },
  ] as any[]
  const r8 = calcularNotaArea(1, enOcho, instrs, '{"1":100,"2":0,"3":0}', new Map(), pesos)
  ok(r8.criterios[0].trimestres[1] === 1,
    'y en la unidad 8, el 10/90', String(r8.criterios[0].trimestres[1]))

  // Una unidad que NO declara reparto usa el peso global, no el de la vecina.
  // Heredarlo era peor que no tener ninguno: la nota cambiaba sin que nadie
  // hubiera tocado esa unidad.
  const pesosSoloEnSiete = pesosVinculoDeUnidades([
    { id: 7, criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: 90 }, { instrumento_id: 20, peso_criterio: 10 }] }] },
    { id: 9, criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: null }, { instrumento_id: 20, peso_criterio: null }] }] },
  ])
  const enNueve = [
    { ...cal(1, 10, 'CE1.2', 1, 10), unidad_id: 9 },
    { ...cal(1, 20, 'CE1.2', 1, 0), unidad_id: 9 },
  ] as any[]
  const r9 = calcularNotaArea(1, enNueve, instrs, '{"1":100,"2":0,"3":0}', new Map(), pesosSoloEnSiete)
  ok(r9.criterios[0].trimestres[1] === 5,
    'una unidad sin reparto propio usa el peso global, no hereda el de la vecina',
    `${r9.criterios[0].trimestres[1]} (heredarlo daría 9)`)

  // Una nota antigua, sin unidad anotada, cae en el primero declarado
  const sinUnidad = [cal(1, 10, 'CE1.2', 1, 10), cal(1, 20, 'CE1.2', 1, 0)]
  const rs = calcularNotaArea(1, sinUnidad, instrs, '{"1":100,"2":0,"3":0}', new Map(), pesos)
  ok(rs.criterios[0].trimestres[1] === 9,
    'y una nota sin unidad anotada no rompe: usa el primero declarado', String(rs.criterios[0].trimestres[1]))
}

console.log('\n1d. Un instrumento con peso declarado 0 no cuenta')
{
  const instrs = [instr(10, 'Prueba escrita', 50), instr(20, 'Cuaderno', 50)]
  const pesos = pesosVinculoDeUnidades([{
    id: 1,
    criterios: [{ criterio_id: 'CE1.2', instrumentos: [
      { instrumento_id: 10, peso_criterio: 100 }, { instrumento_id: 20, peso_criterio: 0 }] }],
  }])
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.2', 1, 10), cal(1, 20, 'CE1.2', 1, 0)],
    instrs, '{"1":100,"2":0,"3":0}', new Map(), pesos)
  ok(r.criterios[0].trimestres[1] === 10,
    'el que pesa 0 se queda fuera en vez de hundir la nota', String(r.criterios[0].trimestres[1]))
}

console.log('\n2. Ponderación por trimestre')
{
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.1', 1, 10), cal(1, 10, 'CE1.1', 2, 10), cal(1, 10, 'CE1.1', 3, 4)],
    [instr(10, 'Examen', 100)],
    '{"1":20,"2":20,"3":60}')
  // (10·20 + 10·20 + 4·60) / 100 = 6.4
  ok(r.final === 6.4, 'el 3er trimestre pesa el 60%', `da ${r.final}`)
}

console.log('\n3. Un trimestre sin datos no cuenta como cero')
{
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.1', 1, 8)],
    [instr(10, 'Examen', 100)],
    '{"1":33,"2":33,"3":34}')
  ok(r.final === 8, 'con solo el 1er trimestre la nota es 8, no 2.64', `da ${r.final}`)
  ok(r.trimestres[2] === null && r.trimestres[3] === null, 'los trimestres vacíos quedan a null')
}

console.log('\n4. Peso de criterio en la nota de área')
{
  const pesos = new Map([['CE1.1', 3], ['CE1.2', 1]])
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.1', 1, 10), cal(1, 10, 'CE1.2', 1, 2)],
    [instr(10, 'Examen', 100)],
    '{"1":100,"2":0,"3":0}', pesos)
  // (10·3 + 2·1) / 4 = 8
  ok(r.trimestres[1] === 8, 'un criterio con peso 3 arrastra la nota de área', `da ${r.trimestres[1]}`)
}

console.log('\n5. Instrumento con peso 0 no contamina')
{
  const r = calcularNotaArea(1,
    [cal(1, 10, 'CE1.1', 1, 10), cal(1, 20, 'CE1.1', 1, 0)],
    [instr(10, 'Examen', 100), instr(20, 'Sin peso', 0)],
    '{"1":100,"2":0,"3":0}')
  ok(r.trimestres[1] === 10, 'un instrumento con peso 0 se ignora', `da ${r.trimestres[1]}`)
}

console.log('\n6. Nota de un instrumento ya borrado')
{
  // La nota histórica sobrevive con peso 1 en vez de desaparecer
  const r = calcularNotaArea(1,
    [cal(1, 999, 'CE1.1', 1, 7)],
    [],
    '{"1":100,"2":0,"3":0}')
  ok(r.trimestres[1] === 7, 'la nota de un instrumento retirado se conserva', `da ${r.trimestres[1]}`)
  ok(r.criterios[0].aportaciones[0].nombre === '(instrumento retirado)', 'y se marca como retirado en el informe')
}

console.log('\n7. Sin datos')
{
  const r = calcularNotaArea(1, [], [instr(10, 'Examen', 100)], '{"1":33,"2":33,"3":34}')
  ok(r.final === null && r.criterios.length === 0, 'sin calificaciones la nota es null, no 0')
}

console.log('\n8. Escala cualitativa LOMLOE')
{
  ok(calificativo(9.5).sigla === 'SB', '9.5 → Sobresaliente')
  ok(calificativo(9).sigla   === 'SB', '9 → Sobresaliente')
  ok(calificativo(8.9).sigla === 'NT', '8.9 → Notable')
  ok(calificativo(7).sigla   === 'NT', '7 → Notable')
  ok(calificativo(6).sigla   === 'BI', '6 → Bien')
  ok(calificativo(5).sigla   === 'SU', '5 → Suficiente')
  ok(calificativo(4.9).sigla === 'IN', '4.9 → Insuficiente')
  ok(calificativo(null).sigla === '—', 'sin nota → guion')
}

console.log('\n9. Conversión de niveles de rúbrica a escala 0-10')
{
  // La escala se ancla en 0: un nivel vale su parte del máximo. Antes se
  // repartía de extremo a extremo, de modo que el nivel más bajo PRESENTE
  // valía 0 — se hizo así porque los niveles no se podían editar y no había
  // otra forma de llegar al cero. Ahora sí se pueden, y el 0 es un nivel que
  // el docente añade cuando quiere decir «no ejecuta».
  ok(nivelANota(4, 4) === 10,  'nivel 4 de 4 → 10')
  ok(nivelANota(3, 4) === 7.5, 'nivel 3 de 4 → 7.5')
  ok(nivelANota(2, 4) === 5,   'nivel 2 de 4 → 5')
  ok(nivelANota(1, 4) === 2.5, 'el nivel más bajo descrito conserva su parte, no cae a 0')
  ok(nivelANota(0, 4) === 0,   'el 0 sí da 0: es un nivel, no el escalón inferior')
  ok(nivelANota(3, 5) === 6,   'nivel 3 de 5 → 6')
  ok(nivelANota(2, 0) === 0,   'un máximo de 0 no divide por cero')
}

console.log('\n9b. Nota de una rúbrica calificada indicador a indicador')
{
  const NIVELES = [
    { nombre: 'Excelente', valor: 4 }, { nombre: 'Notable', valor: 3 },
    { nombre: 'Bien', valor: 2 }, { nombre: 'Insuficiente', valor: 1 },
  ]
  const tres = [{ nombre: 'A' }, { nombre: 'B' }, { nombre: 'C' }]

  // Sin pesos declarados se reparte a partes iguales
  ok(notaDeRubrica(tres, NIVELES, { A: 4, B: 4, C: 4 }).nota === 10, 'todo al máximo → 10')
  ok(notaDeRubrica(tres, NIVELES, { A: 1, B: 1, C: 1 }).nota === 2.5,
     'todo en el nivel más bajo descrito → 2.5, no 0')
  ok(notaDeRubrica(tres, NIVELES, { A: 4, B: 3, C: 2 }).nota === 7.5,
     'media de 4, 3 y 2 sobre 4 → 7.5', String(notaDeRubrica(tres, NIVELES, { A: 4, B: 3, C: 2 }).nota))

  // El peso manda: el mismo reparto de niveles da notas distintas
  const pesados = [{ nombre: 'A', peso: 80 }, { nombre: 'B', peso: 10 }, { nombre: 'C', peso: 10 }]
  const r = notaDeRubrica(pesados, NIVELES, { A: 4, B: 1, C: 1 })
  ok(r.nota === 8.5, 'el indicador que pesa 80% arrastra la nota', String(r.nota))
  const inverso = notaDeRubrica(pesados, NIVELES, { A: 1, B: 4, C: 4 })
  ok(inverso.nota === 4, 'y al revés la hunde, aunque los otros dos estén al máximo', String(inverso.nota))

  // Lo no marcado no cuenta como cero
  const parcial = notaDeRubrica(tres, NIVELES, { A: 4 })
  ok(parcial.nota === 10, 'un solo indicador marcado al máximo → 10, no 3.3')
  ok(parcial.evaluados === 1 && parcial.total === 3, 'y se dice que va 1 de 3')

  // Sin marcar nada no hay nota que poner
  ok(notaDeRubrica(tres, NIVELES, {}).nota === null, 'sin marcar nada la nota es null, no 0')

  // El nivel 0, que es de lo que se trata
  const CON_CERO = [...NIVELES, { nombre: 'No interviene', valor: 0 }]
  ok(notaDeRubrica(tres, CON_CERO, { A: 0, B: 0, C: 0 }).nota === 0,
     'todo en «No interviene» → 0')
  ok(notaDeRubrica(tres, CON_CERO, { A: 1, B: 1, C: 1 }).nota === 2.5,
     'y añadir el nivel 0 no cambia lo que vale el «Insuficiente»')

  // Casos límite
  ok(notaDeRubrica([], NIVELES, {}).nota === null, 'una rúbrica sin indicadores no da nota')
  ok(notaDeRubrica(tres, [], { A: 1 }).nota === null, 'una rúbrica sin niveles tampoco')
  ok(notaDeRubrica(tres, [{ nombre: 'Cero', valor: 0 }], { A: 0 }).nota === null,
     'si el máximo es 0 no hay escala que repartir')
}

console.log('\n9c. Reparto de pesos a partes iguales')
{
  ok(pesosAPartesIguales(4).every(p => p === 25), 'cuatro indicadores → 25 cada uno')
  const tres = pesosAPartesIguales(3)
  ok(Math.round(tres.reduce((a, b) => a + b, 0)) === 100,
     'con tres suma 100 exacto pese al decimal periódico', tres.join(' + '))
  ok(pesosAPartesIguales(0).length === 0, 'sin indicadores no hay nada que repartir')
}

console.log('\n10. Pesos de trimestre mal formados')
{
  ok(parsearPesosTrimestres(undefined)[1] === 33, 'sin JSON usa el reparto por defecto')
  ok(parsearPesosTrimestres('{{roto')[3] === 34, 'un JSON roto no rompe el cálculo')
}

console.log('\n11. Trimestres en los que se usa un instrumento')
{
  // Se configuraba en la pantalla de instrumentos y no lo leía nadie: un
  // examen marcado «solo 1er trimestre» seguía apareciendo en los tres.
  ok(aplicaEnTrimestre('[1]', 1) === true,  'un instrumento de 1er trimestre aplica en el 1º')
  ok(aplicaEnTrimestre('[1]', 2) === false, 'y no aplica en el 2º')
  ok(aplicaEnTrimestre('[2,3]', 3) === true, 'admite varios trimestres')

  ok(parsearTrimestresInstrumento(undefined).length === 3, 'sin dato se entiende que son los tres')
  ok(parsearTrimestresInstrumento('{{roto').length === 3, 'un JSON roto no hace desaparecer la columna')
  ok(parsearTrimestresInstrumento('[]').length === 3, 'una lista vacía tampoco')
  ok(parsearTrimestresInstrumento('[1,7,2]').join(',') === '1,2', 'los trimestres inventados se descartan')
}

console.log('\n12. Trimestre del curso escolar según la fecha')
{
  ok(trimestreDeMes(9) === 1 && trimestreDeMes(12) === 1, 'de septiembre a diciembre, 1º')
  ok(trimestreDeMes(1) === 2 && trimestreDeMes(3) === 2,  'de enero a marzo, 2º')
  ok(trimestreDeMes(4) === 3 && trimestreDeMes(6) === 3,  'de abril en adelante, 3º')
  ok(trimestreDeFecha('2026-11-04') === 1, 'una fecha de noviembre cae en el 1er trimestre')
  ok(trimestreDeFecha('2027-02-10T09:30:00.000Z') === 2, 'y una de febrero en el 2º')
}

console.log('\n14. Familias e hijos: lo que trae PROENS agrupa lo que hace el docente')
{
  const hijo = (id: number, familia: number, nombre: string, peso = 1) =>
    ({ ...instr(id, nombre, peso), tipo: 'oral', familia_id: familia } as any)
  // Proba escrita 80 % y Táboa de indicadores 20 %, como en la programación.
  // Dentro de la táboa, la docente hace speaking y listening.
  const instrs = [instr(1, 'Proba escrita', 80), instr(2, 'Táboa de indicadores', 20),
                  hijo(21, 2, 'Speaking'), hijo(22, 2, 'Listening')]
  const T1 = '{"1":100,"2":0,"3":0}'

  const r = calcularNotaArea(1,
    [cal(1, 1, 'CE1.1', 1, 5), cal(1, 21, 'CE1.1', 1, 10), cal(1, 22, 'CE1.1', 1, 6)],
    instrs, T1)
  // Táboa = media(10, 6) = 8 · criterio = (5·80 + 8·20) / 100 = 5.6
  ok(r.criterios[0].trimestres[1] === 5.6, 'los hijos se funden en su familia y la familia pesa lo suyo', String(r.criterios[0].trimestres[1]))
  ok(r.criterios[0].aportaciones.some(a => a.instrumento_id === 2 && a.valor === 8),
    'la aportación de la familia es la nota fundida')
  ok(!r.criterios[0].aportaciones.some(a => a.instrumento_id === 21),
    'y los hijos no aparecen como aportaciones sueltas')

  const soloHijos = calcularNotaArea(1, [cal(1, 21, 'CE1.1', 1, 10)], instrs, T1)
  ok(soloHijos.criterios[0].trimestres[1] === 10, 'un solo hijo con nota da la nota de la familia', String(soloHijos.criterios[0].trimestres[1]))

  const pesados = calcularNotaArea(1,
    [cal(1, 21, 'CE1.1', 1, 10), cal(1, 22, 'CE1.1', 1, 6)],
    [instr(2, 'Táboa', 100), hijo(21, 2, 'Examen final', 3), hijo(22, 2, 'Control', 1)], T1)
  // (10·3 + 6·1) / 4 = 9
  ok(pesados.criterios[0].trimestres[1] === 9, 'el peso de un hijo es relativo dentro de la familia', String(pesados.criterios[0].trimestres[1]))

  const conDirecta = calcularNotaArea(1,
    [cal(1, 2, 'CE1.1', 1, 4), cal(1, 21, 'CE1.1', 1, 10)],
    [instr(2, 'Táboa', 100), hijo(21, 2, 'Speaking', 3)], T1)
  // La nota directa de la familia (de antes de tener hijos) cuenta como un hijo más, con el peso
  // medio de los que hay: (4·3 + 10·3) / 6 = 7. Con un 1 fijo daba 8,5, y con los hijos en
  // porcentajes (50 · 50) la nota directa no contaba casi nada (dic 2026).
  ok(conDirecta.criterios[0].trimestres[1] === 7, 'una nota puesta en la familia antes de tener hijos cuenta como una actividad más', String(conDirecta.criterios[0].trimestres[1]))
  {
    const fam = (p: number) => [instr(2, 'Táboa', 100), hijo(21, 2, 'A', p), hijo(22, 2, 'B', p)]
    const tres = [cal(1, 2, 'CE1.1', 1, 2), cal(1, 21, 'CE1.1', 1, 8), cal(1, 22, 'CE1.1', 1, 8)]
    const unos = calcularNotaArea(1, tres, fam(1), T1).criterios[0].trimestres[1]
    const porcentajes = calcularNotaArea(1, tres, fam(50), T1).criterios[0].trimestres[1]
    ok(unos === 6 && porcentajes === 6, 'y da lo mismo con las actividades en 1 · 1 que en 50 · 50', `${unos} y ${porcentajes}`)
  }

  const huerfano = calcularNotaArea(1,
    [cal(1, 21, 'CE1.1', 1, 10), cal(1, 1, 'CE1.1', 1, 5)],
    [instr(1, 'Proba escrita', 80), hijo(21, 99, 'Speaking', 20)], T1)
  // Sin familia viva, el hijo cuenta como instrumento suelto con su peso: (5·80 + 10·20) / 100 = 6
  ok(huerfano.criterios[0].trimestres[1] === 6, 'un hijo sin familia no pierde su nota: cuenta como suelto', String(huerfano.criterios[0].trimestres[1]))

  const fundidas = fundirHijosEnFamilias(
    [cal(1, 21, 'CE1.1', 1, 10), cal(1, 22, 'CE1.1', 1, 6), cal(1, 1, 'CE1.1', 1, 5)], instrs)
  ok(fundidas.length === 2 && fundidas.some(c => c.virtual && c.instrumento_id === 2 && c.valor === 8),
    'la fusión devuelve una nota virtual por familia y deja las demás tal cual', JSON.stringify(fundidas.map(c => [c.instrumento_id, c.valor, !!c.virtual])))
  ok(fundidas.every(c => c.virtual ? c.id === undefined : true), 'la nota virtual no lleva id: nunca se guarda')

  const otroCriterio = calcularNotaArea(1,
    [cal(1, 21, 'CE1.1', 1, 10), cal(1, 22, 'CE2.1', 1, 6)],
    [instr(2, 'Táboa', 100), hijo(21, 2, 'Speaking'), hijo(22, 2, 'Listening')], T1)
  ok(otroCriterio.criterios.length === 2 && otroCriterio.criterios[0].trimestres[1] === 10 && otroCriterio.criterios[1].trimestres[1] === 6,
    'cada hijo puntúa solo en sus criterios: no se mezclan entre criterios')
}

console.log('\n15. Unidades estancas: la misma casilla en dos unidades del trimestre')
{
  // Criterio 2.1 con el mismo instrumento en la UD1 (8) y en la UD2 (6): el
  // trimestre hace la media de las dos, cada unidad cuenta igual.
  const enUd = (unidad: number, valor: number, instrumento = 10) => ({ ...cal(1, instrumento, 'CE2.1', 1, valor), unidad_id: unidad })
  const r = calcularNotaArea(1, [enUd(1, 8), enUd(2, 6)], [instr(10, 'Tabla', 100)], '{"1":100,"2":0,"3":0}')
  ok(r.criterios[0].trimestres[1] === 7, 'dos notas del mismo instrumento en dos unidades: media 7', `da ${r.criterios[0].trimestres[1]}`)
  ok(r.criterios[0].aportaciones.length === 1 && r.criterios[0].aportaciones[0].valor === 7,
     'el instrumento aporta una sola vez, con su media de unidades', JSON.stringify(r.criterios[0].aportaciones))

  // Con dos instrumentos, primero la media por unidades y después el peso
  // del instrumento: Tabla 20 % (8 y 6 → 7) y Prueba 80 % (4 en la UD2) → 4,6.
  const mixto = calcularNotaArea(1, [enUd(1, 8), enUd(2, 6), enUd(2, 4, 11)],
    [instr(10, 'Tabla', 20), instr(11, 'Prueba', 80)], '{"1":100,"2":0,"3":0}')
  ok(mixto.criterios[0].trimestres[1] === 4.6, 'cada instrumento pondera con su media de unidades: el 20/80 se cumple aunque uno tenga dos notas (sin fundir daría 5)', `da ${mixto.criterios[0].trimestres[1]}`)

  // La casilla de «Todo el curso» enseña ese mismo 7, como fila virtual.
  const fundidas = fundirUnidades([enUd(1, 8), enUd(2, 6), { ...cal(2, 10, 'CE2.1', 1, 5), unidad_id: 1 }])
  const deAna = fundidas.find(c => c.alumno_id === 1)!
  ok(fundidas.length === 2, 'una fila por alumno, criterio e instrumento', `${fundidas.length}`)
  ok(deAna.valor === 7 && deAna.virtual === true && deAna.id === undefined, 'la fusión es virtual: media 7, sin id', JSON.stringify({ valor: deAna.valor, virtual: deAna.virtual, id: deAna.id }))
  const sola = fundidas.find(c => c.alumno_id === 2)!
  ok(sola.valor === 5 && !sola.virtual, 'una sola unidad se devuelve tal cual, editable')
  const conHueco = fundirUnidades([enUd(1, 8), { ...enUd(2, 0), valor: null }])[0]
  ok(conHueco.valor === 8, 'una unidad sin nota no baja la media: no cuenta', `${conHueco.valor}`)
}

console.log('\n15b. Unidades ponderadas por el peso de la programación (regla del área)')
{
  const enUnidad = (unidad_id: number, valor: number) => ({ ...cal(1, 10, 'CE1.1', 1, valor), unidad_id })
  const unidades = [{ id: 1, peso: 15 }, { id: 2, peso: 5 }, { id: 3, peso: null }]
  ok(pesosDeUnidades('iguales', unidades) === undefined && pesosDeUnidades(undefined, unidades) === undefined && pesosDeUnidades('rara', unidades) === undefined,
    'sin declarar la regla (o con una desconocida), no hay pesos: todas cuentan igual')
  ok(pesosDeUnidades('peso', [{ id: 1 }, { id: 2, peso: 0 }]) === undefined, 'con la regla puesta pero sin ningún peso escrito, también cuentan igual')
  const pesos = pesosDeUnidades('peso', unidades)!
  ok(pesos.porUnidad.get(1) === 15 && pesos.porUnidad.get(2) === 5 && !pesos.porUnidad.has(3) && pesos.defecto === 10,
    'los pesos son los de la programación; una unidad sin peso entra con la media de las demás (10)', JSON.stringify([...pesos.porUnidad]) + ' · ' + pesos.defecto)
  ok(normalizarReglaUnidades('peso') === 'peso' && normalizarReglaUnidades(null) === 'iguales' && REGLAS_UNIDADES.length === 2, 'la regla se normaliza: vacía → iguales')

  // Un 4 en la unidad de peso 15 y un 8 en la de peso 5.
  const notas = [enUnidad(1, 4), enUnidad(2, 8)]
  ok(fundirUnidades(notas)[0].valor === 6, 'cada unidad igual: (4 + 8) / 2 = 6')
  ok(fundirUnidades(notas, pesos)[0].valor === 5, 'por peso: (4·15 + 8·5) / 20 = 5', `${fundirUnidades(notas, pesos)[0].valor}`)
  ok(fundirUnidades([...notas, enUnidad(3, 10)], pesos)[0].valor === (4 * 15 + 8 * 5 + 10 * 10) / 30,
    'la unidad sin peso cuenta con el de defecto', `${fundirUnidades([...notas, enUnidad(3, 10)], pesos)[0].valor}`)
  ok(fundirUnidades([enUnidad(1, 4), { ...enUnidad(2, 0), valor: null }], pesos)[0].valor === 4, 'una unidad sin nota sigue sin contar')
  ok(fundirUnidades([enUnidad(1, 4)], pesos)[0].valor === 4 && !fundirUnidades([enUnidad(1, 4)], pesos)[0].virtual, 'con una sola unidad no cambia nada')

  // En el cálculo del área, con y sin la regla.
  const examen = [instr(10, 'Examen', 100)]
  const igual = calcularNotaArea(1, notas, examen, undefined)
  const porPeso = calcularNotaArea(1, notas, examen, undefined, new Map(), undefined, 'ponderada', 'instrumento', { pesosUnidad: pesos })
  ok(igual.trimestres[1] === 6 && igual.criterios[0].trimestres[1] === 6, 'sin la regla, el área sigue dando 6')
  ok(porPeso.trimestres[1] === 5 && porPeso.criterios[0].trimestres[1] === 5, 'con la regla, criterio y área dan 5', `${porPeso.trimestres[1]}`)
}

console.log('\n16. Regla de la nota final por área')
{
  const pesos = { 1: 30, 2: 30, 3: 40 }
  const tres = { 1: 6, 2: 8, 3: 5 }
  ok(notaFinal(tres, pesos, 'ponderada') === 6.2, 'ponderada: 6·0,3 + 8·0,3 + 5·0,4 = 6,2', `${notaFinal(tres, pesos, 'ponderada')}`)
  ok(notaFinal(tres, pesos, 'continua') === 5, 'continua: la del último trimestre evaluado')
  ok(notaFinal(tres, pesos, 'maxima') === 8, 'más alta')
  ok(notaFinal(tres, pesos, 'mediana') === 6, 'mediana de tres')
  const dos = { 1: 6, 2: null, 3: 9 }
  ok(notaFinal(dos, pesos, 'mediana') === 7.5, 'mediana con dos: su media', `${notaFinal(dos, pesos, 'mediana')}`)
  ok(notaFinal(dos, pesos, 'continua') === 9, 'continua salta el trimestre sin nota: el último CON nota')
  ok(Math.abs(notaFinal(dos, pesos, 'ponderada')! - (6 * 30 + 9 * 40) / 70) < 1e-9, 'ponderada reparte entre los trimestres con nota')
  ok(notaFinal({ 1: null, 2: null, 3: null }, pesos, 'maxima') === null, 'sin ninguna nota, ninguna regla inventa un cero')
  ok(notaFinal(tres, pesos) === 6.2, 'sin regla declarada, ponderada')
  ok(normalizarReglaFinal(undefined) === 'ponderada' && normalizarReglaFinal('rara') === 'ponderada' && normalizarReglaFinal('mediana') === 'mediana',
     'lo guardado se normaliza: vacío o desconocido → ponderada')
  ok(REGLAS_FINAL.length === 4 && REGLAS_FINAL.every(r => r.nombre && r.descripcion), 'las cuatro reglas llevan nombre y explicación para el docente')

  // Dentro del cálculo del área: la misma regla en el criterio y en el área.
  const cals = [cal(1, 10, 'CE1.1', 1, 6), cal(1, 10, 'CE1.1', 2, 8), cal(1, 10, 'CE1.1', 3, 5),
                cal(1, 10, 'CE1.2', 1, 10), cal(1, 10, 'CE1.2', 2, 2), cal(1, 10, 'CE1.2', 3, 4)]
    .map(c => ({ ...c, unidad_id: 1 }))
  const i = [instr(10, 'Examen', 100)]
  const pj = '{"1":30,"2":30,"3":40}'
  const pond = calcularNotaArea(1, cals, i, pj, new Map(), undefined, 'ponderada')
  const med = calcularNotaArea(1, cals, i, pj, new Map(), undefined, 'mediana')
  const cont = calcularNotaArea(1, cals, i, pj, new Map(), undefined, 'continua')
  // Área por trimestre: 8 · 5 · 4,5; la final ponderada 30/30/40 → 5,7 (sobre las notas de área, no sobre las finales de criterio).
  ok(pond.criterios[0].final === 6.2 && pond.final === 5.7, 'ponderada: criterio 6,2 y área 5,7', `${pond.criterios[0].final} ${pond.final}`)
  ok(med.criterios[0].final === 6 && med.criterios[1].final === 4, 'mediana en cada criterio', `${med.criterios[0].final} ${med.criterios[1].final}`)
  // El área con mediana: sobre sus tres notas de trimestre (8 · 5 · 4,5) → 5, no la media de las medianas (5).
  ok(med.final === 5, 'mediana del área sobre sus notas de trimestre', `${med.final}`)
  ok(cont.criterios[0].final === 5 && cont.criterios[1].final === 4 && cont.final === 4.5, 'continua: el tercer trimestre en todo', `${cont.final}`)
}

console.log('\n12b. La nota del área pondera los instrumentos (80/20), no los criterios')
{
  // Lo del iPad de Luis (nov 2026): prueba escrita 80 % con 5 criterios y
  // tabla de indicadores 20 % con 20 (los 5 de la prueba entre ellos). Por
  // criterio, los 15 que solo evalúa la tabla entraban enteros y el 80/20 no
  // se cumplía: 8,7 y 7,5 daban 7,74. Por instrumento: 0,8·8,7 + 0,2·7,5 = 8,46.
  const instrs = [instr(10, 'Proba escrita', 80), instr(20, 'Táboa', 20)]
  const cals: any[] = []
  for (let k = 1; k <= 20; k++) {
    cals.push({ ...cal(1, 20, `CE1.${k}`, 1, 7.5), unidad_id: 1 })
    if (k <= 5) cals.push({ ...cal(1, 10, `CE1.${k}`, 1, 8.7), unidad_id: 1 })
  }
  const T1 = '{"1":100,"2":0,"3":0}'
  const porInstr = calcularNotaArea(1, cals, instrs, T1)
  const porCrit = calcularNotaArea(1, cals, instrs, T1, new Map(), undefined, 'ponderada', 'criterio')
  ok(porInstr.trimestres[1] === 8.46, 'por instrumento (sin declarar): 80 % de 8,7 + 20 % de 7,5 = 8,46', String(porInstr.trimestres[1]))
  ok(porCrit.trimestres[1] === 7.74, 'por criterio: la tabla manda, 7,74', String(porCrit.trimestres[1]))
  ok(porInstr.criterios[0].trimestres[1] === porCrit.criterios[0].trimestres[1], 'la nota de cada criterio no cambia con la regla')
  ok(porInstr.instrumentos.length === 2 && porInstr.instrumentos[0].trimestres[1] === 8.7 && porInstr.instrumentos[1].trimestres[1] === 7.5
     && porInstr.instrumentos[1].criterios[1] === 20, 'cada instrumento lleva su media de criterios y cuántos entran',
     JSON.stringify(porInstr.instrumentos))
  ok(porInstr.regla_area === 'instrumento' && porCrit.regla_area === 'criterio', 'el resultado dice con qué regla se calculó')

  // Un instrumento sin nota en el trimestre no cuenta: solo la tabla → su media, sin que el 80 % pese como cero.
  const soloTabla = calcularNotaArea(1, cals.filter(c => c.instrumento_id === 20), instrs, T1)
  ok(soloTabla.trimestres[1] === 7.5, 'sin notas de la prueba, el área es la media de la tabla', String(soloTabla.trimestres[1]))

  // Los hijos se funden antes en su familia: dos exámenes dentro de «Proba escrita» no son dos instrumentos en el área.
  const conHijos = [...instrs, { ...instr(11, 'Examen UD1', 1), familia_id: 10 }, { ...instr(12, 'Examen UD2', 1), familia_id: 10 }]
  const calsHijos = [
    ...cals.filter(c => c.instrumento_id === 20),
    ...[1, 2, 3, 4, 5].flatMap(k => [{ ...cal(1, 11, `CE1.${k}`, 1, 10), unidad_id: 1 }, { ...cal(1, 12, `CE1.${k}`, 1, 6), unidad_id: 2 }]),
  ]
  const hijos = calcularNotaArea(1, calsHijos, conHijos, T1)
  ok(hijos.instrumentos.length === 2 && hijos.instrumentos[0].instrumento_id === 10, 'los hijos cuentan dentro de su familia, no aparte', JSON.stringify(hijos.instrumentos.map(i => i.instrumento_id)))
  ok(hijos.trimestres[1] === 7.9, 'familia 8 (10 y 6 a partes iguales) al 80 % + tabla 7,5 al 20 % = 7,9', String(hijos.trimestres[1]))

  ok(normalizarReglaArea(undefined) === 'instrumento' && normalizarReglaArea('rara') === 'instrumento' && normalizarReglaArea('criterio') === 'criterio',
     'lo guardado se normaliza: vacío o desconocido → instrumento')
  ok(REGLAS_AREA.length === 2 && REGLAS_AREA.every(r => r.nombre && r.descripcion), 'las dos reglas llevan nombre y explicación')
}

console.log('\n13. El redondeo no se acumula escalón a escalón')
{
  // Tres criterios cuyas notas de criterio no son exactas en dos decimales.
  // Antes se redondeaba en cada escalón (instrumento → criterio → área), así
  // que el área partía de valores ya recortados y la desviación crecía con el
  // número de criterios.
  const instrs = [instr(10, 'Examen', 1), instr(20, 'Observación', 2)]
  const cals = [
    cal(1, 10, 'CE1.1', 1, 10), cal(1, 20, 'CE1.1', 1, 9),
    cal(1, 10, 'CE1.2', 1, 8),  cal(1, 20, 'CE1.2', 1, 7),
    cal(1, 10, 'CE1.3', 1, 6),  cal(1, 20, 'CE1.3', 1, 5),
  ]
  const r = calcularNotaArea(1, cals, instrs, '{"1":100,"2":0,"3":0}')

  // Cada criterio: (10·1 + 9·2)/3 = 9.333…, (8+14)/3 = 7.333…, (6+10)/3 = 5.333…
  // Área = media de los tres = 7.333…  → 7.33
  ok(r.trimestres[1] === 7.33, 'la nota de área sale del valor sin recortar', String(r.trimestres[1]))
  ok(r.criterios[0].trimestres[1] === 9.33, 'y cada criterio se enseña ya redondeado', String(r.criterios[0].trimestres[1]))
}

console.log('\n14. Porcentajes dentro de la familia')
{
  const j = (a: number[]) => a.join(' · ')
  ok(j(porcentajesEnFamilia([1, 1, 1])) === '34 · 33 · 33', 'tres iguales suman 100 exactos', j(porcentajesEnFamilia([1, 1, 1])))
  ok(j(porcentajesEnFamilia([3, 1])) === '75 · 25', 'pesos relativos se enseñan como porcentajes')
  ok(j(porcentajesEnFamilia([0, 2])) === '33 · 67', 'un peso sin declarar vale 1, como en el cálculo', j(porcentajesEnFamilia([0, 2])))
  ok(porcentajesEnFamilia([]).length === 0 && j(porcentajesEnFamilia([5])) === '100', 'sin hijos nada; uno solo es el 100 %')
  // Fijar el 60 % al primero de tres iguales: los otros se reparten el 40 a partes iguales.
  ok(j(pesosAlFijarPorcentaje([1, 1, 1], 0, 60)) === '60 · 20 · 20', 'fijar uno reparte el resto', j(pesosAlFijarPorcentaje([1, 1, 1], 0, 60)))
  // Los demás guardan su proporción: 20 y 40 siguen siendo 1:2.
  ok(j(pesosAlFijarPorcentaje([40, 20, 40], 0, 70)) === '70 · 10 · 20', 'y guardan la proporción que tenían', j(pesosAlFijarPorcentaje([40, 20, 40], 0, 70)))
  ok(pesosAlFijarPorcentaje([30, 70], 1, 100)[0] >= 1 && pesosAlFijarPorcentaje([30, 70], 1, 100).reduce((a, b) => a + b) === 100, 'nadie baja de 1 y la suma sigue en 100', j(pesosAlFijarPorcentaje([30, 70], 1, 100)))
  ok(j(pesosAlFijarPorcentaje([7], 0, 30)) === '100', 'un hijo solo siempre es el 100 %')
  ok(j(pesosAlFijarPorcentaje([1, 1, 1], 1, 50)) === '25 · 50 · 25', 'el fijado conserva su sitio', j(pesosAlFijarPorcentaje([1, 1, 1], 1, 50)))
  const r = pesosAlFijarPorcentaje([1, 1, 1], 1, 50)
  ok(j(porcentajesEnFamilia(r)) === j(r), 'lo guardado se enseña tal cual: ya son porcentajes')
}

console.log('\n15. Un examen cuenta para su instrumento con su propia nota')
{
  const casi = (a: number | null | undefined, b: number) => a != null && Math.abs(a - b) < 0.011
  // La casilla de un examen: lo que da a su criterio y, anotada, la nota del examen entero.
  const deExamen = (instrumento: number, criterio: string, valor: number, nota: number, extra: object = {}) =>
    ({ ...cal(1, instrumento, criterio, 1, valor), unidad_id: 1, nota_prueba: { nota, valor }, ...extra })
  const T1 = '{"1":100,"2":0,"3":0}'

  // El caso de Luis (30/11/2026): examen 9,07 que reparte 9,87 · 9,48 · 9,23
  // porque las preguntas «de todos» cuentan en cada criterio.
  const instrs = [instr(10, 'Proba escrita', 80), instr(20, 'Táboa de indicadores', 20)]
  const examen = [deExamen(10, 'CE1.1', 9.87, 9.07), deExamen(10, 'CE1.4', 9.48, 9.07), deExamen(10, 'CE2.1', 9.23, 9.07)]
  const taboa = { ...cal(1, 20, 'CE1.1', 1, 8), unidad_id: 1 }
  const r = calcularNotaArea(1, [...examen, taboa], instrs, T1)
  const proba = r.instrumentos.find(i => i.instrumento_id === 10)!
  ok(proba.trimestres[1] === 9.07, 'el instrumento vale la nota del examen, no la media de sus criterios', String(proba.trimestres[1]))
  ok(proba.con_examen?.[1] === true && !proba.con_examen?.[2], 'y lo dice, en el trimestre en que pasa')
  ok(!r.instrumentos.find(i => i.instrumento_id === 20)!.con_examen, 'un instrumento sin examen no lleva la marca')
  // Área: 9,07 · 80 % + 8 · 20 % = 8,856
  ok(r.trimestres[1] === 8.86, 'el área pondera la nota del examen', String(r.trimestres[1]))
  const porId = Object.fromEntries(r.criterios.map(c => [c.criterio_id, c.trimestres[1]]))
  // CE1.1: 9,87 · 80 % + 8 · 20 % = 9,496
  ok(porId['CE1.1'] === 9.5 && porId['CE1.4'] === 9.48 && porId['CE2.1'] === 9.23,
    'cada criterio sigue con la nota que el examen le da', JSON.stringify(porId))

  // Lo mismo sin la nota del examen anotada: todo como antes del cambio.
  const sinAnotar = [...examen.map(c => ({ ...c, nota_prueba: null })), taboa]
  const antes = calcularNotaArea(1, sinAnotar, instrs, T1)
  ok(antes.instrumentos.find(i => i.instrumento_id === 10)!.trimestres[1] === 9.53 && antes.trimestres[1] === 9.22,
    'sin nota de examen anotada, el instrumento es la media de sus criterios, como siempre',
    `${antes.instrumentos.find(i => i.instrumento_id === 10)!.trimestres[1]} · ${antes.trimestres[1]}`)
  ok(!antes.instrumentos.some(i => i.con_examen), 'y nadie lleva la marca')
  ok(JSON.stringify(antes.criterios) === JSON.stringify(r.criterios), 'los criterios son idénticos con y sin ella')

  // La regla «por criterio» no mira instrumentos: no cambia.
  const porCriterio = (cals: any[]) => calcularNotaArea(1, cals, instrs, T1, new Map(), undefined, 'ponderada', 'criterio').trimestres[1]
  ok(porCriterio([...examen, taboa]) === porCriterio(sinAnotar), 'con la regla por criterio el área no cambia', String(porCriterio([...examen, taboa])))

  // La nota anotada solo vale mientras la casilla siga teniendo su valor.
  const aMano = { ...examen[0], valor: 5 }
  ok(notaDePruebaDe(examen[0]) === 9.07 && notaDePruebaDe(aMano) === null && notaParaInstrumento(aMano) === 5,
    'una nota cambiada a mano deja sin efecto la del examen que llevaba')
  ok(notaParaInstrumento({ valor: null, nota_prueba: { nota: 9, valor: 9 } } as any) === null, 'una casilla sin nota no cuenta, lleve lo que lleve')
  ok(notaParaInstrumento(taboa) === 8, 'una casilla sin examen cuenta con la suya')
  const mezclado = calcularNotaArea(1, [aMano, examen[1], examen[2], taboa], instrs, T1)
  // CE1.1 a mano (5) y los otros dos con el examen (9,07): (5 + 9,07 + 9,07) / 3
  ok(casi(mezclado.instrumentos.find(i => i.instrumento_id === 10)!.trimestres[1], 7.71),
    'y en el instrumento esa casilla entra con su nota, las demás con la del examen',
    String(mezclado.instrumentos.find(i => i.instrumento_id === 10)!.trimestres[1]))
  ok(paraLaNotaDelInstrumento(sinAnotar) === null, 'sin ninguna nota de examen no hay segunda cuenta que hacer')
  ok(paraLaNotaDelInstrumento([{ ...taboa, nota_prueba: { nota: 8, valor: 8 } }]) === null, 'ni cuando la del examen es la misma del criterio (nota única)')

  // Dos actividades en el instrumento: examen 60 %, cuaderno 40 %.
  const familia = [instr(10, 'Proba escrita', 80), { ...instr(11, 'Examen', 60), familia_id: 10 }, { ...instr(12, 'Cuaderno', 40), familia_id: 10 }]
  const dos = calcularNotaArea(1, [
    deExamen(11, 'CE1.1', 9.87, 9.07), deExamen(11, 'CE1.4', 9.48, 9.07),
    { ...cal(1, 12, 'CE1.1', 1, 6), unidad_id: 1 },
  ], familia, T1)
  // Criterio CE1.1: 9,87 · 0,6 + 6 · 0,4 = 8,322. Instrumento: CE1.1 = 9,07 · 0,6 + 6 · 0,4 = 7,842; CE1.4 = 9,07 → 8,456
  ok(casi(dos.criterios.find(c => c.criterio_id === 'CE1.1')!.trimestres[1], 8.32), 'con otra actividad al lado, el criterio pondera lo que el examen le da',
    String(dos.criterios.find(c => c.criterio_id === 'CE1.1')!.trimestres[1]))
  ok(casi(dos.instrumentos[0].trimestres[1], 8.46) && dos.instrumentos[0].con_examen?.[1] === true,
    'y el instrumento, la nota del examen con el peso de esa actividad', String(dos.instrumentos[0].trimestres[1]))

  // El mismo examen en dos unidades del trimestre: cada una con su nota, y se funden igual.
  const unidades = calcularNotaArea(1, [
    deExamen(10, 'CE1.1', 10, 9), deExamen(10, 'CE1.1', 8, 7, { unidad_id: 2 }),
  ], instrs, T1)
  ok(unidades.criterios[0].trimestres[1] === 9 && unidades.instrumentos[0].trimestres[1] === 8,
    'dos unidades: el criterio promedia sus notas y el instrumento las de los exámenes',
    `${unidades.criterios[0].trimestres[1]} · ${unidades.instrumentos[0].trimestres[1]}`)

  // Con una recuperación: recupera lo suyo en las dos cuentas, con la misma regla.
  const conRecu = [instr(10, 'Proba escrita', 80), { ...instr(11, 'Examen', 1), familia_id: 10 },
    { ...instr(13, 'Recuperación', 1), familia_id: 10, recuperacion: 'mejor' }]
  const recu = calcularNotaArea(1, [
    deExamen(11, 'CE1.1', 3, 4.5), deExamen(11, 'CE1.4', 6, 4.5),
    { ...cal(1, 13, 'CE1.1', 1, 6), unidad_id: 1 },
  ], conRecu, T1)
  const crit = Object.fromEntries(recu.criterios.map(c => [c.criterio_id, c.trimestres[1]]))
  ok(crit['CE1.1'] === 6 && crit['CE1.4'] === 6, 'la recuperación sube el criterio suspenso', JSON.stringify(crit))
  // Instrumento: CE1.1 = la mejor de 4,5 y 6 = 6; CE1.4 = 4,5 → 5,25
  ok(recu.instrumentos[0].trimestres[1] === 5.25, 'y en el instrumento mejora la nota del examen en ese criterio', String(recu.instrumentos[0].trimestres[1]))

  // Las fusiones no arrastran la nota de examen de una de sus filas.
  const fundidaU = fundirUnidades([deExamen(10, 'CE1.1', 10, 9), deExamen(10, 'CE1.1', 8, 7, { unidad_id: 2 })] as any)
  ok(fundidaU.length === 1 && fundidaU[0].nota_prueba == null, 'la casilla fundida de dos unidades no hereda la nota de examen de una')
  const fundidaF = fundirHijosEnFamilias([deExamen(11, 'CE1.1', 9.87, 9.07), { ...cal(1, 12, 'CE1.1', 1, 6), unidad_id: 1 }] as any, familia)
  ok(fundidaF.length === 1 && fundidaF[0].nota_prueba == null, 'ni la del instrumento fundido la de una de sus actividades')
}

console.log('\nUna nota que no es un número no cuenta (y no deja el área en NaN)')
{
  const rotas = [cal(1, 10, 'CE1.1', 1, 8), cal(1, 10, 'CE1.2', 1, NaN), cal(1, 10, 'CE1.3', 1, '7' as any), cal(1, 10, 'CE1.4', 1, Infinity)]
  const r = calcularNotaArea(1, rotas, [instr(10, 'Examen', 100)], '{"1":100,"2":0,"3":0}')
  ok(r.trimestres[1] === 8, 'la nota del área sale de la única nota válida', String(r.trimestres[1]))
  ok(r.final === 8, 'y la final también', String(r.final))
}

console.log(`\n${fallos === 0 ? '✅ TODO CORRECTO' : `❌ ${fallos} FALLO(S)`}\n`)
process.exit(fallos === 0 ? 0 : 1)
