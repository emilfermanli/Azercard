import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { AZ_I18N } from '@/i18n/az';

import { BarChartCard } from './_components/bar-chart-card';
import { DashboardToolbar } from './_components/dashboard-toolbar';
import { DeviceCards } from './_components/device-cards';
import { FiltersDrawer } from './_components/filters-drawer';
import { ShareChart } from './_components/share-chart';
import { TrendChart } from './_components/trend-chart';
import { METRIC_OPTIONS } from './_constants';
import { useAcquiringDashboard } from './_hooks/use-acquiring-dashboard';
import { useAcquiringFilters } from './_hooks/use-acquiring-filters';
import type { AmountUnit, Metric } from './_types';

const AcquiringDeviceTransactionPage: React.FC = () => {
  const [metric, setMetric] = useState<Metric>('turnover');
  const [amountUnit, setAmountUnit] = useState<AmountUnit>('Mln');
  const [granularity, setGranularity] = useState('Month');

  const filters = useAcquiringFilters();
  const dashboard = useAcquiringDashboard({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    apiFilters: filters.apiFilters,
    metric,
    amountUnit,
    granularity,
    activeDeviceType: filters.activeDeviceType,
  });

  const metricLabel = METRIC_OPTIONS.find((m) => m.value === metric)?.label ?? '';

  return (
    <div className="space-y-5 pt-2 pb-2 pl-2 pr-4 sm:pt-3 sm:pb-3 sm:pl-3 sm:pr-6">
      <FiltersDrawer filters={filters} />

      <DashboardToolbar
        totalValue={dashboard.totalValue}
        metric={metric}
        onMetricChange={setMetric}
        amountUnit={amountUnit}
        onAmountUnitChange={setAmountUnit}
        granularity={granularity}
        onGranularityChange={setGranularity}
      />

      {dashboard.isFetching && (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-500"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{AZ_I18N.acquiring.loading}</span>
        </div>
      )}

      {dashboard.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{AZ_I18N.acquiring.error}</span>
          </span>
          <button
            type="button"
            onClick={dashboard.refetch}
            className="rounded-md border border-rose-400/50 px-3 py-1 text-xs font-semibold hover:bg-rose-500/20"
          >
            {AZ_I18N.acquiring.retry}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
          <ShareChart data={dashboard.pieData} metric={metric} amountUnit={amountUnit} />
          <BarChartCard
            title="Əməliyyat qrupları"
            subtitle="TRANS_GROUP üzrə bölgü"
            data={dashboard.transGroupData}
            metric={metric}
            amountUnit={amountUnit}
          />
          <BarChartCard
            title="Ödəniş sistemləri"
            subtitle="PAYMENT_SYSTEM üzrə bölgü"
            data={dashboard.paymentSysData}
            metric={metric}
            amountUnit={amountUnit}
          />
          <TrendChart
            data={dashboard.trendData}
            metric={metric}
            amountUnit={amountUnit}
            hasForecast={dashboard.hasForecast}
            className="lg:col-span-2"
          />
          <BarChartCard
            title="Target bank"
            subtitle="TARGET_BANK_NAME üzrə bölgü"
            data={dashboard.sourceBankData}
            metric={metric}
            amountUnit={amountUnit}
          />
          <BarChartCard
            title="Source bank"
            subtitle="SOURCE_BANK_NAME üzrə bölgü"
            data={dashboard.targetBankData}
            metric={metric}
            amountUnit={amountUnit}
          />
        </div>

        <div className="xl:sticky xl:top-3">
          <DeviceCards
            cards={dashboard.deviceCards}
            metricLabel={metricLabel}
            onToggle={filters.toggleDeviceType}
            isFetching={dashboard.isFetching}
          />
        </div>
      </div>
    </div>
  );
};

export default AcquiringDeviceTransactionPage;
