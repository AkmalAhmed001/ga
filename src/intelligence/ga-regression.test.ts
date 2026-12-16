import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeEventCatalysts,
  buildDirectVerifiedWireFallback,
  buildPoolComparisonMatrix,
  calculateCorroborationScore,
  deriveMarketRegimeSnapshot,
  DIRECT_INTERRUPT_RELEVANCE_THRESHOLD,
  evaluateDistributionPolicy,
  inferSystemicBlindSpotMechanism,
  inspectMarketDirectionCoverage,
  validateReportCompliance,
} from './engine';
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from './seedData';
import { CentralPoolEvent, IntelligenceDomain, VerificationLevel } from './types';

const GA_BENCHMARK_EVENT = SEED_CENTRAL_POOL.find(
  (e) => e.accessionCode === 'GA-2026-1204-01'
);

if (!GA_BENCHMARK_EVENT) {
  throw new Error('Permanent regression benchmark GA-2026-1204-01 missing from SEED_CENTRAL_POOL');
}

const USER_01 = SEED_USER_PROFILES.find((p) => p.id === 'user_markets')!;
const USER_02 = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;
const USER_03 = SEED_USER_PROFILES.find((p) => p.id === 'user_pk_politics')!;

const GENERIC_REUSED_BOILERPLATE =
  'Shifts in Japanese and European rate trajectories directly alter global sovereign term premiums, cross-currency funding costs, and capital repatriation flows from international equity and fixed-income markets.';

test('Regression 01: Explanations across Users 01, 02, and 03 are genuinely differentiated (never identical generic macro prose)', () => {
  const matrix = buildPoolComparisonMatrix([GA_BENCHMARK_EVENT], [USER_01, USER_02, USER_03]);
  const row = matrix.rows.find((r) => r.event.accessionCode === 'GA-2026-1204-01');
  assert.ok(row, 'GA-2026-1204-01 row must exist in 3-user comparison matrix');

  const c1 = row.cells.find((c) => c.profileId === 'user_markets')!;
  const c2 = row.cells.find((c) => c.profileId === 'user_nasdaq_crude')!;
  const c3 = row.cells.find((c) => c.profileId === 'user_pk_politics')!;

  assert.ok(c1.tailoredAnalysis && c2.tailoredAnalysis && c3.tailoredAnalysis);

  // Pairwise non-identity across all three profiles
  assert.notEqual(c1.tailoredAnalysis.why, c2.tailoredAnalysis.why);
  assert.notEqual(c1.tailoredAnalysis.why, c3.tailoredAnalysis.why);
  assert.notEqual(c2.tailoredAnalysis.why, c3.tailoredAnalysis.why);
  assert.notEqual(c1.tailoredAnalysis.where, c2.tailoredAnalysis.where);
  assert.notEqual(c1.tailoredAnalysis.where, c3.tailoredAnalysis.where);
  assert.notEqual(c2.tailoredAnalysis.where, c3.tailoredAnalysis.where);

  // None of the three profiles may reuse the generic macro boilerplate verbatim
  for (const cell of [c1, c2, c3]) {
    assert.ok(
      !cell.personalizedRelevanceText.includes(GENERIC_REUSED_BOILERPLATE),
      `Profile ${cell.profileId} must not reuse generic macro boilerplate`
    );
  }

  // Profile-specific transmission grounding checks
  assert.match(c1.tailoredAnalysis.why, /yen-funded carry|digital-asset|crypto liquidity/i);
  assert.match(c2.tailoredAnalysis.where, /no direct landing/i);
  assert.match(c3.tailoredAnalysis.where, /pakistan/i);
  assert.match(c3.tailoredAnalysis.where, /sbp/i);
  assert.match(c3.tailoredAnalysis.where, /united kingdom|gilt|bank of england/i);
  assert.match(c3.tailoredAnalysis.where, /united states|us treasury/i);
});

test('Regression 02: User 02 (Specific Nasdaq, China AI & Crude) receives NO unsupported direct sleeve match on BoJ + Eurozone', () => {
  const dist2 = evaluateDistributionPolicy([GA_BENCHMARK_EVENT], USER_02, '2026-12-04');
  const eval2 = dist2.evaluations[GA_BENCHMARK_EVENT.id];
  const briefing2 = dist2.todayDispatches.find((b) => b.event.id === GA_BENCHMARK_EVENT.id);

  assert.ok(eval2);
  assert.equal(eval2.relevance.matchedPrioritySlot, null, 'Direct sleeve match must be suppressed');
  assert.equal(eval2.track, 'blind_spot');
  assert.ok(briefing2?.tailoredAnalysis);
  assert.equal(briefing2.tailoredAnalysis.directConnectionEstablished, false);
  assert.match(briefing2.tailoredAnalysis.what, /direct sleeve match is suppressed/i);
  assert.match(briefing2.tailoredAnalysis.unconfirmed, /ai capital expenditure|semiconductor demand|crude/i);
});

test('Regression 03: Systemic Blind Spot requires an explicit causal transmission mechanism (score alone is rejected)', () => {
  // Valid case: GA-2026-1204-01 has a concrete G7 sovereign yield / yen carry funding mechanism
  const validMechanism = inferSystemicBlindSpotMechanism(GA_BENCHMARK_EVENT);
  assert.ok(validMechanism, 'GA-2026-1204-01 must establish a concrete systemic transmission mechanism');

  const distValid = evaluateDistributionPolicy([GA_BENCHMARK_EVENT], USER_02, '2026-12-04');
  const briefingValid = distValid.todayDispatches.find((b) => b.event.id === GA_BENCHMARK_EVENT.id);
  assert.ok(briefingValid);
  assert.equal(briefingValid.escalationBasis, 'global_blind_spot_contagion');
  assert.ok(briefingValid.blindSpotMechanism && briefingValid.blindSpotMechanism.length > 30);

  // Invalid score-only case: High severity (91) event with NO verifiable systemic cross-market mechanism
  const scoreOnlyEvent: CentralPoolEvent = {
    ...GA_BENCHMARK_EVENT,
    id: 'evt-score-only-no-mechanism',
    accessionCode: 'GA-2026-1204-99',
    clusterId: 'cluster-score-only',
    headline: 'Regional cultural heritage summit concludes with multi-year museum accord',
    region: 'Europe',
    globalSignificance: 91,
    crossDomainContagion: false,
    criticalOverride: false,
    keywords: ['summit', 'heritage', 'accord'],
    sections: {
      ...GA_BENCHMARK_EVENT.sections,
      event: 'Regional ministries signed a joint archival and museum exchange agreement.',
      context: 'Annual cultural ministry gathering with no fiscal, monetary, energy, or market mechanism.',
    },
  };

  assert.equal(inferSystemicBlindSpotMechanism(scoreOnlyEvent), null);
  const distScoreOnly = evaluateDistributionPolicy([scoreOnlyEvent], USER_02, '2026-12-04');
  assert.equal(distScoreOnly.todayDispatches.length, 0, 'Score of 91 alone must NOT trigger a Blind Spot');
  assert.match(
    distScoreOnly.evaluations[scoreOnlyEvent.id].reason,
    /severity \(91\/100\) alone does not justify a global blind spot/i
  );
});

test('Regression 04: User 03 Prompt Interrupt explicitly flags Systemic Severity Override when relevance < 80', () => {
  const dist3 = evaluateDistributionPolicy([GA_BENCHMARK_EVENT], USER_03, '2026-12-04');
  const briefing3 = dist3.todayDispatches.find((b) => b.event.id === GA_BENCHMARK_EVENT.id);

  assert.ok(briefing3, 'User 03 should receive GA-2026-1204-01');
  assert.equal(briefing3.deliveryLane, 'prompt_interrupt');
  assert.ok(
    briefing3.personalRelevanceScore < DIRECT_INTERRUPT_RELEVANCE_THRESHOLD,
    `Expected User 03 relevance (${briefing3.personalRelevanceScore}) to sit below direct interrupt bar (${DIRECT_INTERRUPT_RELEVANCE_THRESHOLD})`
  );
  assert.equal(
    briefing3.escalationBasis,
    'systemic_severity_override',
    'Must explicitly tag escalationBasis as systemic_severity_override'
  );
  assert.match(
    briefing3.escalationExplanation ?? '',
    /systemic severity override/i
  );
  assert.match(
    briefing3.escalationExplanation ?? '',
    /did not independently satisfy/i
  );
});

test('Regression 05: Syndicated or repeated sources are NOT counted as independent corroboration and cannot inflate score to 100', () => {
  // Case A: GA-2026-1204-01 with 2 primary disclosures, 1 BIS independent confirmation, 1 FT wire report
  const gaCorr = calculateCorroborationScore(
    GA_BENCHMARK_EVENT.sources,
    GA_BENCHMARK_EVENT.deduplicatedCount
  );
  assert.equal(gaCorr.originalDisclosures, 2);
  assert.equal(gaCorr.independentConfirmations, 1);
  assert.equal(gaCorr.sameDisclosureReporting, 1);
  assert.equal(gaCorr.syndicatedOrRepeated, 0);
  assert.ok(
    gaCorr.score < 100,
    `Single independent institutional confirmation must stay below 100 (got ${gaCorr.score})`
  );

  // Case B: One official filing repeated/syndicated across 4 publishers MUST NOT score 100
  const syndicatedCorr = calculateCorroborationScore(
    [
      {
        title: 'Official Central Bank Balance-Sheet Schedule Filing',
        publisher: 'Bank of Japan',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T09:00:00Z',
        referencedDisclosureId: 'boj-1',
      },
      {
        title: 'Bank of Japan Official Balance-Sheet Schedule Filing Reported',
        publisher: 'Wire Outlet A',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T09:15:00Z',
        referencedDisclosureId: 'boj-1',
      },
      {
        title: 'Bank of Japan Official Balance-Sheet Schedule Filing (Syndicated via Reuters)',
        publisher: 'Wire Outlet B',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T09:20:00Z',
        referencedDisclosureId: 'boj-1',
      },
      {
        title: 'Bank of Japan Official Balance-Sheet Schedule Filing Republished',
        publisher: 'Wire Outlet C',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T09:25:00Z',
        referencedDisclosureId: 'boj-1',
      },
    ],
    14
  );

  assert.equal(syndicatedCorr.originalDisclosures, 1);
  assert.equal(syndicatedCorr.independentConfirmations, 0);
  assert.equal(syndicatedCorr.syndicatedOrRepeated, 2);
  assert.ok(
    syndicatedCorr.score <= 62,
    `1 primary filing + syndicated repetitions must be capped <= 62 (got ${syndicatedCorr.score})`
  );
});

test('Regression 06: Missing market direction readings are explicitly flagged as unavailable (never represented as live data)', () => {
  const emptyRegime = deriveMarketRegimeSnapshot(null);
  const checkMissing = inspectMarketDirectionCoverage(emptyRegime);

  assert.equal(checkMissing.hasLiveReadings, false);
  assert.equal(checkMissing.availableMetrics.length, 0);
  assert.ok(checkMissing.missingMetrics.includes('Nasdaq 1D'));
  assert.ok(checkMissing.missingMetrics.includes('Nasdaq 7D'));
  assert.ok(checkMissing.missingMetrics.includes('US10Y Yield'));
  assert.ok(checkMissing.missingMetrics.includes('DXY'));
  assert.ok(checkMissing.missingMetrics.includes('VIX'));
  assert.ok(checkMissing.missingMetrics.includes('Brent 1D'));
  assert.ok(checkMissing.missingMetrics.includes('WTI 1D'));
  assert.match(checkMissing.disclaimer, /unavailable/i);
  assert.match(checkMissing.disclaimer, /not confirmed live price movement/i);

  // When live readings ARE present, they must be accurately reflected
  const liveRegime = deriveMarketRegimeSnapshot(null, {
    nasdaq_1d_pct: -1.85,
    nasdaq_7d_pct: -4.9,
    us10y_yield: 4.58,
    dxy: 105.4,
    vix: 22.1,
    brent_1d_pct: 1.4,
    brent_7d_pct: 3.1,
    wti_1d_pct: 1.35,
    wti_7d_pct: 2.95,
  });
  const checkLive = inspectMarketDirectionCoverage(liveRegime);
  assert.equal(checkLive.hasLiveReadings, true);
  assert.equal(checkLive.missingMetrics.length, 0);
  assert.equal(checkLive.availableMetrics.length, 9);
});

test('Regression 07: Separate catalysts (BoJ normalization + Eurozone core services inflation) are decomposed without inferring causation', () => {
  const auditFromSeed = analyzeEventCatalysts(GA_BENCHMARK_EVENT);
  assert.equal(auditFromSeed.isMultiCatalyst, true);
  assert.equal(auditFromSeed.catalysts.length, 2);
  assert.equal(auditFromSeed.causalLinkEstablished, false);
  assert.match(auditFromSeed.auditNote, /does not establish that one catalyst caused the other/i);

  // Also verify automatic decomposition when explicit `catalysts` array is omitted
  const auditHeuristic = analyzeEventCatalysts({
    headline: GA_BENCHMARK_EVENT.headline,
    region: GA_BENCHMARK_EVENT.region,
    sources: GA_BENCHMARK_EVENT.sources,
  });
  assert.equal(auditHeuristic.isMultiCatalyst, true);
  assert.equal(auditHeuristic.catalysts.length, 2);
  assert.equal(auditHeuristic.causalLinkEstablished, false);
  assert.ok(auditHeuristic.catalysts.every((c) => c.independentlyVerified));
});

test('Regression 08: Direct Verified Wire fallback emits ZERO unsupported consequence conclusions', () => {
  const wireSections = buildDirectVerifiedWireFallback({
    headline: 'Bank of Japan updates quarterly JGB purchase schedule',
    summary: 'Official monetary policy statement released in Tokyo.',
    sourceName: 'Bank of Japan',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/',
    authorityTier: 'Primary Official',
    publishedAt: '2026-12-04T09:00:00Z',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Japan',
    matchedBasketTags: ['Macro & Rates', 'Sovereign Yields'],
    marketRegime: deriveMarketRegimeSnapshot(null),
    globalSignificance: 84,
  });

  assert.equal(wireSections.directWireFallback?.mode, 'direct_verified_wire');
  assert.equal(wireSections.implications.positive.length, 0);
  assert.equal(wireSections.implications.negative.length, 0);
  assert.equal(wireSections.implications.neutralSummary, '');
  assert.equal(validateReportCompliance(wireSections).valid, true);
});

test('Regression 09: Tailored, evidence-based explanations across all 3 profiles remain strictly non-advisory', () => {
  const liveRegime = deriveMarketRegimeSnapshot(null, {
    nasdaq_1d_pct: -1.42,
    nasdaq_7d_pct: -3.2,
    us10y_yield: 4.46,
    dxy: 104.8,
    vix: 19.6,
    brent_1d_pct: 0.65,
    brent_7d_pct: 1.2,
    wti_1d_pct: 0.58,
    wti_7d_pct: 1.05,
  });

  const matrix = buildPoolComparisonMatrix(
    [GA_BENCHMARK_EVENT],
    [USER_01, USER_02, USER_03],
    '2026-12-04',
    liveRegime
  );
  const row = matrix.rows[0];
  assert.ok(row);

  for (const cell of row.cells) {
    assert.ok(cell.tailoredAnalysis);
    assert.equal(cell.tailoredAnalysis.marketDirectionCheck.hasLiveReadings, true);
    const compliance = validateReportCompliance({
      ...GA_BENCHMARK_EVENT.sections,
      relevance: cell.tailoredAnalysis.summaryText,
    });
    assert.equal(
      compliance.valid,
      true,
      `Profile ${cell.profileId} failed compliance: ${compliance.advisoryViolations.join(', ')}`
    );
    assert.equal(compliance.advisoryViolations.length, 0);
  }
});
