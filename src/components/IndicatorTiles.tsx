import { useData } from '../data/store'
import { fmtMonth, fmtNum } from '../lib/format'
import type { Center } from '../lib/types'

/** Les 3 indicateurs du dernier mois disponible pour le centre. */
export function IndicatorTiles({ center, compact = false }: { center: Center | undefined; compact?: boolean }) {
  const { indicatorsFor, latestMonth, settings } = useData()
  const strict = settings.indicator_month_rule === 'strict'
  const lat = indicatorsFor(center)
  if (!center) return null
  if (!lat.month) {
    return <div className="ind-empty">Aucun indicateur trouvé pour le centre {center.code ?? center.name}. Importez le fichier d'indicateurs (Organisation, Import Excel).</div>
  }
  const stale = strict && !!latestMonth && lat.month < latestMonth
  return (
    <div className={`ind ${compact ? 'compact' : ''}`}>
      <div className="ind-head">
        <b>Indicateurs du centre</b>
        {stale && <span className="muted">dernier mois disponible pour ce centre (la base va jusqu'à {fmtMonth(latestMonth)})</span>}
        {!strict && <span className="muted">dernier mois exploitable de chaque indicateur</span>}
      </div>
      <div className="ind-grid">
        {lat.items.map((i) => (
          <div key={i.key} className={`ind-tile ${i.value == null ? 'na' : ''}`}>
            <div className="ind-label">{i.label}{i.month && <span className="ind-month"> · {fmtMonth(i.month)}</span>}</div>
            <div className="ind-value">
              {i.value == null ? <span className="na-text">Non disponible</span> : <>{fmtNum(i.value)}{i.unit && <small> {i.unit}</small>}</>}
            </div>
            <div className="ind-hint">Valeur du fichier d'indicateurs</div>
            {i.fallback && (
              <div className="ind-fallback">
                Dernière valeur connue : <b>{fmtNum(i.fallback.value)}{i.unit && ` ${i.unit}`}</b> ({fmtMonth(i.fallback.month)})
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
