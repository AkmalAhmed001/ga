import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assessAttentionWorthyDevelopment,
  buildCausalEvidenceChain,
  calculateCorroborationScore,
  deriveVerificationLevel,
  evaluateDistributionPolicy,
  hasDigitalAssetMarketStructureContext,
  hasFinanceMacroRelevance,
  inferEventCoordinates,
  inferSystemicBlindSpotMechanism,
  scorePersonalRelevance,
} from './engine.ts';
import { analyzeRipples } from './rippleAnalysis.ts';
import { buildPortfolioWholePicture } from './compoundAnalysis.ts';
import { PERSONA_SECTORS } from '../config/personas.ts';
import { getProfileSectors } from './sectorMapping.ts';
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from './seedData.ts';
import { GuardianAngelDatabase } from '../server/db.ts';
import {
  extractMarketQuoteMetaMap,
  parseYahooChartHistory,
} from '../server/multiSourceCollector.ts';
import { IntelligenceScheduler } from '../server/scheduler.ts';
import { DeliveryNotifier } from '../server/notifier.ts';
import {
  IntelligenceDomain,
  VerificationLevel,
  type CentralPoolEvent,
  type MarketContextSnapshot,
  type ReportSections,
  type SourceEvidence,
  type UserDispatchRecord,
  type UserProfile,
} from './types.ts';

const USER_MARKETS = SEED_USER_PROFILES.find((p) => p.id === 'user_markets')!;

function makeSource(overrides: Partial<SourceEvidence> = {}): SourceEvidence {
  return {
    title: overrides.title ?? 'Wire report headline',
    publisher: overrides.publisher ?? 'Financial Times',
    tier: overrides.tier ?? 'Institutional Wire',
    publishedAt: overrides.publishedAt ?? '2026-12-08T01:00:00Z',
    url: overrides.url ?? 'https://www.ft.com/content/example',
    provenanceRole: overrides.provenanceRole,
    referencedDisclosureId: overrides.referencedDisclosureId,
  };
}

function makeSections(eventText: string, headline: string, extra: Partial<ReportSections> = {}): ReportSections {
  return {
    event: eventText,
    verification: extra.verification ?? 'Single-publisher wire report.',
    context: extra.context ?? 'Macro market context.',
    relevance: extra.relevance ?? 'Evaluated against active stakes.',
    implications: extra.implications ?? {
      positive: [],
      negative: [],
      neutralSummary: 'Monitor subsequent primary disclosures.',
    },
    historicalContext: extra.historicalContext ?? 'Baseline historical context.',
    uncertainty: extra.uncertainty ?? 'Awaiting independent corroboration.',
    directWireFallback: extra.directWireFallback ?? {
      mode: 'direct_verified_wire',
      verified_facts: [headline, eventText],
      source_url: 'https://www.ft.com/content/example',
      source_name: 'Financial Times',
      authority_tier: 'Institutional Wire',
      published_at: '2026-12-08T01:00:00Z',
      active_market_direction: {
        regime_tag: 'NEUTRAL_RANGE',
        nasdaq_1d_pct: null,
        nasdaq_7d_pct: null,
        brent_1d_pct: null,
        brent_7d_pct: null,
        us10y_yield: null,
        dxy: null,
        vix: null,
        captured_at: '2026-12-08T02:00:00Z',
      },
      matched_basket_tags: ['BTC'],
      boundary_notice: 'Intelligence only — no recommendations.',
    },
  };
}

function makeEvent(overrides: Partial<CentralPoolEvent> = {}): CentralPoolEvent {
  const id = overrides.id ?? 'evt-test-1';
  const headline = overrides.headline ?? 'Test Macro Event';
  return {
    id,
    accessionCode: overrides.accessionCode ?? 'GA-20261208-TEST01',
    clusterId: overrides.clusterId ?? `cluster-${id}`,
    clusterFingerprint: overrides.clusterFingerprint ?? `fp-${id}`,
    headline,
    domain: overrides.domain ?? IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: overrides.canonicalDomain ?? 'crypto',
    eventClass: overrides.eventClass ?? 'structural_shift',
    region: overrides.region ?? 'Global',
    timestamp: overrides.timestamp ?? '2026-12-08T02:00:00Z',
    dateKey: overrides.dateKey ?? '2026-12-08',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.DEVELOPING,
    sources: overrides.sources ?? [makeSource()],
    deduplicatedCount: overrides.deduplicatedCount ?? 1,
    globalSignificance: overrides.globalSignificance ?? 65,
    corroborationScore: overrides.corroborationScore ?? 8,
    crossDomainContagion: overrides.crossDomainContagion ?? false,
    criticalOverride: overrides.criticalOverride ?? false,
    keywords: overrides.keywords ?? [],
    entities: overrides.entities ?? [],
    sections: overrides.sections ?? makeSections('Test event summary.', headline),
    connectedEventIds: overrides.connectedEventIds ?? [],
    updates: overrides.updates ?? [],
    origin: overrides.origin ?? 'live-sweep',
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    sourceProviderIds: overrides.sourceProviderIds ?? ['rss-ft'],
  };
}

function makeLiveMarketContext(): MarketContextSnapshot {
  return {
    fx: [
      { pair: 'EUR/USD', rate: 1.055, referenceDate: '2026-12-08' },
      { pair: 'USD/JPY', rate: 150.2, referenceDate: '2026-12-08' },
    ],
    crypto: [
      { symbol: 'BTC', name: 'Bitcoin', priceUsd: 98500, change24hPct: 2.1, source: 'CoinGecko' },
      { symbol: 'ETH', name: 'Ethereum', priceUsd: 3850, change24hPct: 1.4, source: 'CoinGecko' },
    ],
    equities: [
      { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 21500, change24hPct: 0.65, change7dPct: 1.8, source: 'Yahoo Finance' },
      { symbol: 'SPX', name: 'S&P 500', priceUsd: 6080, change24hPct: 0.32, change7dPct: 1.1, source: 'Yahoo Finance' },
      { symbol: 'US10Y', name: 'US 10Y Yield', priceUsd: 4.18, change24hPct: 0.04, source: 'Yahoo Finance' },
      { symbol: 'DXY', name: 'US Dollar Index', priceUsd: 106.1, change24hPct: 0.15, source: 'Yahoo Finance' },
      { symbol: 'VIX', name: 'CBOE VIX', priceUsd: 23.26, change24hPct: 7.34, source: 'Yahoo Finance' },
    ],
    commodities: [
      { symbol: 'BRENT', name: 'Brent Crude', priceUsd: 72.4, change24hPct: -0.8, change7dPct: -1.5, unit: 'bbl', source: 'Yahoo Finance' },
    ],
    sentiment: null,
    updatedAt: '2026-12-08T05:30:00.000Z',
    providerStatus: {
      fx: 'Live',
      crypto: 'Live',
      equities: 'Live',
      commodities: 'Live',
      sentiment: 'Idle',
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Nevis false-positive relevance vs genuine institutional crypto relevance
// ---------------------------------------------------------------------------
test('Wave 1: Nevis libertarian enclave article is filtered out while genuine digital-asset catalysts qualify', () => {
  const nevisHeadline = "Caribbean island 'ignored' critical report on law enabling libertarian enclave";
  const nevisCorpus =
    `${nevisHeadline}. ` +
    'Government of Nevis advanced legislation backed by early Bitcoin investor Olivier Janssens for a private coastal luxury property development and special zone.';

  assert.equal(hasDigitalAssetMarketStructureContext(nevisCorpus), false);
  assert.equal(hasFinanceMacroRelevance(nevisCorpus), false);

  const nevisEvent = makeEvent({
    id: 'evt-nevis',
    accessionCode: 'GA-20261208-FTMTQ1',
    headline: nevisHeadline,
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'crypto',
    globalSignificance: 54,
    keywords: ['bitcoin'],
    // Simulate synthetic BTC entity tag that previously caused bitcoin + btc double-counting
    entities: ['BTC'],
    sections: makeSections(nevisCorpus, nevisHeadline),
  });

  const rel = scorePersonalRelevance(nevisEvent, USER_MARKETS.priorities);
  // Must NOT double-count bitcoin + btc aliases or score 69/100
  assert.ok(rel.score < 40, `Expected Nevis relevance < 40, got ${rel.score} (${rel.matchedKeywords.join(', ')})`);
  assert.ok(
    !(rel.matchedKeywords.includes('bitcoin') && rel.matchedKeywords.includes('btc')),
    'Must not double-count canonical synonyms bitcoin and btc'
  );

  const assessment = assessAttentionWorthyDevelopment({ event: nevisEvent, profile: USER_MARKETS });
  assert.notEqual(assessment.matchedPrioritySlot, 1, 'Nevis must not qualify as direct digital-assets stake');
  assert.doesNotMatch(
    `${assessment.analyticalPossibilities.join(' ')} ${assessment.transmissionChannels.join(' ')}`,
    /institutional custody|ETF flows|stablecoin settlement/i,
    'Must not emit evidence-free custody/ETF/stablecoin boilerplate'
  );

  const dist = evaluateDistributionPolicy([nevisEvent], USER_MARKETS, '2026-12-08');
  assert.equal(dist.evaluations[nevisEvent.id].deliveryLane, 'suppressed', 'Nevis article must be suppressed for user_markets');

  // Positive regressions: genuine digital-asset market-structure developments MUST still qualify
  const genuineCases = [
    {
      name: 'Spot Bitcoin ETF outflows + SEC filing',
      headline: 'Spot Bitcoin ETFs record $1.4B single-day net outflows as SEC reviews custody amendment',
      summary: 'Institutional spot Bitcoin ETF redemptions accelerated alongside SEC custody framework review.',
      keywords: ['bitcoin', 'etf', 'sec'],
    },
    {
      name: 'Institutional digital-asset custody bank authorization',
      headline: 'OCC grants federal charter for institutional Bitcoin custody and stablecoin settlement bank',
      summary: 'Regulators approved qualified institutional digital-asset custody and regulated USD stablecoin settlement infrastructure.',
      keywords: ['bitcoin', 'custody', 'stablecoin'],
    },
    {
      name: 'Major crypto exchange liquidity freeze',
      headline: 'Major crypto exchange halts Bitcoin and Ethereum withdrawals amid $900M liquidation cascade',
      summary: 'Derivatives exchange suspended BTC and ETH withdrawals after margin liquidation shock.',
      keywords: ['bitcoin', 'ethereum', 'exchange'],
    },
  ];

  for (const gc of genuineCases) {
    const corpus = `${gc.headline} ${gc.summary}`;
    assert.equal(hasDigitalAssetMarketStructureContext(corpus), true, `Expected market-structure match for ${gc.name}`);
    assert.equal(hasFinanceMacroRelevance(corpus), true, `Expected finance/macro relevance for ${gc.name}`);

    const ev = makeEvent({
      id: `evt-genuine-${gc.name}`,
      headline: gc.headline,
      globalSignificance: 78,
      corroborationScore: 45,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: gc.keywords,
      entities: ['BTC'],
      sources: [
        makeSource({ title: gc.headline, publisher: 'Reuters' }),
        makeSource({ title: gc.headline, publisher: 'Bloomberg' }),
      ],
      sections: makeSections(gc.summary, gc.headline),
    });
    const genuineRel = scorePersonalRelevance(ev, USER_MARKETS.priorities);
    assert.ok(genuineRel.score >= 55, `Expected genuine case "${gc.name}" relevance >= 55, got ${genuineRel.score}`);
    const genuineDist = evaluateDistributionPolicy([ev], USER_MARKETS, '2026-12-08');
    assert.notEqual(
      genuineDist.evaluations[ev.id].deliveryLane,
      'suppressed',
      `Genuine digital-asset catalyst "${gc.name}" must remain eligible for delivery`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. Negated / absence SEC registration clause
// ---------------------------------------------------------------------------
test('Wave 1: Negated SEC bypass clauses do not trigger false SEC keyword matches', () => {
  const headline = 'Pakistan returns to global debt market with $1bn sovereign Eurobond';
  const dawnEvent = makeEvent({
    id: 'evt-dawn-bond',
    accessionCode: 'GA-20261208-DAW3Y1',
    headline,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    globalSignificance: 66,
    keywords: ['sovereign bond', 'yield'],
    sections: makeSections(
      'Pakistan priced a $1bn Eurobond under the 144A-Reg S framework, which bypasses lengthy US SEC registration and targets offshore institutional buyers.',
      headline
    ),
  });

  const rel = scorePersonalRelevance(dawnEvent, USER_MARKETS.priorities);
  assert.equal(
    rel.matchedKeywords.includes('sec'),
    false,
    `Negated SEC bypass clause must not match "sec": matched [${rel.matchedKeywords.join(', ')}]`
  );

  const secHeadline = 'US SEC issues formal enforcement order on major US tech accounting disclosures ahead of FOMC';
  const realSecEvent = makeEvent({
    id: 'evt-real-sec',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    headline: secHeadline,
    keywords: ['sec', 'us tech', 'fomc'],
    sections: makeSections(
      'The US SEC issued an official enforcement order tightening US tech issuer disclosure standards.',
      secHeadline
    ),
  });
  const realRel = scorePersonalRelevance(realSecEvent, USER_MARKETS.priorities);
  assert.equal(realRel.matchedKeywords.includes('sec'), true, 'Genuine SEC ruling must still match "sec"');
});

// ---------------------------------------------------------------------------
// 3. Event-specific ripple & domino causality
// ---------------------------------------------------------------------------
test('Wave 2: Nevis generates zero crypto->equities->credit or stablecoin ripples; genuine shocks distinguish theoretical vs evidenced dominoes', () => {
  const userSectors = [...getProfileSectors(USER_MARKETS), PERSONA_SECTORS.us_tech];

  const nevisHeadline = "Caribbean island 'ignored' critical report on law enabling libertarian enclave";
  const nevisEvent = makeEvent({
    id: 'evt-nevis-ripple',
    accessionCode: 'GA-20261208-FTMTQ1',
    headline: nevisHeadline,
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'crypto',
    keywords: ['bitcoin'],
    sections: makeSections(
      'Nevis governance dispute over private coastal property legislation backed by a Bitcoin investor.',
      nevisHeadline
    ),
  });

  const nevisRipples = analyzeRipples(nevisEvent, userSectors, 3);
  assert.equal(
    nevisRipples.some((r) => r.path.includes('equities') || r.path.includes('credit')),
    false,
    `Nevis must not generate crypto->equities->credit ripple: ${JSON.stringify(nevisRipples)}`
  );
  assert.equal(
    nevisRipples.some((r) => /stablecoin/i.test(r.mechanism)),
    false,
    'Nevis must not generate unsupported stablecoin reserve-flow claims'
  );

  // Genuine crypto ETF / liquidation shock generates event-specific crypto -> equities ripple
  const shockHeadline = 'Major crypto exchange halts withdrawals amid $2B Bitcoin ETF outflows and margin liquidations';
  const shockEvent = makeEvent({
    id: 'evt-crypto-shock',
    accessionCode: 'GA-20261208-SHK001',
    headline: shockHeadline,
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'crypto',
    globalSignificance: 84,
    corroborationScore: 8,
    verificationLevel: VerificationLevel.DEVELOPING,
    keywords: ['bitcoin', 'etf', 'outflow', 'exchange', 'liquidation'],
    sources: [makeSource({ publisher: 'Financial Times', title: 'Crypto exchange halts withdrawals' })],
    sections: makeSections(
      'Exchange liquidity freeze triggered $2B Bitcoin ETF outflows and forced margin liquidations across crypto venues.',
      shockHeadline
    ),
  });

  const shockRipples = analyzeRipples(shockEvent, userSectors, 3);
  const cryptoToCredit = shockRipples.find(
    (r) => r.path[0] === 'crypto' && r.path.includes('equities') && r.path.includes('credit')
  );
  assert.ok(cryptoToCredit, 'Genuine crypto ETF outflow / exchange liquidation shock must unlock crypto -> equities -> credit');
  // Sub-0.45 static 2-hop path must NOT be promoted into a Domino card
  const distShock = evaluateDistributionPolicy([shockEvent], USER_MARKETS, '2026-12-08');
  const wpShock = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distShock,
    poolEvents: [shockEvent],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  assert.equal(
    wpShock.interactions.filter((i) => i.kind === 'domino').length,
    0,
    'Sub-0.45 static 2-hop path must not be promoted into a Domino card'
  );

  // High-confidence (>=0.45) multi-hop macro shock differentiates theoretical_channel (unverified) vs evidenced_domino (corroborated)
  const macroShockHeadline = 'Federal Reserve signals emergency rate hike as dollar and yen carry unwind hits Nasdaq equities';
  const unverifiedMacro = makeEvent({
    id: 'evt-macro-shock-unver',
    accessionCode: 'GA-20261208-MSH001',
    headline: macroShockHeadline,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    globalSignificance: 84,
    corroborationScore: 8,
    verificationLevel: VerificationLevel.DEVELOPING,
    keywords: ['fed', 'fomc', 'dollar', 'yen', 'nasdaq', 'rate hike'],
    sources: [makeSource({ publisher: 'Financial Times', title: macroShockHeadline })],
    sections: makeSections(
      'Federal Reserve policymakers warned of emergency rate tightening, triggering sharp dollar and yen carry-trade repricing across Nasdaq equities.',
      macroShockHeadline
    ),
  });
  const distUnverified = evaluateDistributionPolicy([unverifiedMacro], USER_MARKETS, '2026-12-08');
  const wpUnverified = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distUnverified,
    poolEvents: [unverifiedMacro],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  const unverifiedDomino = wpUnverified.interactions.find((i) => i.kind === 'domino');
  assert.ok(unverifiedDomino, 'Expected >=0.45 macro rates->fx->equities domino card');
  assert.equal(unverifiedDomino.relationshipCertainty, 'theoretical_channel');
  assert.match(unverifiedDomino.mechanism, /theoretical|unverified/i);

  // Corroborated macro shock WITH an observed connected follow-on event -> evidenced_domino
  const followOnHeadline = 'Global crypto and Nasdaq liquidity tightens following Federal Reserve emergency rate tightening';
  const followOnEvent = makeEvent({
    id: 'evt-macro-followon',
    accessionCode: 'GA-20261208-MSH003',
    headline: followOnHeadline,
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'crypto',
    timestamp: '2026-12-08T04:00:00Z',
    globalSignificance: 82,
    corroborationScore: 60,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: ['bitcoin', 'etf', 'liquidity', 'nasdaq', 'fed'],
    connectedEventIds: ['evt-macro-shock-corr'],
    sources: [
      makeSource({ title: followOnHeadline, publisher: 'Reuters' }),
      makeSource({ title: 'Carry unwind hits BTC ETF liquidity', publisher: 'Bloomberg' }),
    ],
    sections: makeSections(
      'Following the Federal Reserve emergency tightening, spot Bitcoin ETF and Nasdaq liquidity contracted sharply.',
      followOnHeadline
    ),
  });
  const corroboratedMacro = makeEvent({
    ...unverifiedMacro,
    id: 'evt-macro-shock-corr',
    accessionCode: 'GA-20261208-MSH002',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    corroborationScore: 68,
    connectedEventIds: ['evt-macro-followon'],
    sources: [
      makeSource({
        title: 'Federal Reserve FOMC Official Emergency Statement',
        publisher: 'Federal Reserve',
        tier: 'Primary Official',
        provenanceRole: 'original_primary_disclosure',
      }),
      makeSource({ title: 'Bloomberg confirms dollar/yen carry unwind', publisher: 'Bloomberg' }),
    ],
  });
  const distVerified = evaluateDistributionPolicy([corroboratedMacro, followOnEvent], USER_MARKETS, '2026-12-08');
  const wpVerified = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distVerified,
    poolEvents: [corroboratedMacro, followOnEvent],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  const verifiedDomino = wpVerified.interactions.find((i) => i.kind === 'domino');
  assert.ok(verifiedDomino, 'Expected corroborated macro domino card');
  assert.equal(verifiedDomino.relationshipCertainty, 'evidenced_domino');
});

// ---------------------------------------------------------------------------
// 4. Unpolarized 'watch' vs genuine 'two_sided' / 'offsetting_tension'
// ---------------------------------------------------------------------------
test('Wave 3: Unpolarized watch items classify as active_monitoring (not offsetting_tension) with zero bullet duplication', () => {
  const watchH1 = 'Federal Reserve officials schedule policy framework review ahead of FOMC meeting';
  const watchH2 = 'ECB governing council schedules annual policy framework seminar in Frankfurt';
  const watchEvents: CentralPoolEvent[] = [
    makeEvent({
      id: 'evt-watch-1',
      accessionCode: 'GA-20261208-WCH001',
      headline: watchH1,
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      canonicalDomain: 'macro_rates',
      globalSignificance: 74,
      corroborationScore: 42,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['fed', 'fomc', 'treasury'],
      sources: [
        makeSource({ title: 'Fed sets framework review', publisher: 'Reuters' }),
        makeSource({ title: 'FOMC policy agenda published', publisher: 'CNBC' }),
      ],
      sections: makeSections(
        'Federal Reserve officials announced agenda topics for upcoming FOMC policy framework discussions.',
        watchH1
      ),
    }),
    makeEvent({
      id: 'evt-watch-2',
      accessionCode: 'GA-20261208-WCH002',
      headline: watchH2,
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      canonicalDomain: 'macro_rates',
      globalSignificance: 72,
      corroborationScore: 42,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['ecb', 'rates'],
      sources: [
        makeSource({ title: 'ECB sets framework seminar', publisher: 'Financial Times' }),
        makeSource({ title: 'ECB council publishes annual agenda', publisher: 'Reuters' }),
      ],
      sections: makeSections(
        'ECB officials published the schedule for their annual monetary framework seminar in Frankfurt.',
        watchH2
      ),
    }),
  ];

  const distWatch = evaluateDistributionPolicy(watchEvents, USER_MARKETS, '2026-12-08');
  const wpWatch = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distWatch,
    poolEvents: watchEvents,
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });

  // Stake 2 (US Equities / FOMC / Rates) must NOT be falsely labelled offsetting_tension
  const stake2 = wpWatch.matrixRows.find((r) => r.slot === 2)!;
  assert.notEqual(stake2.netPattern, 'offsetting_tension', 'Unpolarized watch items must not become offsetting_tension');
  assert.equal(stake2.cells.some((c) => c.force === 'two_sided'), false, 'Unpolarized cells must be watch, never two_sided');
  assert.equal(
    wpWatch.interactions.some((i) => i.kind === 'offsetting' && i.stakeSlot === 2),
    false,
    'Must not emit offsetting interaction card for watch-only rows'
  );
  // Zero duplicate bullets across stabilizingFactors and pressureFactors
  assert.equal(stake2.stabilizingFactors.length, 0);
  assert.equal(stake2.pressureFactors.length, 0);
  // Watch-only column must NOT set fourAxisAssessment.transmission.credible = true
  for (const col of wpWatch.events) {
    assert.equal(col.fourAxisAssessment.transmission.credible, false, 'Unpolarized watch event must not set txCredible = true');
  }

  // Genuine opposing directional mechanisms MUST still classify as offsetting_tension
  const oppH1 = 'Federal Reserve warns of inflation surge and signals tighter rate hike path';
  const oppH2 = 'US Treasury announces liquidity buyback easing and Nvidia semiconductor earnings surge';
  const opposingEvents: CentralPoolEvent[] = [
    makeEvent({
      id: 'evt-opp-press',
      accessionCode: 'GA-20261208-OPP001',
      headline: oppH1,
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      canonicalDomain: 'macro_rates',
      globalSignificance: 84,
      corroborationScore: 55,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['fed', 'fomc', 'rate hike', 'inflation'],
      sources: [
        makeSource({ title: 'Fed signals tighter rate hike path', publisher: 'Reuters' }),
        makeSource({ title: 'FOMC flags inflation surge', publisher: 'Bloomberg' }),
      ],
      sections: makeSections(
        'Federal Reserve policymakers flagged renewed inflation risk and signaled tighter rate hikes.',
        oppH1
      ),
    }),
    makeEvent({
      id: 'evt-opp-supp',
      accessionCode: 'GA-20261208-OPP002',
      headline: oppH2,
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      canonicalDomain: 'equities',
      globalSignificance: 82,
      corroborationScore: 55,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['treasury', 'semiconductor', 'nvidia', 'nasdaq'],
      sources: [
        makeSource({ title: 'Treasury expands buyback easing', publisher: 'Reuters' }),
        makeSource({ title: 'Nvidia earnings beat drives Nasdaq rally', publisher: 'CNBC' }),
      ],
      sections: makeSections(
        'US Treasury expanded liquidity buyback relief while Nvidia semiconductor revenue beat drove Nasdaq rally.',
        oppH2
      ),
    }),
  ];

  const distOpp = evaluateDistributionPolicy(opposingEvents, USER_MARKETS, '2026-12-08');
  const wpOpposing = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distOpp,
    poolEvents: opposingEvents,
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  const stake2Opp = wpOpposing.matrixRows.find((r) => r.slot === 2)!;
  assert.equal(stake2Opp.netPattern, 'offsetting_tension', 'Genuine opposing pressure + supportive catalysts must classify as offsetting_tension');
  assert.ok(wpOpposing.interactions.some((i) => i.kind === 'offsetting' && i.stakeSlot === 2));
});

// ---------------------------------------------------------------------------
// 5. ECB-to-G20 cross-stake leakage & per-event ripple scoping
// ---------------------------------------------------------------------------
test('Wave 3: ECB rates/bond event does not leak into G20 Geopolitics/Trade/Shipping stake and ripples are event-scoped', () => {
  assert.deepEqual(PERSONA_SECTORS.g20_geopolitics.rippleDomains, ['trade', 'shipping', 'geopolitics']);

  const ecbH = 'ECB warns of Eurozone sovereign bond market turmoil and yield volatility';
  const ecbEvent = makeEvent({
    id: 'evt-ecb-bonds',
    accessionCode: 'GA-20261207-FTMBW2',
    headline: ecbH,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    globalSignificance: 78,
    corroborationScore: 42,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: ['ecb', 'bond', 'yield', 'rates'],
    sources: [
      makeSource({ title: 'ECB warns of bond market turmoil', publisher: 'Financial Times' }),
      makeSource({ title: 'Eurozone sovereign spreads widen', publisher: 'Reuters' }),
    ],
    sections: makeSections(
      'ECB officials warned that Eurozone sovereign bond spreads and rate volatility could tighten financial conditions.',
      ecbH
    ),
  });

  const shipH = 'G20 trade ministers warn of Red Sea shipping disruption and container tariff escalation';
  const shippingEvent = makeEvent({
    id: 'evt-red-sea-ship',
    accessionCode: 'GA-20261208-SHP001',
    headline: shipH,
    domain: IntelligenceDomain.GEOPOLITICS,
    canonicalDomain: 'geopolitics',
    globalSignificance: 82,
    corroborationScore: 55,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: ['g20', 'shipping', 'tariff', 'trade'],
    sources: [
      makeSource({ title: 'G20 warns on Red Sea shipping', publisher: 'Reuters' }),
      makeSource({ title: 'Container tariffs escalate across G20 lanes', publisher: 'Bloomberg' }),
    ],
    sections: makeSections(
      'G20 trade and shipping authorities reported severe Red Sea corridor disruption and retaliatory tariffs.',
      shipH
    ),
  });

  const dist = evaluateDistributionPolicy([ecbEvent, shippingEvent], USER_MARKETS, '2026-12-08');
  const wp = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: dist,
    poolEvents: [ecbEvent, shippingEvent],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });

  const stake3 = wp.matrixRows.find((r) => r.slot === 3)!; // G20 Geopolitics, Trade & Shipping Corridors
  const ecbOnStake3 = stake3.cells.find((c) => c.accessionCode === 'GA-20261207-FTMBW2');
  const shipOnStake3 = stake3.cells.find((c) => c.accessionCode === 'GA-20261208-SHP001');
  assert.ok(shipOnStake3 && shipOnStake3.force !== 'neutral', 'G20 shipping event must map to Stake 3');
  if (ecbOnStake3) {
    assert.equal(
      ecbOnStake3.force,
      'neutral',
      `ECB bond event must NOT leak onto G20 Trade/Shipping Stake 3 (got ${ecbOnStake3.force}: ${ecbOnStake3.mechanismLabel})`
    );
  }
});

// ---------------------------------------------------------------------------
// 6. Honest provenance, corroboration & same-publisher repetition (Wave 4)
// ---------------------------------------------------------------------------
test('Wave 4: Single-source wire and same-publisher repeats stay Developing Verification; neutralityScore preserved without forced symmetry', () => {
  const singleFt = calculateCorroborationScore(
    [makeSource({ title: 'Single FT report', publisher: 'Financial Times' })],
    1
  );
  assert.equal(singleFt.score, 8);
  assert.equal(singleFt.originalDisclosures, 0);
  assert.equal(singleFt.independentConfirmations, 0);
  assert.match(singleFt.summary, /single-publisher wire report/i);
  assert.doesNotMatch(singleFt.summary, /same-disclosure corroboration/i);
  assert.equal(deriveVerificationLevel(singleFt), VerificationLevel.DEVELOPING);

  // Same-publisher repeat wire item must NOT earn independent confirmation points
  const repeatedFt = calculateCorroborationScore(
    [
      makeSource({ title: 'FT initial dispatch', publisher: 'Financial Times' }),
      makeSource({ title: 'FT follow-up wire repeat', publisher: 'Financial Times' }),
    ],
    2
  );
  assert.equal(repeatedFt.independentConfirmations, 0);
  assert.equal(repeatedFt.syndicatedOrRepeated, 1);
  assert.equal(deriveVerificationLevel(repeatedFt), VerificationLevel.DEVELOPING);

  // Two distinct independent publishers corroborate
  const independentTwo = calculateCorroborationScore(
    [
      makeSource({ title: 'FT report on central bank policy', publisher: 'Financial Times' }),
      makeSource({ title: 'Reuters report on Eurozone bond stress', publisher: 'Reuters' }),
    ],
    2
  );
  assert.equal(independentTwo.distinctPublishers, 2);
  assert.equal(deriveVerificationLevel(independentTwo), VerificationLevel.CORROBORATED);

  // Primary official disclosure -> Primary Official
  const official = calculateCorroborationScore(
    [
      makeSource({
        title: 'Federal Reserve FOMC Official Policy Statement',
        publisher: 'Federal Reserve',
        tier: 'Primary Official',
        provenanceRole: 'original_primary_disclosure',
      }),
    ],
    1
  );
  assert.equal(deriveVerificationLevel(official), VerificationLevel.PRIMARY_OFFICIAL);

  // Decision B: neutralityScore retained in JSON & genuinely one-sided pressure session passes without forced symmetry
  const p1H = 'Federal Reserve signals emergency rate hike amid core inflation spike';
  const p2H = 'US imposes sweeping semiconductor export ban hitting Nvidia and Nasdaq chipmakers';
  const twoPressure = [
    makeEvent({
      id: 'evt-p1',
      accessionCode: 'GA-20261208-PR0001',
      headline: p1H,
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      canonicalDomain: 'macro_rates',
      globalSignificance: 84,
      corroborationScore: 55,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['fed', 'fomc', 'rate hike', 'inflation'],
      sources: [
        makeSource({ title: 'Fed signals hike', publisher: 'Reuters' }),
        makeSource({ title: 'Core inflation spikes', publisher: 'Bloomberg' }),
      ],
      sections: makeSections('Federal Reserve signaled an emergency rate hike as core inflation surged.', p1H),
    }),
    makeEvent({
      id: 'evt-p2',
      accessionCode: 'GA-20261208-PR0002',
      headline: p2H,
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      canonicalDomain: 'equities',
      globalSignificance: 86,
      corroborationScore: 55,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['semiconductor', 'nvidia', 'nasdaq', 'export'],
      sources: [
        makeSource({ title: 'US semiconductor export ban', publisher: 'Reuters' }),
        makeSource({ title: 'Chipmakers face export curbs', publisher: 'Financial Times' }),
      ],
      sections: makeSections(
        'New semiconductor export curbs hit Nvidia and Nasdaq chipmakers with acute supply restriction pressure.',
        p2H
      ),
    }),
  ];
  const distOneSided = evaluateDistributionPolicy(twoPressure, USER_MARKETS, '2026-12-08');
  const wpOneSided = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: distOneSided,
    poolEvents: twoPressure,
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  assert.equal(typeof wpOneSided.neutralityAudit.neutralityScore, 'number');
  assert.equal(wpOneSided.neutralityAudit.passed, true, 'Genuinely one-sided factual session must pass without forced symmetry');
});

// ---------------------------------------------------------------------------
// 7. Transactional, idempotent, audit-logged verification_level migration
// ---------------------------------------------------------------------------
test('Wave 4 / Decision A: reconcileVerificationLevelsMigration corrects drifted rows, preserves history, rolls back on error, and is idempotent', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-mig-test-'));
  const dbPath = path.join(tmpDir, 'test-bible.db');
  const db = new GuardianAngelDatabase(dbPath);
  try {
    const rawDossier = JSON.stringify(
      makeSections(
        'Historical single-source report with uncaptured market tape.',
        'Pakistan returns to global debt market'
      )
    );
    const rawSources = JSON.stringify([
      makeSource({ title: 'Pakistan returns to global debt market', publisher: 'Dawn', tier: 'Institutional Wire' }),
    ]);

    // Insert a drifted historical record directly (simulating pre-fix production SQLite row)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawSqlite = (db as any).db;
    rawSqlite
      .prepare(
        `INSERT INTO canonical_events (
          accession_id, cluster_fingerprint, event_id, cluster_id, headline,
          ui_domain, domain, region, event_class, verification_level,
          processing_tier, authority_tier, corroboration_score, systemic_severity,
          cross_domain_contagion, critical_override, deduplicated_count, origin,
          keywords_json, entities_json, sources_json, source_providers_json,
          connected_ids_json, dossier_json, date_key, first_seen_at, last_updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'GA-20261208-DAW3Y1',
        'fp-dawn-hist',
        'evt-dawn-hist',
        'cl-dawn-hist',
        'Pakistan returns to global debt market',
        IntelligenceDomain.GLOBAL_ECONOMICS,
        'macro_rates',
        'Pakistan',
        'structural_shift',
        VerificationLevel.CORROBORATED, // intentionally drifted for single-source corr=8!
        'Direct Verified Wire',
        2,
        8,
        68,
        0,
        0,
        1,
        'live-sweep',
        '["bond"]',
        '[]',
        rawSources,
        '["rss-dawn"]',
        '[]',
        rawDossier,
        '2026-12-08',
        '2026-12-08T01:05:00Z',
        '2026-12-08T01:05:00Z'
      );

    // 7a. Transactional rollback check
    assert.throws(() => {
      db.reconcileVerificationLevelsMigration('v2_rollback_test', () => {
        throw new Error('Simulated mid-migration failure');
      });
    }, /Simulated mid-migration failure/);

    const afterRollback = rawSqlite
      .prepare('SELECT verification_level FROM canonical_events WHERE accession_id = ?')
      .get('GA-20261208-DAW3Y1') as { verification_level: string };
    assert.equal(afterRollback.verification_level, VerificationLevel.CORROBORATED, 'Failed migration must roll back cleanly');
    assert.equal(
      db.getVerificationMigrationLogs(50).filter((l) => l.migrationVersion === 'v2_rollback_test').length,
      0,
      'Rollback must leave zero audit log entries'
    );

    // 7b. Successful migration run
    const firstRun = db.reconcileVerificationLevelsMigration('v2_test_run');
    const dawnChange = firstRun.changes.find((c) => c.accessionId === 'GA-20261208-DAW3Y1');
    assert.ok(dawnChange, 'Expected GA-20261208-DAW3Y1 to be reconciled');
    assert.equal(dawnChange.previousValue, VerificationLevel.CORROBORATED);
    assert.equal(dawnChange.correctedValue, VerificationLevel.DEVELOPING);

    const rowAfter = rawSqlite
      .prepare(
        'SELECT headline, verification_level, corroboration_score, sources_json, dossier_json FROM canonical_events WHERE accession_id = ?'
      )
      .get('GA-20261208-DAW3Y1') as Record<string, unknown>;
    assert.equal(rowAfter.verification_level, VerificationLevel.DEVELOPING);
    assert.equal(rowAfter.headline, 'Pakistan returns to global debt market');
    assert.equal(rowAfter.corroboration_score, 8);
    assert.equal(rowAfter.sources_json, rawSources, 'Historical sources_json must remain untouched');
    assert.equal(rowAfter.dossier_json, rawDossier, 'Historical dossier_json (including null tape) must remain untouched');

    const logs = db.getVerificationMigrationLogs(50).filter((l) => l.accessionId === 'GA-20261208-DAW3Y1');
    assert.equal(logs.length, 1);
    assert.equal(logs[0].previousValue, VerificationLevel.CORROBORATED);
    assert.equal(logs[0].correctedValue, VerificationLevel.DEVELOPING);
    assert.equal(logs[0].migrationVersion, 'v2_test_run');
    assert.ok(logs[0].migratedAt.length > 10);

    // 7c. Idempotency check on second run
    const secondRun = db.reconcileVerificationLevelsMigration('v2_test_run');
    assert.equal(secondRun.corrected, 0, 'Second migration run must be a strict no-op (idempotent)');
    assert.equal(
      db.getVerificationMigrationLogs(50).filter((l) => l.accessionId === 'GA-20261208-DAW3Y1').length,
      1,
      'Second migration run must not append duplicate audit log entries'
    );
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 8. Cold-start market-data capture & quote_meta_json persistence
// ---------------------------------------------------------------------------
test('Wave 5: Market snapshot persists quote_meta_json and scheduler awaits market context before RSS on cold start', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-mkt-test-'));
  const dbPath = path.join(tmpDir, 'test-mkt.db');
  const db = new GuardianAngelDatabase(dbPath);
  try {
    const ctx = makeLiveMarketContext();
    const quoteMeta = extractMarketQuoteMetaMap(ctx);
    assert.ok(quoteMeta.VIX && quoteMeta.VIX.price === 23.26 && quoteMeta.VIX.change1dPct === 7.34);
    assert.ok(quoteMeta.NDX && quoteMeta.NDX.change7dPct === 1.8);

    db.recordMarketSnapshot(
      { VIX: 23.26, NDX: 21500, US10Y: 4.18 },
      'VOLATILITY_SPIKE',
      new Date().toISOString(),
      quoteMeta
    );
    const snapshots = db.getRecentMarketSnapshots(1);
    assert.ok(snapshots.length >= 1);
    const storedMeta = snapshots[0].quoteMeta as Record<string, { price?: number; change1dPct?: number }> | undefined;
    assert.equal(storedMeta?.VIX?.price, 23.26);
    assert.equal(storedMeta?.VIX?.change1dPct, 7.34);

    // Verify cold-start ordering: scheduler awaits market context BEFORE polling RSS when updatedAt is empty
    const callOrder: string[] = [];
    const seenRegimes: Array<{ vix: number | null; nasdaq1d: number | null }> = [];
    const scheduler = new IntelligenceScheduler(db, new DeliveryNotifier(db));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (scheduler as any).marketContext = {
      ...(scheduler as any).marketContext,
      updatedAt: null,
    };

    await scheduler.executeSweep({
      trigger: 'manual',
      includeGemini: false,
      marketPoller: async () => {
        callOrder.push('market');
        return makeLiveMarketContext();
      },
      rssPoller: async (_spec, _reg, _max, _incl, regime) => {
        callOrder.push('rss');
        seenRegimes.push({
          vix: regime?.vix ?? null,
          nasdaq1d: regime?.nasdaq_1d_pct ?? null,
        });
        return [];
      },
    });
    assert.equal(callOrder[0], 'market', `Expected market poll first on cold start, got order: ${callOrder.join(' -> ')}`);
    assert.ok(callOrder.includes('rss'), 'Expected RSS providers to run after market context populated');
    assert.ok(
      seenRegimes.some((r) => r.vix === 23.26 && r.nasdaq1d === 0.65),
      `Expected RSS pollers to receive hydrated ingestion market regime, got ${JSON.stringify(seenRegimes.slice(0, 2))}`
    );
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 9. Yahoo VIX null-bar alignment & provider outlier guard
// ---------------------------------------------------------------------------
test('Wave 5: parseYahooChartHistory aligns null intraday bars to true T-1 close and rejects -48.2% provider outliers', () => {
  // Exact failure geometry from live AWS ^VIX incident:
  // timestamps: T-3, T-2, T-1 (21.67), T0 (null close while regularMarketPrice = 23.26, bogus meta change = -48.2%, chartPreviousClose = 27.19)
  const vixPayload = JSON.stringify({
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: 23.26,
            chartPreviousClose: 27.19,
            regularMarketChangePercent: -48.2,
            regularMarketTime: Math.floor(Date.parse('2026-12-08T05:00:00Z') / 1000),
          },
          timestamp: [
            Math.floor(Date.parse('2026-12-03T21:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-04T21:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-07T21:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-08T05:00:00Z') / 1000),
          ],
          indicators: {
            quote: [{ close: [20.9, 21.1, 21.67, null] }],
          },
        },
      ],
    },
  });

  const parsed = parseYahooChartHistory(vixPayload, false);
  assert.ok(parsed, 'Expected non-null Yahoo chart parse result');
  assert.equal(parsed.price, 23.26);
  assert.equal(parsed.prevClose, 21.67, 'Must select true T-1 completed session close (21.67), not T-2 or 10d chartPreviousClose');
  // (23.26 - 21.67) / 21.67 * 100 = +7.337 -> 7.34%
  assert.equal(parsed.change1dPct, 7.34, `Expected +7.34% (rejecting -48.2% outlier), got ${parsed.change1dPct}`);

  // When all historical closes are null, must NOT fabricate a 1d delta from 10d chartPreviousClose
  const nullOnlyPayload = JSON.stringify({
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: 23.26,
            chartPreviousClose: 27.19,
            regularMarketTime: Math.floor(Date.parse('2026-12-08T05:00:00Z') / 1000),
          },
          timestamp: [Math.floor(Date.parse('2026-12-08T05:00:00Z') / 1000)],
          indicators: { quote: [{ close: [null] }] },
        },
      ],
    },
  });
  const parsedNull = parseYahooChartHistory(nullOnlyPayload, false);
  assert.ok(parsedNull, 'Expected non-null Yahoo chart parse result for spot-only payload');
  assert.equal(parsedNull.price, 23.26);
  assert.equal(parsedNull.change1dPct, null, 'Must never fabricate 1d change from 10d chartPreviousClose');
});

// ---------------------------------------------------------------------------
// 10. Archive delivery-lane preservation & repeat-sweep cooldown provenance
// ---------------------------------------------------------------------------
test('Wave 5: Prior-day archive columns preserve original deliveryLane and repeat-sweep cooldown preserves initialDispatchLane', () => {
  const h = 'Federal Reserve signals patient rate policy ahead of CPI release';
  const priorDayEvent = makeEvent({
    id: 'evt-prior-day',
    accessionCode: 'GA-20261207-CNBH02',
    headline: h,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    dateKey: '2026-12-07',
    timestamp: '2026-12-07T18:00:00Z',
    globalSignificance: 78,
    corroborationScore: 45,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: ['fed', 'fomc', 'cpi', 'rates'],
    sources: [
      makeSource({ title: 'Fed signals patient rate path', publisher: 'CNBC' }),
      makeSource({ title: 'FOMC awaits CPI data', publisher: 'Reuters' }),
    ],
    sections: makeSections(
      'Federal Reserve officials outlined a patient approach to policy rates ahead of CPI data.',
      h
    ),
  });

  // 10a. Repeat-sweep cooldown preserves initialDispatchLane & cooldownSuppressedOnRepeat
  const firstSweep = evaluateDistributionPolicy([priorDayEvent], USER_MARKETS, '2026-12-07');
  const firstLane = firstSweep.evaluations[priorDayEvent.id].deliveryLane;
  assert.ok(firstLane === 'prompt_interrupt' || firstLane === 'at_convenience', `Expected delivered lane, got ${firstLane}`);

  const priorMap = new Map<string, UserDispatchRecord>();
  priorMap.set(priorDayEvent.accessionCode, {
    dispatchId: 'disp-1',
    userId: USER_MARKETS.id,
    accessionId: priorDayEvent.accessionCode,
    clusterId: priorDayEvent.clusterId,
    track: 'direct_stake',
    deliveryLane: firstLane,
    lastNotifiedSeverity: priorDayEvent.globalSignificance,
    alertCount: 1,
    deliveredAt: '2026-12-07T18:05:00Z',
  });

  const repeatSweep = evaluateDistributionPolicy([priorDayEvent], USER_MARKETS, '2026-12-07', priorMap);
  const repeatEval = repeatSweep.evaluations[priorDayEvent.id];
  assert.equal(repeatEval.deliveryLane, 'suppressed');
  assert.equal(repeatEval.cooldownSuppressedOnRepeat, true);
  assert.equal(repeatEval.initialDispatchLane, firstLane);
  assert.match(repeatEval.reason, /already delivered|cooldown/i);

  // 10b. Prior-day archive backfill in Whole-Picture preserves real lane + isPriorDayArchive=true (never 'other')
  const nextDayDist = evaluateDistributionPolicy([priorDayEvent], USER_MARKETS, '2026-12-08', priorMap);
  const wpArchive = buildPortfolioWholePicture({
    profile: USER_MARKETS,
    distribution: nextDayDist,
    poolEvents: [priorDayEvent],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-08T06:00:00Z'),
  });
  const archivedCol = wpArchive.events.find((e) => e.accessionCode === 'GA-20261207-CNBH02');
  assert.ok(archivedCol, 'Prior-day archived dispatch should be included in backfill');
  assert.notEqual(archivedCol.deliveryLane, 'other', 'Archive backfill must not overwrite lane with "other"');
  assert.equal(archivedCol.isPriorDayArchive, true);
});

// ---------------------------------------------------------------------------
// 11. Repeat-sweep RIPPLE_ALERT_GENERATED audit deduplication
// ---------------------------------------------------------------------------
test('Wave 5: getRecordedRippleAuditKeys deduplicates RIPPLE_ALERT_GENERATED audit records across sweeps', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-audit-dedup-'));
  const dbPath = path.join(tmpDir, 'test-audit.db');
  const db = new GuardianAngelDatabase(dbPath);
  try {
    db.seedIfEmpty([]);
    db.ingestCanonicalBatchAtomic([
      makeEvent({
        id: 'evt-audit-99',
        accessionCode: 'GA-20261208-TEST99',
        headline: 'Test ripple audit event',
      }),
    ]);
    db.recordDecisionAuditBatchAtomic([
      {
        auditId: 'aud-ripple-1',
        sweepId: 'sweep-test-1',
        accessionId: 'GA-20261208-TEST99',
        userId: 'user_markets',
        matchedStakes: ['us_tech'],
        deliveryLane: 'suppressed',
        reasonCode: 'RIPPLE_ALERT_GENERATED',
        evaluatedAt: '2026-12-08T05:00:00Z',
      },
    ]);

    const keys = db.getRecordedRippleAuditKeys('user_markets');
    assert.equal(keys.has('GA-20261208-TEST99::us_tech'), true);
    assert.equal(keys.has('GA-20261208-TEST99::g20_geopolitics'), false);

    // Other users remain isolated
    const otherUserKeys = db.getRecordedRippleAuditKeys('user_nasdaq_crude');
    assert.equal(otherUserKeys.size, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 12 & 13. All 14 persona isolation & 2-5 daily delivery cap safeguards
// ---------------------------------------------------------------------------
test('Invariants 9 & 11: All 14 seeded personas remain isolated and enforce 2-5 daily delivery caps', () => {
  assert.equal(SEED_USER_PROFILES.length, 14, 'Expected 14 seeded personas');

  const mixedEvents: CentralPoolEvent[] = Array.from({ length: 8 }, (_, idx) => {
    const h = `Federal Reserve and SEC issue major Nasdaq semiconductor and Bitcoin ETF liquidity rule #${idx + 1}`;
    return makeEvent({
      id: `evt-cap-${idx + 1}`,
      accessionCode: `GA-20261208-CAP00${idx + 1}`,
      clusterId: `cluster-cap-${idx + 1}`,
      clusterFingerprint: `fp-cap-${idx + 1}`,
      headline: h,
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      canonicalDomain: 'equities',
      globalSignificance: 82 + (idx % 5),
      corroborationScore: 55,
      verificationLevel: VerificationLevel.CORROBORATED,
      keywords: ['fed', 'fomc', 'sec', 'bitcoin', 'etf', 'semiconductor', 'nasdaq'],
      sources: [
        makeSource({ title: `Reuters rule #${idx + 1}`, publisher: 'Reuters' }),
        makeSource({ title: `Bloomberg rule #${idx + 1}`, publisher: 'Bloomberg' }),
      ],
      sections: makeSections(
        `Federal Reserve and SEC announced coordinated spot Bitcoin ETF custody and Nasdaq semiconductor liquidity guidance #${idx + 1}.`,
        h
      ),
    });
  });

  // Verify 2-5 daily delivery cap is enforced for user_markets (cap = 5)
  const capDist = evaluateDistributionPolicy(mixedEvents, USER_MARKETS, '2026-12-08');
  const delivered = Object.values(capDist.evaluations).filter(
    (e) => e.deliveryLane === 'prompt_interrupt' || e.deliveryLane === 'at_convenience'
  );
  assert.ok(
    delivered.length >= 2 && delivered.length <= USER_MARKETS.dailyReportCap,
    `Expected delivered count in [2, ${USER_MARKETS.dailyReportCap}], got ${delivered.length}`
  );

  // Verify every persona computes an isolated Whole-Picture matrix with its own userId & stakes
  const seenHashes = new Set<string>();
  for (const persona of SEED_USER_PROFILES) {
    assert.ok(
      persona.dailyReportCap >= 2 && persona.dailyReportCap <= 5,
      `Persona ${persona.id} dailyReportCap ${persona.dailyReportCap} must be in [2, 5]`
    );
    const pDist = evaluateDistributionPolicy(mixedEvents.slice(0, 3), persona, '2026-12-08');
    const wp = buildPortfolioWholePicture({
      profile: persona,
      distribution: pDist,
      poolEvents: mixedEvents.slice(0, 3),
      marketContext: makeLiveMarketContext(),
      nowMs: Date.parse('2026-12-08T06:00:00Z'),
    });
    assert.equal(wp.userId, persona.id);
    assert.equal(wp.matrixRows.length, persona.priorities.length);
    assert.equal(wp.neutralityAudit.passed, true, `Persona ${persona.id} neutrality gate failed`);
    seenHashes.add(wp.queueHash);
  }
  assert.equal(seenHashes.size, 14, 'All 14 personas must produce distinct isolated queueHashes');
});

// ---------------------------------------------------------------------------
// 14. Core Epistemic Requirement & Audit Target 2 (Causal Evidence Chain)
// ---------------------------------------------------------------------------
test('Epistemic & Audit Target 2: BoJ/ECB (GA-2026-1204-01) separates fact, plausible unproven mechanism, missing indicators, and unconfirmed impact', () => {
  const bojEvent = SEED_CENTRAL_POOL.find((e) => e.accessionCode === 'GA-2026-1204-01')!;
  assert.ok(bojEvent, 'Expected canonical GA-2026-1204-01 seed event');

  const chain = buildCausalEvidenceChain({
    event: bojEvent,
    marketConfirmationStatus: 'NO_LIVE_BENCHMARK',
  });

  assert.equal(chain.stages.length, 4);
  assert.equal(chain.stages[0].stage, 'event_fact');
  assert.equal(chain.stages[0].status, 'verified_disclosure');
  assert.equal(chain.stages[1].stage, 'proposed_mechanism');
  assert.equal(chain.stages[1].status, 'plausible_unproven');
  assert.match(chain.stages[1].statusLabel, /Plausible.*Unproven/i);

  assert.equal(chain.stages[2].stage, 'intermediate_observable');
  assert.equal(chain.stages[2].status, 'indicator_missing');
  const missingText = (chain.stages[2].missingIndicators ?? []).join(' | ');
  assert.match(missingText, /FX-hedged yield differential/i);
  assert.match(missingText, /TIC \/ custody repatriation flows/i);
  assert.match(missingText, /cross-currency basis/i);

  assert.equal(chain.stages[3].stage, 'downstream_impact');
  assert.equal(chain.stages[3].status, 'unconfirmed');
  assert.equal(chain.stages[3].statusLabel, 'Unconfirmed');

  // Evaluating distribution against Nasdaq/Crude attaches chain & keeps blind-spot language tentative
  const userNasdaq = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;
  const dist = evaluateDistributionPolicy([bojEvent], userNasdaq, '2026-12-04');
  const briefing = dist.todayDispatches[0];
  assert.ok(briefing?.causalEvidenceChain, 'PersonalizedBriefing must include causalEvidenceChain');
  assert.equal(briefing.causalEvidenceChain?.stages[3].status, 'unconfirmed');
  if (briefing.blindSpotMechanism) {
    assert.match(briefing.blindSpotMechanism, /unconfirmed|plausible|without/i);
  }
});

// ---------------------------------------------------------------------------
// 15. Audit Target 1: False-negative bridge for Fed/AI financial-stability risks
// ---------------------------------------------------------------------------
test('Audit Target 1: Fed official warns about AI financial-stability risks bridges to Markets & Nasdaq/Tech without admitting non-financial noise', () => {
  const fedAiHeadline = 'Fed official warns about AI financial-stability risks';
  const fedAiEvent = makeEvent({
    id: 'evt-fed-ai-stability',
    accessionCode: 'GA-20261216-FEDAI1',
    headline: fedAiHeadline,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    dateKey: '2026-12-16',
    timestamp: '2026-12-16T14:00:00Z',
    globalSignificance: 74,
    corroborationScore: 48,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: [],
    sources: [
      makeSource({
        title: 'Fed official warns about AI financial-stability risks',
        publisher: 'Reuters',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-16T13:50:00Z',
      }),
      makeSource({
        title: 'Remarks on Artificial Intelligence and Financial Stability',
        publisher: 'Federal Reserve',
        tier: 'Primary Official',
        provenanceRole: 'original_primary_disclosure',
        publishedAt: '2026-12-16T13:30:00Z',
      }),
    ],
    sections: makeSections(
      'Fed official warns about AI financial-stability risks.',
      fedAiHeadline
    ),
  });

  assert.equal(
    hasFinanceMacroRelevance(`${fedAiEvent.headline} ${fedAiEvent.sections.event}`),
    true,
    'Hyphenated financial-stability & Fed must satisfy finance/macro gate'
  );

  const userMarkets = SEED_USER_PROFILES.find((p) => p.id === 'user_markets')!;
  const userNasdaq = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;

  const relMarkets = scorePersonalRelevance(fedAiEvent, userMarkets.priorities);
  const relNasdaq = scorePersonalRelevance(fedAiEvent, userNasdaq.priorities);
  assert.ok(relMarkets.score > 0, `Expected non-zero relevance for user_markets, got ${relMarkets.score}`);
  assert.ok(relNasdaq.score > 0, `Expected non-zero relevance for user_nasdaq_crude, got ${relNasdaq.score}`);

  const attNasdaq = assessAttentionWorthyDevelopment({
    event: fedAiEvent,
    profile: userNasdaq,
    relevance: relNasdaq,
  });
  assert.equal(attNasdaq.qualifyingMatch, true);
  assert.equal(attNasdaq.attentionWorthy, true);
  assert.ok(
    attNasdaq.connectionStrength === 'credible_indirect' || attNasdaq.connectionStrength === 'direct',
    `Expected credible_indirect or direct connectionStrength, got ${attNasdaq.connectionStrength}`
  );

  // Guardrail check: Non-financial cultural/celebrity noise remains zero-relevance
  const culturalNoise = makeEvent({
    id: 'evt-cultural-noise',
    accessionCode: 'GA-20261216-CUL001',
    headline: 'Global AI art film festival opens in Nevis with celebrity keynote',
    domain: IntelligenceDomain.GEOPOLITICS,
    canonicalDomain: 'geopolitics',
    keywords: ['ai', 'festival'],
    sections: makeSections('Independent filmmakers gathered in Nevis for an AI cinema showcase.', 'Film festival in Nevis'),
  });
  assert.equal(scorePersonalRelevance(culturalNoise, userNasdaq.priorities).score, 0);
});

// ---------------------------------------------------------------------------
// 16. Audit Target 3: Cross-profile systemic severity override gating
// ---------------------------------------------------------------------------
test('Audit Target 3: Systemic severity override requires corroboration and verified profile bridge without interrupting unrelated profiles', () => {
  // Single-source uncorroborated criticalOverride event must NEVER blast Prompt Interrupt
  const uncorroboratedCritical = makeEvent({
    id: 'evt-uncorr-crit',
    accessionCode: 'GA-20261216-UNCORR',
    headline: 'Unverified report claims Hormuz tanker traffic suspended indefinitely',
    domain: IntelligenceDomain.GEOPOLITICS,
    canonicalDomain: 'geopolitics',
    dateKey: '2026-12-16',
    timestamp: '2026-12-16T10:00:00Z',
    globalSignificance: 94,
    corroborationScore: 8,
    crossDomainContagion: true,
    criticalOverride: true,
    verificationLevel: VerificationLevel.DEVELOPING,
    keywords: ['hormuz', 'tanker', 'crude'],
    sources: [
      makeSource({ title: 'Single wire claim on Hormuz', publisher: 'Regional Wire', tier: 'Institutional Wire' }),
    ],
    sections: makeSections('Single unconfirmed wire claim about Hormuz shipping.', 'Unverified Hormuz claim'),
  });

  const userNasdaq = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;
  const distUncorr = evaluateDistributionPolicy([uncorroboratedCritical], userNasdaq, '2026-12-16');
  assert.notEqual(
    distUncorr.evaluations[uncorroboratedCritical.id].deliveryLane,
    'prompt_interrupt',
    'Uncorroborated critical event must not trigger Prompt Interrupt'
  );

  // Corroborated maritime crude shock must NOT Prompt Interrupt an isolated non-energy/non-macro profile
  const isolatedSoftwareProfile = {
    ...USER_MARKETS,
    id: 'user_isolated_biotech_only',
    dailyReportCap: 3 as const,
    blindSpotAllowance: 1 as const,
    allowCriticalOverride: true,
    priorities: [
      {
        slot: 1 as const,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'FDA Oncology & Clinical Trial Approvals',
        keywords: ['fda', 'oncology', 'clinical trial', 'biotech', 'drug approval'],
        exposureContext: 'Biotech R&D regulatory milestones',
      },
      {
        slot: 2 as const,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Hospital Electronic Health Records SaaS',
        keywords: ['ehr', 'hospital software', 'hipaa', 'medical billing'],
        exposureContext: 'Domestic US healthcare IT software licensing',
      },
      {
        slot: 3 as const,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Medicare Reimbursement Schedules',
        keywords: ['cms', 'medicare', 'reimbursement', 'hospital outpatient'],
        exposureContext: 'US Medicare billing code updates',
      },
    ] as UserProfile['priorities'],
  };

  const corroboratedCrudeShock = makeEvent({
    id: 'evt-corr-crude',
    accessionCode: 'GA-20261216-CRUDE1',
    headline: 'Strait of Hormuz maritime blockade halts VLCC crude tanker loadings',
    domain: IntelligenceDomain.GEOPOLITICS,
    canonicalDomain: 'geopolitics',
    dateKey: '2026-12-16',
    timestamp: '2026-12-16T11:00:00Z',
    globalSignificance: 93,
    corroborationScore: 55,
    crossDomainContagion: false,
    criticalOverride: true,
    verificationLevel: VerificationLevel.CORROBORATED,
    keywords: ['hormuz', 'tanker', 'crude', 'brent'],
    sources: [
      makeSource({ title: 'Hormuz tanker loadings halted', publisher: 'Reuters' }),
      makeSource({ title: 'UKMTO confirms Hormuz closure', publisher: 'UKMTO', tier: 'Primary Official', provenanceRole: 'original_primary_disclosure' }),
    ],
    sections: makeSections('Corroborated Hormuz crude transit halt affecting global tanker loadings.', 'Hormuz crude halt'),
  });

  const distIsolated = evaluateDistributionPolicy([corroboratedCrudeShock], isolatedSoftwareProfile, '2026-12-16');
  assert.notEqual(
    distIsolated.evaluations[corroboratedCrudeShock.id].deliveryLane,
    'prompt_interrupt',
    'Crude maritime shock without cross-domain contagion or healthcare bridge must not blast isolated healthcare profile with Prompt Interrupt'
  );
});

// ---------------------------------------------------------------------------
// 17. Audit Target 4: Historical Dec 4 event vs Live Dec 16 context separation
// ---------------------------------------------------------------------------
test('Audit Target 4: Historical Dec 4 archive carries explicit temporalContext and never backfills into Dec 16 Whole-Picture matrix', () => {
  const bojDec04 = SEED_CENTRAL_POOL.find((e) => e.accessionCode === 'GA-2026-1204-01')!;
  const dec16Live = makeEvent({
    id: 'evt-dec16-live',
    accessionCode: 'GA-20261216-LIVE01',
    headline: 'Federal Reserve holds benchmark rate steady and updates QT pace',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    dateKey: '2026-12-16',
    timestamp: '2026-12-16T19:00:00Z',
    globalSignificance: 84,
    corroborationScore: 60,
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    keywords: ['fed', 'fomc', 'rates', 'qt'],
    sources: [
      makeSource({ title: 'FOMC Statement', publisher: 'Federal Reserve', tier: 'Primary Official', provenanceRole: 'original_primary_disclosure', publishedAt: '2026-12-16T19:00:00Z' }),
      makeSource({ title: 'Fed holds steady on rates', publisher: 'Reuters', publishedAt: '2026-12-16T19:02:00Z' }),
    ],
    sections: makeSections('Federal Reserve maintained policy rates and updated Treasury runoff pace.', 'Fed holds rates steady'),
  });

  const userMarkets = SEED_USER_PROFILES.find((p) => p.id === 'user_markets')!;
  const dist = evaluateDistributionPolicy([bojDec04, dec16Live], userMarkets, '2026-12-16');

  const archivedDec04 = dist.archiveDispatches.find((b) => b.event.accessionCode === 'GA-2026-1204-01');
  assert.ok(archivedDec04, 'GA-2026-1204-01 should sit in archiveDispatches when activeDateKey is 2026-12-16');
  assert.equal(archivedDec04.temporalContext?.eventDateKey, '2026-12-04');
  assert.equal(archivedDec04.temporalContext?.activeDateKey, '2026-12-16');
  assert.equal(archivedDec04.temporalContext?.ageDaysFromActive, 12);
  assert.equal(archivedDec04.temporalContext?.isHistoricalReference, true);

  const wpDec16 = buildPortfolioWholePicture({
    profile: userMarkets,
    distribution: dist,
    poolEvents: [bojDec04, dec16Live],
    marketContext: makeLiveMarketContext(),
    nowMs: Date.parse('2026-12-16T19:30:00Z'),
  });
  assert.equal(
    wpDec16.events.some((col) => col.accessionCode === 'GA-2026-1204-01'),
    false,
    '12-day-old Dec 4 archived event must NOT backfill into Dec 16 Whole-Picture matrix columns'
  );
  assert.ok(
    wpDec16.events.some((col) => col.accessionCode === 'GA-20261216-LIVE01'),
    'Live Dec 16 event should populate Whole-Picture matrix'
  );
});

test('Google-FTC antitrust settlement never triggers systemic financial settlement blind spot', () => {
  const ftcSettlement = makeEvent({
    id: 'evt-ftc-google',
    accessionCode: 'GA-20261216-BREII2',
    headline: 'Google reaches FTC antitrust settlement over privacy practices and market stress claims',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'US',
    keywords: ['google', 'ftc', 'settlement', 'antitrust'],
    globalSignificance: 92,
    verificationLevel: VerificationLevel.CORROBORATED,
    sections: makeSections(
      'Google agreed to an FTC antitrust settlement resolving regulatory privacy litigation.',
      'Google reaches FTC antitrust settlement over privacy practices and market stress claims'
    ),
  });

  const coords = inferEventCoordinates(ftcSettlement);
  assert.equal(coords.crossDomainContagion, false, 'Legal/FTC settlement must not trigger crossDomainContagion');

  const mech = inferSystemicBlindSpotMechanism(ftcSettlement);
  assert.equal(mech, null, 'Legal/FTC settlement must not select Systemic clearing & counterparty liquidity channel');
});

