import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computeNextHiddenKeys,
  HIDDEN_DASHBOARDS_STORAGE_KEY,
  readHiddenDashboards,
  sanitizeHiddenKeys,
  writeHiddenDashboards,
} from './use-hidden-dashboards';

const VALID_KEYS = ['/azmap', '/worldmap', '/kart-portfoliyosu'] as const;

describe('useHiddenDashboards helpers', () => {
  it('defaults to all dashboards visible when storage is empty or null', () => {
    const emptyStorage = { getItem: () => null };
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, emptyStorage), []);
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, null), []);
  });

  it('hides, shows, and toggles valid keys without duplicates', () => {
    let state: string[] = [];
    state = computeNextHiddenKeys(state, '/azmap', 'hide', VALID_KEYS);
    assert.deepEqual(state, ['/azmap']);

    // Hiding an already hidden key is a no-op
    state = computeNextHiddenKeys(state, '/azmap', 'hide', VALID_KEYS);
    assert.deepEqual(state, ['/azmap']);

    // Toggle shows a hidden key and hides a visible key
    state = computeNextHiddenKeys(state, '/worldmap', 'toggle', VALID_KEYS);
    assert.deepEqual(state, ['/azmap', '/worldmap']);

    state = computeNextHiddenKeys(state, '/azmap', 'show', VALID_KEYS);
    assert.deepEqual(state, ['/worldmap']);

    state = computeNextHiddenKeys(state, '/worldmap', 'toggle', VALID_KEYS);
    assert.deepEqual(state, []);
  });

  it('protects the last remaining visible dashboard from being hidden', () => {
    const twoHidden = ['/azmap', '/worldmap'];
    const afterAttempt = computeNextHiddenKeys(
      twoHidden,
      '/kart-portfoliyosu',
      'hide',
      VALID_KEYS
    );
    assert.deepEqual(afterAttempt, twoHidden);

    const afterToggle = computeNextHiddenKeys(
      twoHidden,
      '/kart-portfoliyosu',
      'toggle',
      VALID_KEYS
    );
    assert.deepEqual(afterToggle, twoHidden);

    // Also protects when raw storage tries to hide every key
    assert.deepEqual(sanitizeHiddenKeys([...VALID_KEYS], VALID_KEYS), [
      '/azmap',
      '/worldmap',
    ]);
  });

  it('ignores stale or unknown keys on read and update', () => {
    const storage = {
      getItem: () => JSON.stringify(['/azmap', '/removed-route', 42, null]),
    };
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, storage), ['/azmap']);

    assert.deepEqual(
      computeNextHiddenKeys(['/azmap'], '/non-existent', 'hide', VALID_KEYS),
      ['/azmap']
    );
  });

  it('handles corrupted JSON and throwing storage gracefully', () => {
    const corrupted = { getItem: () => '{bad-json' };
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, corrupted), []);

    const nonArray = { getItem: () => JSON.stringify({ a: 1 }) };
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, nonArray), []);

    const throwingReader = {
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, throwingReader), []);

    const throwingWriter = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    assert.doesNotThrow(() => writeHiddenDashboards(['/azmap'], throwingWriter));
  });

  it('persists hidden keys under the expected localStorage key', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    writeHiddenDashboards(['/azmap', '/worldmap'], storage);
    assert.equal(
      store.get(HIDDEN_DASHBOARDS_STORAGE_KEY),
      JSON.stringify(['/azmap', '/worldmap'])
    );
    assert.deepEqual(readHiddenDashboards(VALID_KEYS, storage), ['/azmap', '/worldmap']);
  });
});
