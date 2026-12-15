import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatCountByUnit, type AmountUnit } from '@/utils/amount-unit';
import { formatMapMetricExact, formatMapMetricValue } from '@/utils/map-metric';
import {
  computeWorldmapAverageAmount,
  getVisibleFlowArcs,
  toggleCountrySelection,
} from './_utils';

const ALL_UNITS: AmountUnit[] = ['tam', 'min', 'mln', 'mlrd'];

describe('WorldMap unit formatting for counts, amounts, and average ticket', () => {
  it('scales transaction counts across all 4 units without ₼ symbol', () => {
    const count = 12345678;
    assert.equal(formatMapMetricValue(count, 'count', 'tam'), '12.345.678');
    assert.equal(formatMapMetricValue(count, 'count', 'min'), '12.345,68 min');
    assert.equal(formatMapMetricValue(count, 'count', 'mln'), '12,35 mln');
    assert.equal(formatMapMetricValue(count, 'count', 'mlrd'), '0,01 mlrd');
    assert.equal(formatMapMetricExact(count, 'count'), '12.345.678');

    for (const unit of ALL_UNITS) {
      assert.doesNotMatch(formatMapMetricValue(count, 'count', unit), /₼/);
    }
  });

  it('keeps average ticket in AZN across all 4 units', () => {
    const avg = 89.45;
    for (const unit of ALL_UNITS) {
      assert.equal(formatMapMetricValue(avg, 'average', unit), '89,45 ₼');
    }
    assert.equal(formatMapMetricExact(avg, 'average'), '89,45 ₼');
  });

  it('handles 0, null, tiny, and huge values without false zeros', () => {
    for (const unit of ALL_UNITS) {
      assert.equal(formatCountByUnit(null, unit), '—');
      assert.equal(formatCountByUnit(undefined, unit), '—');
    }
    assert.equal(formatCountByUnit(0, 'mln'), '0 mln');
    assert.equal(formatCountByUnit(42, 'mln'), '< 0,01 mln');
    assert.equal(formatCountByUnit(2543550000, 'mlrd'), '2,54 mlrd');
  });
});

describe('WorldMap flow visibility, country selection, and average amount', () => {
  const sampleFlows = [
    {
      id: 'f1',
      sourceCountry: 'Turkey',
      targetCountry: 'Azerbaijan',
      isDomestic: false,
      sourceCountryCategory: 'Foreign',
    },
    {
      id: 'f2',
      sourceCountry: 'Germany',
      targetCountry: 'Azerbaijan',
      isDomestic: false,
      sourceCountryCategory: 'Foreign',
    },
    {
      id: 'f3',
      sourceCountry: 'Azerbaijan',
      targetCountry: 'Georgia',
      isDomestic: false,
      sourceCountryCategory: 'Domestic',
    },
    {
      id: 'f4',
      sourceCountry: 'Azerbaijan',
      targetCountry: 'Azerbaijan',
      isDomestic: true,
      sourceCountryCategory: 'Domestic',
    },
  ];

  const allLegend = { foreign: true, domestic: true, intraCountry: true };

  it('hides all flow arcs by default when showFlowLines is false and nothing is selected', () => {
    const visible = getVisibleFlowArcs(sampleFlows, false, [], allLegend);
    assert.deepEqual(visible, []);
  });

  it('shows only non-domestic legend-matching arcs when showFlowLines is true', () => {
    const allVisible = getVisibleFlowArcs(sampleFlows, true, [], allLegend);
    assert.deepEqual(
      allVisible.map((f) => f.id),
      ['f1', 'f2', 'f3']
    );

    const onlyDomesticOrigin = getVisibleFlowArcs(sampleFlows, true, [], {
      foreign: false,
      domestic: true,
      intraCountry: true,
    });
    assert.deepEqual(
      onlyDomesticOrigin.map((f) => f.id),
      ['f3']
    );
  });

  it('supports multi-select country marker toggle and filters flow arcs without lines mode', () => {
    let selected = toggleCountrySelection([], 'Turkey');
    assert.deepEqual(selected, ['Turkey']);

    selected = toggleCountrySelection(selected, 'Georgia');
    assert.deepEqual(selected, ['Turkey', 'Georgia']);

    const visible = getVisibleFlowArcs(sampleFlows, false, selected, allLegend);
    assert.deepEqual(
      visible.map((f) => f.id),
      ['f1', 'f3']
    );

    selected = toggleCountrySelection(selected, 'turkey');
    assert.deepEqual(selected, ['Georgia']);
  });

  it('computes WorldMap average amount safely and handles zero division', () => {
    const sample = computeWorldmapAverageAmount(
      undefined,
      70_802_207_595.53,
      899_099_057
    );
    assert.ok(sample != null && Math.abs(sample - 78.74795) < 0.001);
    assert.equal(computeWorldmapAverageAmount(78.74, 70_802_207_595.53, 899_099_057), 78.74);
    assert.equal(computeWorldmapAverageAmount(0, 0, 0), null);
    assert.equal(computeWorldmapAverageAmount(null, 1000, 0), null);
  });
});
