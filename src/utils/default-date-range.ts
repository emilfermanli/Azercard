import { dateToIso } from './date-format';

export type DefaultDateRange = {
  /** İlk gün (`YYYY-MM-DD`, məs: `2025-11-01`). */
  dateFrom: string;
  /** Son gün (`YYYY-MM-DD`, məs: `2026-10-31`). */
  dateTo: string;
  /** ISO ay başlanğıcı (`YYYY-MM-01T00:00:00`). */
  startMonth: string;
  /** Son tamamlanmış ayın başlanğıcı (`YYYY-MM-01T00:00:00`). */
  endMonth: string;
};

export type DateRangePresetKey = '3m' | '6m' | '1y' | '2y' | '3y' | 'all';

const PRESET_MONTH_COUNTS: Record<Exclude<DateRangePresetKey, 'all'>, number> = {
  '3m': 3,
  '6m': 6,
  '1y': 12,
  '2y': 24,
  '3y': 36,
};

function resolveCompletedEndMonth(
  latestHint?: string | null,
  referenceDate: Date = new Date()
): { endYear: number; endMonthNum: number } {
  const match = latestHint?.trim().match(/^(\d{4})-(\d{2})/);
  if (match) {
    const parsedYear = Number(match[1]);
    const parsedMonth = Number(match[2]);
    if (
      Number.isFinite(parsedYear) &&
      Number.isFinite(parsedMonth) &&
      parsedMonth >= 1 &&
      parsedMonth <= 12
    ) {
      return { endYear: parsedYear, endMonthNum: parsedMonth };
    }
  }
  const prev = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  return { endYear: prev.getFullYear(), endMonthNum: prev.getMonth() + 1 };
}

/**
 * Məlumatı olan ən son tamamlanmış ayı (`latestHint`, məs. `2026-10-01T00:00:00`) və ya
 * cari tarixin əvvəlki tamamlanmış ayını əsas götürərək son N tam ayın aralığını qaytarır.
 */
export function getLastNCompletedMonthsRange(
  months: number,
  latestHint?: string | null,
  referenceDate: Date = new Date()
): DefaultDateRange {
  const { endYear, endMonthNum } = resolveCompletedEndMonth(latestHint, referenceDate);
  const safeMonths = Math.max(1, Math.floor(months));

  const startDate = new Date(endYear, endMonthNum - safeMonths, 1);
  const endMonthStart = new Date(endYear, endMonthNum - 1, 1);
  const endMonthLastDay = new Date(endYear, endMonthNum, 0);

  const dateFrom = dateToIso(startDate);
  const dateTo = dateToIso(endMonthLastDay);

  return {
    dateFrom,
    dateTo,
    startMonth: `${dateFrom}T00:00:00`,
    endMonth: `${dateToIso(endMonthStart)}T00:00:00`,
  };
}

/**
 * Məlumatı olan ən son tamamlanmış ayı (`latestHint`, məs. `2026-10-01T00:00:00`) və ya
 * cari tarixin əvvəlki tamamlanmış ayını əsas götürərək son 12 tam ayın aralığını qaytarır.
 */
export function getLast12CompletedMonthsRange(
  latestHint?: string | null,
  referenceDate: Date = new Date()
): DefaultDateRange {
  return getLastNCompletedMonthsRange(12, latestHint, referenceDate);
}

/**
 * Sürətli tarix aralığı preset-ləri ('3m', '6m', '1y', '2y', '3y', 'all').
 * 'all' seçildikdə boş string-lər qaytarılır ki, backend bütün mövcud dövrü qaytarsın.
 */
export function getDatePresetRange(
  preset: DateRangePresetKey,
  latestHint?: string | null,
  referenceDate: Date = new Date()
): { dateFrom: string; dateTo: string } {
  if (preset === 'all') {
    return { dateFrom: '', dateTo: '' };
  }
  const range = getLastNCompletedMonthsRange(
    PRESET_MONTH_COUNTS[preset],
    latestHint,
    referenceDate
  );
  return { dateFrom: range.dateFrom, dateTo: range.dateTo };
}
