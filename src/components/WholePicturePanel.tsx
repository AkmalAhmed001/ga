import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, ShieldCheck } from 'lucide-react';
import {
  CellForceDirection,
  PortfolioWholePicture,
} from '../intelligence/compoundAnalysis';
import { MarketConfirmationStatus } from '../intelligence/marketConfirmation';

interface WholePicturePanelProps {
  wholePicture: PortfolioWholePicture;
  onSelectEvent?: (eventId: string) => void;
}

const FORCE_BADGE: Record<
  CellForceDirection,
  { label: string; bg: string; text: string; border: string }
> = {
  pressure: { label: 'Pressure', bg: '#FEF2F2', text: '#9B1C1C', border: '#FCA5A5' },
  supportive: { label: 'Supportive', bg: '#F0FDF4', text: '#166534', border: '#86EFAC' },
  two_sided: { label: 'Two-Sided', bg: '#FFFBEB', text: '#92400E', border: '#FCD34D' },
  watch: { label: 'Watch', bg: '#F5F5F4', text: '#44403C', border: '#D6D3D1' },
  indirect_ripple: { label: 'Ripple', bg: '#EFF6FF', text: '#1B3B6F', border: '#BFDBFE' },
  neutral: { label: '—', bg: '#F8F6F1', text: '#A8A29E', border: '#E7E5E4' },
};

const CONFIRM_STYLE: Record<
  MarketConfirmationStatus,
  { label: string; bg: string; text: string }
> = {
  CONFIRMED: { label: 'Price Confirmed', bg: '#DCFCE7', text: '#166534' },
  DIVERGENT: { label: 'Divergent', bg: '#FEF3C7', text: '#92400E' },
  UNCONFIRMED_FLAT: { label: 'Muted / Flat', bg: '#F3F4F6', text: '#4B5563' },
  NO_LIVE_BENCHMARK: { label: 'Quote n/a', bg: '#F3F4F6', text: '#78716C' },
};

const PATTERN_LABEL: Record<
  PortfolioWholePicture['matrixRows'][number]['netPattern'],
  { text: string; color: string }
> = {
  converging_pressure: { text: 'Converging Pressure', color: '#9B1C1C' },
  converging_support: { text: 'Converging Support', color: '#166534' },
  offsetting_tension: { text: 'Offsetting Tension', color: '#92400E' },
  regime_trap: { text: 'Macro Regime Trap', color: '#7C2D12' },
  active_monitoring: { text: 'Active Watch', color: '#44403C' },
  single_driver: { text: 'Single Driver', color: '#1B3B6F' },
  quiet: { text: 'Quiet', color: '#78716C' },
};

export function WholePicturePanel({ wholePicture, onSelectEvent }: WholePicturePanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [showStorylines, setShowStorylines] = useState(false);
  const [showEvidenceChains, setShowEvidenceChains] = useState(false);

  if (wholePicture.events.length === 0) return null;

  const regimeDisplay =
    wholePicture.activeRegimes && wholePicture.activeRegimes.length > 0
      ? wholePicture.activeRegimes.join(' + ')
      : wholePicture.regimeTag;

  return (
    <section
      aria-label="Compound multi-event whole-picture portfolio intelligence"
      className="mt-6 bg-white border border-[#E2DDD5] rounded-md overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-[#E2DDD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Layers className="w-4 h-4 text-[#1B3B6F] shrink-0" />
          <h2 className="font-editorial text-sm font-semibold text-[#181715]">
            Whole-Picture Portfolio Matrix
          </h2>
          <span className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#EFECE5] text-[#57534E]">
            {wholePicture.events.length} events · {regimeDisplay}
          </span>
          <span className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1B3B6F]">
            {wholePicture.synthesisMode === 'gemini_stage2_projected'
              ? `Stage-2 AI (${wholePicture.modelUsed})`
              : 'Deterministic Matrix'}
          </span>
          {wholePicture.neutralityAudit.passed && (
            <span
              className="inline-flex items-center gap-1 text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#F0FDF4] text-[#166534]"
              title={`Lexical non-advisory compliance check passed (not an analytical accuracy score) · 4-gram playbook overlap ${Math.round(wholePicture.neutralityAudit.overlapScore * 100)}%`}
            >
              <ShieldCheck className="w-3 h-3" />
              Non-Advisory Gate: Passed
            </span>
          )}
          {wholePicture.cacheStatus?.isStale && (
            <span
              className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]"
              title={wholePicture.cacheStatus.staleReason ?? 'Cached synthesis may be stale'}
            >
              Stale Cache ({wholePicture.cacheStatus.cacheAgeMinutes}m)
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#57534E] hover:text-[#181715] cursor-pointer self-start sm:self-auto"
        >
          {expanded ? 'Collapse' : 'Expand'}
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="p-5 space-y-4">
          {wholePicture.macroComposite && wholePicture.macroComposite.code !== 'NONE' && (
            <div
              className="px-3.5 py-2.5 rounded border text-xs"
              style={{
                backgroundColor: wholePicture.macroComposite.isNonCancellingTrap ? '#FFF7ED' : '#F0F9FF',
                borderColor: wholePicture.macroComposite.isNonCancellingTrap ? '#FDBA74' : '#BAE6FD',
                color: '#181715',
              }}
            >
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wide mb-0.5">
                2×2 Macro Composite · {wholePicture.macroComposite.label}
                {wholePicture.macroComposite.jurisdiction
                  ? ` (${wholePicture.macroComposite.jurisdiction})`
                  : ''}
              </div>
              <p className="text-[11.5px] text-[#44403C] leading-snug">
                {wholePicture.macroComposite.explanation}
              </p>
            </div>
          )}

          {wholePicture.sharedFactorStress && wholePicture.sharedFactorStress.length > 0 && (
            <div className="px-3.5 py-2.5 rounded border border-[#FECACA] bg-[#FEF2F2]/70 text-xs space-y-1">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#9B1C1C]">
                Shared Factor Concentration ({wholePicture.sharedFactorStress.length})
              </div>
              {wholePicture.sharedFactorStress.slice(0, 3).map((sf, i) => (
                <p key={`sf-${i}`} className="text-[11.5px] text-[#44403C] leading-snug">
                  {sf.summary}
                </p>
              ))}
            </div>
          )}

          <p className="text-xs sm:text-[13px] text-[#292524] leading-relaxed">
            {wholePicture.executiveWholePicture}
          </p>

          {/* Verified Connected Economic Chains (cross-event transmission links within 72h) */}
          {wholePicture.connectedEconomicChains && wholePicture.connectedEconomicChains.length > 0 && (
            <div className="px-3.5 py-2.5 rounded border border-[#BFDBFE] bg-[#EFF6FF]/60 space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#1B3B6F]">
                Connected Economic Chains ({wholePicture.connectedEconomicChains.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {wholePicture.connectedEconomicChains.slice(0, 4).map((lnk, idx) => (
                  <div
                    key={`econ-chain-${idx}`}
                    className="px-2.5 py-1.5 rounded bg-white border border-[#DBEAFE] text-[11px]"
                  >
                    <div className="font-mono text-[10px] text-[#1B3B6F] font-semibold flex items-center justify-between gap-1.5">
                      <span>
                        {lnk.sourceAccessionCode.slice(-6)} → {lnk.targetAccessionCode.slice(-6)} ·{' '}
                        {lnk.transmissionPath}
                      </span>
                      <span className="text-[#57534E]">
                        {lnk.lagHours}h · {Math.round(lnk.confidence * 100)}%
                      </span>
                    </div>
                    <p className="text-[#44403C] mt-0.5 leading-snug">{lnk.rationale}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Interaction Highlights (Reinforcing / Offsetting / Domino / Regime Conflict) */}
          {wholePicture.interactions.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {wholePicture.interactions.slice(0, 6).map((item, idx) => {
                const isUnlinkedParallel =
                  item.kind === 'reinforcing' && item.relationshipCertainty === 'parallel_cooccurrence';
                const badgeBg =
                  item.kind === 'regime_conflict'
                    ? '#FFEDD5'
                    : isUnlinkedParallel
                      ? '#FAF9F6'
                      : item.kind === 'reinforcing'
                        ? '#FEF2F2'
                        : item.kind === 'offsetting'
                          ? '#FFFBEB'
                          : '#EFF6FF';
                const badgeText =
                  item.kind === 'regime_conflict'
                    ? '#9A3412'
                    : isUnlinkedParallel
                      ? '#57534E'
                      : item.kind === 'reinforcing'
                        ? '#9B1C1C'
                        : item.kind === 'offsetting'
                          ? '#92400E'
                          : '#1B3B6F';
                const certLabel =
                  item.relationshipCertainty === 'evidenced_domino'
                    ? 'Evidenced Domino'
                    : item.relationshipCertainty === 'corroborated'
                      ? 'Corroborated'
                      : item.relationshipCertainty === 'uncertain'
                        ? 'Uncertain Link'
                        : item.relationshipCertainty === 'theoretical_channel' ||
                            item.relationshipCertainty === 'structural_path'
                          ? 'Theoretical Channel (Unverified)'
                          : 'Parallel (Unlinked)';
                return (
                  <div
                    key={`${item.kind}-${item.stakeSlot}-${idx}`}
                    className="p-3 rounded border border-[#E2DDD5] bg-[#FBF9F5]"
                    title={item.causalityNote}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: badgeBg, color: badgeText }}
                        >
                          {item.kind.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] font-mono text-[#78716C]">
                          {item.kind === 'regime_conflict' ? 'All Stakes' : `Stake 0${item.stakeSlot}`}
                        </span>
                      </div>
                      {item.relationshipCertainty && (
                        <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-[#EFECE5] text-[#57534E]">
                          {certLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium text-[#181715]">{item.headline}</p>
                    <p className="text-[11px] text-[#57534E] mt-1 leading-snug">{item.mechanism}</p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Preserved Independent Events (no manufactured causal link) */}
          {wholePicture.independentEvents && wholePicture.independentEvents.length > 0 && (
            <div className="px-3 py-2 rounded border border-[#E7E5E4] bg-[#FAF9F6] text-[11px] text-[#57534E]">
              <span className="font-mono text-[10px] font-semibold uppercase text-[#44403C] mr-2">
                Independent ({wholePicture.independentEvents.length}):
              </span>
              {wholePicture.independentEvents
                .map((ie) => `${ie.shortLabel} (${ie.accessionCode.slice(-6)})`)
                .join(' · ')}{' '}
              — preserved without forcing a cross-event causal relationship.
            </div>
          )}

          {/* Stake × Event Matrix Table */}
          <div className="overflow-x-auto border border-[#E2DDD5] rounded">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF9F6] border-b border-[#E2DDD5] text-[10.5px] font-mono text-[#57534E]">
                  <th className="py-2.5 px-3 font-medium min-w-[200px]">Your Stake &amp; Anchors</th>
                  {wholePicture.events.map((ev) => {
                    const cStyle = CONFIRM_STYLE[ev.marketConfirmation.status];
                    const zTag =
                      ev.marketConfirmation.maxZScore1d != null
                        ? ` · ${ev.marketConfirmation.maxZScore1d.toFixed(1)}σ`
                        : '';
                    const antFlag = ev.marketConfirmation.anticipationFlag;
                    const attrLevel = ev.fourAxisAssessment?.attribution?.level;
                    const laneLabel =
                      ev.deliveryLane === 'prompt_interrupt'
                        ? 'Prompt'
                        : ev.deliveryLane === 'at_convenience'
                          ? 'Digest'
                          : 'Context';
                    const evDate = ev.timestamp.slice(0, 10);
                    const obsStage = ev.causalEvidenceChain?.stages[2];
                    const impStage = ev.causalEvidenceChain?.stages[3];
                    const missingCount = obsStage?.missingIndicators?.length ?? 0;
                    return (
                      <th key={ev.eventId} className="py-2.5 px-2.5 font-medium min-w-[140px]">
                        <button
                          type="button"
                          onClick={() => onSelectEvent?.(ev.eventId)}
                          title={`${ev.headline} — ${ev.marketConfirmation.note}${ev.fourAxisAssessment ? ` | Attribution: ${ev.fourAxisAssessment.attribution.note}` : ''}${missingCount > 0 ? ` | Missing: ${obsStage?.missingIndicators?.join(', ')}` : ''}`}
                          className="text-left hover:text-[#1B3B6F] cursor-pointer"
                        >
                          <div className="font-semibold text-[#181715]">
                            {ev.shortLabel} · {ev.accessionCode.slice(-6)}
                          </div>
                          <div className="text-[10px] font-sans text-[#57534E] truncate max-w-[145px]">
                            {ev.headline}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#F5F5F4] text-[#57534E]">
                              {laneLabel} · {evDate}
                              {ev.isPriorDayArchive ? ' (prior day)' : ''}
                            </span>
                            {ev.releasePhase === 'preview_or_consensus' && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#E0E7FF] text-[#3730A3]"
                                title="Scheduled catalyst preview — print not yet released"
                              >
                                Preview
                              </span>
                            )}
                            {ev.economicSurprise && ev.economicSurprise.delta !== null && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#FEF3C7] text-[#92400E]"
                                title={ev.economicSurprise.summary}
                              >
                                {ev.economicSurprise.metric}{' '}
                                {ev.economicSurprise.delta > 0 ? '+' : ''}
                                {ev.economicSurprise.delta}
                                {ev.economicSurprise.unit ?? ''}
                              </span>
                            )}
                            <span
                              className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-mono"
                              style={{ backgroundColor: cStyle.bg, color: cStyle.text }}
                            >
                              {cStyle.label}{zTag}
                            </span>
                            {impStage && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono"
                                style={
                                  impStage.status === 'confirmed_impact'
                                    ? { backgroundColor: '#DCFCE7', color: '#166534' }
                                    : { backgroundColor: '#FFFBEB', color: '#92400E' }
                                }
                                title={impStage.detail}
                              >
                                {impStage.status === 'confirmed_impact'
                                  ? 'Impact: Confirmed'
                                  : 'Impact: Unconfirmed'}
                              </span>
                            )}
                            {missingCount > 0 && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#F5F5F4] text-[#78716C]"
                                title={obsStage?.missingIndicators?.join(' · ')}
                              >
                                {missingCount} missing ind.
                              </span>
                            )}
                            {attrLevel && attrLevel !== 'unattributable' && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#EFECE5] text-[#57534E]"
                                title={ev.fourAxisAssessment.attribution.note}
                              >
                                attr:{attrLevel}
                              </span>
                            )}
                            {(antFlag === 'priced_in_runup' || antFlag === 'sell_the_fact_reversal') && (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-mono"
                                style={{ backgroundColor: '#F3E8FF', color: '#6B21A8' }}
                              >
                                {antFlag === 'sell_the_fact_reversal' ? 'Reversal' : 'Pre-Priced'}
                              </span>
                            )}
                          </div>
                        </button>
                      </th>
                    );
                  })}
                  <th className="py-2.5 px-3 font-medium min-w-[170px]">Combined Read</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {wholePicture.matrixRows.map((row) => {
                  const pMeta = PATTERN_LABEL[row.netPattern];
                  return (
                    <tr key={row.slot} className="align-top hover:bg-[#FAF9F6]/60">
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#181715]">
                          0{row.slot}. {row.focusTitle}
                        </div>
                        <div className="text-[10px] font-mono text-[#78716C] mt-0.5">
                          {[...row.exposureSpec.tickers.slice(0, 3), ...row.exposureSpec.benchmarks.slice(0, 2)]
                            .filter((v, i, arr) => arr.indexOf(v) === i)
                            .join(' · ')}
                          {row.exposureSpec.exposureRole && row.exposureSpec.exposureRole !== 'long_asset'
                            ? ` · ${row.exposureSpec.exposureRole.replace(/_/g, ' ')}`
                            : ''}
                        </div>
                      </td>
                      {row.cells.map((cell) => {
                        const badge = FORCE_BADGE[cell.force];
                        return (
                          <td key={cell.eventId} className="py-3 px-2.5">
                            <span
                              className="inline-block px-2 py-0.5 rounded border text-[10px] font-mono font-medium"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                              title={cell.mechanismLabel}
                            >
                              {badge.label}
                            </span>
                            {cell.force !== 'neutral' && (
                              <div className="text-[10px] text-[#57534E] mt-1 leading-tight max-w-[140px]">
                                {cell.mechanismLabel}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-3 px-3">
                        <div
                          className="text-[10.5px] font-mono font-semibold"
                          style={{ color: pMeta.color }}
                        >
                          {pMeta.text}
                        </div>
                        <p className="text-[11px] text-[#44403C] mt-0.5 leading-snug">
                          {row.combinedSummary}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Epistemic Stage-by-Stage Evidence & Missing Indicators Matrix */}
          {wholePicture.events.some((e) => e.causalEvidenceChain) && (
            <div className="border-t border-[#EFECE5] pt-3">
              <button
                type="button"
                onClick={() => setShowEvidenceChains((p) => !p)}
                className="text-xs font-mono text-[#1B3B6F] hover:underline cursor-pointer"
              >
                {showEvidenceChains ? 'Hide' : 'Show'} Stage-by-Stage Causal Evidence &amp; Missing Indicators (
                {wholePicture.events.filter((e) => e.causalEvidenceChain).length})
              </button>
              {showEvidenceChains && (
                <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {wholePicture.events.map((ev) => {
                    const chain = ev.causalEvidenceChain;
                    if (!chain) return null;
                    const missing = chain.stages[2].missingIndicators ?? [];
                    return (
                      <div
                        key={`chain-${ev.eventId}`}
                        className="p-3 rounded bg-[#FAF9F6] border border-[#E2DDD5] text-[11px] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                          <span className="font-semibold text-[#181715]">
                            {ev.accessionCode} · {ev.timestamp.slice(0, 10)}
                          </span>
                          <span className="text-[#92400E]">
                            {chain.stages[3].statusLabel}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                          {chain.stages.map((st) => (
                            <div key={st.stage} className="bg-white border border-[#EFECE5] rounded px-2 py-1">
                              <div className="font-mono font-semibold text-[#44403C]">{st.label}</div>
                              <div className="text-[#57534E]">{st.statusLabel}</div>
                            </div>
                          ))}
                        </div>
                        {missing.length > 0 && (
                          <div className="text-[10.5px] text-[#57534E]">
                            <span className="font-mono text-[#925B14]">Missing indicators: </span>
                            {missing.join('; ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Collapsible 14-Day Multi-Day Storylines ("What Changed" + Thesis Evolution) */}
          {wholePicture.activeStorylines.length > 0 && (
            <div className="border-t border-[#EFECE5] pt-3">
              <button
                type="button"
                onClick={() => setShowStorylines((p) => !p)}
                className="text-xs font-mono text-[#1B3B6F] hover:underline cursor-pointer"
              >
                {showStorylines ? 'Hide' : 'Show'} 14-Day Active Storylines ({wholePicture.activeStorylines.length}) — Thesis Evolution
              </button>
              {showStorylines && (
                <div className="mt-2.5 space-y-2">
                  {wholePicture.activeStorylines.map((st) => (
                    <div
                      key={st.storylineKey}
                      className="p-2.5 rounded bg-[#FAF9F6] border border-[#E2DDD5] text-[11.5px]"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#57534E] flex-wrap">
                        <span className="font-semibold text-[#181715]">
                          {st.title}
                          {st.thesisEvolution?.thesisChanged && (
                            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-[#FEF3C7] text-[#92400E]">
                              Thesis Revised
                            </span>
                          )}
                        </span>
                        <span>
                          Day {st.daySpan} · {st.eventCount} update{st.eventCount === 1 ? '' : 's'} ·{' '}
                          {st.currentStage.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[#44403C] mt-1">{st.whatChangedSincePrior}</p>
                      {st.thesisEvolution && (
                        <p className="text-[10.5px] text-[#57534E] mt-1 font-mono">
                          {st.thesisEvolution.changeReason}
                          {st.thesisEvolution.invalidatedAssumptions.length > 0
                            ? ` · Invalidated: ${st.thesisEvolution.invalidatedAssumptions[0]}`
                            : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="text-[10.5px] text-[#78716C] flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-1 border-t border-[#EFECE5]">
            <span>{wholePicture.independentCatalystDisclaimer}</span>
            <span className="font-mono shrink-0">{wholePicture.queueHash}</span>
          </div>
        </div>
      )}
    </section>
  );
}
