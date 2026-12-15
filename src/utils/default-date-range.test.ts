import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getDatePresetRange, getLastNCompletedMonthsRange } from './default-date-range';

describe('Date range presets and multi-year support', () => {
  it('supports 3m, 6m, 1y, 2y, 3y and all-time presets from latestHint', () => {
    const latest = '2026-03-01T00:00:00';

    assert.deepEqual(getDatePresetRange('3m', latest), {
      dateFrom: '2026-01-01',
      dateTo: '2026-03-31',
    });
    assert.deepEqual(getDatePresetRange('6m', latest), {
      dateFrom: '2025-10-01',
      dateTo: '2026-03-31',
    });
    assert.deepEqual(getDatePresetRange('1y', latest), {
      dateFrom: '2025-04-01',
      dateTo: '2026-03-31',
    });
    assert.deepEqual(getDatePresetRange('2y', latest), {
      dateFrom: '2024-04-01',
      dateTo: '2026-03-31',
    });
    assert.deepEqual(getDatePresetRange('3y', latest), {
      dateFrom: '2023-04-01',
      dateTo: '2026-03-31',
    });
    assert.deepEqual(getDatePresetRange('all', latest), {
      dateFrom: '',
      dateTo: '',
    });
  });

  it('produces valid ISO bounds even without latestHint', () => {
    const ref = new Date(2026, 4, 15); // May 2026 -> latest completed April 2026
    const range = getLastNCompletedMonthsRange(24, null, ref);
    assert.equal(range.dateFrom, '2024-05-01');
    assert.equal(range.dateTo, '2026-04-30');
    assert.equal(range.startMonth, '2024-05-01T00:00:00');
    assert.equal(range.endMonth, '2026-04-01T00:00:00');
  });
});
