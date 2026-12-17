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
  /** Explicit ISO-8601 UTC timestamps for scheduled upcoming official releases (2026–2027). */
  scheduledDatesUtc?: string[];
}

export interface UpcomingScheduledCatalyst {
  eventId: string;
  name: string;
  institution: string;
  impactLevel: 'high' | 'medium';
  scheduledAtUtc: string;
  hoursUntil: number;
  benchmarks: string[];
  affectedSectors: string[];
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
    scheduledDatesUtc: [
      '2026-12-16T19:00:00Z',
      '2027-01-27T19:00:00Z',
      '2027-03-17T18:00:00Z',
      '2027-04-28T18:00:00Z',
      '2027-06-09T18:00:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-10T13:30:00Z',
      '2027-01-13T13:30:00Z',
      '2027-02-10T13:30:00Z',
      '2027-03-10T12:30:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-23T13:30:00Z',
      '2027-01-29T13:30:00Z',
      '2027-02-26T13:30:00Z',
    ],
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
    scheduledDatesUtc: [
      '2027-01-08T13:30:00Z',
      '2027-02-05T13:30:00Z',
      '2027-03-05T13:30:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-18T03:30:00Z',
      '2027-01-22T03:30:00Z',
      '2027-03-19T03:30:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-17T13:15:00Z',
      '2027-02-04T13:15:00Z',
      '2027-03-18T13:15:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-17T12:00:00Z',
      '2027-02-04T12:00:00Z',
      '2027-03-18T12:00:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-21T11:00:00Z',
      '2027-01-25T11:00:00Z',
      '2027-03-08T11:00:00Z',
    ],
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
    scheduledDatesUtc: [
      '2026-12-31T19:00:00Z',
      '2027-01-15T19:00:00Z',
      '2027-01-31T19:00:00Z',
    ],
  },
];

/**
 * Returns dated scheduled macro catalysts occurring within the next `withinDays` from `nowIso`,
 * sorted chronologically so briefings and UI can surface imminent prints accurately.
 */
export function getUpcomingScheduledCatalysts(
  nowIso: string = new Date().toISOString(),
  withinDays = 14
): UpcomingScheduledCatalyst[] {
  const nowMs = new Date(nowIso).getTime();
  if (!Number.isFinite(nowMs)) return [];
  const horizonMs = nowMs + Math.max(1, withinDays) * 24 * 60 * 60 * 1000;
  const out: UpcomingScheduledCatalyst[] = [];

  for (const item of MACRO_CATALYST_CALENDAR) {
    for (const dateUtc of item.scheduledDatesUtc ?? []) {
      const dtMs = new Date(dateUtc).getTime();
      if (!Number.isFinite(dtMs)) continue;
      if (dtMs >= nowMs && dtMs <= horizonMs) {
        out.push({
          eventId: item.id,
          name: item.name,
          institution: item.institution,
          impactLevel: item.impactLevel,
          scheduledAtUtc: dateUtc,
          hoursUntil: Number(((dtMs - nowMs) / (60 * 60 * 1000)).toFixed(1)),
          benchmarks: item.benchmarks,
          affectedSectors: item.affectedSectors,
        });
      }
    }
  }

  return out.sort(
    (a, b) => new Date(a.scheduledAtUtc).getTime() - new Date(b.scheduledAtUtc).getTime()
  );
}

export type ReleasePhase =
  | 'preview_or_consensus'
  | 'actual_release'
  | 'post_release_reaction'
  | 'unscheduled';

export type EconomicSurpriseDirection =
  | 'beat_or_hotter'
  | 'miss_or_cooler'
  | 'inline_expected'
  | 'unknown';

export interface EconomicSurpriseExtraction {
  metric: string;
  actual: number | null;
  expected: number | null;
  prior: number | null;
  unit: '%' | 'bps' | 'k' | 'mbbl' | 'index' | 'pkr' | null;
  delta: number | null;
  direction: EconomicSurpriseDirection;
  summary: string;
}

const PREVIEW_PATTERNS = [
  /\b(?:ahead\s+of|braces?\s+for|bracing\s+for|awaits?|awaiting|eyes?\s+(?:upcoming|tomorrow'?s|friday'?s|this\s+week'?s)|preview(?:ing)?|what\s+to\s+expect|scheduled\s+to\s+(?:release|announce|decide|report)|due\s+(?:tomorrow|today|friday|thursday|wednesday|tuesday|monday|this\s+week|later\s+today)|set\s+to\s+(?:release|announce|report|decide)|before\s+(?:tomorrow'?s|today'?s|key|upcoming)\s+(?:cpi|pce|fomc|jobs|payrolls|ecb|boj|sbp|eia|opec|earnings)|consensus\s+expects?|economists?\s+expect|poised\s+to\s+(?:hold|cut|hike|decide))\b/i,
];

const ACTUAL_RELEASE_PATTERNS = [
  /\b(?:came\s+in\s+at|prints?\s+at|reported\s+at|rose\s+\d|fell\s+\d|jumped\s+\d|dropped\s+\d|slowed\s+to|accelerated\s+to|rebounded\s+to|held\s+(?:rates?|steady)|holds\s+rates?|hiked?\s+(?:rates?\s+)?by|raised?\s+(?:rates?\s+)?by|cuts?\s+(?:policy\s+|interest\s+)?rates?\s+by|beats?\s+(?:estimates|expectations|forecasts?)|misses?\s+(?:estimates|expectations|forecasts?)|above\s+(?:forecast|estimates|consensus)|below\s+(?:forecast|estimates|consensus)|delivered?\s+hawkish|delivered?\s+dovish|released\s+(?:after|before)|unchanged\s+at|inventory\s+(?:draw|build)\s+of)\b/i,
];

const POST_RELEASE_REACTION_PATTERNS = [
  /\b(?:in\s+(?:the\s+)?wake\s+of|reacts?\s+to|reacting\s+to|post[- ](?:cpi|fomc|nfp|pce|ecb|boj|opec|earnings)|following\s+(?:today'?s|yesterday'?s|hot|cool|strong|weak)\s+(?:cpi|pce|fomc|payrolls|jobs|ecb|boj|sbp))\b/i,
];

function inferMetricName(text: string): string {
  const lower = text.toLowerCase();
  if (/\bcore\s+cpi\b/.test(lower)) return 'Core CPI';
  if (/\b(?:us\s+)?cpi\b|\bconsumer\s+price\s+index\b/.test(lower)) return 'CPI';
  if (/\bcore\s+pce\b/.test(lower)) return 'Core PCE';
  if (/\bpce\b|\bpersonal\s+consumption\s+expenditures\b/.test(lower)) return 'PCE';
  if (/\b(?:non[- ]?farm\s+payrolls?|nfp|jobs\s+report)\b/.test(lower)) return 'NFP';
  if (/\bunemployment\s+rate\b/.test(lower)) return 'Unemployment Rate';
  if (/\b(?:ism\s+)?(?:manufacturing|services)\s+pmi\b|\bpmi\b/.test(lower)) return 'PMI';
  if (/\bgdp\b/.test(lower)) return 'GDP';
  if (/\b(?:crude\s+inventories|crude\s+stockpiles|eia\s+weekly)\b/.test(lower)) return 'EIA Crude Inventories';
  if (/\b(?:fomc|federal\s+reserve|ecb|boj|boe|sbp|policy\s+rate|interest\s+rate)\b/.test(lower)) return 'Policy Rate';
  if (/\b(?:ogra|diesel|petrol)\b/.test(lower)) return 'OGRA Fuel Tariff';
  return 'Macro Release';
}

function parseNumericToken(raw: string): { value: number; isThousands: boolean } {
  const cleaned = raw.replace(/,/g, '').trim();
  const isK = /k$/i.test(cleaned);
  const num = Number(cleaned.replace(/k$/i, ''));
  return { value: num, isThousands: isK };
}

/**
 * Extracts structured numeric economic release comparisons (actual vs expected/forecast/consensus,
 * or policy rate bps hike/cut) without hallucinating numbers not present in the source text.
 */
export function extractEconomicSurprise(headlineAndBody: string): EconomicSurpriseExtraction | null {
  const text = (headlineAndBody ?? '').trim();
  if (!text) return null;

  const metric = inferMetricName(text);

  // 1. Percentage comparison: e.g. "Core CPI rose 3.4% YoY vs 3.1% expected" or "CPI 2.8% vs. 2.9% forecast"
  const pctCompare = text.match(
    /(-?\d+(?:\.\d+)?)\s*%(?:\s*(?:yoy|y\/y|mom|m\/m|annualized|on\s+year))?\s*(?:vs\.?|versus|compared\s+(?:to|with)|against)\s*(-?\d+(?:\.\d+)?)\s*%\s*(?:expected|forecast|est(?:imate)?s?|consensus|projected)?/i
  );
  if (pctCompare) {
    const actual = Number(pctCompare[1]);
    const expected = Number(pctCompare[2]);
    if (Number.isFinite(actual) && Number.isFinite(expected)) {
      const delta = Number((actual - expected).toFixed(2));
      const priorMatch = text.match(/(?:prior|previous(?:ly)?|from)\s*(-?\d+(?:\.\d+)?)\s*%/i);
      const prior = priorMatch ? Number(priorMatch[1]) : null;
      const direction: EconomicSurpriseDirection =
        Math.abs(delta) <= 0.05
          ? 'inline_expected'
          : delta > 0
            ? 'beat_or_hotter'
            : 'miss_or_cooler';
      const sign = delta > 0 ? '+' : '';
      return {
        metric,
        actual,
        expected,
        prior: prior !== null && Number.isFinite(prior) ? prior : null,
        unit: '%',
        delta,
        direction,
        summary: `${metric} actual ${actual}% vs ${expected}% expected (${sign}${delta}% ${direction === 'inline_expected' ? 'in line' : delta > 0 ? 'above consensus' : 'below consensus'})`,
      };
    }
  }

  // 2. Payrolls / jobs comparison: e.g. "payrolls add 75k vs 180k expected" or "265,000 vs 190,000 forecast"
  const jobsCompare = text.match(
    /\b(?:payrolls?|jobs|employment)\b[^.\n]{0,40}?(-?\d{1,3}(?:,\d{3})+|-?\d+(?:\.\d+)?k)\s*(?:vs\.?|versus|against)\s*(-?\d{1,3}(?:,\d{3})+|-?\d+(?:\.\d+)?k)/i
  );
  if (jobsCompare) {
    const aTok = parseNumericToken(jobsCompare[1]);
    const eTok = parseNumericToken(jobsCompare[2]);
    if (Number.isFinite(aTok.value) && Number.isFinite(eTok.value)) {
      const actualK = aTok.isThousands ? aTok.value : aTok.value / 1000;
      const expectedK = eTok.isThousands ? eTok.value : eTok.value / 1000;
      const delta = Number((actualK - expectedK).toFixed(1));
      const direction: EconomicSurpriseDirection =
        Math.abs(delta) <= 10
          ? 'inline_expected'
          : delta > 0
            ? 'beat_or_hotter'
            : 'miss_or_cooler';
      const sign = delta > 0 ? '+' : '';
      return {
        metric: 'NFP',
        actual: Number(actualK.toFixed(1)),
        expected: Number(expectedK.toFixed(1)),
        prior: null,
        unit: 'k',
        delta,
        direction,
        summary: `NFP actual ${actualK.toFixed(0)}k vs ${expectedK.toFixed(0)}k expected (${sign}${delta.toFixed(0)}k)`,
      };
    }
  }

  // 3. PMI index comparison: e.g. "PMI falls to 47.2 vs 49.5 forecast"
  const pmiCompare = text.match(
    /\bpmi\b[^.\n]{0,35}?(\d{2}(?:\.\d+)?)\s*(?:vs\.?|versus|against)\s*(\d{2}(?:\.\d+)?)\s*(?:expected|forecast|est(?:imate)?s?|consensus)?/i
  );
  if (pmiCompare) {
    const actual = Number(pmiCompare[1]);
    const expected = Number(pmiCompare[2]);
    if (Number.isFinite(actual) && Number.isFinite(expected) && actual >= 20 && actual <= 85) {
      const delta = Number((actual - expected).toFixed(1));
      const direction: EconomicSurpriseDirection =
        Math.abs(delta) <= 0.3
          ? 'inline_expected'
          : delta > 0
            ? 'beat_or_hotter'
            : 'miss_or_cooler';
      const sign = delta > 0 ? '+' : '';
      return {
        metric: 'PMI',
        actual,
        expected,
        prior: null,
        unit: 'index',
        delta,
        direction,
        summary: `PMI actual ${actual} vs ${expected} expected (${sign}${delta})`,
      };
    }
  }

  // 4. Central bank rate hike/cut in bps: e.g. "hikes policy rate by 25 bps" / "cuts rates by 150 bps"
  const rateBps = text.match(
    /\b(hikes?|hiked|raises?|raised|increases?|increased|lifts?|lifted|cuts?|cut|slashes?|slashed|lowers?|lowered|reduces?|reduced)\b[^.\n]{0,35}?(\d{1,3})\s*(?:bps|basis\s+points?)\b/i
  );
  if (rateBps) {
    const verb = rateBps[1].toLowerCase();
    const mag = Number(rateBps[2]);
    if (Number.isFinite(mag) && mag > 0 && mag <= 1000) {
      const isCut = /^(cut|slash|lower|reduc)/.test(verb);
      const delta = isCut ? -mag : mag;
      return {
        metric: 'Policy Rate',
        actual: delta,
        expected: null,
        prior: null,
        unit: 'bps',
        delta,
        direction: isCut ? 'miss_or_cooler' : 'beat_or_hotter',
        summary: `Policy rate ${isCut ? 'cut' : 'hike'} ${delta > 0 ? '+' : ''}${delta} bps`,
      };
    }
  }

  return null;
}

export function classifyReleasePhase(
  headlineAndBody: string,
  hasMatchedCalendar: boolean,
  economicSurprise: EconomicSurpriseExtraction | null
): ReleasePhase {
  if (!hasMatchedCalendar) return 'unscheduled';

  const isPreview = PREVIEW_PATTERNS.some((rx) => rx.test(headlineAndBody));
  const isActual =
    economicSurprise !== null || ACTUAL_RELEASE_PATTERNS.some((rx) => rx.test(headlineAndBody));
  const isPostReaction = POST_RELEASE_REACTION_PATTERNS.some((rx) => rx.test(headlineAndBody));

  if (isPreview && !isActual) return 'preview_or_consensus';
  if (isPostReaction && !isActual) return 'post_release_reaction';
  return 'actual_release';
}

export function matchScheduledCatalyst(headlineAndBody: string): {
  releaseType: 'scheduled_release' | 'unscheduled_shock';
  matchedCalendar: ScheduledMacroEvent | null;
  releasePhase: ReleasePhase;
  economicSurprise: EconomicSurpriseExtraction | null;
} {
  const lower = headlineAndBody.toLowerCase();
  const economicSurprise = extractEconomicSurprise(headlineAndBody);
  for (const item of MACRO_CATALYST_CALENDAR) {
    if (item.matchKeywords.some((kw) => lower.includes(kw))) {
      const releasePhase = classifyReleasePhase(headlineAndBody, true, economicSurprise);
      return {
        releaseType: 'scheduled_release',
        matchedCalendar: item,
        releasePhase,
        economicSurprise,
      };
    }
  }
  return {
    releaseType: 'unscheduled_shock',
    matchedCalendar: null,
    releasePhase: 'unscheduled',
    economicSurprise,
  };
}
