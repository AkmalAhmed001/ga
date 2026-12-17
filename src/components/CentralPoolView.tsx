import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  CentralPoolEvent,
  DistributionDisposition,
  DistributionResult,
  IntelligenceDomain,
  MarketContextSnapshot,
  SchedulerState,
  SourceProviderStatus,
  UserProfile,
  PersonaSector,
  RippleAlert,
  OpportunityAlert,
} from '../intelligence/types';
import {
  analyzeEventCatalysts,
  buildPoolComparisonMatrix,
  calculateCorroborationScore,
  deriveMarketRegimeSnapshot,
} from '../intelligence/engine';
import { SourceHealthInspector } from './SourceHealthInspector';
import { TransmissionMap } from './TransmissionMap';
import {
  formatAttentionTierLabel,
  formatComparisonLaneLabel,
  formatShortReasonCode,
  ProfileComparisonPanel,
} from './ProfileComparisonPanel';

interface CentralPoolViewProps {
  poolEvents: CentralPoolEvent[];
  distribution: DistributionResult;
  userProfile: UserProfile;
  profiles: UserProfile[];
  userSectors: PersonaSector[];
  marketContext?: MarketContextSnapshot | null;
  sources: SourceProviderStatus[];
  scheduler: SchedulerState | null;
  pollingSourceId: string | null;
  onPollSource: (sourceId: string) => void;
  onUpdateScheduler: (patch: { enabled?: boolean; intervalMinutes?: number }) => void;
  selectedEventId: string | null;
  onSelectEvent: (eventId: string) => void;
  onOpenBriefing: (eventId: string) => void;
  onJumpToUserBriefing: (userId: string, eventId?: string) => void;
  onExportDatabase?: () => void;
  isExportingDatabase?: boolean;
}

type PoolSubView = 'ledger' | 'comparison' | 'sources' | 'transmission';
type DomainFilter = 'all' | IntelligenceDomain;
type DispositionFilter = 'all' | 'dispatched' | 'consolidated' | 'held';

function getDispositionColorClass(disposition: DistributionDisposition): string {
  switch (disposition) {
    case DistributionDisposition.CRITICAL_OVERRIDE:
      return 'text-[#9B1C1C] font-medium';
    case DistributionDisposition.DISPATCHED:
      return 'text-[#1D5B3F] font-medium';
    case DistributionDisposition.CONSOLIDATED:
      return 'text-[#1B3B6F] font-medium';
    default:
      return 'text-[#78716C]';
  }
}

export function CentralPoolView({
  poolEvents,
  distribution,
  userProfile,
  profiles,
  userSectors,
  marketContext,
  sources,
  scheduler,
  pollingSourceId,
  onPollSource,
  onUpdateScheduler,
  selectedEventId,
  onSelectEvent,
  onOpenBriefing,
  onJumpToUserBriefing,
  onExportDatabase,
  isExportingDatabase = false,
}: CentralPoolViewProps) {
  const [subView, setSubView] = useState<PoolSubView>('ledger');
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [dispositionFilter, setDispositionFilter] = useState<DispositionFilter>('all');

  const liveSourceCount = sources.filter((s) => s.status === 'Live').length;

  const comparisonMatrix = useMemo(
    () =>
      buildPoolComparisonMatrix(
        poolEvents,
        profiles.length > 0 ? profiles : [userProfile],
        undefined,
        deriveMarketRegimeSnapshot(marketContext)
      ),
    [poolEvents, profiles, userProfile, marketContext]
  );

  const filteredEvents = useMemo(() => {
    return poolEvents.filter((event) => {
      if (domainFilter !== 'all' && event.domain !== domainFilter) return false;

      const evalEntry = distribution.evaluations[event.id];
      if (!evalEntry) return true;

      if (dispositionFilter === 'dispatched') {
        return (
          evalEntry.disposition === DistributionDisposition.DISPATCHED ||
          evalEntry.disposition === DistributionDisposition.CRITICAL_OVERRIDE
        );
      }
      if (dispositionFilter === 'consolidated') {
        return evalEntry.disposition === DistributionDisposition.CONSOLIDATED;
      }
      if (dispositionFilter === 'held') {
        return (
          evalEntry.disposition === DistributionDisposition.HELD_BELOW_THRESHOLD ||
          evalEntry.disposition === DistributionDisposition.HELD_QUOTA_REACHED
        );
      }
      return true;
    });
  }, [poolEvents, domainFilter, dispositionFilter, distribution.evaluations]);

  const activeEvent = useMemo(() => {
    if (filteredEvents.length === 0) return null;
    return filteredEvents.find((e) => e.id === selectedEventId) ?? filteredEvents[0];
  }, [filteredEvents, selectedEventId]);

  const activeComparisonRow = useMemo(() => {
    if (!activeEvent) return null;
    return comparisonMatrix.rows.find((row) => row.event.id === activeEvent.id) ?? null;
  }, [activeEvent, comparisonMatrix.rows]);

  const activeEvaluation = activeEvent ? distribution.evaluations[activeEvent.id] : null;
  const activeCorroboration = activeEvent
    ? calculateCorroborationScore(activeEvent.sources, activeEvent.deduplicatedCount)
    : null;
  const activeCatalystAudit = activeEvent ? analyzeEventCatalysts(activeEvent) : null;
  const isDispatchedForUser =
    activeEvaluation?.disposition === DistributionDisposition.DISPATCHED ||
    activeEvaluation?.disposition === DistributionDisposition.CRITICAL_OVERRIDE;

  const handleInspectFromComparison = (eventId: string) => {
    setDomainFilter('all');
    setDispositionFilter('all');
    onSelectEvent(eventId);
    setSubView('ledger');
  };

  return (
    <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-8">
      <section className="border-b border-[#DDD7CD] pb-6 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-xs font-mono text-[#57534E] tracking-wide mb-2">
              Phase 03 · Shared Data Repository
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715]">
              Central Intelligence Pool
            </h1>
            <p className="text-sm text-[#57534E] mt-2 leading-relaxed">
              Every verified, deduplicated global development is stored once in this shared ledger
              before personal matching. Personal profiles remain strictly isolated from this pool.
            </p>
          </div>

          <div className="text-xs font-mono text-[#44403C] tabular-nums flex flex-wrap gap-x-5 gap-y-1">
            <span>
              Total records:{' '}
              <strong className="text-[#181715] font-semibold">{poolEvents.length}</strong>
            </span>
            <span aria-hidden="true" className="text-[#C7C0B5]">
              /
            </span>
            <span>
              Live sources:{' '}
              <strong className="text-[#181715] font-semibold">
                {liveSourceCount} of {sources.length}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#C7C0B5]">
              /
            </span>
            <span>
              Sources merged:{' '}
              <strong className="text-[#181715] font-semibold">
                {poolEvents.reduce((acc, item) => acc + item.deduplicatedCount, 0)}
              </strong>
            </span>
            {onExportDatabase && (
              <button
                type="button"
                onClick={onExportDatabase}
                disabled={isExportingDatabase}
                className="inline-flex items-center gap-1.5 h-8 px-3 font-sans text-xs font-medium text-[#181715] bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#1B3B6F]" aria-hidden="true" />
                <span>{isExportingDatabase ? 'Exporting DB…' : 'Export All DB (.json)'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-view Switcher: Event Ledger vs Broad vs Specific vs Live Source Health */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Central Pool workspace views"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5] overflow-x-auto max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'ledger'}
              onClick={() => setSubView('ledger')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'ledger'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715]'
              }`}
            >
              Shared Event Ledger ({poolEvents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'comparison'}
              onClick={() => setSubView('comparison')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'comparison'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715]'
              }`}
            >
              Broad vs. Specific ({comparisonMatrix.summaries.length} Users)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'sources'}
              onClick={() => setSubView('sources')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'sources'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715]'
              }`}
            >
              Sources &amp; Health ({liveSourceCount}/{sources.length} live)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'transmission'}
              onClick={() => setSubView('transmission')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'transmission'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715]'
              }`}
            >
              🔗 Transmission Map ({distribution.rippleAlerts?.length ?? 0} + {distribution.opportunityAlerts?.length ?? 0})
            </button>
          </div>
        </div>

        {/* Filter Controls (shown on Event Ledger) */}
        {subView === 'ledger' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div
            role="group"
            aria-label="Filter Central Pool by domain"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5] overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All Domains' },
                { id: IntelligenceDomain.FINANCIAL_MARKETS, label: 'Financial Markets' },
                { id: IntelligenceDomain.GLOBAL_ECONOMICS, label: 'Global Economics' },
                { id: IntelligenceDomain.GEOPOLITICS, label: 'Geopolitics' },
              ] as Array<{ id: DomainFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDomainFilter(opt.id)}
                aria-pressed={domainFilter === opt.id}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  domainFilter === opt.id
                    ? 'bg-white text-[#181715] shadow-xs'
                    : 'text-[#57534E] hover:text-[#181715]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filter Central Pool by disposition"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5]"
          >
            {(
              [
                { id: 'all', label: 'All States' },
                { id: 'dispatched', label: 'Dispatched' },
                { id: 'consolidated', label: 'Consolidated' },
                { id: 'held', label: 'Held' },
              ] as Array<{ id: DispositionFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDispositionFilter(opt.id)}
                aria-pressed={dispositionFilter === opt.id}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  dispositionFilter === opt.id
                    ? 'bg-white text-[#181715] shadow-xs'
                    : 'text-[#57534E] hover:text-[#181715]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        )}
      </section>

      {subView === 'sources' ? (
        <SourceHealthInspector
          sources={sources}
          scheduler={scheduler}
          pollingSourceId={pollingSourceId}
          onPollSource={onPollSource}
          onUpdateScheduler={onUpdateScheduler}
        />
      ) : subView === 'comparison' ? (
        <ProfileComparisonPanel
          matrix={comparisonMatrix}
          activeUserId={userProfile.id}
          onInspectEventInLedger={handleInspectFromComparison}
          onJumpToUserBriefing={onJumpToUserBriefing}
        />
      ) : subView === 'transmission' ? (
        <TransmissionMap
          poolEvents={poolEvents}
          userSectors={userSectors}
          rippleAlerts={distribution.rippleAlerts ?? []}
          opportunityAlerts={distribution.opportunityAlerts ?? []}
          selectedEventId={selectedEventId}
          onSelectEvent={onSelectEvent}
          onClose={() => setSubView('ledger')}
        />
      ) : (
      <>
      {/* High-Density Institutional Ledger Table */}
      <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden mb-8">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2DDD5] bg-[#FAF9F6] text-[11px] font-mono text-[#57534E]">
                <th className="py-3 px-4 font-medium whitespace-nowrap">Accession</th>
                <th className="py-3 px-4 font-medium">Development</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Verification</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Global</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Personal</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Filings</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Disposition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-sm">
              {filteredEvents.map((event) => {
                const evaluation = distribution.evaluations[event.id];
                const isSelected = activeEvent?.id === event.id;
                return (
                  <tr
                    key={event.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#F3F5F9]' : 'hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <td className="py-3.5 px-4 font-mono text-xs text-[#57534E] whitespace-nowrap tabular-nums">
                      {event.accessionCode}
                    </td>
                    <td className="py-3.5 px-4 min-w-[280px]">
                      <button
                        type="button"
                        onClick={() => onSelectEvent(event.id)}
                        className="text-left font-medium text-[#181715] hover:text-[#1B3B6F] transition-colors cursor-pointer block"
                      >
                        {event.headline}
                      </button>
                      <span className="text-xs text-[#78716C]">
                        {event.domain} · {event.region}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#44403C] whitespace-nowrap">
                      {event.verificationLevel}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums text-[#181715]">
                      {event.globalSignificance}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums text-[#181715]">
                      {evaluation?.relevance.score ?? 0}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums text-[#57534E]">
                      {event.deduplicatedCount}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          evaluation
                            ? getDispositionColorClass(evaluation.disposition)
                            : 'text-[#78716C]'
                        }
                      >
                        {evaluation?.disposition ?? 'Recorded'}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {filteredEvents.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-sm text-[#57534E]">
                    No Central Pool records match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Event Inspector & Phase 06-07 Live 3-User Routing Matrix */}
      {activeEvent && activeEvaluation && activeComparisonRow && (
        <section
          aria-labelledby="pool-inspector-heading"
          className="bg-white border border-[#E2DDD5] rounded-md p-6 sm:p-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 border-b border-[#EFECE5] pb-6 mb-6">
            <div className="max-w-3xl">
              <p className="text-xs font-mono text-[#57534E] mb-1.5 tabular-nums">
                {activeEvent.accessionCode} · Cluster {activeEvent.clusterId} ·{' '}
                {activeEvent.deduplicatedCount} deduplicated reports
              </p>
              <h2
                id="pool-inspector-heading"
                className="font-editorial text-2xl font-medium text-[#181715]"
              >
                {activeEvent.headline}
              </h2>
              <p className="text-sm text-[#44403C] mt-2 leading-relaxed">
                <strong className="text-[#181715] font-medium">
                  Active desk audit ({userProfile.shortLabel ?? userProfile.id}):
                </strong>{' '}
                {activeEvaluation.reason}
              </p>
            </div>

            {isDispatchedForUser && (
              <button
                type="button"
                onClick={() => onOpenBriefing(activeEvent.id)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
              >
                Open Full 7-Section Report
              </button>
            )}
          </div>

          {/* Corroboration & Source Authority Provenance Breakdown */}
          {activeCorroboration && (
            <div className="border-b border-[#EFECE5] pb-6 mb-6 space-y-3">
              <h3 className="text-xs font-mono font-semibold text-[#57534E] tracking-wide">
                Phase 03 · Corroboration, Provenance &amp; Catalyst Audit
              </h3>
              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs bg-[#FAF9F6] border border-[#E8E3DA] rounded-md p-4">
                <div>
                  <dt className="text-[#78716C] mb-0.5">Provenance Score</dt>
                  <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                    {activeCorroboration.score} / 100
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C] mb-0.5">Original Disclosures</dt>
                  <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                    {activeCorroboration.originalDisclosures}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C] mb-0.5">Independent Confirms</dt>
                  <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                    {activeCorroboration.independentConfirmations}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C] mb-0.5">Same-Disclosure Wire</dt>
                  <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                    {activeCorroboration.sameDisclosureReporting}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C] mb-0.5">Syndicated / Repeated</dt>
                  <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                    {activeCorroboration.syndicatedOrRepeated} (0 pts)
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-[#57534E]">{activeCorroboration.summary}</p>
              {activeCatalystAudit && activeCatalystAudit.isMultiCatalyst && (
                <p className="text-xs text-[#292524] bg-[#FAF9F6] border border-[#E8E3DA] rounded-md px-3.5 py-2.5">
                  <span className="font-mono font-semibold text-[#57534E] mr-1.5">
                    Catalyst Decomposition:
                  </span>
                  {activeCatalystAudit.auditNote}
                </p>
              )}
            </div>
          )}

          {/* Phase 06–07 Live 3-User Routing Matrix (Real SQLite Profiles) */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
              <div>
                <h3 className="text-xs font-mono font-semibold text-[#57534E] tracking-wide uppercase">
                  Phase 06–07 · Live 3-User Routing Matrix (One Central Event, Three Isolated Desks)
                </h3>
                <p className="text-xs text-[#78716C] mt-1">
                  Real-time comparison across all three persisted SQLite profiles showing how Broad
                  vs. Specific matching routes this exact Central Bible record.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubView('comparison')}
                className="text-xs font-medium text-[#1B3B6F] hover:text-[#142D57] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-end"
              >
                Open Full Pool Selectivity Matrix &rarr;
              </button>
            </div>

            <div className="border border-[#E2DDD5] rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#E2DDD5]">
              {activeComparisonRow.cells.map((cell) => {
                const lane = formatComparisonLaneLabel(cell);
                const isSpecific = cell.tier === 'specific';
                const isCurrentUser = cell.profileId === userProfile.id;
                return (
                  <div
                    key={cell.profileId}
                    className={`p-5 flex flex-col justify-between ${
                      isCurrentUser ? 'bg-[#FAF9F6]' : 'bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`text-[11px] font-mono uppercase tracking-wider font-semibold ${
                            isSpecific ? 'text-[#1D5B3F]' : 'text-[#1B3B6F]'
                          }`}
                        >
                          {isSpecific ? 'Specific · 3 Sleeves' : 'Broad · Finance/Macro'}
                        </span>
                        {isCurrentUser && (
                          <span className="text-[11px] font-mono text-[#57534E]">Active</span>
                        )}
                      </div>

                      <h4 className="font-editorial text-lg font-medium text-[#181715]">
                        {cell.displayName}
                      </h4>

                      <dl className="mt-3 pt-3 border-t border-[#EFECE5] space-y-1.5 text-xs">
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="text-[#78716C]">Routing Lane</dt>
                          <dd className={lane.colorClass}>{lane.label}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="text-[#78716C]">Analytical Tier</dt>
                          <dd className={formatAttentionTierLabel(cell.attentionAssessment?.classification).colorClass}>
                            {formatAttentionTierLabel(cell.attentionAssessment?.classification).label}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="text-[#78716C]">Audit Code</dt>
                          <dd className="font-mono text-[11px] text-[#44403C]">
                            {formatShortReasonCode(cell.reasonCode)}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="text-[#78716C]">Relevance Score</dt>
                          <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                            {cell.relevanceScore} / 100
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="text-[#78716C]">Matched Stake</dt>
                          <dd className="text-right font-medium text-[#181715]">
                            {cell.matchedPrioritySlot
                              ? `Priority 0${cell.matchedPrioritySlot}`
                              : cell.track === 'blind_spot'
                                ? 'Global Blind Spot'
                                : 'None'}
                          </dd>
                        </div>
                      </dl>

                      {cell.matchedKeywords.length > 0 ? (
                        <p className="mt-3 text-[11px] font-mono text-[#57534E]">
                          <span className="text-[#78716C]">Matched terms:</span>{' '}
                          {cell.matchedKeywords.join(', ')}
                        </p>
                      ) : cell.suppressionDetail && cell.suppressionDetail !== cell.reason ? (
                        <p className="mt-3 text-[11px] text-[#78716C] leading-relaxed">
                          {cell.suppressionDetail}
                        </p>
                      ) : null}

                      {cell.escalationBasis === 'systemic_severity_override' && (
                        <p className="mt-3 text-[11px] font-medium text-[#9B1C1C] bg-[#FEF2F2] border border-[#9B1C1C]/20 rounded px-2.5 py-1.5 leading-relaxed">
                          {cell.escalationExplanation}
                        </p>
                      )}

                      {cell.escalationBasis === 'global_blind_spot_contagion' && (
                        <p className="mt-3 text-[11px] text-[#1B3B6F] bg-[#F8FAFC] border border-[#1B3B6F]/20 rounded px-2.5 py-1.5 leading-relaxed">
                          {cell.escalationExplanation}
                        </p>
                      )}

                      {cell.tailoredAnalysis ? (
                        <div className="mt-3 pt-3 border-t border-[#EFECE5] space-y-2 text-xs text-[#44403C] leading-relaxed">
                          <p>
                            <span className="font-mono text-[10px] uppercase font-semibold text-[#57534E] mr-1">
                              WHY:
                            </span>
                            {cell.tailoredAnalysis.why}
                          </p>
                          <p>
                            <span className="font-mono text-[10px] uppercase font-semibold text-[#1D5B3F] mr-1">
                              WHERE:
                            </span>
                            {cell.tailoredAnalysis.where}
                          </p>
                          <p>
                            <span className="font-mono text-[10px] uppercase font-semibold text-[#9A5B13] mr-1">
                              UNCONFIRMED:
                            </span>
                            {cell.tailoredAnalysis.unconfirmed}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-3 pt-3 border-t border-[#EFECE5] text-xs text-[#44403C] leading-relaxed">
                          {cell.isDispatched
                            ? cell.personalizedRelevanceText
                            : cell.reason}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#EFECE5] flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#78716C]">
                        {cell.reasonCode}
                      </span>
                      <button
                        type="button"
                        aria-label={`Open Briefings for ${cell.displayName}`}
                        onClick={() =>
                          onJumpToUserBriefing(
                            cell.profileId,
                            cell.isDispatched ? activeEvent.id : undefined
                          )
                        }
                        className="text-xs font-medium text-[#1B3B6F] hover:text-[#142D57] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Briefings &rarr;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
      </>
      )}
    </div>
  );
}
