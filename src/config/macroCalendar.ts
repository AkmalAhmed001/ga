export interface ScheduledMacroEvent {
  id: string;
  name: string;
  institution: string;
  cadence: 'weekly' | 'monthly' | '6-week' | 'quarterly' | 'semi-annual';
  typicalUtcWindow: string;
  impactLevel: 'high' | 'medium';
  affectedSectors: string[];
  benchmarks: string[];
  matchKeywords: string[];
}

export const MACRO_CATALYST_CALENDAR: ScheduledMacroEvent[] = [
  {
    id: 'cal-fomc',
    name: 'FOMC Monetary Policy Decision & Press Conference',
    institution: 'Federal Reserve',
    cadence: '6-week',
    typicalUtcWindow: 'Wed 19:00 UTC',
    impactLevel: 'high',
    affectedSectors: ['us_rates', 'dxy_funding', 'gold_real_yields', 'us_tech', 'us_banks', 'em_fx'],
    benchmarks: ['US10Y', 'REAL10Y', 'DXY', 'SPX', 'NDX', 'XAU'],
    matchKeywords: ['fomc', 'federal reserve decision', 'powell press conference', 'dot plot', 'fed rate decision'],
  },
  {
    id: 'cal-us-cpi',
    name: 'US Consumer Price Index (CPI / Core CPI)',
    institution: 'US Bureau of Labor Statistics',
    cadence: 'monthly',
    typicalUtcWindow: 'Mid-month 13:30 UTC',
    impactLevel: 'high',
    affectedSectors: ['us_rates', 'gold_real_yields', 'dxy_funding', 'us_tech'],
    benchmarks: ['US10Y', 'REAL10Y', 'DXY', 'XAU', 'NDX'],
    matchKeywords: ['consumer price index', 'us cpi', 'core cpi', 'bls inflation'],
  },
  {
    id: 'cal-us-pce',
    name: 'US Core PCE Price Index',
    institution: 'US Bureau of Economic Analysis',
    cadence: 'monthly',
    typicalUtcWindow: 'Late-month Fri 13:30 UTC',
    impactLevel: 'high',
    affectedSectors: ['us_rates', 'gold_real_yields', 'dxy_funding'],
    benchmarks: ['US10Y', 'REAL10Y', 'DXY', 'SPX'],
    matchKeywords: ['pce price', 'core pce', 'personal consumption expenditures'],
  },
  {
    id: 'cal-us-nfp',
    name: 'US Non-Farm Payrolls & Unemployment Report',
    institution: 'US Bureau of Labor Statistics',
    cadence: 'monthly',
    typicalUtcWindow: 'First Fri 13:30 UTC',
    impactLevel: 'high',
    affectedSectors: ['us_rates', 'us_banks', 'dxy_funding', 'gold_real_yields'],
    benchmarks: ['US10Y', 'DXY', 'USDJPY', 'SPX', 'JPM'],
    matchKeywords: ['nonfarm payroll', 'non-farm payroll', 'jobs report', 'unemployment rate'],
  },
  {
    id: 'cal-boj',
    name: 'Bank of Japan Monetary Policy Statement',
    institution: 'Bank of Japan',
    cadence: '6-week',
    typicalUtcWindow: '03:00–04:00 UTC',
    impactLevel: 'high',
    affectedSectors: ['usd_jpy_carry', 'jp_rates', 'us_tech', 'crypto_majors'],
    benchmarks: ['USDJPY', 'VIX', 'NDX', 'BTC'],
    matchKeywords: ['bank of japan', 'boj decision', 'boj policy', 'ueda'],
  },
  {
    id: 'cal-ecb',
    name: 'ECB Governing Council Rate Decision',
    institution: 'European Central Bank',
    cadence: '6-week',
    typicalUtcWindow: 'Thu 13:15 UTC',
    impactLevel: 'high',
    affectedSectors: ['eur_usd_spread', 'eu_rates', 'dxy_funding', 'us_hyperscalers_defense'],
    benchmarks: ['EURUSD', 'DXY'],
    matchKeywords: ['ecb rate decision', 'governing council', 'lagarde', 'ecb deposit rate'],
  },
  {
    id: 'cal-boe',
    name: 'Bank of England MPC Rate Decision',
    institution: 'Bank of England',
    cadence: '6-week',
    typicalUtcWindow: 'Thu 12:00 UTC',
    impactLevel: 'medium',
    affectedSectors: ['uk_rates', 'g10_fx', 'pk_geopolitics'],
    benchmarks: ['GBPUSD', 'DXY'],
    matchKeywords: ['bank of england mpc', 'boe rate', 'bailey'],
  },
  {
    id: 'cal-eia-weekly',
    name: 'US EIA Weekly Petroleum Status Report',
    institution: 'US Energy Information Administration',
    cadence: 'weekly',
    typicalUtcWindow: 'Wed 15:30 UTC',
    impactLevel: 'medium',
    affectedSectors: ['crude_oil', 'shipping_logistics'],
    benchmarks: ['WTI', 'BRENT'],
    matchKeywords: ['eia weekly', 'crude inventories', 'crude stockpiles', 'cushing'],
  },
  {
    id: 'cal-opec',
    name: 'OPEC+ JMMC / Ministerial Output Meeting',
    institution: 'OPEC+',
    cadence: 'monthly',
    typicalUtcWindow: 'Scheduled Ministerial UTC',
    impactLevel: 'high',
    affectedSectors: ['crude_oil', 'shipping_logistics', 'pk_rates', 'eur_usd_spread'],
    benchmarks: ['BRENT', 'WTI'],
    matchKeywords: ['opec+ meeting', 'jmmc', 'opec ministerial', 'output quota'],
  },
  {
    id: 'cal-sbp-mpc',
    name: 'State Bank of Pakistan MPC Policy Rate Decision',
    institution: 'State Bank of Pakistan',
    cadence: '6-week',
    typicalUtcWindow: 'Scheduled PKT / 11:00 UTC',
    impactLevel: 'high',
    affectedSectors: ['pk_rates', 'pk_equities', 'pk_logistics'],
    benchmarks: ['USDPKR'],
    matchKeywords: ['sbp mpc', 'state bank of pakistan', 'monetary policy committee pakistan'],
  },
  {
    id: 'cal-us-megacap-earnings',
    name: 'US Mega-Cap Tech, Semis & Money-Center Bank Earnings Window',
    institution: 'SEC 10-Q / 8-K Releases (NVDA/MSFT/AVGO/TSM/JPM)',
    cadence: 'quarterly',
    typicalUtcWindow: 'Jan / Apr / Jul / Oct (Post-Close / Pre-Open)',
    impactLevel: 'high',
    affectedSectors: ['us_tech', 'us_hyperscalers_defense', 'us_banks'],
    benchmarks: ['NVDA', 'MSFT', 'JPM', 'NDX', 'SPX'],
    matchKeywords: ['quarterly earnings', 'q1 results', 'q2 results', 'q3 results', 'q4 results', 'earnings guidance'],
  },
  {
    id: 'cal-ogra-fortnightly',
    name: 'Pakistan Fortnightly Petroleum / HSD Price Review',
    institution: 'OGRA / Ministry of Finance Pakistan',
    cadence: 'monthly',
    typicalUtcWindow: '1st & 16th of Month (19:00 UTC)',
    impactLevel: 'medium',
    affectedSectors: ['pk_logistics', 'pk_rates'],
    benchmarks: ['BRENT', 'USDPKR'],
    matchKeywords: ['ogra', 'fortnightly petroleum', 'diesel price', 'petrol price revision'],
  },
];

export function matchScheduledCatalyst(headlineAndBody: string): {
  releaseType: 'scheduled_release' | 'unscheduled_shock';
  matchedCalendar: ScheduledMacroEvent | null;
} {
  const lower = headlineAndBody.toLowerCase();
  for (const item of MACRO_CATALYST_CALENDAR) {
    if (item.matchKeywords.some((kw) => lower.includes(kw))) {
      return { releaseType: 'scheduled_release', matchedCalendar: item };
    }
  }
  return { releaseType: 'unscheduled_shock', matchedCalendar: null };
}
