import {
  CausalEvidenceChain,
  CentralPoolEvent,
  DistributionResult,
  EconomicEventLink,
  MarketContextSnapshot,
  MarketRegimeSnapshot,
  MarketRegimeTag,
  RippleAlert,
  StakeExposureRole,
  StakeExposureSpec,
  UserPriority,
  UserProfile,
} from './types';
import { buildCausalEvidenceChain, stripNegatedAbsenceClauses } from './engine';
import { classifyEventArchetypes, EVENT_ARCHETYPES } from './archetypeEngine';
import {
  evaluateMarketConfirmation,
  hasWordPhrase,
  MarketConfirmationResult,
} from './marketConfirmation';
import { auditNeutralityAndBias, NeutralityAuditResult } from './neutralityAuditor';
import {
  buildRollingStorylines,
  deriveStorylineKey,
  PersistedThesisSnapshot,
  StorylineThread,
} from './storylineEngine';
import {
  EconomicSurpriseExtraction,
  matchScheduledCatalyst,
  ReleasePhase,
} from '../config/macroCalendar';
import { mapPriorityToSectors } from './sectorMapping';
import { linkConnectedEconomicEvents } from './economicLinker';

export type CellForceDirection =
  | 'pressure'
  | 'supportive'
  | 'two_sided'
  | 'watch'
  | 'indirect_ripple'
  | 'neutral';

export type CompoundInteractionKind = 'reinforcing' | 'offsetting' | 'domino' | 'regime_conflict';

export type RelationshipCertainty =
  | 'corroborated'
  | 'evidenced_domino'
  | 'parallel_cooccurrence'
  | 'theoretical_channel'
  | 'structural_path'
  | 'uncertain';

export type AttributionConfidenceLevel = 'high' | 'moderate' | 'low' | 'unattributable';

/**
 * Independent 4-axis evaluation preventing conflation of event relevance,
 * transmission mechanism credibility, realized market move, and causal attribution.
 */
export interface FourAxisEventAssessment {
  relevance: {
    relevant: boolean;
    score: number; // 0..100
    matchedStakeSlots: Array<1 | 2 | 3>;
    note: string;
  };
  transmission: {
    credible: boolean;
    confidence: number; // 0..1
    mechanismCount: number;
    primaryChannels: string[];
  };
  marketOutcome: {
    status: MarketConfirmationResult['status'];
    maxZScore1d: number | null;
    primaryBenchmarks: string[];
    anticipationFlag: MarketConfirmationResult['anticipationFlag'];
  };
  attribution: {
    level: AttributionConfidenceLevel;
    score: number; // 0..1
    concurrentSameSessionCount: number;
    note: string;
  };
}

export interface IndependentEventEntry {
  eventId: string;
  accessionCode: string;
  shortLabel: string;
  headline: string;
  reason: string;
}

export interface SynthesisCacheStatus {
  status: 'fresh_computed' | 'cache_hit' | 'stale_fallback';
  isStale: boolean;
  staleReason: string | null;
  cacheAgeMinutes: number;
  cachedHash: string | null;
}

export type MacroJurisdiction = 'US' | 'EU' | 'UK' | 'JP' | 'CN' | 'PK' | 'GLOBAL';

export type MacroCompositeCode =
  | 'STAGFLATION_RISK'
  | 'POLICY_ERROR_RISK'
  | 'REFLATION_OVERHEAT'
  | 'GOLDILOCKS'
  | 'GROWTH_SCARE_DISINFLATION'
  | 'EMERGENCY_EASING_STRESS'
  | 'DOLLAR_SQUEEZE_EM_TRANSMISSION'
  | 'NONE';

export interface MacroCompositeAssessment {
  code: MacroCompositeCode;
  label: string;
  explanation: string;
  evidenceAccessions: string[];
  /** True when opposing signals amplify risk rather than cancelling out (e.g. Stagflation). */
  isNonCancellingTrap: boolean;
  /** Primary economic jurisdiction where this composite state was detected (or 'GLOBAL' for cross-border). */
  jurisdiction?: MacroJurisdiction;
  /** Optional high-significance global macro backdrop accessions evaluated alongside user-routed items. */
  backdropAccessions?: string[];
}

export interface WholePictureEventColumn {
  eventId: string;
  accessionCode: string;
  shortLabel: string;
  headline: string;
  domain: string;
  timestamp: string;
  globalSignificance: number;
  sourceCount: number;
  deliveryLane: 'prompt_interrupt' | 'at_convenience' | 'other';
  /** True when backfilled from prior-day archived dispatches (preserves original deliveryLane). */
  isPriorDayArchive?: boolean;
  /** True when routed as Prompt Interrupt despite muted (<1.25σ) live primary pricing. */
  unconfirmedInterruptFlag: boolean;
  releaseType: 'scheduled_release' | 'unscheduled_shock';
  releasePhase?: ReleasePhase;
  economicSurprise?: EconomicSurpriseExtraction | null;
  calendarName: string | null;
  archetypeCodes: string[];
  marketConfirmation: MarketConfirmationResult;
  fourAxisAssessment: FourAxisEventAssessment;
  causalEvidenceChain?: CausalEvidenceChain;
}

export interface StakeEventCell {
  eventId: string;
  accessionCode: string;
  force: CellForceDirection;
  mechanismLabel: string;
  matchedTerms: string[];
}

export interface StakeMatrixRow {
  slot: 1 | 2 | 3;
  focusTitle: string;
  domain: string;
  exposureSpec: Required<StakeExposureSpec>;
  cells: StakeEventCell[];
  pressureCount: number;
  supportiveCount: number;
  twoSidedCount: number;
  watchCount?: number;
  indirectCount: number;
  netPattern:
    | 'converging_pressure'
    | 'converging_support'
    | 'offsetting_tension'
    | 'regime_trap'
    | 'active_monitoring'
    | 'single_driver'
    | 'quiet';
  combinedSummary: string;
  stabilizingFactors: string[];
  pressureFactors: string[];
  watchpoints: string[];
}

export interface CompoundInteraction {
  kind: CompoundInteractionKind;
  stakeSlot: 1 | 2 | 3;
  stakeTitle: string;
  involvedAccessions: string[];
  relationshipCertainty: RelationshipCertainty;
  headline: string;
  mechanism: string;
  causalityNote: string;
}

/** Surfaces hidden cross-stake concentration when one macro shock hits >=2 of a user's 3 stakes simultaneously. */
export interface SharedFactorStress {
  factor: string;
  affectedStakeSlots: Array<1 | 2 | 3>;
  affectedStakeTitles: string[];
  triggerAccessions: string[];
  regimeAmplifier: string | null;
  summary: string;
}

export interface PortfolioWholePicture {
  userId: string;
  profileLabel: string;
  queueHash: string;
  generatedAt: string;
  synthesisMode: 'deterministic_matrix' | 'gemini_stage2_projected';
  modelUsed: string | null;
  cacheStatus: SynthesisCacheStatus;
  regimeTag: string;
  activeRegimes: MarketRegimeTag[];
  regimeNote: string;
  macroComposite: MacroCompositeAssessment;
  events: WholePictureEventColumn[];
  independentEvents: IndependentEventEntry[];
  matrixRows: StakeMatrixRow[];
  interactions: CompoundInteraction[];
  sharedFactorStress?: SharedFactorStress[];
  connectedEconomicChains?: EconomicEventLink[];
  activeStorylines: StorylineThread[];
  executiveWholePicture: string;
  independentCatalystDisclaimer: string;
  neutralityAudit: NeutralityAuditResult;
  boundaryNotice: string;
}

const KNOWN_TICKER_REGEX =
  /\b(NVDA|AVGO|TSM|ASML|AMD|INTC|MSFT|AMZN|GOOGL|AAPL|META|LMT|RTX|NOC|JPM|BAC|GS|C|WFC|KRE|SPX|NDX|XAU|GLD|USO|CPER|UUP|TLT|DXY|VIX|BTC|ETH|SOL|US10Y|REAL10Y|HYG|LQD|NATGAS|EUR\/USD|USD\/JPY|GBP\/USD|USD\/PKR|EURUSD|USDJPY|USDPKR|BRENT|WTI|COPPER|KSE-100)\b/gi;

const MANDATORY_INTELLIGENCE_BOUNDARY =
  'Intelligence only — neutral cross-event observation with two-sided channels. No investment, trading, allocation, or hedging recommendation is made or implied.';

/** Browser- & Node-safe deterministic hex hash (dual 32-bit FNV-1a). */
export function computeQueueHash(parts: string[]): string {
  const input = parts.join('|');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `qh-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function resolveStakeExposureSpec(priority: UserPriority): Required<StakeExposureSpec> {
  const explicit = priority.exposureSpec;
  const combined = `${priority.focusTitle} ${priority.exposureContext} ${priority.keywords.join(' ')}`;
  const extractedTickers = Array.from(
    new Set((combined.match(KNOWN_TICKER_REGEX) ?? []).map((t) => t.toUpperCase()))
  ).slice(0, 8);

  const lower = combined.toLowerCase();
  const inferredBenchmarks = new Set<string>(explicit?.benchmarks ?? []);
  if (/\b(semis|semiconductors|nvidia|nasdaq|tech|ai|cloud|hyperscaler)\b/.test(lower)) inferredBenchmarks.add('NDX');
  if (/\b(gold|xau|bullion|real yield|real yields|tips)\b/.test(lower)) {
    inferredBenchmarks.add('XAU');
    inferredBenchmarks.add('REAL10Y');
  }
  if (/\b(crude|brent|wti|oil|energy|opec|hormuz|diesel|ogra)\b/.test(lower)) {
    inferredBenchmarks.add('BRENT');
    inferredBenchmarks.add('WTI');
  }
  if (/\b(natural gas|natgas|lng|henry hub|ttf)\b/.test(lower)) inferredBenchmarks.add('NATGAS');
  if (/\b(copper|metals|industrial|mining)\b/.test(lower)) inferredBenchmarks.add('COPPER');
  if (/\b(jpy|yen|boj|carry|usdjpy)\b/.test(lower)) inferredBenchmarks.add('USDJPY');
  if (/\b(eur|euro|ecb|eurusd)\b/.test(lower)) inferredBenchmarks.add('EURUSD');
  if (/\b(dxy|dollar|funding|sovereign|em fx)\b/.test(lower)) inferredBenchmarks.add('DXY');
  if (/\b(credit|high yield|hyg|junk|spread|leveraged|corporate bond)\b/.test(lower)) inferredBenchmarks.add('HYG');
  if (/\b(bank|banks|jpm|yield curve|fed|fomc|treasury|rates)\b/.test(lower)) inferredBenchmarks.add('US10Y');
  if (/\b(pakistan|pkr|sbp|kse|imf|cpec)\b/.test(lower)) inferredBenchmarks.add('USDPKR');
  if (/\b(bitcoin|btc|crypto|ethereum|stablecoin)\b/.test(lower)) inferredBenchmarks.add('BTC');
  if (inferredBenchmarks.size === 0) inferredBenchmarks.add('SPX');

  const inferredChannels = new Set<string>(explicit?.channels ?? []);
  if (/\b(export control|tariff|sanction|entity list)\b/.test(lower)) inferredChannels.add('trade_and_sanctions');
  if (/\b(capex|earnings|guidance|margin|gpu)\b/.test(lower)) inferredChannels.add('earnings_and_capex');
  if (/\b(rate|rates|yield|yields|fed|ecb|boj|sbp|inflation|cpi|pce)\b/.test(lower)) inferredChannels.add('rates_and_inflation');
  if (/\b(carry|fx|spread|funding|dollar|pkr|imf)\b/.test(lower)) inferredChannels.add('fx_and_liquidity');
  if (/\b(hormuz|shipping|tanker|freight|war risk|chokepoint)\b/.test(lower)) inferredChannels.add('supply_chain_and_freight');
  if (/\b(credit|bank|banks|deposit|default|reserve|basel)\b/.test(lower)) inferredChannels.add('credit_and_balance_sheet');
  if (inferredChannels.size === 0) inferredChannels.add('macro_cross_asset');

  const inferredGeo = new Set<string>(explicit?.geography ?? []);
  if (/\b(us|u\.s\.|nasdaq|fed|sec|wall street|nyse|nvda|msft|jpm)\b/.test(lower)) inferredGeo.add('US');
  if (/\b(pakistan|pkr|sbp|ogra|cpec|islamabad|karachi|kse)\b/.test(lower)) inferredGeo.add('PK');
  if (/\b(china|pboc|beijing|yuan|cny|deepseek)\b/.test(lower)) inferredGeo.add('CN');
  if (/\b(taiwan|tsmc)\b/.test(lower)) inferredGeo.add('TW');
  if (/\b(japan|boj|yen|tokyo)\b/.test(lower)) inferredGeo.add('JP');
  if (/\b(euro|ecb|eu|uk|boe|gilt|eurozone)\b/.test(lower)) inferredGeo.add('EU/UK');
  if (/\b(iran|hormuz|red sea|middle east|opec|saudi|gulf)\b/.test(lower)) inferredGeo.add('MENA');
  if (inferredGeo.size === 0) inferredGeo.add('GLOBAL');

  let inferredRole: StakeExposureRole = 'long_asset';
  if (explicit?.exposureRole) {
    inferredRole = explicit.exposureRole;
  } else if (/\b(short|inverse|bearish hedge|net short)\b/.test(lower)) {
    inferredRole = 'short_asset';
  } else if (/\b(importer|import bill|pakistan|logistics|diesel|ogra|freight|airlines|fuel cost)\b/.test(lower)) {
    inferredRole = 'net_importer';
  } else if (/\b(exporter|producer|upstream|e&p|mining|refiner|opec)\b/.test(lower)) {
    inferredRole = 'net_exporter';
  } else if (/\b(bank|banks|jpm|lender|money-center|net interest margin)\b/.test(lower)) {
    inferredRole = 'rate_receiver';
  } else if (/\b(borrower|reit|real estate|leveraged|refinancing|mortgage|debt service)\b/.test(lower)) {
    inferredRole = 'rate_borrower';
  }

  return {
    tickers: explicit?.tickers && explicit.tickers.length > 0 ? explicit.tickers : extractedTickers,
    benchmarks: Array.from(inferredBenchmarks).slice(0, 5),
    channels: Array.from(inferredChannels).slice(0, 4),
    geography: Array.from(inferredGeo).slice(0, 4),
    horizon: explicit?.horizon ?? 'swing',
    exposureRole: inferredRole,
  };
}

/**
 * Infers the primary economic jurisdiction of an event so domestic 2×2 macro states
 * (e.g., US Stagflation vs. Pakistan Inflation) never falsely conflate unrelated economies.
 */
export function inferEventJurisdiction(event: CentralPoolEvent): MacroJurisdiction {
  const headlineAndEvent = `${event.headline} ${event.sections?.event ?? ''}`.toLowerCase();
  const regionLower = (event.region ?? '').toLowerCase();
  const kwLower = (event.keywords ?? []).join(' ').toLowerCase();
  const text = `${headlineAndEvent} ${kwLower}`;

  if (/\b(pakistan|sbp|state bank of pakistan|ogra|pkr|kibor|kse-100|psx|islamabad|karachi|fbr|cpec)\b/.test(text) || /\bpakistan\b/.test(regionLower)) {
    return 'PK';
  }
  if (/\b(bank of japan|boj|jgb|tokyo|japan|yen|usdjpy|usd\/jpy|ueda)\b/.test(text) || /\bjapan\b/.test(regionLower)) {
    return 'JP';
  }
  if (/\b(pboc|china|chinese|beijing|yuan|cny|shanghai|shenzhen)\b/.test(text) || /\bchina\b/.test(regionLower)) {
    return 'CN';
  }
  if (/\b(ecb|european central bank|eurozone|euro area|bund|lagarde|hicp|german|france|italy)\b/.test(text) || /\beuro/.test(regionLower)) {
    return 'EU';
  }
  if (/\b(bank of england|boe|gilt|uk|britain|british|sterling|gbp|bailey|ons)\b/.test(text) || /\b(uk|united kingdom)\b/.test(regionLower)) {
    return 'UK';
  }
  if (/\b(u\.s\.|us\b|united states|federal reserve|fomc|powell|bls|bea|nonfarm|non-farm|treasury|us10y|us2y|cpi|pce|ism|nasdaq|s&p|wall street|sec)\b/.test(text) || /\b(us|united states|north america)\b/.test(regionLower)) {
    return 'US';
  }
  return 'GLOBAL';
}

interface JurisdictionSignalBucket {
  hotInflationIds: string[];
  coolInflationIds: string[];
  weakLaborGrowthIds: string[];
  strongLaborGrowthIds: string[];
  hawkishPolicyIds: string[];
  dovishPolicyIds: string[];
  creditStressIds: string[];
  emFxStressIds: string[];
}

function emptyBucket(): JurisdictionSignalBucket {
  return {
    hotInflationIds: [],
    coolInflationIds: [],
    weakLaborGrowthIds: [],
    strongLaborGrowthIds: [],
    hawkishPolicyIds: [],
    dovishPolicyIds: [],
    creditStressIds: [],
    emFxStressIds: [],
  };
}

/**
 * Jurisdiction-Aware 2×2 Institutional Macro Composite State Detector
 * (`Growth/Labor ↑/↓ × Inflation ↑/↓ × Policy Stance × Credit Stress` per economy + cross-border spillover).
 * - Driven by classified archetypes, structured numeric economic surprises, AND negation-stripped lexical signals.
 * - Excludes pre-release preview/consensus articles so an upcoming print never triggers Stagflation prematurely.
 * - Prevents cross-country false positives (e.g., Pakistan inflation + US payrolls will NOT fire domestic Stagflation).
 */
export function detectMacroCompositeState(
  events: CentralPoolEvent[],
  options?: { backdropAccessions?: string[] }
): MacroCompositeAssessment {
  const buckets = new Map<MacroJurisdiction, JurisdictionSignalBucket>();
  const getBucket = (jur: MacroJurisdiction): JurisdictionSignalBucket => {
    let b = buckets.get(jur);
    if (!b) {
      b = emptyBucket();
      buckets.set(jur, b);
    }
    return b;
  };

  for (const ev of events) {
    const raw = `${ev.headline} ${ev.sections?.event ?? ''}`;
    const cal = matchScheduledCatalyst(raw);
    // Preview articles describe an upcoming release — never let pre-release chatter fire a realized macro regime trap
    if (cal.releasePhase === 'preview_or_consensus') continue;

    const t = stripNegatedAbsenceClauses(raw).replace(
      /\b(?:no|not|avoids?|averted|prevented|without)\s+(?:a\s+|an\s+|any\s+)?(?:recession|default|bank failure|credit stress|deposit run|turmoil|liquidity crunch|inflation|rate hike|stagflation)\b/gi,
      ' '
    );
    const jur = inferEventJurisdiction(ev);
    const bucket = getBucket(jur);
    const archCodes = new Set(classifyEventArchetypes(ev).map((m) => m.archetype.code));
    const surprise = cal.economicSurprise;

    const isHotInflationBySurprise =
      surprise !== null &&
      surprise.direction === 'beat_or_hotter' &&
      ['CPI', 'Core CPI', 'PCE', 'Core PCE'].includes(surprise.metric);
    const isCoolInflationBySurprise =
      surprise !== null &&
      surprise.direction === 'miss_or_cooler' &&
      ['CPI', 'Core CPI', 'PCE', 'Core PCE'].includes(surprise.metric);
    const isWeakLaborBySurprise =
      surprise !== null &&
      ((surprise.direction === 'miss_or_cooler' && ['NFP', 'PMI', 'GDP'].includes(surprise.metric)) ||
        (surprise.direction === 'beat_or_hotter' && surprise.metric === 'Unemployment Rate'));
    const isStrongLaborBySurprise =
      surprise !== null &&
      ((surprise.direction === 'beat_or_hotter' && ['NFP', 'PMI', 'GDP'].includes(surprise.metric)) ||
        (surprise.direction === 'miss_or_cooler' && surprise.metric === 'Unemployment Rate'));
    const isHawkishBySurprise =
      surprise !== null && surprise.metric === 'Policy Rate' && surprise.direction === 'beat_or_hotter';
    const isDovishBySurprise =
      surprise !== null && surprise.metric === 'Policy Rate' && surprise.direction === 'miss_or_cooler';

    if (
      isHotInflationBySurprise ||
      /\b(hotter cpi|hot cpi|sticky inflation|inflation accelerates|inflation stalls|inflation rebounds|inflation rises|core cpi above|core pce above|prices paid surges?|oil price shock|high inflation|inflation surges?)\b/i.test(t)
    ) {
      bucket.hotInflationIds.push(ev.accessionCode);
    }
    if (
      isCoolInflationBySurprise ||
      /\b(cooler cpi|cooling inflation|disinflation|inflation falls|inflation eases|cpi below forecast|pce slows|inflation cools)\b/i.test(t)
    ) {
      bucket.coolInflationIds.push(ev.accessionCode);
    }
    if (
      isWeakLaborBySurprise ||
      /\b(unemployment rises|unemployment jumps|unemployment spikes|low employment|weak payrolls|payrolls miss|jobs miss|jobless claims surge|layoffs surge|pmi contraction|falls below 50|gdp contracts|recession|hiring stalls|labor market weakens|weak employment)\b/i.test(t)
    ) {
      bucket.weakLaborGrowthIds.push(ev.accessionCode);
    }
    if (
      isStrongLaborBySurprise ||
      /\b(strong payrolls|payrolls beat|jobs beat|unemployment falls|gdp beats|retail sales beat|pmi expansion|robust demand|strong hiring|booming labor)\b/i.test(t)
    ) {
      bucket.strongLaborGrowthIds.push(ev.accessionCode);
    }
    if (
      isHawkishBySurprise ||
      archCodes.has('MACRO.CB.FED_HAWKISH_SURPRISE') ||
      /\b(hawkish|rate hike|interest rate increase|higher for longer|balance-sheet normalization|quantitative tightening|tightens policy)\b/i.test(t)
    ) {
      bucket.hawkishPolicyIds.push(ev.accessionCode);
    }
    if (
      isDovishBySurprise ||
      archCodes.has('MACRO.CB.FED_DOVISH_PIVOT') ||
      /\b(rate cut|dovish pivot|emergency liquidity facility|liquidity facility|quantitative easing|cuts interest rate)\b/i.test(t)
    ) {
      bucket.dovishPolicyIds.push(ev.accessionCode);
    }
    if (
      archCodes.has('MICRO.BANKS.CREDIT_STRESS_NIM') ||
      archCodes.has('MKT.CREDIT.HY_SPREAD_DEFAULT_WAVE') ||
      archCodes.has('MACRO.LIQUIDITY.SOVEREIGN_STRESS') ||
      /\b(bank failure|credit stress|default wave|deposit run|cre losses|sovereign stress|turmoil|liquidity crunch|chapter 11|systemic credit|margin call|forced liquidation|spread widening|high-yield stress|sovereign downgrade)\b/i.test(t)
    ) {
      bucket.creditStressIds.push(ev.accessionCode);
    }
    if (
      archCodes.has('FX.EM.SOVEREIGN_DEVALUATION_IMF') ||
      (jur === 'PK' && /\b(devaluation|fx reserves|imf|pkr falls|rupee slides|external financing|eurobond|rollover)\b/i.test(t)) ||
      /\b(capital outflow|currency crisis|sovereign default|fx reserve drawdown|imf bailout)\b/i.test(t)
    ) {
      bucket.emFxStressIds.push(ev.accessionCode);
    }
  }

  const uniq = (arr: string[]) => Array.from(new Set(arr));
  const backdropSet = new Set(options?.backdropAccessions ?? []);
  const attachMeta = (
    base: Omit<MacroCompositeAssessment, 'jurisdiction' | 'backdropAccessions'>,
    jurisdiction: MacroJurisdiction
  ): MacroCompositeAssessment => {
    const usedBackdrop = base.evidenceAccessions.filter((a) => backdropSet.has(a));
    return {
      ...base,
      jurisdiction,
      ...(usedBackdrop.length > 0 ? { backdropAccessions: usedBackdrop } : {}),
    };
  };

  // Evaluate domestic 2×2 macro states per jurisdiction (never mixing e.g. PK inflation with US payrolls).
  // Any untagged 'GLOBAL' item may pair with a jurisdiction only if the other leg is present.
  const globalBucket = buckets.get('GLOBAL') ?? emptyBucket();
  const evalJurisdictions: MacroJurisdiction[] = ['US', 'EU', 'UK', 'JP', 'CN', 'PK', 'GLOBAL'];

  // Priority order: Non-cancelling traps first across all jurisdictions, then directional regimes
  for (const jur of evalJurisdictions) {
    const b = buckets.get(jur);
    if (!b) continue;
    const hotInf = jur === 'GLOBAL' ? b.hotInflationIds : [...b.hotInflationIds, ...globalBucket.hotInflationIds];
    const weakLab = jur === 'GLOBAL' ? b.weakLaborGrowthIds : [...b.weakLaborGrowthIds, ...globalBucket.weakLaborGrowthIds];
    const dovPol = jur === 'GLOBAL' ? b.dovishPolicyIds : [...b.dovishPolicyIds, ...globalBucket.dovishPolicyIds];
    const hawkPol = jur === 'GLOBAL' ? b.hawkishPolicyIds : [...b.hawkishPolicyIds, ...globalBucket.hawkishPolicyIds];
    const credStr = jur === 'GLOBAL' ? b.creditStressIds : [...b.creditStressIds, ...globalBucket.creditStressIds];
    const jurTag = jur === 'GLOBAL' ? '' : ` [${jur}]`;

    // 1. STAGFLATION: Hot Inflation + Weak Employment/Growth (NON-CANCELLING TRAP!)
    if (hotInf.length > 0 && weakLab.length > 0 && (b.hotInflationIds.length > 0 || b.weakLaborGrowthIds.length > 0)) {
      return attachMeta(
        {
          code: 'STAGFLATION_RISK',
          label: `Stagflation Cross-Current${jurTag} (Non-Cancelling)`,
          explanation:
            `Concurrent elevated inflation and weakening employment/growth signals${jurTag} do NOT cancel out — central banks face a dual-mandate constraint where easing risks de-anchoring inflation while tightening deepens growth drag, often pressuring both equities and long-duration bonds simultaneously.`,
          evidenceAccessions: uniq([...hotInf, ...weakLab]),
          isNonCancellingTrap: true,
        },
        jur
      );
    }

    // 2. EMERGENCY EASING UNDER CREDIT STRESS
    if (dovPol.length > 0 && credStr.length > 0 && (b.dovishPolicyIds.length > 0 || b.creditStressIds.length > 0)) {
      return attachMeta(
        {
          code: 'EMERGENCY_EASING_STRESS',
          label: `Crisis / Liquidity Backstop Regime${jurTag}`,
          explanation:
            `Dovish liquidity action coincides with active credit/sovereign stress${jurTag} — unlike benign disinflation rate cuts, emergency easing often accompanies near-term equity volatility, bank NIM compression, and flight-to-quality flows before liquidity stabilizes.`,
          evidenceAccessions: uniq([...dovPol, ...credStr]),
          isNonCancellingTrap: true,
        },
        jur
      );
    }

    // 3. POLICY-ERROR RISK: Hawkish Central Bank + Weak Growth/Labor
    if (hawkPol.length > 0 && weakLab.length > 0 && (b.hawkishPolicyIds.length > 0 || b.weakLaborGrowthIds.length > 0)) {
      return attachMeta(
        {
          code: 'POLICY_ERROR_RISK',
          label: `Tightening Into Slowdown${jurTag} (Policy-Error Risk)`,
          explanation:
            `Hawkish policy signals coincide with softening labor/growth data${jurTag} — markets frequently price flatter/inverted yield curves (front-end sticky, long-end falling on growth caution) and cyclical equity pressure.`,
          evidenceAccessions: uniq([...hawkPol, ...weakLab]),
          isNonCancellingTrap: true,
        },
        jur
      );
    }
  }

  // 4. CROSS-BORDER SPILLOVER: US Hawkish/Hot Inflation + EM/Pakistan FX or Sovereign Stress
  const usBucket = buckets.get('US') ?? emptyBucket();
  const usTighteningIds = uniq([...usBucket.hawkishPolicyIds, ...usBucket.hotInflationIds]);
  const emStressIds = uniq([
    ...(buckets.get('PK')?.emFxStressIds ?? []),
    ...(buckets.get('PK')?.creditStressIds ?? []),
    ...(buckets.get('GLOBAL')?.emFxStressIds ?? []),
  ]);
  if (usTighteningIds.length > 0 && emStressIds.length > 0) {
    return attachMeta(
      {
        code: 'DOLLAR_SQUEEZE_EM_TRANSMISSION',
        label: 'Cross-Border Dollar Squeeze → EM / Sovereign FX Transmission',
        explanation:
          'US hawkish rate/inflation pressure coincides with emerging-market / Pakistan external-balance or FX reserve stress — tighter dollar liquidity widens sovereign spreads, raises USD debt-service costs, and constrains domestic central-bank easing space.',
        evidenceAccessions: uniq([...usTighteningIds, ...emStressIds]),
        isNonCancellingTrap: true,
      },
      'GLOBAL'
    );
  }

  // Non-trap directional 2×2 regimes per jurisdiction
  for (const jur of evalJurisdictions) {
    const b = buckets.get(jur);
    if (!b) continue;
    const hotInf = jur === 'GLOBAL' ? b.hotInflationIds : [...b.hotInflationIds, ...globalBucket.hotInflationIds];
    const coolInf = jur === 'GLOBAL' ? b.coolInflationIds : [...b.coolInflationIds, ...globalBucket.coolInflationIds];
    const strongLab = jur === 'GLOBAL' ? b.strongLaborGrowthIds : [...b.strongLaborGrowthIds, ...globalBucket.strongLaborGrowthIds];
    const weakLab = jur === 'GLOBAL' ? b.weakLaborGrowthIds : [...b.weakLaborGrowthIds, ...globalBucket.weakLaborGrowthIds];
    const jurTag = jur === 'GLOBAL' ? '' : ` [${jur}]`;

    // 5. REFLATION / OVERHEAT
    if (hotInf.length > 0 && strongLab.length > 0 && (b.hotInflationIds.length > 0 || b.strongLaborGrowthIds.length > 0)) {
      return attachMeta(
        {
          code: 'REFLATION_OVERHEAT',
          label: `Reflation / Overheating Impulse${jurTag}`,
          explanation:
            `Strong growth/labor alongside firm inflation${jurTag} supports nominal revenues and cyclical commodities/banks while keeping upward pressure on sovereign yields, DXY, and duration-heavy equity multiples.`,
          evidenceAccessions: uniq([...hotInf, ...strongLab]),
          isNonCancellingTrap: false,
        },
        jur
      );
    }

    // 6. GOLDILOCKS
    if (coolInf.length > 0 && strongLab.length > 0 && (b.coolInflationIds.length > 0 || b.strongLaborGrowthIds.length > 0)) {
      return attachMeta(
        {
          code: 'GOLDILOCKS',
          label: `Disinflation + Resilient Growth${jurTag}`,
          explanation:
            `Cooling inflation paired with resilient employment${jurTag} allows policy flexibility without immediate recession stress — historically supportive for both duration equities and broad risk assets, subject to starting valuations.`,
          evidenceAccessions: uniq([...coolInf, ...strongLab]),
          isNonCancellingTrap: false,
        },
        jur
      );
    }

    // 7. GROWTH SCARE / DISINFLATION
    if (coolInf.length > 0 && weakLab.length > 0 && (b.coolInflationIds.length > 0 || b.weakLaborGrowthIds.length > 0)) {
      return attachMeta(
        {
          code: 'GROWTH_SCARE_DISINFLATION',
          label: `Disinflationary Slowdown / Growth Scare${jurTag}`,
          explanation:
            `Cooling inflation driven by weakening demand${jurTag} typically supports sovereign bonds/Gold (lower yields) while weighing on cyclical commodities (Copper, Crude) and economically sensitive financials.`,
          evidenceAccessions: uniq([...coolInf, ...weakLab]),
          isNonCancellingTrap: false,
        },
        jur
      );
    }
  }

  return {
    code: 'NONE',
    label: 'No Composite Macro Regime Conflict',
    explanation: 'No simultaneous same-economy 2×2 growth-vs-inflation macro combination or cross-border dollar squeeze detected across active routed events.',
    evidenceAccessions: [],
    isNonCancellingTrap: false,
    jurisdiction: 'GLOBAL',
  };
}

function stripRegulatorBypassForMatrix(text: string): string {
  return text.replace(
    /\b(?:bypass(?:es|ed|ing)?|exempt(?:s|ed|ion)?\s+from|avoid(?:s|ed|ing)?|outside\s+(?:of\s+)?|not\s+subject\s+to)\s+(?:[a-z0-9.-]+\s+){0,3}(?:sec|cftc|fca|fdic|ofac)\s*(?:registration|filing|filings|approval|oversight|review|jurisdiction|rules?)?\b/gi,
    ' '
  );
}

function classifyStakeCellForce(
  event: CentralPoolEvent,
  priority: UserPriority,
  spec: Required<StakeExposureSpec>,
  ownEventRipples: RippleAlert[],
  marketRegime?: MarketRegimeSnapshot | null
): StakeEventCell {
  const eventText = stripRegulatorBypassForMatrix(
    [
      event.headline,
      event.sections?.event ?? '',
      event.sections?.directWireFallback ? '' : (event.sections?.context ?? ''),
      ...(event.keywords ?? []),
    ].join(' ')
  );

  const termsToCheck = Array.from(
    new Set([
      ...priority.keywords.map((k) => k.trim()),
      ...spec.tickers.map((t) => t.trim()),
    ])
  ).filter((t) => t.length >= 2);

  const matchedTerms = termsToCheck.filter((t) => hasWordPhrase(eventText, t)).slice(0, 5);
  const archMatches = classifyEventArchetypes(event);
  const prioritySectorIds = new Set(
    mapPriorityToSectors(priority)
      .slice(0, 3)
      .map((m) => m.sector.id)
  );

  const archDirectHit = archMatches.some((m) =>
    m.archetype.mappedSectors.some((ms) => prioritySectorIds.has(ms.sectorId) && ms.degree === 1)
  );
  const archIndirectHit = archMatches.some((m) =>
    m.archetype.mappedSectors.some((ms) => prioritySectorIds.has(ms.sectorId) && ms.degree >= 2)
  );

  // Per-event ripple match ONLY (never pooled across unrelated events) with explicit mechanism & >= 0.45 confidence
  const matchedOwnRipple = ownEventRipples.find(
    (r) => prioritySectorIds.has(r.targetSector) && r.confidence >= 0.45
  );

  if (matchedTerms.length === 0 && !archDirectHit && !archIndirectHit) {
    if (matchedOwnRipple) {
      const pathStr = matchedOwnRipple.path.join(' → ');
      const shortMech = matchedOwnRipple.mechanism.split('→')[0]?.trim() ?? pathStr;
      return {
        eventId: event.id,
        accessionCode: event.accessionCode,
        force: 'indirect_ripple',
        mechanismLabel: `Theoretical channel: ${pathStr} (${shortMech.slice(0, 48)})`,
        matchedTerms: [],
      };
    }
    return {
      eventId: event.id,
      accessionCode: event.accessionCode,
      force: 'neutral',
      mechanismLabel: 'No direct exposure match',
      matchedTerms: [],
    };
  }

  // Strict word-boundary signal extraction (prevents 'bank' matching 'ban', etc.)
  const isHawkishFed =
    hasWordPhrase(eventText, 'fed') || hasWordPhrase(eventText, 'federal reserve') || hasWordPhrase(eventText, 'fomc')
      ? ['hawkish', 'rate hike', 'interest rate increase', 'higher for longer', 'quantitative tightening', 'tightening'].some((p) => hasWordPhrase(eventText, p))
      : false;
  const isDovishFed =
    hasWordPhrase(eventText, 'fed') || hasWordPhrase(eventText, 'federal reserve') || hasWordPhrase(eventText, 'fomc')
      ? ['rate cut', 'dovish', 'liquidity facility', 'easing', 'cuts rates'].some((p) => hasWordPhrase(eventText, p))
      : false;
  const isHawkishBoj =
    (hasWordPhrase(eventText, 'boj') || hasWordPhrase(eventText, 'bank of japan')) &&
    ['hike', 'normalization', 'tightening', 'taper', 'rate increase', 'intervention'].some((p) => hasWordPhrase(eventText, p));
  const isHawkishEcb =
    (hasWordPhrase(eventText, 'ecb') || hasWordPhrase(eventText, 'european central bank')) &&
    ['hike', 'hawkish', 'tightening', 'inflation stalls', 'core services'].some((p) => hasWordPhrase(eventText, p));
  const isCreditCrisis = ['emergency', 'credit stress', 'default', 'deposit run', 'turmoil', 'bank failure', 'liquidity crunch'].some((p) =>
    hasWordPhrase(eventText, p)
  );

  const headwindPhrases = [
    'rate hike', 'interest rate increase', 'hawkish', 'higher for longer', 'tightening',
    'export control', 'export controls', 'strengthen export', 'restriction', 'restrictions',
    'ban', 'banned', 'tariff', 'tariffs', 'sanction', 'sanctions',
    'war risk', 'blockade', 'seizure', 'outage', 'default', 'selloff', 'downgrade',
    'shutdown', 'threatens', 'turmoil', 'warning', 'misses estimates', 'unemployment jumps',
    'unemployment rises', 'recession', 'contraction', 'sticky inflation', 'hotter cpi',
  ];
  const tailwindPhrases = [
    'rate cut', 'dovish', 'stimulus', 'waiver', 'exemption', 'removes from sanctions',
    'lifted sanctions', 'easing', 'liquidity facility', 'approval', 'act decisively',
    'disbursement', 'tranche', 'beats estimates', 'expansion', 'agreement', 'scrapping',
    'de-escalation', 'ceasefire', 'backstop', 'cooler cpi', 'disinflation',
  ];

  const headwindHits = headwindPhrases.filter((p) => hasWordPhrase(eventText, p));
  const tailwindHits = tailwindPhrases.filter((p) => hasWordPhrase(eventText, p));
  const hasReversalOrRelief =
    ['removes from sanctions', 'lifted sanctions', 'waiver', 'exemption', 'de-escalation', 'ceasefire', 'scrapping', 'tariff reversal', 'tariff delay', 'tariff pause'].some((p) =>
      hasWordPhrase(eventText, p)
    ) || /\b(?:suspends?|delays?|lifts?|lifted|removes?|rescinds?|waives?)\s+(?:[a-z0-9-]+\s+){0,2}(?:tariffs?|sanctions?|duties|restrictions?|export controls?)\b/i.test(eventText);

  const effectiveHeadwindHits = hasReversalOrRelief
    ? headwindHits.filter((h) => !['tariff', 'tariffs', 'sanction', 'sanctions', 'restriction', 'restrictions', 'war risk'].includes(h))
    : headwindHits;

  let hasPressure = effectiveHeadwindHits.length > 0;
  let hasSupport = tailwindHits.length > 0 || hasReversalOrRelief;

  // Active macro regime flags for regime-conditional sector sensitivity flips
  const activeRegimeSet = new Set<MarketRegimeTag>(
    marketRegime?.active_regimes && marketRegime.active_regimes.length > 0
      ? marketRegime.active_regimes
      : marketRegime?.regime_tag
        ? [marketRegime.regime_tag]
        : []
  );
  const isInflationRatesRegime =
    activeRegimeSet.has('RATES_REPRICING') || (marketRegime?.breakeven_10y ?? 0) >= 2.45;
  const isInvertedCreditStress =
    activeRegimeSet.has('CURVE_INVERSION') && activeRegimeSet.has('CREDIT_SPREAD_WIDENING');
  const isRiskOffVolRegime =
    activeRegimeSet.has('VOLATILITY_SPIKE') || activeRegimeSet.has('NASDAQ_STEEP_DRAWDOWN_7D');

  // Asset-class, FX-pair & regime-conditional polarity overrides (grounded in real market mechanics)
  const stakeLower = `${priority.focusTitle} ${priority.exposureContext}`.toLowerCase();
  const isDxyStake = /\b(dxy|dollar index|usd funding|greenback)\b/.test(stakeLower);
  const isUsdJpyStake = /\b(usd\/jpy|usdjpy|yen carry)\b/.test(stakeLower);
  const isEurUsdStake = /\b(eur\/usd|eurusd|transatlantic rate)\b/.test(stakeLower);
  const isBankStake = /\b(bank|banks|jpm|bac|gs|kre|money-center)\b/.test(stakeLower) || spec.exposureRole === 'rate_receiver';
  const isTechSemiStake = /\b(semis|semiconductors|nvidia|nvda|nasdaq|ndx|tech|ai|cloud|hyperscaler)\b/.test(stakeLower);
  const isGoldSafeHaven = /\b(gold|xau|bullion|defense|lockheed|rtx|treasury)\b/.test(stakeLower);
  const isCrudeStake =
    (/\b(crude|brent|wti|oil|energy|opec)\b/.test(stakeLower) && !/\b(pakistan|logistics|diesel|ogra|freight)\b/.test(stakeLower)) ||
    spec.exposureRole === 'net_exporter';
  const isEnergyImporter =
    /\b(pakistan|logistics|diesel|ogra|freight|airlines)\b/.test(stakeLower) ||
    spec.exposureRole === 'net_importer';
  const isCryptoStake = /\b(bitcoin|btc|ethereum|eth|crypto|digital asset|stablecoin)\b/.test(stakeLower);

  let regimeModifierNote = '';

  if (isDxyStake) {
    if (isHawkishFed) {
      hasSupport = true; // Higher US rates widen USD carry & support DXY
      hasPressure = false;
    } else if (isDovishFed && !isCreditCrisis) {
      hasPressure = true; // Benign Fed cuts weaken DXY rate support
      hasSupport = false;
    }
  } else if (isUsdJpyStake) {
    if (isHawkishBoj) {
      hasPressure = true; // BoJ normalization strengthens JPY -> downward pressure on USD/JPY & carry
      hasSupport = false;
    } else if (isHawkishFed) {
      hasSupport = true; // Wider US-JP spread lifts USD/JPY
      hasPressure = false;
    }
  } else if (isEurUsdStake) {
    if (isHawkishEcb && !isHawkishFed) {
      hasSupport = true; // Narrower US-DE spread supports EUR/USD
      hasPressure = false;
    } else if (isHawkishFed && !isHawkishEcb) {
      hasPressure = true; // Hawkish Fed widens USD advantage -> EUR/USD lower
      hasSupport = false;
    }
  } else if (isBankStake) {
    if (isInvertedCreditStress && (isHawkishFed || isCreditCrisis || hasWordPhrase(eventText, 'spread') || hasWordPhrase(eventText, 'credit'))) {
      hasPressure = true;
      hasSupport = false;
      regimeModifierNote = ' [inverted curve + widening spreads]';
    } else if (isDovishFed && isCreditCrisis) {
      hasPressure = true; // Emergency rate cuts during stress compress NIM + signal credit losses
      hasSupport = true;  // Liquidity backstop provides partial funding stabilization
    } else if (isHawkishFed && !isCreditCrisis) {
      hasSupport = true;  // Higher rates aid asset yields if credit holds
      hasPressure = true; // Simultaneously raises deposit beta & unrealized HTM bond pressure
    }
  } else if (isGoldSafeHaven) {
    const geoStress = ['war risk', 'turmoil', 'threatens', 'shutdown', 'escalation', 'sanctions', 'blockade'].some((p) =>
      hasWordPhrase(eventText, p)
    );
    const impliedRealYield =
      marketRegime?.us10y_yield != null && marketRegime?.breakeven_10y != null
        ? marketRegime.us10y_yield - marketRegime.breakeven_10y
        : null;
    const higherRealYield =
      isHawkishFed ||
      hasWordPhrase(eventText, 'real yield') ||
      hasWordPhrase(eventText, 'higher for longer') ||
      (activeRegimeSet.has('RATES_REPRICING') &&
        ((impliedRealYield !== null && impliedRealYield >= 2.0) || (marketRegime?.us10y_change_bps ?? 0) >= 8));
    const lowerRealYield = isDovishFed || ['cooler cpi', 'disinflation', 'central bank buying', 'reserve'].some((p) => hasWordPhrase(eventText, p));
    if (geoStress) {
      hasSupport = true; // Safe-haven bid
      hasPressure = higherRealYield; // Two-sided when real yields are simultaneously surging
      if (higherRealYield) regimeModifierNote = ' [real-yield drag vs haven bid]';
    } else if (lowerRealYield && !higherRealYield) {
      hasSupport = true;
      hasPressure = false;
    } else if (higherRealYield && !geoStress) {
      hasPressure = true;
      hasSupport = false;
    }
  } else if (isCrudeStake) {
    const sanctionsReliefOrGlut =
      /\b(removes .*tankers?|lifted sanctions|surplus|inventory build|demand slowdown|recession|scrapping)\b/i.test(eventText);
    const supplyTight = ['hormuz', 'war risk', 'opec cut', 'output cut', 'seizure', 'supply disruption'].some((p) =>
      hasWordPhrase(eventText, p)
    );
    if (sanctionsReliefOrGlut) {
      hasPressure = true;
      hasSupport = false;
    } else if (supplyTight) {
      hasSupport = true;
      hasPressure = false;
    }
  } else if (isEnergyImporter) {
    const supplyTight = ['hormuz', 'war risk', 'opec cut', 'output cut', 'seizure', 'supply disruption', 'crude surge', 'oil surge'].some((p) =>
      hasWordPhrase(eventText, p)
    );
    if (/\b(removes .*tankers?|lifted sanctions|price fall|surplus|scrapping)\b/i.test(eventText)) {
      hasSupport = true; // Lower crude/freight eases net-importer bill & diesel costs
      hasPressure = false;
    } else if (supplyTight) {
      hasPressure = true; // Supply tightening raises landed energy import bill
      hasSupport = false;
    }
  } else if (isCryptoStake) {
    const cryptoHeadwind = /\b(etf outflow|redemptions?|hack|exploit|depeg|insolvency|enforcement|withdrawal halt|liquidation)\b/i.test(eventText);
    const cryptoTailwind = /\b(etf inflow|custody approval|spot etf approv|institutional allocation|rate cut|liquidity facility)\b/i.test(eventText);
    if (cryptoHeadwind && !cryptoTailwind) {
      hasPressure = true;
      hasSupport = false;
    } else if (cryptoTailwind && !cryptoHeadwind) {
      hasSupport = true;
      hasPressure = false;
    } else if (isRiskOffVolRegime && (isHawkishFed || hasPressure)) {
      hasPressure = true;
      regimeModifierNote = ' [risk-off Nasdaq correlation]';
    }
  }

  // Tech / duration regime amplifier under inflation-led rates repricing
  if (isTechSemiStake && isInflationRatesRegime && (isHawkishFed || hasWordPhrase(eventText, 'hotter cpi') || hasWordPhrase(eventText, 'sticky inflation'))) {
    hasPressure = true;
    regimeModifierNote = ' [inflation-led duration pressure]';
  }

  // Explicit short_asset role inverts clean one-sided polarity
  if (spec.exposureRole === 'short_asset' && hasPressure !== hasSupport) {
    const prevPressure = hasPressure;
    hasPressure = hasSupport;
    hasSupport = prevPressure;
    regimeModifierNote = `${regimeModifierNote} [short exposure]`;
  }

  let force: CellForceDirection;
  let mechanismLabel: string;
  if (hasPressure && hasSupport) {
    force = 'two_sided';
    mechanismLabel = `Mixed channels (${(effectiveHeadwindHits[0] ?? 'pressure').slice(0, 18)} vs ${(tailwindHits[0] ?? 'support').slice(0, 18)})${regimeModifierNote}`;
  } else if (hasPressure) {
    force = 'pressure';
    mechanismLabel =
      (archDirectHit || matchedTerms.length > 0
        ? `Direct pressure (${(matchedTerms[0] ?? effectiveHeadwindHits[0] ?? 'macro').slice(0, 24)})`
        : 'Indirect cross-asset pressure') + regimeModifierNote;
  } else if (hasSupport) {
    force = 'supportive';
    mechanismLabel =
      (archDirectHit || matchedTerms.length > 0
        ? `Supportive / upward (${(matchedTerms[0] ?? tailwindHits[0] ?? 'relief').slice(0, 24)})`
        : 'Indirect stabilizing spillover') + regimeModifierNote;
  } else {
    // Unpolarized match: NEVER default to 'two_sided' when neither pressure nor support is evidenced
    force = archDirectHit || matchedTerms.length > 0 ? 'watch' : 'indirect_ripple';
    mechanismLabel =
      archDirectHit || matchedTerms.length > 0
        ? `Active watch (${(matchedTerms[0] ?? event.domain).slice(0, 24)})`
        : archMatches[0]
          ? `Indirect archetype: ${archMatches[0].archetype.title.slice(0, 42)}`
          : 'Indirect sector watch';
  }

  return {
    eventId: event.id,
    accessionCode: event.accessionCode,
    force,
    mechanismLabel,
    matchedTerms,
  };
}

/**
 * Builds the deterministic, hash-keyed Multi-Event "Whole Picture" Intelligence synthesis
 * for a single isolated user persona (`Event 1 + Event 2 + Event 3 → Stake × Event Matrix`).
 */
export function buildPortfolioWholePicture(params: {
  profile: UserProfile;
  distribution: DistributionResult;
  poolEvents: CentralPoolEvent[];
  marketContext?: MarketContextSnapshot | null;
  marketRegime?: MarketRegimeSnapshot | null;
  priorDispatchTexts?: string[];
  priorTheses?: Map<string, PersistedThesisSnapshot>;
  nowMs?: number;
}): PortfolioWholePicture {
  const {
    profile,
    distribution,
    poolEvents,
    marketContext,
    marketRegime,
    priorDispatchTexts = [],
    priorTheses,
    nowMs = Date.now(),
  } = params;

  const selectedEvents: CentralPoolEvent[] = [];
  const laneByEventId = new Map<string, 'prompt_interrupt' | 'at_convenience' | 'other'>();
  const isPriorDayArchiveByEventId = new Map<string, boolean>();
  const seenIds = new Set<string>();
  const resolveLane = (b: { deliveryLane?: string }): 'prompt_interrupt' | 'at_convenience' | 'other' =>
    b.deliveryLane === 'prompt_interrupt'
      ? 'prompt_interrupt'
      : b.deliveryLane === 'at_convenience'
        ? 'at_convenience'
        : 'other';

  for (const b of distribution.todayDispatches) {
    if (!seenIds.has(b.event.id) && selectedEvents.length < 5) {
      seenIds.add(b.event.id);
      selectedEvents.push(b.event);
      laneByEventId.set(b.event.id, resolveLane(b));
      isPriorDayArchiveByEventId.set(b.event.id, false);
    }
  }
  if (selectedEvents.length < 3) {
    // Only backfill true recent prior-day dispatches (<= 2 calendar days old relative to active batch);
    // never pull 10+ day old historical benchmarks (e.g. Dec 4 GA-2026-1204-01) into live Dec 16 synthesis.
    for (const b of distribution.archiveDispatches) {
      const ageDays = b.temporalContext?.ageDaysFromActive;
      const isRecentPriorDay =
        typeof ageDays === 'number' ? ageDays <= 2 : true;
      if (!isRecentPriorDay) continue;
      if (!seenIds.has(b.event.id) && selectedEvents.length < 4) {
        seenIds.add(b.event.id);
        selectedEvents.push(b.event);
        // Preserve the real historical deliveryLane rather than overwriting with 'other'
        laneByEventId.set(b.event.id, resolveLane(b));
        isPriorDayArchiveByEventId.set(b.event.id, true);
      }
    }
  }

  const regimeTag = marketRegime?.regime_tag ?? 'NEUTRAL_RANGE';
  const activeRegimes: MarketRegimeTag[] =
    marketRegime?.active_regimes && marketRegime.active_regimes.length > 0
      ? marketRegime.active_regimes
      : [regimeTag];

  const regimeNoteParts = [
    marketRegime?.us10y_yield != null
      ? `US10Y ${marketRegime.us10y_yield}%${marketRegime.us10y_change_bps != null ? ` (${marketRegime.us10y_change_bps >= 0 ? '+' : ''}${marketRegime.us10y_change_bps}bps)` : ''}`
      : null,
    marketRegime?.curve_2s10s_bps != null
      ? `2s10s ${marketRegime.curve_2s10s_bps >= 0 ? '+' : ''}${marketRegime.curve_2s10s_bps}bps`
      : null,
    marketRegime?.breakeven_10y != null ? `10Y BE ${marketRegime.breakeven_10y}%` : null,
    marketRegime?.hy_oas_bps != null ? `HY OAS ${marketRegime.hy_oas_bps}bps` : null,
    marketRegime?.vix != null ? `VIX ${marketRegime.vix}` : null,
    marketRegime?.dxy != null ? `DXY ${marketRegime.dxy}` : null,
    marketRegime?.nasdaq_1d_pct != null
      ? `NDX 1D ${marketRegime.nasdaq_1d_pct >= 0 ? '+' : ''}${marketRegime.nasdaq_1d_pct}%`
      : null,
    marketRegime?.nasdaq_7d_pct != null
      ? `7D ${marketRegime.nasdaq_7d_pct >= 0 ? '+' : ''}${marketRegime.nasdaq_7d_pct}%`
      : null,
    marketRegime?.brent_1d_pct != null
      ? `Brent 1D ${marketRegime.brent_1d_pct >= 0 ? '+' : ''}${marketRegime.brent_1d_pct}%`
      : null,
  ].filter(Boolean);
  const regimeLabelStr = activeRegimes.join(' + ');
  const regimeNote =
    regimeNoteParts.length > 0
      ? `${regimeLabelStr} (${regimeNoteParts.join(' · ')})`
      : `${regimeLabelStr} (live benchmark deltas unavailable)`;

  const stakeSpecs = profile.priorities.map((p) => resolveStakeExposureSpec(p));

  // Build read-only macro backdrop context (<=48h, severity >= 78, matching user geo or US/GLOBAL)
  // so cap-suppressed systemic macro prints still inform the 2×2 composite without altering user daily caps.
  const userGeoSet = new Set<string>(stakeSpecs.flatMap((s) => s.geography));
  const referenceMs =
    selectedEvents.length > 0
      ? Math.max(...selectedEvents.map((e) => new Date(e.timestamp).getTime()).filter(Number.isFinite), nowMs)
      : nowMs;
  const macroBackdropEvents =
    selectedEvents.length > 0
      ? poolEvents
          .filter((pev) => {
            if (seenIds.has(pev.id) || pev.globalSignificance < 78) return false;
            const pevMs = new Date(pev.timestamp).getTime();
            if (!Number.isFinite(pevMs) || Math.abs(referenceMs - pevMs) > 48 * 60 * 60 * 1000) {
              return false;
            }
            const jur = inferEventJurisdiction(pev);
            const geoMatches =
              jur === 'GLOBAL' ||
              jur === 'US' ||
              userGeoSet.has(jur) ||
              (userGeoSet.has('EU/UK') && (jur === 'EU' || jur === 'UK'));
            if (!geoMatches) return false;
            const archs = classifyEventArchetypes(pev);
            if (
              archs.some(
                (a) =>
                  a.archetype.code.startsWith('MACRO.') ||
                  a.archetype.code === 'PK.MACRO.IMF_SBP_POLICY' ||
                  a.archetype.code === 'FX.EM.SOVEREIGN_DEVALUATION_IMF'
              )
            ) {
              return true;
            }
            const cal = matchScheduledCatalyst(`${pev.headline} ${pev.sections?.event ?? ''}`);
            return (
              cal.releaseType === 'scheduled_release' &&
              cal.releasePhase === 'actual_release' &&
              cal.matchedCalendar?.impactLevel === 'high'
            );
          })
          .slice(0, 4)
      : [];

  // Jurisdiction-aware 2x2 Institutional Macro Composite detection across active events + read-only macro backdrop
  const macroComposite = detectMacroCompositeState(
    selectedEvents.length > 0 ? [...selectedEvents, ...macroBackdropEvents] : poolEvents.slice(0, 10),
    { backdropAccessions: macroBackdropEvents.map((e) => e.accessionCode) }
  );

  // Merge persisted economicLinks with deterministic live linking over visible poolEvents (replay-safe)
  const liveLinkRes = linkConnectedEconomicEvents(poolEvents, {
    maxWindowHours: 72,
    marketContext,
  });
  const activeEventIdSet = new Set(selectedEvents.map((e) => e.id));
  const activeAccessionSet = new Set(selectedEvents.map((e) => e.accessionCode));
  const economicLinksMap = new Map<string, EconomicEventLink>();
  for (const ev of selectedEvents) {
    for (const lnk of ev.economicLinks ?? []) {
      const k = `${lnk.sourceEventId}->${lnk.targetEventId}`;
      if (!economicLinksMap.has(k)) economicLinksMap.set(k, lnk);
    }
  }
  for (const lnk of liveLinkRes.links) {
    if (activeEventIdSet.has(lnk.sourceEventId) || activeEventIdSet.has(lnk.targetEventId)) {
      const k = `${lnk.sourceEventId}->${lnk.targetEventId}`;
      const existing = economicLinksMap.get(k);
      if (!existing || lnk.confidence > existing.confidence) {
        economicLinksMap.set(k, lnk);
      }
    }
  }
  // Chains where both endpoints are in the user's active events first, followed by active<->pool bridges
  const connectedEconomicChains = Array.from(economicLinksMap.values())
    .sort((a, b) => {
      const aBoth = activeEventIdSet.has(a.sourceEventId) && activeEventIdSet.has(a.targetEventId) ? 1 : 0;
      const bBoth = activeEventIdSet.has(b.sourceEventId) && activeEventIdSet.has(b.targetEventId) ? 1 : 0;
      if (aBoth !== bBoth) return bBoth - aBoth;
      return b.confidence - a.confidence;
    })
    .slice(0, 8);

  // Pre-compute confirmation, archetypes, and storylines so ALL material inputs participate in queueHash (#10)
  const confirmationByEventId = new Map<string, MarketConfirmationResult>();
  const archMatchesByEventId = new Map<string, ReturnType<typeof classifyEventArchetypes>>();
  const storylineKeyByEventId = new Map<string, string>();
  for (const ev of selectedEvents) {
    confirmationByEventId.set(ev.id, evaluateMarketConfirmation(ev, marketContext));
    archMatchesByEventId.set(ev.id, classifyEventArchetypes(ev));
    storylineKeyByEventId.set(ev.id, deriveStorylineKey(ev).key);
  }

  const allStorylines = buildRollingStorylines(poolEvents, 14, nowMs, priorTheses);
  const activeStorylines = allStorylines
    .filter((st) => st.accessionIds.some((id) => activeAccessionSet.has(id)) || st.eventCount >= 2)
    .slice(0, 5);

  const prioritiesDigest = profile.priorities
    .map((p, idx) =>
      [
        p.slot,
        p.domain,
        p.focusTitle.trim().toLowerCase(),
        p.exposureContext.trim().toLowerCase(),
        [...p.keywords].map((k) => k.trim().toLowerCase()).sort().join(','),
        stakeSpecs[idx].exposureRole,
        JSON.stringify(p.exposureSpec ?? {}),
      ].join('~')
    )
    .join('||');

  const storylineDigest = activeStorylines
    .map((st) => `${st.storylineKey}:${st.eventCount}:${st.currentStage}:${st.thesisEvolution.thesisChanged ? 1 : 0}`)
    .sort()
    .join(';');

  const economicLinksDigest = connectedEconomicChains
    .map((l) => `${l.sourceAccessionCode}>${l.targetAccessionCode}:${l.linkType}`)
    .sort()
    .join(';');

  const queueHash = computeQueueHash([
    'v5',
    profile.id,
    prioritiesDigest,
    activeRegimes.join(','),
    marketRegime?.credit_stress_signal ?? 'calm',
    `${macroComposite.code}:${macroComposite.jurisdiction ?? 'GLOBAL'}`,
    storylineDigest,
    economicLinksDigest,
    ...selectedEvents
      .map((e) => {
        const conf = confirmationByEventId.get(e.id);
        return [
          e.accessionCode,
          computeQueueHash([e.headline]),
          e.processingTier ?? 'Direct Verified Wire',
          e.verificationLevel,
          e.corroborationScore ?? 0,
          e.sources.length,
          e.deduplicatedCount,
          e.globalSignificance,
          e.updates?.length ?? 0,
          conf?.status ?? 'NO_LIVE_BENCHMARK',
          conf?.anticipationFlag ?? 'none',
          conf?.releasePhase ?? 'unscheduled',
          conf?.economicSurprise?.summary ?? '',
        ].join(':');
      })
      .sort(),
  ]);

  // Index primary benchmark symbols across significant same-session pool events to detect confounding (#2)
  const poolPrimarySymsByEvent = new Map<string, Set<string>>();
  for (const pev of poolEvents.slice(0, 60)) {
    if (pev.globalSignificance < 68) continue;
    const pConf = confirmationByEventId.get(pev.id) ?? evaluateMarketConfirmation(pev, marketContext);
    poolPrimarySymsByEvent.set(pev.id, new Set(pConf.observedBenchmarks.map((b) => b.symbol)));
  }

  // Strictly per-event ripple index (never pool ripple targets globally across unrelated events)
  const ownRipplesByEventId = new Map<string, RippleAlert[]>();
  for (const ev of selectedEvents) {
    ownRipplesByEventId.set(
      ev.id,
      distribution.rippleAlerts.filter(
        (r) => r.sourceAccession === ev.accessionCode || r.sourceEventId === ev.id
      )
    );
  }

  const rawCellsByPriority = profile.priorities.map((priority, idx) =>
    selectedEvents.map((ev) =>
      classifyStakeCellForce(
        ev,
        priority,
        stakeSpecs[idx],
        ownRipplesByEventId.get(ev.id) ?? [],
        marketRegime
      )
    )
  );

  const eventColumns: WholePictureEventColumn[] = selectedEvents.map((ev, idx) => {
    const cal = matchScheduledCatalyst(`${ev.headline} ${ev.sections?.event ?? ''}`);
    const archMatches = archMatchesByEventId.get(ev.id) ?? [];
    const archCodes = archMatches.map((m) => m.archetype.code);
    const confirmation = confirmationByEventId.get(ev.id)!;
    const deliveryLane = laneByEventId.get(ev.id) ?? 'other';
    const isPriorDayArchive = isPriorDayArchiveByEventId.get(ev.id) ?? false;

    const matchedStakeSlots: Array<1 | 2 | 3> = [];
    for (let rIdx = 0; rIdx < profile.priorities.length; rIdx++) {
      const cell = rawCellsByPriority[rIdx][idx];
      if (cell && cell.force !== 'neutral') matchedStakeSlots.push(profile.priorities[rIdx].slot);
    }
    const distEval = distribution.evaluations[ev.id];
    const relScore = Math.min(
      100,
      Math.max(0, Math.round(distEval?.relevance?.score ?? (matchedStakeSlots.length > 0 ? 72 : 35)))
    );

    const ownRipples = ownRipplesByEventId.get(ev.id) ?? [];
    const qualifyingOwnRipples = ownRipples.filter((r) => r.confidence >= 0.45);
    const primaryChannels = [
      ...archMatches.flatMap((m) => m.archetype.channelsToTest.slice(0, 1)),
      ...qualifyingOwnRipples.slice(0, 2).map((r) => `${r.path.join(' → ')} (~${r.estimatedLagHours}h)`),
    ].slice(0, 3);
    // Only evidenced directional cells (pressure/supportive/two_sided) elevate transmission confidence;
    // unpolarized 'watch' cells or sub-0.45 static graph traversals must NOT set txCredible = true.
    const evidencedDirectionalHit = rawCellsByPriority.some(
      (row) =>
        row[idx] &&
        (row[idx].force === 'pressure' ||
          row[idx].force === 'supportive' ||
          row[idx].force === 'two_sided')
    );
    const txConfidence = Number(
      Math.min(
        0.95,
        Math.max(
          archMatches[0]?.matchScore ?? 0,
          qualifyingOwnRipples[0]?.confidence ?? 0,
          evidencedDirectionalHit ? 0.55 : ownRipples[0]?.confidence ?? 0.2
        )
      ).toFixed(2)
    );
    const evidencedRippleStakeHit = rawCellsByPriority.some(
      (row) => row[idx] && row[idx].force === 'indirect_ripple'
    );
    const txCredible =
      txConfidence >= 0.45 &&
      (evidencedDirectionalHit || (evidencedRippleStakeHit && qualifyingOwnRipples.length > 0));

    const primaryBenchmarks = confirmation.observedBenchmarks.map((b) => b.symbol);
    const evDate = ev.dateKey || ev.timestamp.slice(0, 10);
    const evSyms = new Set(primaryBenchmarks);
    let concurrentSameSessionCount = 0;
    for (const pev of poolEvents.slice(0, 60)) {
      if (pev.id === ev.id || pev.accessionCode === ev.accessionCode) continue;
      if (pev.globalSignificance < 68) continue;
      if ((pev.dateKey || pev.timestamp.slice(0, 10)) !== evDate) continue;
      const pSyms = poolPrimarySymsByEvent.get(pev.id);
      if (pSyms && [...evSyms].some((s) => pSyms.has(s))) concurrentSameSessionCount += 1;
    }

    let attrLevel: FourAxisEventAssessment['attribution']['level'];
    let attrScore: number;
    let attrNote: string;
    if (confirmation.status === 'NO_LIVE_BENCHMARK' || confirmation.status === 'UNCONFIRMED_FLAT') {
      attrLevel = 'unattributable';
      attrScore = 0;
      attrNote =
        confirmation.status === 'NO_LIVE_BENCHMARK'
          ? 'No fresh primary benchmark quote available; market attribution omitted.'
          : 'Primary benchmark within routine daily noise (<1.25σ); no excess move to attribute (event relevance remains independent).';
    } else if (confirmation.status === 'DIVERGENT') {
      attrLevel = 'low';
      attrScore = 0.2;
      attrNote = `Market moved opposite headline direction (${concurrentSameSessionCount} concurrent same-session overlapping shock(s)); likely confounding flows or prior discounting.`;
    } else if (concurrentSameSessionCount >= 3) {
      attrLevel = 'low';
      attrScore = 0.25;
      attrNote = `${concurrentSameSessionCount} concurrent high-significance same-session events share ${primaryBenchmarks.join('/')}; move cannot be isolated to this single headline.`;
    } else if (concurrentSameSessionCount >= 1) {
      attrLevel = 'moderate';
      attrScore = 0.5;
      attrNote = `Co-occurring with ${concurrentSameSessionCount} overlapping same-session catalyst(s) on ${primaryBenchmarks.join('/')}; treat price alignment as corroborative, not causal proof.`;
    } else if (txCredible) {
      attrLevel = 'high';
      attrScore = 0.78;
      attrNote = `Direct transmission path with no competing same-session shock on ${primaryBenchmarks.join('/')}; still correlation, not proof of sole causation.`;
    } else {
      attrLevel = 'low';
      attrScore = 0.3;
      attrNote = 'Benchmark repriced without a tightly corroborated primary transmission mechanism.';
    }

    const observedSummary =
      confirmation.observedBenchmarks
        .filter((b) => !b.isStaleQuote && b.zScore1d != null)
        .slice(0, 2)
        .map((b) => `${b.symbol} ${b.zScore1d}σ`)
        .join(', ') || undefined;

    const causalEvidenceChain = buildCausalEvidenceChain({
      event: ev,
      marketRegime,
      proposedMechanismText: primaryChannels[0],
      marketConfirmationStatus: confirmation.status,
      attributionLevel: attrLevel,
      observedSummary,
    });

    return {
      eventId: ev.id,
      accessionCode: ev.accessionCode,
      shortLabel: `E${idx + 1}`,
      headline: ev.headline,
      domain: ev.domain,
      timestamp: ev.timestamp,
      globalSignificance: ev.globalSignificance,
      sourceCount: Math.max(1, ev.sources?.length ?? 1),
      deliveryLane,
      isPriorDayArchive,
      unconfirmedInterruptFlag:
        deliveryLane === 'prompt_interrupt' && confirmation.status === 'UNCONFIRMED_FLAT',
      releaseType: cal.releaseType,
      releasePhase: cal.releasePhase,
      economicSurprise: cal.economicSurprise,
      calendarName: cal.matchedCalendar?.name ?? null,
      archetypeCodes: archCodes,
      marketConfirmation: confirmation,
      causalEvidenceChain,
      fourAxisAssessment: {
        relevance: {
          relevant: matchedStakeSlots.length > 0 || deliveryLane !== 'other',
          score: relScore,
          matchedStakeSlots,
          note:
            matchedStakeSlots.length > 0
              ? `Direct/ripple match on Stake${matchedStakeSlots.length > 1 ? 's' : ''} ${matchedStakeSlots.map((s) => `0${s}`).join(', ')} (independent of tape).`
              : 'Context/blind-spot item held for portfolio awareness (independent of tape).',
        },
        transmission: {
          credible: txCredible,
          confidence: txConfidence,
          mechanismCount: primaryChannels.length,
          primaryChannels,
        },
        marketOutcome: {
          status: confirmation.status,
          maxZScore1d: confirmation.maxZScore1d,
          primaryBenchmarks,
          anticipationFlag: confirmation.anticipationFlag,
        },
        attribution: {
          level: attrLevel,
          score: attrScore,
          concurrentSameSessionCount,
          note: attrNote,
        },
      },
    };
  });

  const hasEconomicLinkBetween = (idA: string, idB: string): EconomicEventLink | undefined =>
    connectedEconomicChains.find(
      (lnk) =>
        (lnk.sourceEventId === idA && lnk.targetEventId === idB) ||
        (lnk.sourceEventId === idB && lnk.targetEventId === idA)
    );

  const hasCorroboratedPair = (accessions: string[]): boolean => {
    const subset = selectedEvents.filter((e) => accessions.includes(e.accessionCode));
    for (let i = 0; i < subset.length; i++) {
      for (let j = i + 1; j < subset.length; j++) {
        const a = subset[i];
        const b = subset[j];
        if (
          a.connectedEventIds?.includes(b.id) ||
          b.connectedEventIds?.includes(a.id) ||
          Boolean(hasEconomicLinkBetween(a.id, b.id)) ||
          storylineKeyByEventId.get(a.id) === storylineKeyByEventId.get(b.id)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const interactions: CompoundInteraction[] = [];

  // Surface non-cancelling 2x2 macro composite traps (e.g. Stagflation!) prominently as regime_conflict
  if (macroComposite.code !== 'NONE' && macroComposite.isNonCancellingTrap) {
    interactions.push({
      kind: 'regime_conflict',
      stakeSlot: 1,
      stakeTitle: 'Portfolio-Wide Macro Regime',
      involvedAccessions: macroComposite.evidenceAccessions,
      relationshipCertainty: 'structural_path',
      headline: macroComposite.label,
      mechanism: macroComposite.explanation,
      causalityNote:
        'Composite 2×2 growth/inflation interaction — opposing headline descriptors can amplify volatility rather than cancelling out.',
    });
  }

  const matrixRows: StakeMatrixRow[] = profile.priorities.map((priority, pIdx) => {
    const spec = stakeSpecs[pIdx];
    const cells = rawCellsByPriority[pIdx];

    const pressureCells = cells.filter((c) => c.force === 'pressure');
    const supportCells = cells.filter((c) => c.force === 'supportive');
    const twoSidedCells = cells.filter((c) => c.force === 'two_sided');
    const watchCells = cells.filter((c) => c.force === 'watch');
    const indirectCells = cells.filter((c) => c.force === 'indirect_ripple');

    const directionalCount = pressureCells.length + supportCells.length + twoSidedCells.length;
    const activeCount = directionalCount + watchCells.length;
    let netPattern: StakeMatrixRow['netPattern'] = 'quiet';
    if (
      macroComposite.isNonCancellingTrap &&
      cells.some((c) => macroComposite.evidenceAccessions.includes(c.accessionCode) && c.force !== 'neutral') &&
      activeCount >= 2
    ) {
      netPattern = 'regime_trap';
    } else if (
      (pressureCells.length >= 1 && supportCells.length >= 1) ||
      (twoSidedCells.length >= 1 && directionalCount >= 2)
    ) {
      netPattern = 'offsetting_tension';
    } else if (pressureCells.length >= 2) {
      netPattern = 'converging_pressure';
    } else if (supportCells.length >= 2) {
      netPattern = 'converging_support';
    } else if (directionalCount === 0 && watchCells.length >= 2) {
      netPattern = 'active_monitoring';
    } else if (activeCount >= 1 || indirectCells.length >= 1) {
      netPattern = 'single_driver';
    }

    const stabilizingFactors: string[] = [];
    const pressureFactors: string[] = [];
    for (const c of cells) {
      const col = eventColumns.find((ec) => ec.eventId === c.eventId);
      if (!col) continue;
      if (c.force === 'supportive') {
        stabilizingFactors.push(`${col.shortLabel} (${col.accessionCode}): ${col.headline.slice(0, 72)}`);
      } else if (c.force === 'pressure') {
        pressureFactors.push(`${col.shortLabel} (${col.accessionCode}): ${col.headline.slice(0, 72)}`);
      } else if (c.force === 'two_sided') {
        // Genuine dual-channel event ONLY (never unpolarized 'watch' cells)
        stabilizingFactors.push(`${col.shortLabel} (${col.accessionCode}) supportive channel: ${c.mechanismLabel}`);
        pressureFactors.push(`${col.shortLabel} (${col.accessionCode}) pressure channel: ${col.headline.slice(0, 68)}`);
      }
    }

    const colLabel = (ids: string[]) =>
      ids
        .map((id) => eventColumns.find((ec) => ec.accessionCode === id)?.shortLabel ?? id)
        .join(' + ');

    let combinedSummary: string;
    if (netPattern === 'regime_trap') {
      combinedSummary = `${macroComposite.label} touches ${priority.focusTitle} (${spec.benchmarks.join('/')}). Opposing growth/inflation signals do NOT simply cancel out; monitor both yield-curve reaction and real-economy sensitivity.`;
    } else if (netPattern === 'converging_pressure') {
      const accs = pressureCells.map((c) => c.accessionCode);
      const corr = hasCorroboratedPair(accs);
      combinedSummary = `${pressureCells.length} distinct items (${colLabel(accs)}) indicate concurrent downward/constraint pressure on ${priority.focusTitle} (${spec.benchmarks.join('/')}). No opposing channel verified in today's batch; check σ-normalized live pricing before treating as fresh shock.`;
      interactions.push({
        kind: 'reinforcing',
        stakeSlot: priority.slot,
        stakeTitle: priority.focusTitle,
        involvedAccessions: accs,
        relationshipCertainty: corr ? 'corroborated' : 'parallel_cooccurrence',
        headline: corr
          ? `Converging pressure on Stake ${priority.slot} (${priority.focusTitle})`
          : `Co-occurring pressure on Stake ${priority.slot} (${priority.focusTitle}, unlinked)`,
        mechanism: `${colLabel(accs)} ${corr ? 'converge on' : 'independently touch'} ${spec.tickers.slice(0, 4).join(', ') || spec.benchmarks.join(', ')} under ${regimeLabelStr}.`,
        causalityNote: corr
          ? 'Linked via shared storyline or corroborated event reference; evaluate cumulative impact jointly.'
          : 'Independent parallel catalysts; co-occurrence does NOT imply one event caused the other.',
      });
    } else if (netPattern === 'converging_support') {
      const accs = supportCells.map((c) => c.accessionCode);
      const corr = hasCorroboratedPair(accs);
      combinedSummary = `${supportCells.length} distinct items (${colLabel(accs)}) align on supportive/upward channels for ${priority.focusTitle}. No opposing channel verified in today's batch; weigh against prevailing ${regimeLabelStr} backdrop.`;
      interactions.push({
        kind: 'reinforcing',
        stakeSlot: priority.slot,
        stakeTitle: priority.focusTitle,
        involvedAccessions: accs,
        relationshipCertainty: corr ? 'corroborated' : 'parallel_cooccurrence',
        headline: corr
          ? `Converging supportive factors on Stake ${priority.slot} (${priority.focusTitle})`
          : `Co-occurring supportive factors on Stake ${priority.slot} (${priority.focusTitle}, unlinked)`,
        mechanism: `${colLabel(accs)} ${corr ? 'align on' : 'independently touch'} upward/stabilizing channels for ${spec.benchmarks.join(', ')}.`,
        causalityNote: corr
          ? 'Linked via shared storyline or corroborated reference.'
          : 'Separate verified developments evaluated jointly without implying causal linkage.',
      });
    } else if (netPattern === 'offsetting_tension') {
      const accs = [...pressureCells, ...supportCells, ...twoSidedCells].map((c) => c.accessionCode);
      const corr = hasCorroboratedPair(accs);
      combinedSummary = `Evidenced opposing forces on ${priority.focusTitle}: ${pressureCells.length} pressure vs ${supportCells.length} supportive${twoSidedCells.length > 0 ? ` (${twoSidedCells.length} dual-channel)` : ''} across ${colLabel(accs)}. Net direction depends on which channel dominates live ${spec.benchmarks[0] ?? 'market'} pricing.`;
      interactions.push({
        kind: 'offsetting',
        stakeSlot: priority.slot,
        stakeTitle: priority.focusTitle,
        involvedAccessions: accs,
        relationshipCertainty: corr ? 'corroborated' : 'parallel_cooccurrence',
        headline: `Offsetting forces on Stake ${priority.slot} (${priority.focusTitle})`,
        mechanism: `Evidenced headwind and stabilizing channels active simultaneously across ${spec.benchmarks.join(', ')}.`,
        causalityNote: 'Opposing forces retained side-by-side without manufacturing a single net cause.',
      });
    } else if (netPattern === 'active_monitoring') {
      const accs = watchCells.map((c) => c.accessionCode);
      combinedSummary = `${watchCells.length} active watch items (${colLabel(accs)}) touch ${priority.focusTitle} without confirmed opposing directional channels against ${regimeLabelStr}.`;
    } else if (netPattern === 'single_driver') {
      const activeCell = [...pressureCells, ...supportCells, ...twoSidedCells, ...watchCells, ...indirectCells][0];
      const col = eventColumns.find((ec) => ec.eventId === activeCell.eventId);
      combinedSummary = `Primarily influenced by ${col?.shortLabel ?? activeCell.accessionCode} (${activeCell.mechanismLabel}) against ${regimeLabelStr}.`;
    } else {
      combinedSummary = `No direct catalyst overlap in today's active dispatches for ${priority.focusTitle}; baseline monitoring active on ${spec.benchmarks.join(', ')}.`;
    }

    const watchpoints = [
      `Benchmarks: ${spec.benchmarks.join(', ')}${spec.tickers.length > 0 ? ` · Tickers: ${spec.tickers.slice(0, 4).join(', ')}` : ''}`,
      ...eventColumns
        .filter((ec) => cells.some((c) => c.eventId === ec.eventId && c.force !== 'neutral'))
        .slice(0, 2)
        .map((ec) => {
          const warn = ec.unconfirmedInterruptFlag ? ' [NOTE: Prompt Interrupt with flat primary tape]' : '';
          return `${ec.shortLabel} (${ec.marketConfirmation.status}${ec.marketConfirmation.maxZScore1d != null ? ` ${ec.marketConfirmation.maxZScore1d}σ` : ''}): ${ec.marketConfirmation.note.slice(0, 95)}${warn}`;
        }),
    ];

    return {
      slot: priority.slot,
      focusTitle: priority.focusTitle,
      domain: priority.domain,
      exposureSpec: spec,
      cells,
      pressureCount: pressureCells.length,
      supportiveCount: supportCells.length,
      twoSidedCount: twoSidedCells.length,
      watchCount: watchCells.length,
      indirectCount: indirectCells.length,
      netPattern,
      combinedSummary,
      stabilizingFactors,
      pressureFactors,
      watchpoints,
    };
  });

  // Strict provenance-verified domino chains (#3): NEVER blindly pair eventColumns.slice(0, 2)
  // and NEVER promote low-confidence (< 0.45) static graph traversals into Domino cards.
  // 1) First promote verified cross-event EconomicEventLinks where BOTH events are in the user's active queue.
  // 2) Then surface up to 3 total distinct (targetStake, sourceEvent) domino paths across the user's portfolio.
  const seenDominoKeys = new Set<string>();
  const seenDominoPairAccessions = new Set<string>();

  for (const econLink of connectedEconomicChains) {
    if (seenDominoKeys.size >= 3) break;
    if (!activeEventIdSet.has(econLink.sourceEventId) || !activeEventIdSet.has(econLink.targetEventId)) {
      continue;
    }
    // Find which user stake is touched by the downstream target event (or source event)
    const targetRow =
      matrixRows.find((r) =>
        r.cells.some((c) => c.eventId === econLink.targetEventId && c.force !== 'neutral')
      ) ??
      matrixRows.find((r) =>
        r.cells.some((c) => c.eventId === econLink.sourceEventId && c.force !== 'neutral')
      );
    if (!targetRow) continue;

    const dominoKey = `${targetRow.slot}:${econLink.sourceAccessionCode}`;
    const pairKey = `${econLink.sourceAccessionCode}->${econLink.targetAccessionCode}`;
    if (seenDominoKeys.has(dominoKey) || seenDominoPairAccessions.has(pairKey)) continue;
    seenDominoKeys.add(dominoKey);
    seenDominoPairAccessions.add(pairKey);

    const srcCol =
      eventColumns.find((c) => c.eventId === econLink.sourceEventId)?.shortLabel ??
      econLink.sourceAccessionCode;
    const tgtCol =
      eventColumns.find((c) => c.eventId === econLink.targetEventId)?.shortLabel ??
      econLink.targetAccessionCode;
    const lagLabel =
      econLink.lagHours < 1
        ? `${Math.max(1, Math.round(econLink.lagHours * 60))}m`
        : `${econLink.lagHours}h`;

    interactions.push({
      kind: 'domino',
      stakeSlot: targetRow.slot,
      stakeTitle: targetRow.focusTitle,
      involvedAccessions: [econLink.sourceAccessionCode, econLink.targetAccessionCode],
      relationshipCertainty: 'evidenced_domino',
      headline: `Evidenced economic chain (${srcCol} → ${tgtCol}): ${econLink.transmissionPath}`,
      mechanism: `Verified ${econLink.linkType.replace(/_/g, ' ')} (~${lagLabel} lag, ${Math.round(econLink.confidence * 100)}% confidence): ${econLink.rationale}`,
      causalityNote:
        econLink.bridgeTerms.length > 0
          ? `Evidenced economic link bridged via ${econLink.bridgeTerms.join(', ')}.`
          : 'Evidenced economic link via verified macroeconomic archetype transmission pair.',
    });
  }

  const matchedRipples = distribution.rippleAlerts.filter(
    (r) =>
      r.confidence >= 0.45 &&
      ((r.sourceAccession && activeAccessionSet.has(r.sourceAccession)) ||
        (r.sourceEventId && selectedEvents.some((e) => e.id === r.sourceEventId)))
  );
  for (const matchedRipple of matchedRipples) {
    if (seenDominoKeys.size >= 3) break;
    const srcEvent = selectedEvents.find(
      (e) =>
        (matchedRipple.sourceAccession && e.accessionCode === matchedRipple.sourceAccession) ||
        (matchedRipple.sourceEventId && e.id === matchedRipple.sourceEventId)
    );
    const targetRow = matrixRows.find((r) =>
      mapPriorityToSectors(profile.priorities[r.slot - 1]).some(
        (m) => m.sector.id === matchedRipple.targetSector
      )
    );

    if (srcEvent && targetRow) {
      const dominoKey = `${targetRow.slot}:${srcEvent.accessionCode}`;
      if (seenDominoKeys.has(dominoKey)) continue;
      seenDominoKeys.add(dominoKey);

      const srcMs = new Date(srcEvent.timestamp).getTime();
      const corroboratedFollowOn = selectedEvents.find(
        (e) =>
          e.id !== srcEvent.id &&
          (srcEvent.connectedEventIds?.includes(e.id) ||
            e.connectedEventIds?.includes(srcEvent.id) ||
            Boolean(hasEconomicLinkBetween(srcEvent.id, e.id)) ||
            storylineKeyByEventId.get(e.id) === storylineKeyByEventId.get(srcEvent.id))
      );
      const srcTokens = new Set(
        [...(srcEvent.keywords ?? []), ...(srcEvent.entities ?? [])]
          .map((t) => t.toLowerCase().trim())
          .filter((t) => t.length >= 3)
      );
      const sequentialFollowOn = !corroboratedFollowOn
        ? selectedEvents.find((e) => {
            if (e.id === srcEvent.id) return false;
            const eMs = new Date(e.timestamp).getTime();
            if (!Number.isFinite(eMs) || !Number.isFinite(srcMs) || eMs < srcMs) return false;
            const targetCell = targetRow.cells.find((c) => c.eventId === e.id);
            if (
              !targetCell ||
              targetCell.force === 'neutral' ||
              targetCell.force === 'indirect_ripple' ||
              targetCell.force === 'watch'
            ) {
              return false;
            }
            const eTokens = [...(e.keywords ?? []), ...(e.entities ?? [])]
              .map((t) => t.toLowerCase().trim())
              .filter((t) => t.length >= 3);
            return eTokens.some((tok) => srcTokens.has(tok));
          })
        : undefined;

      const involvedAccessions = corroboratedFollowOn
        ? [srcEvent.accessionCode, corroboratedFollowOn.accessionCode]
        : sequentialFollowOn
          ? [srcEvent.accessionCode, sequentialFollowOn.accessionCode]
          : [srcEvent.accessionCode];

      const certainty: RelationshipCertainty = corroboratedFollowOn
        ? 'evidenced_domino'
        : sequentialFollowOn
          ? 'uncertain'
          : 'theoretical_channel';

      const lagLabel =
        matchedRipple.estimatedLagHours < 1
          ? `${Math.max(1, Math.round(matchedRipple.estimatedLagHours * 60))}m`
          : `${matchedRipple.estimatedLagHours}h`;

      const srcCol = eventColumns.find((c) => c.eventId === srcEvent.id)?.shortLabel ?? srcEvent.accessionCode;
      const causalityNote =
        certainty === 'evidenced_domino'
          ? 'Evidenced domino link: corroborated via shared storyline, economic transmission chain, or cross-referenced filing.'
          : certainty === 'uncertain'
            ? `Uncertain link: downstream item followed ${srcCol} in time on Stake 0${targetRow.slot}, but direct causal linkage is NOT verified by primary sources.`
            : `Theoretical channel only (${srcCol} / ${srcEvent.accessionCode}): static structural pathway — NOT an observed consequence of this headline.`;

      interactions.push({
        kind: 'domino',
        stakeSlot: targetRow.slot,
        stakeTitle: targetRow.focusTitle,
        involvedAccessions,
        relationshipCertainty: certainty,
        headline:
          certainty === 'evidenced_domino'
            ? `Evidenced domino (${srcCol}): ${matchedRipple.path.join(' → ')}`
            : `Theoretical channel (${srcCol}): ${matchedRipple.path.join(' → ')}`,
        mechanism:
          certainty === 'evidenced_domino'
            ? `Degree-${matchedRipple.degree} evidenced spillover (~${lagLabel} lag, ${Math.round(matchedRipple.confidence * 100)}% structural weight): ${matchedRipple.mechanism}.`
            : `Possible theoretical degree-${matchedRipple.degree} channel (~${lagLabel} typical lag, ${Math.round(matchedRipple.confidence * 100)}% structural weight, unverified for this headline): ${matchedRipple.mechanism}.`,
        causalityNote,
      });
    }
  }

  // Explicitly preserve independent events with no established multi-event causal link (#3)
  const linkedAccessions = new Set<string>();
  for (const inter of interactions) {
    if (inter.involvedAccessions.length >= 2) {
      for (const acc of inter.involvedAccessions) linkedAccessions.add(acc);
    }
  }
  const independentEvents: IndependentEventEntry[] = eventColumns
    .filter((ec) => !linkedAccessions.has(ec.accessionCode))
    .map((ec) => ({
      eventId: ec.eventId,
      accessionCode: ec.accessionCode,
      shortLabel: ec.shortLabel,
      headline: ec.headline,
      reason:
        ec.fourAxisAssessment.relevance.matchedStakeSlots.length > 0
          ? `Touches Stake${ec.fourAxisAssessment.relevance.matchedStakeSlots.length > 1 ? 's' : ''} ${ec.fourAxisAssessment.relevance.matchedStakeSlots.map((s) => `0${s}`).join(', ')} independently — no verified multi-event causal link with other routed headlines.`
          : 'No verified multi-event causal linkage established; preserved as an independent development.',
    }));

  const confirmedCount = eventColumns.filter((e) => e.marketConfirmation.status === 'CONFIRMED').length;
  const divergentCount = eventColumns.filter((e) => e.marketConfirmation.status === 'DIVERGENT').length;
  const flatCount = eventColumns.filter((e) => e.marketConfirmation.status === 'UNCONFIRMED_FLAT').length;
  const prePricedCount = eventColumns.filter(
    (e) =>
      e.marketConfirmation.anticipationFlag === 'priced_in_runup' ||
      e.marketConfirmation.anticipationFlag === 'sell_the_fact_reversal'
  ).length;

  const compositeSnippet =
    macroComposite.code !== 'NONE' ? ` Composite macro state: ${macroComposite.label}.` : '';
  const prePricedSnippet =
    prePricedCount > 0 ? ` ${prePricedCount} item(s) show prior 3-session anticipation drift.` : '';
  const independentSnippet =
    independentEvents.length > 0
      ? ` ${independentEvents.length} event${independentEvents.length === 1 ? '' : 's'} preserved as independent (no manufactured causal link).`
      : '';

  const riskStakes = matrixRows
    .filter((r) => r.pressureCount > 0 || r.netPattern === 'regime_trap')
    .map((r) => `Stake 0${r.slot} (${r.focusTitle}: ${r.pressureCount} pressure)`);
  const opportunityStakes = matrixRows
    .filter((r) => r.supportiveCount > 0 || r.twoSidedCount > 0)
    .map((r) => `Stake 0${r.slot} (${r.focusTitle}: ${r.supportiveCount + r.twoSidedCount} supportive/two-sided)`);
  const personalOverviewParts: string[] = [];
  if (riskStakes.length > 0) {
    personalOverviewParts.push(`Risk/headwind channels on ${riskStakes.join(', ')}.`);
  }
  if (opportunityStakes.length > 0) {
    personalOverviewParts.push(`Supportive/tailwind channels on ${opportunityStakes.join(', ')}.`);
  }
  const personalOverviewSnippet =
    personalOverviewParts.length > 0 ? ` ${personalOverviewParts.join(' ')}` : '';

  const executiveWholePicture =
    eventColumns.length === 0
      ? `Quiet cycle for ${profile.shortLabel ?? profile.displayName ?? profile.id}: zero active events crossed dispatch thresholds under ${regimeNote}.`
      : `Across ${eventColumns.length} active development${eventColumns.length === 1 ? '' : 's'} for ${profile.shortLabel ?? profile.id} under ${regimeNote}: ${interactions.filter((i) => i.kind === 'reinforcing').length} reinforcing convergence(s), ${interactions.filter((i) => i.kind === 'offsetting').length} offsetting tension(s), and ${interactions.filter((i) => i.kind === 'domino').length} domino path(s).${independentSnippet}${personalOverviewSnippet} Primary tape check (≥1.25σ, separate from significance): ${confirmedCount} confirmed, ${divergentCount} divergent, ${flatCount} muted/flat.${prePricedSnippet}${compositeSnippet}`;

  const totalStab = matrixRows.reduce((s, r) => s + r.stabilizingFactors.length, 0);
  const totalPress = matrixRows.reduce((s, r) => s + r.pressureFactors.length, 0);
  const auditedText = [
    executiveWholePicture,
    ...matrixRows.map((r) => `${r.combinedSummary} ${r.stabilizingFactors.join(' ')} ${r.pressureFactors.join(' ')}`),
    ...interactions.map((i) => `${i.headline} ${i.mechanism}`),
  ].join(' ');

  const playbookRefs = [
    ...EVENT_ARCHETYPES.flatMap((a) => [...a.channelsToTest, ...a.regimeInversionConditions]),
    ...priorDispatchTexts,
  ];
  const factualBackgroundTexts = selectedEvents.map(
    (e) => `${e.headline} ${e.sections?.event ?? ''}`
  );
  const neutralityAudit = auditNeutralityAndBias({
    text: auditedText,
    positiveOrStabilizingCount: totalStab,
    negativeOrPressureCount: totalPress,
    // Decision B / Invariant 4: never incentivize forced positive/negative symmetry on genuinely one-sided or unpolarized watch sessions.
    requireTwoSidedBalance: false,
    referenceTexts: playbookRefs,
    factualBackgroundTexts,
    maxOverlapRatio: 0.3,
  });

  // Detect cross-stake shared factor concentration: when one active shock/factor simultaneously
  // applies pressure (or two-sided regime stress) across >= 2 of the user's 3 stakes.
  const sharedFactorStress: SharedFactorStress[] = [];
  const stressFactorBuckets = new Map<
    string,
    {
      factor: string;
      slots: Set<1 | 2 | 3>;
      titles: Map<1 | 2 | 3, string>;
      accessions: Set<string>;
    }
  >();
  for (let colIdx = 0; colIdx < eventColumns.length; colIdx++) {
    const ec = eventColumns[colIdx];
    const impactedRows: StakeMatrixRow[] = [];
    for (const row of matrixRows) {
      const cell = row.cells[colIdx];
      if (cell && (cell.force === 'pressure' || cell.force === 'two_sided')) {
        impactedRows.push(row);
      }
    }
    if (impactedRows.length >= 2) {
      const topArch = ec.archetypeCodes[0];
      const factorLabel = topArch
        ? EVENT_ARCHETYPES.find((a) => a.code === topArch)?.title ?? topArch
        : ec.domain;
      const bucketKey = factorLabel.toLowerCase();
      let bucket = stressFactorBuckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          factor: factorLabel,
          slots: new Set<1 | 2 | 3>(),
          titles: new Map<1 | 2 | 3, string>(),
          accessions: new Set<string>(),
        };
        stressFactorBuckets.set(bucketKey, bucket);
      }
      bucket.accessions.add(ec.accessionCode);
      for (const r of impactedRows) {
        bucket.slots.add(r.slot);
        bucket.titles.set(r.slot, r.focusTitle);
      }
    }
  }
  const activeStressRegimes = activeRegimes.filter((r) => r !== 'NEUTRAL_RANGE');
  const regimeAmplifier =
    activeStressRegimes.length > 0 ? activeStressRegimes.join(' + ') : null;
  for (const bucket of stressFactorBuckets.values()) {
    if (bucket.slots.size < 2) continue;
    const sortedSlots = Array.from(bucket.slots).sort((a, b) => a - b) as Array<1 | 2 | 3>;
    const titles = sortedSlots.map((s) => bucket.titles.get(s) ?? `Stake 0${s}`);
    const accessions = Array.from(bucket.accessions);
    sharedFactorStress.push({
      factor: bucket.factor,
      affectedStakeSlots: sortedSlots,
      affectedStakeTitles: titles,
      triggerAccessions: accessions,
      regimeAmplifier,
      summary: `${bucket.factor} simultaneously pressures ${sortedSlots.length} of 3 stakes (${sortedSlots.map((s, i) => `P0${s} ${titles[i]}`).join(', ')}) via ${accessions.join(', ')}${regimeAmplifier ? ` under ${regimeAmplifier}` : ''}.`,
    });
  }

  return {
    userId: profile.id,
    profileLabel: profile.shortLabel ?? profile.displayName ?? profile.id,
    queueHash,
    generatedAt: new Date(nowMs).toISOString(),
    synthesisMode: 'deterministic_matrix',
    modelUsed: null,
    cacheStatus: {
      status: 'fresh_computed',
      isStale: false,
      staleReason: null,
      cacheAgeMinutes: 0,
      cachedHash: queueHash,
    },
    regimeTag,
    activeRegimes,
    regimeNote,
    macroComposite,
    events: eventColumns,
    independentEvents,
    matrixRows,
    interactions,
    sharedFactorStress,
    connectedEconomicChains,
    activeStorylines,
    executiveWholePicture,
    independentCatalystDisclaimer:
      'Separate news items are mapped onto your 3 stakes jointly for portfolio awareness; independent catalysts are never assumed to share a single cause unless corroborated by primary sources.',
    neutralityAudit,
    boundaryNotice: MANDATORY_INTELLIGENCE_BOUNDARY,
  };
}
