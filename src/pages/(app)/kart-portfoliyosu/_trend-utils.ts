import { AZ_I18N } from '@/i18n/az';
import type { CardApiFilters, CardTrendSeries } from '@/types/cards.type';
import type { TrendDatum } from './_types';
import { monthLabel } from './_utils';

export function aggregateCardTrendPoints(
  series: CardTrendSeries[] | undefined,
  maxPeriod?: string
): TrendDatum[] {
  if (!series?.length) return [];

  const maxYm = maxPeriod?.slice(0, 7);
  const totalsByPeriod = new Map<string, number>();
  for (const s of series) {
    for (const point of s.points) {
      if (point.isForecast) continue;
      if (maxYm && point.period.slice(0, 7) > maxYm) continue;
      totalsByPeriod.set(
        point.period,
        (totalsByPeriod.get(point.period) ?? 0) + point.count
      );
    }
  }

  return Array.from(totalsByPeriod.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, total]) => ({
      label: monthLabel(period),
      total,
    }));
}

export function buildCardTrendCaption(apiFilters: CardApiFilters): string {
  const schemes = (apiFilters.PaymentSchemes ?? []).filter(Boolean);
  if (schemes.length === 1) {
    return AZ_I18N.cardActivity.trendSinglePaymentSystem(schemes[0]);
  }
  if (schemes.length > 1) {
    return AZ_I18N.cardActivity.trendMultiPaymentSystems(schemes);
  }

  const hasOtherFilters = Object.entries(apiFilters).some(
    ([key, value]) => key !== 'PaymentSchemes' && Array.isArray(value) && value.length > 0
  );
  if (hasOtherFilters) {
    return AZ_I18N.cardActivity.trendFilteredAllPaymentSystems;
  }

  return AZ_I18N.cardActivity.trendAllPaymentSystems;
}
