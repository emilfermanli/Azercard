import { useCallback, useMemo, useState } from 'react';

export const HIDDEN_DASHBOARDS_STORAGE_KEY = 'sidebar:hiddenDashboards';

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

/**
 * Normalizes a candidate list of hidden keys:
 * - keeps only strings present in `validKeys` (ignores stale/unknown keys)
 * - deduplicates while preserving order
 * - guarantees at least one dashboard remains visible when `validKeys` is non-empty
 */
export function sanitizeHiddenKeys(
  raw: unknown,
  validKeys: readonly string[]
): string[] {
  if (!Array.isArray(raw) || validKeys.length === 0) return [];

  const validSet = new Set(validKeys);
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of raw) {
    if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
      seen.add(item);
      cleaned.push(item);
    }
  }

  // Keep at least one dashboard visible
  if (cleaned.length >= validKeys.length) {
    return cleaned.slice(0, validKeys.length - 1);
  }

  return cleaned;
}

export function readHiddenDashboards(
  validKeys: readonly string[],
  storage: StorageReader | null = typeof window !== 'undefined' ? window.localStorage : null
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HIDDEN_DASHBOARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return sanitizeHiddenKeys(parsed, validKeys);
  } catch {
    return [];
  }
}

export function writeHiddenDashboards(
  keys: readonly string[],
  storage: StorageWriter | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(HIDDEN_DASHBOARDS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function computeNextHiddenKeys(
  current: readonly string[],
  key: string,
  action: 'hide' | 'show' | 'toggle',
  validKeys: readonly string[]
): string[] {
  const validSet = new Set(validKeys);
  const normalized = sanitizeHiddenKeys(current, validKeys);
  if (!validSet.has(key)) return normalized;

  const currentSet = new Set(normalized);
  const currentlyHidden = currentSet.has(key);
  const shouldHide =
    action === 'hide' ? true : action === 'show' ? false : !currentlyHidden;

  if (shouldHide === currentlyHidden) return normalized;

  if (shouldHide) {
    const visibleCount = validKeys.filter((k) => !currentSet.has(k)).length;
    if (visibleCount <= 1) return normalized;
    return [...normalized, key];
  }

  return normalized.filter((k) => k !== key);
}

export function useHiddenDashboards(validKeys: readonly string[]) {
  const [hiddenKeys, setHiddenKeys] = useState<string[]>(() =>
    readHiddenDashboards(validKeys)
  );

  const hiddenSet = useMemo(() => new Set(hiddenKeys), [hiddenKeys]);
  const visibleCount = Math.max(0, validKeys.length - hiddenKeys.length);

  const applyUpdate = useCallback(
    (updater: (prev: string[]) => string[]) => {
      setHiddenKeys((prev) => {
        const next = updater(prev);
        writeHiddenDashboards(next);
        return next;
      });
    },
    []
  );

  const hide = useCallback(
    (key: string) =>
      applyUpdate((prev) => computeNextHiddenKeys(prev, key, 'hide', validKeys)),
    [applyUpdate, validKeys]
  );

  const show = useCallback(
    (key: string) =>
      applyUpdate((prev) => computeNextHiddenKeys(prev, key, 'show', validKeys)),
    [applyUpdate, validKeys]
  );

  const toggle = useCallback(
    (key: string) =>
      applyUpdate((prev) => computeNextHiddenKeys(prev, key, 'toggle', validKeys)),
    [applyUpdate, validKeys]
  );

  const reset = useCallback(() => {
    applyUpdate(() => []);
  }, [applyUpdate]);

  const isHidden = useCallback((key: string) => hiddenSet.has(key), [hiddenSet]);

  const canHide = useCallback(
    (key: string) => hiddenSet.has(key) || visibleCount > 1,
    [hiddenSet, visibleCount]
  );

  return {
    hiddenKeys,
    hiddenSet,
    hiddenCount: hiddenKeys.length,
    visibleCount,
    isHidden,
    canHide,
    hide,
    show,
    toggle,
    reset,
  };
}
