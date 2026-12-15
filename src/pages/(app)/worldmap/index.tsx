import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { ArcLayer, BitmapLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { TileLayer } from '@deck.gl/geo-layers';
import { FlyToInterpolator } from '@deck.gl/core';
import type { MapViewState, ViewStateChangeParameters } from '@deck.gl/core';
import { BASE_MAP_TILE_URL, type BaseMapStyle } from '@/utils/basemap-tiles';
import { getLast12CompletedMonthsRange } from '@/utils/default-date-range';
import {
  ArrowRightLeft,
  BadgeDollarSign,
  Eye,
  EyeOff,
  X,
  Filter,
  Globe2,
  Landmark,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Select, { type SingleValue, type StylesConfig } from 'react-select';

import { Button, DateInput, DateRangePresets, LoadingSpinner } from '@/components';
import { AZ_I18N } from '@/i18n/az';
import {
  useGetWorldmapFilterOptionsQuery,
  useGetWorldmapFilterQuery,
  useGetWorldmapHeatmapQuery,
} from '@/services/worldmap.service';
import { usePersistedAmountUnit } from '@/hooks/use-persisted-amount-unit';
import type {
  WorldmapFilterOptionsResponse,
  WorldmapHeatmapResponse,
  WorldmapItem,
} from '@/types/worldmap.type';
import {
  AMOUNT_UNIT_OPTIONS,
  formatCount,
  formatCountByUnit,
  formatExactAmount,
  type AmountUnit,
} from '@/utils/amount-unit';
import {
  formatMapMetricExact,
  formatMapMetricValue,
  type MapMetric as Metric,
} from '@/utils/map-metric';
import { useShellTheme } from '@/widgets/app-shell/shell-theme-context';

import {
  DataPageHeader,
  formatNumber,
  PageError,
  PageLoading,
  StatCard,
} from '../_data-page-ui';
import {
  computeWorldmapAverageAmount,
  getVisibleFlowArcs,
  toggleCountrySelection,
  type WorldmapLegendFilter,
} from './_utils';

const METRIC_OPTIONS: Array<{ value: Metric; label: string }> = [
  { value: 'turnover', label: 'Dövriyyə' },
  { value: 'count', label: 'Əməliyyat sayı' },
  { value: 'average', label: 'Ortalama məbləğ' },
];

function getItemMetric(
  item: { totalAmount: number; totalCount: number },
  metric: Metric
) {
  if (metric === 'count') return item.totalCount;
  if (metric === 'average') {
    return item.totalCount > 0 ? item.totalAmount / item.totalCount : 0;
  }
  return item.totalAmount;
}

export function formatMetricValue(
  value: number | null | undefined,
  metric: Metric,
  unit: AmountUnit
): string {
  return formatMapMetricValue(value, metric, unit);
}

type Flow = {
  id: string;
  sourceCountry: string;
  sourceCountryCategory: string | null;
  targetCountry: string;
  sourcePosition: [number, number];
  targetPosition: [number, number];
  paymentSystem: string;
  bankName: string;
  totalAmount: number;
  totalCount: number;
  isDomestic: boolean;
};

type CountryPoint = {
  id: string;
  country: string;
  category: string;
  position: [number, number];
  totalAmount: number;
  totalCount: number;
};

type PaymentSummary = {
  name: string;
  totalAmount: number;
  totalCount: number;
};

type SelectOption = {
  label: string;
  value: string;
};

type BooleanOption = {
  label: string;
  value: boolean;
};

type MapMode = 'flow' | 'heatmap';

type HeatmapPoint = {
  id: string;
  country: string;
  position: [number, number];
  weight: number;
  totalCount: number;
};

type ClusteredHeatmapPoint = HeatmapPoint & {
  isCluster: boolean;
  pointCount: number;
};

const INITIAL_VIEW_STATE = {
  longitude: 48,
  latitude: 34,
  zoom: 1.35,
  pitch: 0,
  bearing: 0,
};

const MAP_MIN_ZOOM = 0.8;
const MAP_MAX_ZOOM = 6;
const FLAG_OPTIONS: BooleanOption[] = [
  { label: 'Bəli', value: true },
  { label: 'Xeyr', value: false },
];

const BASE_MAP_OPTIONS: { label: string; value: BaseMapStyle }[] = [
  { label: 'Qara', value: 'dark' },
  { label: 'Açıq', value: 'light' },
  { label: 'Səyahət', value: 'voyager' },
  { label: 'Sadə', value: 'minimal' },
];
const WORLD_TILE_LONGITUDE_OFFSETS = [-720, -360, 0, 360, 720];

type WorldMapViewState = MapViewState;

type TileIndex = {
  x: number;
  y: number;
  z: number;
};

function wrapTileX(x: number, z: number) {
  const tileCount = 2 ** z;
  return ((x % tileCount) + tileCount) % tileCount;
}

async function loadWrappedMapTile({
  index,
  signal,
  urlTemplate,
}: {
  index: TileIndex;
  signal?: AbortSignal;
  urlTemplate: string;
}) {
  const url = urlTemplate
    .replace('{z}', String(index.z))
    .replace('{x}', String(wrapTileX(index.x, index.z)))
    .replace('{y}', String(index.y));
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(`Map tile request failed: ${response.status}`);
  }

  return createImageBitmap(await response.blob());
}

function hasCoordinates(item: WorldmapItem) {
  return (
    item.sourceLatitude != null &&
    item.sourceLongitude != null &&
    item.targetLatitude != null &&
    item.targetLongitude != null
  );
}

function translateCategory(value: string | null | undefined) {
  const text = value?.trim();
  if (!text) return 'Naməlum';

  const translations: Record<string, string> = {
    Domestic: 'Daxili',
    Foreign: 'Xarici',
    Local: 'Yerli',
    International: 'Beynəlxalq',
  };

  return translations[text] ?? text;
}

function cleanOptionValue(value: string | null | undefined) {
  return value?.trim() ?? '';
}

function toUniqueOptions(
  values: Array<string | null | undefined>,
  selectedValue = '',
  getLabel: (value: string) => string = (value) => value
) {
  const map = new Map<string, SelectOption>();

  values.forEach((value) => {
    const cleanValue = cleanOptionValue(value);
    if (cleanValue)
      map.set(cleanValue, { label: getLabel(cleanValue), value: cleanValue });
  });

  if (selectedValue && !map.has(selectedValue)) {
    map.set(selectedValue, { label: getLabel(selectedValue), value: selectedValue });
  }

  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'az'));
}

function mergeSelectOptions(current: SelectOption[], incoming: SelectOption[]) {
  const map = new Map<string, SelectOption>();

  current.forEach((option) => map.set(option.value, option));
  incoming.forEach((option) => map.set(option.value, option));

  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'az'));
}

function ensureSelectedOption(
  options: SelectOption[],
  selectedValue: string,
  getLabel: (value: string) => string = (value) => value
) {
  if (!selectedValue || options.some((option) => option.value === selectedValue)) {
    return options;
  }

  return mergeSelectOptions(options, [
    { label: getLabel(selectedValue), value: selectedValue },
  ]);
}

function parseNumberFilter(value: string) {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeHeatmapResponse(
  heatmap: WorldmapHeatmapResponse | undefined,
  countryPoints: CountryPoint[]
) {
  const pointByCountry = new Map<string, CountryPoint>();

  countryPoints.forEach((point) => {
    if (!pointByCountry.has(point.country)) {
      pointByCountry.set(point.country, point);
    }
  });

  if (Array.isArray(heatmap)) {
    return heatmap
      .map((point, index): HeatmapPoint | null => {
        const country =
          point.country ?? point.sourceCountry ?? point.targetCountry ?? 'Naməlum';
        const fallbackPoint = pointByCountry.get(country);
        const longitude = point.longitude ?? fallbackPoint?.position[0];
        const latitude = point.latitude ?? fallbackPoint?.position[1];
        const weight = point.value ?? point.totalAmount ?? point.totalCount ?? 0;

        if (longitude == null || latitude == null || weight <= 0) return null;

        return {
          id: `${country}-${index}`,
          country,
          position: [longitude, latitude],
          totalCount: point.totalCount ?? fallbackPoint?.totalCount ?? 0,
          weight,
        };
      })
      .filter((point): point is HeatmapPoint => point != null);
  }

  if (heatmap) {
    return Object.entries(heatmap)
      .map(([country, value]): HeatmapPoint | null => {
        const countryPoint = pointByCountry.get(country);

        if (!countryPoint || value <= 0) return null;

        return {
          id: country,
          country,
          position: countryPoint.position,
          totalCount: countryPoint.totalCount,
          weight: value,
        };
      })
      .filter((point): point is HeatmapPoint => point != null);
  }

  return countryPoints.map((point) => ({
    id: point.id,
    country: point.country,
    position: point.position,
    totalCount: point.totalCount,
    weight: point.totalAmount,
  }));
}

const WORLD_EXTRA_FILTER_FIELDS = [
  { key: 'IsIssuingCategory', optKey: 'isIssuingCategories', label: 'İssuing kateqoriyası', placeholder: 'Bütün kateqoriyalar' },
  { key: 'CardProductTypeCategory', optKey: 'cardProductTypeCategories', label: 'Məhsul tipi', placeholder: 'Bütün məhsul tipləri' },
  { key: 'CardAccountCurrency', optKey: 'cardAccountCurrencies', label: 'Valyuta', placeholder: 'Bütün valyutalar' },
  { key: 'SourceBankName', optKey: 'sourceBankNames', label: AZ_I18N.worldmap.bankSource, placeholder: 'Bütün banklar' },
  { key: 'AcquiringDeviceType', optKey: 'acquiringDeviceTypes', label: 'Acquiring qurğu', placeholder: 'Bütün qurğular' },
  { key: 'TransGroup', optKey: 'transGroups', label: 'Əməliyyat qrupları', placeholder: 'Bütün qruplar' },
  { key: 'OperationType', optKey: 'operationTypes', label: 'Əməliyyat tipləri', placeholder: 'Bütün tiplər' },
  { key: 'TokenStatus', optKey: 'tokenStatuses', label: 'Token statusu', placeholder: 'Bütün statuslar' },
] as const;

type WorldExtraKey = (typeof WORLD_EXTRA_FILTER_FIELDS)[number]['key'];

const WorldmapPage: React.FC = () => {
  const isDark = useShellTheme();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [mapMode, setMapMode] = useState<MapMode>('flow');
  const [showFlowLines, setShowFlowLines] = useState(false);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [legendFilter, setLegendFilter] = useState<WorldmapLegendFilter>({
    foreign: true,
    domestic: true,
    intraCountry: true,
  });
  const [baseMapStyle, setBaseMapStyle] = useState<BaseMapStyle>(
    isDark ? 'dark' : 'light'
  );
  const [bankId, setBankId] = useState('');
  const [sourceCountry, setSourceCountry] = useState('');
  const [sourceCountryCategory, setSourceCountryCategory] = useState('');
  const [targetCountry, setTargetCountry] = useState('');
  const [targetCountryCategory, setTargetCountryCategory] = useState('');
  const [paymentSystem, setPaymentSystem] = useState('');
  const [isIssuing, setIsIssuing] = useState<boolean | null>(null);
  const [isAcquiring, setIsAcquiring] = useState<boolean | null>(null);
  const [totalAmountFilter, setTotalAmountFilter] = useState('');
  const [totalCountFilter, setTotalCountFilter] = useState('');
  const [sourceLatitudeFilter, setSourceLatitudeFilter] = useState('');
  const [sourceLongitudeFilter, setSourceLongitudeFilter] = useState('');
  const [targetLatitudeFilter, setTargetLatitudeFilter] = useState('');
  const [targetLongitudeFilter, setTargetLongitudeFilter] = useState('');
  const defaultRange = useMemo(() => getLast12CompletedMonthsRange(), []);
  const [metric, setMetric] = useState<Metric>('turnover');
  const { unit: amountUnit, setUnit: setAmountUnit } = usePersistedAmountUnit(
    'worldmap:amount-unit',
    'mln'
  );
  const [startDate, setStartDate] = useState(defaultRange.dateFrom);
  const [endDate, setEndDate] = useState(defaultRange.dateTo);
  const [extraFilters, setExtraFilters] = useState<Partial<Record<WorldExtraKey, string>>>({});
  const [draftBankId, setDraftBankId] = useState('');
  const [draftSourceCountry, setDraftSourceCountry] = useState('');
  const [draftSourceCountryCategory, setDraftSourceCountryCategory] = useState('');
  const [draftTargetCountry, setDraftTargetCountry] = useState('');
  const [draftTargetCountryCategory, setDraftTargetCountryCategory] = useState('');
  const [draftPaymentSystem, setDraftPaymentSystem] = useState('');
  const [draftIsIssuing, setDraftIsIssuing] = useState<boolean | null>(null);
  const [draftIsAcquiring, setDraftIsAcquiring] = useState<boolean | null>(null);
  const [draftTotalAmountFilter, setDraftTotalAmountFilter] = useState('');
  const [draftTotalCountFilter, setDraftTotalCountFilter] = useState('');
  const [draftSourceLatitudeFilter, setDraftSourceLatitudeFilter] = useState('');
  const [draftSourceLongitudeFilter, setDraftSourceLongitudeFilter] = useState('');
  const [draftTargetLatitudeFilter, setDraftTargetLatitudeFilter] = useState('');
  const [draftTargetLongitudeFilter, setDraftTargetLongitudeFilter] = useState('');
  const [draftStartDate, setDraftStartDate] = useState(defaultRange.dateFrom);
  const [draftEndDate, setDraftEndDate] = useState(defaultRange.dateTo);
  const [draftExtraFilters, setDraftExtraFilters] = useState<Partial<Record<WorldExtraKey, string>>>({});
  const [isApplyingFilters, setIsApplyingFilters] = useState(false);
  const [hasStartedApplyFetch, setHasStartedApplyFetch] = useState(false);
  const [sourceCountryOptionCache, setSourceCountryOptionCache] = useState<
    SelectOption[]
  >([]);
  const [sourceCountryCategoryOptionCache, setSourceCountryCategoryOptionCache] =
    useState<SelectOption[]>([]);
  const [targetCountryOptionCache, setTargetCountryOptionCache] = useState<
    SelectOption[]
  >([]);
  const [targetCountryCategoryOptionCache, setTargetCountryCategoryOptionCache] =
    useState<SelectOption[]>([]);
  const [paymentSystemOptionCache, setPaymentSystemOptionCache] = useState<
    SelectOption[]
  >([]);
  const [viewState, setViewState] = useState<WorldMapViewState>(INITIAL_VIEW_STATE);
  const totalAmountNumber = parseNumberFilter(totalAmountFilter);
  const totalCountNumber = parseNumberFilter(totalCountFilter);
  const sourceLatitudeNumber = parseNumberFilter(sourceLatitudeFilter);
  const sourceLongitudeNumber = parseNumberFilter(sourceLongitudeFilter);
  const targetLatitudeNumber = parseNumberFilter(targetLatitudeFilter);
  const targetLongitudeNumber = parseNumberFilter(targetLongitudeFilter);
  const { data: worldFilterOptions, isLoading: worldExtraLoading } =
    useGetWorldmapFilterOptionsQuery();
  const activeExtraParams = useMemo(() => {
    const out: Partial<Record<WorldExtraKey, string>> = {};
    for (const [k, v] of Object.entries(extraFilters)) {
      if (v) out[k as WorldExtraKey] = v;
    }
    return out;
  }, [extraFilters]);
  const { data, isLoading, isError, isFetching } = useGetWorldmapFilterQuery({
    ...(startDate ? { StartDate: startDate } : {}),
    ...(endDate ? { EndDate: endDate } : {}),
    ...(bankId ? { TargetBankName: bankId } : {}),
    ...(sourceCountry ? { SourceCountry: sourceCountry } : {}),
    ...(sourceCountryCategory ? { SourceCountryCategory: sourceCountryCategory } : {}),
    ...(targetCountry ? { TargetCountry: targetCountry } : {}),
    ...(targetCountryCategory ? { TargetCountryCategory: targetCountryCategory } : {}),
    ...(paymentSystem ? { PaymentSystem: paymentSystem } : {}),
    ...(isIssuing != null ? { IsIssuing: isIssuing } : {}),
    ...(isAcquiring != null ? { IsAcquiring: isAcquiring } : {}),
    ...(totalAmountNumber != null ? { TotalAmount: totalAmountNumber } : {}),
    ...(totalCountNumber != null ? { TotalCount: totalCountNumber } : {}),
    ...(sourceLatitudeNumber != null ? { SourceLatitude: sourceLatitudeNumber } : {}),
    ...(sourceLongitudeNumber != null ? { SourceLongitude: sourceLongitudeNumber } : {}),
    ...(targetLatitudeNumber != null ? { TargetLatitude: targetLatitudeNumber } : {}),
    ...(targetLongitudeNumber != null ? { TargetLongitude: targetLongitudeNumber } : {}),
    ...activeExtraParams,
  });
  const hasHeatmapFullFilterOverride = Boolean(
    endDate ||
      sourceCountry ||
      sourceCountryCategory ||
      targetCountry ||
      targetCountryCategory ||
      paymentSystem ||
      isIssuing != null ||
      isAcquiring != null ||
      totalAmountNumber != null ||
      totalCountNumber != null ||
      sourceLatitudeNumber != null ||
      sourceLongitudeNumber != null ||
      targetLatitudeNumber != null ||
      targetLongitudeNumber != null ||
      Object.keys(activeExtraParams).length > 0
  );
  const {
    data: heatmapData,
    isError: isHeatmapError,
    isFetching: isHeatmapFetching,
  } = useGetWorldmapHeatmapQuery(
    {
      ...(bankId ? { bankName: bankId } : {}),
      ...(startDate ? { month: startDate } : {}),
    },
    { skip: mapMode !== 'heatmap' || hasHeatmapFullFilterOverride }
  );
  const rows = useMemo(() => data?.items ?? [], [data?.items]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === mapContainerRef.current);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!filterDrawerOpen) return;

    setDraftBankId(bankId);
    setDraftSourceCountry(sourceCountry);
    setDraftSourceCountryCategory(sourceCountryCategory);
    setDraftTargetCountry(targetCountry);
    setDraftTargetCountryCategory(targetCountryCategory);
    setDraftPaymentSystem(paymentSystem);
    setDraftIsIssuing(isIssuing);
    setDraftIsAcquiring(isAcquiring);
    setDraftTotalAmountFilter(totalAmountFilter);
    setDraftTotalCountFilter(totalCountFilter);
    setDraftSourceLatitudeFilter(sourceLatitudeFilter);
    setDraftSourceLongitudeFilter(sourceLongitudeFilter);
    setDraftTargetLatitudeFilter(targetLatitudeFilter);
    setDraftTargetLongitudeFilter(targetLongitudeFilter);
    setDraftStartDate(startDate);
    setDraftEndDate(endDate);
    setDraftExtraFilters(extraFilters);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFilterDrawerOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    bankId,
    endDate,
    extraFilters,
    filterDrawerOpen,
    isAcquiring,
    isIssuing,
    paymentSystem,
    sourceCountry,
    sourceCountryCategory,
    sourceLatitudeFilter,
    sourceLongitudeFilter,
    startDate,
    targetCountry,
    targetCountryCategory,
    targetLatitudeFilter,
    targetLongitudeFilter,
    totalAmountFilter,
    totalCountFilter,
  ]);

  useEffect(() => {
    if (!isApplyingFilters) return;

    if (isFetching && !hasStartedApplyFetch) {
      setHasStartedApplyFetch(true);
      return;
    }

    if (hasStartedApplyFetch && !isFetching) {
      setIsApplyingFilters(false);
      setHasStartedApplyFetch(false);
    }
  }, [hasStartedApplyFetch, isApplyingFilters, isFetching]);

  useEffect(() => {
    setSourceCountryOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.sourceCountry)))
    );
    setSourceCountryCategoryOptionCache((current) =>
      mergeSelectOptions(
        current,
        toUniqueOptions(
          rows.map((row) => row.sourceCountryCategory),
          '',
          translateCategory
        )
      )
    );
    setTargetCountryOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.targetCountry)))
    );
    setTargetCountryCategoryOptionCache((current) =>
      mergeSelectOptions(
        current,
        toUniqueOptions(
          rows.map((row) => row.targetCountryCategory),
          '',
          translateCategory
        )
      )
    );
    setPaymentSystemOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.paymentSystem)))
    );
  }, [rows]);

  const handleViewStateChange = ({
    viewState: nextViewState,
  }: ViewStateChangeParameters) => {
    const mapViewState = nextViewState as WorldMapViewState;

    setViewState((current) => {
      return {
        ...current,
        ...mapViewState,
        zoom: Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, mapViewState.zoom)),
        transitionDuration: undefined,
        transitionInterpolator: undefined,
      };
    });
  };

  const changeZoom = (delta: number) => {
    setViewState((current) => ({
      ...current,
      zoom: Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, current.zoom + delta)),
      transitionDuration: 400,
      transitionInterpolator: new FlyToInterpolator({ speed: 1.2 }),
    }));
  };

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }

    await mapContainerRef.current?.requestFullscreen();
  };

  const mapData = useMemo(() => {
    const flowMap = new Map<string, Flow>();
    const countryMap = new Map<string, CountryPoint>();
    const paymentMap = new Map<string, PaymentSummary>();

    rows.filter(hasCoordinates).forEach((item) => {
      const sourceCountry = item.sourceCountry ?? 'Naməlum';
      const targetCountry = item.targetCountry ?? 'Naməlum';
      const paymentSystem = item.paymentSystem ?? 'Digər';
      const bankName = item.bankName ?? 'Naməlum bank';
      const sourcePosition: [number, number] = [
        Number(item.sourceLongitude),
        Number(item.sourceLatitude),
      ];
      const targetPosition: [number, number] = [
        Number(item.targetLongitude),
        Number(item.targetLatitude),
      ];
      const flowKey = [
        sourceCountry,
        targetCountry,
        paymentSystem,
        bankName,
        sourcePosition.join(','),
        targetPosition.join(','),
      ].join('|');
      const existingFlow = flowMap.get(flowKey);

      if (existingFlow) {
        existingFlow.totalAmount += item.totalAmount;
        existingFlow.totalCount += item.totalCount;
      } else {
        flowMap.set(flowKey, {
          id: flowKey,
          sourceCountry,
          sourceCountryCategory: item.sourceCountryCategory ?? null,
          targetCountry,
          sourcePosition,
          targetPosition,
          paymentSystem,
          bankName,
          totalAmount: item.totalAmount,
          totalCount: item.totalCount,
          isDomestic:
            sourceCountry === targetCountry ||
            (item.sourceCountryCategory === 'Domestic' &&
              item.targetCountryCategory === 'Domestic'),
        });
      }

      const seenPointKeys = new Set<string>();
      [
        {
          country: sourceCountry,
          category: translateCategory(item.sourceCountryCategory),
          position: sourcePosition,
        },
        {
          country: targetCountry,
          category: translateCategory(item.targetCountryCategory),
          position: targetPosition,
        },
      ].forEach((point) => {
        const pointKey = `${point.country}|${point.position.join(',')}`;
        if (seenPointKeys.has(pointKey)) return;
        seenPointKeys.add(pointKey);

        const existingPoint = countryMap.get(pointKey);

        if (existingPoint) {
          existingPoint.totalAmount += item.totalAmount;
          existingPoint.totalCount += item.totalCount;
        } else {
          countryMap.set(pointKey, {
            id: pointKey,
            ...point,
            totalAmount: item.totalAmount,
            totalCount: item.totalCount,
          });
        }
      });

      const existingPayment = paymentMap.get(paymentSystem);
      if (existingPayment) {
        existingPayment.totalAmount += item.totalAmount;
        existingPayment.totalCount += item.totalCount;
      } else {
        paymentMap.set(paymentSystem, {
          name: paymentSystem,
          totalAmount: item.totalAmount,
          totalCount: item.totalCount,
        });
      }
    });

    const flows = Array.from(flowMap.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount
    );
    const countryPoints = Array.from(countryMap.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount
    );
    const paymentSummary = Array.from(paymentMap.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount
    );
    const maxAmount = Math.max(...flows.map((flow) => flow.totalAmount), 1);
    const maxCountryAmount = Math.max(
      ...countryPoints.map((point) => point.totalAmount),
      1
    );

    return { countryPoints, flows, maxAmount, maxCountryAmount, paymentSummary };
  }, [rows]);

  const totalAmount = useMemo(
    () => rows.reduce((sum, item) => sum + item.totalAmount, 0),
    [rows]
  );
  const totalOperations = useMemo(
    () => rows.reduce((sum, item) => sum + item.totalCount, 0),
    [rows]
  );
  const resolvedTotalAmount = data?.totalAmount ?? totalAmount;
  const resolvedTotalOperations = data?.totalOperations ?? totalOperations;
  const averageAmount = useMemo(
    () =>
      computeWorldmapAverageAmount(
        data?.averageAmount,
        resolvedTotalAmount,
        resolvedTotalOperations
      ),
    [data?.averageAmount, resolvedTotalAmount, resolvedTotalOperations]
  );
  const foreignFlows = useMemo(
    () => rows.filter((item) => item.sourceCountryCategory === 'Foreign').length,
    [rows]
  );
  const quantizedZoom = Math.round((viewState.zoom ?? 1.35) * 2) / 2;

  const heatmapPoints = useMemo(() => {
    if (mapMode !== 'heatmap') return [];
    if (hasHeatmapFullFilterOverride) {
      return normalizeHeatmapResponse(undefined, mapData.countryPoints);
    }
    return normalizeHeatmapResponse(heatmapData, mapData.countryPoints);
  }, [hasHeatmapFullFilterOverride, heatmapData, mapData.countryPoints, mapMode]);

  const clusteredHeatmapPoints = useMemo<ClusteredHeatmapPoint[]>(() => {
    if (mapMode !== 'heatmap') return [];
    if (quantizedZoom >= 4.0) {
      return heatmapPoints.map((p) => ({
        ...p,
        position: [...p.position] as [number, number],
        isCluster: false,
        pointCount: 1,
      }));
    }

    const threshold = 18.0 / Math.pow(2, quantizedZoom - 1);
    const result: ClusteredHeatmapPoint[] = [];

    heatmapPoints.forEach((point) => {
      let merged = false;
      for (const cluster of result) {
        const dist = Math.sqrt(
          Math.pow(point.position[0] - cluster.position[0], 2) +
            Math.pow(point.position[1] - cluster.position[1], 2)
        );
        if (dist < threshold) {
          const totalWt = cluster.weight + point.weight;
          if (totalWt > 0) {
            cluster.position[0] =
              (cluster.position[0] * cluster.weight + point.position[0] * point.weight) /
              totalWt;
            cluster.position[1] =
              (cluster.position[1] * cluster.weight + point.position[1] * point.weight) /
              totalWt;
          } else {
            cluster.position[0] = (cluster.position[0] + point.position[0]) / 2;
            cluster.position[1] = (cluster.position[1] + point.position[1]) / 2;
          }
          cluster.weight += point.weight;
          cluster.totalCount += point.totalCount;
          cluster.pointCount += 1;
          cluster.isCluster = true;

          if (!cluster.country.includes(point.country)) {
            cluster.country = `${cluster.country}, ${point.country}`;
          }
          merged = true;
          break;
        }
      }

      if (!merged) {
        result.push({
          ...point,
          position: [...point.position] as [number, number],
          isCluster: false,
          pointCount: 1,
        });
      }
    });

    return result.sort((a, b) => b.weight - a.weight);
  }, [heatmapPoints, mapMode, quantizedZoom]);
  const maxHeatmapWeight = useMemo(
    () => Math.max(...heatmapPoints.map((point) => point.weight), 1),
    [heatmapPoints]
  );
  const worldExtraFieldOptions = useMemo(() => {
    const map = {} as Record<WorldExtraKey, SelectOption[]>;
    for (const field of WORLD_EXTRA_FILTER_FIELDS) {
      const rawList =
        worldFilterOptions?.[field.optKey as keyof WorldmapFilterOptionsResponse] ?? [];
      map[field.key] = rawList.map((val) => ({ label: val, value: val }));
    }
    return map;
  }, [worldFilterOptions]);
  const { topRoutes, topRoutesMaxVal } = useMemo(() => {
    const groupedMap = new Map<
      string,
      {
        id: string;
        sourceCountry: string;
        targetCountry: string;
        totalAmount: number;
        totalCount: number;
      }
    >();
    for (const flow of mapData.flows) {
      const key = `${flow.sourceCountry}→${flow.targetCountry}`;
      const existing = groupedMap.get(key);
      if (existing) {
        existing.totalAmount += flow.totalAmount;
        existing.totalCount += flow.totalCount;
      } else {
        groupedMap.set(key, {
          id: key,
          sourceCountry: flow.sourceCountry,
          targetCountry: flow.targetCountry,
          totalAmount: flow.totalAmount,
          totalCount: flow.totalCount,
        });
      }
    }
    const routes = [...groupedMap.values()]
      .sort((a, b) => getItemMetric(b, metric) - getItemMetric(a, metric))
      .slice(0, 6);
    const maxVal = Math.max(...routes.map((r) => getItemMetric(r, metric)), 1);
    return { topRoutes: routes, topRoutesMaxVal: maxVal };
  }, [mapData.flows, metric]);
  const sortedPaymentSummary = useMemo(
    () =>
      [...mapData.paymentSummary].sort(
        (a, b) => getItemMetric(b, metric) - getItemMetric(a, metric)
      ),
    [mapData.paymentSummary, metric]
  );
  const bankOptions = useMemo(() => {
    const names = worldFilterOptions?.targetBankNames ?? [];
    const options = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'az'))
      .map((name) => ({
        label: name,
        value: name,
      }));

    const fallbackBankId = draftBankId || bankId;

    if (fallbackBankId && !options.some((option) => option.value === fallbackBankId)) {
      options.push({ label: fallbackBankId, value: fallbackBankId });
    }

    return options;
  }, [bankId, draftBankId, worldFilterOptions?.targetBankNames]);
  const sourceCountryOptions = useMemo(
    () => ensureSelectedOption(sourceCountryOptionCache, draftSourceCountry),
    [draftSourceCountry, sourceCountryOptionCache]
  );
  const sourceCountryCategoryOptions = useMemo(
    () =>
      ensureSelectedOption(
        sourceCountryCategoryOptionCache,
        draftSourceCountryCategory,
        translateCategory
      ),
    [draftSourceCountryCategory, sourceCountryCategoryOptionCache]
  );
  const targetCountryOptions = useMemo(
    () => ensureSelectedOption(targetCountryOptionCache, draftTargetCountry),
    [draftTargetCountry, targetCountryOptionCache]
  );
  const targetCountryCategoryOptions = useMemo(
    () =>
      ensureSelectedOption(
        targetCountryCategoryOptionCache,
        draftTargetCountryCategory,
        translateCategory
      ),
    [draftTargetCountryCategory, targetCountryCategoryOptionCache]
  );
  const paymentSystemOptions = useMemo(
    () => ensureSelectedOption(paymentSystemOptionCache, draftPaymentSystem),
    [draftPaymentSystem, paymentSystemOptionCache]
  );
  const selectedBank = bankOptions.find((item) => item.value === draftBankId) ?? null;
  const selectedSourceCountry =
    sourceCountryOptions.find((item) => item.value === draftSourceCountry) ?? null;
  const selectedSourceCountryCategory =
    sourceCountryCategoryOptions.find(
      (item) => item.value === draftSourceCountryCategory
    ) ?? null;
  const selectedTargetCountry =
    targetCountryOptions.find((item) => item.value === draftTargetCountry) ?? null;
  const selectedTargetCountryCategory =
    targetCountryCategoryOptions.find(
      (item) => item.value === draftTargetCountryCategory
    ) ?? null;
  const selectedPaymentSystem =
    paymentSystemOptions.find((item) => item.value === draftPaymentSystem) ?? null;
  const selectedIsIssuing =
    FLAG_OPTIONS.find((item) => item.value === draftIsIssuing) ?? null;
  const selectedIsAcquiring =
    FLAG_OPTIONS.find((item) => item.value === draftIsAcquiring) ?? null;

  const deckLayers = useMemo(() => {
    const arcColor: [number, number, number, number] = isDark
      ? [56, 189, 248, 190]
      : [14, 116, 144, 190];
    const domesticColor: [number, number, number, number] = [245, 158, 11, 180];
    const foreignPointColor: [number, number, number, number] = [34, 211, 238, 210];
    const domesticPointColor: [number, number, number, number] = [16, 185, 129, 220];

    const baseLayers = [
      new TileLayer<ImageBitmap | HTMLImageElement>({
        id: 'worldmap-base-tiles',
        data: BASE_MAP_TILE_URL[baseMapStyle],
        getTileData: ({ index, signal }) =>
          loadWrappedMapTile({
            index: index as TileIndex,
            signal,
            urlTemplate: BASE_MAP_TILE_URL[baseMapStyle],
          }),
        maxRequests: 20,
        maxZoom: 12,
        minZoom: 0,
        renderSubLayers: (props) => {
          const { west, south, east, north } = props.tile.bbox as {
            east: number;
            north: number;
            south: number;
            west: number;
          };

          return WORLD_TILE_LONGITUDE_OFFSETS.map(
            (offset) =>
              new BitmapLayer({
                bounds: [west + offset, south, east + offset, north],
                id: `${props.id}-bitmap-${offset}`,
                image: props.data,
              })
          );
        },
        tileSize: 256,
      }),
    ];

    if (mapMode === 'heatmap') {
      const getLabelText = (point: ClusteredHeatmapPoint) => {
        if (point.isCluster) {
          const parts = point.country.split(', ');
          const primary = parts[0];
          return `${primary} (+${point.pointCount - 1})`;
        }
        return point.country;
      };

      return [
        ...baseLayers,
        new HeatmapLayer<HeatmapPoint>({
          id: 'worldmap-heatmap',
          data: heatmapPoints,
          getPosition: (point) => point.position,
          getWeight: (point) => point.weight,
          intensity: 1.35,
          radiusPixels: 70,
          threshold: 0.03,
          colorRange: [
            [8, 145, 178, 0],
            [34, 211, 238, 110],
            [16, 185, 129, 150],
            [245, 158, 11, 190],
            [249, 115, 22, 220],
            [239, 68, 68, 235],
          ],
          pickable: false,
        }),
        new ScatterplotLayer<ClusteredHeatmapPoint>({
          id: 'worldmap-heatmap-points',
          data: clusteredHeatmapPoints,
          getPosition: (point) => point.position,
          getRadius: (point) =>
            point.isCluster
              ? 110_000 + point.pointCount * 15_000
              : 55_000 + (point.weight / maxHeatmapWeight) * 260_000,
          getFillColor: (point) =>
            point.isCluster ? [255, 255, 255, 110] : [255, 255, 255, 60],
          getLineColor: (point) =>
            point.isCluster ? [255, 255, 255, 255] : [255, 255, 255, 210],
          radiusMinPixels: 12,
          radiusMaxPixels: 50,
          lineWidthMinPixels: 1.5,
          pickable: true,
          stroked: true,
        }),
        new TextLayer<ClusteredHeatmapPoint>({
          id: 'worldmap-heatmap-cluster-counts',
          data: clusteredHeatmapPoints.filter((p) => p.isCluster),
          getPosition: (point) => point.position,
          getText: (point) => String(point.pointCount),
          getSize: 11,
          getColor: [15, 23, 42, 255],
          getPixelOffset: [0, 0],
          fontWeight: 'bold',
        }),
        new TextLayer<ClusteredHeatmapPoint>({
          id: 'worldmap-heatmap-labels',
          data: clusteredHeatmapPoints.slice(0, 12),
          getPosition: (point) => point.position,
          getText: (point) => getLabelText(point),
          getSize: 11,
          getColor: [255, 255, 255, 235],
          getPixelOffset: [0, 22],
          background: true,
          getBackgroundColor: isDark ? [15, 23, 42, 190] : [15, 23, 42, 165],
          backgroundPadding: [5, 3],
        }),
      ];
    }

    const visibleArcs = getVisibleFlowArcs(
      mapData.flows,
      showFlowLines,
      selectedCountries,
      legendFilter
    );
    const selectedCountrySet = new Set(
      selectedCountries.map((country) => country.trim().toLowerCase())
    );
    const visibleCountryPoints = mapData.countryPoints.filter((point) =>
      point.category === 'Daxili' ? legendFilter.domestic : legendFilter.foreign
    );

    return [
      ...baseLayers,
      new ArcLayer<Flow>({
        id: 'worldmap-arcs',
        data: visibleArcs,
        visible: visibleArcs.length > 0,
        getSourcePosition: (flow) => flow.sourcePosition,
        getTargetPosition: (flow) => flow.targetPosition,
        getSourceColor: arcColor,
        getTargetColor: [16, 185, 129, 230],
        getWidth: (flow) => 1.5 + (flow.totalAmount / mapData.maxAmount) * 7,
        greatCircle: true,
        pickable: true,
      }),
      new ScatterplotLayer<Flow>({
        id: 'worldmap-domestic-flows',
        data: mapData.flows.filter((flow) => flow.isDomestic),
        visible: legendFilter.intraCountry,
        getPosition: (flow) => flow.targetPosition,
        getRadius: (flow) =>
          95_000 + Math.sqrt(flow.totalAmount / mapData.maxAmount) * 255_000,
        getFillColor: domesticColor,
        getLineColor: [255, 255, 255, 190],
        radiusMinPixels: 8,
        radiusMaxPixels: 26,
        lineWidthMinPixels: 1,
        stroked: true,
        pickable: true,
      }),
      new ScatterplotLayer<CountryPoint>({
        id: 'worldmap-country-points',
        data: visibleCountryPoints,
        getPosition: (point) => point.position,
        getRadius: (point) =>
          50_000 + Math.sqrt(point.totalAmount / mapData.maxCountryAmount) * 165_000,
        getFillColor: (point) =>
          point.category === 'Daxili' ? domesticPointColor : foreignPointColor,
        getLineColor: (point) =>
          selectedCountrySet.has(point.country.trim().toLowerCase())
            ? [250, 204, 21, 255]
            : [255, 255, 255, 240],
        getLineWidth: (point) =>
          selectedCountrySet.has(point.country.trim().toLowerCase()) ? 3 : 1,
        lineWidthUnits: 'pixels',
        radiusMinPixels: 5,
        radiusMaxPixels: 18,
        stroked: true,
        pickable: true,
        updateTriggers: {
          getLineColor: [selectedCountries],
          getLineWidth: [selectedCountries],
        },
        onClick: (info) => {
          const point = info.object as CountryPoint | undefined;
          if (point?.country) {
            setSelectedCountries((current) =>
              toggleCountrySelection(current, point.country)
            );
          }
        },
      }),
      new TextLayer<CountryPoint>({
        id: 'worldmap-labels',
        data: visibleCountryPoints.slice(0, 8),
        getPosition: (point) => point.position,
        getText: (point) => point.country,
        getSize: 12,
        getColor: isDark ? [226, 232, 240, 230] : [15, 23, 42, 230],
        getPixelOffset: (point) => (point.category === 'Daxili' ? [0, -20] : [0, 18]),
        background: true,
        getBackgroundColor: isDark ? [15, 23, 42, 185] : [255, 255, 255, 210],
        backgroundPadding: [6, 3],
      }),
    ];
  }, [
    baseMapStyle,
    heatmapPoints,
    clusteredHeatmapPoints,
    isDark,
    legendFilter,
    mapData,
    mapMode,
    maxHeatmapWeight,
    selectedCountries,
    showFlowLines,
  ]);

  const getTooltip = useCallback(
    ({ object }: { object?: unknown }) => {
      if (!object) return null;
      const item = object as Flow | CountryPoint | ClusteredHeatmapPoint;

      if ('sourceCountry' in item) {
        const avg = item.totalCount > 0 ? item.totalAmount / item.totalCount : 0;
        return {
          html: `<strong>${item.sourceCountry} → ${item.targetCountry}</strong><br/>${item.paymentSystem}<br/>Məbləğ: ${formatMetricValue(item.totalAmount, 'turnover', amountUnit)}<br/>Say: <span title="${formatCount(item.totalCount)}">${formatCountByUnit(item.totalCount, amountUnit)}</span><br/>Ortalama: ${formatMetricValue(avg, 'average', amountUnit)}`,
        };
      }

      if ('weight' in item) {
        const point = item as ClusteredHeatmapPoint;
        if (point.isCluster) {
          return {
            html: `
              <div style="padding: 4px; font-family: sans-serif;">
                <strong style="color: #06b6d4;">Qruplaşdırılmış Bölgə (${point.pointCount} ölkə)</strong><br/>
                <span style="color: #94a3b8; font-size: 11px;">${point.country}</span><br/>
                <div style="margin-top: 6px; border-top: 1px solid #334155; padding-top: 4px;">
                  <strong>Dəyər:</strong> ${formatMetricValue(point.weight, 'turnover', amountUnit)}<br/>
                  <strong>Əməliyyat:</strong> <span title="${formatCount(point.totalCount)}">${formatCountByUnit(point.totalCount, amountUnit)}</span>
                </div>
              </div>
            `,
          };
        }

        return {
          html: `<strong>${point.country}</strong><br/>İstilik xəritəsi dəyəri: ${formatMetricValue(point.weight, 'turnover', amountUnit)}<br/>Say: <span title="${formatCount(point.totalCount)}">${formatCountByUnit(point.totalCount, amountUnit)}</span>`,
        };
      }

      const avg = item.totalCount > 0 ? item.totalAmount / item.totalCount : 0;
      return {
        html: `<strong>${item.country}</strong><br/>${item.category}<br/>Məbləğ: ${formatMetricValue(item.totalAmount, 'turnover', amountUnit)}<br/>Say: <span title="${formatCount(item.totalCount)}">${formatCountByUnit(item.totalCount, amountUnit)}</span><br/>Ortalama: ${formatMetricValue(avg, 'average', amountUnit)}`,
      };
    },
    [amountUnit]
  );

  const panelClass = isDark
    ? 'border-slate-800 bg-slate-900/70 text-slate-100 shadow-black/20'
    : 'border-slate-200 bg-white text-slate-950 shadow-slate-200/70';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-500';
  const inputClass = [
    'h-10 w-full rounded-lg border px-3 text-sm outline-none ring-cyan-500/40 transition focus:ring-2',
    isDark
      ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500'
      : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400',
  ].join(' ');
  const outlineButtonClass = isDark
    ? 'border-slate-500 bg-slate-800/90 text-slate-100 hover:bg-slate-700 hover:text-white'
    : '';
  const selectStyles = useMemo<StylesConfig<SelectOption, false>>(
    () => ({
      control: (base, state) => ({
        ...base,
        minHeight: 40,
        borderRadius: 8,
        borderColor: state.isFocused ? '#06b6d4' : isDark ? '#334155' : '#e2e8f0',
        backgroundColor: isDark ? '#020617' : '#ffffff',
        boxShadow: state.isFocused ? '0 0 0 2px rgb(6 182 212 / 0.35)' : 'none',
        ':hover': {
          borderColor: state.isFocused ? '#06b6d4' : isDark ? '#475569' : '#cbd5e1',
        },
      }),
      input: (base) => ({
        ...base,
        color: isDark ? '#f8fafc' : '#0f172a',
      }),
      menu: (base) => ({
        ...base,
        zIndex: 80,
        border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
        backgroundColor: isDark ? '#020617' : '#ffffff',
        boxShadow: isDark
          ? '0 18px 40px rgb(0 0 0 / 0.35)'
          : '0 18px 40px rgb(15 23 42 / 0.12)',
      }),
      option: (base, state) => ({
        ...base,
        backgroundColor: state.isSelected
          ? '#0891b2'
          : state.isFocused
            ? isDark
              ? '#164e63'
              : '#ecfeff'
            : 'transparent',
        color: state.isSelected ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a',
      }),
      placeholder: (base) => ({
        ...base,
        color: isDark ? '#94a3b8' : '#64748b',
      }),
      singleValue: (base) => ({
        ...base,
        color: isDark ? '#f8fafc' : '#0f172a',
      }),
    }),
    [isDark]
  );
  const booleanSelectStyles = selectStyles as unknown as StylesConfig<
    BooleanOption,
    false
  >;
  const hasActiveFilters = Boolean(
    bankId ||
      sourceCountry ||
      sourceCountryCategory ||
      targetCountry ||
      targetCountryCategory ||
      paymentSystem ||
      isIssuing != null ||
      isAcquiring != null ||
      totalAmountFilter ||
      totalCountFilter ||
      sourceLatitudeFilter ||
      sourceLongitudeFilter ||
      targetLatitudeFilter ||
      targetLongitudeFilter ||
      startDate !== defaultRange.dateFrom ||
      endDate !== defaultRange.dateTo ||
      Object.values(extraFilters).some(Boolean)
  );
  const hasDraftFilters = Boolean(
    draftBankId ||
      draftSourceCountry ||
      draftSourceCountryCategory ||
      draftTargetCountry ||
      draftTargetCountryCategory ||
      draftPaymentSystem ||
      draftIsIssuing != null ||
      draftIsAcquiring != null ||
      draftTotalAmountFilter ||
      draftTotalCountFilter ||
      draftSourceLatitudeFilter ||
      draftSourceLongitudeFilter ||
      draftTargetLatitudeFilter ||
      draftTargetLongitudeFilter ||
      draftStartDate !== defaultRange.dateFrom ||
      draftEndDate !== defaultRange.dateTo ||
      Object.values(draftExtraFilters).some(Boolean)
  );
  const mapButtonClass = [
    'flex h-10 w-10 items-center justify-center rounded-lg border shadow-lg transition hover:scale-[1.03]',
    isDark
      ? 'border-slate-700 bg-slate-950/90 text-slate-100 hover:bg-slate-900'
      : 'border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50',
  ].join(' ');

  const resetFilters = () => {
    setBankId('');
    setSourceCountry('');
    setSourceCountryCategory('');
    setTargetCountry('');
    setTargetCountryCategory('');
    setPaymentSystem('');
    setIsIssuing(null);
    setIsAcquiring(null);
    setTotalAmountFilter('');
    setTotalCountFilter('');
    setSourceLatitudeFilter('');
    setSourceLongitudeFilter('');
    setTargetLatitudeFilter('');
    setTargetLongitudeFilter('');
    setStartDate(defaultRange.dateFrom);
    setEndDate(defaultRange.dateTo);
    setExtraFilters({});
    setDraftBankId('');
    setDraftSourceCountry('');
    setDraftSourceCountryCategory('');
    setDraftTargetCountry('');
    setDraftTargetCountryCategory('');
    setDraftPaymentSystem('');
    setDraftIsIssuing(null);
    setDraftIsAcquiring(null);
    setDraftTotalAmountFilter('');
    setDraftTotalCountFilter('');
    setDraftSourceLatitudeFilter('');
    setDraftSourceLongitudeFilter('');
    setDraftTargetLatitudeFilter('');
    setDraftTargetLongitudeFilter('');
    setDraftStartDate(defaultRange.dateFrom);
    setDraftEndDate(defaultRange.dateTo);
    setDraftExtraFilters({});
  };

  const applyDraftFilters = () => {
    const extraChanged = WORLD_EXTRA_FILTER_FIELDS.some(
      (f) => (draftExtraFilters[f.key] ?? '') !== (extraFilters[f.key] ?? '')
    );
    const hasChanges =
      draftBankId !== bankId ||
      draftSourceCountry !== sourceCountry ||
      draftSourceCountryCategory !== sourceCountryCategory ||
      draftTargetCountry !== targetCountry ||
      draftTargetCountryCategory !== targetCountryCategory ||
      draftPaymentSystem !== paymentSystem ||
      draftIsIssuing !== isIssuing ||
      draftIsAcquiring !== isAcquiring ||
      draftTotalAmountFilter !== totalAmountFilter ||
      draftTotalCountFilter !== totalCountFilter ||
      draftSourceLatitudeFilter !== sourceLatitudeFilter ||
      draftSourceLongitudeFilter !== sourceLongitudeFilter ||
      draftTargetLatitudeFilter !== targetLatitudeFilter ||
      draftTargetLongitudeFilter !== targetLongitudeFilter ||
      draftStartDate !== startDate ||
      draftEndDate !== endDate ||
      extraChanged;

    if (!hasChanges) {
      setFilterDrawerOpen(false);
      return;
    }

    setIsApplyingFilters(true);
    setHasStartedApplyFetch(false);
    setBankId(draftBankId);
    setSourceCountry(draftSourceCountry);
    setSourceCountryCategory(draftSourceCountryCategory);
    setTargetCountry(draftTargetCountry);
    setTargetCountryCategory(draftTargetCountryCategory);
    setPaymentSystem(draftPaymentSystem);
    setIsIssuing(draftIsIssuing);
    setIsAcquiring(draftIsAcquiring);
    setTotalAmountFilter(draftTotalAmountFilter);
    setTotalCountFilter(draftTotalCountFilter);
    setSourceLatitudeFilter(draftSourceLatitudeFilter);
    setSourceLongitudeFilter(draftSourceLongitudeFilter);
    setTargetLatitudeFilter(draftTargetLatitudeFilter);
    setTargetLongitudeFilter(draftTargetLongitudeFilter);
    setStartDate(draftStartDate);
    setEndDate(draftEndDate);
    setExtraFilters(draftExtraFilters);
    setFilterDrawerOpen(false);
  };

  return (
    <div className="space-y-5 pt-2 pb-2 pl-2 pr-4 sm:pt-3 sm:pb-3 sm:pl-3 sm:pr-6">
      <DataPageHeader
        eyebrow="Qlobal əməliyyatlar"
        title="Dünya xəritəsi"
        description="Ölkələr, banklar və ödəniş sistemləri üzrə beynəlxalq əməliyyat axını."
        icon={Globe2}
        tone="cyan"
      />
      {isLoading && <PageLoading />}
      {isError && <PageError />}
      {!isLoading && !isError && (
        <>
          {isApplyingFilters && (
            <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/18 backdrop-blur-[1px]">
              <div
                className={[
                  'flex items-center gap-3 rounded-xl border px-4 py-3 shadow-xl',
                  isDark
                    ? 'border-slate-700 bg-slate-950/95 text-slate-100'
                    : 'border-slate-200 bg-white/95 text-slate-900',
                ].join(' ')}
              >
                <LoadingSpinner
                  size="md"
                  className={isDark ? 'text-cyan-300' : 'text-cyan-600'}
                />
                <span className="text-sm font-medium">Filterlər tətbiq olunur...</span>
              </div>
            </div>
          )}

          <div
            aria-hidden={!filterDrawerOpen}
            className="fixed inset-0 z-[110] h-dvh transition pointer-events-none"
          >
            <button
              aria-label="Filter panelini bağla"
              className={[
                'absolute inset-0 bg-slate-950/40 transition-opacity',
                filterDrawerOpen
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none',
              ].join(' ')}
              onClick={() => setFilterDrawerOpen(false)}
              type="button"
            />
            <aside
              aria-label="Filterlər"
              className={[
                'fixed bottom-0 right-0 top-0 flex h-dvh min-h-dvh w-full max-w-[420px] flex-col border-l shadow-2xl transition-transform duration-300 ease-out pointer-events-auto',
                filterDrawerOpen ? 'translate-x-0' : 'translate-x-full',
                isDark
                  ? 'border-slate-800 bg-slate-950 text-slate-100'
                  : 'border-slate-200 bg-white text-slate-950',
              ].join(' ')}
            >
              <button
                aria-expanded={filterDrawerOpen}
                aria-label={
                  filterDrawerOpen ? 'Filter panelini bağla' : 'Filter panelini aç'
                }
                className={[
                  'absolute right-full bottom-32 z-[90] -rotate-90 origin-center flex h-8 items-center gap-1.5 rounded-t-md border-x border-t px-3.5 text-[10px] font-bold uppercase tracking-wider shadow-2xl transition-all duration-300 pointer-events-auto',
                  filterDrawerOpen
                    ? 'translate-x-[calc(50%-16px)]'
                    : 'translate-x-[calc(50%-28px)]',
                  isDark
                    ? 'border-cyan-500/30 bg-slate-950/95 text-cyan-400 hover:text-cyan-300 hover:bg-slate-900'
                    : 'border-cyan-200 bg-white/95 text-cyan-600 hover:text-cyan-700 hover:bg-cyan-50',
                ].join(' ')}
                onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
                type="button"
              >
                {filterDrawerOpen ? (
                  <ChevronRight className="h-3.5 w-3.5 rotate-90 text-cyan-500" />
                ) : (
                  <ChevronLeft className="h-3.5 w-3.5 rotate-90 text-cyan-500" />
                )}
                <span>Filterlər</span>
                <Filter className="h-3 w-3 text-cyan-500" />
                {hasActiveFilters && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-cyan-500 animate-pulse"
                    aria-hidden="true"
                  />
                )}
              </button>
              <div
                className={[
                  'flex items-start justify-between gap-3 border-b p-4',
                  isDark ? 'border-slate-800' : 'border-slate-200',
                ].join(' ')}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-500">
                    <Filter className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-semibold">Filterlər</h2>
                    <p className={['text-sm', mutedText].join(' ')}>
                      Dünya xəritəsi məlumatlarını süzün.
                    </p>
                  </div>
                </div>
                <button
                  aria-label="Filter panelini bağla"
                  className={[
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition',
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                  ].join(' ')}
                  onClick={() => setFilterDrawerOpen(false)}
                  type="button"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <div className="grid gap-3">
                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>{AZ_I18N.worldmap.bankTarget}</span>
                    <Select
                      inputId="worldmap-filter-bank"
                      isClearable
                      isLoading={worldExtraLoading}
                      noOptionsMessage={() => 'Bank tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftBankId(option?.value ?? '')
                      }
                      options={bankOptions}
                      placeholder="Bütün banklar"
                      styles={selectStyles}
                      value={selectedBank}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Mənbə ölkə</span>
                    <Select
                      inputId="worldmap-filter-source-country"
                      isClearable
                      noOptionsMessage={() => 'Ölkə tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftSourceCountry(option?.value ?? '')
                      }
                      options={sourceCountryOptions}
                      placeholder="Bütün mənbələr"
                      styles={selectStyles}
                      value={selectedSourceCountry}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Hədəf ölkə</span>
                    <Select
                      inputId="worldmap-filter-target-country"
                      isClearable
                      noOptionsMessage={() => 'Ölkə tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftTargetCountry(option?.value ?? '')
                      }
                      options={targetCountryOptions}
                      placeholder="Bütün hədəflər"
                      styles={selectStyles}
                      value={selectedTargetCountry}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Ödəniş sistemi</span>
                    <Select
                      inputId="worldmap-filter-payment-system"
                      isClearable
                      noOptionsMessage={() => 'Sistem tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftPaymentSystem(option?.value ?? '')
                      }
                      options={paymentSystemOptions}
                      placeholder="Bütün sistemlər"
                      styles={selectStyles}
                      value={selectedPaymentSystem}
                    />
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Emitent</span>
                      <Select
                        inputId="worldmap-filter-issuing"
                        isClearable
                        onChange={(option: SingleValue<BooleanOption>) =>
                          setDraftIsIssuing(option?.value ?? null)
                        }
                        options={FLAG_OPTIONS}
                        placeholder="Hamısı"
                        styles={booleanSelectStyles}
                        value={selectedIsIssuing}
                      />
                    </label>

                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Ekvayrinq</span>
                      <Select
                        inputId="worldmap-filter-acquiring"
                        isClearable
                        onChange={(option: SingleValue<BooleanOption>) =>
                          setDraftIsAcquiring(option?.value ?? null)
                        }
                        options={FLAG_OPTIONS}
                        placeholder="Hamısı"
                        styles={booleanSelectStyles}
                        value={selectedIsAcquiring}
                      />
                    </label>
                  </div>

                  <DateRangePresets
                    accent="cyan"
                    dateFrom={draftStartDate}
                    dateTo={draftEndDate}
                    onSelect={({ dateFrom, dateTo }) => {
                      setDraftStartDate(dateFrom);
                      setDraftEndDate(dateTo);
                    }}
                  />

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Başlanğıc tarix</span>
                    <DateInput
                      className={inputClass}
                      value={draftStartDate}
                      onChange={setDraftStartDate}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Bitmə tarixi</span>
                    <DateInput
                      className={inputClass}
                      value={draftEndDate}
                      onChange={setDraftEndDate}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Mənbə kateqoriyası</span>
                    <Select
                      inputId="worldmap-filter-source-category"
                      isClearable
                      noOptionsMessage={() => 'Kateqoriya tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftSourceCountryCategory(option?.value ?? '')
                      }
                      options={sourceCountryCategoryOptions}
                      placeholder="Bütün kateqoriyalar"
                      styles={selectStyles}
                      value={selectedSourceCountryCategory}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Hədəf kateqoriyası</span>
                    <Select
                      inputId="worldmap-filter-target-category"
                      isClearable
                      noOptionsMessage={() => 'Kateqoriya tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftTargetCountryCategory(option?.value ?? '')
                      }
                      options={targetCountryCategoryOptions}
                      placeholder="Bütün kateqoriyalar"
                      styles={selectStyles}
                      value={selectedTargetCountryCategory}
                    />
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Məbləğ</span>
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="Məs: 1000"
                        value={draftTotalAmountFilter}
                        onChange={(event) =>
                          setDraftTotalAmountFilter(event.target.value)
                        }
                      />
                    </label>

                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Say</span>
                      <input
                        className={inputClass}
                        inputMode="numeric"
                        placeholder="Məs: 25"
                        value={draftTotalCountFilter}
                        onChange={(event) => setDraftTotalCountFilter(event.target.value)}
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Mənbə enliyi</span>
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="Latitude"
                        value={draftSourceLatitudeFilter}
                        onChange={(event) =>
                          setDraftSourceLatitudeFilter(event.target.value)
                        }
                      />
                    </label>

                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Mənbə uzunluğu</span>
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="Longitude"
                        value={draftSourceLongitudeFilter}
                        onChange={(event) =>
                          setDraftSourceLongitudeFilter(event.target.value)
                        }
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Hədəf enliyi</span>
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="Latitude"
                        value={draftTargetLatitudeFilter}
                        onChange={(event) =>
                          setDraftTargetLatitudeFilter(event.target.value)
                        }
                      />
                    </label>

                    <label className="space-y-1.5 text-sm font-medium">
                      <span className={mutedText}>Hədəf uzunluğu</span>
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="Longitude"
                        value={draftTargetLongitudeFilter}
                        onChange={(event) =>
                          setDraftTargetLongitudeFilter(event.target.value)
                        }
                      />
                    </label>
                  </div>

                  {WORLD_EXTRA_FILTER_FIELDS.map((field) => {
                    const options = worldExtraFieldOptions[field.key] ?? [];
                    const currentValue = draftExtraFilters[field.key] ?? '';
                    const selected =
                      options.find((opt) => opt.value === currentValue) ?? null;
                    return (
                      <label key={field.key} className="space-y-1.5 text-sm font-medium">
                        <span className={mutedText}>{field.label}</span>
                        <Select
                          inputId={`worldmap-filter-${field.key}`}
                          isClearable
                          isLoading={worldExtraLoading}
                          noOptionsMessage={() => 'Məlumat tapılmadı'}
                          onChange={(option: SingleValue<SelectOption>) =>
                            setDraftExtraFilters((prev) => ({
                              ...prev,
                              [field.key]: option?.value ?? '',
                            }))
                          }
                          options={options}
                          placeholder={field.placeholder}
                          styles={selectStyles}
                          value={selected}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div
                className={[
                  'flex items-center justify-between gap-3 border-t p-4',
                  isDark ? 'border-slate-800' : 'border-slate-200',
                ].join(' ')}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={outlineButtonClass}
                  disabled={(!hasDraftFilters && !hasActiveFilters) || isFetching}
                  onClick={resetFilters}
                >
                  <RotateCcw className="h-4 w-4" />
                  Təmizlə
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-cyan-600 text-white hover:bg-cyan-700"
                  onClick={applyDraftFilters}
                  disabled={isFetching}
                >
                  Təsdiq et
                </Button>
              </div>
            </aside>
          </div>

          <div
            className={[
              'flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 shadow-sm',
              panelClass,
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center gap-6">
              <div className="space-y-1.5">
                <span className={['block text-xs font-medium', mutedText].join(' ')}>
                  Kateqoriya
                </span>
                <div className="inline-flex rounded-lg border border-slate-500/20 p-1">
                  {METRIC_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setMetric(opt.value)}
                      className={[
                        'rounded-md px-3 py-1.5 text-xs font-semibold transition',
                        metric === opt.value
                          ? 'bg-cyan-600 text-white shadow'
                          : isDark
                            ? 'text-slate-300 hover:bg-slate-800'
                            : 'text-slate-700 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className={['block text-xs font-medium', mutedText].join(' ')}>
                  Məbləğ vahidi
                </span>
                <div className="inline-flex rounded-lg border border-slate-500/20 p-1">
                  {AMOUNT_UNIT_OPTIONS.map((unit) => (
                    <button
                      key={unit.value}
                      type="button"
                      aria-pressed={amountUnit === unit.value}
                      onClick={() => setAmountUnit(unit.value)}
                      className={[
                        'rounded-md px-3 py-1.5 text-xs font-semibold transition',
                        amountUnit === unit.value
                          ? 'bg-cyan-600 text-white shadow'
                          : isDark
                            ? 'text-slate-300 hover:bg-slate-800'
                            : 'text-slate-700 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      {unit.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label={metric === 'average' ? 'Ortalama məbləğ' : 'Ümumi məbləğ'}
              value={
                metric === 'average'
                  ? formatMetricValue(
                      resolvedTotalOperations > 0
                        ? resolvedTotalAmount / resolvedTotalOperations
                        : 0,
                      'average',
                      amountUnit
                    )
                  : formatMetricValue(resolvedTotalAmount, 'turnover', amountUnit)
              }
              title={
                metric === 'average'
                  ? formatExactAmount(
                      resolvedTotalOperations > 0
                        ? resolvedTotalAmount / resolvedTotalOperations
                        : 0
                    )
                  : formatExactAmount(resolvedTotalAmount)
              }
            />
            <StatCard
              label="Əməliyyat sayı"
              value={formatCountByUnit(resolvedTotalOperations, amountUnit)}
              title={formatCount(resolvedTotalOperations)}
            />
            <StatCard
              label={AZ_I18N.worldmap.averageAmount}
              value={
                averageAmount == null
                  ? '—'
                  : formatMetricValue(averageAmount, 'average', amountUnit)
              }
              title={
                averageAmount == null ? '—' : formatExactAmount(averageAmount)
              }
            />
          </div>

          <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div
              className={[
                'overflow-hidden rounded-xl border shadow-lg',
                isDark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-slate-50',
              ].join(' ')}
            >
              <div className="space-y-3 border-b border-white/10 px-4 py-3">
                <div>
                  <h2
                    className={[
                      'text-base font-semibold',
                      isDark ? 'text-white' : 'text-slate-950',
                    ].join(' ')}
                  >
                    Ölkələrarası axınlar
                  </h2>
                  <p className={['mt-1 text-sm', mutedText].join(' ')}>
                    {mapMode === 'flow'
                      ? showFlowLines || selectedCountries.length > 0
                        ? AZ_I18N.worldmap.flowHintVisible
                        : AZ_I18N.worldmap.flowHintHidden
                      : 'İstilik xəritəsinin rəngi və sıxlığı ölkələr üzrə əməliyyat həcmini göstərir.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    className={[
                      'flex rounded-lg border p-1 text-xs font-semibold',
                      isDark
                        ? 'border-slate-800 bg-slate-950/70'
                        : 'border-slate-200 bg-slate-100',
                    ].join(' ')}
                  >
                    {[
                      { label: 'Axınlar', value: 'flow' as const },
                      { label: 'İstilik xəritəsi', value: 'heatmap' as const },
                    ].map((item) => (
                      <button
                        key={item.value}
                        className={[
                          'rounded-md px-3 py-1.5 transition',
                          mapMode === item.value
                            ? 'bg-cyan-500 text-white shadow-sm'
                            : isDark
                              ? 'text-slate-300 hover:text-white'
                              : 'text-slate-600 hover:text-slate-950',
                        ].join(' ')}
                        onClick={() => setMapMode(item.value)}
                        type="button"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                ref={mapContainerRef}
                className={[
                  'relative',
                  isFullscreen
                    ? 'h-screen min-h-screen w-screen'
                    : 'h-[520px] min-h-[420px]',
                  isDark
                    ? 'bg-[radial-gradient(circle_at_50%_40%,rgba(8,145,178,0.18),rgba(2,6,23,0.98)_58%)]'
                    : 'bg-[radial-gradient(circle_at_50%_40%,rgba(186,230,253,0.7),rgba(248,250,252,1)_62%)]',
                ].join(' ')}
              >
                <div className="absolute right-4 top-4 z-10 flex flex-col gap-2">
                  <button
                    aria-label="Xəritəni yaxınlaşdır"
                    className={mapButtonClass}
                    onClick={() => changeZoom(0.45)}
                    title="Yaxınlaşdır"
                    type="button"
                  >
                    <ZoomIn className="h-5 w-5" />
                  </button>
                  <button
                    aria-label="Xəritəni uzaqlaşdır"
                    className={mapButtonClass}
                    onClick={() => changeZoom(-0.45)}
                    title="Uzaqlaşdır"
                    type="button"
                  >
                    <ZoomOut className="h-5 w-5" />
                  </button>
                  <button
                    aria-label={
                      isFullscreen ? 'Tam ekran rejimindən çıx' : 'Tam ekran et'
                    }
                    className={mapButtonClass}
                    onClick={() => void toggleFullscreen()}
                    title={isFullscreen ? 'Tam ekrandan çıx' : 'Tam ekran'}
                    type="button"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-5 w-5" />
                    ) : (
                      <Maximize2 className="h-5 w-5" />
                    )}
                  </button>
                </div>
                <div
                  className={[
                    'group absolute left-4 top-4 z-10 flex h-10 max-w-[calc(100%-5.5rem)] items-center overflow-hidden rounded-lg border text-xs font-semibold shadow-lg backdrop-blur transition-all duration-200 hover:w-[315px] focus-within:w-[315px] sm:w-10',
                    isDark
                      ? 'border-slate-700 bg-slate-950/90'
                      : 'border-slate-200 bg-white/95',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-md',
                      isDark ? 'text-slate-300' : 'text-slate-500',
                    ].join(' ')}
                  >
                    <Layers className="h-4 w-4" />
                  </span>
                  <div className="flex w-[270px] shrink-0 items-center gap-1 pr-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                    {BASE_MAP_OPTIONS.map((item) => (
                      <button
                        key={item.value}
                        className={[
                          'rounded-md px-2.5 py-1.5 transition',
                          baseMapStyle === item.value
                            ? 'bg-cyan-500 text-white shadow-sm'
                            : isDark
                              ? 'text-slate-300 hover:text-white'
                              : 'text-slate-600 hover:text-slate-950',
                        ].join(' ')}
                        onClick={() => setBaseMapStyle(item.value)}
                        type="button"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                {mapMode === 'heatmap' && (isHeatmapFetching || isHeatmapError) && (
                  <div
                    className={[
                      'absolute left-4 top-16 z-10 rounded-lg border px-3 py-2 text-xs font-semibold shadow-lg',
                      isHeatmapError
                        ? 'border-red-500/30 bg-red-500/15 text-red-300'
                        : isDark
                          ? 'border-slate-700 bg-slate-950/90 text-slate-200'
                          : 'border-slate-200 bg-white/95 text-slate-700',
                    ].join(' ')}
                  >
                    {isHeatmapError
                      ? 'İstilik xəritəsi yüklənmədi'
                      : 'İstilik xəritəsi yüklənir...'}
                  </div>
                )}
                <div
                  className={[
                    'absolute bottom-4 right-4 z-10 flex max-w-[calc(100%-2rem)] flex-wrap items-center justify-end gap-2 rounded-lg border px-3 py-2 text-xs font-medium shadow-lg backdrop-blur',
                    isDark
                      ? 'border-slate-700 bg-slate-950/90'
                      : 'border-slate-200 bg-white/95',
                  ].join(' ')}
                >
                  {mapMode === 'flow' ? (
                    <>
                      <button
                        type="button"
                        aria-pressed={showFlowLines}
                        onClick={() => setShowFlowLines((current) => !current)}
                        className={[
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition',
                          showFlowLines
                            ? 'border-cyan-500 bg-cyan-500 text-white shadow-sm'
                            : isDark
                              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/60 hover:text-white'
                              : 'border-slate-300 bg-slate-100 text-slate-700 hover:border-cyan-500/60 hover:text-slate-950',
                        ].join(' ')}
                      >
                        {showFlowLines ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        {showFlowLines
                          ? AZ_I18N.worldmap.hideFlowLines
                          : AZ_I18N.worldmap.showFlowLines}
                      </button>

                      {selectedCountries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedCountries([])}
                          className={[
                            'inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold transition',
                            isDark
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                              : 'border-amber-400 bg-amber-50 text-amber-700 hover:bg-amber-100',
                          ].join(' ')}
                        >
                          <X className="h-3.5 w-3.5" />
                          {AZ_I18N.worldmap.clearSelection} ({selectedCountries.length})
                        </button>
                      )}

                      <button
                        type="button"
                        aria-pressed={legendFilter.foreign}
                        onClick={() =>
                          setLegendFilter((prev) => ({ ...prev, foreign: !prev.foreign }))
                        }
                        className={[
                          'rounded-full bg-cyan-500/15 px-3 py-1 text-cyan-500 transition',
                          legendFilter.foreign ? '' : 'opacity-40 line-through',
                        ].join(' ')}
                      >
                        {AZ_I18N.worldmap.legendForeign}
                      </button>
                      <button
                        type="button"
                        aria-pressed={legendFilter.domestic}
                        onClick={() =>
                          setLegendFilter((prev) => ({
                            ...prev,
                            domestic: !prev.domestic,
                          }))
                        }
                        className={[
                          'rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-500 transition',
                          legendFilter.domestic ? '' : 'opacity-40 line-through',
                        ].join(' ')}
                      >
                        {AZ_I18N.worldmap.legendDomestic}
                      </button>
                      <button
                        type="button"
                        aria-pressed={legendFilter.intraCountry}
                        onClick={() =>
                          setLegendFilter((prev) => ({
                            ...prev,
                            intraCountry: !prev.intraCountry,
                          }))
                        }
                        className={[
                          'rounded-full bg-amber-500/15 px-3 py-1 text-amber-500 transition',
                          legendFilter.intraCountry ? '' : 'opacity-40 line-through',
                        ].join(' ')}
                      >
                        {AZ_I18N.worldmap.legendIntraCountry}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="rounded-full bg-cyan-500/15 px-3 py-1 text-cyan-500">
                        Aşağı
                      </span>
                      <span className="rounded-full bg-amber-500/15 px-3 py-1 text-amber-500">
                        Orta
                      </span>
                      <span className="rounded-full bg-red-500/15 px-3 py-1 text-red-500">
                        Yüksək
                      </span>
                    </>
                  )}
                </div>
                <div
                  className={[
                    'absolute inset-0',
                    isDark ? 'opacity-25' : 'opacity-45',
                  ].join(' ')}
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
                    backgroundSize: '64px 64px',
                    color: isDark ? '#38bdf8' : '#94a3b8',
                  }}
                />
                <DeckGL
                  controller
                  getTooltip={getTooltip}
                  layers={deckLayers}
                  onViewStateChange={handleViewStateChange}
                  style={{
                    bottom: '0',
                    left: '0',
                    position: 'absolute',
                    right: '0',
                    top: '0',
                  }}
                  viewState={viewState}
                />
              </div>
            </div>

            <aside className="space-y-5">
              <div className={['rounded-xl border p-4 shadow-lg', panelClass].join(' ')}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-500">
                    <ArrowRightLeft className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">Ən çox istifadə olunan marşrutlar</h3>
                    <p className={['text-sm', mutedText].join(' ')}>
                      Ümumiləşdirilmiş axınlar
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-3">
                  {topRoutes.map((flow) => {
                    const val = getItemMetric(flow, metric);
                    return (
                      <div key={flow.id}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-medium">
                            {flow.sourceCountry} {'→'} {flow.targetCountry}
                          </span>
                          <span
                            title={formatMapMetricExact(val, metric)}
                            className="shrink-0 tabular-nums"
                          >
                            {formatMetricValue(val, metric, amountUnit)}
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-500/15">
                          <div
                            className="h-full rounded-full bg-cyan-500"
                            style={{
                              width: `${Math.max(6, (val / topRoutesMaxVal) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={['rounded-xl border p-4 shadow-lg', panelClass].join(' ')}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                    <BadgeDollarSign className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">Ödəniş sistemləri</h3>
                    <p className={['text-sm', mutedText].join(' ')}>
                      Məbləğ üzrə paylanma
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-3">
                  {sortedPaymentSummary.map((payment) => (
                      <div
                        key={payment.name}
                        className={[
                          'rounded-lg border px-3 py-2',
                          isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-100',
                        ].join(' ')}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm font-semibold">{payment.name}</span>
                          <span
                            title={formatMapMetricExact(
                              getItemMetric(payment, metric),
                              metric
                            )}
                            className="text-sm tabular-nums"
                          >
                            {formatMetricValue(
                              getItemMetric(payment, metric),
                              metric,
                              amountUnit
                            )}
                          </span>
                        </div>
                        <p
                          title={formatCount(payment.totalCount)}
                          className={['mt-1 text-xs', mutedText].join(' ')}
                        >
                          {formatCountByUnit(payment.totalCount, amountUnit)} əməliyyat
                        </p>
                      </div>
                    ))}
                </div>
              </div>

              <div className={['rounded-xl border p-4 shadow-lg', panelClass].join(' ')}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
                    <Landmark className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">Seqment</h3>
                    <p className={['text-sm', mutedText].join(' ')}>
                      {formatNumber(foreignFlows)} xarici qeyd,{' '}
                      {formatNumber(Math.max(rows.length - foreignFlows, 0))} daxili qeyd
                    </p>
                  </div>
                </div>
              </div>
            </aside>
          </section>
        </>
      )}
    </div>
  );
};

export default WorldmapPage;
