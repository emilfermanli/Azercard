import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AZ_I18N } from '@/i18n/az';
import { aggregateCardTrendPoints, buildCardTrendCaption } from './_trend-utils';

describe('Kart aktivliyi trend aggregation and dynamic caption', () => {
  it('aggregates multiple series across all payment systems in chronological order and skips forecasts', () => {
    const result = aggregateCardTrendPoints(
      [
        {
          label: 'Total',
          points: [
            { period: '2026-02-01T00:00:00', count: 1200 },
            { period: '2026-01-01T00:00:00', count: 1000 },
            { period: '2026-04-01T00:00:00', count: 1400, isForecast: true },
          ],
        },
        {
          label: 'Extra',
          points: [
            { period: '2026-02-01T00:00:00', count: 300 },
            { period: '2026-03-01T00:00:00', count: 1600 },
          ],
        },
      ],
      '2026-03-01T00:00:00'
    );

    assert.deepEqual(result, [
      { label: 'Yan 26', total: 1000 },
      { label: 'Fev 26', total: 1500 },
      { label: 'Mar 26', total: 1600 },
    ]);
  });

  it('builds dynamic Azerbaijani captions based on active PaymentSchemes and other filters', () => {
    assert.equal(buildCardTrendCaption({}), AZ_I18N.cardActivity.trendAllPaymentSystems);
    assert.equal(
      buildCardTrendCaption({ BankNames: ['ABB'] }),
      AZ_I18N.cardActivity.trendFilteredAllPaymentSystems
    );
    assert.equal(
      buildCardTrendCaption({ PaymentSchemes: ['Visa International'] }),
      AZ_I18N.cardActivity.trendSinglePaymentSystem('Visa International')
    );
    assert.equal(
      buildCardTrendCaption({
        PaymentSchemes: ['Visa International', 'MasterCard International'],
      }),
      AZ_I18N.cardActivity.trendMultiPaymentSystems([
        'Visa International',
        'MasterCard International',
      ])
    );
  });
});
