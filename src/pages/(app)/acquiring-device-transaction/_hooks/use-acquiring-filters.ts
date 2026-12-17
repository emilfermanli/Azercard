import { useEffect, useMemo, useRef, useState } from 'react';

import { useGetAcquiringFilterOptionsQuery } from '@/services/acquiring-device.service';
import { useGetAzmapCitiesQuery } from '@/services/azmap.service';
import type { AcquiringApiFilters } from '@/types/acquiring-device.type';
import { getLast12CompletedMonthsRange } from '@/utils/default-date-range';
import { FILTER_FIELDS, type AcquiringFilterKey } from '../_constants';
import type { SelectOption } from '../_types';
import { toApiDate, toDateInput } from '../_utils';

type FilterValues = Record<AcquiringFilterKey, string[]>;

const EMPTY_FILTERS: FilterValues = FILTER_FIELDS.reduce(
  (acc, field) => ({ ...acc, [field.key]: [] }),
  {} as FilterValues
);

function toOptions(values: string[] = []): SelectOption[] {
  const seen = new Set<string>();
  const options: SelectOption[] = [];
  for (const value of values) {
    if (value && !seen.has(value)) {
      seen.add(value);
      options.push({ label: value, value });
    }
  }
  return options;
}

/**
 * Acquiring səhifəsinin filtr vəziyyəti — 11 dropdown + tarix aralığı (drawer)
 * + sağ qurğu kartlarına klik (toggleDeviceType, bütün qrafiklərə təsir edir).
 */
export function useAcquiringFilters() {
  const { data: filterOptions } = useGetAcquiringFilterOptionsQuery();
  const { data: azmapCities = [] } = useGetAzmapCitiesQuery();
  const minInput = toDateInput(filterOptions?.minDate);
  const maxInput = toDateInput(filterOptions?.maxDate);
  const defaultRange = useMemo(
    () => getLast12CompletedMonthsRange(filterOptions?.maxDate),
    [filterOptions?.maxDate]
  );
  const defaultFromInput = defaultRange.dateFrom;
  const defaultToInput = defaultRange.dateTo;

  const [isOpen, setOpen] = useState(false);
  const [applied, setApplied] = useState<FilterValues>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<FilterValues>(EMPTY_FILTERS);

  // Tarix aralığı — default son 12 tamamlanmış ay; boş buraxıldıqda Tam dövr.
  const datesTouchedRef = useRef(false);
  const [dateFromInput, setDateFromInput] = useState(defaultFromInput);
  const [dateToInput, setDateToInput] = useState(defaultToInput);
  const [draftDateFromInput, setDraftDateFromInput] = useState(defaultFromInput);
  const [draftDateToInput, setDraftDateToInput] = useState(defaultToInput);

  useEffect(() => {
    if (!datesTouchedRef.current) {
      setDateFromInput(defaultFromInput);
      setDateToInput(defaultToInput);
      setDraftDateFromInput(defaultFromInput);
      setDraftDateToInput(defaultToInput);
    }
  }, [defaultFromInput, defaultToInput]);

  const fromDate = dateFromInput ? toApiDate(dateFromInput) : undefined;
  const toDate = dateToInput ? toApiDate(dateToInput) : undefined;

  const apiFilters = useMemo<AcquiringApiFilters>(() => {
    const out: AcquiringApiFilters = {};
    for (const field of FILTER_FIELDS) {
      const value = applied[field.key];
      if (value.length) out[field.apiKey] = value;
    }
    return out;
  }, [applied]);

  const options = useMemo(() => {
    const out = {} as Record<AcquiringFilterKey, SelectOption[]>;
    for (const field of FILTER_FIELDS) {
      out[field.key] =
        field.key === 'targetCity'
          ? toOptions(azmapCities.length ? azmapCities : filterOptions?.targetCities)
          : toOptions(filterOptions?.[field.optionsKey]);
    }
    return out;
  }, [filterOptions, azmapCities]);

  const selected = useMemo(() => {
    const out = {} as Record<AcquiringFilterKey, SelectOption[]>;
    for (const field of FILTER_FIELDS) {
      out[field.key] = options[field.key].filter((o) =>
        draft[field.key].includes(o.value)
      );
    }
    return out;
  }, [options, draft]);

  const setDraftField = (key: AcquiringFilterKey, value: string[]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  // Sağ kartdakı aktiv qurğu = `acquiringDeviceType` filtri tək dəyər olduqda.
  const activeDeviceType =
    applied.acquiringDeviceType.length === 1 ? applied.acquiringDeviceType[0] : null;

  // Kart kliki — qurğu tipini birbaşa tətbiq edir (toggle), bütün qrafiklərə təsir.
  const toggleDeviceType = (type: string) => {
    const normalized = type.trim();
    const targetUpper = normalized.toUpperCase();
    setApplied((current) => {
      const next =
        current.acquiringDeviceType.length === 1 &&
        current.acquiringDeviceType[0].trim().toUpperCase() === targetUpper
          ? []
          : [normalized];
      setDraft((d) => ({ ...d, acquiringDeviceType: next }));
      return {
        ...current,
        acquiringDeviceType: next,
      };
    });
  };

  const isCustomRange = (from: string, to: string) =>
    from !== defaultFromInput || to !== defaultToInput;

  const anyApplied = FILTER_FIELDS.some((field) => applied[field.key].length);
  const anyDraft = FILTER_FIELDS.some((field) => draft[field.key].length);
  const hasActiveFilters = anyApplied || isCustomRange(dateFromInput, dateToInput);
  const canReset =
    hasActiveFilters || anyDraft || isCustomRange(draftDateFromInput, draftDateToInput);

  // Drawer açılanda qaralamanı tətbiq olunmuş dəyərlərlə doldur.
  useEffect(() => {
    if (isOpen) {
      setDraft(applied);
      setDraftDateFromInput(dateFromInput);
      setDraftDateToInput(dateToInput);
    }
  }, [isOpen, applied, dateFromInput, dateToInput]);

  const apply = () => {
    datesTouchedRef.current = true;
    setApplied(draft);
    setDateFromInput(draftDateFromInput);
    setDateToInput(draftDateToInput);
    setOpen(false);
  };

  const reset = () => {
    datesTouchedRef.current = false;
    setApplied(EMPTY_FILTERS);
    setDraft(EMPTY_FILTERS);
    setDateFromInput(defaultFromInput);
    setDateToInput(defaultToInput);
    setDraftDateFromInput(defaultFromInput);
    setDraftDateToInput(defaultToInput);
    setOpen(false);
  };

  return {
    // data layer
    fromDate,
    toDate,
    latestHint: filterOptions?.maxDate,
    apiFilters,
    activeDeviceType,
    toggleDeviceType,
    // drawer
    isOpen,
    setOpen,
    minInput,
    maxInput,
    options,
    selected,
    draft,
    setDraftField,
    draftDateFromInput,
    draftDateToInput,
    setDraftDateFromInput,
    setDraftDateToInput,
    hasActiveFilters,
    canReset,
    apply,
    reset,
  };
}

export type AcquiringFiltersController = ReturnType<typeof useAcquiringFilters>;
