import {
  CentralPoolEvent,
  DistributionResult,
  MarketContextSnapshot,
  MarketRegimeSnapshot,
  UserProfile,
} from './types';
import {
  calculateCorroborationScore,
  CRITICAL_GLOBAL_THRESHOLD,
  deriveMarketRegimeSnapshot,
  evaluateDistributionPolicy,
} from './engine';
import { buildPortfolioWholePicture, PortfolioWholePicture } from './compoundAnalysis';

export interface HistoricalSnapshotRow {
  snapshotId: string;
  capturedAt: string;
  regimeTag: string;
  prices: Record<string, number>;
}

export interface HistoricalOutcomeRef {
  archetypeCode: string;
  accessionId: string;
  observedAt: string;
  matured24h: boolean;
  matured72h: boolean;
  regimeTag: string;
}

export interface PointInTimeEventInput extends CentralPoolEvent {
  /** Original SQLite `first_seen_at` timestamp (prevents later updates masking original visibility). */
  firstSeenAt?: string;
}

export interface PointInTimeLeakageAudit {
  passed: boolean;
  futureEventsExcluded: number;
  futureSourcesExcluded: number;
  futureDeltasExcluded: number;
  futureSnapshotsExcluded: number;
  futureOutcomesExcluded: number;
  severitiesRolledBack: number;
  criticalOverridesRolledBack?: number;
  unrecoverableSeverityDriftCount?: number;
}

export interface PointInTimeReplayResult {
  asOfIso: string;
  userId: string;
  eventsVisibleCount: number;
  snapshotUsedAt: string | null;
  eligibleOutcomeCount: number;
  regimeSnapshot: MarketRegimeSnapshot;
  distribution: DistributionResult;
  wholePicture: PortfolioWholePicture;
  leakageAudit: PointInTimeLeakageAudit;
}

const FX_PAIRS: Array<{ key: string; pair: string }> = [
  { key: 'EURUSD', pair: 'EUR/USD' },
  { key: 'GBPUSD', pair: 'GBP/USD' },
  { key: 'USDJPY', pair: 'USD/JPY' },
  { key: 'USDPKR', pair: 'USD/PKR' },
];
const EQUITY_KEYS = ['SPX', 'NDX', 'NVDA', 'MSFT', 'JPM', 'VIX', 'DXY', 'US10Y', 'REAL10Y'];
const COMMODITY_KEYS = ['XAU', 'BRENT', 'WTI', 'COPPER'];
const CRYPTO_KEYS = ['BTC', 'ETH', 'SOL'];
const YIELD_KEYS = new Set(['US10Y', 'REAL10Y']);

function reconstructMarketContextAt(
  eligibleSnapsAsc: HistoricalSnapshotRow[],
  asOfIso: string
): { context: MarketContextSnapshot | null; snapshotUsedAt: string | null } {
  if (eligibleSnapsAsc.length === 0) {
    return { context: null, snapshotUsedAt: null };
  }
  const latest = eligibleSnapsAsc[eligibleSnapsAsc.length - 1];
  const latestMs = new Date(latest.capturedAt).getTime();

  const findPriorAtLeastHours = (hours: number): HistoricalSnapshotRow | null => {
    const targetMs = latestMs - hours * 60 * 60 * 1000;
    for (let i = eligibleSnapsAsc.length - 2; i >= 0; i--) {
      if (new Date(eligibleSnapsAsc[i].capturedAt).getTime() <= targetMs) {
        return eligibleSnapsAsc[i];
      }
    }
    return null;
  };

  const snap1d = findPriorAtLeastHours(20);
  const snap4d = findPriorAtLeastHours(90);
  const snap7d = findPriorAtLeastHours(144);

  const pct = (cur: number | undefined, base: number | undefined): number | null =>
    typeof cur === 'number' && typeof base === 'number' && base > 0
      ? Number((((cur - base) / base) * 100).toFixed(2))
      : null;

  const bps = (cur: number | undefined, base: number | undefined): number | null =>
    typeof cur === 'number' && typeof base === 'number'
      ? Number(((cur - base) * 100).toFixed(1))
      : null;

  const p = latest.prices;
  const p1 = snap1d?.prices ?? {};
  const p4 = snap4d?.prices ?? {};
  const p7 = snap7d?.prices ?? {};
  const obsDate = latest.capturedAt.slice(0, 10);

  const context: MarketContextSnapshot = {
    fx: FX_PAIRS.filter(({ key }) => typeof p[key] === 'number').map(({ key, pair }) => ({
      pair,
      rate: p[key],
      referenceDate: obsDate,
      change24hPct: pct(p[key], p1[key]),
      change3dPct: pct(p1[key], p4[key]),
      change7dPct: pct(p[key], p7[key]),
      isStaleQuote: false,
      source: 'Point-in-Time Snapshot',
    })),
    equities: EQUITY_KEYS.filter((key) => typeof p[key] === 'number').map((key) => {
      const isYield = YIELD_KEYS.has(key);
      return {
        symbol: key,
        name: key,
        priceUsd: p[key],
        change24hPct: isYield ? null : pct(p[key], p1[key]),
        change3dPct: isYield ? null : pct(p1[key], p4[key]),
        change3dBps: isYield ? bps(p1[key], p4[key]) : null,
        change7dPct: isYield ? bps(p[key], p7[key]) : pct(p[key], p7[key]),
        changeBps: isYield ? bps(p[key], p1[key]) : null,
        isStaleQuote: false,
        observationDate: obsDate,
        source: 'Point-in-Time Snapshot',
      };
    }),
    commodities: COMMODITY_KEYS.filter((key) => typeof p[key] === 'number').map((key) => ({
      symbol: key,
      name: key,
      priceUsd: p[key],
      change24hPct: pct(p[key], p1[key]),
      change3dPct: pct(p1[key], p4[key]),
      change7dPct: pct(p[key], p7[key]),
      unit: key === 'XAU' ? 'oz' : key === 'COPPER' ? 'lb' : 'bbl',
      source: 'Point-in-Time Snapshot',
    })),
    crypto: CRYPTO_KEYS.filter((key) => typeof p[key] === 'number').map((key) => ({
      symbol: key,
      name: key,
      priceUsd: p[key],
      change24hPct: pct(p[key], p1[key]),
      source: 'Point-in-Time Snapshot',
    })),
    sentiment: null,
    updatedAt: latest.capturedAt <= asOfIso ? latest.capturedAt : asOfIso,
    providerStatus: {
      fx: 'Live',
      crypto: 'Live',
      equities: 'Live',
      commodities: 'Live',
      sentiment: 'Degraded',
    },
  };

  return { context, snapshotUsedAt: latest.capturedAt };
}

/**
 * Reconstructs EXACT point-in-time Guardian Angel state as of `asOfIso` with strict anti-lookahead guards:
 * - Excludes events first seen after `asOfIso`
 * - Excludes source corroborations published after `asOfIso`
 * - Excludes deltas detected after `asOfIso` and rolls back `globalSignificance` to pre-future severity
 * - Excludes market snapshots captured after `asOfIso`
 * - Excludes outcome records not yet matured by `asOfIso`
 */
export function runPointInTimeReplay(params: {
  asOfIso: string;
  profile: UserProfile;
  allEvents: PointInTimeEventInput[];
  allSnapshots: HistoricalSnapshotRow[];
  allOutcomes?: HistoricalOutcomeRef[];
}): PointInTimeReplayResult {
  const { asOfIso, profile, allEvents, allSnapshots, allOutcomes = [] } = params;
  const asOfMs = new Date(asOfIso).getTime();
  if (!Number.isFinite(asOfMs)) {
    throw new Error(`Invalid asOfIso timestamp: '${asOfIso}'`);
  }

  let futureEventsExcluded = 0;
  let futureSourcesExcluded = 0;
  let futureDeltasExcluded = 0;
  let severitiesRolledBack = 0;
  let criticalOverridesRolledBack = 0;
  let unrecoverableSeverityDriftCount = 0;

  const visibleEvents: CentralPoolEvent[] = [];

  for (const ev of allEvents) {
    const earliestSourceMs = (ev.sources ?? [])
      .map((s) => new Date(s.publishedAt).getTime())
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b)[0];
    const firstSeenMs = ev.firstSeenAt
      ? new Date(ev.firstSeenAt).getTime()
      : Number.isFinite(earliestSourceMs)
        ? Math.min(earliestSourceMs, new Date(ev.timestamp).getTime())
        : new Date(ev.timestamp).getTime();

    if (Number.isFinite(firstSeenMs) && firstSeenMs > asOfMs) {
      futureEventsExcluded += 1;
      continue;
    }

    const eligibleSources = (ev.sources ?? []).filter((s) => {
      const pubMs = new Date(s.publishedAt).getTime();
      if (Number.isFinite(pubMs) && pubMs > asOfMs) {
        futureSourcesExcluded += 1;
        return false;
      }
      return true;
    });

    const sortedUpdates = [...(ev.updates ?? [])].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    const eligibleUpdates = [];
    let rolledBackSeverity: number | null = null;
    let eventFutureDeltaCount = 0;
    for (const upd of sortedUpdates) {
      const uMs = new Date(upd.timestamp).getTime();
      if (Number.isFinite(uMs) && uMs > asOfMs) {
        futureDeltasExcluded += 1;
        eventFutureDeltaCount += 1;
        // First future delta with `previousSeverity` records the exact severity just before lookahead
        if (rolledBackSeverity === null && typeof upd.previousSeverity === 'number') {
          rolledBackSeverity = upd.previousSeverity;
        }
      } else {
        eligibleUpdates.push(upd);
      }
    }

    // Fallback anchor: if future deltas lacked `previousSeverity`, recover from the latest eligible pre-asOf delta
    if (rolledBackSeverity === null && eventFutureDeltaCount > 0) {
      const lastPreDeltaWithSeverity = [...eligibleUpdates]
        .reverse()
        .find((u) => typeof u.newSeverity === 'number');
      if (lastPreDeltaWithSeverity && typeof lastPreDeltaWithSeverity.newSeverity === 'number') {
        rolledBackSeverity = lastPreDeltaWithSeverity.newSeverity;
      } else {
        // Cannot verify pre-asOf severity because future mutations occurred without a prior severity anchor
        unrecoverableSeverityDriftCount += 1;
      }
    }

    let asOfSignificance = ev.globalSignificance;
    if (rolledBackSeverity !== null && rolledBackSeverity !== ev.globalSignificance) {
      asOfSignificance = rolledBackSeverity;
      severitiesRolledBack += 1;
    }

    // Roll back `criticalOverride` whenever the event's pre-asOf severity sits below the critical override bar
    // (or when a future escalation set criticalOverride after asOfIso).
    let asOfCriticalOverride = ev.criticalOverride;
    if (
      ev.criticalOverride &&
      (asOfSignificance < CRITICAL_GLOBAL_THRESHOLD ||
        (eventFutureDeltaCount > 0 && asOfSignificance < ev.globalSignificance))
    ) {
      asOfCriticalOverride = false;
      criticalOverridesRolledBack += 1;
    }

    const asOfDedupCount = Math.max(
      1,
      Math.min(ev.deduplicatedCount, Math.max(1, eligibleSources.length))
    );
    const asOfCorroborationScore =
      eligibleSources.length > 0
        ? calculateCorroborationScore(eligibleSources, asOfDedupCount).score
        : 0;

    const lastVisibleMs = [
      firstSeenMs,
      ...eligibleSources.map((s) => new Date(s.publishedAt).getTime()),
      ...eligibleUpdates.map((u) => new Date(u.timestamp).getTime()),
    ]
      .filter((t) => Number.isFinite(t) && t <= asOfMs)
      .sort((a, b) => b - a)[0];

    const asOfTimestamp = Number.isFinite(lastVisibleMs)
      ? new Date(lastVisibleMs).toISOString()
      : ev.timestamp;

    visibleEvents.push({
      ...ev,
      timestamp: asOfTimestamp,
      dateKey: asOfTimestamp.slice(0, 10),
      sources: eligibleSources.length > 0 ? eligibleSources : ev.sources.slice(0, 0),
      updates: eligibleUpdates,
      globalSignificance: asOfSignificance,
      criticalOverride: asOfCriticalOverride,
      corroborationScore: asOfCorroborationScore,
      deduplicatedCount: asOfDedupCount,
    });
  }

  // Strip any connectedEventIds / economicLinks referencing future (post-asOf) events
  const visibleIdSet = new Set(visibleEvents.map((e) => e.id));
  for (let i = 0; i < visibleEvents.length; i += 1) {
    const ve = visibleEvents[i];
    const filteredConnected = (ve.connectedEventIds ?? []).filter((id) => visibleIdSet.has(id));
    const filteredLinks = ve.economicLinks?.filter(
      (lnk) => visibleIdSet.has(lnk.sourceEventId) && visibleIdSet.has(lnk.targetEventId)
    );
    visibleEvents[i] = {
      ...ve,
      connectedEventIds: filteredConnected,
      economicLinks: filteredLinks,
    };
  }

  const eligibleSnapsAsc: HistoricalSnapshotRow[] = [];
  let futureSnapshotsExcluded = 0;
  for (const snap of allSnapshots) {
    const sMs = new Date(snap.capturedAt).getTime();
    if (Number.isFinite(sMs) && sMs > asOfMs) {
      futureSnapshotsExcluded += 1;
    } else {
      eligibleSnapsAsc.push(snap);
    }
  }
  eligibleSnapsAsc.sort(
    (a, b) => new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime()
  );

  let eligibleOutcomeCount = 0;
  let futureOutcomesExcluded = 0;
  for (const out of allOutcomes) {
    const oMs = new Date(out.observedAt).getTime();
    // An outcome is only usable as historical T+24h evidence if observedAt + 24h <= asOfMs
    if (!Number.isFinite(oMs) || oMs + 24 * 60 * 60 * 1000 > asOfMs || !out.matured24h) {
      if (Number.isFinite(oMs) && oMs + 24 * 60 * 60 * 1000 > asOfMs) {
        futureOutcomesExcluded += 1;
      }
    } else {
      eligibleOutcomeCount += 1;
    }
  }

  const { context: asOfMarketContext, snapshotUsedAt } = reconstructMarketContextAt(
    eligibleSnapsAsc,
    asOfIso
  );
  const regimeSnapshot = deriveMarketRegimeSnapshot(asOfMarketContext);
  const asOfDateKey = asOfIso.slice(0, 10);
  const distribution = evaluateDistributionPolicy(
    visibleEvents,
    profile,
    asOfDateKey,
    undefined,
    regimeSnapshot
  );
  const wholePicture = buildPortfolioWholePicture({
    profile,
    distribution,
    poolEvents: visibleEvents,
    marketContext: asOfMarketContext,
    marketRegime: regimeSnapshot,
    nowMs: asOfMs,
  });

  // Self-verify zero lookahead leaked into any output event, severity/override, or snapshot
  const noFutureEventLeaked = visibleEvents.every(
    (e) => new Date(e.timestamp).getTime() <= asOfMs
  );
  const noFutureSourceLeaked = visibleEvents.every((e) =>
    e.sources.every((s) => new Date(s.publishedAt).getTime() <= asOfMs)
  );
  const noFutureDeltaLeaked = visibleEvents.every((e) =>
    e.updates.every((u) => new Date(u.timestamp).getTime() <= asOfMs)
  );
  const noFutureSnapLeaked =
    snapshotUsedAt === null || new Date(snapshotUsedAt).getTime() <= asOfMs;
  const noUnrecoverableDrift = unrecoverableSeverityDriftCount === 0;

  return {
    asOfIso,
    userId: profile.id,
    eventsVisibleCount: visibleEvents.length,
    snapshotUsedAt,
    eligibleOutcomeCount,
    regimeSnapshot,
    distribution,
    wholePicture,
    leakageAudit: {
      passed:
        noFutureEventLeaked &&
        noFutureSourceLeaked &&
        noFutureDeltaLeaked &&
        noFutureSnapLeaked &&
        noUnrecoverableDrift,
      futureEventsExcluded,
      futureSourcesExcluded,
      futureDeltasExcluded,
      futureSnapshotsExcluded,
      futureOutcomesExcluded,
      severitiesRolledBack,
      criticalOverridesRolledBack,
      unrecoverableSeverityDriftCount,
    },
  };
}
