import { CentralPoolEvent, IntelligenceDomain, MarketRegimeSnapshot, OpportunityAlert, PersonaSector, RippleAlert, VerificationLevel } from './types';
import { PERSONA_SECTORS } from '../config/personas';
import { matchesWholeKeyword } from './textMatch';
export type { OpportunityAlert, RippleAlert };

export interface RippleEdge {
  from: string;
  to: string;
  mechanism: string;
  typicalLagHours: number;
  strength: number;
  /** Economic sign across hop: -1 = inverse/headwind on tightening shock, 1 = same-direction, 'regime_dependent' = flips by macro regime. */
  polarity: 1 | -1 | 'regime_dependent';
  regimeFlipNote?: string;
  conditions?: string[];
}

export const TRANSMISSION_GRAPH: RippleEdge[] = [
  { from: 'rates', to: 'fx', mechanism: 'Interest rate differential drives FX spot, carry trades & forward points (instant electronic repricing)', typicalLagHours: 0, strength: 0.9, polarity: 1, conditions: ['fed', 'ecb', 'boj', 'boe', 'pboc', 'sbp', 'central bank', 'yield', 'rate'] },
  { from: 'rates', to: 'equities', mechanism: 'Discount rate repricing → equity duration multiples (minutes in index futures; earnings pass-through over quarters)', typicalLagHours: 0.25, strength: 0.82, polarity: 'regime_dependent', regimeFlipNote: 'Inflation-led rate spikes compress multiples; growth-led steepening is more two-sided.', conditions: ['rate', 'yield', 'fed', 'ecb', 'boj', 'inflation', 'cpi', 'pce', 'fomc'] },
  { from: 'rates', to: 'credit', mechanism: 'Risk-free anchor → IG/HY spread compression or widening', typicalLagHours: 1, strength: 0.72, polarity: 'regime_dependent', regimeFlipNote: 'Curve inversion + rising spreads amplify refinancing stress.', conditions: ['spread', 'credit', 'default', 'yield', 'bond', 'turmoil', 'hike', 'cut', 'tightening', 'easing', 'stress', 'liquidity'] },
  { from: 'rates', to: 'commodities', mechanism: 'Real-yield cost of carry (Gold) & USD denominator', typicalLagHours: 0.5, strength: 0.65, polarity: -1, regimeFlipNote: 'Rising real yields pressure gold and dollar-priced commodities unless supply shocks dominate.', conditions: ['gold', 'crude', 'oil', 'brent', 'wti', 'copper', 'commodity', 'commodities', 'real yield', 'inflation', 'energy'] },
  { from: 'rates', to: 'geopolitics', mechanism: 'Fiscal debt-service space → sovereign policy constraints (slow real-economy lag)', typicalLagHours: 168, strength: 0.4, polarity: -1, conditions: ['imf', 'sovereign default', 'debt crisis', 'sanction', 'bailout', 'fiscal crisis'] },

  { from: 'fx', to: 'equities', mechanism: 'Carry-trade funding flows & multinational revenue translation', typicalLagHours: 1, strength: 0.72, polarity: 'regime_dependent', regimeFlipNote: 'USD strength tightens global financial conditions for multinationals & EM.', conditions: ['yen', 'jpy', 'boj', 'euro', 'eur', 'dollar', 'dxy', 'yuan', 'cny', 'pkr', 'fx', 'currency'] },
  { from: 'fx', to: 'commodities', mechanism: 'USD denominator impact on dollar-priced commodities (instant spot repricing)', typicalLagHours: 0, strength: 0.8, polarity: -1, conditions: ['dollar', 'dxy', 'fx', 'currency', 'crude', 'oil', 'brent', 'wti', 'gold', 'copper', 'commodity', 'commodities', 'energy', 'lng'] },
  { from: 'fx', to: 'credit', mechanism: 'EM FX depreciation → sovereign USD debt-service capacity', typicalLagHours: 6, strength: 0.78, polarity: -1, conditions: ['em', 'emerging', 'imf', 'pakistan', 'pkr', 'sovereign', 'dollar', 'reserve'] },
  { from: 'fx', to: 'shipping', mechanism: 'USD bunker fuel & charter freight cost conversion', typicalLagHours: 12, strength: 0.5, polarity: -1, conditions: ['shipping', 'freight', 'tanker', 'bunker', 'maritime', 'port', 'container', 'cargo'] },

  { from: 'commodities', to: 'equities', mechanism: 'Input-cost & revenue repricing for producers, semis, and industrials', typicalLagHours: 1, strength: 0.72, polarity: 'regime_dependent', regimeFlipNote: 'Supply shocks lift energy producers but squeeze downstream importers & margins; demand shocks hit both.', conditions: ['crude', 'oil', 'brent', 'wti', 'gold', 'copper', 'gas', 'lng', 'diesel', 'energy', 'metal'] },
  { from: 'commodities', to: 'rates', mechanism: 'Headline inflation breakevens → central bank reaction function', typicalLagHours: 2, strength: 0.62, polarity: 1, conditions: ['crude', 'oil', 'brent', 'wti', 'gas', 'lng', 'inflation', 'cpi', 'energy', 'gold', 'copper'] },
  { from: 'commodities', to: 'fx', mechanism: 'Energy/metals terms of trade → external balance & currency', typicalLagHours: 4, strength: 0.58, polarity: 'regime_dependent', regimeFlipNote: 'Energy spikes pressure net-importer currencies (PKR, JPY, EUR) while aiding exporters.', conditions: ['crude', 'oil', 'brent', 'lng', 'copper', 'gold', 'opec', 'import', 'export'] },
  { from: 'commodities', to: 'shipping', mechanism: 'Physical cargo volume, rerouting & tanker charter rates', typicalLagHours: 6, strength: 0.7, polarity: 1, conditions: ['crude', 'oil', 'brent', 'lng', 'tanker', 'cargo', 'freight', 'shipping', 'port', 'maritime', 'strait', 'red sea', 'hormuz'] },
  { from: 'commodities', to: 'geopolitics', mechanism: 'Resource security → strategic sovereign policy (slow real-economy lag)', typicalLagHours: 336, strength: 0.4, polarity: 1, conditions: ['opec', 'sanction', 'embargo', 'export ban', 'strategic reserve', 'pipeline', 'strait', 'hormuz'] },

  { from: 'geopolitics', to: 'commodities', mechanism: 'Supply disruption risk premium in crude, LNG & gold (instant futures repricing)', typicalLagHours: 0, strength: 0.9, polarity: 1, conditions: ['hormuz', 'red sea', 'iran', 'opec', 'sanction', 'tanker', 'conflict', 'strike', 'ukraine', 'russia', 'gulf', 'war'] },
  { from: 'geopolitics', to: 'shipping', mechanism: 'Chokepoint rerouting & marine war-risk insurance repricing', typicalLagHours: 2, strength: 0.9, polarity: -1, conditions: ['hormuz', 'bab el-mandeb', 'red sea', 'suez', 'tanker', 'shipping', 'maritime', 'navy', 'escort', 'blockade', 'seizure'] },
  { from: 'geopolitics', to: 'equities', mechanism: 'Sanctions, export controls & defense demand (instant headline repricing)', typicalLagHours: 0.5, strength: 0.75, polarity: -1, conditions: ['sanction', 'export control', 'entity list', 'tariff', 'taiwan', 'chip', 'semiconductor', 'defense', 'ban', 'china'] },
  { from: 'geopolitics', to: 'fx', mechanism: 'Safe-haven bid (USD, JPY, CHF) & capital flight flows', typicalLagHours: 0.5, strength: 0.8, polarity: -1, conditions: ['conflict', 'escalation', 'sanction', 'war', 'strike', 'shutdown', 'threat', 'nuclear', 'missile'] },
  { from: 'geopolitics', to: 'rates', mechanism: 'Flight-to-quality sovereign bid vs fiscal defense spending impulse', typicalLagHours: 1, strength: 0.6, polarity: 'regime_dependent', regimeFlipNote: 'Oil-driven geopolitical shocks can push yields higher on inflation rather than lower on safe-haven bids.', conditions: ['central bank', 'inflation', 'oil', 'crude', 'defense', 'fiscal', 'bond', 'yield', 'sanction', 'tariff', 'war'] },
  { from: 'geopolitics', to: 'trade', mechanism: 'Tariffs, export restrictions & supply-chain reconfiguration', typicalLagHours: 2, strength: 0.8, polarity: -1, conditions: ['tariff', 'trade', 'export', 'import', 'customs', 'quota', 'sanction', 'supply chain', 'semiconductor', 'chip', 'wto'] },

  { from: 'trade', to: 'equities', mechanism: 'Tariff margin impact & export-control revenue repricing (immediate equity reaction)', typicalLagHours: 0.5, strength: 0.78, polarity: -1, conditions: ['tariff', 'export', 'import', 'revenue', 'margin', 'chip', 'semiconductor', 'auto', 'retail', 'tech', 'supply chain'] },
  { from: 'trade', to: 'shipping', mechanism: 'Front-loading shipments, route shifts & port throughput changes', typicalLagHours: 24, strength: 0.6, polarity: -1, conditions: ['shipping', 'port', 'freight', 'container', 'cargo', 'maritime', 'customs', 'tariff', 'reroute'] },
  { from: 'trade', to: 'geopolitics', mechanism: 'Bilateral retaliation & diplomatic friction cycles', typicalLagHours: 72, strength: 0.5, polarity: -1, conditions: ['retaliation', 'diplomatic', 'sanction', 'tariff', 'treaty', 'summit', 'trade war', 'ban'] },

  { from: 'shipping', to: 'commodities', mechanism: 'Freight & war-risk insurance → landed commodity cost (physical lag)', typicalLagHours: 24, strength: 0.55, polarity: 1, conditions: ['crude', 'oil', 'lng', 'gas', 'grain', 'cargo', 'tanker', 'freight', 'bunker', 'fuel'] },
  { from: 'shipping', to: 'equities', mechanism: 'Inventory lead-times & working capital margin pressure', typicalLagHours: 48, strength: 0.45, polarity: -1, conditions: ['inventory', 'supply chain', 'container', 'freight', 'retail', 'auto', 'margin', 'port', 'delay'] },

  { from: 'regulatory', to: 'equities', mechanism: 'Capital rules, antitrust remedies & licensing → ROE/multiple repricing', typicalLagHours: 1, strength: 0.65, polarity: 'regime_dependent', conditions: ['bank', 'basel', 'doj', 'ftc', 'antitrust', 'sec', 'crypto', 'fdic', 'regulator', 'fine'] },
  { from: 'regulatory', to: 'credit', mechanism: 'Risk-weight changes → corporate/bank issuance economics', typicalLagHours: 24, strength: 0.68, polarity: -1, conditions: ['bank', 'credit', 'bond', 'basel', 'capital', 'fdic', 'lending', 'debt', 'issuance', 'loan'] },
  { from: 'regulatory', to: 'crypto', mechanism: 'Custody, stablecoin & spot ETF perimeter definition', typicalLagHours: 0.5, strength: 0.82, polarity: 'regime_dependent', conditions: ['crypto', 'bitcoin', 'btc', 'eth', 'stablecoin', 'etf', 'sec', 'cftc', 'custody', 'exchange', 'token', 'digital asset'] },

  { from: 'crypto', to: 'equities', mechanism: 'High-beta retail & liquidity sentiment proxy', typicalLagHours: 1, strength: 0.55, polarity: 'regime_dependent', regimeFlipNote: 'Correlates tightly with Nasdaq/tech in risk-off volatility regimes; decouples in low-vol ranges.', conditions: ['etf', 'outflow', 'inflow', 'liquidation', 'coinbase', 'binance', 'exchange', 'selloff', 'depeg', 'bankruptcy', 'insolvency', 'custody', 'sec', 'hack', 'exploit'] },
  { from: 'crypto', to: 'fx', mechanism: 'Stablecoin reserve flows → short-end Treasury / USD demand', typicalLagHours: 24, strength: 0.3, polarity: 1, conditions: ['stablecoin', 'usdt', 'usdc', 'tether', 'circle', 'depeg', 'treasury reserve', 'reserve'] },

  { from: 'equities', to: 'credit', mechanism: 'Equity drawdown & volatility surge → corporate credit spread widening', typicalLagHours: 2, strength: 0.65, polarity: -1, conditions: ['credit', 'spread', 'default', 'drawdown', 'volatility', 'vix', 'selloff', 'liquidation', 'margin', 'bank', 'banking', 'downgrade', 'recession', 'liquidity', 'funding', 'turmoil', 'stress', 'crash', 'crisis', 'collapse', 'bankruptcy'] },
  { from: 'equities', to: 'fx', mechanism: 'Cross-border equity flows & risk-off rebalancing → safe-haven FX demand', typicalLagHours: 1, strength: 0.58, polarity: -1, conditions: ['equity', 'equities', 'stock', 'stocks', 'nasdaq', 's&p', 'selloff', 'rally', 'drawdown', 'volatility', 'vix', 'risk-off', 'crash', 'rebalancing', 'earnings'] },
  { from: 'equities', to: 'rates', mechanism: 'Sharp equity repricing → flight-to-quality sovereign yield bid', typicalLagHours: 1, strength: 0.55, polarity: -1, conditions: ['equity', 'equities', 'stock', 'stocks', 'nasdaq', 's&p', 'selloff', 'drawdown', 'volatility', 'vix', 'risk-off', 'crash'] },

  { from: 'credit', to: 'equities', mechanism: 'Credit spread widening → corporate funding cost & bank loss provisions', typicalLagHours: 2, strength: 0.58, polarity: -1, conditions: ['credit', 'spread', 'default', 'bank', 'bond', 'funding', 'insolvency', 'downgrade', 'debt', 'loan'] },
  { from: 'credit', to: 'rates', mechanism: 'Credit stress → flight-to-quality & central bank liquidity expectations', typicalLagHours: 1, strength: 0.65, polarity: -1, conditions: ['credit', 'spread', 'default', 'liquidity', 'central bank', 'fed', 'ecb', 'sbp', 'treasury', 'yield', 'stress'] },
];

export function inferDomainFromEvent(event: CentralPoolEvent): string {
  const canonical = (event.canonicalDomain ?? '').toLowerCase();
  const canonicalMap: Record<string, string> = {
    equities: 'equities',
    macro_rates: 'rates',
    rates: 'rates',
    fx: 'fx',
    crypto: 'crypto',
    commodities: 'commodities',
    energy: 'commodities',
    credit: 'credit',
    geopolitics: 'geopolitics',
    trade: 'trade',
    shipping: 'shipping',
    regulatory: 'regulatory',
    pk_logistics: 'shipping',
    pk_realestate: 'equities',
    pk_politics: 'geopolitics',
  };
  if (canonical && canonicalMap[canonical]) {
    return canonicalMap[canonical];
  }

  const domainMap: Record<string, string> = {
    [IntelligenceDomain.FINANCIAL_MARKETS]: 'equities',
    [IntelligenceDomain.GLOBAL_ECONOMICS]: 'rates',
    [IntelligenceDomain.GEOPOLITICS]: 'geopolitics',
    'Financial Markets': 'equities',
    'Global Economics': 'rates',
    'Geopolitics': 'geopolitics',
    'FINANCIAL_MARKETS': 'equities',
    'GLOBAL_ECONOMICS': 'rates',
    'GEOPOLITICS': 'geopolitics',
  };
  const mapped = domainMap[event.domain];
  if (mapped === 'equities') {
    const headline = `${event.headline} ${(event.keywords ?? []).join(' ')}`;
    if (matchesWholeKeyword(headline, 'bitcoin') || matchesWholeKeyword(headline, 'crypto') || matchesWholeKeyword(headline, 'ethereum')) {
      return 'crypto';
    }
  }
  return mapped ?? 'geopolitics';
}

const RIPPLE_DOMAIN_ALIASES: Record<string, string> = {
  pk_rates: 'rates',
  pk_commodities: 'commodities',
  pk_logistics: 'shipping',
  pk_equities: 'equities',
};

function sectorMatchesGraphNode(sector: PersonaSector, graphNode: string): boolean {
  if (!sector) return false;
  if (sector.domain === graphNode) return true;
  return sector.rippleDomains.some(
    (d) => d === graphNode || RIPPLE_DOMAIN_ALIASES[d] === graphNode
  );
}

function resolveRegimeEdgeSign(
  edge: RippleEdge,
  sector: PersonaSector,
  alertType: 'risk' | 'opportunity',
  marketRegime?: MarketRegimeSnapshot | null
): { signedImpact: 'headwind' | 'tailwind' | 'two_sided'; regimeContextNote?: string } {
  const active = new Set(marketRegime?.active_regimes ?? (marketRegime ? [marketRegime.regime_tag] : []));
  const sectorId = sector.id.toLowerCase();
  const isImporterSector = /pk_|logistics|airline|consumer/.test(sectorId);
  const isEnergyProducerSector = /energy|oil|crude/.test(sectorId) && !isImporterSector;
  const isBankSector = /bank|credit|financ/.test(sectorId);
  const isTechSector = /tech|semi|ai|growth|nasdaq/.test(sectorId);

  if (edge.polarity === 'regime_dependent') {
    if (edge.from === 'rates' && edge.to === 'equities') {
      if (isTechSector && (active.has('RATES_REPRICING') || (marketRegime?.breakeven_10y ?? 0) >= 2.45)) {
        return {
          signedImpact: alertType === 'opportunity' ? 'tailwind' : 'headwind',
          regimeContextNote: 'Inflation-led rates regime amplifies duration multiple compression for tech/semis.',
        };
      }
      if (isBankSector && active.has('CURVE_INVERSION') && active.has('CREDIT_SPREAD_WIDENING')) {
        return {
          signedImpact: 'headwind',
          regimeContextNote: 'Inverted curve + widening credit spreads pressure bank NIM and credit provisions.',
        };
      }
      return {
        signedImpact: 'two_sided',
        regimeContextNote: edge.regimeFlipNote,
      };
    }
    if (edge.from === 'commodities' && (edge.to === 'equities' || edge.to === 'fx')) {
      if (isImporterSector) {
        return {
          signedImpact: alertType === 'opportunity' ? 'tailwind' : 'headwind',
          regimeContextNote: 'Net energy importer sensitivity: higher crude/freight squeezes margins and external balance.',
        };
      }
      if (isEnergyProducerSector) {
        return {
          signedImpact: alertType === 'risk' ? 'tailwind' : 'two_sided',
          regimeContextNote: 'Supply-driven commodity tightness supports upstream producers unless demand-destruction dominates.',
        };
      }
      return { signedImpact: 'two_sided', regimeContextNote: edge.regimeFlipNote };
    }
    if (edge.from === 'crypto' && edge.to === 'equities' && (active.has('VOLATILITY_SPIKE') || active.has('NASDAQ_STEEP_DRAWDOWN_7D'))) {
      return {
        signedImpact: alertType === 'opportunity' ? 'tailwind' : 'headwind',
        regimeContextNote: 'High-volatility risk-off regime raises crypto-to-Nasdaq beta correlation.',
      };
    }
    return {
      signedImpact: 'two_sided',
      regimeContextNote: edge.regimeFlipNote,
    };
  }

  // Deterministic signed edge
  if (alertType === 'opportunity') {
    return {
      signedImpact: edge.polarity === -1 ? 'tailwind' : 'tailwind',
      regimeContextNote: edge.regimeFlipNote,
    };
  }
  return {
    signedImpact: edge.polarity === -1 ? 'headwind' : 'two_sided',
    regimeContextNote: edge.regimeFlipNote,
  };
}

export function analyzeRipples(
  event: CentralPoolEvent,
  userSectors: PersonaSector[],
  maxDepth: 1 | 2 | 3 | 4 | 5 = 3,
  marketRegime?: MarketRegimeSnapshot | null
): RippleAlert[] {
  const eventDomain = inferDomainFromEvent(event);
  const alerts: RippleAlert[] = [];
  const bestConfidenceByDomain = new Map<string, number>();
  const eventText = `${event.headline} ${event.sections?.event ?? ''} ${event.keywords.join(' ')}`;

  const evidenceMultiplier =
    event.verificationLevel === VerificationLevel.CORROBORATED
      ? 1.0
      : event.verificationLevel === VerificationLevel.PRIMARY_OFFICIAL
        ? 0.9
        : 0.75;
  const queue: Array<{ domain: string; path: string[]; mechanisms: string[]; lag: number; confidence: number }> = [
    { domain: eventDomain, path: [eventDomain], mechanisms: [], lag: 0, confidence: evidenceMultiplier }
  ];

  while (queue.length > 0) {
    // Process highest-confidence frontier first (best-first search) so stronger multi-hop paths aren't shadowed
    queue.sort((a, b) => b.confidence - a.confidence);
    const current = queue.shift()!;
    const currentDepth = current.path.length - 1;

    if (currentDepth >= maxDepth) continue;
    const prevBest = bestConfidenceByDomain.get(current.domain);
    if (prevBest !== undefined && prevBest >= current.confidence) continue;
    bestConfidenceByDomain.set(current.domain, current.confidence);

    const edges = TRANSMISSION_GRAPH.filter(e => e.from === current.domain);

    for (const edge of edges) {
      if (current.path.includes(edge.to)) continue;
      if (edge.conditions && edge.conditions.length > 0) {
        const conditionMet = edge.conditions.some((c) =>
          matchesWholeKeyword(eventText, c, { allowSimplePlural: true })
        );
        if (!conditionMet) continue;
      }

      const nextConfidence = current.confidence * edge.strength;
      if (nextConfidence < 0.15) continue;

      const nextPath = [...current.path, edge.to];
      const nextMechanisms = [...current.mechanisms, edge.mechanism];
      const nextLag = current.lag + edge.typicalLagHours;
      const nextDepth = currentDepth + 1;

      const matchedSector = userSectors.find((s) => sectorMatchesGraphNode(s, edge.to));

      if (matchedSector && nextDepth >= 2) {
        const alertType = classifyAlertType(event, edge, matchedSector);
        const signed = resolveRegimeEdgeSign(edge, matchedSector, alertType, marketRegime);
        alerts.push({
          degree: nextDepth,
          path: nextPath,
          mechanism: nextMechanisms.join(' → '),
          targetSector: matchedSector.id,
          estimatedLagHours: nextLag,
          confidence: nextConfidence,
          alertType,
          signedImpact: signed.signedImpact,
          ...(signed.regimeContextNote ? { regimeContextNote: signed.regimeContextNote } : {}),
        });
      }

      queue.push({
        domain: edge.to,
        path: nextPath,
        mechanisms: nextMechanisms,
        lag: nextLag,
        confidence: nextConfidence,
      });
    }
  }

  const bySector = new Map<string, RippleAlert>();
  for (const alert of alerts) {
    const key = alert.targetSector;
    const existing = bySector.get(key);
    if (!existing || alert.confidence > existing.confidence) {
      bySector.set(key, alert);
    }
  }

  return Array.from(bySector.values()).sort((a, b) => b.confidence - a.confidence);
}

function classifyAlertType(event: CentralPoolEvent, _edge: RippleEdge, _sector: PersonaSector): 'risk' | 'opportunity' {
  const eventText = `${event.headline} ${event.sections?.event ?? ''}`;

  if (event.eventClass === 'disaster' || event.eventClass === 'warning') return 'risk';
  if (event.eventClass === 'opportunity') return 'opportunity';

  const riskKeywords = ['cost increase', 'disruption', 'sanction', 'tariff', 'restriction', 'shortage', 'crisis', 'default', 'bankruptcy', 'outage', 'closure', 'escalat*', 'tighten*', 'reduc*', 'cut'];
  const oppKeywords = ['cost decrease', 'surplus', 'capacity addition', 'easing', 'exemption', 'waiver', 'approval', 'expansion', 'investment', 'increas*', 'boost', 'support', 'stimulus'];

  const hasRisk = riskKeywords.some((k) => matchesWholeKeyword(eventText, k, { allowSimplePlural: true }));
  const hasOpp = oppKeywords.some((k) => matchesWholeKeyword(eventText, k, { allowSimplePlural: true }));

  if (hasRisk && !hasOpp) return 'risk';
  if (hasOpp && !hasRisk) return 'opportunity';

  return 'risk';
}

const OPPORTUNITY_PATTERNS = [
  { type: 'cost_reduction', keywords: ['cost decrease', 'price fall', 'surplus', 'glut', 'oversupply', 'capacity addition', 'new supply', 'breakthrough', 'efficiency gain', 'cost saving', 'price drop', 'decline', 'fall'], horizon: 'near' as const },
  { type: 'regulatory_easing', keywords: ['exemption', 'waiver', 'easing', 'relax*', 'loosen*', 'deregulat*', 'simplify', 'streamline', 'fast track', 'approval', 'license granted', 'permit', 'clearance'], horizon: 'medium' as const },
  { type: 'market_access', keywords: ['trade agreement', 'fta', 'market access', 'tariff reduction', 'quota increase', 'barrier remov*', 'opening', 'liberaliz*', 'access granted'], horizon: 'medium' as const },
  { type: 'technological', keywords: ['breakthrough', 'innovation', 'new technology', 'patent', 'commercializ*', 'scale up', 'pilot success', 'demo', 'prototype', 'efficiency', 'productivity'], horizon: 'long' as const },
  { type: 'policy_support', keywords: ['subsidy', 'incentive', 'tax credit', 'grant', 'funding', 'support package', 'stimulus', 'industrial policy', 'package'], horizon: 'near' as const },
  { type: 'demand_growth', keywords: ['demand growth', 'demand increase', 'consumption rise', 'order surge', 'backlog', 'strong demand', 'robust demand'], horizon: 'near' as const },
];

export function detectOpportunities(
  event: CentralPoolEvent,
  userSectors: PersonaSector[]
): OpportunityAlert[] {
  const opportunities: OpportunityAlert[] = [];
  const eventText = `${event.headline} ${event.sections?.event ?? ''}`;

  for (const sector of userSectors) {
    for (const pattern of OPPORTUNITY_PATTERNS) {
      const matches = pattern.keywords.filter((k) =>
        matchesWholeKeyword(eventText, k, { allowSimplePlural: true })
      );
      if (matches.length === 0) continue;

      const sectorRelevant =
        sector.keywords.some((kw: string) => matchesWholeKeyword(eventText, kw, { allowSimplePlural: true })) ||
        sector.rippleDomains.some((d: string) => matchesWholeKeyword(eventText, d, { allowSimplePlural: true }));

      if (!sectorRelevant) continue;

      const confidence = Math.min(0.9, 0.3 + matches.length * 0.15 + (sectorRelevant ? 0.2 : 0));

      opportunities.push({
        sector: sector.id,
        opportunityType: pattern.type,
        description: `${pattern.type.replace('_', ' ')} detected for ${sector.label}: "${matches.slice(0, 3).join(', ')}" in "${event.headline}"`,
        confidence,
        timeHorizon: pattern.horizon,
      });
    }
  }

  return opportunities.sort((a, b) => b.confidence - a.confidence);
}

export function formatRippleAlert(alert: RippleAlert): string {
  const lagStr = alert.estimatedLagHours < 24
    ? `${alert.estimatedLagHours}h`
    : alert.estimatedLagHours < 168
      ? `${Math.round(alert.estimatedLagHours / 24)}d`
      : `${Math.round(alert.estimatedLagHours / 168)}w`;

  const targetLabel = PERSONA_SECTORS[alert.targetSector]?.label ?? alert.targetSector;
  return `Degree ${alert.degree} | ${alert.path.join(' → ')} | ${targetLabel} | Lag: ${lagStr} | Confidence: ${Math.round(alert.confidence * 100)}% | ${alert.alertType.toUpperCase()} | ${alert.mechanism}`;
}

export function formatOpportunityAlert(alert: OpportunityAlert): string {
  const sectorLabel = PERSONA_SECTORS[alert.sector]?.label ?? alert.sector;
  return `${alert.opportunityType.replace('_', ' ').toUpperCase()} | ${sectorLabel} | ${alert.timeHorizon} | Confidence: ${Math.round(alert.confidence * 100)}% | ${alert.description}`;
}