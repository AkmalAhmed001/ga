import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditNeutralityAndBias, measurePlaybookOverlap } from './neutralityAuditor';
import { evaluateMarketConfirmation, hasWordPhrase } from './marketConfirmation';
import { buildRollingStorylines } from './storylineEngine';
import { buildPortfolioWholePicture, detectMacroCompositeState } from './compoundAnalysis';
import { deriveMarketRegimeSnapshot, evaluateDistributionPolicy } from './engine';
import { EVENT_ARCHETYPES } from './archetypeEngine';
import { matchScheduledCatalyst, MACRO_CATALYST_CALENDAR } from '../config/macroCalendar';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketContextSnapshot,
  VerificationLevel,
} from './types';
import { GuardianAngelDatabase } from '../server/db';
import { createInitialSourceRegistry } from '../server/multiSourceCollector';

function makeEvent(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    id: overrides.id ?? 'evt-1',
    accessionCode: overrides.accessionCode ?? 'GA-20261207-T1',
    clusterId: overrides.clusterId ?? 'cl-1',
    headline: overrides.headline ?? 'Test event headline',
    domain: overrides.domain ?? IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'Global',
    dateKey: '2026-12-07',
    timestamp: overrides.timestamp ?? '2026-12-07T18:00:00.000Z',
    globalSignificance: overrides.globalSignificance ?? 86,
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'Primary release',
        publisher: 'Federal Reserve',
        url: 'https://www.federalreserve.gov/newsevents/pressreleases/test.htm',
        tier: 'Primary Official',
        publishedAt: '2026-12-07T18:00:00.000Z',
      },
    ],
    deduplicatedCount: 1,
    criticalOverride: false,
    keywords: overrides.keywords ?? [],
    updates: [],
    connectedEventIds: [],
    origin: 'live-sweep',
    sections: {
      event: overrides.headline ?? 'Test factual summary.',
      verification: 'Verified via primary release.',
      context: '',
      relevance: '',
      implications: { positive: [], negative: [], neutralSummary: '' },
      historicalContext: '',
      uncertainty: '',
    },
    ...overrides,
  };
}

const SAMPLE_MARKET: MarketContextSnapshot = {
  fx: [
    { pair: 'EUR/USD', rate: 1.087, referenceDate: '2026-12-07', change24hPct: -0.82, change3dPct: -0.4, source: 'Yahoo Finance', isStaleQuote: false },
    { pair: 'USD/JPY', rate: 160.29, referenceDate: '2026-12-07', change24hPct: 0.45, change3dPct: 1.9, source: 'Yahoo Finance', isStaleQuote: false },
    { pair: 'USD/PKR', rate: 276.01, referenceDate: '2026-12-07', change24hPct: 0.1, source: 'Yahoo Finance', isStaleQuote: false },
  ],
  crypto: [
    { symbol: 'BTC', name: 'Bitcoin', priceUsd: 98500, change24hPct: -2.4, source: 'CoinGecko' },
  ],
  equities: [
    { symbol: 'SPX', name: 'S&P 500', priceUsd: 7222, change24hPct: -1.02, change7dPct: -1.5, source: 'Yahoo Finance' },
    { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 26454, change24hPct: -1.64, change7dPct: -2.2, source: 'Yahoo Finance' },
    { symbol: 'NVDA', name: 'NVIDIA', priceUsd: 130.87, change24hPct: -5.72, change3dPct: 9.2, source: 'Yahoo Finance' },
    { symbol: 'VIX', name: 'CBOE VIX', priceUsd: 23.26, change24hPct: 7.34, source: 'Yahoo Finance' },
    { symbol: 'DXY', name: 'DXY', priceUsd: 104.67, change24hPct: -0.21, source: 'Yahoo Finance' },
    { symbol: 'US10Y', name: 'US 10Y', priceUsd: 5.01, change24hPct: null, changeBps: -7.5, isStaleQuote: false, source: 'Yahoo Finance' },
    { symbol: 'REAL10Y', name: 'US 10Y Real', priceUsd: 2.9, change24hPct: null, changeBps: -5.0, isStaleQuote: true, source: 'FRED' },
  ],
  commodities: [
    { symbol: 'XAU', name: 'Gold', priceUsd: 3816, change24hPct: 0.87, unit: 'oz', source: 'Yahoo Finance' },
    { symbol: 'BRENT', name: 'Brent Crude', priceUsd: 89.49, change24hPct: -1.8, change7dPct: -5.5, unit: 'bbl', source: 'Yahoo Finance' },
    { symbol: 'WTI', name: 'WTI Crude', priceUsd: 81.2, change24hPct: -0.2, unit: 'bbl', source: 'Yahoo Finance' },
    { symbol: 'COPPER', name: 'Copper', priceUsd: 5.57, change24hPct: 0.15, unit: 'lb', source: 'Yahoo Finance' },
  ],
  sentiment: { value: 42, classification: 'Fear', updatedAt: '2026-12-07T18:00:00.000Z' },
  updatedAt: '2026-12-07T18:00:00.000Z',
  providerStatus: { fx: 'Live', crypto: 'Live', equities: 'Live', commodities: 'Live', sentiment: 'Live' },
};

test('NeutralityAuditor rejects advisory phrasing, sensational bias, one-sided symmetry, and >30% 4-gram playbook copy-paste', () => {
  const advisory = auditNeutralityAndBias({
    text: 'Investors should buy now and accumulate NVDA while trimming gold exposure.',
  });
  assert.equal(advisory.passed, false);
  assert.ok(advisory.advisoryViolations.length >= 2);

  const sensational = auditNeutralityAndBias({
    text: 'This catastrophic bloodbath is a guaranteed win for bears as yields skyrocket.',
  });
  assert.equal(sensational.passed, false);
  assert.ok(sensational.sensationalViolations.length >= 2);

  const oneSided = auditNeutralityAndBias({
    text: 'Semiconductor demand improved in Q4.',
    positiveOrStabilizingCount: 2,
    negativeOrPressureCount: 0,
    requireTwoSidedBalance: true,
  });
  assert.equal(oneSided.passed, false);
  assert.equal(oneSided.symmetryIssues.length, 1);

  const copiedFromPlaybook = EVENT_ARCHETYPES[0].channelsToTest.join(' ');
  const overlap = measurePlaybookOverlap(copiedFromPlaybook, EVENT_ARCHETYPES[0].channelsToTest);
  assert.ok(overlap > 0.7, `Expected high overlap for copied text, got ${overlap}`);

  const clean = auditNeutralityAndBias({
    text: 'NVIDIA traded at $130.87 (-5.7%) following Congressional export-control remarks; hyperscaler order backlogs remain an offsetting factor under review.',
    positiveOrStabilizingCount: 1,
    negativeOrPressureCount: 1,
    requireTwoSidedBalance: true,
    referenceTexts: EVENT_ARCHETYPES.flatMap((a) => a.channelsToTest),
  });
  assert.equal(clean.passed, true);
  assert.equal(clean.neutralityScore, 100);
});

test('MarketConfirmation identifies CONFIRMED, DIVERGENT, UNCONFIRMED_FLAT, and NO_LIVE_BENCHMARK accurately', () => {
  const nvdaShock = makeEvent({
    headline: 'Congress pushes stricter NVIDIA AI semiconductor export control rules',
    keywords: ['nvidia', 'semiconductor', 'export control'],
  });
  assert.equal(evaluateMarketConfirmation(nvdaShock, SAMPLE_MARKET).status, 'CONFIRMED');

  // Hawkish headline while US10Y dropped -1.38% -> DIVERGENT
  const fedDivergence = makeEvent({
    headline: 'Federal Reserve signals looming interest rate increase on sticky inflation',
    keywords: ['federal reserve', 'rate hike', 'inflation'],
  });
  assert.equal(evaluateMarketConfirmation(fedDivergence, SAMPLE_MARKET).status, 'DIVERGENT');

  // Supply-tightening Hormuz headline while Brent dropped -1.8% -> DIVERGENT
  const oilDivergence = makeEvent({
    headline: 'Strait of Hormuz tanker seizure raises acute crude supply disruption risk',
    keywords: ['hormuz', 'tanker', 'crude'],
  });
  assert.equal(evaluateMarketConfirmation(oilDivergence, SAMPLE_MARKET).status, 'DIVERGENT');

  // Flat copper headline (0.15% 1D move) -> UNCONFIRMED_FLAT
  const flatCopper = makeEvent({
    headline: 'Chile copper industrial metal policy committee meets to review export rules',
    keywords: ['copper'],
  });
  assert.equal(evaluateMarketConfirmation(flatCopper, SAMPLE_MARKET).status, 'UNCONFIRMED_FLAT');

  // Missing market context -> NO_LIVE_BENCHMARK
  assert.equal(evaluateMarketConfirmation(nvdaShock, null).status, 'NO_LIVE_BENCHMARK');
});

test('StorylineEngine threads multi-day updates and tracks incremental stage shifts', () => {
  const day1 = makeEvent({
    id: 's1',
    accessionCode: 'GA-D1',
    headline: 'Hearing weighs tighter NVIDIA semiconductor export control restrictions on China',
    timestamp: '2026-12-01T10:00:00.000Z',
    keywords: ['nvidia', 'semiconductor', 'export control', 'china'],
  });
  const day5 = makeEvent({
    id: 's2',
    accessionCode: 'GA-D5',
    headline: 'Commerce Department BIS imposes formal final rule on NVIDIA chip export controls',
    timestamp: '2026-12-05T15:00:00.000Z',
    keywords: ['nvidia', 'semiconductor', 'export control', 'china'],
  });
  const old = makeEvent({
    id: 's0',
    accessionCode: 'GA-OLD',
    headline: 'Old NVIDIA export control rumor',
    timestamp: '2026-10-01T10:00:00.000Z',
    keywords: ['nvidia', 'semiconductor', 'export control'],
  });

  const threads = buildRollingStorylines([day1, day5, old], 14, new Date('2026-12-07T18:00:00.000Z').getTime());
  const chipThread = threads.find((t) => t.archetypeCode === 'MICRO.SEMIS.US_EXPORT_CONTROL');
  assert.ok(chipThread);
  assert.equal(chipThread.eventCount, 2); // old excluded outside 14-day window
  assert.ok(chipThread.daySpan >= 5);
  assert.equal(chipThread.currentStage, 'formal_action_or_filing');
  assert.ok(chipThread.whatChangedSincePrior.includes('Stage shift'));
});

test('Whole-Picture Matrix combines Event 1+2+3 across all 14 personas cleanly, caches by queueHash, computes empirical stats, seeds calendar, and prunes old records', () => {
  assert.ok(MACRO_CATALYST_CALENDAR.length >= 10);
  assert.equal(matchScheduledCatalyst('FOMC federal reserve decision holds rates').releaseType, 'scheduled_release');
  assert.equal(matchScheduledCatalyst('Sudden tanker seizure reported near Hormuz').releaseType, 'unscheduled_shock');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-compound-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const regime = deriveMarketRegimeSnapshot(SAMPLE_MARKET);
    const pool = db.getAllCanonicalEvents(60);
    const profiles = db.getAllUserProfiles();
    assert.equal(profiles.length, 14);

    // Every single one of the 14 personas produces a valid, strictly neutral Whole-Picture Matrix
    for (const profile of profiles) {
      const dist = evaluateDistributionPolicy(pool, profile, undefined, undefined, regime);
      const wp1 = buildPortfolioWholePicture({
        profile,
        distribution: dist,
        poolEvents: pool,
        marketContext: SAMPLE_MARKET,
        marketRegime: regime,
      });
      const wp2 = buildPortfolioWholePicture({
        profile,
        distribution: dist,
        poolEvents: pool,
        marketContext: SAMPLE_MARKET,
        marketRegime: regime,
      });
      assert.equal(wp1.queueHash, wp2.queueHash, `queueHash must be deterministic for ${profile.id}`);
      assert.equal(wp1.matrixRows.length, 3);
      assert.equal(
        wp1.neutralityAudit.passed,
        true,
        `Whole-picture neutrality failed for ${profile.id}: ${JSON.stringify(wp1.neutralityAudit)}`
      );

      db.savePortfolioSynthesis(wp1);
      const hit = db.getCachedPortfolioSynthesis(profile.id, wp1.queueHash);
      assert.ok(hit && hit.queueHash === wp1.queueHash);
      const miss = db.getCachedPortfolioSynthesis(profile.id, 'qh-different');
      assert.equal(miss, null);
    }

    // Empirical scorecard aggregation check
    db.recordArchetypeObservation({
      archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
      accessionId: 'GA-EMP-1',
      headline: 'BIS rule update 1',
      regimeTag: 'RATES_REPRICING',
      baselinePrices: { NVDA: 100, XAU: 3000 },
      observedAt: '2026-12-01T00:00:00.000Z',
    });
    db.recordArchetypeObservation({
      archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
      accessionId: 'GA-EMP-2',
      headline: 'BIS rule update 2',
      regimeTag: 'RATES_REPRICING',
      baselinePrices: { NVDA: 100, XAU: 3000 },
      observedAt: '2026-12-02T00:00:00.000Z',
    });
    db.updateMaturedArchetypeOutcomes({ NVDA: 96, XAU: 3030 }, '2026-12-07T00:00:00.000Z');
    const stats = db.getArchetypeEmpiricalStats('MICRO.SEMIS.US_EXPORT_CONTROL');
    assert.equal(stats.length, 1);
    assert.equal(stats[0].sampleSize, 2);
    assert.equal(stats[0].statisticallyMeaningful, false); // n < 20 transparently flagged!
    assert.equal(stats[0].medianMoves24h.NVDA, -4);
    assert.equal(stats[0].hitRate150BpsPct, 100);

    // 90-day SQLite retention pruning check
    db.recordMarketSnapshot({ SPX: 5000 }, 'NEUTRAL_RANGE', '2025-01-01T00:00:00.000Z');
    const pruned = db.pruneHistoricalRecords(90);
    assert.equal(pruned.snapshotsDeleted, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Market-realism audit fixes: word boundaries, 2x2 Stagflation trap, vol-normalized sigma, pre-priced drift, multi-tag regimes & company storyline scoping', () => {
  // #1 Word boundary prevents 'bank' from matching 'ban'
  assert.equal(hasWordPhrase('European Central Bank holds policy meeting', 'ban'), false);
  assert.equal(hasWordPhrase('Commerce announces formal export ban on chips', 'ban'), true);

  // #9 2x2 Macro Composite detects STAGFLATION (non-cancelling trap!) vs GOLDILOCKS
  const hotCpi = makeEvent({ id: 'm1', accessionCode: 'GA-CPI', headline: 'US Core CPI above forecast as sticky inflation rebounds' });
  const weakJobs = makeEvent({ id: 'm2', accessionCode: 'GA-NFP', headline: 'US unemployment jumps as nonfarm payrolls miss expectations' });
  const stagflation = detectMacroCompositeState([hotCpi, weakJobs]);
  assert.equal(stagflation.code, 'STAGFLATION_RISK');
  assert.equal(stagflation.isNonCancellingTrap, true);

  const coolCpi = makeEvent({ id: 'm3', accessionCode: 'GA-CCPI', headline: 'US inflation falls as cooler CPI signals disinflation' });
  const strongJobs = makeEvent({ id: 'm4', accessionCode: 'GA-SNFP', headline: 'Strong payrolls beat forecasts as unemployment falls' });
  assert.equal(detectMacroCompositeState([coolCpi, strongJobs]).code, 'GOLDILOCKS');

  // #3 Volatility-normalized confirmation: EURUSD -0.82% (1.82σ) confirms ECB news, while NVDA -1.5% (0.53σ) is noise!
  const ecbNews = makeEvent({ headline: 'ECB Governing Council updates eurozone rate outlook', keywords: ['ecb', 'eurozone'] });
  const ecbConf = evaluateMarketConfirmation(ecbNews, SAMPLE_MARKET);
  assert.equal(ecbConf.status, 'CONFIRMED');
  assert.ok((ecbConf.maxZScore1d ?? 0) >= 1.5);

  const quietNvdaMarket: MarketContextSnapshot = {
    ...SAMPLE_MARKET,
    equities: [{ symbol: 'NVDA', name: 'NVIDIA', priceUsd: 135, change24hPct: -1.5, source: 'Yahoo Finance' }],
  };
  const nvdaNoise = makeEvent({ headline: 'NVIDIA launches developer SDK update', keywords: ['nvidia'] });
  assert.equal(evaluateMarketConfirmation(nvdaNoise, quietNvdaMarket).status, 'UNCONFIRMED_FLAT');

  // #10 Pre-news anticipation: USDJPY moved +1.9% over 3 sessions, now muted +0.45% -> priced_in_runup
  const bojNews = makeEvent({ headline: 'Bank of Japan remarks noted in Tokyo session', keywords: ['boj', 'usdjpy'] });
  assert.equal(evaluateMarketConfirmation(bojNews, SAMPLE_MARKET).anticipationFlag, 'priced_in_runup');

  // NVDA ran +9.2% over 3 sessions then reversed -5.72% today -> sell_the_fact_reversal
  const nvdaRev = makeEvent({ headline: 'NVIDIA earnings guidance released after close', keywords: ['nvidia'] });
  assert.equal(evaluateMarketConfirmation(nvdaRev, SAMPLE_MARKET).anticipationFlag, 'sell_the_fact_reversal');

  // #13 Simultaneous multi-tag active_regimes preserves ALL concurrent regimes
  const multiRegime = deriveMarketRegimeSnapshot(null, {
    brent_1d_pct: 4.2,
    vix: 28.5,
    us10y_yield: 5.1,
    nasdaq_7d_pct: -5.2,
  });
  assert.ok(multiRegime.active_regimes?.includes('NASDAQ_STEEP_DRAWDOWN_7D'));
  assert.ok(multiRegime.active_regimes?.includes('CRUDE_SUPPLY_SHOCK'));
  assert.ok(multiRegime.active_regimes?.includes('VOLATILITY_SPIKE'));
  assert.ok(multiRegime.active_regimes?.includes('RATES_REPRICING'));

  // #14b Company-specific MICRO.EQUITY earnings storylines do NOT merge NVDA with JPMorgan
  const nvdaEarn = makeEvent({ id: 'e-nvda', accessionCode: 'GA-N', headline: 'NVIDIA quarterly earnings revenue beats guidance', keywords: ['nvidia', 'earnings'] });
  const jpmEarn = makeEvent({ id: 'e-jpm', accessionCode: 'GA-J', headline: 'JPMorgan quarterly earnings revenue beats guidance', keywords: ['jpmorgan', 'earnings'] });
  const threads = buildRollingStorylines([nvdaEarn, jpmEarn], 14, new Date('2026-12-07T20:00:00.000Z').getTime());
  assert.equal(threads.length, 2, 'NVDA and JPMorgan earnings must remain separate storylines');

  // #14c Honest one-sided shock acknowledgment passes neutrality check without forcing false balance
  const oneSidedHonest = auditNeutralityAndBias({
    text: 'Sovereign issuer missed Eurobond coupon payment. No offsetting stabilizing catalyst verified in primary filings.',
    positiveOrStabilizingCount: 0,
    negativeOrPressureCount: 1,
    requireTwoSidedBalance: true,
  });
  assert.equal(oneSidedHonest.passed, true);
});

test('Yield anticipation & reversal detection works in bps on US10Y moves', () => {
  const fedEvt = makeEvent({
    id: 'evt-us10y-rev',
    accessionCode: 'GA-20261217-Y1',
    timestamp: '2026-12-17T09:00:00.000Z',
    headline: 'Federal Reserve delivers hawkish FOMC statement on inflation persistence',
    keywords: ['fed', 'fomc', 'hawkish'],
  });
  const mkt: MarketContextSnapshot = {
    updatedAt: '2026-12-17T10:00:00.000Z',
    equities: [
      {
        symbol: 'US10Y',
        name: 'US 10Y Treasury Yield',
        priceUsd: 4.5,
        change24hPct: -1.6,
        change3dPct: 4.0, // +18.0 bps over 3 days (>= 1.4 * 7 * sqrt(3) ≈ 16.97 bps)
        changeBps: -7.2, // reverses -7.2 bps today (>= 0.7 * 7 = 4.9 bps)
        source: 'Yahoo',
      },
      {
        symbol: 'DXY',
        name: 'US Dollar Index',
        priceUsd: 105.2,
        change24hPct: 0.1,
        change3dPct: 0.2,
        source: 'Yahoo',
      },
    ],
    commodities: [],
    fx: [],
    crypto: [],
    sentiment: null,
    providerStatus: {
      fx: 'Live',
      crypto: 'Live',
      equities: 'Live',
      commodities: 'Live',
      sentiment: 'Live',
    },
  };
  const conf = evaluateMarketConfirmation(fedEvt, mkt);
  assert.equal(conf.anticipationFlag, 'sell_the_fact_reversal');
  assert.ok(conf.note.includes('Pre-event rate drift check: US10Y'));
});
