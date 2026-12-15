export const AZ_I18N = {
  nav: {
    cardActivity: 'Kart aktivliyi',
  },
  cardActivity: {
    title: 'Kart aktivliyi',
    subtitle: 'Ödəniş sistemləri və göstəricilər üzrə kart aktivliyi',
    filterDescription: 'Kart aktivliyini bank, sistem, məhsul və tarix aralığı üzrə süzün.',
    pageTitle: 'Kart aktivliyi | Reporting Platform',
    trendAllPaymentSystems: 'Bütün ödəniş sistemləri üzrə son aylarda kart sayı.',
    trendFilteredAllPaymentSystems:
      'Seçilmiş filtrlər üzrə bütün ödəniş sistemlərində son aylarda kart sayı.',
    trendSinglePaymentSystem: (scheme: string) =>
      `"${scheme}" ödəniş sistemi üzrə son aylarda kart sayı.`,
    trendMultiPaymentSystems: (schemes: string[]) =>
      `${schemes.join(', ')} ödəniş sistemləri üzrə son aylarda kart sayı.`,
  },
  worldmap: {
    showFlowLines: 'Xətləri göstər',
    hideFlowLines: 'Xətləri gizlət',
    clearSelection: 'Seçimi təmizlə',
    averageAmount: 'Orta məbləğ',
    legendForeign: 'Xarici',
    legendDomestic: 'Daxili',
    legendIntraCountry: 'Ölkədaxili',
    bankTarget: 'Bank',
    bankSource: 'Bank mənbə',
    flowHintHidden:
      'Marker ölçüsü ölkə üzrə ümumi həcmə görədir. Xətləri görmək üçün düyməni aktivləşdirin və ya ölkə nöqtəsinə klikləyin.',
    flowHintVisible:
      'Xətt qalınlığı məbləğə, marker ölçüsü ölkə üzrə ümumi həcmə görədir.',
  },
  dateRange: {
    label: 'Sürətli tarix aralığı',
    clearDate: 'Tarixi təmizlə',
    presets: [
      { key: '3m', label: 'Son 3 ay' },
      { key: '6m', label: 'Son 6 ay' },
      { key: '1y', label: 'Son 1 il' },
      { key: '2y', label: 'Son 2 il' },
      { key: '3y', label: 'Son 3 il' },
      { key: 'all', label: 'Tam dövr' },
    ] as const,
  },
  acquiring: {
    loading: 'Məlumat yenilənir...',
    error: 'Məlumat yüklənərkən xəta baş verdi',
    retry: 'Yenidən cəhd et',
  },
} as const;
