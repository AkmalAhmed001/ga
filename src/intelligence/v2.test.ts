import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  MultiLensDossier,
  ReportSections,
  VerificationLevel,
} from './types';
import {
  buildDirectVerifiedWireFallback,
  buildMultiLensSynthesisPrompt,
  buildPoolComparisonMatrix,
  classifyProfileTier,
  deriveMarketRegimeSnapshot,
  deriveUserBasketConcentrations,
  evaluateDistributionPolicy,
  MANDATORY_BOUNDARY_NOTICE,
  mapMultiLensDossierToSections,
  MULTI_LENS_DOSSIER_RESPONSE_SCHEMA,
  sanitizeAdvisoryLanguage,
  validateMultiLensDossierCompliance,
  validateReportCompliance,
} from './engine';
import {
  buildDirectWireEvent,
  isRelevantIntelligenceItem,
  sanitizeHttpUrl,
} from './rssParser';
import { GuardianAngelDatabase, computeItemHash } from '../server/db';
import {
  ALLOWLISTED_RSS_FEEDS,
  CIRCUIT_FAILURE_THRESHOLD,
  createInitialSourceRegistry,
  isAllowlistedHttpsUrl,
  isCircuitOpen,
  recordProviderFailure,
  recordProviderSuccess,
} from '../server/multiSourceCollector';
import { DeliveryNotifier } from '../server/notifier';

function makeTestEvent(overrides: Partial<CentralPoolEvent> = {}): CentralPoolEvent {
  return {
    id: overrides.id ?? 'evt-test-1',
    accessionCode: overrides.accessionCode ?? 'GA-2026-9001',
    clusterId: overrides.clusterId ?? 'cluster-test-default',
    headline:
      overrides.headline ??
      'OGRA raises high-speed diesel tariff by PKR 14 per litre across NHA freight corridors',
    domain: overrides.domain ?? IntelligenceDomain.GLOBAL_ECONOMICS,
    region: overrides.region ?? 'Pakistan · Karachi & CPEC Corridors',
    timestamp: overrides.timestamp ?? '2026-05-15T10:00:00.000Z',
    dateKey: overrides.dateKey ?? '2026-05-15',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.CORROBORATED,
    globalSignificance: overrides.globalSignificance ?? 92,
    corroborationScore: overrides.corroborationScore ?? 78,
    deduplicatedCount: overrides.deduplicatedCount ?? 2,
    criticalOverride: overrides.criticalOverride ?? false,
    origin: overrides.origin ?? 'live-sweep',
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    keywords: overrides.keywords ?? ['ogra', 'diesel', 'nha', 'freight', 'fuel', 'pakistan'],
    sourceProviderIds: overrides.sourceProviderIds ?? ['brecorder-rss', 'dawn-business'],
    connectedEventIds: overrides.connectedEventIds ?? [],
    sources: overrides.sources ?? [
      {
        title: 'OGRA notifies PKR 14 diesel tariff revision',
        publisher: 'Business Recorder',
        url: 'https://www.brecorder.com/news/9001',
        tier: 'Institutional Wire',
        publishedAt: '2026-05-15T10:00:00.000Z',
      },
      {
        title: 'High-speed diesel raised across NHA freight corridors',
        publisher: 'Dawn Business',
        url: 'https://www.dawn.com/news/9001',
        tier: 'Institutional Wire',
        publishedAt: '2026-05-15T10:02:00.000Z',
      },
    ],
    sections: overrides.sections ?? {
      event: 'OGRA notified a PKR 14 per litre revision in high-speed diesel effective midnight.',
      verification: 'Corroborated across Business Recorder and Dawn Business.',
      context: 'International gasoil spreads and PKR settlement costs drove the adjustment.',
      relevance: 'Direct fuel-cost exposure for inter-city freight and highway haulage operators.',
      implications: {
        positive: ['Fuel surcharge pass-through clauses protect contracted logistics margins.'],
        negative: ['Higher line-haul diesel costs tighten unhedged fleet working capital.'],
        neutralSummary: 'Freight operators face immediate line-haul cost recalculation.',
      },
      historicalContext: 'Prior diesel adjustments passed through to inter-city trucking within 72 hours.',
      uncertainty: `Evidence: official price revision. Uncertainty: surcharge duration. ${MANDATORY_BOUNDARY_NOTICE}`,
    },
    updates: overrides.updates ?? [],
  };
}

test('SQLite WAL persistence survives restart and seeds 3 isolated POC personas', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-sqlite-test-'));
  const dbFile = path.join(tmpDir, 'bible.db');

  try {
    const db1 = new GuardianAngelDatabase(dbFile);
    db1.seedIfEmpty(createInitialSourceRegistry());

    const profiles = db1.getAllUserProfiles();
    assert.ok(profiles.length >= 13, `Expected at least 13 seeded personas (got ${profiles.length})`);
    const ids = new Set(profiles.map((p) => p.id));
    for (const required of [
      'user_markets',
      'user_nasdaq_crude',
      'user_pk_politics',
      'user_us_ai_semis_gold_fx',
      'user_us_megacap_crude_eur',
      'user_us_banks_copper_dxy',
    ]) {
      assert.ok(ids.has(required), `Missing seeded persona: ${required}`);
    }

    const newEvent = makeTestEvent({
      id: 'evt-persist-1',
      accessionCode: 'GA-2026-9901',
      clusterId: 'cluster-persist-hormuz',
    });

    const ingest1 = db1.ingestCanonicalBatchAtomic([newEvent]);
    assert.equal(ingest1.addedCount, 1);
    assert.equal(ingest1.deduplicatedCount, 0);

    // Update a user profile to verify durability across restart
    const updated = db1.updateUserProfile('user_nasdaq_crude', {
      dailyReportCap: 4,
      convenienceWindow: '07:30',
    });
    assert.ok(updated);
    assert.equal(updated.dailyReportCap, 4);
    assert.equal(updated.convenienceWindow, '07:30');

    db1.close();

    // Reopen fresh instance against the same file (simulates EC2 container restart)
    const db2 = new GuardianAngelDatabase(dbFile);
    const persistedEvents = db2.getAllCanonicalEvents();
    assert.ok(persistedEvents.some((e) => e.accessionCode === 'GA-2026-9901'));

    const persistedProfile = db2.getUserProfile('user_nasdaq_crude');
    assert.ok(persistedProfile);
    assert.equal(persistedProfile.dailyReportCap, 4);
    assert.equal(persistedProfile.convenienceWindow, '07:30');

    // Verify decision_audit table writes and persists
    db2.recordDecisionAuditBatchAtomic([
      {
        auditId: 'aud-persist-1',
        sweepId: 'swp-persist-1',
        accessionId: 'GA-2026-9901',
        userId: 'user_nasdaq_crude',
        matchedStakes: ['Brent/WTI Crude, Iran/ME & Rates Spillovers'],
        deliveryLane: 'prompt_interrupt',
        reasonCode: 'PROMPT_INTERRUPT_DISPATCHED',
        evaluatedAt: '2026-05-15T10:05:00.000Z',
      },
    ]);
    const audits = db2.getDecisionAuditLogs('user_nasdaq_crude', 10);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].reasonCode, 'PROMPT_INTERRUPT_DISPATCHED');
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Gate 1 SHA-256 deduplication is idempotent across 100 repeated polls and logs immutable deltas on corroboration', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());

    const singleSourceEvent = makeTestEvent({
      id: 'evt-dedup-1',
      accessionCode: 'GA-2026-9100',
      clusterId: 'cluster-dedup-diesel',
      globalSignificance: 74,
      verificationLevel: VerificationLevel.DEVELOPING,
      deduplicatedCount: 1,
      sourceProviderIds: ['brecorder-rss'],
      sources: [
        {
          title: 'Initial diesel pricing report',
          publisher: 'Business Recorder',
          url: 'https://www.brecorder.com/news/unique-100',
          tier: 'Institutional Wire',
          publishedAt: '2026-05-15T08:00:00.000Z',
        },
      ],
    });

    const first = db.ingestCanonicalBatchAtomic([singleSourceEvent]);
    assert.equal(first.addedCount, 1);

    // Re-poll identical item 100 times — must produce 0 duplicates
    for (let i = 0; i < 100; i += 1) {
      const repeat = db.ingestCanonicalBatchAtomic([singleSourceEvent]);
      assert.equal(repeat.addedCount, 0);
      assert.equal(repeat.deduplicatedCount, 1);
    }

    // Now an independent corroborating source escalates the same cluster to severity 92
    const escalatedEvent = makeTestEvent({
      id: 'evt-dedup-2',
      accessionCode: 'GA-2026-9101',
      clusterId: 'cluster-dedup-diesel',
      globalSignificance: 92,
      verificationLevel: VerificationLevel.CORROBORATED,
      deduplicatedCount: 2,
      sourceProviderIds: ['dawn-business'],
      sources: [
        {
          title: 'Dawn confirms PKR 14 diesel increase',
          publisher: 'Dawn Business',
          url: 'https://www.dawn.com/news/corroboration-200',
          tier: 'Institutional Wire',
          publishedAt: '2026-05-15T11:00:00.000Z',
        },
      ],
    });

    const second = db.ingestCanonicalBatchAtomic([escalatedEvent]);
    assert.equal(second.addedCount, 0);
    assert.equal(second.deduplicatedCount, 1);
    assert.equal(second.deltasLogged, 1);

    const events = db.getAllCanonicalEvents();
    const canonical = events.find((e) => e.clusterId === 'cluster-dedup-diesel');
    assert.ok(canonical);
    assert.equal(canonical.globalSignificance, 92);
    assert.equal(canonical.sources.length, 2);
    assert.ok(canonical.updates.length >= 1);
    assert.equal(
      computeItemHash('brecorder', 'https://www.brecorder.com/news/1', 'Title  A'),
      computeItemHash('BRECORDER', 'https://www.brecorder.com/news/1', 'title a')
    );
  } finally {
    db.close();
  }
});

test('3-user isolation routes identical Central Bible events into persona-specific Two-Speed queues', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());

    const hormuzCrudeEvent = makeTestEvent({
      id: 'evt-hormuz-crude',
      accessionCode: 'GA-2026-9201',
      clusterId: 'cluster-hormuz-crude-surge',
      headline:
        'Strait of Hormuz tanker insurance premiums surge after US–Iran sanctions hit Brent and WTI crude exports',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Persian Gulf · Middle East',
      globalSignificance: 91,
      keywords: ['strait of hormuz', 'iran', 'brent', 'wti', 'crude', 'shipping insurance', 'opec+'],
    });

    const usCryptoEvent = makeTestEvent({
      id: 'evt-us-btc',
      accessionCode: 'GA-2026-9202',
      clusterId: 'cluster-us-btc-fomc',
      headline:
        'Federal Reserve FOMC emergency liquidity facility lifts Bitcoin and Nasdaq semiconductors',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'United States · Global USD',
      globalSignificance: 93,
      keywords: ['fomc', 'federal reserve', 'bitcoin', 'btc', 'nasdaq', 'nvidia', 'liquidity'],
    });

    const pkUkPoliticsEvent = makeTestEvent({
      id: 'evt-pk-uk-pol',
      accessionCode: 'GA-2026-9203',
      clusterId: 'cluster-pk-uk-trade-treasury',
      headline:
        'UK Treasury and Islamabad finance ministry align bilateral trade agreement tariffs and skilled visa framework',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'United Kingdom · Pakistan',
      globalSignificance: 84,
      keywords: ['uk treasury', 'uk', 'trade agreement', 'tariffs', 'skilled visa', 'pakistan', 'fiscal'],
    });

    const localPkDieselEvent = makeTestEvent({
      id: 'evt-local-pk-diesel',
      accessionCode: 'GA-2026-9204',
      clusterId: 'cluster-local-pk-diesel',
      headline: 'OGRA raises local diesel price across NHA freight routes and FBR updates CDA property tax',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Pakistan',
      globalSignificance: 74,
      keywords: ['ogra', 'diesel', 'nha', 'fbr', 'cda', 'pakistan'],
    });

    const pool = [hormuzCrudeEvent, usCryptoEvent, pkUkPoliticsEvent, localPkDieselEvent];
    const marketsUser = db.getUserProfile('user_markets')!;
    const nasdaqCrudeUser = db.getUserProfile('user_nasdaq_crude')!;
    const politicsUser = db.getUserProfile('user_pk_politics')!;

    const distMarkets = evaluateDistributionPolicy(pool, marketsUser, '2026-05-15');
    const distNasdaqCrude = evaluateDistributionPolicy(pool, nasdaqCrudeUser, '2026-05-15');
    const distPolitics = evaluateDistributionPolicy(pool, politicsUser, '2026-05-15');

    // User 01 (Markets) gets Prompt Interrupt for FOMC/BTC, not local PK diesel
    assert.ok(
      distMarkets.promptInterrupts.some((b) => b.event.id === 'evt-us-btc'),
      'Markets user should get Prompt Interrupt for FOMC/Bitcoin event'
    );
    assert.ok(
      !distMarkets.promptInterrupts.some((b) => b.event.id === 'evt-local-pk-diesel'),
      'Markets user should NOT get Prompt Interrupt for local Pakistan OGRA diesel event'
    );

    // User 02 (Nasdaq, China AI & Crude) gets Prompt Interrupt for Strait of Hormuz/Brent/WTI and ZERO match for local Pakistan OGRA/FBR/CDA
    assert.ok(
      distNasdaqCrude.promptInterrupts.some((b) => b.event.id === 'evt-hormuz-crude'),
      'User 02 should get Prompt Interrupt for Strait of Hormuz / Brent & WTI shock'
    );
    assert.equal(
      distNasdaqCrude.evaluations['evt-local-pk-diesel'].relevance.matchedPrioritySlot,
      null,
      'User 02 must have ZERO direct stake match for local Pakistan market (OGRA/NHA/FBR/CDA) events'
    );

    // User 03 (PK/US/UK Politics) gets Direct Stake At Convenience for Westminster/Islamabad event
    const polBriefing = distPolitics.todayDispatches.find((b) => b.event.id === 'evt-pk-uk-pol');
    assert.ok(polBriefing, 'Politics user should receive Westminster/Islamabad dispatch');
    assert.equal(polBriefing.deliveryLane, 'at_convenience');
    assert.equal(polBriefing.track, 'direct_stake');
  } finally {
    db.close();
  }
});

test('Anti-fatigue cooldown suppresses duplicate alerts and re-alerts ONLY on >= 15pt escalation into >= 90', async () => {
  const db = new GuardianAngelDatabase(':memory:');
  const notifier = new DeliveryNotifier();
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const user02 = db.getUserProfile('user_nasdaq_crude')!;

    const baseEvent = makeTestEvent({
      id: 'evt-esc-1',
      accessionCode: 'GA-2026-9301',
      clusterId: 'cluster-esc-opec-brent',
      headline: 'OPEC+ reviews Brent and WTI crude output quota compliance ahead of EIA inventory report',
      globalSignificance: 72,
      keywords: ['opec+', 'brent', 'wti', 'crude', 'eia', 'inventories'],
    });
    db.ingestCanonicalBatchAtomic([baseEvent]);

    // First dispatch: At Convenience (severity 72)
    const dist1 = evaluateDistributionPolicy(
      [baseEvent],
      user02,
      '2026-05-15',
      db.getUserDispatchesMap(user02.id)
    );
    const commit1 = db.recordUserDispatchesAtomic(user02.id, dist1.todayDispatches);
    assert.equal(commit1.emitted.length, 1);
    assert.equal(commit1.emitted[0].record.deliveryLane, 'at_convenience');
    assert.equal(commit1.emitted[0].record.alertCount, 1);

    // Minor bump (+6 points -> 78): MUST BE SUPPRESSED
    const minorBump = { ...baseEvent, globalSignificance: 78 };
    const dist2 = evaluateDistributionPolicy(
      [minorBump],
      user02,
      '2026-05-15',
      db.getUserDispatchesMap(user02.id)
    );
    const commit2 = db.recordUserDispatchesAtomic(user02.id, dist2.todayDispatches);
    assert.equal(commit2.emitted.length, 0);
    assert.equal(commit2.suppressedCount, 1);

    // Major Material Delta (+20 points -> 92, crossing >= 90): MUST ESCALATE to Prompt Interrupt
    const majorEscalation = { ...baseEvent, globalSignificance: 92 };
    const dist3 = evaluateDistributionPolicy(
      [majorEscalation],
      user02,
      '2026-05-15',
      db.getUserDispatchesMap(user02.id)
    );
    const commit3 = db.recordUserDispatchesAtomic(user02.id, dist3.todayDispatches);
    assert.equal(commit3.emitted.length, 1);
    assert.equal(commit3.emitted[0].isEscalation, true);
    assert.equal(commit3.emitted[0].record.deliveryLane, 'prompt_interrupt');
    assert.equal(commit3.emitted[0].record.alertCount, 2);

    const receipts = await notifier.routeDispatches(user02, commit3.emitted);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].deliveryLane, 'prompt_interrupt');
    assert.equal(receipts[0].channel, 'in_app_interrupt');
  } finally {
    db.close();
  }
});

test('Non-advisory sanitizer neutralizes prescriptive phrases and attaches mandatory boundary notice', () => {
  const dirtySections: ReportSections = {
    event: 'Central bank raised policy rates by 50 bps.',
    verification: 'Confirmed via official press release.',
    context: 'Core CPI remained above target.',
    relevance: 'You should buy short-duration Treasuries as a recommended trade.',
    implications: {
      positive: ['Guaranteed return for cash holders.'],
      negative: ['Investors must sell immediately in leveraged growth stocks.'],
      neutralSummary: 'Strong buy signals are discouraged in objective reporting.',
    },
    historicalContext: 'Similar tightening occurred in 2022.',
    uncertainty: 'Evidence: official communiqué.',
  };

  const cleaned = sanitizeAdvisoryLanguage(dirtySections);
  assert.ok(!/you should buy/i.test(cleaned.relevance));
  assert.ok(!/recommended trade/i.test(cleaned.relevance));
  assert.ok(!/guaranteed return/i.test(cleaned.implications.positive[0]));
  assert.ok(!/sell immediately/i.test(cleaned.implications.negative[0]));
  assert.ok(cleaned.uncertainty.includes(MANDATORY_BOUNDARY_NOTICE));
});

test('Circuit breaker opens after 3 failures, SSRF allowlist rejects non-allowlisted/http URLs, and SEC 8-K gate filters routine filings', () => {
  const registry = createInitialSourceRegistry();
  assert.ok(registry.length >= 17, `Registry must expose at least 17 verified live providers (got ${registry.length})`);

  const sampleProvider = registry[0];
  const now = new Date().toISOString();

  for (let i = 0; i < CIRCUIT_FAILURE_THRESHOLD - 1; i += 1) {
    recordProviderFailure(sampleProvider, 'HTTP 503', now, 400);
    assert.equal(sampleProvider.status, 'Degraded');
    assert.equal(isCircuitOpen(sampleProvider), false);
  }

  // 3rd consecutive failure opens the circuit for 30 minutes
  recordProviderFailure(sampleProvider, 'HTTP 503', now, 400);
  assert.equal(sampleProvider.status, 'Circuit Open');
  assert.equal(isCircuitOpen(sampleProvider), true);

  // Recovery clears circuit state
  recordProviderSuccess(sampleProvider, 150, 5, now);
  assert.equal(sampleProvider.status, 'Live');
  assert.equal(sampleProvider.consecutiveFailures, 0);
  assert.equal(isCircuitOpen(sampleProvider), false);

  // Strict HTTPS allowlist & sanitizer
  assert.equal(isAllowlistedHttpsUrl('https://www.federalreserve.gov/feeds/press_all.xml'), true);
  assert.equal(isAllowlistedHttpsUrl('http://www.federalreserve.gov/feeds/press_all.xml'), false);
  assert.equal(isAllowlistedHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowlistedHttpsUrl('https://evil.example.com/rss.xml'), false);
  assert.equal(sanitizeHttpUrl('http://insecure.example.com'), undefined);
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeHttpUrl('https://www.dawn.com/news/123'), 'https://www.dawn.com/news/123');

  // SEC EDGAR 8-K high-materiality gate
  const secSpec = ALLOWLISTED_RSS_FEEDS.find((f) => f.id === 'sec-edgar-8k')!;
  assert.equal(
    isRelevantIntelligenceItem(
      '8-K - Small Regional Widget Corp (0001234567) (Filer)',
      'Routine Item 5.02 director appointment.',
      secSpec
    ),
    false
  );
  assert.equal(
    isRelevantIntelligenceItem(
      '8-K - NVIDIA CORP (0001045810) Material Impairment & Export Control Filing',
      'Material revenue guidance revision under export restrictions.',
      secSpec
    ),
    true
  );

  // Direct wire builder outputs compliant non-advisory event
  const built = buildDirectWireEvent(
    {
      title: 'OGRA notifies diesel fuel price adjustment across Pakistan highways',
      summary: 'OGRA revised diesel prices following international gasoil movements.',
      link: 'https://www.dawn.com/news/7777',
      publishedAt: now,
    },
    ALLOWLISTED_RSS_FEEDS.find((f) => f.id === 'dawn-business')!,
    1
  );
  assert.ok(built.sections.uncertainty.includes(MANDATORY_BOUNDARY_NOTICE));
  assert.equal(built.processingTier, 'Direct Verified Wire');
});

test('User 02 concise 3-stake profile covers Nasdaq/US Tech, China AI, and Brent/WTI Crude + Iran/ME & Rates Spillovers with zero local Pakistan stakes', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const user02 = db.getUserProfile('user_nasdaq_crude')!;

    // Verify delivery settings & concise 3-stake structure with zero local Pakistan market stakes
    assert.equal(user02.dailyReportCap, 4);
    assert.equal(user02.convenienceWindow, '08:00');
    assert.equal(user02.timezone, 'Asia/Karachi');
    assert.equal(user02.blindSpotAllowance, 1);
    assert.equal(user02.allowCriticalOverride, true);
    assert.equal(user02.priorities[0].focusTitle, 'Nasdaq & Core US Tech');
    assert.equal(user02.priorities[1].focusTitle, 'China AI & Cross-Border Capital');
    assert.equal(user02.priorities[2].focusTitle, 'Brent/WTI Crude, Iran/ME & Rates Spillovers');
    assert.equal(user02.priorities[2].domain, IntelligenceDomain.GLOBAL_ECONOMICS);

    // Stake 02: China AI (Alibaba Qwen / DeepSeek) evaluated neutrally without assuming automatic US tech harm
    const chinaAiEvent = makeTestEvent({
      id: 'evt-u2-china-ai',
      accessionCode: 'GA-2026-S301',
      clusterId: 'cluster-u2-china-ai',
      headline: 'Alibaba launches Qwen enterprise weights alongside DeepSeek inference update and Chinese AI capex expansion',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'China · United States',
      globalSignificance: 86,
      keywords: ['alibaba', 'qwen', 'deepseek', 'china ai', 'export controls'],
      sections: {
        event: 'Alibaba released updated Qwen enterprise models while DeepSeek announced lower-cost inference benchmarks across enterprise workloads.',
        verification: 'Confirmed via official model release notes and corporate filings.',
        context: 'Follows expanded US–China tech competition and export controls.',
        relevance: 'Shifts AI compute pricing and cross-border capital allocation expectations.',
        implications: {
          positive: ['Lower inference costs can broaden enterprise AI adoption and total compute demand.'],
          negative: ['Near-term pricing compression may trigger capex and valuation reassessment.'],
          neutralSummary: 'Evaluates net compute demand, pricing, and capital flows across US and Chinese AI ecosystems.',
        },
        historicalContext: 'Mirrors prior compute efficiency leaps that expanded aggregate workload demand.',
        uncertainty: `Long-term hyperscaler capex revisions remain unconfirmed. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    // Stake 01: Nasdaq & Core US Tech (Nvidia / TSMC / VIX / Positioning)
    const nasdaqEvent = makeTestEvent({
      id: 'evt-u2-nasdaq',
      accessionCode: 'GA-2026-S306',
      clusterId: 'cluster-u2-nasdaq',
      headline: 'Nvidia and TSMC raise AI GPU capex guidance as Nasdaq 100 options positioning shifts VIX higher',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'United States · Taiwan',
      globalSignificance: 84,
      keywords: ['nasdaq 100', 'nvidia', 'tsmc', 'gpu', 'capex', 'vix', 'options'],
    });

    // Stake 03: Crude Oil & Iran / Strait of Hormuz -> Prompt Interrupt (>= 90 corroborated)
    const hormuzShock = makeTestEvent({
      id: 'evt-u2-hormuz',
      accessionCode: 'GA-2026-S302',
      clusterId: 'cluster-u2-hormuz',
      headline: 'Strait of Hormuz tanker insurance premiums surge after US–Iran sanctions escalate Brent and WTI crude futures',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Persian Gulf · Middle East',
      globalSignificance: 92,
      corroborationScore: 84,
      keywords: ['strait of hormuz', 'iran', 'brent', 'wti', 'crude', 'shipping insurance', 'opec+'],
    });

    // Exogenous port/grid outage BELOW 85 with NO Nasdaq/semis/Brent/WTI link -> must NOT match
    const minorOutage = makeTestEvent({
      id: 'evt-u2-minor-outage',
      accessionCode: 'GA-2026-S303',
      clusterId: 'cluster-u2-minor-outage',
      headline: 'Regional power grid outage temporarily slows Baltic ferry terminal operations',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Northern Europe',
      globalSignificance: 74,
      keywords: ['grid outage', 'ferry', 'baltic'],
      sections: {
        event: 'A localized power grid outage delayed regional passenger ferry departures for four hours.',
        verification: 'Confirmed by municipal utility.',
        context: 'Routine substation transformer fault.',
        relevance: 'Localized passenger transport delay with no commodity or equity link.',
        implications: {
          positive: ['Backup generation restored normal schedules quickly.'],
          negative: ['Minor local commuter disruption.'],
          neutralSummary: 'No cross-theatre macro spillover.',
        },
        historicalContext: 'Routine seasonal utility maintenance event.',
        uncertainty: `No ongoing operational impact. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    // Exogenous subsea cable outage >= 85 -> MUST qualify for Stake 03
    const severeOutage = makeTestEvent({
      id: 'evt-u2-severe-outage',
      accessionCode: 'GA-2026-S304',
      clusterId: 'cluster-u2-severe-outage',
      headline: 'Major subsea cable outage disrupts trans-Pacific clearing and cloud data traffic',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Global Maritime',
      globalSignificance: 88,
      keywords: ['subsea cable', 'cable outage', 'liquidity stress'],
      sections: {
        event: 'Multiple subsea telecom cables suffered simultaneous cuts disrupting interbank clearing routes.',
        verification: 'Confirmed by consortium operators.',
        context: 'Follows maritime anchor-drag incidents along high-density corridors.',
        relevance: 'Creates cross-theatre latency and dollar liquidity stress.',
        implications: {
          positive: ['Redundant terrestrial and satellite routing absorbed initial message load.'],
          negative: ['Settlement latency widens funding spreads until cable repairs conclude.'],
          neutralSummary: 'High-severity exogenous infrastructure disruption.',
        },
        historicalContext: 'Comparable to the 2008 Mediterranean subsea cable cut.',
        uncertainty: `Repair vessel arrival times remain unconfirmed. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    // Routine commentary without real event/change -> must be skipped
    const routineCommentary = makeTestEvent({
      id: 'evt-u2-commentary',
      accessionCode: 'GA-2026-S305',
      clusterId: 'cluster-u2-commentary',
      headline: 'Opinion: Weekly roundup commentary on what to watch in Nasdaq and Brent crude',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Global',
      globalSignificance: 65,
      keywords: ['nasdaq', 'brent', 'crude'],
      sections: {
        event: 'Columnist commentary musing about general investor sentiment heading into next week.',
        verification: 'Single opinion column.',
        context: 'Recurring weekly market preview.',
        relevance: 'General commentary with no underlying catalyst.',
        implications: {
          positive: ['Summarizes existing themes.'],
          negative: ['Contains no new verifiable data.'],
          neutralSummary: 'Routine market commentary.',
        },
        historicalContext: 'Standard editorial column.',
        uncertainty: `No concrete event recorded. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const dist = evaluateDistributionPolicy(
      [nasdaqEvent, chinaAiEvent, hormuzShock, minorOutage, severeOutage, routineCommentary],
      user02,
      '2026-05-15'
    );

    assert.equal(dist.evaluations['evt-u2-nasdaq'].relevance.matchedPrioritySlot, 1);

    const chinaBriefing = dist.todayDispatches.find((b) => b.event.id === 'evt-u2-china-ai');
    assert.ok(chinaBriefing, 'China AI event must match Stake 02');
    assert.equal(chinaBriefing.matchedPrioritySlot, 2);
    assert.ok(chinaBriefing.personalizedRelevanceText.includes('Sleeve 2'));
    assert.ok(
      /rather than assuming automatic negative impact/i.test(chinaBriefing.personalizedRelevanceText),
      'China AI framing must avoid assuming automatic harm to US tech'
    );
    assert.ok(/Transmission path:/i.test(chinaBriefing.personalizedRelevanceText));
    assert.ok(/Horizon framing:/i.test(chinaBriefing.personalizedRelevanceText));

    assert.ok(
      dist.promptInterrupts.some((b) => b.event.id === 'evt-u2-hormuz'),
      'Severity >= 90 corroborated Strait of Hormuz shock must route to Prompt Interrupt'
    );

    assert.equal(
      dist.evaluations['evt-u2-minor-outage'].relevance.matchedPrioritySlot,
      null,
      'Exogenous outage < 85 without Nasdaq/semis/Brent/WTI link must NOT match'
    );

    assert.equal(
      dist.evaluations['evt-u2-severe-outage'].relevance.matchedPrioritySlot,
      3,
      'Exogenous outage >= 85 must qualify for Stake 03'
    );

    assert.equal(
      dist.evaluations['evt-u2-commentary'].relevance.matchedPrioritySlot,
      null,
      'Routine commentary without a concrete event/change must be skipped'
    );

    // Zero buy, sell, or hedge advice enforcement
    const hedgeDirty = sanitizeAdvisoryLanguage({
      ...chinaAiEvent.sections,
      relevance: 'You should hedge your portfolio now with a recommended hedge in Brent futures.',
    });
    assert.ok(!/you should hedge/i.test(hedgeDirty.relevance));
    assert.ok(!/recommended hedge/i.test(hedgeDirty.relevance));
  } finally {
    db.close();
  }
});

test('Broad profile calibration suppresses non-financial noise while preserving genuine finance, fiscal, and trade coverage', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const user01 = db.getUserProfile('user_markets')!;
    const user02 = db.getUserProfile('user_nasdaq_crude')!;
    const user03 = db.getUserProfile('user_pk_politics')!;

    assert.equal(classifyProfileTier(user01), 'broad');
    assert.equal(classifyProfileTier(user02), 'specific');
    assert.equal(classifyProfileTier(user03), 'broad');
    assert.equal(user03.displayName, 'PK, US & UK Fiscal & Trade Policy');

    const whiskyRow = makeTestEvent({
      id: 'evt-noise-whisky',
      accessionCode: 'GA-2026-B001',
      clusterId: 'cluster-noise-whisky',
      headline: 'India, UK working to resolve Scotch whisky row: British envoy',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'United Kingdom · India',
      globalSignificance: 60,
      keywords: ['trade', 'britain'],
      sections: {
        event: 'Envoys discussed bilateral beverage talks in New Delhi.',
        verification: 'Confirmed via diplomatic wire.',
        context: 'Ongoing diplomatic dialogue.',
        relevance: 'Routine diplomatic statement with no tariff change enacted.',
        implications: {
          positive: ['Continued diplomatic engagement.'],
          negative: ['No timetable confirmed.'],
          neutralSummary: 'Routine envoy remark.',
        },
        historicalContext: 'Recurring bilateral talking point.',
        uncertainty: `No formal rule issued. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const domesticPartyDrama = makeTestEvent({
      id: 'evt-noise-pti',
      accessionCode: 'GA-2026-B002',
      clusterId: 'cluster-noise-pti',
      headline: "PTI rejects 'misleading narrative' that Bushra Bibi refused medical treatment in Pakistan",
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Pakistan',
      globalSignificance: 54,
      keywords: ['minister', 'pakistan'],
      sections: {
        event: 'Party spokespeople issued competing statements regarding detention medical care.',
        verification: 'Reported by domestic wire.',
        context: 'Domestic partisan politics.',
        relevance: 'Zero fiscal, monetary, or capital-market impact.',
        implications: {
          positive: ['Clarified medical visitation schedule.'],
          negative: ['Ongoing domestic political friction.'],
          neutralSummary: 'Non-economic domestic political dispute.',
        },
        historicalContext: 'Recurring domestic political debate.',
        uncertainty: `No economic impact. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const riyadhTowerDrone = makeTestEvent({
      id: 'evt-noise-riyadh-tower',
      accessionCode: 'GA-2026-B003',
      clusterId: 'cluster-noise-riyadh',
      headline: "Drone strikes Riyadh's Faisaliah Tower, no injuries reported",
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'Middle East',
      globalSignificance: 68,
      keywords: ['capital', 'strike'],
      sections: {
        event: 'A drone struck a commercial tower in Riyadh with no injuries and no energy infrastructure damage.',
        verification: 'Reported by regional wires.',
        context: 'Regional security incident.',
        relevance: 'Localized security incident without oil, shipping, or market disruption.',
        implications: {
          positive: ['No casualties or infrastructure impairment reported.'],
          negative: ['Elevated local security posture.'],
          neutralSummary: 'Isolated security incident.',
        },
        historicalContext: 'Prior regional drone interceptions.',
        uncertainty: `Attribution pending. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const pkImfFiscal = makeTestEvent({
      id: 'evt-valid-pk-imf',
      accessionCode: 'GA-2026-B004',
      clusterId: 'cluster-valid-pk-imf',
      headline: 'IMF reviews Pakistan fiscal budget roadmap and SBP foreign exchange reserve targets',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Pakistan',
      globalSignificance: 74,
      keywords: ['imf', 'pakistan', 'fiscal', 'sbp', 'fx reserves'],
      sections: {
        event: 'IMF mission reviewed Pakistan federal fiscal targets and SBP reserve benchmarks ahead of tranche sign-off.',
        verification: 'Confirmed via IMF press briefing.',
        context: 'Ongoing Extended Fund Facility program review.',
        relevance: 'Directly governs sovereign debt refinancing and PKR liquidity.',
        implications: {
          positive: ['Tranche clearance strengthens sovereign FX buffers.'],
          negative: ['Tighter fiscal revenue targets weigh on near-term domestic demand.'],
          neutralSummary: 'Key multilateral fiscal milestone for Pakistan.',
        },
        historicalContext: 'Mirrors prior IMF EFF program reviews.',
        uncertainty: `Board approval date pending. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const baselCrypto = makeTestEvent({
      id: 'evt-valid-basel-crypto',
      accessionCode: 'GA-2026-B005',
      clusterId: 'cluster-valid-basel-crypto',
      headline: 'Basel Committee reviews prudential capital standards for banks cryptoasset custody exposures',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'Global · BIS',
      globalSignificance: 76,
      keywords: ['cryptoasset', 'custody', 'bank'],
      sections: {
        event: 'Basel Committee opened a review of bank capital treatment for regulated cryptoasset custody.',
        verification: 'Primary official BIS publication.',
        context: 'Follows rapid institutional adoption of tokenized collateral.',
        relevance: 'Determines institutional bank participation in regulated digital asset custody.',
        implications: {
          positive: ['Clearer prudential rules support regulated bank custody entry.'],
          negative: ['Strict risk weights constrain balance-sheet capacity for unbacked tokens.'],
          neutralSummary: 'Material institutional digital asset regulatory review.',
        },
        historicalContext: 'Extends 2022 Basel cryptoasset exposure standard.',
        uncertainty: `Final implementation date under consultation. ${MANDATORY_BOUNDARY_NOTICE}`,
      },
    });

    const pool = [whiskyRow, domesticPartyDrama, riyadhTowerDrone, pkImfFiscal, baselCrypto];

    const distU1 = evaluateDistributionPolicy(pool, user01, '2026-05-15');
    const distU3 = evaluateDistributionPolicy(pool, user03, '2026-05-15');

    // Off-topic noise must be suppressed on both Broad profiles
    assert.equal(distU1.evaluations['evt-noise-whisky'].relevance.matchedPrioritySlot, null);
    assert.equal(distU3.evaluations['evt-noise-whisky'].relevance.matchedPrioritySlot, null);
    assert.equal(distU3.evaluations['evt-noise-whisky'].reasonCode, 'FINANCE_MACRO_GATE_UNMET');

    assert.equal(distU3.evaluations['evt-noise-pti'].relevance.matchedPrioritySlot, null);
    assert.equal(distU3.evaluations['evt-noise-pti'].reasonCode, 'FINANCE_MACRO_GATE_UNMET');

    assert.equal(distU1.evaluations['evt-noise-riyadh-tower'].relevance.matchedPrioritySlot, null);
    assert.equal(distU3.evaluations['evt-noise-riyadh-tower'].relevance.matchedPrioritySlot, null);

    // Genuine finance/fiscal/markets developments must match cleanly
    assert.equal(distU3.evaluations['evt-valid-pk-imf'].relevance.matchedPrioritySlot, 1);
    assert.equal(distU1.evaluations['evt-valid-basel-crypto'].relevance.matchedPrioritySlot, 1);

    // Pure buildPoolComparisonMatrix evaluates all 3 profiles side by side accurately
    const matrix = buildPoolComparisonMatrix(pool, [user01, user02, user03], '2026-05-15');
    assert.equal(matrix.summaries.length, 3);
    assert.deepEqual(
      matrix.summaries.map((s) => s.tier),
      ['broad', 'specific', 'broad']
    );
    assert.ok(matrix.divergentCount >= 2, 'Pool must exhibit divergent routing across Broad vs Specific profiles');
    assert.ok(matrix.broadOnlyCount >= 2, 'IMF fiscal and Basel crypto must match Broad profiles without matching Specific User 02');
  } finally {
    db.close();
  }
});

test('MULTI_LENS_DOSSIER_RESPONSE_SCHEMA defines all 5 required analytical structures with valid @google/genai schema types', () => {
  assert.equal(MULTI_LENS_DOSSIER_RESPONSE_SCHEMA.type, 'OBJECT');
  assert.deepEqual([...MULTI_LENS_DOSSIER_RESPONSE_SCHEMA.required], [
    'what_happened',
    'event_buildup_and_sector_actions',
    'why_it_matters',
    'where_it_lands',
    'what_remains_unconfirmed',
  ]);

  const props = MULTI_LENS_DOSSIER_RESPONSE_SCHEMA.properties;
  assert.deepEqual([...props.what_happened.required], [
    'verified_catalyst',
    'confirmed_facts',
    'cross_institutional_corroboration',
  ]);
  assert.deepEqual([...props.event_buildup_and_sector_actions.required], [
    'buildup_sequence',
    'concerned_sector_actions',
    'historical_parallel',
  ]);
  assert.deepEqual([...props.event_buildup_and_sector_actions.properties.historical_parallel.required], [
    'episode',
    'transmission_then',
    'structural_difference_today',
  ]);
  assert.deepEqual([...props.why_it_matters.required], [
    'active_market_direction',
    'regime_amplification',
    'causal_chain',
    'selected_analytical_lenses',
  ]);
  assert.deepEqual([...props.why_it_matters.properties.active_market_direction.required], [
    'nasdaq_1d_pct',
    'nasdaq_7d_pct',
    'brent_1d_pct',
    'brent_7d_pct',
    'us10y_yield',
    'dxy',
    'vix',
    'regime_tag',
  ]);
  assert.deepEqual([...props.where_it_lands.required], [
    'matched_user_baskets',
    'heaviest_pressure_exposures',
    'insulated_or_beneficiary_exposures',
    'counterfactual_two_sided_interpretation',
    'recovery_horizon_impact',
  ]);
});

test('Multi-Lens synthesis prompt, mapper, and strict buy/sell/short/trim/accumulate/hedge validator enforce compliance before SQLite persistence', () => {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const user02 = db.getUserProfile('user_nasdaq_crude')!;

    const regime = deriveMarketRegimeSnapshot(null, {
      nasdaq_1d_pct: -2.15,
      nasdaq_7d_pct: -6.4,
      brent_1d_pct: 2.8,
      brent_7d_pct: 5.1,
      us10y_yield: 4.62,
      dxy: 105.8,
      vix: 23.4,
    });
    assert.equal(regime.regime_tag, 'NASDAQ_STEEP_DRAWDOWN_7D');

    const baskets = deriveUserBasketConcentrations(user02);
    assert.equal(baskets.length, 3);
    assert.equal(baskets[0].concentration, 'high');

    const baseEvent = makeTestEvent({
      id: 'evt-ml-test-1',
      accessionCode: 'GA-2026-ML01',
      clusterId: 'cluster-ml-rates-tech',
      headline: 'US Core PCE surprises upside as 10Y Treasury yields climb to 4.62% during Nasdaq 7-day drawdown',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'United States · Global USD',
      globalSignificance: 91,
      keywords: ['us10y', 'pce', 'nasdaq', 'nvidia', 'fed', 'vix'],
    });

    const prompt = buildMultiLensSynthesisPrompt({
      item: { ...baseEvent, summary: 'Core PCE accelerated 0.4% m/m.' },
      clusterContext: [baseEvent],
      marketRegime: regime,
      basketConcentrations: baskets,
    });
    assert.ok(prompt.includes('NASDAQ_STEEP_DRAWDOWN_7D'));
    assert.ok(prompt.includes('Nasdaq & Core US Tech'));
    assert.ok(prompt.includes('what_happened'));
    assert.ok(prompt.includes('event_buildup_and_sector_actions'));

    // Raw dossier containing prohibited buy/sell/short/trim/accumulate/hedge language
    const dirtyDossier: MultiLensDossier = {
      what_happened: {
        verified_catalyst: 'US BEA Core PCE printed 0.4% MoM above consensus.',
        confirmed_facts: [
          'US 10-year Treasury yield rose 11 bps to 4.62%.',
          'Nasdaq 100 extended its 7-day drawdown to -6.40%.',
        ],
        cross_institutional_corroboration: 'Corroborated across BEA release, Fed funds futures, and Treasury auction data.',
      },
      event_buildup_and_sector_actions: {
        buildup_sequence: [
          'Two consecutive CPI prints came in above 3.0% YoY.',
          'FOMC officials pushed back against near-term rate cuts.',
        ],
        concerned_sector_actions: [
          'Hyperscalers reiterated GPU capex budgets while tightening non-AI operating expenditure.',
          'Primary dealers widened Treasury repo haircuts marginally.',
        ],
        historical_parallel: {
          episode: 'August–October 2023 US Treasury term-premium repricing',
          transmission_then: 'Higher real 10Y yields compressed long-duration software multiples faster than cash-rich mega-caps.',
          structural_difference_today: 'AI data-center hardware backlogs provide stronger near-term earnings support for semiconductor leaders.',
        },
      },
      why_it_matters: {
        active_market_direction: {
          nasdaq_1d_pct: -2.15,
          nasdaq_7d_pct: -6.4,
          brent_1d_pct: 2.8,
          brent_7d_pct: 5.1,
          us10y_yield: 4.62,
          dxy: 105.8,
          vix: 23.4,
          regime_tag: 'NASDAQ_STEEP_DRAWDOWN_7D',
        },
        regime_amplification: 'Fresh inflation pressure lands during NASDAQ_STEEP_DRAWDOWN_7D; investors should trim positions and short the nasdaq immediately.',
        causal_chain: [
          'Hotter Core PCE delays FOMC easing path.',
          'Higher US10Y real yields raise equity discount rates.',
          'Consider hedging your exposure or accumulate shares on dips.',
        ],
        selected_analytical_lenses: ['Discount-Rate Duration', 'Compute Capex Elasticity'],
      },
      where_it_lands: {
        matched_user_baskets: ['Nasdaq & Core US Tech', 'Brent/WTI Crude, Iran/ME & Rates Spillovers'],
        heaviest_pressure_exposures: [
          'High-multiple long-duration software and leveraged Nasdaq options positioning.',
          'Sell stocks now if yields break 4.75%.',
        ],
        insulated_or_beneficiary_exposures: [
          'Net-cash hyperscalers and short-duration Treasury cash buffers.',
          'You should buy energy producers and hedge your portfolio.',
        ],
        counterfactual_two_sided_interpretation: 'While higher discount rates compress near-term multiples, stronger nominal growth can sustain enterprise AI infrastructure spending.',
        recovery_horizon_impact: 'Intraday volatility spikes typically clear within 1–2 FOMC cycles once inflation deceleration resumes.',
      },
      what_remains_unconfirmed: [
        'Whether upcoming payrolls confirm persistent wage-driven services inflation.',
      ],
    };

    // Unsanitized dossier MUST be flagged by validator
    const rawCheck = validateMultiLensDossierCompliance(dirtyDossier);
    assert.equal(rawCheck.valid, false);
    assert.ok(rawCheck.advisoryViolations.length > 0);

    // Persisting a dirty AI dossier to SQLite MUST reject it (never scrub/rewrite mid-sentence)
    // and fall back cleanly to a zero-boilerplate Direct Verified Wire record.
    const mapped = mapMultiLensDossierToSections(dirtyDossier, 'Confirmed via BEA and Treasury market data.');
    const aiEvent = makeTestEvent({
      ...baseEvent,
      processingTier: 'AI-Synthesized',
      sections: mapped,
    });
    const ingest = db.ingestCanonicalBatchAtomic([aiEvent]);
    assert.equal(ingest.addedCount, 1);

    const persisted = db.getAllCanonicalEvents().find((e) => e.accessionCode === 'GA-2026-ML01')!;
    assert.ok(persisted.sections.directWireFallback, 'Dirty AI dossier must downgrade to Direct Verified Wire');
    assert.equal(persisted.sections.multiLensDossier, undefined);
    const persistedCheck = validateReportCompliance(persisted.sections);
    assert.equal(persistedCheck.valid, true);
    assert.equal(persistedCheck.advisoryViolations.length, 0);

    const serialized = JSON.stringify(persisted.sections);
    assert.ok(!/trim positions/i.test(serialized));
    assert.ok(!/short the nasdaq/i.test(serialized));
    assert.ok(!/accumulate shares/i.test(serialized));
    assert.ok(!/sell stocks/i.test(serialized));
    assert.ok(!/you should buy/i.test(serialized));
    assert.ok(!/hedge your portfolio/i.test(serialized));

    // A clean dossier containing neutral institutional terms like "short-duration Treasury" must survive intact
    const cleanDossier: MultiLensDossier = {
      ...dirtyDossier,
      why_it_matters: {
        ...dirtyDossier.why_it_matters,
        regime_amplification: 'Fresh inflation pressure lands during NASDAQ_STEEP_DRAWDOWN_7D as Treasury yields reprice.',
        causal_chain: [
          'Hotter Core PCE delays FOMC easing path.',
          'Higher US10Y real yields raise equity discount rates.',
        ],
      },
      where_it_lands: {
        ...dirtyDossier.where_it_lands,
        heaviest_pressure_exposures: ['High-multiple long-duration software and leveraged Nasdaq options positioning.'],
        insulated_or_beneficiary_exposures: ['Net-cash hyperscalers and short-duration Treasury cash buffers.'],
      },
    };
    const cleanMapped = mapMultiLensDossierToSections(cleanDossier, 'Confirmed via BEA and Treasury market data.');
    const cleanEvent = makeTestEvent({
      ...baseEvent,
      id: 'evt-ml-clean-02',
      accessionCode: 'GA-2026-ML02',
      clusterId: 'cluster-ml-clean-02',
      headline: 'US Core PCE prints 0.4% MoM as Treasury 10Y reaches 4.62%',
      processingTier: 'AI-Synthesized',
      sections: cleanMapped,
    });
    assert.equal(db.ingestCanonicalBatchAtomic([cleanEvent]).addedCount, 1);
    const cleanPersisted = db.getAllCanonicalEvents().find((e) => e.accessionCode === 'GA-2026-ML02')!;
    assert.ok(cleanPersisted.sections.multiLensDossier);
    assert.equal(validateReportCompliance(cleanPersisted.sections).valid, true);
    assert.ok(/short-duration Treasury/i.test(JSON.stringify(cleanPersisted.sections)));
  } finally {
    db.close();
  }
});

test('Direct Verified Wire fallback (429 / quota exhausted) emits zero canned positive/negative boilerplate and preserves facts, URL, metrics, and basket tags', () => {
  const regime = deriveMarketRegimeSnapshot(null, {
    nasdaq_1d_pct: -1.2,
    nasdaq_7d_pct: -4.8,
    brent_1d_pct: 4.1,
    brent_7d_pct: 7.2,
    us10y_yield: 4.48,
    dxy: 104.9,
    vix: 26.2,
  });

  const fallbackSections = buildDirectVerifiedWireFallback({
    headline: 'EIA reports larger-than-expected US commercial crude inventory draw',
    summary: 'Commercial crude oil inventories decreased by 6.4 million barrels from the previous week.',
    sourceName: 'Federal Reserve / EIA Wire',
    sourceUrl: 'https://www.federalreserve.gov/press/eia-draw',
    authorityTier: 'Primary Official',
    publishedAt: '2026-12-06T14:30:00Z',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United States · Energy Markets',
    matchedBasketTags: ['Brent/WTI Crude, Iran/ME & Rates Spillovers', 'brent', 'eia'],
    marketRegime: regime,
    globalSignificance: 84,
  });

  assert.ok(fallbackSections.directWireFallback);
  assert.equal(fallbackSections.directWireFallback.mode, 'direct_verified_wire');
  assert.equal(fallbackSections.directWireFallback.source_url, 'https://www.federalreserve.gov/press/eia-draw');
  assert.equal(fallbackSections.directWireFallback.active_market_direction.brent_1d_pct, 4.1);
  assert.deepEqual(fallbackSections.directWireFallback.matched_basket_tags, [
    'Brent/WTI Crude, Iran/ME & Rates Spillovers',
    'brent',
    'eia',
  ]);
  // ZERO canned positive/negative consequence boilerplate
  assert.equal(fallbackSections.implications.positive.length, 0);
  assert.equal(fallbackSections.implications.negative.length, 0);
  assert.equal(fallbackSections.implications.neutralSummary, '');
  assert.ok(!/information asymmetry/i.test(JSON.stringify(fallbackSections)));

  const compliance = validateReportCompliance(fallbackSections);
  assert.equal(compliance.valid, true);
  assert.equal(compliance.missingSections.length, 0);
  assert.equal(compliance.advisoryViolations.length, 0);
});

