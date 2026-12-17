import { CentralPoolEvent, MarketContextSnapshot } from './types';
import {
  EconomicSurpriseExtraction,
  matchScheduledCatalyst,
  ReleasePhase,
} from '../config/macroCalendar';

export type MarketConfirmationStatus =
  | 'CONFIRMED'
  | 'UNCONFIRMED_FLAT'
  | 'DIVERGENT'
  | 'NO_LIVE_BENCHMARK';

export type AnticipationFlag =
  | 'priced_in_runup'
  | 'sell_the_fact_reversal'
  | 'fresh_repricing'
  | 'none';

export type SurpriseContext =
  | 'beat_or_hotter'
  | 'miss_or_cooler'
  | 'inline_expected'
  | 'unknown';

export interface ObservedBenchmarkQuote {
  symbol: string;
  price: number;
  changePct: number | null;
  change3dPct: number | null;
  change7dPct: number | null;
  /** Fixed-income yield change in basis points (e.g., -7 = -7 bps). */
  changeBps: number | null;
  /** Fixed-income 3-session yield drift in basis points (distinct from relative %). */
  change3dBps?: number | null;
  /** Normalized 1-day move magnitude in asset-specific sigma units (`|move| / typical1dSigma`). */
  zScore1d: number | null;
  isYield: boolean;
  isStaleQuote: boolean;
  source: string;
}

export interface MarketConfirmationResult {
  status: MarketConfirmationStatus;
  expectedTone: 'tightening_or_risk_off' | 'easing_or_risk_on' | 'supply_tight' | 'mixed_or_neutral';
  anticipationFlag: AnticipationFlag;
  surpriseContext: SurpriseContext;
  releasePhase?: ReleasePhase;
  economicSurprise?: EconomicSurpriseExtraction | null;
  observedBenchmarks: ObservedBenchmarkQuote[];
  maxAbsMovePct: number | null;
  maxZScore1d: number | null;
  note: string;
}

/**
 * Typical 1-day institutional 1-sigma volatility units by asset.
 * - For equities/FX/commodities/crypto: expressed in percentage points (%).
 * - For Treasury/TIPS yields (`US10Y`, `REAL10Y`): expressed in basis points (bps).
 */
export const ASSET_TYPICAL_1D_SIGMA: Record<string, number> = {
  // FX (G10 + EM) — % per day
  EURUSD: 0.45,
  GBPUSD: 0.5,
  USDJPY: 0.6,
  USDCHF: 0.5,
  USDCNY: 0.25,
  USDINR: 0.25,
  USDPKR: 0.3,
  DXY: 0.4,
  // Fixed income yields & credit/curve spreads — BASIS POINTS (bps) per day
  US10Y: 7.0,
  REAL10Y: 6.5,
  US2S10S: 6.0,
  BREAKEVEN10Y: 4.0,
  HY_OAS: 12.0,
  IG_OAS: 4.0,
  // US Equity indices, credit ETFs & single stocks — % per day
  SPX: 0.9,
  NDX: 1.2,
  MSFT: 1.4,
  JPM: 1.45,
  NVDA: 2.85,
  HYG: 0.55,
  LQD: 0.6,
  VIX: 6.5,
  // Commodities — % per day
  XAU: 0.95,
  COPPER: 1.35,
  BRENT: 1.95,
  WTI: 2.05,
  NATGAS: 4.5,
  // Digital assets — % per day
  BTC: 3.2,
  ETH: 3.8,
  SOL: 5.0,
};

const YIELD_SYMBOLS = new Set([
  'US10Y',
  'REAL10Y',
  'US2S10S',
  'BREAKEVEN10Y',
  'HY_OAS',
  'IG_OAS',
]);

/** Strict word-boundary matcher preventing substring hazards like `'bank'.includes('ban')`. */
export function hasWordPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
}

export function computeAssetSigma(symbol: string, moveVal: number): number {
  const sigma = ASSET_TYPICAL_1D_SIGMA[symbol.toUpperCase()] ?? 1.2;
  return Number((Math.abs(moveVal) / sigma).toFixed(2));
}

function lookupQuotes(
  marketContext: MarketContextSnapshot | null | undefined,
  symbols: string[]
): ObservedBenchmarkQuote[] {
  if (!marketContext) return [];
  const wanted = new Set(symbols.map((s) => s.toUpperCase()));
  const out: ObservedBenchmarkQuote[] = [];
  const seen = new Set<string>();

  for (const eq of marketContext.equities ?? []) {
    const sym = eq.symbol.toUpperCase();
    if (!wanted.has(sym) || seen.has(sym)) continue;
    seen.add(sym);
    const isYield = YIELD_SYMBOLS.has(sym);
    const changeBps =
      typeof eq.changeBps === 'number' && Number.isFinite(eq.changeBps)
        ? eq.changeBps
        : null;
    const change3dBps =
      typeof eq.change3dBps === 'number' && Number.isFinite(eq.change3dBps)
        ? eq.change3dBps
        : null;
    const changePct = isYield ? null : eq.change24hPct;
    const zScore1d = isYield
      ? changeBps !== null
        ? computeAssetSigma(sym, changeBps)
        : null
      : changePct !== null
        ? computeAssetSigma(sym, changePct)
        : null;

    out.push({
      symbol: sym,
      price: eq.priceUsd,
      changePct,
      change3dPct: eq.change3dPct ?? null,
      change7dPct: eq.change7dPct ?? null,
      changeBps,
      change3dBps,
      zScore1d,
      isYield,
      isStaleQuote: Boolean(eq.isStaleQuote),
      source: eq.source,
    });
  }

  for (const cmd of marketContext.commodities ?? []) {
    const sym = cmd.symbol.toUpperCase();
    if (!wanted.has(sym) || seen.has(sym) || typeof cmd.priceUsd !== 'number') continue;
    seen.add(sym);
    out.push({
      symbol: sym,
      price: cmd.priceUsd,
      changePct: cmd.change24hPct,
      change3dPct: cmd.change3dPct ?? null,
      change7dPct: cmd.change7dPct ?? null,
      changeBps: null,
      change3dBps: null,
      zScore1d: cmd.change24hPct !== null ? computeAssetSigma(sym, cmd.change24hPct) : null,
      isYield: false,
      isStaleQuote: false,
      source: cmd.source,
    });
  }

  for (const fx of marketContext.fx ?? []) {
    const sym = fx.pair.replace('/', '').toUpperCase();
    if (!wanted.has(sym) || seen.has(sym)) continue;
    seen.add(sym);
    const ch1d = typeof fx.change24hPct === 'number' && Number.isFinite(fx.change24hPct) ? fx.change24hPct : null;
    out.push({
      symbol: sym,
      price: fx.rate,
      changePct: ch1d,
      change3dPct: fx.change3dPct ?? null,
      change7dPct: fx.change7dPct ?? null,
      changeBps: null,
      change3dBps: null,
      zScore1d: ch1d !== null ? computeAssetSigma(sym, ch1d) : null,
      isYield: false,
      isStaleQuote: Boolean(fx.isStaleQuote),
      source: fx.source ?? 'Frankfurter/ECB',
    });
  }

  for (const coin of marketContext.crypto ?? []) {
    const sym = coin.symbol.toUpperCase();
    if (!wanted.has(sym) || seen.has(sym)) continue;
    seen.add(sym);
    out.push({
      symbol: sym,
      price: coin.priceUsd,
      changePct: coin.change24hPct,
      change3dPct: null,
      change7dPct: null,
      changeBps: null,
      change3dBps: null,
      zScore1d: coin.change24hPct !== null ? computeAssetSigma(sym, coin.change24hPct) : null,
      isYield: false,
      isStaleQuote: false,
      source: coin.source ?? 'CoinGecko',
    });
  }

  return out;
}

function inferHeadlineTone(text: string): MarketConfirmationResult['expectedTone'] {
  const riskOffPhrases = [
    'hawkish', 'rate hike', 'interest rate increase', 'higher for longer', 'tighten',
    'tightening', 'export control', 'export controls', 'sanction', 'sanctions', 'tariff',
    'tariffs', 'tariff hike', 'retaliatory tariff', 'ban', 'banned', 'blockade', 'war risk',
    'escalation', 'default', 'selloff', 'stress', 'downgrade', 'warning', 'misses estimates',
    'guidance cut', 'margin compression', 'recession', 'shutdown',
  ];
  const supplyTightPhrases = [
    'hormuz', 'bab el-mandeb', 'opec cut', 'output cut', 'mine closure', 'outage',
    'supply disruption', 'inventory draw', 'tanker seizure', 'shortage', 'force majeure',
  ];
  const riskOnPhrases = [
    'rate cut', 'dovish', 'stimulus', 'waiver', 'exemption', 'removes from sanctions',
    'removes sanctions', 'lifted sanctions', 'delay tariff', 'tariff reversal', 'tariff pause',
    'trade deal', 'liquidity facility', 'approval', 'beats estimates', 'guidance raise',
    'easing', 'de-escalation', 'ceasefire',
  ];

  const riskOffHits = riskOffPhrases.filter((p) => hasWordPhrase(text, p)).length;
  const supplyTightHits = supplyTightPhrases.filter((p) => hasWordPhrase(text, p)).length;
  const riskOnHits = riskOnPhrases.filter((p) => hasWordPhrase(text, p)).length;

  if (supplyTightHits >= 1 && riskOnHits === 0) return 'supply_tight';
  if (riskOffHits > riskOnHits) return 'tightening_or_risk_off';
  if (riskOnHits > riskOffHits) return 'easing_or_risk_on';
  return 'mixed_or_neutral';
}

function inferSurpriseContext(
  text: string,
  economicSurprise?: EconomicSurpriseExtraction | null
): SurpriseContext {
  if (economicSurprise && economicSurprise.direction !== 'unknown') {
    return economicSurprise.direction;
  }
  if (/\b(in line with|as expected|matched forecasts?|widely anticipated|already expected|telegraphed)\b/i.test(text)) {
    return 'inline_expected';
  }
  if (/\b(above forecast|above estimates|hotter than expected|beats estimates|beat expectations|stronger than expected|tops estimates|surprise hike)\b/i.test(text)) {
    return 'beat_or_hotter';
  }
  if (/\b(below forecast|below estimates|cooler than expected|misses estimates|missed expectations|weaker than expected|falls short|surprise cut)\b/i.test(text)) {
    return 'miss_or_cooler';
  }
  return 'unknown';
}

/**
 * Selects ONLY primary direct instruments for this specific headline to prevent cross-asset
 * attribution leakage (e.g., an unrelated NVDA or VIX drop falsely confirming a Pakistan or Copper article).
 */
export function selectPrimaryDirectSymbols(event: CentralPoolEvent): string[] {
  const lower = `${event.headline} ${(event.keywords ?? []).join(' ')}`.toLowerCase();
  const syms: string[] = [];
  const add = (s: string) => {
    if (!syms.includes(s)) syms.push(s);
  };

  if (/\b(nvidia|nvda)\b/.test(lower)) add('NVDA');
  if (/\b(microsoft|msft)\b/.test(lower)) add('MSFT');
  if (/\b(jpmorgan|jpm|bank of america|goldman|regional bank|cre|basel)\b/.test(lower)) add('JPM');
  if (/\b(semiconductor|chip|tsmc|asml|broadcom|nasdaq|ai chip|data cent(?:er|re))\b/.test(lower)) add('NDX');
  if (/\b(oil|crude|brent|wti|opec\+?|hormuz|iran|tanker|eia|gasoil)\b/.test(lower)) {
    add('BRENT');
    add('WTI');
  }
  if (/\b(natural gas|natgas|lng|henry hub|ttf|gas storage)\b/.test(lower)) {
    add('NATGAS');
  }
  if (/\b(credit spread|high yield|hyg|junk bond|leveraged loan|default wave|credit stress|oas)\b/.test(lower)) {
    add('HYG');
    add('HY_OAS');
  }
  if (/\b(investment grade|lqd|ig spread|corporate bond)\b/.test(lower)) {
    add('LQD');
    add('IG_OAS');
  }
  if (/\b(yield curve|2s10s|curve inversion|steepening|flattening)\b/.test(lower)) {
    add('US2S10S');
  }
  if (/\b(breakeven|inflation expectations|tips breakeven)\b/.test(lower)) {
    add('BREAKEVEN10Y');
  }
  if (/\b(gold|bullion|xau|tips|real yield)\b/.test(lower)) {
    add('XAU');
    add('REAL10Y');
  }
  if (/\b(copper|lme|codelco|escondida|industrial metal)\b/.test(lower)) add('COPPER');
  if (/\b(boj|bank of japan|yen|usdjpy|usd\/jpy|tokyo|ueda)\b/.test(lower)) add('USDJPY');
  if (/\b(ecb|european central bank|eurozone|lagarde|eurusd|eur\/usd|bund)\b/.test(lower)) add('EURUSD');
  if (/\b(boe|bank of england|gilt|sterling|gbp|uk inflation)\b/.test(lower)) add('GBPUSD');
  if (/\b(pakistan|sbp|ogra|pkr|kse-100|psx|cpec|islamabad|karachi)\b/.test(lower)) add('USDPKR');
  if (/\b(fed|fomc|powell|federal reserve|treasury|us cpi|core cpi|pce|nonfarm|payrolls|yield)\b/.test(lower)) {
    add('US10Y');
    add('DXY');
  }
  if (/\b(dollar index|dxy|dollar funding|greenback)\b/.test(lower)) add('DXY');
  if (/\b(bitcoin|btc|ethereum|eth|crypto|stablecoin|spot etf)\b/.test(lower)) add('BTC');
  if (/\b(vix|volatility|gamma|cta|vol-control)\b/.test(lower)) add('VIX');

  if (syms.length === 0) {
    add('SPX');
    add('DXY');
  }
  return syms.slice(0, 4);
}

function formatQuoteDelta(q: ObservedBenchmarkQuote): string {
  if (q.isYield && q.changeBps !== null) {
    return `${q.symbol} ${q.changeBps >= 0 ? '+' : ''}${q.changeBps.toFixed(1)}bps`;
  }
  if (q.changePct !== null) {
    const zTag = q.zScore1d !== null ? ` (${q.zScore1d.toFixed(1)}σ)` : '';
    return `${q.symbol} ${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%${zTag}`;
  }
  return `${q.symbol} ${q.price}`;
}

function detectAnticipation(
  freshQuotes: ObservedBenchmarkQuote[],
  status: MarketConfirmationStatus,
  surpriseContext: SurpriseContext
): { flag: AnticipationFlag; noteSuffix: string } {
  for (const q of freshQuotes) {
    const sigma1d = ASSET_TYPICAL_1D_SIGMA[q.symbol] ?? 1.2;

    if (q.isYield) {
      if (q.changeBps === null || !Number.isFinite(q.price)) continue;
      // Prefer explicit `change3dBps` (from Yahoo ^TNX, FRED, PointInTimeReplay) with ZERO multiplication.
      // Fall back to `change3dPct * price` only for legacy callers with positive yield levels.
      const change3dBps =
        typeof q.change3dBps === 'number' && Number.isFinite(q.change3dBps)
          ? q.change3dBps
          : q.change3dPct !== null && q.price > 0
            ? q.change3dPct * q.price
            : null;
      if (change3dBps === null) continue;
      const abs3dSigma = Math.abs(change3dBps) / (sigma1d * Math.sqrt(3));
      const abs1dSigma = Math.abs(q.changeBps) / sigma1d;

      if (abs3dSigma >= 1.4 && abs1dSigma >= 0.7 && Math.sign(change3dBps) !== Math.sign(q.changeBps)) {
        return {
          flag: 'sell_the_fact_reversal',
          noteSuffix: ` Pre-event rate drift check: ${q.symbol} moved ${change3dBps >= 0 ? '+' : ''}${change3dBps.toFixed(1)}bps over prior 3 sessions before reversing ${q.changeBps >= 0 ? '+' : ''}${q.changeBps.toFixed(1)}bps today (possible positioning unwind).`,
        };
      }
      if (abs3dSigma >= 1.4 && abs1dSigma <= 0.8) {
        return {
          flag: 'priced_in_runup',
          noteSuffix: ` Pre-event rate drift check: ${q.symbol} already moved ${change3dBps >= 0 ? '+' : ''}${change3dBps.toFixed(1)}bps over prior 3 sessions — rate catalyst appears partially anticipated.`,
        };
      }
      continue;
    }

    if (q.change3dPct === null || q.changePct === null) continue;
    const abs3dSigma = Math.abs(q.change3dPct) / (sigma1d * Math.sqrt(3));
    const abs1dSigma = Math.abs(q.changePct) / sigma1d;

    // Classic "buy the rumor / sell the fact" reversal after strong 3-session pre-news run-up
    if (abs3dSigma >= 1.4 && abs1dSigma >= 0.7 && Math.sign(q.change3dPct) !== Math.sign(q.changePct)) {
      return {
        flag: 'sell_the_fact_reversal',
        noteSuffix: ` Pre-event drift check: ${q.symbol} moved ${q.change3dPct >= 0 ? '+' : ''}${q.change3dPct.toFixed(2)}% over prior 3 sessions before reversing ${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}% today (possible buy-the-rumor / positioning unwind).`,
      };
    }

    // Already priced-in run-up: big 3-session move into event, now muted today (<= 0.80σ, well below 1.25σ confirmation)
    if (abs3dSigma >= 1.4 && abs1dSigma <= 0.8) {
      return {
        flag: 'priced_in_runup',
        noteSuffix: ` Pre-event drift check: ${q.symbol} already moved ${q.change3dPct >= 0 ? '+' : ''}${q.change3dPct.toFixed(2)}% over prior 3 sessions — headline appears partially anticipated.`,
      };
    }
  }

  if (surpriseContext === 'inline_expected' && status === 'UNCONFIRMED_FLAT') {
    return {
      flag: 'priced_in_runup',
      noteSuffix: ' Release described as in-line / anticipated; muted repricing matches consensus discounting.',
    };
  }
  if (status === 'CONFIRMED') {
    return { flag: 'fresh_repricing', noteSuffix: '' };
  }
  return { flag: 'none', noteSuffix: '' };
}

/**
 * Institutional-grade headline-vs-market confirmation & divergence engine.
 * - Uses strict word-boundary matching (never matches `'bank'` as `'ban'`)
 * - Measures Treasury/TIPS yields in basis points (`bps`), never relative `%`
 * - Uses per-asset volatility-normalized z-scores (`|move| / typical1dSigma >= 1.25σ`)
 * - Scopes to primary direct instruments only (no cross-asset attribution leaks)
 * - Excludes stale multi-day-lagged series (e.g. FRED T-3) from intraday divergence flags
 * - Distinguishes scheduled preview/consensus articles from actual releases
 * - Surfaces pre-news 3-session drift (`priced_in_runup` / `sell_the_fact_reversal`)
 */
export function evaluateMarketConfirmation(
  event: CentralPoolEvent,
  marketContext?: MarketContextSnapshot | null
): MarketConfirmationResult {
  const primarySymbols = selectPrimaryDirectSymbols(event);
  const observed = lookupQuotes(marketContext, primarySymbols);
  // Exclude stale T-1/T-3 quotes from intraday delta confirmation/divergence checks
  const freshWithDelta = observed.filter(
    (q) => !q.isStaleQuote && q.zScore1d !== null
  );

  const text = `${event.headline} ${event.sections?.event ?? ''}`;
  const calMatch = matchScheduledCatalyst(text);
  const expectedTone = inferHeadlineTone(text);
  const surpriseContext = inferSurpriseContext(text, calMatch.economicSurprise);

  // Guard against matching stale multi-day-old headlines against today's intraday price moves
  const eventMs = new Date(event.timestamp).getTime();
  const marketMs = marketContext?.updatedAt ? new Date(marketContext.updatedAt).getTime() : NaN;
  const MAX_HEADLINE_AGE_FOR_INTRADAY_MS = 36 * 60 * 60 * 1000;
  if (
    Number.isFinite(eventMs) &&
    Number.isFinite(marketMs) &&
    marketMs - eventMs > MAX_HEADLINE_AGE_FOR_INTRADAY_MS
  ) {
    const ageHours = Math.round((marketMs - eventMs) / (60 * 60 * 1000));
    return {
      status: 'NO_LIVE_BENCHMARK',
      expectedTone,
      anticipationFlag: 'none',
      surpriseContext,
      releasePhase: calMatch.releasePhase,
      economicSurprise: calMatch.economicSurprise,
      observedBenchmarks: observed,
      maxAbsMovePct: null,
      maxZScore1d: null,
      note: `Skipped intraday price confirmation: headline timestamp is ${ageHours}h older than the current market snapshot (>36h window) — today's move cannot confirm or contradict an older story.`,
    };
  }

  if (freshWithDelta.length === 0) {
    const staleNote = observed.some((q) => q.isStaleQuote)
      ? ' Only lagged T-1/T-3 close data available; skipped intraday comparison to avoid phantom divergence.'
      : '';
    return {
      status: 'NO_LIVE_BENCHMARK',
      expectedTone,
      anticipationFlag: 'none',
      surpriseContext,
      releasePhase: calMatch.releasePhase,
      economicSurprise: calMatch.economicSurprise,
      observedBenchmarks: observed,
      maxAbsMovePct: null,
      maxZScore1d: null,
      note: `No live intraday delta available for primary instruments (${primarySymbols.join(', ')}).${staleNote}`,
    };
  }

  const nonYieldPctMoves = freshWithDelta
    .filter((q) => !q.isYield && q.changePct !== null)
    .map((q) => Math.abs(q.changePct!));
  const maxAbsMovePct =
    nonYieldPctMoves.length > 0 ? Number(Math.max(...nonYieldPctMoves).toFixed(2)) : null;
  const maxZScore1d = Number(
    Math.max(...freshWithDelta.map((q) => q.zScore1d!)).toFixed(2)
  );

  // Preview / consensus articles occur BEFORE the economic print is released:
  // never treat pre-release tape movement as post-release confirmation or divergence.
  if (calMatch.releasePhase === 'preview_or_consensus') {
    const ant = detectAnticipation(freshWithDelta, 'UNCONFIRMED_FLAT', surpriseContext);
    const quoteSummary = freshWithDelta.slice(0, 3).map(formatQuoteDelta).join(', ');
    return {
      status: 'UNCONFIRMED_FLAT',
      expectedTone,
      anticipationFlag: ant.flag === 'none' ? 'priced_in_runup' : ant.flag,
      surpriseContext,
      releasePhase: calMatch.releasePhase,
      economicSurprise: calMatch.economicSurprise,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `Scheduled catalyst preview (${calMatch.matchedCalendar?.name ?? 'macro print'} not yet released; pre-event tape ${quoteSummary}) — live moves reflect pre-release positioning rather than post-release repricing.${ant.noteSuffix}`,
    };
  }

  const bySym = new Map(freshWithDelta.map((q) => [q.symbol, q]));
  const brent = bySym.get('BRENT')?.changePct ?? bySym.get('WTI')?.changePct;
  const ndx = bySym.get('NDX')?.changePct ?? bySym.get('SPX')?.changePct;
  const nvda = bySym.get('NVDA')?.changePct;
  const us10yBps = bySym.get('US10Y')?.changeBps;
  const usdjpy = bySym.get('USDJPY')?.changePct;
  const vix = bySym.get('VIX')?.changePct;

  const isInflationOrRateSurpriseHot =
    calMatch.economicSurprise !== null &&
    calMatch.economicSurprise.direction === 'beat_or_hotter' &&
    ['CPI', 'Core CPI', 'PCE', 'Core PCE', 'Policy Rate'].includes(calMatch.economicSurprise.metric);
  const isInflationOrRateSurpriseCool =
    calMatch.economicSurprise !== null &&
    calMatch.economicSurprise.direction === 'miss_or_cooler' &&
    ['CPI', 'Core CPI', 'PCE', 'Core PCE', 'Policy Rate'].includes(calMatch.economicSurprise.metric);

  const isHawkishHeadline =
    isInflationOrRateSurpriseHot ||
    ['hawkish', 'rate hike', 'interest rate increase', 'hotter cpi', 'hotter than expected', 'higher for longer']
      .some((p) => hasWordPhrase(text, p));
  const isDovishHeadline =
    isInflationOrRateSurpriseCool ||
    ['dovish', 'rate cut', 'cooler than expected', 'cooler cpi', 'disinflation', 'easing']
      .some((p) => hasWordPhrase(text, p));
  const isBojHawkish =
    (hasWordPhrase(text, 'boj') || hasWordPhrase(text, 'bank of japan') || hasWordPhrase(text, 'ueda')) &&
    ['hike', 'rate increase', 'tightening', 'normalization', 'intervention'].some((p) => hasWordPhrase(text, p));

  const surprisePrefix = calMatch.economicSurprise ? `[${calMatch.economicSurprise.summary}] ` : '';
  const metaFields = {
    releasePhase: calMatch.releasePhase,
    economicSurprise: calMatch.economicSurprise,
  };

  // 1. Supply-tightening energy headline while crude drops >= 0.75σ (~-1.5%+)
  if (expectedTone === 'supply_tight' && typeof brent === 'number' && brent <= -1.4) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: supply-tightening headline while crude fell (${brent.toFixed(2)}% 1D, ${computeAssetSigma('BRENT', brent)}σ) — indicates offsetting demand concern or unconfirmed physical disruption.${ant.noteSuffix}`,
    };
  }

  // 2. Hawkish / hot-inflation headline while LIVE US10Y yield falls >= 6 bps (measured in bps, NOT %)
  if (isHawkishHeadline && typeof us10yBps === 'number' && us10yBps <= -6.0) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: hawkish/inflation headline while live US10Y fell ${us10yBps.toFixed(1)} bps (${computeAssetSigma('US10Y', us10yBps)}σ) — indicates prior pricing-in or growth-scare bid in Treasuries.${ant.noteSuffix}`,
    };
  }

  // 2b. Dovish / cooler-CPI headline while LIVE US10Y yield rises >= 7 bps
  if (isDovishHeadline && !isHawkishHeadline && typeof us10yBps === 'number' && us10yBps >= 7.0) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: dovish/disinflation headline while live US10Y rose +${us10yBps.toFixed(1)} bps (${computeAssetSigma('US10Y', us10yBps)}σ) — indicates fiscal/term-premium pressure or sell-the-fact rate repricing.${ant.noteSuffix}`,
    };
  }

  // 2c. Hawkish BoJ / JPY intervention headline while USD/JPY weakens (rises >= 0.8%, >= 1.3σ)
  if (isBojHawkish && typeof usdjpy === 'number' && usdjpy >= 0.8) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: hawkish BoJ signal while USD/JPY rose +${usdjpy.toFixed(2)}% (${computeAssetSigma('USDJPY', usdjpy)}σ, yen weakened) — indicates dovish guidance offset or carry persistence.${ant.noteSuffix}`,
    };
  }

  // 3. Risk-off equity headline while NDX/SPX rallies >= 1.25σ
  if (
    expectedTone === 'tightening_or_risk_off' &&
    typeof ndx === 'number' &&
    ndx >= 1.5 &&
    (vix == null || vix <= -4)
  ) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: tightening/risk-off headline alongside equity rally (+${ndx.toFixed(2)}% 1D) — indicates positioning relief or headline already discounted.${ant.noteSuffix}`,
    };
  }

  // 4. Easing / supportive headline while direct equities drop >= 1.25σ
  if (
    expectedTone === 'easing_or_risk_on' &&
    ((typeof ndx === 'number' && ndx <= -1.5) || (typeof nvda === 'number' && nvda <= -3.6))
  ) {
    const ant = detectAnticipation(freshWithDelta, 'DIVERGENT', surpriseContext);
    return {
      status: 'DIVERGENT',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Divergence: supportive/easing headline alongside equity drawdown (${(ndx ?? nvda ?? 0).toFixed(2)}% 1D) — check whether easing reflects crisis stress or sell-the-fact unwind.${ant.noteSuffix}`,
    };
  }

  // Volatility-normalized confirmation gate: >= 1.25σ move in a PRIMARY direct asset
  const quoteSummary = freshWithDelta.slice(0, 3).map(formatQuoteDelta).join(', ');
  if (maxZScore1d >= 1.25) {
    const ant = detectAnticipation(freshWithDelta, 'CONFIRMED', surpriseContext);
    return {
      status: 'CONFIRMED',
      expectedTone,
      anticipationFlag: ant.flag,
      surpriseContext,
      ...metaFields,
      observedBenchmarks: observed,
      maxAbsMovePct,
      maxZScore1d,
      note: `${surprisePrefix}Volatility-confirmed repricing on primary benchmark (${quoteSummary}; peak ${maxZScore1d.toFixed(2)}σ).${ant.noteSuffix}`,
    };
  }

  const ant = detectAnticipation(freshWithDelta, 'UNCONFIRMED_FLAT', surpriseContext);
  return {
    status: 'UNCONFIRMED_FLAT',
    expectedTone,
    anticipationFlag: ant.flag,
    surpriseContext,
    ...metaFields,
    observedBenchmarks: observed,
    maxAbsMovePct,
    maxZScore1d,
    note: `${surprisePrefix}Muted primary pricing (${quoteSummary}; peak ${maxZScore1d.toFixed(2)}σ < 1.25σ threshold) — within routine daily noise.${ant.noteSuffix}`,
  };
}
