import { analyzeRipples, detectOpportunities } from './rippleAnalysis';
import { getProfileSectors } from './sectorMapping';
import { matchesWholeKeyword } from './textMatch';
import {
  detectAdvisoryViolations,
  scrubAdvisoryText,
  UNIFIED_ADVISORY_RULES,
} from './advisoryFilter';
import {
  AttentionAnalysisMode,
  AttentionAssessment,
  AttentionClassificationTier,
  AttentionEvidenceConfidence,
  AttentionMateriality,
  CanonicalDomainTag,
  CatalystAtom,
  CatalystCoherenceAudit,
  CausalEvidenceChain,
  CausalEvidenceStage,
  CentralPoolEvent,
  ClassifiedSourceProvenance,
  ComplianceCheckResult,
  CorroborationBreakdown,
  DecisionAuditReasonCode,
  DeliveryLane,
  DirectVerifiedWireFallback,
  DispatchTrack,
  DistributionDisposition,
  DistributionResult,
  EscalationBasis,
  EventClass,
  EventComparisonRow,
  EventExposureMaterialityTest,
  EventProfileComparisonCell,
  EventVerificationStatus,
  ExposureConnectionStrength,
  IndependentVerificationAssessment,
  IntelligenceDomain,
  MarketContextSnapshot,
  MarketDirectionCheck,
  MarketRegimeSnapshot,
  MarketRegimeTag,
  MonitoringChannel,
  MultiLensDossier,
  OpportunityAlert,
  PersonalizedBriefing,
  PoolComparisonMatrix,
  PoolEvaluation,
  ProfilePoolSelectivitySummary,
  ProfileTailoredAnalysis,
  ProfileTier,
  RelevanceScoreResult,
  ReportSections,
  RippleAlert,
  SourceAuthorityTier,
  SourceEvidence,
  SourceProvenanceRole,
  SourceReliabilityLevel,
  TemporalContextInfo,
  UserBasketConcentration,
  UserDispatchRecord,
  UserPriority,
  UserProfile,
  VerificationLevel,
} from './types';

export const MANDATORY_BOUNDARY_NOTICE =
  'Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.';

export const PERSONAL_THRESHOLD = 55;
export const DIRECT_INTERRUPT_RELEVANCE_THRESHOLD = 80;
export const GLOBAL_THRESHOLD = 78;
export const CRITICAL_GLOBAL_THRESHOLD = 92;
export const PROMPT_INTERRUPT_SEVERITY_THRESHOLD = 90;
export const MATERIAL_ESCALATION_DELTA = 15;
export const MIN_MATERIALITY_FLOOR = 45;

const PROHIBITED_ADVISORY_PATTERNS = UNIFIED_ADVISORY_RULES;

/**
 * Browser-safe, @google/genai `Schema`-compatible structured JSON schema for
 * Guardian Angel's dynamic Multi-Lens Dossier synthesis (`responseMimeType: "application/json"`).
 * Uses uppercase OpenAPI/@google/genai Type literals so `engine.ts` stays free of server SDK imports.
 */
export const MULTI_LENS_DOSSIER_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  description:
    'Dynamic multi-lens institutional intelligence dossier evaluating what happened, buildup & sector actions, historical parallel, active market regime transmission, basket landing, and unconfirmed gaps with zero buy/sell/short/trim/accumulate/hedge advice.',
  properties: {
    what_happened: {
      type: 'OBJECT',
      properties: {
        verified_catalyst: {
          type: 'STRING',
          description: 'Single concrete verified catalyst event or official release.',
        },
        confirmed_facts: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Bullet list of verified facts strictly anchored to primary releases or corroborated wires.',
        },
        cross_institutional_corroboration: {
          type: 'STRING',
          description:
            'Cross-institutional corroboration context (e.g. Treasury yields, CPI/PCE, EIA/IEA/OPEC+, BIS/IMF/SEC/central bank filings).',
        },
      },
      required: ['verified_catalyst', 'confirmed_facts', 'cross_institutional_corroboration'],
    },
    event_buildup_and_sector_actions: {
      type: 'OBJECT',
      properties: {
        buildup_sequence: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description:
            'Chronological steps or conditions leading up to this development using Central Bible history and current release context without invented facts.',
        },
        concerned_sector_actions: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description:
            'Concrete operational, financial, or policy actions currently being taken by relevant sectors or institutions (e.g. cloud/chip capex shifts, marine war-risk insurers repricing, tanker rerouting, central bank liquidity/rate posture).',
        },
        historical_parallel: {
          type: 'OBJECT',
          properties: {
            episode: {
              type: 'STRING',
              description: 'One comparable historical episode with timeframe.',
            },
            transmission_then: {
              type: 'STRING',
              description: 'How cross-market or policy transmission unfolded during that episode.',
            },
            structural_difference_today: {
              type: 'STRING',
              description: 'Key structural difference between that past episode and today.',
            },
          },
          required: ['episode', 'transmission_then', 'structural_difference_today'],
        },
      },
      required: ['buildup_sequence', 'concerned_sector_actions', 'historical_parallel'],
    },
    why_it_matters: {
      type: 'OBJECT',
      properties: {
        active_market_direction: {
          type: 'OBJECT',
          properties: {
            nasdaq_1d_pct: { type: 'NUMBER', nullable: true },
            nasdaq_7d_pct: { type: 'NUMBER', nullable: true },
            brent_1d_pct: { type: 'NUMBER', nullable: true },
            brent_7d_pct: { type: 'NUMBER', nullable: true },
            wti_1d_pct: { type: 'NUMBER', nullable: true },
            wti_7d_pct: { type: 'NUMBER', nullable: true },
            us10y_yield: { type: 'NUMBER', nullable: true },
            dxy: { type: 'NUMBER', nullable: true },
            vix: { type: 'NUMBER', nullable: true },
            regime_tag: { type: 'STRING' },
          },
          required: [
            'nasdaq_1d_pct',
            'nasdaq_7d_pct',
            'brent_1d_pct',
            'brent_7d_pct',
            'us10y_yield',
            'dxy',
            'vix',
            'regime_tag',
          ],
        },
        regime_amplification: {
          type: 'STRING',
          description:
            'How the current market direction and regime tag amplify or dampen transmission across the user concentrations.',
        },
        causal_chain: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Step-by-step objective causal chain from catalyst to asset/sector transmission.',
        },
        selected_analytical_lenses: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description:
            'Analytical lenses dynamically selected for this event (e.g. Discount-Rate Duration, Energy Risk Premium, Compute Capex Elasticity, Sovereign Liquidity).',
        },
      },
      required: [
        'active_market_direction',
        'regime_amplification',
        'causal_chain',
        'selected_analytical_lenses',
      ],
    },
    where_it_lands: {
      type: 'OBJECT',
      properties: {
        matched_user_baskets: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Monitored user baskets/sleeves touched by this event.',
        },
        heaviest_pressure_exposures: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Specific exposures or sub-sectors facing the heaviest direct or second-order pressure.',
        },
        insulated_or_beneficiary_exposures: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Exposures relatively insulated or positioned to absorb/benefit from the shift.',
        },
        counterfactual_two_sided_interpretation: {
          type: 'STRING',
          description:
            'Balanced two-sided interpretation or counterfactual (e.g. Chinese AI efficiency expanding compute demand vs. compressing model/hardware margins).',
        },
        recovery_horizon_impact: {
          type: 'STRING',
          description:
            'Distinction between immediate volatility/repricing and multi-quarter structural recovery horizon.',
        },
      },
      required: [
        'matched_user_baskets',
        'heaviest_pressure_exposures',
        'insulated_or_beneficiary_exposures',
        'counterfactual_two_sided_interpretation',
        'recovery_horizon_impact',
      ],
    },
    what_remains_unconfirmed: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Unverified claims, pending institutional responses, or empirical data gaps.',
    },
  },
  required: [
    'what_happened',
    'event_buildup_and_sector_actions',
    'why_it_matters',
    'where_it_lands',
    'what_remains_unconfirmed',
  ],
} as const;

export const MULTI_LENS_SWEEP_BATCH_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      headline: { type: 'STRING' },
      domain: { type: 'STRING' },
      region: { type: 'STRING' },
      clusterId: { type: 'STRING' },
      verificationLevel: { type: 'STRING' },
      globalSignificance: { type: 'INTEGER' },
      criticalOverride: { type: 'BOOLEAN' },
      keywords: { type: 'ARRAY', items: { type: 'STRING' } },
      verification: { type: 'STRING' },
      dossier: MULTI_LENS_DOSSIER_RESPONSE_SCHEMA,
    },
    required: [
      'headline',
      'domain',
      'region',
      'clusterId',
      'verificationLevel',
      'globalSignificance',
      'criticalOverride',
      'keywords',
      'verification',
      'dossier',
    ],
  },
} as const;

const KNOWN_ENTITIES: Array<{ label: string; regex: RegExp }> = [
  { label: 'Federal Reserve', regex: /\b(federal reserve|fomc|fednow)\b/i },
  { label: 'ECB', regex: /\b(ecb|european central bank)\b/i },
  { label: 'BoJ', regex: /\b(boj|bank of japan|jgb)\b/i },
  { label: 'BIS', regex: /\b(bis|bank for international settlements|basel committee)\b/i },
  { label: 'IMF', regex: /\bimf\b/i },
  { label: 'SEC', regex: /\b(sec|edgar|8-k)\b/i },
  { label: 'UN', regex: /\b(united nations|security council|un news)\b/i },
  { label: 'BTC', regex: /\b(btc|bitcoin)\b/i },
  { label: 'ETH', regex: /\b(eth|ethereum)\b/i },
  { label: 'SOL', regex: /\b(sol|solana)\b/i },
  { label: 'SBP', regex: /\b(sbp|state bank of pakistan|state bank)\b/i },
  { label: 'OGRA', regex: /\b(ogra|petroleum levy|diesel)\b/i },
  { label: 'NHA', regex: /\b(nha|motorway|cpec)\b/i },
  { label: 'FBR', regex: /\b(fbr|federal board of revenue|property tax)\b/i },
  { label: 'CDA/LDA/DHA', regex: /\b(cda|lda|dha)\b/i },
  { label: 'UK GOV/FCDO', regex: /\b(gov\.uk|fcdo|westminster|uk parliament|britain|united kingdom)\b/i },
  { label: 'U.S. Congress', regex: /\b(u\.s\. congress|us congress|senate|house of representatives)\b/i },
  { label: 'U.S. Commerce / State', regex: /\b(state department|white house|us commerce|u\.s\. commerce|department of commerce|bis)\b/i },
  { label: 'Semiconductors', regex: /\b(semiconductor|lithography|chiplet|foundry)\b/i },
];

/**
 * Strips benchmark tape headers ("Active market direction (...)") and Direct Verified Wire
 * context blocks so `n/a` ticker labels (Nasdaq, Brent, WTI, DXY, VIX) never leak into
 * semantic classification, sleeve matching, or blind-spot detection.
 */
export function stripNegatedAbsenceClauses(text: string): string {
  const coreNoun =
    '(?:trade|tariff|tariffs|fiscal|monetary|economic|financial|capital-market|macro|energy|crude|oil|market|sanctions|commodity|commodities|supply|shipping|freight|cargo|export|exports|import|imports|disruption|pricing|price|credit|banking|rate|rates|rule|rules)';
  const optQualifier =
    '(?:\\s+(?:restrictions?|provisions?|policy|policies|measures?|transmission|impact|connection|disruption|halt|cut|published|implemented))?';
  const rx = new RegExp(
    `\\b(?:without|no|not|excludes?|lacks?|absent)\\s+(?:any\\s+|concrete\\s+|confirmed\\s+|has\\s+been\\s+)?(?:[a-z-]+\\s+){0,2}${coreNoun}${optQualifier}(?:\\s*(?:,|or|and|\\/)\\s*(?:[a-z-]+\\s+){0,2}${coreNoun}${optQualifier})*(?:\\s+(?:has\\s+been\\s+)?(?:published|implemented|enacted|reported|confirmed))*`,
    'gi'
  );
  return text
    .replace(
      /\b(?:no|not|neither)\s+(?:[a-z-]+\s+){0,2}(?:has\s+been|have\s+been|was|were|is|are|yet)\s+(?:published|implemented|enacted|adopted|confirmed|imposed|verified)(?:\s+(?:or|nor|and)\s+(?:published|implemented|enacted|adopted|confirmed|imposed|verified))*\b/gi,
      ' '
    )
    .replace(
      /\b(?:bypass(?:es|ed|ing)?|exempt(?:s|ed|ion)?\s+from|avoid(?:s|ed|ing)?|outside\s+(?:of\s+)?|not\s+subject\s+to)\s+(?:[a-z0-9.-]+\s+){0,3}(?:sec|cftc|fca|fdic|ofac)\s*(?:registration|filing|filings|approval|oversight|review|jurisdiction|rules?)?\b/gi,
      ' '
    )
    .replace(rx, ' ')
    .replace(/\b(?:no|not)\s+(?:rule|action|restriction|measure)\s+(?:has\s+been\s+)?(?:published|implemented|enacted|adopted)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getNonMetricEventContext(
  event: Pick<CentralPoolEvent, 'sections'>
): string {
  if (event.sections?.directWireFallback) {
    return '';
  }
  const raw = event.sections?.context ?? '';
  return stripNegatedAbsenceClauses(
    raw.replace(/Active market direction \([^)]*\)\.?/gi, ' ')
  );
}

/**
 * Strips legacy feed-level regionHint suffixes (e.g., "Karachi & CPEC Corridors",
 * "Macro & Real Estate", "Middle East · Eurasia") so feed metadata never injects
 * topic terms absent from the underlying article.
 */
export function getCleanEventRegion(region: string): string {
  return (region ?? '')
    .replace(
      /\s*·?\s*\b(Karachi & CPEC Corridors|Macro & Real Estate|Trade, Energy & Property|Islamabad & Parliament|Middle East · Eurasia)\b/gi,
      ''
    )
    .replace(/^Middle East · Eurasia$/i, 'Global')
    .trim();
}

function hasFinancialSettlementSignal(text: string): boolean {
  if (
    /\b(clearing|clearinghouse|central counterpart(?:y|ies)|interbank|banking|repo|collateral|haircut|systemically important|default|dtcc|fedwire|swift|t\+1|stablecoin settlement)\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (!/\bsettlement\b/i.test(text)) return false;
  return !/\b(antitrust|ftc|doj|federal trade commission|lawsuit|litigation|class[- ]action|court|judge|monopoly|privacy|consent decree)\b/i.test(
    text
  );
}

/**
 * Computes universal, user-agnostic event coordinates for the Central Bible:
 * canonical domain tag, event class, cross-domain contagion flag, and tracked entities.
 */
export function inferEventCoordinates(
  event: Pick<CentralPoolEvent, 'headline' | 'domain' | 'region' | 'keywords' | 'globalSignificance' | 'sections'>
): {
  canonicalDomain: CanonicalDomainTag;
  eventClass: EventClass;
  crossDomainContagion: boolean;
  entities: string[];
} {
  const corpus = [
    event.headline,
    event.region,
    ...(event.keywords ?? []),
    event.sections?.event ?? '',
    getNonMetricEventContext(event),
  ]
    .join(' ')
    .toLowerCase();

  const entities = KNOWN_ENTITIES.filter((e) => e.regex.test(corpus)).map((e) => e.label);

  let canonicalDomain: CanonicalDomainTag = 'macro_rates';
  if (/\b(ogra|nha|motorway|cpec|htv|diesel|karachi port|logistics|freight)\b/i.test(corpus) && /\b(pakistan|karachi|lahore|islamabad|ogra|nha|cpec|pkr|rupee|sbp)\b/i.test(corpus)) {
    canonicalDomain = 'pk_logistics';
  } else if (/\b(cda|lda|dha|fbr|property|real estate|housing|cement|steel|valuation)\b/i.test(corpus) && /\b(pakistan|islamabad|lahore|karachi|fbr|cda|lda|dha)\b/i.test(corpus)) {
    canonicalDomain = 'pk_realestate';
  } else if (/\b(pakistan|islamabad|national assembly|ecp|supreme court of pakistan|imf tranche)\b/i.test(corpus)) {
    canonicalDomain = 'pk_politics';
  } else if (/\b(bitcoin|btc|ethereum|eth|solana|crypto|stablecoin|tokenized|cryptoasset)\b/i.test(corpus)) {
    canonicalDomain = 'crypto';
  } else if (/\b(sec|8-k|equity|stock|ipo|semiconductor|nasdaq|s&p)\b/i.test(corpus)) {
    canonicalDomain = 'equities';
  } else if (event.domain === IntelligenceDomain.GEOPOLITICS) {
    canonicalDomain = 'geopolitics';
  } else {
    canonicalDomain = 'macro_rates';
  }

  let eventClass: EventClass = 'structural_shift';
  if (/\b(war|strike|collapse|default|bankruptcy|emergency|blockade|crisis|shutdown|shock)\b/i.test(corpus)) {
    eventClass = 'disaster';
  } else if (/\b(warning|risk|tariff|sanctions|escalation|inflation|hike|shortage|premium|volatility|delay)\b/i.test(corpus)) {
    eventClass = 'warning';
  } else if (/\b(approval|framework|standardizes|expansion|tranche approved|rate cut|accord|finalizes)\b/i.test(corpus)) {
    eventClass = 'opportunity';
  }

  // Contagion triggers when an event spans macro/energy/shipping/sanctions/sovereign liquidity
  const contagionSignals = [
    /\b(shipping|maritime|strait|bab el-mandeb|oil|crude|energy corridor|diesel)\b/i.test(corpus),
    /\b(central bank|federal reserve|ecb|boj|sbp|imf|sovereign(?:\s+(?:debt|bond|auction|spread|default))?|liquidity|carry)\b/i.test(corpus),
    /\b(sanctions|tariff|export control|semiconductor|supply chain)\b/i.test(corpus),
    hasFinancialSettlementSignal(corpus),
  ].filter(Boolean).length;

  const crossDomainContagion =
    contagionSignals >= 2 || (event.globalSignificance >= 85 && contagionSignals >= 1);

  return {
    canonicalDomain,
    eventClass,
    crossDomainContagion,
    entities: entities.length > 0 ? entities.slice(0, 8) : [event.region.split('·')[0].trim() || 'Global'],
  };
}

function scrubText(text: string): string {
  return scrubAdvisoryText(text);
}

function scrubStringList(items: string[] | undefined): string[] {
  return (items ?? []).map(scrubText).filter(Boolean);
}

/**
 * Derives an active MarketRegimeSnapshot from live market context and/or benchmark overrides.
 * Never fabricates benchmark numbers; missing live quotes remain cleanly `null`.
 */
export function deriveMarketRegimeSnapshot(
  marketContext?: MarketContextSnapshot | null,
  overrides?: Partial<MarketRegimeSnapshot>
): MarketRegimeSnapshot {
  const existing = marketContext?.regimeSnapshot ?? null;
  const findEq = (sym: string) =>
    marketContext?.equities?.find((e) => e.symbol.toUpperCase() === sym.toUpperCase());
  const findCmd = (sym: string) =>
    marketContext?.commodities?.find((c) => c.symbol.toUpperCase() === sym.toUpperCase());

  const liveNdx = findEq('NDX');
  const liveUs10y = findEq('US10Y');
  const liveDxy = findEq('DXY');
  const liveVix = findEq('VIX');
  const liveCurve2s10s = findEq('US2S10S');
  const liveBreakeven10y = findEq('BREAKEVEN10Y');
  const liveHyOas = findEq('HY_OAS');
  const liveIgOas = findEq('IG_OAS');
  const liveHyg = findEq('HYG');
  const liveBrent = findCmd('BRENT');
  const liveWti = findCmd('WTI');

  const nasdaq_1d_pct =
    overrides?.nasdaq_1d_pct !== undefined
      ? overrides.nasdaq_1d_pct
      : (existing?.nasdaq_1d_pct ?? liveNdx?.change24hPct ?? null);
  const nasdaq_7d_pct =
    overrides?.nasdaq_7d_pct !== undefined
      ? overrides.nasdaq_7d_pct
      : (existing?.nasdaq_7d_pct ?? liveNdx?.change7dPct ?? null);
  const brent_1d_pct =
    overrides?.brent_1d_pct !== undefined
      ? overrides.brent_1d_pct
      : (existing?.brent_1d_pct ?? liveBrent?.change24hPct ?? null);
  const brent_7d_pct =
    overrides?.brent_7d_pct !== undefined
      ? overrides.brent_7d_pct
      : (existing?.brent_7d_pct ?? liveBrent?.change7dPct ?? null);
  const wti_1d_pct =
    overrides?.wti_1d_pct !== undefined
      ? overrides.wti_1d_pct
      : (existing?.wti_1d_pct ?? liveWti?.change24hPct ?? null);
  const wti_7d_pct =
    overrides?.wti_7d_pct !== undefined
      ? overrides.wti_7d_pct
      : (existing?.wti_7d_pct ?? liveWti?.change7dPct ?? null);
  const us10y_yield =
    overrides?.us10y_yield !== undefined
      ? overrides.us10y_yield
      : (existing?.us10y_yield ?? liveUs10y?.priceUsd ?? null);
  const us10y_change_bps =
    overrides?.us10y_change_bps !== undefined
      ? overrides.us10y_change_bps
      : (existing?.us10y_change_bps ?? liveUs10y?.changeBps ?? null);
  // FRED T10Y2Y / BAMLH0A0HYM2 / BAMLC0A0CM report percentage points (0.25 = +25 bps, 4.50 = 450 bps)
  const curve_2s10s_bps =
    overrides?.curve_2s10s_bps !== undefined
      ? overrides.curve_2s10s_bps
      : (existing?.curve_2s10s_bps ??
        (typeof liveCurve2s10s?.priceUsd === 'number' ? Number((liveCurve2s10s.priceUsd * 100).toFixed(1)) : null));
  const breakeven_10y =
    overrides?.breakeven_10y !== undefined
      ? overrides.breakeven_10y
      : (existing?.breakeven_10y ?? liveBreakeven10y?.priceUsd ?? null);
  const hy_oas_bps =
    overrides?.hy_oas_bps !== undefined
      ? overrides.hy_oas_bps
      : (existing?.hy_oas_bps ??
        (typeof liveHyOas?.priceUsd === 'number' ? Number((liveHyOas.priceUsd * 100).toFixed(0)) : null));
  const ig_oas_bps =
    overrides?.ig_oas_bps !== undefined
      ? overrides.ig_oas_bps
      : (existing?.ig_oas_bps ??
        (typeof liveIgOas?.priceUsd === 'number' ? Number((liveIgOas.priceUsd * 100).toFixed(0)) : null));
  const dxy =
    overrides?.dxy !== undefined ? overrides.dxy : (existing?.dxy ?? liveDxy?.priceUsd ?? null);
  const vix =
    overrides?.vix !== undefined ? overrides.vix : (existing?.vix ?? liveVix?.priceUsd ?? null);

  let credit_stress_signal: MarketRegimeSnapshot['credit_stress_signal'] =
    overrides?.credit_stress_signal ?? existing?.credit_stress_signal ?? 'normal';
  if (overrides?.credit_stress_signal === undefined && existing?.credit_stress_signal === undefined) {
    const hyWideningStress =
      (typeof hy_oas_bps === 'number' && hy_oas_bps >= 450) ||
      (typeof liveHyOas?.changeBps === 'number' && liveHyOas.changeBps >= 25) ||
      (typeof liveHyg?.change24hPct === 'number' && liveHyg.change24hPct <= -1.2);
    const hyElevated =
      (typeof hy_oas_bps === 'number' && hy_oas_bps >= 375) ||
      (typeof ig_oas_bps === 'number' && ig_oas_bps >= 130) ||
      (typeof liveHyOas?.changeBps === 'number' && liveHyOas.changeBps >= 12) ||
      (typeof liveHyg?.change24hPct === 'number' && liveHyg.change24hPct <= -0.7);
    credit_stress_signal = hyWideningStress ? 'stress' : hyElevated ? 'elevated' : 'normal';
  }

  // Capture ALL simultaneous regimes (including curve inversion & credit spread widening)
  const detectedRegimes: MarketRegimeTag[] = [];
  if (typeof nasdaq_7d_pct === 'number' && nasdaq_7d_pct <= -4) {
    detectedRegimes.push('NASDAQ_STEEP_DRAWDOWN_7D');
  }
  if (
    (typeof brent_7d_pct === 'number' && brent_7d_pct >= 6) ||
    (typeof brent_1d_pct === 'number' && brent_1d_pct >= 3.5) ||
    (typeof wti_7d_pct === 'number' && wti_7d_pct >= 6) ||
    (typeof wti_1d_pct === 'number' && wti_1d_pct >= 3.5)
  ) {
    detectedRegimes.push('CRUDE_SUPPLY_SHOCK');
  }
  if (typeof vix === 'number' && vix >= 25) {
    detectedRegimes.push('VOLATILITY_SPIKE');
  }
  if (credit_stress_signal === 'stress') {
    detectedRegimes.push('CREDIT_SPREAD_WIDENING');
  }
  if (typeof curve_2s10s_bps === 'number' && curve_2s10s_bps <= -15) {
    detectedRegimes.push('CURVE_INVERSION');
  }
  if (
    (typeof us10y_yield === 'number' && us10y_yield >= 4.5) ||
    (typeof us10y_change_bps === 'number' && Math.abs(us10y_change_bps) >= 12)
  ) {
    detectedRegimes.push('RATES_REPRICING');
  }
  if (typeof nasdaq_7d_pct === 'number' && nasdaq_7d_pct >= 4) {
    detectedRegimes.push('NASDAQ_MOMENTUM_EXTENSION');
  }
  if (detectedRegimes.length === 0) {
    detectedRegimes.push('NEUTRAL_RANGE');
  }

  const regime_tag: MarketRegimeTag =
    overrides?.regime_tag ?? existing?.regime_tag ?? detectedRegimes[0];
  const active_regimes: MarketRegimeTag[] =
    overrides?.active_regimes ??
    existing?.active_regimes ??
    Array.from(new Set([regime_tag, ...detectedRegimes]));

  const fxSummary =
    marketContext?.fx && marketContext.fx.length > 0
      ? `FX anchors: ${marketContext.fx
          .slice(0, 4)
          .map((f) => `${f.pair} ${f.rate}`)
          .join(', ')}`
      : undefined;

  return {
    nasdaq_1d_pct,
    nasdaq_7d_pct,
    brent_1d_pct,
    brent_7d_pct,
    wti_1d_pct,
    wti_7d_pct,
    us10y_yield,
    us10y_change_bps,
    curve_2s10s_bps,
    breakeven_10y,
    hy_oas_bps,
    ig_oas_bps,
    credit_stress_signal,
    dxy,
    vix,
    regime_tag,
    active_regimes,
    captured_at:
      overrides?.captured_at ??
      existing?.captured_at ??
      marketContext?.updatedAt ??
      new Date().toISOString(),
    source_note: overrides?.source_note ?? existing?.source_note ?? fxSummary,
  };
}

/**
 * Inspects whether live benchmark market direction readings are actually populated.
 * Guarantees missing/null readings are explicitly flagged and NEVER represented as live tape.
 */
export function inspectMarketDirectionCoverage(
  regime?: MarketRegimeSnapshot | null
): MarketDirectionCheck {
  const snapshot = regime ?? deriveMarketRegimeSnapshot(null);
  const fmtPct = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : null;
  const fmtNum = (v: number | null | undefined, suffix = '') =>
    typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(2)}${suffix}` : null;

  const entries: Array<{ label: string; formatted: string | null }> = [
    { label: 'Nasdaq 1D', formatted: fmtPct(snapshot.nasdaq_1d_pct) },
    { label: 'Nasdaq 7D', formatted: fmtPct(snapshot.nasdaq_7d_pct) },
    { label: 'US10Y Yield', formatted: fmtNum(snapshot.us10y_yield, '%') },
    { label: 'DXY', formatted: fmtNum(snapshot.dxy) },
    { label: 'VIX', formatted: fmtNum(snapshot.vix) },
    { label: 'Brent 1D', formatted: fmtPct(snapshot.brent_1d_pct) },
    { label: 'Brent 7D', formatted: fmtPct(snapshot.brent_7d_pct) },
    { label: 'WTI 1D', formatted: fmtPct(snapshot.wti_1d_pct) },
    { label: 'WTI 7D', formatted: fmtPct(snapshot.wti_7d_pct) },
  ];

  const availableMetrics: string[] = [];
  const missingMetrics: string[] = [];

  for (const entry of entries) {
    if (entry.formatted !== null) {
      availableMetrics.push(`${entry.label}: ${entry.formatted}`);
    } else {
      missingMetrics.push(entry.label);
    }
  }

  const hasLiveReadings = availableMetrics.length > 0;
  let disclaimer: string;
  if (!hasLiveReadings) {
    disclaimer =
      'Live market direction readings unavailable (Nasdaq 1D/7D, US10Y, DXY, VIX, Brent, and WTI are unpopulated in this snapshot). Transmission paths below describe structural exposure channels only—not confirmed live price movement.';
  } else if (missingMetrics.length > 0) {
    disclaimer = `Live readings captured for ${availableMetrics.join(', ')}. Unavailable benchmarks (${missingMetrics.join(', ')}) are omitted and not represented as live market movement.`;
  } else {
    disclaimer = `Live benchmark tape captured (${availableMetrics.join(', ')}; Regime=${snapshot.regime_tag}).`;
  }

  return {
    hasLiveReadings,
    availableMetrics,
    missingMetrics,
    snapshot,
    disclaimer,
  };
}

/**
 * Extracts structured monitored basket concentrations from one or more UserProfiles
 * for dynamic Multi-Lens Gemini dossier synthesis.
 */
export function deriveUserBasketConcentrations(
  profilesOrProfile: UserProfile | UserProfile[]
): UserBasketConcentration[] {
  const list = Array.isArray(profilesOrProfile) ? profilesOrProfile : [profilesOrProfile];
  const baskets: UserBasketConcentration[] = [];
  const seen = new Set<string>();

  for (const profile of list) {
    const isSpecific = classifyProfileTier(profile) === 'specific';
    for (const p of profile.priorities) {
      const basketId = `${profile.id}:slot_${p.slot}`;
      if (seen.has(basketId)) continue;
      seen.add(basketId);

      const concentration: 'high' | 'medium' | 'low' =
        isSpecific ? 'high' : p.slot === 1 ? 'high' : 'medium';

      baskets.push({
        basket_id: basketId,
        label: p.focusTitle,
        domain: p.domain,
        concentration,
        watch_terms: p.keywords.slice(0, 14),
        exposure_context: p.exposureContext,
      });
    }
  }

  return baskets;
}

/**
 * Formats active market direction metrics into a compact, factual single-line string
 * (strictly verified numbers or 'n/a', zero fabricated prose).
 */
export function formatMarketDirectionLine(regime: MarketRegimeSnapshot): string {
  const fmtPct = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : 'n/a';
  const fmtNum = (v: number | null | undefined, suffix = '') =>
    typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(2)}${suffix}` : 'n/a';

  return [
    `Regime=${regime.regime_tag}`,
    `Nasdaq 1D=${fmtPct(regime.nasdaq_1d_pct)}`,
    `Nasdaq 7D=${fmtPct(regime.nasdaq_7d_pct)}`,
    `Brent 1D=${fmtPct(regime.brent_1d_pct)}`,
    `Brent 7D=${fmtPct(regime.brent_7d_pct)}`,
    `WTI 1D=${fmtPct(regime.wti_1d_pct)}`,
    `WTI 7D=${fmtPct(regime.wti_7d_pct)}`,
    `US10Y=${fmtNum(regime.us10y_yield, '%')}`,
    `DXY=${fmtNum(regime.dxy)}`,
    `VIX=${fmtNum(regime.vix)}`,
  ].join(' · ');
}

/**
 * Builds the structured Gemini synthesis prompt passing the ingested item,
 * recent Central Bible cluster context, active MarketRegimeSnapshot, and
 * monitored basket concentrations.
 */
export function buildMultiLensSynthesisPrompt(params: {
  item: Pick<
    CentralPoolEvent,
    'headline' | 'domain' | 'region' | 'timestamp' | 'globalSignificance' | 'keywords' | 'sources'
  > & { summary?: string; catalysts?: CatalystAtom[] };
  clusterContext: Array<Pick<CentralPoolEvent, 'accessionCode' | 'timestamp' | 'headline' | 'globalSignificance' | 'updates'>>;
  marketRegime: MarketRegimeSnapshot;
  basketConcentrations: UserBasketConcentration[];
}): string {
  const { item, clusterContext, marketRegime, basketConcentrations } = params;
  const marketCoverage = inspectMarketDirectionCoverage(marketRegime);
  const catalystAudit = analyzeEventCatalysts({
    headline: item.headline,
    region: item.region,
    sources: item.sources,
    catalysts: item.catalysts,
  });

  const historyLines =
    clusterContext.length > 0
      ? clusterContext
          .slice(0, 5)
          .map(
            (c) =>
              `- [${c.accessionCode} · ${c.timestamp.slice(0, 16)}Z · sev ${c.globalSignificance}] ${c.headline}${
                c.updates?.[0]?.summary ? ` (Latest delta: ${c.updates[0].summary})` : ''
              }`
          )
          .join('\n')
      : '- No prior Central Bible cluster entries recorded; anchor buildup strictly to verified current release context without inventing history.';

  const basketLines =
    basketConcentrations.length > 0
      ? basketConcentrations
          .slice(0, 9)
          .map(
            (b) =>
              `- ${b.label} [concentration=${b.concentration}, domain=${b.domain}]: ${b.exposure_context} (terms: ${b.watch_terms.slice(0, 8).join(', ')})`
          )
          .join('\n')
      : '- Broad institutional markets, monetary policy, and geopolitical risk monitoring.';

  const sourceLines =
    item.sources.length > 0
      ? item.sources
          .slice(0, 4)
          .map((s) => `- ${s.publisher} (${s.tier}${s.provenanceRole ? ` · ${s.provenanceRole}` : ''}): ${s.title}${s.url ? ` [${s.url}]` : ''}`)
          .join('\n')
      : '- Primary institutional wire record.';

  return `Synthesize a dynamic, evidence-grounded Guardian Angel Multi-Lens Intelligence Dossier as strict JSON matching the provided responseSchema.

INGESTED EVENT:
- Headline: ${item.headline}
- Domain: ${item.domain}
- Region: ${item.region}
- Timestamp: ${item.timestamp}
- Systemic Severity: ${item.globalSignificance}/100
- Summary: ${item.summary ?? item.headline}
- Keywords: ${item.keywords.slice(0, 10).join(', ')}

CATALYST INDEPENDENCE AUDIT:
- Multi-catalyst compound event: ${catalystAudit.isMultiCatalyst ? 'YES' : 'NO'} (${catalystAudit.coherenceRelation})
- Audit note: ${catalystAudit.auditNote}

PRIMARY SOURCES:
${sourceLines}

RECENT CENTRAL BIBLE CLUSTER CONTEXT:
${historyLines}

ACTIVE MARKET REGIME SNAPSHOT:
${JSON.stringify(marketRegime)}
MARKET DIRECTION COVERAGE: ${marketCoverage.disclaimer}

MONITORED USER BASKET CONCENTRATIONS:
${basketLines}

STRICT ANALYTICAL RULES:
1. what_happened: State only the verified catalyst(s), confirmed facts, and cross-institutional corroboration (distinguish original primary disclosures from independent confirmations vs. syndicated/wire repetition). If the headline contains multiple distinct catalysts, verify each separately and NEVER infer that one caused the other.
2. event_buildup_and_sector_actions:
   - buildup_sequence: Chronological conditions leading up to this event strictly from Central Bible context + current release (NEVER invent facts).
   - concerned_sector_actions: Concrete operational or policy actions currently being taken by relevant sectors/institutions (e.g., cloud/chip capex shifts, marine war-risk insurers repricing, tanker rerouting, central bank liquidity/rate posture).
   - historical_parallel: One comparable past episode, how transmission unfolded then, and the key structural difference today.
3. why_it_matters: Echo the exact active_market_direction numbers/nulls and regime_tag from the snapshot. NEVER claim live price movement for null/unavailable benchmarks; explicitly note missing tape if readings are null. Explain regime_amplification relative to basket concentrations, map a step-by-step causal_chain, and name ONLY the analytical lenses genuinely relevant to this event (such as first- vs. second-order effects, concentrated/asymmetric exposure, positive vs. negative interpretations, political cost or policy reversal risk, temporary vs. structural change, or potential consequences vs. confirmed market reaction).
4. where_it_lands: Identify matched_user_baskets (state plainly when a basket has NO direct connection), heaviest_pressure_exposures vs. insulated_or_beneficiary_exposures, a counterfactual_two_sided_interpretation (e.g., Chinese AI efficiency expanding compute demand vs. compressing margins), and recovery_horizon_impact. Clearly separate verified facts from analytical possibilities and hypothetical scenarios.
5. what_remains_unconfirmed: List unverified claims, pending institutional responses, or empirical/market-data gaps.
6. ZERO boilerplate and ZERO advice: NEVER output buy, sell, short, trim, accumulate, allocate, or hedge instructions.`;
}

/**
 * Sanitizes every nested text field of a MultiLensDossier against prohibited
 * buy/sell/short/trim/accumulate/hedge directives.
 */
export function sanitizeMultiLensDossier(dossier: MultiLensDossier): MultiLensDossier {
  return {
    what_happened: {
      verified_catalyst: scrubText(dossier.what_happened?.verified_catalyst ?? ''),
      confirmed_facts: scrubStringList(dossier.what_happened?.confirmed_facts),
      cross_institutional_corroboration: scrubText(
        dossier.what_happened?.cross_institutional_corroboration ?? ''
      ),
    },
    event_buildup_and_sector_actions: {
      buildup_sequence: scrubStringList(dossier.event_buildup_and_sector_actions?.buildup_sequence),
      concerned_sector_actions: scrubStringList(
        dossier.event_buildup_and_sector_actions?.concerned_sector_actions
      ),
      historical_parallel: {
        episode: scrubText(dossier.event_buildup_and_sector_actions?.historical_parallel?.episode ?? ''),
        transmission_then: scrubText(
          dossier.event_buildup_and_sector_actions?.historical_parallel?.transmission_then ?? ''
        ),
        structural_difference_today: scrubText(
          dossier.event_buildup_and_sector_actions?.historical_parallel?.structural_difference_today ?? ''
        ),
      },
    },
    why_it_matters: {
      active_market_direction: {
        nasdaq_1d_pct: dossier.why_it_matters?.active_market_direction?.nasdaq_1d_pct ?? null,
        nasdaq_7d_pct: dossier.why_it_matters?.active_market_direction?.nasdaq_7d_pct ?? null,
        brent_1d_pct: dossier.why_it_matters?.active_market_direction?.brent_1d_pct ?? null,
        brent_7d_pct: dossier.why_it_matters?.active_market_direction?.brent_7d_pct ?? null,
        wti_1d_pct: dossier.why_it_matters?.active_market_direction?.wti_1d_pct ?? null,
        wti_7d_pct: dossier.why_it_matters?.active_market_direction?.wti_7d_pct ?? null,
        us10y_yield: dossier.why_it_matters?.active_market_direction?.us10y_yield ?? null,
        dxy: dossier.why_it_matters?.active_market_direction?.dxy ?? null,
        vix: dossier.why_it_matters?.active_market_direction?.vix ?? null,
        regime_tag: scrubText(
          dossier.why_it_matters?.active_market_direction?.regime_tag ?? 'NEUTRAL_RANGE'
        ),
      },
      regime_amplification: scrubText(dossier.why_it_matters?.regime_amplification ?? ''),
      causal_chain: scrubStringList(dossier.why_it_matters?.causal_chain),
      selected_analytical_lenses: scrubStringList(
        dossier.why_it_matters?.selected_analytical_lenses
      ),
    },
    where_it_lands: {
      matched_user_baskets: scrubStringList(dossier.where_it_lands?.matched_user_baskets),
      heaviest_pressure_exposures: scrubStringList(
        dossier.where_it_lands?.heaviest_pressure_exposures
      ),
      insulated_or_beneficiary_exposures: scrubStringList(
        dossier.where_it_lands?.insulated_or_beneficiary_exposures
      ),
      counterfactual_two_sided_interpretation: scrubText(
        dossier.where_it_lands?.counterfactual_two_sided_interpretation ?? ''
      ),
      recovery_horizon_impact: scrubText(dossier.where_it_lands?.recovery_horizon_impact ?? ''),
    },
    what_remains_unconfirmed: scrubStringList(dossier.what_remains_unconfirmed),
  };
}

/**
 * Validates that a MultiLensDossier populates all 5 required analytical structures
 * and contains zero prohibited buy/sell/short/trim/accumulate/hedge instructions.
 */
export function validateMultiLensDossierCompliance(
  dossier: MultiLensDossier
): ComplianceCheckResult {
  const missingSections: string[] = [];

  if (
    !dossier?.what_happened?.verified_catalyst?.trim() ||
    !dossier.what_happened.confirmed_facts?.length ||
    !dossier.what_happened.cross_institutional_corroboration?.trim()
  ) {
    missingSections.push('what_happened');
  }

  const buildup = dossier?.event_buildup_and_sector_actions;
  if (
    !buildup?.buildup_sequence?.length ||
    !buildup.concerned_sector_actions?.length ||
    !buildup.historical_parallel?.episode?.trim() ||
    !buildup.historical_parallel?.transmission_then?.trim() ||
    !buildup.historical_parallel?.structural_difference_today?.trim()
  ) {
    missingSections.push('event_buildup_and_sector_actions');
  }

  const why = dossier?.why_it_matters;
  if (
    !why?.active_market_direction?.regime_tag?.trim() ||
    !why.regime_amplification?.trim() ||
    !why.causal_chain?.length ||
    !why.selected_analytical_lenses?.length
  ) {
    missingSections.push('why_it_matters');
  }

  const where = dossier?.where_it_lands;
  if (
    !where?.matched_user_baskets?.length ||
    !where.heaviest_pressure_exposures?.length ||
    !where.insulated_or_beneficiary_exposures?.length ||
    !where.counterfactual_two_sided_interpretation?.trim() ||
    !where.recovery_horizon_impact?.trim()
  ) {
    missingSections.push('where_it_lands');
  }

  if (!dossier?.what_remains_unconfirmed?.length) {
    missingSections.push('what_remains_unconfirmed');
  }

  const corpus = [
    dossier?.what_happened?.verified_catalyst ?? '',
    ...(dossier?.what_happened?.confirmed_facts ?? []),
    dossier?.what_happened?.cross_institutional_corroboration ?? '',
    ...(buildup?.buildup_sequence ?? []),
    ...(buildup?.concerned_sector_actions ?? []),
    buildup?.historical_parallel?.episode ?? '',
    buildup?.historical_parallel?.transmission_then ?? '',
    buildup?.historical_parallel?.structural_difference_today ?? '',
    why?.regime_amplification ?? '',
    ...(why?.causal_chain ?? []),
    ...(why?.selected_analytical_lenses ?? []),
    ...(where?.matched_user_baskets ?? []),
    ...(where?.heaviest_pressure_exposures ?? []),
    ...(where?.insulated_or_beneficiary_exposures ?? []),
    where?.counterfactual_two_sided_interpretation ?? '',
    where?.recovery_horizon_impact ?? '',
    ...(dossier?.what_remains_unconfirmed ?? []),
  ].join(' ');

  const advisoryViolations: string[] = [];
  for (const check of PROHIBITED_ADVISORY_PATTERNS) {
    check.regex.lastIndex = 0;
    if (check.regex.test(corpus)) {
      advisoryViolations.push(check.label);
    }
  }

  return {
    valid: missingSections.length === 0 && advisoryViolations.length === 0,
    missingSections,
    advisoryViolations,
  };
}

/**
 * Projects a structured MultiLensDossier cleanly into ReportSections while preserving
 * the full typed `multiLensDossier` payload for SQLite persistence and monograph rendering.
 */
export function mapMultiLensDossierToSections(
  rawDossier: MultiLensDossier,
  verificationSummary: string
): ReportSections {
  // Pure projection: NO scrubbing here. Callers must validate the raw dossier with
  // validateMultiLensDossierCompliance and reject/regenerate on any advisory hit, so advice is
  // never silently rewritten into stored prose (the SQLite gate also rejects it).
  const dossier = rawDossier;
  const hp = dossier.event_buildup_and_sector_actions.historical_parallel;

  const sections: ReportSections = {
    event: [
      dossier.what_happened.verified_catalyst,
      ...dossier.what_happened.confirmed_facts,
    ]
      .filter(Boolean)
      .join(' '),
    verification: [
      verificationSummary.trim(),
      dossier.what_happened.cross_institutional_corroboration,
    ]
      .filter(Boolean)
      .join(' '),
    context: [
      dossier.event_buildup_and_sector_actions.buildup_sequence.join(' '),
      dossier.event_buildup_and_sector_actions.concerned_sector_actions.length > 0
        ? `Sector actions: ${dossier.event_buildup_and_sector_actions.concerned_sector_actions.join(' ')}`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    relevance: [
      dossier.why_it_matters.regime_amplification,
      dossier.why_it_matters.causal_chain.length > 0
        ? `Causal chain: ${dossier.why_it_matters.causal_chain.join(' → ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    implications: {
      neutralSummary: `${dossier.where_it_lands.counterfactual_two_sided_interpretation} ${dossier.where_it_lands.recovery_horizon_impact}`.trim(),
      positive: dossier.where_it_lands.insulated_or_beneficiary_exposures.slice(0, 4),
      negative: dossier.where_it_lands.heaviest_pressure_exposures.slice(0, 4),
    },
    historicalContext: `${hp.episode} — Transmission then: ${hp.transmission_then} Structural difference today: ${hp.structural_difference_today}`.trim(),
    uncertainty: `${dossier.what_remains_unconfirmed.join(' ')} ${MANDATORY_BOUNDARY_NOTICE}`.trim(),
    multiLensDossier: dossier,
  };

  return sections;
}

/**
 * Direct Verified Wire Fallback Builder (used on Gemini 429 / Quota Exhausted or direct RSS ingestion):
 * Emits ZERO canned "positive/negative consequences" prose — strictly verified facts,
 * source URL, active market direction metrics, matched basket tags, and mandatory boundary notice.
 */
export function buildDirectVerifiedWireFallback(params: {
  headline: string;
  summary?: string;
  sourceName: string;
  sourceUrl?: string | null;
  authorityTier: SourceAuthorityTier;
  publishedAt: string;
  domain: IntelligenceDomain;
  region: string;
  matchedBasketTags: string[];
  marketRegime?: MarketRegimeSnapshot;
  globalSignificance?: number;
}): ReportSections {
  const regime = params.marketRegime ?? deriveMarketRegimeSnapshot(null);
  const cleanHeadline = scrubText(params.headline);
  const cleanSummary = scrubText(params.summary ?? '');
  const verifiedFacts = Array.from(
    new Set([cleanHeadline, cleanSummary].filter((line) => line.length > 0))
  );
  const matchedTags = Array.from(
    new Set(params.matchedBasketTags.map((t) => t.trim()).filter(Boolean))
  ).slice(0, 10);

  const marketLine = formatMarketDirectionLine(regime);
  const publishedUtc = params.publishedAt.slice(0, 16).replace('T', ' ');

  const fallback: DirectVerifiedWireFallback = {
    mode: 'direct_verified_wire',
    verified_facts: verifiedFacts,
    source_url: params.sourceUrl ?? null,
    source_name: params.sourceName,
    authority_tier: params.authorityTier,
    published_at: params.publishedAt,
    active_market_direction: regime,
    matched_basket_tags: matchedTags,
    boundary_notice: MANDATORY_BOUNDARY_NOTICE,
  };

  return sanitizeAdvisoryLanguage({
    event: verifiedFacts.join(' '),
    verification: `Direct Verified Wire · ${params.sourceName} (${params.authorityTier}${
      params.authorityTier !== 'Primary Official' ? ' — single-feed ingestion' : ''
    }) · ${publishedUtc} UTC${params.sourceUrl ? ` · ${params.sourceUrl}` : ''}`,
    context: `Active market direction (${marketLine}).`,
    relevance: `Matched basket tags: ${
      matchedTags.length > 0 ? matchedTags.join(', ') : params.domain
    }${typeof params.globalSignificance === 'number' ? ` · Systemic severity ${params.globalSignificance}/100.` : '.'}`,
    implications: {
      neutralSummary: '',
      positive: [],
      negative: [],
    },
    historicalContext: '',
    uncertainty: `Direct Verified Wire record — factual release only without AI-generated consequence commentary. ${MANDATORY_BOUNDARY_NOTICE}`,
    directWireFallback: fallback,
  });
}

/**
 * Post-synthesis compliance sanitizer:
 * Neutralizes any prohibited buy/sell/short/trim/accumulate/hedge/political phrasing
 * across legacy 7-section fields, MultiLensDossier, and DirectVerifiedWireFallback,
 * and guarantees Section 07 includes the mandatory Boundary Notice.
 */
export function sanitizeAdvisoryLanguage(sections: ReportSections): ReportSections {
  const cleanUncertainty = scrubText(sections.uncertainty);
  const hasBoundary = /boundary notice:/i.test(cleanUncertainty);
  const uncertaintyWithBoundary = hasBoundary
    ? cleanUncertainty
    : `${cleanUncertainty}${cleanUncertainty && !cleanUncertainty.endsWith('.') ? '.' : ''} ${MANDATORY_BOUNDARY_NOTICE}`.trim();

  const sanitizedMultiLens = sections.multiLensDossier
    ? sanitizeMultiLensDossier(sections.multiLensDossier)
    : undefined;

  const sanitizedFallback: DirectVerifiedWireFallback | undefined = sections.directWireFallback
    ? {
        ...sections.directWireFallback,
        verified_facts: scrubStringList(sections.directWireFallback.verified_facts),
        matched_basket_tags: scrubStringList(sections.directWireFallback.matched_basket_tags),
        boundary_notice: MANDATORY_BOUNDARY_NOTICE,
      }
    : undefined;

  return {
    event: scrubText(sections.event),
    verification: scrubText(sections.verification),
    context: scrubText(sections.context),
    relevance: scrubText(sections.relevance),
    implications: {
      neutralSummary: scrubText(sections.implications?.neutralSummary ?? ''),
      positive: scrubStringList(sections.implications?.positive),
      negative: scrubStringList(sections.implications?.negative),
    },
    historicalContext: scrubText(sections.historicalContext),
    uncertainty: uncertaintyWithBoundary,
    ...(sanitizedMultiLens ? { multiLensDossier: sanitizedMultiLens } : {}),
    ...(sanitizedFallback ? { directWireFallback: sanitizedFallback } : {}),
  };
}

const SYNDICATION_MARKER_REGEX =
  /\b(syndicated|republished|wire\s+repeat|via\s+reuters|via\s+ap|via\s+bloomberg|reprint|echo|digest\s+of)\b/i;

function computeHeadlineOverlap(titleA: string, titleB: string): number {
  const tokensA = new Set(
    titleA
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
  );
  const tokensB = new Set(
    titleB
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  return shared / Math.max(tokensA.size, tokensB.size);
}

/**
 * Classifies each cited source by provenance discipline so syndication or multiple
 * publishers repeating one filing are NEVER double-counted as independent confirmations.
 */
export function classifySourceProvenance(
  sources: SourceEvidence[]
): ClassifiedSourceProvenance[] {
  const results: ClassifiedSourceProvenance[] = [];
  const seenPrimaryPublishers = new Set<string>();
  const seenDisclosureIds = new Set<string>();
  const seenWireTitles: string[] = [];
  let hasAnyPrimaryDisclosure = false;

  for (const source of sources) {
    const pubKey = source.publisher.trim().toLowerCase();
    const disclosureId = source.referencedDisclosureId?.trim().toLowerCase();
    const titleLower = `${source.title} ${source.publisher}`.toLowerCase();

    if (source.provenanceRole) {
      if (source.provenanceRole === 'original_primary_disclosure') {
        hasAnyPrimaryDisclosure = true;
        seenPrimaryPublishers.add(pubKey);
        if (disclosureId) seenDisclosureIds.add(disclosureId);
      }
      const rationaleMap: Record<SourceProvenanceRole, string> = {
        original_primary_disclosure: 'Primary official disclosure from issuing authority.',
        independent_institutional_confirmation:
          'Independent institutional verification or separate market/policy data confirmation.',
        independent_reporting_same_disclosure:
          'Independent institutional reporting covering an underlying official disclosure (not a separate primary confirmation).',
        syndication_or_repetition:
          'Syndicated wire echo or repetition of an already-counted disclosure (0 corroboration points).',
      };
      results.push({
        source,
        role: source.provenanceRole,
        rationale: rationaleMap[source.provenanceRole],
      });
      continue;
    }

    // Explicit syndication or wire-repeat marker
    if (SYNDICATION_MARKER_REGEX.test(titleLower)) {
      results.push({
        source,
        role: 'syndication_or_repetition',
        rationale:
          'Detected syndicated or republished wire echo; contributes zero independent corroboration credit.',
      });
      continue;
    }

    if (source.tier === 'Primary Official') {
      const duplicatePrimary =
        seenPrimaryPublishers.has(pubKey) ||
        (disclosureId !== undefined && seenDisclosureIds.has(disclosureId));
      if (duplicatePrimary) {
        results.push({
          source,
          role: 'syndication_or_repetition',
          rationale:
            'Repeated citation of an already-counted primary official filing; not counted as independent confirmation.',
        });
      } else {
        hasAnyPrimaryDisclosure = true;
        seenPrimaryPublishers.add(pubKey);
        if (disclosureId) seenDisclosureIds.add(disclosureId);
        results.push({
          source,
          role: 'original_primary_disclosure',
          rationale: 'Original primary official disclosure from issuing institution.',
        });
      }
      continue;
    }

    if (source.tier === 'Policy Research' || source.tier === 'Market Data') {
      const duplicateSameDisclosure =
        disclosureId !== undefined && seenDisclosureIds.has(disclosureId);
      if (duplicateSameDisclosure) {
        results.push({
          source,
          role: 'independent_reporting_same_disclosure',
          rationale: 'Secondary analysis referencing the same underlying disclosure ID.',
        });
      } else {
        results.push({
          source,
          role: 'independent_institutional_confirmation',
          rationale: `Independent ${source.tier.toLowerCase()} confirmation distinct from the original official filing.`,
        });
      }
      continue;
    }

    // Institutional Wire: check whether it repeats an earlier wire or simply reports the same disclosure
    const highOverlapWithPriorWire = seenWireTitles.some(
      (prev) => computeHeadlineOverlap(prev, source.title) >= 0.45
    );
    const sameWirePublisherRepeat = results.some(
      (r) =>
        r.role === 'independent_reporting_same_disclosure' &&
        r.source.publisher.trim().toLowerCase() === pubKey
    );
    const repeatedDisclosureId =
      disclosureId !== undefined && seenDisclosureIds.has(disclosureId);

    if (
      highOverlapWithPriorWire ||
      sameWirePublisherRepeat ||
      (repeatedDisclosureId && seenWireTitles.length >= 1)
    ) {
      results.push({
        source,
        role: 'syndication_or_repetition',
        rationale:
          'Wire headline/disclosure repeats previously cited coverage; zero additional corroboration awarded.',
      });
    } else {
      seenWireTitles.push(source.title);
      if (disclosureId) seenDisclosureIds.add(disclosureId);
      results.push({
        source,
        role: 'independent_reporting_same_disclosure',
        rationale: hasAnyPrimaryDisclosure
          ? 'Independent wire reporting of the primary disclosure (distinct from independent institutional confirmation).'
          : 'Single-publisher institutional wire report pending primary disclosure or independent confirmation.',
      });
    }
  }

  return results;
}

/**
 * Computes a provenance-disciplined corroboration score (0–100):
 * - Distinguishes original primary disclosures, independent institutional confirmations,
 *   independent reporting of the same disclosure, and syndication/repetition.
 * - Syndicated/repeated sources contribute 0 points and cannot inflate corroboration to 100.
 * - A 100/100 score requires multiple independent institutional confirmations (never awarded
 *   just because multiple publishers repeat one official filing).
 */
export function calculateCorroborationScore(
  sources: SourceEvidence[],
  deduplicatedCount: number
): CorroborationBreakdown {
  if (!sources || sources.length === 0) {
    return {
      score: 0,
      distinctPublishers: 0,
      distinctTiers: [],
      hasPrimaryOfficial: false,
      originalDisclosures: 0,
      independentConfirmations: 0,
      sameDisclosureReporting: 0,
      syndicatedOrRepeated: 0,
      classifiedSources: [],
      summary: 'No verified sources recorded.',
    };
  }

  const classifiedSources = classifySourceProvenance(sources);
  const distinctPublishers = new Set(
    sources.map((s) => s.publisher.trim().toLowerCase()).filter(Boolean)
  ).size;
  const distinctTiers = Array.from(new Set(sources.map((s) => s.tier)));
  const hasPrimaryOfficial = classifiedSources.some(
    (c) => c.role === 'original_primary_disclosure' || c.source.tier === 'Primary Official'
  );

  const originalDisclosures = classifiedSources.filter(
    (c) => c.role === 'original_primary_disclosure'
  ).length;
  const independentConfirmations = classifiedSources.filter(
    (c) => c.role === 'independent_institutional_confirmation'
  ).length;
  const sameDisclosureReporting = classifiedSources.filter(
    (c) => c.role === 'independent_reporting_same_disclosure'
  ).length;
  const syndicatedOrRepeated = classifiedSources.filter(
    (c) => c.role === 'syndication_or_repetition'
  ).length;

  let score = 0;
  if (originalDisclosures >= 1) {
    score += 42 + Math.min(10, (originalDisclosures - 1) * 10);
  }
  if (independentConfirmations >= 1) {
    score +=
      28 +
      (independentConfirmations >= 2 ? 14 : 0) +
      Math.min(6, Math.max(0, independentConfirmations - 2) * 6);
  }
  if (sameDisclosureReporting >= 1) {
    // Multiple outlets reporting the same disclosure yield diminishing, capped credit
    score += 8 + (sameDisclosureReporting >= 2 ? 4 : 0);
  }
  // Syndication / repetition contributes strictly 0 points.
  // Deduplicated wire volume adds at most +4 ONLY when independent institutional confirmation exists.
  if (independentConfirmations >= 1) {
    score += Math.min(4, Math.max(0, deduplicatedCount - 1));
  }

  // Provenance caps prevent inflated 100/100 scores without independent institutional confirmation
  let cap = 100;
  if (independentConfirmations === 0 && originalDisclosures <= 1) {
    cap = 62;
  } else if (independentConfirmations === 0 && originalDisclosures >= 2) {
    cap = 72;
  } else if (independentConfirmations < 2) {
    cap = 92;
  }

  const bounded = Math.min(cap, Math.max(0, score));

  const wireReportingPhrase =
    originalDisclosures === 0 && sameDisclosureReporting === 1
      ? '1 single-publisher wire report (no primary disclosure)'
      : `${sameDisclosureReporting} same-disclosure wire report${sameDisclosureReporting === 1 ? '' : 's'}`;

  const summary =
    `${originalDisclosures} original disclosure${originalDisclosures === 1 ? '' : 's'}, ` +
    `${independentConfirmations} independent institutional confirmation${independentConfirmations === 1 ? '' : 's'}, ` +
    `${wireReportingPhrase}, ` +
    `${syndicatedOrRepeated} syndicated/repeated echo${syndicatedOrRepeated === 1 ? '' : 'es'} ` +
    `(provenance-adjusted score ${bounded}/100 across ${distinctPublishers} publisher${distinctPublishers === 1 ? '' : 's'}).`;

  return {
    score: bounded,
    distinctPublishers,
    distinctTiers,
    hasPrimaryOfficial,
    originalDisclosures,
    independentConfirmations,
    sameDisclosureReporting,
    syndicatedOrRepeated,
    classifiedSources,
    summary,
  };
}

/**
 * Single authoritative derivation of VerificationLevel from provenance-adjusted corroboration.
 * Prevents contradictory states like `Multi-Source Corroborated` at `corroborationScore = 8`.
 */
export function deriveVerificationLevel(corrob: CorroborationBreakdown): VerificationLevel {
  if (corrob.hasPrimaryOfficial || corrob.originalDisclosures >= 1) {
    return VerificationLevel.PRIMARY_OFFICIAL;
  }
  if (
    corrob.independentConfirmations >= 1 ||
    (corrob.distinctPublishers >= 2 && corrob.score >= 12)
  ) {
    return VerificationLevel.CORROBORATED;
  }
  return VerificationLevel.DEVELOPING;
}

function inferEntityLabel(clause: string): string {
  const lower = clause.toLowerCase();
  if (/\b(boj|bank of japan|jgb|tokyo|japan)\b/.test(lower)) return 'Bank of Japan / Japan';
  if (/\b(ecb|eurozone|euro area|eurostat|frankfurt|europe)\b/.test(lower)) return 'Eurozone / ECB';
  if (/\b(fed|federal reserve|fomc|u\.s\.|us treasury|washington)\b/.test(lower)) return 'Federal Reserve / US';
  if (/\b(boe|bank of england|uk|britain|gilt|westminster)\b/.test(lower)) return 'UK / Bank of England';
  if (/\b(sbp|pakistan|islamabad|karachi|pkr|fbr)\b/.test(lower)) return 'Pakistan / SBP';
  if (/\b(china|pboc|beijing|alibaba|deepseek|qwen|huawei)\b/.test(lower)) return 'China';
  if (/\b(iran|hormuz|opec|saudi|uae|gulf|brent|wti)\b/.test(lower)) return 'Middle East / Energy';
  return 'Global Macro';
}

/**
 * Audits whether an event headline combines multiple distinct catalysts (e.g., Bank of Japan
 * balance-sheet normalization + Eurozone core services inflation stalling), verifies each
 * independently against cited sources, and refuses to infer causation from co-occurrence.
 */
export function analyzeEventCatalysts(
  event: Pick<CentralPoolEvent, 'headline' | 'region' | 'sources'> & {
    catalysts?: CatalystAtom[];
    sections?: Partial<ReportSections>;
  }
): CatalystCoherenceAudit {
  if (event.catalysts && event.catalysts.length > 0) {
    const isMulti = event.catalysts.length > 1;
    const allVerified = event.catalysts.every((c) => c.independentlyVerified);
    return {
      catalysts: event.catalysts,
      isMultiCatalyst: isMulti,
      coherenceRelation: isMulti ? 'co_occurring_macro_cluster' : 'single_catalyst',
      causalLinkEstablished: !isMulti,
      auditNote: isMulti
        ? `Compound headline combines ${event.catalysts.length} distinct catalysts (${event.catalysts
            .map((c) => c.label)
            .join('; ')}). ${
            allVerified
              ? 'Each catalyst is independently verified via separate disclosures'
              : 'Not all constituent catalysts carry independent primary verification'
          }; co-occurrence within a single macro cluster does NOT establish that one catalyst caused the other.`
        : `Single verified catalyst identified (${event.catalysts[0].label}).`,
    };
  }

  const compoundSplit = event.headline.split(/\s+(?:as|while|alongside)\s+/i);
  if (
    compoundSplit.length === 2 &&
    compoundSplit[0].trim().length >= 18 &&
    compoundSplit[1].trim().length >= 18
  ) {
    const entityA = inferEntityLabel(compoundSplit[0]);
    const entityB = inferEntityLabel(compoundSplit[1]);
    if (entityA !== entityB) {
      const catalysts: CatalystAtom[] = compoundSplit.map((part, idx) => {
        const cleanLabel = part.trim();
        const entity = idx === 0 ? entityA : entityB;
        const clauseTokens = extractTokens(cleanLabel);
        const matchingSources = (event.sources ?? []).filter((src) => {
          const hay = `${src.publisher} ${src.title}`.toLowerCase();
          return (
            clauseTokens.some((tok) => hay.includes(tok)) ||
            entity
              .toLowerCase()
              .split('/')
              .some((e) => e.trim().length >= 3 && hay.includes(e.trim()))
          );
        });
        const independentlyVerified = matchingSources.some(
          (src) => src.tier === 'Primary Official' || src.tier === 'Policy Research'
        );
        return {
          id: `cat-${idx + 1}`,
          label: cleanLabel,
          jurisdictionOrEntity: entity,
          independentlyVerified,
          supportingSources: matchingSources.map((s) => s.publisher),
        };
      });

      const verifiedCount = catalysts.filter((c) => c.independentlyVerified).length;
      return {
        catalysts,
        isMultiCatalyst: true,
        coherenceRelation: 'co_occurring_macro_cluster',
        causalLinkEstablished: false,
        auditNote: `Compound event decomposes into ${catalysts.length} separate catalysts: (1) ${catalysts[0].label} [${catalysts[0].jurisdictionOrEntity}] and (2) ${catalysts[1].label} [${catalysts[1].jurisdictionOrEntity}]. ${verifiedCount}/${catalysts.length} independently verified via primary/institutional records; co-occurrence in global monetary conditions does NOT prove one caused the other.`,
      };
    }
  }

  const primaryVerified = (event.sources ?? []).some(
    (s) => s.tier === 'Primary Official' || s.tier === 'Policy Research'
  );
  return {
    catalysts: [
      {
        id: 'cat-1',
        label: event.headline,
        jurisdictionOrEntity: inferEntityLabel(`${event.headline} ${event.region}`),
        independentlyVerified: primaryVerified,
        supportingSources: (event.sources ?? []).map((s) => s.publisher),
      },
    ],
    isMultiCatalyst: false,
    coherenceRelation: 'single_catalyst',
    causalLinkEstablished: true,
    auditNote: 'Single distinct catalyst evaluated without compound headline conflation.',
  };
}

/**
 * Identifies a concrete, verifiable systemic cross-market transmission mechanism for
 * Global Blind Spot escalations. Returns `null` if no verifiable systemic mechanism exists,
 * preventing blind spots justified by a raw numeric severity score alone.
 */
export function inferSystemicBlindSpotMechanism(
  event: Pick<
    CentralPoolEvent,
    'headline' | 'region' | 'keywords' | 'sections' | 'globalSignificance' | 'crossDomainContagion'
  >
): string | null {
  const corpus = [
    event.headline,
    event.region,
    ...(event.keywords ?? []),
    event.sections?.event ?? '',
    getNonMetricEventContext(event),
  ]
    .join(' ')
    .toLowerCase();

  if (
    /\b(boj|bank of japan|jgb|ecb|eurozone|euro area|yen|carry|balance sheet|federal reserve|fomc|treasury|g7)\b/.test(
      corpus
    ) &&
    /\b(yield|inflation|rate|liquidity|funding|repatriation|spread|normalization|tightening|repo|sovereign)\b/.test(
      corpus
    )
  ) {
    return 'G7 sovereign term-premium and yen-funded cross-currency liquidity channel (plausible transmission mechanism — actual repatriation and downstream asset impact unconfirmed without FX-hedged spread and institutional flow data): simultaneous Japanese balance-sheet tightening and sticky Eurozone services inflation can lift global sovereign yields, narrow carry spreads, and pressure USD/cross-currency funding elasticity.';
  }

  if (
    /\b(strait of hormuz|hormuz|bab el-mandeb|red sea|persian gulf|suez|maritime|tanker|shipping)\b/.test(
      corpus
    ) &&
    /\b(crude|brent|wti|oil|lng|insurance|war-risk|blockade|disrupt|freight|chokepoint|rerout)\b/.test(
      corpus
    )
  ) {
    return 'Physical energy & maritime chokepoint channel: vessel disruption and war-risk underwriting repricing directly widen Brent/WTI risk premiums, freight costs, and headline global inflation expectations.';
  }

  if (
    /\b(semiconductor|lithography|export control|foundry|subsea cable|power grid|gpu|data centre|data center)\b/.test(
      corpus
    ) &&
    /\b(restrict|ban|tariff|outage|disrupt|bottleneck|capex|supply chain|sanction)\b/.test(corpus)
  ) {
    return 'Critical compute & infrastructure bottleneck channel: export controls or physical infrastructure outages constrain hardware supply, extend enterprise capex lead times, and reprice cross-border tech revenue concentration.';
  }

  if (
    (/\b(clearing|clearinghouse|central counterpart(?:y|ies)|interbank|bank run|insolvency|sovereign (?:default|debt|bond|auction|spread)|treasury auction|imf|reserve|repo)\b/.test(
      corpus
    ) ||
      hasFinancialSettlementSignal(corpus)) &&
    /\b(liquidity|stress|strain|squeeze|default|crisis|freeze|contagion|margin|collateral|haircut|systemic|tail)\b/.test(
      corpus
    )
  ) {
    return 'Systemic clearing & counterparty liquidity channel: interbank, clearinghouse, or sovereign debt settlement stress transmits through collateral haircuts, dollar funding spreads, and cross-asset deleveraging.';
  }

  if (
    /\b(pboc|people's bank of china|yuan|cny|cnh)\b/.test(corpus) &&
    /\b(rrr|stimulus|devaluation|fixing|easing|liquidity|rate cut|property support|deflation)\b/.test(corpus)
  ) {
    return 'China monetary & FX transmission channel: PBoC liquidity easing or yuan fixing shifts transmit directly through industrial metals (Copper), global crude demand, and USD/DXY cross-currency pricing.';
  }

  if (
    /\b(bank failure|deposit run|regional bank|high yield|junk bond|private credit|cre|commercial real estate)\b/.test(
      corpus
    ) &&
    /\b(contagion|default|spread|stress|write-down|insolvency|outflow|liquidity|downgrade)\b/.test(corpus)
  ) {
    return 'Corporate & bank credit-spread channel: private credit, CRE, or deposit stress widens IG/HY OAS spreads, tightens bank lending standards, and lifts demand for sovereign duration and USD funding.';
  }

  return null;
}

/**
 * Audit Target 3: Verifies whether a global systemic shock genuinely bridges to at least one
 * of a user profile's three monitored stakes before permitting a cap-bypassing Prompt Interrupt.
 * Prevents excessive cross-profile interrupt blasts on high-severity events unrelated to a persona.
 */
export function hasProfileSystemicBridge(
  event: Pick<CentralPoolEvent, 'headline' | 'region' | 'keywords' | 'sections' | 'domain'>,
  profile: Pick<UserProfile, 'priorities'>,
  blindSpotMechanism: string | null
): boolean {
  if (!blindSpotMechanism) return false;
  const eventCorpus = [
    event.headline,
    event.region,
    ...(event.keywords ?? []),
    event.sections?.event ?? '',
  ]
    .join(' ')
    .toLowerCase();

  const profileCorpus = profile.priorities
    .map((p) => `${p.focusTitle} ${p.exposureContext} ${p.keywords.join(' ')}`)
    .join(' ')
    .toLowerCase();

  const isRatesLiquidityMech =
    /\b(boj|ecb|fed|fomc|pboc|clearing|clearinghouse|sovereign|repo|collateral|yen|yuan|carry|term-premium|cross-currency|bank failure|deposit run|high yield|credit spread|private credit|cre)\b/.test(
      eventCorpus
    );
  const isEnergyMaritimeMech =
    /\b(hormuz|bab el-mandeb|red sea|tanker|maritime|shipping|crude|brent|wti|oil|lng|chokepoint)\b/.test(
      eventCorpus
    );
  const isComputeInfraMech =
    /\b(semiconductor|lithography|export control|foundry|subsea cable|power grid|gpu|data cent(?:er|re))\b/.test(
      eventCorpus
    );

  if (
    isRatesLiquidityMech &&
    /\b(rates|yield|yields|sovereign|treasury|gilt|gilts|fx|dollar|dxy|pkr|imf|equities|nasdaq|crypto|bitcoin|liquidity|banking|bank|banks|credit|bond|copper|metals|commodities)\b/.test(
      profileCorpus
    )
  ) {
    return true;
  }

  if (
    isEnergyMaritimeMech &&
    /\b(crude|brent|wti|oil|energy|shipping|maritime|freight|chokepoint|inflation|cpi|pakistan|diesel|ogra|equities|nasdaq)\b/.test(
      profileCorpus
    )
  ) {
    return true;
  }

  if (
    isComputeInfraMech &&
    /\b(semiconductor|semiconductors|nasdaq|ai|tech|equities|chips|supply chain|capex|manufacturing|cloud|datacenter)\b/.test(
      profileCorpus
    )
  ) {
    return true;
  }

  return false;
}

export function clampDailyCap(cap: number): 2 | 3 | 4 | 5 {
  if (!Number.isFinite(cap)) return 4;
  const rounded = Math.round(cap);
  if (rounded <= 2) return 2;
  if (rounded === 3) return 3;
  if (rounded === 4) return 4;
  return 5;
}

/**
 * Computes YYYY-MM-DD calendar date in the user's configured IANA timezone
 * (falling back safely to UTC if unset or invalid).
 */
export function getLocalDateKey(isoTimestamp: string, timezone?: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return (isoTimestamp || new Date().toISOString()).slice(0, 10);
  }
  if (timezone && timezone.trim() && timezone.trim().toUpperCase() !== 'UTC') {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone.trim(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(parsed);
    } catch {
      // Invalid IANA timezone string: fall back cleanly to UTC
    }
  }
  return parsed.toISOString().slice(0, 10);
}

const STOPWORDS = new Set([
  'and', 'the', 'for', 'with', 'from', 'that', 'this', 'into', 'over',
  'across', 'under', 'not', 'are', 'its', 'per', 'has', 'may', 'can',
  'will', 'more', 'than', 'only', 'also', 'between', 'through', 'about',
  'what', 'when', 'where', 'which', 'while', 'such', 'other', 'their',
  'global', 'international', 'world', 'market', 'markets', 'policy',
]);

function normalizeToken(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim();
}

function normalizeForSleeveMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTokens(input: string): string[] {
  return normalizeToken(input)
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function corpusMatchesKeyword(corpus: string, keyword: string): boolean {
  if (!keyword) return false;
  return matchesWholeKeyword(corpus, keyword, { allowSimplePlural: true });
}

function corpusMatchesBroadKeyword(corpus: string, keyword: string): boolean {
  if (!keyword) return false;
  if (keyword === 'crypto') {
    return /\bcrypto(?:asset|assets|currency|currencies)?\b/i.test(corpus);
  }
  if (keyword === 'export controls' || keyword === 'export control') {
    return /\bexport\s+(?:controls?|restrictions?)\b|\b(?:semiconductor|chip)\s+exports?\b/i.test(corpus);
  }
  if (keyword === 'rupee' || keyword === 'rupees') {
    const cleaned = corpus.replace(
      /\b(?:indian|sri\s+lankan|nepalese|mauritian|indonesian)\s+rupees?\b/gi,
      ' '
    );
    if (
      /\b(india|indian|rbi|reserve bank of india|new delhi|mumbai|inr|sensex|nifty)\b/i.test(corpus) &&
      !/\b(pakistan|pakistani|pkr|sbp|islamabad|karachi|lahore|psx|kse)\b/i.test(corpus)
    ) {
      return false;
    }
    return /\brupees?\b/i.test(cleaned);
  }
  if (keyword === 'chancellor') {
    return /\b(?:uk\s+|british\s+)?chancellor\s+of\s+the\s+exchequer\b/i.test(corpus);
  }
  if (keyword.includes(' ')) {
    return new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i').test(corpus);
  }
  if (keyword.length <= 4) {
    return new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i').test(corpus);
  }
  // Allow simple plural suffix while enforcing leading/trailing word boundaries
  const stem = keyword.endsWith('s') ? keyword.slice(0, -1) : keyword;
  if (stem.length >= 4 && keyword.endsWith('s') && !keyword.endsWith('ss')) {
    return new RegExp(`\\b${escapeRegex(stem)}s?\\b`, 'i').test(corpus);
  }
  return new RegExp(`\\b${escapeRegex(keyword)}s?\\b`, 'i').test(corpus);
}

function passesPriorityJurisdictionAnchor(
  priority: UserPriority,
  rawSegmentText: string,
  globalSignificance = 50
): boolean {
  const title = priority.focusTitle.toLowerCase();
  if (title.includes('pakistan')) {
    if (
      /\b(pakistan|pakistani|islamabad|karachi|lahore|sbp|state bank of pakistan|fbr|ogra|pkr|cpec|psx|kse-?100|kibor)\b/i.test(
        rawSegmentText
      )
    ) {
      return true;
    }
    // Only accept bare "rupee" when it is NOT an Indian/Sri Lankan/Nepalese/Mauritian rupee story
    const withoutForeignRupee = rawSegmentText.replace(
      /\b(?:indian|sri\s+lankan|nepalese|mauritian|indonesian)\s+rupees?\b/gi,
      ' '
    );
    const hasForeignIndiaContext = /\b(india|indian|rbi|reserve bank of india|new delhi|mumbai|inr|sensex|nifty)\b/i.test(
      rawSegmentText
    );
    if (!hasForeignIndiaContext && /\brupees?\b/i.test(withoutForeignRupee)) {
      return true;
    }
    // Extreme (>=90) G7 BoJ/ECB sovereign-FX funding shocks transmit directly into EM sovereign debt service
    return (
      globalSignificance >= 90 &&
      /\bsovereign\b/i.test(rawSegmentText) &&
      /\b(boj|bank of japan|ecb|global fx)\b/i.test(rawSegmentText)
    );
  }
  if (title.includes('united states')) {
    // Match uppercase "US" / "U.S." case-sensitively so the English pronoun "us" NEVER qualifies
    if (/\bU\.S\.A?\.?\b|\bUS\b/.test(rawSegmentText)) {
      return true;
    }
    return /\b(united states|usa|washington|congress|senate|house of representatives|ustr|ofac|federal reserve|fomc|us treasury|u\.s\. treasury|department of commerce|white house|state department)\b/i.test(
      rawSegmentText
    );
  }
  if (title.includes('united kingdom')) {
    // Require UK-specific anchors; never accept bare "chancellor" (which matches German/Austrian chancellors)
    return /\b(uk|u\.k\.|united kingdom|britain|british|london|westminster|hm treasury|uk treasury|(?:uk\s+|british\s+)?chancellor\s+of\s+the\s+exchequer|bank of england|boe|gilt|gilts|sterling|gbp|fca)\b/i.test(
      rawSegmentText
    );
  }
  return true;
}

// Geographic-only labels that cannot qualify a Broad profile match without a substantive finance/macro/trade term
const GEO_ONLY_TERMS = new Set([
  'pakistan', 'islamabad', 'karachi', 'lahore',
  'united states', 'us', 'usa', 'washington',
  'uk', 'united kingdom', 'britain', 'british', 'london', 'westminster',
  'china', 'europe', 'eu', 'asia', 'global', 'middle east', 'g20', 'g7',
]);

// Guard against non-energy law-enforcement/counter-narcotics actions or edible/motor oils
const NON_ENERGY_COUNTER_NARCOTICS_PATTERN =
  /\b(drug[- ]trafficking|narcotics|cartel|cocaine|fentanyl|contraband|smuggling boat|migrant boat|boat[- ]strike|caribbean\s+(?:sea\s+)?(?:boat|strike))\b/i;

const EXPLICIT_CRUDE_ENERGY_ANCHOR_PATTERN =
  /\b(brent|wti|crude|crude futures|opec\+?|eia|iea|pdvsa|strait of hormuz|hormuz|persian gulf|gulf of oman|iranian oil|venezuelan oil|venezuelan crude|oil exports?|oil production|oil inventories|oil infrastructure|oil supply|oil sanctions?|oil tanker|oil refiner(?:y|ies)|petroleum|lng)\b/i;

const NON_CRUDE_OIL_EXCLUSION_PATTERN =
  /\b(olive|palm|vegetable|cooking|seed|soybean|canola|coconut|essential|castor|fish|hair|massage|motor)\s+oil\b/i;

function hasCrudeEnergyAnchor(text: string): boolean {
  if (EXPLICIT_CRUDE_ENERGY_ANCHOR_PATTERN.test(text)) return true;
  const cleaned = text.replace(NON_CRUDE_OIL_EXCLUSION_PATTERN, ' ');
  return /\boil\b/i.test(cleaned);
}

function isCounterNarcoticsWithoutEnergyOrMacroLink(text: string): boolean {
  if (!NON_ENERGY_COUNTER_NARCOTICS_PATTERN.test(text)) return false;
  if (hasCrudeEnergyAnchor(text)) return false;
  if (/\b(federal reserve|fomc|ecb|boj|imf|sbp|gdp|tariff|nasdaq|semiconductor|bitcoin|crypto)\b/i.test(text)) {
    return false;
  }
  return true;
}

// Finance, Markets, Fiscal & Macro Relevance Gate for Broad Profiles (Users 01 & 03)
const BARE_DIGITAL_ASSET_PATTERN =
  /\b(bitcoin|btc|ethereum|eth|solana|sol|crypto(?:asset|assets|currency)?)\b/i;

const DIGITAL_ASSET_MARKET_MECHANISM_PATTERN =
  /\b(etf|etps?|creation|redemption|custody|custodian|custodians|stablecoin|usdt|usdc|tether|circle|depeg|de-peg|exchange|exchanges|binance|coinbase|kraken|bybit|okx|settlement|clearing|liquidation|liquidations|inflow|inflows|outflow|outflows|capital\s+flows?|sec|cftc|fca|mica|basel|mas|sfc|regulator|regulatory|licensing|licence|license|charter|crypto\s+bank(?:ing)?|(?:crypto|digital[- ]asset|stablecoin|banking|financial|securities)\s+(?:bank|framework|rules?|law|legislation|bill|statute|regulation)|spot\s+(?:price|market|trading)|futures|options|derivatives|perpetual|funding\s+rate|margin|collateral|tokenized|tokenisation|tokenization|mining|miner|miners|hashrate|halving|staking|restaking|validator|network\s+(?:outage|upgrade|fork|congestion)|hard\s+fork|protocol|smart\s+contract|hack|exploit|insolvency|bankruptcy|reserve|reserves|treasury\s+holdings?|balance\s+sheet|quantum|rally|rallies|surges?|plunges?|drops?|falls?|selloff|sell-off|moves?\s+\$\d|shifts?\s+\$\d|wallet|on-chain|encryption|defi|tvl|institutional\s+(?:adoption|allocation|demand))\b/i;

/**
 * Returns true when digital-asset mentions are tied to an actual market-structure,
 * regulatory, custody, ETF, stablecoin, exchange, protocol, network, flow, or price
 * mechanism — rather than an incidental biographical or non-financial reference.
 */
export function hasDigitalAssetMarketStructureContext(corpus: string): boolean {
  if (!BARE_DIGITAL_ASSET_PATTERN.test(corpus)) return false;
  return DIGITAL_ASSET_MARKET_MECHANISM_PATTERN.test(corpus);
}

const FINANCE_MACRO_SIGNAL_PATTERNS: RegExp[] = [
  /\b(federal reserve|fomc|fed\s+(?:official|governor|chair|vice\s+chair|president|policymaker|staff|minutes|report)|ecb|european central bank|boj|bank of japan|bank of england|boe|pboc|people's bank of china|sbp|state bank|central bank|policy rate|interest rate|rate cut|rate hike|raise rates|rrr cut|inflation|cpi|pce|yields?|treasur(?:y|ies)|gilts?|jgb|repo|liquidity|quantitative tightening|balance sheet|monetary|fednow|bis|fsb)\b/i,
  /\b(imf|tranche|world bank|adb|sovereign|eurobond|fiscal|budget|taxation|fbr|revenue|deficit|debt ceiling|appropriations?|chancellor|privatisation|privatization|remittances?|fx reserves?|foreign reserves?|exchange rate|forex|dollar|rupee|pkr|yen|sterling|gbp|yuan|cny|currency)\b/i,
  /\b(stablecoin|custody|etf|sec|edgar|fca|basel committee|basel iii|equit(?:y|ies)|stock market|nasdaq|s&p|bond market|sovereign bond|credit spreads?|banking|bank|banks|settlement|clearing|tokenized|ipo|share placement|valuation|earnings|capex|hedge fund|derivatives|futures|options|vix|margin|collateral|binance|financial[- ]stability|systemic[- ]risk|nvidia|nvda|tsmc|asml|jpmorgan|jpm|hyperscaler|data[- ]cent(?:er|re)|foundry)\b/i,
  /\b(tariffs?|ofac|ustr|export controls?|export rules?|import dut(?:y|ies)|customs|trade agreement|trade deal|trade pact|trade policy|semiconductors?|lithography|supply chains?|crude|brent|wti|oil exports?|oil production|oil inventories|pdvsa|lng|opec|diesel|gasoil|petroleum|freight|commercial shipping|shipping corridor|shipping lane|shipping insurance|maritime trade|maritime shipping|maritime corridor|maritime security|tanker|war-risk|underwriting|strait of hormuz|bab el-mandeb|port congestion|port closure|cpec|lithium|copper|bullion|xau|royalty|commodit(?:y|ies)|gold reserves?)\b/i,
  /\b(sanctions?)\b(?=.*\b(iran|russia|venezuela|china|oil|crude|energy|bank|treasury|ofac|trade|export|semiconductor|tanker|financial)\b)|\b(iran|russia|venezuela|china|oil|crude|energy|bank|treasury|ofac|trade|export|semiconductor|tanker|financial)\b(?=.*\b(sanctions?)\b)/i,
];

export function hasFinanceMacroRelevance(corpus: string): boolean {
  const sanitized = stripNegatedAbsenceClauses(corpus);
  if (isCounterNarcoticsWithoutEnergyOrMacroLink(sanitized)) {
    return false;
  }
  if (hasDigitalAssetMarketStructureContext(sanitized)) {
    return true;
  }
  return FINANCE_MACRO_SIGNAL_PATTERNS.some((rx) => rx.test(sanitized));
}

const INSTITUTIONAL_STABILITY_ACTOR_RX =
  /\b(fed|federal reserve|fomc|ecb|european central bank|boj|bank of japan|boe|bank of england|bis|fsb|imf|sec|cftc|occ|fdic|treasury)\b/i;

const INSTITUTIONAL_STABILITY_RISK_RX =
  /\b(financial[- ]stability|systemic[- ]risk|leverage[- ]risk|valuation[- ]risk|asset[- ]valuation|bubble|froth|contagion|credit[- ]risk|concentration[- ]risk|stability[- ]warning|risk[- ]warning|risks?)\b/i;

const AI_TECH_SECTOR_BRIDGE_RX =
  /\b(ai|artificial[- ]intelligence|generative[- ]ai|hyperscaler|semiconductors?|tech|technology|data[- ]cent(?:er|re)|compute|equit(?:y|ies)|nasdaq|nvidia)\b/i;

const CRYPTO_SECTOR_BRIDGE_RX =
  /\b(crypto(?:asset|currency)?|bitcoin|btc|ethereum|eth|stablecoin|defi|tokeniz(?:ed|ation)|digital[- ]asset)\b/i;

/**
 * Institutional policy-risk-to-sector bridge (Audit Target 1):
 * Prevents false zero-relevance on official financial-stability warnings touching AI/Tech,
 * digital assets, or systemic leverage even when single equity tickers ("NVDA") are omitted.
 */
export function detectInstitutionalPolicySectorBridge(
  rawText: string,
  priority?: UserPriority
): { matched: boolean; bridgeType: 'ai_tech' | 'digital_assets' | 'macro_stability' | null; matchedTerms: string[] } {
  const sanitized = stripNegatedAbsenceClauses(rawText);
  if (
    !INSTITUTIONAL_STABILITY_ACTOR_RX.test(sanitized) ||
    !INSTITUTIONAL_STABILITY_RISK_RX.test(sanitized)
  ) {
    return { matched: false, bridgeType: null, matchedTerms: [] };
  }

  const hasAiTech = AI_TECH_SECTOR_BRIDGE_RX.test(sanitized);
  const hasCrypto = CRYPTO_SECTOR_BRIDGE_RX.test(sanitized);

  if (!priority) {
    if (hasAiTech) {
      return {
        matched: true,
        bridgeType: 'ai_tech',
        matchedTerms: ['central bank financial-stability warning', 'ai / tech valuation risk'],
      };
    }
    if (hasCrypto) {
      return {
        matched: true,
        bridgeType: 'digital_assets',
        matchedTerms: ['regulator financial-stability warning', 'digital-asset stability risk'],
      };
    }
    return { matched: false, bridgeType: null, matchedTerms: [] };
  }

  const pSig = `${priority.focusTitle} ${priority.exposureContext} ${priority.keywords.join(' ')}`.toLowerCase();

  if (
    hasAiTech &&
    /\b(nasdaq|us tech|tech equities|nvidia|semiconductor|semiconductors|ai infrastructure|equity|equities|us equities)\b/.test(pSig)
  ) {
    return {
      matched: true,
      bridgeType: 'ai_tech',
      matchedTerms: ['official financial-stability warning', 'ai / tech sector risk'],
    };
  }

  if (
    hasCrypto &&
    /\b(bitcoin|crypto|stablecoin|custody|digital asset|digital assets)\b/.test(pSig)
  ) {
    return {
      matched: true,
      bridgeType: 'digital_assets',
      matchedTerms: ['official financial-stability warning', 'digital-asset risk'],
    };
  }

  if (
    (hasAiTech || /\bfinancial[- ]stability\b/i.test(sanitized)) &&
    /\b(federal reserve|fomc|financial|systemic|macro|rates|treasury yields)\b/.test(pSig) &&
    priority.domain !== IntelligenceDomain.GEOPOLITICS
  ) {
    return {
      matched: true,
      bridgeType: 'macro_stability',
      matchedTerms: ['official financial-stability warning', 'macro / equity valuation risk'],
    };
  }

  return { matched: false, bridgeType: null, matchedTerms: [] };
}

export function classifyProfileTier(profile: Pick<UserProfile, 'priorities'>): ProfileTier {
  const usesSpecificSleeves = profile.priorities.some(
    (priority) => getApplicableMacroSleeves(priority).length > 0
  );
  return usesSpecificSleeves ? 'specific' : 'broad';
}

// Connected 4-sleeve analytical matcher for the Global Macro / Nasdaq / China AI / Crude Oil stake
const MULTI_SLEEVE_MACRO_TERMS = {
  nasdaqTech: [
    'nasdaq', 'nasdaq 100', 's p 500', 'us tech', 'us equities', 'tech equities',
    'nvidia', 'amd', 'broadcom', 'microsoft', 'amazon', 'alphabet', 'google', 'oracle',
    'tsmc', 'semiconductor', 'semiconductors', 'ai infra', 'ai infrastructure',
    'data centre', 'data centres', 'data center', 'data centers', 'gpu', 'gpu demand',
    'chips', 'capex', 'valuations', 'hedge fund', 'options', 'futures',
    'institutional positioning', 'leveraged positioning', 'vix',
  ],
  chinaAi: [
    'alibaba', 'qwen', 'deepseek', 'bytedance', 'doubao', 'baidu', 'huawei',
    'zhipu ai', 'moonshot ai', 'kimi', 'china ai', 'chinese chips', 'chinese ai',
    'chinese semiconductor', 'chinese semiconductors', 'semiconductor exports', 'chip exports',
    'chinese manufacturing', 'export control', 'export controls', 'export restriction',
    'export restrictions', 'tech controls', 'cross border capital', 'us china tech',
    'china tech', 'us institutional exposure',
  ],
  crudeIranMe: [
    'brent', 'wti', 'crude', 'crude futures', 'iranian oil', 'venezuelan oil',
    'venezuelan crude', 'pdvsa', 'oil exports', 'oil production', 'oil inventories',
    'oil infrastructure', 'oil supply', 'oil sanctions', 'china iran',
    'strait of hormuz', 'hormuz', 'persian gulf', 'gulf of oman', 'opec', 'eia', 'iea',
    'iran', 'us iran', 'saudi arabia', 'uae', 'middle east', 'tanker',
    'tanker movements', 'maritime security', 'shipping insurance', 'risk premium', 'risk premiums',
  ],
  ratesCore: [
    'fed', 'federal reserve', 'fomc', 'us treasury', 'treasury yield', 'treasury yields',
    'us inflation', 'us cpi', 'us pce', 'fed funds',
  ],
  exogenousShocks: [
    'chokepoint', 'shipping chokepoint', 'shipping chokepoints', 'cable outage',
    'subsea cable', 'subsea telecom', 'grid outage', 'power grid', 'port outage',
    'port closure', 'liquidity stress', 'funding stress', 'bab el mandeb', 'suez',
    'panama canal',
  ],
};

const NASDAQ_CORE_ANCHOR_TERMS = new Set([
  'nasdaq', 'nasdaq 100', 's p 500', 'us tech', 'us equities', 'tech equities',
  'nvidia', 'amd', 'broadcom', 'microsoft', 'amazon', 'alphabet', 'google', 'oracle',
  'tsmc', 'semiconductor', 'semiconductors', 'ai infra', 'ai infrastructure',
  'data centre', 'data centres', 'data center', 'data centers', 'gpu', 'gpu demand',
  'capex', 'vix', 'hedge fund',
]);

const CRUDE_EXPLICIT_ANCHOR_TERMS = new Set([
  'brent', 'wti', 'crude', 'crude futures', 'iranian oil', 'venezuelan oil',
  'venezuelan crude', 'pdvsa', 'oil exports', 'oil production', 'oil inventories',
  'oil infrastructure', 'oil supply', 'oil sanctions', 'china iran',
  'strait of hormuz', 'hormuz', 'persian gulf', 'gulf of oman', 'opec', 'eia', 'iea',
]);

const ROUTINE_COMMENTARY_PATTERN =
  /\b(opinion|editorial|commentary|podcast|weekly roundup|daily preview|market preview|what to watch|morning note|analyst musings|column:|op-ed)\b/i;

const CONCRETE_EVENT_CHANGE_PATTERN =
  /\b(announce|announced|cut|hike|raise|raised|launch|launched|release|released|sanction|sanctioned|strike|struck|outage|disrupt|disrupted|tariff|restrict|restricted|ban|banned|halt|halted|surge|surged|drop|dropped|plunge|plunged|file|filed|approve|approved|capex|deploy|deployed|blockade|revise|revised|update|updated|expand|expanded|escalat|emergency|confirm|confirmed|rule|ruling|decision|report|reported|inventory|inventories|output|production|earnings|guidance|exports|imports|yields|funding|clearing)\b/i;

const CREDIBLE_ATTENTION_SIGNAL_PATTERN =
  /\b(statement|stated|remarks|warned|warning|signaled|signalled|indicated|advisory|notice|directive|draft|proposal|proposed|preliminary|consultation|review|reviewing|probe|investigation|inquiry|guidance|briefing|communique|communiqué|minutes|testimony|speech|diplomatic|envoy|negotiation|talks|summit|treaty|sanction|tariff|export control|maritime|naval|transit|chokepoint|rerout|insurance|underwriting|reserve|liquidity|policy rate|interest rate|fiscal|budget|tranche|filing|disclosure|release|released|unveiled|model|benchmark|weights|open-source|capex|foundry|chip|semiconductor|inventory|inventories|output|quota|ceasefire|escalation|vessel|tanker)\b/i;

const MIN_ATTENTION_MATERIALITY_FLOOR = 35;

type MacroSleeveKey = keyof typeof MULTI_SLEEVE_MACRO_TERMS;

function getApplicableMacroSleeves(priority: UserPriority): MacroSleeveKey[] {
  const signature = `${priority.focusTitle} ${priority.exposureContext} ${priority.keywords.join(' ')}`.toLowerCase();
  const sleeves: MacroSleeveKey[] = [];

  if (
    signature.includes('nasdaq') &&
    (signature.includes('nvidia') || signature.includes('tsmc') || signature.includes('vix'))
  ) {
    sleeves.push('nasdaqTech');
  }
  if (
    (signature.includes('deepseek') || signature.includes('qwen')) &&
    (signature.includes('alibaba') || signature.includes('china ai'))
  ) {
    sleeves.push('chinaAi');
  }
  if (
    (signature.includes('brent') || signature.includes('wti')) &&
    (signature.includes('hormuz') || signature.includes('opec') || signature.includes('iran'))
  ) {
    sleeves.push('crudeIranMe');
    if (signature.includes('fomc') || signature.includes('treasury yields') || signature.includes('fed')) {
      sleeves.push('ratesCore');
    }
    if (
      signature.includes('chokepoint') ||
      signature.includes('cable outage') ||
      signature.includes('grid outage') ||
      signature.includes('port outage')
    ) {
      sleeves.push('exogenousShocks');
    }
  }

  return sleeves;
}

interface FourSleeveMatch {
  matchedSleeves: MacroSleeveKey[];
  matchedTerms: string[];
  hasPrimaryAssetLink: boolean;
  isRoutineCommentary: boolean;
  qualified: boolean;
}

function evaluateMacroSleeveStake(
  event: CentralPoolEvent,
  allowedSleeves: MacroSleeveKey[]
): FourSleeveMatch {
  const rawSegmentText = [
    event.headline,
    getCleanEventRegion(event.region),
    ...event.keywords,
    ...(event.entities ?? []),
    event.sections.event,
    getNonMetricEventContext(event),
  ].join(' ');
  const sleeveCorpus = normalizeForSleeveMatch(rawSegmentText);
  const headlineAndEvent = `${event.headline} ${event.sections.event}`;
  const isRoutineCommentary =
    ROUTINE_COMMENTARY_PATTERN.test(headlineAndEvent) &&
    !CONCRETE_EVENT_CHANGE_PATTERN.test(headlineAndEvent);

  if (isCounterNarcoticsWithoutEnergyOrMacroLink(rawSegmentText)) {
    return {
      matchedSleeves: [],
      matchedTerms: [],
      hasPrimaryAssetLink: false,
      isRoutineCommentary,
      qualified: false,
    };
  }

  const crudeAnchorPresent = hasCrudeEnergyAnchor(rawSegmentText);
  const matchedSleeves: MacroSleeveKey[] = [];
  const matchedTerms: string[] = [];

  for (const sleeve of allowedSleeves) {
    const hits = MULTI_SLEEVE_MACRO_TERMS[sleeve].filter((term) =>
      corpusMatchesKeyword(sleeveCorpus, term)
    );
    if (hits.length === 0) continue;

    if (sleeve === 'nasdaqTech') {
      const hasCoreTechAnchor = hits.some((h) => NASDAQ_CORE_ANCHOR_TERMS.has(h));
      if (!hasCoreTechAnchor) continue;
    }

    if (sleeve === 'crudeIranMe') {
      const hasExplicitCrudeAnchor =
        crudeAnchorPresent && hits.some((h) => CRUDE_EXPLICIT_ANCHOR_TERMS.has(h));
      const hasOilWithRegionalOrTanker =
        crudeAnchorPresent &&
        hits.some((h) =>
          ['iran', 'us iran', 'saudi arabia', 'uae', 'tanker', 'tanker movements', 'shipping insurance', 'maritime security'].includes(h)
        );
      if (!hasExplicitCrudeAnchor && !hasOilWithRegionalOrTanker) {
        continue;
      }
    }

    matchedSleeves.push(sleeve);
    matchedTerms.push(...hits);
  }

  // Audit Target 1: Official Fed/ECB/BIS AI or tech financial-stability warnings qualify Nasdaq/Tech sleeve
  if (!isRoutineCommentary && allowedSleeves.includes('nasdaqTech') && !matchedSleeves.includes('nasdaqTech')) {
    const policyBridge = detectInstitutionalPolicySectorBridge(rawSegmentText);
    if (policyBridge.matched && policyBridge.bridgeType === 'ai_tech') {
      matchedSleeves.push('nasdaqTech');
      matchedTerms.push(...policyBridge.matchedTerms);
    }
  }

  const hasPrimaryAssetLink =
    matchedSleeves.includes('nasdaqTech') ||
    matchedSleeves.includes('chinaAi') ||
    matchedSleeves.includes('crudeIranMe');

  const onlyExogenous =
    matchedSleeves.length === 1 && matchedSleeves[0] === 'exogenousShocks';
  const exogenousQualifies =
    !onlyExogenous || event.globalSignificance >= 85 || hasPrimaryAssetLink;

  const qualified =
    !isRoutineCommentary &&
    matchedSleeves.length > 0 &&
    exogenousQualifies;

  return {
    matchedSleeves,
    matchedTerms: Array.from(new Set(matchedTerms)),
    hasPrimaryAssetLink,
    isRoutineCommentary,
    qualified,
  };
}

const CANONICAL_KEYWORD_GROUP: Record<string, string> = {
  bitcoin: 'asset:btc',
  btc: 'asset:btc',
  ethereum: 'asset:eth',
  eth: 'asset:eth',
  solana: 'asset:sol',
  sol: 'asset:sol',
  crypto: 'asset:crypto',
  cryptoasset: 'asset:crypto',
  'federal reserve': 'cb:fed',
  fomc: 'cb:fed',
  fed: 'cb:fed',
  ecb: 'cb:ecb',
  'european central bank': 'cb:ecb',
  boj: 'cb:boj',
  'bank of japan': 'cb:boj',
  boe: 'cb:boe',
  'bank of england': 'cb:boe',
  sbp: 'cb:sbp',
  'state bank': 'cb:sbp',
  treasury: 'bond:treasury',
  treasuries: 'bond:treasury',
  semiconductor: 'sector:semis',
  semiconductors: 'sector:semis',
  tariff: 'trade:tariff',
  tariffs: 'trade:tariff',
  sanction: 'trade:sanction',
  sanctions: 'trade:sanction',
};

const BARE_CRYPTO_KEYWORDS = new Set([
  'bitcoin',
  'btc',
  'ethereum',
  'eth',
  'solana',
  'sol',
  'crypto',
  'cryptoasset',
]);

function deduplicateCanonicalKeywords(keywords: string[]): string[] {
  const seenGroups = new Set<string>();
  const out: string[] = [];
  for (const kw of keywords) {
    const group = CANONICAL_KEYWORD_GROUP[kw] ?? kw;
    if (!seenGroups.has(group)) {
      seenGroups.add(group);
      out.push(kw);
    }
  }
  return out;
}

/**
 * Phase 06 — Personal Relevance Engine:
 * Evaluates a shared Central Intelligence Pool event against a user's three priorities
 * without mutating or coupling the shared intelligence pool to personal user data.
 */
/**
 * Terms that select events for a stake: its keywords plus any tickers/assets the user listed in exposureSpec.
 * Tickers need 3+ characters so short symbols (e.g. GE, MU) cannot match ordinary words.
 */
export function getStakeMatchTerms(priority: UserPriority): string[] {
  const tickers = (priority.exposureSpec?.tickers ?? []).map((t) => t.trim()).filter((t) => t.length >= 3);
  return [...priority.keywords, ...tickers];
}

export function scorePersonalRelevance(
  event: CentralPoolEvent,
  priorities: UserPriority[]
): RelevanceScoreResult {
  const rawSegments = [
    event.headline,
    getCleanEventRegion(event.region),
    ...event.keywords,
    event.sections.event,
    getNonMetricEventContext(event),
  ].join(' ');
  // Strip negated/bypass clauses (e.g. "bypasses lengthy US SEC registration") before keyword matching
  const sanitizedSegments = stripNegatedAbsenceClauses(rawSegments);
  const eventCorpus = normalizeToken(sanitizedSegments);

  const isSpecificProfile = priorities.some((p) => getApplicableMacroSleeves(p).length > 0);
  const passesFinanceMacroGate = hasFinanceMacroRelevance(rawSegments);
  const hasCryptoMarketMechanism = hasDigitalAssetMarketStructureContext(sanitizedSegments);

  let bestScore = 0;
  let bestPriority: UserPriority | null = null;
  let bestMatchedKeywords: string[] = [];
  let sawGeoOnlyMatch = false;
  let sawBroadKeywordMatchBlockedByGate = false;

  for (const priority of priorities) {
    let score = 0;
    let matchedKeywords: string[] = [];
    const allowedSleeves = getApplicableMacroSleeves(priority);

    if (allowedSleeves.length > 0) {
      const sleeveEval = evaluateMacroSleeveStake(event, allowedSleeves);
      if (!sleeveEval.qualified) {
        continue;
      }
      if (priority.domain === event.domain) {
        score += 34;
      } else if (sleeveEval.matchedSleeves.length >= 1) {
        score += 24;
      }
      matchedKeywords = sleeveEval.matchedTerms;
      score += Math.min(48, matchedKeywords.length * 14);
      if (sleeveEval.matchedSleeves.length >= 2) {
        score += 8;
      }
      score += Math.round(event.globalSignificance * 0.24);
    } else {
      if (!passesPriorityJurisdictionAnchor(priority, sanitizedSegments, event.globalSignificance)) {
        continue;
      }

      const explicitKeywords = Array.from(
        new Set(
          getStakeMatchTerms(priority)
            .map(normalizeToken)
            .filter((k) => k.length >= 2 && !STOPWORDS.has(k))
        )
      );

      for (const kw of explicitKeywords) {
        if (corpusMatchesBroadKeyword(eventCorpus, kw)) {
          matchedKeywords.push(kw);
        }
      }

      // Audit Target 1 fallback: institutional financial-stability warning bridged to matching broad priority
      if (matchedKeywords.length === 0) {
        const policyBridge = detectInstitutionalPolicySectorBridge(sanitizedSegments, priority);
        if (policyBridge.matched && passesFinanceMacroGate) {
          matchedKeywords.push(...policyBridge.matchedTerms);
        }
      }

      // Deduplicate canonical synonym/alias pairs so one word ("Bitcoin") never scores twice ("bitcoin" + "btc")
      matchedKeywords = deduplicateCanonicalKeywords(matchedKeywords);

      if (matchedKeywords.length === 0) {
        continue;
      }

      const substantiveMatches = matchedKeywords.filter((kw) => !GEO_ONLY_TERMS.has(kw));
      if (substantiveMatches.length === 0) {
        sawGeoOnlyMatch = true;
        continue;
      }

      if (!passesFinanceMacroGate) {
        sawBroadKeywordMatchBlockedByGate = true;
        continue;
      }

      // Reject bare crypto biographical/property references ("luxury development by Bitcoin investor")
      // when ONLY bare asset names matched and zero digital-asset market mechanism is present.
      const onlyBareCryptoMatched = substantiveMatches.every((kw) => BARE_CRYPTO_KEYWORDS.has(kw));
      if (onlyBareCryptoMatched && !hasCryptoMarketMechanism) {
        sawBroadKeywordMatchBlockedByGate = true;
        continue;
      }

      if (priority.domain === event.domain) {
        score += 26;
      } else {
        score += 12;
      }

      score += Math.min(48, substantiveMatches.length * 16 + (matchedKeywords.length - substantiveMatches.length) * 8);
      score += Math.round(event.globalSignificance * 0.22);

      // Guard against a single stray generic keyword (e.g. "trade", "fiscal", "rate", "bank")
      // qualifying a high-severity event as a Direct Stake without a second term or specific entity/asset anchor.
      const HIGH_SPECIFICITY_ANCHORS = new Set([
        'federal reserve', 'fomc', 'ecb', 'boj', 'boe', 'pboc', 'sbp', 'state bank', 'imf',
        'ogra', 'fbr', 'pkr', 'kibor', 'cpec', 'psx', 'kse-100', 'kse100',
        'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol', 'crypto', 'stablecoin',
        'nasdaq', 'nvidia', 'nvda', 'tsmc', 'asml', 'amd', 'broadcom', 'avgo',
        'microsoft', 'msft', 'amazon', 'amzn', 'alphabet', 'googl', 'jpmorgan', 'jpm',
        'lockheed', 'rtx', 'semiconductor', 'semiconductors', 'brent', 'wti', 'crude',
        'lng', 'gold', 'xau', 'copper', 'usdjpy', 'usd jpy', 'eurusd', 'eur usd',
        'gbpusd', 'gbp usd', 'dxy', 'vix', 'us10y', 'real10y', 'tips',
        'opec', 'hormuz', 'strait of hormuz', 'ofac', 'ustr', 'gilt', 'gilts',
        'basel', 'sec', 'fca', 'export controls', 'export control', 'tariffs', 'tariff',
        'sanctions', 'sanction', 'sovereign', 'eurobond', 'treasury', 'treasuries',
        'official financial-stability warning',
      ]);
      if (
        matchedKeywords.length === 1 &&
        substantiveMatches.length === 1 &&
        !HIGH_SPECIFICITY_ANCHORS.has(substantiveMatches[0])
      ) {
        score = Math.min(score, PERSONAL_THRESHOLD - 3);
      }
    }

    const materialityMultiplier =
      event.globalSignificance < MIN_MATERIALITY_FLOOR
        ? event.globalSignificance / MIN_MATERIALITY_FLOOR
        : 1;

    const capped = Math.min(100, Math.round(score * materialityMultiplier));
    if (capped > bestScore) {
      bestScore = capped;
      bestPriority = priority;
      bestMatchedKeywords = matchedKeywords.slice(0, 6);
    }
  }

  const meetsPersonal =
    event.globalSignificance >= MIN_MATERIALITY_FLOOR &&
    bestScore >= PERSONAL_THRESHOLD &&
    bestMatchedKeywords.length > 0 &&
    bestPriority !== null;

  let suppressionReasonCode: DecisionAuditReasonCode | undefined;
  let suppressionDetail: string | undefined;

  if (!meetsPersonal && !isSpecificProfile) {
    if (sawBroadKeywordMatchBlockedByGate || (!passesFinanceMacroGate && sawGeoOnlyMatch)) {
      suppressionReasonCode = 'FINANCE_MACRO_GATE_UNMET';
      suppressionDetail =
        'Suppressed by Finance & Macro Gate — event lacks verifiable monetary, fiscal, capital-market, or trade-tariff transmission.';
    } else if (sawGeoOnlyMatch) {
      suppressionReasonCode = 'BROAD_SPECIFICITY_UNMET';
      suppressionDetail =
        'Suppressed by Broad Specificity Guard — matched geographic term(s) only without a substantive financial, fiscal, or trade watch term.';
    }
  }

  return {
    score: bestScore,
    matchedPrioritySlot: meetsPersonal && bestPriority ? bestPriority.slot : null,
    matchedPriorityTitle: meetsPersonal && bestPriority ? bestPriority.focusTitle : null,
    matchedKeywords: bestMatchedKeywords,
    channel: meetsPersonal ? MonitoringChannel.PERSONAL : MonitoringChannel.GLOBAL,
    matchingMode: isSpecificProfile ? 'specific_multi_sleeve' : 'broad_finance_macro',
    suppressionReasonCode,
    suppressionDetail,
  };
}

function detectProfileArchetype(
  profile: UserProfile
): 'specific_nasdaq_china_crude' | 'broad_markets_crypto' | 'broad_pk_us_uk_policy' | 'broad_general' {
  if (classifyProfileTier(profile) === 'specific' || profile.id === 'user_nasdaq_crude') {
    return 'specific_nasdaq_china_crude';
  }
  const sig = `${profile.id} ${profile.displayName ?? ''} ${profile.priorities
    .map((p) => `${p.focusTitle} ${p.keywords.join(' ')}`)
    .join(' ')}`.toLowerCase();

  if (
    profile.id === 'user_pk_politics' ||
    (sig.includes('pakistan') && (sig.includes('sbp') || sig.includes('imf') || sig.includes('uk')))
  ) {
    return 'broad_pk_us_uk_policy';
  }
  if (
    profile.id === 'user_markets' ||
    sig.includes('crypto') ||
    sig.includes('bitcoin') ||
    sig.includes('equities')
  ) {
    return 'broad_markets_crypto';
  }
  return 'broad_general';
}

function buildEventGroundedCrudeMechanism(corpusLower: string): string {
  if (/\b(venezuela|venezuelan|pdvsa)\b/.test(corpusLower)) {
    return 'Physical crude supply transmission operates via Venezuelan crude export volumes and OFAC licensing adjustments affecting global heavy-sour refinery feedstock balances relative to Brent/WTI.';
  }
  if (/\b(strait of hormuz|hormuz|bab el[- ]mandeb|red sea|persian gulf|tanker|war[- ]risk|shipping insurance)\b/.test(corpusLower)) {
    const mentionsInsurance = /\b(insurance|war[- ]risk|underwriting)\b/.test(corpusLower);
    return mentionsInsurance
      ? 'Crude corridor transmission operates via commercial tanker transit security and confirmed marine underwriting revisions along Middle East export chokepoints affecting Brent/WTI supply.'
      : 'Crude corridor transmission operates via physical tanker transit through strategic Middle East maritime chokepoints affecting Brent/WTI export flows.';
  }
  if (/\b(opec|quota|output|production)\b/.test(corpusLower)) {
    return 'Physical crude transmission operates via OPEC+ output quota adherence and global production balances feeding directly into Brent/WTI fundamentals.';
  }
  if (/\b(eia|iea|inventor)\b/.test(corpusLower)) {
    return 'Physical crude transmission operates via reported commercial stock and inventory balance changes for Brent and WTI benchmarks.';
  }
  return 'Crude energy transmission operates via physical crude export, sanctions, or supply-balance developments tied directly to Brent/WTI.';
}

function buildEventGroundedNasdaqMechanism(corpusLower: string): string {
  const channels: string[] = [];
  if (/\b(capex|data centre|data center|gpu|ai infra)\b/.test(corpusLower)) {
    channels.push('hyperscaler AI data-centre capital expenditure and GPU demand');
  }
  if (/\b(semiconductor|foundry|tsmc|export control|lithography|shipment)\b/.test(corpusLower)) {
    channels.push('semiconductor manufacturing capacity and export-licensing constraints');
  }
  if (/\b(options|futures|vix|leveraged|hedge fund)\b/.test(corpusLower)) {
    channels.push('listed index derivatives and implied-volatility pricing');
  }
  if (channels.length === 0) {
    channels.push('US large-cap technology earnings, valuation multiples, and equity discount rates');
  }
  return `Nasdaq/US Tech transmission operates via ${channels.join(' and ')}.`;
}

/**
 * Builds a genuinely differentiated, exposure-specific 4-part analysis (WHAT / WHY / WHERE / UNCONFIRMED)
 * tailored to a single user profile—never reusing generic boilerplate or generating dossiers for suppressed events.
 */
export function buildProfileTailoredAnalysis(params: {
  event: CentralPoolEvent;
  profile: UserProfile;
  relevance: RelevanceScoreResult;
  escalationBasis: EscalationBasis;
  escalationExplanation: string;
  blindSpotMechanism?: string | null;
  marketRegime?: MarketRegimeSnapshot | null;
}): ProfileTailoredAnalysis {
  const {
    event,
    profile,
    relevance,
    escalationBasis,
    escalationExplanation,
    blindSpotMechanism,
    marketRegime,
  } = params;

  const tier = classifyProfileTier(profile);
  const archetype = detectProfileArchetype(profile);
  const catalystAudit = analyzeEventCatalysts(event);
  const marketDirectionCheck = inspectMarketDirectionCoverage(marketRegime);
  const corroboration = calculateCorroborationScore(event.sources, event.deduplicatedCount);
  const matchedPriority =
    relevance.matchedPrioritySlot !== null
      ? profile.priorities.find((p) => p.slot === relevance.matchedPrioritySlot) ?? null
      : null;

  const rawTextLower = [
    event.headline,
    event.region,
    ...event.keywords,
    event.sections.event,
    getNonMetricEventContext(event),
  ]
    .join(' ')
    .toLowerCase();

  const catalystDescriptor = catalystAudit.isMultiCatalyst
    ? `${catalystAudit.catalysts.length} distinct catalysts (${catalystAudit.catalysts
        .map(
          (c, i) =>
            `${i + 1}) ${c.label} [${c.independentlyVerified ? 'independently verified' : 'verification pending'}]`
        )
        .join('; ')}) co-occurring without an established causal link between them.`
    : `Verified catalyst: ${catalystAudit.catalysts[0]?.label ?? event.headline}.`;

  const tapeNote = marketDirectionCheck.hasLiveReadings
    ? `Live benchmark readings: ${marketDirectionCheck.availableMetrics.join(', ')}.`
    : marketDirectionCheck.disclaimer;

  let analyticalQuestion = '';
  let what = '';
  let why = '';
  let where = '';
  let unconfirmed = '';
  let directConnectionEstablished = relevance.matchedPrioritySlot !== null;

  if (escalationBasis === 'suppressed') {
    directConnectionEstablished = false;
    analyticalQuestion =
      'Does this event establish a material connection to the user’s monitored exposures?';
    what = `${catalystDescriptor} No material operational or causal connection established for ${profile.displayName ?? profile.id}.`;
    why = `Suppressed internally: ${escalationExplanation}`;
    where = 'No material connection to monitored priorities.';
    unconfirmed = 'Event suppressed internally; no personalised impact dossier generated.';
  } else if (archetype === 'specific_nasdaq_china_crude') {
    analyticalQuestion =
      'Is there a demonstrable direct connection to the three monitored sleeves (Nasdaq/US Tech, China AI capital, or Brent/WTI Crude), or an independently justified systemic spillover?';

    if (matchedPriority && relevance.matchedPrioritySlot !== null) {
      const allowedSleeves = getApplicableMacroSleeves(matchedPriority);
      const sleeveEval = evaluateMacroSleeveStake(event, allowedSleeves);
      const sleeveLabels: Record<MacroSleeveKey, string> = {
        nasdaqTech: 'Sleeve 1 (Nasdaq & Core US Tech)',
        chinaAi: 'Sleeve 2 (China AI & Cross-Border Capital)',
        crudeIranMe: 'Sleeve 3 (Brent/WTI Crude & Iran/Middle East)',
        ratesCore: 'Sleeve 4 (Fed / US Treasury Yields & Inflation)',
        exogenousShocks: 'Sleeve 4 (Exogenous Cross-Theatre Spillover)',
      };
      const activeSleeves = sleeveEval.matchedSleeves.map((s) => sleeveLabels[s]).join(' + ');

      what = `${catalystDescriptor} Direct sleeve evidence matched on ${activeSleeves} via watch terms (${relevance.matchedKeywords.slice(0, 6).join(', ')}). Provenance: ${corroboration.summary}`;

      const sleeveMechanics: string[] = [];
      if (sleeveEval.matchedSleeves.includes('nasdaqTech')) {
        sleeveMechanics.push(buildEventGroundedNasdaqMechanism(rawTextLower));
      }
      if (sleeveEval.matchedSleeves.includes('chinaAi')) {
        sleeveMechanics.push(
          'China AI transmission must be evaluated two-sided—weighing potential pricing and valuation compression for proprietary US AI platforms against lower inference costs expanding enterprise adoption and aggregate semiconductor/GPU compute demand, alongside export-control and cross-border capital flows—rather than assuming automatic negative impact on US tech.'
        );
      }
      if (sleeveEval.matchedSleeves.includes('crudeIranMe')) {
        sleeveMechanics.push(buildEventGroundedCrudeMechanism(rawTextLower));
      }
      if (
        sleeveEval.matchedSleeves.includes('ratesCore') ||
        sleeveEval.matchedSleeves.includes('exogenousShocks')
      ) {
        sleeveMechanics.push(
          'Rates/exogenous spillover transmits via US Treasury yields, USD funding conditions, or physical infrastructure disruptions into tech valuations and energy futures.'
        );
      }

      why = `Transmission path: ${sleeveMechanics.join(' ')} ${
        POLICY_REVERSAL_PATTERN.test(rawTextLower)
          ? 'Note: this update reverses, suspends, or narrows an earlier policy posture, shifting the near-term cost/tariff baseline accordingly. '
          : ''
      }${tapeNote}`;
      where = `Lands directly on Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle}): ${matchedPriority.exposureContext}. Horizon framing: distinguish immediate repricing from durable multi-quarter structural shifts.`;
      const unconfirmedParts: string[] = [];
      if (
        /\b(strait of hormuz|hormuz|persian gulf|gulf of oman|tanker)\b/i.test(rawTextLower) &&
        (/\b(without confirmed (?:crude |oil )?supply|no physical (?:crude )?supply disruption|no vessel interdictions|lanes remain open|transits? continu(?:e|ing))\b/i.test(
          rawTextLower
        ) ||
          !/\b(closure order|naval closure|blockade|loading suspension|tankers? diverted|export halt)\b/i.test(
            rawTextLower
          ))
      ) {
        unconfirmedParts.push(
          'No physical crude supply disruption, production cut, or export halt has been confirmed.'
        );
      }
      unconfirmedParts.push(
        event.sections.uncertainty ||
          'Follow-through across corporate filings, physical energy balances, and institutional flows remains unconfirmed.'
      );
      if (!marketDirectionCheck.hasLiveReadings) {
        unconfirmedParts.push(
          'Live Nasdaq, US10Y, DXY, VIX, Brent, and WTI tape confirmation is currently unavailable.'
        );
      }
      unconfirmed = unconfirmedParts.join(' ');
    } else {
      directConnectionEstablished = false;
      what = `${catalystDescriptor} Neither development directly involves Nasdaq/US Tech issuers, Chinese AI investment/semiconductors, or Brent/WTI crude oil supply. Direct sleeve match is suppressed. Provenance: ${corroboration.summary}`;
      why = blindSpotMechanism
        ? `No direct sleeve match exists; escalated exclusively via Global Blind Spot monitoring because a verified systemic transmission mechanism is present (not on severity score ${event.globalSignificance}/100 alone): ${blindSpotMechanism} ${tapeNote}`
        : `No direct sleeve match and no verified cross-market systemic transmission path into Nasdaq, China AI, or Brent/WTI crude; held outside active briefings. ${tapeNote}`;
      where =
        'No direct landing on Sleeve 1 (Nasdaq & Core US Tech), Sleeve 2 (China AI & Cross-Border Capital), or Sleeve 3 (Brent/WTI Crude & Iran/Middle East). Only potential second-order spillover via US Treasury term premiums, global discount rates, or cross-asset liquidity if funding conditions tighten.';
      unconfirmed = `Any material impact on US tech valuations, AI capital expenditure, semiconductor demand, Chinese AI capital flows, or Brent/WTI crude supply-demand balances remains unconfirmed.${
        marketDirectionCheck.hasLiveReadings ? '' : ` ${marketDirectionCheck.disclaimer}`
      }`;
    }
  } else if (archetype === 'broad_markets_crypto') {
    analyticalQuestion =
      'How do these verified developments transmit through global liquidity, yen/cross-currency funding costs, bond yields, equity valuations, and digital-asset liquidity?';

    what = `${catalystDescriptor} Provenance audit: ${corroboration.summary}`;
    const isCarryOrG7 = /\b(boj|bank of japan|jgb|ecb|eurozone|yen|carry)\b/.test(rawTextLower);
    why = buildBroadMarketsCryptoMechanism(rawTextLower, escalationExplanation, tapeNote);
    where = matchedPriority
      ? `Lands on Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle} — matched terms: ${relevance.matchedKeywords.slice(0, 5).join(', ')}). Exposure mapping: ${matchedPriority.exposureContext}.`
      : 'Evaluated across global equities, sovereign fixed income, cross-currency FX funding, and digital-asset liquidity pools outside a single matched watch term.';
    unconfirmed = isCarryOrG7
      ? `Whether measurable yen carry unwinding, institutional equity/crypto liquidity contraction, or offshore Treasury repatriation has materialized remains unconfirmed.${
          marketDirectionCheck.hasLiveReadings
            ? ''
            : ' Live Nasdaq 1D/7D, US10Y, DXY, and VIX tape confirmation is not populated in this snapshot.'
        }`
      : `${event.sections.uncertainty || 'Secondary market follow-through remains unconfirmed.'}${
          marketDirectionCheck.hasLiveReadings ? '' : ` ${marketDirectionCheck.disclaimer}`
        }`;
  } else if (archetype === 'broad_pk_us_uk_policy') {
    analyticalQuestion =
      'Is there a verifiable fiscal, monetary, FX, or sovereign-financing transmission into Pakistan (SBP/PKR/IMF), US monetary conditions, or UK sovereign/BoE financing?';

    const hasDirectJurisdictionAction =
      matchedPriority !== null &&
      /\b(pakistan|sbp|state bank|imf|fbr|islamabad|united states|us treasury|ofac|ustr|congress|federal reserve|united kingdom|uk treasury|chancellor|bank of england|boe|gilt|us commerce|bis)\b/.test(
        rawTextLower
      );

    if (hasDirectJurisdictionAction && matchedPriority) {
      const reversalNote = POLICY_REVERSAL_PATTERN.test(rawTextLower)
        ? ' Note: represents a policy reversal, suspension, delay, or narrowing relative to prior announced terms.'
        : '';
      what = `${catalystDescriptor}${reversalNote} Direct policy signal touching Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle}). Provenance audit: ${corroboration.summary}`;
      why = `${escalationExplanation} Transmission operates directly through sovereign fiscal, trade-tariff, or central-bank policy channels in the matched jurisdiction${
        POLICY_REVERSAL_PATTERN.test(rawTextLower)
          ? ', easing or altering previously announced duty/sanction schedules'
          : ''
      }. ${tapeNote}`;
      where = `Lands directly on Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle} — matched terms: ${relevance.matchedKeywords.slice(0, 5).join(', ')}): ${matchedPriority.exposureContext}.`;
      unconfirmed = `${event.sections.uncertainty || 'Formal statutory enactment and cross-border FX/yield confirmation remain pending.'}${
        marketDirectionCheck.hasLiveReadings ? '' : ' Live US10Y, DXY, and benchmark readings are unavailable in this snapshot.'
      }`;
    } else {
      what = `${catalystDescriptor} No direct legislation or policy statement from Islamabad, Washington, or London is contained in the primary disclosures; jurisdiction impact is assessed solely through external monetary/FX channels. Provenance audit: ${corroboration.summary}`;
      why = `${
        escalationBasis === 'systemic_severity_override'
          ? `${escalationExplanation} `
          : ''
      }Transmission into monitored policy jurisdictions operates indirectly via G7 monetary divergence, USD/DXY repricing, global sovereign term premiums, and emerging-market external financing costs rather than direct domestic fiscal enactments. ${tapeNote}`;
      where =
        'Jurisdictional mapping across the 3 monitored policy arenas: (1) Pakistan — potential external-financing and PKR/USD pressure affecting State Bank of Pakistan (SBP) rate constraints and IMF reserve buffers if global yields lift USD funding costs; (2) United States — secondary spillover into US Treasury yields and Federal Reserve financial conditions; (3) United Kingdom — gilt curve correlation with global sovereign yields and Bank of England financing conditions.';
      unconfirmed = `Whether Pakistan (SBP policy room, PKR stability, IMF external financing), US monetary conditions, or UK gilt/fiscal financing will experience material consequences remains unconfirmed, as no official SBP, Fed, Treasury, or BoE response is verified yet.${
        marketDirectionCheck.hasLiveReadings
          ? ''
          : ' Live US10Y, DXY, and cross-market benchmark readings are unavailable in this snapshot.'
      }`;
    }
  } else {
    analyticalQuestion =
      'How does this verified development transmit into the user’s monitored financial and macro exposures?';
    what = `${catalystDescriptor} Provenance audit: ${corroboration.summary}`;
    why = `${escalationExplanation} ${tapeNote}`;
    where = matchedPriority
      ? `Mapped to Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle}): ${matchedPriority.exposureContext} (matched terms: ${relevance.matchedKeywords.slice(0, 5).join(', ')}).`
      : 'No direct watch-term match; monitored strictly via systemic cross-market spillovers.';
    unconfirmed = `${event.sections.uncertainty || 'Secondary market follow-through remains unconfirmed.'}${
      marketDirectionCheck.hasLiveReadings ? '' : ` ${marketDirectionCheck.disclaimer}`
    }`;
  }

  const cleanWhat = scrubText(what);
  const cleanWhy = scrubText(why);
  const cleanWhere = scrubText(where);
  const cleanUnconfirmed = scrubText(unconfirmed);
  const cleanEscalationExplanation = scrubText(escalationExplanation);
  const cleanBlindSpotMechanism = blindSpotMechanism ? scrubText(blindSpotMechanism) : undefined;
  const causalEvidenceChain = buildCausalEvidenceChain({
    event,
    corroboration,
    marketRegime,
    blindSpotMechanism: cleanBlindSpotMechanism ?? inferSystemicBlindSpotMechanism(event),
    proposedMechanismText: cleanWhy,
  });

  const summaryText = scrubText(
    `WHAT: ${cleanWhat} WHY: ${cleanWhy} WHERE: ${cleanWhere} UNCONFIRMED: ${cleanUnconfirmed}`
  );

  return {
    profileId: profile.id,
    tier,
    analyticalQuestion,
    what: cleanWhat,
    why: cleanWhy,
    where: cleanWhere,
    unconfirmed: cleanUnconfirmed,
    escalationBasis,
    escalationExplanation: cleanEscalationExplanation,
    ...(cleanBlindSpotMechanism ? { blindSpotMechanism: cleanBlindSpotMechanism } : {}),
    directConnectionEstablished,
    catalystAudit,
    marketDirectionCheck,
    causalEvidenceChain,
    summaryText,
  };
}

const ALLEGATION_OR_UNVERIFIED_CLAIM_PATTERN =
  /\b(alleged|allegedly|suspected|claimed|purported|unconfirmed|unnamed sources?|reportedly|accused)\b/i;

const PRELIMINARY_SIGNAL_PATTERN =
  /\b(preliminary|consultation|draft|working paper|exploring|weighing|considering|early talks|propose|proposed|reviewing|study|possible|possibly|signals?|signaled|signalled|pending)\b/i;

const UNIMPLEMENTED_EXPLORATORY_PATTERN =
  /\b(possible|possibly|signals?|signaled|signalled|weighing|considering|exploring|mulling|evaluating|under consideration|formal rulemaking pending|rule pending|before implementation|before any restrictions|not yet implemented|may restrict)\b/i;

const ENACTED_OR_OPENED_ACTION_PATTERN =
  /\b(enacted|binding|final rule|interim final rule|published a preliminary consultation|opening a (?:formal|preliminary) consultation|opened a (?:formal|preliminary) consultation|preliminary consultation|imposed|implemented|effective immediately|adopted)\b/i;

const POLICY_REVERSAL_PATTERN =
  /\b(suspend|suspends|suspended|suspension|delay|delays|delayed|reverse|reverses|reversed|reversal|narrow|narrows|narrowed|exempt|exempts|exemption|waive|waives|waived|waiver|rescind|rescinds|rescinded|withdraw|withdraws|withdrawn|rollback|roll back|pause|pauses|paused|ease|eases|eased|lift|lifts|lifted)\b/i;

function buildBroadMarketsCryptoMechanism(
  rawTextLower: string,
  escalationExplanation: string,
  tapeNote: string
): string {
  if (/\b(boj|bank of japan|jgb|ecb|eurozone|yen|carry)\b/.test(rawTextLower)) {
    return `Evaluated for global capital-market liquidity (structurally plausible channel; actual institutional repatriation and downstream asset impact remain unconfirmed pending JGB–UST FX-hedged spread and custody/TIC flow data): central-bank balance-sheet shifts and sticky services inflation can alter yen-funded carry economics, cross-currency basis spreads, sovereign bond yields, equity discount rates, and digital-asset/crypto liquidity elasticity. ${tapeNote}`;
  }
  if (/\b(clearing|clearinghouse|repo|collateral|haircut|sovereign (?:debt|bond|auction|default))\b/.test(rawTextLower) || hasFinancialSettlementSignal(rawTextLower)) {
    return `Evaluated for global capital-market liquidity: sovereign debt auction stress and clearinghouse repo collateral haircuts can widen dollar funding spreads, tighten institutional margin capacity, and pressure cross-asset equity and digital-asset liquidity. ${tapeNote}`;
  }
  if (/\b(strait of hormuz|hormuz|persian gulf|bab el-mandeb|red sea|tanker|war-risk|shipping insurance)\b/.test(rawTextLower)) {
    return `Evaluated for global capital-market liquidity: maritime chokepoint and marine war-risk underwriting friction feed through energy and freight inflation expectations into sovereign bond yields, USD funding conditions, and risk-asset/crypto liquidity. ${tapeNote}`;
  }
  if (/\b(brent|wti|crude|opec|oil exports?|oil production)\b/.test(rawTextLower)) {
    return `Evaluated for global capital-market liquidity: crude supply-demand shifts feed through energy inflation expectations into sovereign bond yields, USD funding conditions, and cross-asset risk appetite. ${tapeNote}`;
  }
  if (/\b(semiconductor|export control|export restriction|tsmc|nvidia|chips|deepseek|qwen|china ai)\b/.test(rawTextLower)) {
    return `Evaluated for global markets and digital-asset liquidity: cross-border semiconductor controls and AI hardware shifts alter tech equity earnings multiples, global capex allocation, and institutional risk appetite across Nasdaq-linked equities and crypto liquidity. ${tapeNote}`;
  }
  if (/\b(tariff|ustr|ofac|sanction|customs|trade)\b/.test(rawTextLower)) {
    const reversal = POLICY_REVERSAL_PATTERN.test(rawTextLower);
    return reversal
      ? `Evaluated for global markets and digital-asset liquidity: suspending or narrowing announced tariffs lowers near-term import-cost inflation pressure, easing Treasury term-premium and USD funding headwinds for equities and crypto liquidity. ${tapeNote}`
      : `Evaluated for global markets and digital-asset liquidity: tariff and sanction actions alter import-cost inflation expectations, Federal Reserve rate-path pricing, USD strength, and cross-asset equity and crypto liquidity. ${tapeNote}`;
  }
  if (/\b(bitcoin|btc|ethereum|eth|solana|crypto|cryptoasset|stablecoin|custody|etf|sec|basel)\b/.test(rawTextLower)) {
    const hasCustodyOrEtf = /\b(custody|custodian|etf|settlement|clearing|encryption)\b/.test(rawTextLower);
    const hasStablecoinOrExchange = /\b(stablecoin|usdt|usdc|tether|circle|exchange|binance|coinbase|liquidation|miner|wallet|on-chain)\b/.test(rawTextLower);
    const hasRegulator = /\b(sec|cftc|fca|mica|basel|banking\s+(?:law|rules?|charter|license))\b/.test(rawTextLower);
    if (hasCustodyOrEtf || hasRegulator) {
      return `Evaluated for global markets and digital-asset liquidity: reported institutional custody, regulatory, or ETF/settlement developments connect directly to regulated digital-asset market structure. ${tapeNote}`;
    }
    if (hasStablecoinOrExchange) {
      return `Evaluated for global markets and digital-asset liquidity: reported exchange, on-chain flow, or stablecoin developments connect directly to digital-asset market liquidity. ${tapeNote}`;
    }
    return `Evaluated for global markets and digital-asset monitoring: ${escalationExplanation} ${tapeNote}`;
  }
  return `Evaluated for global markets and digital-asset liquidity: ${escalationExplanation} ${tapeNote}`;
}

/**
 * Core Epistemic Discipline:
 * Separates verified primary event facts from proposed transmission mechanisms,
 * intermediate observable indicators (explicitly naming missing indicators), and
 * downstream asset/portfolio consequences (which remain Unconfirmed until evidenced).
 */
export function buildCausalEvidenceChain(params: {
  event: CentralPoolEvent;
  corroboration?: CorroborationBreakdown;
  marketRegime?: MarketRegimeSnapshot | null;
  blindSpotMechanism?: string | null;
  proposedMechanismText?: string;
  marketConfirmationStatus?: 'CONFIRMED' | 'UNCONFIRMED_FLAT' | 'DIVERGENT' | 'NO_LIVE_BENCHMARK';
  attributionLevel?: 'high' | 'moderate' | 'low' | 'unattributable';
  observedSummary?: string;
}): CausalEvidenceChain {
  const {
    event,
    corroboration = calculateCorroborationScore(event.sources, event.deduplicatedCount),
    marketRegime,
    blindSpotMechanism,
    proposedMechanismText,
    marketConfirmationStatus,
    attributionLevel,
    observedSummary,
  } = params;

  const corpusLower = [
    event.headline,
    event.region,
    ...(event.keywords ?? []),
    event.sections?.event ?? '',
    getNonMetricEventContext(event),
  ]
    .join(' ')
    .toLowerCase();

  const hasAllegation = ALLEGATION_OR_UNVERIFIED_CLAIM_PATTERN.test(
    `${event.headline} ${event.sections?.event ?? ''}`
  );
  const marketCheck = inspectMarketDirectionCoverage(
    event.sections?.directWireFallback?.active_market_direction ?? marketRegime
  );

  // Stage 1: Event Fact Verification
  let factStatus: CausalEvidenceStage['status'] = 'single_source_unverified';
  let factStatusLabel = 'Single-Source Unverified';
  let factDetail = `Single-source reporting (${event.sources[0]?.publisher ?? 'wire'}); primary institutional filing or independent second source pending.`;

  if (corroboration.originalDisclosures >= 1 && !hasAllegation) {
    factStatus = 'verified_disclosure';
    factStatusLabel =
      corroboration.independentConfirmations >= 1
        ? 'Verified · Corroborated Disclosure'
        : 'Verified · Primary Disclosure';
    factDetail = `Confirmed event development (${corroboration.originalDisclosures} primary disclosure${corroboration.originalDisclosures > 1 ? 's' : ''}, ${corroboration.independentConfirmations} independent confirmation${corroboration.independentConfirmations === 1 ? '' : 's'}): ${event.headline}.`;
  } else if (
    !hasAllegation &&
    (corroboration.independentConfirmations >= 1 || corroboration.sameDisclosureReporting >= 2)
  ) {
    factStatus = 'corroborated_reporting';
    factStatusLabel = 'Corroborated Reporting';
    factDetail = `Multiple sources (${corroboration.distinctPublishers} publishers) report consistent event facts for: ${event.headline}.`;
  } else if (hasAllegation && corroboration.hasPrimaryOfficial) {
    factStatus = 'single_source_unverified';
    factStatusLabel = 'Statement Verified · Claim Unproven';
    factDetail = `Official statement recorded, while underlying allegations/claims remain unverified: ${event.headline}.`;
  }

  // Domain-specific mechanisms, intermediate observables, missing indicators, and downstream assets
  const isCarryG7 = /\b(boj|bank of japan|jgb|ecb|eurozone|yen|carry)\b/.test(corpusLower);
  const isFedAiStability =
    INSTITUTIONAL_STABILITY_ACTOR_RX.test(corpusLower) &&
    INSTITUTIONAL_STABILITY_RISK_RX.test(corpusLower) &&
    AI_TECH_SECTOR_BRIDGE_RX.test(corpusLower);
  const isOilShipping = /\b(hormuz|bab el-mandeb|red sea|tanker|crude|brent|wti|opec)\b/.test(corpusLower);
  const isTariffTrade = /\b(tariff|ustr|ofac|sanction|export control)\b/.test(corpusLower);
  const isPakistanMacro = /\b(pakistan|sbp|state bank of pakistan|ogra|imf tranche|pkr|kibor|fbr|cpec)\b/.test(corpusLower);
  const isAiSemisCapex = /\b(nvidia|nvda|tsmc|asml|broadcom|avgo|amd|semiconductor|cowos|hbm|hyperscaler|capex|data cent(?:er|re)|deepseek|qwen)\b/.test(corpusLower);
  const isCreditBankStress = /\b(jpmorgan|regional bank|cre|commercial real estate|high yield|credit spread|private credit|deposit run|bank failure|basel iii)\b/.test(corpusLower);
  const isGoldRealYields = /\b(gold|bullion|xau|tips|real yield)\b/.test(corpusLower);

  let mechanismDetail =
    proposedMechanismText?.trim() ||
    blindSpotMechanism ||
    'Potential cross-asset funding, discount-rate, or sector margin transmission based on policy/macro linkage.';
  let missingIndicators: string[] = [];
  let downstreamTargets = 'affected equity, sovereign rate, FX, or commodity benchmarks';

  if (isCarryG7) {
    mechanismDetail =
      'Potential yen carry-trade funding adjustment and G7 sovereign term-premium repricing via higher JGB yields and firmer Eurozone rates.';
    missingIndicators = [
      'JGB–UST 3M FX-hedged yield differential',
      'Japanese institutional TIC / custody repatriation flows',
      'USD/JPY 3M cross-currency basis swap & CFTC speculative positioning',
    ];
    downstreamTargets = 'Nasdaq/US Tech multiples, US10Y yields, or Crude demand balances';
  } else if (isFedAiStability) {
    mechanismDetail =
      'Official financial-stability scrutiny could influence hyperscaler leverage conditions, AI infrastructure capex underwriting, or tech valuation multiples if translated into supervisory guidance or tighter financial conditions.';
    missingIndicators = [
      'Hyperscaler / AI-datacenter corporate credit spreads & debt issuance terms',
      'Broker margin debt & leveraged single-stock / tech ETF positioning flows',
      'Formal Federal Reserve supervisory guidance or FinCEN/FSB rulemaking',
    ];
    downstreamTargets = 'Nasdaq-100 valuations, AI semiconductor capex, or digital-asset risk appetite';
  } else if (isOilShipping) {
    mechanismDetail =
      'Elevated maritime transit risk or underwriting friction could widen physical crude risk premiums if commercial vessel throughput measurably declines.';
    missingIndicators = [
      'AIS tanker transit volumes across the maritime chokepoint',
      'Verified war-risk marine hull & cargo underwriting quotes',
      'Brent M1–M6 front-month timespread backwardation',
    ];
    downstreamTargets = 'Brent/WTI spot supply balances, refinery runs, and headline inflation expectations';
  } else if (isTariffTrade) {
    mechanismDetail =
      'Policy tariff or export-licensing adjustments could reshape cross-border input costs and sector margins once statutory schedules take effect.';
    missingIndicators = [
      'Final statutory Federal Register / USTR / BIS effective date & exemption list',
      'Affected issuer gross-margin and capex guidance revisions',
      'Bilateral customs clearance volumes & container freight rates',
    ];
    downstreamTargets = 'sector earnings revisions, sovereign inflation swaps, and bilateral FX';
  } else if (isPakistanMacro) {
    mechanismDetail =
      'Pakistan monetary/fiscal or OGRA fuel-pricing shifts transmit through SBP policy-rate spreads, external-reserve adequacy, domestic freight costs, and KSE-100 sector margins.';
    missingIndicators = [
      'SBP net international reserves (NIR) & weekly FX reserve release',
      'PKR interbank vs open-market spread and 6M KIBOR auction cut-off yields',
      'IMF Executive Board tranche disbursement & energy-tariff prior-action verification',
    ];
    downstreamTargets = 'USD/PKR exchange stability, T-bill/KIBOR curve, and Pakistan logistics/equity sectors';
  } else if (isAiSemisCapex) {
    mechanismDetail =
      'Semiconductor supply-chain or hyperscaler AI capex revisions transmit via leading-edge wafer/HBM utilization, gross-margin trajectory, and Nasdaq-100 concentration multiples.';
    missingIndicators = [
      'Hyperscaler quarterly capex-to-cloud-revenue conversion disclosures',
      'Foundry CoWoS packaging & HBM memory lead-time updates',
      'Nasdaq-100 equal-weight vs cap-weight breadth and semiconductor ETF flows',
    ];
    downstreamTargets = 'NVDA/TSM/AVGO earnings expectations, hyperscaler multiples, and copper/power demand';
  } else if (isCreditBankStress) {
    mechanismDetail =
      'Banking asset-quality or corporate credit-spread widening transmits via deposit betas, loan-loss provisioning, and tightening of leveraged-finance underwriting standards.';
    missingIndicators = [
      'US IG/HY OAS corporate credit spreads & CDX indices',
      'Federal Reserve H.4.1 discount-window / repo facility uptake & bank deposit flows',
      'CRE delinquency rates and money-center vs regional bank equity dispersion',
    ];
    downstreamTargets = 'US bank equity multiples, high-yield refinancing costs, and Treasury safe-haven demand';
  } else if (isGoldRealYields) {
    mechanismDetail =
      'Gold macro transmission reflects the balance between US 10Y TIPS real yields, USD funding strength, and sovereign reserve accumulation.';
    missingIndicators = [
      'US 10Y TIPS real-yield move vs spot XAU/USD covariance',
      'Official-sector central bank bullion reserve filings (WGC / IMF IFS)',
      'COMEX open interest & physically backed gold ETF net flows',
    ];
    downstreamTargets = 'Spot Gold (XAU), 10Y TIPS real yields, and sovereign reserve diversification';
  } else {
    missingIndicators = [
      'Primary cross-currency basis / funding spread confirmation',
      'Institutional flow or positioning data confirming second-order transmission',
    ];
  }

  // Stage 3: Intermediate Observable Check
  let observableStatus: CausalEvidenceStage['status'] = 'indicator_missing';
  let observableStatusLabel = 'Indicators Missing / Unobserved';
  let observableDetail = '';

  if (marketConfirmationStatus === 'CONFIRMED' && observedSummary) {
    observableStatus = 'observed_in_tape';
    observableStatusLabel = 'Partial Tape Move · Key Mechanism Indicators Missing';
    observableDetail = `Primary quote movement observed (${observedSummary}), but intermediate structural mechanism metrics (${missingIndicators[0]}) remain unobserved.`;
  } else if (marketConfirmationStatus === 'DIVERGENT' || marketConfirmationStatus === 'UNCONFIRMED_FLAT') {
    observableStatus = 'divergent_or_muted';
    observableStatusLabel =
      marketConfirmationStatus === 'DIVERGENT' ? 'Tape Divergent · Missing Flow Data' : 'Tape Muted (<1.25σ) · Missing Data';
    observableDetail = observedSummary
      ? `Observed tape (${observedSummary}) does not confirm active transmission; ${missingIndicators.slice(0, 2).join('; ')} unavailable.`
      : `Primary market reaction is muted (<1.25σ) or divergent, and intermediate mechanism indicators remain missing.`;
  } else if (marketCheck.hasLiveReadings) {
    observableStatus = 'indicator_missing';
    observableStatusLabel = 'Benchmark Snapshot Partial · Mechanism Indicators Missing';
    observableDetail = `Headline event lacks direct flow/basis confirmation for the proposed mechanism; missing: ${missingIndicators.slice(0, 2).join(', ')}.`;
  } else {
    observableStatus = 'indicator_missing';
    observableStatusLabel = 'Unobserved / Indicator Missing';
    observableDetail = `Contemporaneous tape and intermediate flow indicators (${missingIndicators.slice(0, 2).join(', ')}) are unavailable or missing.`;
  }

  // Stage 4: Downstream Impact — NEVER claimed proven unless confirmed >= 1.25σ with high attribution
  const impactConfirmed =
    marketConfirmationStatus === 'CONFIRMED' && attributionLevel === 'high';
  const impactStatus: CausalEvidenceStage['status'] = impactConfirmed ? 'confirmed_impact' : 'unconfirmed';
  const impactStatusLabel = impactConfirmed ? 'Co-Occurring Repricing (Non-Exclusive)' : 'Unconfirmed';
  const impactDetail = impactConfirmed
    ? `Primary benchmark repriced alongside event (${observedSummary ?? '>= 1.25σ'}) with clean attribution, though single-cause institutional flows remain provisional.`
    : `Actual institutional positioning shifts and downstream impact on ${downstreamTargets} remain unconfirmed.`;

  return {
    headlineClaim: event.headline,
    stages: [
      {
        stage: 'event_fact',
        label: '1. Event / Catalyst Fact',
        status: factStatus,
        statusLabel: factStatusLabel,
        detail: scrubText(factDetail),
      },
      {
        stage: 'proposed_mechanism',
        label: '2. Proposed Transmission Mechanism',
        status: 'plausible_unproven',
        statusLabel: 'Structurally Plausible · Unproven',
        detail: scrubText(mechanismDetail),
      },
      {
        stage: 'intermediate_observable',
        label: '3. Intermediate Observable & Indicators',
        status: observableStatus,
        statusLabel: observableStatusLabel,
        detail: scrubText(observableDetail),
        missingIndicators,
      },
      {
        stage: 'downstream_impact',
        label: '4. Downstream Portfolio / Asset Impact',
        status: impactStatus,
        statusLabel: impactStatusLabel,
        detail: scrubText(impactDetail),
      },
    ],
    summaryNote:
      'Epistemic discipline: recognizing a verified event or plausible transmission channel is never treated as proof that institutional flows or downstream asset impacts have occurred.',
  };
}

const GENERIC_POLITICAL_RHETORIC_PATTERN =
  /\b(remarks|statement|speech|address|praised|criticized|emphasized|reaffirmed|reiterated|pledged support)\b/i;

function formatConnectionStrengthLabel(strength: ExposureConnectionStrength): string {
  switch (strength) {
    case 'direct':
      return 'Direct';
    case 'credible_indirect':
      return 'Credible Indirect';
    case 'emerging':
      return 'Emerging';
    default:
      return 'No Material Connection';
  }
}

export function assessIndependentSourceVerification(params: {
  event: CentralPoolEvent;
  corroboration: CorroborationBreakdown;
  materiality: AttentionMateriality;
  exposureRelevance: ExposureConnectionStrength;
  rawSegmentText: string;
}): IndependentVerificationAssessment {
  const { event, corroboration, materiality, exposureRelevance, rawSegmentText } = params;
  const combinedSourceText = `${rawSegmentText} ${event.sources.map((s) => s.title).join(' ')}`;
  const hasAllegationMarker = ALLEGATION_OR_UNVERIFIED_CLAIM_PATTERN.test(combinedSourceText);

  let sourceReliability: SourceReliabilityLevel = 'unverified_or_single_wire';
  if (corroboration.hasPrimaryOfficial || event.sources.some((s) => s.tier === 'Primary Official')) {
    sourceReliability = 'high_official';
  } else if (event.sources.some((s) => s.tier === 'Policy Research' || s.tier === 'Market Data')) {
    sourceReliability = 'institutional_research_or_data';
  } else if (
    corroboration.independentConfirmations >= 1 ||
    corroboration.sameDisclosureReporting >= 2
  ) {
    sourceReliability = 'institutional_wire';
  }

  let eventVerification: EventVerificationStatus = 'single_source_unverified';
  let statementVsUnderlyingFactNote =
    'Single-source or uncorroborated reporting; underlying claims have not been independently verified.';

  if (hasAllegationMarker && (corroboration.hasPrimaryOfficial || sourceReliability === 'high_official')) {
    eventVerification = 'official_statement_allegation_unverified';
    statementVsUnderlyingFactNote =
      'Official statement or announcement is verified as issued, but the underlying factual allegation is NOT independently verified.';
  } else if (corroboration.originalDisclosures >= 1 && !hasAllegationMarker) {
    eventVerification = 'verified_institutional_disclosure';
    statementVsUnderlyingFactNote =
      corroboration.independentConfirmations >= 1
        ? 'Primary institutional disclosure corroborated by independent institutional data or confirmation.'
        : 'Primary official disclosure verified from issuing institution; independent cross-institutional confirmation pending.';
  } else if (
    !hasAllegationMarker &&
    (corroboration.independentConfirmations >= 1 || corroboration.sameDisclosureReporting >= 2)
  ) {
    eventVerification = 'corroborated_reporting';
    statementVsUnderlyingFactNote =
      'Multiple independent institutional or wire sources report matching event facts.';
  }

  return {
    sourceReliability,
    eventVerification,
    independentCorroboration: {
      score: corroboration.score,
      originalDisclosures: corroboration.originalDisclosures,
      independentConfirmations: corroboration.independentConfirmations,
      sameDisclosureReporting: corroboration.sameDisclosureReporting,
      syndicatedOrRepeated: corroboration.syndicatedOrRepeated,
      summary: corroboration.summary,
    },
    exposureRelevance,
    potentialMateriality: materiality,
    statementVsUnderlyingFactNote,
  };
}

/**
 * Independent 3-tier Attention-Worthy Developments evaluator (Critical | Attention-Worthy | Routine/Suppressed).
 * Runs an explicit Event-to-Exposure Materiality Test, separates source verification from exposure relevance,
 * rejects generic causal narratives, and formats qualifying developments in the concise 4-section structure.
 */
export function assessAttentionWorthyDevelopment(params: {
  event: CentralPoolEvent;
  profile: UserProfile;
  relevance?: RelevanceScoreResult;
  isPromptInterrupt?: boolean;
  marketRegime?: MarketRegimeSnapshot | null;
}): AttentionAssessment {
  const { event, profile, isPromptInterrupt = false, marketRegime } = params;
  const relevance = params.relevance ?? scorePersonalRelevance(event, profile.priorities);
  const corroboration = calculateCorroborationScore(event.sources, event.deduplicatedCount);
  const catalystAudit = analyzeEventCatalysts(event);
  const marketDirectionCheck = inspectMarketDirectionCoverage(marketRegime);
  const blindSpotMechanism = inferSystemicBlindSpotMechanism(event);

  const isDirectWireMode =
    (Boolean(event.sections.directWireFallback) ||
      event.processingTier === 'Direct Verified Wire') &&
    !event.sections.multiLensDossier;
  const analysisMode: AttentionAnalysisMode = isDirectWireMode
    ? 'direct_verified_wire'
    : 'ai_analytical';

  const materiality: AttentionMateriality =
    event.globalSignificance >= 90
      ? 'systemic'
      : event.globalSignificance >= 75
        ? 'high'
        : event.globalSignificance >= 40
          ? 'moderate'
          : 'low';

  const confidence: number | null =
    event.sources.length === 0 ? null : corroboration.score;

  let confidenceTier: AttentionEvidenceConfidence = 'developing_uncorroborated';
  if (corroboration.originalDisclosures >= 1 && corroboration.independentConfirmations >= 1) {
    confidenceTier = 'primary_corroborated';
  } else if (corroboration.originalDisclosures >= 1) {
    confidenceTier = 'primary_single_source';
  } else if (
    corroboration.independentConfirmations >= 1 ||
    corroboration.sameDisclosureReporting >= 2
  ) {
    confidenceTier = 'multi_wire_corroborated';
  }

  const nonMetricContext = getNonMetricEventContext(event);
  const rawSegmentText = [
    event.headline,
    getCleanEventRegion(event.region),
    ...event.keywords,
    ...(event.entities ?? []),
    event.sections.event,
    nonMetricContext,
  ].join(' ');
  const eventCorpus = normalizeToken(rawSegmentText);
  const headlineAndEvent = `${event.headline} ${event.sections.event}`;

  const isRoutineCommentary =
    ROUTINE_COMMENTARY_PATTERN.test(headlineAndEvent) &&
    !CONCRETE_EVENT_CHANGE_PATTERN.test(headlineAndEvent) &&
    !CREDIBLE_ATTENTION_SIGNAL_PATTERN.test(headlineAndEvent);

  const isCounterNarcotics = isCounterNarcoticsWithoutEnergyOrMacroLink(rawSegmentText);
  const passesFinanceMacroGate = hasFinanceMacroRelevance(rawSegmentText);

  const isGenericPoliticalStatement =
    GENERIC_POLITICAL_RHETORIC_PATTERN.test(headlineAndEvent) &&
    !passesFinanceMacroGate &&
    !/\b(brent|wti|crude|nasdaq|nvidia|tsmc|deepseek|qwen|alibaba|bitcoin|crypto)\b/i.test(rawSegmentText);

  const hasCredibleSignal =
    !isRoutineCommentary &&
    !isCounterNarcotics &&
    !isGenericPoliticalStatement &&
    (CREDIBLE_ATTENTION_SIGNAL_PATTERN.test(headlineAndEvent) ||
      CONCRETE_EVENT_CHANGE_PATTERN.test(headlineAndEvent) ||
      event.sources.some(
        (s) => s.tier === 'Primary Official' || s.tier === 'Policy Research'
      ));

  interface DirectMatchCandidate {
    priority: UserPriority;
    matchedTerms: string[];
    matchedSleeves: MacroSleeveKey[];
    rank: number;
  }

  let bestDirect: DirectMatchCandidate | null = null;
  if (!isCounterNarcotics && !isGenericPoliticalStatement) {
    for (const priority of profile.priorities) {
      const allowedSleeves = getApplicableMacroSleeves(priority);
      if (allowedSleeves.length > 0) {
        const sleeveEval = evaluateMacroSleeveStake(event, allowedSleeves);
        if (!sleeveEval.qualified) continue;
        const rank =
          sleeveEval.matchedSleeves.length * 20 +
          sleeveEval.matchedTerms.length * 10 +
          (priority.domain === event.domain ? 8 : 0);
        if (!bestDirect || rank > bestDirect.rank) {
          bestDirect = {
            priority,
            matchedTerms: sleeveEval.matchedTerms.slice(0, 6),
            matchedSleeves: sleeveEval.matchedSleeves,
            rank,
          };
        }
      } else {
      const sanitizedForMatch = stripNegatedAbsenceClauses(rawSegmentText);
      const sanitizedCorpus = normalizeToken(sanitizedForMatch);
      if (!passesPriorityJurisdictionAnchor(priority, sanitizedForMatch, event.globalSignificance)) {
        continue;
      }
      const explicitKeywords = Array.from(
        new Set(
          getStakeMatchTerms(priority)
            .map(normalizeToken)
            .filter((k) => k.length >= 2 && !STOPWORDS.has(k))
        )
      );
      let matched = deduplicateCanonicalKeywords(
        explicitKeywords.filter((kw) => corpusMatchesBroadKeyword(sanitizedCorpus, kw))
      );
      if (matched.length === 0) {
        const policyBridge = detectInstitutionalPolicySectorBridge(sanitizedForMatch, priority);
        if (policyBridge.matched && passesFinanceMacroGate) {
          matched = policyBridge.matchedTerms;
        }
      }
      if (matched.length === 0) continue;
      const substantive = matched.filter((kw) => !GEO_ONLY_TERMS.has(kw));
      if (substantive.length === 0 || !passesFinanceMacroGate) continue;
      const onlyBareCrypto = substantive.every((kw) => BARE_CRYPTO_KEYWORDS.has(kw));
      if (onlyBareCrypto && !hasDigitalAssetMarketStructureContext(sanitizedForMatch)) continue;

      const rank =
        substantive.length * 14 +
        matched.length * 4 +
        (priority.domain === event.domain ? 8 : 0);
      if (!bestDirect || rank > bestDirect.rank) {
        bestDirect = {
          priority,
          matchedTerms: matched.slice(0, 6),
          matchedSleeves: [],
          rank,
        };
      }
    }
  }
}

const lowerCorpus = rawSegmentText.toLowerCase();
const isVenezuelaOilEvent =
  /\b(venezuela|venezuelan|pdvsa)\b/.test(lowerCorpus) &&
  hasCrudeEnergyAnchor(rawSegmentText) &&
  !/\b(brent|wti)\b/.test(lowerCorpus);

const hasHormuzOrTankerTerms =
  /\b(strait of hormuz|hormuz|persian gulf|gulf of oman|tanker|shipping insurance|war-risk)\b/i.test(
    rawSegmentText
  );
const confirmsPhysicalSupplyDisruption =
  /\b(confirmed.*(?:closure|diversion|blockade|halt|stoppage|strike|attack|seiz(?:ed|ure))|(?:closure order|naval closure|blockade|pipeline outage|refinery outage|production cut|loading suspension|tankers? diverted|export halt))\b/i.test(
    headlineAndEvent
  );
const explicitlyDeniesSupplyDisruption =
  /\b(without confirmed (?:crude |oil )?supply|no physical (?:crude )?supply disruption|no vessel interdictions confirmed|transits? continu(?:e|ing)|lanes remain open)\b/i.test(
    headlineAndEvent
  );
const isHormuzIndirectTransitRisk =
  hasHormuzOrTankerTerms &&
  (explicitlyDeniesSupplyDisruption || !confirmsPhysicalSupplyDisruption);

const strippedHeadlineAndEvent = stripNegatedAbsenceClauses(headlineAndEvent);
const isUnimplementedExploratorySignal =
  UNIMPLEMENTED_EXPLORATORY_PATTERN.test(headlineAndEvent) &&
  !ENACTED_OR_OPENED_ACTION_PATTERN.test(strippedHeadlineAndEvent) &&
  confidenceTier !== 'primary_corroborated';

const hasContagionForBlindSpot =
  (event.crossDomainContagion ?? inferEventCoordinates(event).crossDomainContagion) ||
  event.globalSignificance >= 82 ||
  event.criticalOverride;

// Determine 4-tier Exposure Connection Strength
let connectionStrength: ExposureConnectionStrength = 'no_material_connection';
if (!isRoutineCommentary && !isCounterNarcotics && !isGenericPoliticalStatement && hasCredibleSignal) {
  if (bestDirect) {
  const onlyPolicyStabilityBridge =
    bestDirect !== null &&
    detectInstitutionalPolicySectorBridge(rawSegmentText, bestDirect.priority).matched &&
    bestDirect.matchedTerms.every((t) =>
      ['official financial-stability warning', 'ai / tech sector risk', 'digital-asset risk', 'macro / equity valuation risk', 'fed financial-stability warning', 'ai valuation/leverage risk'].includes(t)
    );
  const onlyIndirectMacroSleeves =
    bestDirect !== null &&
    bestDirect.matchedSleeves.length > 0 &&
    bestDirect.matchedSleeves.every((s) => s === 'ratesCore' || s === 'exogenousShocks');
  if (confidenceTier === 'developing_uncorroborated' && !onlyPolicyStabilityBridge) {
    connectionStrength = 'emerging';
  } else if (isVenezuelaOilEvent || onlyIndirectMacroSleeves || isHormuzIndirectTransitRisk || onlyPolicyStabilityBridge) {
    connectionStrength = 'credible_indirect';
  } else if (
    isUnimplementedExploratorySignal ||
    (PRELIMINARY_SIGNAL_PATTERN.test(headlineAndEvent) &&
      confidenceTier !== 'primary_corroborated' &&
      !corroboration.hasPrimaryOfficial)
  ) {
    connectionStrength = 'emerging';
  } else {
    connectionStrength = 'direct';
  }
} else if (
  blindSpotMechanism !== null &&
  event.globalSignificance >= GLOBAL_THRESHOLD &&
  hasContagionForBlindSpot
) {
  connectionStrength = 'credible_indirect';
}
}

  const qualifiesAttentionWorthy =
    !isPromptInterrupt &&
    connectionStrength !== 'no_material_connection' &&
    hasCredibleSignal &&
    event.globalSignificance >= MIN_ATTENTION_MATERIALITY_FLOOR;

  const classification: AttentionClassificationTier = isPromptInterrupt
    ? 'critical'
    : qualifiesAttentionWorthy
      ? 'attention_worthy'
      : 'routine_suppressed';

  const matchedPrioritySlot: 1 | 2 | 3 | null = bestDirect
    ? bestDirect.priority.slot
    : relevance.matchedPrioritySlot;

  const isChinaAiEvent = Boolean(
    bestDirect?.matchedSleeves.includes('chinaAi') &&
      /\b(deepseek|qwen|alibaba|china ai|chinese ai|chinese chips|bytedance|doubao|zhipu|moonshot|kimi|huawei|export control|us-china tech|us china tech)\b/.test(
        lowerCorpus
      )
  );
  const isCrudeEvent = Boolean(
    bestDirect?.matchedSleeves.includes('crudeIranMe') && hasCrudeEnergyAnchor(rawSegmentText)
  );
  const isNasdaqTechEvent = Boolean(
    bestDirect?.matchedSleeves.includes('nasdaqTech') &&
      /\b(nasdaq|nvidia|tsmc|semiconductor|semiconductors|gpu|data centre|data center|capex|hyperscaler|vix|broadcom|amd|microsoft|amazon|alphabet|oracle)\b/.test(
        lowerCorpus
      )
  );
  const isMonetaryPolicyEvent = Boolean(
    (bestDirect?.matchedSleeves.includes('ratesCore') || bestDirect) &&
      /\b(federal reserve|fomc|ecb|boj|bank of england|boe|sbp|state bank|policy rate|interest rate|rate cut|rate hike|treasury|yield|inflation|cpi|pce|imf|fiscal|tariff|sanction|pkr|gilt|chancellor|hm treasury)\b/.test(
        lowerCorpus
      )
  );
  const isCryptoEvent = Boolean(
    bestDirect &&
      (hasDigitalAssetMarketStructureContext(lowerCorpus) ||
        /\b(stablecoin|custody|etf|sec|basel)\b/.test(lowerCorpus))
  );

  // Independent 5-axis verification vs. exposure assessment
  const independentVerification = assessIndependentSourceVerification({
    event,
    corroboration,
    materiality,
    exposureRelevance: connectionStrength,
    rawSegmentText,
  });

  const primarySource = event.sources[0];
  const whatSpecificallyHappened = scrubText(
    (() => {
      if (independentVerification.eventVerification === 'official_statement_allegation_unverified') {
        return `${primarySource?.publisher ?? 'Official source'} issued a statement regarding: ${event.headline}. The official announcement is recorded, while underlying factual allegations remain uncorroborated.`;
      }
      if (confidenceTier === 'developing_uncorroborated') {
        return `Uncorroborated wire report (${primarySource?.publisher ?? 'single source'}): ${event.headline}.`;
      }
      const eventFact =
        event.sections.event && event.sections.event.length > event.headline.length
          ? event.sections.event.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
          : event.headline;
      return eventFact;
    })()
  );

  const exactMonitoredExposure = bestDirect
    ? `Priority 0${bestDirect.priority.slot} — ${bestDirect.priority.focusTitle}${
        bestDirect.matchedTerms.length > 0 ? ` (${bestDirect.matchedTerms.slice(0, 4).join(', ')})` : ''
      }`
    : connectionStrength === 'credible_indirect' && blindSpotMechanism
      ? 'Global Systemic Spillover (Cross-Market Mechanism)'
      : null;

  // Build concise, event-specific causal connection with ZERO boilerplate
  let eventSpecificCausalConnection =
    'No material operational or causal connection established to the user’s monitored exposures.';
  const transmissionChannels: string[] = [];

  if (connectionStrength !== 'no_material_connection' && (bestDirect || blindSpotMechanism)) {
    if (isCrudeEvent && bestDirect) {
      if (/\b(venezuela|venezuelan|pdvsa)\b/.test(lowerCorpus)) {
        const ch =
          'Venezuelan crude export volumes and OFAC licensing policy directly alter global heavy-sour oil supply balances relative to Brent/WTI';
        transmissionChannels.push(ch);
      } else if (/\b(strait of hormuz|hormuz|persian gulf|tanker)\b/.test(lowerCorpus)) {
        const ch =
          'Naval warnings or commercial tanker corridor friction in the Strait of Hormuz directly affect Persian Gulf crude export transit for Brent/WTI';
        transmissionChannels.push(ch);
      } else if (/\b(opec|quota|eia|iea|inventor|production)\b/.test(lowerCorpus)) {
        const ch =
          'OPEC+ production quota compliance and EIA/IEA inventory balances directly affect Brent/WTI crude supply expectations';
        transmissionChannels.push(ch);
      } else {
        const ch = `Direct crude oil supply and export developments affecting ${bestDirect.priority.focusTitle}`;
        transmissionChannels.push(ch);
      }
    }
    if (isChinaAiEvent && bestDirect) {
      transmissionChannels.push(
        'Open-weight AI efficiency, inference pricing, or semiconductor export rules connect directly to US–China AI compute competition without assuming automatic harm to US technology'
      );
    }
    if (isNasdaqTechEvent && !isChinaAiEvent && bestDirect) {
      transmissionChannels.push(buildEventGroundedNasdaqMechanism(lowerCorpus).replace(/\.$/, ''));
    }
    if (isMonetaryPolicyEvent && bestDirect) {
      transmissionChannels.push(
        'Central bank policy signaling, sovereign fiscal/tariff measures, or yield shifts connect directly to monitored sovereign, FX, and rate exposures'
      );
    }
    if (isCryptoEvent && bestDirect) {
      const hasCustodyOrEtf = /\b(custody|custodian|etf|settlement|clearing|encryption|sec|cftc|fca|mica|basel)\b/.test(
        lowerCorpus
      );
      transmissionChannels.push(
        hasCustodyOrEtf
          ? 'Reported institutional custody, regulatory, or ETF/settlement developments connect directly to regulated digital-asset market structure'
          : 'Reported exchange, on-chain liquidity, or market-flow developments connect directly to digital-asset exposure'
      );
    }
    if (transmissionChannels.length === 0 && bestDirect) {
      transmissionChannels.push(
        `Specific exposure connection to ${bestDirect.priority.focusTitle} (${bestDirect.matchedTerms.slice(0, 3).join(', ')})`
      );
    } else if (transmissionChannels.length === 0 && blindSpotMechanism) {
      transmissionChannels.push(blindSpotMechanism);
    }
    eventSpecificCausalConnection = transmissionChannels[0];
  }

  const supportingEvidence: string[] =
    connectionStrength === 'no_material_connection'
      ? []
      : Array.from(
          new Set([
            ...(bestDirect ? bestDirect.matchedTerms.map((t) => `Matched anchor: ${t}`) : []),
            ...event.sources.slice(0, 2).map((s) => `${s.publisher} (${s.tier})`),
          ])
        );

  const materialityTest: EventExposureMaterialityTest = {
    whatSpecificallyHappened,
    exactMonitoredExposure,
    eventSpecificCausalConnection: scrubText(eventSpecificCausalConnection),
    connectionStrength,
    supportingEvidence: scrubStringList(supportingEvidence),
  };

  // Suppress non-qualifying events cleanly: record internal reason only and NEVER generate a personalised impact dossier
  if (classification === 'routine_suppressed' && !isPromptInterrupt) {
    let suppressedInternalReason = '';
    if (isCounterNarcotics) {
      suppressedInternalReason =
        'Suppressed internally (no_material_connection): Counter-narcotics or law-enforcement strike establishes no causal or operational connection to crude oil, Middle East energy corridors, Nasdaq, or monitored fiscal/macro exposures.';
    } else if (isGenericPoliticalStatement) {
      suppressedInternalReason =
        'Suppressed internally (no_material_connection): Generic political statement mentioning a country or leader without monetary, fiscal, tariff, sanctions, or market transmission.';
    } else if (isRoutineCommentary) {
      suppressedInternalReason =
        'Suppressed internally (routine_suppressed): Routine commentary or opinion piece without a concrete verifiable development.';
    } else if (event.globalSignificance < MIN_ATTENTION_MATERIALITY_FLOOR) {
      suppressedInternalReason = `Suppressed internally (below_floor): Materiality (${event.globalSignificance}/100) sits below threshold (${MIN_ATTENTION_MATERIALITY_FLOOR}).`;
    } else {
      suppressedInternalReason =
        relevance.suppressionDetail ??
        'Suppressed internally (no_material_connection): No event-specific causal or operational connection to the user’s monitored exposures.';
    }

    return {
      classification: 'routine_suppressed',
      qualifyingMatch: false,
      attentionWorthy: false,
      materiality,
      confidence,
      confidenceTier,
      analysisMode,
      connectionStrength: 'no_material_connection',
      materialityTest: {
        ...materialityTest,
        connectionStrength: 'no_material_connection',
        exactMonitoredExposure: null,
        supportingEvidence: [],
      },
      independentVerification: {
        ...independentVerification,
        exposureRelevance: 'no_material_connection',
      },
      matchedPrioritySlot: null,
      matchedExposures: [],
      transmissionChannels: [],
      verifiedFacts: [],
      analyticalPossibilities: [],
      counterInterpretations: [],
      confirmationGaps: [],
      nextIndicators: [],
      whatHappened: '',
      whyItMatters: '',
      exposure: 'None — No Material Connection',
      whatIsNotYetKnown: '',
      whatRemainsUnconfirmed: '',
      suppressedInternalReason: scrubText(suppressedInternalReason),
      classificationReason: scrubText(suppressedInternalReason),
    };
  }

  // Qualifying development (Critical OR Attention-Worthy) -> build concise 4-field structure
  const matchedExposures: string[] = [];
  if (bestDirect) {
    matchedExposures.push(`Priority 0${bestDirect.priority.slot}: ${bestDirect.priority.focusTitle}`);
    if (bestDirect.matchedTerms.length > 0) {
      matchedExposures.push(...bestDirect.matchedTerms);
    }
  } else if (relevance.matchedPriorityTitle) {
    matchedExposures.push(
      `Priority 0${relevance.matchedPrioritySlot}: ${relevance.matchedPriorityTitle}`
    );
    matchedExposures.push(...relevance.matchedKeywords.slice(0, 5));
  }

  const confirmationGaps: string[] = [];
  if (isHormuzIndirectTransitRisk) {
    confirmationGaps.push(
      'No physical crude supply disruption, production cut, or export halt has been confirmed.'
    );
  }
  if (independentVerification.eventVerification === 'official_statement_allegation_unverified') {
    confirmationGaps.push(independentVerification.statementVsUnderlyingFactNote);
  } else if (confidenceTier === 'developing_uncorroborated') {
    confirmationGaps.push(
      'No primary official institutional filing or independent second-source confirmation has verified this wire report yet.'
    );
  } else if (confidenceTier === 'primary_single_source') {
    confirmationGaps.push(
      'Formal enactment, operational follow-through, and independent institutional confirmation remain pending.'
    );
  }
  if (!marketDirectionCheck.hasLiveReadings) {
    confirmationGaps.push(
      'Live market direction readings (Nasdaq, US10Y, DXY, VIX, Brent, WTI) are unavailable in this snapshot; no market price reaction is assumed.'
    );
  } else if (marketDirectionCheck.missingMetrics.length > 0) {
    confirmationGaps.push(
      `Unavailable live benchmarks (${marketDirectionCheck.missingMetrics.join(', ')}) remain unconfirmed.`
    );
  }
  if (catalystAudit.isMultiCatalyst && !catalystAudit.causalLinkEstablished) {
    confirmationGaps.push(
      'Multiple distinct catalysts co-occur without an established causal link between them.'
    );
  }
  if (event.sections.multiLensDossier?.what_remains_unconfirmed?.length) {
    for (const gap of event.sections.multiLensDossier.what_remains_unconfirmed.slice(0, 1)) {
      if (!confirmationGaps.includes(gap)) confirmationGaps.push(gap);
    }
  } else if (confirmationGaps.length === 0) {
    confirmationGaps.push('Formal institutional follow-through and duration of impact remain unconfirmed.');
  }

  const nextIndicators: string[] = [];
  if (confidenceTier === 'developing_uncorroborated') {
    nextIndicators.push('Primary official filing or independent institutional confirmation.');
  }
  if (isCrudeEvent) {
    nextIndicators.push('Verified crude export loadings, OFAC/ministry notices, or EIA/IEA/OPEC+ balance updates.');
  } else if (isChinaAiEvent) {
    nextIndicators.push('Independent model benchmarks, export-licensing rules, or hyperscaler capex disclosures.');
  } else if (isNasdaqTechEvent) {
    nextIndicators.push('Confirmed corporate capex guidance, SEC filings, or foundry shipment data.');
  } else if (isMonetaryPolicyEvent) {
    nextIndicators.push('Formal statutory/policy enactment, central bank vote minutes, or sovereign yield confirmation.');
  } else {
    nextIndicators.push('Official follow-through or independent second-source corroboration.');
  }

  const provenanceTag =
    confidenceTier === 'developing_uncorroborated'
      ? `Uncorroborated wire (${primarySource?.publisher ?? 'single source'})`
      : confidenceTier === 'primary_single_source'
        ? `Primary official disclosure (${primarySource?.publisher ?? 'issuing institution'})`
        : confidenceTier === 'primary_corroborated'
          ? `Corroborated primary disclosure (${corroboration.distinctPublishers} sources)`
          : `Multi-wire reporting (${corroboration.distinctPublishers} sources)`;

  const verifiedFacts: string[] = scrubStringList([
    whatSpecificallyHappened,
    `Provenance: ${provenanceTag}.`,
    marketDirectionCheck.hasLiveReadings
      ? `Live benchmarks: ${marketDirectionCheck.availableMetrics.slice(0, 4).join(', ')}.`
      : 'Live market direction readings: unavailable in this snapshot.',
  ]);

  let analyticalPossibilities: string[] = [];
  let counterInterpretations: string[] = [];

  if (analysisMode === 'ai_analytical') {
    if (isChinaAiEvent && bestDirect) {
      analyticalPossibilities.push(
        'Analytical possibility: Lower-cost open-weight models could sharpen enterprise inference competition across AI platforms.'
      );
      counterInterpretations.push(
        'Counter-interpretation (two-sided lens): Lower inference cost can expand enterprise AI adoption and total compute demand, supporting infrastructure demand rather than automatically harming US tech.'
      );
    } else if (bestDirect) {
      analyticalPossibilities.push(
        `Analytical possibility: If formal follow-through materializes, impact centers on ${bestDirect.priority.focusTitle} via ${transmissionChannels[0]}.`
      );
      counterInterpretations.push(
        'Counter-interpretation: Preliminary signals or moderate developments may remain contained or be revised before formal implementation.'
      );
    }
    const cf = event.sections.multiLensDossier?.where_it_lands?.counterfactual_two_sided_interpretation;
    if (cf && !counterInterpretations.some((c) => c.includes(cf.slice(0, 30)))) {
      counterInterpretations.push(scrubText(cf));
    }
    analyticalPossibilities = scrubStringList(analyticalPossibilities);
    counterInterpretations = scrubStringList(counterInterpretations);
  }

  const whatHappened = scrubText(
    confidenceTier === 'developing_uncorroborated' &&
      !/^uncorroborated\b/i.test(whatSpecificallyHappened)
      ? `Uncorroborated report: ${whatSpecificallyHappened}`
      : whatSpecificallyHappened
  );

  const whyItMatters = scrubText(
    analysisMode === 'direct_verified_wire'
      ? `Inferred exposure link (rule-based, not source-stated): ${eventSpecificCausalConnection}. Source release logged via Direct Verified Wire without AI consequence commentary.`
      : isChinaAiEvent
        ? `${eventSpecificCausalConnection}. Requires balanced evaluation of both competitive pricing pressure and compute demand expansion.`
        : `${eventSpecificCausalConnection}.`
  );

  const exposure = scrubText(
    exactMonitoredExposure
      ? `${exactMonitoredExposure} · Connection: ${formatConnectionStrengthLabel(connectionStrength)}`
      : `Global Systemic Spillover · Connection: ${formatConnectionStrengthLabel(connectionStrength)}`
  );

  const causalEvidenceChain = buildCausalEvidenceChain({
    event,
    corroboration,
    marketRegime,
    blindSpotMechanism,
    proposedMechanismText: eventSpecificCausalConnection,
  });

  const whatIsNotYetKnown = scrubText(confirmationGaps.slice(0, 2).join(' '));

  const classificationReason =
    classification === 'critical'
      ? `Classified as Critical: meets Prompt Interrupt criteria (severity ${event.globalSignificance}/100, connection ${formatConnectionStrengthLabel(connectionStrength)}).`
      : `Classified as Attention-Worthy (${formatConnectionStrengthLabel(connectionStrength)}): ${exactMonitoredExposure ?? 'monitored basket'} with ${materiality} materiality (${event.globalSignificance}/100) and incomplete confirmation.`;

  return {
    classification,
    qualifyingMatch: true,
    attentionWorthy: classification === 'attention_worthy',
    materiality,
    confidence,
    confidenceTier,
    analysisMode,
    connectionStrength,
    materialityTest,
    independentVerification,
    matchedPrioritySlot,
    matchedExposures: scrubStringList(Array.from(new Set(matchedExposures))),
    transmissionChannels: scrubStringList(transmissionChannels),
    verifiedFacts,
    analyticalPossibilities,
    counterInterpretations,
    confirmationGaps: scrubStringList(confirmationGaps),
    nextIndicators: scrubStringList(nextIndicators),
    whatHappened,
    whyItMatters,
    exposure,
    whatIsNotYetKnown,
    whatRemainsUnconfirmed: whatIsNotYetKnown,
    classificationReason: scrubText(classificationReason),
    causalEvidenceChain,
  };
}

/**
 * Generates an objective, non-prescriptive Relevance section customized to the user's
 * matched priority — or explains why Independent Global Monitoring escalated the event.
 * Never reuses generic boilerplate verbatim across distinct user profiles.
 */
export function generatePersonalizedRelevance(
  event: CentralPoolEvent,
  matchedPriority: UserPriority | null,
  channel: MonitoringChannel,
  matchedKeywords: string[],
  profile?: UserProfile,
  marketRegime?: MarketRegimeSnapshot | null
): string {
  if (profile) {
    const relevance: RelevanceScoreResult = {
      score: matchedPriority ? 75 : 0,
      matchedPrioritySlot: matchedPriority ? matchedPriority.slot : null,
      matchedPriorityTitle: matchedPriority ? matchedPriority.focusTitle : null,
      matchedKeywords,
      channel,
    };
    const blindSpotMechanism =
      channel === MonitoringChannel.GLOBAL ? inferSystemicBlindSpotMechanism(event) : null;
    const escalationBasis: EscalationBasis =
      channel === MonitoringChannel.PERSONAL
        ? 'at_convenience_direct_stake'
        : blindSpotMechanism
          ? 'global_blind_spot_contagion'
          : 'suppressed';
    const escalationExplanation =
      channel === MonitoringChannel.PERSONAL && matchedPriority
        ? `Matched to Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle}).`
        : blindSpotMechanism
          ? `Global Blind Spot escalation justified by systemic mechanism: ${blindSpotMechanism}`
          : 'No direct priority match.';
    return buildProfileTailoredAnalysis({
      event,
      profile,
      relevance,
      escalationBasis,
      escalationExplanation,
      blindSpotMechanism,
      marketRegime,
    }).summaryText;
  }

  const catalystAudit = analyzeEventCatalysts(event);
  if (channel === MonitoringChannel.PERSONAL && matchedPriority) {
    const allowedSleeves = getApplicableMacroSleeves(matchedPriority);
    if (allowedSleeves.length > 0) {
      const sleeveEval = evaluateMacroSleeveStake(event, allowedSleeves);
      const sleeveLabels: Record<MacroSleeveKey, string> = {
        nasdaqTech: 'Sleeve 1 (Nasdaq & Core US Tech)',
        chinaAi: 'Sleeve 2 (China AI & Cross-Border Capital)',
        crudeIranMe: 'Sleeve 3 (Crude Oil & Iran / Middle East)',
        ratesCore: 'Sleeve 4 (Fed / Treasury Yields & Inflation)',
        exogenousShocks: 'Sleeve 4 (Exogenous Cross-Theatre Spillover)',
      };
      const activeSleeves = sleeveEval.matchedSleeves.map((s) => sleeveLabels[s]).join(' + ');
      return scrubText(
        `Matched to Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle}) across ${activeSleeves}. ${catalystAudit.auditNote} Matched watch terms: ${matchedKeywords.slice(0, 6).join(', ')}.`
      );
    }

    const keywordNote =
      matchedKeywords.length > 0
        ? ` Matched watch terms: ${matchedKeywords.slice(0, 4).join(', ')}.`
        : '';
    return scrubText(
      `Matched to Priority 0${matchedPriority.slot} (${matchedPriority.focusTitle} — ${matchedPriority.domain}). ${catalystAudit.auditNote} Exposure context: ${matchedPriority.exposureContext}.${keywordNote}`
    );
  }

  const mechanism = inferSystemicBlindSpotMechanism(event);
  return scrubText(
    mechanism
      ? `Escalated independently by Global Monitoring outside stated priorities (severity ${event.globalSignificance}/100) due to verifiable systemic transmission: ${mechanism}`
      : `Held outside stated priorities: no direct match and no verified systemic transmission channel established.`
  );
}

/**
 * Phase 03 — Central Intelligence Pool Deduplication:
 * Merges incoming developments with existing records when accessionCode, clusterId+dateKey,
 * or high headline token overlap indicates the same underlying event.
 */
export function deduplicateDevelopments(
  incoming: CentralPoolEvent[],
  existingPool: CentralPoolEvent[]
): {
  mergedPool: CentralPoolEvent[];
  addedCount: number;
  deduplicatedCount: number;
} {
  const pool = existingPool.map((item) => ({
    ...item,
    sources: [...item.sources],
    updates: [...item.updates],
    keywords: [...item.keywords],
  }));

  let addedCount = 0;
  let deduplicatedCount = 0;

  for (const candidate of incoming) {
    const candidateTokens = new Set(extractTokens(candidate.headline));

    const existingMatch = pool.find((existing) => {
      if (existing.id === candidate.id || existing.accessionCode === candidate.accessionCode) {
        return true;
      }
      if (existing.clusterId === candidate.clusterId && existing.dateKey === candidate.dateKey) {
        const existingTokens = extractTokens(existing.headline);
        if (existingTokens.length === 0) return false;
        const overlap = existingTokens.filter((t) => candidateTokens.has(t)).length;
        return overlap / Math.max(existingTokens.length, candidateTokens.size) >= 0.45;
      }
      const existingTokens = extractTokens(existing.headline);
      if (existingTokens.length === 0 || candidateTokens.size === 0) return false;
      const overlap = existingTokens.filter((t) => candidateTokens.has(t)).length;
      return overlap / Math.max(existingTokens.length, candidateTokens.size) >= 0.65;
    });

    if (existingMatch) {
      deduplicatedCount += 1;
      existingMatch.deduplicatedCount += Math.max(1, candidate.deduplicatedCount);
      const existingTitles = new Set(
        existingMatch.sources.map((s) => `${s.publisher.toLowerCase()}::${s.title.toLowerCase()}`)
      );
      for (const src of candidate.sources) {
        const key = `${src.publisher.toLowerCase()}::${src.title.toLowerCase()}`;
        if (!existingTitles.has(key)) {
          existingMatch.sources.push(src);
          existingTitles.add(key);
        }
      }
      const isPolicyReversal = POLICY_REVERSAL_PATTERN.test(
        `${candidate.headline} ${candidate.sections.event}`
      );
      const hasPrimarySource = existingMatch.sources.some((s) => s.tier === 'Primary Official');
      existingMatch.verificationLevel = hasPrimarySource
        ? VerificationLevel.PRIMARY_OFFICIAL
        : existingMatch.sources.length >= 2
          ? VerificationLevel.CORROBORATED
          : existingMatch.verificationLevel;

      const candidateNewer =
        new Date(candidate.timestamp).getTime() >= new Date(existingMatch.timestamp).getTime();
      const shouldSupersedeContent =
        isPolicyReversal ||
        candidate.globalSignificance > existingMatch.globalSignificance ||
        candidate.processingTier === 'AI-Synthesized' ||
        (candidateNewer &&
          candidate.headline !== existingMatch.headline &&
          candidate.sources.some((s) => s.tier === 'Primary Official'));

      if (shouldSupersedeContent) {
        existingMatch.headline = candidate.headline;
        existingMatch.sections = candidate.sections;
        existingMatch.domain = candidate.domain;
        existingMatch.region = candidate.region;
        existingMatch.timestamp = candidate.timestamp;
        existingMatch.keywords = Array.from(
          new Set([...existingMatch.keywords, ...candidate.keywords])
        ).slice(0, 12);
        const coords = inferEventCoordinates(existingMatch);
        existingMatch.canonicalDomain = coords.canonicalDomain;
        existingMatch.eventClass = coords.eventClass;
        existingMatch.crossDomainContagion = coords.crossDomainContagion;
        existingMatch.entities = coords.entities;
      }

      if (candidate.globalSignificance > existingMatch.globalSignificance) {
        existingMatch.globalSignificance = candidate.globalSignificance;
      }
      if (candidate.updates.length > 0) {
        const existingUpdateIds = new Set(existingMatch.updates.map((u) => u.id));
        for (const upd of candidate.updates) {
          if (!existingUpdateIds.has(upd.id)) {
            existingMatch.updates.unshift(upd);
          }
        }
      }
    } else {
      pool.unshift({
        ...candidate,
        sources: [...candidate.sources],
        updates: [...candidate.updates],
        keywords: [...candidate.keywords],
      });
      addedCount += 1;
    }
  }

  pool.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    mergedPool: pool,
    addedCount,
    deduplicatedCount,
  };
}

/**
 * Evaluates whether a previously dispatched cluster qualifies for a Material Delta
 * escalation re-alert: severity must jump by >= 15 points AND cross >= 90.
 */
export function qualifiesForMaterialEscalation(
  previousDispatch: UserDispatchRecord | undefined,
  currentSeverity: number
): boolean {
  if (!previousDispatch) return false;
  return (
    currentSeverity - previousDispatch.lastNotifiedSeverity >= MATERIAL_ESCALATION_DELTA &&
    currentSeverity >= PROMPT_INTERRUPT_SEVERITY_THRESHOLD
  );
}

/**
 * Phase 05, 06, 07 — Two-Speed Policy Engine & Strict Distribution Governor:
 * - Lane A (Prompt Interrupt): Direct Stake match + systemic_severity >= 90
 *   (or Critical Alert override when enabled).
 * - Lane B (At Convenience): Direct Stake match below 90, OR max 1/day Blind Spot
 *   (systemic_severity >= 78–90+ outside stated stakes with cross-domain contagion).
 * - Strict stateful daily cap of 2–5 normal reports per user-local day (counting prior same-day dispatches).
 * - Consolidates related same-day events sharing a clusterId (preferring direct-stake matches over irrelevant siblings).
 * - Enforces anti-fatigue cooldown per accession AND per story cluster unless Material Delta escalation occurs.
 */
export function evaluateDistributionPolicy(
  poolEvents: CentralPoolEvent[],
  profile: UserProfile,
  activeDateKey?: string,
  existingDispatches?: Map<string, UserDispatchRecord>,
  marketRegime?: MarketRegimeSnapshot | null
): DistributionResult {
  const dailyCap = clampDailyCap(profile.dailyReportCap);
  const blindSpotLimit = profile.blindSpotAllowance ?? 1;

  const sortedEvents = [...poolEvents].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const eventLocalDateKey = (ev: CentralPoolEvent): string =>
    ev.timestamp ? getLocalDateKey(ev.timestamp, profile.timezone) : ev.dateKey;

  const latestDateKey =
    activeDateKey ??
    (sortedEvents[0]
      ? eventLocalDateKey(sortedEvents[0])
      : getLocalDateKey(new Date().toISOString(), profile.timezone));

  // Build cluster-level cooldown lookup from existing dispatches
  const dispatchesByCluster = new Map<string, UserDispatchRecord>();
  const allPoolAccessions = new Set(sortedEvents.map((e) => e.accessionCode));
  if (existingDispatches) {
    for (const rec of existingDispatches.values()) {
      if (rec.clusterId) {
        const prev = dispatchesByCluster.get(rec.clusterId);
        if (!prev || rec.lastNotifiedSeverity > prev.lastNotifiedSeverity) {
          dispatchesByCluster.set(rec.clusterId, rec);
        }
      }
    }
  }

  const evaluations: Record<string, PoolEvaluation> = {};
  const todayDispatches: PersonalizedBriefing[] = [];
  const archiveDispatches: PersonalizedBriefing[] = [];

  // Group events by user-local calendar day so daily cap and blind-spot allowance honor profile.timezone
  const byDate = new Map<string, CentralPoolEvent[]>();
  for (const event of sortedEvents) {
    const dk = eventLocalDateKey(event);
    const list = byDate.get(dk) ?? [];
    list.push(event);
    byDate.set(dk, list);
  }

  const perDayResults = new Map<
    string,
    {
      dispatches: PersonalizedBriefing[];
      dailyQuotaUsed: number;
      blindSpotUsed: number;
      criticalOverridesIssued: number;
      consolidatedCount: number;
      heldCount: number;
    }
  >();

  for (const [dateKey, dayEvents] of byDate.entries()) {
    const dayDispatches: PersonalizedBriefing[] = [];
    let dayConsolidated = 0;
    let dayHeld = 0;

    // Score each event for this day
    const scored = dayEvents.map((event) => {
      const relevance = scorePersonalRelevance(event, profile.priorities);
      const priorityRank = Math.max(relevance.score, event.globalSignificance);
      const alreadyDispatched = Boolean(existingDispatches?.has(event.accessionCode));
      return { event, relevance, priorityRank, alreadyDispatched };
    });

    const isItemUrgent = (item: (typeof scored)[number]): boolean =>
      item.event.criticalOverride ||
      (item.relevance.channel === MonitoringChannel.PERSONAL &&
        item.event.globalSignificance >= PROMPT_INTERRUPT_SEVERITY_THRESHOLD);

    // Group by clusterId first and pick the best primary per cluster:
    // already-dispatched > direct-stake relevant > urgent > highest priorityRank.
    // This prevents an irrelevant high-severity sibling from hiding a relevant direct-stake event.
    const clustersMap = new Map<string, Array<(typeof scored)[number]>>();
    for (const item of scored) {
      const list = clustersMap.get(item.event.clusterId) ?? [];
      list.push(item);
      clustersMap.set(item.event.clusterId, list);
    }

    const consolidatedRecords: Array<{
      primary: (typeof scored)[number];
      children: CentralPoolEvent[];
    }> = [];

    for (const clusterItems of clustersMap.values()) {
      clusterItems.sort((a, b) => {
        if (a.alreadyDispatched !== b.alreadyDispatched) return a.alreadyDispatched ? -1 : 1;
        const aDirect = a.relevance.channel === MonitoringChannel.PERSONAL;
        const bDirect = b.relevance.channel === MonitoringChannel.PERSONAL;
        if (aDirect !== bDirect) return aDirect ? -1 : 1;
        const aUrg = isItemUrgent(a);
        const bUrg = isItemUrgent(b);
        if (aUrg !== bUrg) return aUrg ? -1 : 1;
        return b.priorityRank - a.priorityRank;
      });

      const [primary, ...rest] = clusterItems;
      const children: CentralPoolEvent[] = [];
      for (const child of rest) {
        children.push(child.event);
        evaluations[child.event.id] = {
          eventId: child.event.id,
          disposition: DistributionDisposition.CONSOLIDATED,
          reason: `Consolidated into ${primary.event.accessionCode} to prevent fragmented reporting on the same developing cluster.`,
          reasonCode: 'CONSOLIDATED_CLUSTER',
          escalationBasis: 'suppressed',
          escalationExplanation: `Consolidated into ${primary.event.accessionCode}.`,
          relevance: child.relevance,
          deliveryLane: 'suppressed',
          consolidatedIntoEventId: primary.event.id,
        };
        dayConsolidated += 1;
      }
      consolidatedRecords.push({ primary, children });
    }

    // Pin already-dispatched same-day items FIRST so newer high-severity arrivals in later sweeps
    // cannot evict already-delivered reports and blow past dailyCap or blindSpotLimit.
    consolidatedRecords.sort((a, b) => {
      if (a.primary.alreadyDispatched !== b.primary.alreadyDispatched) {
        return a.primary.alreadyDispatched ? -1 : 1;
      }
      const aUrgent = isItemUrgent(a.primary);
      const bUrgent = isItemUrgent(b.primary);
      if (aUrgent !== bUrgent) return aUrgent ? -1 : 1;
      return b.primary.priorityRank - a.primary.priorityRank;
    });

    // Account for any same-day dispatches already committed in SQLite that are no longer in dayEvents
    let offPoolNormalCount = 0;
    let offPoolBlindSpotCount = 0;
    if (existingDispatches) {
      const inDayAccessions = new Set(dayEvents.map((e) => e.accessionCode));
      for (const rec of existingDispatches.values()) {
        if (inDayAccessions.has(rec.accessionId) || allPoolAccessions.has(rec.accessionId)) {
          continue;
        }
        if (getLocalDateKey(rec.deliveredAt, profile.timezone) === dateKey) {
          offPoolNormalCount += 1;
          if (rec.track === 'blind_spot') {
            offPoolBlindSpotCount += 1;
          }
        }
      }
    }

    let dayNormalSent = offPoolNormalCount;
    let dayQuotaUsed = offPoolNormalCount;
    let dayBlindSpotUsed = offPoolBlindSpotCount;
    let dayCriticalOverrides = 0;

    for (const record of consolidatedRecords) {
      const { event, relevance } = record.primary;
      const coords = inferEventCoordinates(event);
      const corroboration = calculateCorroborationScore(event.sources, event.deduplicatedCount);
      const corroborationScore =
        corroboration.syndicatedOrRepeated > 0
          ? corroboration.score
          : (event.corroborationScore ?? corroboration.score);
      const isCorroboratedForInterrupt =
        corroborationScore >= 70 || corroboration.originalDisclosures >= 1;
      const isDirectStake =
        relevance.channel === MonitoringChannel.PERSONAL &&
        relevance.score >= PERSONAL_THRESHOLD;
      const hasContagion = event.crossDomainContagion ?? coords.crossDomainContagion;
      const blindSpotMechanism = inferSystemicBlindSpotMechanism(event);
      // Global Blind Spot requires an explicit, verifiable systemic transmission mechanism —
      // a raw severity number alone is NOT a valid blind-spot justification.
      const meetsGlobalBlindSpot =
        !isDirectStake &&
        event.globalSignificance >= GLOBAL_THRESHOLD &&
        blindSpotMechanism !== null &&
        (hasContagion || event.globalSignificance >= 82 || event.criticalOverride);

      const hasSystemicBridge =
        blindSpotMechanism !== null &&
        hasProfileSystemicBridge(event, profile, blindSpotMechanism);
      const isSpecificTier = classifyProfileTier(profile) === 'specific';
      const blindSpotCriticalEligible =
        hasSystemicBridge && (!isSpecificTier || hasContagion);

      const isCritical =
        profile.allowCriticalOverride &&
        isCorroboratedForInterrupt &&
        (event.criticalOverride || event.globalSignificance >= CRITICAL_GLOBAL_THRESHOLD) &&
        (isDirectStake || blindSpotCriticalEligible);

      // Independent Attention-Worthy evaluation (does NOT alter Prompt Interrupt thresholds or caps)
      const preliminaryAttention = assessAttentionWorthyDevelopment({
        event,
        profile,
        relevance,
        isPromptInterrupt: false,
        marketRegime,
      });
      const isAttentionWorthyAdmission =
        !isDirectStake &&
        !meetsGlobalBlindSpot &&
        !isCritical &&
        preliminaryAttention.attentionWorthy &&
        preliminaryAttention.matchedPrioritySlot !== null;

      // Zero-filler rule: hold events that meet neither direct stake, justified global blind-spot, nor Attention-Worthy criteria
      if (!isDirectStake && !meetsGlobalBlindSpot && !isCritical && !isAttentionWorthyAdmission) {
        const missingMechanismNote =
          !isDirectStake && event.globalSignificance >= GLOBAL_THRESHOLD && blindSpotMechanism === null
            ? `Held in Central Pool: severity (${event.globalSignificance}/100) alone does not justify a Global Blind Spot without an established cross-market systemic transmission mechanism.`
            : null;
        const suppressedCode: DecisionAuditReasonCode =
          event.globalSignificance >= MIN_MATERIALITY_FLOOR && relevance.suppressionReasonCode
            ? relevance.suppressionReasonCode
            : 'BELOW_SEVERITY_THRESHOLD';
        const suppressedReason =
          missingMechanismNote ??
          (event.globalSignificance >= MIN_MATERIALITY_FLOOR && relevance.suppressionDetail
            ? relevance.suppressionDetail
            : `Held in Central Pool. Personal relevance (${relevance.score}/100) and Global significance (${event.globalSignificance}/100) did not exceed materiality thresholds.`);

        evaluations[event.id] = {
          eventId: event.id,
          disposition: DistributionDisposition.HELD_BELOW_THRESHOLD,
          reason: suppressedReason,
          reasonCode: suppressedCode,
          escalationBasis: 'suppressed',
          escalationExplanation: suppressedReason,
          deliveryLane: 'suppressed',
          relevance,
          attentionAssessment: preliminaryAttention,
        };
        dayHeld += 1;
        continue;
      }

      // If admitted via Attention-Worthy classification, preserve exact matched exposure metadata for delivery
      const effectiveRelevance: RelevanceScoreResult =
        isAttentionWorthyAdmission && preliminaryAttention.matchedPrioritySlot !== null
          ? {
              ...relevance,
              channel: MonitoringChannel.PERSONAL,
              matchedPrioritySlot: preliminaryAttention.matchedPrioritySlot,
              matchedPriorityTitle:
                profile.priorities.find((p) => p.slot === preliminaryAttention.matchedPrioritySlot)
                  ?.focusTitle ?? relevance.matchedPriorityTitle,
              matchedKeywords:
                relevance.matchedKeywords.length > 0
                  ? relevance.matchedKeywords
                  : preliminaryAttention.matchedExposures.slice(1, 6),
            }
          : relevance;

      const track: DispatchTrack =
        isDirectStake || isAttentionWorthyAdmission ? 'direct_stake' : 'blind_spot';

      // Check both exact accession cooldown AND story-cluster cooldown
      const directPrevDispatch = existingDispatches?.get(event.accessionCode);
      const clusterPrevDispatch =
        !directPrevDispatch && event.clusterId
          ? dispatchesByCluster.get(event.clusterId)
          : undefined;
      const prevDispatch = directPrevDispatch ?? clusterPrevDispatch;
      const escalated = qualifiesForMaterialEscalation(prevDispatch, event.globalSignificance);

      // A brand-new article belonging to an already-dispatched story cluster is suppressed
      // under cluster cooldown unless it satisfies Material Delta escalation (>= +15 into >= 90).
      if (clusterPrevDispatch && !escalated) {
        const cooldownReason = `Suppressed by story-cluster anti-fatigue cooldown: cluster '${event.clusterId}' was already dispatched as ${clusterPrevDispatch.accessionId} (severity ${clusterPrevDispatch.lastNotifiedSeverity}/100) without a >=15pt escalation into >=90.`;
        evaluations[event.id] = {
          eventId: event.id,
          disposition: DistributionDisposition.CONSOLIDATED,
          reason: cooldownReason,
          reasonCode: 'COOLDOWN_ACTIVE',
          escalationBasis: 'suppressed',
          escalationExplanation: cooldownReason,
          deliveryLane: 'suppressed',
          relevance: effectiveRelevance,
          track,
          attentionAssessment: preliminaryAttention,
        };
        dayConsolidated += 1;
        continue;
      }

      // Enforce max blind_spot_allowance per day for non-critical global blind-spot dispatches
      if (
        track === 'blind_spot' &&
        !directPrevDispatch &&
        dayBlindSpotUsed >= blindSpotLimit &&
        !isCritical
      ) {
        const capReason = `Held due to daily Blind Spot allowance (${blindSpotLimit}/day). Preserved in Central Bible for audit continuity.`;
        evaluations[event.id] = {
          eventId: event.id,
          disposition: DistributionDisposition.HELD_QUOTA_REACHED,
          reason: capReason,
          reasonCode: 'BLIND_SPOT_CAP_HIT',
          escalationBasis: 'suppressed',
          escalationExplanation: capReason,
          blindSpotMechanism: blindSpotMechanism ?? undefined,
          deliveryLane: 'suppressed',
          relevance: effectiveRelevance,
          track,
          attentionAssessment: preliminaryAttention,
        };
        dayHeld += 1;
        continue;
      }

      // Two-Speed lane determination:
      // Prompt Interrupt = Direct Stake match + systemic_severity >= 90 + corroborated, OR Critical Alert override.
      // Attention-Worthy admissions NEVER trigger Prompt Interrupt and ALWAYS use the existing at_convenience lane.
      const isPromptInterrupt =
        !isAttentionWorthyAdmission &&
        ((track === 'direct_stake' &&
          event.globalSignificance >= PROMPT_INTERRUPT_SEVERITY_THRESHOLD &&
          isCorroboratedForInterrupt) ||
          isCritical);
      const deliveryLane: DeliveryLane = isPromptInterrupt
        ? 'prompt_interrupt'
        : 'at_convenience';

      const effectiveLane: DeliveryLane = escalated ? 'prompt_interrupt' : deliveryLane;

      const finalAttentionAssessment =
        effectiveLane === 'prompt_interrupt'
          ? assessAttentionWorthyDevelopment({
              event,
              profile,
              relevance: effectiveRelevance,
              isPromptInterrupt: true,
              marketRegime,
            })
          : preliminaryAttention;

      // Explicit Escalation Basis transparency: distinguish direct-stake threshold from systemic severity override
      let escalationBasis: EscalationBasis;
      let escalationExplanation: string;

      if (effectiveLane === 'prompt_interrupt') {
        if (
          track === 'direct_stake' &&
          effectiveRelevance.score >= DIRECT_INTERRUPT_RELEVANCE_THRESHOLD &&
          !isCritical
        ) {
          escalationBasis = 'direct_stake_threshold';
          escalationExplanation = `Escalated to Prompt Interrupt via Direct Stake threshold (personal relevance ${effectiveRelevance.score}/100 >= ${DIRECT_INTERRUPT_RELEVANCE_THRESHOLD} + corroborated severity ${event.globalSignificance}/100 >= ${PROMPT_INTERRUPT_SEVERITY_THRESHOLD}).`;
        } else {
          escalationBasis = 'systemic_severity_override';
          escalationExplanation = `Escalated to Prompt Interrupt via Systemic Severity Override (event severity ${event.globalSignificance}/100 >= ${PROMPT_INTERRUPT_SEVERITY_THRESHOLD} override bar). Personal relevance (${effectiveRelevance.score}/100) did NOT independently satisfy the ${DIRECT_INTERRUPT_RELEVANCE_THRESHOLD}/100 direct-stake interrupt threshold.`;
        }
      } else if (track === 'blind_spot') {
        escalationBasis = 'global_blind_spot_contagion';
        escalationExplanation = `Escalated via Global Blind Spot monitoring (no direct sleeve match; severity ${event.globalSignificance}/100). Qualifying systemic mechanism: ${blindSpotMechanism}`;
      } else if (isAttentionWorthyAdmission) {
        escalationBasis = 'at_convenience_direct_stake';
        escalationExplanation = `Queued for At Convenience digest as an Attention-Worthy Development connected to Priority 0${effectiveRelevance.matchedPrioritySlot} (materiality: ${finalAttentionAssessment.materiality}, severity ${event.globalSignificance}/100).`;
      } else {
        escalationBasis = 'at_convenience_direct_stake';
        escalationExplanation = `Queued for At Convenience digest via Direct Stake Priority 0${effectiveRelevance.matchedPrioritySlot} (relevance ${effectiveRelevance.score}/100, severity ${event.globalSignificance}/100).`;
      }

      let disposition: DistributionDisposition;
      let reason: string;

      if (dayNormalSent < dailyCap || Boolean(directPrevDispatch)) {
        dayNormalSent += 1;
        disposition = isCritical
          ? DistributionDisposition.CRITICAL_OVERRIDE
          : DistributionDisposition.DISPATCHED;
        reason = isAttentionWorthyAdmission
          ? `Routed to At Convenience as Attention-Worthy Development (Priority 0${effectiveRelevance.matchedPrioritySlot}, ${finalAttentionAssessment.materiality} materiality, severity ${event.globalSignificance}/100).`
          : track === 'direct_stake'
            ? `Routed to ${effectiveLane === 'prompt_interrupt' ? 'Prompt Interrupt' : 'At Convenience'} via Direct Stake (Priority 0${effectiveRelevance.matchedPrioritySlot}, relevance ${effectiveRelevance.score}/100, severity ${event.globalSignificance}/100${escalationBasis === 'systemic_severity_override' ? ' — Systemic Severity Override' : ''}).`
            : `Routed as Global Blind Spot (severity ${event.globalSignificance}/100) via verifiable systemic transmission mechanism.`;
        dayQuotaUsed += 1;
        if (track === 'blind_spot') dayBlindSpotUsed += 1;
        if (isCritical) dayCriticalOverrides += 1;
      } else if (isCritical) {
        disposition = DistributionDisposition.CRITICAL_OVERRIDE;
        reason = `Issued as Prompt Interrupt Critical Alert bypassing the ${dailyCap}/day normal ceiling via Systemic Severity Override (${event.globalSignificance}/100).`;
        dayCriticalOverrides += 1;
        if (track === 'blind_spot') dayBlindSpotUsed += 1;
      } else {
        const capReason = `Held due to strict ${dailyCap}-report daily ceiling. Preserved in Central Intelligence Pool for historical continuity.`;
        evaluations[event.id] = {
          eventId: event.id,
          disposition: DistributionDisposition.HELD_QUOTA_REACHED,
          reason: capReason,
          reasonCode: 'DAILY_CEILING_REACHED',
          escalationBasis: 'suppressed',
          escalationExplanation: capReason,
          deliveryLane: 'suppressed',
          relevance: effectiveRelevance,
          track,
          attentionAssessment: finalAttentionAssessment,
        };
        dayHeld += 1;
        continue;
      }

      const isCooldownSuppressed = Boolean(prevDispatch && !escalated);
      const initialDispatchLane: DeliveryLane = prevDispatch?.deliveryLane ?? effectiveLane;

      evaluations[event.id] = {
        eventId: event.id,
        disposition,
        reason: isCooldownSuppressed
          ? `Previously dispatched via ${initialDispatchLane === 'prompt_interrupt' ? 'Prompt Interrupt' : 'At Convenience'} (cooldown active on repeat sweep without >=15pt escalation into >=90).`
          : reason,
        reasonCode: escalated
          ? 'MATERIAL_ESCALATION_DISPATCHED'
          : isCooldownSuppressed
            ? 'COOLDOWN_ACTIVE'
            : effectiveLane === 'prompt_interrupt'
              ? 'PROMPT_INTERRUPT_DISPATCHED'
              : track === 'blind_spot'
                ? 'AT_CONVENIENCE_BLIND_SPOT'
                : isAttentionWorthyAdmission
                  ? 'AT_CONVENIENCE_ATTENTION_WORTHY'
                  : 'AT_CONVENIENCE_DIRECT_STAKE',
        escalationBasis,
        escalationExplanation,
        ...(track === 'blind_spot' && blindSpotMechanism ? { blindSpotMechanism } : {}),
        relevance: effectiveRelevance,
        deliveryLane: isCooldownSuppressed ? 'suppressed' : effectiveLane,
        initialDispatchLane,
        cooldownSuppressedOnRepeat: isCooldownSuppressed,
        track,
        attentionAssessment: finalAttentionAssessment,
      };

      const tailoredAnalysis = buildProfileTailoredAnalysis({
        event,
        profile,
        relevance: effectiveRelevance,
        escalationBasis,
        escalationExplanation,
        blindSpotMechanism: track === 'blind_spot' ? blindSpotMechanism : undefined,
        marketRegime,
      });

      dayDispatches.push({
        id: `briefing-${event.id}`,
        event,
        channel: effectiveRelevance.channel,
        disposition,
        deliveryLane: effectiveLane,
        track,
        escalationBasis,
        escalationExplanation,
        ...(track === 'blind_spot' && blindSpotMechanism ? { blindSpotMechanism } : {}),
        matchedPrioritySlot: effectiveRelevance.matchedPrioritySlot,
        matchedPriorityTitle: effectiveRelevance.matchedPriorityTitle,
        personalRelevanceScore: effectiveRelevance.score,
        personalizedRelevanceText: tailoredAnalysis.summaryText,
        tailoredAnalysis,
        attentionAssessment: finalAttentionAssessment,
        consolidatedEvents: record.children,
        dispatchedAt: prevDispatch?.deliveredAt ?? event.timestamp,
        alertCount: prevDispatch?.alertCount ?? 1,
        lastNotifiedSeverity: prevDispatch?.lastNotifiedSeverity ?? event.globalSignificance,
        escalated,
        convenienceWindow: profile.convenienceWindow ?? '08:00',
        timezone: profile.timezone ?? 'Asia/Karachi',
      });
    }

    perDayResults.set(dateKey, {
      dispatches: dayDispatches,
      dailyQuotaUsed: dayQuotaUsed,
      blindSpotUsed: dayBlindSpotUsed,
      criticalOverridesIssued: dayCriticalOverrides,
      consolidatedCount: dayConsolidated,
      heldCount: dayHeld,
    });
  }

  // When no explicit activeDateKey is supplied, surface the most recent date that has
  // qualifying dispatches so quiet weekend dates do not open to an empty screen.
  const latestActiveDateWithDispatches = Array.from(perDayResults.entries()).find(
    ([, stats]) => stats.dispatches.length > 0
  )?.[0];
  const resolvedDateKey = activeDateKey ?? latestActiveDateWithDispatches ?? latestDateKey;

  const activeStats = perDayResults.get(resolvedDateKey);
  const dailyQuotaUsed = activeStats?.dailyQuotaUsed ?? 0;
  const blindSpotUsed = activeStats?.blindSpotUsed ?? 0;
  const criticalOverridesIssued = activeStats?.criticalOverridesIssued ?? 0;
  const consolidatedCount = activeStats?.consolidatedCount ?? 0;
  const heldCount = activeStats?.heldCount ?? 0;

  const attachTemporalAndChain = (b: PersonalizedBriefing): PersonalizedBriefing => {
    const evDateKey = eventLocalDateKey(b.event);
    const evMs = Date.parse(`${evDateKey}T12:00:00Z`);
    const actMs = Date.parse(`${resolvedDateKey}T12:00:00Z`);
    const ageDaysFromActive =
      Number.isFinite(evMs) && Number.isFinite(actMs)
        ? Math.max(0, Math.round((actMs - evMs) / 86_400_000))
        : 0;
    const wireDir = b.event.sections?.directWireFallback?.active_market_direction;
    const hasIngestionTape = Boolean(
      wireDir &&
        [
          wireDir.nasdaq_1d_pct,
          wireDir.nasdaq_7d_pct,
          wireDir.brent_1d_pct,
          wireDir.brent_7d_pct,
          wireDir.us10y_yield,
          wireDir.dxy,
          wireDir.vix,
        ].some((v) => typeof v === 'number' && Number.isFinite(v))
    );
    const isHistoricalReference =
      ageDaysFromActive > 0 || (b.event.origin === 'archive' && ageDaysFromActive >= 1);
    const hasLiveReadings = marketRegime
      ? inspectMarketDirectionCoverage(marketRegime).hasLiveReadings
      : false;
    const temporalContext: TemporalContextInfo = {
      eventDateKey: evDateKey,
      activeDateKey: resolvedDateKey,
      ageDaysFromActive,
      isHistoricalReference,
      marketTapeSource: hasIngestionTape
        ? 'ingestion_snapshot'
        : ageDaysFromActive === 0 && hasLiveReadings
          ? 'live_reference_only'
          : 'uncaptured',
    };
    return {
      ...b,
      temporalContext,
      causalEvidenceChain:
        b.causalEvidenceChain ??
        b.tailoredAnalysis?.causalEvidenceChain ??
        b.attentionAssessment?.causalEvidenceChain,
    };
  };

  for (const [dateKey, stats] of perDayResults.entries()) {
    const enrichedDispatches = stats.dispatches.map(attachTemporalAndChain);
    if (dateKey === resolvedDateKey) {
      todayDispatches.push(...enrichedDispatches);
    } else {
      archiveDispatches.push(...enrichedDispatches);
    }
  }

  const promptInterrupts = todayDispatches.filter((b) => b.deliveryLane === 'prompt_interrupt');
  const atConvenienceDispatches = todayDispatches.filter(
    (b) => b.deliveryLane !== 'prompt_interrupt'
  );
  const blindSpotDispatches = todayDispatches.filter((b) => b.track === 'blind_spot');
  const attentionWorthyDispatches = todayDispatches.filter(
    (b) => b.attentionAssessment?.attentionWorthy
  );

  // Collect & compute per-persona ripple alerts and opportunity alerts
  const allRippleAlerts: RippleAlert[] = [];
  const allOpportunityAlerts: OpportunityAlert[] = [];
  const profileSectors = getProfileSectors(profile);

  const addRipple = (alert: RippleAlert, src?: CentralPoolEvent) => {
    const tagged: RippleAlert = src
      ? {
          ...alert,
          sourceEventId: alert.sourceEventId ?? src.id,
          sourceAccession: alert.sourceAccession ?? src.accessionCode,
        }
      : alert;
    if (
      !allRippleAlerts.some(
        (a) =>
          a.path.join('→') === tagged.path.join('→') &&
          a.targetSector === tagged.targetSector &&
          a.sourceAccession === tagged.sourceAccession
      )
    ) {
      allRippleAlerts.push(tagged);
    }
  };
  const addOpportunity = (alert: OpportunityAlert) => {
    if (!allOpportunityAlerts.some((a) => a.sector === alert.sector && a.opportunityType === alert.opportunityType)) {
      allOpportunityAlerts.push(alert);
    }
  };

  for (const briefing of todayDispatches) {
    if (briefing.event.rippleAlerts) {
      briefing.event.rippleAlerts.forEach((a) => addRipple(a, briefing.event));
    }
    if (briefing.event.opportunityAlerts) {
      briefing.event.opportunityAlerts.forEach(addOpportunity);
    }
    if (profileSectors.length > 0) {
      analyzeRipples(briefing.event, profileSectors, 3, marketRegime).forEach((a) => addRipple(a, briefing.event));
      detectOpportunities(briefing.event, profileSectors).forEach(addOpportunity);
    }
  }

  // Also check top recent pool events for cross-domain ripple/opportunity transmission
  for (const event of poolEvents.slice(0, 20)) {
    if (event.rippleAlerts && event.rippleAlerts.length > 0) {
      event.rippleAlerts.forEach((a) => addRipple(a, event));
    }
    if (event.opportunityAlerts && event.opportunityAlerts.length > 0) {
      event.opportunityAlerts.forEach(addOpportunity);
    }
    if (profileSectors.length > 0 && event.globalSignificance >= 65) {
      analyzeRipples(event, profileSectors, 3, marketRegime).forEach((a) => addRipple(a, event));
      detectOpportunities(event, profileSectors).forEach(addOpportunity);
    }
  }

  return {
    todayDispatches,
    archiveDispatches,
    promptInterrupts,
    atConvenienceDispatches,
    blindSpotDispatches,
    attentionWorthyDispatches,
    rippleAlerts: allRippleAlerts,
    opportunityAlerts: allOpportunityAlerts,
    evaluations,
    dailyQuotaUsed,
    dailyQuotaCap: dailyCap,
    blindSpotUsed,
    criticalOverridesIssued,
    consolidatedCount,
    heldCount,
  };
}

/**
 * Validates that a generated, wire-fallback, or archived intelligence report adheres to
 * Guardian Angel's structural standards and strict non-advisory reporting rules.
 */
export function validateReportCompliance(sections: ReportSections): ComplianceCheckResult {
  const missingSections: string[] = [];
  const advisoryViolations: string[] = [];

  if (sections.directWireFallback) {
    // Direct Verified Wire fallback mode: strictly verified facts, source provenance,
    // active market direction metrics, matched basket tags, and zero canned consequence prose.
    const wire = sections.directWireFallback;
    if (!sections.event?.trim() || !wire.verified_facts?.length) {
      missingSections.push('Event (Verified Facts)');
    }
    if (!sections.verification?.trim() || !wire.source_name?.trim()) {
      missingSections.push('Verification (Source Provenance)');
    }
    if (!wire.active_market_direction?.regime_tag?.trim()) {
      missingSections.push('Active Market Direction');
    }
    if (!sections.uncertainty?.trim() || !/boundary notice:/i.test(sections.uncertainty)) {
      missingSections.push('Uncertainty (Boundary Notice)');
    }
  } else {
    if (!sections.event?.trim()) missingSections.push('Event');
    if (!sections.verification?.trim()) missingSections.push('Verification');
    if (!sections.context?.trim()) missingSections.push('Context');
    if (!sections.relevance?.trim()) missingSections.push('Relevance');
    if (
      !sections.implications ||
      !sections.implications.neutralSummary?.trim() ||
      sections.implications.positive.length === 0 ||
      sections.implications.negative.length === 0
    ) {
      missingSections.push('Implications');
    }
    if (!sections.historicalContext?.trim()) missingSections.push('Historical context');
    if (!sections.uncertainty?.trim()) missingSections.push('Uncertainty');
  }

  if (sections.multiLensDossier) {
    const mlCheck = validateMultiLensDossierCompliance(sections.multiLensDossier);
    for (const m of mlCheck.missingSections) {
      if (!missingSections.includes(m)) missingSections.push(m);
    }
    for (const v of mlCheck.advisoryViolations) {
      if (!advisoryViolations.includes(v)) advisoryViolations.push(v);
    }
  }

  const fullText = [
    sections.event,
    sections.verification,
    sections.context,
    sections.relevance,
    sections.implications?.neutralSummary ?? '',
    ...(sections.implications?.positive ?? []),
    ...(sections.implications?.negative ?? []),
    sections.historicalContext,
    sections.uncertainty,
    ...(sections.directWireFallback?.verified_facts ?? []),
    ...(sections.directWireFallback?.matched_basket_tags ?? []),
  ].join(' ');

  for (const check of PROHIBITED_ADVISORY_PATTERNS) {
    check.regex.lastIndex = 0;
    if (check.regex.test(fullText) && !advisoryViolations.includes(check.label)) {
      advisoryViolations.push(check.label);
    }
  }

  return {
    valid: missingSections.length === 0 && advisoryViolations.length === 0,
    missingSections,
    advisoryViolations,
  };
}

/**
 * Pure comparative evaluator for the Central Pool Live 3-User Broad vs. Specific Comparison Panel.
 * Evaluates all supplied SQLite profiles independently against the exact same Central Bible snapshot.
 */
export function buildPoolComparisonMatrix(
  poolEvents: CentralPoolEvent[],
  profiles: UserProfile[],
  activeDateKey?: string,
  marketRegime?: MarketRegimeSnapshot | null
): PoolComparisonMatrix {
  const orderedProfiles = [...profiles].sort((a, b) => {
    const order = ['user_markets', 'user_nasdaq_crude', 'user_pk_politics'];
    const idxA = order.indexOf(a.id);
    const idxB = order.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.id.localeCompare(b.id);
  });

  const distributionsByProfile = orderedProfiles.map((profile) => {
    const tier = classifyProfileTier(profile);
    const dist = evaluateDistributionPolicy(poolEvents, profile, activeDateKey, undefined, marketRegime);
    const dispatchByEventId = new Map<string, PersonalizedBriefing>();
    for (const d of [...dist.todayDispatches, ...dist.archiveDispatches]) {
      dispatchByEventId.set(d.event.id, d);
    }
    return { profile, tier, dist, dispatchByEventId };
  });

  const totalEvents = poolEvents.length;

  const summaries: ProfilePoolSelectivitySummary[] = distributionsByProfile.map(
    ({ profile, tier, dist }) => {
      const allEvals = Object.values(dist.evaluations);
      const directMatchedCount = allEvals.filter(
        (ev) => ev.relevance.matchedPrioritySlot !== null
      ).length;
      const matchRatePct =
        totalEvents > 0 ? Math.round((directMatchedCount / totalEvents) * 100) : 0;

      const allDispatches = [...dist.todayDispatches, ...dist.archiveDispatches];
      const promptInterruptsCount = allDispatches.filter(
        (b) => b.deliveryLane === 'prompt_interrupt'
      ).length;
      const atConvenienceCount = allDispatches.filter(
        (b) => b.deliveryLane !== 'prompt_interrupt'
      ).length;
      const blindSpotsCount = allDispatches.filter((b) => b.track === 'blind_spot').length;
      const heldByCapCount = allEvals.filter(
        (ev) => ev.disposition === DistributionDisposition.HELD_QUOTA_REACHED
      ).length;
      const suppressedNoiseCount = allEvals.filter(
        (ev) => ev.disposition === DistributionDisposition.HELD_BELOW_THRESHOLD
      ).length;
      const consolidatedCount = allEvals.filter(
        (ev) => ev.disposition === DistributionDisposition.CONSOLIDATED
      ).length;
      const attentionWorthyCount = allEvals.filter(
        (ev) => ev.attentionAssessment?.attentionWorthy
      ).length;

      return {
        profileId: profile.id,
        displayName: profile.displayName ?? profile.id,
        shortLabel: profile.shortLabel ?? profile.displayName ?? profile.id,
        roleSummary: profile.roleSummary ?? '',
        tier,
        totalEvents,
        directMatchedCount,
        matchRatePct,
        activeDayQuotaUsed: dist.dailyQuotaUsed,
        dailyQuotaCap: dist.dailyQuotaCap,
        promptInterruptsCount,
        atConvenienceCount,
        attentionWorthyCount,
        blindSpotsCount,
        heldByCapCount,
        suppressedNoiseCount,
        consolidatedCount,
      };
    }
  );

  const sortedEvents = [...poolEvents].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const rows: EventComparisonRow[] = sortedEvents.map((event) => {
    const cells: EventProfileComparisonCell[] = distributionsByProfile.map(
      ({ profile, tier, dist, dispatchByEventId }) => {
        const evalEntry = dist.evaluations[event.id];
        const dispatchEntry = dispatchByEventId.get(event.id);
        const relevance = evalEntry?.relevance ?? scorePersonalRelevance(event, profile.priorities);
        const disposition = evalEntry?.disposition ?? DistributionDisposition.HELD_BELOW_THRESHOLD;
        const isDispatched =
          disposition === DistributionDisposition.DISPATCHED ||
          disposition === DistributionDisposition.CRITICAL_OVERRIDE;

        const escalationBasis: EscalationBasis = evalEntry?.escalationBasis ?? 'suppressed';
        const escalationExplanation =
          evalEntry?.escalationExplanation ?? evalEntry?.reason ?? 'Held in Central Pool.';

        const attentionAssessment =
          dispatchEntry?.attentionAssessment ??
          evalEntry?.attentionAssessment ??
          assessAttentionWorthyDevelopment({
            event,
            profile,
            relevance,
            isPromptInterrupt: evalEntry?.deliveryLane === 'prompt_interrupt',
            marketRegime,
          });

        // Do NOT generate a personalised impact dossier for suppressed events with no material connection
        const shouldSuppressDossier =
          !isDispatched &&
          escalationBasis === 'suppressed' &&
          attentionAssessment.connectionStrength === 'no_material_connection';

        const tailoredAnalysis = shouldSuppressDossier
          ? undefined
          : dispatchEntry?.tailoredAnalysis ??
            buildProfileTailoredAnalysis({
              event,
              profile,
              relevance,
              escalationBasis,
              escalationExplanation,
              blindSpotMechanism: evalEntry?.blindSpotMechanism,
              marketRegime,
            });

        return {
          profileId: profile.id,
          shortLabel: profile.shortLabel ?? profile.displayName ?? profile.id,
          displayName: profile.displayName ?? profile.id,
          tier,
          disposition,
          deliveryLane: evalEntry?.deliveryLane ?? 'suppressed',
          track: evalEntry?.track,
          reasonCode: evalEntry?.reasonCode ?? 'BELOW_SEVERITY_THRESHOLD',
          reason:
            attentionAssessment.suppressedInternalReason ??
            evalEntry?.reason ??
            'Held in Central Pool.',
          escalationBasis,
          escalationExplanation,
          relevanceScore: relevance.score,
          matchedPrioritySlot: relevance.matchedPrioritySlot,
          matchedPriorityTitle: relevance.matchedPriorityTitle,
          matchedKeywords: relevance.matchedKeywords,
          suppressionDetail: relevance.suppressionDetail,
          personalizedRelevanceText:
            tailoredAnalysis?.summaryText ??
            attentionAssessment.suppressedInternalReason ??
            evalEntry?.reason ??
            'Held in Central Pool.',
          tailoredAnalysis,
          attentionAssessment,
          isDispatched,
        };
      }
    );

    const broadMatched = cells.some((c) => c.tier === 'broad' && c.matchedPrioritySlot !== null);
    const specificMatched = cells.some(
      (c) => c.tier === 'specific' && c.matchedPrioritySlot !== null
    );
    const distinctOutcomes = new Set(
      cells.map(
        (c) =>
          `${c.deliveryLane}:${c.track ?? 'none'}:${c.matchedPrioritySlot !== null ? 'direct' : 'non_direct'}`
      )
    );

    return {
      event,
      cells,
      isDivergent: distinctOutcomes.size > 1,
      matchedByBroadOnly: broadMatched && !specificMatched,
      matchedBySpecific: specificMatched,
    };
  });

  return {
    summaries,
    rows,
    divergentCount: rows.filter((r) => r.isDivergent).length,
    broadOnlyCount: rows.filter((r) => r.matchedByBroadOnly).length,
    specificMatchCount: rows.filter((r) => r.matchedBySpecific).length,
  };
}
