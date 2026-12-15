import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  Filter,
  Landmark,
  PieChart as PieChartIcon,
  RotateCcw,
  Trophy,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import Select, { type SingleValue, type StylesConfig } from 'react-select';

import { getLast12CompletedMonthsRange } from '@/utils/default-date-range';
import { Button, DateInput, DateRangePresets } from '@/components';
import { useGetGeneralBanksQuery } from '@/services/general.service';
import { useGetMarketbenchmarkFilterQuery } from '@/services/marketbenchmark.service';
import type { MarketBenchmarkItem } from '@/types/marketbenchmark.type';
import { useShellTheme } from '@/widgets/app-shell/shell-theme-context';

import {
  DataPageHeader,
  formatAmount,
  formatNumber,
  PageError,
  PageLoading,
  StatCard,
} from '../_data-page-ui';

type SummaryItem = {
  label: string;
  amount: number;
  count: number;
  cards: number;
  marketShare: number;
  cardShare: number;
};

type ChartItem = SummaryItem & {
  name: string;
  value: number;
};

type BenchmarkScatterPoint = {
  bank: string;
  region: string;
  brand: string;
  marketShare: number;
  cardShare: number;
  amount: number;
};

type SelectOption = {
  id?: string;
  label: string;
  value: string;
};

const CHART_COLORS = ['#2563eb', '#10b981', '#06b6d4', '#f59e0b', '#ef4444', '#8b5cf6'];

function formatPercent(value: number | null | undefined) {
  return `${formatAmount(value)}%`;
}

function formatShortAmount(value: number) {
  if (value >= 1_000_000_000) return `${formatAmount(value / 1_000_000_000)} mlrd`;
  if (value >= 1_000_000) return `${formatAmount(value / 1_000_000)} mln`;
  if (value >= 1_000) return `${formatAmount(value / 1_000)} min`;
  return formatAmount(value);
}

function cleanBrand(value: string | null) {
  if (!value) return 'Naməlum';
  const [, product] = value.split(':');
  return (product || value).trim() || 'Naməlum';
}

function cleanOptionValue(value: string | null | undefined) {
  return value?.trim() ?? '';
}

function toUniqueOptions(values: Array<string | null | undefined>, selectedValue = '') {
  const map = new Map<string, SelectOption>();

  values.forEach((value) => {
    const cleanValue = cleanOptionValue(value);
    if (cleanValue) map.set(cleanValue, { label: cleanValue, value: cleanValue });
  });

  if (selectedValue && !map.has(selectedValue)) {
    map.set(selectedValue, { label: selectedValue, value: selectedValue });
  }

  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'az'));
}

function mergeSelectOptions(current: SelectOption[], incoming: SelectOption[]) {
  const map = new Map<string, SelectOption>();

  current.forEach((option) => map.set(option.value, option));
  incoming.forEach((option) => map.set(option.value, option));

  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'az'));
}

function ensureSelectedOption(options: SelectOption[], selectedValue: string) {
  if (!selectedValue || options.some((option) => option.value === selectedValue)) {
    return options;
  }

  return mergeSelectOptions(options, [{ label: selectedValue, value: selectedValue }]);
}

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function groupRows(
  rows: MarketBenchmarkItem[],
  getLabel: (row: MarketBenchmarkItem) => string
) {
  const map = new Map<
    string,
    SummaryItem & { marketAmountSum: number; marketCardsSum: number }
  >();

  rows.forEach((row) => {
    const label = getLabel(row);
    const current = map.get(label);

    if (current) {
      current.amount += row.bankTransAmount;
      current.count += row.bankTransCount;
      current.cards += row.bankCardCount;
      current.marketAmountSum += row.marketTotalAmount;
      current.marketCardsSum += row.marketTotalCards;
      return;
    }

    map.set(label, {
      label,
      amount: row.bankTransAmount,
      count: row.bankTransCount,
      cards: row.bankCardCount,
      marketAmountSum: row.marketTotalAmount,
      marketCardsSum: row.marketTotalCards,
      marketShare: 0,
      cardShare: 0,
    });
  });

  const items = Array.from(map.values());
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const totalCards = items.reduce((sum, item) => sum + item.cards, 0);

  return items
    .map((item) => ({
      label: item.label,
      amount: item.amount,
      count: item.count,
      cards: item.cards,
      marketShare:
        totalAmount > 0 ? Math.min(100, (item.amount / totalAmount) * 100) : 0,
      cardShare:
        totalCards > 0 ? Math.min(100, (item.cards / totalCards) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

function toChartItems(items: SummaryItem[]): ChartItem[] {
  return items.map((item) => ({
    ...item,
    name: item.label,
    value: item.amount,
  }));
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartItem }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 shadow-xl">
      <p className="font-semibold">{item.name}</p>
      <p className="mt-1">Məbləğ: {formatAmount(item.amount)}</p>
      <p>Bazar payı: {formatPercent(item.marketShare)}</p>
      <p>Kart payı: {formatPercent(item.cardShare)}</p>
    </div>
  );
}

function ScatterTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: BenchmarkScatterPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 shadow-xl">
      <p className="font-semibold">{item.bank}</p>
      <p className="mt-1">{item.region}</p>
      <p>{item.brand}</p>
      <p className="mt-1">Bazar payı: {formatPercent(item.marketShare)}</p>
      <p>Kart payı: {formatPercent(item.cardShare)}</p>
      <p>Məbləğ: {formatAmount(item.amount)}</p>
    </div>
  );
}

function BenchmarkPanel({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: typeof BarChart3;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const isDark = useShellTheme();

  return (
    <section
      className={[
        'rounded-xl border p-4 shadow-lg',
        isDark
          ? 'border-slate-800 bg-slate-900/70 text-slate-100 shadow-black/20'
          : 'border-slate-200 bg-white text-slate-950 shadow-slate-200/70',
      ].join(' ')}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/15 text-blue-500">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p
            className={['text-sm', isDark ? 'text-slate-300' : 'text-slate-500'].join(
              ' '
            )}
          >
            {subtitle}
          </p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DonutChart({ data }: { data: ChartItem[] }) {
  const isDark = useShellTheme();
  const chartData = data.slice(0, 6);

  return (
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              cx="50%"
              cy="50%"
              data={chartData}
              dataKey="value"
              innerRadius={58}
              outerRadius={86}
              paddingAngle={3}
              stroke="none"
            >
              {chartData.map((item, index) => (
                <Cell key={item.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="space-y-3 self-center">
        {chartData.map((item, index) => (
          <div
            key={item.name}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
              />
              <span className="truncate">{item.name}</span>
            </span>
            <span
              className={[
                'shrink-0 tabular-nums',
                isDark ? 'text-slate-300' : 'text-slate-600',
              ].join(' ')}
            >
              {formatShortAmount(item.amount)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HorizontalAmountChart({ data, color }: { data: ChartItem[]; color: string }) {
  const isDark = useShellTheme();
  const chartData = data.slice(0, 7);

  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 24 }}>
          <CartesianGrid
            horizontal={false}
            stroke={isDark ? '#1e293b' : '#e2e8f0'}
            strokeDasharray="3 3"
          />
          <XAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
            type="number"
          />
          <YAxis
            axisLine={false}
            dataKey="name"
            tickLine={false}
            tick={{ fill: isDark ? '#cbd5e1' : '#475569', fontSize: 11 }}
            type="category"
            width={92}
          />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
          />
          <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ShareScatterChart({ data }: { data: BenchmarkScatterPoint[] }) {
  const isDark = useShellTheme();

  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ bottom: 12, left: 4, right: 16, top: 12 }}>
          <CartesianGrid stroke={isDark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" />
          <XAxis
            dataKey="marketShare"
            name="Bazar payı"
            tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
            tickLine={false}
            type="number"
            unit="%"
          />
          <YAxis
            dataKey="cardShare"
            name="Kart payı"
            tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
            tickLine={false}
            type="number"
            unit="%"
          />
          <ZAxis dataKey="amount" range={[70, 520]} />
          <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: '3 3' }} />
          <Scatter data={data} fill="#2563eb" fillOpacity={0.78} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

const MarketBenchmarkPage: React.FC = () => {
  const isDark = useShellTheme();
  const defaultRange = useMemo(() => getLast12CompletedMonthsRange(), []);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [bankName, setBankName] = useState('');
  const [regionNameClean, setRegionNameClean] = useState('');
  const [cardBrandName, setCardBrandName] = useState('');
  const [productType, setProductType] = useState('');
  const [startDate, setStartDate] = useState(defaultRange.dateFrom);
  const [endDate, setEndDate] = useState(defaultRange.dateTo);
  const [draftBankName, setDraftBankName] = useState('');
  const [draftRegionNameClean, setDraftRegionNameClean] = useState('');
  const [draftCardBrandName, setDraftCardBrandName] = useState('');
  const [draftProductType, setDraftProductType] = useState('');
  const [draftStartDate, setDraftStartDate] = useState(defaultRange.dateFrom);
  const [draftEndDate, setDraftEndDate] = useState(defaultRange.dateTo);

  useEffect(() => {
    if (filterDrawerOpen) {
      setDraftBankName(bankName);
      setDraftRegionNameClean(regionNameClean);
      setDraftCardBrandName(cardBrandName);
      setDraftProductType(productType);
      setDraftStartDate(startDate);
      setDraftEndDate(endDate);
    }
  }, [
    filterDrawerOpen,
    bankName,
    regionNameClean,
    cardBrandName,
    productType,
    startDate,
    endDate,
  ]);

  const [regionOptionCache, setRegionOptionCache] = useState<SelectOption[]>([]);
  const [brandOptionCache, setBrandOptionCache] = useState<SelectOption[]>([]);
  const [productOptionCache, setProductOptionCache] = useState<SelectOption[]>([]);
  const { data: banks = [], isLoading: banksLoading } = useGetGeneralBanksQuery();
  const { data, isLoading, isError } = useGetMarketbenchmarkFilterQuery({
    ...(bankName ? { BankName: bankName } : {}),
    ...(regionNameClean ? { RegionNameClean: regionNameClean } : {}),
    ...(cardBrandName ? { CardBrandName: cardBrandName } : {}),
    ...(productType ? { ProductType: productType } : {}),
    ...(startDate ? { StartDate: startDate } : {}),
    ...(endDate ? { EndDate: endDate } : {}),
  });
  const rows = useMemo(() => data?.items ?? [], [data?.items]);

  useEffect(() => {
    setRegionOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.regionNameClean)))
    );
    setBrandOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.cardBrandName)))
    );
    setProductOptionCache((current) =>
      mergeSelectOptions(current, toUniqueOptions(rows.map((row) => row.productType)))
    );
  }, [rows]);

  const topBanks = useMemo(
    () => groupRows(rows, (row) => row.bankName ?? 'Naməlum bank'),
    [rows]
  );
  const topRegions = useMemo(
    () => groupRows(rows, (row) => row.regionNameClean ?? 'Naməlum region'),
    [rows]
  );
  const productMix = useMemo(
    () => groupRows(rows, (row) => row.productType ?? 'Naməlum'),
    [rows]
  );
  const brandMix = useMemo(
    () => groupRows(rows, (row) => cleanBrand(row.cardBrandName)),
    [rows]
  );
  const bankChartData = useMemo(() => toChartItems(topBanks), [topBanks]);
  const regionChartData = useMemo(() => toChartItems(topRegions), [topRegions]);
  const productChartData = useMemo(() => toChartItems(productMix), [productMix]);
  const brandChartData = useMemo(() => toChartItems(brandMix), [brandMix]);
  const scatterData = useMemo<BenchmarkScatterPoint[]>(() => {
    const map = new Map<
      string,
      {
        bank: string;
        region: string;
        brand: string;
        bankAmount: number;
        marketAmount: number;
        cardCount: number;
        marketCards: number;
      }
    >();

    rows.forEach((row) => {
      const bank = row.bankName ?? 'Naməlum bank';
      const region = row.regionNameClean ?? 'Naməlum region';
      const brand = cleanBrand(row.cardBrandName);
      const key = `${bank}|${region}|${brand}`;
      const bucket = map.get(key);

      if (bucket) {
        bucket.bankAmount += row.bankTransAmount;
        bucket.marketAmount += row.marketTotalAmount;
        bucket.cardCount += row.bankCardCount;
        bucket.marketCards += row.marketTotalCards;
      } else {
        map.set(key, {
          bank,
          region,
          brand,
          bankAmount: row.bankTransAmount,
          marketAmount: row.marketTotalAmount,
          cardCount: row.bankCardCount,
          marketCards: row.marketTotalCards,
        });
      }
    });

    return Array.from(map.values())
      .map((bucket) => ({
        bank: bucket.bank,
        region: bucket.region,
        brand: bucket.brand,
        marketShare:
          bucket.marketAmount > 0
            ? Math.min(100, (bucket.bankAmount / bucket.marketAmount) * 100)
            : 0,
        cardShare:
          bucket.marketCards > 0
            ? Math.min(100, (bucket.cardCount / bucket.marketCards) * 100)
            : 0,
        amount: bucket.bankAmount,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [rows]);
  const bankOptions = useMemo<SelectOption[]>(
    () =>
      banks
        .filter((bank) => bank.bankName)
        .map((bank) => ({
          id: bank.id,
          label: bank.bankName,
          value: bank.id,
        })),
    [banks]
  );
  const regionOptions = useMemo(
    () => ensureSelectedOption(regionOptionCache, regionNameClean),
    [regionNameClean, regionOptionCache]
  );
  const brandOptions = useMemo(
    () => ensureSelectedOption(brandOptionCache, cardBrandName),
    [brandOptionCache, cardBrandName]
  );
  const productOptions = useMemo(
    () => ensureSelectedOption(productOptionCache, productType),
    [productOptionCache, productType]
  );

  const selectedDraftBank =
    bankOptions.find((item) => item.value === draftBankName) ?? null;
  const selectedDraftRegion =
    regionOptions.find((item) => item.value === draftRegionNameClean) ?? null;
  const selectedDraftBrand =
    brandOptions.find((item) => item.value === draftCardBrandName) ?? null;
  const selectedDraftProduct =
    productOptions.find((item) => item.value === draftProductType) ?? null;

  const hasActiveFilters = Boolean(
    bankName ||
      regionNameClean ||
      cardBrandName ||
      productType ||
      startDate !== defaultRange.dateFrom ||
      endDate !== defaultRange.dateTo
  );

  const hasSelectedBank = Boolean(bankName);
  const distinctBankCount = useMemo(
    () => new Set(rows.map((row) => row.bankName).filter(Boolean)).size,
    [rows]
  );
  const leaderBank = topBanks[0] ?? null;

  const { totalBankAmount, totalBankCards, avgMarketShare, avgCardShare, bestRow } =
    useMemo(() => {
      const amountSum = rows.reduce((sum, row) => sum + row.bankTransAmount, 0);
      const cardsSum = rows.reduce((sum, row) => sum + row.bankCardCount, 0);
      const cellMarketMap = new Map<string, { marketAmount: number; marketCards: number }>();
      rows.forEach((row) => {
        const cellKey = `${row.regionNameClean ?? ''}|${row.cardBrandName ?? ''}|${row.productType ?? ''}`;
        const existing = cellMarketMap.get(cellKey);
        if (!existing) {
          cellMarketMap.set(cellKey, {
            marketAmount: row.marketTotalAmount,
            marketCards: row.marketTotalCards,
          });
        } else {
          existing.marketAmount = Math.max(existing.marketAmount, row.marketTotalAmount);
          existing.marketCards = Math.max(existing.marketCards, row.marketTotalCards);
        }
      });
      let marketAmountTotal = 0;
      let marketCardsTotal = 0;
      cellMarketMap.forEach((cell) => {
        marketAmountTotal += cell.marketAmount;
        marketCardsTotal += cell.marketCards;
      });
      const marketAvg =
        marketAmountTotal > 0
          ? Math.min(100, Math.round((amountSum / marketAmountTotal) * 10000) / 100)
          : Math.min(100, average(rows.map((row) => row.marketSharePct)));
      const cardAvg =
        marketCardsTotal > 0
          ? Math.min(100, Math.round((cardsSum / marketCardsTotal) * 10000) / 100)
          : Math.min(100, average(rows.map((row) => row.cardSharePct)));
      const best = rows.reduce<MarketBenchmarkItem | null>(
        (acc, row) => (!acc || row.marketSharePct > acc.marketSharePct ? row : acc),
        null
      );
      return {
        totalBankAmount: amountSum,
        totalBankCards: cardsSum,
        avgMarketShare: marketAvg,
        avgCardShare: cardAvg,
        bestRow: best,
      };
    }, [rows]);
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-500';
  const inputClass = [
    'h-10 w-full rounded-lg border px-3 text-sm outline-none ring-blue-500/40 transition focus:ring-2',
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
        borderColor: state.isFocused ? '#3b82f6' : isDark ? '#334155' : '#e2e8f0',
        backgroundColor: isDark ? '#020617' : '#ffffff',
        boxShadow: state.isFocused ? '0 0 0 2px rgb(59 130 246 / 0.4)' : 'none',
        ':hover': {
          borderColor: state.isFocused ? '#3b82f6' : isDark ? '#475569' : '#cbd5e1',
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
          ? '#2563eb'
          : state.isFocused
            ? isDark
              ? '#1e3a8a'
              : '#eff6ff'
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
  const resetFilters = () => {
    setBankName('');
    setRegionNameClean('');
    setCardBrandName('');
    setProductType('');
    setStartDate(defaultRange.dateFrom);
    setEndDate(defaultRange.dateTo);
    setDraftBankName('');
    setDraftRegionNameClean('');
    setDraftCardBrandName('');
    setDraftProductType('');
    setDraftStartDate(defaultRange.dateFrom);
    setDraftEndDate(defaultRange.dateTo);
    setFilterDrawerOpen(false);
  };

  const applyFilters = () => {
    setBankName(draftBankName);
    setRegionNameClean(draftRegionNameClean);
    setCardBrandName(draftCardBrandName);
    setProductType(draftProductType);
    setStartDate(draftStartDate);
    setEndDate(draftEndDate);
    setFilterDrawerOpen(false);
  };

  return (
    <div className="space-y-5 pt-2 pb-2 pl-2 pr-4 sm:pt-3 sm:pb-3 sm:pl-3 sm:pr-6">
      <DataPageHeader
        eyebrow="Müqayisə"
        title="Bazar müqayisəsi"
        description="Bankların bazar payı, kart payı və region üzrə müqayisəli performansı."
        icon={BarChart3}
        tone="blue"
      />
      {isLoading && <PageLoading />}
      {isError && <PageError />}
      {!isLoading && !isError && (
        <>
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
                    ? 'border-blue-500/30 bg-slate-950/95 text-blue-400 hover:text-blue-300 hover:bg-slate-900'
                    : 'border-blue-200 bg-white/95 text-blue-600 hover:text-blue-700 hover:bg-blue-50',
                ].join(' ')}
                onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
                type="button"
              >
                {filterDrawerOpen ? (
                  <ChevronRight className="h-3.5 w-3.5 rotate-90 text-blue-500" />
                ) : (
                  <ChevronLeft className="h-3.5 w-3.5 rotate-90 text-blue-500" />
                )}
                <span>Filterlər</span>
                <Filter className="h-3 w-3 text-blue-500" />
                {hasActiveFilters && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse"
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
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/15 text-blue-500">
                    <Filter className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-semibold">Filterlər</h2>
                    <p className={['text-sm', mutedText].join(' ')}>
                      Bank, region, kart brendi, məhsul tipi və ay üzrə süzün.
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
                    <span className={mutedText}>Bank</span>
                    <Select
                      inputId="marketbenchmark-filter-bank"
                      isClearable
                      isLoading={banksLoading}
                      noOptionsMessage={() => 'Bank tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftBankName(option?.value ?? '')
                      }
                      options={bankOptions}
                      placeholder="Bütün banklar"
                      styles={selectStyles}
                      value={selectedDraftBank}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Region</span>
                    <Select
                      inputId="marketbenchmark-filter-region"
                      isClearable
                      noOptionsMessage={() => 'Region tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftRegionNameClean(option?.value ?? '')
                      }
                      options={regionOptions}
                      placeholder="Bütün regionlar"
                      styles={selectStyles}
                      value={selectedDraftRegion}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Kart brendi</span>
                    <Select
                      inputId="marketbenchmark-filter-brand"
                      isClearable
                      noOptionsMessage={() => 'Kart brendi tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftCardBrandName(option?.value ?? '')
                      }
                      options={brandOptions}
                      placeholder="Bütün brendlər"
                      styles={selectStyles}
                      value={selectedDraftBrand}
                    />
                  </label>

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Məhsul tipi</span>
                    <Select
                      inputId="marketbenchmark-filter-product"
                      isClearable
                      noOptionsMessage={() => 'Məhsul tipi tapılmadı'}
                      onChange={(option: SingleValue<SelectOption>) =>
                        setDraftProductType(option?.value ?? '')
                      }
                      options={productOptions}
                      placeholder="Bütün məhsullar"
                      styles={selectStyles}
                      value={selectedDraftProduct}
                    />
                  </label>

                  <DateRangePresets
                    dateFrom={draftStartDate}
                    dateTo={draftEndDate}
                    onSelect={({ dateFrom, dateTo }) => {
                      setDraftStartDate(dateFrom);
                      setDraftEndDate(dateTo);
                    }}
                  />

                  <label className="space-y-1.5 text-sm font-medium">
                    <span className={mutedText}>Başlanğıc tarixi</span>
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
                  disabled={
                    !hasActiveFilters &&
                    !draftBankName &&
                    !draftRegionNameClean &&
                    !draftCardBrandName &&
                    !draftProductType &&
                    draftStartDate === defaultRange.dateFrom &&
                    draftEndDate === defaultRange.dateTo
                  }
                  onClick={resetFilters}
                >
                  <RotateCcw className="h-4 w-4" />
                  Təmizlə
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-blue-600 text-white hover:bg-blue-700"
                  onClick={applyFilters}
                >
                  Təsdiq et
                </Button>
              </div>
            </aside>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label={hasSelectedBank ? 'Bank məbləği' : 'Ümumi bazar dövriyyəsi'}
              value={formatShortAmount(totalBankAmount)}
            />
            {hasSelectedBank ? (
              <>
                <StatCard label="Bazar payı" value={formatPercent(avgMarketShare)} />
                <StatCard label="Kart payı" value={formatPercent(avgCardShare)} />
              </>
            ) : (
              <>
                <StatCard label="Aktiv bank sayı" value={formatNumber(distinctBankCount)} />
                <StatCard
                  label="Bazar lideri"
                  value={
                    leaderBank
                      ? `${leaderBank.label} (${formatShortAmount(leaderBank.amount)})`
                      : '—'
                  }
                />
              </>
            )}
          </div>

          <section className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
            <BenchmarkPanel
              icon={BarChart3}
              title="Bazar və kart payı matrisi"
              subtitle="Hər nöqtə bank, region və kart məhsulu kəsişməsini göstərir"
            >
              <ShareScatterChart data={scatterData} />
            </BenchmarkPanel>

            <BenchmarkPanel
              icon={Landmark}
              title="Ən güclü mövqe"
              subtitle="Seçilmiş məlumatlarda ən yüksək bazar payı"
            >
              {bestRow ? (
                <div
                  className={[
                    'rounded-lg border p-4',
                    isDark
                      ? 'border-slate-800 bg-slate-950/40'
                      : 'border-slate-100 bg-slate-50',
                  ].join(' ')}
                >
                  <p className="text-sm font-semibold">
                    {bestRow.regionNameClean ?? '-'}
                  </p>
                  <p className="mt-2 text-4xl font-semibold tabular-nums text-blue-500">
                    {formatPercent(bestRow.marketSharePct)}
                  </p>
                  <p
                    className={[
                      'mt-2 text-sm',
                      isDark ? 'text-slate-300' : 'text-slate-500',
                    ].join(' ')}
                  >
                    {cleanBrand(bestRow.cardBrandName)} • {bestRow.productType ?? '-'}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                        Kart payı
                      </p>
                      <p className="font-semibold">
                        {formatPercent(bestRow.cardSharePct)}
                      </p>
                    </div>
                    <div>
                      <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                        Kart sayı
                      </p>
                      <p className="font-semibold">
                        {formatNumber(bestRow.bankCardCount)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </BenchmarkPanel>
          </section>

          <section className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <BenchmarkPanel
              icon={PieChartIcon}
              title="Məhsul tipi"
              subtitle="Bank məbləği üzrə dairəvi bölgü"
            >
              <DonutChart data={productChartData} />
            </BenchmarkPanel>

            <BenchmarkPanel
              icon={BarChart3}
              title="Regionlar"
              subtitle="Region üzrə üfüqi əməliyyat qrafiki"
            >
              <HorizontalAmountChart color="#06b6d4" data={regionChartData} />
            </BenchmarkPanel>
          </section>

          <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <BenchmarkPanel
              icon={Trophy}
              title="Bank liderləri"
              subtitle="Bank üzrə ümumiləşdirilmiş əməliyyat həcmi"
            >
              <HorizontalAmountChart color="#2563eb" data={bankChartData} />
            </BenchmarkPanel>

            <BenchmarkPanel
              icon={CreditCard}
              title="Kart brendləri"
              subtitle={`${formatNumber(totalBankCards)} bank kartı üzrə qrafik`}
            >
              <HorizontalAmountChart color="#8b5cf6" data={brandChartData} />
            </BenchmarkPanel>
          </section>
        </>
      )}
    </div>
  );
};

export default MarketBenchmarkPage;
