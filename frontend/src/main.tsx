import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import './lamina.css'
import './emoji-lamina.css'

import PuertaMigracion from './components/PuertaMigracion'
import BarreraErrores from './components/BarreraErrores'
import { asegurarContador } from './db/ids'
import { maxIdLocal, anotarNotasDePrueba } from './db/queries'
import { instalarFoco } from './utils/foco'
import { instalarVelo } from './utils/velo'
import { prepararIdioma } from './i18n'
import { prepararAspecto } from './aspecto'
import { prepararNotas } from './notas'

// `<html lang>` con el idioma de este aparato antes de pintar nada
prepararIdioma()
// Y con su aspecto: el de siempre, salvo que este aparato haya encendido Lámina
prepararAspecto()
prepararNotas()

// El foco se queda dentro del diálogo abierto, sea cual sea.
instalarFoco()
// Y no se cierra por un arrastre que empezó dentro de él.
instalarVelo()

// Pedir almacenamiento persistente: evita que el navegador borre IndexedDB
// (datos de aula y evidencias fotográficas) si escasea el espacio
navigator.storage?.persist?.().catch(() => {})

// El contador de ids vive en localStorage, que se puede borrar sin que se
// borre IndexedDB. Si eso pasa, volvería a repartir ids que ya están en uso y
// las claves foráneas se cruzarían. Se recoloca antes de crear nada. Es la
// primera consulta a la base, así que espera a que la puerta de migración
// la deje abrir: abrirla antes dispararía el upgrade sin copia previa.
const recolocarIds = () => { maxIdLocal().then(asegurarContador).catch(() => {}) }

// Las correcciones de examen anteriores a que la casilla guardase la nota de
// su examen la reciben al abrir (`anotarNotasDePrueba`): no toca ninguna nota.
const alAbrirLaBase = () => { recolocarIds(); anotarNotasDePrueba().catch(() => {}) }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BarreraErrores>
      <BrowserRouter>
        <PuertaMigracion alAbrir={alAbrirLaBase}>
          <App />
        </PuertaMigracion>
      </BrowserRouter>
    </BarreraErrores>
  </StrictMode>
)
