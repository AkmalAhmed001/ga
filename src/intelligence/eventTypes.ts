import { CentralPoolEvent, SourceEvidence } from './types';
import { matchesWholeKeyword } from './textMatch';

export type EventCategory =
  | 'monetary_policy'
  | 'fiscal_policy'
  | 'regulatory_action'
  | 'corporate_action'
  | 'geopolitical_event'
  | 'commodity_supply'
  | 'commodity_demand'
  | 'market_structure'
  | 'financial_stability'
  | 'trade_policy'
  | 'sanctions_action'
  | 'technological_shift'
  | 'climate_weather'
  | 'infrastructure'
  | 'political_event';

export type EventClass = 'disaster' | 'warning' | 'opportunity' | 'structural_shift' | 'routine';

export type UrgencyLevel = 'immediate' | 'urgent' | 'elevated' | 'monitor' | 'background';

export interface EventClassification {
  category: EventCategory;
  eventClass: EventClass;
  urgency: UrgencyLevel;
  systemicSeverity: number;      // 0-100: global systemic impact
  portfolioRelevance: number;    // 0-100: max relevance across user sectors
  corroborationScore: number;    // 0-100: source authority + independence
  transmissionPotential: number; // 0-100: likelihood of cross-domain ripple
  timeSensitivity: number;       // 0-100: how fast relevance decays
  confidence: number;            // 0-100: overall classification confidence
}

export interface ScoredEvent extends CentralPoolEvent {
  classification: EventClassification;
  matchedSectors: string[];
  rippleAlerts: RippleAlert[];
  opportunityAlerts: OpportunityAlert[];
}

export interface RippleAlert {
  degree: number;
  path: string[];
  mechanism: string;
  targetSector: string;
  estimatedLagHours: number;
  confidence: number;
  alertType: 'risk' | 'opportunity';
}

export interface OpportunityAlert {
  sector: string;
  opportunityType: string;
  description: string;
  confidence: number;
  timeHorizon: 'immediate' | 'near' | 'medium' | 'long';
}

const CATEGORY_KEYWORDS: Record<EventCategory, string[]> = {
  monetary_policy: ['fomc', 'ecb', 'boj', 'boe', 'rate', 'policy rate', 'interest rate', 'quantitative easing', 'quantitative tightening', 'balance sheet', 'forward guidance', 'inflation target'],
  fiscal_policy: ['budget', 'fiscal', 'deficit', 'debt ceiling', 'spending', 'tax', 'treasury', 'borrowing', 'stimulus', 'austerity', 'imf program'],
  regulatory_action: ['basel', 'solvency', 'mica', 'sec', 'cftc', 'bis', 'iosco', 'regulation', 'rule', 'guidance', 'capital requirement', 'stress test', 'license'],
  corporate_action: ['earnings', 'merger', 'acquisition', 'ipo', 'buyback', 'dividend', 'bankruptcy', 'restructuring', 'impairment', 'guidance', 'capex', 'layoff'],
  geopolitical_event: ['war', 'conflict', 'border', 'military', 'invasion', 'ceasefire', 'treaty', 'alliance', 'nato', 'summit', 'diplomatic', 'embassy'],
  commodity_supply: ['production', 'output', 'inventory', 'spare capacity', 'outage', 'disruption', 'maintenance', 'strike', 'force majeure', 'embargo', 'sanction', 'opec'],
  commodity_demand: ['demand', 'consumption', 'import', 'export', 'refining', 'cracking', 'petrochemical', 'industrial', 'manufacturing', 'construction'],
  market_structure: ['liquidity', 'clearing', 'settlement', 'exchange', 'dark pool', 'hft', 'market maker', 'bid-ask', 'volatility', 'vix', 'circuit breaker'],
  financial_stability: ['bank run', 'insolvency', 'bailout', 'resolution', 'deposit insurance', 'lender of last resort', 'contagion', 'systemic', 'stress'],
  trade_policy: ['tariff', 'customs', 'duty', 'anti-dumping', 'countervailing', 'export control', 'entity list', 'trade agreement', 'fta', 'sanctions'],
  sanctions_action: ['sanctions', 'ofac', 'asset freeze', 'designation', 'blocked', 'restricted', 'secondary sanctions', 'compliance'],
  technological_shift: ['ai', 'semiconductor', 'quantum', 'blockchain', 'fusion', 'battery', 'hydrogen', 'carbon capture', 'breakthrough', 'patent'],
  climate_weather: ['hurricane', 'cyclone', 'flood', 'drought', 'wildfire', 'heatwave', 'el nino', 'la nina', 'crop', 'harvest', 'weather'],
  infrastructure: ['port', 'pipeline', 'cable', 'grid', 'rail', 'highway', 'bridge', 'tunnel', 'chokepoint', 'logistics', 'transit'],
  political_event: ['election', 'parliament', 'vote', 'impeachment', 'resignation', 'cabinet', 'policy', 'legislation', 'referendum', 'protest'],
};

const URGENCY_KEYWORDS = {
  immediate: ['emergency', 'urgent', 'breaking', 'immediate', 'now', 'halt', 'stop', 'cease', 'suspend', 'freeze', 'lockdown'],
  urgent: ['alert', 'warning', 'escalation', 'surge', 'spike', 'jump', 'crash', 'collapse', 'default', 'bankruptcy', 'crisis'],
  elevated: ['increase', 'rise', 'jump', 'accelerat*', 'intensif*', 'worsen*', 'deteriorat*', 'revis*', 'upgrad*'],
  monitor: ['review', 'assess*', 'monitor*', 'watch', 'study', 'consider*', 'propos*', 'draft', 'consult*'],
  background: ['routine', 'regular', 'scheduled', 'annual', 'quarterly', 'monthly', 'weekly', 'standard', 'normal'],
};

const CLASS_KEYWORDS = {
  disaster: ['collapse', 'crash', 'crisis', 'default', 'bankruptcy', 'war', 'invasion', 'catastrophe', 'meltdown', 'contagion', 'systemic failure'],
  warning: ['risk', 'warning', 'alert', 'deteriorat*', 'worsen*', 'escalat*', 'threat*', 'vulnerab*', 'expos*', 'concern', 'pressure'],
  opportunity: ['easing', 'improv*', 'recover*', 'growth', 'expansion', 'breakthrough', 'approval', 'agreement', 'resolution', 'benefit', 'gain'],
  structural_shift: ['paradigm', 'regime change', 'structural', 'fundamental', 'permanent', 'new era', 'transition', 'shift', 'reconfigur*'],
  routine: ['routine', 'regular', 'standard', 'normal', 'scheduled', 'expected', 'as expected', 'in line', 'consistent'],
};

function scoreKeywords(text: string, keywords: string[]): number {
  let score = 0;
  for (const kw of keywords) {
    if (matchesWholeKeyword(text, kw, { allowSimplePlural: true })) score += 1;
  }
  return Math.min(100, score * 10);
}

function classifyUrgency(text: string): UrgencyLevel {
  for (const [level, kws] of Object.entries(URGENCY_KEYWORDS)) {
    if (kws.some((kw) => matchesWholeKeyword(text, kw, { allowSimplePlural: true }))) {
      return level as UrgencyLevel;
    }
  }
  return 'monitor';
}

function classifyEventClass(text: string): EventClass {
  for (const [cls, kws] of Object.entries(CLASS_KEYWORDS)) {
    if (kws.some((kw) => matchesWholeKeyword(text, kw, { allowSimplePlural: true }))) {
      return cls as EventClass;
    }
  }
  return 'routine';
}

function inferCategory(text: string): EventCategory {
  let bestCategory: EventCategory = 'geopolitical_event';
  let bestScore = 0;
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    const score = scoreKeywords(text, kws);
    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat as EventCategory;
    }
  }
  return bestCategory;
}

function calculateCorroboration(sources: SourceEvidence[]): number {
  if (!sources.length) return 0;
  let score = 0;
  const tiers = new Set<string>();
  const publishers = new Set<string>();
  const disclosureIds = new Set<string>();

  for (const src of sources) {
    tiers.add(src.tier);
    publishers.add(src.publisher.toLowerCase());
    if (src.referencedDisclosureId) disclosureIds.add(src.referencedDisclosureId.toLowerCase());

    switch (src.tier) {
      case 'Primary Official': score += 35; break;
      case 'Institutional Wire': score += 20; break;
      case 'Policy Research': score += 15; break;
      case 'Market Data': score += 10; break;
    }
  }

  score += (tiers.size - 1) * 10;
  score += Math.min(publishers.size * 5, 20);
  score += disclosureIds.size * 8;

  return Math.min(100, score);
}

function calculateSystemicSeverity(event: CentralPoolEvent, corroboration: number): number {
  let severity = event.globalSignificance ?? 50;
  severity += Math.floor(corroboration * 0.3);
  if (event.crossDomainContagion) severity += 15;
  if (event.criticalOverride) severity += 20;
  return Math.min(100, severity);
}

function calculateTransmissionPotential(
  category: EventCategory,
  severity: number,
  corroboration = 100
): number {
  const baseTransmission: Record<EventCategory, number> = {
    monetary_policy: 90,
    fiscal_policy: 70,
    regulatory_action: 60,
    corporate_action: 30,
    geopolitical_event: 85,
    commodity_supply: 80,
    commodity_demand: 50,
    market_structure: 40,
    financial_stability: 95,
    trade_policy: 75,
    sanctions_action: 80,
    technological_shift: 60,
    climate_weather: 45,
    infrastructure: 55,
    political_event: 40,
  };
  const raw = Math.min(100, baseTransmission[category] + severity * 0.2);
  // Discount transmission potential when event-specific corroboration is weak (< 60)
  const corroborationFactor = corroboration >= 60 ? 1 : 0.55 + 0.45 * (Math.max(0, corroboration) / 60);
  return Math.round(raw * corroborationFactor);
}

function calculateTimeSensitivity(urgency: UrgencyLevel, category: EventCategory): number {
  const urgencyScore: Record<UrgencyLevel, number> = {
    immediate: 100,
    urgent: 80,
    elevated: 60,
    monitor: 40,
    background: 20,
  };
  const categoryBonus: Partial<Record<EventCategory, number>> = {
    monetary_policy: 20,
    financial_stability: 25,
    geopolitical_event: 15,
    commodity_supply: 15,
    sanctions_action: 20,
  };
  return Math.min(100, urgencyScore[urgency] + (categoryBonus[category] ?? 0));
}

function calculatePortfolioRelevance(event: CentralPoolEvent, sectors: any[]): number {
  if (!sectors.length) return 0;
  const eventText = `${event.headline} ${event.sections?.event ?? ''} ${event.keywords.join(' ')}`;
  let maxRelevance = 0;
  for (const sector of sectors) {
    let relevance = 0;
    for (const kw of sector.keywords) {
      if (matchesWholeKeyword(eventText, kw, { allowSimplePlural: true })) relevance += 15;
    }
    for (const asset of sector.assets) {
      if (matchesWholeKeyword(eventText, asset)) relevance += 10;
    }
    maxRelevance = Math.max(maxRelevance, Math.min(100, relevance));
  }
  return maxRelevance;
}

function calculateConfidence(classification: Partial<EventClassification>): number {
  let conf = 50;
  if ((classification.corroborationScore ?? 0) > 70) conf += 20;
  else if ((classification.corroborationScore ?? 0) > 40) conf += 10;
  if ((classification.systemicSeverity ?? 0) > 80) conf += 15;
  else if ((classification.systemicSeverity ?? 0) > 60) conf += 10;
  if ((classification.transmissionPotential ?? 0) > 70) conf += 10;
  return Math.min(100, conf);
}

export function classifyAndScoreEvent(
  event: CentralPoolEvent,
  userSectors: any[]
): ScoredEvent {
  const text = `${event.headline} ${event.sections?.event ?? ''} ${event.keywords.join(' ')}`;
  const category = inferCategory(text);
  const eventClass = classifyEventClass(text);
  const urgency = classifyUrgency(text);
  const corroborationScore = calculateCorroboration(event.sources ?? []);
  const systemicSeverity = calculateSystemicSeverity(event, corroborationScore);
  const transmissionPotential = calculateTransmissionPotential(category, systemicSeverity, corroborationScore);
  const timeSensitivity = calculateTimeSensitivity(urgency, category);
  const portfolioRelevance = calculatePortfolioRelevance(event, userSectors);
  const matchedSectors = userSectors
    .filter((s) =>
      s.keywords.some((kw: string) => matchesWholeKeyword(text, kw, { allowSimplePlural: true }))
    )
    .map(s => s.id);

  const classification: EventClassification = {
    category,
    eventClass,
    urgency,
    systemicSeverity,
    portfolioRelevance,
    corroborationScore,
    transmissionPotential,
    timeSensitivity,
    confidence: 0,
  };
  classification.confidence = calculateConfidence(classification);

  return {
    ...event,
    classification,
    matchedSectors,
    rippleAlerts: [],
    opportunityAlerts: [],
  };
}

export function getUrgencyPriority(urgency: UrgencyLevel): number {
  const map: Record<UrgencyLevel, number> = { immediate: 5, urgent: 4, elevated: 3, monitor: 2, background: 1 };
  return map[urgency] ?? 0;
}

export function shouldDispatch(classification: EventClassification): 'prompt_interrupt' | 'at_convenience' | 'suppressed' {
  if (classification.urgency === 'immediate' && classification.systemicSeverity >= 90 && classification.corroborationScore >= 70) {
    return 'prompt_interrupt';
  }
  if (classification.portfolioRelevance >= 55 && classification.systemicSeverity >= 60) {
    return 'at_convenience';
  }
  if (classification.transmissionPotential >= 85 && classification.systemicSeverity >= 90 && classification.urgency !== 'background') {
    return 'at_convenience'; // blind spot
  }
  return 'suppressed';
}

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  monetary_policy: 'Monetary Policy',
  fiscal_policy: 'Fiscal Policy',
  regulatory_action: 'Regulatory Action',
  corporate_action: 'Corporate Action',
  geopolitical_event: 'Geopolitical Event',
  commodity_supply: 'Commodity Supply',
  commodity_demand: 'Commodity Demand',
  market_structure: 'Market Structure',
  financial_stability: 'Financial Stability',
  trade_policy: 'Trade Policy',
  sanctions_action: 'Sanctions Action',
  technological_shift: 'Technological Shift',
  climate_weather: 'Climate / Weather',
  infrastructure: 'Infrastructure',
  political_event: 'Political Event',
};

export const URGENCY_LABELS: Record<UrgencyLevel, string> = {
  immediate: 'Immediate',
  urgent: 'Urgent',
  elevated: 'Elevated',
  monitor: 'Monitor',
  background: 'Background',
};

export const EVENT_CLASS_LABELS: Record<EventClass, string> = {
  disaster: 'Disaster',
  warning: 'Warning',
  opportunity: 'Opportunity',
  structural_shift: 'Structural Shift',
  routine: 'Routine',
};