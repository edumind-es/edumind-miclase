/**
 * El interruptor del traductor a galego (`traductor/preferencia.ts`): apagado
 * de serie, y dicho como lo que es, una ayuda. Va en «Configuración» y en
 * Tutorías → «Modelos», que existe con los dos aspectos.
 */
import Boton from '@/components/comunes/Boton'
import { useT } from '@/i18n'
import { fijarTraductor, useTraductorEncendido } from '@/traductor/preferencia'

export default function AjusteTraductor() {
  const t = useT()
  const encendido = useTraductorEncendido()
  return (
    <div data-ajuste-traductor data-encendido={encendido ? 'si' : 'no'}>
      <Boton variante={encendido ? 'primario' : 'secundario'} aria-pressed={encendido} data-traductor-interruptor
        onClick={() => fijarTraductor(!encendido)}>
        {t(encendido ? 'ajusteTraductor.encendido' : 'ajusteTraductor.apagado')}
      </Boton>
      <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.45, color: 'var(--gris-600)' }}>{t('ajusteTraductor.ayuda')}</p>
    </div>
  )
}
