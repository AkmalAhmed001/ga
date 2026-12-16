import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assessAttentionWorthyDevelopment,
  buildDirectVerifiedWireFallback,
  buildPoolComparisonMatrix,
  deduplicateDevelopments,
  deriveMarketRegimeSnapshot,
  evaluateDistributionPolicy,
  PROMPT_INTERRUPT_SEVERITY_THRESHOLD,
} from './engine';
import { classifyFeedItem } from './rssParser';
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from './seedData';
import {
  CentralPoolEvent,
  DistributionDisposition,
  IntelligenceDomain,
  UserProfile,
  VerificationLevel,
} from './types';
import { GuardianAngelDatabase } from '../server/db';
import { createInitialSourceRegistry } from '../server/multiSourceCollector';

const USER_MARKETS = SEED_USER_PROFILES.find((p) => p.id === 'user_markets')!;
const USER_NASDAQ_CRUDE = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;
const USER_PK_POLICY = SEED_USER_PROFILES.find((p) => p.id === 'user_pk_politics')!;

function makeEvent(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    id: overrides.id ?? 'evt-aw-sample',
    accessionCode: overrides.accessionCode ?? 'GA-2026-1206-AW1',
    clusterId: overrides.clusterId ?? 'cluster-aw-sample',
    headline:
      overrides.headline ??
      'State Bank of Pakistan deputy governor signals preliminary review of external FX reserve guidelines',
    domain: overrides.domain ?? IntelligenceDomain.GLOBAL_ECONOMICS,
    region: overrides.region ?? 'Pakistan · Monetary Policy',
    timestamp: overrides.timestamp ?? '2026-12-06T09:00:00Z',
    dateKey: overrides.dateKey ?? '2026-12-06',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.PRIMARY_OFFICIAL,
    sources: overrides.sources ?? [
      {
        title: 'SBP Deputy Governor Preliminary Policy Remarks',
        publisher: 'State Bank of Pakistan',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T08:45:00Z',
        url: 'https://www.sbp.org.pk/press/2026/remarks-fx-review',
      },
    ],
    deduplicatedCount: overrides.deduplicatedCount ?? 1,
    globalSignificance: overrides.globalSignificance ?? 52,
    criticalOverride: overrides.criticalOverride ?? false,
    keywords: overrides.keywords ?? ['sbp', 'pakistan', 'fx reserves', 'monetary'],
    connectedEventIds: overrides.connectedEventIds ?? [],
    updates: overrides.updates ?? [
      {
        id: 'upd-aw-1',
        timestamp: '2026-12-06T09:00:00Z',
        deltaType: 'Initial Filing',
        summary: 'Official preliminary remarks logged.',
      },
    ],
    origin: overrides.origin ?? 'live-sweep',
    processingTier: overrides.processingTier ?? 'AI-Synthesized',
    sections: overrides.sections ?? {
      event:
        'State Bank of Pakistan deputy governor issued preliminary remarks indicating an upcoming review of commercial bank FX reserve buffers.',
      verification: 'Primary official speech published by State Bank of Pakistan.',
      context: 'Remarks precede the scheduled quarterly monetary policy committee review.',
      relevance: 'Touches Pakistan sovereign FX reserve framework and SBP policy posture.',
      implications: {
        neutralSummary: 'Early policy signal pending formal MPC circular.',
        positive: ['Potential clarity for commercial FX liquidity management.'],
        negative: ['Transitional compliance uncertainty until formal rule publication.'],
      },
      historicalContext: 'Prior SBP reserve guideline revisions took 4–8 weeks to finalize.',
      uncertainty:
        'No binding circular has been issued yet. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
    ...overrides,
  };
}

// Scenario 1: Moderate-severity official statement with a credible exposure connection qualifies
test('1. Moderate-severity official statement with credible exposure connection qualifies as Attention-Worthy', () => {
  const evt = makeEvent({
    id: 'evt-aw-sbp-remarks',
    accessionCode: 'GA-2026-1206-S01',
    clusterId: 'cluster-sbp-remarks',
    headline: 'UK Chancellor signals preliminary consultation on bilateral tariff adjustments',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United Kingdom · Trade Policy',
    globalSignificance: 42, // Below MIN_MATERIALITY_FLOOR (45), yet moderate official policy signal
    keywords: ['uk treasury', 'tariff'],
    sections: {
      event:
        'HM Treasury issued an official statement opening a preliminary consultation on targeted bilateral tariff adjustments.',
      verification: 'Primary Official statement published by HM Treasury.',
      context: 'Early policy consultation prior to formal parliamentary tariff schedule review.',
      relevance: 'Connects directly to UK Treasury trade and tariff policy.',
      implications: {
        neutralSummary: 'Preliminary consultation without binding schedule changes yet.',
        positive: ['Could lower select import input duties if enacted.'],
        negative: ['Prolonged consultation can delay bilateral trade certainty.'],
      },
      historicalContext: 'Previous HM Treasury tariff consultations spanned two quarters.',
      uncertainty:
        'Consultation outcome and parliamentary timeline remain unconfirmed. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: evt,
    profile: USER_PK_POLICY,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.attentionWorthy, true);
  assert.equal(assessment.materiality, 'moderate');
  assert.equal(assessment.connectionStrength, 'direct');
  assert.equal(assessment.materialityTest.connectionStrength, 'direct');
  assert.equal(assessment.independentVerification.sourceReliability, 'high_official');
  assert.equal(assessment.matchedPrioritySlot, 3);
  assert.ok(assessment.whatHappened.length > 0);
  assert.ok(assessment.whyItMatters.length > 0);
  assert.ok(assessment.exposure.includes('Direct'));
  assert.ok(assessment.whatIsNotYetKnown.length > 0);
  assert.ok(assessment.whatRemainsUnconfirmed.length > 0);

  // Also verify distribution routes it via the EXISTING at_convenience lane (never prompt_interrupt)
  const dist = evaluateDistributionPolicy([evt], USER_PK_POLICY, '2026-12-06');
  assert.equal(dist.todayDispatches.length, 1);
  assert.equal(dist.todayDispatches[0].deliveryLane, 'at_convenience');
  assert.equal(dist.promptInterrupts.length, 0);
  assert.equal(dist.attentionWorthyDispatches?.length, 1);
  assert.equal(dist.evaluations[evt.id].reasonCode, 'AT_CONVENIENCE_ATTENTION_WORTHY');
});

// Scenario 2: Official statement without a meaningful exposure connection does NOT qualify
test('2. Official statement without meaningful exposure connection stays Routine / Suppressed', () => {
  const evt = makeEvent({
    id: 'evt-aw-municipal-arts',
    accessionCode: 'GA-2026-1206-S02',
    clusterId: 'cluster-municipal-arts',
    headline: 'Ministry of Culture issues official statement on heritage museum opening hours',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United Kingdom · Domestic Culture',
    globalSignificance: 54,
    keywords: ['uk', 'britain', 'culture', 'museum'],
    sources: [
      {
        title: 'Official Heritage Museum Schedule Notice',
        publisher: 'GOV.UK Culture Dept',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T08:00:00Z',
      },
    ],
    sections: {
      event: 'Official government notice announces seasonal opening hours for public museums across Britain.',
      verification: 'Primary Official notice.',
      context: 'Annual domestic cultural calendar update.',
      relevance: 'Domestic cultural administration without financial or macro transmission.',
      implications: {
        neutralSummary: 'No capital-market or fiscal impact.',
        positive: ['Extended visitor hours.'],
        negative: ['Minor staffing adjustment.'],
      },
      historicalContext: 'Updated annually.',
      uncertainty: 'Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  // Check across BOTH Broad (User 03) and Specific (User 02) profiles
  const pkAssessment = assessAttentionWorthyDevelopment({ event: evt, profile: USER_PK_POLICY });
  const specificAssessment = assessAttentionWorthyDevelopment({
    event: evt,
    profile: USER_NASDAQ_CRUDE,
  });

  assert.equal(pkAssessment.classification, 'routine_suppressed');
  assert.equal(pkAssessment.attentionWorthy, false);
  assert.equal(specificAssessment.classification, 'routine_suppressed');
  assert.equal(specificAssessment.attentionWorthy, false);

  const dist = evaluateDistributionPolicy([evt], USER_PK_POLICY, '2026-12-06');
  assert.equal(dist.todayDispatches.length, 0);
  assert.equal(dist.evaluations[evt.id].disposition, DistributionDisposition.HELD_BELOW_THRESHOLD);
});

// Scenario 3 & 4: Geopolitical Strait of Hormuz development qualifies for User 02 (Crude sleeve)
//                 but does NOT automatically qualify for an unrelated narrow profile
test('3 & 4. Strait of Hormuz maritime signal qualifies for User 02 Crude sleeve but not an unrelated narrow crypto profile', () => {
  const hormuzEvent = makeEvent({
    id: 'evt-aw-hormuz',
    accessionCode: 'GA-2026-1206-S03',
    clusterId: 'cluster-hormuz-advisory',
    headline: 'Iranian naval command issues warning regarding Strait of Hormuz commercial tanker transit',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East · Strait of Hormuz',
    globalSignificance: 62, // Moderate severity (well below 90 Prompt Interrupt and below 78 Global Blind Spot)
    keywords: ['strait of hormuz', 'iran', 'tanker', 'maritime'],
    sources: [
      {
        title: 'UKMTO Advisory Notice on Strait of Hormuz Transit',
        publisher: 'UK Maritime Trade Operations',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T07:30:00Z',
        url: 'https://www.ukmto.org/advisories/2026-hormuz',
      },
    ],
    sections: {
      event:
        'Official maritime advisory notes heightened naval warnings affecting commercial tanker transits in the Strait of Hormuz; no vessel interdictions confirmed.',
      verification: 'Primary Official UKMTO maritime notice.',
      context: 'Follows bilateral diplomatic tensions in the Persian Gulf.',
      relevance: 'Strategic crude oil shipping chokepoint.',
      implications: {
        neutralSummary: 'Early maritime risk signal without confirmed physical supply disruption.',
        positive: ['Diplomatic channels remain open and transit continues normally.'],
        negative: ['Precautionary marine war-risk underwriting spreads could widen if rhetoric escalates.'],
      },
      historicalContext: 'Prior Hormuz advisories triggered brief freight volatility without sustained supply cuts.',
      uncertainty:
        'No physical tanker disruption or OPEC+ supply response has occurred. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  // Scenario 3: Qualifies for User 02 (Nasdaq, China AI & Crude)
  const user2Assessment = assessAttentionWorthyDevelopment({
    event: hormuzEvent,
    profile: USER_NASDAQ_CRUDE,
  });
  assert.equal(user2Assessment.classification, 'attention_worthy');
  assert.equal(user2Assessment.attentionWorthy, true);
  assert.equal(user2Assessment.matchedPrioritySlot, 3);
  assert.ok(
    user2Assessment.transmissionChannels.some((ch) => /brent|wti|crude|chokepoint/i.test(ch))
  );

  // Scenario 4: Does NOT qualify for an unrelated narrow crypto-only profile
  const narrowCryptoProfile: UserProfile = {
    ...USER_MARKETS,
    id: 'user_narrow_crypto_l2',
    displayName: 'Narrow L2 & Stablecoin Desk',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Layer-2 Rollups',
        keywords: ['ethereum', 'rollup', 'staking'],
        exposureContext: 'Ethereum scaling infrastructure',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Spot ETF Custodians',
        keywords: ['bitcoin', 'etf', 'custodian'],
        exposureContext: 'Digital asset custody operations',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Stablecoin Attestations',
        keywords: ['stablecoin', 'usdc', 'attestation'],
        exposureContext: 'Digital dollar reserve audits',
      },
    ],
  };

  const unrelatedAssessment = assessAttentionWorthyDevelopment({
    event: hormuzEvent,
    profile: narrowCryptoProfile,
  });
  assert.equal(unrelatedAssessment.classification, 'routine_suppressed');
  assert.equal(unrelatedAssessment.attentionWorthy, false);
  assert.equal(unrelatedAssessment.connectionStrength, 'no_material_connection');
  assert.equal(unrelatedAssessment.whatHappened, '');
  assert.equal(unrelatedAssessment.whyItMatters, '');
  assert.ok((unrelatedAssessment.suppressedInternalReason ?? '').length > 0);

  const unrelatedDist = evaluateDistributionPolicy([hormuzEvent], narrowCryptoProfile, '2026-12-06');
  assert.equal(unrelatedDist.todayDispatches.length, 0);
});

// Scenario 5: Early China AI development receives balanced two-sided analysis
test('5. Early China AI development receives balanced two-sided evaluation without assuming automatic US tech harm', () => {
  const chinaAiEvent = makeEvent({
    id: 'evt-aw-china-ai',
    accessionCode: 'GA-2026-1206-S05',
    clusterId: 'cluster-qwen-efficiency',
    headline: 'Alibaba unveils open-weight Qwen reasoning model citing lower inference compute overhead',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'China · AI Infrastructure',
    globalSignificance: 58,
    keywords: ['alibaba', 'qwen', 'china ai', 'inference'],
    sources: [
      {
        title: 'Alibaba Cloud Technical Release Notes — Qwen Open-Weight Model',
        publisher: 'Alibaba Cloud',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T06:00:00Z',
      },
    ],
    sections: {
      event:
        'Alibaba Cloud released technical documentation for an open-weight Qwen model claiming lower per-token inference overhead.',
      verification: 'Primary release notes published by Alibaba Cloud; independent enterprise benchmarks pending.',
      context: 'Continues rapid iteration across Chinese open-weight foundation models.',
      relevance: 'Touches User 02 China AI & Cross-Border Capital sleeve.',
      implications: {
        neutralSummary: 'Two-sided compute efficiency and competitive pricing dynamics.',
        positive: ['Lower inference costs can broaden enterprise adoption and total compute utilization.'],
        negative: ['Heightens competitive scrutiny on proprietary model pricing margins.'],
      },
      historicalContext: 'Prior open-weight releases spurred both efficiency debates and broader developer demand.',
      uncertainty:
        'Independent enterprise benchmarks and hyperscaler capex reactions remain unconfirmed. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: chinaAiEvent,
    profile: USER_NASDAQ_CRUDE,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.matchedPrioritySlot, 2);
  assert.ok(assessment.analyticalPossibilities.length >= 1);
  assert.ok(assessment.counterInterpretations.length >= 1);
  const combinedBalance = assessment.counterInterpretations.join(' ').toLowerCase();
  assert.ok(
    combinedBalance.includes('demand') && combinedBalance.includes('rather than automatically harming'),
    'Must explicitly include balanced demand-expansion counter-interpretation rather than assuming automatic harm to US tech'
  );
});

// Scenario 6: Uncorroborated single media report does NOT become a verified institutional fact
test('6. Uncorroborated single media report is explicitly labeled developing/uncorroborated and never presented as a verified institutional fact', () => {
  const rumorEvent = makeEvent({
    id: 'evt-aw-single-wire',
    accessionCode: 'GA-2026-1206-S06',
    clusterId: 'cluster-single-wire',
    headline: 'Media report cites unnamed sources claiming US Commerce review of new semiconductor export rules',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Export Controls',
    verificationLevel: VerificationLevel.DEVELOPING,
    globalSignificance: 56,
    keywords: ['semiconductor', 'export controls', 'us-china tech'],
    sources: [
      {
        title: 'Unnamed officials weigh semiconductor export rule review',
        publisher: 'Regional Tech Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T10:00:00Z',
      },
    ],
    deduplicatedCount: 1,
    sections: {
      event: 'Single media wire cites unnamed sources regarding a potential export-control review.',
      verification: 'Single uncorroborated media wire; no official US Commerce filing.',
      context: 'No primary agency confirmation published.',
      relevance: 'Potential semiconductor export-control signal.',
      implications: {
        neutralSummary: 'Unconfirmed policy report.',
        positive: ['May not materialize into formal rulemaking.'],
        negative: ['Could introduce supply-chain uncertainty if officially proposed.'],
      },
      historicalContext: 'Several draft export-control reports have been revised before publication.',
      uncertainty:
        'Unverified single-source report. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: rumorEvent,
    profile: USER_NASDAQ_CRUDE,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.confidenceTier, 'developing_uncorroborated');
  assert.ok(
    assessment.confidence !== null && assessment.confidence < 30,
    `Single uncorroborated wire should have low evidence-grounded confidence, got ${assessment.confidence}`
  );
  assert.match(assessment.whatHappened, /uncorroborated/i);
  assert.ok(
    assessment.confirmationGaps.some((g) => /no primary official institutional filing/i.test(g))
  );
});

// Scenario 7: Missing market metrics remain explicitly unavailable
test('7. Missing live market direction metrics remain explicitly unavailable and are never fabricated', () => {
  const evt = makeEvent({
    id: 'evt-aw-missing-tape',
    accessionCode: 'GA-2026-1206-S07',
    clusterId: 'cluster-missing-tape',
    headline: 'Federal Reserve governor remarks on persistent services inflation in policy speech',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United States · Monetary Policy',
    globalSignificance: 55,
    keywords: ['federal reserve', 'fomc', 'inflation', 'treasury yields'],
  });

  const emptyRegime = deriveMarketRegimeSnapshot(null); // All benchmark metrics are null
  const assessment = assessAttentionWorthyDevelopment({
    event: evt,
    profile: USER_MARKETS,
    marketRegime: emptyRegime,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.ok(
    assessment.confirmationGaps.some((g) => /unavailable/i.test(g)),
    'Missing live market metrics must be explicitly surfaced in confirmationGaps'
  );
  assert.match(assessment.whatRemainsUnconfirmed, /unavailable/i);
});

// Scenario 8: Direct Verified Wire mode does NOT generate speculative causal conclusions
test('8. Direct Verified Wire mode reports factual exposure link only with zero speculative causal conclusions', () => {
  const wireSections = buildDirectVerifiedWireFallback({
    headline: 'UKMTO issues maritime transit advisory for Strait of Hormuz shipping corridor',
    summary: 'Advisory notes increased naval radio traffic; all commercial lanes remain open.',
    sourceName: 'UKMTO',
    sourceUrl: 'https://www.ukmto.org/advisories/2026-1206',
    authorityTier: 'Primary Official',
    publishedAt: '2026-12-06T08:00:00Z',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East · Strait of Hormuz',
    matchedBasketTags: ['Brent/WTI Crude', 'Strait of Hormuz'],
    marketRegime: deriveMarketRegimeSnapshot(null),
    globalSignificance: 58,
  });

  const wireEvent = makeEvent({
    id: 'evt-aw-direct-wire',
    accessionCode: 'GA-2026-1206-S08',
    clusterId: 'cluster-direct-wire',
    headline: 'UKMTO issues maritime transit advisory for Strait of Hormuz shipping corridor',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East · Strait of Hormuz',
    globalSignificance: 58,
    keywords: ['strait of hormuz', 'maritime', 'tanker', 'brent'],
    processingTier: 'Direct Verified Wire',
    sections: wireSections,
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: wireEvent,
    profile: USER_NASDAQ_CRUDE,
    marketRegime: deriveMarketRegimeSnapshot(null),
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.analysisMode, 'direct_verified_wire');
  assert.deepEqual(assessment.analyticalPossibilities, []);
  assert.deepEqual(assessment.counterInterpretations, []);
  assert.match(assessment.whyItMatters, /Direct Verified Wire/i);
  assert.doesNotMatch(
    `${assessment.whyItMatters} ${assessment.whatHappened}`,
    /\b(oil prices will rise|entering a crisis|guaranteed|buy|sell|short|hedge)\b/i
  );

  // Also ensure n/a Brent/WTI/Nasdaq metric labels in Direct Verified Wire context never leak unrelated channels
  const fedWireSections = buildDirectVerifiedWireFallback({
    headline: 'Official remarks call for sharp rate cut ahead of Federal Reserve policy meeting',
    summary: 'Comments cite borrowing costs despite persistent inflation concerns.',
    sourceName: 'Global Wire',
    sourceUrl: 'https://example.com/fed-rate-remarks',
    authorityTier: 'Institutional Wire',
    publishedAt: '2026-12-06T08:00:00Z',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United States · Monetary Policy',
    matchedBasketTags: ['federal reserve', 'inflation'],
    marketRegime: deriveMarketRegimeSnapshot(null),
    globalSignificance: 64,
  });
  const fedWireEvent = makeEvent({
    id: 'evt-aw-fed-wire',
    accessionCode: 'GA-2026-1206-S08B',
    clusterId: 'cluster-fed-wire',
    headline: 'Official remarks call for sharp rate cut ahead of Federal Reserve policy meeting',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United States · Monetary Policy',
    globalSignificance: 64,
    keywords: ['federal reserve', 'inflation', 'rates'],
    processingTier: 'Direct Verified Wire',
    sections: fedWireSections,
  });
  const fedAssessment = assessAttentionWorthyDevelopment({
    event: fedWireEvent,
    profile: USER_MARKETS,
    marketRegime: deriveMarketRegimeSnapshot(null),
  });
  assert.equal(fedAssessment.classification, 'attention_worthy');
  assert.match(fedAssessment.whyItMatters, /central bank policy signaling/i);
  assert.doesNotMatch(`${fedAssessment.exposure} ${fedAssessment.whyItMatters}`, /brent|wti|crude|chokepoint|tanker/i);
  assert.doesNotMatch(fedAssessment.whatIsNotYetKnown, /tanker|hyperscaler/i);
});

// Scenario 9: AI analytical mode clearly distinguishes verified facts from analytical possibilities
test('9. AI analytical mode separates verified facts from analytical possibilities and counter-interpretations', () => {
  const aiEvent = makeEvent({
    id: 'evt-aw-ai-mode',
    accessionCode: 'GA-2026-1206-S09',
    clusterId: 'cluster-ai-mode',
    headline: 'DeepSeek publishes technical report on sparse attention architecture for reasoning models',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'China · AI Competition',
    globalSignificance: 60,
    keywords: ['deepseek', 'china ai', 'semiconductors'],
    processingTier: 'AI-Synthesized',
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: aiEvent,
    profile: USER_NASDAQ_CRUDE,
  });

  assert.equal(assessment.analysisMode, 'ai_analytical');
  assert.ok(assessment.verifiedFacts.length >= 1);
  assert.ok(assessment.analyticalPossibilities.length >= 1);
  assert.ok(assessment.counterInterpretations.length >= 1);
  assert.ok(assessment.confirmationGaps.length >= 1);
  assert.ok(assessment.nextIndicators.length >= 1);
  // Ensure verifiedFacts and analyticalPossibilities do not bleed into one another
  assert.ok(
    assessment.analyticalPossibilities.every((p) => /analytical possibility/i.test(p))
  );
  assert.ok(
    assessment.verifiedFacts.every((f) => !/analytical possibility/i.test(f))
  );
});

// Scenario 10: Attention-Worthy events respect existing daily delivery caps and cooldowns
test('10. Attention-Worthy dispatches obey strict daily delivery caps and anti-fatigue cooldowns', () => {
  const strictCapProfile: UserProfile = {
    ...USER_NASDAQ_CRUDE,
    dailyReportCap: 2,
  };

  const events: CentralPoolEvent[] = [
    makeEvent({
      id: 'evt-cap-1',
      accessionCode: 'GA-2026-1206-C1',
      clusterId: 'cluster-cap-1',
      headline: 'Nvidia files SEC 8-K updating data centre GPU shipment cadence',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      globalSignificance: 68,
      keywords: ['nvidia', 'gpu', 'data centres', 'nasdaq'],
    }),
    makeEvent({
      id: 'evt-cap-2',
      accessionCode: 'GA-2026-1206-C2',
      clusterId: 'cluster-cap-2',
      headline: 'OPEC technical review signals compliance check on Brent export quotas',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      globalSignificance: 61,
      keywords: ['opec', 'brent', 'crude', 'oil exports'],
    }),
    makeEvent({
      id: 'evt-cap-3',
      accessionCode: 'GA-2026-1206-C3',
      clusterId: 'cluster-cap-3',
      headline: 'Alibaba announces preliminary Qwen enterprise cloud benchmark review',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      globalSignificance: 42,
      keywords: ['alibaba', 'qwen'],
    }),
  ];

  const dist = evaluateDistributionPolicy(events, strictCapProfile, '2026-12-06');
  assert.equal(dist.todayDispatches.length, 2, 'Must strictly obey dailyReportCap of 2');
  assert.equal(dist.dailyQuotaUsed, 2);
  assert.equal(
    dist.evaluations['evt-cap-3'].disposition,
    DistributionDisposition.HELD_QUOTA_REACHED
  );
  assert.equal(dist.evaluations['evt-cap-3'].reasonCode, 'DAILY_CEILING_REACHED');

  // Verify SQLite cooldown suppresses duplicate dispatch of the same accession unless escalated >= +15 into >= 90
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-aw-cooldown-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  db.seedIfEmpty(createInitialSourceRegistry());
  try {
    db.ingestCanonicalBatchAtomic(events);
    const firstCommit = db.recordUserDispatchesAtomic(strictCapProfile.id, dist.todayDispatches);
    assert.equal(firstCommit.emitted.length, 2);

    const existingMap = db.getUserDispatchesMap(strictCapProfile.id);
    const secondDist = evaluateDistributionPolicy(
      events,
      strictCapProfile,
      '2026-12-06',
      existingMap
    );
    assert.equal(secondDist.evaluations['evt-cap-1'].reasonCode, 'COOLDOWN_ACTIVE');
    assert.equal(secondDist.evaluations['evt-cap-1'].deliveryLane, 'suppressed');

    const secondCommit = db.recordUserDispatchesAtomic(
      strictCapProfile.id,
      secondDist.todayDispatches
    );
    assert.equal(secondCommit.emitted.length, 0);
    assert.equal(secondCommit.suppressedCount, 2);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Scenario 11: Critical Prompt Interrupt behaviour remains completely unchanged
test('11. Critical Prompt Interrupt behaviour (>= 90 corroborated) remains completely unchanged', () => {
  const criticalEvent = SEED_CENTRAL_POOL.find((e) => e.id === 'evt-boj-ecb-divergence')!;
  assert.ok(criticalEvent.globalSignificance >= PROMPT_INTERRUPT_SEVERITY_THRESHOLD);

  const dist = evaluateDistributionPolicy([criticalEvent], USER_MARKETS, criticalEvent.dateKey);
  assert.equal(dist.promptInterrupts.length, 1);
  assert.equal(dist.todayDispatches[0].deliveryLane, 'prompt_interrupt');
  assert.equal(dist.todayDispatches[0].attentionAssessment?.classification, 'critical');
  assert.equal(dist.todayDispatches[0].attentionAssessment?.attentionWorthy, false);
  assert.equal(dist.evaluations[criticalEvent.id].reasonCode, 'PROMPT_INTERRUPT_DISPATCHED');
});

// Scenario 12: Viewing comparison panel does NOT create delivery records or consume quotas
test('12. Viewing the 3-User Comparison Panel is strictly read-only and never creates delivery records or consumes SQLite quotas', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-aw-readonly-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  db.seedIfEmpty(createInitialSourceRegistry());
  try {
    const profiles = db.getAllUserProfiles();
    const pool = db.getAllCanonicalEvents(60);

    const beforeCounts = profiles.map((p) => ({
      id: p.id,
      count: db.getUserDispatchesMap(p.id).size,
    }));

    // Invoke comparison matrix multiple times as the UI does
    const matrix = buildPoolComparisonMatrix(pool, profiles);
    assert.equal(matrix.summaries.length, profiles.length);
    assert.ok(matrix.summaries.length >= 14);
    assert.ok(matrix.rows.length > 0);
    assert.ok(
      matrix.rows.every((row) => row.cells.every((cell) => cell.attentionAssessment !== undefined))
    );

    const afterCounts = profiles.map((p) => ({
      id: p.id,
      count: db.getUserDispatchesMap(p.id).size,
    }));

    assert.deepEqual(afterCounts, beforeCounts, 'Comparison matrix must never mutate SQLite dispatch records');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Scenario 13: Duplicate events do NOT create duplicate Attention-Worthy notifications
test('13. Duplicate events merge cleanly and never create duplicate Attention-Worthy notifications', () => {
  const baseEvent = makeEvent({
    id: 'evt-aw-dup-1',
    accessionCode: 'GA-2026-1206-DUP1',
    clusterId: 'cluster-hormuz-dup',
    headline: 'UKMTO issues maritime security warning for Strait of Hormuz tanker corridor',
    domain: IntelligenceDomain.GEOPOLITICS,
    globalSignificance: 57,
    keywords: ['strait of hormuz', 'tanker', 'maritime'],
  });

  const duplicateEvent = makeEvent({
    id: 'evt-aw-dup-2',
    accessionCode: 'GA-2026-1206-DUP2',
    clusterId: 'cluster-hormuz-dup',
    headline: 'UKMTO issues maritime security warning for Strait of Hormuz tanker transit corridor',
    domain: IntelligenceDomain.GEOPOLITICS,
    globalSignificance: 57,
    keywords: ['strait of hormuz', 'tanker', 'maritime'],
    sources: [
      {
        title: 'Reuters wire on UKMTO Strait of Hormuz warning',
        publisher: 'Reuters',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T09:10:00Z',
      },
    ],
  });

  // Deduplication layer merges duplicate developments into 1 canonical record
  const { mergedPool, addedCount, deduplicatedCount } = deduplicateDevelopments(
    [duplicateEvent],
    [baseEvent]
  );
  assert.equal(addedCount, 0);
  assert.equal(deduplicatedCount, 1);
  assert.equal(mergedPool.length, 1);

  // Even if both reach distribution policy before dedup, same-day cluster consolidation prevents duplicates
  const dist = evaluateDistributionPolicy(
    [baseEvent, duplicateEvent],
    USER_NASDAQ_CRUDE,
    '2026-12-06'
  );
  assert.equal(dist.todayDispatches.length, 1);
  assert.equal(dist.attentionWorthyDispatches?.length, 1);
  assert.equal(
    dist.evaluations[duplicateEvent.id].disposition,
    DistributionDisposition.CONSOLIDATED
  );

  // And SQLite atomic ingestion + dispatch prevents duplicate notifications across runs
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-aw-dedup-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  db.seedIfEmpty(createInitialSourceRegistry());
  try {
    const ingest1 = db.ingestCanonicalBatchAtomic([baseEvent]);
    const ingest2 = db.ingestCanonicalBatchAtomic([duplicateEvent]);
    assert.equal(ingest1.addedCount, 1);
    assert.equal(ingest2.addedCount, 0);
    assert.equal(ingest2.deduplicatedCount, 1);

    const commit1 = db.recordUserDispatchesAtomic(USER_NASDAQ_CRUDE.id, dist.todayDispatches);
    const commit2 = db.recordUserDispatchesAtomic(USER_NASDAQ_CRUDE.id, dist.todayDispatches);
    assert.equal(commit1.emitted.length, 1);
    assert.equal(commit2.emitted.length, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Scenario 14: Caribbean US military strike against alleged drug-trafficking boat must NEVER match Crude/Iran sleeve
//              or emit tanker/oil-risk-premium prose, and must distinguish official statement from unverified allegation
test('14. Caribbean US military strike against alleged drug-trafficking boat stays NO MATERIAL CONNECTION across profiles and separates official statement from unverified allegation', () => {
  const wireFallback = buildDirectVerifiedWireFallback({
    headline: 'Pentagon says US military struck alleged drug-trafficking boat in the Caribbean',
    summary:
      'Department of Defense statement cited maritime interdiction authorities against suspected narcotics smuggling craft; no energy infrastructure involved.',
    sourceName: 'US Department of Defense',
    sourceUrl: 'https://www.defense.gov/News/Releases/caribbean-strike',
    authorityTier: 'Primary Official',
    publishedAt: '2026-12-06T11:00:00Z',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Caribbean · Maritime Security',
    matchedBasketTags: ['maritime', 'united states'],
    marketRegime: deriveMarketRegimeSnapshot(null), // contains Brent 1D=n/a, WTI 1D=n/a, DXY=n/a
    globalSignificance: 58,
  });

  const caribbeanStrike = makeEvent({
    id: 'evt-caribbean-drug-boat',
    accessionCode: 'GA-2026-1206-CARIB',
    clusterId: 'cluster-caribbean-strike',
    headline: 'Pentagon says US military struck alleged drug-trafficking boat in the Caribbean',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Caribbean · Maritime Security',
    globalSignificance: 58,
    keywords: ['us military', 'caribbean', 'drug trafficking', 'maritime security', 'sanctions'],
    processingTier: 'Direct Verified Wire',
    sources: [
      {
        title: 'DoD Briefing on Caribbean Maritime Counter-Narcotics Strike',
        publisher: 'US Department of Defense',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T11:00:00Z',
      },
    ],
    sections: wireFallback,
  });

  // RSS classifier must also keep criticalOverride false
  const rssClassification = classifyFeedItem(
    caribbeanStrike.headline,
    'Maritime interdiction strike against alleged drug-trafficking boat in Caribbean.',
    {
      id: 'reuters-world',
      name: 'Reuters World',
      url: 'https://www.reuters.com/world',
      category: 'Global Wire',
      authorityTier: 'Primary Official',
      defaultDomain: IntelligenceDomain.GEOPOLITICS,
      regionHint: 'Global',
    }
  );
  assert.equal(rssClassification.criticalOverride, false);

  for (const profile of [USER_MARKETS, USER_NASDAQ_CRUDE, USER_PK_POLICY]) {
    const assessment = assessAttentionWorthyDevelopment({
      event: caribbeanStrike,
      profile,
      marketRegime: deriveMarketRegimeSnapshot(null),
    });

    assert.equal(assessment.connectionStrength, 'no_material_connection');
    assert.equal(assessment.classification, 'routine_suppressed');
    assert.equal(assessment.attentionWorthy, false);
    assert.equal(assessment.whatHappened, '', 'Suppressed event must not generate a personalised dossier');
    assert.equal(assessment.whyItMatters, '', 'Suppressed event must not generate generic causal narratives');
    assert.equal(assessment.whatIsNotYetKnown, '');
    assert.ok((assessment.suppressedInternalReason ?? '').length > 0);
    assert.equal(assessment.independentVerification.sourceReliability, 'high_official');
    assert.equal(
      assessment.independentVerification.eventVerification,
      'official_statement_allegation_unverified'
    );

    const dist = evaluateDistributionPolicy([caribbeanStrike], profile, '2026-12-06');
    assert.equal(dist.todayDispatches.length, 0);
    assert.equal(dist.dailyQuotaUsed, 0);
  }

  // Also verify Comparison Matrix outputs no tailoredAnalysis and zero oil-risk/tanker boilerplate
  const matrix = buildPoolComparisonMatrix([caribbeanStrike], [USER_MARKETS, USER_NASDAQ_CRUDE, USER_PK_POLICY]);
  for (const cell of matrix.rows[0].cells) {
    assert.equal(cell.isDispatched, false);
    assert.equal(cell.tailoredAnalysis, undefined);
    assert.doesNotMatch(
      cell.personalizedRelevanceText,
      /\b(oil risk premium|war-risk insurance|tanker rerouting|strait of hormuz|brent|wti)\b/i
    );
  }
});

// Scenario 15: Venezuelan oil exports event DOES qualify (credible_indirect) for User 02 Crude sleeve with event-specific logic
test('15. Venezuelan oil exports event qualifies as credible_indirect for User 02 Crude sleeve without Hormuz boilerplate', () => {
  const venezuelaOilEvent = makeEvent({
    id: 'evt-venezuela-oil-ofac',
    accessionCode: 'GA-2026-1206-VEN',
    clusterId: 'cluster-venezuela-oil',
    headline: 'US Treasury OFAC reviews Venezuelan crude oil export general license for PDVSA shipments',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Latin America · Energy Sanctions',
    globalSignificance: 64,
    keywords: ['venezuelan oil', 'venezuela', 'pdvsa', 'ofac', 'oil exports'],
    sources: [
      {
        title: 'OFAC Venezuelan Petroleum General License Review Notice',
        publisher: 'US Treasury OFAC',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T12:00:00Z',
      },
    ],
    sections: {
      event:
        'US Treasury OFAC opened a formal review of general licenses governing Venezuelan crude oil exports and PDVSA joint-venture cargoes.',
      verification: 'Primary Official notice published by US Treasury OFAC.',
      context: 'Concerns heavy-sour crude export volumes into Atlantic Basin refining hubs.',
      relevance: 'Direct energy supply-balance development tied to sanctioned Venezuelan oil flows.',
      implications: {
        neutralSummary: 'Potential shift in heavy-sour global crude export supply.',
        positive: ['Continued licensing supports heavy-sour refinery feedstock availability.'],
        negative: ['License revocation tightens global heavy-sour crude export supply.'],
      },
      historicalContext: 'Prior OFAC Venezuela license adjustments shifted Gulf Coast crude differentials.',
      uncertainty:
        'Final OFAC determination and cargo wind-down window remain unconfirmed. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: venezuelaOilEvent,
    profile: USER_NASDAQ_CRUDE,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.attentionWorthy, true);
  assert.equal(assessment.connectionStrength, 'credible_indirect');
  assert.equal(assessment.matchedPrioritySlot, 3);
  assert.match(assessment.whyItMatters, /venezuelan crude export/i);
  assert.doesNotMatch(
    `${assessment.whyItMatters} ${assessment.exposure}`,
    /strait of hormuz|war-risk/i
  );

  const dist = evaluateDistributionPolicy([venezuelaOilEvent], USER_NASDAQ_CRUDE, '2026-12-06');
  assert.equal(dist.todayDispatches.length, 1);
  assert.equal(dist.todayDispatches[0].deliveryLane, 'at_convenience');
});

// Scenario 16: Strait of Hormuz disruption qualifies as direct for User 02 Crude sleeve
test('16. Strait of Hormuz disruption qualifies directly for User 02 Crude oil profile', () => {
  const hormuzDisruption = makeEvent({
    id: 'evt-hormuz-disruption',
    accessionCode: 'GA-2026-1206-HRM',
    clusterId: 'cluster-hormuz-disruption',
    headline: 'UKMTO reports confirmed Strait of Hormuz commercial crude tanker diversion following naval closure order',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East · Strait of Hormuz',
    globalSignificance: 74,
    keywords: ['strait of hormuz', 'crude', 'oil tanker', 'iran'],
    sources: [
      {
        title: 'UKMTO Operational Warning — Strait of Hormuz Tanker Diversion',
        publisher: 'UK Maritime Trade Operations',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T13:00:00Z',
      },
      {
        title: 'EIA Strait of Hormuz Crude Flow Bulletin',
        publisher: 'US Energy Information Administration',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T13:20:00Z',
      },
    ],
    sections: {
      event:
        'UKMTO confirmed commercial crude tanker diversions across the Strait of Hormuz following regional naval closure orders.',
      verification: 'Corroborated by UKMTO warning and EIA transit bulletin.',
      context: 'Direct disruption along the Persian Gulf crude export corridor.',
      relevance: 'Connects directly to Brent/WTI and Iran/Middle East crude oil exposure.',
      implications: {
        neutralSummary: 'Physical transit friction along a core crude chokepoint.',
        positive: ['Naval escort coordination could restore normal transit cadence.'],
        negative: ['Sustained closure delays Persian Gulf crude loadings.'],
      },
      historicalContext: 'Historical Hormuz closures tightened prompt physical Brent availability.',
      uncertainty:
        'Duration of naval closure order remains unconfirmed. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const assessment = assessAttentionWorthyDevelopment({
    event: hormuzDisruption,
    profile: USER_NASDAQ_CRUDE,
  });
  assert.equal(assessment.connectionStrength, 'direct');
  assert.equal(assessment.matchedPrioritySlot, 3);
  assert.equal(assessment.qualifyingMatch, true);
  assert.match(assessment.exposure, /Direct/);
});

// Scenario 17: Generic political statement mentioning United States does NOT qualify across any profile
test('17. Generic political statement mentioning United States stays NO MATERIAL CONNECTION across all 3 profiles', () => {
  const genericUsSpeech = makeEvent({
    id: 'evt-generic-us-remarks',
    accessionCode: 'GA-2026-1206-POL',
    clusterId: 'cluster-generic-us-remarks',
    headline: 'United States delegation praises bilateral cultural and educational friendship in annual address',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Diplomacy',
    globalSignificance: 52,
    keywords: ['united states', 'diplomacy', 'address', 'remarks'],
    sources: [
      {
        title: 'State Department Annual Cultural Exchange Address',
        publisher: 'US Department of State',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T14:00:00Z',
      },
    ],
    sections: {
      event:
        'United States officials delivered remarks praising bilateral cultural and university exchange initiatives.',
      verification: 'Primary Official speech transcript.',
      context: 'Annual ceremonial friendship address without trade, tariff, fiscal, or monetary policy provisions.',
      relevance: 'No capital-market or macro transmission mechanism.',
      implications: {
        neutralSummary: 'Ceremonial diplomatic messaging.',
        positive: ['Maintains routine diplomatic dialogue.'],
        negative: ['No concrete policy or economic measures introduced.'],
      },
      historicalContext: 'Annual ceremonial address.',
      uncertainty:
        'Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  for (const profile of [USER_MARKETS, USER_NASDAQ_CRUDE, USER_PK_POLICY]) {
    const assessment = assessAttentionWorthyDevelopment({
      event: genericUsSpeech,
      profile,
    });
    assert.equal(assessment.connectionStrength, 'no_material_connection');
    assert.equal(assessment.classification, 'routine_suppressed');
    assert.equal(assessment.attentionWorthy, false);
    assert.equal(assessment.whatHappened, '');

    const dist = evaluateDistributionPolicy([genericUsSpeech], profile, '2026-12-06');
    assert.equal(dist.todayDispatches.length, 0);
    assert.equal(dist.dailyQuotaUsed, 0);
  }
});

// Scenario 18: Early institutional policy signal qualifies without confirmed market movement
test('18. Early institutional policy signal qualifies as Attention-Worthy without confirmed market movement', () => {
  const earlySignal = makeEvent({
    id: 'evt-early-boe-signal',
    accessionCode: 'GA-2026-1206-BOE',
    clusterId: 'cluster-early-boe',
    headline: 'Bank of England Financial Policy Committee launches preliminary consultation on gilt market liquidity buffers',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United Kingdom · Central Bank',
    globalSignificance: 48,
    keywords: ['bank of england', 'boe', 'uk', 'gilt', 'liquidity'],
    sources: [
      {
        title: 'Bank of England Preliminary Consultation Paper on Gilt Buffers',
        publisher: 'Bank of England',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T09:30:00Z',
      },
    ],
    sections: {
      event:
        'Bank of England published a preliminary consultation paper reviewing sterling gilt market liquidity buffers.',
      verification: 'Primary Official consultation paper from Bank of England.',
      context: 'Early policy consultation; formal rulemaking has not started.',
      relevance: 'Directly affects UK central bank liquidity and sovereign gilt posture.',
      implications: {
        neutralSummary: 'Preliminary institutional signal prior to binding regulation.',
        positive: ['Strengthens systemic gilt market resilience if enacted.'],
        negative: ['Could tighten leveraged non-bank sterling liquidity thresholds.'],
      },
      historicalContext: 'Follows post-2022 UK LDI resilience reviews.',
      uncertainty:
        'Binding implementation rules remain unconfirmed. Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.',
    },
  });

  const emptyRegime = deriveMarketRegimeSnapshot(null);
  const assessment = assessAttentionWorthyDevelopment({
    event: earlySignal,
    profile: USER_PK_POLICY,
    marketRegime: emptyRegime,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.equal(assessment.attentionWorthy, true);
  assert.ok(assessment.whyItMatters.length > 0);
  assert.match(assessment.whatIsNotYetKnown, /unavailable/i);
});

// Scenario 19: Missing market data is never fabricated
test('19. Missing live market benchmarks remain null/unavailable and are never fabricated in concise output', () => {
  const evt = makeEvent({
    id: 'evt-missing-data-audit',
    accessionCode: 'GA-2026-1206-NULL',
    clusterId: 'cluster-missing-data',
    headline: 'Federal Reserve releases preliminary minutes noting split committee views on Treasury runoff pace',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'United States · Federal Reserve',
    globalSignificance: 56,
    keywords: ['federal reserve', 'treasury', 'liquidity', 'fomc'],
  });

  const emptyRegime = deriveMarketRegimeSnapshot(null);
  const assessment = assessAttentionWorthyDevelopment({
    event: evt,
    profile: USER_MARKETS,
    marketRegime: emptyRegime,
  });

  assert.equal(assessment.classification, 'attention_worthy');
  assert.match(assessment.whatIsNotYetKnown, /unavailable/i);
  assert.doesNotMatch(
    `${assessment.whatHappened} ${assessment.whyItMatters} ${assessment.whatIsNotYetKnown}`,
    /\bUS10Y\s*=\s*\d|\bVIX\s*=\s*\d|\bBrent 1D\s*=\s*[+-]?\d/i
  );
});

// Scenario 20: Suppressed events do NOT consume daily delivery quotas across Policy Engine & SQLite
test('20. Suppressed no_material_connection events never consume daily delivery quotas in Policy Engine or SQLite', () => {
  const suppressedNoise1 = makeEvent({
    id: 'evt-suppressed-quota-1',
    accessionCode: 'GA-2026-1206-SUP1',
    clusterId: 'cluster-sup-1',
    headline: 'US military confirms strike against suspected drug boat in eastern Pacific',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Maritime Security',
    globalSignificance: 61,
    keywords: ['us military', 'drug', 'maritime security'],
  });
  const suppressedNoise2 = makeEvent({
    id: 'evt-suppressed-quota-2',
    accessionCode: 'GA-2026-1206-SUP2',
    clusterId: 'cluster-sup-2',
    headline: 'United States envoy praises youth cultural exchange program in annual remarks',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Culture',
    globalSignificance: 55,
    keywords: ['united states', 'remarks'],
  });

  const dist = evaluateDistributionPolicy(
    [suppressedNoise1, suppressedNoise2],
    USER_NASDAQ_CRUDE,
    '2026-12-06'
  );
  assert.equal(dist.todayDispatches.length, 0);
  assert.equal(dist.dailyQuotaUsed, 0);
  assert.equal(dist.heldCount, 2);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-aw-suppressed-quota-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  db.seedIfEmpty(createInitialSourceRegistry());
  try {
    db.ingestCanonicalBatchAtomic([suppressedNoise1, suppressedNoise2]);
    const commit = db.recordUserDispatchesAtomic(USER_NASDAQ_CRUDE.id, dist.todayDispatches);
    assert.equal(commit.emitted.length, 0);
    assert.equal(db.getUserDispatchesMap(USER_NASDAQ_CRUDE.id).size, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
