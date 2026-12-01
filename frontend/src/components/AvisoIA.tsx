/**
 * Avisos comunes de los bloques de IA (rúbricas, exámenes y planificación).
 *
 * Lo que se escribe en el contexto viaja en el prompt: a la IA local no sale
 * del equipo, pero «Copiar prompt» lo lleva a una IA externa. Por eso el
 * aviso va pegado al campo, no en una ayuda aparte (AI Act, art. 4, y la
 * regla de que a la IA nunca van datos del alumnado).
 */
export function AvisoContextoIA() {
  return (
    <div data-aviso-contexto-ia
      style={{ marginTop: 4, fontSize: 11, color: 'var(--aviso-tinta)' }}>
      🔒 No escribas nombres ni datos del alumnado: este texto va en el prompt,
      y si lo copias a una IA externa sale de este equipo.
    </div>
  )
}

/**
 * Lo que la IA local NO puede hacer, dicho junto a su botón. El modelo del
 * navegador (Phi-3.5-mini) lee 4096 tokens y escribe 1200 (`useLocalAI`):
 * Luis pegó un examen con su planilla, la respuesta salía cortada y no había
 * nada que explicara por qué. La línea final cambia con lo que se pide.
 */
export function AvisoLimitesIALocal({ que }: { que: 'rúbrica' | 'examen' | 'planilla' | 'planificación' }) {
  const consejo = que === 'planilla'
    ? 'Una planilla de más de cuatro o cinco preguntas sale cortada: pega el examen por partes o usa «Copiar prompt» con una IA externa.'
    : que === 'examen'
      ? 'Un test de más de diez o doce preguntas sale cortado: pide menos cada vez o usa «Copiar prompt» con una IA externa.'
      : que === 'rúbrica'
        ? 'Una rúbrica con muchos indicadores sale cortada: pide menos o usa «Copiar prompt» con una IA externa.'
        : 'Por eso genera un solo día; para la semana entera, usa «Copiar prompt» con una IA externa.'
  return (
    <div data-aviso-limites-ia-local
      style={{ padding: '8px 12px', background: 'var(--aviso-fondo)', border: '1px solid var(--aviso-borde)', fontSize: 12, color: 'var(--aviso-tinta)' }}>
      ⚠️ <strong>La IA local es pequeña.</strong> Lee unas tres páginas contando las instrucciones y
      escribe poco más de una; tarda entre uno y tres minutos y se equivoca más que una IA externa. {consejo}
    </div>
  )
}

/**
 * Lo que genera la IA es un borrador. La marca `generada_ia` se guarda y se
 * exporta (AI Act, art. 50.2); aquí se dice a la vista mientras se edita.
 */
export function AvisoBorradorIA({ que }: { que: 'rúbrica' | 'examen' | 'planificación' }) {
  return (
    <div data-borrador-ia
      style={{ padding: '8px 12px', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, fontSize: 12, color: '#5b21b6' }}>
      🤖 <strong>Borrador generado con IA.</strong> Revisa {que === 'rúbrica' ? 'la rúbrica' : que === 'examen' ? 'el examen' : 'la planificación'} antes
      de usarlo: la IA puede equivocarse. Quedará marcado como generado con IA, también al exportarlo.
    </div>
  )
}
