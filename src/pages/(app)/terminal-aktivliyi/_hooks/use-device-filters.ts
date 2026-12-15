import { useEffect, useMemo, useRef, useState } from 'react';

import {
  useGetDevicesFiltersQuery,
  useGetDevicesLatestMonthQuery,
} from '@/services/devices.service';
import type { DeviceBaseFilters } from '@/types/devices.type';
import { getLast12CompletedMonthsRange } from '@/utils/default-date-range';
import {
  SHARE_DIMENSION_DEFAULT,
  SHARE_DIMENSION_OPTIONS,
  type ShareDimensionValue,
} from '../_constants';
import type { SelectOption } from '../_types';
import { toDateTime } from '../_utils';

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
 * Terminal aktivliyi filtrlərinin bütün vəziyyəti:
 * tətbiq olunmuş dəyərlər + qaralama (draft) + dropdown seçimləri + handler-lər.
 * Data layer üçün `reportMonth`, `prevMonth`, tarix aralığı və `queryFilters` verir.
 */
export function useDeviceFilters() {
  const { data: latestMonth } = useGetDevicesLatestMonthQuery();
  const latestReportMonth = latestMonth?.reportMonth;
  const { data: filtersData } = useGetDevicesFiltersQuery();

  const defaultRange = useMemo(
    () => getLast12CompletedMonthsRange(latestReportMonth),
    [latestReportMonth]
  );
  const defaultFromInput = defaultRange.dateFrom;
  const defaultToInput = defaultRange.dateTo;

  const [isOpen, setOpen] = useState(false);

  // Tətbiq olunmuş dəyərlər (çox seçimli → massiv).
  const [bankNames, setBankNames] = useState<string[]>([]);
  const [regionNames, setRegionNames] = useState<string[]>([]);
  const [mccNames, setMccNames] = useState<string[]>([]);
  const [retailCategories, setRetailCategories] = useState<string[]>([]);
  // "Bölgü" — share endpointinin `dimension`-ı (tək seçim, default Terminal).
  const [shareDimension, setShareDimension] = useState<ShareDimensionValue>(
    SHARE_DIMENSION_DEFAULT
  );
  // Matris tarix aralığı — default son 12 tamamlanmış ay; boş buraxıldıqda Tam dövr.
  const datesTouchedRef = useRef(false);
  const [dateFromInput, setDateFromInput] = useState(defaultFromInput);
  const [dateToInput, setDateToInput] = useState(defaultToInput);

  // Qaralama (drawer-dakı seçimlər, "Təsdiq"ə qədər).
  const [draftBankNames, setDraftBankNames] = useState<string[]>([]);
  const [draftRegionNames, setDraftRegionNames] = useState<string[]>([]);
  const [draftMccNames, setDraftMccNames] = useState<string[]>([]);
  const [draftRetailCategories, setDraftRetailCategories] = useState<string[]>([]);
  const [draftShareDimension, setDraftShareDimension] = useState<ShareDimensionValue>(
    SHARE_DIMENSION_DEFAULT
  );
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

  const xyDateFrom = dateFromInput ? toDateTime(dateFromInput) : undefined;
  const xyDateTo = dateToInput ? toDateTime(dateToInput) : undefined;

  // Matris (xy-analysis) üçün filtrlər — çox seçimli massivlər (boşları atılır).
  const queryFilters = useMemo<DeviceBaseFilters>(
    () => ({
      ...(bankNames.length ? { bankNames } : {}),
      ...(regionNames.length ? { regionNames } : {}),
      ...(mccNames.length ? { mccNames } : {}),
      ...(retailCategories.length ? { retailCategories } : {}),
    }),
    [bankNames, regionNames, mccNames, retailCategories]
  );

  const options = useMemo(
    () => ({
      banks: toOptions(filtersData?.bankNames),
      regions: toOptions(filtersData?.regionNames),
      mccs: toOptions(filtersData?.mccNames),
      retails: toOptions(filtersData?.retailCategories),
    }),
    [filtersData]
  );

  const selected = {
    banks: options.banks.filter((o) => draftBankNames.includes(o.value)),
    regions: options.regions.filter((o) => draftRegionNames.includes(o.value)),
    mccs: options.mccs.filter((o) => draftMccNames.includes(o.value)),
    retails: options.retails.filter((o) => draftRetailCategories.includes(o.value)),
    dimension:
      SHARE_DIMENSION_OPTIONS.find((o) => o.value === draftShareDimension) ?? null,
  };

  const isCustomRange = (from: string, to: string) =>
    from !== defaultFromInput || to !== defaultToInput;

  const hasActiveFilters = Boolean(
    bankNames.length ||
      regionNames.length ||
      mccNames.length ||
      retailCategories.length ||
      shareDimension !== SHARE_DIMENSION_DEFAULT ||
      isCustomRange(dateFromInput, dateToInput)
  );
  const hasDraftSelection = Boolean(
    draftBankNames.length ||
      draftRegionNames.length ||
      draftMccNames.length ||
      draftRetailCategories.length ||
      draftShareDimension !== SHARE_DIMENSION_DEFAULT ||
      isCustomRange(draftDateFromInput, draftDateToInput)
  );

  // Drawer açılanda qaralamanı tətbiq olunmuş dəyərlərlə doldur.
  useEffect(() => {
    if (isOpen) {
      setDraftBankNames(bankNames);
      setDraftRegionNames(regionNames);
      setDraftMccNames(mccNames);
      setDraftRetailCategories(retailCategories);
      setDraftShareDimension(shareDimension);
      setDraftDateFromInput(dateFromInput);
      setDraftDateToInput(dateToInput);
    }
  }, [
    isOpen,
    bankNames,
    regionNames,
    mccNames,
    retailCategories,
    shareDimension,
    dateFromInput,
    dateToInput,
  ]);

  const apply = () => {
    datesTouchedRef.current = true;
    setBankNames(draftBankNames);
    setRegionNames(draftRegionNames);
    setMccNames(draftMccNames);
    setRetailCategories(draftRetailCategories);
    setShareDimension(draftShareDimension);
    // Tarixlər sərbəst seçilir; tərs aralıq (başlanğıc > son) yerini dəyişir.
    const [from, to] =
      draftDateFromInput && draftDateToInput && draftDateFromInput > draftDateToInput
        ? [draftDateToInput, draftDateFromInput]
        : [draftDateFromInput, draftDateToInput];
    setDateFromInput(from);
    setDateToInput(to);
    setOpen(false);
  };

  const reset = () => {
    datesTouchedRef.current = false;
    setBankNames([]);
    setRegionNames([]);
    setMccNames([]);
    setRetailCategories([]);
    setShareDimension(SHARE_DIMENSION_DEFAULT);
    setDateFromInput(defaultFromInput);
    setDateToInput(defaultToInput);
    setDraftBankNames([]);
    setDraftRegionNames([]);
    setDraftMccNames([]);
    setDraftRetailCategories([]);
    setDraftShareDimension(SHARE_DIMENSION_DEFAULT);
    setDraftDateFromInput(defaultFromInput);
    setDraftDateToInput(defaultToInput);
    setOpen(false);
  };

  return {
    // data layer
    xyDateFrom,
    xyDateTo,
    latestHint: latestReportMonth,
    queryFilters,
    shareDimension,
    // drawer
    isOpen,
    setOpen,
    // dropdownlar
    options,
    selected,
    draftDateFromInput,
    draftDateToInput,
    setDraftBankNames,
    setDraftRegionNames,
    setDraftMccNames,
    setDraftRetailCategories,
    setDraftShareDimension,
    setDraftDateFromInput,
    setDraftDateToInput,
    // flaglar + əməliyyatlar
    hasActiveFilters,
    canReset: hasActiveFilters || hasDraftSelection,
    apply,
    reset,
  };
}

export type DeviceFiltersController = ReturnType<typeof useDeviceFilters>;
