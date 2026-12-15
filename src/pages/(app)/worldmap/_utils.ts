export interface WorldmapLegendFilter {
  foreign: boolean;
  domestic: boolean;
  intraCountry: boolean;
}

export interface WorldmapFlowLike {
  sourceCountry: string;
  targetCountry: string;
  isDomestic: boolean;
  sourceCountryCategory?: string | null;
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function toggleCountrySelection(selected: string[], country: string): string[] {
  const clean = country.trim();
  if (!clean) return selected;
  const target = normalizeKey(clean);
  const exists = selected.some((item) => normalizeKey(item) === target);
  if (exists) {
    return selected.filter((item) => normalizeKey(item) !== target);
  }
  return [...selected, clean];
}

export function getVisibleFlowArcs<T extends WorldmapFlowLike>(
  flows: T[],
  showFlowLines: boolean,
  selectedCountries: string[],
  legendFilter: WorldmapLegendFilter
): T[] {
  if (!legendFilter.foreign && !legendFilter.domestic) {
    return [];
  }

  const nonDomestic = flows.filter((flow) => {
    if (flow.isDomestic) return false;
    const isForeign = flow.sourceCountryCategory === 'Foreign';
    if (!legendFilter.foreign && isForeign) return false;
    if (!legendFilter.domestic && !isForeign) return false;
    return true;
  });

  if (showFlowLines) {
    return nonDomestic;
  }

  if (selectedCountries.length === 0) {
    return [];
  }

  const selectedSet = new Set(selectedCountries.map(normalizeKey));
  return nonDomestic.filter(
    (flow) =>
      selectedSet.has(normalizeKey(flow.sourceCountry)) ||
      selectedSet.has(normalizeKey(flow.targetCountry))
  );
}

export function computeWorldmapAverageAmount(
  backendAverage: number | null | undefined,
  totalAmount: number,
  totalOperations: number
): number | null {
  if (
    backendAverage != null &&
    Number.isFinite(backendAverage) &&
    totalOperations > 0
  ) {
    return backendAverage;
  }
  if (totalOperations > 0 && Number.isFinite(totalAmount)) {
    return totalAmount / totalOperations;
  }
  return null;
}
