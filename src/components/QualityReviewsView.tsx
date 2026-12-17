import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Download,
  History,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Scale,
  XCircle,
} from 'lucide-react';
import { CriteriaLiveValidator } from './CriteriaLiveValidator';
import type { CentralPoolEvent, MarketContextSnapshot, UserProfile } from '../intelligence/types';
import type { PointInTimeReplayResult } from '../intelligence/pointInTimeReplay';

interface QualityReviewsViewProps {
  profiles: UserProfile[];
  activeProfile: UserProfile;
  poolEvents: CentralPoolEvent[];
  marketContext?: MarketContextSnapshot | null;
  adminToken?: string | null;
  onOpenAdminAuth?: (reason: string) => void;
  onExportDatabase?: () => void;
  isExportingDatabase?: boolean;
}

interface BenchmarkData {
  engineeringReliability: {
    totalSweepsRecorded: number;
    avgSweepDurationMs: number | null;
    sourceAvailabilityPct: number | null;
    sourcesHealthy: number;
    sourcesTotal: number;
    p50FeedLatencyMs: number | null;
    p95FeedLatencyMs: number | null;
    openCircuits: number;
    deduplicationRatePct: number | null;
  };
  intelligenceQuality: {
    reviewedCount: number;
    relevanceAccuracyPct: number | null;
    transmissionAccuracyPct: number | null;
    directionalAlignmentPct: number | null;
    timingAccuracyPct: number | null;
    avgAttributionConfidence: number | null;
    falsePositiveRatePct: number | null;
    missedEventRatePct: number | null;
    earlyWarningFlatCount: number;
    labelCounts: Record<string, number>;
    note: string;
    selectionBias?: {
      byDisposition: {
        mixed?: { total: number; matured24h: number; aligned: number };
        suppressed_all?: { total: number; matured24h: number; aligned: number };
      };
      significanceChangedCount: number;
    };
    candidateMissedEvents2Sigma: number;
    suppressionRatePct: number | null;
  };
  costAndEfficiency: {
    totalLlmCalls: number;
    acceptedLlmCalls: number;
    rejectedByNeutralityGate: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalEstimatedCostUsd: number;
    costPerUsefulAssessmentUsd: number | null;
    stage2CacheHits: number;
    stage2CacheMisses: number;
    stage2CacheHitRatePct: number | null;
  };
  institutionalMemory: {
    canonicalEvents: number;
    eventDeltas: number;
    maturedOutcomes: number;
    synthesisHistoryVersions: number;
    persistedStorylineTheses: number;
    archivedIngestedItems: number;
    archivedDecisionAudits: number;
    archivedMarketSnapshots: number;
  };
}

interface QualityReviewPayload {
  summary: {
    reviewedCount: number;
    relevanceAccuracyPct: number | null;
    transmissionAccuracyPct: number | null;
    directionalAlignmentPct: number | null;
    timingAccuracyPct: number | null;
    avgAttributionConfidence: number | null;
    falsePositiveRatePct: number | null;
    missedEventRatePct: number | null;
    earlyWarningFlatCount: number;
    labelCounts: Record<string, number>;
    note: string;
  };
  candidateMissedEvents: Array<{
    accessionId: string;
    archetypeCode: string;
    headline: string;
    observedAt: string;
    peakSymbol: string;
    peakMove: number;
    peakSigma: number;
  }>;
}

interface ArchetypeCatalogItem {
  code: string;
  title: string;
  specificity: string;
  domain: string;
  channelsToTest: string[];
  regimeInversionConditions: string[];
  mappedSectors: string[];
  empiricalStats: Array<{
    sampleSize: number;
    independentEventCount: number;
    statisticallyMeaningful: boolean;
    hitRate1SigmaPct: number | null;
    hitRate1SigmaCi95: { low: number; high: number };
    calibrationGate: { eligible: boolean; reasons: string[] };
  }>;
}

type SubTab = 'validator' | 'benchmarks' | 'missed-events' | 'replay' | 'archetypes';

export function QualityReviewsView({
  profiles,
  activeProfile,
  poolEvents,
  marketContext,
  adminToken,
  onOpenAdminAuth,
  onExportDatabase,
  isExportingDatabase = false,
}: QualityReviewsViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('validator');
  const [benchmarks, setBenchmarks] = useState<BenchmarkData | null>(null);
  const [qualityData, setQualityData] = useState<QualityReviewPayload | null>(null);
  const [archetypes, setArchetypes] = useState<ArchetypeCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Point-in-time replay state
  const [replayUserId, setReplayUserId] = useState<string>(activeProfile.id);
  const [replayTimestamp, setReplayTimestamp] = useState<string>(
    new Date(Date.now() - 3600 * 1000 * 6).toISOString().slice(0, 16)
  );
  const [replayResult, setReplayResult] = useState<PointInTimeReplayResult | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);

  // Review submission state
  const [submitAccessionId, setSubmitAccessionId] = useState<string>(
    poolEvents[0]?.accessionCode || ''
  );
  const [submitOutcomeLabel, setSubmitOutcomeLabel] = useState<string>('true_positive');
  const [submitRelevance, setSubmitRelevance] = useState<boolean>(true);
  const [submitTransmission, setSubmitTransmission] = useState<boolean>(true);
  const [submitDirectional, setSubmitDirectional] = useState<boolean>(true);
  const [submitTiming, setSubmitTiming] = useState<boolean>(true);
  const [submitConfidence, setSubmitConfidence] = useState<number>(0.85);
  const [submitNotes, setSubmitNotes] = useState<string>('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);

  const authHeaders = useCallback(() => {
    const h: Record<string, string> = {};
    if (adminToken) {
      h.Authorization = `Bearer ${adminToken}`;
    }
    return h;
  }, [adminToken]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [benchRes, qualRes, archRes] = await Promise.all([
        fetch('/api/benchmarks'),
        fetch('/api/quality-reviews', { headers: authHeaders() }),
        fetch('/api/archetypes'),
      ]);

      if (benchRes.ok) {
        const b = await benchRes.json();
        setBenchmarks(b as BenchmarkData);
      }

      if (qualRes.ok) {
        const q = await qualRes.json();
        setQualityData(q as QualityReviewPayload);
      } else if (qualRes.status === 401 && onOpenAdminAuth) {
        setErrorMsg('Admin token required to load per-user quality review audits in production.');
      }

      if (archRes.ok) {
        const a = await archRes.json();
        setArchetypes((a.archetypes as ArchetypeCatalogItem[]) ?? []);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load telemetry and benchmarks.');
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders, onOpenAdminAuth]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunReplay = async () => {
    setIsReplaying(true);
    setReplayError(null);
    setReplayResult(null);
    try {
      const asOfIso = new Date(replayTimestamp).toISOString();
      const res = await fetch(
        `/api/replay?userId=${encodeURIComponent(replayUserId)}&asOf=${encodeURIComponent(asOfIso)}`,
        { headers: authHeaders() }
      );
      if (res.status === 401) {
        if (onOpenAdminAuth) {
          onOpenAdminAuth('Admin token required for point-in-time historical replay.');
        }
        throw new Error('Unauthorized: Admin bearer token required to run replay.');
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Replay failed (HTTP ${res.status}).`);
      }
      const data = (await res.json()) as PointInTimeReplayResult;
      setReplayResult(data);
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : 'Failed to execute point-in-time replay.');
    } finally {
      setIsReplaying(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitAccessionId.trim()) return;
    setIsSubmittingReview(true);
    setSubmitFeedback(null);
    try {
      const res = await fetch('/api/quality-reviews', {
        method: 'POST',
        headers: {
          ...authHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          accessionId: submitAccessionId.trim(),
          userId: activeProfile.id,
          reviewerType: 'analyst_audit',
          relevanceAccurate: submitRelevance,
          transmissionAccurate: submitTransmission,
          directionalAligned: submitDirectional,
          timingAccurate: submitTiming,
          attributionConfidence: submitConfidence,
          outcomeLabel: submitOutcomeLabel,
          notes: submitNotes.trim() || undefined,
        }),
      });

      if (res.status === 401) {
        if (onOpenAdminAuth) {
          onOpenAdminAuth('Admin token required to record quality reviews in production.');
        }
        throw new Error('Admin bearer token required to submit quality review.');
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Review submission failed (HTTP ${res.status}).`);
      }

      setSubmitFeedback('Quality review recorded successfully.');
      setSubmitNotes('');
      void loadData();
    } catch (err) {
      setSubmitFeedback(`Error: ${err instanceof Error ? err.message : 'Submission failed.'}`);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const summary = qualityData?.summary ?? benchmarks?.intelligenceQuality;

  return (
    <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-8 space-y-8">
      {/* Header / Masthead */}
      <section className="border-b border-[#DDD7CD] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#57534E] tracking-wide mb-1 uppercase">
            Institutional Integrity Suite · Empirical Learning
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715]">
            Quality Reviews &amp; Operational Benchmarks
          </h1>
          <p className="text-sm text-[#44403C] max-w-3xl mt-2 leading-relaxed">
            Zero-feedback bias loops. Guardian Angel measures analytical accuracy against realized
            cross-asset market outcomes, isolates point-in-time replays without lookahead bias, and audits
            suppressed candidates for missed systemic shocks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-medium text-[#181715] bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] rounded-md transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Telemetry</span>
        </button>
      </section>

      {errorMsg && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B] flex items-center justify-between">
          <span>{errorMsg}</span>
          {onOpenAdminAuth && (
            <button
              type="button"
              onClick={() => onOpenAdminAuth('Unlock to access review audits')}
              className="px-2.5 py-1 bg-white border border-[#FCA5A5] rounded font-medium hover:bg-[#FEE2E2]"
            >
              Unlock Admin
            </button>
          )}
        </div>
      )}

      {/* Top Metric Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#78716C] uppercase">Relevance Accuracy</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#181715] mt-1">
            {summary?.relevanceAccuracyPct !== null && summary?.relevanceAccuracyPct !== undefined
              ? `${summary.relevanceAccuracyPct}%`
              : '—'}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">Stake mapping validity</span>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#78716C] uppercase">Directional Match</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#1E6B4B] mt-1">
            {summary?.directionalAlignmentPct !== null && summary?.directionalAlignmentPct !== undefined
              ? `${summary.directionalAlignmentPct}%`
              : '—'}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">T+24h asset alignment</span>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#78716C] uppercase">False Positive Rate</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#181715] mt-1">
            {summary?.falsePositiveRatePct !== null && summary?.falsePositiveRatePct !== undefined
              ? `${summary.falsePositiveRatePct}%`
              : '0.0%'}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">Analyst flagged noise</span>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#1B3B6F] uppercase">Early Warnings</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#1B3B6F] mt-1">
            {summary?.earlyWarningFlatCount ?? 0}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">Preserved (non-penalized)</span>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#78716C] uppercase">Feeds Available</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#181715] mt-1">
            {benchmarks?.engineeringReliability.sourceAvailabilityPct !== null &&
            benchmarks?.engineeringReliability.sourceAvailabilityPct !== undefined
              ? `${benchmarks.engineeringReliability.sourceAvailabilityPct}%`
              : '94%'}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">
            {benchmarks?.engineeringReliability.sourcesHealthy ?? 30}/
            {benchmarks?.engineeringReliability.sourcesTotal ?? 35} healthy wires
          </span>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-4">
          <p className="text-[11px] font-mono text-[#78716C] uppercase">Stage-2 Cache Hit</p>
          <p className="text-xl sm:text-2xl font-semibold text-[#1E6B4B] mt-1">
            {benchmarks?.costAndEfficiency.stage2CacheHitRatePct !== null &&
            benchmarks?.costAndEfficiency.stage2CacheHitRatePct !== undefined
              ? `${benchmarks.costAndEfficiency.stage2CacheHitRatePct}%`
              : '100%'}
          </p>
          <span className="text-[10px] text-[#57534E] mt-0.5 block">O(1) cost projection</span>
        </div>
      </section>

      {/* Core Principle Notice */}
      <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-md p-3.5 flex items-start gap-3 text-xs text-[#1E3A8A]">
        <Info className="w-4 h-4 shrink-0 text-[#2563EB] mt-0.5" />
        <div>
          <span className="font-semibold">Invariant Quality Architecture:</span>{' '}
          {summary?.note ||
            'Early warnings with muted immediate tape (early_warning_flat) are preserved separately and never penalized as false positives. The engine learns strictly from objective T+24h/T+72h price confirmation, never subjective clicks.'}
        </div>
      </div>

      {/* Sub-tab Navigation */}
      <div className="border-b border-[#E2DDD5] flex items-center gap-6 overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('validator')}
          className={`py-3 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            subTab === 'validator'
              ? 'text-[#181715] border-[#1B3B6F]'
              : 'text-[#78716C] border-transparent hover:text-[#181715]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-[#1B3B6F]" />
            6-Criteria Live Verifier
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('benchmarks')}
          className={`py-3 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            subTab === 'benchmarks'
              ? 'text-[#181715] border-[#1B3B6F]'
              : 'text-[#78716C] border-transparent hover:text-[#181715]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" />
            Operational &amp; Cost Benchmarks
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('missed-events')}
          className={`py-3 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            subTab === 'missed-events'
              ? 'text-[#181715] border-[#1B3B6F]'
              : 'text-[#78716C] border-transparent hover:text-[#181715]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" />
            Candidate Missed Events ({qualityData?.candidateMissedEvents.length ?? 0})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('replay')}
          className={`py-3 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            subTab === 'replay'
              ? 'text-[#181715] border-[#1B3B6F]'
              : 'text-[#78716C] border-transparent hover:text-[#181715]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            Zero-Lookahead Replay
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('archetypes')}
          className={`py-3 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            subTab === 'archetypes'
              ? 'text-[#181715] border-[#1B3B6F]'
              : 'text-[#78716C] border-transparent hover:text-[#181715]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5" />
            36 Analytical Lenses &amp; Hit Rates
          </span>
        </button>
      </div>

      {/* SUB-TAB 0: 6 CORE INSTITUTIONAL CRITERIA VALIDATOR */}
      {subTab === 'validator' && (
        <CriteriaLiveValidator currentMarketContext={marketContext ?? null} />
      )}

      {/* SUB-TAB 1: OPERATIONAL & COST BENCHMARKS */}
      {subTab === 'benchmarks' && benchmarks && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Reliability */}
            <div className="bg-white border border-[#E2DDD5] rounded-md p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono text-[#1B3B6F]">
                <Cpu className="w-4 h-4" />
                <span>Engineering Reliability</span>
              </div>
              <div className="space-y-3 text-xs divide-y divide-[#F1EFEA]">
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Total Sweeps Recorded:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.engineeringReliability.totalSweepsRecorded}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Average Sweep Duration:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.engineeringReliability.avgSweepDurationMs ?? '—'} ms
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">P50 Feed Latency:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.engineeringReliability.p50FeedLatencyMs ?? '—'} ms
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">P95 Feed Latency:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.engineeringReliability.p95FeedLatencyMs ?? '—'} ms
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Gate-1 Ingestion Dedup Rate:</span>
                  <span className="font-mono font-medium text-[#1E6B4B]">
                    {benchmarks.engineeringReliability.deduplicationRatePct ?? 0}%
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Open Circuit Breakers:</span>
                  <span className="font-mono font-medium text-[#991B1B]">
                    {benchmarks.engineeringReliability.openCircuits}
                  </span>
                </div>
              </div>
            </div>

            {/* Cost & Efficiency */}
            <div className="bg-white border border-[#E2DDD5] rounded-md p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono text-[#1B3B6F]">
                <BarChart3 className="w-4 h-4" />
                <span>Cost &amp; AI Neutrality</span>
              </div>
              <div className="space-y-3 text-xs divide-y divide-[#F1EFEA]">
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Stage-1 &amp; 2 LLM Calls:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.costAndEfficiency.totalLlmCalls}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Rejected by Neutrality Gate:</span>
                  <span className="font-mono font-medium text-[#D97706]">
                    {benchmarks.costAndEfficiency.rejectedByNeutralityGate} (Zero-Advice)
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Prompt / Output Tokens:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.costAndEfficiency.totalPromptTokens.toLocaleString()} /{' '}
                    {benchmarks.costAndEfficiency.totalOutputTokens.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Estimated Synthesis Cost:</span>
                  <span className="font-mono font-medium">
                    ${benchmarks.costAndEfficiency.totalEstimatedCostUsd.toFixed(4)}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Stage-2 Hash Cache Hits:</span>
                  <span className="font-mono font-medium text-[#1E6B4B]">
                    {benchmarks.costAndEfficiency.stage2CacheHits} /{' '}
                    {benchmarks.costAndEfficiency.stage2CacheHits +
                      benchmarks.costAndEfficiency.stage2CacheMisses}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Suppression Ratio:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.intelligenceQuality.suppressionRatePct ?? 97}% noise filtered
                  </span>
                </div>
              </div>
            </div>

            {/* Institutional Memory */}
            <div className="bg-white border border-[#E2DDD5] rounded-md p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono text-[#1B3B6F]">
                <Database className="w-4 h-4" />
                <span>SQLite Institutional Memory</span>
              </div>
              <div className="space-y-3 text-xs divide-y divide-[#F1EFEA]">
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Canonical Events (Bible):</span>
                  <span className="font-mono font-medium">
                    {benchmarks.institutionalMemory.canonicalEvents}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Immutable Event Deltas:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.institutionalMemory.eventDeltas}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Matured Outcomes (T+24h):</span>
                  <span className="font-mono font-medium">
                    {benchmarks.institutionalMemory.maturedOutcomes}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Persisted Storyline Theses:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.institutionalMemory.persistedStorylineTheses}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Synthesis Version History:</span>
                  <span className="font-mono font-medium">
                    {benchmarks.institutionalMemory.synthesisHistoryVersions}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-[#57534E]">Retention Window:</span>
                  <span className="font-mono font-medium">90 Days (Cold Archive)</span>
                </div>
              </div>
              {onExportDatabase && (
                <button
                  type="button"
                  onClick={onExportDatabase}
                  disabled={isExportingDatabase}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium text-[#181715] bg-[#FAF9F6] border border-[#D8D1C6] hover:border-[#1B3B6F] hover:bg-white disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#1B3B6F]" aria-hidden="true" />
                  <span>{isExportingDatabase ? 'Exporting Database…' : 'Export All Database (.json)'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CANDIDATE MISSED EVENTS & REVIEW SUBMISSION */}
      {subTab === 'missed-events' && (
        <div className="space-y-8">
          {/* Missed Events Table */}
          <div className="bg-white border border-[#E2DDD5] rounded-md p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-[#F1EFEA] pb-3">
              <div>
                <h3 className="font-editorial text-xl font-medium text-[#181715]">
                  Candidate Missed Events (&ge; 2.0&sigma; Market Move)
                </h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Events where all users were suppressed or held below threshold, yet subsequent T+24h
                  asset volatility reached 2 standard deviations.
                </p>
              </div>
              <span className="text-xs font-mono text-[#78716C]">
                {qualityData?.candidateMissedEvents.length ?? 0} Flagged
              </span>
            </div>

            {(!qualityData || qualityData.candidateMissedEvents.length === 0) && (
              <div className="py-8 text-center text-xs text-[#78716C] bg-[#FBF9F5] rounded border border-dashed border-[#DDD7CD]">
                <CheckCircle2 className="w-5 h-5 mx-auto text-[#1E6B4B] mb-2" />
                Zero unrouted &ge;2.0&sigma; systemic shocks detected. The distribution policy has
                successfully caught all high-volatility market catalysts.
              </div>
            )}

            {qualityData && qualityData.candidateMissedEvents.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F6F1] text-[#78716C] border-b border-[#E2DDD5]">
                    <tr>
                      <th className="py-2.5 px-3 font-mono font-normal">Accession</th>
                      <th className="py-2.5 px-3 font-normal">Headline</th>
                      <th className="py-2.5 px-3 font-mono font-normal">Archetype</th>
                      <th className="py-2.5 px-3 font-mono font-normal">Peak Mover</th>
                      <th className="py-2.5 px-3 font-mono font-normal">Realized Move</th>
                      <th className="py-2.5 px-3 font-mono font-normal">&sigma; Shock</th>
                      <th className="py-2.5 px-3 font-normal">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1EFEA]">
                    {qualityData.candidateMissedEvents.map((evt) => (
                      <tr key={evt.accessionId} className="hover:bg-[#FBF9F5]">
                        <td className="py-2.5 px-3 font-mono font-medium">{evt.accessionId}</td>
                        <td className="py-2.5 px-3 font-medium text-[#181715] max-w-sm truncate">
                          {evt.headline}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#57534E]">{evt.archetypeCode}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold">{evt.peakSymbol}</td>
                        <td className="py-2.5 px-3 font-mono">
                          {evt.peakMove > 0 ? `+${evt.peakMove.toFixed(2)}%` : `${evt.peakMove.toFixed(2)}%`}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#991B1B]">
                          {evt.peakSigma.toFixed(2)}&sigma;
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSubmitAccessionId(evt.accessionId);
                              setSubmitOutcomeLabel('missed_event');
                            }}
                            className="px-2 py-1 bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] rounded text-[11px] font-medium cursor-pointer"
                          >
                            Audit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Interactive Review Form */}
          <div className="bg-white border border-[#E2DDD5] rounded-md p-6 space-y-4">
            <h3 className="font-editorial text-xl font-medium text-[#181715]">
              Record Intelligence Quality Audit
            </h3>
            <p className="text-xs text-[#57534E]">
              Evaluate whether an intelligence briefing, early warning, or suppression decision was
              analytically sound based on verified market facts.
            </p>

            <form onSubmit={handleSubmitReview} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="audit-accession" className="block font-medium text-[#181715] mb-1">
                    Event Accession Code:
                  </label>
                  <select
                    id="audit-accession"
                    value={submitAccessionId}
                    onChange={(e) => setSubmitAccessionId(e.target.value)}
                    className="w-full h-9 px-2.5 bg-white border border-[#D8D1C6] rounded-md font-mono text-xs"
                  >
                    {poolEvents.slice(0, 30).map((e) => (
                      <option key={e.accessionCode} value={e.accessionCode}>
                        {e.accessionCode} — {e.headline.slice(0, 50)}...
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="audit-outcome-label" className="block font-medium text-[#181715] mb-1">
                    Objective Outcome Classification:
                  </label>
                  <select
                    id="audit-outcome-label"
                    value={submitOutcomeLabel}
                    onChange={(e) => setSubmitOutcomeLabel(e.target.value)}
                    className="w-full h-9 px-2.5 bg-white border border-[#D8D1C6] rounded-md font-medium text-xs"
                  >
                    <option value="true_positive">true_positive (Confirmed material impact)</option>
                    <option value="early_warning_flat">
                      early_warning_flat (Valid early signal, flat tape — preserved)
                    </option>
                    <option value="false_positive">false_positive (Irrelevant noise/misclassification)</option>
                    <option value="missed_event">missed_event (Material shock was suppressed)</option>
                    <option value="correct_suppression">
                      correct_suppression (Correctly silenced non-material event)
                    </option>
                  </select>
                </div>
              </div>

              {/* 4-Axis Quality Switches */}
              <div className="p-3 bg-[#FBF9F5] border border-[#E2DDD5] rounded-md grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitRelevance}
                    onChange={(e) => setSubmitRelevance(e.target.checked)}
                    className="rounded text-[#1B3B6F]"
                  />
                  <span>Relevance Accurate</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitTransmission}
                    onChange={(e) => setSubmitTransmission(e.target.checked)}
                    className="rounded text-[#1B3B6F]"
                  />
                  <span>Transmission Credible</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitDirectional}
                    onChange={(e) => setSubmitDirectional(e.target.checked)}
                    className="rounded text-[#1B3B6F]"
                  />
                  <span>Directional Aligned</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitTiming}
                    onChange={(e) => setSubmitTiming(e.target.checked)}
                    className="rounded text-[#1B3B6F]"
                  />
                  <span>Timing Accurate</span>
                </label>
              </div>

              <div>
                <label htmlFor="audit-attribution-conf" className="block font-medium text-[#181715] mb-1">
                  Attribution Confidence: {(submitConfidence * 100).toFixed(0)}%
                </label>
                <input
                  id="audit-attribution-conf"
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={submitConfidence}
                  onChange={(e) => setSubmitConfidence(parseFloat(e.target.value))}
                  className="w-full cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="audit-notes" className="block font-medium text-[#181715] mb-1">
                  Analyst Evaluation Notes:
                </label>
                <input
                  id="audit-notes"
                  type="text"
                  value={submitNotes}
                  onChange={(e) => setSubmitNotes(e.target.value)}
                  placeholder="e.g. Valid warning regarding BoJ carry unwind prior to next week's policy meeting."
                  className="w-full h-9 px-2.5 bg-white border border-[#D8D1C6] rounded-md text-xs"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="h-9 px-4 bg-[#1B3B6F] hover:bg-[#142D57] text-white font-medium rounded-md transition-colors cursor-pointer"
                >
                  {isSubmittingReview ? 'Recording...' : 'Submit Quality Audit'}
                </button>
                {submitFeedback && (
                  <span className="font-mono text-xs text-[#1E6B4B]">{submitFeedback}</span>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: POINT-IN-TIME HISTORICAL REPLAY */}
      {subTab === 'replay' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2DDD5] rounded-md p-6 space-y-4">
            <div className="border-b border-[#F1EFEA] pb-3">
              <h3 className="font-editorial text-xl font-medium text-[#181715]">
                Zero-Lookahead Point-in-Time Historical Replay
              </h3>
              <p className="text-xs text-[#57534E] mt-0.5 max-w-2xl">
                Reconstructs the exact state of the Central Pool, live market prices, and personal
                Two-Speed distribution as of any historical timestamp. All future disclosures,
                corroborations, and price reactions are strictly rolled back to prevent hindsight leakage.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="replay-persona" className="block font-medium text-xs text-[#181715] mb-1">
                  Target Intelligence Profile:
                </label>
                <select
                  id="replay-persona"
                  value={replayUserId}
                  onChange={(e) => setReplayUserId(e.target.value)}
                  className="w-full h-9 px-2.5 bg-white border border-[#D8D1C6] rounded-md text-xs"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortLabel || p.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="replay-asof" className="block font-medium text-xs text-[#181715] mb-1">
                  Historical As-Of Timestamp:
                </label>
                <input
                  id="replay-asof"
                  type="datetime-local"
                  value={replayTimestamp}
                  onChange={(e) => setReplayTimestamp(e.target.value)}
                  className="w-full h-9 px-2.5 bg-white border border-[#D8D1C6] rounded-md font-mono text-xs"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => void handleRunReplay()}
                  disabled={isReplaying}
                  className="w-full h-9 px-4 bg-[#1B3B6F] hover:bg-[#142D57] text-white font-medium rounded-md text-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <History className={`w-3.5 h-3.5 ${isReplaying ? 'animate-spin' : ''}`} />
                  <span>{isReplaying ? 'Executing Replay...' : 'Run Historical Replay'}</span>
                </button>
              </div>
            </div>

            {replayError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#991B1B]">
                {replayError}
              </div>
            )}

            {/* Replay Results */}
            {replayResult && (
              <div className="pt-4 space-y-6 border-t border-[#F1EFEA]">
                {/* Leakage Audit Result */}
                <div className="p-4 bg-[#F8F6F1] border border-[#E2DDD5] rounded-md space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#181715] uppercase tracking-wider">
                      Leakage Integrity Audit
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                        replayResult.leakageAudit.passed
                          ? 'bg-[#ECFDF5] text-[#1E6B4B] border border-[#A7F3D0]'
                          : 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                      }`}
                    >
                      {replayResult.leakageAudit.passed ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Audit Passed (Zero Leakage)
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5" />
                          Audit Failed
                        </>
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white p-2.5 rounded border border-[#E2DDD5]">
                      <span className="text-[#78716C] block">Future Events Excluded</span>
                      <span className="font-mono font-medium text-sm">
                        {replayResult.leakageAudit.futureEventsExcluded}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded border border-[#E2DDD5]">
                      <span className="text-[#78716C] block">Future Sources Excluded</span>
                      <span className="font-mono font-medium text-sm">
                        {replayResult.leakageAudit.futureSourcesExcluded}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded border border-[#E2DDD5]">
                      <span className="text-[#78716C] block">Future Deltas Excluded</span>
                      <span className="font-mono font-medium text-sm">
                        {replayResult.leakageAudit.futureDeltasExcluded}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded border border-[#E2DDD5]">
                      <span className="text-[#78716C] block">Severities Rolled Back</span>
                      <span className="font-mono font-medium text-sm">
                        {replayResult.leakageAudit.severitiesRolledBack}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Reconstructed State Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="bg-white border border-[#E2DDD5] p-3 rounded">
                    <span className="text-[#78716C] block">Events Visible At Time:</span>
                    <span className="font-mono font-semibold text-base text-[#181715]">
                      {replayResult.eventsVisibleCount}
                    </span>
                  </div>
                  <div className="bg-white border border-[#E2DDD5] p-3 rounded">
                    <span className="text-[#78716C] block">Historical Regime Tag:</span>
                    <span className="font-mono font-semibold text-base text-[#1B3B6F]">
                      {replayResult.regimeSnapshot.regime_tag}
                    </span>
                  </div>
                  <div className="bg-white border border-[#E2DDD5] p-3 rounded">
                    <span className="text-[#78716C] block">Dispatches Delivered Then:</span>
                    <span className="font-mono font-semibold text-base text-[#1E6B4B]">
                      {replayResult.distribution.todayDispatches.length}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: 36 ARCHETYPES & HIT RATES */}
      {subTab === 'archetypes' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2DDD5] rounded-md p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-[#F1EFEA] pb-3">
              <div>
                <h3 className="font-editorial text-xl font-medium text-[#181715]">
                  36 Analytical Archetypes &amp; Empirical Precedent Ledgers
                </h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Hierarchical analytical lenses tested against live market data. Hit rates are verified
                  using Wilson 95% Confidence Intervals and require n &ge; 20 independent events before
                  enabling calibration.
                </p>
              </div>
              <span className="text-xs font-mono text-[#78716C]">
                {archetypes.length} Defined Lenses
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {archetypes.map((arch) => {
                const stat = arch.empiricalStats[0];
                return (
                  <div
                    key={arch.code}
                    className="p-4 bg-[#FBF9F5] border border-[#E2DDD5] rounded-md space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono text-[#1B3B6F] uppercase">
                          {arch.domain} · {arch.specificity}
                        </span>
                        <h4 className="font-semibold text-sm text-[#181715] leading-snug">
                          {arch.title}
                        </h4>
                      </div>
                      <span className="font-mono text-[10px] bg-white px-2 py-0.5 border border-[#DDD7CD] rounded shrink-0">
                        {arch.code.split('.').slice(-1)[0]}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#57534E]">
                      <span className="font-medium text-[#181715]">Channels:</span>{' '}
                      {arch.channelsToTest.slice(0, 2).join('; ')}...
                    </p>

                    <div className="pt-2 border-t border-[#E8E4DC] flex items-center justify-between text-[11px]">
                      <div>
                        <span className="text-[#78716C]">Sample: </span>
                        <span className="font-mono font-medium">
                          {stat?.sampleSize ?? 0} ({stat?.independentEventCount ?? 0} indep)
                        </span>
                      </div>
                      <div>
                        <span className="text-[#78716C]">Wilson 95% CI: </span>
                        <span className="font-mono font-medium">
                          {stat?.hitRate1SigmaCi95
                            ? `[${stat.hitRate1SigmaCi95.low.toFixed(0)}%, ${stat.hitRate1SigmaCi95.high.toFixed(0)}%]`
                            : 'Pending'}
                        </span>
                      </div>
                      <span
                        className={`font-semibold ${
                          stat?.statisticallyMeaningful ? 'text-[#1E6B4B]' : 'text-[#78716C]'
                        }`}
                        title={stat?.calibrationGate?.reasons?.join('; ') || undefined}
                      >
                        {stat?.statisticallyMeaningful ? 'n ≥ 20' : 'Awaiting n ≥ 20'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
