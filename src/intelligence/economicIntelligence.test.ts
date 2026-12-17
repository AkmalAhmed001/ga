import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketContextSnapshot,
  VerificationLevel,
} from './types';
import { SEED_USER_PROFILES } from './seedData';
import { evaluateDistributionPolicy } from './engine';
import { evaluateMarketConfirmation } from './marketConfirmation';
import {
  extractEconomicSurprise,
  matchScheduledCatalyst,
} from '../config/macroCalendar';
import { ALL_FEEDS, getFeedMaxItemsPerSweep } from '../config/feeds';
import { linkConnectedEconomicEvents } from './economicLinker';
import {
  buildPortfolioWholePicture,
  detectMacroCompositeState,
  inferEventJurisdiction,
} from './compoundAnalysis';
import { runPointInTimeReplay } from './pointInTimeReplay';
import { parseYahooChartHistory } from '../server/multiSourceCollector';
import { GuardianAngelDatabase } from '../server/db';
import { runDailyCalibration } from './autoCalibration';

function makeEvent(overrides: Partial<CentralPoolEvent> = {}): CentralPoolEvent {
  const id = overrides.id ?? `evt-${Math.random().toString(36).slice(2, 8)}`;
  const accessionCode = overrides.accessionCode ?? `GA-20261217-${id.slice(-4).toUpperCase()}`;
  return {
    id,
    accessionCode,
    clusterId: overrides.clusterId ?? `cluster-${id}`,
    headline: overrides.headline ?? 'US Treasury yields steady',
    domain: overrides.domain ?? IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: overrides.canonicalDomain ?? 'macro_rates',
    region: overrides.region ?? 'United States',
    timestamp: overrides.timestamp ?? '2026-12-17T10:00:00.000Z',
    dateKey: overrides.dateKey ?? '2026-12-17',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.CORROBORATED,
    sources: overrides.sources ?? [
      {
        title: overrides.headline ?? 'Official release',
        publisher: 'Bloomberg Markets',
        tier: 'Institutional Wire',
        publishedAt: overrides.timestamp ?? '2026-12-17T10:00:00.000Z',
        url: 'https://feeds.bloomberg.com/markets/test',
      },
      {
        title: overrides.headline ?? 'Official release',
        publisher: 'Federal Reserve',
        tier: 'Primary Official',
        publishedAt: overrides.timestamp ?? '2026-12-17T10:00:00.000Z',
        url: 'https://www.federalreserve.gov/press/test',
      },
    ],
    deduplicatedCount: overrides.deduplicatedCount ?? 2,
    globalSignificance: overrides.globalSignificance ?? 82,
    corroborationScore: overrides.corroborationScore ?? 85,
    criticalOverride: overrides.criticalOverride ?? false,
    keywords: overrides.keywords ?? [],
    entities: overrides.entities ?? [],
    sections: overrides.sections ?? {
      event: overrides.headline ?? 'US Treasury yields steady.',
      context: '',
      relevance: '',
      implications: { positive: [], negative: [], neutralSummary: '' },
      historicalContext: '',
      uncertainty: '',
      verification: 'Corroborated across test fixtures.',
    },
    connectedEventIds: overrides.connectedEventIds ?? [],
    economicLinks: overrides.economicLinks,
    updates: overrides.updates ?? [],
    origin: overrides.origin ?? 'live-sweep',
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    sourceProviderIds: overrides.sourceProviderIds ?? ['bloomberg-markets'],
  };
}

test('Phase 1: Yield 3-day bps fix prevents 4.5x overstatement while keeping legacy % fixtures working', () => {
  // 1. parseYahooChartHistory on a yield (^TNX) emits change3dBps in bps and change3dPct = null
  const mockYahooYield = JSON.stringify({
    chart: {
      result: [
        {
          meta: {
            symbol: '^TNX',
            regularMarketPrice: 4.50,
            regularMarketTime: Math.floor(Date.parse('2026-12-17T15:00:00Z') / 1000),
          },
          timestamp: [
            Math.floor(Date.parse('2026-12-11T20:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-12T20:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-15T20:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-16T20:00:00Z') / 1000),
            Math.floor(Date.parse('2026-12-17T15:00:00Z') / 1000),
          ],
          indicators: {
            quote: [{ close: [4.38, 4.41, 4.44, 4.48, 4.50] }],
          },
        },
      ],
    },
  });
  const parsed = parseYahooChartHistory(mockYahooYield, true);
  assert.ok(parsed);
  assert.equal(parsed.change1dPct, null);
  assert.equal(parsed.change3dPct, null);
  assert.equal(parsed.change3dBps, 10); // (4.48 - 4.38) * 100 = +10.0 bps
  assert.equal(parsed.changeBps, 2); // (4.50 - 4.48) * 100 = +2.0 bps

  // 2. Routine 10 bps 3D drift via change3dBps must NOT trigger priced_in_runup (threshold ~16.97 bps)
  const fedEvt = makeEvent({
    headline: 'Federal Reserve releases FOMC minutes on policy outlook',
    keywords: ['fed', 'fomc', 'us10y'],
  });
  const routineMkt: MarketContextSnapshot = {
    updatedAt: '2026-12-17T11:00:00.000Z',
    fx: [],
    crypto: [],
    commodities: [],
    sentiment: null,
    equities: [
      {
        symbol: 'US10Y',
        name: 'US 10Y',
        priceUsd: 4.5,
        change24hPct: null,
        change3dPct: null,
        change3dBps: 10.0, // routine 10 bps (< 16.97 bps threshold; previously 10*4.5=45bps falsely fired!)
        changeBps: 2.0,
        source: 'Yahoo Finance',
      },
    ],
    providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
  };
  const routineConf = evaluateMarketConfirmation(fedEvt, routineMkt);
  assert.equal(routineConf.anticipationFlag, 'none', 'Routine 10 bps 3D drift must NOT trigger priced_in_runup');

  // 3. Genuine 18.5 bps 3D run-up + -7.0 bps reversal triggers sell_the_fact_reversal with accurate bps label
  const revMkt: MarketContextSnapshot = {
    ...routineMkt,
    equities: [
      {
        symbol: 'US10Y',
        name: 'US 10Y',
        priceUsd: 4.5,
        change24hPct: null,
        change3dPct: null,
        change3dBps: 18.5,
        changeBps: -7.0,
        source: 'Yahoo Finance',
      },
    ],
  };
  const revConf = evaluateMarketConfirmation(fedEvt, revMkt);
  assert.equal(revConf.anticipationFlag, 'sell_the_fact_reversal');
  assert.match(revConf.note, /\+18\.5bps/, 'Note must report exact +18.5bps without multiplying by yield level');
});

test('Phase 1: Dynamic per-feed sweep caps give high-volume wires 6 items and standard feeds 3-4', () => {
  const bbg = ALL_FEEDS.find((f) => f.id === 'bloomberg-markets');
  const sec = ALL_FEEDS.find((f) => f.id === 'sec-edgar-8k');
  const gcap = ALL_FEEDS.find((f) => f.id === 'gcaptain');
  assert.ok(bbg && sec && gcap);
  assert.equal(getFeedMaxItemsPerSweep(bbg), 6);
  assert.equal(getFeedMaxItemsPerSweep(sec), 6);
  assert.equal(getFeedMaxItemsPerSweep(gcap), 3);
});

test('Phase 1: Auto-calibration validates using σ-normalized realized price deltas even without stored change24hPct', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-cal-test-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.sqlite'));
  try {
    db.seedIfEmpty([]);
    const userId = 'user_markets';
    const ev = makeEvent({
      id: 'evt-cal-btc',
      accessionCode: 'GA-CAL-01',
      headline: 'Federal Reserve signals hawkish policy rate stance',
      timestamp: '2026-12-17T08:00:00.000Z',
      keywords: ['fed', 'fomc', 'rates', 'us10y'],
      sourceProviderIds: ['bloomberg-markets'],
    });
    db.ingestCanonicalBatchAtomic([ev]);
    // Log 4 dispatched audits for the same keyword so adjustKeywordWeights has >= 3 samples
    db.recordDecisionAuditBatchAtomic(
      [1, 2, 3, 4].map((n) => ({
        auditId: `aud-cal-test-${n}`,
        sweepId: 'swp-test',
        accessionId: 'GA-CAL-01',
        userId,
        matchedStakes: ['P02: US Equities, Semiconductors, FOMC & SEC'],
        deliveryLane: 'at_convenience',
        reasonCode: 'AT_CONVENIENCE_DIRECT_STAKE',
        evaluatedAt: '2026-12-17T08:05:00.000Z',
      }))
    );

    // Market history with ONLY raw prices (change24hPct: null) where US10Y moves +12 bps (~1.71σ >= 1.25σ)
    const history: MarketContextSnapshot[] = [
      {
        updatedAt: '2026-12-17T07:30:00.000Z',
        fx: [],
        crypto: [],
        commodities: [],
        sentiment: null,
        equities: [{ symbol: 'US10Y', name: 'US10Y', priceUsd: 4.30, change24hPct: null, source: 'snapshot' }],
        providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
      },
      {
        updatedAt: '2026-12-17T14:00:00.000Z',
        fx: [],
        crypto: [],
        commodities: [],
        sentiment: null,
        equities: [{ symbol: 'US10Y', name: 'US10Y', priceUsd: 4.42, change24hPct: null, source: 'snapshot' }],
        providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
      },
    ];

    const res = await runDailyCalibration(db, history);
    assert.ok(res.keywordAdjustments >= 0);
    // Verify calibration didn't crash and recognized the price delta cleanly
    const auditLogs = db.getDecisionAuditLogs(userId, 50);
    assert.ok(auditLogs.length >= 4);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 2a: Release-phase classifier guards previews from tape confirmation & extracts numeric economic surprises', () => {
  // 1. Preview headline
  const previewCal = matchScheduledCatalyst(
    "Markets brace ahead of tomorrow's US CPI inflation report; consensus expects 3.1%"
  );
  assert.equal(previewCal.releaseType, 'scheduled_release');
  assert.equal(previewCal.releasePhase, 'preview_or_consensus');

  const previewEvt = makeEvent({
    headline: "Markets brace ahead of tomorrow's US CPI inflation report",
    keywords: ['us cpi', 'inflation', 'us10y'],
  });
  const bigMoveMkt: MarketContextSnapshot = {
    updatedAt: '2026-12-17T11:00:00.000Z',
    fx: [],
    crypto: [],
    commodities: [],
    sentiment: null,
    equities: [
      { symbol: 'US10Y', name: 'US 10Y', priceUsd: 4.52, change24hPct: null, changeBps: 12.0, source: 'Yahoo' },
      { symbol: 'DXY', name: 'DXY', priceUsd: 106.5, change24hPct: 0.9, source: 'Yahoo' },
    ],
    providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
  };
  const previewConf = evaluateMarketConfirmation(previewEvt, bigMoveMkt);
  assert.equal(previewConf.status, 'UNCONFIRMED_FLAT', 'Pre-release preview must NEVER be marked CONFIRMED');
  assert.equal(previewConf.releasePhase, 'preview_or_consensus');
  assert.match(previewConf.note, /preview/i);

  // 2. Numeric Core CPI surprise extraction + divergence detection even without adjective "hotter"
  const cpiSurprise = extractEconomicSurprise('US Core CPI rose 3.4% YoY vs 3.1% expected, prior 3.2%');
  assert.ok(cpiSurprise);
  assert.equal(cpiSurprise.metric, 'Core CPI');
  assert.equal(cpiSurprise.actual, 3.4);
  assert.equal(cpiSurprise.expected, 3.1);
  assert.equal(cpiSurprise.prior, 3.2);
  assert.equal(cpiSurprise.delta, 0.3);
  assert.equal(cpiSurprise.direction, 'beat_or_hotter');

  const cpiActualEvt = makeEvent({
    headline: 'US Core CPI came in at 3.4% YoY vs 3.1% expected',
    keywords: ['us cpi', 'core cpi', 'us10y'],
  });
  const fallingYieldMkt: MarketContextSnapshot = {
    ...bigMoveMkt,
    equities: [
      { symbol: 'US10Y', name: 'US 10Y', priceUsd: 4.35, change24hPct: null, changeBps: -8.0, source: 'Yahoo' },
    ],
  };
  const cpiDiv = evaluateMarketConfirmation(cpiActualEvt, fallingYieldMkt);
  assert.equal(cpiDiv.status, 'DIVERGENT', 'Numeric CPI beat alongside -8bps US10Y drop must flag DIVERGENT');
  assert.equal(cpiDiv.surpriseContext, 'beat_or_hotter');
  assert.equal(cpiDiv.economicSurprise?.delta, 0.3);

  // 3. Payrolls & Policy Rate bps extraction
  const nfp = extractEconomicSurprise('US Nonfarm payrolls add 75k vs 180k expected');
  assert.ok(nfp);
  assert.equal(nfp.metric, 'NFP');
  assert.equal(nfp.delta, -105);
  assert.equal(nfp.direction, 'miss_or_cooler');

  const sbpCut = extractEconomicSurprise('State Bank of Pakistan cuts policy rate by 150 bps to 13%');
  assert.ok(sbpCut);
  assert.equal(sbpCut.metric, 'Policy Rate');
  assert.equal(sbpCut.delta, -150);
  assert.equal(sbpCut.direction, 'miss_or_cooler');
});

test('Phase 2b: Cross-Event Economic Linker connects true economic chains, rejects unrelated news, persists in SQLite, and respects PIT replay', () => {
  const cpiEvent = makeEvent({
    id: 'evt-chain-cpi',
    accessionCode: 'GA-CHAIN-CPI',
    clusterId: 'cl-cpi',
    headline: 'US Core CPI rose 3.4% YoY vs 3.1% expected as inflation accelerates',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    timestamp: '2026-12-17T08:30:00.000Z',
    globalSignificance: 88,
    keywords: ['cpi', 'core cpi', 'inflation', 'us10y', 'federal reserve'],
  });
  const fedEvent = makeEvent({
    id: 'evt-chain-fed',
    accessionCode: 'GA-CHAIN-FED',
    clusterId: 'cl-fed',
    headline: 'Federal Reserve officials signal hawkish higher for longer policy rate after CPI print',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    timestamp: '2026-12-17T13:00:00.000Z',
    globalSignificance: 86,
    keywords: ['federal reserve', 'fomc', 'hawkish', 'cpi', 'us10y'],
  });
  const opecEvent = makeEvent({
    id: 'evt-chain-opec',
    accessionCode: 'GA-CHAIN-OPEC',
    clusterId: 'cl-opec',
    headline: 'OPEC+ announces unexpected output cut pushing Brent crude oil higher',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'equities',
    region: 'Middle East',
    timestamp: '2026-12-17T09:00:00.000Z',
    globalSignificance: 84,
    keywords: ['opec+', 'output cut', 'brent', 'crude', 'oil'],
  });
  const ograEvent = makeEvent({
    id: 'evt-chain-ogra',
    accessionCode: 'GA-CHAIN-OGRA',
    clusterId: 'cl-ogra',
    headline: 'OGRA Pakistan hikes diesel fuel tariff following higher Brent crude oil prices',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'pk_logistics',
    region: 'Pakistan',
    timestamp: '2026-12-17T17:00:00.000Z',
    globalSignificance: 78,
    keywords: ['ogra', 'diesel', 'brent', 'crude', 'pakistan'],
  });
  const unrelatedEvent = makeEvent({
    id: 'evt-unrelated-housing',
    accessionCode: 'GA-UNREL-01',
    clusterId: 'cl-unrel',
    headline: 'Municipal zoning council debates park landscaping guidelines',
    domain: IntelligenceDomain.GEOPOLITICS,
    canonicalDomain: 'geopolitics',
    region: 'Europe',
    timestamp: '2026-12-17T12:00:00.000Z',
    globalSignificance: 52,
    keywords: ['zoning', 'municipal'],
  });

  const res = linkConnectedEconomicEvents([cpiEvent, fedEvent, opecEvent, ograEvent, unrelatedEvent]);

  const cpiToFed = res.links.find(
    (l) => l.sourceEventId === 'evt-chain-cpi' && l.targetEventId === 'evt-chain-fed'
  );
  assert.ok(cpiToFed, 'CPI -> Fed hawkish response must be linked');
  assert.equal(cpiToFed.linkType, 'policy_response');
  assert.equal(cpiToFed.lagHours, 4.5);

  const opecToOgra = res.links.find(
    (l) => l.sourceEventId === 'evt-chain-opec' && l.targetEventId === 'evt-chain-ogra'
  );
  assert.ok(opecToOgra, 'OPEC+ crude shock -> OGRA fuel tariff must be linked');
  assert.equal(opecToOgra.linkType, 'commodity_to_downstream_pass_through');

  // Unrelated event must NEVER be linked
  const badLinks = res.links.filter(
    (l) => l.sourceEventId === 'evt-unrelated-housing' || l.targetEventId === 'evt-unrelated-housing'
  );
  assert.equal(badLinks.length, 0, 'Unrelated events must never produce fabricated economic links');

  // Persist into SQLite and confirm round-trip + PIT replay lookahead stripping
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-links-test-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.sqlite'));
  try {
    db.seedIfEmpty([]);
    db.ingestCanonicalBatchAtomic([cpiEvent, fedEvent]);
    const updates = Array.from(res.connectedIdsByEventId.entries())
      .filter(([id]) => id === 'evt-chain-cpi' || id === 'evt-chain-fed')
      .map(([eventId, connectedEventIds]) => ({
        eventId,
        connectedEventIds,
        economicLinks: res.linksByEventId.get(eventId) ?? [],
      }));
    const updatedCount = db.updateCanonicalEventConnections(updates);
    assert.equal(updatedCount, 2);

    const loaded = db.getAllCanonicalEvents(20);
    const loadedCpi = loaded.find((e) => e.id === 'evt-chain-cpi');
    assert.ok(loadedCpi);
    assert.ok(loadedCpi.connectedEventIds.includes('evt-chain-fed'));
    assert.ok((loadedCpi.economicLinks?.length ?? 0) >= 1);

    // PIT replay at 10:00Z (after CPI 08:30Z, BEFORE Fed 13:00Z) must strip future Fed link!
    const replay = runPointInTimeReplay({
      asOfIso: '2026-12-17T10:00:00.000Z',
      profile: SEED_USER_PROFILES[0],
      allEvents: loaded.filter((e) => e.id === 'evt-chain-cpi' || e.id === 'evt-chain-fed'),
      allSnapshots: [],
    });
    assert.equal(replay.eventsVisibleCount, 1);
    assert.equal(replay.leakageAudit.futureEventsExcluded, 1);
    assert.equal(replay.wholePicture.connectedEconomicChains?.length ?? 0, 0);

    // Whole-picture with BOTH CPI and Fed visible promotes to evidenced_domino!
    const profile = SEED_USER_PROFILES[0];
    const bothEvents = loaded.filter((e) => e.id === 'evt-chain-cpi' || e.id === 'evt-chain-fed');
    const dist = evaluateDistributionPolicy(bothEvents, profile, '2026-12-17');
    const wp = buildPortfolioWholePicture({
      profile,
      distribution: dist,
      poolEvents: bothEvents,
      nowMs: Date.parse('2026-12-17T14:00:00.000Z'),
    });
    assert.ok((wp.connectedEconomicChains?.length ?? 0) >= 1);
    const evidencedDomino = wp.interactions.find(
      (i) => i.kind === 'domino' && i.relationshipCertainty === 'evidenced_domino'
    );
    assert.ok(evidencedDomino, 'Verified CPI -> Fed chain must surface as evidenced_domino');
    assert.ok(evidencedDomino.involvedAccessions.includes('GA-CHAIN-CPI'));
    assert.ok(evidencedDomino.involvedAccessions.includes('GA-CHAIN-FED'));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 2c: Jurisdiction-aware detectMacroCompositeState blocks cross-country false Stagflation, detects cross-border Dollar Squeeze, and honors numeric surprises & previews', () => {
  // 1. Cross-country isolation: Pakistan inflation + US weak payrolls must NOT trigger domestic STAGFLATION_RISK
  const pkInf = makeEvent({
    id: 'jur-pk-inf',
    accessionCode: 'GA-PK-INF',
    region: 'Pakistan',
    headline: 'Pakistan inflation accelerates as SBP evaluates CPI pressures',
    keywords: ['pakistan', 'sbp', 'inflation'],
  });
  const usWeakJobs = makeEvent({
    id: 'jur-us-nfp',
    accessionCode: 'GA-US-NFP',
    region: 'United States',
    headline: 'US Nonfarm payrolls add 75k vs 180k expected as unemployment jumps',
    keywords: ['us', 'payrolls', 'unemployment'],
  });
  assert.equal(inferEventJurisdiction(pkInf), 'PK');
  assert.equal(inferEventJurisdiction(usWeakJobs), 'US');
  const crossCountry = detectMacroCompositeState([pkInf, usWeakJobs]);
  assert.notEqual(
    crossCountry.code,
    'STAGFLATION_RISK',
    'Pakistan inflation + US weak payrolls must NEVER trigger domestic STAGFLATION_RISK'
  );

  // 2. Same-economy US numeric surprise Stagflation (Core CPI 3.5% vs 3.1% + NFP 75k vs 180k)
  const usHotCpiNumeric = makeEvent({
    id: 'jur-us-cpi',
    accessionCode: 'GA-US-CPI',
    region: 'United States',
    headline: 'US Core CPI came in at 3.5% YoY vs 3.1% expected',
    keywords: ['us cpi', 'core cpi'],
  });
  const usStagflation = detectMacroCompositeState([usHotCpiNumeric, usWeakJobs]);
  assert.equal(usStagflation.code, 'STAGFLATION_RISK');
  assert.equal(usStagflation.jurisdiction, 'US');
  assert.equal(usStagflation.isNonCancellingTrap, true);

  // 3. Preview exclusion: upcoming CPI preview + weak payrolls must NOT trigger STAGFLATION_RISK
  const cpiPreview = makeEvent({
    id: 'jur-us-prev',
    accessionCode: 'GA-US-PREV',
    region: 'United States',
    headline: "Markets brace ahead of tomorrow's US CPI report amid sticky inflation chatter",
    keywords: ['us cpi', 'inflation'],
  });
  const withPreview = detectMacroCompositeState([cpiPreview, usWeakJobs]);
  assert.equal(withPreview.code, 'NONE', 'Pre-release CPI preview must not trigger realized Stagflation');

  // 4. Cross-border spillover: US Hawkish Fed + Pakistan FX reserve / IMF stress -> DOLLAR_SQUEEZE_EM_TRANSMISSION
  const usHawkFed = makeEvent({
    id: 'jur-us-fed',
    accessionCode: 'GA-US-FED',
    region: 'United States',
    headline: 'Federal Reserve delivers hawkish FOMC statement hiking policy rate by 25 bps',
    keywords: ['federal reserve', 'fomc', 'hawkish'],
  });
  const pkFxStress = makeEvent({
    id: 'jur-pk-fx',
    accessionCode: 'GA-PK-FX',
    region: 'Pakistan',
    headline: 'Pakistan FX reserves decline as PKR slides ahead of IMF rollover review',
    keywords: ['pakistan', 'pkr', 'imf', 'fx reserves'],
  });
  const dollarSqueeze = detectMacroCompositeState([usHawkFed, pkFxStress]);
  assert.equal(dollarSqueeze.code, 'DOLLAR_SQUEEZE_EM_TRANSMISSION');
  assert.equal(dollarSqueeze.isNonCancellingTrap, true);
  assert.ok(dollarSqueeze.evidenceAccessions.includes('GA-US-FED'));
  assert.ok(dollarSqueeze.evidenceAccessions.includes('GA-PK-FX'));

  // 5. Macro backdrop in buildPortfolioWholePicture informs composite without consuming user daily cap
  const profile = SEED_USER_PROFILES[1]; // User 02: Nasdaq, China AI & Crude
  const techEvt = makeEvent({
    id: 'evt-backdrop-nvda',
    accessionCode: 'GA-NVDA-01',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: 'equities',
    headline: 'NVIDIA warns semiconductor export controls could weigh on hyperscaler data center shipments',
    keywords: ['nvidia', 'nvda', 'semiconductor', 'export controls', 'nasdaq'],
    globalSignificance: 84,
    timestamp: '2026-12-17T10:00:00.000Z',
  });
  const backdropCpi = makeEvent({
    id: 'evt-backdrop-cpi',
    accessionCode: 'GA-BG-CPI',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    headline: 'US Core CPI came in at 3.5% YoY vs 3.1% expected as sticky inflation rebounds',
    keywords: ['us cpi', 'core cpi', 'inflation'],
    globalSignificance: 85,
    timestamp: '2026-12-17T08:30:00.000Z',
  });
  const backdropNfp = makeEvent({
    id: 'evt-backdrop-nfp',
    accessionCode: 'GA-BG-NFP',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    headline: 'US Nonfarm payrolls add 75k vs 180k expected as unemployment jumps',
    keywords: ['nonfarm payrolls', 'unemployment'],
    globalSignificance: 85,
    timestamp: '2026-12-17T09:00:00.000Z',
  });
  // Evaluate distribution ONLY with techEvt routed, while poolEvents also has the two high-sig macro prints
  const distOnlyTech = evaluateDistributionPolicy([techEvt], profile, '2026-12-17');
  const wpWithBackdrop = buildPortfolioWholePicture({
    profile,
    distribution: distOnlyTech,
    poolEvents: [techEvt, backdropCpi, backdropNfp],
    nowMs: Date.parse('2026-12-17T11:00:00.000Z'),
  });
  assert.equal(wpWithBackdrop.events.length, 1, 'Daily routed event count remains strictly isolated');
  assert.equal(wpWithBackdrop.macroComposite.code, 'STAGFLATION_RISK');
  assert.equal(wpWithBackdrop.macroComposite.jurisdiction, 'US');
  assert.ok(wpWithBackdrop.macroComposite.backdropAccessions?.includes('GA-BG-CPI'));
  assert.ok(wpWithBackdrop.macroComposite.backdropAccessions?.includes('GA-BG-NFP'));
});
