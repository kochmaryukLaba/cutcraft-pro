import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { LanguageCode, PackingSummary } from '../types';
import { t } from '../utils/i18n';
import { formatDimPair, UnitSystem } from '../utils/units';

interface UnplacedAlertProps {
  packing: PackingSummary;
  lang: LanguageCode;
  unit: UnitSystem;
  /** Пояснить, что материал этих деталей не вошёл в цену. */
  showPriceNote?: boolean;
}

export const UnplacedAlert: React.FC<UnplacedAlertProps> = ({ packing, lang, unit, showPriceNote = false }) => {
  if (packing.totalUnplaced === 0) return null;
  return (
    <div className="alert-banner no-print" role="alert" style={{ alignItems: 'flex-start' }}>
      <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
      <div>
        <div>
          {t(lang, 'unplacedTitle')}: {packing.totalUnplaced} {t(lang, 'parts')}
        </div>
        {showPriceNote && <div style={{ fontWeight: 500, marginTop: 2 }}>{t(lang, 'unplacedPriceNote')}</div>}
        <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontWeight: 500 }}>
          {packing.unplaced.map(({ part, reason }) => (
            <li key={part.id}>
              {part.name} · {formatDimPair(part.width, part.height, unit, lang)} × {part.qty} —{' '}
              {t(lang, reason === 'oversize' ? 'unplacedOversize' : 'unplacedNoMaterial')}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
