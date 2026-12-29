# Despliegue y actualización — EDUmind MiClase

## Sin backend (desde la 3.0.0, 12/12/2026)

MiClase ya no tiene programa en el servidor. Lo que sigue en este documento
sobre el servicio, la base de datos, el buzón, la cuenta o el login de la app
nativa es historia de las versiones anteriores.

Lo que necesita el servidor web (nginx o cualquier otro):

1. **Servir la app**: la carpeta publicada (`frontend/dist`), con `index.html`
   como respuesta de las rutas de la SPA, `sw.js` sin caché y `/assets/`
   inmutable. Con las cabeceras de seguridad (CSP) en cada `location`.
2. **Servir el modelo del traductor**, si se quiere ofrecer: la carpeta
   `traductor/` (la deja `scripts/preparar_traductor.mjs`) bajo `/traductor/`,
   como ficheros fijos y con **404 si el fichero no existe** (no la respuesta
   de la SPA). `manifiesto.json` sin caché; el resto, inmutable (la versión va
   en la dirección).
3. **Contestar `{"abierto":false}` en `/api/sync/disponible`** con un fichero
   fijo, mientras queden aparatos con una versión anterior a la 3.0.0: esas
   versiones toman un 404 por «hay buzón» y ofrecerían una cuenta que ya no
   existe. Todo lo demás bajo `/api/` debe dar 404.

Lo que sobra y hay que retirar al desplegar la 3.0.0 **después** de publicar
la app: el servicio `edumind-miclase-api` (parar y deshabilitar), el proxy de
`/api/` y sus zonas de límite de peticiones, el fichero de secretos del
servicio, `backend/.env` y la base `backend/data/miclase.db` (con copia antes).
La CSP puede quedarse en `connect-src 'self'` más los orígenes de la IA
opcional.

`desplegar.sh` ya no reinicia ningún servicio.

## Secuencia de actualización y despliegue

```bash
cd /var/www/edumind_miclase

# 1. Traer los cambios a main (ejemplo: rama de trabajo de Claude)
git merge claude/fervent-lederberg-85adfe

# 2. Dependencias — solo si cambió algún package-lock.json
#    `npm ci`, no `npm install`: instala exactamente lo que probó el CI.
npm ci
(cd backend && npm ci)
(cd frontend && npm ci)

# 3. Currículo — solo si cambiaron los JSON de curriculum/ o el schema
npm run seed

# 4. Build del frontend (es lo que sirve nginx desde frontend/dist)
npm run build

# 5. Reiniciar el backend
sudo systemctl restart edumind-miclase-api

# 6. Verificar
curl -s https://miclase.edumind.es/api/health        # → {"status":"ok",...}
curl -s https://miclase.edumind.es/healthz            # → miclase ok
systemctl status edumind-miclase-api --no-pager | head -5
```

Notas:
- La PWA usa `registerType: autoUpdate`: los navegadores de los usuarios se
  actualizan solos al recargar tras el despliegue de un build nuevo.
- No hay remoto git: el "deploy" es merge local + build + restart.
- El backend valida al arrancar que `JWT_SECRET` exista y tenga ≥32 caracteres
  cuando `NODE_ENV=production`; si el servicio no arranca tras actualizar,
  revisar `journalctl -u edumind-miclase-api -n 20`.

## Novedades de la versión RTM (agosto 2026) — leer antes de desplegar

1. **El esquema SQLite cambia**: `schema.sql` añade `sync_registros` y
   `sync_estado` para el buzón de sincronización cifrada. Se crean solas al
   reiniciar el backend (`CREATE TABLE IF NOT EXISTS`), pero **el reinicio del
   paso 5 es obligatorio**, no opcional. Ninguna tabla existente se toca.
2. **La base del navegador migra de la v3 a la v5** en cuanto cada docente
   abra la app: añade `criterio_instrumentos`, `meta`, `sync_base` (la base de
   la fusión a tres bandas) y sella `updated_at`/`deleted_at` en todo lo que ya
   había. Migración probada sin pérdida de datos (clases, alumnado, notas,
   observaciones, programación, evidencias con foto, asistencia y rúbricas).
   Aun así, conviene avisar de que descarguen una copia de seguridad antes de
   actualizar.
3. **La sincronización exige sesión EDUmind.** En modo local (docente_id = 1)
   los endpoints `/api/sync/*` responden 403 con código `SIN_SSO`, para que
   todas las instalaciones locales no compartan el mismo buzón.
4. **Tamaño de los envíos de sincronización**: las evidencias fotográficas
   viajan cifradas en base64. Fastify acepta hasta 64 MB, pero el límite real
   lo pone nginx: `client_max_body_size 20m` en
   `/etc/nginx/sites-enabled/miclase.edumind.es.conf` (línea 25). El cliente
   cierra cada lote a los **12 MB** para quedar holgadamente por debajo, así
   que no hay que tocar nginx. Si algún día se sube ese margen en
   `frontend/src/db/sync.ts` (`LIMITE_ENVIO`), hay que subir nginx también.
5. **Tipografías nuevas** en `frontend/public/fonts/` (Outfit e IBM Plex Mono,
   OFL-1.1) para los informes en Sistema Lámina. Van al build automáticamente.
6. `jspdf` y `html2canvas` **retirados** del proyecto: los informes se componen
   en HTML y los imprime el navegador.
7. **El service worker cambia de política**: deja de cachear `/api/auth/` y
   `/api/sync` (una respuesta de sesión guardada daba sesiones fantasma) y
   cachea el currículo 120 días. Los navegadores se actualizan solos al
   recargar, pero si alguien ve comportamientos raros de sesión el primer día,
   basta con recargar dos veces.

## Pruebas

Un solo comando. Monta el backend y el servidor de desarrollo en puertos
libres, corre las doce suites y lo apaga todo al terminar. La base de datos se
copia a un temporal: **el orquestador se niega a arrancar contra la de
producción**.

```bash
cd /var/www/edumind_miclase
npm test              # todo, unos 3 minutos
npm run test:rapido   # tipos, cálculo, fusión y lector de QR: 4 segundos
npm run test:prod     # contra https://miclase.edumind.es, ya desplegado
```

Si algo falla, el resumen dice qué suite y deja las capturas de pantalla en el
directorio temporal, que en ese caso no se borra.

Las pruebas se lanzan solas en dos momentos (`.githooks/`, activados con
`git config core.hooksPath .githooks`):

| Momento | Qué corre | Cuánto tarda |
|---|---|---|
| `git commit` | `npm run test:rapido` | ~4 s |
| `git push` | `npm run test:rapido` (nada si solo sube una etiqueta) | ~4 s |
| PR en GitHub | `npm test`, obligatorio para fusionar en `main` | ~18 min |
| `./desplegar.sh` | `npm run test:rapido` si GitHub ya pasó la tanda sobre ese mismo código; si no, `npm test` | ~4 s o ~15 min |

La tanda completa se pasa **una vez**, en GitHub. Hasta dic 2026 se pasaba
cuatro (al subir la rama, en el CI, al desplegar y al subir la etiqueta): más
de una hora por despliegue. `desplegar.sh` da el código por probado solo si el
árbol de trabajo está limpio y un commit con el mismo árbol de ficheros —el
propio, o la punta de la rama que se acaba de fusionar— tiene el check
«pruebas» en verde; con cualquier duda pasa la tanda entera.

Para pasarla en el servidor de todos modos: `COMPLETA=1 git push` y
`./desplegar.sh --completas`. Para saltárselo puntualmente: `--no-verify` en
git, `--sin-pruebas` al desplegar.

`.github/workflows/ci.yml` corre exactamente lo mismo, y está listo para
cuando el repositorio suba a GitHub. **No despliega**: el despliegue es
siempre una decisión manual.

## Dependencias

Política (noviembre 2026; configuración en `.github/dependabot.yml`):

- **Menores y parches**: Dependabot abre un PR al mes con todas las de los
  tres `package.json` (raíz, frontend y backend), una semana después de cada
  publicación. Si `pruebas` pasa en el CI, se fusiona solo
  (`dependabot-automerge.yml`). Nadie tiene que revisarlo. Por eso la
  protección de main exige el check `pruebas` pero **no** «rama al día con
  main» (quitado el 8/11/2026): con esa casilla el PR se quedaba esperando
  (`BEHIND`) en cuanto main avanzaba y nunca llegaba a fusionarse. No la
  vuelvas a marcar sin cambiar esto.
- **Mayores**: un PR por paquete (Capacitor y React van en bloque), dos
  semanas después de publicarse. Lo revisa una persona: leer los cambios
  incompatibles, `npm test` en verde y, si toca Capacitor, compilar en el
  Mac. La que no se pueda adoptar se aparca con un `ignore` en
  `dependabot.yml` **con el motivo y la fecha**, y se cierra el PR.
- **Seguridad**: los avisos de GitHub llegan al momento, sin esperar al mes.
  El trabajo `auditoria` del CI pasa `npm audit` sobre lo que llega a
  producción (avisos altos y críticos); no bloquea, pero se ve en rojo.
- **Llegar a producción**: fusionar no despliega. Tras fusionar, en el
  servidor: `npm ci` en raíz, `frontend/` y `backend/` (paso 2 de arriba) y
  `./desplegar.sh`, que reinicia el backend con `sudo` si cambió `backend/`.
  Si subió `playwright`, antes `npx playwright install chromium`: cada
  versión trae su Chromium y sin él `npm test` (y por tanto el despliegue)
  falla en todas las suites de interfaz.
- Node: el servidor y el CI usan Node 22. Si una dependencia exigiera otra
  versión mayor, se decide aparte: no se sube Node del sistema de paso.

## Versiones

La app tiene **un número de versión** (mayor.menor.parche) y vive en el
`package.json` de la raíz. De ahí lo copian los otros dos `package.json`, sus
`package-lock.json` y el `versionName` de Android; Vite lo mete en la app al
compilar (pie del menú) y en el HTML (`<meta name="miclase-version">`).

- **En cada PR**: anotar el cambio en «Sin publicar» de `CHANGELOG.md`. El
  número no se toca en el PR: así dos PR a la vez no chocan por él.
- **Antes de desplegar algo nuevo**: `npm run version:subir -- parche` (o
  `menor`, o `mayor`), revisar el `CHANGELOG.md` y guardar con un commit. El
  guion se niega si «Sin publicar» está vacío.
- **Al desplegar**: `desplegar.sh` comprueba que la web servida dice ese
  número y pone la etiqueta `vX.Y.Z`. Si la etiqueta ya existe en otro commit,
  no publica: hay que subir la versión. Volver a desplegar el mismo commit sí
  se puede. La etiqueta se sube a GitHub a mano: `git push origin vX.Y.Z`, y
  después se publica la versión descargable (ver «Después de desplegar»).
- **Regla**: mayor = cambia cómo se usa la app o exige actualizar todos los
  aparatos; menor = función nueva; parche = arreglo.
- **iOS**: «Version» y «Build» se suben en Xcode (el `project.pbxproj` no se
  edita a mano); `pruebas/version.test.mjs` avisa si no coincide. En Android,
  `versionCode` se sube a mano cuando se publique en la tienda.

`pruebas/version.test.mjs` corre en cada commit y en cada despliegue, y falla
si el número no coincide en todos sus sitios, si no es la primera entrada del
`CHANGELOG.md` o si alguien lo vuelve a escribir a mano en una pantalla.

## Desplegar

```bash
./desplegar.sh              # pruebas, compilar y publicar
./desplegar.sh --volver     # deshacer: versión anterior, al instante
./desplegar.sh --completas  # la tanda completa aquí, aunque GitHub ya la pasara
./desplegar.sh --sin-pruebas
```

Qué hace, y por qué así:

1. **Se planta si hay cambios sin guardar en git.** Producción tiene que salir
   de un commit identificable.
2. **Pasa las pruebas.**
3. **Compila en `frontend/releases/<fecha>-<commit>`**, nunca encima de lo que
   se está sirviendo. Antes, `npm run build` vaciaba `frontend/dist` —que es
   literalmente la raíz de nginx—, así que durante la compilación la app estaba
   a medias y una compilación fallida la dejaba rota.
4. **Reinicia el backend solo si `backend/` ha cambiado**, según git.
5. **Cambia la versión viva de golpe**, moviendo un enlace simbólico. No hay
   ningún instante en que nginx vea un directorio incompleto.
6. **Comprueba que la web sirve el paquete nuevo** y, si no, **vuelve atrás
   sola**.
7. Conserva las cinco últimas versiones.

`frontend/dist` es un enlace simbólico a la versión publicada. nginx lo
resuelve en cada petición, así que el cambio no necesita recargar nginx.

### Después de desplegar: la versión descargable

La página «Instalar MiClase» ofrece un .zip con la app y sus lanzadores. Ese
fichero **no lo sirve este servidor**: vive en GitHub
(`releases/latest/download/miclase.zip`), para que la descarga siga viva
aunque EDUmind cierre. Se publica aparte, con la versión ya desplegada:

```bash
git push origin vX.Y.Z                            # la etiqueta que puso desplegar.sh
./scripts/empaquetar_descargable.sh --publicar    # compila, prueba el .zip y lo sube
./scripts/empaquetar_descargable.sh --comprobar   # ¿responde la descarga y es esta versión?
```

- Lleva **el mismo número que la app** y se publica sobre su etiqueta
  `vX.Y.Z`; el guion no crea etiquetas. Se niega si la etiqueta no está en
  GitHub o si lo que hay en la carpeta no es esa versión.
- Antes de subir **prueba el paquete con su propio lanzador** (portada, una
  ruta, manifiesto, service worker, currículo y buzón cerrado).
- Volver a lanzarlo con la misma versión sustituye el .zip, no duplica nada.
- `desplegar.sh` avisa al terminar si la descargable publicada no es la que
  acaba de desplegar, y `npm run test:prod` falla por lo mismo.

Hasta noviembre de 2026 no se había publicado ninguna: el botón de la página
daba «no encontrado» en GitHub y nada lo vigilaba.

## El traductor a galego: colocar el modelo

La app traduce las tutorías a galego en el aparato con el modelo del Proxecto
Nós (MIT). El modelo pesa 143 MB y **no está en el repositorio**: el backend
lo reparte desde una carpeta aparte. Sin esa carpeta todo funciona igual y
la app, simplemente, no ofrece traducir.

1. Tener la carpeta del modelo ya convertido: `codificador.onnx`,
   `decodificador.onnx`, `source_vocabulary.json`, `target_vocabulary.json`,
   `es.code` y `LICENCIA_NOS-MT.txt`. Se genera en un proyecto aparte, a
   partir de los pesos publicados (`proxectonos/Nos_MT-OpenNMT-es-gl`),
   exportándolos a ONNX y reduciéndolos a int8 con `reduce_range`.
2. Colocarla:

   ```bash
   node scripts/preparar_traductor.mjs <carpeta-del-modelo>
   ```

   Copia los ficheros a `backend/data/traductor` (o a la carpeta que se le
   dé como segundo argumento) y escribe `manifiesto.json` con el tamaño y la
   huella de cada uno. No pisa un traductor que ya esté sin `--sustituir`.
3. Si la carpeta no es la de por defecto, decírselo al backend con
   `MICLASE_TRADUCTOR_DIR` en su entorno.
4. Reiniciar el backend la primera vez (la ruta `/api/traductor` es nueva).
   Después no hace falta: el manifiesto se relee solo cuando cambia.
5. Comprobar: `/api/traductor/disponible` debe decir `"disponible": true`.

Un modelo distinto lleva otro número de versión en el guion (`VERSION`): la
versión va en la dirección de cada fichero y en el nombre de la caché del
aparato, así que la app descarga el nuevo y borra el anterior.

El WebAssembly que ejecuta el modelo (onnxruntime-web, unos 15 MB) sí viaja
con la app. No se precachea: se descarga con el modelo, la primera vez. La
política de seguridad ya permitía WebAssembly y workers: **no hay que tocar
nginx**. La traducción usa un solo hilo; varios exigirían cabeceras de
aislamiento (COOP/COEP) en toda la app, y no se han puesto.

## Cerrar el buzón de sincronización

El buzón es opcional y está **abierto por defecto**. Para cerrarlo en una
instalación, sin borrar nada:

1. Comprobar antes que los aparatos que lo usaban tienen otro camino
   funcionando: copia automática en carpeta y enlace directo o fichero. El
   buzón puede estar haciendo de copia de seguridad sin que nadie lo sepa (la
   sincronización automática sube cada cinco minutos).
2. Si se quiere borrar lo guardado, vaciarlo **antes**. La app no tiene un
   botón de «solo vaciar» («Cambiar y borrar buzón» cambia además la
   contraseña), así que se hace en el servidor sobre una copia de seguridad:
   `sqlite3 backend/data/miclase.db ".backup backend/data/miclase.db.antes-cerrar-buzon"`
   y después, en una transacción, `DELETE FROM sync_registros` y
   `UPDATE sync_estado SET seq=0, salt=NULL, verificador=NULL` (lo mismo que
   hace `DELETE /api/sync/`, que el buzón cerrado sigue admitiendo con
   sesión). La copia guarda los sobres cifrados: se borra cuando ya no haga
   falta. Así se cerró el de producción el 1/11/2026; esa copia, las demás
   copias antiguas de la base y las cuentas de docente que quedaban se
   borraron el 10/12/2026 (después, `PRAGMA wal_checkpoint(TRUNCATE)` y
   `VACUUM`, para que lo borrado no quede en las páginas del fichero).
3. Añadir `MICLASE_BUZON=cerrado` a `RUTA_SECRETOS/miclase-api.env` y reiniciar:
   `sudo systemctl restart edumind-miclase-api`.
4. Comprobar: `curl https://miclase.edumind.es/api/sync/disponible` →
   `{"abierto":false}`.

Con el buzón cerrado la app no ofrece la cuenta EDUmind (solo servía para el
buzón), no restaura sesiones y Sincronizar dice que el servidor no tiene buzón.
Reabrirlo es quitar la línea y reiniciar.

## Empaquetado nativo (iPad y Android)

La app web sigue siendo el producto principal. El contenedor nativo existe por
una razón concreta: **Safari purga IndexedDB tras unos días sin visitar el
sitio**, y ahí se va el trimestre. Dentro de la app instalada el almacenamiento
pertenece a la aplicación y el sistema no lo limpia por inactividad.

Los proyectos ya están generados y versionados, con los permisos declarados:

- `frontend/ios/App/App/Info.plist` — cámara, micrófono y fototeca, con los
  textos que lee el docente en el diálogo de iOS. **Sin estas claves iOS cierra
  la app** en cuanto se pide la cámara.
- `frontend/android/app/src/main/AndroidManifest.xml` — `CAMERA` y
  `RECORD_AUDIO`, declarados como características opcionales para no excluir
  dispositivos sin cámara en la tienda.

Los iconos y la pantalla de arranque se generan desde una sola definición:

```bash
python3 scripts/generar_iconos.py   # web, iOS y Android de una vez
npm run nativo:sync                 # build + copia a los proyectos nativos
```

Ojo con la versión de Node: **Capacitor 8 exige Node ≥ 22**. En este servidor
hay Node 20, así que el empaquetado nativo se hace en el Mac, no aquí; el
`npm run build` de la web sigue funcionando con Node 20.

### Qué hace distinto la app nativa (y por qué)

Dentro de WKWebView hay tres cosas de la web que **no existen** y que fallaban
en silencio: la descarga de ficheros (`<a download>`), `window.print()` y el
login por redirección. La app las resuelve así:

- **Ficheros** (copias de seguridad, CSV, informes HTML, rúbricas, QR,
  evidencias): todos salen por `descargarFichero` de `utils/compartir.ts`, que
  en nativo escribe en la caché de la app y abre la **hoja de compartir del
  sistema** (Guardar en Archivos, AirDrop, Mail…). Cualquier `a.download`
  nuevo vuelve a no hacer nada en el iPad: no los uses.
- **Imprimir / PDF** (informes y hoja de QR de mesa): el plugin propio
  `Impresora` (`src/nativo/impresora.ts` ↔
  `ios/App/CapApp-SPM/Sources/CapApp-SPM/ImpresoraPlugin.swift`) compone el
  HTML en A4, genera el PDF y abre la hoja del sistema, donde está AirPrint.
- **Login con EDUmind**: ver «Login desde la app nativa», más abajo. Hasta que
  el servidor lo admita, la app no enseña el botón y lo explica; todo lo demás
  —modo local, enlace directo por QR, paquete por AirDrop— funciona igual.
- **Origen**: la app se sirve desde `capacitor://localhost` (iOS no admite
  fijar `https` como esquema propio; el CORS del backend ya lo lista). No
  cambiarlo una vez publicada: cambiaría el origen de IndexedDB y el docente
  vería su cuaderno vacío.

### Compilar en el Mac, paso a paso

El proyecto iOS usa **Swift Package Manager**, no CocoaPods: no hace falta Ruby,
Homebrew ni `pod install`. Xcode resuelve Capacitor y los plugins solo al abrir
el proyecto, a partir de `ios/App/CapApp-SPM/Package.swift` (lo escribe
`cap sync`; no se edita a mano).

**1. Llevarse el código.** Se clona desde el remoto de GitHub, que conserva el
historial completo:

```bash
# En el Mac
git clone https://github.com/edumind-es/edumind-miclase.git
cd edumind-miclase
```

**2. Preparar.** Hace falta Xcode y Node 22 o superior. Si el Mac no tiene
Node, vale una copia local sin permisos de administrador: descomprime el
tarball oficial (`node-v22.x-darwin-arm64.tar.gz`) en `~/.local/node` y añade
`export PATH="$HOME/.local/node/bin:$PATH"` a la sesión.

```bash
cd frontend && npm install && cd ..
npm run nativo:sync          # compila la web y la mete en el proyecto iOS
cd frontend && npx cap open ios
```

**3. En Xcode, dos cosas y solo dos:**

1. Selecciona el target **App** → pestaña **Signing & Capabilities** →
   en **Team** elige tu equipo de desarrollador. Con la firma automática, Xcode
   registra el identificador `es.edumind.miclase` por ti.
2. Arrastra `App/PrivacyInfo.xcprivacy` al target **App** en el navegador de
   proyecto (desmarca *Copy items if needed*: el fichero ya está en su sitio).
   Comprueba que aparece en **Build Phases → Copy Bundle Resources**. Es el
   único fichero que no está ya en el target: `project.pbxproj` no se edita
   fuera de Xcode (editarlo con Xcode abierto lo corrompe), y añadirlo es
   justo lo que hace Xcode al soltarlo.

No hay que añadir ficheros Swift al target. Los plugins propios
(`ImpresoraPlugin`, `MiClaseViewController`) viven en
`ios/App/CapApp-SPM/Sources/CapApp-SPM/`, que se compila entero sin tocar el
proyecto; `SceneDelegate.swift` los importa con `import CapApp_SPM`.

**4. Probar.** Elige un iPad conectado o un simulador, pulsa **Run** y repasa
la tabla de abajo. Desde la terminal, sin abrir Xcode:

```bash
cd frontend/ios/App
xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

**5. Publicar.** `Product → Archive` → *Distribute App* → *App Store Connect*.
Para TestFlight basta con eso. Para la App Store, en App Store Connect:

- **Privacidad de la app**: «No se recogen datos». No hay rastreo ni
  identificadores; la sincronización opcional sube sobres cifrados que el
  servidor no puede leer, y en esta versión la app nativa ni siquiera ofrece
  la cuenta de EDUmind hasta que el servidor admita el login nativo.
- **Cifrado de exportación**: ya contestado en `Info.plist`
  (`ITSAppUsesNonExemptEncryption = false`): la app solo usa el cifrado del
  sistema (HTTPS y Web Crypto de WebKit), que está exento.
- **Notas para la revisión**: la app funciona completa sin cuenta (modo
  local), así que no hace falta credencial de prueba. Conviene sugerir el
  recorrido: crear una clase, añadir alumnado, calificar en el Calificador,
  y en Informes pulsar «Imprimir / PDF».
- **Capturas**: iPad de 13" e iPhone de 6,9" como mínimo; se hacen desde el
  simulador (⌘S).
- Si el validador señala un «required reason API», el que corresponde es
  `NSPrivacyAccessedAPICategoryUserDefaults` con motivo `CA92.1`, que ya está
  declarado en el manifiesto.
- Cada subida nueva necesita subir `CURRENT_PROJECT_VERSION` (el *Build*) en
  el target; `MARKETING_VERSION` (1.0) es la versión que ve el público.

### Login desde la app nativa

**Estado (comprobado 2026-10-13):** `https://miclase.edumind.es/api/auth/config`
ya devuelve `redirect_uri_nativo: "es.edumind.miclase://auth/callback"`, así
que el servidor en producción admite el login desde la app. El código de
`backend/src/routes/auth.js` de este clon todavía no lo incluye: antes de
tocar ese fichero hay que traer los cambios del servidor. Queda por confirmar
que el proveedor OIDC de Authentik tenga esa redirect URI en su lista; si no,
Authentik rechaza el login con «redirect_uri no permitida».

En la web, «Conectar EDUmind» redirige a Authentik y este vuelve a
`https://miclase.edumind.es/auth/callback`. En la app eso no sirve: Capacitor
manda las direcciones externas a Safari, y Authentik volvería a la web, donde
no está el verificador PKCE que generó la app. El camino correcto ya está
implementado en el frontend (`auth/AuthProvider.tsx`): abrir Authentik en el
navegador del sistema y volver por el esquema propio de la app,
`es.edumind.miclase://auth/callback`, declarado en `Info.plist`.

Para que funcione hacen falta dos cambios **fuera del frontend** (el segundo
ya está en el servidor de producción, no en este clon; `auth.js` es fichero
crítico y requiere confirmación expresa):

1. **Authentik**: en el proveedor OIDC de MiClase, añadir
   `es.edumind.miclase://auth/callback` a las *Redirect URIs* permitidas.
2. **Backend** (`backend/src/routes/auth.js`): anunciar el redirect nativo en
   `/config` y aceptar en `/callback` el `redirect_uri` con el que se inició
   el login, limitado a una lista cerrada:

   ```js
   const REDIRECT_URI_NATIVO = process.env.AUTHENTIK_REDIRECT_URI_NATIVO
     || 'es.edumind.miclase://auth/callback'
   const REDIRECTS_PERMITIDOS = new Set([REDIRECT_URI, REDIRECT_URI_NATIVO])

   // en app.get('/config'):
       redirect_uri_nativo: REDIRECT_URI_NATIVO,

   // en app.post('/callback'):
       const { code, code_verifier, nonce, redirect_uri } = req.body || {}
       const redirectUri = redirect_uri || REDIRECT_URI
       if (!REDIRECTS_PERMITIDOS.has(redirectUri)) {
         return reply.status(400).send({ error: 'redirect_uri no admitido' })
       }
       // …y en el POST a /application/o/token/:
           redirect_uri: redirectUri,
   ```

Hasta entonces la app nativa no muestra el botón de conectar y, en
Sincronizar, explica que el servidor aún no admite el login desde la app. En
cuanto `/api/auth/config` devuelva `redirect_uri_nativo`, el botón aparece
solo, sin publicar una versión nueva en la tienda.

### Qué revisar en el iPad antes de dar por buena la compilación

| Comprobación | Por qué importa |
|---|---|
| Escanear un QR de mesa con la cámara | WKWebView no trae `BarcodeDetector`: se usa el decodificador de reserva en JavaScript (`utils/lectorQR.ts`). Si esto falla, la función estrella no existe en iPad. |
| Hacer una foto y grabar un audio como evidencia | Verifica que los permisos del `Info.plist` están y que el texto que sale es el correcto |
| Cerrar la app, esperar y volver a abrirla con las notas puestas | Es la razón de ser del empaquetado: el almacenamiento debe sobrevivir |
| Abrir la app en modo avión | Debe arrancar y dejar calificar sin red |
| Girar el iPad y abrir el teclado en el calificador | Las áreas seguras y `contentInset` del teclado |
| Entrar en Sincronizar | Debe aparecer el campo de servidor, que solo se muestra en la app nativa; y, mientras el servidor no admita el login nativo, el aviso en lugar del botón «Conectar con EDUmind» |
| Informes → «Descargar copia de seguridad» | Debe abrirse la hoja de compartir del sistema (Guardar en Archivos, AirDrop…). Si no pasa nada, `utils/compartir.ts` no está detectando el contenedor nativo |
| Informes → «Imprimir / PDF» y Mis clases → hoja de QR de mesa | Debe salir la hoja del sistema con el PDF ya compuesto. Si no, el plugin `Impresora` no está registrado en `MiClaseViewController` |
| Compartir un paquete por AirDrop y recibirlo en el otro aparato | El fichero debe llegar como `.miclasesync.json` y poder elegirse en «Recibir un paquete» |

### Android

```bash
npm run nativo:android    # abre Android Studio
```

Para Google Play hay que firmar el paquete: *Build → Generate Signed Bundle*.
El icono adaptativo ya está generado (primer plano y color de fondo).

## Configuración de sistema (auditoría 2026-08-24)

Los dos pendientes que había aquí están resueltos. Todos los cambios se
aplicaron con scripts en `RUTA_OPS/` (carpeta privada de administración; `RUTA_OPS` y `RUTA_SECRETOS` son marcadores), que hacen copia con fecha y
revierten solos si `nginx -t` falla:

| Script | Qué hace |
|---|---|
| `fix_miclase_headers_20260824.py` | Cabeceras de seguridad a un `.inc` incluido en **cada** `location`, y `Permissions-Policy` de `camera=()` a `camera=(self)` |
| `fix_miclase_secretos_20260824.py` | Secretos del unit a `RUTA_SECRETOS/miclase-api.env` (600), `JWT_SECRET` rotado, `HOST` eliminada |
| `fix_miclase_api_nostore_20260824.py` | `Cache-Control: no-store` en `/api/` |
| `fix_miclase_ratelimit_20260824.py` | Zonas `limit_req` y `miclase-proxy.inc` |
| `fix_miclase_429_20260824.py` | `limit_req_status 429` |
| `fix_miclase_csp_webllm_20260824.py` | CSP: `'wasm-unsafe-eval'` y los orígenes del modelo de IA local |

Dos cosas que conviene no perder de vista:

1. **Las cabeceras de seguridad se incluyen en cada `location`, no solo en el
   `server`.** nginx descarta *todas* las heredadas en cuanto un bloque hijo
   declara su propio `add_header`. Si añades un `location` nuevo con un
   `add_header`, incluye también `miclase-security-headers.inc` o ese recurso
   se servirá sin CSP.
2. **`AUTHENTIK_CLIENT_SECRET` sigue sin rotar.** Estuvo en un fichero 0644
   legible por cualquier usuario del servidor. Rotarlo exige cambiarlo también
   en Authentik, así que queda pendiente de hacerlo a mano.
