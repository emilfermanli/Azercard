import { useEffect, useMemo, useState } from 'react';

import { useGetCardFilterOptionsQuery } from '@/services/cards.service';
import type { CardApiFilters, CardDimension } from '@/types/cards.type';
import { getLast12CompletedMonthsRange } from '@/utils/default-date-range';
import {
  CARD_DIMENSION_DEFAULT,
  DIMENSION_TABS,
  FILTER_FIELDS,
  type CardFilterKey,
} from '../_constants';
import type { SelectOption } from '../_types';
import { toReportMonth } from '../_utils';

type FilterValues = Record<CardFilterKey, string[]>;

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
 * Kart portfoliyosu filtrlərinin vəziyyəti (8 dropdown + tarix aralığı).
 * Data layer üçün `snapshotMonth`, `rangeFrom`, `rangeTo`, `apiFilters` verir.
 */
export function useCardFilters() {
  const { data: filterOptions } = useGetCardFilterOptionsQuery();
  const defaultRange = useMemo(
    () => getLast12CompletedMonthsRange(filterOptions?.maxMonth),
    [filterOptions?.maxMonth]
  );
  const defaultFromInput = defaultRange.dateFrom;
  const defaultToInput = defaultRange.dateTo;

  const [isOpen, setOpen] = useState(false);
  const [applied, setApplied] = useState<FilterValues>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<FilterValues>(EMPTY_FILTERS);

  // "Bölgü" — top-cards endpointinin `dimension`-ı (tək seçim, default Ödəniş sistemi).
  const [cardDimension, setCardDimension] =
    useState<CardDimension>(CARD_DIMENSION_DEFAULT);
  const [draftCardDimension, setDraftCardDimension] =
    useState<CardDimension>(CARD_DIMENSION_DEFAULT);

  // Tarix aralığı — boş = son 12 tamamlanmış ay.
  const [dateFromInput, setDateFromInput] = useState('');
  const [dateToInput, setDateToInput] = useState('');
  const [draftDateFromInput, setDraftDateFromInput] = useState('');
  const [draftDateToInput, setDraftDateToInput] = useState('');

  const effectiveFrom = dateFromInput || defaultFromInput;
  const effectiveTo = dateToInput || defaultToInput;
  // Tam aralıq — backend bütün sorğularda bu aralıqdakı son mövcud ayı seçir.
  const rangeFrom = effectiveFrom ? toReportMonth(effectiveFrom) : undefined;
  const rangeTo = effectiveTo ? toReportMonth(effectiveTo) : undefined;

  const apiFilters = useMemo<CardApiFilters>(() => {
    const out: CardApiFilters = {};
    for (const field of FILTER_FIELDS) {
      const value = applied[field.key];
      if (value.length) out[field.apiKey] = value;
    }
    return out;
  }, [applied]);

  const options = useMemo(() => {
    const out = {} as Record<CardFilterKey, SelectOption[]>;
    for (const field of FILTER_FIELDS) {
      out[field.key] = toOptions(filterOptions?.[field.optionsKey]);
    }
    return out;
  }, [filterOptions]);

  const selected = useMemo(() => {
    const out = {} as Record<CardFilterKey, SelectOption[]>;
    for (const field of FILTER_FIELDS) {
      out[field.key] = options[field.key].filter((o) =>
        draft[field.key].includes(o.value)
      );
    }
    return out;
  }, [options, draft]);

  const setDraftField = (key: CardFilterKey, value: string[]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  // "Bölgü" seçimləri = matris ölçü tabları (7 ədəd).
  const dimensionOptions = useMemo<SelectOption[]>(
    () => DIMENSION_TABS.map((tab) => ({ label: tab.label, value: tab.value })),
    []
  );
  const selectedDimension =
    dimensionOptions.find((o) => o.value === draftCardDimension) ?? null;

  const isCustomRange = (from: string, to: string) =>
    Boolean((from && from !== defaultFromInput) || (to && to !== defaultToInput));

  const anyApplied = FILTER_FIELDS.some((field) => applied[field.key].length);
  const anyDraft = FILTER_FIELDS.some((field) => draft[field.key].length);
  const hasActiveFilters =
    anyApplied ||
    cardDimension !== CARD_DIMENSION_DEFAULT ||
    isCustomRange(dateFromInput, dateToInput);
  const canReset =
    hasActiveFilters ||
    anyDraft ||
    draftCardDimension !== CARD_DIMENSION_DEFAULT ||
    isCustomRange(draftDateFromInput, draftDateToInput);

  // Drawer açılanda qaralamanı tətbiq olunmuş dəyərlərlə doldur.
  useEffect(() => {
    if (isOpen) {
      setDraft(applied);
      setDraftCardDimension(cardDimension);
      setDraftDateFromInput(dateFromInput || defaultFromInput);
      setDraftDateToInput(dateToInput || defaultToInput);
    }
  }, [
    isOpen,
    applied,
    cardDimension,
    dateFromInput,
    dateToInput,
    defaultFromInput,
    defaultToInput,
  ]);

  const apply = () => {
    setApplied(draft);
    setCardDimension(draftCardDimension);
    setDateFromInput(draftDateFromInput !== defaultFromInput ? draftDateFromInput : '');
    setDateToInput(draftDateToInput !== defaultToInput ? draftDateToInput : '');
    setOpen(false);
  };

  const reset = () => {
    setApplied(EMPTY_FILTERS);
    setDraft(EMPTY_FILTERS);
    setCardDimension(CARD_DIMENSION_DEFAULT);
    setDraftCardDimension(CARD_DIMENSION_DEFAULT);
    setDateFromInput('');
    setDateToInput('');
    setDraftDateFromInput(defaultFromInput);
    setDraftDateToInput(defaultToInput);
    setOpen(false);
  };

  return {
    // data layer
    rangeFrom,
    rangeTo,
    apiFilters,
    cardDimension,
    // drawer
    isOpen,
    setOpen,
    options,
    selected,
    draft,
    setDraftField,
    dimensionOptions,
    selectedDimension,
    setDraftCardDimension,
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

export type CardFiltersController = ReturnType<typeof useCardFilters>;
