import { useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, Search, X, AlertTriangle, Zap } from 'lucide-react';
import { DossierExportModal } from './DossierExportModal';
import type { ExportReportScope } from '../intelligence/dossierExport';
import {
  AttentionEvidenceConfidence,
  CentralPoolEvent,
  DistributionDisposition,
  DistributionResult,
  EventVerificationStatus,
  ExposureConnectionStrength,
  MarketContextSnapshot,
  MonitoringChannel,
  PersonalizedBriefing,
  SchedulerState,
  SourceProvenanceRole,
  UserProfile,
  RippleAlert,
  OpportunityAlert,
} from '../intelligence/types';
import {
  analyzeEventCatalysts,
  calculateCorroborationScore,
  deriveMarketRegimeSnapshot,
  inspectMarketDirectionCoverage,
  validateReportCompliance,
} from '../intelligence/engine';
import { MarketContextStrip } from './MarketContextStrip';
import { WholePicturePanel } from './WholePicturePanel';
import {
  buildPortfolioWholePicture,
  PortfolioWholePicture,
} from '../intelligence/compoundAnalysis';

const PROVENANCE_ROLE_LABEL: Record<SourceProvenanceRole, string> = {
  original_primary_disclosure: 'Original Primary Disclosure',
  independent_institutional_confirmation: 'Independent Institutional Confirmation',
  independent_reporting_same_disclosure: 'Same-Disclosure Wire Reporting',
  syndication_or_repetition: 'Syndicated / Repeated (0 pts)',
};

const ATTENTION_CONFIDENCE_LABEL: Record<AttentionEvidenceConfidence, string> = {
  primary_corroborated: 'Primary Corroborated',
  primary_single_source: 'Primary Single-Source',
  multi_wire_corroborated: 'Multi-Wire Corroborated',
  developing_uncorroborated: 'Developing · Uncorroborated',
};

const CONNECTION_STRENGTH_LABEL: Record<ExposureConnectionStrength, string> = {
  direct: 'Direct',
  credible_indirect: 'Credible Indirect',
  emerging: 'Emerging',
  no_material_connection: 'No Material Connection',
};

const EVENT_VERIFICATION_LABEL: Record<EventVerificationStatus, string> = {
  verified_institutional_disclosure: 'Verified Disclosure',
  official_statement_allegation_unverified: 'Official Statement · Allegation Unverified',
  corroborated_reporting: 'Corroborated Reporting',
  single_source_unverified: 'Single-Source Unverified',
};

type DispatchFilter = 'all' | 'prompt_interrupt' | 'at_convenience' | 'blind_spot' | 'archive';

interface BriefingsViewProps {
  distribution: DistributionResult;
  poolEvents: CentralPoolEvent[];
  profiles: UserProfile[];
  activeProfile: UserProfile;
  onSelectProfile: (userId: string) => void;
  marketContext: MarketContextSnapshot | null;
  scheduler: SchedulerState | null;
  onToggleScheduler: () => void;
  selectedBriefingId: string | null;
  onSelectBriefing: (id: string) => void;
  onInspectPoolEvent: (eventId: string) => void;
  sweepFeedback: { type: 'info' | 'error'; message: string } | null;
  onDismissFeedback: () => void;
  isSweeping: boolean;
  rippleAlerts?: RippleAlert[];
  opportunityAlerts?: OpportunityAlert[];
  wholePicture?: PortfolioWholePicture | null;
}

function formatUtcTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(11, 16) + ' UTC';
}

function formatEditorialDate(dateKey: string): string {
  const parsed = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function BriefingsView({
  distribution,
  poolEvents,
  profiles,
  activeProfile,
  onSelectProfile,
  marketContext,
  scheduler,
  onToggleScheduler,
  selectedBriefingId,
  onSelectBriefing,
  onInspectPoolEvent,
  sweepFeedback,
  onDismissFeedback,
  isSweeping,
  rippleAlerts: propRippleAlerts,
  opportunityAlerts: propOpportunityAlerts,
  wholePicture: propWholePicture,
}: BriefingsViewProps) {
  const rippleAlerts = propRippleAlerts ?? distribution.rippleAlerts ?? [];
  const opportunityAlerts = propOpportunityAlerts ?? distribution.opportunityAlerts ?? [];
  const computedWholePicture = useMemo(
    () =>
      propWholePicture ??
      buildPortfolioWholePicture({
        profile: activeProfile,
        distribution,
        poolEvents,
        marketContext,
        marketRegime: deriveMarketRegimeSnapshot(marketContext),
      }),
    [propWholePicture, activeProfile, distribution, poolEvents, marketContext]
  );
  const [filter, setFilter] = useState<DispatchFilter | 'ripple' | 'opportunity'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportInitialScope, setExportInitialScope] = useState<ExportReportScope>('summary');
  const dossierRef = useRef<HTMLElement | null>(null);

  const openExportModal = (scope: ExportReportScope) => {
    setExportInitialScope(scope);
    setExportModalOpen(true);
  };

  const handleSelectBriefing = (id: string) => {
    onSelectBriefing(id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        dossierRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  };

  const visibleBriefings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    // Handle ripple and opportunity tabs
    if (filter === 'ripple') {
      return rippleAlerts
        .filter((alert) => {
          if (!query) return true;
          const haystack = `${alert.targetSector} ${alert.path.join(' ')} ${alert.mechanism} ${alert.sourceAccession ?? ''}`.toLowerCase();
          return haystack.includes(query);
        })
        .map((alert, idx) => ({
          id: `ripple-${alert.targetSector}-${idx}`,
          event: {
            id: alert.sourceEventId ?? alert.targetSector,
            headline: `Ripple: ${alert.path.join(' → ')}`,
            accessionCode: alert.sourceAccession ?? `RIPPLE-${alert.degree}`,
            domain: alert.targetSector as any,
            region: alert.targetSector,
          timestamp: new Date().toISOString(),
          globalSignificance: Math.round(alert.confidence * 100),
          sections: { event: alert.mechanism, verification: '', context: '', relevance: '', implications: { positive: [], negative: [], neutralSummary: '' }, historicalContext: '', uncertainty: '' },
          sources: [],
          deduplicatedCount: 1,
          criticalOverride: false,
          keywords: [],
          updates: [],
        } as unknown as CentralPoolEvent,
        channel: MonitoringChannel.GLOBAL,
        disposition: DistributionDisposition.HELD_BELOW_THRESHOLD,
        deliveryLane: 'at_convenience' as any,
        track: 'blind_spot' as any,
        matchedPrioritySlot: null,
        matchedPriorityTitle: alert.targetSector,
        personalRelevanceScore: Math.round(alert.confidence * 100),
        personalizedRelevanceText: `${alert.alertType.toUpperCase()} | ${alert.path.join(' → ')} | Lag: ${alert.estimatedLagHours}h | Confidence: ${Math.round(alert.confidence * 100)}%`,
        attentionAssessment: undefined,
        tailoredAnalysis: undefined,
        consolidatedEvents: [],
        dispatchedAt: new Date().toISOString(),
      })) as PersonalizedBriefing[];
    }

    if (filter === 'opportunity') {
      return opportunityAlerts
        .filter((alert) => {
          if (!query) return true;
          const haystack = `${alert.sector} ${alert.opportunityType} ${alert.timeHorizon} ${JSON.stringify(alert)}`.toLowerCase();
          return haystack.includes(query);
        })
        .map((alert, idx) => ({
          id: `opportunity-${alert.sector}-${idx}`,
          event: {
            id: alert.sector,
            headline: `Opportunity: ${alert.opportunityType.replace('_', ' ')}`,
            accessionCode: `OPP-${alert.timeHorizon.toUpperCase()}`,
            domain: alert.sector as any,
            region: alert.sector,
          timestamp: new Date().toISOString(),
          globalSignificance: Math.round(alert.confidence * 100),
          sections: { event: alert.description, verification: '', context: '', relevance: '', implications: { positive: [], negative: [], neutralSummary: '' }, historicalContext: '', uncertainty: '' },
          sources: [],
          deduplicatedCount: 1,
          criticalOverride: false,
          keywords: [],
          updates: [],
        } as unknown as CentralPoolEvent,
        channel: MonitoringChannel.GLOBAL,
        disposition: DistributionDisposition.HELD_BELOW_THRESHOLD,
        deliveryLane: 'at_convenience' as any,
        track: 'blind_spot' as any,
        matchedPrioritySlot: null,
        matchedPriorityTitle: alert.sector,
        personalRelevanceScore: Math.round(alert.confidence * 100),
        personalizedRelevanceText: `${alert.opportunityType.toUpperCase()} | ${alert.sector} | ${alert.timeHorizon} | Confidence: ${Math.round(alert.confidence * 100)}%`,
        attentionAssessment: undefined,
        tailoredAnalysis: undefined,
        consolidatedEvents: [],
        dispatchedAt: new Date().toISOString(),
      })) as PersonalizedBriefing[];
    }

    const baseList: PersonalizedBriefing[] =
      filter === 'archive' ? distribution.archiveDispatches : distribution.todayDispatches;

    return baseList.filter((item) => {
      if (filter === 'prompt_interrupt' && item.deliveryLane !== 'prompt_interrupt') {
        return false;
      }
      if (filter === 'at_convenience' && item.deliveryLane === 'prompt_interrupt') {
        return false;
      }
      if (
        filter === 'blind_spot' &&
        item.track !== 'blind_spot' &&
        item.channel !== MonitoringChannel.GLOBAL
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const haystack = [
          item.event.headline,
          item.event.accessionCode,
          item.event.domain,
          item.event.region,
          item.event.sections.event,
          ...(item.event.entities ?? []),
          item.matchedPriorityTitle ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }
      return true;
    });
  }, [distribution, filter, searchQuery, rippleAlerts, opportunityAlerts]);

  const activeBriefing = useMemo(() => {
    if (visibleBriefings.length === 0) return null;
    const found = visibleBriefings.find((b) => b.id === selectedBriefingId);
    return found ?? visibleBriefings[0];
  }, [visibleBriefings, selectedBriefingId]);

  const compliance = useMemo(() => {
    if (!activeBriefing) return null;
    return validateReportCompliance(activeBriefing.event.sections);
  }, [activeBriefing]);

  const corroboration = useMemo(() => {
    if (!activeBriefing) return null;
    return calculateCorroborationScore(
      activeBriefing.event.sources,
      activeBriefing.event.deduplicatedCount
    );
  }, [activeBriefing]);

  const catalystAudit = useMemo(() => {
    if (!activeBriefing) return null;
    return activeBriefing.tailoredAnalysis?.catalystAudit ?? analyzeEventCatalysts(activeBriefing.event);
  }, [activeBriefing]);

  const marketDirectionCheck = useMemo(() => {
    if (!activeBriefing) return null;
    return (
      activeBriefing.tailoredAnalysis?.marketDirectionCheck ??
      inspectMarketDirectionCoverage(deriveMarketRegimeSnapshot(marketContext))
    );
  }, [activeBriefing, marketContext]);

  const connectedEvents = useMemo(() => {
    if (!activeBriefing) return [];
    return activeBriefing.event.connectedEventIds
      .map((id) => poolEvents.find((e) => e.id === id))
      .filter((e): e is CentralPoolEvent => Boolean(e));
  }, [activeBriefing, poolEvents]);

  const activeCausalChain = useMemo(() => {
    if (!activeBriefing) return null;
    return (
      activeBriefing.causalEvidenceChain ??
      activeBriefing.tailoredAnalysis?.causalEvidenceChain ??
      activeBriefing.attentionAssessment?.causalEvidenceChain ??
      null
    );
  }, [activeBriefing]);

  const editionDateKey =
    distribution.todayDispatches[0]?.event.dateKey ??
    poolEvents[0]?.dateKey ??
    new Date().toISOString().slice(0, 10);

  const promptCount = distribution.promptInterrupts?.length ?? 0;
  const convenienceCount = distribution.atConvenienceDispatches?.length ?? 0;
  const blindSpotCount = distribution.blindSpotDispatches?.length ?? 0;

  return (
    <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-8">
      {/* Isolated Multi-User Stake Persona Bar (Shared Central Bible -> Distinct User Queues) */}
      {/* Concise Isolated Vault Policy Context Ribbon */}
      <section
        aria-label="Active profile delivery policy"
        className="mb-5 pb-3 border-b border-[#E2DDD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-[#57534E] tabular-nums"
      >
        <span>
          Isolated Vault:{' '}
          <strong className="text-[#181715] font-medium">
            {activeProfile.shortLabel ?? activeProfile.displayName ?? activeProfile.id}
          </strong>
          {activeProfile.roleSummary ? (
            <span className="hidden lg:inline font-sans text-[#78716C]">
              {' '}
              — {activeProfile.roleSummary}
            </span>
          ) : null}
        </span>
        <span>
          Digest window:{' '}
          <strong className="text-[#181715] font-medium">
            {activeProfile.convenienceWindow ?? '08:00'} {activeProfile.timezone ?? 'Asia/Karachi'}
          </strong>
          <span aria-hidden="true" className="mx-2 text-[#C7C0B5]">
            ·
          </span>
          Blind spot cap:{' '}
          <strong className="text-[#181715] font-medium">
            {distribution.blindSpotUsed ?? 0}/{activeProfile.blindSpotAllowance ?? 1}
          </strong>
        </span>
      </section>

      {/* Editorial Edition Masthead & Operational Utility Ribbon */}
      <section className="border-b border-[#DDD7CD] pb-6 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="text-xs font-mono text-[#57534E] tracking-wide mb-1.5">
              Daily Intelligence Dispatch · {formatEditorialDate(editionDateKey)}
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715]">
              Objective Briefings
            </h1>
            {scheduler && (
              <p className="text-xs font-mono text-[#78716C] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  {scheduler.enabled
                    ? `Auto-poll every ${scheduler.intervalMinutes}m`
                    : 'Auto-poll paused'}
                </span>
                {scheduler.lastRunAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Synced {formatUtcTime(scheduler.lastRunAt)}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onToggleScheduler}
                  className="text-[#1B3B6F] hover:underline font-sans font-medium cursor-pointer"
                >
                  {scheduler.enabled ? 'Pause' : 'Resume'}
                </button>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#44403C] font-mono tabular-nums">
            <span>
              Daily quota:{' '}
              <strong className="text-[#181715] font-semibold">
                {distribution.dailyQuotaUsed} of {distribution.dailyQuotaCap}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#C7C0B5]">
              /
            </span>
            <span>
              Prompt interrupts:{' '}
              <strong className="text-[#181715] font-semibold">{promptCount}</strong>
            </span>
            <span aria-hidden="true" className="text-[#C7C0B5]">
              /
            </span>
            <span>
              Consolidated:{' '}
              <strong className="text-[#181715] font-semibold">
                {distribution.consolidatedCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#C7C0B5]">
              /
            </span>
            <span>
              Held noise:{' '}
              <strong className="text-[#181715] font-semibold">
                {distribution.heldCount}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => openExportModal('summary')}
              className="inline-flex items-center gap-1.5 h-8 px-3 font-sans text-xs font-medium text-[#181715] bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#1B3B6F]" aria-hidden="true" />
              <span>Export Summary (.md / .pdf)</span>
            </button>
          </div>
        </div>

        {/* Compound Multi-Event Whole-Picture Portfolio Matrix */}
        <WholePicturePanel
          wholePicture={computedWholePicture}
          onSelectEvent={(eventId) => {
            const found = distribution.todayDispatches.find((b) => b.event.id === eventId)
              ?? distribution.archiveDispatches.find((b) => b.event.id === eventId);
            if (found) {
              handleSelectBriefing(found.id);
            } else {
              onInspectPoolEvent(eventId);
            }
          }}
        />

        {/* Two-Speed Filter Controls & Search Bar */}
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filter intelligence dispatches"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5] self-start overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: `Today (${distribution.todayDispatches.length})` },
                { id: 'prompt_interrupt', label: `Prompt Interrupt (${promptCount})` },
                { id: 'at_convenience', label: `At Convenience (${convenienceCount})` },
                { id: 'blind_spot', label: `Blind Spot (${blindSpotCount})` },
                { id: 'ripple', label: `Ripple Alerts (${rippleAlerts.length})` },
                { id: 'opportunity', label: `Opportunities (${opportunityAlerts.length})` },
                { id: 'archive', label: `Archive (${distribution.archiveDispatches.length})` },
              ] as Array<{ id: DispatchFilter | 'ripple' | 'opportunity'; label: string }>
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id as any)}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#181715] shadow-xs'
                      : 'text-[#57534E] hover:text-[#181715]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="dispatch-search" className="sr-only">
              Search intelligence dispatches
            </label>
            <input
              id="dispatch-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter dispatches by topic or ID..."
              className="w-full bg-white border border-[#DDD7CD] rounded-md pl-9 pr-3 py-2 text-sm text-[#181715] placeholder:text-[#8A837A] focus:border-[#1B3B6F]"
            />
          </div>
        </div>
      </section>

      {/* Live Macro FX & Cryptocurrency Reference Strip */}
      <MarketContextStrip
        market={marketContext}
        activeFilterTerm={searchQuery}
        onSelectFilterTerm={setSearchQuery}
      />

      {/* Live Sweep Notice / Error Banner */}
      {isSweeping && (
        <div
          role="status"
          className="mb-6 bg-white border border-[#1B3B6F]/30 rounded-md px-5 py-4 flex items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#181715]">
              Autonomous Collection &amp; Verification Sweep in Progress
            </p>
            <p className="text-xs text-[#57534E]">
              Querying grounded global sources, deduplicating against the Central Intelligence
              Pool, and scoring materiality across your three priorities.
            </p>
          </div>
          <span className="text-xs font-mono text-[#1B3B6F] whitespace-nowrap shrink-0">
            Phases 02–06
          </span>
        </div>
      )}

      {sweepFeedback && !isSweeping && (
        <div
          role={sweepFeedback.type === 'error' ? 'alert' : 'status'}
          className={`mb-6 rounded-md px-5 py-3.5 border flex items-start justify-between gap-4 text-sm ${
            sweepFeedback.type === 'error'
              ? 'bg-[#FEF2F2] border-[#9B1C1C]/30 text-[#7F1D1D]'
              : 'bg-white border-[#1D5B3F]/30 text-[#181715]'
          }`}
        >
          <p>{sweepFeedback.message}</p>
          <button
            type="button"
            onClick={onDismissFeedback}
            aria-label="Dismiss notice"
            className="text-[#57534E] hover:text-[#181715] p-0.5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Asymmetric 2-Column Editorial Workspace */}
      {visibleBriefings.length === 0 ? (
        <section className="bg-white border border-[#E2DDD5] rounded-md p-12 text-center max-w-2xl mx-auto my-8">
          <h2 className="font-editorial text-2xl font-medium text-[#181715] mb-3">
            No dispatches match this view
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed mb-6">
            Guardian Angel does not issue routine filler when no material development crosses
            verification and significance thresholds. Adjust your filter or inspect held items in
            the Central Intelligence Pool.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] rounded-md transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Dispatch Index Rail (4 cols on lg) — Split into Two-Speed Lanes */}
          <aside aria-label="Intelligence dispatch list" className="lg:col-span-4 space-y-5">
            {(() => {
              const renderCard = (briefing: PersonalizedBriefing, emphasizeLead: boolean) => {
                const isSelected = activeBriefing?.id === briefing.id;
                const isRipple = briefing.id.startsWith('ripple-');
                const isOpportunity = briefing.id.startsWith('opportunity-');
                const isPromptInterrupt =
                  briefing.deliveryLane === 'prompt_interrupt' ||
                  briefing.disposition === DistributionDisposition.CRITICAL_OVERRIDE;
                const isBlindSpot =
                  briefing.track === 'blind_spot' || briefing.channel === MonitoringChannel.GLOBAL;

                const tagStyle = isRipple
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
                  : isOpportunity
                    ? 'bg-[#D1FAE5] text-[#065F46] border-[#A7F3D0]'
                    : isPromptInterrupt
                      ? 'bg-[#FEE2E2] text-[#9B1C1C] border-[#FCA5A5]'
                      : 'bg-[#EFECE5] text-[#57534E] border-[#E2DDD5]';

                return (
                  <button
                    key={briefing.id}
                    type="button"
                    onClick={() => handleSelectBriefing(briefing.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full text-left p-5 rounded-md border transition-colors duration-75 cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#1B3B6F] shadow-xs'
                        : 'bg-[#FBF9F5] border-[#E2DDD5] hover:bg-white hover:border-[#C7C0B5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono text-[#57534E] mb-2 tabular-nums">
                      <span className="truncate">
                        {briefing.event.accessionCode} · {briefing.event.dateKey ?? briefing.event.timestamp.slice(0, 10)} · {formatUtcTime(briefing.event.timestamp)}
                      </span>
                      <span className={`shrink-0 font-medium px-2 py-0.5 rounded border ${tagStyle}`}>
                        {isRipple ? `Ripple ${briefing.event.accessionCode.replace('RIPPLE-', '')}` : isOpportunity ? `Opportunity ${briefing.event.accessionCode.replace('OPP-', '')}` : isPromptInterrupt ? 'Prompt Interrupt' : 'At Convenience'}
                      </span>
                    </div>

                    <h2
                      className={`font-editorial leading-snug text-[#181715] mb-2.5 ${
                        emphasizeLead ? 'text-xl font-semibold' : 'text-lg font-medium'
                      }`}
                    >
                      {briefing.event.headline}
                    </h2>

                    <div className="text-xs text-[#57534E] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-[#292524]">{briefing.event.domain}</span>
                      <span aria-hidden="true">·</span>
                      {isBlindSpot ? (
                        <span className="text-[#44403C] font-medium">
                          {isRipple ? `Ripple Alert · ${briefing.matchedPriorityTitle}` : isOpportunity ? `Opportunity · ${briefing.matchedPriorityTitle}` : 'Blind Spot · Independent Global Monitoring'}
                        </span>
                      ) : briefing.matchedPrioritySlot ? (
                        <span className="text-[#1B3B6F] font-medium">
                          Priority 0{briefing.matchedPrioritySlot}: {briefing.matchedPriorityTitle}
                        </span>
                      ) : (
                        <span className="text-[#44403C] font-medium">
                          Independent Global Monitoring
                        </span>
                      )}
                      {!isPromptInterrupt && briefing.attentionAssessment?.attentionWorthy && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-medium text-[#925B14]">
                            Attention-Worthy
                          </span>
                        </>
                      )}
                      {briefing.escalated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-medium text-[#9B1C1C]">Escalated</span>
                        </>
                      )}
                    </div>

                    {briefing.consolidatedEvents.length > 0 && (
                      <p className="mt-2.5 pt-2.5 border-t border-[#EDE9E1] text-xs text-[#78716C]">
                        Consolidated with {briefing.consolidatedEvents.length} related cluster
                        development
                        {briefing.consolidatedEvents.length > 1 ? 's' : ''}
                      </p>
                    )}
                  </button>
                );
              };

              if (filter !== 'all') {
                return (
                  <div className="space-y-3">
                    {visibleBriefings.map((briefing, idx) => renderCard(briefing, idx === 0))}
                  </div>
                );
              }

              const urgentLane = visibleBriefings.filter(
                (b) =>
                  b.deliveryLane === 'prompt_interrupt' ||
                  b.disposition === DistributionDisposition.CRITICAL_OVERRIDE
              );
              const convenienceLane = visibleBriefings.filter(
                (b) =>
                  b.deliveryLane !== 'prompt_interrupt' &&
                  b.disposition !== DistributionDisposition.CRITICAL_OVERRIDE
              );

              return (
                <>
                  <section aria-label="Prompt Interrupt (Urgent)" className="space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#E2DDD5] pb-1.5">
                      <h2 className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#9B1C1C]">
                        Prompt Interrupt (Urgent)
                      </h2>
                      <span className="text-[11px] font-mono text-[#78716C] tabular-nums">
                        {urgentLane.length} · Severity ≥ 90
                      </span>
                    </div>
                    {urgentLane.length === 0 ? (
                      <p className="text-xs text-[#78716C] py-2">
                        No corroborated severity ≥ 90 interrupts active for this profile.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {urgentLane.map((b, idx) => renderCard(b, idx === 0))}
                      </div>
                    )}
                  </section>

                  <section aria-label="At Convenience Digest" className="space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#E2DDD5] pb-1.5">
                      <h2 className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#181715]">
                        At Convenience Digest
                      </h2>
                      <span className="text-[11px] font-mono text-[#78716C] tabular-nums">
                        {convenienceLane.length} · {activeProfile.convenienceWindow ?? '08:00'}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {convenienceLane.map((b, idx) =>
                        renderCard(b, urgentLane.length === 0 && idx === 0)
                      )}
                    </div>
                  </section>
                </>
              );
            })()}
          </aside>

          {/* Right Institutional Dossier Reader (8 cols on lg) */}
          {activeBriefing && (
            <article
              ref={dossierRef}
              aria-label={`Intelligence report ${activeBriefing.event.accessionCode}`}
              className="lg:col-span-8 scroll-mt-28 bg-white border border-[#E2DDD5] rounded-md p-6 sm:p-10"
            >
              {/* Dossier Provenance Header */}
              <header className="border-b border-[#E2DDD5] pb-6 mb-8">
                {(() => {
                  const eventDateKey =
                    activeBriefing.temporalContext?.eventDateKey ??
                    activeBriefing.event.dateKey ??
                    activeBriefing.event.timestamp.slice(0, 10);
                  const liveMarketDateKey =
                    marketContext?.updatedAt?.slice(0, 10) ?? editionDateKey;
                  const parsedAge =
                    eventDateKey && liveMarketDateKey
                      ? Math.round(
                          (Date.parse(`${liveMarketDateKey}T00:00:00Z`) -
                            Date.parse(`${eventDateKey}T00:00:00Z`)) /
                            86400000
                        )
                      : 0;
                  const ageDays = Number.isFinite(parsedAge) ? Math.max(0, parsedAge) : 0;
                  const isHistoricalRecord =
                    Boolean(activeBriefing.temporalContext?.isHistoricalReference) ||
                    ageDays >= 2;
                  const tapeSource = activeBriefing.temporalContext?.marketTapeSource;

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#57534E] tabular-nums">
                          <span className="text-[#181715] font-medium">
                            {activeBriefing.event.accessionCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{activeBriefing.event.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeBriefing.event.region}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeBriefing.event.verificationLevel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeBriefing.event.processingTier ?? 'Archival Seed'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {eventDateKey} · {formatUtcTime(activeBriefing.event.timestamp)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openExportModal('briefing')}
                          className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-[#1B3B6F] bg-[#FAF9F6] border border-[#D8D1C6] hover:border-[#1B3B6F] hover:bg-white rounded transition-colors shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>Export Dossier</span>
                        </button>
                      </div>

                      {isHistoricalRecord && (
                        <div
                          role="note"
                          data-testid="historical-context-banner"
                          className="mb-4 rounded-md border border-[#D8CEBE] bg-[#FAF9F6] px-4 py-2.5 text-xs text-[#44403C] leading-relaxed"
                        >
                          <span className="font-mono uppercase tracking-wide font-semibold text-[#9A5B13] mr-2">
                            Historical Event Record ({eventDateKey}
                            {ageDays >= 1 ? ` · ${ageDays}d prior to live market` : ''}):
                          </span>
                          <span>
                            Event-time market snapshot (
                            {tapeSource === 'ingestion_snapshot'
                              ? 'captured at ingestion'
                              : 'uncaptured at archival seed creation'}
                            ) and Reference Current Live Market ({liveMarketDateKey}) below are
                            strictly separated so older catalysts are never mistaken for live movers.
                          </span>
                        </div>
                      )}

                      <h2 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight text-[#181715] leading-tight mb-5">
                        {activeBriefing.event.headline}
                      </h2>

                      {/* Attribution & Quantitative Assessment Strip */}
                      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#F0ECE4] text-xs">
                        <div>
                          <dt className="text-[#78716C] mb-0.5">Delivery Lane</dt>
                          <dd
                            className={`font-medium ${
                              activeBriefing.deliveryLane === 'prompt_interrupt'
                                ? 'text-[#9B1C1C]'
                                : 'text-[#181715]'
                            }`}
                          >
                            {activeBriefing.deliveryLane === 'prompt_interrupt'
                              ? activeBriefing.escalated
                                ? 'Prompt Interrupt · Escalated'
                                : 'Prompt Interrupt'
                              : `At Convenience · ${activeProfile.convenienceWindow ?? '08:00'}`}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#78716C] mb-0.5">Global Significance</dt>
                          <dd className="font-mono font-medium text-[#181715] tabular-nums">
                            {activeBriefing.event.globalSignificance} / 100
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#78716C] mb-0.5">Personal Relevance</dt>
                          <dd className="font-mono font-medium text-[#181715] tabular-nums">
                            {activeBriefing.personalRelevanceScore} / 100
                            {activeBriefing.track === 'blind_spot' ? ' · Blind Spot' : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#78716C] mb-0.5">Corroboration Weight</dt>
                          <dd className="font-mono font-medium text-[#181715] tabular-nums">
                            {corroboration ? `${corroboration.score} / 100` : '—'} ·{' '}
                            {corroboration
                              ? `${corroboration.originalDisclosures} primary / ${corroboration.independentConfirmations} indep.`
                              : `${activeBriefing.event.deduplicatedCount} filings`}
                          </dd>
                        </div>
                      </dl>

                      {/* Escalation Basis Transparency (Systemic Override or Blind Spot Mechanism) */}
                      {activeBriefing.escalationExplanation &&
                        (activeBriefing.escalationBasis === 'systemic_severity_override' ||
                          activeBriefing.escalationBasis === 'global_blind_spot_contagion') && (
                          <div
                            className={`mt-4 rounded-md border px-4 py-3 text-xs leading-relaxed ${
                              activeBriefing.escalationBasis === 'systemic_severity_override'
                                ? 'bg-[#FEF2F2]/70 border-[#9B1C1C]/30 text-[#7F1D1D]'
                                : 'bg-[#FAF9F6] border-[#1B3B6F]/30 text-[#292524]'
                            }`}
                          >
                            <span className="font-mono uppercase tracking-wide font-semibold mr-2">
                              {activeBriefing.escalationBasis === 'systemic_severity_override'
                                ? 'Systemic Severity Override:'
                                : 'Global Blind Spot Justification:'}
                            </span>
                            <span>{activeBriefing.escalationExplanation}</span>
                          </div>
                        )}

                      {/* Independent Catalyst Coherence Audit */}
                      {catalystAudit && catalystAudit.isMultiCatalyst && (
                        <div className="mt-3 rounded-md border border-[#E8E3DA] bg-[#FAF9F6] px-4 py-3 text-xs text-[#292524] space-y-1.5">
                          <div className="font-mono uppercase tracking-wide font-semibold text-[#57534E]">
                            Independent Catalyst Audit · {catalystAudit.catalysts.length} Distinct Developments (No Causal Link Inferred)
                          </div>
                          <ul className="list-disc pl-4 space-y-1">
                            {catalystAudit.catalysts.map((cat) => (
                              <li key={cat.id}>
                                <span className="font-medium text-[#181715]">
                                  {cat.jurisdictionOrEntity}:
                                </span>{' '}
                                {cat.label}{' '}
                                <span className="font-mono text-[11px] text-[#57534E]">
                                  [
                                  {cat.independentlyVerified
                                    ? 'Independently verified'
                                    : 'Pending primary confirmation'}
                                  ]
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="text-[#57534E]">{catalystAudit.auditNote}</p>
                        </div>
                      )}

                      {/* Stage-by-Stage Causal Evidence Chain (Fact ≠ Mechanism ≠ Observables ≠ Impact) */}
                      {activeCausalChain && (
                        <section
                          aria-labelledby="causal-evidence-chain-heading"
                          data-testid="causal-evidence-chain"
                          className="mt-4 rounded-md border border-[#E2DDD5] bg-[#FBF9F5] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E3DA] pb-2">
                            <h3
                              id="causal-evidence-chain-heading"
                              className="text-xs font-mono uppercase tracking-wider font-semibold text-[#181715]"
                            >
                              Causal Evidence Chain · Stage-by-Stage Verification
                            </h3>
                            <span className="text-[11px] font-mono text-[#57534E]">
                              Recognizing Event ≠ Proving Consequences
                            </span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {activeCausalChain.stages.map((st, idx) => {
                              const isVerifiedStage =
                                st.status === 'verified_disclosure' ||
                                st.status === 'corroborated_reporting' ||
                                st.status === 'observed_in_tape' ||
                                st.status === 'confirmed_impact';
                              const badgeClass = isVerifiedStage
                                ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                                : st.status === 'plausible_unproven' ||
                                    st.status === 'divergent_or_muted'
                                  ? 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                                  : 'bg-[#F5F5F4] text-[#44403C] border-[#D6D3D1]';
                              return (
                                <div
                                  key={st.stage}
                                  className="rounded border border-[#E8E3DA] bg-white p-3 space-y-1.5 text-xs"
                                >
                                  <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <span className="font-mono font-semibold text-[#181715]">
                                      {st.label}
                                    </span>
                                    <span
                                      className={`font-mono text-[10.5px] px-1.5 py-0.5 rounded border ${badgeClass}`}
                                    >
                                      {st.statusLabel}
                                    </span>
                                  </div>
                                  <p className="text-[#44403C] leading-snug">{st.detail}</p>
                                  {st.missingIndicators && st.missingIndicators.length > 0 && (
                                    <div className="pt-1 border-t border-[#F0ECE4]">
                                      <p className="font-mono text-[10px] uppercase tracking-wide text-[#925B14] mb-1">
                                        Missing Indicators Needed:
                                      </p>
                                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#57534E]">
                                        {st.missingIndicators.map((ind) => (
                                          <li key={ind}>{ind}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          <p className="text-[11px] font-mono text-[#57534E]">
                            {activeCausalChain.summaryNote}
                          </p>
                        </section>
                      )}

                      {/* Live Market Direction Coverage Strip (Strictly distinguishes Event Date vs Reference Current Live Market) */}
                      {marketDirectionCheck && (
                        <div className="mt-3 rounded-md border border-[#E8E3DA] bg-[#FAF9F6] px-4 py-3 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono uppercase tracking-wide font-semibold text-[#57534E]">
                              {isHistoricalRecord
                                ? `Reference Current Live Market (${liveMarketDateKey}) · Not Contemporaneous With ${eventDateKey}`
                                : `Current Live Tape · ${marketDirectionCheck.snapshot.regime_tag}${
                                    marketContext?.updatedAt
                                      ? ` (${marketContext.updatedAt.slice(0, 16).replace('T', ' ')} UTC)`
                                      : ''
                                  }`}
                            </span>
                            <span
                              className={`font-mono text-[11px] ${
                                marketDirectionCheck.hasLiveReadings
                                  ? 'text-[#1D5B3F]'
                                  : 'text-[#9A5B13]'
                              }`}
                            >
                              {marketDirectionCheck.hasLiveReadings
                                ? `${marketDirectionCheck.availableMetrics.length}/9 live benchmarks captured`
                                : 'Live tape unavailable (0/9 populated)'}
                            </span>
                          </div>
                          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono tabular-nums text-[11px]">
                            {(() => {
                              const s = marketDirectionCheck.snapshot;
                              const fmtPct = (v: number | null | undefined) =>
                                typeof v === 'number' && Number.isFinite(v)
                                  ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
                                  : 'n/a';
                              const fmtNum = (v: number | null | undefined, suffix = '') =>
                                typeof v === 'number' && Number.isFinite(v)
                                  ? `${v.toFixed(2)}${suffix}`
                                  : 'n/a';
                              return (
                                <>
                                  <div>
                                    <dt className="text-[#78716C]">Nasdaq 1D / 7D</dt>
                                    <dd className="text-[#181715] font-medium">
                                      {fmtPct(s.nasdaq_1d_pct)} / {fmtPct(s.nasdaq_7d_pct)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#78716C]">US10Y / DXY</dt>
                                    <dd className="text-[#181715] font-medium">
                                      {fmtNum(s.us10y_yield, '%')} / {fmtNum(s.dxy)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#78716C]">VIX</dt>
                                    <dd className="text-[#181715] font-medium">{fmtNum(s.vix)}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#78716C]">Brent 1D / 7D</dt>
                                    <dd className="text-[#181715] font-medium">
                                      {fmtPct(s.brent_1d_pct)} / {fmtPct(s.brent_7d_pct)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#78716C]">WTI 1D / 7D</dt>
                                    <dd className="text-[#181715] font-medium">
                                      {fmtPct(s.wti_1d_pct)} / {fmtPct(s.wti_7d_pct)}
                                    </dd>
                                  </div>
                                </>
                              );
                            })()}
                          </dl>
                          <p className="text-[11px] text-[#57534E] leading-relaxed">
                            {isHistoricalRecord
                              ? `Event-time tape (${eventDateKey}): ${
                                  tapeSource === 'ingestion_snapshot'
                                    ? 'stored at original ingestion.'
                                    : 'uncaptured when archived.'
                                } Readings above reflect live ${liveMarketDateKey} market context (${marketDirectionCheck.snapshot.regime_tag}) and are not used to retro-score this historical event.`
                              : marketDirectionCheck.disclaimer}
                          </p>
                        </div>
                      )}
                    </>
                  );
                })()}

                {/* Attention-Worthy Development Concise 4-Field Assessment Panel */}
                {activeBriefing.attentionAssessment?.attentionWorthy && (
                  <section
                    aria-labelledby="attention-worthy-panel-heading"
                    className="mt-4 rounded-md border border-[#D8CEBE] bg-[#FBF9F5] p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-2 border-b border-[#E8E3DA] pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3
                          id="attention-worthy-panel-heading"
                          className="text-xs font-mono uppercase tracking-wider font-semibold text-[#181715]"
                        >
                          Attention-Worthy Development
                        </h3>
                        <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-[#EFECE5] text-[#1B3B6F] border border-[#DDD7CD]">
                          {CONNECTION_STRENGTH_LABEL[activeBriefing.attentionAssessment.connectionStrength]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#57534E] tabular-nums">
                        <span>
                          Materiality:{' '}
                          <strong className="text-[#181715] capitalize">
                            {activeBriefing.attentionAssessment.materiality}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Verification:{' '}
                          <strong className="text-[#181715]">
                            {
                              EVENT_VERIFICATION_LABEL[
                                activeBriefing.attentionAssessment.independentVerification
                                  .eventVerification
                              ]
                            }
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Evidence:{' '}
                          <strong className="text-[#181715]">
                            {
                              ATTENTION_CONFIDENCE_LABEL[
                                activeBriefing.attentionAssessment.confidenceTier
                              ]
                            }
                            {activeBriefing.attentionAssessment.confidence !== null
                              ? ` (${activeBriefing.attentionAssessment.confidence}/100)`
                              : ''}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Mode:{' '}
                          <strong className="text-[#181715]">
                            {activeBriefing.attentionAssessment.analysisMode ===
                            'direct_verified_wire'
                              ? corroboration &&
                                (corroboration.hasPrimaryOfficial ||
                                  corroboration.independentConfirmations >= 1)
                                ? 'Direct Primary/Corroborated Wire'
                                : 'Direct Publisher Wire (Unverified)'
                              : 'AI Analytical'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {activeBriefing.attentionAssessment.independentVerification
                      .eventVerification === 'official_statement_allegation_unverified' && (
                      <p className="text-xs font-mono text-[#925B14] bg-[#FEF9EC] border border-[#E7D4A8] rounded px-3 py-2">
                        {
                          activeBriefing.attentionAssessment.independentVerification
                            .statementVsUnderlyingFactNote
                        }
                      </p>
                    )}

                    <dl className="grid grid-cols-1 gap-3.5 text-sm leading-relaxed">
                      <div>
                        <dt className="text-[11px] font-mono uppercase tracking-wide text-[#57534E] mb-1">
                          What Happened
                        </dt>
                        <dd className="text-[#181715]">
                          {activeBriefing.attentionAssessment.whatHappened}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-mono uppercase tracking-wide text-[#57534E] mb-1">
                          Why It Matters
                        </dt>
                        <dd className="text-[#292524]">
                          {activeBriefing.attentionAssessment.whyItMatters}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-mono uppercase tracking-wide text-[#1B3B6F] mb-1">
                          Exposure
                        </dt>
                        <dd className="text-[#292524]">
                          {activeBriefing.attentionAssessment.exposure}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-mono uppercase tracking-wide text-[#925B14] mb-1">
                          What Is Not Yet Known
                        </dt>
                        <dd className="text-[#292524]">
                          {activeBriefing.attentionAssessment.whatIsNotYetKnown}
                        </dd>
                      </div>
                    </dl>
                  </section>
                )}
              </header>

              {/* Structured Multi-Lens Dossier, Direct Publisher Wire, or Legacy 7-Section Reader */}
              {(() => {
                const ml = activeBriefing.event.sections.multiLensDossier;
                const wire = activeBriefing.event.sections.directWireFallback;

                const formatMetric = (value: number | null, suffix = '', signed = false) => {
                  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
                  const sign = signed && value > 0 ? '+' : '';
                  return `${sign}${value.toFixed(2)}${suffix}`;
                };

                if (wire && !ml) {
                  const dir = wire.active_market_direction;
                  const isVerifiedPrimaryOrCorroborated = Boolean(
                    corroboration &&
                      (corroboration.hasPrimaryOfficial || corroboration.independentConfirmations >= 1)
                  );
                  const hasIngestionTape = [
                    dir.nasdaq_1d_pct,
                    dir.nasdaq_7d_pct,
                    dir.brent_1d_pct,
                    dir.brent_7d_pct,
                    dir.us10y_yield,
                    dir.dxy,
                    dir.vix,
                  ].some((v) => typeof v === 'number' && Number.isFinite(v));
                  const ingestionStamp = dir.captured_at
                    ? `${dir.captured_at.slice(0, 16).replace('T', ' ')} UTC`
                    : 'timestamp unavailable';

                  return (
                    <div className="space-y-8 max-w-[68ch]">
                      <section aria-labelledby="sec-wire-facts">
                        <h3
                          id="sec-wire-facts"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2.5"
                        >
                          {isVerifiedPrimaryOrCorroborated
                            ? '01. Direct Primary/Corroborated Wire — Verified Release'
                            : '01. Direct Publisher Wire — Reported Claims (Single-Source Unverified)'}
                        </h3>
                        <ul className="space-y-2 text-[15px] leading-[1.75] text-[#181715] list-disc pl-5">
                          {wire.verified_facts.map((fact, idx) => (
                            <li key={idx}>{fact}</li>
                          ))}
                        </ul>
                      </section>

                      <section
                        aria-labelledby="sec-wire-source"
                        className="pt-6 border-t border-[#F0ECE4]"
                      >
                        <h3
                          id="sec-wire-source"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2.5"
                        >
                          02. Publisher Source Provenance
                        </h3>
                        <div className="border border-[#E8E3DA] rounded-md px-4 py-3 bg-[#FAF9F6] text-xs space-y-1.5">
                          <div className="font-medium text-[#181715]">
                            {wire.source_name} · {wire.authority_tier}
                          </div>
                          {wire.source_url ? (
                            <a
                              href={wire.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#1B3B6F] hover:underline inline-flex items-center gap-1 break-all"
                            >
                              <span>{wire.source_url}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <p className="text-[#57534E]">Direct institutional wire filing (no external URL supplied).</p>
                          )}
                        </div>
                      </section>

                      <section
                        aria-labelledby="sec-wire-market"
                        className="pt-6 border-t border-[#F0ECE4]"
                      >
                        <h3
                          id="sec-wire-market"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2.5"
                        >
                          03. Tape at Ingestion · {hasIngestionTape ? dir.regime_tag : 'Uncaptured'} ({ingestionStamp})
                        </h3>
                        {hasIngestionTape ? (
                          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4 text-xs font-mono tabular-nums">
                            <div>
                              <dt className="text-[#78716C]">Nasdaq 1D / 7D</dt>
                              <dd className="text-[#181715] font-medium mt-0.5">
                                {formatMetric(dir.nasdaq_1d_pct, '%', true)} / {formatMetric(dir.nasdaq_7d_pct, '%', true)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#78716C]">Brent 1D / 7D</dt>
                              <dd className="text-[#181715] font-medium mt-0.5">
                                {formatMetric(dir.brent_1d_pct, '%', true)} / {formatMetric(dir.brent_7d_pct, '%', true)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#78716C]">US10Y / DXY</dt>
                              <dd className="text-[#181715] font-medium mt-0.5">
                                {formatMetric(dir.us10y_yield, '%')} / {formatMetric(dir.dxy)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#78716C]">VIX</dt>
                              <dd className="text-[#181715] font-medium mt-0.5">
                                {formatMetric(dir.vix)}
                              </dd>
                            </div>
                          </dl>
                        ) : (
                          <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md px-4 py-3 text-xs text-[#57534E]">
                            Market tape was uncaptured at ingestion ({ingestionStamp}); historical prices are never retroactively fabricated. See <strong>Reference Live Market / Current Live Tape</strong> in the header above for live market readings.
                          </div>
                        )}
                      </section>

                      <section
                        aria-labelledby="sec-wire-baskets"
                        className="pt-6 border-t border-[#F0ECE4]"
                      >
                        <h3
                          id="sec-wire-baskets"
                          className="text-xs font-mono font-semibold text-[#1B3B6F] tracking-wide mb-2"
                        >
                          04. Matched Basket Tags & Stake Alignment
                        </h3>
                        <p className="text-[15px] leading-[1.75] text-[#181715] mb-3">
                          {activeBriefing.personalizedRelevanceText}
                        </p>
                        <p className="text-xs font-mono text-[#57534E]">
                          Basket tags: {wire.matched_basket_tags.join(' · ')}
                        </p>
                      </section>

                      <section
                        aria-labelledby="sec-wire-boundary"
                        className="pt-6 border-t border-[#F0ECE4]"
                      >
                        <h3
                          id="sec-wire-boundary"
                          className="text-xs font-mono font-semibold text-[#9A5B13] tracking-wide mb-2"
                        >
                          05. Verification Scope & Non-Advisory Boundary
                        </h3>
                        <p className="text-[15px] leading-[1.75] text-[#292524]">
                          {activeBriefing.event.sections.uncertainty}
                        </p>
                      </section>
                    </div>
                  );
                }

                if (ml) {
                  const dir = ml.why_it_matters.active_market_direction;
                  const hp = ml.event_buildup_and_sector_actions.historical_parallel;
                  return (
                    <div className="space-y-8 max-w-[68ch]">
                      <section aria-labelledby="sec-event">
                        <h3
                          id="sec-event"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                        >
                          01. What Happened — Verified Catalyst & Facts
                        </h3>
                        <p className="text-[15px] leading-[1.75] text-[#181715] font-medium mb-3">
                          {ml.what_happened.verified_catalyst}
                        </p>
                        <ul className="space-y-1.5 text-[15px] leading-[1.7] text-[#292524] list-disc pl-5 mb-3">
                          {ml.what_happened.confirmed_facts.map((fact, idx) => (
                            <li key={idx}>{fact}</li>
                          ))}
                        </ul>
                        <p className="text-sm leading-relaxed text-[#44403C]">
                          <span className="font-mono text-xs uppercase text-[#78716C] mr-1.5">
                            Cross-Institutional Corroboration:
                          </span>
                          {ml.what_happened.cross_institutional_corroboration}
                        </p>
                      </section>

                      <section
                        aria-labelledby="sec-verification"
                        className="pt-6 border-t border-[#F0ECE4]"
                      >
                        <h3
                          id="sec-verification"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                        >
                          02. Verification — Sources and Evidence
                        </h3>
                        <p className="text-[15px] leading-[1.75] text-[#292524] mb-4">
                          {activeBriefing.event.sections.verification}
                        </p>
                        <div className="border border-[#E8E3DA] rounded-md divide-y divide-[#EFECE5] bg-[#FAF9F6]">
                          {activeBriefing.event.sources.map((src, idx) => (
                            <div
                              key={`${src.publisher}-${idx}`}
                              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-[#181715] flex items-center gap-1.5">
                                  {src.url ? (
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="hover:text-[#1B3B6F] underline decoration-[#C7C0B5] underline-offset-2 inline-flex items-center gap-1"
                                    >
                                      <span>{src.title}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span>{src.title}</span>
                                  )}
                                </div>
                                <div className="text-[#57534E] mt-0.5">
                                  {src.publisher} · {src.tier}
                                </div>
                              </div>
                              <span className="font-mono text-[#78716C] tabular-nums shrink-0">
                                {formatUtcTime(src.publishedAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section aria-labelledby="sec-buildup" className="pt-6 border-t border-[#F0ECE4] space-y-4">
                        <h3
                          id="sec-buildup"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide"
                        >
                          03. Event Buildup, Sector Actions & Historical Parallel
                        </h3>

                        <div>
                          <p className="text-xs font-mono text-[#78716C] mb-1.5">Buildup Sequence</p>
                          <ol className="space-y-1.5 text-sm leading-relaxed text-[#292524] list-decimal pl-5">
                            {ml.event_buildup_and_sector_actions.buildup_sequence.map((step, idx) => (
                              <li key={idx}>{step}</li>
                            ))}
                          </ol>
                        </div>

                        <div>
                          <p className="text-xs font-mono text-[#78716C] mb-1.5">Concerned Sector & Institutional Actions</p>
                          <ul className="space-y-1.5 text-sm leading-relaxed text-[#292524] list-disc pl-5">
                            {ml.event_buildup_and_sector_actions.concerned_sector_actions.map((act, idx) => (
                              <li key={idx}>{act}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4 space-y-2 text-sm">
                          <p className="text-xs font-mono font-semibold text-[#181715]">
                            Historical Parallel · {hp.episode}
                          </p>
                          <p className="text-[#292524] leading-relaxed">
                            <span className="font-medium text-[#181715]">Transmission then: </span>
                            {hp.transmission_then}
                          </p>
                          <p className="text-[#292524] leading-relaxed">
                            <span className="font-medium text-[#181715]">Structural difference today: </span>
                            {hp.structural_difference_today}
                          </p>
                        </div>
                      </section>

                      <section aria-labelledby="sec-why" className="pt-6 border-t border-[#F0ECE4] space-y-4">
                        <h3
                          id="sec-why"
                          className="text-xs font-mono font-semibold text-[#1B3B6F] tracking-wide"
                        >
                          04. Why It Matters — Active Regime & Causal Chain
                        </h3>

                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4 text-xs font-mono tabular-nums">
                          <div>
                            <dt className="text-[#78716C]">Regime</dt>
                            <dd className="text-[#181715] font-medium mt-0.5 break-words">{dir.regime_tag}</dd>
                          </div>
                          <div>
                            <dt className="text-[#78716C]">Nasdaq 1D / 7D</dt>
                            <dd className="text-[#181715] font-medium mt-0.5">
                              {formatMetric(dir.nasdaq_1d_pct, '%', true)} / {formatMetric(dir.nasdaq_7d_pct, '%', true)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#78716C]">Brent 1D / 7D</dt>
                            <dd className="text-[#181715] font-medium mt-0.5">
                              {formatMetric(dir.brent_1d_pct, '%', true)} / {formatMetric(dir.brent_7d_pct, '%', true)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#78716C]">US10Y / DXY / VIX</dt>
                            <dd className="text-[#181715] font-medium mt-0.5">
                              {formatMetric(dir.us10y_yield, '%')} · {formatMetric(dir.dxy)} · {formatMetric(dir.vix)}
                            </dd>
                          </div>
                        </dl>

                        <p className="text-[15px] leading-[1.75] text-[#181715]">
                          {ml.why_it_matters.regime_amplification}
                        </p>

                        <div>
                          <p className="text-xs font-mono text-[#78716C] mb-1.5">Causal Chain</p>
                          <ol className="space-y-1.5 text-sm leading-relaxed text-[#292524] list-decimal pl-5">
                            {ml.why_it_matters.causal_chain.map((link, idx) => (
                              <li key={idx}>{link}</li>
                            ))}
                          </ol>
                        </div>

                        <p className="text-xs font-mono text-[#57534E]">
                          Analytical lenses: {ml.why_it_matters.selected_analytical_lenses.join(' · ')}
                        </p>
                      </section>

                      <section aria-labelledby="sec-where" className="pt-6 border-t border-[#F0ECE4] space-y-4">
                        <h3
                          id="sec-where"
                          className="text-xs font-mono font-semibold text-[#57534E] tracking-wide"
                        >
                          05. Where It Lands — Exposure & Counterfactual Balance
                        </h3>
                        <p className="text-xs font-mono text-[#57534E]">
                          Matched baskets: {ml.where_it_lands.matched_user_baskets.join(' · ')}
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                          <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4">
                            <p className="text-xs font-mono font-semibold text-[#9B1C1C] mb-2.5">
                              Heaviest Pressure Exposures
                            </p>
                            <ul className="space-y-2 text-sm leading-relaxed text-[#292524] list-disc pl-4">
                              {ml.where_it_lands.heaviest_pressure_exposures.map((point, idx) => (
                                <li key={idx}>{point}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4">
                            <p className="text-xs font-mono font-semibold text-[#1D5B3F] mb-2.5">
                              Insulated or Beneficiary Exposures
                            </p>
                            <ul className="space-y-2 text-sm leading-relaxed text-[#292524] list-disc pl-4">
                              {ml.where_it_lands.insulated_or_beneficiary_exposures.map((point, idx) => (
                                <li key={idx}>{point}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <p className="text-sm leading-relaxed text-[#292524]">
                          <span className="font-medium text-[#181715]">Two-sided counterfactual: </span>
                          {ml.where_it_lands.counterfactual_two_sided_interpretation}
                        </p>
                        <p className="text-sm leading-relaxed text-[#292524]">
                          <span className="font-medium text-[#181715]">Recovery horizon: </span>
                          {ml.where_it_lands.recovery_horizon_impact}
                        </p>
                      </section>

                      <section aria-labelledby="sec-uncertainty" className="pt-6 border-t border-[#F0ECE4]">
                        <h3
                          id="sec-uncertainty"
                          className="text-xs font-mono font-semibold text-[#9A5B13] tracking-wide mb-2"
                        >
                          06. What Remains Unconfirmed & Boundary Notice
                        </h3>
                        <ul className="space-y-1.5 text-sm leading-relaxed text-[#292524] list-disc pl-5 mb-3">
                          {ml.what_remains_unconfirmed.map((gap, idx) => (
                            <li key={idx}>{gap}</li>
                          ))}
                        </ul>
                        <p className="text-xs text-[#57534E]">
                          {activeBriefing.event.sections.uncertainty}
                        </p>
                      </section>
                    </div>
                  );
                }

                return (
                  <div className="space-y-8 max-w-[68ch]">
                    <section aria-labelledby="sec-event">
                      <h3
                        id="sec-event"
                        className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                      >
                        01. Event — What Happened
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#181715]">
                        {activeBriefing.event.sections.event}
                      </p>
                    </section>

                    <section
                      aria-labelledby="sec-verification"
                      className="pt-6 border-t border-[#F0ECE4]"
                    >
                      <h3
                        id="sec-verification"
                        className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                      >
                        02. Verification — Sources and Evidence
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#292524] mb-3">
                        {activeBriefing.event.sections.verification}
                      </p>

                      {corroboration && (
                        <p className="text-xs font-mono text-[#57534E] bg-[#FAF9F6] border border-[#E8E3DA] rounded-md px-3.5 py-2.5 mb-3">
                          Provenance audit: {corroboration.summary}
                        </p>
                      )}

                      <div className="border border-[#E8E3DA] rounded-md divide-y divide-[#EFECE5] bg-[#FAF9F6]">
                        {(corroboration?.classifiedSources ?? activeBriefing.event.sources.map((src) => ({
                          source: src,
                          role: src.provenanceRole ?? ('independent_reporting_same_disclosure' as SourceProvenanceRole),
                          rationale: '',
                        }))).map(({ source: src, role }, idx) => (
                          <div
                            key={`${src.publisher}-${idx}`}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#181715] flex items-center gap-1.5">
                                {src.url ? (
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-[#1B3B6F] underline decoration-[#C7C0B5] underline-offset-2 inline-flex items-center gap-1"
                                  >
                                    <span>{src.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span>{src.title}</span>
                                )}
                              </div>
                              <div className="text-[#57534E] mt-0.5">
                                {src.publisher} · {src.tier} ·{' '}
                                <span className="font-mono text-[#181715]">
                                  {PROVENANCE_ROLE_LABEL[role]}
                                </span>
                              </div>
                            </div>
                            <span className="font-mono text-[#78716C] tabular-nums shrink-0">
                              {formatUtcTime(src.publishedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section aria-labelledby="sec-context" className="pt-6 border-t border-[#F0ECE4]">
                      <h3
                        id="sec-context"
                        className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                      >
                        03. Context — Why It Happened
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#292524]">
                        {activeBriefing.event.sections.context}
                      </p>
                    </section>

                    <section aria-labelledby="sec-relevance" className="pt-6 border-t border-[#F0ECE4]">
                      <h3
                        id="sec-relevance"
                        className="text-xs font-mono font-semibold text-[#1B3B6F] tracking-wide mb-2.5"
                      >
                        04. Profile-Specific Relevance — Tailored to{' '}
                        {activeProfile.shortLabel ?? activeProfile.displayName ?? activeProfile.id}
                      </h3>
                      {activeBriefing.tailoredAnalysis ? (
                        <div className="space-y-3 bg-[#FAF9F6] border border-[#E2DDD5] rounded-md p-4">
                          <p className="text-xs font-mono text-[#57534E]">
                            Analytical Question: {activeBriefing.tailoredAnalysis.analyticalQuestion}
                          </p>
                          <div className="space-y-2.5 text-sm leading-relaxed text-[#181715]">
                            <p>
                              <span className="font-mono text-xs uppercase font-semibold text-[#57534E] mr-2">
                                WHAT:
                              </span>
                              {activeBriefing.tailoredAnalysis.what}
                            </p>
                            <p>
                              <span className="font-mono text-xs uppercase font-semibold text-[#1B3B6F] mr-2">
                                WHY:
                              </span>
                              {activeBriefing.tailoredAnalysis.why}
                            </p>
                            <p>
                              <span className="font-mono text-xs uppercase font-semibold text-[#1D5B3F] mr-2">
                                WHERE:
                              </span>
                              {activeBriefing.tailoredAnalysis.where}
                            </p>
                            <p>
                              <span className="font-mono text-xs uppercase font-semibold text-[#9A5B13] mr-2">
                                UNCONFIRMED:
                              </span>
                              {activeBriefing.tailoredAnalysis.unconfirmed}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[15px] leading-[1.75] text-[#181715]">
                          {activeBriefing.personalizedRelevanceText}
                        </p>
                      )}
                    </section>

                    <section
                      aria-labelledby="sec-implications"
                      className="pt-6 border-t border-[#F0ECE4]"
                    >
                      <h3
                        id="sec-implications"
                        className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                      >
                        05. Implications — Potential Positive and Negative Consequences
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#292524] mb-4">
                        {activeBriefing.event.sections.implications.neutralSummary}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4">
                          <p className="text-xs font-mono font-semibold text-[#1D5B3F] mb-2.5">
                            Potential Positive Consequences
                          </p>
                          <ul className="space-y-2 text-sm leading-relaxed text-[#292524] list-disc pl-4">
                            {activeBriefing.event.sections.implications.positive.map((point, idx) => (
                              <li key={idx}>{point}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4">
                          <p className="text-xs font-mono font-semibold text-[#9B1C1C] mb-2.5">
                            Potential Negative Consequences
                          </p>
                          <ul className="space-y-2 text-sm leading-relaxed text-[#292524] list-disc pl-4">
                            {activeBriefing.event.sections.implications.negative.map((point, idx) => (
                              <li key={idx}>{point}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </section>

                    <section aria-labelledby="sec-history" className="pt-6 border-t border-[#F0ECE4]">
                      <h3
                        id="sec-history"
                        className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2"
                      >
                        06. Historical Context — Relevant Precedents
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#292524]">
                        {activeBriefing.event.sections.historicalContext}
                      </p>
                    </section>

                    <section
                      aria-labelledby="sec-uncertainty"
                      className="pt-6 border-t border-[#F0ECE4]"
                    >
                      <h3
                        id="sec-uncertainty"
                        className="text-xs font-mono font-semibold text-[#9A5B13] tracking-wide mb-2"
                      >
                        07. Uncertainty — What Is Not Yet Established
                      </h3>
                      <p className="text-[15px] leading-[1.75] text-[#292524]">
                        {activeBriefing.event.sections.uncertainty}
                      </p>
                    </section>
                  </div>
                );
              })()}

              {/* Phase 08 Continuous Monitoring Log & Consolidated Records */}
              <footer className="mt-10 pt-8 border-t border-[#E2DDD5] space-y-6">
                <div>
                  <h4 className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-3">
                    Continuous Monitoring Record (Material Updates Only)
                  </h4>
                  <ol className="space-y-3">
                    {activeBriefing.event.updates.map((upd) => (
                      <li
                        key={upd.id}
                        className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 text-sm"
                      >
                        <span className="font-mono text-xs text-[#78716C] tabular-nums shrink-0 w-36">
                          {upd.timestamp.slice(0, 10)} · {formatUtcTime(upd.timestamp)}
                        </span>
                        <div>
                          <span className="font-medium text-[#181715]">{upd.deltaType}: </span>
                          <span className="text-[#44403C]">{upd.summary}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                {activeBriefing.consolidatedEvents.length > 0 && (
                  <div className="pt-5 border-t border-[#F0ECE4]">
                    <h4 className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2.5">
                      Consolidated Cluster Developments
                    </h4>
                    <div className="space-y-2">
                      {activeBriefing.consolidatedEvents.map((child) => (
                        <div
                          key={child.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm bg-[#FAF9F6] border border-[#E8E3DA] rounded-md px-4 py-3"
                        >
                          <div>
                            <span className="font-mono text-xs text-[#57534E] mr-2">
                              {child.accessionCode}
                            </span>
                            <span className="text-[#181715] font-medium">{child.headline}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onInspectPoolEvent(child.id)}
                            className="text-xs font-medium text-[#1B3B6F] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                          >
                            Inspect in Pool
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {connectedEvents.length > 0 && (
                  <div className="pt-5 border-t border-[#F0ECE4]">
                    <h4 className="text-xs font-mono font-semibold text-[#57534E] tracking-wide mb-2.5">
                      Connected Central Pool Developments
                    </h4>
                    <div className="flex flex-wrap gap-4">
                      {connectedEvents.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onInspectPoolEvent(rel.id)}
                          className="text-left text-xs text-[#1B3B6F] hover:underline cursor-pointer"
                        >
                          {rel.accessionCode}: {rel.headline}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {compliance && (
                  <div className="pt-5 border-t border-[#F0ECE4] flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
                    <span>
                      Compliance verification:{' '}
                      {compliance.valid
                        ? activeBriefing.event.sections.multiLensDossier
                          ? 'Multi-Lens JSON Dossier complete · Non-advisory standard confirmed'
                          : activeBriefing.event.sections.directWireFallback
                            ? corroboration &&
                              (corroboration.hasPrimaryOfficial || corroboration.independentConfirmations >= 1)
                              ? 'Direct Primary/Corroborated Wire · Verified primary/corroborated reporting · Non-advisory standard confirmed'
                              : 'Direct Publisher Wire · Single-source reported claims · Non-advisory standard confirmed'
                            : '7 of 7 sections complete · Non-advisory standard confirmed'
                        : 'Review required'}
                    </span>
                    <span>Intelligence only — no recommendations or opinions.</span>
                  </div>
                )}
              </footer>
            </article>
          )}
        </div>
      )}

      <DossierExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        initialScope={exportInitialScope}
        distribution={distribution}
        briefing={activeBriefing}
        wholePicture={computedWholePicture}
        profile={activeProfile}
        marketContext={marketContext}
        editionDateKey={editionDateKey}
      />
    </div>
  );
}
