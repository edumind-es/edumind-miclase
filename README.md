# MiClase

[![MiClase. Evalúa tu clase. Sin subir ni un dato.](docs/capturas/portada.jpg)](https://miclase.edumind.es)

Un cuaderno del profesorado para evaluar por criterios: notas, asistencia, exámenes, tutorías e informes en un mismo sitio.
Se abre en el navegador y no pide cuenta. Lo que escribes se guarda en tu ordenador, tableta o móvil.

**[Abrir MiClase](https://miclase.edumind.es)** · [Tus datos](PRIVACIDAD.md) · [Escribir a Luis](mailto:contacto@edumind.es)

## Poner una nota

![Se pulsa la casilla de una alumna, se elige un 8 y la nota aparece en la tabla](docs/capturas/poner-nota.gif)

Pulsas la casilla, eliges la nota y queda guardada.
El panel te recuerda qué criterio es, con qué instrumento lo evalúas y cuánto pesa.

## Así es por dentro

| | |
|---|---|
| [![Tabla de notas de la clase por criterios](docs/capturas/notas.png)](docs/capturas/notas.png)<br>**Calificador**<br>Toda la clase a la vista, por criterio o por instrumento. | [![Panel para calificar a un alumno](docs/capturas/panel.png)](docs/capturas/panel.png)<br>**Panel de nota**<br>Nota directa o registros de lo que vas observando. |
| [![Pase de lista con todo el grupo presente](docs/capturas/asistencia.png)](docs/capturas/asistencia.png)<br>**Asistencia**<br>Todos presentes con un toque y cambias a quien falte. | [![Gráfico con la media del grupo en cada criterio](docs/capturas/seguimiento.png)](docs/capturas/seguimiento.png)<br>**Seguimiento**<br>Qué criterios van bien y cuáles necesitan refuerzo. |
| [![Expediente de una alumna con sus notas y su análisis](docs/capturas/expediente.png)](docs/capturas/expediente.png)<br>**Expediente**<br>Lo de cada alumno en una sola página. | [![Informe de evaluación listo para imprimir](docs/capturas/informe.png)](docs/capturas/informe.png)<br>**Informes**<br>Documentos para imprimir, con áreas y competencias. |

Los nombres y los datos de las capturas son inventados.

## Qué más hace

- **Calcula con tus pesos.** Tú decides cuánto vale cada instrumento. Un trimestre sin notas no cuenta como un cero.
- **Trae el currículo LOMLOE** de quince territorios. [Mira si está el tuyo](#qué-necesitas).
- **Corrige exámenes con la cámara**, a partir de una hoja de respuestas.
- **Evalúa de pie, por la clase.** Cada mesa lleva un código QR sin nombres: lo enfocas y puedes calificar a ese alumno.
- **Prepara tutorías y actas**, en castellano y en gallego.

## Dónde están los datos

En tu aparato y en ningún otro sitio. MiClase no tiene cuentas ni base de datos en internet, así que nadie puede verlas desde fuera. Sí puede verlas quien use tu aparato: protégelo con contraseña.

Eso también tiene un riesgo, y lo asumes tú: **si pierdes el aparato o borras los datos del navegador y no tienes copia, las notas se pierden**. Haz copias de seguridad a menudo, desde el menú, y guárdalas en otro sitio.

Si trabajas con varios aparatos, puedes pasar los datos de uno a otro cifrados, sin que pasen por ningún servidor.

Son datos de menores. En un centro público, usar la aplicación debe contar con la autorización de la administración educativa. Todo está explicado en [Privacidad](PRIVACIDAD.md).

## ¿Qué necesitas?

| Tu caso | Ve aquí |
|---|---|
| Quiero probarla ahora | [Ábrela](https://miclase.edumind.es) y crea una clase inventada |
| La quiero como una aplicación más | Dentro de MiClase, [Instalar](https://miclase.edumind.es/instalar). Luego funciona sin conexión |
| Quiero tenerla en mi ordenador, sin depender de esta web | [Descárgala](https://github.com/edumind-es/edumind-miclase/releases/latest) |
| Doy clase en Asturias, Ceuta, Extremadura, Galicia, La Rioja, Madrid, Melilla, Murcia o Navarra | Hay currículo de Primaria y de ESO |
| Doy clase en Aragón, Canarias, Cantabria, Castilla y León o Comunitat Valenciana | Hay currículo de Primaria |
| Doy clase en Castilla-La Mancha o Illes Balears | Hay currículo de ESO |
| Mi comunidad o mi área no están | Puedes añadir el área a mano. Si quieres ayudar a completarlo, [escríbeme](mailto:contacto@edumind.es) |
| Algo falla o no se entiende | [Cuéntalo aquí](https://github.com/edumind-es/edumind-miclase/issues), sin datos de alumnado |

## ¿Puedo usarla en mi clase?

Sí. Es gratis y no tienes que pedir permiso. Úsala con tu alumnado y compártela con tu claustro y con quien quieras.

**¿Puedo adaptarla?** También. Si publicas tu versión, mantén la misma licencia libre y cita el original.

**¿Y el logo de EDUmind?** Déjalo tal cual. Puedes usar la app y compartirla gratis con su nombre y su logo, sin pedir permiso ni deber nada. Si la modificas y publicas tu versión, ponle [otro nombre y otro logo](TRADEMARKS.md), para que se sepa que es tuya. Si quieres vender algo con la marca EDUmind, escríbeme antes.

MiClase es un proyecto personal, no un producto oficial de ninguna administración.

El plano de clase es [AulaMap](https://aulamap.github.io), de Juan José de Haro. Los medios grupos adaptan el generador de David Cordones. Las dos partes mantienen su licencia AGPL v3: [créditos completos](NOTICE).

**EDUmind® · Luis Vilela Acuña**

<sub>Software libre: AGPL-3.0 o posterior, o EUPL-1.2, [a tu elección](LICENSE). EDUmind® es marca registrada; puedes compartir gratis la app original con su nombre y su logo.</sub>

<details>
<summary><b>Para quien programa</b></summary>

### La idea

La programación manda. Cada unidad decide con qué instrumento se evalúa cada criterio LOMLOE, y el calificador obedece. Un criterio sin instrumento sale rayado y explica cómo arreglarlo, en vez de dejar poner una nota a ciegas.

### Arquitectura

React, Vite y TypeScript, con todos los datos de aula en IndexedDB (Dexie). **No hay backend**: un servidor web cualquiera reparte los ficheros de la app, con el currículo dentro, y la app no le envía nada. La sincronización es entre aparatos (WebRTC, fichero o carpeta), con AES-256-GCM.

```
frontend/      React + Vite + TS. El cuaderno entero vive aquí
  src/db/      localDb.ts · queries.ts · calculo.ts · sync.ts
  ios/ android/  Proyectos nativos (Capacitor)
curriculum/    Currículo LOMLOE por comunidad
pruebas/       Pruebas de unidad y de interfaz (Playwright)
scripts/       Currículo, iconos, versión y descarga
```

### Arrancar en local

Requiere Node 22.

```bash
git clone https://github.com/edumind-es/edumind-miclase.git
cd edumind-miclase

npm install
(cd frontend && npm install)

./start-dev.sh      # la app en http://localhost:5173
```

No hay base de datos que preparar ni cuenta que configurar.

### Pruebas

```bash
npx playwright install chromium   # solo la primera vez
npm test                          # tanda completa
npm run test:rapido               # sin las de interfaz
```

### Documentos

| Documento | Para qué |
|---|---|
| [PRIVACIDAD.md](PRIVACIDAD.md) | Qué datos se tratan y dónde viven. También para responsables de protección de datos |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Cómo colaborar, también sin programar: currículo de otras comunidades, pruebas en el aula y traducciones |
| [CHANGELOG.md](CHANGELOG.md) | Qué cambia en cada versión |
| [ROADMAP.md](ROADMAP.md) | Qué está hecho y qué viene |
| [DESPLIEGUE.md](DESPLIEGUE.md) | Instalación en un servidor y compilación para iOS y Android |
| [SECURITY.md](SECURITY.md) | Cómo avisar de un fallo de seguridad |
| [CLAUDE.md](CLAUDE.md) | Contexto técnico e invariantes |

</details>
