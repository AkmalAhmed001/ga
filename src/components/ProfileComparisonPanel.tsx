import { useMemo, useState } from 'react';
import {
  AttentionClassificationTier,
  DecisionAuditReasonCode,
  DistributionDisposition,
  EventProfileComparisonCell,
  PoolComparisonMatrix,
} from '../intelligence/types';

interface ProfileComparisonPanelProps {
  matrix: PoolComparisonMatrix;
  activeUserId: string;
  onInspectEventInLedger: (eventId: string) => void;
  onJumpToUserBriefing: (userId: string, eventId?: string) => void;
}

type ComparisonFilter = 'all' | 'divergent' | 'broad_only' | 'specific';

export function formatComparisonLaneLabel(cell: EventProfileComparisonCell): {
  label: string;
  colorClass: string;
} {
  if (cell.disposition === DistributionDisposition.CONSOLIDATED) {
    return { label: 'Consolidated', colorClass: 'text-[#1B3B6F] font-medium' };
  }
  if (cell.isDispatched) {
    if (cell.deliveryLane === 'prompt_interrupt') {
      return { label: 'Prompt Interrupt', colorClass: 'text-[#9B1C1C] font-semibold' };
    }
    if (cell.track === 'blind_spot') {
      return { label: 'Blind Spot', colorClass: 'text-[#925B14] font-medium' };
    }
    return { label: 'At Convenience', colorClass: 'text-[#1D5B3F] font-medium' };
  }
  if (cell.disposition === DistributionDisposition.HELD_QUOTA_REACHED) {
    return { label: 'Held · Cap', colorClass: 'text-[#925B14]' };
  }
  return { label: 'Suppressed', colorClass: 'text-[#78716C]' };
}

export function formatAttentionTierLabel(tier?: AttentionClassificationTier): {
  label: string;
  colorClass: string;
} {
  switch (tier) {
    case 'critical':
      return { label: 'Critical', colorClass: 'text-[#9B1C1C] font-semibold' };
    case 'attention_worthy':
      return { label: 'Attention-Worthy', colorClass: 'text-[#925B14] font-medium' };
    default:
      return { label: 'Routine / Suppressed', colorClass: 'text-[#78716C]' };
  }
}

export function formatShortReasonCode(reasonCode: DecisionAuditReasonCode): string {
  switch (reasonCode) {
    case 'FINANCE_MACRO_GATE_UNMET':
      return 'Finance/Macro Gate';
    case 'BROAD_SPECIFICITY_UNMET':
      return 'Geo-Only Guard';
    case 'PROMPT_INTERRUPT_DISPATCHED':
      return 'Interrupt >= 90';
    case 'MATERIAL_ESCALATION_DISPATCHED':
      return 'Escalation +15';
    case 'AT_CONVENIENCE_DIRECT_STAKE':
      return 'Direct Stake';
    case 'AT_CONVENIENCE_ATTENTION_WORTHY':
      return 'Attention-Worthy';
    case 'AT_CONVENIENCE_BLIND_SPOT':
      return 'Global Blind Spot';
    case 'DAILY_CEILING_REACHED':
      return 'Daily Cap Hit';
    case 'BLIND_SPOT_CAP_HIT':
      return 'Blind Spot Cap';
    case 'CONSOLIDATED_CLUSTER':
      return 'Cluster Merged';
    case 'COOLDOWN_ACTIVE':
      return 'Cooldown';
    default:
      return 'Below Threshold';
  }
}

export function ProfileComparisonPanel({
  matrix,
  activeUserId,
  onInspectEventInLedger,
  onJumpToUserBriefing,
}: ProfileComparisonPanelProps) {
  const [filter, setFilter] = useState<ComparisonFilter>('all');

  const filteredRows = useMemo(() => {
    switch (filter) {
      case 'divergent':
        return matrix.rows.filter((r) => r.isDivergent);
      case 'broad_only':
        return matrix.rows.filter((r) => r.matchedByBroadOnly);
      case 'specific':
        return matrix.rows.filter((r) => r.matchedBySpecific);
      default:
        return matrix.rows;
    }
  }, [matrix.rows, filter]);

  return (
    <div className="space-y-8">
      {/* Pool-Wide Selectivity Comparison Strip */}
      <section aria-labelledby="comparison-matrix-heading">
        <div className="mb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[#57534E] mb-1">
              Phase 06–07 · Live SQLite Profile Isolation Audit
            </p>
            <h2
              id="comparison-matrix-heading"
              className="font-editorial text-2xl font-medium text-[#181715]"
            >
              Broad vs. Specific Mandate Selectivity
            </h2>
            <p className="text-xs text-[#57534E] mt-1 max-w-[74ch] leading-relaxed">
              Live comparison of all three persisted finance-and-markets profiles evaluated
              simultaneously against the exact same zero-PII Central Bible snapshot. Broad profiles
              enforce explicit watch terms plus the Finance &amp; Macro Relevance Gate; Specific
              profiles enforce narrow multi-sleeve transmission links.
            </p>
          </div>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#E2DDD5]">
          {matrix.summaries.map((summary) => {
            const isSpecific = summary.tier === 'specific';
            const isActive = summary.profileId === activeUserId;
            return (
              <div
                key={summary.profileId}
                className={`p-5 sm:p-6 flex flex-col justify-between ${
                  isActive ? 'bg-[#FAF9F6]' : 'bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className={`text-[11px] font-mono uppercase tracking-widest font-semibold ${
                        isSpecific ? 'text-[#1D5B3F]' : 'text-[#1B3B6F]'
                      }`}
                    >
                      {isSpecific ? 'Specific Profile · 3 Sleeves' : 'Broad Profile · Finance/Macro'}
                    </span>
                    {isActive && (
                      <span className="text-[11px] font-mono text-[#57534E]">Active Desk</span>
                    )}
                  </div>

                  <h3 className="font-editorial text-xl font-medium text-[#181715]">
                    {summary.displayName}
                  </h3>
                  <p className="text-xs text-[#57534E] mt-1 leading-relaxed min-h-[32px]">
                    {summary.roleSummary}
                  </p>

                  {/* Primary Selectivity Metric */}
                  <div className="mt-5 pb-4 border-b border-[#EFECE5]">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#78716C]">
                        Direct Pool Match Rate
                      </span>
                      <span className="font-mono text-xs text-[#57534E] tabular-nums">
                        {summary.directMatchedCount} / {summary.totalEvents} records
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-3">
                      <span className="font-mono text-3xl font-semibold text-[#181715] tabular-nums">
                        {summary.matchRatePct}%
                      </span>
                      <span className="text-xs text-[#57534E]">
                        {isSpecific ? 'High-precision thesis filter' : 'Broad calibrated coverage'}
                      </span>
                    </div>
                    <div className="mt-2.5 h-[3px] w-full bg-[#EFECE5] overflow-hidden">
                      <div
                        className={`h-full ${isSpecific ? 'bg-[#1D5B3F]' : 'bg-[#1B3B6F]'}`}
                        style={{ width: `${Math.min(100, Math.max(2, summary.matchRatePct))}%` }}
                      />
                    </div>
                  </div>

                  {/* Detailed Routing Breakdown */}
                  <dl className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Active Day Quota</dt>
                      <dd className="font-mono font-semibold text-[#181715] tabular-nums">
                        {summary.activeDayQuotaUsed} / {summary.dailyQuotaCap}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Prompt Interrupts (&ge; 90)</dt>
                      <dd
                        className={`font-mono font-semibold tabular-nums ${
                          summary.promptInterruptsCount > 0 ? 'text-[#9B1C1C]' : 'text-[#57534E]'
                        }`}
                      >
                        {summary.promptInterruptsCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">At Convenience Dispatches</dt>
                      <dd className="font-mono text-[#181715] tabular-nums">
                        {summary.atConvenienceCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Attention-Worthy Flagged</dt>
                      <dd className="font-mono text-[#925B14] font-medium tabular-nums">
                        {summary.attentionWorthyCount ?? 0}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Blind Spots (max 1/day)</dt>
                      <dd
                        className={`font-mono tabular-nums ${
                          summary.blindSpotsCount > 0 ? 'text-[#925B14] font-medium' : 'text-[#57534E]'
                        }`}
                      >
                        {summary.blindSpotsCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Held by Daily Cap</dt>
                      <dd className="font-mono text-[#57534E] tabular-nums">
                        {summary.heldByCapCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#57534E]">Suppressed Noise</dt>
                      <dd className="font-mono text-[#78716C] tabular-nums">
                        {summary.suppressedNoiseCount}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 pt-4 border-t border-[#EFECE5] flex items-center justify-between">
                  <span className="text-[11px] font-mono text-[#78716C] tabular-nums">
                    ID: {summary.profileId}
                  </span>
                  <button
                    type="button"
                    aria-label={`Open Briefings for ${summary.displayName}`}
                    onClick={() => onJumpToUserBriefing(summary.profileId)}
                    className="text-xs font-medium text-[#1B3B6F] hover:text-[#142D57] underline underline-offset-4 cursor-pointer"
                  >
                    Open Briefings &rarr;
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Event-by-Event 3-User Comparative Ledger */}
      <section aria-labelledby="event-divergence-ledger-heading">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <h2
              id="event-divergence-ledger-heading"
              className="font-editorial text-xl font-medium text-[#181715]"
            >
              Per-Event Routing Divergence Across All 3 Users
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              Select any development to inspect full source provenance and tailored 3-user relevance
              prose in the Shared Event Ledger.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter comparative routing table"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5] overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: `All Pool Events (${matrix.rows.length})` },
                { id: 'divergent', label: `Divergent Routing (${matrix.divergentCount})` },
                { id: 'broad_only', label: `Broad Only (${matrix.broadOnlyCount})` },
                { id: 'specific', label: `Specific Matches (${matrix.specificMatchCount})` },
              ] as Array<{ id: ComparisonFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                aria-pressed={filter === opt.id}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filter === opt.id
                    ? 'bg-white text-[#181715] shadow-xs'
                    : 'text-[#57534E] hover:text-[#181715]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2DDD5] bg-[#FAF9F6] text-[11px] font-mono text-[#57534E]">
                  <th className="py-3 px-4 font-medium min-w-[290px]">
                    Accession &amp; Development
                  </th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Sev</th>
                  {matrix.summaries.map((s) => (
                    <th key={s.profileId} className="py-3 px-4 font-medium whitespace-nowrap">
                      <span className="block text-[#181715]">{s.shortLabel}</span>
                      <span
                        className={`text-[10px] uppercase tracking-wider ${
                          s.tier === 'specific' ? 'text-[#1D5B3F]' : 'text-[#1B3B6F]'
                        }`}
                      >
                        {s.tier === 'specific' ? 'Specific' : 'Broad'}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {filteredRows.map((row) => (
                  <tr key={row.event.id} className="hover:bg-[#FAF9F6] transition-colors">
                    <td className="py-3.5 px-4">
                      <span className="block font-mono text-[11px] text-[#78716C] tabular-nums mb-0.5">
                        {row.event.accessionCode} · {row.event.dateKey}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectEventInLedger(row.event.id)}
                        className="text-left font-medium text-[#181715] hover:text-[#1B3B6F] transition-colors cursor-pointer block leading-snug"
                      >
                        {row.event.headline}
                      </button>
                      <span className="text-xs text-[#78716C]">{row.event.region}</span>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-right tabular-nums text-[#181715] align-top">
                      {row.event.globalSignificance}
                    </td>
                    {row.cells.map((cell) => {
                      const lane = formatComparisonLaneLabel(cell);
                      return (
                        <td key={cell.profileId} className="py-3.5 px-4 align-top min-w-[175px]">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className={lane.colorClass}>{lane.label}</span>
                            <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
                              {cell.relevanceScore}/100
                            </span>
                          </div>
                          <span className="block text-[11px] font-mono text-[#78716C] mt-0.5">
                            {cell.matchedPrioritySlot
                              ? `Stake 0${cell.matchedPrioritySlot}`
                              : formatShortReasonCode(cell.reasonCode)}
                            {cell.attentionAssessment?.attentionWorthy
                              ? ` · Attention-Worthy (${
                                  cell.attentionAssessment.connectionStrength === 'direct'
                                    ? 'Direct'
                                    : cell.attentionAssessment.connectionStrength === 'credible_indirect'
                                      ? 'Credible Indirect'
                                      : 'Emerging'
                                })`
                              : ''}
                          </span>
                          {cell.matchedKeywords.length > 0 && (
                            <span className="block text-[11px] text-[#57534E] mt-0.5 truncate max-w-[190px]">
                              {cell.matchedKeywords.slice(0, 3).join(', ')}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {filteredRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={2 + matrix.summaries.length}
                      className="py-10 px-6 text-center text-sm text-[#57534E]"
                    >
                      <p className="mb-3">
                        No Central Pool events match the selected comparison filter.
                      </p>
                      <button
                        type="button"
                        onClick={() => setFilter('all')}
                        className="text-xs font-medium text-[#1B3B6F] hover:text-[#142D57] underline underline-offset-4 cursor-pointer"
                      >
                        Reset to All Pool Events
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
