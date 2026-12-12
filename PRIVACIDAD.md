# Privacidad y protección de datos — EDUmind MiClase

Este documento describe **qué datos maneja la aplicación, dónde se guardan y
quién puede leerlos**. Está escrito para tres lectores: el docente que la usa,
la persona responsable de protección de datos de un centro que se plantee
adoptarla, y quien vaya a leer o auditar el código.

No es asesoramiento jurídico: es la descripción técnica de cómo funciona el
programa, para que quien tenga que tomar la decisión legal lo haga con datos
ciertos. Todo lo que se afirma aquí es comprobable en el código fuente
(AGPL-3.0-or-later / EUPL-1.2) y buena parte está cubierto por pruebas
automáticas en `pruebas/`.

Última revisión: 10 de diciembre de 2026 (el servidor de la instalación oficial ya solo reparte la aplicación y el modelo del traductor; datos personales y de salud en la ficha del alumno; datos para agrupar; escáner de documentos; traer de Hilo).

---

## 1. El principio de diseño

**Los datos del alumnado no salen del dispositivo del docente.**

No es una política que prometemos cumplir: es la arquitectura. La aplicación
guarda todo el cuaderno en el almacenamiento del propio navegador o de la app
instalada. El servidor no tiene ninguna tabla donde quepan un nombre, una nota
o una fotografía en claro, ni existe ningún endpoint que los reciba. Ni
siquiera la programación didáctica en PDF sale del dispositivo: se lee en él
(punto 3.3).

**En la instalación oficial (miclase.edumind.es) el servidor ya no guarda ni
recibe nada del aula ni del docente.** Desde el 1 de noviembre de 2026 su
buzón de sincronización está cerrado, y con él la cuenta EDUmind, que solo
servía para el buzón. Lo que hace hoy ese servidor es **repartir ficheros**:
la propia aplicación y, para quien lo pida, el modelo del traductor a galego
(punto 5.1). El currículo viaja dentro de la aplicación. El detalle, con lo
poco que queda de reserva, está en el punto 3.2.

Esto tiene una contrapartida que conviene decir en voz alta: **si el docente
pierde el dispositivo y no tiene copia de seguridad ni otro aparato
sincronizado, los datos se pierden**. Es el precio de que nadie más los tenga. Por eso la
aplicación insiste con las copias de seguridad.

---

## 2. Qué datos se tratan

### 2.1 Datos del alumnado — solo en el dispositivo

| Dato | Para qué |
|---|---|
| Nombre y apellidos | Identificar a quién se evalúa |
| Código de anonimización (5 caracteres) | Los QR de mesa, para no exponer nombres |
| Indicador de NEAE | Adaptaciones y su reflejo en los informes |
| Medidas de atención a la diversidad (adaptación curricular, refuerzo educativo) por área | Calcular la nota del alumno con sus criterios y porcentajes propios |
| Etiquetas y observaciones del docente | Seguimiento individual |
| Calificaciones por criterio, instrumento y trimestre | Evaluación competencial |
| Evidencias: fotografías, audio y vídeo de producciones | Justificar la calificación |
| Asistencia | Control de faltas |
| Tutorías: fecha, tipo, alumnado, asistentes y su relación (madre, orientadora…), temas tratados, acuerdos y su seguimiento, próxima cita | Registro de las tutorías y sus actas |
| Fecha de nacimiento y contacto de la familia *(opcionales; se escriben en la ficha, no se piden en el alta)* | Conocer al alumno y saber con quién hablar |
| Salud: alergias y pautas de actuación *(opcional; apagado de serie)* | Saber cómo actuar en el aula |
| Datos para agrupar: sexo, nivel de autonomía y con quién debe o no coincidir *(opcionales; apagado de serie)* | Formar medios grupos equilibrados |

**Ninguno de estos datos se transmite a EDUmind en claro, en ninguna
circunstancia.**

### 2.2 Datos del docente — mínimos

La aplicación funciona entera contra el almacenamiento del dispositivo y no
envía ningún dato del alumnado ni del docente. El currículo, que es
información pública, viaja dentro de la propia aplicación.

**En la instalación oficial no hay cuenta que iniciar**: con el buzón cerrado
la aplicación no la ofrece ni restaura sesiones, y **el servidor no guarda
ningún dato de ningún docente**. Las pocas cuentas que llegaron a iniciar
sesión cuando el buzón estuvo abierto se borraron de su base de datos el 10
de diciembre de 2026, junto con las copias de esa base anteriores al cierre,
que aún conservaban esas cuentas y los sobres cifrados del buzón.

Un centro que instale su propio servidor y abra en él el buzón (punto 4)
guardará de cada docente que inicie sesión un identificador numérico interno,
el nombre de usuario o correo y el identificador en el proveedor de identidad
(Authentik), para una única cosa: saber de quién es cada buzón de
sincronización.

### 2.3 Lo que **no** se recoge

- No hay analítica, telemetría ni estadísticas de uso.
- No hay cookies de seguimiento. No hay cookies en absoluto.
- No hay identificadores publicitarios ni fingerprinting.
- No hay servicios de terceros incrustados en la página (ni fuentes, ni
  mapas, ni chats). Las tipografías van dentro de la propia aplicación.
- La aplicación no registra la actividad del docente. El servidor web guarda
  los registros de acceso habituales (punto 3.4).

La cabecera `Content-Security-Policy` de la instalación oficial es:

```
default-src 'self'; connect-src 'self' https://huggingface.co
https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com; …
```

Es el propio navegador el que impide que la aplicación conecte con cualquier
otro sitio, aunque alguien introdujera código que lo intentase. Los cuatro
orígenes abiertos son los de la descarga del modelo de IA opcional (punto 5),
y solo se usan si el docente pulsa expresamente el botón de descargarlo.

---

## 3. Dónde vive cada cosa

### 3.1 En el dispositivo del docente

- **IndexedDB** (base `miclase_db`): el cuaderno completo, con
  clases, alumnado, calificaciones, programación, instrumentos, rúbricas,
  evidencias, asistencia y plano de aula. El plano dibujado con AulaMap (de
  Juan José de Haro, copiado dentro de la app en `aulamap/`) se guarda en el
  registro del plano del grupo, sin nombres del alumnado: solo sus
  identificadores internos, su equipo, su tipología A·B·C si el docente la
  marca y, si los anota, los pares «incompatibles» (quién no se sienta con
  quién). Esos pares son datos para agrupar: desde el 11/12/2026 el botón que
  los edita solo aparece con ese interruptor encendido (punto 5). AulaMap se abre desde la propia app, no carga nada de fuera ni llama
  a ningún servidor (añadido el 08/11/2026).
- **localStorage**: solo preferencias de interfaz (también el idioma y el tema
  de AulaMap) y el rango de identificadores del dispositivo. Ningún dato
  personal.
- **sessionStorage**: el testigo de sesión mientras dura, solo en una
  instalación con el buzón abierto y si se ha iniciado sesión. Se borra al
  cerrar el navegador. En la instalación oficial no hay sesión.

### 3.2 En el servidor

Lo que el servidor de la instalación oficial **hace hoy**:

- **Repartir la aplicación**: los ficheros de la web (y sus actualizaciones),
  con el currículo LOMLOE dentro. Una vez abierta, la aplicación funciona sin
  conexión.
- **Repartir el modelo del traductor a galego** (diciembre de 2026): ficheros
  públicos, solo a quien enciende esa ayuda y pide la descarga. Ver el punto
  5.1.
- Contestar a tres preguntas que la aplicación hace al abrirse y que no llevan
  ningún dato: si hay buzón (`/api/sync/disponible`: no), si hay traductor
  (`/api/traductor/disponible`: sí) y cómo se entraría con cuenta
  (`/api/auth/config`) (corregido el 11/12/2026: decía dos).

Lo que **guarda**:

- El **currículo LOMLOE** (criterios de evaluación y saberes de quince
  comunidades): datos públicos de los boletines oficiales. Es una reserva: la
  aplicación solo se lo pediría si le faltase el suyo.
- **Ninguna cuenta de docente y ningún sobre de sincronización**: las tablas
  existen, porque el programa las trae, y están vacías (punto 2.2).

Lo que **no hace**: no recibe notas, nombres, evidencias, tutorías ni
ningún otro dato del cuaderno; no hay inicio de sesión; no hay buzón.

Queda **una sola vía por la que un fichero podría llegar al servidor**, y
solo si el docente la acepta expresamente en un aviso: la reserva para leer
un PDF de programación que el dispositivo no consiga leer (punto 3.3).

Lo que sigue en este documento sobre el buzón (punto 4) describe el programa,
que sigue trayéndolo para quien instale su propio servidor y lo abra; no
describe el servicio oficial, donde está cerrado.

### 3.3 La programación en PDF: se lee en el dispositivo

Para importar una programación de PROENS, la aplicación abre el PDF **en el
propio dispositivo** con pdf.js (biblioteca libre de Mozilla, servida por la
propia aplicación) y lee de él unidades, criterios e instrumentos. El PDF no
se envía a ningún sitio.

Queda una reserva por si un PDF no se pudiera leer así: el servidor de
EDUmind (`/api/programacion/texto`) lo pasa por `pdftotext`, devuelve el texto
y **borra el fichero en el mismo momento**, sin guardarlo. **Solo se usa si el
docente lo acepta** en un aviso que dice que el PDF saldrá del dispositivo.
Se admiten PDF de hasta 15 MB y el servidor web limita el número de
peticiones.

Una programación es un documento del centro, no del alumnado, pero puede
llevar el nombre del docente y, si incluye adaptaciones, alguna referencia a
alumnado concreto. Por eso la reserva pregunta antes, y conviene no enviarla
si lleva anexos de adaptaciones o iniciales de alumnos.

### 3.4 Proveedores de la infraestructura

La instalación oficial (miclase.edumind.es) usa dos proveedores:

| Proveedor | Qué hace | Qué ve |
|---|---|---|
| **Hetzner Online GmbH** (centro de datos en la UE) | Aloja el servidor | Lo que guarda el servidor (punto 3.2) |
| **Cloudflare, Inc.** | Red de distribución y protección delante del servidor; termina la conexión TLS | El tráfico en tránsito: direcciones IP, rutas pedidas, cabeceras y cuerpos de las peticiones |

Por ninguno de los dos pasa hoy ningún dato del aula: lo que circula son los
ficheros de la aplicación y, en su caso, los del modelo del traductor. Solo si
el docente acepta la reserva del punto 3.3, el PDF de la programación pasaría
por Cloudflare tal cual, como cualquier fichero enviado a una web.

El servidor web guarda los registros de acceso ordinarios para la seguridad
del servicio: dirección IP **anonimizada**, fecha, ruta pedida y navegador. No
llevan datos del alumnado. El registro de **errores** del servidor web (por
ejemplo, una petición rechazada por exceso de peticiones) sí anota la IP
entera (precisado el 11/12/2026).

Un centro que instale su propio servidor (punto 6) no depende de ninguno de
los dos.

---

## 4. La sincronización entre dispositivos

Es **opcional**. La aplicación completa funciona sin ella, y hay tres caminos
que **no pasan por ningún servidor**: el enlace directo entre dos aparatos, el
paquete en un fichero (AirDrop, Quick Share) y la copia en una carpeta. Están
descritos al final de este documento y son los únicos que ofrece la
instalación oficial.

El cuarto camino es el **buzón del servidor**. Quien aloja el servidor puede
cerrarlo por completo (`MICLASE_BUZON=cerrado`): entonces la aplicación no
ofrece ni buzón ni cuenta, y el servidor solo admite vaciar lo que ya hubiera.
**Así está la instalación oficial desde el 1 de noviembre de 2026**: antes de
cerrarlo se borraron los sobres que guardaba, y el 10 de diciembre la copia
de seguridad que aún los conservaba. Los puntos 4.1 a 4.3 valen
para una instalación propia con el buzón abierto; el cifrado del punto 4.1 es
además el mismo con el que viajan los datos por los otros tres caminos.

### 4.1 Cómo se cifra

- El docente elige una **contraseña de sincronización** que nunca sale del
  dispositivo.
- De ella se deriva una clave con **PBKDF2-SHA256, 210.000 iteraciones**
  (recomendación OWASP), y una sal aleatoria de 128 bits.
- Ojo: esas 210.000 iteraciones son las del **buzón de sincronización**. Las
  copias de seguridad que se exportan a un fichero `.miclase` usan el mismo
  algoritmo con **100.000 iteraciones**. Son dos cifrados distintos y no
  comparten contraseña.
- Cada registro se cifra por separado con **AES-256-GCM**, con vector de
  inicialización propio.
- La clave se guarda como objeto criptográfico **no extraíble**: ni siquiera el
  código de la aplicación puede volver a leerla, solo pedirle que cifre o
  descifre.
- Todo el cifrado ocurre en el dispositivo, con la Web Crypto API del sistema.

### 4.2 Qué ve el servidor

| Dato | ¿Visible? | Por qué |
|---|---|---|
| Contenido del registro | **No** | Cifrado extremo a extremo |
| Contraseña de sincronización | **Nunca se envía** | Solo se usa en el dispositivo |
| Identificador del docente | Sí | Para repartir los sobres a sus dispositivos |
| Nombre de la tabla e id del registro | Sí | Para saber qué sobre sustituye a cuál |
| Fecha de última modificación | Sí | Para resolver conflictos sin descifrar |
| Identificador del dispositivo emisor | Sí | Para no devolverle lo que él mismo envió |
| Número y tamaño de los sobres | Se deduce | Metadato inevitable en cualquier buzón |

El nombre de la tabla revela la *categoría* del dato (que existe un registro en
`calificaciones`, por ejemplo), nunca su contenido. Es el mínimo necesario para
que la sincronización sea incremental en lugar de reenviar todo cada vez.

Hay una prueba automática (`pruebas/sync-dos-dispositivos.test.mjs`) que crea
una clase real, la sincroniza e inspecciona lo almacenado en el servidor
buscando el apellido, el nombre y el nombre de la clase. **La prueba falla si
alguno aparece.**

### 4.3 Consecuencias que conviene conocer

- Si se olvida la contraseña de sincronización, el contenido del buzón es
  **irrecuperable**, también para EDUmind. No existe puerta trasera, y esa es
  precisamente la garantía. Los datos locales de cada dispositivo no se ven
  afectados.
- El docente puede **vaciar el buzón** en cualquier momento desde la propia
  aplicación (Sincronizar → Opciones avanzadas).

---

## 5. La IA opcional, y su única conexión con un tercero

La aplicación incluye un asistente **opcional** para redactar rúbricas,
exámenes y, desde noviembre de 2026, una propuesta de planificación semanal
(con el modelo local, de un solo día) con un
modelo de lenguaje que se ejecuta **dentro del navegador**. Si el docente pulsa
expresamente el botón de cargarlo, se descarga un modelo desde una red de
distribución pública. Conviene ser preciso sobre qué implica:

- Es **descarga**, no envío: no se transmite ningún dato del aula.
- El modelo se ejecuta en el dispositivo; ninguna consulta viaja a un servidor
  de inferencia.
- El modelo (Phi-3.5-mini, de Microsoft) se descarga de Hugging Face
  (huggingface.co) y una pieza auxiliar de raw.githubusercontent.com. Esos
  terceros pueden registrar la dirección IP de la descarga, como cualquier
  descarga de un fichero.
- Desde el 24 de agosto de 2026, **la instalación oficial permite esta
  descarga** (punto 2.3). Un centro que no la quiera puede cerrar esos orígenes
  en su propio servidor; la aplicación sigue funcionando y la IA se queda sin
  cargar.
- Lo que se le pide al modelo lleva área, nivel, criterios y el contexto que
  escriba el docente; en la planificación semanal, además, el nombre de la
  clase («6º A»), el horario, las unidades de la programación y los títulos
  de los eventos del calendario de esa semana; **nunca datos del alumnado**. La aplicación avisa de que
  no se escriban nombres en el contexto.
- Lo que genera es un **borrador**: el docente lo revisa y lo guarda. La IA no
  califica ni decide nada sobre el alumnado; las notas se calculan con reglas
  fijas de ponderación. Las rúbricas, los exámenes y las sesiones de
  planificación generados quedan marcados como tales (`generada_ia`), también
  al exportarlos (en el `.md` de la semana, la línea `<!-- generada-ia -->`).

Existe además la alternativa «copiar el prompt», que no conecta con nada: el
docente pega el texto en la herramienta de IA que ya use, bajo su criterio. En
ese caso **nunca debe adjuntar ficheros con alumnado** (listas, hojas de notas
o la plantilla de iDoceo): todo lo que se pega en una IA externa sale del
dispositivo y lo recibe ese tercero.

### 5.1 El traductor a galego: en el dispositivo y sin terceros

Desde diciembre de 2026 el editor de una tutoría puede pasar a galego lo que
el docente escribió en castellano. Lo hace un modelo de traducción automática
(Nos_MT-OpenNMT-es-gl, del Proxecto Nós, Universidade de Santiago de
Compostela, licencia MIT) que se ejecuta **dentro del navegador**. Es una
ayuda que **viene apagada**: no aparece ni descarga nada hasta que el docente
la activa en la configuración de ese dispositivo.

- Lo que se traduce —el contenido de una tutoría, que puede nombrar a
  alumnado y familias— **no sale del dispositivo**: no hay servidor de
  traducción. Es la razón de hacerlo así.
- El modelo se descarga una vez, cuando el docente lo pide y tras una
  pregunta que dice lo que pesa (unos 159 MB), **del mismo servidor de la
  aplicación**: no interviene ningún tercero y la política de seguridad no
  abre ningún origen nuevo. El servidor ve que ese dispositivo descargó unos
  ficheros, como con cualquier otro fichero de la app; no ve ningún texto.
- Queda guardado en el dispositivo (caché del navegador) y funciona sin
  conexión.
- Los nombres de asistentes y alumnado que van en sus propios campos no pasan
  por el traductor; los que el docente haya escrito dentro de un texto, sí,
  como parte de ese texto, siempre en el dispositivo.
- Lo traducido es un **borrador**: la tutoría queda marcada como traducción
  automática (`traduccion`, con el motor y la fecha), avisa hasta que la
  persona tutora la da por revisada, y sacar el acta antes lo pregunta. La
  marca se conserva después de revisar. El texto original en castellano se
  guarda en la misma tutoría, con las mismas garantías que el resto.

---

## 6. Quién es responsable de qué

- **El responsable del tratamiento** es quien decide para qué se usan los
  datos, y depende del tipo de centro:
  - En un **centro público**, la normativa autonómica suele atribuir esa
    responsabilidad a la administración educativa (en Galicia, a la
    Consellería, según el anteproyecto de Lei de educación dixital), que es
    también quien autoriza las herramientas digitales con las que se tratan
    datos del alumnado. **El uso en un centro público debe contar con esa
    autorización.**
  - En un **centro privado o concertado**, el responsable es el titular del
    centro.
  - El docente decide qué datos introduce y es quien los custodia en su
    dispositivo, dentro de las instrucciones de su centro.
- **EDUmind** proporciona la herramienta. En la instalación oficial no recibe
  ni aloja ningún dato personal del alumnado —tampoco cifrado, desde que el
  buzón está cerrado—, por lo que no actúa como encargado del tratamiento de
  esos datos. Sincronizar entre aparatos se hace por el enlace directo, el
  fichero por AirDrop o la copia en una carpeta, que no pasan por el servidor.
- Quien instale su propio servidor y abra el buzón alojará sobres cifrados
  cuyo contenido no puede leer ni descifrar. Aun cifrados, pueden seguir
  siendo datos personales, así que lo prudente es considerar a quien aloja
  ese servidor **encargado del tratamiento** de esos sobres, con el contrato
  del art. 28 del RGPD que corresponda. Cada centro debería valorarlo con su
  delegado de protección de datos.
- El **indicador de NEAE** y las **evidencias en foto, audio o vídeo** son los
  datos más delicados del cuaderno: el primero puede revelar información de
  salud o discapacidad, y las segundas son imagen y voz de menores. Antes de
  usarlos conviene una evaluación de riesgos con el delegado de protección de
  datos, y ambos son prescindibles: la aplicación funciona sin ellos. Por eso
  **vienen apagados** en un aparato nuevo: no se ofrece marcar NEAE ni
  capturar evidencias hasta que el docente los enciende en Alumnado → «Datos
  sensibles», con un aviso. Un aparato que ya los tenía en uso al actualizar
  los conserva encendidos. Apagarlos no borra nada: dejan de ofrecerse y de
  mostrarse, también en los informes.
- El **escáner de documentos** (10 de diciembre de 2026) es otra forma de
  capturar una evidencia de tipo foto, así que va tras el mismo interruptor
  de evidencias. La hoja se busca, se endereza y se tapa **en el aparato**,
  sobre la imagen en memoria, sin modelos ni servicios externos y sin
  ninguna petición de red. La foto original no se guarda: solo la hoja ya
  enderezada, con lo que el docente haya tapado. Tapar es un pixelado grueso
  hecho sobre los propios píxeles antes de guardar: lo tapado no se puede
  recuperar desde la evidencia. La imagen guardada se genera de nuevo y no
  conserva los metadatos de la cámara (EXIF, posición). No hay detección
  automática de caras ni de nombres: qué se tapa lo decide el docente.
- **Traer de EDUmind Hilo** (10 de diciembre de 2026). Hilo, el sociograma,
  es otra app con su propia base; MiClase no se conecta a ella. El docente
  exporta su copia en Hilo y la abre en la pestaña «Equipos». El fichero se
  lee **en memoria, en el aparato, y no se guarda** (si va cifrado, se abre
  con su contraseña, que tampoco se guarda). De él solo se miran grupos,
  alumnado, tomas y elecciones, y a MiClase pasa únicamente lo que el
  docente pulse: los pares «junto a» y «no con» que marque uno a uno —van a
  la ficha del alumno como datos para agrupar, tras su interruptor— y un
  agrupamiento con los equipos propuestos, que no dice por qué se formaron.
  Las elecciones y rechazos de cada alumno, su posición en el sociograma y
  las notas de Hilo no entran en MiClase.
- Los **datos para agrupar** (10 de diciembre de 2026) son el sexo, un nivel
  de autonomía de cuatro escalones y los pares «no con» y «junto a» de cada
  alumno. Sirven solo para repartir la clase en dos medios grupos
  equilibrados en la pestaña «Equipos». El nivel de autonomía y las
  incompatibilidades son valoraciones del docente sobre menores, así que van
  tras su propio interruptor en «Datos sensibles», **apagado de serie**: sin
  él no se ofrecen ni se enseñan, el reparto solo iguala el tamaño, y lo que
  hubiera guardado se conserva sin tocar. Se guardan en la ficha del alumno:
  viven en el dispositivo, entran en las copias y, si se usa algún camino de
  sincronización, viajan cifrados de extremo a extremo. **No se imprimen en
  ningún documento.** El reparto se calcula entero en el aparato, con una
  adaptación del Generador de Mitjos Grups de David Cordones (AGPL v3); no
  se hace ninguna petición a su página ni a ningún otro sitio.
- Los **datos de salud** del alumno (10 de diciembre de 2026) son un campo de
  texto libre en su ficha, pensado para alergias y pautas de actuación, no
  para diagnósticos. Son categoría especial (art. 9 RGPD) y van tras su
  propio interruptor en «Datos sensibles», **apagado de serie**: sin él no se
  ofrecen ni se enseñan, y lo que hubiera guardado se conserva sin tocar. Al
  imprimir el expediente solo se ofrecen en el documento del docente y en el
  de la sesión de evaluación, **nunca salen marcados** y no se ofrecen en lo
  que se entrega al alumnado o a la familia. Como el resto de la ficha,
  viven en el dispositivo; si se usa algún camino de sincronización viajan
  cifrados de extremo a extremo. Antes de usarlos conviene valorarlo con el
  delegado de protección de datos.
- El **expediente impreso** de un alumno (10 de diciembre de 2026) se saca
  eligiendo para quién es. Lo que se entrega al alumnado no lleva ninguna
  comparación con la clase; el de la familia compara solo con la clase y
  calla sus cifras cuando salen de menos de cinco notas; el del docente y el
  de la sesión de evaluación llevan además a los compañeros de media
  parecida y no son para entregar. Las observaciones del docente y el
  contacto de la familia solo salen en estos dos últimos.
- Las **medidas de atención a la diversidad** (adaptación curricular y refuerzo
  educativo, por alumno y área; noviembre de 2026) son dato de NEAE y van tras
  el mismo interruptor: sin él no se ofrecen, no se enseñan ni salen en los
  informes. La nota del alumno se calcula con ellas en todo caso, porque es la
  nota que le corresponde. Los criterios de otro curso que una adaptación pueda
  usar salen del currículo que viaja dentro de la aplicación: no se pide nada
  al servidor.
- Las **tutorías** (8 de noviembre de 2026) guardan lo que se habla con las
  familias, el alumno o el equipo docente: nombres de los asistentes, temas y
  acuerdos. Son datos personales de menores y de terceros (las familias) y
  viven donde todo lo demás: en el dispositivo, en la copia de seguridad y,
  si se sincroniza, cifrados de extremo a extremo. **No van tras el interruptor
  de datos sensibles**: registrar las entrevistas con las familias es tarea
  ordinaria de la tutoría, no un dato de categoría especial por sí mismo, y
  esconderlas por defecto dejaría al tutor sin su registro. A cambio, el
  formulario recuerda que se anote solo lo necesario y que se eviten
  diagnósticos o datos de salud que no hagan falta (minimización, art. 5.1.c
  RGPD); si aun así se anotan, pasan a ser de categoría especial y la
  responsabilidad es la del resto del cuaderno. El acta se imprime o se guarda
  como fichero desde el propio dispositivo y lleva un aviso de que contiene
  datos de menores. Borrar una tutoría la marca como borrada (para que el
  borrado llegue a los demás aparatos) y deja de verse; los modelos de tutoría
  no llevan datos de nadie.
- El **modelo de acta de centro** (diciembre de 2026) es un fichero que el
  docente importa en Tutorías → «Modelos»: la estructura del acta, el nombre
  y el código del centro y sus logos. Se lee y se guarda en el dispositivo,
  como un modelo de tutoría más (viaja en la copia de seguridad y, si se
  sincroniza, cifrado); no se envía a ningún servidor ni lleva datos de
  alumnado. La app no trae el modelo de ningún centro. Desde diciembre
  de 2026 también se puede subir el documento del centro (`.docx` u `.odt`):
  se abre y se interpreta en el dispositivo, sin enviarlo a ningún sitio.
- La **sesión de evaluación** (diciembre de 2026) es una tutoría de la clase
  que guarda, además, un texto de valoración por alumno. El borrador de ese
  texto se compone en el dispositivo con las notas que ya están en él (áreas
  no superadas, criterios más flojos, áreas en las que destaca), con frases
  fijas: no interviene ninguna IA ni sale nada del dispositivo. Las medidas
  de atención a la diversidad solo se nombran si el docente tiene a la vista
  los datos de NEAE. El acta resultante lleva nombres y calificaciones: es
  un documento del equipo docente, no para las familias.
- La **planificación semanal y el calendario** (noviembre de 2026) viven
  también solo en el aparato, como el resto del cuaderno: sesiones previstas
  por clase y eventos. No llevan datos de alumnado. El fichero .md que se
  vuelca se lee en el aparato y no sale de él; los códigos de criterio se
  comprueban con el currículo que viaja dentro de la aplicación.
- Los **equipos y agrupamientos** (noviembre de 2026) son listas de alumnado
  de la clase repartido en equipos con nombre. Viven solo en el aparato y
  viajan entre aparatos, como el resto del cuaderno, cifrados de extremo a
  extremo. No guardan por qué se agrupa a nadie.
- Un centro puede además **instalar su propio servidor**: el código es libre y
  la aplicación permite apuntar a otra dirección sin recompilarla. En ese caso
  EDUmind no interviene en absoluto.

---

## 7. Ejercicio de derechos

Como los datos están en poder del docente, los derechos se ejercen sin
intermediarios y sin plazos de espera:

| Derecho | Cómo |
|---|---|
| Acceso | Informes → Informe individual, o exportación CSV |
| Rectificación | Editar la ficha, la nota o la observación |
| Supresión | En la ficha del alumno, «Eliminar definitivamente» (desde el 12/12/2026): deja vacías su ficha, sus notas, registros, evidencias, medidas y tutorías en ese aparato, y en los demás al sincronizar. «Quitar de la clase» solo lo da de baja y conserva sus datos. No alcanza a las copias de seguridad ya exportadas |
| Portabilidad | Copia de seguridad en JSON (**sin cifrar**: ver 4.1) y exportación CSV |
| Limitación | No sincronizar: los datos quedan solo en ese dispositivo |

En el servidor de la instalación oficial no hay nada que borrar, ni del
alumnado ni de los docentes (punto 2.2). En una instalación propia con buzón,
vaciarlo elimina los sobres cifrados de forma inmediata.

---

## 8. Conservación

La aplicación **no borra nada por su cuenta**: los datos permanecen mientras el
docente los conserve. Es su decisión y su responsabilidad aplicar la política de
conservación de su centro al terminar el curso —normalmente, archivar la copia
de seguridad y limpiar el dispositivo.

El borrado dentro de la aplicación es lógico, no físico: un registro eliminado
se marca como borrado y deja de mostrarse en todas partes. Esto es necesario
para que el borrado se propague a los demás dispositivos; sin ello, un registro
eliminado en la tablet reaparecería en el portátil en la siguiente
sincronización. La copia de seguridad y la restauración sí sustituyen la base
por completo.

**Lo que eso implica (precisado el 11/12/2026, tras una auditoría):** un
registro eliminado deja de verse, pero su contenido **sigue en el aparato** y
**sigue viajando** en las copias de seguridad y en la sincronización, porque
la fila borrada conserva sus campos. Las excepciones son las evidencias, cuyo
contenido (foto, audio, vídeo) sí se vacía al eliminarlas o al eliminar su
clase. Dar de baja a un alumno no lo elimina: conserva su ficha, sus notas y
sus evidencias. Eliminar una clase sí retira a su alumnado, si no está en
otra. La base de la fusión entre aparatos guarda además una copia de la
última versión de cada fila sincronizada, y una nota sustituida queda como
«nota anterior». Para vaciar de verdad un aparato hay que borrar los datos
del sitio en el navegador o desinstalar la app. Para un alumno concreto existe,
desde el 12/12/2026, «Eliminar definitivamente» en su ficha: sus filas quedan
marcadas y además vacías (también en la base de la fusión), y es ese vacío lo
que viaja a los demás aparatos. De una tutoría que nombraba a más alumnado
solo sale su identificador: el texto lo revisa el docente. Las copias de
seguridad y paquetes hechos antes no cambian.

Otras cosas que este documento no decía: «Revisar mis datos» pasa
comprobaciones en el aparato y su informe copiable solo lleva recuentos e
identificadores internos de fila; el vídeo tomado con la cámara del sistema
se guarda tal cual lo entrega el aparato (las fotos sí se recodifican y pierden
sus metadatos); los informes descargados en
`.html` incrustan las fotos de las evidencias si se marca «Incluir
evidencias»; y la traducción a galego de una tutoría conserva el texto
original en castellano para poder volver a él.

---

## 9. Medidas técnicas

- Cifrado en tránsito con TLS y certificado válido.
- Cifrado extremo a extremo de lo que viaja entre aparatos por sincronización
  —enlace directo, paquete en fichero, copia en carpeta— y del buzón donde lo
  haya (punto 4.1). La copia de seguridad en JSON de Informes es la excepción:
  sale **sin cifrar**, y la app lo pregunta antes de descargarla.
- Los códigos QR de las mesas llevan **solo el código de anonimización**, nunca
  el nombre: la hoja puede estar a la vista en el aula.
- **Modo anonimizar** para proyectar la lista del alumnado y el plano de
  clase: en esas dos pantallas oculta los nombres (y, desde el 11/12/2026, el
  sello NEAE). El Calificador, Seguimiento, los expedientes y los informes
  siguen enseñando el nombre con el modo puesto.
- Donde hay buzón, aislamiento entre docentes verificado por pruebas
  automáticas: un docente no puede leer ni escribir en el buzón de otro.
- Sin acceso a la cámara ni al micrófono salvo cuando el docente pulsa
  expresamente un botón que los usa: capturar una evidencia, escanear una
  hoja, leer un QR (de mesa, de una hoja de respuestas o del enlace entre
  aparatos) o «Pedir permiso» en Configuración.
- Código fuente abierto y auditable.

---

## 10. Recomendaciones para el centro

1. **Activar la copia automática en una carpeta, sincronizar con otro aparato
   o hacer copias de seguridad periódicas.** El mayor riesgo real de esta
   aplicación no es la fuga de datos: es la pérdida, y el servidor no guarda
   ninguna copia.
2. **Proteger el dispositivo** con código de acceso o contraseña. Es donde están
   los datos.
3. **Imprimir los QR sin nombres** (la aplicación lo pregunta y es la opción
   recomendada).
4. **Guardar la contraseña de sincronización** donde el centro guarde las cosas
   importantes: no se puede recuperar.
5. **Al terminar el curso**, archivar la copia de seguridad según la política
   del centro y limpiar los dispositivos que cambien de manos.

---

## Contacto

EDUmind® — Luis Vilela Acuña · <contacto@edumind.es>
Código fuente: <https://github.com/edumind-es/edumind-miclase>

Si detectas un fallo de seguridad, escríbenos antes de publicarlo para que
podamos corregirlo.

## Copia automática en una carpeta

Además del buzón, del enlace directo y del fichero por AirDrop, la app puede
escribir **una copia incremental en una carpeta del propio docente**:

- En el ordenador (Chrome o Edge), una carpeta que el docente elige una vez.
  Si está dentro de iCloud Drive, Dropbox o OneDrive, es ese servicio quien la
  sube; la app no habla con ninguno de ellos.
- En la app instalada (iPad, Android), la carpeta de documentos de la app,
  visible en Archivos y dentro de la copia de seguridad del aparato.

Lo que se escribe son **los mismos sobres cifrados** que viajan por el buzón o
por AirDrop (`PaqueteSync`), con la contraseña de sincronización que nunca sale
del aparato. Un manifiesto sin cifrar (`MiClase.copia.json`) guarda la sal y el
verificador —los mismos que vería un buzón— para que un aparato nuevo pueda
desbloquear con la contraseña. Quien acceda a la carpeta ve tabla, id y fecha de
cada registro, y nada más. Restaurar aplica los paquetes en orden con la misma
fusión de la sincronización: no borra lo que ya haya.

Si la carpeta vive en un servicio de nube, el centro debe tener en cuenta que
los datos cifrados pasan por ese proveedor. Sin la contraseña no son legibles.

## Sincronizar sin servidor

Desde agosto de 2026 dos dispositivos del mismo docente pueden sincronizarse
**directamente entre ellos**, sin que nada quede depositado en ningún sitio.
Se emparejan escaneando un código QR que contiene el saludo de la conexión, y
a partir de ahí los sobres cifrados viajan de un aparato al otro.

En ese modo el servidor de EDUmind **no interviene en nada**: ni guarda, ni
reparte, ni sirve para presentar los dispositivos. Ni siquiera hace falta
iniciar sesión, ni haber usado nunca el buzón: la contraseña de
sincronización se puede crear sin conexión.

Requisito: los dos aparatos tienen que estar en la misma red. No se usa
ningún servidor de relevo, precisamente para no volver a poner a un tercero
por medio.
