import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AMOUNT_UNITS } from './_constants';
import { formatAxisTick, formatMetric, scaleForAxis } from './_utils';

describe('AcquiringDeviceTransaction formatMetric & scaleForAxis', () => {
  it('scales transaction counts across Min / Mln / Mlrd with 2 decimals', () => {
    const raw = 519_439_785;
    assert.equal(
      formatMetric(raw, 'count', 'Min'),
      (raw / 1_000).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
    assert.equal(
      formatMetric(raw, 'count', 'Mln'),
      (raw / 1_000_000).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
    assert.equal(
      formatMetric(raw, 'count', 'Mlrd'),
      (raw / 1_000_000_000).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
  });

  it('handles 0, -0, null, undefined, NaN, Infinity, negative, and tiny values safely', () => {
    assert.equal(formatMetric(0, 'count', 'Mln'), '0');
    assert.equal(formatMetric(-0, 'count', 'Min'), '0');
    assert.equal(formatMetric(null, 'count', 'Mln'), '0');
    assert.equal(formatMetric(undefined, 'count', 'Mlrd'), '0');
    assert.equal(formatMetric(Number.NaN, 'count', 'Min'), '0');
    assert.equal(formatMetric(Number.POSITIVE_INFINITY, 'count', 'Mln'), '0');

    const neg = -123_456;
    assert.equal(
      formatMetric(neg, 'count', 'Min'),
      (neg / 1_000).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );

    // Tiny non-zero value in Mlrd displays 2 decimals instead of collapsing to "0"
    assert.equal(
      formatMetric(100, 'count', 'Mlrd'),
      (100 / 1_000_000_000).toLocaleString('az-AZ', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  });

  it('keeps turnover and average formatting unchanged', () => {
    assert.equal(
      formatMetric(12_345_678, 'turnover', 'Mln'),
      (12_345_678 / 1_000_000).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
    assert.equal(
      formatMetric(12_345_678, 'turnover', 'Min'),
      (12_345_678).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
    assert.equal(
      formatMetric(45.678, 'average', 'Mlrd'),
      (45.678).toLocaleString('az-AZ', { maximumFractionDigits: 2 })
    );
  });

  it('provides count labels without ₼ and currency labels with ₼', () => {
    assert.deepEqual(
      AMOUNT_UNITS.map((u) => u.countLabel),
      ['Min', 'Mln', 'Mlrd']
    );
    assert.deepEqual(
      AMOUNT_UNITS.map((u) => u.label),
      ['Min (₼)', 'Mln (₼)', 'Mlrd (₼)']
    );
  });

  it('scales count values for chart axes while leaving average unscaled', () => {
    assert.equal(scaleForAxis(519_439_785, 'count', 'Mln'), 519.439785);
    assert.equal(scaleForAxis(519_439_785, 'count', 'Min'), 519_439.785);
    assert.equal(scaleForAxis(45.5, 'average', 'Mln'), 45.5);
    assert.equal(
      formatAxisTick(519_439_785, 'count', 'Mln'),
      (519.439785).toLocaleString('az-AZ', { maximumFractionDigits: 1 })
    );
  });
});
