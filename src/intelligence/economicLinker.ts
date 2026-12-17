import {
  CentralPoolEvent,
  EconomicEventLink,
  EconomicLinkType,
  MarketContextSnapshot,
} from './types';
import { classifyEventArchetypes } from './archetypeEngine';
import { inferDomainFromEvent, TRANSMISSION_GRAPH } from './rippleAnalysis';
import {
  evaluateMarketConfirmation,
  hasWordPhrase,
  selectPrimaryDirectSymbols,
} from './marketConfirmation';
import { stripNegatedAbsenceClauses } from './engine';
import { matchScheduledCatalyst } from '../config/macroCalendar';

interface ArchetypeTransmissionRule {
  fromArchetypes: string[];
  toArchetypes: string[];
  linkType: EconomicLinkType;
  transmissionPath: string;
  baseConfidence: number;
  rationale: string;
}

/**
 * Curated institutional economic transmission pairs between distinct canonical archetypes.
 * Each rule represents an empirically established macroeconomic/financial channel (not a generic topic match).
 */
const ARCHETYPE_TRANSMISSION_RULES: ArchetypeTransmissionRule[] = [
  {
    fromArchetypes: ['MACRO.INFLATION.US_CORE_CPI_SURPRISE', 'MACRO.LABOR.US_NFP_SURPRISE', 'MACRO.GROWTH.US_ISM_PMI_SHOCK'],
    toArchetypes: ['MACRO.CB.FED_HAWKISH_SURPRISE', 'MACRO.CB.FED_DOVISH_PIVOT'],
    linkType: 'policy_response',
    transmissionPath: 'macro_data → fed_policy',
    baseConfidence: 0.84,
    rationale: 'Macro data surprise feeds directly into the Federal Reserve policy reaction function and rate path.',
  },
  {
    fromArchetypes: ['MACRO.INFLATION.US_CORE_CPI_SURPRISE', 'MACRO.CB.FED_HAWKISH_SURPRISE', 'MACRO.CB.FED_DOVISH_PIVOT'],
    toArchetypes: [
      'FX.DXY.DOLLAR_FUNDING_SQUEEZE',
      'FX.BOJ.CARRY_UNWIND',
      'FX.ECB_FED.RATE_SPREAD_SHIFT',
      'FX.EM.SOVEREIGN_DEVALUATION_IMF',
      'PK.MACRO.IMF_SBP_POLICY',
      'COMM.GOLD.REAL_YIELD_DIVERGENCE',
    ],
    linkType: 'macro_to_fx_rates_transmission',
    transmissionPath: 'us_rates → fx_and_real_yields',
    baseConfidence: 0.78,
    rationale: 'US policy-rate and yield repricing transmits into dollar funding spreads, G10/EM FX pairs, and TIPS real yields.',
  },
  {
    fromArchetypes: ['FX.BOJ.CARRY_UNWIND'],
    toArchetypes: ['MKT.VOL.VIX_SPIKE_GAMMA_UNWIND', 'MICRO.SEMIS.AI_CAPEX_REVISION', 'CRYPTO.REG.ETF_CUSTODY_LIQUIDITY'],
    linkType: 'macro_to_fx_rates_transmission',
    transmissionPath: 'yen_carry → global_risk_assets',
    baseConfidence: 0.72,
    rationale: 'Yen carry-trade deleveraging transmits via cross-border funding into volatility-control and high-beta assets.',
  },
  {
    fromArchetypes: ['COMM.ENERGY.HORMUZ_CHOKEPOINT', 'COMM.ENERGY.OPEC_SUPPLY_SHOCK', 'COMM.ENERGY.EIA_INVENTORY_SURPRISE'],
    toArchetypes: ['PK.ENERGY.OGRA_FUEL_TARIFF', 'MACRO.INFLATION.US_CORE_CPI_SURPRISE', 'PK.MACRO.IMF_SBP_POLICY'],
    linkType: 'commodity_to_downstream_pass_through',
    transmissionPath: 'crude_energy → fuel_and_inflation',
    baseConfidence: 0.82,
    rationale: 'Physical crude supply/chokepoint shifts pass through to refined fuel tariffs (OGRA/diesel), energy import bills, and headline CPI.',
  },
  {
    fromArchetypes: ['COMM.ENERGY.LNG_GAS_SUPPLY_SHOCK'],
    toArchetypes: ['FX.ECB_FED.RATE_SPREAD_SHIFT', 'PK.ENERGY.OGRA_FUEL_TARIFF', 'MACRO.INFLATION.US_CORE_CPI_SURPRISE'],
    linkType: 'commodity_to_downstream_pass_through',
    transmissionPath: 'lng_gas → power_and_inflation',
    baseConfidence: 0.76,
    rationale: 'LNG and natural gas supply shocks transmit into industrial power costs, European/Asian terms of trade, and CPI.',
  },
  {
    fromArchetypes: ['TRADE.TARIFF.ESCALATION_OR_REVERSAL', 'GEO.SANCTIONS.SECONDARY_FINANCIAL'],
    toArchetypes: [
      'MICRO.SEMIS.US_EXPORT_CONTROL',
      'FX.ECB_FED.RATE_SPREAD_SHIFT',
      'COMM.METALS.CHINA_COPPER_STIMULUS',
      'MACRO.INFLATION.US_CORE_CPI_SURPRISE',
    ],
    linkType: 'cited_follow_on',
    transmissionPath: 'trade_sanctions → supply_chain_and_fx',
    baseConfidence: 0.74,
    rationale: 'Tariff and secondary-sanction adjustments propagate into export-control compliance, cross-border FX, and goods inflation.',
  },
  {
    fromArchetypes: ['MICRO.BANKS.CREDIT_STRESS_NIM', 'MKT.CREDIT.HY_SPREAD_DEFAULT_WAVE', 'MACRO.LIQUIDITY.SOVEREIGN_STRESS'],
    toArchetypes: ['MACRO.CB.FED_DOVISH_PIVOT', 'FX.DXY.DOLLAR_FUNDING_SQUEEZE', 'MKT.VOL.VIX_SPIKE_GAMMA_UNWIND'],
    linkType: 'policy_response',
    transmissionPath: 'credit_stress → liquidity_and_policy',
    baseConfidence: 0.8,
    rationale: 'Credit and sovereign funding stress drives central-bank liquidity expectations, dollar funding spreads, and equity volatility.',
  },
  {
    fromArchetypes: ['MACRO.CB.PBOC_CHINA_EASING'],
    toArchetypes: ['COMM.METALS.CHINA_COPPER_STIMULUS', 'COMM.ENERGY.OPEC_SUPPLY_SHOCK'],
    linkType: 'macro_to_fx_rates_transmission',
    transmissionPath: 'china_policy → industrial_commodities',
    baseConfidence: 0.75,
    rationale: 'Chinese monetary/fiscal easing transmits into industrial metals (copper) and global energy demand expectations.',
  },
  {
    fromArchetypes: ['MICRO.SEMIS.US_EXPORT_CONTROL', 'MICRO.SEMIS.FOUNDRY_TAIWAN_SUPPLY'],
    toArchetypes: ['MICRO.SEMIS.AI_CAPEX_REVISION', 'MICRO.EQUITY.MEGACAP_EARNINGS_SURPRISE'],
    linkType: 'commodity_to_downstream_pass_through',
    transmissionPath: 'semis_supply → hyperscaler_capex',
    baseConfidence: 0.76,
    rationale: 'Semiconductor export controls and foundry constraints flow directly into hyperscaler AI capex and mega-cap revenue guidance.',
  },
  {
    fromArchetypes: ['PK.MACRO.IMF_SBP_POLICY'],
    toArchetypes: ['PK.ENERGY.OGRA_FUEL_TARIFF', 'PK.EQUITY.CPEC_PRIVATIZATION_DEBT'],
    linkType: 'policy_response',
    transmissionPath: 'pk_imf_sbp → domestic_tariffs_and_equities',
    baseConfidence: 0.8,
    rationale: 'IMF program conditions and SBP policy-rate posture transmit directly into petroleum levies, energy tariffs, and KSE-100 liquidity.',
  },
];

/**
 * High-specificity economic anchors whose explicit presence in BOTH Event A and Event B
 * evidences a concrete textual/catalyst bridge (never generic words like "market" or "economy").
 */
const SPECIFIC_ECONOMIC_ANCHORS = [
  'federal reserve', 'fomc', 'powell', 'us10y', 'treasury yield', 'treasury auction',
  'core cpi', 'cpi', 'core pce', 'pce', 'nonfarm payrolls', 'payrolls', 'unemployment',
  'ecb', 'lagarde', 'eurozone', 'bund', 'eur/usd', 'eurusd',
  'bank of japan', 'boj', 'ueda', 'jgb', 'usd/jpy', 'usdjpy', 'yen carry',
  'bank of england', 'boe', 'gilt',
  'pboc', 'china stimulus', 'china pmi',
  'sbp', 'state bank of pakistan', 'imf', 'ogra', 'pkr', 'usd/pkr', 'kibor', 'kse-100', 'cpec',
  'brent', 'wti', 'crude', 'opec', 'opec+', 'strait of hormuz', 'hormuz', 'bab el-mandeb', 'red sea', 'lng', 'eia',
  'gold', 'bullion', 'real yield', 'tips', 'copper', 'lme',
  'tariff', 'tariffs', 'export control', 'export controls', 'ofac', 'sanctions',
  'nvidia', 'nvda', 'tsmc', 'asml', 'broadcom', 'semiconductor', 'hyperscaler', 'data center',
  'jpmorgan', 'basel', 'credit spread', 'high yield', 'deposit run', 'sovereign debt',
  'bitcoin', 'btc', 'spot etf', 'stablecoin', 'dxy', 'sofr', 'repo',
];

const GENERIC_FALLBACK_SYMBOLS = new Set(['SPX', 'DXY']);

const DOMAIN_PRECEDENCE: Record<string, number> = {
  geopolitics: 1,
  trade: 2,
  rates: 3,
  commodities: 4,
  shipping: 5,
  regulatory: 5,
  fx: 6,
  credit: 7,
  equities: 8,
  crypto: 8,
};

export interface EconomicLinkResult {
  links: EconomicEventLink[];
  connectedIdsByEventId: Map<string, string[]>;
  linksByEventId: Map<string, EconomicEventLink[]>;
}

function getCleanEventText(event: CentralPoolEvent): string {
  return stripNegatedAbsenceClauses(
    [
      event.headline,
      event.sections?.event ?? '',
      event.sections?.directWireFallback ? '' : (event.sections?.context ?? ''),
      ...(event.keywords ?? []),
    ].join(' ')
  );
}

function extractAnchors(cleanText: string): string[] {
  const hits: string[] = [];
  for (const anchor of SPECIFIC_ECONOMIC_ANCHORS) {
    if (hasWordPhrase(cleanText, anchor)) {
      hits.push(anchor);
    }
  }
  return hits;
}

function isPreviewOnlyEvent(event: CentralPoolEvent): boolean {
  const cal = matchScheduledCatalyst(`${event.headline} ${event.sections?.event ?? ''}`);
  return cal.releasePhase === 'preview_or_consensus';
}

/**
 * Deterministic Post-Ingestion Cross-Event Economic Linker.
 *
 * Links distinct canonical events (A -> B) within a rolling window (default 72h) ONLY when:
 * 1. They belong to different story clusters (duplicates/corroborations stay consolidated, not linked).
 * 2. Temporal order is preserved (A precedes B within maxWindowHours; ties broken by causal precedence).
 * 3. A verified macroeconomic/financial channel connects them:
 *    - Curated archetype transmission rule (e.g. US CPI -> Fed Policy -> DXY/FX/EM; OPEC/Hormuz -> OGRA/CPI), OR
 *    - Valid TRANSMISSION_GRAPH edge + explicit high-specificity anchor citation in B, OR
 *    - Shared non-generic primary market benchmark with confirmed >= 1.25σ repricing within 24h.
 *
 * Never fabricates links between unrelated headlines.
 */
export function linkConnectedEconomicEvents(
  events: CentralPoolEvent[],
  options?: {
    maxWindowHours?: number;
    maxLinksPerEvent?: number;
    minConfidence?: number;
    marketContext?: MarketContextSnapshot | null;
  }
): EconomicLinkResult {
  const maxWindowHours = options?.maxWindowHours ?? 72;
  const maxLinksPerEvent = options?.maxLinksPerEvent ?? 3;
  const minConfidence = options?.minConfidence ?? 0.58;
  const marketContext = options?.marketContext ?? null;

  const connectedIdsByEventId = new Map<string, string[]>();
  const linksByEventId = new Map<string, EconomicEventLink[]>();

  if (events.length < 2) {
    return { links: [], connectedIdsByEventId, linksByEventId };
  }

  // Precompute metadata once per event (O(N))
  const meta = events.map((ev) => {
    const cleanText = getCleanEventText(ev);
    const tsMs = new Date(ev.timestamp).getTime();
    const archetypes = classifyEventArchetypes(ev);
    const archCodeSet = new Set(archetypes.map((m) => m.archetype.code));
    const archTopScore = archetypes[0]?.matchScore ?? 0;
    const domain = inferDomainFromEvent(ev);
    const anchors = extractAnchors(cleanText);
    const anchorSet = new Set(anchors);
    const primarySyms = selectPrimaryDirectSymbols(ev);
    const confirmation = marketContext ? evaluateMarketConfirmation(ev, marketContext) : null;
    const previewOnly = isPreviewOnlyEvent(ev);
    return {
      ev,
      cleanText,
      tsMs: Number.isFinite(tsMs) ? tsMs : 0,
      archCodeSet,
      archTopScore,
      domain,
      anchors,
      anchorSet,
      primarySyms,
      confirmation,
      previewOnly,
    };
  });

  const candidateLinks: EconomicEventLink[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < meta.length; i++) {
    const a = meta[i];
    if (a.previewOnly) continue;

    for (let j = 0; j < meta.length; j++) {
      if (i === j) continue;
      const b = meta[j];
      if (b.previewOnly) continue;

      // Never link same event or same story cluster
      if (a.ev.id === b.ev.id || a.ev.accessionCode === b.ev.accessionCode) continue;
      if (a.ev.clusterId && b.ev.clusterId && a.ev.clusterId === b.ev.clusterId) continue;

      const deltaMs = b.tsMs - a.tsMs;
      if (deltaMs < 0) continue; // Strict temporal precedence: A must not occur after B
      const lagHours = Number((deltaMs / (60 * 60 * 1000)).toFixed(1));
      if (lagHours > maxWindowHours) continue;

      // Break exact timestamp ties deterministically using causal domain precedence (then id)
      if (deltaMs === 0) {
        const precA = DOMAIN_PRECEDENCE[a.domain] ?? 9;
        const precB = DOMAIN_PRECEDENCE[b.domain] ?? 9;
        if (precA > precB) continue;
        if (precA === precB && a.ev.id > b.ev.id) continue;
      }

      const pairKey = `${a.ev.id}->${b.ev.id}`;
      const reversePairKey = `${b.ev.id}->${a.ev.id}`;
      if (seenPairs.has(pairKey) || seenPairs.has(reversePairKey)) continue;

      const sharedAnchors = a.anchors.filter((anc) => b.anchorSet.has(anc));

      let bestLink: EconomicEventLink | null = null;

      // Path 1: Curated Economic Archetype Transmission Rules
      if (a.ev.globalSignificance >= 60 && b.ev.globalSignificance >= 60) {
        for (const rule of ARCHETYPE_TRANSMISSION_RULES) {
          const hitFrom = rule.fromArchetypes.some((code) => a.archCodeSet.has(code));
          const hitTo = rule.toArchetypes.some((code) => b.archCodeSet.has(code));
          if (!hitFrom || !hitTo) continue;

          // Boost confidence when explicit anchors or live tape confirmation corroborate the channel
          const anchorBonus = Math.min(0.1, sharedAnchors.length * 0.05);
          const confBonus =
            b.confirmation?.status === 'CONFIRMED' || a.confirmation?.status === 'CONFIRMED'
              ? 0.04
              : 0;
          const timeDecay = lagHours > 36 ? -0.06 : 0;
          const confidence = Number(
            Math.min(0.95, Math.max(0.5, rule.baseConfidence + anchorBonus + confBonus + timeDecay)).toFixed(2)
          );

          if (confidence >= minConfidence && (!bestLink || confidence > bestLink.confidence)) {
            bestLink = {
              sourceEventId: a.ev.id,
              sourceAccessionCode: a.ev.accessionCode,
              targetEventId: b.ev.id,
              targetAccessionCode: b.ev.accessionCode,
              linkType: rule.linkType,
              transmissionPath: rule.transmissionPath,
              bridgeTerms: sharedAnchors.slice(0, 4),
              lagHours,
              confidence,
              rationale: `${rule.rationale}${sharedAnchors.length > 0 ? ` Shared economic anchors: ${sharedAnchors.slice(0, 3).join(', ')}.` : ''}`,
            };
          }
        }
      }

      // Path 2: Structural TRANSMISSION_GRAPH edge + explicit high-specificity anchor citation
      if (!bestLink && sharedAnchors.length >= 1 && a.ev.globalSignificance >= 55 && b.ev.globalSignificance >= 55) {
        const matchingEdge = TRANSMISSION_GRAPH.find((edge) => {
          if (edge.from !== a.domain || edge.to !== b.domain) return false;
          if (!edge.conditions || edge.conditions.length === 0) return true;
          return edge.conditions.some((cond) => hasWordPhrase(a.cleanText, cond));
        });

        if (matchingEdge) {
          // Require either >= 2 shared specific anchors OR a strong edge (>= 0.72) with >= 1 specific anchor
          const meetsBridgeBar =
            sharedAnchors.length >= 2 || (matchingEdge.strength >= 0.72 && sharedAnchors.length >= 1);
          if (meetsBridgeBar) {
            const confidence = Number(
              Math.min(
                0.9,
                matchingEdge.strength * 0.78 + Math.min(0.15, sharedAnchors.length * 0.06) - (lagHours > 48 ? 0.08 : 0)
              ).toFixed(2)
            );
            if (confidence >= minConfidence) {
              const linkType: EconomicLinkType =
                a.domain === 'commodities'
                  ? 'commodity_to_downstream_pass_through'
                  : a.domain === 'rates' || b.domain === 'fx'
                    ? 'macro_to_fx_rates_transmission'
                    : 'cited_follow_on';
              bestLink = {
                sourceEventId: a.ev.id,
                sourceAccessionCode: a.ev.accessionCode,
                targetEventId: b.ev.id,
                targetAccessionCode: b.ev.accessionCode,
                linkType,
                transmissionPath: `${matchingEdge.from} → ${matchingEdge.to}`,
                bridgeTerms: sharedAnchors.slice(0, 4),
                lagHours,
                confidence,
                rationale: `${matchingEdge.mechanism}. Bridged via ${sharedAnchors.slice(0, 3).join(', ')}.`,
              };
            }
          }
        }
      }

      // Path 3: Shared non-generic primary benchmark with live >= 1.25σ repricing within 24h
      if (
        !bestLink &&
        lagHours <= 24 &&
        a.confirmation?.status === 'CONFIRMED' &&
        b.confirmation?.status === 'CONFIRMED' &&
        sharedAnchors.length >= 1
      ) {
        const sharedSpecificSyms = a.primarySyms.filter(
          (sym) => !GENERIC_FALLBACK_SYMBOLS.has(sym) && b.primarySyms.includes(sym)
        );
        if (sharedSpecificSyms.length > 0) {
          const confidence = Number(
            Math.min(0.84, 0.62 + Math.min(0.12, sharedSpecificSyms.length * 0.06) + Math.min(0.08, sharedAnchors.length * 0.04)).toFixed(2)
          );
          if (confidence >= minConfidence) {
            bestLink = {
              sourceEventId: a.ev.id,
              sourceAccessionCode: a.ev.accessionCode,
              targetEventId: b.ev.id,
              targetAccessionCode: b.ev.accessionCode,
              linkType: 'shared_benchmark_shock',
              transmissionPath: `${a.domain} ↔ ${b.domain} (${sharedSpecificSyms.slice(0, 2).join('/')})`,
              bridgeTerms: [...sharedSpecificSyms.slice(0, 2), ...sharedAnchors.slice(0, 2)],
              lagHours,
              confidence,
              rationale: `Both catalysts align on live volatility-confirmed repricing in ${sharedSpecificSyms.slice(0, 2).join('/')} within ${lagHours}h (shared anchor: ${sharedAnchors[0]}).`,
            };
          }
        }
      }

      if (bestLink) {
        seenPairs.add(pairKey);
        candidateLinks.push(bestLink);
      }
    }
  }

  // Sort strongest first and enforce per-event link cap so the graph stays crisp
  candidateLinks.sort((x, y) => y.confidence - x.confidence || x.lagHours - y.lagHours);

  const accepted: EconomicEventLink[] = [];
  const degreeCount = new Map<string, number>();

  for (const link of candidateLinks) {
    const srcCount = degreeCount.get(link.sourceEventId) ?? 0;
    const tgtCount = degreeCount.get(link.targetEventId) ?? 0;
    if (srcCount >= maxLinksPerEvent || tgtCount >= maxLinksPerEvent) continue;

    degreeCount.set(link.sourceEventId, srcCount + 1);
    degreeCount.set(link.targetEventId, tgtCount + 1);
    accepted.push(link);

    // Populate symmetric connectedEventIds (for UI / matrix lookups) and typed linksByEventId
    const srcConn = connectedIdsByEventId.get(link.sourceEventId) ?? [];
    if (!srcConn.includes(link.targetEventId)) srcConn.push(link.targetEventId);
    connectedIdsByEventId.set(link.sourceEventId, srcConn);

    const tgtConn = connectedIdsByEventId.get(link.targetEventId) ?? [];
    if (!tgtConn.includes(link.sourceEventId)) tgtConn.push(link.sourceEventId);
    connectedIdsByEventId.set(link.targetEventId, tgtConn);

    const srcLinks = linksByEventId.get(link.sourceEventId) ?? [];
    srcLinks.push(link);
    linksByEventId.set(link.sourceEventId, srcLinks);

    const tgtLinks = linksByEventId.get(link.targetEventId) ?? [];
    tgtLinks.push(link);
    linksByEventId.set(link.targetEventId, tgtLinks);
  }

  return {
    links: accepted,
    connectedIdsByEventId,
    linksByEventId,
  };
}
