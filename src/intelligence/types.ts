export enum IntelligenceDomain {
  FINANCIAL_MARKETS = 'Financial Markets & Cryptocurrency',
  GLOBAL_ECONOMICS = 'Global Economics & Monetary Policy',
  GEOPOLITICS = 'Geopolitics & International Developments',
}

export enum VerificationLevel {
  PRIMARY_OFFICIAL = 'Primary Official',
  CORROBORATED = 'Multi-Source Corroborated',
  DEVELOPING = 'Developing Verification',
}

export enum MonitoringChannel {
  PERSONAL = 'Personal Monitoring',
  GLOBAL = 'Global Monitoring',
}

export enum DistributionDisposition {
  DISPATCHED = 'Dispatched',
  CRITICAL_OVERRIDE = 'Critical Alert',
  CONSOLIDATED = 'Consolidated',
  HELD_BELOW_THRESHOLD = 'Held — Below Threshold',
  HELD_QUOTA_REACHED = 'Held — Daily Cap Reached',
}

export type CanonicalDomainTag =
  | 'macro_rates'
  | 'crypto'
  | 'equities'
  | 'geopolitics'
  | 'pk_logistics'
  | 'pk_realestate'
  | 'pk_politics';

export type EventClass = 'disaster' | 'warning' | 'opportunity' | 'structural_shift';

export type DeliveryLane = 'prompt_interrupt' | 'at_convenience';

export type DispatchTrack = 'direct_stake' | 'blind_spot';

export type SourceAuthorityTier =
  | 'Primary Official'
  | 'Institutional Wire'
  | 'Market Data'
  | 'Policy Research';

export type ProcessingTier = 'AI-Synthesized' | 'Direct Verified Wire' | 'Archival Seed';

export type { PersonaSector } from '../config/personas';
export type SourceCategory = 'Official RSS' | 'Global Wire' | 'Market Data' | 'AI Grounding' | 'Specialist';

export type SourceHealthStatus =
  | 'Live'
  | 'Degraded'
  | 'Quota Limited'
  | 'Circuit Open'
  | 'Idle';

export interface SourceProviderStatus {
  id: string;
  name: string;
  category: SourceCategory;
  authorityTier: SourceAuthorityTier;
  domain: IntelligenceDomain | 'Cross-Domain';
  status: SourceHealthStatus;
  latencyMs: number | null;
  itemsFetched: number;
  itemsFetchedTotal?: number;
  consecutiveFailures?: number;
  circuitOpenUntil?: string | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
}

export interface FxRateItem {
  pair: string;
  rate: number;
  referenceDate: string;
  change24hPct?: number | null;
  change3dPct?: number | null;
  change7dPct?: number | null;
  source?: string;
  isStaleQuote?: boolean;
}

export interface CryptoAssetQuote {
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number | null;
  source: string;
}

export interface MarketSentimentSnapshot {
  value: number;
  classification: string;
  updatedAt: string;
}

export type MarketRegimeTag =
  | 'NASDAQ_STEEP_DRAWDOWN_7D'
  | 'NASDAQ_MOMENTUM_EXTENSION'
  | 'CRUDE_SUPPLY_SHOCK'
  | 'RATES_REPRICING'
  | 'VOLATILITY_SPIKE'
  | 'CREDIT_SPREAD_WIDENING'
  | 'CURVE_INVERSION'
  | 'NEUTRAL_RANGE';

export interface MarketRegimeSnapshot {
  nasdaq_1d_pct: number | null;
  nasdaq_7d_pct: number | null;
  brent_1d_pct: number | null;
  brent_7d_pct: number | null;
  wti_1d_pct?: number | null;
  wti_7d_pct?: number | null;
  us10y_yield: number | null;
  us10y_change_bps?: number | null;
  curve_2s10s_bps?: number | null;
  breakeven_10y?: number | null;
  hy_oas_bps?: number | null;
  ig_oas_bps?: number | null;
  credit_stress_signal?: 'normal' | 'elevated' | 'stress';
  dxy: number | null;
  vix: number | null;
  regime_tag: MarketRegimeTag;
  active_regimes?: MarketRegimeTag[];
  captured_at: string;
  source_note?: string;
}

export interface MarketDirectionCheck {
  hasLiveReadings: boolean;
  availableMetrics: string[];
  missingMetrics: string[];
  snapshot: MarketRegimeSnapshot;
  disclaimer: string;
}

export interface UserBasketConcentration {
  basket_id: string;
  label: string;
  domain: IntelligenceDomain;
  concentration: 'high' | 'medium' | 'low';
  watch_terms: string[];
  exposure_context: string;
}

export interface EquityQuote {
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number | null;
  change1hPct?: number | null;
  change3dPct?: number | null;
  change7dPct?: number | null;
  /** Fixed-income yield delta in basis points (e.g., -7 = -7 bps). Used instead of misleading relative % for yields. */
  changeBps?: number | null;
  /** Fixed-income 3-session pre-event yield drift in basis points (distinct from relative %). */
  change3dBps?: number | null;
  /** True when the upstream series lags by >1 business day (e.g. FRED daily close CSV). */
  isStaleQuote?: boolean;
  observationDate?: string;
  source: string;
  sector?: string;
}

export interface CommodityQuote {
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number | null;
  change3dPct?: number | null;
  change7dPct?: number | null;
  unit: string; // 'bbl', 'mmbtu', 'oz', 'lb', 'mt'
  source: string;
}

export interface MarketContextSnapshot {
  fx: FxRateItem[];
  crypto: CryptoAssetQuote[];
  equities: EquityQuote[];
  commodities: CommodityQuote[];
  sentiment: MarketSentimentSnapshot | null;
  regimeSnapshot?: MarketRegimeSnapshot | null;
  updatedAt: string | null;
  providerStatus: {
    fx: SourceHealthStatus;
    crypto: SourceHealthStatus;
    equities: SourceHealthStatus;
    commodities: SourceHealthStatus;
    sentiment: SourceHealthStatus;
  };
}

export interface SweepTelemetryLog {
  sweep_id: string;
  trigger: 'automatic' | 'manual' | 'single-source';
  started_at: string;
  completed_at: string;
  duration_ms: number;
  feeds_ok: number;
  feeds_failed: number;
  circuit_open: number;
  feeds_circuit_open: number;
  items_ingested: number;
  items_deduped: number;
  deltas_logged: number;
  gemini_status: 'active' | 'quota-limited' | 'skipped' | 'unavailable';
  interrupts_fired: number;
  convenience_queued: number;
  alerts_emitted: number;
  ripple_alerts_generated: number;
  opportunity_alerts_generated: number;
}

export interface SchedulerRunSummary {
  sweepId?: string;
  completedAt: string;
  durationMs?: number;
  trigger: 'automatic' | 'manual' | 'single-source';
  sourcesSucceeded: number;
  sourcesTotal: number;
  addedCount: number;
  deduplicatedCount: number;
  materialUpdatesCount: number;
  alertsEmitted?: number;
  rippleAlertsGenerated?: number;
  opportunityAlertsGenerated?: number;
  aiStatus: 'active' | 'quota-limited' | 'skipped' | 'unavailable';
  note: string;
}

export interface SchedulerState {
  enabled: boolean;
  intervalMinutes: number;
  isRunning: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastSummary: SchedulerRunSummary | null;
}

export type StakeExposureRole =
  | 'long_asset'
  | 'short_asset'
  | 'net_importer'
  | 'net_exporter'
  | 'rate_receiver'
  | 'rate_borrower';

export interface StakeExposureSpec {
  tickers?: string[];
  benchmarks?: string[];
  channels?: string[];
  geography?: string[];
  horizon?: 'intraday' | 'swing' | 'multi_quarter';
  exposureRole?: StakeExposureRole;
}

export interface UserPriority {
  slot: 1 | 2 | 3;
  domain: IntelligenceDomain;
  focusTitle: string;
  keywords: string[];
  exposureContext: string;
  exposureSpec?: StakeExposureSpec;
}

export interface UserProfile {
  id: string;
  displayName?: string;
  shortLabel?: string;
  roleSummary?: string;
  initialized: boolean;
  priorities: [UserPriority, UserPriority, UserPriority];
  dailyReportCap: 2 | 3 | 4 | 5;
  blindSpotAllowance?: 0 | 1;
  convenienceWindow?: string; // HH:MM local time
  timezone?: string; // IANA timezone, e.g. 'Asia/Karachi'
  allowCriticalOverride: boolean;
  updatedAt: string;
}

export interface UserDispatchRecord {
  dispatchId: string;
  userId: string;
  accessionId: string;
  clusterId?: string;
  track: DispatchTrack;
  deliveryLane: DeliveryLane;
  lastNotifiedSeverity: number;
  alertCount: number;
  deliveredAt: string;
}

export type DecisionAuditReasonCode =
  | 'PROMPT_INTERRUPT_DISPATCHED'
  | 'MATERIAL_ESCALATION_DISPATCHED'
  | 'AT_CONVENIENCE_DIRECT_STAKE'
  | 'AT_CONVENIENCE_ATTENTION_WORTHY'
  | 'AT_CONVENIENCE_BLIND_SPOT'
  | 'BELOW_SEVERITY_THRESHOLD'
  | 'FINANCE_MACRO_GATE_UNMET'
  | 'BROAD_SPECIFICITY_UNMET'
  | 'COOLDOWN_ACTIVE'
  | 'DAILY_CEILING_REACHED'
  | 'BLIND_SPOT_CAP_HIT'
  | 'CONSOLIDATED_CLUSTER'
  | 'RIPPLE_ALERT_GENERATED'
  | 'OPPORTUNITY_ALERT_GENERATED'
  | 'CALIBRATION_KEYWORD_WEIGHT'
  | 'CALIBRATION_THRESHOLD_ADJUSTED'
  | 'CALIBRATION_SOURCE_SCORE_UPDATED'
  | 'CALIBRATION_PATTERN_ADDED'
  | 'CALIBRATION_PATTERN_REMOVED';

export interface DecisionAuditRecord {
  auditId: string;
  sweepId: string;
  accessionId: string;
  userId: string;
  matchedStakes: string[];
  deliveryLane: DeliveryLane | 'suppressed';
  reasonCode: DecisionAuditReasonCode;
  evaluatedAt: string;
}

export interface NotifierDeliveryReceipt {
  receiptId: string;
  userId: string;
  accessionId: string;
  deliveryLane: DeliveryLane;
  track: DispatchTrack;
  channel: 'webhook' | 'convenience_queue' | 'in_app_interrupt' | 'slack' | 'discord' | 'telegram';
  status: 'delivered' | 'queued' | 'skipped' | 'failed';
  timestamp: string;
  detail: string;
}

export type SourceProvenanceRole =
  | 'original_primary_disclosure'
  | 'independent_institutional_confirmation'
  | 'independent_reporting_same_disclosure'
  | 'syndication_or_repetition';

export interface SourceEvidence {
  title: string;
  publisher: string;
  url?: string;
  tier: SourceAuthorityTier;
  publishedAt: string;
  provenanceRole?: SourceProvenanceRole;
  referencedDisclosureId?: string;
}

export interface CatalystAtom {
  id: string;
  label: string;
  jurisdictionOrEntity: string;
  independentlyVerified: boolean;
  supportingSources: string[];
}

export interface CatalystCoherenceAudit {
  catalysts: CatalystAtom[];
  isMultiCatalyst: boolean;
  coherenceRelation:
    | 'single_catalyst'
    | 'co_occurring_macro_cluster'
    | 'unlinked_compound_headline';
  causalLinkEstablished: boolean;
  auditNote: string;
}

export interface MaterialUpdate {
  id: string;
  timestamp: string;
  deltaType:
    | 'Initial Filing'
    | 'Corroboration'
    | 'Material Escalation'
    | 'Policy Clarification'
    | 'corroboration_upgrade'
    | 'severity_escalation'
    | 'new_filing';
  summary: string;
  previousSeverity?: number | null;
  newSeverity?: number | null;
  sourceId?: string;
}

export interface ReportImplications {
  positive: string[];
  negative: string[];
  neutralSummary: string;
}

export interface MultiLensHistoricalParallel {
  episode: string;
  transmission_then: string;
  structural_difference_today: string;
}

export interface MultiLensEventBuildupAndSectorActions {
  buildup_sequence: string[];
  concerned_sector_actions: string[];
  historical_parallel: MultiLensHistoricalParallel;
}

export interface MultiLensWhatHappened {
  verified_catalyst: string;
  confirmed_facts: string[];
  cross_institutional_corroboration: string;
}

export interface MultiLensActiveMarketDirection {
  nasdaq_1d_pct: number | null;
  nasdaq_7d_pct: number | null;
  brent_1d_pct: number | null;
  brent_7d_pct: number | null;
  wti_1d_pct?: number | null;
  wti_7d_pct?: number | null;
  us10y_yield: number | null;
  dxy: number | null;
  vix: number | null;
  regime_tag: string;
}

export interface MultiLensWhyItMatters {
  active_market_direction: MultiLensActiveMarketDirection;
  regime_amplification: string;
  causal_chain: string[];
  selected_analytical_lenses: string[];
}

export interface MultiLensWhereItLands {
  matched_user_baskets: string[];
  heaviest_pressure_exposures: string[];
  insulated_or_beneficiary_exposures: string[];
  counterfactual_two_sided_interpretation: string;
  recovery_horizon_impact: string;
}

export interface MultiLensDossier {
  what_happened: MultiLensWhatHappened;
  event_buildup_and_sector_actions: MultiLensEventBuildupAndSectorActions;
  why_it_matters: MultiLensWhyItMatters;
  where_it_lands: MultiLensWhereItLands;
  what_remains_unconfirmed: string[];
}

export interface DirectVerifiedWireFallback {
  mode: 'direct_verified_wire';
  verified_facts: string[];
  source_url: string | null;
  source_name: string;
  authority_tier: SourceAuthorityTier;
  published_at: string;
  active_market_direction: MarketRegimeSnapshot;
  matched_basket_tags: string[];
  boundary_notice: string;
}

export interface ReportSections {
  event: string;
  verification: string;
  context: string;
  relevance: string;
  implications: ReportImplications;
  historicalContext: string;
  uncertainty: string;
  multiLensDossier?: MultiLensDossier;
  directWireFallback?: DirectVerifiedWireFallback;
}

export type EconomicLinkType =
  | 'policy_response'
  | 'macro_to_fx_rates_transmission'
  | 'commodity_to_downstream_pass_through'
  | 'shared_benchmark_shock'
  | 'cited_follow_on';

export interface EconomicEventLink {
  sourceEventId: string;
  sourceAccessionCode: string;
  targetEventId: string;
  targetAccessionCode: string;
  linkType: EconomicLinkType;
  transmissionPath: string;
  bridgeTerms: string[];
  lagHours: number;
  confidence: number; // 0..1
  rationale: string;
}

export interface CentralPoolEvent {
  id: string;
  accessionCode: string;
  clusterId: string;
  clusterFingerprint?: string;
  headline: string;
  domain: IntelligenceDomain;
  canonicalDomain?: CanonicalDomainTag;
  eventClass?: EventClass;
  region: string;
  timestamp: string;
  dateKey: string; // YYYY-MM-DD
  verificationLevel: VerificationLevel;
  sources: SourceEvidence[];
  deduplicatedCount: number;
  globalSignificance: number; // 0 - 100 (systemic_severity)
  corroborationScore?: number; // 0 - 100
  crossDomainContagion?: boolean;
  criticalOverride: boolean;
  keywords: string[];
  entities?: string[];
  catalysts?: CatalystAtom[];
  sections: ReportSections;
  connectedEventIds: string[];
  economicLinks?: EconomicEventLink[];
  updates: MaterialUpdate[];
  origin: 'archive' | 'live-sweep';
  processingTier?: ProcessingTier;
  sourceProviderIds?: string[];
  rippleAlerts?: RippleAlert[];
  opportunityAlerts?: OpportunityAlert[];
}

export interface ClassifiedSourceProvenance {
  source: SourceEvidence;
  role: SourceProvenanceRole;
  rationale: string;
}

export interface CorroborationBreakdown {
  score: number; // 0 - 100
  distinctPublishers: number;
  distinctTiers: SourceAuthorityTier[];
  hasPrimaryOfficial: boolean;
  originalDisclosures: number;
  independentConfirmations: number;
  sameDisclosureReporting: number;
  syndicatedOrRepeated: number;
  classifiedSources: ClassifiedSourceProvenance[];
  summary: string;
}

export type EscalationBasis =
  | 'direct_stake_threshold'
  | 'systemic_severity_override'
  | 'global_blind_spot_contagion'
  | 'at_convenience_direct_stake'
  | 'suppressed';

export type CausalEvidenceStageStatus =
  | 'verified_disclosure'
  | 'corroborated_reporting'
  | 'single_source_unverified'
  | 'plausible_unproven'
  | 'observed_in_tape'
  | 'divergent_or_muted'
  | 'indicator_missing'
  | 'confirmed_impact'
  | 'unconfirmed';

export interface CausalEvidenceStage {
  stage: 'event_fact' | 'proposed_mechanism' | 'intermediate_observable' | 'downstream_impact';
  label: string;
  status: CausalEvidenceStageStatus;
  statusLabel: string;
  detail: string;
  missingIndicators?: string[];
}

export interface CausalEvidenceChain {
  headlineClaim: string;
  stages: [
    CausalEvidenceStage,
    CausalEvidenceStage,
    CausalEvidenceStage,
    CausalEvidenceStage,
  ];
  summaryNote: string;
}

export interface TemporalContextInfo {
  eventDateKey: string;
  activeDateKey: string;
  ageDaysFromActive: number;
  isHistoricalReference: boolean;
  marketTapeSource: 'ingestion_snapshot' | 'live_reference_only' | 'uncaptured';
}

export interface ProfileTailoredAnalysis {
  profileId: string;
  tier: ProfileTier;
  analyticalQuestion: string;
  what: string;
  why: string;
  where: string;
  unconfirmed: string;
  escalationBasis: EscalationBasis;
  escalationExplanation: string;
  blindSpotMechanism?: string;
  directConnectionEstablished: boolean;
  catalystAudit: CatalystCoherenceAudit;
  marketDirectionCheck: MarketDirectionCheck;
  causalEvidenceChain?: CausalEvidenceChain;
  summaryText: string;
}

export type AttentionClassificationTier =
  | 'critical'
  | 'attention_worthy'
  | 'routine_suppressed';

export type AttentionMateriality = 'low' | 'moderate' | 'high' | 'systemic';

export type AttentionEvidenceConfidence =
  | 'primary_corroborated'
  | 'primary_single_source'
  | 'multi_wire_corroborated'
  | 'developing_uncorroborated';

export type AttentionAnalysisMode = 'direct_verified_wire' | 'ai_analytical';

export type ExposureConnectionStrength =
  | 'direct'
  | 'credible_indirect'
  | 'emerging'
  | 'no_material_connection';

export type SourceReliabilityLevel =
  | 'high_official'
  | 'institutional_research_or_data'
  | 'institutional_wire'
  | 'unverified_or_single_wire';

export type EventVerificationStatus =
  | 'verified_institutional_disclosure'
  | 'official_statement_allegation_unverified'
  | 'corroborated_reporting'
  | 'single_source_unverified';

export interface EventExposureMaterialityTest {
  whatSpecificallyHappened: string;
  exactMonitoredExposure: string | null;
  eventSpecificCausalConnection: string;
  connectionStrength: ExposureConnectionStrength;
  supportingEvidence: string[];
}

export interface IndependentVerificationAssessment {
  sourceReliability: SourceReliabilityLevel;
  eventVerification: EventVerificationStatus;
  independentCorroboration: {
    score: number;
    originalDisclosures: number;
    independentConfirmations: number;
    sameDisclosureReporting: number;
    syndicatedOrRepeated: number;
    summary: string;
  };
  exposureRelevance: ExposureConnectionStrength;
  potentialMateriality: AttentionMateriality;
  statementVsUnderlyingFactNote: string;
}

export interface AttentionAssessment {
  classification: AttentionClassificationTier;
  qualifyingMatch: boolean;
  attentionWorthy: boolean;
  materiality: AttentionMateriality;
  /** Evidence-grounded provenance confidence (0–100) from source authority & independent corroboration, or null if no verified sources exist. */
  confidence: number | null;
  confidenceTier: AttentionEvidenceConfidence;
  analysisMode: AttentionAnalysisMode;
  connectionStrength: ExposureConnectionStrength;
  materialityTest: EventExposureMaterialityTest;
  independentVerification: IndependentVerificationAssessment;
  matchedPrioritySlot: 1 | 2 | 3 | null;
  matchedExposures: string[];
  transmissionChannels: string[];
  verifiedFacts: string[];
  analyticalPossibilities: string[];
  counterInterpretations: string[];
  confirmationGaps: string[];
  nextIndicators: string[];
  /** Concise 4-field Attention-Worthy structure */
  whatHappened: string;
  whyItMatters: string;
  exposure: string;
  whatIsNotYetKnown: string;
  /** Synced alias for whatIsNotYetKnown */
  whatRemainsUnconfirmed: string;
  /** Internal-only suppression reason when connectionStrength === 'no_material_connection' */
  suppressedInternalReason?: string;
  classificationReason: string;
  causalEvidenceChain?: CausalEvidenceChain;
}

export type ProfileTier = 'broad' | 'specific';

export interface RelevanceScoreResult {
  score: number;
  matchedPrioritySlot: 1 | 2 | 3 | null;
  matchedPriorityTitle: string | null;
  matchedKeywords: string[];
  channel: MonitoringChannel;
  matchingMode?: 'broad_finance_macro' | 'specific_multi_sleeve';
  suppressionReasonCode?: DecisionAuditReasonCode;
  suppressionDetail?: string;
}

export interface ProfilePoolSelectivitySummary {
  profileId: string;
  displayName: string;
  shortLabel: string;
  roleSummary: string;
  tier: ProfileTier;
  totalEvents: number;
  directMatchedCount: number;
  matchRatePct: number;
  activeDayQuotaUsed: number;
  dailyQuotaCap: 2 | 3 | 4 | 5;
  promptInterruptsCount: number;
  atConvenienceCount: number;
  attentionWorthyCount?: number;
  blindSpotsCount: number;
  heldByCapCount: number;
  suppressedNoiseCount: number;
  consolidatedCount: number;
}

export interface EventProfileComparisonCell {
  profileId: string;
  shortLabel: string;
  displayName: string;
  tier: ProfileTier;
  disposition: DistributionDisposition;
  deliveryLane: DeliveryLane | 'suppressed';
  track?: DispatchTrack;
  reasonCode: DecisionAuditReasonCode;
  reason: string;
  escalationBasis?: EscalationBasis;
  escalationExplanation?: string;
  relevanceScore: number;
  matchedPrioritySlot: 1 | 2 | 3 | null;
  matchedPriorityTitle: string | null;
  matchedKeywords: string[];
  suppressionDetail?: string;
  personalizedRelevanceText: string;
  tailoredAnalysis?: ProfileTailoredAnalysis;
  attentionAssessment?: AttentionAssessment;
  isDispatched: boolean;
}

export interface EventComparisonRow {
  event: CentralPoolEvent;
  cells: EventProfileComparisonCell[];
  isDivergent: boolean;
  matchedByBroadOnly: boolean;
  matchedBySpecific: boolean;
}

export interface PoolComparisonMatrix {
  summaries: ProfilePoolSelectivitySummary[];
  rows: EventComparisonRow[];
  divergentCount: number;
  broadOnlyCount: number;
  specificMatchCount: number;
}

export interface PoolEvaluation {
  eventId: string;
  disposition: DistributionDisposition;
  reason: string;
  reasonCode?: DecisionAuditReasonCode;
  escalationBasis?: EscalationBasis;
  escalationExplanation?: string;
  blindSpotMechanism?: string;
  relevance: RelevanceScoreResult;
  attentionAssessment?: AttentionAssessment;
  deliveryLane?: DeliveryLane | 'suppressed';
  /** Original lane used when first dispatched (preserved separately from repeat-sweep cooldown). */
  initialDispatchLane?: DeliveryLane;
  /** True when this event was already dispatched earlier and is only suppressed on repeat sweeps. */
  cooldownSuppressedOnRepeat?: boolean;
  track?: DispatchTrack;
  consolidatedIntoEventId?: string;
}

export interface PersonalizedBriefing {
  id: string;
  event: CentralPoolEvent;
  channel: MonitoringChannel;
  disposition: DistributionDisposition;
  deliveryLane?: DeliveryLane;
  track?: DispatchTrack;
  escalationBasis?: EscalationBasis;
  escalationExplanation?: string;
  blindSpotMechanism?: string;
  matchedPrioritySlot: 1 | 2 | 3 | null;
  matchedPriorityTitle: string | null;
  personalRelevanceScore: number;
  personalizedRelevanceText: string;
  tailoredAnalysis?: ProfileTailoredAnalysis;
  attentionAssessment?: AttentionAssessment;
  consolidatedEvents: CentralPoolEvent[];
  dispatchedAt: string;
  alertCount?: number;
  lastNotifiedSeverity?: number;
  escalated?: boolean;
  convenienceWindow?: string;
  timezone?: string;
  temporalContext?: TemporalContextInfo;
  causalEvidenceChain?: CausalEvidenceChain;
}

export interface DistributionResult {
  todayDispatches: PersonalizedBriefing[];
  archiveDispatches: PersonalizedBriefing[];
  promptInterrupts: PersonalizedBriefing[];
  atConvenienceDispatches: PersonalizedBriefing[];
  attentionWorthyDispatches?: PersonalizedBriefing[];
  blindSpotDispatches: PersonalizedBriefing[];
  rippleAlerts: RippleAlert[];
  opportunityAlerts: OpportunityAlert[];
  evaluations: Record<string, PoolEvaluation>;
  dailyQuotaUsed: number;
  dailyQuotaCap: 2 | 3 | 4 | 5;
  blindSpotUsed: number;
  criticalOverridesIssued: number;
  consolidatedCount: number;
  heldCount: number;
}

export interface RippleAlert {
  degree: number;
  path: string[];
  mechanism: string;
  targetSector: string;
  estimatedLagHours: number;
  confidence: number;
  alertType: 'risk' | 'opportunity';
  signedImpact?: 'headwind' | 'tailwind' | 'two_sided';
  regimeContextNote?: string;
  sourceEventId?: string;
  sourceAccession?: string;
}

export interface OpportunityAlert {
  sector: string;
  opportunityType: string;
  description: string;
  confidence: number;
  timeHorizon: 'immediate' | 'near' | 'medium' | 'long';
}

export interface ComplianceCheckResult {
  valid: boolean;
  missingSections: string[];
  advisoryViolations: string[];
}
