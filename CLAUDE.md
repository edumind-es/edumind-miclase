# edumind_miclase — Contexto del proyecto

## Qué es
App EDUmind MiClase. **Local y sin servidor**: todos los datos de aula (clases, alumnado, calificaciones, asistencia, programación, rúbricas, evidencias) viven en el navegador del docente (IndexedDB vía Dexie). **Desde la 3.0.0 (12/12/2026) no hay backend**: un servidor web reparte ficheros —la app, con el currículo LOMLOE por comunidad autónoma dentro, y el modelo del traductor a galego— y la app no le envía nada. No hay cuenta, ni buzón, ni base de datos en el servidor. Frontend React/Vite + TypeScript. Sincronizar es entre aparatos: QR, paquete en fichero y copia en carpeta, cifrados de extremo a extremo.

## La idea central
La **programación manda**. Cada unidad decide con qué instrumento se evalúa cada
criterio (`criterio_instrumentos`). El calificador solo obedece: al pulsar una
casilla muestra el criterio, el instrumento que le toca y su rúbrica. Un criterio
sin instrumento sale rayado y explica cómo arreglarlo, en vez de dejar poner una
nota a ciegas.

## Arquitectura
edumind_miclase/
├── frontend/         ← React + Vite + TypeScript
│   ├── src/db/       ← localDb.ts (esquema Dexie v11) · queries.ts (única fuente de verdad)
│   │                   calculo.ts (notas ponderadas + perfil competencial)
│   │                   competenciasClave.ts (nivel por descriptor operativo y competencia clave)
│   │                   diario.ts (diario de evaluación: cómo varios registros dan una nota)
│   │                   sync.ts (E2E + fusión a tres bandas) · ids.ts (rangos por dispositivo)
│   │                   transporte.ts (interfaz) · transporteFichero.ts (paquete
│   │                   por AirDrop/Quick Share) · transporteDirecto.ts + enlaceDirecto.ts
│   │                   (sincronización entre dispositivos por WebRTC, sin servidor)
│   ├── src/contexto/ ← ClaseActiva.tsx (clase, área y trimestre en curso)
│   ├── src/programacion/ ← proens.ts: lector de programaciones de PROENS (Xunta) → unidades,
│   │                   criterios con mínimo e instrumento. Puro; se prueba con pruebas/fixtures/
│   │                   pdfTexto.ts (puro) + pdfNavegador.ts: el PDF → texto con columnas en el aparato (pdf.js)
│   ├── src/planificacion/ ← semanal.ts: lector del .md de la programación semanal (puro) ·
│   │                   casar.ts: área, unidad y criterios de la clase (puro) · exportar.ts: .md y lámina
│   ├── src/traductor/ ← castellano → galego en el aparato (Proxecto Nós): nos.ts (puro) · tutoria.ts (puro) · motor.ts · worker.ts
│   ├── src/api.ts    ← resuelve la URL del API (relativa en web, absoluta en nativo)
│   ├── src/informes/ ← lamina.ts (canon EDUmind) · datos.ts · documentos.ts · actaTutoria.ts
│   ├── public/fonts/ ← Outfit e IBM Plex Mono (OFL-1.1) para los informes
│   ├── public/aulamap/ ← AulaMap (© Juan José de Haro, AGPL v3 SOLO, con su permiso): el plano de clase
│   ├── src/nativo/   ← impresora.ts: plugin Impresora (PDF/AirPrint en iOS; iframe en web)
│   ├── src/utils/compartir.ts ← descargarFichero(): la ÚNICA salida de ficheros (web: descarga; nativo: hoja de compartir)
│   ├── capacitor.config.ts
│   ├── ios/          ← proyecto Xcode con Swift Package Manager (sin CocoaPods). Permisos y
│   │                   esquema de URL en App/App/Info.plist; plugins propios en
│   │                   App/CapApp-SPM/Sources/CapApp-SPM/ (ImpresoraPlugin, MiClaseViewController)
│   └── android/      ← proyecto Gradle (permisos en app/src/main/AndroidManifest.xml)
│   ├── src/curriculo/ ← ÚNICA puerta al currículo: fuente.ts (puro) + index.ts (carga y reserva)
│   └── public/curriculo/ ← el currículo empaquetado (generado en cada build; no se versiona)
├── curriculum/       ← currículum por CCAA; _estatal/ = descriptores y conexiones de los RD
├── traductor/        ← el modelo del traductor a galego (fuera del repositorio; lo coloca scripts/preparar_traductor.mjs y nginx lo sirve tal cual en /traductor/)
├── scripts/          ← parse_curriculum.py · extraer_estatal.py · generar_iconos.py (todos los iconos)
│                       lib/conexiones.js (competencia específica → descriptores operativos; puro; lo usa el empaquetado)
│                       empaquetar_curriculo.mjs (curriculum/ → frontend/public/curriculo/)
├── PRIVACIDAD.md     ← qué datos se tratan y qué ve el servidor
└── start-dev.sh      ← arranca backend (:3270) + frontend (:5173) juntos

## Invariantes que no se deben romper
- **No hay backend, y la app no le pide ni le manda nada a ningún servidor**
  (3.0.0, 12/12/2026; decisión de Luis: «la app es PWA y 100 % local salvo
  para servir modelos de IA autoinstalables» y no debe poder haber fugas por
  errores de construcción). Se retiraron el buzón (`transporteServidor`,
  `SyncAutomatica`, `db/buzon.ts` y las funciones `sincronizar`,
  `consultarEstado`, `iniciarSincronizacion`, `desbloquear`,
  `publicarContrasenaEnBuzon`, `contrasenaDistintaDelBuzon` de `sync.ts`), la
  cuenta (`auth/AuthProvider`, `pages/Auth/CallbackPage`, las cabeceras de
  sesión), la reserva del currículo (`curriculo/index.ts` solo lee el
  paquete) y la del PDF de PROENS (si el aparato no lo lee, se dice y no se
  envía). El directorio `backend/` ya no existe. **Lo único que la app pide
  a la red son ficheros fijos**: los suyos y, con la ayuda de traducción
  encendida, `/traductor/manifiesto.json` y los ficheros que nombra
  (`traductor/motor.ts`, `RUTA_TRADUCTOR`; la app valida nombres, tamaños y
  huellas, y la respuesta de una SPA —un HTML con 200— no vale como
  manifiesto). `sync-directo.test.mjs` y `emparejar-ui.test.mjs` fallan con
  una sola petición a `/api/`; `traductor-ficheros.test.mjs` vigila el
  manifiesto. **Un `fetch` nuevo a una ruta que no sea un fichero fijo es un
  error.** Todo lo que más abajo habla del buzón, de la cuenta, de
  `MICLASE_BUZON`, de `routes/…` o de reiniciar el backend es historia: se
  conserva porque explica decisiones, no porque siga existiendo. Las PWA
  anteriores a la 3.0.0 preguntan `/api/sync/disponible` y un 404 lo toman
  por «buzón abierto»: el servidor web tiene que seguir contestando
  `{"abierto":false}` con un fichero fijo.
- **Ids por rango de dispositivo** (`db/ids.ts`): nunca usar el autoincremento de
  Dexie para crear registros. Todo alta pasa por `nuevo()` en `queries.ts`, que
  asigna `id`, `updated_at` y `deleted_at`. Sin esto, dos dispositivos que
  sincronizan se pisan las claves foráneas.
- **Borrado lógico**: se marca `deleted_at`, no se borra la fila. Un borrado
  físico es invisible para el merge y reaparecería en el siguiente sync. Toda
  lectura debe filtrar con `vivos()`.
- **Las notas se ponderan en `calculo.ts`**, no en las pantallas. Peso de
  instrumento → nota de criterio; después la nota del área según
  `Asignatura.regla_area` (sin índice; `REGLAS_AREA`, `normalizarReglaArea`):
  **por instrumento** (por defecto: cada familia vale la media de sus
  criterios con nota —un examen entra con su propia nota, ver más abajo— y
  el área pondera las familias por su peso, el 80/20 de
  PROENS; `NotaArea.instrumentos` lo desglosa) o **por criterio** (media de
  los criterios por su peso, con el instrumento pesando solo dentro de cada
  criterio). Luego pesos de trimestre → nota final. La regla se elige en la
  pestaña «Nota final» (`[data-regla-area]`) y `ExplicacionNota` la nombra.
  Por criterio era lo único que había: con 5 criterios de examen y 20 de
  tabla, los 15 que solo evalúa la tabla entraban enteros y el 80/20 no se
  cumplía; Luis lo vio en el iPad (nov 2026) y decidió el cambio. La nota de
  cada criterio y las competencias clave no dependen de la regla. Un
  trimestre sin datos no cuenta como cero, ni un instrumento sin nota.
- **Cambiar la programación no borra calificaciones.** Retirar un instrumento de
  un criterio conserva las notas ya puestas.
- **Toda llamada al API pasa por `api()` de `src/api.ts`.** Una ruta relativa
  fija funciona en la web pero en el contenedor nativo apunta al propio
  contenedor, no al servidor.
- **`sync.ts` no sabe dónde viven los sobres.** Todo el diálogo con el exterior
  pasa por la interfaz `Transporte` (`db/transporte.ts`). Hay dos: el buzón del
  servidor y el enlace directo entre dispositivos. Meter una llamada `fetch`
  dentro de `sync.ts` rompería el enlace directo, que no tiene servidor al que
  llamar.
- **Hay tres caminos para los sobres, y ninguno es obligatorio**: el buzón del
  servidor, el enlace directo por QR (misma wifi) y un paquete en un fichero
  (`transporteFichero.ts`), que sale por la hoja de compartir del sistema
  —AirDrop, Quick Share— y es el único que no depende de la red del centro.
  El de fichero son **dos** transportes, escritura y lectura, a propósito:
  uno solo movería el cursor del lado equivocado, dando por enviado lo que
  solo se ha recibido.
- **En el enlace directo, callar no es haberse ido.** Los dos aparatos no
  arrancan a la vez —uno empieza al leer el QR y el otro está escribiendo la
  contraseña—, así que el transporte late cada pocos segundos desde que se
  abre la sesión y solo abandona tras un minuto de silencio *absoluto*. Medir
  inactividad en vez de silencio ya rompió la sincronización una vez. Y al
  terminar se manda `adios` y se espera el del otro: colgar a secas corta al
  que aún está escribiendo.
- **El buzón se puede cerrar por configuración, y está abierto por defecto.**
  `MICLASE_BUZON=cerrado` (`backend/src/config.js`, `BUZON_ABIERTO`) hace que
  `/api/sync/disponible` (público) diga `{abierto:false}` y que todo lo demás
  de `/api/sync` responda 410 `BUZON_CERRADO`, salvo `DELETE /` con sesión
  (supresión). La app lo pregunta en `AuthProvider` (`db/buzon.ts`): sin
  buzón no ofrece la cuenta ni restaura la sesión, así que todo lo que pide
  `modo === 'authentik'` se queda quieto, y Sincronizar enseña
  `[data-buzon-cerrado]`. La respuesta se recuerda en
  `miclase.buzon.cerrado` para que `diagnostico()` de la copia no cuente el
  buzón. Un servidor sin la ruta (404) cuenta como abierto. No se toca
  `routes/auth.js`. Decisión de Luis (oct 2026): el buzón es un añadido, la
  app es local. **Cerrado en producción desde el 1/11/2026**, vaciado antes
  sobre una copia (DESPLIEGUE.md, «Cerrar el buzón»).
- **Cada transporte lleva sus propios cursores.** Lo ya subido al buzón no es lo
  ya pasado a la tablet: compartir cursor daría por enviado por un camino lo que
  se envió por el otro. El buzón conserva los nombres de clave de siempre.
- **Por QR y por paquete los datos van siempre enteros** (`TABLAS_DATOS`,
  `kDesde: null`), y quien recibe descarta lo que ya tiene. El cursor es de cada
  camino, no de cada aparato: lo que recibió el Mac mini se daba por enviado y no
  le llegaba al MacBook, y lo recibido de un tercero, con su fecha, quedaba
  detrás del cursor. Quitarlo exige que nada viejo pise lo nuevo: ver la regla
  siguiente. **Las evidencias no**: el iPad de Luis ocupa 812 MB, y montar eso en
  un paquete agotaría su memoria. Por QR se pregunta al otro cuáles le faltan
  (`inventarioDelOtro`); en un paquete van las posteriores al anterior (el cursor
  `sync_push_desde:carpeta` ya solo cuenta evidencias) y el docente puede pedir
  todas (`todasLasEvidencias`, con `confirm`). El buzón y la copia en carpeta
  siguen por cursor, y lo recibido baja el de la copia (`incluirEnLaCopia`): si
  no, las notas del iPad llegaban al Mac pero no a su carpeta.
- **Una evidencia borrada no guarda su contenido.** `eliminarEvidencia` y
  `sinContenidoSiBorrada` dejan un blob vacío (la fila sigue: el borrado tiene
  que viajar) y `aSobre` la manda sin él. Lo borrado antes se vacía con
  `liberarEvidenciasBorradas`, que el desglose ofrece con `confirm`.
- **Qué ocupa cada cosa lo dice `db/almacen.ts`** (puro) en
  `AlmacenamientoLocal` (`[data-almacen-desglose]`). La copia de seguridad sale
  por defecto **sin evidencias** (`exportarDatos(…, { sinEvidencias })`, con
  `sin_evidencias: true` como primer campo; `esCopiaSinEvidencias`) e
  `importarDatos` conserva entonces las del aparato: si las borrase, restaurar
  una copia ligera se llevaría todos los vídeos. Las copias descargadas y los
  paquetes enviados cuentan para el aviso (`registrarCopiaEnFichero`).
- **El vídeo se graba en la app a calidad reducida** (`GrabadorVideo`: 720p,
  1 Mbps, unos 7,5 MB por minuto), porque la cámara del sistema pasaba del tope
  de sincronización (`LIMITE_EVIDENCIA_SINC`) en segundos. La cámara del sistema
  sigue como alternativa dentro del grabador y si no hay `MediaRecorder`. En
  `e2e.test.mjs` se prueba con cámara de mentira de Chromium; en Safari real, no.
  Comprimir los vídeos ya guardados está pendiente (necesita una librería).
- **Nada viejo pisa una nota.** `fusionarTresBandas` no aplica lo anterior a la
  base (`obsoleto`): «solo lo cambió el remoto» no distingue una edición de una
  versión vieja, y un Mac atrasado devolvía el 9 del iPad a su 5, con el sello
  del 9. Y en `calificaciones` una nota editada gana al borrado
  (`notaGanaAlBorrado`): esos borrados los hace casi siempre
  `reconciliarDuplicados`, y la nota nueva quedaba en una fila retirada. El
  recibo del enlace directo no es terreno común (`aceptados: []`): dejaba la
  base igual a lo local. Se prueba en `sync-varios-aparatos.test.mjs`, con tres
  aparatos. Nació de que las notas de Lingua galega del iPad no llegaban a los
  Macs (nov 2026).
- **Antes de pasar nada por el enlace directo se comparan las contraseñas**
  (`compararContrasenaConElOtro`, por la sal). Dos aparatos con contraseñas
  creadas por separado no pueden abrir nada del otro, y sin la comprobación
  «sincronizaban» sin error y después ya no mandaban nada. La contraseña la
  crea solo el anfitrión (quien invita); el invitado la comprueba contra él.
  Unificar (`unificarContrasena…`) reinicia los cursores sin servidor
  (`reenviarTodoSinServidor`), porque lo enviado con la clave vieja nunca se aplicó.
- **La copia automática es un paquete de AirDrop escrito en una carpeta**
  (`db/copia.ts`, formato puro en `db/copiaFormato.ts`, destinos en
  `db/destinoCopia.ts`). Mismo `PaqueteSync`, misma contraseña, cursor propio
  (`'copia'`): un fichero por tanda con nombre que ordena por fecha
  (`nombreFicheroCopia`) y un manifiesto con sal y verificador. Restaurar
  (`restaurarDesdeCopia`) aplica los paquetes en orden con `aplicarPaquete(…,
  { restaurar: true })`, el único caso en que un aparato acepta sus propios
  paquetes, y después sella el cursor de copia para no reescribir lo
  restaurado. El temporizador (`CopiaAutomatica`) no puede pedir el permiso
  de la carpeta —el navegador exige un clic—: si caducó, calla y la tarjeta
  de Sincronizar lo dice. El aviso de Inicio (`AvisoCopia`, `diagnosticoCopia`)
  cuenta el buzón como copia solo con la sincronización automática activa.
- **Escribir un paquete no es entregarlo.** El transporte de fichero no da nada
  por «aceptado» (sin terreno común para la fusión) y `empaquetarParaOtroDispositivo`
  devuelve `deshacer()` para cuando la hoja de compartir se cancela.
- **Nada de sincronizar se queda callado.** Cada acción termina diciendo qué ha
  pasado, también cuando no ha pasado nada; los sobres que no se pueden
  descifrar se cuentan en `sinDescifrar` y se explican como «otra contraseña»;
  los fallos de conexión traen diagnóstico (direcciones ofrecidas, estado ICE).
- **La sal y el verificador viven también en el dispositivo**, no solo en el
  buzón. Y al revés: quien estrenó la contraseña sin buzón y luego conecta su
  cuenta la **publica** con `publicarContrasenaEnBuzon` (misma sal, mismo
  verificador), nunca crea otra; hasta entonces ni la pantalla ni
  `SyncAutomatica` sincronizan contra un buzón sin configurar (`iniciado`). Si solo estuvieran en el servidor, un aparato nuevo no podría
  desbloquear sin él y el enlace directo no serviría de nada.
- **La versión local que una fusión supera se recuerda, y no se acepta de
  vuelta** (test de estrés, dic 2026; `sync-varios-aparatos.test.mjs`, paso 9;
  `fusion.test.ts`, 12 y 13). Un aparato cambia una nota y el otro, después,
  vuelve a guardar la que ya tenía: la fusión toma el único cambio de verdad,
  pero el otro aparato, sin base común (QR, paquete), adoptaba a la vez la
  versión local por ser más reciente y luego la devolvía; cada uno se quedaba
  con la del otro en cada sincronización, sin fin. `sync_base` guarda en
  `fundido` (sin índice ni esquema) la versión local que quedó atrás y
  `esEcoDeLoFundido` descarta lo recibido si es esa misma, tal cual. Y el
  resultado de una fusión que cambia una versión local MÁS RECIENTE que la
  recibida lleva sello nuevo (`superaLoLocal`): con el sello local habría dos
  contenidos distintos con la misma fecha y ninguno sustituiría al otro. Por
  QR, con los dos enviando a la vez, quedan iguales a la SEGUNDA
  sincronización, no a la primera.
- **`saveCalificaciones` solo guarda notas de 0 a 10 (o ninguna) en los
  trimestres 1, 2 y 3**: lanza un error con cualquier otra cosa, y
  `calcularNotaArea` ignora una nota que no sea un número finito (puede llegar
  rota por una copia o por otro aparato). Con un NaN la nota del área era NaN.
- **`materializarDiario` lee por el índice de la casilla**, acotado al alumno y
  al instrumento (`Dexie.minKey`/`maxKey`): `reconciliarDiario` corre tras cada
  sincronización que aplica algo y leyendo todas las notas del instrumento en
  cada llamada tardaba minutos con un curso entero.
- **Las notas de una unidad eliminada se avisan y se resuelven**
  (`unidad-borrada-ui.test.mjs`). `eliminarUnidad` sigue sin borrar notas —y
  siguen contando—, pero «Todo el curso» no las daba por «sin columna» si otra
  unidad asignaba ese criterio al instrumento. El diálogo de borrar dice
  cifras (`contarDatosDeUnidad`); el Calificador las avisa tras el contador
  (`[data-unidades-borradas]`, `unidadesBorradasConNotas`) con «Recuperar la
  unidad» (`[data-unidad-borrada-recuperar]`, `recuperarUnidad`: vuelve con lo
  que se retiró con su mismo sello de borrado) y «Que dejen de contar»
  (`[data-unidad-borrada-quitar]`, `dejarDeContarUnidadBorrada`, con
  `confirmar`): cada nota queda viva, sin `valor`, como fantasma
  (`MOTIVO_UNIDAD_ELIMINADA`), y sus registros del diario se retiran. Textos en
  `i18n/textos.ts` (`unidadBorrada.*`).
- **Auditoría integral de dic 2026: lo que cambió y no hay que deshacer**
  (`auditoria-ui.test.mjs`). (1) `importarDatos` BORRA antes de escribir, así
  que solo acepta una copia sin cifrar: rechaza lo que traiga `formato`,
  `sobres`, `salt`, `datos` o `iv`, o no traiga `grupos`, `alumnos` y
  `calificaciones` como listas; una nota ilegible entra sin valor. (2) En
  `saveCalificaciones`, `observacion: undefined` es «no la toques» y `null` es
  «bórrala»: quien no quiera tocarla NO la manda (antes `null` la conservaba y
  no se podía borrar). `copiarNotasACriterios` con `desde_alumno_id` no copia
  la observación. (3) El tope `LIMITE_SOBRE` es del buzón y del QR: `empujar`
  no lo aplica a los ficheros (`canal.id` 'carpeta' o 'copia'), y
  `LIMITE_EVIDENCIA_SINC` cuenta ×16/9 (base64 de un cifrado que ya lleva
  base64). `hacerCopia` guarda en `copia_error` lo que no entró. (4) `traer`
  rechaza una `tabla` que no esté en `TABLAS_SINC`. (5) `eliminarUnidad` solo
  sella lo vivo, en transacción. (6) Una fila de `calificaciones` retirada
  que se reutiliza empieza de cero (`previa`), y una fila de
  `criterio_instrumentos` que revive pierde `vinculado` y `peso_criterio`.
  (7) `pages/Planificacion/curriculo.ts` usa `@/curriculo`. La nota directa de un instrumento con actividades se decidió después
  (12/12/2026): pesa como la media de sus actividades, y «Revisar mis datos»
  avisa de dónde hay (`notaDirectaConActividades`).
- **Suprimir a un alumno es vaciar, no solo marcar** (12/12/2026;
  `suprimirAlumno` y `contarDatosDeAlumno` en `queries.ts`;
  `suprimir-alumno-ui.test.mjs`, con dos aparatos). `eliminarAlumno` sigue
  siendo la BAJA (`activo: 0`, todo se conserva). `suprimirAlumno` deja cada
  fila suya —ficha, `grupo_alumnos`, notas, diario, evidencias, medidas,
  asistencia, asientos— con `deleted_at` Y sin contenido, porque el borrado
  lógico conserva los campos y seguían en el aparato y en cada copia. De lo
  que es de varios solo sale su id: tutorías compartidas (se cuentan y se
  avisa: el texto lo revisa el docente), valoraciones de sesiones de
  evaluación, equipos y pares de sus compañeros; la tutoría solo suya se
  vacía. **La base de la fusión de esas filas pasa a ser la fila vacía, no se
  borra**: sin base, una nota antigua recibida después «gana al borrado»
  (`fusionar` sin base) y volvería; con la fila vacía como base, lo anterior
  llega como obsoleto. Botón `[data-alumno-suprimir]` en `EditarAlumno`, con
  `confirmar` (cifras, `peligro`); textos `suprimir.*`. No alcanza a copias y
  paquetes ya exportados, y lo dice. Una tabla nueva con `alumno_id` o con
  texto de un alumno hay que añadirla ahí.
- **«Revisar mis datos» mira en el aparato y su informe no lleva datos
  personales** (dic 2026; `db/revisionDatos.ts`, puro; `revision-datos.test.ts`
  y `revisar-datos-ui.test.mjs`). Son las comprobaciones del test de estrés
  (`COMPROBACIONES`, cada una `error` o `aviso` en `GRAVEDAD`) sobre las tablas
  tal como están en IndexedDB, menos las evidencias (`revisarMisDatos` en
  `queries.ts`). Solo lee: cada hallazgo dice dónde se resuelve, no arregla
  nada. Decisión de Luis: revisar sus datos reales sin que salgan del aparato
  (RGPD). **Un `Hallazgo` lleva recuento, tabla e ids de fila, nunca nombres,
  notas ni texto del docente**, y `informeDeRevision` tampoco: la prueba pura
  falla si se cuela alguno; quien añada una comprobación mantiene esa regla.
  Se abre desde el diálogo de copia de seguridad (`[data-revisar-abrir]` →
  `RevisarDatos`, `[data-revisar-datos]` con `data-revision-estado` =
  revisando · limpio · hallazgos · fallo; `[data-revision-hallazgo="<comprobación>"]`
  con `data-gravedad` y `data-cuantos`, `[data-revision-otra-vez]`,
  `[data-revision-copiar]`, `[data-revision-ver-texto]`,
  `[data-revision-informe]`). Un alumno dado de baja no es «ajeno», los
  exámenes del banco no son repetidos ni huérfanos y el cajón `SIN_UNIDAD` no
  es «sin columna». Textos en `i18n/textos.ts` (`revision.*`).
- **Borrar una clase retira a su alumnado sin otra clase y las medidas de sus
  áreas.** Los alumnos quedaban vivos sin pantalla que los enseñara y viajaban
  en copias y paquetes.
- **La fusión de sincronización mantiene su base.** `sync_base` guarda la
  última versión común de cada registro; sin ella el merge cae al
  last-write-wins y se pierden cambios simultáneos en campos distintos.
- **Los topes de tamaño salen todos de `db/limites.ts`.** El que manda es
  `LIMITE_SOBRE` (8 MB), que es lo que rechaza el servidor por registro; el
  aviso al capturar (~5,5 MB) se deriva de ahí contando lo que infla base64.
  No inventar cifras nuevas en otro fichero: eso ya pasó y dejó seis topes
  incoherentes.
- **Una evidencia que no puede viajar se dice, no se pierde.** El cursor de
  envío solo avanza con lo que el servidor confirma, y lo que no cabe queda en
  cuarentena y se lista en la pantalla de sincronización.
- **El escaneo de QR necesita los dos motores.** `BarcodeDetector` no existe en
  WKWebView ni en Safari: sin el decodificador de reserva de `utils/lectorQR.ts`
  la función estrella desaparece justo en el iPad.
- **La clase activa es una sola y vive en `contexto/ClaseActiva`.** Ninguna
  pantalla monta su propio selector de grupo ni guarda su propio `grupo_id`:
  eso ya pasó y dejó cinco selectores independientes, de modo que elegir la
  clase en Evaluación no cambiaba nada en Asistencia y abrir la app desde el
  icono aterrizaba sin ninguna. Los enlaces con `?grupo_id=` (los QR de mesa ya
  impresos) entran por `useParametrosClase`, que fija el contexto y limpia la
  URL. El trimestre no se persiste entre sesiones a propósito: heredar el de
  diciembre en enero metería las notas nuevas en el trimestre equivocado.
- **El PDF de PROENS se lee en el aparato.** `pdfNavegador.ts` abre el PDF
  con pdf.js (build `legacy`, worker servido por la app, cargado a demanda) y
  `pdfTexto.ts` (puro) coloca cada trozo en su línea y su columna imitando
  `pdftotext -layout`: descarta el texto girado (la marca de agua),
  cuenta columnas desde el margen del documento y usa un ancho de carácter
  reducido (`FACTOR_PASO`). `proens-navegador.test.ts` exige el mismo
  resultado de `parsearProens` que con pdftotext en los dos PDF de
  `fixtures/`, campo a campo. El servidor (`routes/programacion.js`) queda
  como reserva y `ImportarProens` solo lo usa si la lectura en el aparato no
  da ninguna unidad **y** el docente acepta el `confirm` que dice que el PDF
  sale del dispositivo; `proens-ui.test.mjs` comprueba que no hay petición.
- **El lector de PROENS trabaja por columnas, no por líneas.** El texto llega
  de `pdftotext -layout` (o de `pdfTexto.ts`, que lo imita) y las posiciones de las cabeceras («Mínimos de
  consecución», «IA», «%») son lo que separa el criterio de su mínimo y lo
  que permite saber qué criterios cubre una celda combinada de instrumento
  (va centrada en su bloque y no se repite si salta de página). Normalizar
  espacios antes de parsear lo rompe todo. El fixture se regenera con
  `pruebas/lib/proens_gemelo.py`; el PDF real de Luis aún no ha pasado por él.
- **Un PDF de PROENS de otro curso, etapa o área pregunta antes de
  importarse** (`ImportarProens.aplicar`, con `confirmar` y «Importar de
  todos modos»): el aviso de arriba no bastaba, porque los criterios se casan
  solo por el número (CA→CE) con el currículo de la clase.
- **Física y Química de Galicia (ESO) lleva OBJ5 y OBJ6 añadidos a mano** en
  los tres JSON: la matriz de origen traía criterios que los nombraban pero
  no las competencias. Van con el texto del RD 217/2022 y sin descriptores
  propios, así que su conexión sale como `estatal` (`meta.nota` lo dice). Si
  se regenera el JSON desde la matriz, hay que volver a añadirlos.
- **La tabla `rubricas` guarda tres cosas.** La rúbrica de un instrumento, las
  copias del banco del docente (`instrumento_id = INSTRUMENTO_BANCO`, que no
  cuelgan de ningún instrumento y sobreviven al borrado de la clase) y las
  definiciones de prueba escrita (`tipo: 'prueba'`, una por instrumento y
  unidad, o general con `unidad_id` null). Comparten tabla para sincronizarse
  sin tocar el esquema ni el servidor. Toda consulta de rúbricas filtra con
  `esRubrica`: sin él, un examen se abriría como una rúbrica vacía.
- **El banco de pruebas es el banco de rúbricas con `tipo: 'prueba'`.** Un
  examen del banco es una fila de `rubricas` con `instrumento_id =
  INSTRUMENTO_BANCO`, `tipo: 'prueba'` y `prueba_json` (`getBancoPruebas`,
  `guardarPruebaEnBanco`, `eliminarPruebaDelBanco`), con `area` y `nivel` de
  origen; `esRubrica` lo aparta de todo lo de rúbricas y `listarPruebas` lo
  ignora porque no cuelga de ningún instrumento vivo. Se elige y se guarda
  desde `PruebaEditor` (`BancoPruebas`, `[data-banco-pruebas]`), que es
  adonde llegan todos los caminos para definir un examen; sin examen propio y
  con alguno en el banco, el editor abre con el banco a la vista. Elegir uno
  es una **copia** al instrumento y unidad del editor, nunca un enlace, y las
  preguntas con un criterio que el instrumento no evalúa quedan en «Todos».
  Borrar un instrumento, un área o una clase deja una copia del examen en el
  banco (`conservarRubricasEnBanco`), igual que las rúbricas; el mismo examen
  en varios sitios sale una vez, por firma (`firmaPrueba`).
- **La réplica a criterios vinculados vive en `saveCalificaciones`**, no en las
  pantallas: es el único sitio por el que pasan las notas (panel de celda,
  evaluación rápida, QR). Quién va con quién lo decide `db/vinculos.ts`,
  dentro de la unidad que se califica: desde la v7 la casilla lleva la
  unidad en la clave y un vínculo de una unidad no arrastra a otra (antes se
  cerraba por transitividad entre unidades, porque la clave no la llevaba).
  Copiar notas y corregir un examen escriben con `sinVinculos`: su reparto
  ya está decidido. Nada se replica sin que el docente lo haya pedido.
- **«Copiar nota» tiene tres alcances y ninguno se da por supuesto**: la nota
  del alumno a sus otros criterios; la misma nota de ese alumno a toda la clase
  (`desde_alumno_id`), que es lo que un docente entiende por «a toda la clase»;
  y la nota que cada alumno tenga en el criterio a sus otras columnas. Antes
  solo existían la primera y la tercera, y la tercera se llamaba «toda la
  clase»: Luis la pulsó esperando la segunda.
- **El Calificador tiene dos vistas de los mismos datos** (`EvaluacionPage`):
  por criterio (la matriz LOMLOE) y por instrumento (`MatrizInstrumentos`, una
  columna por examen, cuaderno o billete de salida con los criterios que cubre).
  Ninguna guarda nada por su cuenta: las dos abren `CeldaEvaluacion`, con
  `enfoque` distinto, y «Evaluar hoy» (`SesionInstrumento`) escribe solo por
  `anadirRegistro`/`editarRegistro`/`borrarRegistro` del diario. Un alumno tiene
  un solo registro por instrumento y día desde esa pantalla: cambiar de botón
  edita, repetirlo borra. La vista elegida se recuerda en `localStorage`
  porque es una comodidad del aparato, no un dato.
- **Con rúbrica completa, la pasada de clase es con la rúbrica.** Si el
  instrumento tiene niveles e indicadores, `SesionInstrumento` abre
  `SesionRubrica` en vez del diario: la rúbrica entera arriba y una fila por
  alumno con sus niveles (uno en la fila marca todos los indicadores; «por
  indicador» afina). Guarda `calificaciones` con `niveles_rubrica` en todos
  los criterios del instrumento, con `sinVinculos`, como el panel de la
  casilla; no escribe en el diario, porque una rúbrica no es una observación
  fechada. Luis abrió «Evaluar hoy» en una rúbrica y se encontró una escala.
- **Desde la vista por instrumento, la nota va a todos los criterios del
  instrumento.** La casilla es «el alumno con el cuaderno» y enseña la media de
  los treinta criterios que cubre: una nota en uno solo no movía la media y
  parecía no guardarse (le pasó a Luis tras copiar una nota a toda la columna).
  `CeldaEvaluacion` con `enfoque: 'instrumento'` escribe en todos
  (`destinosNota`, `sinVinculos`) y ofrece «solo este criterio»
  (`[data-alcance-toggle]`) como excepción; la observación sigue siendo del
  criterio. Por criterio nada cambia.
- **«Todo el curso» es un resumen de solo lectura con los tres trimestres a
  la vez** (`ResumenCurso.tsx`, datos de `getResumenCurso`). El selector de
  trimestre de la barra no manda ahí —manda en las unidades—: cada criterio
  lleva 1T · 2T · 3T · Final con `calcularNotaArea` (`criterios[].trimestres`
  y `.final`, lo mismo que el boletín) y la vista por instrumento es por
  FAMILIA (instrumentos de primer nivel) y trimestre, con los hijos plegados
  dentro (`[data-familia-th]` los despliega) y la nota del área al final.
  Decisión de Luis: en el resumen solo trimestres, nunca unidades, que ya
  tienen su pestaña; cada unidad cuenta igual en la media del trimestre
  (`fundirUnidades`) y después pesan instrumento y familia. Nada se calcula
  en la pantalla: la vista por familia promedia las notas virtuales que ya
  funde `getMatrizEvaluacion` (`db/resumenCurso.ts`, puro). Pulsar una
  casilla (`[data-celda-resumen]`, con `data-criterio` o `data-instrumento` y
  `data-trimestre` 1·2·3·final) abre `ExplicacionNota` con ese trimestre, o
  la final con `trimestre: null`, nunca `CeldaEvaluacion`: la ficha desgrana
  unidad → instrumento → familia, nombra la unidad de cada nota y lleva la
  regla a la vista (`[data-explicacion-regla]`). Arranca plegado por
  competencia con su propio recuerdo (`miclase.calificador.plegadas`, clave
  `<área>:curso`; sin elección, todas) porque quince criterios por cuatro
  columnas no caben en un iPad; `[data-plegar-todas]` alterna. Las pruebas
  que quieran calificar pulsan antes una pestaña de unidad (`.tab-unidad` a
  partir de la segunda); las que miren un criterio del resumen despliegan
  antes.
- **Las cabeceras de la matriz por instrumento salen plegadas**: nombre y
  botón de calificar (en un test con clave, también «Corregir por cámara»,
  que es calificar). Tipo, peso, criterios, «Imprimir test» y «Pegar columna»
  están tras `[data-cabeceras-toggle]` (`miclase.calificador.cabeceras`);
  siguen en el DOM pero sin sitio, así que una prueba que pulse «Pegar
  columna» o «Imprimir test» despliega antes.
- **Lo que trae PROENS son familias, no instrumentos.** «Proba escrita» 80 %
  y «Táboa de indicadores» 20 % agrupan lo que el docente hace de verdad: el
  examen de cada unidad, el billete de salida, speaking, listening. Un hijo
  es un `Instrumento` con `familia_id` (sin índice), tipo y color propios, un
  **subconjunto** de los criterios de su familia en cada unidad
  (`fijarCriteriosDeHijo` lo comprueba y falla si se sale) y un `peso`
  relativo DENTRO de la familia. El cálculo normaliza por la suma, así que
  el número guardado da igual; lo que se ENSEÑA es siempre el porcentaje
  (`porcentajesEnFamilia`, resuelto una vez en `CeldaInstrumento.pct_familia`
  con todos los hermanos) y el gestor lo deja escribir directo: fijar el 60 %
  a uno reparte el 40 % entre los demás guardando su proporción
  (`pesosAlFijarPorcentaje`) y desde entonces lo guardado son porcentajes.
  Un hijo nuevo entra con el peso medio de sus hermanos. Luis veía «peso 1»
  y lo leía como 1 %. La familia entra en el área con su peso de siempre. La fusión vive en `fundirHijosEnFamilias`
  (`calculo.ts`) y la usan tanto `calcularNotaArea` como la matriz: una nota
  directa de la familia (anterior a tener hijos) cuenta como un hijo más, con
  el peso MEDIO de las actividades que reparten nota (`pesoDirectoEnFamilia`,
  `recuperacion.ts`; hasta la 2.18.1 era un 1 fijo y con actividades en
  50 · 50 no contaba casi nada: decisión de Luis, 12/12/2026), y un hijo sin familia viva cuenta como instrumento suelto. Las
  notas y el diario se guardan con el id del hijo; la nota de la familia en
  la matriz es **virtual** (`Calificacion.virtual`, sin `id`, nunca se
  guarda). Las familias son lo único que suma el 100 % del gestor
  (`getFamilias`); borrar una familia se lleva a sus hijos. En la matriz,
  `porCriterio` trae a los hijos con `familia_id` y aparta a la familia en
  cuanto un hijo evalúa el criterio: se califica con el hijo y la familia
  resume. La misma regla aplica la evaluación rápida.
- **El primer hijo de una familia con notas propias pregunta antes de dejarla
  sin columna.** En cuanto hay un hijo la familia solo resume, y lo que se
  calificó directamente con ella sigue contando (fundido con peso 1) pero
  desaparece como columna: Luis tenía «Proba escrita - express repaso»
  calificada, creó dentro «Prueba escrita - oficial» y esperaba dos
  columnas. `FamiliaHijos` (añadir a mano y asistente) consulta
  `datosDirectosDeFamilia` antes del PRIMER hijo y, si hay notas, diario,
  examen o rúbrica, abre `ConvertirFamilia`: convertir lo que ya hay en un
  hijo con el nombre, tipo, agregación y color de la familia, y renombrar la
  familia al genérico (`nombreGenericoDeFamilia`: lo que va antes del guion,
  o la etiqueta del tipo). `convertirFamiliaEnHijo` (`queries.ts`) cambia el
  `instrumento_id` de `calificaciones`, `diario` y `rubricas` en la misma
  fila con `updated_at` nuevo (viajan en el siguiente sync, sin duplicar
  casillas) y COPIA las filas de `criterio_instrumentos`, porque la familia
  sigue siendo el techo de sus hijos y lo que la programación asigna. Nada se
  convierte sin pulsar «Convertir»: «Seguir sin convertir» deja todo como
  está. La nota del área no cambia: un solo hijo con peso 1 funde igual que
  la nota directa.
- **Con hijos ya dentro, lo que la familia guarda a su nombre se mueve, no se
  pierde de vista.** `convertirFamiliaEnHijo` solo se ofrece antes del primer
  hijo; a Luis no le valió porque «Examen · A nosa saúde» ya existía cuando
  definió el test y corrigió por cámara con la familia «Proba escrita»: la
  columna del hijo decía «Definir y corregir» y el examen no salía en ninguna.
  `getMatrizEvaluacion` cuenta eso en `familiasConDatosEscondidos` y la vista
  por instrumento lo avisa (`[data-familias-escondidas]`, con botón al
  gestor); `FamiliaHijos` enseña la franja `[data-familia-escondidos]` con
  «Mover» a un hijo existente o uno nuevo. La franja va **por bloques de
  unidad y día de anotación** (`db/bloquesFamilia.ts`, puro:
  `agruparEnBloques`, `enBloque`; `bloquesDirectosDeFamilia` en `queries.ts`
  le pone el nombre de la unidad), cada uno con su destino
  (`[data-bloque-escondido]` con `data-unidad-id` y `data-dia`), porque un
  total no deja decidir: el examen del express de una unidad y las notas de
  otra puestas otro día van a hijos distintos. La fecha es la de anotación
  en ese aparato (nota: `fecha`; diario: `fecha`; examen: `created_at`) y
  el día es el local, no el UTC. El destino sugerido es el hijo que ya cubre
  esa unidad con alguno de los criterios del bloque. `moverDatosDeFamiliaAHijo`,
  `conflictosAlMover` y `convertirFamiliaEnHijo` aceptan `bloque` y entonces
  solo tocan esa unidad y ese día; sin él, todo. `moverDatosDeFamiliaAHijo`
  cambia el `instrumento_id` en la misma fila, no pisa una casilla que el
  hijo ya tenga con nota, solo sustituye un examen de la misma unidad o la
  rúbrica del hijo si el docente acepta (`conflictosAlMover` se consulta
  antes) y amplía los criterios del hijo con los que nombran las notas
  movidas, dentro de los de la familia. Lo que no se mueve se cuenta en
  `noMovidos` y se dice.
- **La familia de un hijo la decide el docente, no el tipo.** Un examen
  puede contar en el 20 % diario («Táboa de indicadores») si así trabaja
  Luis: la prueba escrita oficial va en su familia y las de cotejo en la
  otra. Cada fila de hijo lleva el selector `[data-hijo-familia]`;
  `previsualizarCambioDeFamilia` dice qué criterios tendrá que añadir la
  familia nueva y con qué peso entra, y `cambiarFamiliaDeHijo` (`queries.ts`)
  solo cambia `familia_id`, peso (el medio de los nuevos hermanos), orden y
  trimestres: notas, diario, examen y rúbrica siguen con el id del hijo, así
  que nada se mueve ni se pierde, solo cambia con qué familia se funde. La
  familia nueva AMPLÍA su `criterio_instrumentos` con los del hijo que no
  evaluaba, porque sigue siendo el techo de sus hijos. Nada sin aceptar el
  `confirm`. Cada `FamiliaHijos` relee cuando el gestor recarga (depende del
  objeto `familia`, no solo de su id): si no, el bloque de destino no
  enseñaba al recién llegado.
- **Una columna se vacía o se mueve por unidad y trimestre, nunca entera.**
  En la cabecera de la vista por instrumento (plegado tras
  `[data-cabeceras-toggle]`, solo dentro de una unidad) van «Vaciar columna»
  (`[data-vaciar-columna]`) y «Mover a otro instrumento»
  (`[data-mover-columna]`, diálogo `MoverColumna` con vista previa). Las dos
  actúan SOLO sobre la unidad y el trimestre que se miran —la casilla lleva
  alumno, instrumento, criterio, trimestre y unidad— y pasan por
  `queries.ts`: `contarColumna` (para que el `confirm` diga cifras),
  `vaciarColumna`, `deshacerVaciado` y `moverColumna` (con `simular` para la
  vista previa). Vaciar no borra la nota: la casilla sigue viva, sin `valor`,
  con la nota como fantasma (`valor_anterior`, `MOTIVO_COLUMNA_VACIADA`),
  sin respuestas de examen (`niveles_rubrica`, porque con ellas el corrector
  seguiría dando al alumno por corregido) y con `origen` null; los registros
  del diario llevan `deleted_at`. «Deshacer» (`[data-vaciado-deshacer]`)
  restaura todo mientras la pantalla siga abierta; después queda el fantasma
  casilla a casilla. Mover cambia `instrumento_id` en la MISMA fila con
  `updated_at` nuevo, como `moverDatosDeFamiliaAHijo`, y solo a criterios
  que el destino evalúa en esa unidad según `criterio_instrumentos`; lo que
  no encaja (criterio sin destino, casilla del destino ya con nota, registro
  sin criterio común) se queda y se cuenta en `noMovidos`. El diario movido
  recorta `criterios_json` al destino y se vuelve a derivar en los dos lados.
  El examen y la rúbrica del origen no se mueven. Luis puso una prueba del
  20 % en la columna de la familia del 80 % y no podía ni quitarla ni moverla.
- **Un criterio se asocia a la columna desde su propia cabecera.** Con las
  cabeceras desplegadas, la lista de criterios lleva una «×» por criterio
  (`[data-criterio-chip]` + `[data-criterio-quitar]`, con `confirm`) y un
  selector «+ criterio» (`[data-criterio-anadir]`) con los de la unidad que
  aún no evalúa. Escriben lo mismo que 📋 Programación
  (`asignarCriterioAColumna` / `quitarCriterioDeColumna` en `queries.ts`,
  sobre `criterio_instrumentos`, solo en esa unidad): en un hijo pasan por
  `fijarCriteriosDeHijo` y, si la familia no lo evaluaba, se le asigna antes;
  quitar de una familia lo quita también de sus hijos. Las notas se conservan.
  Quien necesite la lista de criterios de una columna la lee de
  `data-criterios` en el `<th>` (ids separados por espacio), nunca del texto
  de la cabecera, que ahora lleva botones. Luis quería asociar un criterio en
  la columna de la prueba escrita y no podía.
- **Borrar un instrumento es de toda el área, y el gestor lo dice con cifras.**
  `usoDeInstrumento` cuenta, con los hijos, en cuántas unidades lo asigna la
  programación y cuántas notas y registros guarda; el gestor lo enseña junto a
  cada familia (`[data-uso-instrumento]`) y cada hijo (`[data-uso-hijo]`), y
  el `confirm` de «×» dice «se retira de TODAS las unidades (N unidades · M
  notas)» y que las notas quedan guardadas pero sin columna. Para quitarlo de
  una sola unidad está «Retirar de una unidad» (`[data-retirar-unidad]`,
  `retirarInstrumentoDeUnidad`): retira sus filas de `criterio_instrumentos`
  en esa unidad (y las de sus hijos) sin tocar el instrumento ni las notas;
  en un hijo basta con desmarcar sus criterios en esa unidad. Luis veía «×» y
  no sabía si borraba de una unidad o de todas.
- **El color identifica al instrumento, no a su tipo.** Ocho tonos de
  Okabe-Ito (`PALETA_INSTRUMENTOS`), propio (`Instrumento.color`) o por orden
  entre iguales (`colorDeInstrumento`), resueltos una vez en
  `getMatrizEvaluacion` (`CeldaInstrumento.color`). Nunca es la única pista:
  al lado va siempre la abreviatura (`abreviatura`). Los colores del tipo
  (`TIPOS_INSTRUMENTO`) quedan para iconos y fondos del gestor.
- **El Calificador abre por instrumento** en cuanto el área tiene alguno, salvo
  elección guardada en `localStorage` (`miclase.calificador.vista`). La primera
  vez por área sale la tarjeta `PresentacionCalificador` (cuatro pasos y las
  familias con lo que hay dentro), que se recuerda en
  `miclase.calificador.presentado`. Las pruebas que miran la matriz LOMLOE
  pulsan antes `[data-vista="criterios"]`.
- **Pegar una columna de Excel** (`PegarColumna` + `utils/pegarNotas.ts`,
  puro) asigna por orden de lista si no hay nombres y por nombre si los hay
  —dos palabras o más, nunca una—; lo que no casa se señala y no se asigna.
  Valores por encima de 10 convierten toda la columna a escala 0-100. Guarda
  en todos los criterios del instrumento con `sinVinculos`, como «Evaluar hoy».
- **Importar el CSV de Edixgal** (`ImportarMoodle` + `utils/importarMoodle.ts`,
  puro) reutiliza el casado por nombre de `pegarNotas.ts` (`casaNombre`, en las
  dos direcciones: Moodle trae nombre y apellidos en columnas separadas y a
  veces un segundo nombre que la lista no tiene). Las columnas de datos
  (número de ID, institución, correo, total del curso, última descarga) no
  son notas; el resto son ítems que el docente asigna columna a columna a un
  instrumento, y lo no asignado se ignora. La escala 0-100 se decide por
  columna, salvo que la cabecera declare el máximo («Cualificación/10,00»,
  «P. 1 /0,24»: el informe de un cuestionario), que manda. Luis solo usa
  cuestionarios de Edixgal, nunca el libro completo. Las columnas por
  pregunta —puntuación «P. 1» o texto «Resposta 1» del informe de
  respuestas— se reconocen (`pregunta`) y salen plegadas; la fila «Media
  xeral» no es nadie. **Del cuestionario se importa solo la nota ya
  evaluada («Cualificación»), nunca pregunta a pregunta**: decisión de
  Luis, el cuaderno es para calificar y el valor de cada respuesta ya está
  contado en esa nota. Guarda como «Pegar columna» y termina con un
  resumen: guardadas, alumnos sin encontrar, columnas ignoradas. Fixtures:
  `edixgal_calificacions.csv` (libro de calificaciones, a mano) y
  `edixgal_cuestionario.tsv` (cabecera real de Luis, alumnos inventados:
  no hay CSV real por la LOPD).
- **En el panel de la casilla, el instrumento es lo primero y lo grande.**
  Orden fijo de `CeldaEvaluacion`: franja del instrumento con la nota,
  selector solo si hay varios, y el instrumento en sí (examen, rúbrica o
  diario con los cuatro niveles ya a la vista). Todo lo demás —criterio
  entero, otros criterios, copiar o vincular, ajustes— va plegado en «Más» (`[data-mas-toggle]`), que las pruebas abren
  con `abrirMas()` tras esperar el panel. Decisión de Luis: la docente
  evalúa con prisa y la rúbrica no puede quedar detrás de una maraña de datos.
- **El panel de la casilla tiene modo express, y con examen no**
  (11/12/2026; `components/NotaExpress.tsx`, `nota-express-ui.test.mjs`).
  `[data-express-toggle]` (bajo la franja, `miclase.calificador.express`,
  comodidad del aparato) cambia la herramienta —rúbrica, diario, parrilla
  0-10— por `[data-nota-express]`: los cinco de `ESCALA_RAPIDA` de
  `SesionNota` (`[data-express-calificativo]`) y `[data-express-exacta]`.
  Guarda por el `guardarNota` del panel (los mismos destinos, fantasma y
  diario que la parrilla; las marcas de rúbrica no se tocan), pasa al alumno
  siguiente si se guardó y repetir el calificativo quita la nota. Con examen
  (`calificaPorPrueba`) no sale, decisión de Luis: se corrige con el examen.
  Tampoco «copiar o vincular»: «Más» ya no lo anuncia y lo explica
  (`[data-sin-copiar-examen]`); antes lo prometía y Luis lo dio por perdido.
- **Las evidencias se añaden desde la franja del instrumento, no desde
  «Más»** (1/12/2026). `[data-evidencia-abrir]` («Evidencia», con la cuenta
  en `[data-evidencia-cuantas]`) abre bajo la franja `[data-evidencia-menu]`:
  foto, audio y vídeo (`CapturaEvidencia`), el texto de la observación
  (`[data-evidencia-texto]`) y las miniaturas. Cerrado no estorba a la nota y
  se queda abierto al pasar de alumno. Con las evidencias apagadas en el
  aparato el botón sigue y el menú lo dice (`[data-evidencia-apagadas]`, con
  enlace a Alumnado): plegadas al final y sin aviso, Luis las dio por
  desaparecidas. Las pasadas de clase («Evaluar hoy», rúbrica, nota directa
  y recuperación) llevan `BotonEvidenciaClase` (`EvidenciaDeClase.tsx`,
  `[data-evidencia-clase-abrir]`) en la cabecera, junto a «Editar»: abre
  `[data-evidencia-clase]`, donde se elige al alumno (una `Lista`,
  `[data-evidencia-clase-alumno]`; la nota directa propone el alumno por el
  que va) y se le añade foto, audio o vídeo con su texto, que va en
  `descripcion`. Va en la cabecera y no en cada fila, que ya van justas. La
  evidencia se anota con el primer criterio del instrumento y el área
  (`asignaturaDeInstrumento`). Con las evidencias apagadas, en las pasadas el
  botón no sale. Un examen se corrige en el panel, que ya lo tiene. Prueba:
  `evidencias-pasada-ui.test.mjs`.
- **La PWA se actualiza sola** cuando no hay nada a medias que perder
  (`ActualizacionApp`): en los primeros 20 s tras abrir y al volver del
  segundo plano; entre medias, aviso con «Actualizar». `registerType:
  'prompt'` e `injectRegister: false`: el registro lo hace el componente.
- **Plegado por competencia y cobertura** (`db/cobertura.ts`, puro): la vista
  por criterio lleva una fila CE1 · CE2 · CE3 que pliega sus criterios a una
  columna con la media simple del alumno (se recuerda por área en
  `miclase.calificador.plegadas`); el panel de cobertura usa la misma
  `notaCelda` que pinta la casilla, para que nunca discrepen.
- **En un examen, lo no anotado vale cero; en una rúbrica, no cuenta.**
  `notaDePrueba` (`db/prueba.ts`) divide entre todos los puntos del examen;
  `notaDeRubrica` promedia solo lo observado. En el reparto por criterios solo
  reciben nota los criterios que alguna pregunta nombra y que la programación
  asigna al instrumento.
- **Una pregunta puede no contar para UN alumno, y eso va en sus
  respuestas** (dic 2026; matiza «lo no anotado vale cero»). `NO_CUENTA`
  (-9999, `db/prueba.ts`) es una marca más de `niveles_rubrica`, sin esquema:
  `notaDePrueba` saca esas preguntas de los puntos, del máximo, de `total` y
  de «anotadas» (`ResultadoPrueba.exentas` las cuenta), y un criterio al que
  no le queda ninguna pregunta que lo nombre recibe null, no la nota de las
  comunes. `sinExentas(def, respuestas)` da el examen tal como le cuenta.
  Sin anotar sigue siendo cero: son cosas distintas y esta se marca a
  propósito. En `CorregirPrueba`: `[data-pregunta-no-cuenta]` por pregunta
  (la fila lleva `data-exenta` y deja de pedir puntos; volver a pulsar la
  deja sin anotar), el atajo `[data-sin-anotar-no-cuentan]`, el aviso
  `[data-examen-exentas]` y `[data-exentas-quitar]`; «todo bien» las respeta.
  `informeDePrueba` no cuenta a ese alumno en esa pregunta (`n` baja) y
  `analizarExamen` no la lista. Luis: alumnado que contestó en el examen de
  la UD1 preguntas que se reevalúan en el de la UD2. Corregir por cámara
  reescribe las respuestas y quita las marcas. Para varios alumnos de una
  vez: `PreguntasNoCuentan` (`[data-no-cuentan-abrir]` en el «Más» de la
  columna del examen → `[data-no-cuentan]`, con `[data-no-cuentan-pregunta]`,
  `[data-no-cuentan-alumno]`, `[data-no-cuentan-aplicar]` y
  `[data-no-cuentan-quitar]`): solo quien tiene el examen corregido, cambia
  la marca con `conExentas`/`sinMarcaDeExenta` (puros) y guarda con
  `guardarExamenDeAlumno`; marcar sustituye lo anotado en esa pregunta y lo
  avisa. **Un aparato sin actualizar
  lee la marca como un cero** (fallo en un test) y recalcula así si vuelve a
  corregir a ese alumno.
- **La planilla de corrección va dentro del examen, pregunta a pregunta.**
  `PreguntaPrueba.clave` (la respuesta esperada: «1-d · 2-e · 3-a») y
  `PreguntaPrueba.correccion` (cómo se reparten los puntos: «completo 0,25 ·
  parcial 0,1») son texto libre dentro de `prueba_json`, sin índice ni cambio
  de esquema, y no cuentan para la nota: el docente la pone mirándolas.
  `CorregirPrueba` las enseña bajo cada pregunta (`[data-pregunta-clave]`,
  `[data-pregunta-correccion]`); el editor las edita en dos columnas tras
  `[data-planilla-toggle]`, abiertas solas si el examen las trae. Entran por
  las tres vías de importar (columnas «Clave» y «Corrección» en tabla, «Clave:»
  y «Corrección:» bajo la pregunta en el examen escrito, y en JSON) y por el
  bloque de IA del editor, que en un examen de puntos o niveles no genera nada:
  `generarPromptPlanilla` pide a la IA ordenar el examen que el docente ya
  tiene como tabla, y `pruebaDeTexto` lee lo pegado sea tabla, examen o JSON.
  La planilla real de Luis no trae columna «Pregunta» —solo «N.º», «Clave»,
  «Puntuación e indicadores» y «Máx.»—: `pruebaDeFilas` acepta «N.º» como
  cabecera, no confunde «Puntuación e indicadores» con los puntos ni «Criterios
  de corrección» con el criterio, y una letra sola en «Clave» sigue siendo la
  correcta de un test.
- **La planilla con rúbrica por pregunta es la forma oficial de corregir una
  prueba escrita** (`CORRECCION_PRUEBAS.md`). `PreguntaPrueba.niveles`
  (puntos y texto, de más a menos) y `.notas` van dentro de `prueba_json`,
  sin índice ni esquema. `pruebaDeFilas` lee el fichero de Luis tal cual:
  «Ítem» como número, «Columna» como nombre (quitando «CA2.1 · » y «(/1)»),
  «Máximo» como puntos y entonces «Puntuación» es el reparto (no los
  puntos), «Resposta correcta / clave» en gallego, «Nivel 1…6» con
  `nivelCorreccionDe` («0,75 pt · texto»; «Non procede» no es un nivel) y
  «Notas de corrección» aparte. Entra por `.csv` (`filasDeCsv`) y por
  `.xlsx` probando hoja a hoja (`leerXlsxHojas`): la planilla va detrás de
  la plantilla de iDoceo con el alumnado. El corrector enseña los niveles
  como botones (`[data-pregunta-niveles]`) y, sin niveles, los escalones de
  `escalonesDePregunta` (puro: la cifra más pequeña del reparto que divide
  el máximo hasta en diez, o las combinaciones de apartados que suman el
  máximo); nada de eso cambia la nota, que sigue en `notaDePrueba`.
  `generarPromptPlanilla` pide exactamente esa tabla. **Sin criterios en el
  fichero, la nota va a todos los del instrumento** (reparto único); con un
  criterio que el instrumento no evalúa en la unidad, el editor lo señala
  en `[data-reasignar-criterios]` y el docente elige, por criterio y de una
  vez, adónde van sus preguntas (`reasignarCriterio`, puro): a uno de los
  que sí evalúa o a todos. Decisión de Luis: la prueba asocia su resultado
  a los criterios del instrumento salvo que el fichero diga otra cosa, y si
  no coinciden se elige del listado, no se pierde la nota en silencio.
- **Nada de examen falla en silencio.** `ExamenesConHoja` recoge cualquier
  error al listar, abrir el editor o el corrector y lo pone en
  `[data-examenes-aviso]`; `PruebaEditor` dice si no pudo leer el examen
  guardado; y `BarreraErrores` (en `main.tsx`, por fuera de todo) enseña el
  error con «Recargar» y «Copiar» en vez de dejar la pantalla en blanco. Luis
  creó exámenes en el iPad y «no se abría el diálogo» sin ninguna pista; no se
  pudo reproducir en Chromium, así que lo primero fue que el fallo se vea.
- **Un test con clave lleva `opciones` y `correcta` por pregunta** (`PreguntaPrueba`,
  solo `tipo: 'test'`; `normalizarPrueba` las descarta en otro tipo y nunca
  convierte un `correcta: null` en 0). `respuestaDeMarca` traduce la letra
  marcada a `ACIERTO`/`FALLO`/`EN_BLANCO`: la corrección por cámara guardará
  lo mismo que la de a mano. Se importa además como examen escrito
  (`pruebaDeExamenMarkdown`: «1. …», «a) …», correcta con `*`, negrita,
  `[x]` o «Respuestas: 1-b»), que es lo que devuelve la IA con
  `generarPromptTest` (`ia/pruebaPrompt.ts`) desde el editor; `examenAMarkdown`
  exporta el examen del alumnado sin la clave.
- **La hoja de respuestas se dibuja en milímetros desde `db/hojaOMR.ts`**, y
  esa geometría es el contrato con el escáner: cuatro marcas de 10 mm en las
  esquinas, QR de 34 mm arriba a la derecha con `MCT1|prueba_id|alumno_id|n|k`
  (`payloadHoja`/`leerPayloadHoja`, con versión), burbujas de 5 mm a paso de
  8 mm en dos columnas de 25. Hasta 50 preguntas × 5 opciones. `informes/hojasTest.ts`
  genera las hojas (una página por alumno) y el examen del alumnado;
  `ImprimirTest` las imprime desde la columna del examen («🖨 Imprimir test»,
  solo con clave completa y plegado tras `[data-cabeceras-toggle]`).
- **«Exámenes y pruebas de evaluación» es una cámara para dos códigos** (`EscanearPage`):
  el QR de mesa abre la evaluación rápida del alumno y el QR de una hoja de
  respuestas (`leerPayloadHoja`) abre el corrector de ese examen, resolviendo
  clase, área, unidad e instrumento desde el id del examen
  (`resolverContextoExamen` en `ExamenesConHoja.tsx`, que reutiliza
  `getMatrizEvaluacion` + `columnasPorInstrumento` para que los criterios sean
  los mismos que en el Calificador). La misma pantalla lista todos los
  exámenes del docente (`listarPruebas`) con imprimir, corregir y «Nuevo
  examen» (clase → área → unidad → instrumento de prueba escrita → el
  `PruebaEditor` de siempre). Luis no encontraba el corrector porque solo
  vivía en la cabecera de la columna del examen, dentro de una unidad y con
  el examen ya definido. También entra por URL: `/escanear?c=MCT1|…`.
- **El escáner de hojas vive en el aparato** (`utils/lectorHoja.ts`, puro salvo
  jsQR): marcas por manchas macizas no pegadas al borde (relleno de caja
  > 0,74, que aguanta ~15° de giro y deja fuera los patrones del QR), una por
  esquina de la foto; homografía mm → px con las cuatro; el QR se recorta
  enderezado; cada burbuja se mide contra el papel de su alrededor
  (oscuridad relativa: marcada ≥ 0,4, duda entre 0,22 y 0,4, y dos oscuras =
  duda). Si el QR no se lee se prueban las cuatro orientaciones. `EscanerHojas`
  («📷 Corregir por cámara» en la columna del examen) congela la foto, pinta
  lo leído, deja corregir con el dedo y guarda por `guardarExamenDeAlumno`:
  igual que a mano. Se prueba en `hoja-escaner.test.mjs` con la hoja de la
  app «fotografiada» girada, del revés y apaisada sobre fondo oscuro; con
  cámara real no se ha probado todavía.
- **Un examen se guarda con `guardarExamenDeAlumno`** (`queries.ts`), nunca
  montando las notas en la pantalla: se corrige desde el panel de la casilla y
  desde la evaluación rápida, y las dos tienen que repartir igual. Cambiar un
  examen ya corregido ofrece `recalcularNotasDeExamen`; no se hace sin preguntar.
- **Con un examen corregido, el recuadro del panel es la nota del examen.**
  `[data-nota-actual]` lleva `data-nota-de="examen"` y la nota de
  `notaDePrueba` sobre `pruebaDeUnidad` (la misma del corrector); la del
  criterio abierto va aparte en `[data-nota-criterio]` («En CE1.1 cuenta
  9,87» o «no pone nota») y solo si es distinta. Sin respuestas anotadas, el
  recuadro sigue siendo la nota del criterio (`data-nota-de="criterio"`).
  Solo pinta: lo guardado y lo que cuenta no cambian. Luis leyó el 9,87 de
  CE1.1 como la nota de un examen con 9,07 (nov 2026).
- **Un examen cuenta para su instrumento con su propia nota; para el
  criterio, con la del criterio** (decisión de Luis, 30/11/2026: «es
  diferente el cómputo como prueba para la asignatura que para las
  competencias»). Con reparto por criterios las preguntas «de todos» cuentan
  en cada criterio, y un examen de 9,07 daba 9,87 · 9,48 · 9,23: el área
  tomaba la media de esos (9,53). Cada casilla de una corrección guarda
  además `Calificacion.nota_prueba` = `{ nota, valor }` (sin índice ni
  esquema): la nota del examen en esa unidad (`pruebaDeUnidad`) y el `valor`
  junto al que se anotó. **Solo vale mientras la casilla siga con ese valor**
  (`notaDePruebaDe`, `calculo.ts`): una nota cambiada a mano, o por un
  aparato sin actualizar que no conoce el campo, la deja sin efecto sin que
  nadie la borre. La escriben `guardarExamenDeAlumno` y
  `recalcularNotasDeExamen` por `saveCalificaciones` (`CalItem.nota_prueba`,
  solo la cifra), que la quita si llegan marcas nuevas o cambia la nota; va
  con la corrección en vaciar/deshacer, copiar nota y recuperar de copia.
  `notaParaInstrumento(c)` es lo que la casilla cuenta para su instrumento.
  El cálculo no tiene una segunda regla: `paraLaNotaDelInstrumento` devuelve
  las casillas con esa nota en `valor` y pasan por la MISMA tubería
  (`aplicarRecuperaciones` → `fundirUnidades` → `fundirHijosEnFamilias`); de
  esa segunda pasada sale SOLO `NotaArea.instrumentos` (con `con_examen` por
  trimestre) y lo que pondera la regla «por instrumento». Criterios,
  aportaciones, regla «por criterio» y `competenciasClave.ts` leen `valor`,
  como siempre; sin ninguna nota de examen no hay segunda pasada. Las
  fusiones no arrastran `nota_prueba` (la ponen a null):
  `getMatrizEvaluacion` hace las dos pasadas y la anota en las casillas
  fundidas, y `resumenCelda` (columna del instrumento, `[data-con-examen]`) y
  `mediaEnCriterios` («Todo el curso») leen `notaParaInstrumento`.
  `ExplicacionNota` lo dice (`[data-explicacion-con-examen]`,
  `[data-explicacion-nota-examen]`, `[data-explicacion-examen-entero]`). Las
  correcciones anteriores, y las de un aparato sin actualizar, la reciben con
  `anotarNotasDePrueba` (al abrir, `main.tsx`, y tras cada sync): solo donde
  la nota de la casilla ES la que el examen de su sitio da con esas
  respuestas (`notasDePruebaParaAnotar`, puro); si el examen cambió sin
  recalcular o la nota se tocó, no anota nada y esa casilla cuenta con la
  del criterio. **Esa pasada no sella la fila** (`updated_at` intacto): es
  un dato derivado que cada aparato calcula igual, y sellarlo haría pasar la
  fila por más reciente que una nota puesta después en otro aparato (sin
  base común ganaría la vieja). `nota_prueba` no está en `CAMPOS_DE_NOTA` de
  `sync.ts` a propósito: una fila retirada no debe revivir por llevarla.
  **Un aparato sin actualizar calcula el área con la media de los
  criterios**: hay que actualizar todos.
- **Un examen se mueve, no se duplica, y mover no mueve notas.** `PruebaEditor`
  lleva siempre el destino a la vista (`[data-destino-examen]`: selectores
  «Instrumento del examen» y «Unidad del examen», con «Todas las unidades» como
  general) y necesita `asignaturaId` para listar adónde se puede mover. Cambiar
  el destino y guardar llama a `guardarPrueba(…, { mover: id })`, que cambia
  `instrumento_id`/`unidad_id` en la MISMA fila con `updated_at` nuevo (viaja
  en el sync sin duplicar) y retira el examen que hubiera en el destino solo
  tras el `confirm`. Las correcciones ya hechas se quedan con el instrumento
  y la unidad de origen —son notas, y cambiar la programación no las borra—;
  el editor lo pregunta si había corregidos y lo dice al guardar. Con otro
  destino, los criterios de las preguntas son los que ESE instrumento evalúa
  en ESA unidad (`criteriosQueEvalua`). La cabecera de la columna del examen
  abre el editor directo con `[data-editar-examen]` (plegado tras
  `[data-cabeceras-toggle]`), además de «Editar» en «Exámenes y pruebas de evaluación».
- **Un examen guardado no se sustituye sin decirlo, y el que se va queda en
  el banco** (auditoría de nov 2026). Una actividad tiene UNA plaza de examen
  por unidad: un segundo examen en la misma unidad es otra actividad. Cargar
  un fichero, pegar texto o elegir del banco sobre un examen YA GUARDADO
  pregunta antes (`puedeCargarEncima` en `PruebaEditor`: dice cuántos alumnos
  hay corregidos y cómo tener un segundo examen); antes solo preguntaba si
  había cambios sin guardar, y a Luis le desapareció el examen de la UD1 al
  cargar encima el de problemas. Al guardar va `guardarPrueba(…, { sustituye:
  true })`, que copia antes el anterior al banco (`conservarExamenEnBanco`),
  igual que cuando un examen movido retira al que ocupaba su destino. Tras
  sustituir no se ofrece recalcular sin más: se pregunta si es el MISMO
  examen corregido, y Esc deja las notas como están. `guardarPrueba` escribe
  en la ficha VIVA de la plaza y no reutiliza una retirada (antes la revivía
  y dejaba dos exámenes vivos en el mismo sitio).
- **Cada corrección anota de qué examen es** (`Calificacion.prueba_id`, sin
  índice ni esquema; auditoría de nov 2026). Las respuestas viven en la
  casilla (`niveles_rubrica`) y todas las preguntas se llaman p1, p2…: sin
  dueño, cualquier examen que ocupara el sitio las leía como suyas. Lo
  escriben `guardarExamenDeAlumno` y `recalcularNotasDeExamen`; lo leen
  `correccionesDeExamen` (informe, recuento, recálculo) y
  `getRespuestasDeExamen` (corrector), con `esDeEsteExamen` (`db/prueba.ts`,
  puro): una corrección SIN examen anotado —las de antes— se da por buena
  para el que ocupe el sitio. Para que eso no las regale al siguiente,
  `sellarCorrecciones` les anota el suyo justo antes de que un examen deje
  de ser el de esas casillas: se retira (`eliminarPrueba`), otro ocupa su
  plaza, se mueve, o la unidad estrena examen propio. Por eso **una ficha
  retirada no se reutiliza nunca** (llevaría sus correcciones a otro examen)
  y «otro examen cargado encima» estrena ficha con id nuevo. Al guardar tras
  cargar encima de un examen con correcciones, el editor pregunta si es el
  MISMO examen con cambios (misma ficha, conserva correcciones, ofrece
  recalcular) u OTRO (ficha nueva, sin corregir; Esc es «otro»). Corregir
  sobre una nota que era de otro examen la deja como fantasma
  (`MOTIVO_SUSTITUIDA_POR_OTRO_EXAMEN`). En `saveCalificaciones`, unas marcas
  nuevas sin `prueba_id` son de rúbrica y borran el que hubiera. **Un aparato
  sin actualizar corrige sin anotar el examen**: sus correcciones cuentan
  como las de antes.
- **«Qué examen toca en esta unidad» lo decide una sola función**,
  `resolverExamen` (`db/prueba.ts`, puro): el propio; si no, el de otra
  unidad que la vincula (si son varios, el de menor id); si no, el general.
  La usan `getPrueba`, la matriz, el editor y `correccionesDeExamen`; antes
  eran cuatro reglas y el editor ignoraba el vínculo. Dos exámenes vivos en
  la misma plaza (dos aparatos que crearon uno cada uno) se resuelven con
  `elQueCuenta`: el más reciente y, a igualdad, el de menor id; el otro
  sigue listado en «Exámenes y pruebas». En una unidad que se corrige con el
  examen de otra, el editor NO abre ese examen: lo dice
  (`[data-examen-de-otra-unidad]`) y lo que se guarde será el propio.
- **Al mover por bloques, un examen corregido va con sus notas** (auditoría
  de nov 2026; matiza lo que la nota de los bloques dice de la fecha del
  examen). `diaDeExamen` (`db/bloquesFamilia.ts`, puro) agrupa un examen de
  unidad en el día con más correcciones suyas, no en el día en que se
  definió; sin corregir, el general y la rúbrica siguen por `created_at`.
  Fechado por la definición, mover el bloque de las notas dejaba el examen
  escondido en el instrumento y las notas sin sus preguntas. Lo usan
  `agruparEnBloques`, `convertirFamiliaEnHijo`, `conflictosAlMover` y
  `moverDatosDeFamiliaAHijo`, que leen las notas ANTES de moverlas. Y
  convertir UN bloque de una unidad en actividad nueva copia solo los
  criterios de esa unidad: copiarlos todos le daba columna en todas y dejaba
  sin columna lo que el instrumento guardaba en las demás.
- **Dos avisos del Calificador que no existían** (misma auditoría).
  `MatrizEvaluacion.notasSinColumna`: notas con valor cuyo criterio la
  programación ya no asigna a su instrumento en lo que se mira; siguen
  contando (cambiar la programación no borra notas) y ahora se dice, tras el
  contador de avisos (`[data-notas-sin-columna]`). Y a la vista, no plegado,
  `[data-unidad-otro-trimestre]` cuando la unidad es de un trimestre y la
  barra está en otro, con `[data-ir-al-trimestre]`: la casilla lleva el
  trimestre de la barra y calificar así crea un segundo juego de notas de la
  misma unidad.
- **Dos exámenes en la misma plaza se dicen y se resuelven a mano** (nov
  2026). Dos aparatos que crean un examen cada uno en la misma actividad y
  unidad dejan dos fichas vivas; `elQueCuenta` hace que todos usen la más
  reciente, y ahora además se avisa: en «Exámenes y pruebas»
  (`[data-examenes-duplicados]`, `[data-duplicado-examen]` con `data-usado`
  en el que se usa) y en el Calificador tras el contador
  (`[data-examenes-repetidos]`, de `MatrizEvaluacion.examenesRepetidos`).
  «Quedarme con este» (`[data-duplicado-quedarse]`, con `confirmar`) llama a
  `quedarseConExamen`: los demás se retiran con copia en el banco y el
  elegido se sella como el más reciente. Las correcciones anotadas a nombre
  de un retirado pasan al elegido solo si los dos decían lo mismo
  (`firmaPrueba`); si eran exámenes distintos conservan la nota y quedan sin
  examen, y se cuenta. No se reconcilia solo tras sincronizar: elegir cuál
  sobra es del docente.
- **Las notas sin columna se resuelven desde su aviso, caso a caso** (nov
  2026). `[data-notas-sin-columna]` lleva, dentro de una unidad, dos botones
  por instrumento: «Volver a asignar» (`[data-sin-columna-asignar]`,
  `reasignarCriteriosSinColumna`: lo mismo que «+ criterio», las notas
  vuelven a tener columna) y «Que dejen de contar»
  (`[data-sin-columna-quitar]`, `dejarDeContarSinColumna`, con `confirmar`):
  la nota queda viva, sin `valor`, como fantasma (`MOTIVO_SIN_COLUMNA`).
  **El cálculo NO las ignora por su cuenta**: hacerlo cambiaría notas ya
  calculadas al desplegar sin que el docente lo viera, y Luis no lo ha
  pedido. Las que deriva el diario no se quitan desde ahí —
  `materializarDiario` las volvería a escribir— y el mensaje lo dice.
- **Un examen nuevo estrena actividad; mover se pide; el general no se abre
  como propio** (dic 2026, fase 1 de «un examen = una actividad»; matiza lo
  que otras notas dicen de `[data-destino-examen]` y de `puedeCargarEncima`).
  Luis quería un examen más en la UD2 y el editor solo dejaba sustituir el que
  había, o lo movía al tocar «Este examen es de». En `PruebaEditor`: (1) los
  selectores «Instrumento del examen» y «Unidad del examen» van tras
  `[data-mover-examen]` (`[data-mover-panel]`, `[data-mover-cancelar]`); a la
  vista queda solo el texto (`[data-destino-texto]`; el destino se lee de
  `data-instrumento` y `data-unidad` en `[data-destino-examen]`). (2) Desde
  una unidad, el examen GENERAL de la actividad no se abre: se avisa
  (`[data-examen-general]`, como el vinculado) con `[data-abrir-general]`, y
  abierto lleva `[data-editando-general]`. (3) Cargar encima de un examen
  guardado pregunta con `elegir` (`utils/confirmar.tsx`: tres salidas,
  `[data-confirmar-otra]` es la recomendada; las pruebas la pulsan con
  `elegirOtraEnSiguienteConfirmacion`): «Crear como examen nuevo» pone
  `nuevaActividad` (`[data-examen-nuevo-aviso]`, `[data-examen-nuevo-cancelar]`)
  y al guardar `crearActividadDeExamen` (`queries.ts`) crea una actividad
  hermana con el título del examen, el tipo y los criterios de la de origen en
  esa unidad; el examen que había no se toca. `[data-otro-examen]` hace lo
  mismo empezando en blanco. Solo se ofrece dentro de una unidad
  (`familiaParaOtroExamen`). **En un instrumento sin actividades también**
  (9/12/2026; antes mandaba a «Qué evalúo»): `estrenaPrimeraActividad` lo
  detecta, el editor lo dice antes (`[data-examen-nuevo-primera]` y en la
  pregunta de cargar encima) y `crearActividadDeExamen` pasa primero lo que el
  instrumento guarda a su nombre, de todas las unidades, a una actividad con su
  nombre (`convertirFamiliaEnHijo`; devuelve `{ id, convertida }`).
  **Fases 2 y 3** (dic 2026): «+ examen en esta unidad» en «Qué evalúo → Por
  unidad» (`[data-unidad-examen]`: el formulario de «+ actividad» sin tipo, y
  creada la actividad se abre su `PruebaEditor`); `FichaActividad` abre ella
  misma el editor de examen si quien la monta no da `onExamen` (o si se elige
  un examen del banco), y `ElegirModelo` con `onExamen` lista «Mis exámenes»
  (`[data-modelo-elegir="examen:<id>"]`, `[data-modelos-sin-examenes]`), que
  llegan al editor por la prop `modelo` (copia, sin guardar). «Nuevo examen»
  de «Exámenes y pruebas» abre con la prop `nuevo`: si la plaza está ocupada
  y se puede, empieza en blanco como `nuevaActividad`. **El examen general ya
  no se ofrece a los nuevos en un área con unidades** (ni en «Nuevo examen»,
  que exige unidad, ni en el panel de mover, salvo que el examen ya sea
  general): los que existen siguen resolviéndose por `resolverExamen`.
  Decisión de Luis (8/12/2026).
- **Un examen puede contar en varias unidades, y la lista vive en el examen.**
  `PruebaDef.unidades_vinculadas` (dentro de `prueba_json`, sin índice ni
  esquema; `unidadesDelExamen` en `db/prueba.ts`, puro) dice en qué otras
  unidades cuenta el examen de una unidad: Luis hace en la UD2 un examen
  que recoge también lo de la UD1. Se marca en el editor («También cuenta
  en», `[data-unidades-vinculadas]`, solo en un examen de unidad; el general
  no vincula nada y `guardarPrueba` quita siempre la unidad propia).
  `getPrueba` resuelve el examen de una unidad en este orden: el suyo, el
  de otra que la vincula, el general; la matriz lo dice en la cabecera
  («examen de «UD2»», `CeldaInstrumento.prueba_de_unidad`). Vincular no
  pone notas: las pone `guardarExamenDeAlumno`, que tras escribir en la
  unidad desde la que se corrige escribe la MISMA corrección en las demás
  del examen, cada una con los criterios que el instrumento evalúa allí
  (`criteriosQueEvalua`), con `sinVinculos` y en el mismo trimestre —la
  casilla lleva el trimestre de la barra, no el de la unidad; replicar con
  el de la unidad dejó la otra unidad en blanco—; devuelve `tambien` y las
  pantallas lo dicen. Se corrige desde cualquiera de las unidades. Una
  unidad con examen propio manda el suyo y el vínculo ajeno no le entra:
  `guardarExamenDeAlumno` se la salta al replicar (no lo hacía, y corregir
  el examen de la UD2 pisó notas y respuestas del de la UD1 de Luis, nov
  2026), y la nota que sí sustituye en otra unidad queda como fantasma
  (`MOTIVO_SUSTITUIDA_POR_EXAMEN_VINCULADO`).
  `correccionesDeExamen` cuenta las correcciones de todas las unidades del
  examen (y una unidad cubierta por vínculo no cae al general), así el
  recálculo y el informe ven la misma corrección una vez por alumno.
- **En un examen que cuenta en varias unidades, cada pregunta puede decir
  de cuál es.** `PreguntaPrueba.unidad_id` (opcional, dentro de
  `prueba_json`, sin índice ni esquema) y `pruebaDeUnidad(def, unidad)`
  (`db/prueba.ts`, puro): el examen tal como cuenta en una unidad, con sus
  preguntas y las que no dicen unidad. **Una pregunta sin unidad cuenta en
  todas** (decisión de Luis, nov 2026), así que un examen sin etiquetas da
  exactamente las notas de siempre. `guardarExamenDeAlumno` y
  `recalcularNotasDeExamen` pasan el examen por `pruebaDeUnidad` antes de
  `notaDePrueba`, unidad a unidad: un alumno puede suspender la UD1 y aprobar
  la UD2 con el mismo examen. Las RESPUESTAS se siguen guardando enteras en
  todas las unidades (el examen es uno y se corrige desde cualquiera). Una
  unidad que se queda sin ninguna pregunta no recibe nota ni se le borra la
  que tuviera, y el editor lo avisa (`[data-unidad-sin-preguntas]`). La
  columna «Unidad» del editor (`[data-pregunta-unidad]`) solo sale con otra
  unidad vinculada; desvincular una devuelve sus preguntas a «Todas»
  (`sinUnidadesAjenas`, también en `guardarPrueba` y al cargar del banco,
  donde los ids son de otra clase). El corrector marca las preguntas de otra
  unidad (`[data-pregunta-otra-unidad]`) y el aviso «también en…» dice la
  nota de cada unidad si es distinta (`UnidadTambienCorregida.nota`). El
  examen general no reparte por unidad. **Un aparato sin actualizar ignora
  la etiqueta al leer y la borra si vuelve a guardar el examen**
  (`normalizarPrueba` antiguo): hay que actualizar todos antes de usarlo.
  **La unidad de cada pregunta viaja por su nombre**, porque el id solo vale
  en el aparato: `filasDePrueba`, `examenAMarkdown` y `pruebaAJson` reciben
  las unidades del área y escriben «Unidad» (columna, línea «Unidad: …» o
  campo `unidad`; «Todas» en la común), y al leer queda en
  `PreguntaPrueba.unidad_texto`, que es solo de paso: `casarUnidades`
  (`db/prueba.ts`, puro) lo convierte en `unidad_id` con `unidadDeTexto`
  —nombre, número escrito («UD2») o un trozo que solo quepa en una; nunca
  por orden—, deja vinculada la unidad que el fichero nombra y el examen no
  vinculaba, quita los ids que no son del área y dice lo que no casa (esas
  preguntas cuentan en todas). El editor lo aplica en las dos entradas
  (fichero y texto pegado) y lo cuenta en el mensaje; `sinUnidadesAjenas`
  borra el texto de paso al guardar. Los prompts (`generarPromptTest`,
  `generarPromptPlanilla`) piden la unidad solo con dos o más. El informe de
  la prueba (`InformePrueba`) lleva `[data-informe-unidad]` cuando el examen
  reparte por unidad: «Todo el examen» o solo una, con `pruebaDeUnidad`; los
  criterios son los de la unidad desde la que se abrió.
- **Rediseño del Calificador, fase 1** (`PROPUESTA_UX_CALIFICADOR.html`, nov
  2026). (1) **Vocabulario a la vista del docente**: lo que trae la
  programación con su porcentaje es un **«instrumento»** y lo que hay dentro
  es una **«actividad»**; «familia» e «hijo» quedan solo en el código, los
  datos (`familia_id`) y estas notas. Decisión de Luis. Un texto nuevo no
  debe decir «familia» ni «hijo» al docente. (2) **El semáforo de notas
  cumple 4,5:1** con texto blanco (`--cal-*` en `index.css`: Notable
  `#1f6fa5`, Bien `#6f52a0`, Suficiente `#a85a00`, Insuficiente `#c0302f`;
  antes cuatro de los cinco no llegaban). (3) **Lo que se toca mide 44 px**:
  pestañas, acciones de columna, conmutadores, casillas, cerrar y las flechas
  del panel, que ahora se llaman «Alumno anterior» y «Alumno siguiente»
  (`aria-label`). El orquestador de pruebas enseña más líneas de una suite
  fallida con `LINEAS=400`.
- **Rediseño del Calificador, fase 2** (nov 2026). Sustituye a lo que otras
  notas de este fichero dicen de pestañas y cabeceras: **(A) no hay filas de
  pestañas.** El área se elige en la barra de la clase (`BarraClase`, que ya
  no la esconde en `/evaluacion`) y la unidad en un selector
  (`[data-unidad-select]`: la primera opción es «Todo el curso»); las clases
  `.tab-area` y `.tab-unidad`, `[data-unidades-modo]` y `[data-unidad-actual]`
  ya no existen. Las pruebas eligen unidad con `elegirUnidad(p, n)` de
  `pruebas/lib/entorno.mjs` (0 = «Todo el curso») y leen la elegida con
  `unidadElegida(p)`. Los avisos de la programación (criterios sin
  instrumento, instrumentos sin criterio en la unidad, datos escondidos,
  fuera de trimestre) van tras un contador, `[data-avisos-toggle]`, cerrado
  al entrar; `[data-columna-aviso]` (lo que acaba de pasar con una columna)
  sigue a la vista. **(C) una acción principal por columna** y un «Más»
  propio (`[data-columna-mas]`) que despliega solo esa columna: cámara,
  examen, informe, pegar, mover, vaciar, criterios y «Definir herramienta».
  «Más en todas» es el `[data-cabeceras-toggle]` de siempre. Una prueba que
  pulse una acción secundaria abre antes el «Más» de su columna. **(B)
  «Calificar» en una columna sin examen ni rúbrica que no es de observación**
  (`[data-nota-abrir]`) abre `SesionNota` (`[data-nota-directa]`): la clase
  en una lista con cinco calificativos de nota fija —IN 3 · SU 5 · BI 6 ·
  NT 7,5 · SB 9,5, decisión de Luis— y una casilla de nota exacta; cada
  pulsación guarda en todos los criterios de la columna (`sinVinculos`, como
  «Pegar columna») y pasa al siguiente; repetir el calificativo quita la
  nota y «Deshacer» devuelve a cada criterio lo que tenía. No finge una
  herramienta: lo dice (`[data-sin-herramienta]`) y ofrece definirla. Con
  examen sigue abriéndose el corrector y con rúbrica o diario, su pasada.
- **Rediseño del Calificador, fase 3: la app pregunta con su propio
  diálogo** (nov 2026). `utils/confirmar.tsx`: `await confirmar(…)` y
  `await avisar(…)` sustituyen a `confirm()` y `alert()` del navegador en
  toda la app (no queda ninguno fuera de AulaMap, que es código ajeno). Con
  una cadena, el primer párrafo es la pregunta; con un objeto se da el verbo
  del botón (`aceptar`), el de cancelar y `peligro` para lo que borra. Se
  monta solo por encima de cualquier diálogo (`[data-confirmar]`), Esc
  cancela sin cerrar lo de debajo y devuelve el foco. **Un `confirm()` nuevo
  es un error**: no deja poner el verbo y las pruebas no lo aceptan igual.
  Como es asíncrono, quien pregunta es `async` y una casilla que pregunta al
  marcarse cambia al aceptar, no al pulsar. Las pruebas llaman a
  `aceptarConfirmaciones(p, alVer?)` de `pruebas/lib/entorno.mjs` ANTES de
  navegar (acepta sola cada pregunta y entrega su texto) y a
  `rechazarSiguienteConfirmacion(p)` para cancelar una.
- **Piezas comunes y foco retenido** (cierre de la fase 3, nov 2026).
  `components/comunes/`: `Boton` (variantes primario, secundario, peligro y
  enlace; 44 px), `Dialogo` (velo, título, cerrar, Esc, pie; los `data-…`
  van a la tarjeta) y `Pestanas` (`tablist`/`tab`, flechas, Inicio y Fin;
  aspectos `area` y `unidad`). Usan las clases de siempre (`.btn-primary`,
  `.modal-overlay`, `.tab-area`, `.tab-unidad`), así que lo escrito antes
  sigue valiendo; **lo nuevo se hace con ellas** y lo viejo se pasa cuando se
  toque. Ya las usan `confirmar`, `AnalisisAlumno`, las pestañas de la clase
  y las de Seguimiento, que ahora son `role="tab"`: las pruebas las buscan
  con `getByRole('tab', …)`. El foco lo retiene `utils/foco.ts`
  (`instalarFoco()` en `main.tsx`) para TODO lo que lleve `.modal-overlay`,
  sin tocar cada diálogo: manda el último velo visible del documento, al
  abrirse se lleva el foco a la tarjeta (no a un campo: en el iPad abriría
  el teclado) salvo que el diálogo ya lo haya puesto dentro, el tabulador da
  la vuelta y al cerrar vuelve a quien abrió. Un diálogo nuevo que no lleve
  `.modal-overlay` se queda sin nada de esto.
- **El alumnado vive en su clase, en un solo sitio** (nov 2026). Ya no hay
  entrada «Alumnado» en el menú ni pantalla propia: es la pestaña «Alumnado»
  de la clase en «Mis clases» (`components/AlumnadoClase.tsx`,
  `[data-alumnado-clase]`), con todo lo que tenía la pantalla —buscador, alta,
  importar lista, ficha (`EditarAlumno`), evidencias, claves de anonimización
  y `AjustesDatosSensibles`— más el «Anonimizar» que solo tenía la pestaña
  (`[data-anonimizar]`). Antes había dos listas del mismo alumnado y la
  pestaña mandaba a la otra pantalla: a Luis le hacía dudar. El componente
  recibe `grupoId` y NO lee la clase activa: la ficha puede ser de otra clase
  que la de la barra. `/alumnos` se conserva como dirección (`IrAlAlumnado`
  en `App.tsx`): redirige a `/grupos/<id>?pestana=alumnado` con la clase de
  `?grupo_id=` o la activa, y sin ninguna a `/grupos`; los enlaces de dentro
  de la app siguen apuntando a `/alumnos`. Donde otra nota de este fichero
  dice «en Alumnado», es esa pestaña. Las pruebas entran con
  `irAlAlumnado(p)` de `pruebas/lib/entorno.mjs`.
- **Una hoja se escanea como evidencia: se busca sola, se endereza y se
  tapa antes de guardar** (dic 2026; `utils/documento.ts`, puro;
  `documento.test.ts` y `escaner-documento-ui.test.mjs`). `CapturaEvidencia`
  lleva «Escanear» (`[data-escanear-documento]`) → `EscanerDocumento`
  (`[data-escaner-doc]`, con `data-paso` = foto · esquinas · revisar). La
  foto entra por `<input capture>` (`[data-escaner-doc-foto]`) o un fichero
  (`[data-escaner-doc-fichero]`); no hay cámara en directo. `detectarDocumento`
  es sencillo a propósito, sin modelos: hoja clara sobre mesa más oscura
  (Otsu, la mancha clara más grande, sus extremos en las dos diagonales) y
  solo vale si ocupa el 12 % de la foto y llena su cuadrilátero contando lo
  oscuro de dentro (fila a fila, del primer píxel al último: una hoja
  escrita lo llena, una L no). **Una detección dudosa no se aplica sola**:
  devuelve null, la pantalla lo dice (`[data-escaner-doc-deteccion="manual"]`)
  y deja las esquinas en los márgenes; encontrada (`"auto"`), salen puestas.
  Las esquinas (`[data-escaner-doc-esquina]`, 44 px, arrastre o flechas) se
  corrigen siempre a mano; `[data-escaner-doc-enderezar]` o
  `[data-escaner-doc-entera]` pasan a revisar, donde arrastrar sobre el
  lienzo (`[data-escaner-doc-lienzo]`) pixela la zona (`pixelar`: tres
  bloques por el lado corto como mucho, porque un pixelado fino se lee),
  con `[data-escaner-doc-deshacer]` y la cuenta en `[data-escaner-doc-tapadas]`.
  `[data-escaner-doc-guardar]` entrega UN JPEG (lado máximo `LADO_SALIDA`,
  1800) por el `entregar` de siempre, como evidencia `foto`: la foto
  original no se guarda y el pixelado va en los píxeles. Enderezar y tapar
  vienen del Depurador LOPD de EDUmind (`perspectiva.js`, `canvas.js`), que
  es de Luis y sigue siendo una app aparte; reutilizan `aGris`, `umbralOtsu`,
  `homografia` y `aplicar` de `lectorHoja.ts`. Pendiente: detección de caras
  (el Depurador ya usa YuNet con onnxruntime-web; aquí no), cámara en
  directo, varias páginas y mejorar el contraste. Probado con fotos
  sintéticas en Chromium; **con la cámara del iPad y hojas reales, todavía
  no**: una hoja sobre una mesa clara o con sombras fuertes no se detectará
  y habrá que poner las esquinas a mano. Textos en `i18n/textos.ts`
  (`escaner.*`).
- **Con Hilo se habla por un fichero, y de él solo entra lo que se marca**
  (dic 2026; `hilo/copiaHilo.ts`, puro salvo descifrar; `hilo.test.ts` y
  `hilo-ui.test.mjs`, con la copia inventada de
  `pruebas/lib/copiaHiloInventada.mjs`). Hilo (el sociograma de EDUmind) es
  otra app, otro repositorio y otra base: MiClase no importa su código ni se
  conecta; lee la copia que el docente exporta allí (`formato:
  'edumind-hilo'`, o `'edumind-hilo-cifrado'`: PBKDF2 210.000 → AES-GCM,
  `descifrarCopiaHilo`). **Si Hilo cambia el formato de su copia, hay que
  cambiar el lector**: no comparten esquema. «Traer de Hilo»
  (`[data-hilo-abrir]` en «Equipos» → `ImportarHilo`, `[data-importar-hilo]`,
  `[data-hilo-fichero]`, `[data-hilo-cifrada]`, `[data-hilo-contrasena]`)
  lee EN MEMORIA y no guarda el fichero. El alumnado se casa
  (`casarAlumnado`) por el código de MiClase, que Hilo conserva al importar
  la clase, y si no por el nombre completo (mismas palabras, cualquier
  orden); un nombre que vale para dos no casa y quien no casa se dice
  (`[data-hilo-sin-casar]`) y no entra en nada. El grupo de la clase se
  elige solo (`grupoQueMasCasa`, `[data-hilo-grupo]`) y la toma es la más
  reciente con respuestas (`[data-hilo-toma]`). De una toma cuentan solo las
  preferencias: la percepción («espejo», preguntas `tipo: 'percepcion'`) y
  lo borrado no. Decisión de Luis (10/12/2026): **pares y equipos**. Pares
  (`paresPropuestos`, `[data-hilo-par="juntar"|"separar"]`): «junto a» solo
  los que se eligen entre sí; «no con» cualquier rechazo; ninguno sale
  marcado, y solo los marcados se SUMAN a `Alumno.juntar_con` /
  `.separar_de` (`[data-hilo-pares-guardar]`), que son datos para agrupar:
  con su interruptor apagado no se pueden marcar
  (`[data-hilo-agrupar-apagado]`). Equipos (`equiposPorAfinidad`, de MiClase
  —Hilo no forma equipos—: arranques al azar con semilla e intercambios;
  parejos, un rechazo junto pesa −40, quedarse sin nadie de los que uno
  eligió −6): `[data-hilo-proponer]` → `[data-hilo-propuesta]`, que avisa de
  `[data-hilo-sin-elegidos]` y `[data-hilo-rechazos]`, y
  `[data-hilo-equipos-crear]` crea un agrupamiento «Hilo · <toma>» de toda
  la clase; no exige el interruptor, porque guarda equipos y no por qué se
  formaron. Las elecciones de cada alumno no entran en MiClase. Probado con
  una copia inventada; **con una copia real de Luis, todavía no**. Textos en
  `i18n/textos.ts` (`hilo.*`).
- **Los medios grupos equilibrados son de David Cordones, y se le cita**
  (dic 2026; `db/mediosGrupos.ts`, puro; `medios-grupos.test.ts` y
  `medios-grupos-ui.test.mjs`). El motor es una ADAPTACIÓN a TypeScript del
  algoritmo de su «Generador de Mitjos Grups de Desdoblament» (coste,
  recocido simulado con reinicios, ciclos impares, azar con semilla), no una
  reimplementación: ese fichero queda en **AGPL v3 solo**, como la carpeta
  de AulaMap (`LICENSE`, `NOTICE`). Decisión de Luis: lo irrenunciable es
  aludir a su propiedad intelectual. La cita con enlace a su programa y a su
  repositorio (`CreditoMediosGrupos`, `[data-credito-medios-grupos]`) va
  siempre a la vista en la pestaña «Equipos» y en el diálogo, y la cabecera
  del fichero dice qué es suyo y qué cambió MiClase; las dos pruebas fallan
  si se quita. La cita tiene la misma forma que la de AulaMap: programa (con
  su nombre en el idioma de la app, `medios.creditoPrograma`; él lo tiene en
  los dos), autor con su perfil, licencia y código fuente. Comprobado el
  18/12/2026: su repositorio trae `LICENSE` (AGPL-3.0); los contenidos, CC
  BY-SA 4.0. **Antes de publicar en tiendas, o si Luis aún no le ha
  escrito, confirmarlo con el autor**. Reparte en DOS mitades, no en N
  equipos. El diálogo es `GenerarMediosGrupos` (`[data-medios-grupos-abrir]`
  en cada agrupamiento → `[data-medios-grupos]`: `[data-medios-preajuste]`,
  `[data-medios-anterior]` —otro agrupamiento de dos equipos como reparto
  anterior—, `[data-medios-neae]`, `[data-medios-generar]`,
  `[data-medios-resultado]` con `[data-medios-mitad="a"|"b"]`,
  `[data-medios-imposible]`, `[data-medios-conflictos]`,
  `[data-medios-usar]`). Proponer no guarda: «Usar este reparto» entrega dos
  equipos a la pestaña, que pregunta si sustituye a otros. **Los datos para
  agrupar** (`Alumno.sexo`, `.autonomia`, `.separar_de`, `.juntar_con`, sin
  índice ni esquema; un par vale lo anote quien lo anote) van tras el
  interruptor `agrupar` de `DatosSensibles`, apagado de serie
  (`verAgrupar()`, `[data-sensible="agrupar"]`; decisión de Luis: «con
  interruptor, como NEAE»): apagado, el diálogo lo dice
  (`[data-medios-apagado]`), no los enseña ni los usa —solo iguala tamaño y
  renueva— y la ficha no envía los campos al guardar. Encendido se editan en
  el diálogo (`[data-medios-datos]`, `[data-medios-pares]`, se escriben al
  elegir) y en la ficha (`[data-ficha-agrupar]`). No se imprimen. Quien
  escriba `miclase.sensibles` en una prueba puede omitir `agrupar`. Un
  aparato sin actualizar no enseña estos campos y no los borra. Textos en
  `i18n/textos.ts` (`medios.*`, `agrupar.*`). Pendiente: fijar a un alumno
  en una mitad (el motor lo admite, la pantalla no), retocar la propuesta a
  mano antes de usarla y traer los pares desde Hilo.
- **Los equipos son de la clase y viven en su pestaña «Equipos»** (esquema
  v11, tabla `agrupamientos`; `db/equipos.ts`, puro; `equipos.test.ts` y
  `equipos-ui.test.mjs`). Un agrupamiento («Equipos de proyecto») lleva
  `grupo_id` y, si el docente quiere, `asignatura_id` y `unidad_id`: sin
  ellos vale para todas las áreas (`agrupamientosPara` los ordena del más
  concreto al más general; la unidad no se guarda sin área). Decisión de
  Luis (nov 2026): de la clase, con área y unidad opcionales. Los equipos
  van DENTRO de la fila como array de verdad (`equipos: [{ clave, nombre,
  alumnos }]`), igual que los acuerdos de una tutoría: la fusión los compara
  como JSON, así que dos aparatos que mueven alumnos del mismo agrupamiento
  a la vez se quedan con el reparto del más reciente. Un alumno va en un
  solo equipo de cada agrupamiento (`normalizarAgrupamiento`, `moverAlumno`)
  y quien deja la clase no se enseña (`sinBajas`, al leer; lo guardado no se
  toca). La pantalla es `EquiposClase` (`[data-equipos-clase]`, recibe
  `grupoId` y no lee la clase activa): `[data-agrupamiento]`, `[data-equipo]`,
  reparto al azar (`[data-reparto-azar]`, pregunta si ya había alguien
  colocado), `[data-sin-equipo]`. Tener equipos no pone ni cambia ninguna
  nota. **Calificar por equipo es una copia que se pide**: el panel de la
  casilla enseña, a la vista y no en «Más», la franja `[data-equipo-nota]`
  (`NotaAlEquipo`) si el alumno tiene compañeros en un agrupamiento que vale
  para esa área y unidad, con «Poner esta nota a su equipo»
  (`[data-equipo-nota-poner]`, apagado sin nota). Copia con
  `copiarNotaAlEquipo` (`queries.ts`): nota y marcas de rúbrica a los
  criterios de la casilla (`destinosNota`), con `sinVinculos`; la
  observación no viaja, que es de cada alumno; una casilla del compañero
  que ya tenía nota se respeta y solo se sustituye tras `confirmar`. No se
  ofrece en un examen. Borrar una clase se lleva sus agrupamientos. Una base v10 no pasa
  por la puerta de migración: solo gana una tabla vacía. Tras desplegar,
  reiniciar el backend: `agrupamientos` está en su lista blanca.
- **Un diálogo solo se cierra «pulsando fuera» si la pulsación empezó y
  terminó en el velo** (nov 2026). `utils/velo.ts` (`instalarVelo()` en
  `main.tsx`) lo hace para TODO lo que lleve `.modal-overlay`, como
  `foco.ts`: el navegador da por clic en el velo un arrastre que empieza en
  la tarjeta y se suelta fuera (seleccionar texto deprisa), y a Luis se le
  cerraba el diálogo a medio escribir. Ese clic se corta en captura antes de
  React; uno sin puntero (`detail` 0: teclado, `.click()`) pasa. El scroll
  tampoco sale del diálogo: `overscroll-behavior: contain` en el velo y lo de
  dentro, y `none` en `html` mientras haya uno abierto (`:has`), para que el
  gesto de dos dedos no llegue a «página anterior». Un diálogo nuevo no
  necesita nada si lleva `.modal-overlay`. Prueba: `dialogos-velo-ui.test.mjs`.
  En Safari y en el iPad reales no se ha probado todavía.
- **El «Más» de una columna es una hoja que sube desde abajo** (nov 2026;
  sustituye a lo que la fase 2 (C) dice de «despliega solo esa columna»).
  `[data-columna-mas]` abre `[data-hoja-columna]` (portal a `body`, con
  `.modal-overlay` para el foco): tipo y peso, criterios con su «×» y
  «+ criterio», y las acciones secundarias como botones grandes
  (`button.hoja-accion`, con los mismos `data-…` de siempre). Pulsar una
  acción cierra la hoja; Esc y pulsar fuera, también. Luis la eligió por ser
  lo más cómodo en tablet: la cabecera ya no crece ni empuja la lista. Los
  detalles siguen ADEMÁS en la cabecera, sin sitio mientras está plegada
  (`.instr-th-detalle`), y `[data-cabeceras-toggle]` («Más en todas») los
  enseña ahí como antes; con él activo el «Más» de columna se desactiva. Una
  prueba que abra la hoja busca la acción dentro de `[data-hoja-columna]`,
  no en el `<th>`: con la hoja abierta el mismo `data-…` está dos veces.
- **El nombre del alumno en el Calificador abre su ficha rápida** (nov 2026).
  En las tres tablas (por instrumento, por criterio y «Todo el curso») el
  nombre es un botón (`NombreAlumno`, `[data-alumno-abrir]` con el id): un
  toque basta, así que valen el doble clic y mantener pulsado, que es lo que
  pidió Luis. Abre `FichaRapidaAlumno` (`[data-ficha-rapida]`, con `Dialogo`
  y `Pestanas`): «Esta área» (`[data-ficha-rapida-area]`: la nota del área
  por trimestre y la final en `[data-ficha-nota-area]`, el desglose por
  instrumento en `[data-ficha-nota-instrumento]`, las medidas y el análisis
  frente al grupo) y «Todas las áreas» (`[data-ficha-rapida-todas]`: una
  fila `[data-ficha-area]` por área, las observaciones y
  `[data-ficha-rapida-editar]`). **No calcula ni guarda nada**: las notas
  son las de `getResumenCurso` (las del boletín; las demás áreas solo se
  calculan al pedir la segunda pestaña) y para editar abre `MedidasAlumno`,
  `AnalisisAlumno` y `EditarAlumno` (exportado de `AlumnadoClase.tsx`), que
  se enseñan EN LUGAR de la ficha, no encima, para que Esc cierre uno solo.
  Las medidas van tras `verNeae`, como el sello. No hay observaciones por
  área: son las del alumno, las de siempre. Prueba:
  `ficha-rapida-ui.test.mjs`.
- **El corrector por cámara vuelve solo a la cámara tras «Guardar y
  siguiente»** y dice qué guardó (`[data-escaner-guardada]`: alumno, nota y
  «Enseña la hoja siguiente», o que ya están todas). Corrigiendo a mano no
  se avanza solo: decisión de Luis (nov 2026).
- **El lector de hojas busca la tinta antes de medir, y el corrector por
  cámara dice de qué es la nota** (nov 2026). En una foto real el papel se
  comba y la lente deforma: la parrilla cae a 1,3–1,8 mm de donde la pone la
  homografía de las cuatro marcas, y medir al lado daba 0,30–0,45 donde la
  tinta da 0,70 (a Luis, 13 dudosas de 15). `leerBurbujas` busca por
  pregunta el corrimiento común a sus burbujas con el que la más oscura da
  más (`buscarTinta`, hasta `DESFASE_MAXIMO` = 2,5 mm, centro de la meseta);
  las preguntas con tinta (≥ `UMBRAL_MARCADA`) usan el suyo y las demás el de
  las dos más cercanas que la tienen, nunca su propio máximo (encontrarían el
  número de la pregunta o el borde del círculo). Los umbrales no cambian.
  `LecturaPregunta.desfase` (mm) dice dónde se midió y `EscanerHojas` pinta
  ahí los aros. Y la nota: `EscanerHojas` enseña la de la unidad que se mira
  (`pruebaDeUnidad`), que con preguntas etiquetadas por unidad sale de menos
  preguntas de las que lista; ahora lo dice (`[data-escaner-unidad]`:
  «cuentan 8 de las 15»), marca las ajenas (`[data-escaner-otra-unidad]`),
  da los aciertos del examen entero (`[data-escaner-entero]`) y al guardar la
  nota de cada unidad (`[data-escaner-guardada-unidades]`). No calcula nada
  nuevo ni cambia lo guardado. Probado con la foto de una captura de Luis y
  con la parrilla corrida en `hoja-escaner.test.mjs` (caso 1b); **con la
  cámara del iPad, todavía no**.
- **El análisis de un alumno lo compara con su grupo y no calcula ninguna
  nota.** `db/analisisAlumno.ts` y `db/estadistica.ts` (puros,
  `analisis-alumno.test.ts`) parten de las `NotaArea` de toda la clase que
  ya da `getResumenCurso` y de las respuestas de cada examen
  (`examenesDeArea` en `queries.ts`): por área, por familia de instrumentos
  y por criterio, la nota del alumno junto a media, mediana y moda del
  grupo; sus puntos débiles (suspenso, o un punto o más bajo la mediana) y
  fuertes; y en cada examen, las preguntas que él falló (< 50 %) y la
  mayoría acertó (≥ 60 %), con `informeDePrueba`. Decisiones de Luis (nov
  2026): la **moda va sobre el calificativo** (IN·SU·BI·NT·SB), no sobre la
  nota, que con decimales no se repite; y la nota de un criterio
  **adaptado (ACI) no entra** en la estadística del grupo de ese criterio ni
  se compara ahí, siempre, con NEAE a la vista o no. La pantalla es
  `AnalisisAlumno` (`[data-analisis-alumno]`), desde Seguimiento → «Por
  alumno» (`[data-analisis-abrir]` en el nombre) y desde la ficha; es del
  docente y enseña todas las cifras. El documento
  (`informes/analisisAlumno.ts`, Lámina, por `imprimir`) lleva nombre y
  **no da cifras del grupo con menos de `MINIMO_GRUPO` (5) notas**: de tres
  se deducen las de los compañeros. El informe de una prueba sigue siendo
  del grupo y sin nombres.
- **Las respuestas de un alumno se cruzan entre exámenes, y la comparativa
  depende de a quién va el documento** (dic 2026, fase 1 del expediente del
  alumno; `db/respuestasAlumno.ts`, puro, `respuestas-alumno.test.ts`).
  `respuestasDeAlumno(examenes, alumno, notasArea?)` da cada pregunta
  corregida de los exámenes de un área (`examenesDeArea`) con su acierto de
  la clase y de los de media parecida (`{ pct, n }`), y los criterios a los
  que va: el suyo si el examen lo evalúa (`criterioPropio`) o, si no, todos
  los del examen. No calcula nada: es `analizarExamen` pasado dos veces
  (`PreguntaAnalizada.nGrupo` dice de cuántos exámenes sale el índice).
  `resumenPorCriterio` y `resumenPorAspecto` agrupan a través de los
  exámenes, ponderando por los puntos de cada pregunta; las preguntas sin
  criterio propio van juntas (`clave: null`) para no inflar cada criterio.
  `flojo` es menos de la mitad; `bajoLaClase`, `MARGEN_BAJO_CLASE` (20)
  puntos o más bajo la clase. **Decisión de Luis (10/12/2026): lo que se
  entrega al alumnado no compara; el informe para la familia, el del docente
  y el acta de evaluación sí.** Lo aplica una sola función,
  `paraDestinatario(respuestas, 'alumnado'|'familia'|'docente'|'acta')`:
  alumnado sin comparativas; familia solo frente a la clase y sin cifra con
  menos de `MINIMO_GRUPO` exámenes; docente y acta, todo. Un documento nuevo
  sobre un alumno pasa por ella, no decide por su cuenta. La pantalla es la
  sección `[data-analisis-respuestas]` de `AnalisisAlumno` (docente):
  `[data-respuestas-criterio]` (con `data-flojo`, `data-bajo-clase`),
  `[data-respuestas-aspecto]`, `[data-respuestas-falladas-toggle]` y
  `[data-respuesta-fallada]` con `[data-respuesta-grupo]` y
  `[data-respuesta-criterios]`. Sus textos están en `i18n/textos.ts`
  (`respuestas.*`); el resto del diálogo sigue a mano. La hoja del examen
  para el alumnado y los documentos que ya había no cambian todavía.
- **El expediente del alumno es una página, y no calcula ni guarda nada**
  (dic 2026, fase 2; `pages/Expediente/ExpedientePage.tsx`, ruta
  `/expediente/<alumno>?grupo_id=<clase>`; `expediente-ui.test.mjs`). Reúne
  lo que estaba en tres diálogos. La clase es la de `?grupo_id=` o la activa
  (como la pestaña «Alumnado», puede no ser la de la barra) y el alumno se
  busca en ella: si no está, `[data-expediente-vacio]`. Secciones, cada una
  `<section data-expediente-seccion>` (la fase de imprimir las recorrerá):
  `notas` (todas las áreas con `getResumenCurso`, fila
  `[data-expediente-area]`, `[data-expediente-final]`,
  `[data-expediente-ver-area]`), `area` (`AnalisisAlumno` con `enPagina`:
  sin diálogo, sin historial de tutorías y siguiendo el área que le dan),
  `tutorias` (`HistorialTutorias`, `[data-expediente-preparar]`), `medidas`
  (solo con NEAE a la vista), `evidencias` (solo encendidas) y `datos`
  (`[data-expediente-observaciones]`, `[data-expediente-editar]`). Editar
  abre lo de siempre (`EditarAlumno`, `MedidasAlumno`, `EvidenciasGaleria`)
  y al cerrar se relee. `[data-expediente-anterior]` y `-siguiente` recorren
  la clase; `[data-expediente-volver]` va a su alumnado. Se entra por
  `[data-expediente-abrir]` (tarjeta del alumno en `AlumnadoClase`; no sale
  en modo anónimo) y `[data-ficha-rapida-expediente]` («Todas las áreas» de
  la ficha rápida). El marco Lámina la marca en «Mis clases»
  (`tambien: ['/expediente']`). Es pantalla del docente: todas las
  comparativas. Textos en `i18n/textos.ts` (`expediente.*`). Pendiente:
  imprimir por secciones y por destinatario, calificar solo a ese alumno y
  los datos personales y médicos (sin decidir).
- **El expediente se imprime eligiendo primero para quién** (dic 2026,
  fase 3; `expediente.test.ts` y el paso 2b de `expediente-ui.test.mjs`).
  `db/expediente.ts` (puro) decide qué SECCIONES (`notas`, `analisis`,
  `respuestas`, `tutorias`, `medidas`, `datos`) se ofrecen a cada
  destinatario y cuáles salen marcadas (`seccionesPara`; `seccionesValidas`
  descarta lo que no le toca aunque se pida) y cuándo se dan las cifras del
  grupo de una nota (`comparaCon`: alumnado nunca; familia con
  `MINIMO_GRUPO`; docente y acta siempre). Al alumnado, notas y respuestas;
  a la familia todo menos `datos` (las observaciones son notas del docente),
  con `medidas` sin marcar; docente todo; acta lo académico marcado.
  `informes/expediente.ts` (`documentoExpediente`, Lámina, puro) monta el
  documento con lo que reúne `informes/expedienteDatos.ts`
  (`reunirExpediente`: todas las áreas de la clase) y pasa las respuestas
  por `paraDestinatario`; marca `data-expediente-para` y
  `data-expediente-doc="<sección>"`. El diálogo es `ImprimirExpediente`
  (`[data-imprimir-expediente]`: `[data-imprimir-exp-para]`,
  `[data-imprimir-exp-explica]`, `[data-imprimir-exp-seccion]`,
  `[data-imprimir-exp-imprimir]`, `[data-imprimir-exp-guardar]`); abre
  «para mí». Se abre con `[data-expediente-imprimir]` (entero) o con
  `[data-expediente-imprimir-seccion]` de cada sección (solo esa; la del
  área trae `analisis` y `respuestas`). Dentro del expediente,
  `AnalisisAlumno` no enseña su «Imprimir informe»: ese documento no sabe
  de destinatarios. **`documentoAnalisisAlumno` y los informes de examen y
  de actividad siguen con su regla de antes** (con nombre → `MINIMO_GRUPO`
  para todos); pasarlos por destinatario está pendiente. Las medidas solo
  salen con NEAE encendido en el aparato.
- **El Calificador puede quedarse en un solo alumno** (dic 2026, fase 4 del
  expediente; paso 4b de `expediente-ui.test.mjs`). `/evaluacion?alumno=<id>`
  (se lee una vez, al montar `EvaluacionPage`) deja `alumnos` en esa fila;
  como todas las vistas y pasadas reciben `alumnos` de ahí, valen sin tocar
  («Todo el curso» recibe `resumen` con `alumnos` filtrado). Es solo un
  filtro de lo que se ve: no hay otra forma de calificar ni se guarda nada
  distinto. Aviso a la vista, no plegado: `[data-solo-alumno]` con
  `[data-solo-alumno-quitar]` («Ver toda la clase») y
  `[data-solo-alumno-expediente]`. **Vaciar, mover y pegar columna siguen
  siendo de toda la clase**, y el aviso lo dice: esas funciones no miran la
  lista de la pantalla. Un alumno que no es de la clase enseña la clase
  entera. Se llega con `[data-expediente-calificar]` (fila de cada área en
  el expediente); abre en la unidad que el Calificador recuerde para esa
  área. Textos en `i18n/textos.ts` (`soloAlumno.*`).
- **La salud del alumno va tras su propio interruptor, apagado de serie, y
  no se imprime sola** (dic 2026, fase 5 del expediente; decisión de Luis:
  «como NEAE»). `Alumno.salud` (texto libre: alergias y pautas, no
  diagnósticos), `Alumno.contacto_familia` y `Alumno.fecha_nacimiento` van
  sin índice ni esquema y se escriben en `EditarAlumno`
  (`[data-ficha-nacimiento]`, `[data-ficha-contacto]`, `[data-ficha-salud]`
  con `[data-aviso-salud]`). `DatosSensibles` gana `salud`
  (`verSalud()`, `[data-sensible="salud"]` en `AjustesDatosSensibles`, con
  `confirmar`): apagada, la ficha no la ofrece, el expediente no la enseña
  (`[data-expediente-salud]`) y guardar la ficha NO envía el campo, así que
  lo guardado se conserva. La primera resolución la enciende si el aparato
  ya tenía alguna anotada. En el expediente impreso es la sección `salud`:
  solo se ofrece al docente y al acta, nunca sale marcada y exige el
  interruptor (`reunirExpediente` con `verSalud`); nacimiento y contacto
  salen en `datos`, que tampoco va al alumnado ni a la familia. Quien
  escriba `miclase.sensibles` en una prueba puede omitir `salud` (cuenta
  como apagada). `PRIVACIDAD.md` lo describe. Un aparato sin actualizar no
  enseña estos campos y, como `actualizarAlumno` es parcial, no los borra.
- **El informe de una prueba tiene dos lecturas: «El grupo» y «Un alumno»**
  (nov 2026, `PROPUESTA_EXAMENES_E_INSTRUMENTOS.html`, fase 5).
  `InformePrueba` lleva `[data-informe-de="grupo"|"alumno"]`; con un alumno
  (`[data-informe-alumno]`, solo los corregidos) enseña
  `[data-informe-individual]`: su nota, su acierto por etiqueta o criterio
  (`[data-informe-ejes]`) y TODAS las preguntas que falló
  (`[data-informe-falladas]`, `AnalisisExamen.falladas`: menos de la mitad de
  los puntos, de la más acertada por el grupo a la menos). Se compara con la
  clase o con los de **media parecida** (`[data-informe-comparar]`,
  `alumnosDeMediaParecida` en `db/analisisAlumno.ts`, puro: compañeros con
  el examen corregido y la nota del área —la final de `getResumenCurso`, que
  incluye esa prueba— a `MARGEN_PARECIDOS` (1 punto) o menos; si no llegan a
  `MINIMO_GRUPO`, los cinco más cercanos). Nada se calcula en la pantalla:
  es `analizarExamen(examen, alumno, { solo })`. El documento
  (`informes/informeAlumnoPrueba.ts`, Lámina) lleva nombre, vale para la
  familia, compara SOLO con la clase y calla sus cifras con menos de
  `MINIMO_GRUPO` exámenes (`[data-informe-pocos]` lo avisa); el grupo de
  media parecida es solo de la pantalla del docente. **Al imprimir, por
  defecto va en una hoja A4** (`[data-informe-formato]` = una · completo;
  `documentoUnaPagina`): una tabla con cada pregunta, sus puntos y el
  **nivel alcanzado** (`PreguntaAnalizada.nivel`, de `nivelAlcanzado` en
  `db/prueba.ts`: nivel de corrección, escala o test; solo lee), con la
  letra que baje `densidadUnaPagina` (de 9 a 6 pt; hasta ~35 preguntas con
  rúbrica larga caben). **La hoja es personal: ninguna cifra de la clase**
  (decisión de Luis, 23/11/2026), solo su corrección: el nivel marcado, la
  respuesta correcta (`clave`, o la opción buena de un test) y, si no hay
  nivel, el reparto (`correccion`); las `notas` de corrección no salen, son
  del docente. Con todo eso caben unas 20 preguntas.
  `[data-informe-imprimir-clase]` imprime una hoja por alumno corregido.
  Se entra además con
  `alumnoInicial` desde el corrector de la casilla
  (`[data-informe-alumno-abrir]`) y desde Seguimiento → Por alumno
  (`[data-analisis-informe-examen]`). Para rúbricas, listas, escalas y
  diario, el informe es el de la nota siguiente.
- **El informe de un alumno en una actividad con rúbrica o con diario**
  (fase 6 de la misma propuesta, nov 2026). `db/informeActividad.ts` (puro,
  `informe-actividad.test.ts`) no calcula ninguna nota: la del alumno y las
  del grupo son las guardadas en la casilla. `analizarActividad(actividad,
  alumno, { solo })` da, con rúbrica (o lista de control, o escala), cada
  indicador con su nivel, su porcentaje del nivel máximo y el del grupo, los
  **flojos** (menos de la mitad del nivel máximo, del más bajo al menos) y
  los sin marcar, que no cuentan como cero; con diario —y en una rúbrica que
  ha evolucionado—, los registros del más antiguo al más reciente en nota
  (`notaDeRegistro`) y la tendencia (medio punto o más entre el primero y el
  último). Las marcas van por el NOMBRE del indicador: una rúbrica editada
  después deja «sin marcar» lo renombrado. Los datos los trae
  `actividadesDeArea(asignatura, solo?)` (`queries.ts`), por instrumento,
  unidad y trimestre; un instrumento con examen en esa unidad no sale (es de
  `examenesDeArea`) y una actividad de nota directa tampoco. La pantalla es
  `InformeActividad` (`[data-informe-actividad="rubrica"|"diario"]`, hecha
  con `Dialogo`): `[data-informe-alumno]`, `[data-informe-comparar]` (clase o
  media parecida, la misma regla que el examen),
  `[data-informe-indicadores]` (filas `tr[data-indicador]`, con
  `data-flojo`), `[data-informe-flojos]`, `[data-informe-registros]`. Se abre
  desde el «Más» de la columna (`[data-informe-actividad-abrir]`, solo dentro
  de una unidad y en columnas que no son examen ni «sin herramienta»), desde
  el panel de la casilla («Informe de … en esta actividad») y desde
  Seguimiento → Por alumno (`[data-analisis-actividad]`,
  `[data-analisis-informe-actividad]`). El documento
  (`informes/informeAlumnoActividad.ts`, Lámina) lleva nombre, compara SOLO
  con la clase, calla la nota del grupo con menos de `MINIMO_GRUPO` notas y
  la cifra de un indicador con menos de `MINIMO_GRUPO` marcas, y **las
  observaciones del docente no se imprimen salvo que marque
  `[data-informe-observaciones]`**: suelen ser notas para él. Prueba de
  pantalla: `informe-actividad-ui.test.mjs`.
- **Cada pantalla de calificar lleva «Editar» en la cabecera** (fase 1 de la
  misma propuesta). `BotonEditarActividad` (`[data-editar-actividad]`, en
  `FichaActividad.tsx`) está en «Evaluar hoy», la pasada con rúbrica, la
  nota directa y la franja del panel de la casilla, y abre
  `[data-ficha-actividad]`, una hoja desde abajo (portal, `.modal-overlay`):
  nombre (`[data-ficha-nombre]`, guarda al salir del campo), tipo, con qué
  se evalúa (`[data-ficha-herramienta]` = examen · rubrica · diario ·
  ninguna, con «Editar la rúbrica» o `BotonesHerramienta`) y la regla de
  varios registros; peso y criterios solo se enseñan. No guarda por su
  cuenta: `actualizarInstrumento` y el `RubricaEditor` de siempre. Luis: el
  desplegable pequeño de «Evaluar hoy» no dejaba editar el instrumento.
- **El nombre de una actividad se cambia en la unidad que se mira, no en
  todas** (nov 2026; Luis: «lo que se edita en una ud, se queda en esa ud
  salvo que se indique lo contrario»). `Instrumento.nombre` es el general e
  `Instrumento.nombres_unidad` (unidad → nombre, sin índice ni esquema)
  guarda el propio de la unidad que lo llame distinto; `db/nombreActividad.ts`
  (puro, `nombre-actividad.test.ts`: `nombreEnUnidad`, `tieneNombrePropio`,
  `alRenombrar`). Se resuelve UNA vez en `getMatrizEvaluacion`
  (`CeldaInstrumento.nombre` es el de la unidad, con `nombre_general` y
  `nombre_propio`; `familia_nombre` igual), así que el Calificador, «Qué
  evalúo → Por unidad» y «Exámenes y pruebas» dicen lo mismo; «Todo el
  curso», «Pesos del área» y los informes enseñan el general. Se escribe
  solo con `renombrarInstrumento(id, nombre, unidad?)`: con unidad, solo
  ahí; sin ella, el general y se quitan los propios. Dentro de una unidad
  el lápiz de la columna y la ficha «Editar» guardan solo en ella SIN
  preguntar y lo dicen, con el botón que lo lleva a todas
  (`[data-renombrar-todas]` en `[data-columna-aviso]`;
  `[data-ficha-nombre-alcance="unidad"|"general"]`,
  `[data-ficha-nombre-todas]` y `[data-ficha-nombre-general]` en la ficha):
  un diálogo con dos salidas haría que Esc eligiera una. Renombrar en «Pesos
  del área» cambia el general y deja los propios. Un aparato sin actualizar
  enseña el nombre general en todas partes.
- **«Qué evalúo» tiene dos pestañas: «Por unidad» y «Pesos del área»** (fase
  2 de la misma propuesta). `InstrumentosManager` abre «Por unidad»
  (`QueEvaluoPorUnidad`, `[data-que-por-unidad]`) en un área con unidades,
  con la unidad del Calificador (`unidadActual`) o la primera; la pestaña
  elegida se recuerda en el aparato (`miclase.queevaluo.vista`) y sin
  unidades solo existe «Pesos del área», que es el gestor de siempre, entero
  (`[data-familia-bloque]`, `FamiliaHijos`). Por unidad se elige una
  (`[data-que-unidad]`) y sale cada instrumento (`[data-unidad-instrumento]`)
  con lo que se usa EN ELLA (`[data-unidad-actividad]`: herramienta,
  porcentaje, criterios en `data-criterios` y «Editar» con la ficha); una
  actividad sin criterios en la unidad no sale. No calcula ni guarda por su
  cuenta: las filas son las columnas del Calificador (`getMatrizEvaluacion`
  con el trimestre de la unidad + `columnasPorInstrumento`) y los criterios
  se escriben con `asignarCriterioAColumna`/`quitarCriterioDeColumna`.
  «+ actividad en esta unidad» (`[data-unidad-anadir]`) crea una
  (`crearInstrumentoHijo`) o trae una de otra unidad
  (`[data-unidad-anadir-cual]`), con los criterios del instrumento ya
  marcados; **la primera actividad de un instrumento con notas o herramienta
  a su nombre también se crea ahí**, y al aceptar pregunta con
  `ConvertirFamilia`, igual que «Pesos del área» (nada se crea hasta
  contestar): antes mandaba a la otra pestaña (`[data-unidad-primera-con-datos]`,
  que ya no existe) y Luis no podía añadir un segundo examen a la unidad. Los
  criterios de la unidad que nada evalúa van en `[data-unidad-sin-actividad]`.
  **Quitar y eliminar también se hace aquí** (30/11/2026; Luis: «nos
  olvidamos de esta función»): cada actividad lleva `[data-unidad-quitar]` y
  cada instrumento `[data-unidad-instrumento-quitar]`, que despliegan
  `[data-unidad-quitar-panel]` con lo que guardan (`[data-quitar-uso]`,
  `usoDeInstrumento`) y dos salidas, cada una con su `confirmar`:
  `[data-quitar-de-unidad]` (`retirarInstrumentoDeUnidad`: solo la unidad
  que se mira, las notas se conservan; no se ofrece si ahí no se usa) y
  `[data-quitar-del-area]` (`eliminarInstrumento`, con cifras y `peligro`).
  La fila directa de un instrumento sin actividades se quita desde su
  cabecera. No hay borrado nuevo: son las funciones de «Pesos del área».
  Las pruebas que trabajan con lo de toda el área llaman a
  `gestorEnPesosDelArea(p)` (`pruebas/lib/entorno.mjs`) antes de navegar. La
  ficha «Editar» cierra con Esc sin cerrar lo de debajo y acepta `capa`.
  Luis: el gestor era «complejísimo», todo mezclado.
- **«Exámenes y pruebas» va por área y por unidad** (fase 3 de la misma
  propuesta). `ExamenesConHoja` pone una pestaña por área de la CLASE ACTIVA
  (`[data-examenes-clase]`, `Pestanas`; la elegida no cambia el área de la
  barra) y dentro `AreaDeExamenes` (`[data-area-examenes]`): un bloque por
  unidad (`[data-unidad-bloque]`) con una fila por actividad
  (`[data-fila-actividad]`, `data-nombre`, `data-herramienta` = examen ·
  rúbrica · diario · sin herramienta). Las filas son las columnas del
  Calificador (`getMatrizEvaluacion` con el trimestre de la unidad +
  `columnasPorInstrumento`); nada se calcula ni se guarda aquí. Con examen
  PROPIO de esa unidad la fila lleva además `data-examen` y los botones de
  siempre (`[data-examen-editar]`, `-imprimir`, `-informe`, `-corregir`); sin
  él, «Editar» es la ficha de la actividad (`[data-editar-actividad]`), desde
  la que se define el examen o la rúbrica, y si usa el examen de otra unidad
  o el general lo dice. «Calificar» (`[data-fila-calificar]`) lleva a esa
  unidad del Calificador por URL. **Ningún examen se esconde**: los del área
  que no caen en una fila (generales, o de un instrumento sin criterios en su
  unidad) van en `[data-examenes-sueltos]`; los de otras clases, plegados
  tras `[data-examenes-otras-toggle]` (`[data-examenes-otras]`); y sin clase
  activa o sin áreas queda la lista de siempre, con todo. `[data-examen]`
  sale una vez por examen, así que las pruebas que buscaban una fila por su
  título siguen valiendo. El bloque `[data-modelos]` enseña lo guardado en
  los bancos de rúbricas y de exámenes (`[data-modelos-toggle]`,
  `[data-modelo="rubrica"|"examen"]`); usarlos desde ahí y los modelos de
  serie son de la fase 4. Prueba: `examenes-area-ui.test.mjs`.
- **Una rúbrica puede ser de una unidad, con la general de reserva** (fase 4
  de la misma propuesta; decisión de Luis: «es la clave del proceso de
  evaluación»). Sin esquema nuevo: `Rubrica.unidad_id`, el campo que ya
  usaban los exámenes. `getRubrica(instrumento, unidad?)` resuelve como
  `getPrueba`: la propia de la unidad y, si no hay, la general (`unidad_id`
  null); sin unidad, siempre la general. `guardarRubrica` escribe una fila
  por instrumento Y unidad —guardar la de una unidad no toca la general ni
  las de otras— y `eliminarRubrica(instrumento, unidad)` retira solo esa
  (sin segundo argumento, todas). Quien lee la rúbrica para calificar pasa
  la unidad (`SesionInstrumento`, `CeldaEvaluacion`, `EvaluacionRapida`); el
  gestor del área y la cabecera de columna siguen con la general. En la
  matriz, `tiene_rubrica` es «tiene la de esta unidad o la general» y
  `CeldaInstrumento.rubrica_propia` dice si es la propia. `RubricaEditor`
  recibe `unidadId`/`unidadNombre` y enseña «Esta rúbrica vale para»
  (`[data-rubrica-alcance]`, `[data-rubrica-alcance-select]` = general ·
  unidad): abre la que toca y guarda donde diga el selector; eliminar la
  propia avisa de que la unidad vuelve a la general. Mover lo de una familia
  a un hijo solo choca con la rúbrica de la MISMA unidad. Las notas ya
  puestas no cambian al estrenar una rúbrica propia: como al editar una
  rúbrica, sus marcas son de la anterior. **Un aparato sin actualizar no
  distingue la propia de la general** (abre la primera fila y, si guarda,
  escribe en ella): hay que actualizar todos antes de usarlo.
- **Los modelos de serie viven en el código** (`db/modelosDeSerie.ts`, puro:
  rúbrica de exposición oral, lista de control del cuaderno, escala de
  trabajo en equipo), no en la tabla: sembrarlos los triplicaría al
  sincronizar. Se eligen en la ficha «Editar» de una actividad
  (`[data-ficha-modelos]` → `ElegirModelo`, `[data-elegir-modelo]`,
  `[data-modelo-elegir="serie:<id>"|"banco:<id>"]`, con las rúbricas del
  banco del docente al lado) y **se copian** al `RubricaEditor` (prop
  `modelo`): nada se guarda hasta «Guardar rúbrica», y adaptarlo no cambia
  el modelo ni otras actividades. «Exámenes y pruebas» los enseña en
  `[data-modelo-serie]`. Los exámenes del banco se siguen eligiendo dentro
  del editor de examen. Prueba: `rubrica-unidad-ui.test.mjs`.
- **«Evaluar sin enredos»** (14/12/2026, `PROPUESTA_EVALUAR_SIN_ENREDOS.html`;
  Luis: «Qué evalúo» mezclaba pesos, unidades y herramientas). (1) **Nota a
  mano sobre examen o rúbrica**: `[data-nota-a-mano-abrir]` en el panel de la
  casilla abre `NotaExpress` con `modo="mano"` (`[data-nota-a-mano]`, sin
  pasar de alumno ni quitar al repetir) y guarda con `ponerNotaAMano`
  (`queries.ts`): con examen, en todos sus criterios; la nota anterior queda
  como fantasma con `MOTIVO_NOTA_A_MANO`, que es también la marca de «puesta
  a mano» (`data-nota-de="mano"`, `[data-nota-puesta-a-mano]`); una segunda
  nota a mano conserva el fantasma del examen. Las respuestas no se tocan;
  `nota_prueba` cae al cambiar la nota. `quitarNotaAMano`
  (`[data-nota-a-mano-quitar]`, «Volver a la del examen») devuelve la nota y
  llama a `anotarNotasDePrueba`. Recorregir el examen la sustituye. (2) **Un
  examen sin guardar ni tocar abre con `InicioExamen`** (`[data-examen-inicio]`,
  `[data-examen-partida="importar|pegar|ia|banco|blanco"]`, con `BotonPartida`
  de `RubricaEditor`): ojo, un examen nuevo ya trae diez preguntas de
  plantilla, así que «vacío» es `cargadaId == null && !sucio && !partida`. El
  banco ya no se abre solo: el inicio lo recomienda si hay alguno, y abierto
  SUSTITUYE al formulario. «Mi banco», «Importar», las descargas y
  «Compartir» van en `[data-examen-barra]`, arriba. Las pruebas esperan al
  editor con `examenListo(editor)` de `pruebas/lib/entorno.mjs`, que pulsa
  «Empezar en blanco» si sale el inicio. (3) **Qué es · con qué se corrige**:
  la ficha dice «Qué es» y «Con qué la corriges» (antes del peso), y los
  selectores de tipo de una ACTIVIDAD (`FamiliaHijos`, `FichaActividad`,
  `QueEvaluoPorUnidad`) usan `tiposParaElegir(actual)`, que quita «Rúbrica»
  (`TIPOS_RETIRADOS_DE_LA_ELECCION`) salvo a quien ya la tiene. Los de un
  INSTRUMENTO siguen con la lista entera: crear uno de tipo rúbrica abre su
  rúbrica. (4) **«Pesos
  del área» por unidad**: con unidades, `FamiliaHijos` recibe `onIrPorUnidad`
  y enseña `[data-reparto-unidades]` (`repartoPorUnidad`, `db/repartoUnidades.ts`,
  puro: porcentajes de `porcentajesEnFamilia` entre las actividades que se
  usan en cada unidad, «recupera» para la recuperación; cabeceras con
  `etiquetaCortaDeUnidad`, que comparte `numeroDeUnidad` con el Calificador),
  `[data-actividades-sin-unidad]` y `[data-ir-por-unidad]`. **No se quitó
  crear desde «Pesos del área»** (era la propuesta): «+ Actividad en todas
  las unidades» (`[data-hijo-nuevo]`) y el asistente («Proponer actividades
  típicas») hacen lo que «Por unidad» no hace de una vez. Con unidades, el
  gestor ya no enseña «Examen» y «Rúbrica» generales en la cabecera del
  instrumento. Pruebas: `nota-a-mano-ui`, `pesos-por-unidad-ui`,
  `reparto-unidades.test.ts`.
- **El informe de una prueba se calcula entero en el aparato y es del grupo,
  no de nadie.** `db/informePrueba.ts` (puro, `informe-prueba.test.ts`)
  recibe la definición y las respuestas que ya guarda cada nota
  (`respuestasDeExamen` en `queries.ts`, sobre `correccionesDeExamen`) y da:
  por pregunta, aciertos, fallos y en blanco (test) o puntos medios (puntos y
  niveles), con un índice de acierto 0-100 común; el orden por dificultad;
  la nota media por criterio con `notaDePrueba`, la misma que puso la nota al
  alumno; y los **ejes** del radial, que son los aspectos si alguna pregunta
  trae `PreguntaPrueba.aspecto` (texto libre, sin índice, dentro del JSON;
  columna «Aspecto» en el editor tras `[data-aspectos-toggle]`, y en xlsx,
  md y json) y si no los criterios. La lectura es heurística (`redactar`):
  reglas fijas sobre los porcentajes, cada frase comprobable en la tabla;
  nada de IA. El gráfico es `radialSVG`, SVG puro sin librerías (barras con
  menos de tres ejes). El documento (`informes/informePrueba.ts`, Lámina) no
  lleva nombres de alumnos y sale por `imprimir`/`descargarHTML`. Se abre
  desde la cabecera de la columna (`[data-informe-abrir]`, plegado) y desde
  «Exámenes y pruebas de evaluación» (`[data-examen-informe]`), en `InformePrueba`.
- **Una nota puesta no se pierde nunca por un recálculo.** La que cambia —o la
  que se queda sin nota— deja su valor como fantasma en
  `Calificacion.valor_anterior`: a la vista (columna duplicada y
  semitranslúcida en la matriz), sin contar —todo el cálculo lee `valor`— y
  recuperable desde el panel de la casilla. Decisión expresa de Luis: retirar
  la nota sin más, aunque fuera coherente, no es aceptable.
- **Las unidades son estancas** (esquema v7). La casilla se identifica por
  alumno, instrumento, criterio, trimestre **y unidad** (índice compuesto de
  `calificaciones` y `diario`): el mismo criterio con el mismo instrumento
  en la UD3 y la UD4 del trimestre son dos notas. Luis anotaba en una y
  aparecía en la otra. Consecuencias que no hay que romper: (1) toda escritura
  lleva `unidad_id` numérico (`saveCalificaciones` y `anadirRegistro` fallan
  sin él; IndexedDB no indexa una fila con la unidad en blanco); un área sin
  unidades califica en el cajón `SIN_UNIDAD` (0) vía `claveUnidad`. (2) «Todo
  el curso» funde las unidades por casilla con `fundirUnidades`
  (`calculo.ts`): media simple, cada unidad cuenta igual, y `calcularNotaArea`
  la aplica ANTES de ponderar por instrumento y familia, porque si no un
  instrumento con nota en dos unidades pesaría el doble y el 20/80 de la
  programación dejaría de cumplirse. (3) Las filas sin unidad —copias
  anteriores a la v7, paquetes de un aparato sin actualizar— reciben la suya
  con la regla pura de `db/migracionUnidades.ts` (la que ya traen; si no, la
  unidad del trimestre que programa ese criterio con ese instrumento; si no,
  la única; si no, la primera; si el área no tiene unidades, `SIN_UNIDAD`),
  en el `upgrade()`, en `importarDatos` y en `asignarUnidadesPendientes` tras
  cada sync. (4) La migración no abre la base sin más: `PuertaMigracion`
  (delante de `App` en `main.tsx`) detecta la versión instalada sin disparar
  el upgrade, exporta una copia `.miclase` cifrada desde una instancia
  `new MiClaseDB(versionInstalada)` y solo después deja abrir; el Inicio
  enseña `AvisoMigracionUnidades` con el resumen que dejó el upgrade en
  `localStorage`. Un aparato con la versión anterior que sincronice puede
  retirar notas que el nuevo ya distingue: hay que actualizar todos antes
  de volver a calificar, y así lo dicen la puerta y el aviso.
- **Las unidades de un trimestre cuentan igual salvo que el área diga otra
  cosa.** `Asignatura.regla_unidades` (sin índice; `REGLAS_UNIDADES`,
  `normalizarReglaUnidades`): `iguales` (por defecto, lo de siempre) o `peso`,
  que pondera cada unidad por `Unidad.peso`, el «% Peso» de PROENS.
  `pesosDeUnidades(regla, unidades)` (`calculo.ts`, puro) da los pesos o
  `undefined` si cuentan igual, y `fundirUnidades(cals, pesosUnidad)` hace la
  media ponderada; una unidad sin peso entra con la media de las que lo
  tienen, y sin ningún peso escrito todas cuentan igual. Lo pasan TODOS los
  que funden: `calcularNotaArea` (`opciones.pesosUnidad`, desde
  `getResumenCurso`, `ExplicacionNota`, `informes/datos.ts` y Seguimiento),
  `getMatrizEvaluacion` y `getResumenPorCriterio` (`pesosUnidadDeArea`); si
  uno no lo pasara, «Todo el curso» y el boletín discreparían. Se elige en
  «Nota final» (`[data-regla-unidades]`), donde con `peso` se editan los
  pesos de cada unidad (`[data-peso-unidad]`), y `ExplicacionNota` lo dice
  (`[data-explicacion-unidades]`). La nota de cada unidad no cambia. Decisión
  de Luis (auditoría de nov 2026): que se pueda elegir por área.
- **La nota final del curso sale de una sola función**, `notaFinal` en
  `calculo.ts`, con la regla que declare el área (`Asignatura.regla_final`,
  sin índice: ponderada por `pesos_trimestres` —lo de siempre y el valor por
  defecto—, continua = el último trimestre con nota, más alta, mediana). La
  misma regla se aplica a la final de cada criterio y a la del área, para
  que «Todo el curso», el boletín y «de dónde sale esta nota» coincidan.
  Mediana y más alta no son lineales: la final del área se calcula con la
  regla sobre sus tres notas de trimestre, no sumando las finales de los
  criterios, y `ExplicacionNota` lo avisa. Porcentajes y regla se editan en
  la pestaña «Nota final» del panel de áreas (`NotaFinalPanel`); antes los
  porcentajes solo se escribían al crear el área. Decisión de Luis: lo
  normal es la media de los tres, pero hay docentes que no lo hacen así. La
  recuperación automática de un criterio suspenso que una unidad posterior
  supera NO está hecha; la recuperación que hay es una actividad (nota siguiente).
- **La recuperación es una actividad que mejora la nota de su instrumento, y
  no escribe encima de nada** (nov 2026; `db/recuperacion.ts`, puro;
  `recuperacion.test.ts` y `recuperacion-ui.test.mjs`). Decisiones de Luis
  (23/11/2026): es una actividad propia dentro de un instrumento
  (`Instrumento.recuperacion` = 'mejor' | 'sustituir' | 'tope', sin índice ni
  esquema), con su columna en la unidad que se recupera; **recupera solo lo
  de su instrumento** (examen 3 al 80 %, tabla 8 al 20 %, recuperación 6 →
  el examen cuenta 6, la tabla sigue en 8, el criterio queda en 6,4); la
  regla se elige en cada recuperación (la mejor de las dos · la de la
  recuperación · la mejor con tope de 5, `notaRecuperada`); y entra quien
  tiene nota en ella, criterio a criterio. `aplicarRecuperaciones(crudas,
  instrumentos)` va ANTES de `fundirUnidades` y `fundirHijosEnFamilias`,
  porque necesita la unidad de cada casilla: por alumno, criterio,
  instrumento, trimestre y unidad compara la media ponderada de las demás
  actividades con la de la recuperación; si la regla la cambia, esas
  actividades entran todas con la nota recuperada (virtual) y la
  recuperación no entra como una más; sin nada que recuperar en esa casilla,
  cuenta como una actividad. Lo llaman TODOS los que funden
  (`calcularNotaArea`, `getMatrizEvaluacion`, `getResumenPorCriterio`,
  `ExplicacionNota`): si uno no lo hiciera, boletín y matriz discreparían.
  En la matriz la columna de cada actividad enseña la nota que se le puso y
  solo lo que resume el instrumento va recuperado (`MatrizEvaluacion.recuperaciones`
  dice cuáles); `ExplicacionNota` lo cuenta en `[data-explicacion-recuperacion]`.
  Una recuperación no reparte porcentaje: `pct_familia`, «Pesos del área»
  (`[data-hijo-recuperacion]`, donde se cambia la regla) y el peso medio de
  una actividad nueva la dejan fuera. Se crea en «Qué evalúo → Por unidad»
  con «+ recuperación en esta unidad» (`[data-unidad-recuperacion]`,
  `[data-unidad-anadir-regla]`; si ya hay una en otra unidad, propone
  traerla: es la misma actividad). Su columna, sin examen ni rúbrica
  propios, abre `SesionRecuperacion` (`[data-recuperacion-abrir]` →
  `[data-recuperacion]`): salen los alumnos con algún criterio suspenso con
  ese instrumento en la unidad (`notasParaRecuperar`, `notasARecuperar`;
  `[data-recuperacion-todos]` enseña la clase entera), cada uno con sus
  criterios (`[data-recuperar-criterio]`, marcados los suspensos, con «tenía
  X → queda Y») y la nota va SOLO a los marcados, con `sinVinculos`.
  Pendiente: con examen o rúbrica propios la recuperación se califica como
  cualquier actividad y la nota va a todos sus criterios, sin la propuesta
  por alumno; «Pegar columna» y el panel de la casilla por instrumento
  tampoco la aplican. **Un aparato sin actualizar cuenta la recuperación
  como una actividad más** (promedia en vez de aplicar la regla): hay que
  actualizar todos antes de usarla.
- **Una casilla tiene una sola fila que cuenta** (`masReciente` en
  `queries.ts`: la de `updated_at` más reciente y, a igualdad, menor id). Dos
  aparatos que califican la misma casilla antes de sincronizar crean dos
  filas vivas con la misma clave y distinto id. Toda lectura de
  `calificaciones` pasa por `sinDuplicados` o `getCalificacionUnica`,
  `saveCalificaciones` escribe en esa misma fila y retira las otras, y
  `reconciliarDuplicados` lo repasa tras cada sync. Antes la matriz pintaba la
  última fila que encontraba y el panel editaba la primera: Luis ponía una
  nota y no la veía cambiar.
- **Nadie finge una herramienta, y se elige por donde se entra a calificar.**
  Un instrumento sin rúbrica ni examen que no es de observación
  (`faltaHerramienta`, `ElegirHerramienta.tsx`) la pide en los tres sitios:
  la cabecera de la columna («Definir herramienta», `[data-herramienta-definir]`,
  con «Evaluar hoy» como segunda opción), la pasada «Evaluar hoy»
  (`[data-sin-herramienta]` encima de los cuatro niveles; al guardar la rúbrica
  la misma pantalla pasa a `SesionRubrica`) y el panel de la casilla. Los
  botones son los mismos (`BotonesHerramienta`): rúbrica, lista de control,
  escala de estimación y, si es prueba escrita, examen; lista y escala son
  rúbricas con otra forma (`herramientaInicial`, `RubricaEditor` con `inicio`).
  La parrilla 0-10 queda como «nota directa». El diario solo sale abierto en
  los instrumentos de observación (`esDeObservacion`), que aun así ofrecen
  «Definir rúbrica» como segunda opción en la cabecera y plegado en «Evaluar
  hoy», por si el docente la prefiere: Luis abrió «Evaluar hoy»
  en «Exposición oral» y se encontró una escala 1-4 que nadie había elegido,
  con la rúbrica a crear tras «Más» y un icono pequeño.
- **Una rúbrica puede evolucionar, pero nunca por su cuenta.** Cambiar la
  rúbrica de un alumno que ya tenía nota pregunta (`PreguntaRubrica`):
  «corregir» sustituye, como siempre; «nueva observación» la mete en el
  diario como registro con `nota` 0-10 y `niveles_rubrica`
  (`evolucionarRubrica`), convirtiendo antes la nota que ya había en la
  primera observación para que la media no la pierda. La agregación del
  diario trabaja en notas (`notaDeRegistro`), no en niveles, y para los
  registros de nivel de siempre da exactamente lo mismo (2,5 · 5 · 7,5 · 10),
  así que un aparato sin actualizar no entra en ping-pong; `valor` guarda el
  nivel equivalente (`nivelDeNota`) por si acaso. `materializarDiario` copia
  las marcas de la última observación a la casilla y compara también eso.
  Una pantalla crea una observación por alumno y pasada: los retoques la
  editan. Afinar una nota puesta en esa misma pantalla no pregunta.
- **Borrar un instrumento, un área o una clase conserva sus rúbricas en el
  banco** (`conservarRubricasEnBanco`). Solo «Eliminar rúbrica» la borra de verdad.
- **El diario de evaluación no pisa nada.** La tabla `diario` guarda una
  observación fechada por registro (nivel 1-4) y la nota del criterio se
  DERIVA en `materializarDiario` (`queries.ts`), nunca en una pantalla, con la
  regla de `Instrumento.agregacion` (`db/diario.ts`). La nota derivada se
  escribe en `calificaciones` con `origen: 'diario'` y `sinVinculos`, para que
  informes, matriz, fantasma y sync sigan leyendo lo de siempre. Reglas que no
  se deben romper: (1) la materialización es determinista (orden por fecha e
  id) y **solo escribe si cambia `valor` u `origen`** —cada aparato la repite
  tras sincronizar (`alAplicarCambios` en `sync.ts`) y si escribiera siempre
  habría un ping-pong sin fin—; (2) los criterios de un registro se fijan al
  crearlo en `criterios_json`, así que cambiar la programación no vacía notas
  derivadas; (3) una nota a mano sobre una casilla derivada la vuelve manual y
  el siguiente registro la manda a fantasma: nada se pierde. El backend tiene
  la tabla en la lista blanca de `routes/sync.js`; sin eso los registros van a
  cuarentena y no viajan.
- **Lo que sale de la IA queda marcado, y lo que se le da no lleva alumnado.**
  `Rubrica.generada_ia` y `PruebaDef.generada_ia` (dentro de `prueba_json`,
  sin esquema) se conservan al abrir, guardar, copiar al banco y exportar
  (`rubricaAJson`, `pruebaAJson`) y se leen al importar: es la marca legible
  por máquina del AI Act (art. 50.2). Retocar el borrador no la quita.
  Mientras está, el editor enseña `AvisoBorradorIA` (`[data-borrador-ia]`), y
  todo campo de contexto que va al prompt lleva `AvisoContextoIA`
  (`[data-aviso-contexto-ia]`). Abrir una rúbrica guardada ponía la marca a
  cero y al volver a guardar se perdía. `PRIVACIDAD.md` describe la CSP real,
  el endpoint de programación y los proveedores: si cambia alguno, se
  actualiza allí con fecha.
- **La medida ajusta el cálculo del alumno, no la programación.** Tabla
  `medidas` (esquema v8; `db/medidas.ts`, puro; `pruebas/medidas.test.ts`):
  una fila viva por alumno, área y tipo (`adaptacion` | `refuerzo`), con
  vigencia por trimestres. El refuerzo guarda `pesos_json` (instrumento →
  peso; 0 = no cuenta) y manda sobre el peso de la clase y sobre el reparto
  del criterio; un instrumento `solo_medidas` (`crearInstrumentoPropio`) es
  un instrumento normal del área que pesa 0 para quien no lo incluya. La
  adaptación guarda `criterios_json` (criterio de la clase → null = no
  cuenta | sustituto con código, texto y curso): **la nota del criterio
  adaptado vive en la casilla del criterio de la clase al que sustituye**,
  porque el `criterio_id` («CE1.1») se repite en todos los cursos y crear
  otro rompería claves, vínculos y programación. `calcularNotaArea` recibe
  `{ medidas }` como último parámetro y los cuatro llamadores lo pasan
  (`getResumenCurso`, `ExplicacionNota`, `informes/datos.ts`, Seguimiento);
  `getMatrizEvaluacion` devuelve `medidas` por alumno. Es dato de NEAE: el
  sello ACI/RE (`SelloMedida`, `[data-sello-medida]`), la franja del panel
  (`[data-medida-aviso]`), el editor (`MedidasAlumno`, desde la ficha y desde
  el sello) y los informes miran `verNeae()`; **la nota se calcula con la
  medida en todo caso**. Las casillas que no cuentan salen `[data-no-cuenta]`
  y siguen abriéndose. Una base v7 no pasa por la puerta de migración
  (`VERSION_PUERTA`): solo gana una tabla vacía. Tras desplegar hay que
  reiniciar el backend: `medidas` está en su lista blanca.
- **Las tutorías son de la clase; sus modelos, del docente** (esquema v9,
  tablas `tutorias` y `modelos_tutoria`; `db/tutorias.ts`, puro;
  `pruebas/tutorias.test.ts` y `tutorias-ui.test.mjs`). Una tutoría lleva
  `grupo_id` y nombra a su alumnado en `alumnos`, un array con índice
  multiEntry (`*alumnos`): la ficha del alumno (`HistorialTutorias`, en
  `EditarAlumno`) lee su historial de todas sus clases con
  `getTutoriasDeAlumno`. Una de grupo va sin alumnado. Asistentes, orden del
  día, apartados y acuerdos van como arrays de verdad, no `*_json`: la fusión
  los compara como JSON (`iguales`), así que dos aparatos que tocan acuerdos
  distintos de la misma tutoría a la vez se quedan con la lista del más
  reciente. **Los apartados se COPIAN del modelo al crear la tutoría**
  (`tutoriaDesdeModelo`): cambiar o borrar un modelo no reescribe actas. Los
  tres modelos de serie (`MODELOS_DE_SERIE`: con la familia, entrevista
  inicial, seguimiento de acuerdos) viven en el código y no en la tabla,
  porque sembrarlos en cada aparato los triplicaría al sincronizar; se
  duplican para editarlos. Un acuerdo se revisa en SU tutoría
  (`revisarAcuerdo`, que vuelve a sellarla) aunque se marque desde la lista de
  pendientes o desde otra tutoría; la que lo revisa lo anota en `revisados`
  para su acta. Borrar una clase se lleva sus tutorías (`eliminarGrupo`);
  quitar a un alumno de la clase, no. La pantalla es `/tutorias`
  (`TutoriasPage`, `?alumno=` filtra, `?abrir=` abre) y el acta
  (`informes/actaTutoria.ts`, Lámina, con firma por asistente y del tutor)
  sale por `imprimir`/`descargarHTML`. No van tras el interruptor de datos
  sensibles (decisión razonada en PRIVACIDAD.md): el formulario pide
  minimización (`[data-aviso-tutoria]`). Tras desplegar, reiniciar el
  backend: las dos tablas están en su lista blanca.
- **El acta de un centro entra por un fichero y no vive en el código** (dic
  2026; `db/modeloCentro.ts`, puro; `modelo-centro.test.ts` y
  `modelo-centro-ui.test.mjs`). Un modelo de centro es un `ModeloTutoria`
  con dos añadidos opcionales, sin índice ni esquema: `formato` (título con
  `{curso}`, idioma es·gl, color, campos de cabecera, firmantes fijos y
  rótulos de las partes fijas) e `identidad` (nombre, código y logos como
  `data:image/png|jpeg|webp`, hasta `LIMITE_LOGO`). Se importa y se exporta
  en Tutorías → «Modelos» (`[data-modelo-importar]`,
  `[data-modelo-importar-fichero]`, `[data-modelo-exportar]`,
  `[data-modelo-de-centro]`) como `.miclase-modelo.json`, que es SOLO datos:
  `modeloDeFichero` descarta tipos de campo, colores y logos que no reconoce
  (nada de HTML ni SVG) y todo se escapa al pintar. **El modelo de un centro
  real no entra en el repositorio** —es público y los logos son identidad
  institucional—: el fixture es un centro inventado y el de Luis se guarda
  fuera del repositorio. **Tampoco entran rutas, usuarios ni nombres de
  máquina del servidor**: este fichero es público. La tutoría COPIA `formato`
  (`tutoriaDesdeModelo`) y guarda en `Tutoria.campos` los campos que se
  escriben a mano (`camposEditables`; el editor los enseña en
  `[data-campos-centro]`, `[data-campo-centro]`); los que llevan `origen`
  (alumnado, fecha, hora, asistentes, curso, clase) salen de la tutoría
  (`valoresDeCabecera`) y `sugerir: 'numero_reunion'` propone el número
  (`numeroDeReunion`, `[data-campo-sugerir]`). Los logos NO se copian: el
  acta los pide al modelo por `modelo_clave`, y si se borró sale sin ellos y
  el editor lo dice (`[data-acta-sin-logos]`). Con `formato`, `componerActa`
  usa `informes/actaCentro.ts` (maqueta de formulario, `[data-acta-centro]`,
  una caja vacía deja hueco para escribir a mano); sin él, la Lámina de
  siempre. `guardarModeloTutoria` solo toca `formato` e `identidad` si se
  nombran: editar un modelo no los borra, tampoco desde un aparato sin
  actualizar. Los textos nuevos de pantalla están en `i18n/textos.ts`
  (`modelos.*`, `tutoria.*`); el resto de esas dos pantallas sigue a mano.
  **La tipografía del acta se elige de una lista** (`TIPOGRAFIAS_ACTA`,
  `FormatoActa.tipografia`): hoy solo `xunta-sans`, la oficial de los
  modelos de Galicia; sin ella, Outfit. Un fichero no puede traer una fuente
  ni apuntar a una de fuera. Xunta Sans (`frontend/public/fonts/XuntaSans-*`)
  es **CC BY-ND 4.0, no OFL ni la licencia de la app**: los cuatro `.woff2`
  son los del paquete oficial y no se modifican, recortan ni convierten
  (la prueba pura compara su huella), su licencia va al lado
  (`XuntaSans-LICENZA.pdf`), el NOTICE cita a sus autores y el crédito viaja
  en el CSS de cada acta. `incrustarFuentes` solo pide las fuentes que el
  documento usa.
  **Una tutoría ya hecha no cambia sola de acta, pero se puede pasar**:
  como copia la maqueta al nacer, las anteriores al modelo del centro salían
  en Lámina y Luis no podía sacarlas por el nuevo (dic 2026). «Cambiar
  modelo» en el editor (`[data-tutoria-cambiar-modelo]`, una `Lista`;
  `[data-tutoria-modelo]` dice el actual) llama a `pasarAModelo`
  (`db/tutorias.ts`, puro): maqueta y apartados del modelo, cada texto en el
  apartado de la misma clave o el mismo título, y lo escrito que no casa se
  queda detrás con su título (`conservados`, y se dice). No toca tipo,
  alumnado, asistentes, acuerdos ni valoraciones, y no guarda hasta
  «Guardar» o sacar el acta. Una sesión de evaluación solo pasa a otro
  modelo de evaluación (`modelosParaPasar`).
  La traducción del texto libre a galego es la nota del traductor, más abajo.
- **El acta de un centro se sube como documento, y la app PROPONE su
  modelo** (dic 2026; `frontend/src/modelos/`; `modelo-documento.test.ts` y
  los pasos 7 a 9 de `modelo-centro-ui.test.mjs`). Luis subió el PDF de su
  centro a «Importar modelo de centro» y no pasó nada: solo se aceptaba el
  `.miclase-modelo.json`. Ahora `[data-modelo-importar-fichero]` acepta
  `.docx` y `.odt`: `docx.ts` y `odt.ts` (sin dependencias: son ZIP con XML
  y se abren con `abrirZip` de `ia/xlsxMinimo.ts`) los dejan en una forma
  común (`DocumentoLeido`: párrafos y tablas en orden, pie, imagen de la
  cabecera de página, tipos de letra, colores) y `documento.ts` (puro,
  `proponerModelo`) decide qué es cada cosa: el primer párrafo es el título
  (el curso pasa a `{curso}`); una tabla con el rótulo a la izquierda, o
  celdas «Rótulo: valor», son campos (`origenPorRotulo` adivina cuáles salen
  de la tutoría, en castellano y galego; «☐» son casillas; trozos separados
  por espacios comparten fila); un párrafo corto seguido de una caja, o una
  caja que empieza por su título, es un apartado —o acuerdos, asistentes o
  valoraciones, con su línea de ayuda—; las celdas cortas del final firman
  («Titor/a | hueco» en la tabla de campos es un campo, no una firma). Es
  una propuesta y **nunca se guarda sin revisar**: `RevisarModeloCentro`
  (`[data-revisar-modelo]`, con `[data-maqueta-campo]`,
  `[data-maqueta-campo-fuente]`, `[data-maqueta-guardar]`) la enseña con sus
  avisos, deja corregirla y guarda por `guardarModeloTutoria`; es también la
  pantalla de «Maqueta» (`[data-modelo-maqueta]`) de un modelo de centro ya
  guardado. La cabecera del documento (logos y nombre ya compuestos) va
  entera como una imagen en `IdentidadCentro.cabecera` (hasta
  `LIMITE_CABECERA`; `leerFichero.ts` la reduce en un lienzo si pesa más) y
  el acta la pinta a todo el ancho. **Un `.doc` antiguo y un `.pdf` no se
  leen** y se dice qué hacer (`modelos.noDoc`, `modelos.noPdf`): el primero
  no es un ZIP y el segundo no guarda tablas ni apartados. Las pruebas usan
  documentos inventados (`pruebas/lib/documentoInventado.mjs`); con los dos
  modelos reales de Luis (titoría en .docx; avaliación en .doc, convertida a
  .docx y .odt) la propuesta sale completa y sin avisos, igual desde los
  dos formatos. Con modelos de otros centros no se ha probado: los avisos y
  la revisión están para eso.
- **La sesión de evaluación es una tutoría de la clase, y su borrador sale
  de las notas del boletín** (dic 2026; `db/actaEvaluacion.ts`, puro;
  `acta-evaluacion.test.ts` y `sesion-evaluacion-ui.test.mjs`).
  `TipoTutoria` gana `'evaluacion'` (sin esquema nuevo; `sinAlumnado(tipo)`
  la trata como la de grupo) con `Tutoria.evaluacion` (inicial · 1 · 2 · 3 ·
  final; `evaluacionPorFecha` la propone) y `Tutoria.valoraciones`
  (`{ alumno_id, texto }[]`). **Las valoraciones no van en `alumnos` a
  propósito**: nombrar a toda la clase metería la sesión en el historial de
  tutorías de cada alumno (índice `*alumnos`). El editor enseña
  `[data-sesion-evaluacion]` (`[data-evaluacion-elegir]`) y
  `[data-valoraciones]` (un `[data-valoracion="<id>"]` por alumno de la
  clase); «Proponer borrador desde las notas» (`[data-borrador-proponer]`)
  llama a `borradorDeSesion(areas, alumnos, evaluacion, idioma, { verNeae })`
  con lo que reúne `informes/sesionEvaluacion.ts` (`reunirDatosGrupo` +
  `notasDeAlumno`: las notas del boletín; no calcula ninguna). Decisión de
  Luis: **áreas y criterios**. Cada alumno: áreas no superadas con su nota,
  en cada una sus `CRITERIOS_POR_AREA` (3) criterios más flojos con la
  descripción recortada, áreas aprobadas un punto o más bajo la mediana y
  áreas en las que destaca; lo débil y lo fuerte lo decide `puntosEnPeriodo`
  (`analisisAlumno.ts`), la regla de Seguimiento. El grupo: media y
  aprobados por área y cuántos alumnos dejan 0, 1, 2 o 3+ áreas sin superar;
  va al apartado de clave `APARTADO_GENERAL`. La inicial mira lo anotado en
  el primer trimestre y lo dice; sin notas no se cuenta ningún cero. Son
  frases de plantilla en castellano o galego (el idioma del modelo, o el de
  la app): **ni IA ni traducción**, así que no llevan la marca de la IA. Las
  medidas (ACI, refuerzo) solo se nombran con `verNeae()`. El borrador no
  guarda nada y **no pisa lo escrito sin preguntar**: con textos ya
  escritos, `confirmar` ofrece sustituir o conservar (Esc conserva y solo se
  rellena lo vacío). El acta lleva una fila por alumno de la clase, con
  hueco si no hay texto, en la maqueta de centro (`[data-acta-valoraciones]`)
  y en Lámina. Para ella el formato de centro ganó los orígenes `nivel` y
  `evaluacion`, `CampoActa.inicial` (valor de partida), `localidad` (línea
  «Pontevedra, 16 de decembro de 2026» antes de la firma) y las ayudas
  `asistentes_ayuda`, `valoraciones_ayuda` y `acuerdos_ayuda` en `rotulos`;
  un fichero con `documento: 'evaluacion'` es un modelo de este tipo. Hay
  modelo de serie (`serie:evaluacion`). Es un acta del equipo docente, con
  nombres y notas: no es para familias y no aplica `MINIMO_GRUPO`. **Un
  aparato sin actualizar no conoce el tipo**: si vuelve a guardar la sesión
  la deja como tutoría de familia; hay que actualizar todos antes de usarla.
- **El borrador de la sesión dice también en qué falla cada alumno en sus
  pruebas, frente a la clase** (dic 2026, fase 6 del expediente; apartado 7
  de `acta-evaluacion.test.ts`). `AreaDeSesion.examenes` (los de
  `examenesDeArea`, que `areasDeSesion` reúne) y, por área con nota, una
  línea «Área — en las pruebas: CE1.1 0 % de acierto en 2 preguntas (la
  clase, 80 %)… Por aspecto: …» detrás de los criterios flojos: hasta
  `RESPUESTAS_POR_AREA` (3) criterios y 3 aspectos en los que consigue menos
  de la mitad de los puntos o queda `MARGEN_BAJO_CLASE` bajo la clase,
  primero lo que más lo separa de ella. No calcula nada: es
  `respuestasDeAlumno` → `paraDestinatario` → `resumenPorCriterio` y
  `resumenPorAspecto`; las preguntas sin criterio propio no se nombran. Cada
  examen cuenta en el trimestre de su unidad (`ExamenDeArea.trimestre`; sin
  él —el general—, en todos) y en la final cuentan todos, cruzados.
  `borradorDeSesion(…, { destinatario })`: `'acta'` si no se dice (todas las
  cifras); «Preparar tutoría» pasa `'familia'`, porque ese texto acaba en un
  acta que firma la familia (la clase solo con `MINIMO_GRUPO` exámenes). Sin
  exámenes el borrador es el de antes. En pantalla solo se ha probado sin
  exámenes corregidos; con ellos, en la prueba pura.
- **NEAE y evidencias vienen apagados** (`db/datosSensibles.ts`): un aparato
  nuevo no ofrece marcar NEAE ni capturar foto, audio o vídeo hasta que el
  docente los enciende en Alumnado (`AjustesDatosSensibles`,
  `[data-datos-sensibles-toggle]`, `[data-sensible="neae"|"evidencias"]`,
  con `confirm`). La primera resolución (`resolverDatosSensibles`, en `Layout`
  de `App.tsx`) los deja encendidos si el aparato ya tenía alumnado con NEAE
  o evidencias, para que actualizar no esconda nada; desde ahí manda la
  elección, guardada en `miclase.sensibles` (preferencia del aparato, no se
  sincroniza). Apagar solo esconde: el sello (`verNeae()` en cada pantalla y
  en `informes/documentos.ts`), la casilla de la ficha, la galería, la
  captura (`CapturaEvidencia` devuelve null con `verEvidencias()` falso) y
  las evidencias de los informes. Guardar una ficha con NEAE escondido
  conserva el indicador. Las pruebas que capturen evidencias las encienden
  antes (`e2e.test.mjs` escribe `miclase.sensibles` y lanza
  `miclase:sensibles`). Motivo: art. 9 RGPD y arts. 17.4 y 31.5 del
  anteproyecto de Lei de educación dixital.
- **El currículo viaja dentro de la app, y las pantallas lo piden a
  `src/curriculo/`**, nunca a `/api/curriculum` (`e2e.test.mjs` exige cero
  peticiones en toda la sesión). `scripts/empaquetar_curriculo.mjs` lee
  `curriculum/` en cada build y cada arranque de dev —lo lanza el plugin
  `miclase-curriculo` de `vite.config.ts`, no un «prebuild» de npm, porque
  `desplegar.sh` y las pruebas llaman a `vite` directamente; en el hook
  `config`, no en `buildStart`, porque el servidor de dev lee la lista de
  `public/` antes de `buildStart` y en un clon limpio (el CI) el índice
  caía al index.html de la SPA; a mano,
  `npm run curriculo`— y escribe en `frontend/public/curriculo/`
  (gitignored): `indice.json` (comunidades → etapas → áreas → cursos, con
  la comunidad escrita como la escribe cada JSON: `MADRID`, `CyL`),
  `descriptores/<etapa>.json` (texto estatal) y un paquete de criterios por
  comunidad y etapa (`criterios/<carpeta>-<etapa>.json`: por área y curso,
  los criterios y la conexión de cada competencia específica, UNA vez). Las
  conexiones las calcula el MISMO `conexiones.js` que usa el seed, en Node;
  el frontend no lo importa. `fuente.ts` (puro) compone exactamente lo que
  da el servidor, con su normalización del curso («4» → «4º»), y
  `curriculo-vs-servidor.test.ts` lo compara campo a campo para cada
  comunidad y etapa; `curriculo-empaquetado.test.ts` es la prueba pura. El
  service worker precachea índice, descriptores y los 15 paquetes de
  criterios (6 MB en el aparato, 0,75 MB por la red una vez): sin red, con
  cualquier comunidad, se crea la clase, se listan áreas y cursos y se
  califica. Los saberes van aparte y no se precachean (nadie los pide). El
  servidor (`routes/curriculum.js`, intacto) es solo RESERVA: `index.ts` lo
  llama por `api()` si la comunidad no está en el índice o un paquete no
  llega. Una comunidad nueva es su carpeta en `curriculum/` y regenerar;
  el selector de clases la lee del índice (`comunidades()`) y su nombre
  largo es una línea en `curriculo/nombres.ts`. Decisión de Luis (nov
  2026): precachear todas, no bajar a demanda. Cada criterio del paquete
  trae también `descriptores`, `competencias_clave` y `conexion_origen`, y
  `descriptores()` da el catálogo de la etapa: las competencias clave
  (`ChipsCompetencias`, `CompetenciasClaveGrupo`, informes) y la adaptación
  curricular (`MedidaAdaptacion`, cursos y criterios de otro curso) leen de
  ahí y funcionan sin red igual que el calificador.
- **Las competencias clave salen de la competencia específica de cada
  criterio**, y cada conexión dice de dónde sale. Formato del currículo, que
  cualquier comunidad nueva tiene que cumplir para tenerlas sin tocar nada:
  el JSON de `curriculum/<ccaa>/<etapa>/<materia>_<curso>.json` (lo que
  escribe `parse_curriculum.py` desde la matriz de iDoceo) lleva
  `objetivos[]` (las competencias específicas: Tipo 2, `id` y `descripcion`)
  con `descriptores_ids` = la columna «Enlaces» tal cual («CCL1, STEM2…»), y
  `criterios[].objetivo_id` (Tipo 3, «Enlaces»). Nada más: el texto de los
  descriptores y la reserva salen de `curriculum/_estatal/{primaria,
  secundaria}.json` (`scripts/extraer_estatal.py`, desde las matrices de los
  RD 157/2022 y 217/2022: los 34 descriptores del Anexo I y la conexión
  estatal de cada competencia específica por materia). `seed.js` pasa cada
  competencia específica por `conexionDeObjetivo` (`backend/src/db/conexiones.js`,
  puro) y guarda `c_objetivos` (con `conexion_origen`) y `c_conexiones`
  (`tipo` 'descriptor' o 'competencia'). El origen es `comunidad` (la matriz
  trae descriptores), `competencia` (solo nombra CCL, CP…: Valencia en
  Primaria), `estatal` (no trae nada y se toma la del RD para la competencia
  específica del mismo texto: mismo número con parecido ≥ 0,5, o cualquiera
  con ≥ 0,75; Madrid en Primaria) o `ninguna`. Los códigos se normalizan
  (`leerCodigo`: espacios, minúsculas, `CMCCTE` = STEM). Un criterio sin
  `objetivo_id` lo toma de su código (CE2.3 → CE2). El texto del descriptor
  es siempre el estatal (el Anexo I es enseñanza mínima; el de algunas
  matrices llega roto). Las carpetas que empiezan por `_` no son
  comunidades. `pruebas/conexiones.test.mjs` exige a cada comunidad y etapa
  de `curriculum/` un 85 % de competencias específicas con descriptor (90 %
  con algo en Valencia Primaria), en total o contando solo las materias que
  el RD tiene (las optativas propias sin «Enlaces» no pueden casar con el
  estatal: Extremadura ESO da 84 % y 90 %; decisión de Luis, nov 2026): una
  comunidad nueva sin «Enlaces» falla ahí. `/api/curriculum/criterios` añade a cada criterio `descriptores`,
  `competencias_clave` y `conexion_origen` (campos nuevos: nadie más los
  necesita), y `/api/curriculum/descriptores` da el catálogo de la etapa. Es
  dato público del servidor: no hay esquema Dexie nuevo. Tras cambiar el
  currículo o el schema, `npm run seed` en producción.
- **El nivel por descriptor y por competencia clave se calcula en
  `db/competenciasClave.ts`** (puro, `pruebas/competencias-clave.test.ts`),
  sobre las notas de criterio de `calcularNotaArea`, sin volver a ponderar
  instrumentos. Reglas decididas por Luis (nov 2026): un descriptor es, en
  cada área, la media de los criterios que conectan con él ponderada por el
  peso de la programación, y después la media simple de las áreas (cada área
  cuenta igual); una competencia clave es la media simple de sus
  descriptores con datos, más UNA entrada con lo conectado solo a la
  competencia (`directa`); lo que no tiene datos no cuenta como cero. La
  final usa la final de cada criterio, con la regla del área. Escala
  `NIVELES_DESARROLLO`: 1 Inicial (< 5) · 2 En desarrollo (5–6,9) ·
  3 Adquirido (7–8,9) · 4 Consolidado (≥ 9). La conexión estatal cuenta
  igual y se marca (†) en el informe. El informe
  (`informes/competenciasClave.ts`, Lámina; tarjeta «Competencias clave» de
  Informes, `[data-competencias-alcance]`: resumen del grupo, una lámina por
  alumno o un alumno) lleva el rastro de cada descriptor (área, nota del área
  y criterios) y lista los criterios con nota que no conectan. El «perfil
  por competencia específica» de `perfilCompetencial` sigue igual en el
  informe de evaluación.
- **Las competencias clave se ven donde se evalúa, no solo en su informe.**
  Cada criterio las enseña en la cabecera de la matriz por criterio
  (`[data-criterio-competencias]`), en «Más» del panel de la casilla y en
  Programación (`ChipsCompetencias`, con los campos que ya trae
  `/api/curriculum/criterios`). Seguimiento lleva la pestaña «Competencias
  clave» (`CompetenciasClaveGrupo`, `[data-competencias-clave]`), de la clase
  entera y no del área elegida, con `tablaDeCompetencias` (puro). El informe
  individual lleva `bloqueCompetenciasClave`. El editor de examen avisa
  (`[data-aviso-reparto]`) cuando varios criterios reciben la misma nota; nada
  cambia sin pulsar. El informe de la prueba añade descriptores por pregunta y
  acierto por competencia (`competenciasDeLaPrueba`). El service worker pide
  el currículo primero a la red (`NetworkFirst`, 4 s): con la caché delante,
  lo sembrado de nuevo no llegaba hasta la segunda apertura.
- **El plano de clase es AulaMap, de Juan José de Haro (jjdeharo), y se le
  cita.** Copia en `frontend/public/aulamap/` (commit y cambios en
  `LEEME-MICLASE.md`), integrada con permiso de su autor (8/11/2026) a
  condición de que esa carpeta siga en **AGPL v3 solo** —la opción EUPL de
  MiClase no la cubre: `LICENSE` y `NOTICE` lo dicen— y de que AulaMap salga
  en los créditos con su enlace. La línea «Plano basado en AulaMap, de Juan
  José de Haro (jjdeharo)» con enlaces (`[data-credito-aulamap]`) va siempre
  a la vista en `PlanoClase.tsx`; no se quita. AulaMap se abre en un iframe
  del MISMO origen: `PlanoClase` deja en `window.MiClaseAulaMap` la clase y
  cómo guardarla, y `miclase-puente.js` la pasa a `app.js`, que solo lleva
  dos ganchos (`loadState`/`saveState`): dentro de MiClase nunca escribe en
  `localStorage`. La traducción es pura (`db/planoAulaMap.ts`,
  `plano-aulamap.test.ts`): un grupo = una clase de AulaMap; el alumnado lo
  manda MiClase (id `a<id>`; bajas se levantan, altas entran sin sentar) y lo
  guardado en `Plano.aulamap` (sin índice, sin esquema nuevo) **no lleva
  nombres**, que se ponen al abrir —el modo anónimo pone el código—.
  `guardarPlanoAulaMap` solo escribe si cambia. Un grupo sin plano de AulaMap
  estrena uno con la cuadrícula vieja (`filas`×`cols` y `asientos`, que ya
  no se escriben). En vista, tocar a un alumno abre `/escanear?alumno=`; los
  QR de mesa no dependen del plano. Dentro de MiClase se esconden el selector
  de clases, exportar, importar, compartir y la edición de la lista
  (`miclase-puente.css`). Imprimir es el `window.print()` de AulaMap: en la
  app nativa no imprime todavía. `plano-aulamap-ui.test.mjs` comprueba la
  cita, que ninguna petición sale del origen y AulaMap suelto. El permiso se
  dio con MiClase en GitHub y en el servidor (nov 2026, sin app en tiendas):
  **antes de publicar en la App Store o en Google Play, confirmarlo con el
  autor**, porque las condiciones de la App Store chocan con la AGPL de
  código ajeno.
- **Los equipos de MiClase se miran en el plano, y mirar no guarda** (nov
  2026). En la vista de `PlanoClase`, con algún agrupamiento en la clase,
  sale «Equipos a la vista» (`[data-plano-equipos]`; la primera opción deja
  el plano como está) y una leyenda con el número de cada equipo
  (`[data-plano-leyenda]`, `[data-plano-equipo]`). No se toca el código de
  AulaMap: `conEquipos` (`db/planoAulaMap.ts`, puro) le da la clase con
  `student.team` = el orden del equipo y `showTeams`, que es como AulaMap ya
  pinta los suyos (color en el puesto y un número). Con equipos a la vista
  el anfitrión no guarda nada (`guardar` vuelve sin hacer nada): si
  guardase, pisaría los equipos que el docente tenga hechos en el propio
  AulaMap. Al «Editar el aula» el selector se quita y mandan los de AulaMap.
  El agrupamiento elegido se recuerda por clase en el aparato
  (`miclase.plano.equipos`). Son dos cosas distintas con el mismo nombre:
  los equipos de AulaMap viven en `Plano.aulamap`; los de MiClase, en
  `agrupamientos`, y son los que sirven para calificar.
- **De una copia se pueden recuperar notas sueltas sin importarla** (nov
  2026). Importar sustituye todo; `db/recuperarDeCopia.ts` solo LEE la copia
  y la compara con el aparato casilla a casilla, **por el `id` de la fila**
  (es el mismo en todos los aparatos y sobrevive a convertir un instrumento
  en actividad, que cambia `instrumento_id`). `ExportImport` → «Recuperar
  notas de una copia, sin importarla» (`[data-recuperar-abrir]`): lista los
  grupos de instrumento, unidad y trimestre con alguna nota o respuestas
  distintas (`[data-recuperar-grupo]`, con `data-unidad` y
  `data-instrumento`); el docente marca (`[data-recuperar-marcar]`) y solo
  eso vuelve (`[data-recuperar-aplicar]`, con `confirmar`): valor, respuestas
  y origen de la copia, `updated_at` nuevo para que viaje, y lo que había
  como fantasma (`MOTIVO_RECUPERADA_DE_COPIA`). Las notas del grupo que la
  copia no tenía se quitan solo si se pide (`[data-recuperar-quitar]`). Un
  grupo con trabajo nuevo y nada distinto no sale. La lista incluye también
  lo cambiado a propósito después de la copia: por eso elige el docente.
  Nació de que el examen de la UD2 pisó el de la UD1 de Luis y solo el Mac
  mini, sin sincronizar, lo conservaba. Prueba: `recuperar-copia-ui.test.mjs`.
- **El mínimo de consecución se ve donde se califica y en el informe.**
  `unidad_criterios.minimo` (lo trae PROENS) sale en la franja del instrumento
  del panel de la casilla (`[data-minimo-criterio]`, dos líneas; al tocarlo,
  entero), solo dentro de una unidad, con `getMinimoDeCriterio`. Se pide
  DESPUÉS de la nota: por delante retrasaba lo primero que tiene que llegar
  al panel. En el informe individual va bajo la descripción del criterio
  (`lineaMinimos` en `informes/documentos.ts`, con `AreaInforme.minimos`): con
  mínimos distintos en varias unidades, cada uno con el nombre de la suya; el
  mismo texto, una vez; con trimestre, solo los de sus unidades; y no se
  imprime en un criterio adaptado a la vista, porque no es el suyo. Boletines
  y acta no lo llevan. Es texto: ninguna nota se compara con él. Antes solo
  se veía en 📋 Programación (auditoría de nov 2026).
- **En papel, la lámina va sobre blanco.** El `@media print` de
  `informes/lamina.ts` pone `--lm-paper` y `.hoja` en blanco y deja la franja
  de los Cinco Mundos en un filete de 1,5 mm: el fondo crudo a página
  completa, forzado con `print-color-adjust`, tintaba cada hoja (una por
  alumno en boletines e informes). «Guardar como PDF» y el PDF de iOS usan el
  mismo medio, así que también salen en blanco; el papel de la lámina queda
  para la pantalla y el `.html` descargado. Las hojas de respuestas llevan su
  propio CSS y no cambian. Luis: los informes eran demasiado caros de imprimir.
- **Tocar los instrumentos de un criterio no retira a los hijos de una
  familia que sigue asignada.** `fijarInstrumentosDeCriterio` recibe familias
  (la importación de PROENS y 📋 Programación no nombran hijos): un hijo
  conserva su fila mientras su familia esté en la lista y se va con ella si
  se retira. Antes reimportar la programación deshacía en silencio el reparto
  de criterios de los hijos (`proens-ui.test.mjs`, paso 6).
- **El Calificador reabre la última unidad del área**
  (`miclase.calificador.unidad`, por área, en el aparato), pero solo si es
  del trimestre de la barra: la casilla lleva el trimestre de la barra, y
  reabrir en enero la unidad de diciembre invitaría a calificar en el
  trimestre equivocado. Un `?unidad_id=` manda, y pulsar «Todo el curso» la
  olvida. Sin unidad recordada se sigue abriendo en «Todo el curso». La carga
  de la matriz descarta la respuesta que llega tarde (`vigente`): abrir
  directamente en una unidad dejaba que la de todo el curso, más lenta, la
  pisara.
- **La identidad de Lámina está preparada y sin aplicar.**
  `scripts/generar_iconos.py --lamina` genera icono, favicon y splash con
  papel claro de fondo, los mundos desaturados y la clase en tinta;
  `--salida <carpeta>` los escribe fuera del proyecto para verlos
  (`MAQUETA_LAMINA_ICONO.png` es esa vista previa). Sin `--lamina` el guion
  da exactamente los iconos de hoy. El icono, el splash y el `theme_color`
  del manifiesto los ve todo el mundo, con el aspecto que sea, así que se
  cambian el día de la 2.0.0 y no antes. La marca del menú sí cambia ya con
  Lámina encendida (`circulosDeMarca(lado, 'lamina')`).
- **Los iconos se generan, no se editan a mano**: `scripts/generar_iconos.py`
  produce los de web, iOS y Android desde una única definición.
  La marca es un **corro de clase**: cinco círculos (Los Cinco Mundos)
  alrededor de uno central, la clase. La eligió Luis (nov 2026); antes era la
  matriz 5×3 del calificador. La misma geometría vive en `frontend/src/marca.ts`
  (puro), que da el símbolo del menú (`components/Marca.tsx`, `[data-marca]`)
  y el de la cabecera de los informes (`marcaSVG` en `lamina.ts`): si cambia
  en el script, cambia allí. Sobre fondo oscuro el mundo interior va aclarado
  (`#5b9aa6`), porque el `#2c5c66` del canon se pierde sobre el azul; sobre
  papel va el canon y el círculo central en tinta. El splash de Android sigue
  siendo el de Capacitor.
- **Todo fichero sale por `descargarFichero` (`utils/compartir.ts`).** Un
  `<a download>` no hace nada dentro de WKWebView: la copia de seguridad
  «se descargaba» en el iPad sin que saliera nada. En nativo la función abre
  la hoja de compartir del sistema; en web descarga.
- **Imprimir pasa por `Impresora` (`nativo/impresora.ts`).** `window.print()`
  tampoco existe en WKWebView; el plugin Swift compone el PDF y abre la hoja
  del sistema. En web sigue siendo el iframe oculto de siempre.
  **Salvo en Safari y en el iPad** (`nativo/webkit.ts`, `esWebKit`): ahí el
  iframe oculto no imprime nada —y en la app instalada en la pantalla de
  inicio no existe la hoja de impresión—, así que `ImpresoraWeb` enseña el
  documento en una vista previa (`[data-vista-impresion]`) con «Imprimir»
  (desde el iframe visible y dentro de la pulsación, que es lo que Safari
  exige), «Compartir» (`compartirFichero`: la hoja del sistema, con Guardar
  en Archivos y AirDrop; **no** imprime un `.html`) y «Abrir en Safari»
  (`[data-vista-abrir]`: `window.open` de un blob dentro de la pulsación; en
  la app instalada una URL fuera de la app sale a Safari, cuyo botón de
  compartir sí tiene Imprimir y Guardar en Archivos). En la app instalada
  «Imprimir» no se ofrece, porque no abre nada. La barra lleva su línea de
  estado (`[data-vista-estado]`) y la capa deja la zona segura arriba
  (`env(safe-area-inset-top)`): la app corre bajo la barra de estado
  (`viewport-fit=cover`) y con iPadOS 26 la hora y la batería caían encima de
  los botones. `imprimir()` devuelve si el docente pulsó una de las tres;
  cerrar la vista no es haber impreso y las pantallas lo dicen. Luis pulsaba
  «Imprimir hojas» en el iPad, la app decía «enviado a imprimir» y no salía
  nada.
- **El login nativo depende del servidor.** La app solo ofrece «Conectar
  EDUmind» si `/api/auth/config` anuncia `redirect_uri_nativo`
  (`es.edumind.miclase://auth/callback`); si no, lo explica. Ver DESPLIEGUE.md,
  «Login desde la app nativa».
- **`project.pbxproj` no se edita a mano** (ni con Xcode abierto ni por
  script). Lo que haya que compilar va a `ios/App/CapApp-SPM/Sources/`, que
  entra entero; lo que haya que añadir al target (p. ej. `PrivacyInfo.xcprivacy`)
  lo hace el docente arrastrándolo en Xcode.
- **`iosScheme` no se fija en `capacitor.config.ts`.** iOS no admite http/https
  como esquema propio y Capacitor lo ignora: el origen real es
  `capacitor://localhost`, y cambiarlo tras publicar vaciaría IndexedDB.
- **La semana se le puede pedir a una IA, y lo que vuelve queda marcado.**
  `ia/planificacionPrompt.ts` (puro) monta el prompt con lo que ya sabe la
  app —clase, semana, horario, áreas, unidades del trimestre con sus
  criterios y los eventos de esos días; nunca alumnado— y la plantilla de
  formato NO se escribe a mano: es lo que `semanaAMarkdown` exporta para una
  sesión de ejemplo, así que el prompt y `leerSemana` no pueden separarse
  (`planificacion-semanal.test.ts` lee la plantilla sin avisos). Vive en
  «Volcar una semana» (`[data-ia-semana-toggle]`): «Copiar prompt» para una
  IA externa (`[data-ia-semana-prompt]` lo enseña) y, con WebGPU, «Generar
  el día» con la IA local —un solo día (`soloDia`): una semana no le cabe en
  1200 tokens—. La respuesta entra por el cuadro de texto y la vista previa
  de siempre. No hay horario guardado: sale de las franjas ya planificadas y
  el docente lo corrige en el propio diálogo (`franjasDeTexto`). La marca es
  `SesionPlan.generada_ia` (sin índice): la pone la casilla
  `[data-volcar-de-ia]`, que se marca sola al copiar el prompt, al generar o
  si el .md trae `MARCA_IA` (`<!-- generada-ia -->`); se conserva al editar,
  se ve en el detalle (`AvisoBorradorIA`) y `semanaAMarkdown` la escribe.
  Decisión de Luis (auditoría de nov 2026): las dos vías, externa y local.
- **La planificación es una previsión, no un registro de aula** (esquema v10,
  tablas `planificacion` y `eventos`; entrada «Planificación» del menú, con
  vistas Semana y Mes en `pages/Planificacion/`). Una sesión planificada es de
  la clase activa y de un día y una franja (`fecha`, `franja`, `hora_inicio`,
  `hora_fin`); no toca notas, diario ni asistencia. Área y unidad se enlazan
  si casan (`asignatura_id`, `unidad_id`) pero el texto tal cual se guarda
  siempre (`area`, `unidad_texto`), y los criterios van en `criterios_json`
  como `{ codigo, criterio_id }`: el «CA6.5» del .md y el «CE6.5» del
  currículo si existe (`codigoCurriculo`), o null. Lo que no casa se guarda y
  se dice antes, nunca se descarta. El volcado lee el .md de Luis
  (`planificacion/semanal.ts`, puro, fixture
  `pruebas/fixtures/planificacion_semanal_6A.md`, castellano y gallego): una
  sesión por franja de la «Vista rápida», con su título y su ■, y el detalle
  de un bloque de varias franjas copiado en cada una (`bloque`); sin tabla,
  el bloque es la sesión. Casar es aparte (`casar.ts`, puro): área por
  `claveArea` (gallego, castellano y slug del currículo), unidad por título y
  luego por número escrito en el nombre, **nunca por orden**. Volcar otra vez
  la misma semana no duplica: `volcarSemana` devuelve null si hay algo y no
  se pidió `sustituir`, y sustituir retira con borrado lógico las sesiones de
  esas fechas y los eventos `origen: 'volcado'`, no los escritos a mano. Los
  eventos son de la clase o de todas (`grupo_id = TODAS_LAS_CLASES`, 0); la
  nota en cursiva de un día del .md es un evento `tipo: 'nota'`. Lo
  planificado con ■ en un área de la clase lleva al Calificador por URL
  (`/evaluacion?grupo_id&asignatura_id&unidad_id`). Imprimir va por
  `imprimir` (Lámina) y exportar el .md por `descargarFichero`; el .md
  exportado se vuelve a leer igual (`planificacion-semanal.test.ts`).
  Borrar una clase retira su planificación y sus eventos.
- **El .md de la semana se lee en dos formas** (`planificacion/semanal.ts`).
  La de siempre: tabla con una fila por franja («1ª 9:00-9:50») y una columna
  por día. Y la de la semana del 16/11/2026 (fixtures
  `planificacion_semanal_6A_por_sesion.md` y `…_sin_horas.md`): una fila por
  SESIÓN («Día | Hora | Franja | Área | Sesión», «Lun 16/11»), el título en
  la cabecera del bloque («**9:00-10:40 · ÁREA** — título ■»), fases sin
  negrita y criterios sin la palabra «Anclaje» («LC UD3: CA6.5…»). Una franja
  doble («1ª-2ª») son dos sesiones con el detalle del bloque. Sin columna
  «Hora», la hora sale de la tabla «Franja | Inicio | Fin» o del bloque del
  detalle del mismo día y área; una franja sin hora no se vuelca y el aviso
  dice qué añadir. Luis subió esa semana y salían «Fila de la tabla sin
  horas» y 0 sesiones. Los enlaces de Markdown de los recursos se PINTAN como
  enlaces (`trozosConEnlaces` en `exportar.ts`, solo http/https) en el detalle
  y en la lámina; lo guardado y el .md exportado no cambian.

- **La app habla castellano o galego, y se traduce por fases** (nov 2026,
  decisión de Luis: «el paso fundamental»). Sin librería: `src/i18n/textos.ts`
  (puro) tiene los dos diccionarios —el castellano manda las claves y el
  galego es `Record<Clave, string>`, así que no compila si falta una— y
  `src/i18n/index.ts` da `useT()` (repinta al cambiar), `t()` fuera de React
  y `localeAhora()` para fechas. El idioma es del aparato
  (`miclase.idioma`, no se sincroniza); sin él, `ElegirIdioma` pregunta al
  abrir, en los dos idiomas a la vez, proponiendo el del navegador
  (`idiomaPropuesto`), y `SelectorIdioma` (`[data-selector-idioma]`, panel
  bajo del menú) lo cambia sin recargar. `<html lang>` lo sigue
  (`prepararIdioma` en `main.tsx`). **Fase 1 traducida**: menú, Inicio,
  puesta en marcha, invitación a instalar, «Instalar MiClase» y página no
  encontrada. El resto sigue en castellano escrito a mano: **una pantalla que
  se toque pasa sus textos a `textos.ts`**, con su galego, y
  `idiomas.test.ts` exige las mismas variables `{…}` en los dos. Vocabulario
  en galego: Cualificador, cualificar, avaliar, titorías, cartafol, ligazón,
  copia de seguranza. El navegador de pruebas (`navegadorChromium`) nace con
  el castellano elegido para que la pregunta no tape nada;
  `idioma-ui.test.mjs` la borra para verla. Los informes impresos y el
  currículo no se traducen (el currículo ya viene en el idioma de cada
  comunidad). **Un plural se escribe dentro del texto**:
  `{n} {n|alumno|alumnos}` (`traducir`), no con dos claves.
- **MiClase se puede instalar sin EDUmind, para siempre** (nov 2026, como la
  versión descargable de Liga de Valores). `/instalar` (`InstalarPage`,
  entrada «Instalar MiClase» del menú) ofrece tres caminos: la PWA (el
  service worker la abre sin red aunque el servidor desapareciera), la
  **versión descargable** y el servidor del centro. La descargable la monta
  `scripts/empaquetar_descargable.sh` (compila en una carpeta temporal, nunca
  en `frontend/dist`) en `descargas/miclase.zip` (gitignored) con la app,
  los lanzadores de `distribucion/` —`servidor.py` (macOS, Linux, Abalar) y
  `servidor.ps1` con su `.bat` (Windows, PowerShell de serie; el `.ps1` va
  con BOM para que PowerShell 5 lea bien los acentos)—, `docker-compose.yml`
  con `nginx-miclase.conf`, `LEEME.txt` bilingüe, LICENSE y NOTICE. Los
  lanzadores sirven SIEMPRE en `localhost:8765` (los datos van con el
  origen: otro puerto = app vacía), devuelven `index.html` en las rutas de
  la SPA y, con el puerto ocupado, solo dicen «ya está en marcha» si quien
  responde es MiClase (su manifiesto). Sin servidor de EDUmind no hay buzón:
  el paquete lleva `api/sync/disponible` = `{"abierto":false}`, porque un
  404 contaría como abierto. La página enlaza
  `releases/latest/download/miclase.zip`, así que el fichero se tiene que
  llamar así, y **ese enlace solo existe si alguien publica**: `--publicar`
  sube el .zip a GitHub con el MISMO número que la app, sobre la etiqueta
  `vX.Y.Z` que pone `desplegar.sh` (no crea etiquetas; se niega si la etiqueta
  no está en GitHub o si la carpeta no es esa versión), después de probar el
  paquete con su lanzador. Va después de cada despliegue, tras
  `git push origin vX.Y.Z`; `--comprobar` dice si la descarga responde y de
  qué versión es, y lo usan `desplegar.sh` (avisa, no para) y
  `npm run test:prod`. `descargable.test.mjs` (rápida) vigila que la página,
  los lanzadores y el guion nombren los mismos ficheros y el mismo puerto.
  Estuvo sin publicar de la 1.9.0 a la 2.0.3: el botón daba «no encontrado» y
  nada lo decía (Luis lo vio el 26/11/2026). El evento de instalar del navegador se
  recoge al importar `InstalarApp.tsx` (`useEventoInstalacion`,
  `lanzarInstalacion`), no en un componente: llega una vez, al cargar.
- **Peticiones de Luis del 27/11/2026 (2.1.0).** (1) **Permisos del
  aparato en «Acerca de»** (`components/PermisosAparato.tsx`,
  `[data-permisos]`, `[data-permiso="camera"|"microphone"]` con `data-estado`
  y `[data-permiso-pedir]`): una web NO puede desbloquear un permiso negado;
  se dice el estado (`navigator.permissions`, «desconocido» si el navegador
  no lo da), «Pedir permiso» abre la cámara un instante y la suelta, y con
  bloqueo se explica dónde se cambia (`[data-permisos-como]`). Solo en el
  marco Lámina. (2) La fila `[data-marco-version]` dice «Configuración» con
  el icono `ajustes` y debajo la versión. (3) **Orden del hub de «Exámenes y
  pruebas»**: áreas (`[data-examenes-hub]`), modelos (`[data-modelos]`, que
  en el hub va en medio y fuera de él sigue al final) y el acceso rápido
  (`[data-examenes-cola]`), que lleva además `[data-examenes-cola-informe]`
  (apagado sin ningún corregido). (4) **Prompt de repaso**
  (`ia/repasoPrompt.ts`, puro; `[data-repaso-abrir]` → `[data-repaso]`,
  `[data-repaso-prompt]`, `[data-repaso-copiar]` en `InformePrueba`): del
  grupo, las preguntas con menos del 60 % de acierto (hasta 8; si ninguna
  baja, las tres más flojas); de un alumno, sus falladas, sin su nombre. No
  llama a ninguna IA: se copia. Nunca lleva alumnado.
- **Desde la 2.0.0 (25/11/2026) el aspecto por defecto es Lámina**, tras
  probarla Luis en el iPad. Manda sobre lo que las notas siguientes dicen de
  «apagado hasta la 2.0.0», «Lámina encendida» como excepción o
  `VITE_ASPECTO=lamina`: `ASPECTO_POR_DEFECTO` es `'lamina'` y
  `VITE_ASPECTO=clasico` compila con el de siempre. `npm test` pasa con
  Lámina y el CI pasa además `pruebas-clasico` (no obligatorio). El aspecto
  de siempre se CONSERVA —`Layout` de `App.tsx` y todo lo que no cuelga de
  `:root[data-aspecto="lamina"]`— para quien lo elija: «Acerca de» → «El de
  siempre», y se vuelve con `[data-aspecto-elegir="lamina"]` al pie del menú
  clásico o `?aspecto=lamina`. Retirarlo es otra decisión de Luis, no tomada.
  Icono, splash, favicon y `theme_color` son ya los de Lámina:
  `generar_iconos.py` los da por defecto y `--clasico` da los azules.
- **El aspecto Lámina va tras un interruptor apagado hasta la 2.0.0**
  (`src/aspecto.ts`, `src/lamina.css`; plan en `LAMINA_APP_ARQUITECTURA.md`,
  PR 134). Es preferencia del aparato (`miclase.aspecto`, sin sincronizar):
  `prepararAspecto()` en `main.tsx` pone `<html data-aspecto="lamina">` y el
  `theme-color`; sin el atributo la app es la de siempre. Hasta que exista
  «Acerca de» se enciende con `?aspecto=lamina` y se apaga con
  `?aspecto=clasico` (el parámetro se limpia de la dirección). **Todo lo que
  cambie el aspecto cuelga de `:root[data-aspecto="lamina"]`**; fuera de ese
  selector `lamina.css` solo declara nombres nuevos (`--papel`, `--tinta`,
  `--pelo`, `--mundo-*`, `--area-1…10`, `--f-display`, `--f-mono`).
  Encendido, los tokens de siempre (`--azul-*`, `--gris-*`, `--blanco`,
  `--radio-*`, `--sombra*`, `--fuente`) y los `--lm-*` del canon vendorizado
  pasan a la paleta de la skill, y `border-radius` es 0 con `!important`
  para todo. Las fuentes se llaman «Outfit Lamina» y «Plex Mono Lamina» a
  propósito: con el nombre «Outfit», las pantallas que la tenían de reserva
  en `--lm-display` la descargaban con el interruptor apagado. Sin
  `@container`, `:has()` ni `color-mix()`: la app nativa admite iOS 15.
  `aspecto-ui.test.mjs` vigila los dos lados: apagado no cambia nada ni
  descarga fuentes; encendido da papel, Outfit y cero radios. Decisiones de
  Luis (nov 2026): paleta de la skill para todo, nada visible en producción
  hasta que esté entero.
- **Con Lámina encendida el marco es otro** (`components/marco/MarcoLamina`,
  `lamina-marco.css`, clases `ml-…`); con Lámina apagada sigue montándose
  `Layout` de `App.tsx`, que no se toca hasta la 2.0.0. `Layout` prepara las
  rutas y lo que flota (`rutas`, `flotantes`) y se las da a uno u otro, así
  que una pantalla o un aviso nuevo se añade una vez. El marco nuevo ocupa
  la ventana (100dvh) y lo que se desplaza es `[data-marco-desplaza]`, no el
  documento. Su forma (`data-forma`: ancho · rail · movil) sale de
  `formaDe(ancho, elegido)`: menos de 700 px es móvil (menú fuera, barra
  inferior con cuatro destinos y «Más»), menos de 1100 plegado con icono y
  nombre corto, y el docente puede fijar ancho o plegado
  (`miclase.marco.menu`). La cabecera del menú y la barra superior miden
  `--alto-barra` para que su filete sea continuo. «Instalar» y el idioma no
  están en el menú: van en «Acerca de» (la fila de la versión,
  `[data-marco-version]` → `[data-acerca-dialogo]`), con la cuenta y el
  interruptor de vuelta al aspecto de siempre. Decisiones de Luis sobre la
  maqueta (nov 2026). Los textos del marco están en `i18n/textos.ts`
  (`marco.*`, `acerca.*`), en castellano y galego.
- **Con Lámina, el Calificador entra por el hub de áreas, y cada área tiene
  sigla y color** (`pages/Areas/HubAreas`, ruta `/areas`; `db/areas.ts`,
  puro, `areas.test.ts`). Petición de Luis (nov 2026): elegir el área a la
  vista de todas simplifica la navegación y evita calificar en la
  equivocada. La entrada «Calificador» del marco va a `/areas` y también se
  marca en `/evaluacion` (`Entrada.tambien`; el marco usa `Link` y su propio
  `aria-current`, no `NavLink`). Con el aspecto de siempre `/areas` redirige
  a `/evaluacion`. El hub no calcula notas: `getResumenDeAreas` cuenta
  unidades del trimestre, notas puestas y la fecha de la última. Sigla y
  color salen de `identidadDeAreas`: los propios del área
  (`Asignatura.color`, `.sigla`, sin índice ni esquema; se eligen en Mis
  clases → Áreas con `ColorDeArea`, `[data-color-area]`, solo con Lámina
  encendida y solo entre los diez tonos de la paleta) o, si no, el color por orden entre las áreas de la
  clase (`PALETA_AREAS`, diez tonos con 4,5:1 bajo la sigla en blanco) y la
  sigla por el nombre (MAT, LG, LC, CN, CS, ING, EF…; dos áreas no la
  comparten). **El color nunca va solo** —siempre con la pieza `Sigla`— y
  **no entra en la tabla de notas**: vive en el hub, en la franja bajo la
  barra superior (`[data-marco-franja]`) y en el selector de área, cuya
  primera opción en el Calificador es «Todas las áreas».
- **Con Lámina, las pestañas de `Pestanas` con aspecto `area` no se cortan**:
  las que no caben pasan enteras a «Más · N» (`[data-pestanas-mas]`, una
  `Lista`) y la elegida queda siempre a la vista. El reparto es
  `pestanasQueNoCaben` (`utils/reparto.ts`, puro, `reparto.test.ts`): una vez
  que una no cabe, las siguientes tampoco entran, para no desordenarlas. Los
  anchos se miden una vez con todas a la vista y se reparte al cambiar el
  hueco (`ResizeObserver`) o la elegida. Las de aspecto `unidad` saltan de
  línea y no lo necesitan. Una pestaña escondida lleva `hidden`: las pruebas
  que busquen una pestaña por su nombre en pantalla estrecha con Lámina
  pasan antes por «Más».
- **El hub de áreas solo sale con dos áreas o más.** Con una (o ninguna),
  `/areas` redirige a `/evaluacion` y «Exámenes y pruebas» entra directo a
  sus unidades: elegir entre una opción es un paso de más. Y **las pruebas
  de pantalla valen para los dos marcos**: `VITE_ASPECTO=lamina npm test`
  pasa la tanda entera con Lámina por defecto (`ASPECTO_POR_DEFECTO` en
  `aspecto.ts`, que es el valor que cambiará la 2.0.0). Para eso
  `pruebas/lib/entorno.mjs` trae ayudas que hacen lo mismo en los dos:
  `enLamina`, `menuPrincipal`, `menuLateral`, `botonPlegar`,
  `elegirTrimestre`, `trimestreElegido`, `elegirIdioma`, `idiomaMarcado`,
  `irAInstalar`, `irAlCalificador` (pasa por el hub si lo hay) y
  `areasEnLaBarra`. Una prueba nueva no busca `.sidebar`, ni
  `getByLabel('Trimestre')`, ni el color de fondo de una casilla: usa las
  ayudas. Un escuchador de teclado del marco Lámina se registra una vez y
  lee su función por referencia: el marco de siempre sigue montando sus
  ganchos por debajo y repinta en mitad de una pulsación de verdad, lo que
  quitaba y reponía un escuchador registrado en cada pintado (Ctrl+B no
  hacía nada; un evento sintético no lo reproduce).
- **Con Lámina, «Exámenes y pruebas» también entra por un hub de áreas**
  (`ExamenesConHoja`: `enHub` mientras `areaId` es null). Sustituye a las
  pestañas de áreas, que con diez áreas dejaban la mitad en «Más»; con el
  aspecto de siempre siguen las pestañas. `[data-examenes-hub]` con
  `[data-examenes-hub-area]`, y dentro de un área `[data-examenes-dentro]`
  con `[data-examenes-todas]` para volver; `AreaDeExamenes` no cambia.
  Encima del mosaico va la cola «Por corregir» (`[data-examenes-cola]`,
  `getExamenesPorCorregir`): los exámenes de la clase a los que les faltan
  alumnos, con «n de m corregidos» —la misma cuenta del informe de la
  prueba, `respuestasDeExamen`; no calcula notas— y «Corregir». Entra uno a
  medias sea del trimestre que sea, y uno sin empezar solo si es del
  trimestre de la barra, para que un examen viejo sin corregir no se quede
  ahí para siempre.
- **Los expedientes y las sesiones de evaluación tienen su sitio en
  Seguimiento** (10/12/2026, petición de Luis; matiza lo que otras notas
  dicen del expediente marcado en «Mis clases», de `[data-expediente-volver]`
  y de «Sesiones» como tutorías con el filtro puesto). El hub lleva la
  casilla `[data-seguimiento-ir="expedientes"]` → `?vista=expedientes`
  (`ExpedientesClase`, `[data-seguimiento-expedientes]`, un
  `[data-seguimiento-expediente="<id>"]` por alumno; con el aspecto de
  siempre es una pestaña más); «Por alumno» lleva el mismo enlace. Con
  Lámina el marco marca «Seguimiento» en `/expediente` y «volver» va a esa
  lista; con el aspecto de siempre, al alumnado de la clase. El expediente
  sigue abriéndose también desde la pestaña «Alumnado». `/tutorias?tipo=evaluacion`
  es la pantalla de SESIONES (`[data-tutorias-de="sesiones"]`, misma
  `TutoriasPage`): título y «Nueva sesión» propios, solo modelos de tipo
  evaluación (con uno solo no pregunta), sin filtro de alumno ni de tipo, y
  solo sus acuerdos y citas; `TutoriaEditor` titula, guarda y borra como
  «sesión de evaluación» (`sesiones.*` en `i18n/textos.ts`). Con Lámina
  `/tutorias` sin tipo ya no lista sesiones ni ofrece su modelo; con el
  aspecto de siempre, que no tiene hub, sigue todo junto.
- **Con Lámina, Seguimiento y Tutorías son una sola entrada y entran por un
  hub** (dic 2026, petición de Luis: «al estilo hub de exámenes y pruebas»;
  sustituye a lo que otras notas dicen de la entrada «Tutorías» del menú).
  El marco Lámina solo lleva «Seguimiento» (`tambien: ['/tutorias']`);
  `/tutorias` sigue siendo la dirección de las tutorías. `SeguimientoPage`
  sin `?vista=` enseña `HubSeguimiento` (`[data-seguimiento-hub]`, casillas
  `[data-seguimiento-ir]` = criterios · competencias · clave · alumnado ·
  tutorias · sesiones · modelos): las cuatro primeras ponen `?vista=` (la
  mirada va en la dirección, así «atrás» vuelve al hub) y solo salen si la
  clase tiene áreas; las otras llevan a `/tutorias`, `/tutorias?tipo=evaluacion`
  (el filtro de tipo ya puesto) y `/tutorias?modelos=1` (abre «Modelos» y
  limpia la dirección). Debajo, las colas `[data-seguimiento-pendientes]`
  (`acuerdosPendientes`, hasta 8) y `[data-seguimiento-citas]`
  (`proximasCitas`), con «Abrir la tutoría» (`?abrir=`). No calcula ni
  guarda nada. Dentro, `VolverASeguimiento` (`[data-seguimiento-dentro]`,
  `[data-seguimiento-volver]`) vuelve al hub. Con el aspecto de siempre no
  hay hub: siguen las dos entradas y `/seguimiento` abre las notas. Las
  pruebas entran con `irASeguimiento(p, destino)` de `pruebas/lib/entorno.mjs`.
  **«Preparar tutoría»** (`[data-preparar-tutoria]`, una por fila de «Por
  alumno») lleva a `/tutorias?alumno=<id>&preparar=1`: se elige el modelo y
  `empezar` deja en la tutoría el texto de ese alumno de `borradorDeSesion`
  (toda la clase como grupo, el trimestre de la barra, idioma del modelo)
  con `conTextoDePartida` (`db/tutorias.ts`, puro): en «Temas tratados», si
  no en el primer apartado, y nunca encima de algo escrito. Sin notas, la
  tutoría empieza en blanco y se dice. No guarda nada.
  **El mismo borrador se pide desde el formulario** (14/12/2026; Luis lo
  daba por desaparecido porque solo estaba en Seguimiento y el expediente):
  `[data-tutoria-rellenar]` en el bloque de alumnado de `TutoriaEditor`, solo
  con un alumno elegido y fuera de las sesiones; recibe `trimestre` de
  `TutoriasPage`. Usa `conTextoDePartida`, no duplica si ya está y no guarda.
  **Los acuerdos pendientes van con el historial** (`HistorialTutorias`,
  `[data-historial-pendientes]`, `[data-historial-acuerdo]`: cada uno abre
  su tutoría), que además de en la ficha (`EditarAlumno`) sale en la ficha
  rápida («Todas las áreas») y en `AnalisisAlumno`.
- **La cabecera del centro se presta a los informes de Lámina, y lo elige el
  aparato** (dic 2026; `informes/membrete.ts`). En Tutorías → «Modelos», un
  modelo con `identidad` lleva «Cabecera en los informes»
  (`[data-modelo-membrete]`, `aria-pressed`): guarda su id en
  `miclase.membrete` (preferencia del aparato, sin sincronizar; apagado de
  serie). `imprimir` y `descargarHTML` de `lamina.ts` pasan el documento por
  `conMembreteDelCentro`, que pide el modelo (import dinámico de `queries`,
  para que las pruebas puras de la lámina no carguen la base) y llama a
  `conMembrete` (puro): mete `[data-membrete]` al principio de cada
  `.wrap` y, si el modelo pide Xunta Sans, cambia `--lm-display` y
  `--lm-body` con su crédito. **Solo toca documentos de Lámina** (los que
  llevan `lm-plate-top`): el acta de centro ya trae su cabecera y las hojas
  de respuestas no deben llevar nada. Si el modelo se borró, sale como siempre.
- **El acta de un modelo de centro sale también en .docx**
  (`informes/actaDocx.ts`, puro, sin dependencias: WordprocessingML escrito a
  mano y `zip` de `ia/xlsxMinimo.ts`; `[data-tutoria-acta-docx]`, solo con
  `t.formato`). Lleva lo mismo que `documentoActaCentro` y en el mismo
  orden, pero **es otro montaje: lo que se cambie en uno hay que cambiarlo
  en el otro** (`contextoDeActa` en `TutoriaEditor` es común). La tipografía
  se nombra, no se incrusta; las imágenes solo entran en PNG o JPEG
  (`imagenDeDataURL` lee sus medidas). Comprobado abriéndolo con LibreOffice;
  con Word, no. No hay .odt propio (LibreOffice abre el .docx) ni PDF
  directo: el PDF es «Imprimir» → «Guardar como PDF».
- **Una tutoría se traduce a galego en el aparato, con el modelo de Nós, y
  lo traducido es un borrador** (dic 2026; `frontend/src/traductor/`;
  `traductor.test.ts`, `traductor-api.test.mjs`, `traductor-ui.test.mjs`).
  El modelo es `proxectonos/Nos_MT-OpenNMT-es-gl` (Proxecto Nós, USC, MIT)
  exportado a ONNX y reducido a int8 con `reduce_range` (143 MB), con
  onnxruntime-web en WASM, beam 2, un hilo y en un Web Worker
  (`worker.ts`). Se eligió tras medirlo en un proyecto aparte: da el mismo
  galego que Nós completo en 25 actas inventadas, y **OPUS-MT se descartó
  porque cambia el sentido**. `nos.ts` (puro salvo `TraductorNos`) es el
  port del tokenizador de Perl, el BPE de subword-nmt y la búsqueda en haz:
  **tiene que dar las mismas piezas que la tubería de Python**
  (`fixtures/traductor/esperado.json` sale del motor original), porque con
  una pieza distinta el modelo traduce otra cosa. Dos cosas que el motor
  original no hacía: una palabra con una pieza fuera del vocabulario (un
  emoji, «★») NO pasa por el modelo —no escribe `<unk>`, se inventa una
  palabra— y vuelve tal cual a su sitio (`tramos`), pero antes se intenta
  escribir con piezas más pequeñas que sí conoce (`BPE.conVocabulario`, el
  filtro de vocabulario de subword-nmt: «Revisamos» → «Revis@@ amos»); y
  **se traduce SIEMPRE frase a frase** (`trocear`, `partirEnFrases`, sin
  `(?<=…)`: iOS 15 no lo entiende). Con el párrafo entero el modelo se comía
  frases cortas sin avisar —«Le cuesta resumir. Lee despacio. La familia
  ayuda en casa.» salía «A familia axuda en casa.»— (dic 2026): no volver a
  juntarlas. Una frase de más de `LIMITE_PIEZAS` (150) se parte por palabras.
  **El modelo no está en el repositorio**: el backend lo reparte desde
  `MICLASE_TRADUCTOR_DIR` (`routes/traductor.js`: `/disponible`, público, y
  `/fichero/<versión>/<nombre>`, que solo sirve lo que nombra
  `manifiesto.json`), y lo coloca `scripts/preparar_traductor.mjs`.
  Decisión de Luis: desde su servidor, no desde Hugging Face; por eso la
  versión descargable no tiene traductor. Sin carpeta, la app no lo ofrece.
  El WASM del runtime sí viaja con la app (15 MB, sin precachear). La CSP ya
  lo permitía: no se toca nginx. `motor.ts` es lo que ve la pantalla:
  nada se descarga hasta pedirlo (unos 159 MB, con `confirmar` que lo dice),
  cada fichero se comprueba con su huella, queda en una caché propia
  (`miclase-traductor-<versión>`, fuera del service worker) y el hilo se
  suelta al acabar, porque ocupa más de 500 MB. La pantalla es
  `TraducirTutoria` (`[data-traducir]` con `data-traduccion` = sin ·
  borrador · revisada; `[data-traducir-acta]`, `[data-traduccion-borrador]`,
  `[data-traduccion-revisada]`, `[data-traduccion-volver]`), dentro de
  `TutoriaEditor` y solo si el acta sale en galego (`idiomaActa`) **y la
  ayuda está encendida en el aparato**: viene APAGADA
  (`traductor/preferencia.ts`, `miclase.traductor`, sin sincronizar;
  `AjusteTraductor`, `[data-ajuste-traductor]`, `[data-traductor-interruptor]`,
  en «Configuración» y en Tutorías → «Modelos», que existe con los dos
  aspectos). Decisión de Luis (7/12/2026): en la administración gallega lo
  natural es escribir en galego, y un botón de traducir a la vista sugiere lo
  contrario; el traductor es un apoyo que activa quien lo quiere, y un texto
  nuevo sobre él lo llama «ayuda de traducción», nunca la vía normal. Apagar
  solo esconde el botón: una tutoría ya traducida conserva aviso, «Revisada»
  y «Volver». Lo que la app hace por defecto es ayudar a escribir en galego:
  los cuadros de texto del acta llevan `lang={idiomaActa}` y `spellCheck`
  (`escritura` en `TutoriaEditor`), para que el corrector del navegador
  subraye en esa lengua. Qué se
  traduce lo decide `traductor/tutoria.ts` (puro): apartados, acuerdos
  (texto, responsable, nota), valoraciones, orden del día, relación del
  asistente, «para qué» de la próxima cita y campos de texto del centro;
  **nunca nombres, fechas ni casillas**. `Tutoria.traduccion` (sin índice ni
  esquema) guarda motor, fecha, `revisada` y el castellano de cada texto por
  su ruta (`original`): «Volver al castellano» lo repone, y traducir otra
  vez solo toca lo que no tiene original (pasar galego por el traductor lo
  estropea). No se guarda solo. Sin revisar, sacar el acta pregunta. La
  marca no se quita al revisar (AI Act, art. 50.2). Las rutas `orden:<i>` y
  `rol:<i>` van por posición: quitar un punto o un asistente después de
  traducir descoloca su original. Las pruebas de pantalla usan un motor de
  mentira (`window.MiClaseMotorTraductor`); con el modelo en el servidor de
  la prueba, la pura y la de pantalla traducen además de verdad. **Sin
  probar en Safari ni en iPad** (memoria: 550–670 MB). El modelo se
  equivoca: con frases cortas ha dado «Lémbrase» por «Se acuerda». Tras
  desplegar, colocar el modelo y reiniciar el backend (DESPLIEGUE.md).
- **Con Lámina, la nota se pinta en filete o en relleno, y lo elige el
  docente** (`src/notas.ts`, `miclase.notas`, sin sincronizar; conmutador en
  «Acerca de», `[data-notas-elegir]`). Filete, el valor por defecto: cifra en
  tinta sobre el papel y raya de 4 px del color del semáforo. Relleno: la
  casilla de ese color con la cifra en blanco. `prepararNotas()` pone
  `<html data-notas>` y `lamina.css` cuelga de ahí; solo cambia cómo se ve,
  la nota y su tramo salen de `calculo.ts`. Lo obedecen las casillas que
  usan las clases `.cal-N` (la tabla del Calificador y las parrillas 0-10);
  y también las notas que un diálogo pinta en línea con
  `calificativo().color` de fondo: `lamina.css` las alcanza por el texto de
  su estilo (`[style*="background: var(--cal-…)"]`). `calificador-lamina-ui.test.mjs`
  lo comprueba sobre una clase sembrada con `pruebas/lib/sembrar.mjs`
  (6ºA, PROENS, tres alumnos y notas de varios tramos), que es la siembra a
  reutilizar en las pruebas de aspecto. Decisión de Luis (nov 2026).
- **Lámina alcanza lo escrito en línea por el texto del estilo.** Al final de
  `lamina.css` hay reglas `[style*="…"]` (el estilo tal como lo serializa
  React) con `!important`, porque un estilo en línea gana a cualquier hoja:
  blanco puro → papel claro (`background: white` y `rgb(255, 255, 255)`),
  ninguna sombra (`box-shadow`), y las notas con el semáforo de fondo → en
  filete salvo que el aparato pida relleno. Sirven para no tocar los ~2.700
  estilos en línea uno a uno; lo correcto a la larga sigue siendo pasarlos a
  clases y piezas. Si React cambiase cómo escribe un estilo (un espacio, el
  orden) dejarían de casar: `calificador-lamina-ui.test.mjs` lo vigila
  (nota del panel en filete, ningún fondo blanco).
- **Los colores de aviso tienen nombre** (`index.css`: `--aviso-tinta`,
  `--aviso-fuerte`, `--aviso-fondo`, `--aviso-borde`, `--bien-tinta`,
  `--bien-fondo`, `--mal-tinta`, `--mal-fuerte`, `--mal-fondo`,
  `--borde-suave`). Eran diez colores escritos a mano 255 veces en 46
  pantallas (`#92400e`, `#fffbeb`…); con nombre valen lo mismo en el aspecto
  de siempre y Lámina los cambia de una vez (sin fondos pastel: papel, y el
  color en el filete y la tinta). Un aviso nuevo usa esos nombres, no un
  color. Los de `ia/instrumentosConfig.ts` siguen en hexadecimal porque se
  les añade transparencia por sufijo. Las piezas comunes de Lámina (botones,
  campos, tarjetas, diálogos, pestañas, títulos) están al final de
  `lamina.css`, escritas una vez sobre las clases de siempre
  (`.btn-primary`, `.card`, `.dialogo`, `.tab-area`…). La regla de enlaces
  solo alcanza a `.main-content a:not([class])`: pintarlos todos dejó la
  entrada activa del menú en tinta sobre tinta.
- **Un desplegable nuevo es una `Lista`** (`components/comunes/Lista`), no un
  `<select>`: el del sistema lo dibuja cada sistema a su manera. Hoja desde
  abajo en táctil o pantalla estrecha, bajo su campo con ratón; `listbox`
  con flechas, Inicio y Fin, Intro, Esc y escribir para buscar; el foco
  vuelve al campo. Va en un portal a `body` con `[data-lista-abierta]`. El
  foco entra cuando la lista ya se ve: mientras se coloca está oculta y a
  algo oculto no se le puede dar. Las pruebas esperan a `aria-current`
  tras navegar: el cambio de pantalla entra en una transición.
- **Con Lámina, los emoji del código se ven como iconos de línea, y eso lo
  hace una fuente.** `frontend/public/fonts/EmojiLamina.woff` (generada por
  `scripts/generar_fuente_emoji.py` desde `scripts/emoji_lamina.json`, con
  fontTools) dibuja cada emoji de la interfaz —75 distintos, unas 365
  apariciones— como un icono de la familia, de una tinta y del color del
  texto. Va la primera en `--f-display` y `--f-mono`, y su `@font-face`
  (`src/emoji-lamina.css`, GENERADO, no se edita) lleva el `unicode-range`
  exacto, así que solo atiende a esos caracteres y al selector de variación
  U+FE0F. Con el aspecto de siempre no se usa ni se descarga: por eso los
  emoji no hubo que quitarlos uno a uno, que habría cambiado también ese
  aspecto. El generador convierte cada línea en su contorno (un rectángulo
  por tramo con extremos cuadrados, un anillo por círculo) y solo sabe trazar
  M L H V Z C S, sin arcos. **Un emoji nuevo en la interfaz necesita dibujo
  en el JSON y regenerar la fuente**: `emoji-lamina.test.mjs` (rápida) falla
  si alguno de `frontend/src` no lo tiene, y `aspecto-ui.test.mjs` comprueba
  por píxeles que se pintan de una sola tinta. El service worker precachea
  `woff` además de `woff2`. La fuente declara cada emoji también CON su
  selector de variación (tabla de secuencias, `uvs` al generarla): sin eso,
  donde hay emoji de color instalados el navegador se iba a la fuente del
  sistema con «⚠️», «⬇️» y los otros diez que lo llevan en el código. **Eso
  solo se ve donde hay fuente de color: el CI y los aparatos reales, no el
  servidor de desarrollo**, así que la prueba por píxeles es la del CI.
  Comprobado en Chromium; **no en Safari**.
- **Los iconos son propios, de línea y de un solo color** (`src/iconos.ts`,
  puro; pieza `components/comunes/Icono`). Sustituyen a los emoji, que cada
  sistema dibuja a su manera: decisión de Luis (nov 2026), que descartó los
  números por poco operativos. Rejilla de 24, trazo de 1,5 sin relleno,
  extremos cuadrados, `currentColor`; eso lo pone la pieza, no cada dibujo.
  Junto a su palabra el icono es adorno (`aria-hidden`); si va solo lleva
  `titulo`. `iconoSVG(nombre)` da el mismo dibujo como texto para lo que no
  pasa por React. **Un emoji nuevo en la interfaz es un paso atrás**: se
  dibuja el icono en `iconos.ts` con esas reglas. `iconos.test.ts` vigila
  que quepan en la rejilla y que pieza y texto pinten lo mismo; se empaqueta
  en CommonJS porque `react-dom/server` no arranca como módulo ES.
- **Dos pruebas guardan el camino a Lámina.** `trinquete.test.mjs` (rápida)
  cuenta en `frontend/src` —sin `informes/`— radios, sombras, degradados y
  emoji, y falla si alguno SUBE sobre `pruebas/trinquete.json`: lo nuevo no
  puede traer lo que se está retirando. Desplegables, colores a mano y
  estilos en línea se cuentan pero no se exigen hasta que existan sus piezas
  (fase 2): se activan quitando `desde` a la medida. El tope se baja al
  cerrar cada fase con `node pruebas/trinquete.test.mjs --fijar`, no en cada
  PR, para que dos PR a la vez no choquen en ese fichero.
  `nada-cortado-ui.test.mjs` (`lib/nadaCortado.mjs`) abre cada pantalla del
  menú con Lámina encendida en cuatro tamaños (1440, iPad horizontal y
  vertical, 390) y exige a TODAS que nada desborde de lado, nada asome fuera
  y ningún texto de botón se corte —hoy se cumple—; los 44 px de lo que se
  toca solo se exigen a las pantallas de `HECHAS`, que empieza vacía (hoy
  hay 691 cosas más bajas, casi todas del menú) y crece con cada fase.
- **La versión es un solo número y nadie lo escribe a mano.** Vive en el
  `package.json` de la raíz; `scripts/version.mjs` sabe en qué otros sitios
  está (los otros dos `package.json`, los tres `package-lock.json` y el
  `versionName` de Android) y `npm run version:subir -- parche|menor|mayor`
  los sube todos y sella «Sin publicar» del `CHANGELOG.md` con número y
  fecha. La app la lee al compilar (`__VERSION__` en `vite.config.ts` →
  `src/version.ts`; también `<meta name="miclase-version">` en el HTML).
  Cada PR anota su cambio en «Sin publicar» y NO toca el número, para que dos
  PR a la vez no choquen; se sube antes de desplegar. `desplegar.sh`
  comprueba que la web servida dice ese número, pone la etiqueta `vX.Y.Z` y
  no publica otro commit con una etiqueta que ya existe.
  `pruebas/version.test.mjs` (rápida) es el candado. iOS se sube en Xcode y
  la prueba solo avisa. Hasta nov 2026 no había nada de esto: 0.1.0 en los
  `package.json`, «v1.0» a mano en el pie, sin CHANGELOG ni etiquetas. Luis
  fijó lo que había como 1.9.0; el aspecto Lámina será la 2.0.0.

## Comandos habituales
- Dev completo: `./start-dev.sh`
- Empaquetar nativo: `npm run nativo:sync` (y `nativo:ios` / `nativo:android`
  para abrir Xcode o Android Studio — requieren macOS o Android Studio).
  Capacitor 8 necesita Node ≥ 22: en el servidor (Node 20) solo se compila la web.
- Compilar iOS sin abrir Xcode: ver DESPLIEGUE.md, «Compilar en el Mac» (xcodebuild)
- Desarrollo: `npm run dev:frontend` (puerto 5173). No hay backend ni base que sembrar.
- Empaquetar el currículo para la app a mano: `npm run curriculo` (el build lo hace solo)
- Build: `npm run build`
- Subir la versión antes de desplegar: `npm run version:subir -- parche` (o `menor`, `mayor`)
- Versión descargable: `./scripts/empaquetar_descargable.sh` (`--publicar` la sube a GitHub
  tras desplegar y subir la etiqueta; `--comprobar` dice si la descarga responde)

## Archivos críticos — pedir confirmación SIEMPRE antes de tocar
- La configuración del servidor web (nginx) y cualquier fichero de sistema.
- `traductor/` — el modelo del traductor que se sirve en producción (no está en el repositorio).
- `frontend/src/db/sync.ts` y `frontend/src/auth/crypto.ts` — el cifrado de la sincronización y de la copia `.miclase`.

## Pruebas
`npm test` monta el servidor de desarrollo en un puerto libre, corre todas las
suites y lo apaga. No hay backend ni base de datos que montar.
`npm run test:rapido` para el bucle corto (4 s), `npm run test:prod` contra la
web ya desplegada. Las rápidas se lanzan solas en `git commit` y `git push`
vía `.githooks/`. **La tanda completa (unos 15 min) se pasa una vez, en el CI
del PR**, que `main` exige: el gancho de subida ya no la repite (ni pasa nada
al subir solo una etiqueta) y `desplegar.sh` se queda en las rápidas si GitHub
la pasó sobre el mismo árbol de ficheros (`probado_en_github`); con cualquier
duda la pasa entera. `COMPLETA=1 git push` y `./desplegar.sh --completas` la
fuerzan en el servidor. Decisión de Luis (dic 2026): corría cuatro veces por
despliegue. Entre pasos, solo la suite afectada: `npm test -- --solo=<nombre>`.

## Estado — EN PRODUCCIÓN
Desplegada en https://miclase.edumind.es.
- El servidor web (nginx) sirve `frontend/dist` (SPA + PWA) y la carpeta
  `traductor/` como ficheros fijos. Las cabeceras de seguridad se incluyen
  dentro de cada `location`: nginx descarta las heredadas del `server` en
  cuanto un bloque hijo declara su propio `add_header`.
- **No hay servicio de MiClase**: ni proceso Node, ni base de datos, ni
  secretos. (El servicio `edumind-miclase-api` y el proxy de `/api/` se
  retiran al desplegar la 3.0.0; ver DESPLIEGUE.md, «Sin backend».)
- Despliegue: `./desplegar.sh` (pruebas → compila en `frontend/releases/…` →
  cambia el enlace simbólico de golpe → comprueba → vuelve atrás si falla).
  `./desplegar.sh --volver` deshace. Nunca automático.
- `frontend/dist` es un enlace simbólico a la versión publicada en
  `frontend/releases/`, y solo cambia cuando lo cambia `desplegar.sh`: cambiar
  de rama en el árbol de trabajo no cambia lo que se sirve.

## Lo que NO hacer
- No hacer `npm install` sin avisar
- No compilar a mano sobre `frontend/dist`: usar `./desplegar.sh`
- No asumir que está desplegado en producción sin comprobarlo primero
- No pedir el currículo por otra vía que `src/curriculo/`, que lee el
  empaquetado en la app. No hay servidor al que pedírselo
- No añadir versiones nuevas al esquema Dexie sin un `upgrade()` que selle
  `updated_at` en los registros existentes (la v9 es la de tutorías y la v10 la de planificación y la v11 la de equipos). Una tabla nueva va además en
  `TABLAS_SINC`, en `exportarDatos`/`importarDatos`, en `suprimirAlumno` si
  guarda algo de un alumno, y en las pruebas que leen la versión
  (`migracion.test.mjs`, `e2e.test.mjs`, `diario-ui.test.mjs`)
