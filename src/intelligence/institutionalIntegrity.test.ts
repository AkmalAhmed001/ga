import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  analyzePlaybookOverlap,
  auditNeutralityAndBias,
} from './neutralityAuditor';
import { buildPortfolioWholePicture } from './compoundAnalysis';
import { deriveMarketRegimeSnapshot, evaluateDistributionPolicy } from './engine';
import { buildRollingStorylines } from './storylineEngine';
import { runPointInTimeReplay } from './pointInTimeReplay';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketContextSnapshot,
  VerificationLevel,
} from './types';
import { GuardianAngelDatabase } from '../server/db';
import { createInitialSourceRegistry } from '../server/multiSourceCollector';

function mkEvent(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    id: overrides.id ?? 'evt-int-1',
    accessionCode: overrides.accessionCode ?? 'GA-20261207-I01',
    clusterId: overrides.clusterId ?? 'cl-int-1',
    headline: overrides.headline ?? 'Test institutional event',
    domain: overrides.domain ?? IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'Global',
    dateKey: overrides.dateKey ?? '2026-12-07',
    timestamp: overrides.timestamp ?? '2026-12-07T16:00:00.000Z',
    globalSignificance: overrides.globalSignificance ?? 88,
    corroborationScore: overrides.corroborationScore ?? 80,
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.PRIMARY_OFFICIAL,
    sources: overrides.sources ?? [
      {
        title: 'Official bulletin',
        publisher: 'US BIS',
        url: 'https://www.bis.gov/press-release/test',
        tier: 'Primary Official',
        publishedAt: overrides.timestamp ?? '2026-12-07T16:00:00.000Z',
      },
    ],
    deduplicatedCount: overrides.deduplicatedCount ?? 2,
    criticalOverride: overrides.criticalOverride ?? false,
    keywords: overrides.keywords ?? [],
    updates: overrides.updates ?? [],
    connectedEventIds: overrides.connectedEventIds ?? [],
    origin: 'live-sweep',
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    sections: overrides.sections ?? {
      event: overrides.headline ?? 'Verified factual release.',
      verification: 'Primary official confirmation.',
      context: '',
      relevance: '',
      implications: { positive: [], negative: [], neutralSummary: '' },
      historicalContext: '',
      uncertainty: '',
    },
    ...overrides,
  };
}

const FLAT_MARKET: MarketContextSnapshot = {
  fx: [{ pair: 'EUR/USD', rate: 1.087, referenceDate: '2026-12-07', change24hPct: 0.0, source: 'Yahoo Finance', isStaleQuote: false }],
  crypto: [{ symbol: 'BTC', name: 'Bitcoin', priceUsd: 98000, change24hPct: 0.0, source: 'CoinGecko' }],
  equities: [
    { symbol: 'SPX', name: 'S&P 500', priceUsd: 7200, change24hPct: 0.0, source: 'Yahoo Finance' },
    { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 26500, change24hPct: 0.0, source: 'Yahoo Finance' },
    { symbol: 'NVDA', name: 'NVIDIA', priceUsd: 135, change24hPct: 0.0, source: 'Yahoo Finance' },
    { symbol: 'VIX', name: 'VIX', priceUsd: 16, change24hPct: 0.0, source: 'Yahoo Finance' },
    { symbol: 'DXY', name: 'DXY', priceUsd: 104, change24hPct: 0.0, source: 'Yahoo Finance' },
    { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.4, change24hPct: null, changeBps: 0.0, isStaleQuote: false, source: 'Yahoo Finance' },
  ],
  commodities: [
    { symbol: 'BRENT', name: 'Brent', priceUsd: 80, change24hPct: 0.0, unit: 'bbl', source: 'Yahoo Finance' },
    { symbol: 'XAU', name: 'Gold', priceUsd: 3800, change24hPct: 0.0, unit: 'oz', source: 'Yahoo Finance' },
  ],
  sentiment: null,
  updatedAt: '2026-12-07T16:05:00.000Z',
  providerStatus: { fx: 'Live', crypto: 'Live', equities: 'Live', commodities: 'Live', sentiment: 'Degraded' },
};

const VOLATILE_MARKET: MarketContextSnapshot = {
  ...FLAT_MARKET,
  equities: [
    { symbol: 'SPX', name: 'S&P 500', priceUsd: 7050, change24hPct: -2.1, source: 'Yahoo Finance' },
    { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 25650, change24hPct: -3.2, source: 'Yahoo Finance' },
    { symbol: 'NVDA', name: 'NVIDIA', priceUsd: 126.9, change24hPct: -6.0, source: 'Yahoo Finance' },
    { symbol: 'VIX', name: 'VIX', priceUsd: 29, change24hPct: 18.0, source: 'Yahoo Finance' },
    { symbol: 'DXY', name: 'DXY', priceUsd: 105.5, change24hPct: 1.1, source: 'Yahoo Finance' },
    { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.55, change24hPct: null, changeBps: 15.0, isStaleQuote: false, source: 'Yahoo Finance' },
  ],
};

test('P0 #1, #2, #3: Significance independence, 4-axis attribution discounting, provenance-verified domino & independent events', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const profile = db.getUserProfile('user_us_ai_semis_gold_fx')!;

    const nvdaShock = mkEvent({
      id: 'e-nvda-bis',
      accessionCode: 'GA-20261207-NV1',
      headline: 'US Commerce BIS expands semiconductor export controls on NVIDIA AI GPUs',
      domain: IntelligenceDomain.GEOPOLITICS,
      globalSignificance: 92,
      keywords: ['nvidia', 'nvda', 'semiconductor', 'export control', 'ai', 'bis'],
    });

    // #1: Flat tape vs volatile tape MUST NOT alter significance or routing lane
    const distFlat = evaluateDistributionPolicy(
      [nvdaShock],
      profile,
      '2026-12-07',
      undefined,
      deriveMarketRegimeSnapshot(FLAT_MARKET)
    );
    const distVol = evaluateDistributionPolicy(
      [nvdaShock],
      profile,
      '2026-12-07',
      undefined,
      deriveMarketRegimeSnapshot(VOLATILE_MARKET)
    );
    assert.equal(distFlat.todayDispatches.length, distVol.todayDispatches.length);
    assert.equal(distFlat.todayDispatches[0]?.deliveryLane, distVol.todayDispatches[0]?.deliveryLane);
    assert.equal(distFlat.todayDispatches[0]?.event.globalSignificance, 92);

    // #2: 4-axis attribution separates relevance/transmission from market outcome & downgrades under concurrent shocks
    const wpSolo = buildPortfolioWholePicture({
      profile,
      distribution: distVol,
      poolEvents: [nvdaShock],
      marketContext: VOLATILE_MARKET,
      marketRegime: deriveMarketRegimeSnapshot(VOLATILE_MARKET),
    });
    const soloAxis = wpSolo.events[0].fourAxisAssessment;
    assert.equal(soloAxis.relevance.relevant, true);
    assert.equal(soloAxis.transmission.credible, true);
    assert.equal(soloAxis.marketOutcome.status, 'CONFIRMED');
    assert.equal(soloAxis.attribution.level, 'high');
    assert.equal(soloAxis.attribution.concurrentSameSessionCount, 0);

    const wpFlat = buildPortfolioWholePicture({
      profile,
      distribution: distFlat,
      poolEvents: [nvdaShock],
      marketContext: FLAT_MARKET,
      marketRegime: deriveMarketRegimeSnapshot(FLAT_MARKET),
    });
    assert.equal(wpFlat.events[0].fourAxisAssessment.relevance.relevant, true);
    assert.equal(wpFlat.events[0].fourAxisAssessment.attribution.level, 'unattributable');

    // Add 3 concurrent same-day high-significance semiconductor/NDX shocks -> attribution MUST drop to 'low'
    const concurrentPool = [
      nvdaShock,
      mkEvent({ id: 'c1', accessionCode: 'GA-C1', headline: 'TSMC updates wafer pricing for semiconductor clients', keywords: ['tsmc', 'semiconductor'], globalSignificance: 82 }),
      mkEvent({ id: 'c2', accessionCode: 'GA-C2', headline: 'ASML revises quarterly semiconductor bookings', keywords: ['asml', 'semiconductor'], globalSignificance: 84 }),
      mkEvent({ id: 'c3', accessionCode: 'GA-C3', headline: 'Broadcom reports custom AI chip guidance shift', keywords: ['broadcom', 'ai chip', 'nasdaq'], globalSignificance: 80 }),
    ];
    const wpCrowded = buildPortfolioWholePicture({
      profile,
      distribution: distVol,
      poolEvents: concurrentPool,
      marketContext: VOLATILE_MARKET,
      marketRegime: deriveMarketRegimeSnapshot(VOLATILE_MARKET),
    });
    assert.equal(wpCrowded.events[0].fourAxisAssessment.attribution.level, 'low');
    assert.ok(wpCrowded.events[0].fourAxisAssessment.attribution.concurrentSameSessionCount >= 3);

    // #3: Unrelated events MUST NOT be glued together by domino slice(0,2)
    const ecbUnrelated = mkEvent({
      id: 'e-ecb',
      accessionCode: 'GA-20261207-ECB',
      headline: 'ECB president comments on eurozone sovereign bond mechanics',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      globalSignificance: 82,
      keywords: ['ecb', 'eurozone'],
      timestamp: '2026-12-07T14:00:00.000Z',
    });
    const goldUnrelated = mkEvent({
      id: 'e-gold',
      accessionCode: 'GA-20261207-XAU',
      headline: 'Central bank bullion reserve disclosure published in Zurich',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      globalSignificance: 81,
      keywords: ['gold', 'bullion', 'xau'],
      timestamp: '2026-12-07T15:00:00.000Z',
    });
    const distTwo = evaluateDistributionPolicy(
      [ecbUnrelated, goldUnrelated],
      profile,
      '2026-12-07',
      undefined,
      deriveMarketRegimeSnapshot(FLAT_MARKET)
    );
    // Inject a ripple alert from a DIFFERENT non-selected pool event to verify slice(0,2) is gone
    distTwo.rippleAlerts.unshift({
      degree: 2,
      path: ['geopolitics', 'trade', 'equities'],
      mechanism: 'Unrelated pool ripple',
      targetSector: 'us_tech',
      estimatedLagHours: 2.5,
      confidence: 0.65,
      alertType: 'risk',
      sourceAccession: 'GA-SOME-OTHER-EVENT',
    });
    const wpTwo = buildPortfolioWholePicture({
      profile,
      distribution: distTwo,
      poolEvents: [ecbUnrelated, goldUnrelated],
      marketContext: FLAT_MARKET,
      marketRegime: deriveMarketRegimeSnapshot(FLAT_MARKET),
    });
    const bogusDomino = wpTwo.interactions.find(
      (i) => i.kind === 'domino' && i.involvedAccessions.includes('GA-20261207-ECB') && i.involvedAccessions.includes('GA-20261207-XAU')
    );
    assert.equal(bogusDomino, undefined, 'Domino card must never pair unrelated events');
    assert.ok(wpTwo.independentEvents.length >= 1, 'Unlinked events must be preserved in independentEvents');
  } finally {
    db.close();
  }
});

test('P1 #2, #4, #5: Direct-asset hit rate, Wilson 95% CI, independent counts, calibration gate & selection bias (no 5k audit wipe)', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());

    // #2: Unrelated XAU +6% spike while NVDA is flat 0% MUST NOT count as a hit for US_EXPORT_CONTROL
    db.recordArchetypeObservation({
      archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
      accessionId: 'GA-XASSET-1',
      headline: 'BIS rule 1',
      regimeTag: 'NORMAL_REGIME',
      baselinePrices: { NVDA: 100, NDX: 20000, XAU: 3000 },
      observedAt: '2026-11-02T10:00:00.000Z', // Monday
      expectedDirection: 'down',
      initialSignificance: 80,
      storylineKey: 'STORY-BIS-NOV',
    });
    // Same-day same-storyline duplicate headline -> sampleSize +1, independentEventCount unchanged!
    db.recordArchetypeObservation({
      archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
      accessionId: 'GA-XASSET-2',
      headline: 'BIS rule 1 wire reprint',
      regimeTag: 'NORMAL_REGIME',
      baselinePrices: { NVDA: 100, NDX: 20000, XAU: 3000 },
      observedAt: '2026-11-02T14:00:00.000Z',
      expectedDirection: 'down',
      initialSignificance: 80,
      storylineKey: 'STORY-BIS-NOV',
    });
    db.updateMaturedArchetypeOutcomes(
      { NVDA: 100, NDX: 20000, XAU: 3180 }, // XAU +6%, NVDA 0%, NDX 0%
      '2026-11-04T15:00:00.000Z'
    );

    const earlyStats = db.getArchetypeEmpiricalStats('MICRO.SEMIS.US_EXPORT_CONTROL')[0];
    assert.equal(earlyStats.sampleSize, 2);
    assert.equal(earlyStats.independentEventCount, 1, 'Same-day same-storyline rows count as 1 independent event');
    assert.equal(earlyStats.hitRate1SigmaPct, 0, 'Unrelated XAU spike must NOT credit semiconductor archetype');
    assert.equal(earlyStats.calibrationGate.eligible, false);
    assert.ok(earlyStats.hitRate1SigmaCi95.high > earlyStats.hitRate1SigmaCi95.low);

    // #4: 22 independent consistent hits pass calibrationGate (narrow Wilson CI, non-outlier-sensitive)
    for (let i = 0; i < 22; i++) {
      const day = String(1 + (i % 20)).padStart(2, '0');
      const month = i < 20 ? '09' : '10';
      db.recordArchetypeObservation({
        archetypeCode: 'COMM.ENERGY.HORMUZ_CHOKEPOINT',
        accessionId: `GA-CAL-${i}`,
        headline: `Hormuz incident ${i}`,
        regimeTag: 'CRUDE_SUPPLY_SHOCK',
        baselinePrices: { BRENT: 80, WTI: 76 },
        observedAt: `2026-${month}-${day}T09:00:00.000Z`,
        expectedDirection: 'up',
        initialSignificance: 85,
        storylineKey: `HORMUZ-${i}`,
      });
    }
    db.updateMaturedArchetypeOutcomes({ BRENT: 83.2, WTI: 79.0 }, '2026-12-07T16:00:00.000Z'); // +4% = 2.05σ
    const calStats = db.getArchetypeEmpiricalStats('COMM.ENERGY.HORMUZ_CHOKEPOINT')[0];
    assert.equal(calStats.sampleSize, 22);
    assert.equal(calStats.independentEventCount, 22);
    assert.equal(calStats.statisticallyMeaningful, true);
    assert.equal(calStats.hitRate1SigmaPct, 100);
    assert.equal(calStats.outlierSensitive, false);
    assert.equal(calStats.calibrationGate.eligible, true);
    assert.ok(calStats.hitRate1SigmaCi95.low >= 80);

    // #5: Routing disposition breakdown + significance change tracking + candidate missed event check
    db.updateOutcomeRoutingDispositions([
      { accessionId: 'GA-XASSET-1', admittedUserCount: 3, suppressedUserCount: 11, latestSignificance: 91 },
      { accessionId: 'GA-CAL-0', admittedUserCount: 0, suppressedUserCount: 14, latestSignificance: 85 },
    ]);
    const bias = db.getSelectionBiasBreakdown();
    assert.equal(bias.byDisposition.mixed?.total, 1);
    assert.equal(bias.byDisposition.suppressed_all?.total, 1);
    assert.equal(bias.significanceChangedCount, 1);
    const missed = db.flagPotentialMissedEvents(2.0);
    assert.ok(missed.some((m) => m.accessionId === 'GA-CAL-0'), 'Suppressed >=2σ event must be flagged for missed-event review');

    // #5/#12: decision_audit retains > 5,000 rows without silent deletion
    const bulk = Array.from({ length: 5050 }, (_, i) => ({
      auditId: `aud-bulk-${i}`,
      sweepId: 'swp-bulk',
      accessionId: 'GA-BULK',
      userId: 'user_markets',
      matchedStakes: [],
      deliveryLane: 'suppressed' as const,
      reasonCode: 'BELOW_SEVERITY_THRESHOLD' as const,
      evaluatedAt: '2026-12-07T12:00:00.000Z',
    }));
    db.recordDecisionAuditBatchAtomic(bulk);
    assert.equal(db.getTableCounts().decisionAudit, 5050);
  } finally {
    db.close();
  }
});

test('P1 #6 & P2 #12: Zero-lookahead point-in-time replay survives 90-day archive-before-prune & versioned synthesis history', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-pit-'));
  const archiveDir = path.join(tmpDir, 'cold-archive');
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'pit.db'));
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const profile = db.getUserProfile('user_us_ai_semis_gold_fx')!;

    // Old snapshot that gets pruned out of hot table into permanent archive
    db.recordMarketSnapshot({ NVDA: 120, NDX: 25000, SPX: 7000, US10Y: 4.5 }, 'NORMAL_REGIME', '2025-06-01T10:00:00.000Z');
    // Future snapshot AFTER asOf that MUST NOT leak
    db.recordMarketSnapshot({ NVDA: 90, NDX: 21000, SPX: 6100, US10Y: 5.5 }, 'VOLATILITY_SPIKE', '2025-06-05T10:00:00.000Z');

    const pruned = db.pruneHistoricalRecords(90, archiveDir);
    assert.equal(pruned.snapshotsDeleted, 2);
    assert.equal(pruned.snapshotsArchived, 2);
    assert.ok(pruned.exportPath && fs.existsSync(pruned.exportPath));

    const earlyEv = mkEvent({
      id: 'pit-e1',
      accessionCode: 'GA-20250601-E1',
      headline: 'Early BIS semiconductor inquiry reported',
      timestamp: '2025-06-02T15:00:00.000Z',
      dateKey: '2025-06-01',
      globalSignificance: 94, // Escalated later on June 2 from 76!
      keywords: ['nvidia', 'semiconductor', 'bis'],
      sources: [
        { title: 'Initial report', publisher: 'Reuters', url: 'https://reuters.com/1', tier: 'Institutional Wire', publishedAt: '2025-06-01T09:00:00.000Z' },
        { title: 'Future confirmation', publisher: 'BIS', url: 'https://bis.gov/2', tier: 'Primary Official', publishedAt: '2025-06-02T15:00:00.000Z' },
      ],
      updates: [
        {
          id: 'd-future',
          timestamp: '2025-06-02T15:00:00.000Z',
          deltaType: 'severity_escalation',
          previousSeverity: 76,
          newSeverity: 94,
          summary: 'Escalated next day',
          sourceId: 'bis-rss',
        },
      ],
    });
    const futureEv = mkEvent({
      id: 'pit-e2',
      accessionCode: 'GA-20250603-FUTURE',
      headline: 'Future headline that did not exist on June 1',
      timestamp: '2025-06-03T12:00:00.000Z',
      dateKey: '2025-06-03',
    });

    const inputs = db.getPointInTimeReplayInputs(100);
    const replay = runPointInTimeReplay({
      asOfIso: '2025-06-01T12:00:00.000Z',
      profile,
      allEvents: [{ ...earlyEv, firstSeenAt: '2025-06-01T09:00:00.000Z' }, { ...futureEv, firstSeenAt: '2025-06-03T12:00:00.000Z' }],
      allSnapshots: inputs.allSnapshots,
      allOutcomes: [
        { archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL', accessionId: 'GA-20250601-E1', observedAt: '2025-06-01T09:00:00.000Z', matured24h: true, matured72h: true, regimeTag: 'NORMAL_REGIME' },
      ],
    });

    assert.equal(replay.leakageAudit.passed, true);
    assert.equal(replay.leakageAudit.futureEventsExcluded, 1);
    assert.equal(replay.leakageAudit.futureSourcesExcluded, 1);
    assert.equal(replay.leakageAudit.futureDeltasExcluded, 1);
    assert.equal(replay.leakageAudit.futureSnapshotsExcluded, 1);
    assert.equal(replay.leakageAudit.futureOutcomesExcluded, 1);
    assert.equal(replay.leakageAudit.severitiesRolledBack, 1);
    assert.equal(replay.snapshotUsedAt, '2025-06-01T10:00:00.000Z', 'Must recover archived snapshot for replay');
    assert.equal(replay.eventsVisibleCount, 1);
    // Confirm rolled-back severity of 76 (NOT future 94!)
    const evalEarly = replay.distribution.evaluations['pit-e1'];
    assert.ok(evalEarly);
    const replayedCol = replay.wholePicture.events.find((e) => e.accessionCode === 'GA-20250601-E1');
    if (replayedCol) {
      assert.equal(replayedCol.globalSignificance, 76);
      assert.equal(replayedCol.sourceCount, 1);
    }

    // #12: Synthesis history retains multiple unique queueHash versions instead of overwriting
    const baseWp = replay.wholePicture;
    db.savePortfolioSynthesis({ ...baseWp, queueHash: 'qh-ver-1', generatedAt: '2026-12-07T10:00:00.000Z' });
    db.savePortfolioSynthesis({ ...baseWp, queueHash: 'qh-ver-2', generatedAt: '2026-12-07T14:00:00.000Z' });
    const history = db.getPortfolioSynthesisHistory(profile.id, 10);
    assert.equal(history.length, 2);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1 #7, P2 #8, #10, #11, #13: Quality reviews, smart overlap filter, complete cache invalidation, thesis evolution & benchmarks', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const profile = db.getUserProfile('user_us_ai_semis_gold_fx')!;

    // #7: early_warning_flat MUST NOT count as false_positive
    db.recordQualityReview({
      accessionId: 'GA-1',
      reviewerType: 'analyst_audit',
      relevanceAccurate: true,
      transmissionAccurate: true,
      directionalAligned: true,
      timingAccurate: true,
      attributionConfidence: 0.75,
      outcomeLabel: 'true_positive',
    });
    db.recordQualityReview({
      accessionId: 'GA-2',
      reviewerType: 'analyst_audit',
      relevanceAccurate: true,
      transmissionAccurate: true,
      directionalAligned: null,
      timingAccurate: false,
      attributionConfidence: 0.0,
      outcomeLabel: 'early_warning_flat',
      notes: 'Valid early warning prior to subsequent week repricing',
    });
    db.recordQualityReview({
      accessionId: 'GA-3',
      reviewerType: 'analyst_audit',
      relevanceAccurate: false,
      transmissionAccurate: false,
      outcomeLabel: 'false_positive',
    });
    const qSum = db.getIntelligenceQualitySummary();
    assert.equal(qSum.reviewedCount, 3);
    assert.equal(qSum.earlyWarningFlatCount, 1);
    // 1 FP out of (1 TP + 1 early_warning_flat + 1 FP) = 33.3% (NOT 66.7%!)
    assert.equal(qSum.falsePositiveRatePct, 33.3);
    assert.equal(qSum.relevanceAccuracyPct, 66.7);

    // #8: Standard financial terminology & verified factual background do NOT trigger false overlap rejection
    const playbookRef = [
      'Federal Reserve interest rates and Treasury yields along the yield curve impact balance sheet conditions.',
      'Unique proprietary analytical boilerplate sentence verifying long duration convex multiple collapse across leveraged borrowers.',
    ];
    const validFinanceText =
      'The Federal Reserve held interest rates steady while Treasury yields shifted across the yield curve on December 7 at 4.51%.';
    const breakdownFinance = analyzePlaybookOverlap(validFinanceText, playbookRef);
    assert.ok(breakdownFinance.standardFinanceFilteredCount >= 1);
    assert.equal(breakdownFinance.analyticalOverlapScore, 0);

    const factualHeadline = 'Commerce Department issued revised wafer inspection filing number 4829 in Washington';
    const repeatFactText = `${factualHeadline}; quarterly distributor inventories remain balanced.`;
    const factAudit = auditNeutralityAndBias({
      text: repeatFactText,
      referenceTexts: [factualHeadline],
      factualBackgroundTexts: [factualHeadline],
      maxOverlapRatio: 0.3,
    });
    assert.equal(factAudit.overlapExceeded, false, 'Repeated verified factual background must not be rejected');

    const plagiarized =
      'Unique proprietary analytical boilerplate sentence verifying long duration convex multiple collapse across leveraged borrowers.';
    const plagAudit = auditNeutralityAndBias({ text: plagiarized, referenceTexts: playbookRef, maxOverlapRatio: 0.3 });
    assert.equal(plagAudit.overlapExceeded, true, 'Genuine analytical boilerplate duplication MUST be rejected');

    // #10: queueHash changes when user edits stakes, headline, tier, updates, or confirmation
    const evBase = mkEvent({ id: 'h1', accessionCode: 'GA-H1', headline: 'NVIDIA announces Blackwell rack shipment milestone', keywords: ['nvidia', 'semiconductor'] });
    const distBase = evaluateDistributionPolicy([evBase], profile, '2026-12-07', undefined, deriveMarketRegimeSnapshot(FLAT_MARKET));
    const wpA = buildPortfolioWholePicture({ profile, distribution: distBase, poolEvents: [evBase], marketContext: FLAT_MARKET, marketRegime: deriveMarketRegimeSnapshot(FLAT_MARKET) });

    const editedProfile = {
      ...profile,
      priorities: [
        { ...profile.priorities[0], focusTitle: 'Custom Biotech & Pharma Sleeve' },
        profile.priorities[1],
        profile.priorities[2],
      ] as typeof profile.priorities,
    };
    const wpEditedStake = buildPortfolioWholePicture({ profile: editedProfile, distribution: distBase, poolEvents: [evBase], marketContext: FLAT_MARKET, marketRegime: deriveMarketRegimeSnapshot(FLAT_MARKET) });
    assert.notEqual(wpA.queueHash, wpEditedStake.queueHash, 'Stake edits must invalidate queueHash');

    const wpVolConf = buildPortfolioWholePicture({ profile, distribution: distBase, poolEvents: [evBase], marketContext: VOLATILE_MARKET, marketRegime: deriveMarketRegimeSnapshot(FLAT_MARKET) });
    assert.notEqual(wpA.queueHash, wpVolConf.queueHash, 'Market confirmation change must invalidate queueHash');

    // Superseded cache returns refreshed baseline with explicit staleReason
    db.savePortfolioSynthesis(wpA);
    const resolved = db.resolvePortfolioSynthesisWithCache(profile.id, wpEditedStake);
    assert.equal(resolved.queueHash, wpEditedStake.queueHash);
    assert.ok(resolved.cacheStatus.staleReason?.includes('invalidated'));

    // TTL expiration flags isStale = true
    db.savePortfolioSynthesis({ ...wpA, generatedAt: '2026-12-01T00:00:00.000Z' });
    const expired = db.resolvePortfolioSynthesisWithCache(profile.id, wpA, 60);
    assert.equal(expired.cacheStatus.isStale, true);
    assert.equal(expired.cacheStatus.status, 'stale_fallback');

    // #11: Continuous thesis evolution detects reversal & invalidated assumptions and persists across sweeps
    const st1 = mkEvent({
      id: 'st-1',
      accessionCode: 'GA-ST-1',
      headline: 'US BIS imposes final rule expanding NVIDIA export ban restrictions',
      keywords: ['nvidia', 'semiconductor', 'export control', 'bis'],
      timestamp: '2026-12-05T10:00:00.000Z',
    });
    const st2 = mkEvent({
      id: 'st-2',
      accessionCode: 'GA-ST-2',
      headline: 'US BIS issues temporary waiver delaying NVIDIA export control rule',
      keywords: ['nvidia', 'semiconductor', 'export control', 'bis'],
      timestamp: '2026-12-07T10:00:00.000Z',
    });
    const threads = buildRollingStorylines([st1, st2], 14, new Date('2026-12-07T18:00:00.000Z').getTime());
    assert.equal(threads[0].thesisEvolution.thesisChanged, true);
    assert.ok(threads[0].thesisEvolution.invalidatedAssumptions.length >= 1);
    assert.ok(threads[0].thesisEvolution.weakenedBy.length >= 1);
    db.upsertStorylineTheses(threads);
    const persisted = db.getPersistedStorylineTheses();
    assert.ok(persisted.has(threads[0].storylineKey));

    // #13: Objective performance benchmarks separate reliability, quality, cost, and memory
    db.recordLlmUsage({
      sweepId: 'swp-1',
      stage: 'stage2_whole_picture',
      model: 'gemini-2.5-flash',
      promptTokens: 2000,
      outputTokens: 600,
      accepted: true,
      latencyMs: 850,
    });
    db.recordLlmUsage({
      sweepId: 'swp-1',
      stage: 'stage2_whole_picture',
      model: 'gemini-2.5-flash',
      promptTokens: 2000,
      outputTokens: 500,
      accepted: false,
      rejectionReason: 'overlap:0.42',
      latencyMs: 790,
    });
    db.recordSweepMetrics({
      sweepId: 'swp-1',
      trigger: 'automatic',
      completedAt: '2026-12-07T18:00:00.000Z',
      durationMs: 9200,
      feedsOk: 33,
      feedsFailed: 0,
      circuitOpen: 0,
      itemsIngested: 50,
      itemsDeduped: 10,
      interruptsFired: 2,
      convenienceQueued: 20,
      suppressedCount: 178,
      synthesisCacheHits: 12,
      synthesisCacheMisses: 2,
      unconfirmedInterrupts: 1,
    });
    const bench = db.getPerformanceBenchmarks();
    assert.equal(bench.engineeringReliability.sourceAvailabilityPct, 100);
    assert.equal(bench.costAndEfficiency.totalLlmCalls, 2);
    assert.equal(bench.costAndEfficiency.acceptedLlmCalls, 1);
    assert.equal(bench.costAndEfficiency.rejectedByNeutralityGate, 1);
    assert.ok((bench.costAndEfficiency.costPerUsefulAssessmentUsd ?? 0) > 0);
    assert.equal(bench.costAndEfficiency.stage2CacheHitRatePct, 85.7);
    assert.equal(bench.intelligenceQuality.earlyWarningFlatCount, 1);
    assert.ok(bench.institutionalMemory.persistedStorylineTheses >= 1);
  } finally {
    db.close();
  }
});
