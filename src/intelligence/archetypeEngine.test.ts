import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildAnalyticalLensPromptBlock,
  classifyEventArchetypes,
  EVENT_ARCHETYPES,
} from './archetypeEngine';
import { deriveMarketRegimeSnapshot, evaluateDistributionPolicy } from './engine';
import { PERSONA_SECTORS } from '../config/personas';
import { CentralPoolEvent, IntelligenceDomain, VerificationLevel } from './types';
import { GuardianAngelDatabase } from '../server/db';
import { createInitialSourceRegistry } from '../server/multiSourceCollector';

function makeMockEvent(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    id: 'evt-test',
    accessionCode: 'GA-TEST-001',
    clusterId: 'cluster-test',
    headline: 'Test headline',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'Global',
    dateKey: '2026-12-07',
    timestamp: new Date().toISOString(),
    globalSignificance: 85,
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [],
    deduplicatedCount: 1,
    criticalOverride: false,
    keywords: [],
    updates: [],
    connectedEventIds: [],
    origin: 'live-sweep',
    sections: {
      event: '',
      verification: '',
      context: '',
      relevance: '',
      implications: { positive: [], negative: [], neutralSummary: '' },
      historicalContext: '',
      uncertainty: '',
    },
    ...overrides,
  };
}

test('Archetype Engine classifies Macro, FX, Commodity, and Micro US Stock events accurately', () => {
  assert.ok(EVENT_ARCHETYPES.length >= 15);

  const semisEvent = makeMockEvent({
    headline: 'US Commerce Department BIS expands NVIDIA and ASML semiconductor export control rules on China',
    domain: IntelligenceDomain.GEOPOLITICS,
    keywords: ['nvidia', 'asml', 'semiconductor', 'export control', 'china'],
  });
  const semisMatches = classifyEventArchetypes(semisEvent);
  assert.ok(semisMatches.some((m) => m.archetype.code === 'MICRO.SEMIS.US_EXPORT_CONTROL'));

  const bojEvent = makeMockEvent({
    headline: 'Bank of Japan signals accelerated balance-sheet normalization as USD/JPY carry trade unwinds',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    keywords: ['bank of japan', 'boj', 'usdjpy', 'carry trade', 'normalization'],
  });
  const bojMatches = classifyEventArchetypes(bojEvent);
  assert.ok(bojMatches.some((m) => m.archetype.code === 'FX.BOJ.CARRY_UNWIND'));

  const hormuzEvent = makeMockEvent({
    headline: 'Strait of Hormuz tanker war-risk insurance surges following Iran maritime escort standoff',
    domain: IntelligenceDomain.GEOPOLITICS,
    keywords: ['hormuz', 'tanker', 'war risk', 'iran', 'crude'],
  });
  const hormuzMatches = classifyEventArchetypes(hormuzEvent);
  assert.ok(hormuzMatches.some((m) => m.archetype.code === 'COMM.ENERGY.HORMUZ_CHOKEPOINT'));
});

test('Analytical lens prompt block enforces anti-copy-paste current-state reasoning and zero advisory language', () => {
  const semisEvent = makeMockEvent({
    headline: 'US Commerce Department BIS expands NVIDIA semiconductor export control restrictions',
    keywords: ['nvidia', 'semiconductor', 'export control', 'bis'],
  });
  const matches = classifyEventArchetypes(semisEvent);
  const block = buildAnalyticalLensPromptBlock({
    matches,
    precedents: [
      {
        outcomeId: 'out-1',
        archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
        accessionId: 'GA-2026-0101-01',
        headline: 'Prior BIS chip export rule update',
        regimeTag: 'ELEVATED_VOL_HIGH_RATES',
        observedAt: '2026-10-15T12:00:00.000Z',
        moves24h: { NVDA: -3.2, NDX: -1.4, XAU: 0.3 },
        moves72h: { NVDA: -4.1, NDX: -1.8, XAU: 0.5 },
      },
    ],
    currentRegimeSummary: 'VIX 23.2, US10Y 5.01%, Real 10Y 2.90%, Brent $89.4',
  });

  assert.ok(block.includes('DO NOT COPY OR PARAPHRASE VERBATIM'));
  assert.ok(block.includes('CONFIRM or DIVERGE'));
  assert.ok(block.includes('Regime inversion checks'));
  assert.ok(block.includes('NVDA:-3.20%'));
  // Strictly non-advisory
  assert.equal(/\b(buy|sell|short|accumulate|trim|hedge now)\b/i.test(block), false);
});

test('SQLite precedent ledger persists market snapshots, matures T+24h archetype outcomes, and activates per-persona ripples', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-arch-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    db.seedIfEmpty(createInitialSourceRegistry());

    const snapId = db.recordMarketSnapshot(
      { NVDA: 140, NDX: 26800, XAU: 3800, USDJPY: 155 },
      'NORMAL_REGIME',
      '2026-12-05T10:00:00.000Z'
    );
    assert.ok(snapId);

    // Record T0 observation on Wednesday 2026-12-02 (weekday trading session)
    db.recordArchetypeObservation({
      archetypeCode: 'MICRO.SEMIS.US_EXPORT_CONTROL',
      accessionId: 'GA-2026-1202-01',
      headline: 'BIS announces new AI GPU export threshold',
      regimeTag: 'NORMAL_REGIME',
      baselinePrices: { NVDA: 140, NDX: 26800, XAU: 3800, US10Y: 5.0 },
      preDrift3d: { NVDA: 4.5, NDX: 1.8 },
      observedAt: '2026-12-02T10:00:00.000Z',
    });

    // Mature on Thursday 2026-12-03 (30 weekday hours later)
    const matured = db.updateMaturedArchetypeOutcomes(
      { NVDA: 133, NDX: 26264, XAU: 3838, US10Y: 4.92 },
      '2026-12-03T16:00:00.000Z'
    );
    assert.equal(matured, 1);

    const precedents = db.getRecentArchetypePrecedents('MICRO.SEMIS.US_EXPORT_CONTROL', 3);
    assert.equal(precedents.length, 1);
    assert.equal(precedents[0].moves24h?.NVDA, -5);
    assert.equal(precedents[0].moves24h?.NDX, -2);
    assert.equal(precedents[0].moves24h?.XAU, 1);
    // US10Y stored in basis points (-8 bps), NOT relative % (-1.6%)!
    assert.equal(precedents[0].moves24h?.US10Y, -8);

    // Friday night shock MUST NOT prematurely mature on Saturday with frozen closing prices
    db.recordArchetypeObservation({
      archetypeCode: 'COMM.ENERGY.HORMUZ_CHOKEPOINT',
      accessionId: 'GA-2026-1204-FRI',
      headline: 'Late Friday maritime advisory in Strait of Hormuz',
      regimeTag: 'NORMAL_REGIME',
      baselinePrices: { BRENT: 89.5, SPX: 7200 },
      observedAt: '2026-12-04T22:00:00.000Z', // Friday
    });
    const satMatured = db.updateMaturedArchetypeOutcomes(
      { BRENT: 89.5, SPX: 7200 },
      '2026-12-05T23:00:00.000Z' // Saturday -> markets closed!
    );
    assert.equal(satMatured, 0, 'Traditional assets must NOT mature on Saturday frozen quotes');

    // Verify per-persona ripple alerts are now actively computed in evaluateDistributionPolicy
    const aiSemisPersona = db.getAllUserProfiles().find((p) => p.id === 'user_us_ai_semis_gold_fx');
    assert.ok(aiSemisPersona, 'user_us_ai_semis_gold_fx should be seeded');
    const pool = db.getAllCanonicalEvents(60);
    const dist = evaluateDistributionPolicy(pool, aiSemisPersona);
    assert.ok(
      dist.rippleAlerts.length > 0,
      'Per-persona ripple alerts must be actively computed for TransmissionMap'
    );
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('All 36 analytical archetypes reference valid PERSONA_SECTORS keys and live Yahoo/FRED quotes drive MarketRegimeSnapshot', () => {
  assert.equal(EVENT_ARCHETYPES.length, 36);
  const validSectorIds = new Set(Object.keys(PERSONA_SECTORS));
  for (const arch of EVENT_ARCHETYPES) {
    for (const mapping of arch.mappedSectors) {
      assert.ok(
        validSectorIds.has(mapping.sectorId),
        `Archetype ${arch.code} references unknown sectorId "${mapping.sectorId}"`
      );
    }
  }

  const regime = deriveMarketRegimeSnapshot({
    fx: [{ pair: 'USD/JPY', rate: 155.2, referenceDate: '2026-12-07' }],
    crypto: [],
    equities: [
      { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 26454, change24hPct: -1.64, source: 'Yahoo Finance' },
      { symbol: 'VIX', name: 'CBOE VIX', priceUsd: 26.5, change24hPct: 12.1, source: 'Yahoo Finance' },
      { symbol: 'US10Y', name: 'US 10Y', priceUsd: 5.01, change24hPct: -1.3, source: 'FRED' },
      { symbol: 'DXY', name: 'DXY', priceUsd: 104.7, change24hPct: -0.2, source: 'Yahoo Finance' },
    ],
    commodities: [
      { symbol: 'BRENT', name: 'Brent', priceUsd: 89.5, change24hPct: -0.5, unit: 'bbl', source: 'Yahoo Finance' },
      { symbol: 'WTI', name: 'WTI', priceUsd: 81.2, change24hPct: -0.4, unit: 'bbl', source: 'Yahoo Finance' },
    ],
    sentiment: null,
    updatedAt: '2026-12-07T23:00:00.000Z',
    providerStatus: { fx: 'Live', crypto: 'Idle', equities: 'Live', commodities: 'Live', sentiment: 'Idle' },
  });

  assert.equal(regime.nasdaq_1d_pct, -1.64);
  assert.equal(regime.vix, 26.5);
  assert.equal(regime.us10y_yield, 5.01);
  assert.equal(regime.dxy, 104.7);
  assert.equal(regime.brent_1d_pct, -0.5);
  assert.equal(regime.regime_tag, 'VOLATILITY_SPIKE');
});
