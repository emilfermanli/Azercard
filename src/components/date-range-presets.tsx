import { AZ_I18N } from '@/i18n/az';
import {
  getDatePresetRange,
  type DateRangePresetKey,
} from '@/utils/default-date-range';
import { useShellTheme } from '@/widgets/app-shell/shell-theme-context';

type DateRangePresetsProps = {
  dateFrom: string;
  dateTo: string;
  latestHint?: string | null;
  onSelect: (range: { dateFrom: string; dateTo: string }) => void;
  accent?: 'blue' | 'cyan';
};

export function DateRangePresets({
  dateFrom,
  dateTo,
  latestHint,
  onSelect,
  accent = 'blue',
}: DateRangePresetsProps) {
  const isDark = useShellTheme();
  const muted = isDark ? 'text-slate-300' : 'text-slate-500';
  const activeClass =
    accent === 'cyan'
      ? 'border-cyan-500 bg-cyan-600 text-white'
      : 'border-blue-500 bg-blue-600 text-white';
  const inactiveClass = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100';

  return (
    <div className="space-y-1.5">
      <span className={['block text-xs font-medium', muted].join(' ')}>
        {AZ_I18N.dateRange.label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {AZ_I18N.dateRange.presets.map((preset) => {
          const range = getDatePresetRange(preset.key as DateRangePresetKey, latestHint);
          const isActive =
            preset.key === 'all'
              ? !dateFrom && !dateTo
              : dateFrom === range.dateFrom && dateTo === range.dateTo;

          return (
            <button
              key={preset.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelect(range)}
              className={[
                'rounded-md border px-2.5 py-1 text-xs font-semibold transition',
                isActive ? activeClass : inactiveClass,
              ].join(' ')}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
