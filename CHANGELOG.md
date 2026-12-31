# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versión semántica](https://semver.org/lang/es/).

- **Mayor**: cambia cómo se usa la app o exige actualizar todos los aparatos antes de seguir.
- **Menor**: una función nueva.
- **Parche**: un arreglo.

Cada cambio se anota en «Sin publicar» en su propio PR. Al desplegar,
`npm run version:subir -- parche|menor|mayor` sube el número en todos los
sitios y sella esa sección con la versión y la fecha.

## [Sin publicar]

### Corregido
- **El Calificador se lee bien en el móvil.** En la barra de arriba, el nombre
  del área se pisaba con el trimestre: ahora se recorta y la sigla queda
  entera. En el panel de una casilla, los botones tapaban el nombre del
  instrumento y la nota se salía por la derecha: ahora bajan a su propia línea.
- **Una clase nueva propone el curso escolar de hoy**, que cambia el 1 de
  septiembre. Antes salía siempre 2025-2026. Las clases ya creadas no cambian.

## [3.1.4] — 2026-12-31

### Corregido
- **Los decimales se escriben siempre con coma.** Unas pantallas mostraban
  «8.43» y otras «8,43»: las casillas del Calificador, «Todo el curso», el
  panel de la nota y Seguimiento ponían punto. Ahora todas las cifras que se
  ven pasan por una sola función. Los ficheros que se exportan para otros
  programas (CSV, copia `.miclase`, JSON y XLSX) siguen con punto.
- **En Competencias clave, la nota que acompaña a un nivel se ve con dos
  decimales**, que es la cifra con la que se decide el nivel. Antes un 6,96
  y un 7,00 se veían los dos como «7» con niveles distintos. También en el
  informe impreso; la leyenda dice «5–6,99». El cálculo no cambia.
- **El botón «‹ Seguimiento» ya no toca su marco.**

### Documentación
- `CONTRIBUTING.md` explica cómo montar el entorno sin el servidor que ya no
  existe.

## [3.1.3] — 2026-12-29

### Corregido
- **Importar de PROENS ya no pierde una unidad cuya vecina no acaba en
  punto.** En la tabla 3.1 centrada, si la descripción de una unidad no
  terminaba en punto, la anterior se quedaba con sus líneas: salía «UD 2: no
  aparece en la tabla 3.1» y la UD 1 tomaba el peso de la UD 2. Ahora el
  límite entre dos unidades nunca pasa del número de la siguiente.

## [3.1.2] — 2026-12-20

### Corregido
- **La traducción a galego ya no se come frases.** Con varias frases cortas en
  un mismo párrafo, el traductor podía dejar alguna fuera o cambiarla sin
  avisar («Le cuesta resumir. Lee despacio. La familia ayuda en casa.» salía
  «A familia axuda en casa.»). Ahora traduce frase a frase. Conviene repasar
  las actas traducidas antes de esta versión.
- **El traductor conoce «Revisamos», «Acordamos», «Quedamos»…** Las dejaba sin
  traducir y avisaba de «símbolos que no conoce». Ese aviso queda para los
  símbolos de verdad.
- **«1 área», no «1 áreas».** Las cifras del Inicio, la puesta en marcha, el
  Calificador, Informes, el traductor y otros avisos concuerdan con su palabra,
  en castellano y galego.

### Cambiado
- **La cita de David Cordones en los medios grupos** tiene la misma forma que
  la de AulaMap: el nombre de su programa en el idioma de la app y un enlace a
  su perfil (elCordones), además de la licencia y el código fuente.

## [3.1.1] — 2026-12-18

### Corregido
- **El plano de clase habla el idioma de MiClase.** AulaMap tomaba el del
  navegador y en uno en inglés salía «Classroom plan». Ahora sigue a MiClase
  (castellano o galego), salvo que el docente haya elegido otro idioma en el
  selector del propio plano.
- **Pegar tu propio examen ya no lo marca como hecho con IA.** «Pegar el
  examen» ponía siempre «Borrador generado con IA». Ahora, junto a «Cargar
  como examen», la casilla «Lo ha escrito una IA» dice de dónde viene: se
  marca sola al copiar el prompt, al entrar por «Generar con IA» o al generar
  en la app, y sale sin marcar al entrar por «Pegar el examen». Se puede
  corregir antes de cargar.
- **La ayuda del QR de mesa ya no manda a «Evaluar QR»**, una entrada que no
  existe: nombra «Exámenes y pruebas» tal como sale en el menú, en castellano
  o galego. Lo mismo en la galería de evidencias.
- **La copia de seguridad habla bien de lo que lleva.** «Backup exportado con
  1 grupos» pasa a «Copia de seguridad exportada con 1 clase y 1 alumno», y
  al importar, «1 clase, 1 alumno y 0 calificaciones». En castellano y galego.
- **El pase de lista cabe en la tablet en vertical.** Con el iPad en
  vertical y el menú ancho, «Todos R» se salía de la tarjeta. Hasta 1024 px el
  historial va encima del pase de lista, los botones «Todos …» saltan de línea
  si no caben y miden 44 px de alto.

## [3.1.0] — 2026-12-14

### Añadido
- **Nota a mano sobre un examen o una rúbrica.** El panel de la casilla
  lleva «Nota a mano» junto a la herramienta: IN · SU · BI · NT · SB o la
  nota exacta. Con examen va a todos sus criterios; la del examen o la
  rúbrica queda debajo y «Volver a la del examen» la devuelve. Las
  respuestas corregidas no se borran.

### Cambiado
- **Un examen nuevo pregunta por dónde empezar, como la rúbrica**: importar
  un fichero (.md, .xlsx, .csv o .json), pegarlo, volcarlo con IA, elegir de
  mi banco o empezar en blanco. El banco se mira en lugar del formulario, no
  encima, y «Importar», «Mi banco» y las descargas están arriba, no al fondo.
- **La ficha de la actividad separa «Qué es» de «Con qué la corriges»**, y
  «Rúbrica» ya no se ofrece como tipo de actividad (las que lo tenían lo
  conservan).
- **«Pesos del área» enseña cuánto cuenta cada actividad en cada unidad**
  (UD1 · UD2…), avisa de las actividades que no se usan en ninguna unidad y
  cada botón dice qué toca: «+ Actividad en una unidad» (lleva a «Por
  unidad»), «+ Actividad en todas las unidades» y «Proponer actividades
  típicas». Con unidades, ya no ofrece el examen y la rúbrica generales.

## [3.0.1] — 2026-12-14

### Añadido
- **«Rellenar desde sus notas» en el formulario de la tutoría.** Con un solo
  alumno elegido, pone en «Temas tratados» el mismo borrador que «Preparar
  tutoría» (sus puntos fuertes y débiles del trimestre de la barra), sin
  pisar lo escrito ni guardar nada. Antes solo se llegaba desde Seguimiento →
  Por alumno o desde el expediente, y quedaba escondido.

## [3.0.0] — 2026-12-12

### Cambiado: MiClase ya no tiene servidor propio
- **La app no le pide ni le manda nada a ningún servidor.** Se retiran el
  buzón de sincronización (cerrado desde el 1 de noviembre) y la cuenta
  «Conectar EDUmind», que solo servía para él. Sincronizar queda con el enlace
  directo por QR, el paquete en un fichero y la copia en una carpeta.
- **La programación en PDF nunca sale del aparato.** Desaparece la reserva que
  podía leerla en el servidor: si el aparato no la lee, la app lo dice.
- **El currículo sale solo del que viaja con la app.** Desaparece la reserva
  que podía pedirlo.
- **El servidor es solo un repartidor de ficheros**: la app y el modelo del
  traductor a galego. No hay programa, base de datos, cuentas ni secretos. Se
  borra el directorio `backend/` del repositorio.
- Quien instale MiClase en su propio servidor solo necesita servir ficheros
  (DESPLIEGUE.md, «Sin backend»).
- Si tenías la sincronización automática con el buzón, deja de existir; tus
  datos siguen en tu aparato.

## [2.19.0] — 2026-12-12

### Añadido
- **Eliminar definitivamente a un alumno.** En su ficha, bajo «Quitar de la
  clase». Borra de verdad todo lo suyo en todas sus clases: la ficha, las
  notas, el diario, las fotos, audios y vídeos, las medidas y sus tutorías
  quedan vacías en el aparato, y en los demás aparatos al sincronizar. Sale de
  equipos, pares y tutorías compartidas. Pregunta antes con cifras y no se
  puede deshacer. No alcanza a las copias de seguridad hechas antes. «Quitar
  de la clase» sigue como estaba: lo da de baja y conserva sus datos.

### Cambiado
- **La nota puesta directamente a un instrumento que además tiene actividades
  cuenta como una actividad más.** Entraba con un peso fijo de 1: con las
  actividades en 1 · 1 contaba un tercio, pero con las mismas actividades
  guardadas como porcentajes (50 · 50) contaba 1 de 101, y la nota del área
  cambiaba solo por tocar un porcentaje. Ahora pesa como la media de sus
  actividades. **Donde haya notas así y las actividades pesen en porcentajes,
  la nota de ese instrumento —y la del área— cambia al actualizar**: «Revisar
  mis datos» avisa de cuántas hay. Con las actividades en 1 · 1 no cambia nada.

## [2.18.1] — 2026-12-11

### Arreglado (auditoría integral de diciembre de 2026)
- **«Restaurar desde fichero» ya no vacía el aparato con un fichero que no es
  una copia.** Un paquete de AirDrop, una copia cifrada o el índice de la copia
  en carpeta se daban por copia y dejaban el aparato sin datos diciendo «datos
  restaurados». Ahora se rechazan sin cambiar nada, y una nota ilegible dentro
  de una copia entra sin valor en vez de romper la nota del área.
- **Una observación vaciada se borra** (se quedaba para siempre y salía en el
  informe individual), y **«la misma nota a toda la clase» ya no copia la
  observación** del alumno de partida a sus compañeros.
- **Los vídeos de más de 4,5 MB entran en la copia en carpeta y en los
  paquetes**: se les aplicaba el tope del servidor y la copia decía «ok» sin
  ellos. Una copia a la que le falte algo lo dice. El aviso de «no viajará»
  cuenta bien: daba por buenos vídeos de 4,7 a 5,5 MB que luego no viajaban
  por el buzón ni por QR (el tope real son unos 4,2 MB).
- Recuperar una unidad eliminada no devuelve los criterios que se habían
  quitado antes; una asignación de criterio que vuelve no hereda el vínculo
  antiguo; una fila de nota retirada que se reutiliza no arrastra la
  observación ni la nota anterior de su vida pasada.
- Borrar una clase vacía el contenido de sus fotos, audios y vídeos.
- Planificación casa los criterios con el currículo de la app, también sin
  red y en la versión descargable (lo pedía al servidor).

### Seguridad y privacidad
- La copia en JSON de Informes avisa antes de descargarse de que va **sin
  cifrar** y lleva todo, también lo oculto en pantalla.
- Los «incompatibles» del plano de clase solo se editan con el interruptor de
  datos para agrupar; en modo anónimo, el código ya no lleva al lado el sello
  NEAE; el análisis impreso de un alumno no dice qué acertó «la mayoría» con
  menos de cinco exámenes corregidos.
- Al sincronizar, un sobre con una tabla que no es de la app se rechaza; tope
  al descomprimir `.xlsx`, `.docx` y `.odt`; el servidor lee como mucho dos
  PDF a la vez y valida mejor sus parámetros.
- `PRIVACIDAD.md` corregido: qué conserva un borrado, que no hay supresión de
  un solo alumno, el alcance real del modo anónimo y de la cámara.

## [2.18.0] — 2026-12-11

### Añadido
- **Revisar mis datos.** Junto a la copia de seguridad, un botón pasa en el
  aparato veinticuatro comprobaciones sobre lo guardado: notas duplicadas,
  restos de borrados, notas imposibles, notas que cuentan sin columna o de
  unidades eliminadas, exámenes repetidos, alumnado sin clase, pesos que no
  suman 100. Solo mira, no cambia nada. El informe se puede copiar y lleva
  únicamente recuentos y números internos de fila: ningún nombre, nota ni
  texto del docente. En castellano y galego.

## [2.17.1] — 2026-12-11

### Arreglado
- **Una nota ya no se intercambia sin fin entre dos aparatos.** Si uno cambiaba
  una nota y el otro, después, volvía a guardar la que ya tenía (pegar columna,
  nota a toda la clase), por QR o con paquetes cruzados cada aparato adoptaba
  la del otro en cada sincronización. Ahora quedan iguales a la segunda
  sincronización como muy tarde, y ahí se quedan.
- **El repaso del diario tras sincronizar tarda ocho veces menos** (leía todas
  las notas del instrumento por cada alumno y unidad).
- **Una nota que no es un número de 0 a 10 no se guarda**, y una nota rota que
  llegue por una copia o por otro aparato no cuenta, en vez de dejar la nota
  del área en «NaN».
- **Las notas de una unidad eliminada se ven y se resuelven.** Seguían contando
  en la nota del área sin columna que las enseñara. Al eliminar la unidad el
  diálogo dice cuántas notas, registros y exámenes guarda; el Calificador las
  avisa (`[data-unidades-borradas]`) y deja recuperar la unidad o hacer que
  dejen de contar, como nota anterior.
- **Borrar una clase retira también a su alumnado** (si no está en otra clase)
  y las medidas de sus áreas: quedaban en el aparato y viajaban en las copias.
- **Áreas de Madrid, Canarias y Castilla-La Mancha con su nombre**: salían como
  «Biolog A Y Geolog A».
- El hub de áreas lee solo las notas de la clase, y `/api/health` dice la
  versión de verdad.

## [2.17.0] — 2026-12-11

### Añadido
- **Modo express en el panel de la casilla.** Un interruptor «Express»
  (`[data-express-toggle]`, recordado en el aparato) cambia la herramienta por
  IN 3 · SU 5 · BI 6 · NT 7,5 · SB 9,5 y una nota exacta: cada pulsación
  guarda y pasa al alumno siguiente; repetir el calificativo quita la nota.
  Con examen no se ofrece: se corrige con el examen.

### Arreglado
- **Un examen pegado como tabla ya pintada se lee.** Copiar la planilla desde
  un visor de Markdown, una web, Word o Excel la deja con tabuladores y sin
  «|», y el editor decía «No se reconoce el examen». Ahora `pruebaDeTexto`
  la lee (`pareceTsv`, `filasDeTsv`).
- **«Más» ya no promete «copiar o vincular» en una columna con examen.**
  Ahí no se ofrece (cada alumno saca su nota del examen) y ahora se dice
  dentro de «Más» (`[data-sin-copiar-examen]`).

### Documentación
- **PRIVACIDAD.md dice lo que el servidor hace hoy.** En la instalación
  oficial el buzón está cerrado desde el 1/11/2026 y el currículo viaja
  dentro de la app: el servidor solo reparte la aplicación y el modelo del
  traductor a galego. El documento separa lo que hace el servicio oficial de
  lo que trae el programa para quien instale su propio servidor con buzón, y
  nombra lo único que queda de reserva (leer un PDF de programación, solo si
  el docente lo acepta).
- **El servidor oficial ya no guarda ninguna cuenta de docente.** Las que
  quedaban de cuando hubo buzón, y las copias antiguas de la base que aún
  las conservaban junto con los sobres cifrados, se borraron el 10/12/2026.
  PRIVACIDAD.md y DESPLIEGUE.md lo dicen.

## [2.16.0] — 2026-12-10

### Añadido
- **Medios grupos equilibrados en «Equipos».** Cada agrupamiento lleva
  «Medios grupos equilibrados»: propone repartir la clase en dos mitades
  parejas en tamaño, sexo y autonomía, respeta con quién debe o no coincidir
  cada alumno, avisa de lo que no se puede cumplir y, si hay otro reparto en
  dos grupos, renueva compañeros respecto a él. Es una propuesta: nada
  cambia hasta «Usar este reparto». El reparto es una adaptación del
  [Generador de Mitjos Grups](https://elcordones.github.io/generador-mitjos-grups/)
  de **David Cordones** (AGPL v3), citado con enlace a su programa y a su
  [repositorio](https://github.com/elcordones/generador-mitjos-grups) en la
  pestaña, en el diálogo, en LICENSE y en NOTICE.
- **Escanear un documento como evidencia.** Junto a foto, audio y vídeo hay
  ahora «Escanear»: se hace la foto de la hoja, la app busca sus bordes,
  deja corregir las cuatro esquinas arrastrándolas y la endereza. Si no
  encuentra la hoja con seguridad lo dice y las esquinas se ponen a mano.
- **Tapar antes de guardar.** Ya enderezada, se arrastra sobre lo que no
  deba verse (el nombre de otro alumno, una cara) y queda pixelado, con
  «Deshacer». Viene del Depurador LOPD de EDUmind. La foto original no se
  guarda: solo la hoja enderezada y tapada.
- **Traer de EDUmind Hilo.** En «Equipos», «Traer de Hilo» abre la copia
  exportada en Hilo (también cifrada) y encuentra sola la clase. De ahí se
  pueden guardar, marcándolos uno a uno, los pares «junto a» (los que se
  eligen entre sí) y «no con» (los rechazos), que después usa «Medios grupos
  equilibrados»; y crear un agrupamiento con equipos por afinidad, parejos,
  sin rechazos juntos y con cada alumno cerca de alguien que eligió. El
  fichero no se guarda y las elecciones se quedan en Hilo.
- **Datos para agrupar, apagados de serie.** Sexo, nivel de autonomía y pares
  «no con» y «junto a» se guardan en la ficha del alumno tras un interruptor
  nuevo en «Datos sensibles». Apagado, el reparto solo iguala el tamaño y lo
  guardado se conserva. No se imprimen.

## [2.15.0] — 2026-12-10

### Cambiado
- **Los expedientes del alumnado se abren desde Seguimiento.** El hub lleva
  la casilla «Expedientes», con la lista de la clase; cada alumno abre su
  expediente, que ahora se marca en «Seguimiento» y vuelve a esa lista. «Por
  alumno» lleva también el enlace. Sigue abriéndose además desde el alumnado
  de la clase.
- **Las sesiones de evaluación tienen su propia pantalla.** Desde el hub ya
  no se abre la de tutorías con un filtro puesto: se titula «Sesiones de
  evaluación», «Nueva sesión» solo usa modelos de evaluación (y con uno solo
  no pregunta), no pide alumno ni tipo y el editor habla de sesión. Con
  Lámina, la pantalla de tutorías deja de listar las sesiones.

## [2.14.0] — 2026-12-10

### Añadido
- **Las respuestas de un alumno en todas sus pruebas.** El análisis del alumno
  lleva «Lo que dicen sus respuestas»: por criterio y por aspecto, cuántas
  preguntas se le han hecho, cuántas falla y su acierto frente al de la clase
  y al de los compañeros de media parecida, cruzando todos los exámenes del
  área; y cada pregunta fallada con lo que se preguntaba, de qué examen es,
  cuánto la acierta la clase y a qué criterios va. Es la primera fase del
  expediente del alumno.
- **El expediente del alumno.** Cada alumno tiene una página propia con todo
  lo suyo: sus notas de todas las áreas, el análisis de cada área frente al
  grupo con sus respuestas, las tutorías y acuerdos, las medidas, las
  evidencias y sus datos. Se abre con «Expediente» en el alumnado de la
  clase y desde la ficha rápida del Calificador, y se pasa de un alumno al
  siguiente sin volver a la lista.
- **Imprimir el expediente, por partes o entero, eligiendo para quién.** Al
  imprimir se elige primero el destinatario —el alumno, la familia, tú o la
  sesión de evaluación— y después qué secciones entran. Lo que se entrega al
  alumno no compara con la clase; el de la familia compara con la clase; el
  tuyo y el de la sesión de evaluación llevan además a los compañeros de
  media parecida. Cada sección tiene su propio «Imprimir».
- **Calificar solo a un alumno.** Desde su expediente, «Calificar» en la fila
  de un área abre el Calificador con solo su fila. Un aviso dice a quién se
  está calificando, con «Ver toda la clase» y «Volver a su expediente».
- **Datos personales y de salud en la ficha del alumno.** La ficha admite
  fecha de nacimiento y contacto de la familia. Y, si se enciende en
  Alumnado → «Datos sensibles», un campo de salud para alergias y pautas de
  actuación: viene apagado, no se imprime salvo que se marque y no se ofrece
  en lo que se entrega al alumnado o a la familia.
- **El borrador de la sesión de evaluación mira también las pruebas.** Además
  de las áreas y los criterios flojos, dice de cada alumno en qué criterios y
  aspectos falla en sus exámenes del periodo y cuánto acierta la clase en
  esas mismas preguntas. «Preparar tutoría» lo trae igual, con la cifra de la
  clase solo si hay cinco exámenes corregidos o más.

## [2.13.0] — 2026-12-09

### Añadido
- **«Preguntas que no cuentan», para varios alumnos de una vez.** En el
  Calificador, el «Más» de la columna de un examen abre un diálogo donde se
  eligen las preguntas y los alumnos: para ellos esas preguntas salen de los
  puntos y del máximo. Antes había que marcarlas alumno a alumno en el
  corrector. Solo se puede elegir a quien ya tiene el examen corregido; si
  alguno tenía algo anotado en esas preguntas, se avisa de que la marca lo
  sustituye. «Que vuelvan a contar» las deja sin anotar.

### Cambiado
- **Otro examen en un instrumento que aún no tiene actividades.** «Otro
  examen en esta unidad», «Crear como examen nuevo» y «Nuevo examen» ya
  funcionan también ahí, sin pasar por «Qué evalúo»: al guardar, lo que el
  instrumento guardaba a su nombre (notas y exámenes, de todas las unidades)
  pasa a ser una actividad con su nombre y su columna, y el examen nuevo es
  la segunda. El editor lo dice antes. Las notas no cambian.

## [2.12.0] — 2026-12-08

### Añadido
- **Una pregunta puede «no contar» para un alumno.** Al corregir un examen,
  cada pregunta lleva «No cuenta…»: para ese alumno ni suma ni entra en el
  máximo, y su nota sale de las demás (5 de 7 puntos en vez de 5 de 10). El
  atajo «las sin anotar no cuentan» lo hace de una vez con todo lo que le
  hayas dejado sin anotar, y «Que vuelvan a contar todas» lo deshace. Sirve
  cuando parte de la clase contestó preguntas que se vuelven a evaluar en
  otro examen. El resto de la clase sigue con el examen entero, y el informe
  de la prueba no cuenta a ese alumno en esas preguntas. Una pregunta sin
  anotar sigue valiendo cero. **Actualiza todos tus aparatos antes de
  usarlo**: uno sin actualizar la lee como un cero.
- **«+ examen en esta unidad»**, en «Qué evalúo → Por unidad»: pide el nombre
  y los criterios, crea la actividad y abre directamente el editor de su examen.
- **El examen se define sin salir de donde estás.** La ficha «Editar» de una
  actividad abre ella misma el editor de examen; antes, desde «Qué evalúo»,
  había que irse a «Exámenes y pruebas».
- **Tus exámenes, entre los modelos.** Al elegir modelo para una actividad de
  prueba escrita salen también los exámenes de tu banco; elegir uno abre el
  editor con su copia.

### Cambiado
- **«Nuevo examen» no pisa el que hay.** Si la actividad elegida ya tiene
  examen en esa unidad, el editor empieza en blanco y al guardar estrena una
  actividad propia.
- **Un examen nuevo es de una unidad.** En un área con unidades ya no se
  ofrece crear un examen «general» ni mover uno a «todas las unidades»: se
  colaba en cada unidad sin avisar. Los generales que ya existen siguen
  funcionando, y para que un examen cuente en otra unidad está «También
  cuenta en».

## [2.11.0] — 2026-12-08

### Cambiado
- **Un segundo examen en una unidad ya no sustituye al que hay.** Al cargar
  un examen (fichero, texto o banco) encima de uno guardado, la pregunta
  ofrece «Crear como examen nuevo»: estrena una actividad en esa unidad, con
  los mismos criterios y su propia columna, y el examen que había se queda
  como está. El editor lleva además «＋ Otro examen en esta unidad».
- **Mover un examen hay que pedirlo.** Los selectores de instrumento y unidad
  del editor ya no están a la vista como si fueran datos del examen: van tras
  «Mover este examen…», que explica que mover no copia ni crea otro.
- **El examen general de una actividad no se abre como propio de una unidad.**
  Desde una unidad el editor lo avisa y abre en blanco; se puede abrir con
  «Abrir el examen general», y entonces dice que lo que se cambie vale para
  todas las unidades sin examen propio.

## [2.10.0] — 2026-12-07

### Añadido
- **El corrector del navegador, en el idioma del acta.** Lo que escribes en
  una tutoría (apartados, acuerdos, valoraciones, orden del día) se marca con
  el idioma en que saldrá el acta: con el acta en galego, el navegador
  subraya las faltas en galego aunque tengas la app en castellano.
- **Ayuda de traducción a galego, en el propio dispositivo. Viene apagada.**
  Lo normal es escribir el acta directamente en galego; esto es un apoyo para
  notas antiguas en castellano o para quien aún está cogiendo soltura. Se
  activa en «Configuración» (o en Tutorías → «Modelos»), aparato a aparato.
  Activada, y con el acta en galego, el editor de la
  tutoría ofrece «Traducir a galego»: pasa lo que escribiste —apartados,
  acuerdos, valoraciones, orden del día— con el traductor del Proxecto Nós
  (Universidade de Santiago de Compostela). Se traduce en el aparato: el
  texto no se envía a ningún sitio, y los nombres no pasan por el traductor.
- La primera vez hay que descargar el traductor (unos 159 MB, una sola vez;
  conviene hacerlo con wifi). Se pregunta antes, y después funciona sin
  conexión.
- **Lo traducido es un borrador.** La tutoría lleva el aviso «Traducción
  automática sin revisar» hasta que pulses «Revisada», y sacar el acta antes
  pregunta. El traductor se equivoca a veces —por ejemplo, puede escribir
  «Lémbrase» donde iba «Acórdase»—: hay que leerlo.
- **El castellano no se pierde.** Se guarda dentro de la tutoría y «Volver
  al castellano» lo recupera. Si después de traducir escribes algo más,
  «Traducir lo nuevo» solo toca eso.

### A tener en cuenta
- El traductor solo está donde el servidor tiene el modelo: en la versión
  descargable no se ofrece.
- Probado en Chromium. En Safari y en el iPad, todavía no: ocupa más de
  500 MB de memoria mientras traduce y en un iPad antiguo puede no caber.
- Un aparato sin actualizar abre una tutoría traducida sin el aviso ni el
  botón de volver; no borra nada.

### Para quien aloja el servidor
- El modelo no viaja en el repositorio. Se coloca con
  `node scripts/preparar_traductor.mjs <carpeta-del-modelo>` y hay que
  reiniciar el backend (ruta nueva `/api/traductor`). Ver DESPLIEGUE.md.

## [2.9.0] — 2026-12-07

### Añadido
- **El acta del centro, también en Word.** En una tutoría con el modelo de
  tu centro, «Acta en Word (.docx)» la guarda como documento editable, con
  la cabecera, la tabla de campos, las cajas, los acuerdos y las firmas. Se
  abre con Word y con LibreOffice (desde ahí se guarda como .odt). Para
  PDF sigue valiendo «Imprimir acta» → «Guardar como PDF».
- **La cabecera del centro en los informes.** En Tutorías → «Modelos», un
  modelo de centro lleva «Cabecera en los informes»: al encenderlo, los
  informes, boletines y análisis de ese aparato salen con la cabecera del
  centro (y su tipografía, si el modelo la pide). Apagado, salen como siempre.
- **Los acuerdos pendientes, donde se mira al alumno.** La ficha rápida
  («Todas las áreas») y el análisis frente al grupo enseñan sus tutorías y,
  uno a uno, los acuerdos sin revisar, con la fecha y si están vencidos;
  cada uno abre su tutoría. La ficha del alumno también los lista.

## [2.8.0] — 2026-12-06

### Cambiado
- **Seguimiento y Tutorías son una sola entrada del menú.** «Seguimiento»
  abre un hub como el de «Exámenes y pruebas»: las cuatro miradas de las
  notas del área (por criterio, por competencia específica, competencias
  clave y por alumno), las tutorías, las sesiones de evaluación y los
  modelos de acta, y debajo los acuerdos pendientes y las próximas citas,
  con un botón que abre su tutoría. Dentro de cada sitio, «Seguimiento»
  vuelve al hub. Con el aspecto de siempre siguen las dos entradas.

### Añadido
- **«Preparar tutoría» desde las notas.** En Seguimiento → «Por alumno», cada
  fila lleva «Preparar tutoría»: eliges el modelo (el de tu centro, si lo
  tienes) y la tutoría nace con ese alumno y un borrador de sus puntos
  fuertes y débiles del trimestre, el mismo que propone la sesión de
  evaluación. Nada se guarda hasta que lo repases y pulses «Guardar».

## [2.7.0] — 2026-12-06

### Añadido
- **Una tutoría ya hecha puede pasar a otro modelo.** En el editor de la
  tutoría, «Cambiar modelo» la pasa al acta de tu centro (o a cualquier otro
  modelo): toma su maqueta y sus apartados y conserva todo lo escrito. Lo
  que no tiene apartado en el modelo nuevo se queda al final con su título,
  y se dice. Hasta ahora las tutorías anteriores al modelo del centro
  seguían saliendo con el acta de siempre.

## [2.6.0] — 2026-12-06

### Añadido
- **El acta de tu centro se sube tal cual, en .docx u .odt.** En Tutorías →
  «Modelos» → «Subir el acta de tu centro», la app lee el documento en el
  aparato y propone su modelo: título, campos de la cabecera (cuáles salen
  solos de la tutoría y cuáles se escriben), casillas, apartados, quién
  firma, la cabecera con los logos, el color y la tipografía. Se revisa y se
  corrige antes de guardar, y la misma pantalla sirve después para cambiar la
  maqueta de un modelo («Maqueta»). El documento no sale del aparato.

### Arreglado
- **«Importar modelo de centro» solo aceptaba el fichero de MiClase**
  (`.miclase-modelo.json`) y rechazaba el documento del centro sin explicar
  por qué. Ahora un `.pdf` o un `.doc` antiguo dicen qué hacer: guardarlo
  como `.docx` u `.odt`.

## [2.5.0] — 2026-12-06

### Añadido
- **Modelo de acta de tu centro, importable.** En Tutorías → «Modelos» se
  importa un fichero `.miclase-modelo.json` con el acta del centro: cabecera
  con su nombre y sus logos, título, campos propios («Lugar de reunión»,
  «Hora remate», «Ordinaria / Urxente»), los apartados y quién firma. La
  tutoría hecha con él pide esos campos y su acta sale con la maqueta del
  centro, en el idioma del modelo. El fichero se queda en el aparato: no va
  a ningún servidor. Un modelo propio se exporta para pasarlo a un compañero.
- **Xunta Sans en las actas de centro.** Un modelo puede pedir la tipografía
  oficial de la Xunta de Galicia y su acta sale con ella, también en el
  `.html` guardado. La app trae los cuatro ficheros oficiales sin modificar
  (Xunta Sans, NM type – Xunta de Galicia 2020; licencia CC BY-ND 4.0).
- **Acta de la sesión de evaluación.** En Tutorías hay un tipo nuevo,
  «Sesión de evaluación», de la clase entera: se elige la evaluación
  (inicial, 1.ª, 2.ª, 3.ª o final) y «Proponer borrador desde las notas»
  escribe la valoración del grupo (media y aprobados por área, cuántos
  alumnos dejan áreas sin superar) y la de cada alumno: áreas no superadas,
  sus criterios más flojos y áreas en las que destaca. Son las notas del
  boletín, sin IA; el borrador sale en el idioma del modelo y no pisa lo
  escrito sin preguntar. El acta lleva una fila por alumno, también con el
  modelo de un centro. **Hay que actualizar todos los aparatos antes de
  usarla**: uno sin actualizar no conoce este tipo de tutoría.

## [2.4.2] — 2026-12-04

### Arreglado
- **«Grabar» ya no se mueve al activarse.** En el grabador de vídeo, al llegar
  la imagen de la cámara la tarjeta de los botones bajaba más de cien píxeles,
  justo cuando «Grabar» se activaba: una pulsación en ese instante se perdía.
  El hueco de la imagen tiene ahora su altura desde el principio. Era también
  la causa de que la prueba del grabador fallase una de cada tres tandas.

### Cambiado
- **La tanda completa de pruebas se pasa una vez por despliegue, no cuatro.**
  La pasa GitHub en el PR. El gancho de subida pasa solo las rápidas (y nada
  al subir una etiqueta) y `desplegar.sh` no la repite si GitHub ya la pasó
  sobre el mismo código. `COMPLETA=1 git push` y `./desplegar.sh --completas`
  la fuerzan en el servidor.

## [2.4.1] — 2026-12-03

### Cambiado
- **El corrector a mano dice las dos notas de un examen repartido por
  unidades.** Cuando las preguntas de un examen son de unidades distintas, el
  corrector enseña, sobre 10, la nota de la unidad que se mira (la que va al
  cuaderno, con cuántas preguntas cuentan) y la del examen entero (la del
  papel del alumno). Antes solo salía la de la unidad, sin decir que lo era.
  No cambia lo que se guarda ni lo que cuenta.

## [2.4.0] — 2026-12-02

### Cambiado
- **Las evidencias vuelven a estar a mano al calificar.** El panel de la
  casilla lleva un botón «Evidencia» en la franja del instrumento, arriba, que
  abre el menú de foto, audio, vídeo y texto con lo ya guardado; antes estaba
  al final, plegado en «Más». Con las evidencias apagadas en el aparato, el
  menú lo dice y enlaza a donde se encienden.

### Añadido
- **Evidencias desde las pasadas de clase.** «Evaluar hoy», la pasada con
  rúbrica, la nota directa y la recuperación llevan «Evidencia» en la
  cabecera, junto a «Editar»: se elige al alumno y se le añade una foto, un
  audio o un vídeo con su texto, sin salir de la pasada.

## [2.3.0] — 2026-12-01

### Añadido
- **Exámenes duplicados y notas sin columna se resuelven desde su aviso.** Si
  dos aparatos crearon un examen cada uno en el mismo sitio, «Exámenes y
  pruebas» deja elegir con cuál te quedas (el otro va a tu banco) y el
  Calificador lo avisa. Las notas que cuentan sin columna llevan dos botones:
  volver a asignar el criterio o que dejen de contar.
- **«Importar backup» reconoce un paquete de sincronización**: en vez de «no
  es válido», dice qué es y lleva a Sincronizar → Recibir un paquete. También
  al recuperar notas de una copia.
- Junto al botón de la IA local (examen, planilla, rúbrica y semana) va un
  aviso de lo que el modelo no puede: cuánto lee, cuánto escribe y qué hacer
  si se queda corto.

### Arreglado
- **La IA local ya no se queda colgada en «Detener».** Tras detener una
  generación, la siguiente esperaba para siempre hasta recargar la página.
  «Detener» actúa al pulsar, y un texto que no cabe en el modelo se dice en
  castellano.

## [2.2.1] — 2026-12-01

### Arreglado
- **«Descargar MiClase (.zip)», en Instalar MiClase, llevaba a una página «no
  encontrado» de GitHub**: la versión descargable estaba hecha pero nunca se
  había publicado. Ahora se publica con cada versión, con el mismo número que
  la app, y se prueba con su lanzador antes de subirla. El despliegue avisa si
  falta y `npm run test:prod` lo comprueba.

### Mantenimiento
- Dependencias al día (16 actualizaciones menores y de parche, entre ellas
  `better-sqlite3`, `jose`, `vite` y `react-router-dom`). Nada cambia a la
  vista.

## [2.2.0] — 2026-11-30

### Añadido
- **«Qué evalúo → Por unidad» deja quitar y eliminar**: cada actividad y cada
  instrumento llevan «Quitar», que enseña lo que guardan y ofrece quitarlos
  solo de la unidad que se mira (las notas se conservan y las demás unidades
  no cambian) o eliminarlos del área entera, preguntando antes con cifras.
  Hasta ahora solo se podía desde «Pesos del área».

### Cambiado
- **Un examen cuenta para su instrumento, y con él para el área, con su
  propia nota**, no con la media de lo que reparte a sus criterios. Un examen
  de 9,07 que daba 9,87 · 9,48 · 9,23 a sus tres criterios (las preguntas «de
  todos» cuentan en cada uno) entraba en el área con 9,53; ahora entra con
  9,07. La nota de cada criterio y las competencias clave no cambian, y
  tampoco el área con la regla «por criterio».
  - **Pueden cambiar notas de área ya calculadas**, también las del trimestre
    en curso: unas décimas, en los exámenes que reparten por criterios.
  - Los exámenes ya corregidos reciben la nota de su examen al abrir la app y
    tras sincronizar, sin tocar ninguna nota. Si un examen se cambió después
    de corregir y no se recalculó, o una nota se tocó a mano, esa casilla
    sigue contando con la nota del criterio.
  - La columna del examen, «Todo el curso» por instrumento y «de dónde sale
    esta nota» enseñan y explican esa misma cuenta.
  - **Hay que actualizar todos los aparatos**: uno sin actualizar sigue
    calculando el área con la media de los criterios.

## [2.1.1] — 2026-11-30

### Arreglado
- **El panel de la casilla enseña la nota del examen, no la de un criterio**:
  con un examen que reparte por criterios, el recuadro grande daba la nota
  del criterio abierto (un 9,87) junto al nombre del examen (que tenía un
  9,07). Ahora da la del examen y dice aparte lo que cuenta en ese criterio.
  No cambia ninguna nota guardada.

## [2.1.0] — 2026-11-27

### Añadido
- **Permisos de cámara y micrófono en «Acerca de»**: dice cómo está cada uno
  en este aparato, deja volver a pedirlo y, si el aparato lo tiene bloqueado,
  explica dónde se cambia (la app no puede desbloquearlo por su cuenta).
- **Prompt de repaso** en el informe de una prueba: con lo que más falló el
  grupo, o lo que falló un alumno, monta el texto para pedir a una IA tareas
  de repaso o refuerzo. Lleva el examen y cifras, nunca nombres.
- En «Exámenes y pruebas», el acceso rápido a lo que queda por corregir abre
  también el **informe** de cada prueba.

### Cambiado
- **«Exámenes y pruebas» se ordena así**: primero las áreas, después los
  modelos y al final el acceso rápido a lo que queda por corregir.
- La fila de la versión, al pie del menú, dice **«Configuración»** con su
  icono, y debajo el número.

## [2.0.3] — 2026-11-26

### Arreglado
- **Corregir por cámara daba casi todas las preguntas por dudosas** en una
  foto real: el papel se comba y la lente deforma, y la app medía cada
  burbuja a milímetro y medio de donde estaba la tinta. Ahora busca la tinta
  alrededor de cada pregunta y mide ahí; los aros se pintan donde se mide.
- **En un examen que cuenta en varias unidades, el corrector por cámara no
  decía que la nota era solo de las preguntas de la unidad que se mira**: un
  8,75 con un fallo en 15 preguntas, o un 10 con cuatro. Ahora dice cuántas
  preguntas cuentan, marca las de otra unidad, enseña los aciertos del examen
  entero y, al guardar, la nota que queda en cada unidad. El cálculo y lo que
  se guarda no cambian.

## [2.0.2] — 2026-11-25

### Arreglado
- **En un diálogo no se podía deslizar con el cursor encima de algunos
  botones** (los niveles de la pasada con rúbrica, por ejemplo): el gesto se
  quedaba en el botón. Ahora desliza el diálogo esté donde esté el cursor.

## [2.0.1] — 2026-11-25

### Arreglado
- **La cámara de «Exámenes y pruebas» se quedaba en negro en el iPad**, con
  «Buscando código QR…» puesto y sin leer nada: la cámara se conectaba antes
  de que el recuadro del vídeo existiera. Ahora se monta primero, y si aun
  así no se pudiera conectar, se dice en vez de callar.
- En el iPad, la franja de colores de arriba ya no queda bajo el difuminado
  que iPadOS 26 pone junto a la hora y la batería.

## [2.0.0] — 2026-11-25

### Cambiado
- **El aspecto de MiClase es EDUmind-Lámina para todos**: papel, tinta y
  filete, marco nuevo con menú plegable y barra inferior en el móvil, hub de
  áreas para calificar y para los exámenes, sigla y color por área, notas en
  filete o relleno e iconos de línea en vez de emoji. Luis la probó en el iPad
  el 25/11/2026.
- **El aspecto de siempre se conserva**: «Acerca de» (la fila de la versión,
  al pie del menú) → Aspecto → «El de siempre». Se vuelve con «Cambiar al
  aspecto Lámina», al pie del menú. Es una preferencia de cada aparato.
- **Icono, pantalla de arranque y color de la barra del sistema nuevos**: el
  corro de clase sobre papel, con los Cinco Mundos desaturados y la clase en
  tinta. Una app ya instalada puede tardar en enseñar el icono nuevo, o pedir
  reinstalarla: depende del sistema.
- La tanda de pruebas pasa con Lámina; GitHub pasa además la del aspecto de
  siempre (`VITE_ASPECTO=clasico`).

## [1.14.0] — 2026-11-24

### Añadido
- Con Lámina encendida, una clase con **una sola área entra directa** al
  Calificador y a «Exámenes y pruebas»: el hub de áreas solo sale cuando hay
  entre qué elegir.
- Con Lámina encendida y sesión de EDUmind, el pie del menú dice «Conectado
  con EDUmind».

### Corregido
- Con Lámina encendida, Ctrl+B no plegaba ni desplegaba el menú.

## [1.13.0] — 2026-11-24

### Añadido
- Con Lámina encendida, **los emoji de toda la interfaz se ven como iconos de
  línea** de un solo color, iguales en todos los sistemas. Los dibuja una
  fuente propia (`EmojiLamina.woff`, 5 KB) que solo se usa con Lámina; con el
  aspecto de siempre no se descarga y los emoji siguen como estaban.
- Con Lámina encendida, las notas que cada diálogo pintaba por su cuenta
  (panel de la casilla, explicación de la nota, pasadas de clase, corrector)
  obedecen también a «filete o relleno», y desaparecen los fondos de blanco
  puro y las sombras que quedaban escritos en las pantallas.

## [1.12.0] — 2026-11-24

### Añadido
- Con Lámina encendida, el hub de «Exámenes y pruebas» lleva arriba la cola
  **«Por corregir»**: los exámenes de la clase a los que les faltan alumnos,
  con cuántos lleva corregidos cada uno y el botón «Corregir».
- Con Lámina encendida, cada sesión de Planificación lleva el color y la
  sigla de su área.

## [1.11.0] — 2026-11-24

### Añadido
- Con Lámina encendida, «Exámenes y pruebas» entra por un **hub de áreas** en
  vez de por pestañas: una casilla por área con su sigla, su color y cuántos
  exámenes tiene, y «Todas las áreas» para volver.
- Con Lámina encendida, las pestañas no se deslizan ni se cortan: las que no
  caben pasan enteras a «Más · N» y la elegida queda siempre a la vista.
- Con Lámina encendida, los desplegables que quedan se ven igual cerrados en
  todos los sistemas, y el aspa de cerrar un diálogo es un icono de línea.

## [1.10.0] — 2026-11-24

El interruptor, el marco y los iconos (fases 0 y 1 de Lámina) se desplegaron
ya el mismo día con la etiqueta 1.9.0, antes de que el paso de subir versión
estuviera en uso; se anotan aquí, que es donde quedaron escritos.

### Añadido
- Interruptor del aspecto Lámina, **apagado por defecto**: la app se ve igual
  que antes. Se enciende en un aparato abriendo la app con `?aspecto=lamina`
  y se apaga con `?aspecto=clasico`. Encendido, los colores, radios, sombras y
  tipografía pasan a papel, tinta y filete; el interior de cada pantalla se
  irá haciendo por fases hasta la 2.0.0.
- Familia de iconos propios, de línea y de un solo color, para sustituir a
  los emoji. Todavía no se usan en ninguna pantalla.
- Con Lámina encendida, **marco nuevo**: menú con iconos en tres formas
  (ancho, plegado con nombre corto y barra inferior con «Más» en el móvil),
  barra superior con la clase, el área y el trimestre en listas propias, y
  «Acerca de» con la versión, el idioma, el aspecto, la cuenta e «Instalar».
- Con Lámina encendida, botones, campos, tarjetas, diálogos, pestañas y
  títulos en papel, tinta y filete, y los avisos sin fondos pastel.
- Con Lámina encendida, la tabla del Calificador sobre papel y las **notas en
  filete o en relleno**, a elegir en «Acerca de» (filete por defecto).
- Con Lámina encendida, **hub de áreas**: el Calificador entra por una
  pantalla con todas las áreas de la clase, cada una con su sigla y su color,
  y «seguir donde lo dejaste». Dentro de un área, una franja de su color bajo
  la barra y la sigla en el selector. El color y la sigla de cada área se
  cambian en Mis clases → Áreas.

### Corregido
- Asistencia en el móvil: el pase de lista quedaba en una columna de 78 px y
  su contenido se salía de la pantalla. Ahora el historial y el pase de
  lista van uno debajo del otro.

## [1.9.0] — 2026-11-24

Primera versión numerada con este protocolo. Recoge lo que la app es hoy, tras
133 PR sin número: hasta aquí los `package.json` decían 0.1.0 y el pie del
menú, «v1.0» escrito a mano.

### Añadido
- La versión se lee del `package.json` al compilar y sale en el pie del menú.
- `npm run version:subir`, este registro y una prueba que falla si la versión
  no coincide en todos sus sitios o no tiene entrada aquí.
- `desplegar.sh` etiqueta cada versión publicada y no publica dos commits
  distintos con el mismo número.

### Lo que ya hacía la app
- **Local primero**: los datos de aula viven en el aparato; el servidor solo
  sirve el currículo y la cuenta. Sincronización entre aparatos por QR, por
  paquete (AirDrop, Quick Share) y copia automática en carpeta.
- **Calificador** por instrumento y por criterio, con unidades estancas,
  instrumentos y actividades, rúbricas, diario de evaluación, nota directa y
  «Todo el curso».
- **Exámenes y pruebas**: editor, planilla de corrección, test con hoja de
  respuestas y corrección por cámara, examen en varias unidades, informes de
  la prueba, del grupo y de un alumno.
- **Programación** desde el PDF de PROENS, leída en el aparato, y
  planificación semanal y mensual.
- **Atención a la diversidad**: adaptación curricular y refuerzo por alumno.
- **Competencias clave** por descriptor, con el currículo de 15 comunidades
  empaquetado en la app.
- **Seguimiento**, análisis de un alumno frente a su grupo, tutorías con actas,
  asistencia, plano de clase (AulaMap) y equipos.
- **Informes** en Lámina: boletines, informe individual, acta y competencias.
- **Castellano o galego** (fase 1: menú, Inicio, puesta en marcha e instalar)
  y versión descargable para usar sin instalar.
- Web instalable (PWA) y proyectos nativos de iOS y Android con Capacitor.
