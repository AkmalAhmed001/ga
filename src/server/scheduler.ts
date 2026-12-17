import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  CentralPoolEvent,
  DecisionAuditRecord,
  MarketContextSnapshot,
  SchedulerRunSummary,
  SchedulerState,
  SourceProviderStatus,
  SweepTelemetryLog,
  UserPriority,
  PersonaSector,
  RippleAlert,
  OpportunityAlert,
} from '../intelligence/types';
import { runDailyCalibration } from '../intelligence/autoCalibration';
import {
  deriveMarketRegimeSnapshot,
  deriveUserBasketConcentrations,
  evaluateDistributionPolicy,
} from '../intelligence/engine';
import { GuardianAngelDatabase } from './db';
import { DeliveryNotifier } from './notifier';
import {
  ALLOWLISTED_RSS_FEEDS,
  extractMarketPricesMap,
  extractMarketQuoteMetaMap,
  extractPreDrift3dMap,
  pollGeminiIntelligence,
  pollMarketContext,
  pollSingleRssProvider,
  resolveGeminiApiKey,
  synthesizeMultiLensDossierForEvent,
  synthesizeTailoredPortfolioBrief,
} from './multiSourceCollector';
import {
  buildAnalyticalLensPromptBlock,
  classifyEventArchetypes,
} from '../intelligence/archetypeEngine';
import { buildPortfolioWholePicture } from '../intelligence/compoundAnalysis';
import { buildRollingStorylines, deriveStorylineKey } from '../intelligence/storylineEngine';
import { getPersona } from '../config/personas';
import { getProfileSectors } from '../intelligence/sectorMapping';

export interface SweepExecutionOptions {
  trigger: SchedulerRunSummary['trigger'];
  priorities?: UserPriority[];
  sourceId?: string;
  includeGemini?: boolean;
  /** Optional DI hooks for deterministic cold-start testing (defaults to live pollers). */
  marketPoller?: typeof pollMarketContext;
  rssPoller?: typeof pollSingleRssProvider;
}

const MARKET_CONTEXT_RETRY_COOLDOWN_MS = 60_000;

/**
 * Layer 2 · Autonomous Scheduler & Mutex Controller:
 * - Owns the in-process polling timer and concurrency mutex lock (`isRunning`).
 * - Coordinates allowlisted RSS/market/Gemini collection -> atomic SQLite persistence ->
 *   per-user Two-Speed dispatch routing -> CloudWatch single-line JSON `[SWEEP_SUMMARY]` logs.
 */
export class IntelligenceScheduler {
  private readonly db: GuardianAngelDatabase;
  private readonly notifier: DeliveryNotifier;
  private readonly sourceRegistry: Map<string, SourceProviderStatus>;
  private marketContext: MarketContextSnapshot;
  private state: SchedulerState;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastHousekeepingDateKey: string | null = null;
  private marketContextInFlight: Promise<MarketContextSnapshot> | null = null;
  private lastMarketContextAttemptMs = 0;

  constructor(
    db: GuardianAngelDatabase,
    notifier: DeliveryNotifier,
    env: Record<string, string | undefined> = process.env
  ) {
    this.db = db;
    this.notifier = notifier;
    this.sourceRegistry = new Map(
      this.db.getSourceHealthList().map((item) => [item.id, item])
    );
    const geminiEntry = this.sourceRegistry.get('gemini-ai');
    if (
      geminiEntry &&
      resolveGeminiApiKey(env) &&
      (geminiEntry.status === 'Degraded' ||
        geminiEntry.status === 'Circuit Open' ||
        geminiEntry.status === 'Quota Limited') &&
      /not configured|settings > secrets|api_key_invalid|permission_denied|not_found|404/i.test(
        geminiEntry.lastError ?? ''
      )
    ) {
      geminiEntry.status = 'Idle';
      geminiEntry.consecutiveFailures = 0;
      geminiEntry.circuitOpenUntil = null;
      geminiEntry.lastError = null;
      this.db.upsertSourceHealth(geminiEntry);
    }
    this.marketContext = {
      fx: [],
      crypto: [],
      equities: [],
      commodities: [],
      sentiment: null,
      updatedAt: null,
      providerStatus: {
        fx: 'Idle',
        crypto: 'Idle',
        equities: 'Idle',
        commodities: 'Idle',
        sentiment: 'Idle',
      },
    };
    this.state = {
      enabled: true,
      intervalMinutes: 15,
      isRunning: false,
      lastRunAt: null,
      nextRunAt: null,
      lastSummary: null,
    };
  }

  private computeNextRunIso(minutes: number): string {
    return new Date(Date.now() + minutes * 60_000).toISOString();
  }

  public getState(): SchedulerState {
    return { ...this.state };
  }

  public getSourceStatusList(): SourceProviderStatus[] {
    return Array.from(this.sourceRegistry.values());
  }

  public getMarketContext(): MarketContextSnapshot {
    return this.marketContext;
  }

  /**
   * Returns the live market snapshot, polling providers only when it is empty.
   * Concurrent callers share ONE in-flight poll, and failed polls are not retried for
   * MARKET_CONTEXT_RETRY_COOLDOWN_MS, so unauthenticated /api/market-context traffic can never
   * fan out into repeated outbound Yahoo/FRED/CoinGecko requests.
   */
  public async ensureMarketContext(
    poller: typeof pollMarketContext = pollMarketContext
  ): Promise<MarketContextSnapshot> {
    if (this.marketContext.updatedAt) return this.marketContext;
    if (this.marketContextInFlight) return this.marketContextInFlight;
    if (Date.now() - this.lastMarketContextAttemptMs < MARKET_CONTEXT_RETRY_COOLDOWN_MS) {
      return this.marketContext;
    }
    this.lastMarketContextAttemptMs = Date.now();
    this.marketContextInFlight = (async () => {
      try {
        this.marketContext = await poller(this.sourceRegistry, this.marketContext);
        this.persistSourceRegistry();
      } catch {
        // Return current snapshot gracefully
      } finally {
        this.marketContextInFlight = null;
      }
      return this.marketContext;
    })();
    return this.marketContextInFlight;
  }

  /** Resolves true once no sweep is running (or false after timeoutMs). Used for graceful shutdown. */
  public async waitForIdle(timeoutMs = 15_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (this.state.isRunning) {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return true;
  }

  public configure(patch: { enabled?: boolean; intervalMinutes?: number }): SchedulerState {
    if (typeof patch.enabled === 'boolean') {
      this.state.enabled = patch.enabled;
    }
    if (typeof patch.intervalMinutes === 'number' && Number.isFinite(patch.intervalMinutes)) {
      this.state.intervalMinutes = Math.min(60, Math.max(5, Math.round(patch.intervalMinutes)));
    }
    this.reconfigureTimer();
    return this.getState();
  }

  public start(): void {
    this.reconfigureTimer();
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private loadMarketHistory(days: number): MarketContextSnapshot[] {
    const rows = this.db.getRecentMarketSnapshots(days);
    return rows.map((row) => {
      const fxPairs = [
        ['EURUSD', 'EUR/USD'],
        ['GBPUSD', 'GBP/USD'],
        ['USDJPY', 'USD/JPY'],
        ['USDPKR', 'USD/PKR'],
        ['USDCNY', 'USD/CNY'],
      ] as const;
      const fx = fxPairs
        .filter(([k]) => typeof row.prices[k] === 'number')
        .map(([k, pair]) => ({
          pair,
          rate: row.prices[k],
          referenceDate: row.capturedAt.slice(0, 10),
        }));
      const cryptoKeys = ['BTC', 'ETH', 'SOL'] as const;
      const crypto = cryptoKeys
        .filter((k) => typeof row.prices[k] === 'number')
        .map((k) => ({
          symbol: k,
          name: k,
          priceUsd: row.prices[k],
          change24hPct: null,
          source: 'snapshot',
        }));
      const equityKeys = ['SPX', 'NDX', 'NVDA', 'MSFT', 'JPM', 'VIX', 'DXY', 'US10Y', 'REAL10Y'] as const;
      const equities = equityKeys
        .filter((k) => typeof row.prices[k] === 'number')
        .map((k) => ({
          symbol: k,
          name: k,
          priceUsd: row.prices[k],
          change24hPct: null,
          source: 'snapshot',
        }));
      const cmdKeys = [
        ['XAU', 'oz'],
        ['BRENT', 'bbl'],
        ['WTI', 'bbl'],
        ['COPPER', 'lb'],
      ] as const;
      const commodities = cmdKeys
        .filter(([k]) => typeof row.prices[k] === 'number')
        .map(([k, unit]) => ({
          symbol: k,
          name: k,
          priceUsd: row.prices[k],
          change24hPct: null,
          unit,
          source: 'snapshot',
        }));
      return {
        fx,
        crypto,
        equities,
        commodities,
        sentiment: null,
        updatedAt: row.capturedAt,
        providerStatus: {
          fx: fx.length > 0 ? 'Live' : 'Idle',
          crypto: crypto.length > 0 ? 'Live' : 'Idle',
          equities: equities.length > 0 ? 'Live' : 'Idle',
          commodities: commodities.length > 0 ? 'Live' : 'Idle',
          sentiment: 'Idle',
        },
      };
    });
  }

  private reconfigureTimer(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (!this.state.enabled) {
      this.state.nextRunAt = null;
      return;
    }

    const intervalMs = this.state.intervalMinutes * 60_000;
    this.state.nextRunAt = this.computeNextRunIso(this.state.intervalMinutes);

    this.pollTimer = setInterval(() => {
      if (this.state.isRunning || !this.state.enabled) return;
      this.executeSweep({ trigger: 'automatic', includeGemini: false }).catch(() => {
        // Provider-level errors are captured in source_health & sweep logs
      });
    }, intervalMs);
  }

  private persistSourceRegistry(): void {
    for (const status of this.sourceRegistry.values()) {
      this.db.upsertSourceHealth(status);
    }
  }

  private emitSweepTelemetry(record: SweepTelemetryLog): void {
    const jsonPayload = JSON.stringify(record);

    if (process.env.NODE_ENV === 'production') {
      console.log(`[SWEEP_SUMMARY] ${jsonPayload}`);
    } else {
      console.log(
        `[SWEEP_OK] ${record.sweep_id} (${record.trigger}) · ${record.feeds_ok} live feeds · ${record.items_ingested} new · ${record.items_deduped} deduped · gemini=${record.gemini_status} · ${record.duration_ms}ms`
      );
    }

    const rawLogPath = process.env.LOG_PATH?.trim();
    const logPath = rawLogPath && rawLogPath.toLowerCase() !== 'secret value' ? rawLogPath : undefined;
    if (logPath) {
      try {
        const dir = path.dirname(path.resolve(logPath));
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.appendFileSync(logPath, `${jsonPayload}\n`, 'utf-8');
      } catch {
        // Non-fatal if filesystem log directory is read-only
      }
    }
  }

  public async executeSweep(options: SweepExecutionOptions): Promise<SchedulerRunSummary> {
    if (this.state.isRunning) {
      throw new Error('An intelligence collection sweep is already in progress.');
    }

    this.state.isRunning = true;
    const sweepId = `swp-${crypto.randomBytes(4).toString('hex')}`;
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();

    try {
      const incomingEvents: CentralPoolEvent[] = [];
      let sourcesTotal = 0;
      let sourcesSucceeded = 0;
      let aiStatus: SchedulerRunSummary['aiStatus'] = 'skipped';
      let aiNote: string | null = null;

      const targetId = options.sourceId?.trim() || '';
      const existingPoolContext = this.db.getAllCanonicalEvents(20);
      const allProfiles = this.db.getAllUserProfiles();
      const initialRegime = deriveMarketRegimeSnapshot(this.marketContext);

      if (targetId) {
        const rssSpec = ALLOWLISTED_RSS_FEEDS.find((s) => s.id === targetId);
        if (rssSpec) {
          sourcesTotal = 1;
          // Collect all user sectors for event scoring
          const allProfiles = this.db.getAllUserProfiles();
          const allSectors: PersonaSector[] = [];
          for (const profile of allProfiles) {
            const sectors = getProfileSectors(profile);
            allSectors.push(...sectors);
          }
          // Deduplicate
          const uniqueSectors = Array.from(new Map(allSectors.map(s => [s.id, s])).values());
          const events = await pollSingleRssProvider(
            rssSpec,
            this.sourceRegistry,
            4,
            true,
            initialRegime,
            uniqueSectors
          );
          incomingEvents.push(...events);
          if (this.sourceRegistry.get(rssSpec.id)?.status === 'Live') sourcesSucceeded = 1;
        } else if (
          targetId === 'frankfurter-fx' ||
          targetId === 'coingecko-crypto' ||
          targetId === 'fear-greed' ||
          targetId === 'yahoo-equities-fred' ||
          targetId === 'yahoo-commodities'
        ) {
          sourcesTotal = 5;
          this.marketContext = await pollMarketContext(
            this.sourceRegistry,
            this.marketContext,
            true
          );
          sourcesSucceeded = [
            'frankfurter-fx',
            'coingecko-crypto',
            'fear-greed',
            'yahoo-equities-fred',
            'yahoo-commodities',
          ].filter((id) => this.sourceRegistry.get(id)?.status === 'Live').length;
        } else if (targetId === 'gemini-ai') {
          sourcesTotal = 1;
          const aiRes = await pollGeminiIntelligence(
            options.priorities ?? [],
            this.sourceRegistry,
            {
              recentPoolEvents: existingPoolContext,
              marketContext: this.marketContext,
              profiles: allProfiles,
            }
          );
          incomingEvents.push(...aiRes.events);
          aiStatus = aiRes.aiStatus;
          aiNote = aiRes.errorNote;
          if (aiRes.aiStatus === 'active') sourcesSucceeded = 1;
        } else {
          throw new Error(`Unknown source provider: ${targetId}`);
        }
      } else {
        // Collect all user sectors for event scoring
        const allProfiles = this.db.getAllUserProfiles();
        const allSectors: PersonaSector[] = [];
        for (const profile of allProfiles) {
          const sectors = getProfileSectors(profile);
          allSectors.push(...sectors);
        }
        const uniqueSectors = Array.from(new Map(allSectors.map((s) => [s.id, s])).values());

        // On cold start (unhydrated marketContext), await market context FIRST so newly ingested
        // RSS dossiers capture real ingestion-time benchmarks instead of freezing all-null n/a tape.
        const runMarketPoll = options.marketPoller ?? pollMarketContext;
        const runRssPoll = options.rssPoller ?? pollSingleRssProvider;
        let effectiveRegime = initialRegime;
        let marketPromise: Promise<MarketContextSnapshot> | null = null;
        if (!this.marketContext.updatedAt) {
          this.marketContext = await runMarketPoll(this.sourceRegistry, this.marketContext, false);
          effectiveRegime = deriveMarketRegimeSnapshot(this.marketContext);
        } else {
          marketPromise = runMarketPoll(this.sourceRegistry, this.marketContext, false);
        }

        const rssPromise = Promise.all(
          ALLOWLISTED_RSS_FEEDS.map((spec) =>
            runRssPoll(spec, this.sourceRegistry, 2, false, effectiveRegime, uniqueSectors)
          )
        );

        const [rssResults, updatedMarket] = marketPromise
          ? await Promise.all([rssPromise, marketPromise])
          : [await rssPromise, this.marketContext];
        this.marketContext = updatedMarket;

        for (const batch of rssResults) {
          incomingEvents.push(...batch);
        }

        sourcesTotal = ALLOWLISTED_RSS_FEEDS.length + 5; // fx, crypto, sentiment, equities/yields, commodities
        sourcesSucceeded = [
          ...ALLOWLISTED_RSS_FEEDS.map((s) => s.id),
          'frankfurter-fx',
          'coingecko-crypto',
          'fear-greed',
          'yahoo-equities-fred',
          'yahoo-commodities',
        ].filter((id) => this.sourceRegistry.get(id)?.status === 'Live').length;

        if (options.includeGemini !== false) {
          sourcesTotal += 1;
          const aiRes = await pollGeminiIntelligence(
            options.priorities ?? [],
            this.sourceRegistry,
            {
              recentPoolEvents: existingPoolContext,
              marketContext: this.marketContext,
              profiles: allProfiles,
            }
          );
          incomingEvents.push(...aiRes.events);
          aiStatus = aiRes.aiStatus;
          aiNote = aiRes.errorNote;
          if (aiRes.aiStatus === 'active') {
            sourcesSucceeded += 1;
          }
        }
      }

      // Persist all provider health / circuit-breaker telemetry to SQLite
      this.persistSourceRegistry();

      // Atomic ACID ingestion into the shared Central Bible (canonical_events + event_deltas + ingested_items)
      const ingestResult = this.db.ingestCanonicalBatchAtomic(incomingEvents);

      // Persist live cross-asset price snapshot + quote metadata & mature pending T+24h/T+72h archetype outcomes
      const activeRegimeForRouting = deriveMarketRegimeSnapshot(this.marketContext);
      const livePrices = extractMarketPricesMap(this.marketContext);
      const liveQuoteMeta = extractMarketQuoteMetaMap(this.marketContext);
      if (Object.keys(livePrices).length > 0) {
        this.db.recordMarketSnapshot(
          livePrices,
          activeRegimeForRouting.regime_tag,
          this.marketContext.updatedAt ?? new Date().toISOString(),
          liveQuoteMeta
        );
        this.db.updateMaturedArchetypeOutcomes(livePrices);
      }

      // Single-pass analytical archetype classification + T0 outcome observation logging
      // Guard: only log events published within the last 12 hours using exact `capturedAt` baseline
      // so backdated/republished RSS items never pair today's price with an old timestamp (fake 0.00% move).
      const snapshotCapturedAt = this.marketContext.updatedAt ?? new Date().toISOString();
      const snapshotCapturedMs = new Date(snapshotCapturedAt).getTime();
      const preDrift3d = extractPreDrift3dMap(this.marketContext);
      let canonicalPool = this.db.getAllCanonicalEvents(120);
      const freshEvents = canonicalPool.filter((ev) => {
        const evMs = new Date(ev.timestamp).getTime();
        return !(
          Number.isFinite(evMs) &&
          Number.isFinite(snapshotCapturedMs) &&
          snapshotCapturedMs - evMs > 12 * 60 * 60 * 1000
        );
      });
      const highSigSameDate = new Map<string, number>();
      for (const ev of canonicalPool) {
        if (ev.globalSignificance >= 70) {
          const dk = ev.dateKey || ev.timestamp.slice(0, 10);
          highSigSameDate.set(dk, (highSigSameDate.get(dk) ?? 0) + 1);
        }
      }
      for (const ev of freshEvents) {
        const archMatches = classifyEventArchetypes(ev);
        const storyKey = deriveStorylineKey(ev).key;
        const dk = ev.dateKey || ev.timestamp.slice(0, 10);
        const concurrent = Math.max(0, (highSigSameDate.get(dk) ?? 1) - (ev.globalSignificance >= 70 ? 1 : 0));
        const codesToLog =
          archMatches.length > 0
            ? archMatches.map((m) => m.archetype.code)
            : ev.globalSignificance >= 70
              ? ['UNCLASSIFIED.GENERAL']
              : [];
        for (const code of codesToLog) {
          this.db.recordArchetypeObservation({
            archetypeCode: code,
            accessionId: ev.accessionCode,
            headline: ev.headline,
            regimeTag: activeRegimeForRouting.regime_tag,
            baselinePrices: livePrices,
            preDrift3d,
            observedAt: snapshotCapturedAt,
            initialSignificance: ev.globalSignificance,
            storylineKey: storyKey,
            concurrentShockCount: concurrent,
          });
        }
      }

      // Persist rolling 14-day multi-day storyline thesis evolution (#11)
      const priorTheses = this.db.getPersistedStorylineTheses();
      const updatedStorylines = buildRollingStorylines(canonicalPool, 14, Date.now(), priorTheses);
      this.db.upsertStorylineTheses(updatedStorylines);

      // Post-dedup Multi-Lens Gemini enrichment on top 3 corroborated high-significance Direct Verified Wire clusters.
      // Runs when Gemini Search succeeded OR when only Search Grounding hit free-tier 429 quota (text/JSON synthesis may still have quota).
      if (
        options.includeGemini !== false &&
        (aiStatus === 'active' || (aiStatus === 'quota-limited' && resolveGeminiApiKey() !== null))
      ) {
        const freshThresholdMs = Date.now() - 48 * 60 * 60 * 1000;
        const freshCandidates = canonicalPool.filter(
          (ev) =>
            ev.processingTier === 'Direct Verified Wire' &&
            ev.globalSignificance >= 78 &&
            new Date(ev.timestamp).getTime() >= freshThresholdMs
        );
        const candidatePool =
          freshCandidates.length > 0
            ? freshCandidates
            : canonicalPool.filter(
                (ev) => ev.processingTier === 'Direct Verified Wire' && ev.globalSignificance >= 78
              );
        const candidates = candidatePool
          .sort(
            (a, b) =>
              b.sources.length * 10 + b.globalSignificance - (a.sources.length * 10 + a.globalSignificance)
          )
          .slice(0, 3);

        const enrichedBatch: CentralPoolEvent[] = [];
        for (const targetWire of candidates) {
          const clusterHistory = canonicalPool.filter(
            (e) => e.id !== targetWire.id && (e.clusterId === targetWire.clusterId || e.domain === targetWire.domain)
          );
          const archMatches = classifyEventArchetypes(targetWire);
          const precedents = archMatches.flatMap((m) =>
            this.db.getRecentArchetypePrecedents(m.archetype.code, 2)
          );
          const currentRegimeSummary = [
            `tag=${activeRegimeForRouting.regime_tag}`,
            livePrices.SPX ? `SPX=${livePrices.SPX}` : null,
            livePrices.NDX ? `NDX=${livePrices.NDX}` : null,
            livePrices.VIX ? `VIX=${livePrices.VIX}` : null,
            livePrices.US10Y ? `US10Y=${livePrices.US10Y}%` : null,
            livePrices.REAL10Y ? `REAL10Y=${livePrices.REAL10Y}%` : null,
            livePrices.XAU ? `XAU=${livePrices.XAU}` : null,
            livePrices.BRENT ? `BRENT=${livePrices.BRENT}` : null,
            livePrices.COPPER ? `COPPER=${livePrices.COPPER}` : null,
            livePrices.DXY ? `DXY=${livePrices.DXY}` : null,
          ]
            .filter(Boolean)
            .join(', ');
          const analyticalLensBlock = buildAnalyticalLensPromptBlock({
            matches: archMatches,
            precedents,
            currentRegimeSummary,
          });
          const enriched = await synthesizeMultiLensDossierForEvent({
            event: targetWire,
            clusterContext: clusterHistory.slice(0, 5),
            marketRegime: activeRegimeForRouting,
            basketConcentrations: deriveUserBasketConcentrations(allProfiles),
            registry: this.sourceRegistry,
            analyticalLensBlock: analyticalLensBlock || undefined,
            onUsage: (usage) => {
              this.db.recordLlmUsage({
                sweepId,
                stage: 'stage1_multilens',
                ...usage,
              });
            },
          });
          if (enriched.aiStatus === 'quota-limited') {
            aiStatus = 'quota-limited';
            aiNote = enriched.errorNote;
            break;
          }
          if (enriched.event.processingTier !== 'Direct Verified Wire') {
            aiStatus = 'active';
            aiNote = null;
            enrichedBatch.push(enriched.event);
          }
        }
        if (enrichedBatch.length > 0) {
          this.db.ingestCanonicalBatchAtomic(enrichedBatch);
          canonicalPool = this.db.getAllCanonicalEvents(80);
        }
      }

      // Evaluate isolated Two-Speed queues for every SQLite user profile, log decision_audit, & route alerts via Notifier
      const profiles = this.db.getAllUserProfiles();
      let interruptsFired = 0;
      let convenienceQueued = 0;
      let suppressedTotal = 0;
      let synthesisCacheHits = 0;
      let synthesisCacheMisses = 0;
      let unconfirmedInterrupts = 0;
      let totalRippleAlerts = 0;
      let totalOpportunityAlerts = 0;
      const dispTracker = new Map<
        string,
        { admitted: number; suppressed: number; latestSig: number }
      >();
      const auditBatch: DecisionAuditRecord[] = [];
      const evaluatedAt = new Date().toISOString();
      for (const profile of profiles) {
        const existingMap = this.db.getUserDispatchesMap(profile.id);
        const dist = evaluateDistributionPolicy(
          canonicalPool,
          profile,
          undefined,
          existingMap,
          activeRegimeForRouting
        );
        totalRippleAlerts += dist.rippleAlerts.length;
        totalOpportunityAlerts += dist.opportunityAlerts.length;
        const commit = this.db.recordUserDispatchesAtomic(profile.id, dist.todayDispatches);

        // Stage 2: Hash-cached per-user Whole-Picture synthesis (Event 1+2+3 across user's 3 stakes)
        const priorCached = this.db.getCachedPortfolioSynthesis(profile.id);
        const baselineWhole = buildPortfolioWholePicture({
          profile,
          distribution: dist,
          poolEvents: canonicalPool,
          marketContext: this.marketContext,
          marketRegime: activeRegimeForRouting,
          priorDispatchTexts: priorCached ? [priorCached.executiveWholePicture] : [],
          priorTheses,
        });
        unconfirmedInterrupts += baselineWhole.events.filter((e) => e.unconfirmedInterruptFlag).length;

        const exactHit = this.db.getCachedPortfolioSynthesis(profile.id, baselineWhole.queueHash);
        if (
          exactHit &&
          !(exactHit.synthesisMode === 'deterministic_matrix' && options.includeGemini !== false && aiStatus === 'active')
        ) {
          synthesisCacheHits += 1;
        } else {
          synthesisCacheMisses += 1;
          let finalWhole = baselineWhole;
          if (
            options.includeGemini !== false &&
            aiStatus === 'active' &&
            baselineWhole.events.length > 0
          ) {
            const matchedCodes = Array.from(
              new Set(baselineWhole.events.flatMap((e) => e.archetypeCodes))
            );
            const empiricalRows = matchedCodes.flatMap((c) =>
              this.db.getArchetypeEmpiricalStats(c)
            );
            const empiricalStatsNote =
              empiricalRows.length > 0
                ? empiricalRows
                    .slice(0, 4)
                    .map(
                      (r) =>
                        `${r.archetypeCode}[${r.regimeTag}] n=${r.sampleSize} indep=${r.independentEventCount} (${r.calibrationGate.eligible ? 'calibrated' : 'early-sample'}) hit>=1.25σ:${r.hitRate1SigmaPct}% (95%CI ${r.hitRate1SigmaCi95.low}-${r.hitRate1SigmaCi95.high}%)${r.outlierSensitive ? ' [outlier-sensitive]' : ''}`
                    )
                    .join(' ; ')
                : undefined;

            finalWhole = await synthesizeTailoredPortfolioBrief({
              baseline: baselineWhole,
              empiricalStatsNote,
              priorDispatchTexts: priorCached ? [priorCached.executiveWholePicture] : [],
              registry: this.sourceRegistry,
              onUsage: (u) => {
                this.db.recordLlmUsage({
                  sweepId,
                  stage: 'stage2_whole_picture',
                  model: u.model,
                  promptTokens: u.promptTokens,
                  outputTokens: u.outputTokens,
                  accepted: u.accepted,
                  rejectionReason: u.rejectionReason,
                  latencyMs: u.latencyMs,
                });
              },
            });
          }
          this.db.savePortfolioSynthesis(finalWhole);
        }

        const emittedByAccession = new Map(
          commit.emitted.map((e) => [e.record.accessionId, e])
        );
        const admittedTodaySet = new Set(dist.todayDispatches.map((d) => d.event.accessionCode));
        for (const event of freshEvents) {
          const entry = dispTracker.get(event.accessionCode) ?? {
            admitted: 0,
            suppressed: 0,
            latestSig: event.globalSignificance,
          };
          entry.latestSig = Math.max(entry.latestSig, event.globalSignificance);
          if (admittedTodaySet.has(event.accessionCode)) entry.admitted += 1;
          else entry.suppressed += 1;
          dispTracker.set(event.accessionCode, entry);
        }

        // Log structured decision_audit entries for evaluated canonical events
        for (const event of canonicalPool.slice(0, 40)) {
          const ev = dist.evaluations[event.id];
          if (!ev) continue;
          const emitted = emittedByAccession.get(event.accessionCode);
          const matchedStakes: string[] = [];
          if (ev.relevance.matchedPriorityTitle) {
            matchedStakes.push(`P0${ev.relevance.matchedPrioritySlot}: ${ev.relevance.matchedPriorityTitle}`);
          }
          if (ev.relevance.matchedKeywords.length > 0) {
            matchedStakes.push(...ev.relevance.matchedKeywords.slice(0, 5));
          }

          let auditLane = ev.deliveryLane ?? 'suppressed';
          let reasonCode = ev.reasonCode ?? 'BELOW_SEVERITY_THRESHOLD';

          if (emitted) {
            auditLane = emitted.record.deliveryLane;
            reasonCode = emitted.isEscalation
              ? 'MATERIAL_ESCALATION_DISPATCHED'
              : emitted.record.deliveryLane === 'prompt_interrupt'
                ? 'PROMPT_INTERRUPT_DISPATCHED'
                : emitted.record.track === 'blind_spot'
                  ? 'AT_CONVENIENCE_BLIND_SPOT'
                  : ev.reasonCode === 'AT_CONVENIENCE_ATTENTION_WORTHY'
                    ? 'AT_CONVENIENCE_ATTENTION_WORTHY'
                    : 'AT_CONVENIENCE_DIRECT_STAKE';
          } else if (auditLane === 'suppressed') {
            suppressedTotal += 1;
          }

          auditBatch.push({
            auditId: `aud-${crypto.randomBytes(5).toString('hex')}`,
            sweepId,
            accessionId: event.accessionCode,
            userId: profile.id,
            matchedStakes,
            deliveryLane: auditLane,
            reasonCode,
            evaluatedAt,
          });
        }

        // Log ripple alerts to decision_audit (deduplicated per user/accession/targetSector so
        // repeated 15-minute sweeps never bury original dispatch audit records)
        const existingRippleKeys = this.db.getRecordedRippleAuditKeys(profile.id);
        for (const rippleAlert of dist.rippleAlerts) {
          const acc = rippleAlert.sourceAccession ?? 'RIPPLE_ALERT';
          const dedupeKey = `${acc}::${rippleAlert.targetSector}`;
          if (existingRippleKeys.has(dedupeKey)) continue;
          existingRippleKeys.add(dedupeKey);
          auditBatch.push({
            auditId: `aud-${crypto.randomBytes(5).toString('hex')}`,
            sweepId,
            accessionId: acc,
            userId: profile.id,
            matchedStakes: [rippleAlert.targetSector, `Degree ${rippleAlert.degree}`, `Confidence: ${Math.round(rippleAlert.confidence * 100)}%`],
            deliveryLane: 'suppressed',
            reasonCode: 'RIPPLE_ALERT_GENERATED',
            evaluatedAt,
          });
        }

        // Log opportunity alerts to decision_audit (deduplicated per user/sector/type)
        const recordedOppKeys = this.db.getRecordedOpportunityAuditKeys(profile.id);
        for (const oppAlert of dist.opportunityAlerts) {
          const oppKey = `${oppAlert.sector}::${oppAlert.opportunityType}`;
          if (recordedOppKeys.has(oppKey)) continue;
          recordedOppKeys.add(oppKey);
          auditBatch.push({
            auditId: `aud-${crypto.randomBytes(5).toString('hex')}`,
            sweepId,
            accessionId: 'OPPORTUNITY_ALERT',
            userId: profile.id,
            matchedStakes: [oppAlert.sector, oppAlert.opportunityType, `Horizon: ${oppAlert.timeHorizon}`, `Confidence: ${Math.round(oppAlert.confidence * 100)}%`],
            deliveryLane: 'suppressed',
            reasonCode: 'OPPORTUNITY_ALERT_GENERATED',
            evaluatedAt,
          });
        }

        if (commit.emitted.length > 0) {
          const receipts = await this.notifier.routeDispatches(profile, commit.emitted);
          interruptsFired += receipts.filter((r) => r.deliveryLane === 'prompt_interrupt').length;
          convenienceQueued += receipts.filter((r) => r.deliveryLane === 'at_convenience').length;
        }
      }

      if (dispTracker.size > 0) {
        this.db.updateOutcomeRoutingDispositions(
          Array.from(dispTracker.entries()).map(([accessionId, v]) => ({
            accessionId,
            admittedUserCount: v.admitted,
            suppressedUserCount: v.suppressed,
            latestSignificance: v.latestSig,
          }))
        );
      }

      if (auditBatch.length > 0) {
        this.db.recordDecisionAuditBatchAtomic(auditBatch);
      }

      const completedMs = Date.now();
      const completedAt = new Date(completedMs).toISOString();
      const durationMs = completedMs - startedMs;
      const circuitOpenCount = Array.from(this.sourceRegistry.values()).filter(
        (s) => s.status === 'Circuit Open'
      ).length;

      this.db.recordSweepMetrics({
        sweepId,
        trigger: options.trigger,
        completedAt,
        durationMs,
        feedsOk: sourcesSucceeded,
        feedsFailed: Math.max(0, sourcesTotal - sourcesSucceeded),
        circuitOpen: circuitOpenCount,
        itemsIngested: ingestResult.addedCount,
        itemsDeduped: ingestResult.deduplicatedCount,
        interruptsFired,
        convenienceQueued,
        suppressedCount: suppressedTotal,
        synthesisCacheHits,
        synthesisCacheMisses,
        unconfirmedInterrupts,
      });

      const summary: SchedulerRunSummary = {
        sweepId,
        completedAt,
        durationMs,
        trigger: options.trigger,
        sourcesSucceeded,
        sourcesTotal,
        addedCount: ingestResult.addedCount,
        deduplicatedCount: ingestResult.deduplicatedCount,
        materialUpdatesCount: ingestResult.deltasLogged,
        alertsEmitted: interruptsFired,
        rippleAlertsGenerated: totalRippleAlerts,
        opportunityAlertsGenerated: totalOpportunityAlerts,
        aiStatus,
        note:
          aiNote ??
          `Synced ${sourcesSucceeded} of ${sourcesTotal} live feeds in ${durationMs}ms (${ingestResult.addedCount} new filings, ${ingestResult.deduplicatedCount} corroborated/deduplicated).`,
      };

      this.emitSweepTelemetry({
        sweep_id: sweepId,
        trigger: options.trigger,
        started_at: startedAt,
        completed_at: completedAt,
        duration_ms: durationMs,
        feeds_ok: sourcesSucceeded,
        feeds_failed: Math.max(0, sourcesTotal - sourcesSucceeded),
        circuit_open: circuitOpenCount,
        feeds_circuit_open: circuitOpenCount,
        items_ingested: ingestResult.addedCount,
        items_deduped: ingestResult.deduplicatedCount,
        deltas_logged: ingestResult.deltasLogged,
        gemini_status: aiStatus,
        interrupts_fired: interruptsFired,
        convenience_queued: convenienceQueued,
        alerts_emitted: interruptsFired,
        ripple_alerts_generated: totalRippleAlerts,
        opportunity_alerts_generated: totalOpportunityAlerts,
      });

      this.state.lastRunAt = completedAt;
      this.state.lastSummary = summary;
      this.state.nextRunAt = this.state.enabled
        ? this.computeNextRunIso(this.state.intervalMinutes)
        : null;

      // Daily housekeeping (once per UTC day, during 22-23 UTC automatic sweeps): archive-before-prune retention + optional calibration
      if (options.trigger === 'automatic') {
        const nowDate = new Date();
        const hour = nowDate.getUTCHours();
        const todayUtc = nowDate.toISOString().slice(0, 10);
        if (hour >= 22 && hour <= 23 && this.lastHousekeepingDateKey !== todayUtc) {
          this.lastHousekeepingDateKey = todayUtc;
          const rawRetention = process.env.RETENTION_DAYS?.trim();
          const retentionNum = rawRetention && rawRetention.toLowerCase() !== 'secret value' ? Number(rawRetention) : 90;
          const retentionDays = Number.isFinite(retentionNum) ? retentionNum : 90;
          const archiveDir = process.env.ARCHIVE_DIR?.trim() || undefined;
          try {
            const pruned = this.db.pruneHistoricalRecords(
              retentionDays,
              archiveDir
            );
            if (pruned.ingestedDeleted + pruned.auditDeleted + pruned.snapshotsDeleted > 0) {
              console.log(
                `[RETENTION_ARCHIVE_PRUNE] ingested:${pruned.ingestedArchived} archived/-${pruned.ingestedDeleted} hot | audit:${pruned.auditArchived}/-${pruned.auditDeleted} | snapshots:${pruned.snapshotsArchived}/-${pruned.snapshotsDeleted}${pruned.exportPath ? ` | file:${pruned.exportPath}` : ''}`
              );
            }
          } catch {
            // Non-fatal retention cleanup error
          }

          const rawAutoCal = process.env.ENABLE_AUTO_CALIBRATION?.trim();
          if (rawAutoCal && rawAutoCal.toLowerCase() !== 'secret value' && rawAutoCal === 'true') {
            setTimeout(async () => {
              try {
                const marketHistory = this.loadMarketHistory(7);
                if (marketHistory.length === 0) return;
                const calibrationResult = await runDailyCalibration(this.db, marketHistory);
                console.log(`[CALIBRATION] keywords:${calibrationResult.keywordAdjustments} thresholds:${calibrationResult.thresholdAdjustments} sources:${calibrationResult.sourceScoreUpdates} patterns:+${calibrationResult.patternsLearned}/-${calibrationResult.patternsForgotten}`);
              } catch (err) {
                console.error('[CALIBRATION_ERROR]', err);
              }
            }, 5000);
          }
        }
      }

      return summary;
    } finally {
      this.state.isRunning = false;
      if (!this.state.lastRunAt) {
        this.state.lastRunAt = startedAt;
      }
    }
  }
}
