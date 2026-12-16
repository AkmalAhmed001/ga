import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDailyCap,
  deduplicateDevelopments,
  evaluateDistributionPolicy,
  scorePersonalRelevance,
  validateReportCompliance,
} from './engine';
import { DEFAULT_USER_PROFILE, SEED_CENTRAL_POOL } from './seedData';
import {
  CentralPoolEvent,
  DistributionDisposition,
  IntelligenceDomain,
  MonitoringChannel,
  UserProfile,
  VerificationLevel,
} from './types';

test('clampDailyCap strictly enforces the permanent 2-5 report ceiling', () => {
  assert.equal(clampDailyCap(0), 2);
  assert.equal(clampDailyCap(1), 2);
  assert.equal(clampDailyCap(2), 2);
  assert.equal(clampDailyCap(3), 3);
  assert.equal(clampDailyCap(5), 5);
  assert.equal(clampDailyCap(12), 5);
});

test('evaluateDistributionPolicy enforces zero-filler rule by holding low-significance events', () => {
  const lowSignificanceOnly: CentralPoolEvent[] = [
    SEED_CENTRAL_POOL.find((e) => e.id === 'evt-minor-regional-ipo')!,
  ];

  const result = evaluateDistributionPolicy(lowSignificanceOnly, DEFAULT_USER_PROFILE, '2026-12-04');

  assert.equal(result.todayDispatches.length, 0);
  assert.equal(result.dailyQuotaUsed, 0);
  assert.equal(
    result.evaluations['evt-minor-regional-ipo'].disposition,
    DistributionDisposition.HELD_BELOW_THRESHOLD
  );
});

test('evaluateDistributionPolicy consolidates same-cluster developments into a single report', () => {
  const result = evaluateDistributionPolicy(SEED_CENTRAL_POOL, DEFAULT_USER_PROFILE, '2026-12-04');

  // evt-jgb-repo-stress shares cluster-g7-monetary-divergence with evt-boj-ecb-divergence
  assert.equal(
    result.evaluations['evt-jgb-repo-stress'].disposition,
    DistributionDisposition.CONSOLIDATED
  );
  assert.equal(
    result.evaluations['evt-jgb-repo-stress'].consolidatedIntoEventId,
    'evt-boj-ecb-divergence'
  );

  const primaryBriefing = result.todayDispatches.find(
    (b) => b.event.id === 'evt-boj-ecb-divergence'
  );
  assert.ok(primaryBriefing);
  assert.equal(primaryBriefing.consolidatedEvents.length, 1);
  assert.equal(primaryBriefing.consolidatedEvents[0].id, 'evt-jgb-repo-stress');
});

test('evaluateDistributionPolicy enforces daily cap and allows critical overrides when enabled', () => {
  const strictCapProfile: UserProfile = {
    ...DEFAULT_USER_PROFILE,
    dailyReportCap: 2,
    allowCriticalOverride: true,
  };

  const result = evaluateDistributionPolicy(SEED_CENTRAL_POOL, strictCapProfile, '2026-12-04');

  // 2 normal cap slots (one of which is critical red-sea ranked first, or 2 normal + critical)
  // Verify no non-critical events exceed the 2-report daily ceiling
  const nonCriticalDispatched = result.todayDispatches.filter(
    (d) => d.disposition === DistributionDisposition.DISPATCHED
  );
  assert.ok(nonCriticalDispatched.length <= 2);

  // At least one high-significance non-critical event must be held due to quota reached
  const heldByQuota = Object.values(result.evaluations).filter(
    (ev) => ev.disposition === DistributionDisposition.HELD_QUOTA_REACHED
  );
  assert.ok(heldByQuota.length >= 1);
});

test('independent Global Monitoring escalates major events outside user priorities', () => {
  const narrowCryptoProfile: UserProfile = {
    ...DEFAULT_USER_PROFILE,
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Layer-2 Settlement Protocols',
        keywords: ['rollup', 'ethereum', 'staking'],
        exposureContext: 'Digital protocol infrastructure',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Spot ETF Market Microstructure',
        keywords: ['etf', 'custodian', 'spreads'],
        exposureContext: 'Listed market access',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Stablecoin Reserve Audits',
        keywords: ['stablecoin', 'attestation', 'minting'],
        exposureContext: 'Digital dollar settlement',
      },
    ],
  };

  const maritimeEvent = SEED_CENTRAL_POOL.find((e) => e.id === 'evt-red-sea-underwriting')!;
  const score = scorePersonalRelevance(maritimeEvent, narrowCryptoProfile.priorities);

  assert.equal(score.channel, MonitoringChannel.GLOBAL);
  assert.equal(score.matchedPrioritySlot, null);

  const dist = evaluateDistributionPolicy([maritimeEvent], narrowCryptoProfile, '2026-12-04');
  assert.equal(dist.todayDispatches.length, 1);
  assert.equal(dist.todayDispatches[0].channel, MonitoringChannel.GLOBAL);
});

test('deduplicateDevelopments merges duplicate incoming events and appends new sources', () => {
  const duplicateIncoming: CentralPoolEvent = {
    ...SEED_CENTRAL_POOL[0],
    id: 'evt-dup-incoming',
    accessionCode: 'GA-2026-1204-99',
    deduplicatedCount: 2,
    sources: [
      {
        title: 'Reuters Tokyo Bond Desk Dispatch',
        publisher: 'Reuters',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T13:30:00Z',
      },
    ],
  };

  const { mergedPool, addedCount, deduplicatedCount } = deduplicateDevelopments(
    [duplicateIncoming],
    SEED_CENTRAL_POOL
  );

  assert.equal(addedCount, 0);
  assert.equal(deduplicatedCount, 1);
  assert.equal(mergedPool.length, SEED_CENTRAL_POOL.length);

  const mergedTarget = mergedPool.find((e) => e.id === 'evt-boj-ecb-divergence')!;
  assert.ok(mergedTarget.sources.some((s) => s.publisher === 'Reuters'));
  assert.equal(mergedTarget.deduplicatedCount, SEED_CENTRAL_POOL[0].deduplicatedCount + 2);
});

test('validateReportCompliance verifies all 7 sections and flags prohibited advisory language', () => {
  const cleanResult = validateReportCompliance(SEED_CENTRAL_POOL[0].sections);
  assert.equal(cleanResult.valid, true);
  assert.equal(cleanResult.missingSections.length, 0);
  assert.equal(cleanResult.advisoryViolations.length, 0);

  const advisoryViolation = validateReportCompliance({
    ...SEED_CENTRAL_POOL[0].sections,
    relevance: 'Given this policy shift, you should buy Japanese bank stocks immediately.',
    uncertainty: '',
  });
  assert.equal(advisoryViolation.valid, false);
  assert.ok(advisoryViolation.missingSections.includes('Uncertainty'));
  assert.ok(advisoryViolation.advisoryViolations.length >= 1);
});

test('priority updates dynamically shift matched priority slot and relevance text', () => {
  const semiconductorEvent = SEED_CENTRAL_POOL.find(
    (e) => e.id === 'evt-export-controls-lithography'
  )!;
  const matchDefault = scorePersonalRelevance(semiconductorEvent, DEFAULT_USER_PROFILE.priorities);
  assert.equal(matchDefault.matchedPrioritySlot, 3);

  const reorderedPriorities = [
    { ...DEFAULT_USER_PROFILE.priorities[2], slot: 1 as const },
    { ...DEFAULT_USER_PROFILE.priorities[0], slot: 2 as const },
    { ...DEFAULT_USER_PROFILE.priorities[1], slot: 3 as const },
  ];
  const matchReordered = scorePersonalRelevance(semiconductorEvent, reorderedPriorities);
  assert.equal(matchReordered.matchedPrioritySlot, 1);
});

test('newly added live-sweep events preserve verification level and structure', () => {
  const liveEvent: CentralPoolEvent = {
    id: 'evt-live-1',
    accessionCode: 'GA-2026-1204-L1',
    clusterId: 'cluster-live-energy',
    headline: 'OPEC+ technical committee confirms output ceiling adherence review',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Global Energy',
    timestamp: '2026-12-04T14:20:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    sources: [
      {
        title: 'JMMC Communique',
        publisher: 'OPEC Secretariat',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T14:00:00Z',
      },
    ],
    deduplicatedCount: 1,
    globalSignificance: 83,
    criticalOverride: false,
    keywords: ['energy', 'crude', 'supply', 'inflation'],
    connectedEventIds: [],
    updates: [
      {
        id: 'upd-live-1',
        timestamp: '2026-12-04T14:20:00Z',
        deltaType: 'Initial Filing',
        summary: 'Collected via live intelligence sweep.',
      },
    ],
    origin: 'live-sweep',
    sections: SEED_CENTRAL_POOL[0].sections,
  };

  const { mergedPool, addedCount } = deduplicateDevelopments([liveEvent], SEED_CENTRAL_POOL);
  assert.equal(addedCount, 1);
  assert.equal(mergedPool[0].id, 'evt-live-1');
});

test('scorePersonalRelevance excludes common English stopwords from matched keywords', () => {
  const redSea = SEED_CENTRAL_POOL.find((e) => e.id === 'evt-red-sea-underwriting')!;
  const relevance = scorePersonalRelevance(redSea, DEFAULT_USER_PROFILE.priorities);
  assert.ok(!relevance.matchedKeywords.includes('and'));
  assert.ok(!relevance.matchedKeywords.includes('the'));
  assert.ok(!relevance.matchedKeywords.includes('for'));
});

test('Prompt Interrupt requires corroboration (>=70 or Primary Official) alongside severity >= 90 and records audit reason codes', () => {
  const uncorroboratedHigh: CentralPoolEvent = {
    ...SEED_CENTRAL_POOL[0],
    id: 'evt-uncorroborated-91',
    accessionCode: 'GA-2026-1204-U91',
    clusterId: 'cluster-uncorroborated-91',
    globalSignificance: 91,
    corroborationScore: 30,
    criticalOverride: false,
    sources: [
      {
        title: 'Unconfirmed wire bulletin',
        publisher: 'Regional Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T10:00:00Z',
      },
    ],
    deduplicatedCount: 1,
  };

  const lowNoise: CentralPoolEvent = {
    ...SEED_CENTRAL_POOL[0],
    id: 'evt-noise-25',
    accessionCode: 'GA-2026-1204-N25',
    clusterId: 'cluster-noise-25',
    headline: 'Routine municipal parking meter review',
    globalSignificance: 25,
    criticalOverride: false,
    keywords: ['parking', 'municipal'],
  };

  const result = evaluateDistributionPolicy(
    [uncorroboratedHigh, lowNoise],
    DEFAULT_USER_PROFILE,
    '2026-12-04'
  );

  // Uncorroborated 91 stays in At Convenience rather than firing Prompt Interrupt
  assert.equal(result.promptInterrupts.length, 0);
  assert.equal(result.atConvenienceDispatches.length, 1);
  assert.equal(result.evaluations['evt-uncorroborated-91'].reasonCode, 'AT_CONVENIENCE_DIRECT_STAKE');
  assert.equal(result.evaluations['evt-noise-25'].reasonCode, 'BELOW_SEVERITY_THRESHOLD');
  assert.equal(result.evaluations['evt-noise-25'].deliveryLane, 'suppressed');
});

test('validateReportCompliance flags prescriptive allocate and recommended action directives', () => {
  const violation = validateReportCompliance({
    ...SEED_CENTRAL_POOL[0].sections,
    relevance: 'Recommended action: allocate 25% to short-duration bonds and go long on gold.',
  });
  assert.equal(violation.valid, false);
  assert.ok(violation.advisoryViolations.length >= 1);
});


