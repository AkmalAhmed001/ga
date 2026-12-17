import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  classifyBedrockError,
  extractJsonObjectString,
  getDailyLlmCallCap,
  isAutoLlmSynthesisEnabled,
  resolveBedrockConfig,
  resolveLlmProviderMode,
} from '../server/bedrockProvider';
import {
  extractMarketPricesMap,
  hasConfiguredSynthesisProvider,
  resolveSecEdgarUserAgent,
  synthesizeMultiLensDossierForEvent,
  synthesizeTailoredPortfolioBrief,
} from '../server/multiSourceCollector';
import { deriveMarketRegimeSnapshot, evaluateDistributionPolicy } from './engine';
import { analyzeRipples } from './rippleAnalysis';
import { buildPortfolioWholePicture, resolveStakeExposureSpec } from './compoundAnalysis';
import { evaluateMarketConfirmation } from './marketConfirmation';
import { runDailyCalibration } from './autoCalibration';
import { getUpcomingScheduledCatalysts } from '../config/macroCalendar';
import { PERSONA_SECTORS } from '../config/personas';
import { GuardianAngelDatabase } from '../server/db';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketContextSnapshot,
  MarketRegimeSnapshot,
  SourceAuthorityTier,
  UserProfile,
  VerificationLevel,
} from './types';

function makeEvent(overrides: Partial<CentralPoolEvent> = {}): CentralPoolEvent {
  return {
    id: overrides.id ?? `evt-${Math.random().toString(36).slice(2, 8)}`,
    accessionCode: overrides.accessionCode ?? `GA-2026-1217-${Math.floor(Math.random() * 90 + 10)}`,
    clusterId: overrides.clusterId ?? `cluster-live-${Math.random().toString(36).slice(2, 8)}`,
    headline: overrides.headline ?? 'Federal Reserve holds rates steady and warns of sticky inflation',
    domain: overrides.domain ?? IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: overrides.canonicalDomain ?? 'macro_rates',
    region: overrides.region ?? 'US / Global',
    timestamp: overrides.timestamp ?? '2026-12-17T12:00:00.000Z',
    dateKey: overrides.dateKey ?? '2026-12-17',
    globalSignificance: overrides.globalSignificance ?? 86,
    criticalOverride: overrides.criticalOverride ?? false,
    connectedEventIds: overrides.connectedEventIds ?? [],
    origin: overrides.origin ?? 'live-sweep',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.CORROBORATED,
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    corroborationScore: overrides.corroborationScore ?? 90,
    deduplicatedCount: overrides.deduplicatedCount ?? 2,
    sources: overrides.sources ?? [
      {
        publisher: 'Federal Reserve',
        title: 'FOMC Policy Statement',
        url: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261217a.htm',
        publishedAt: '2026-12-17T12:00:00.000Z',
        tier: 'Primary Official',
      },
    ],
    sourceProviderIds: overrides.sourceProviderIds ?? ['fed-press'],
    keywords: overrides.keywords ?? ['fed', 'fomc', 'inflation', 'rates', 'us10y'],
    sections: overrides.sections ?? {
      event: 'Federal Reserve holds benchmark rates steady and signals higher-for-longer stance.',
      context: 'Core services inflation remained above target.',
      relevance: 'Direct exposure to US rates, duration tech multiples, and dollar carry.',
      historicalContext: 'Prior FOMC holds with sticky services inflation sustained elevated real yields.',
      uncertainty: 'Path remains data-dependent on upcoming PCE and labor prints.',
      verification: 'Corroborated across official central bank statement.',
      implications: {
        positive: ['Dollar carry remains supported.'],
        negative: ['Long-duration equity valuations face higher discount rates.'],
        neutralSummary: 'Neutral cross-asset rates repricing check.',
      },
    },
    updates: overrides.updates ?? [],
    ...overrides,
  };
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: overrides.id ?? 'user_phase3_test',
    displayName: 'Phase 3 Institutional Test Persona',
    shortLabel: 'Phase 3 Test',
    timezone: 'UTC',
    initialized: true,
    dailyReportCap: 5,
    blindSpotAllowance: 1,
    convenienceWindow: '18:00 UTC',
    allowCriticalOverride: true,
    updatedAt: overrides.updatedAt ?? '2026-12-17T00:00:00.000Z',
    priorities: overrides.priorities ?? [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'US Semis & Nasdaq Tech (NVDA/MSFT)',
        keywords: ['nvidia', 'nvda', 'nasdaq', 'fed', 'rates', 'inflation'],
        exposureContext: 'Long US semiconductor and hyperscaler equities sensitive to real yields.',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'US Money-Center Banks & Credit (JPM/HYG)',
        keywords: ['jpm', 'bank', 'credit', 'spread', 'fed', 'rates', 'yield curve'],
        exposureContext: 'US banking and corporate credit exposure sensitive to curve slope and OAS.',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Pakistan Energy Import & PKR Macro',
        keywords: ['pakistan', 'pkr', 'sbp', 'brent', 'crude', 'hormuz', 'diesel'],
        exposureContext: 'Karachi energy importer sensitive to Brent crude spikes and PKR liquidity.',
      },
    ],
    ...overrides,
  };
}

test('Phase 3a: Amazon Bedrock provider config, routing modes, JSON extraction, and error classification', () => {
  assert.equal(resolveLlmProviderMode({}), 'auto');
  assert.equal(resolveLlmProviderMode({ LLM_PROVIDER: 'bedrock' }), 'bedrock');
  assert.equal(resolveLlmProviderMode({ LLM_PROVIDER: 'GEMINI' }), 'gemini');

  const cfg = resolveBedrockConfig({
    AWS_BEDROCK_REGION: 'us-west-2',
    BEDROCK_MODEL_STAGE1: 'us.anthropic.claude-sonnet-4-20250514-v1:0',
    BEDROCK_MODEL_STAGE2: 'us.amazon.nova-lite-v1:0',
  });
  assert.equal(cfg.region, 'us-west-2');
  assert.equal(cfg.stage1Model, 'us.anthropic.claude-sonnet-4-20250514-v1:0');
  assert.equal(cfg.stage2Model, 'us.amazon.nova-lite-v1:0');

  assert.equal(isAutoLlmSynthesisEnabled({ LLM_PROVIDER: 'bedrock' }), true);
  assert.equal(isAutoLlmSynthesisEnabled({ LLM_PROVIDER: 'gemini' }), false);
  assert.equal(
    isAutoLlmSynthesisEnabled({ LLM_PROVIDER: 'bedrock', ENABLE_AUTO_LLM_SYNTHESIS: 'false' }),
    false
  );
  assert.equal(getDailyLlmCallCap({}), 200);
  assert.equal(getDailyLlmCallCap({ DAILY_LLM_CALL_CAP: '40' }), 40);

  const bedrockOnly = hasConfiguredSynthesisProvider({ LLM_PROVIDER: 'bedrock' });
  assert.equal(bedrockOnly.available, true);
  assert.equal(bedrockOnly.primary, 'bedrock');
  assert.equal(bedrockOnly.failover, null);

  const hybridAuto = hasConfiguredSynthesisProvider({
    LLM_PROVIDER: 'auto',
    GEMINI_API_KEY: 'test-key-placeholder',
    AWS_BEDROCK_REGION: 'us-east-1',
  });
  assert.equal(hybridAuto.primary, 'gemini');
  assert.equal(hybridAuto.failover, 'bedrock');

  const rawWrapped = 'Here is the JSON:\n```json\n{"headline":"Clean","ok":true}\n```';
  assert.equal(extractJsonObjectString(rawWrapped), '{"headline":"Clean","ok":true}');

  const throttled = classifyBedrockError(new Error('ThrottlingException: Rate exceeded'));
  assert.equal(throttled.isQuota, true);

  const denied = classifyBedrockError(new Error('AccessDeniedException: missing bedrock:InvokeModel'));
  assert.equal(denied.isModelAccess, true);

  const expired = classifyBedrockError(new Error('CredentialsProviderError: Could not load credentials'));
  assert.equal(expired.isAuth, true);

  assert.ok(resolveSecEdgarUserAgent({}).includes('@'));
  assert.equal(
    resolveSecEdgarUserAgent({ SEC_EDGAR_USER_AGENT: 'CustomOrg/1.0 (sec@example.com)' }),
    'CustomOrg/1.0 (sec@example.com)'
  );
});

test('Phase 3b: Stage-1 & Stage-2 Amazon Bedrock synthesis enforces Zero-Advice reject-and-regenerate', async () => {
  const wireEvt = makeEvent({
    headline: 'Federal Reserve holds benchmark rate at 4.50% citing persistent core services inflation',
    processingTier: 'Direct Verified Wire',
  });
  const baseRegime = deriveMarketRegimeSnapshot(null);

  const buildMockMultiLens = (advisoryViolation: boolean) =>
    JSON.stringify({
      what_happened: {
        verified_catalyst: 'Federal Reserve maintained its benchmark rate at 4.50% citing sticky core services inflation.',
        confirmed_facts: ['FOMC held policy rate steady at 4.50%.'],
        cross_institutional_corroboration: 'Corroborated across Federal Reserve statement and wire coverage.',
      },
      event_buildup_and_sector_actions: {
        buildup_sequence: ['Prior core services CPI prints remained above target.'],
        concerned_sector_actions: ['Treasury front-end yields repriced rate cut timing.'],
        historical_parallel: {
          episode: '2023 Q3 Higher-for-Longer Hold',
          transmission_then: 'Higher real yields compressed long-duration multiples.',
          structural_difference_today: 'Term premium and credit spreads start from tighter baselines.',
        },
      },
      why_it_matters: {
        active_market_direction: {
          nasdaq_1d_pct: null,
          nasdaq_7d_pct: null,
          brent_1d_pct: null,
          brent_7d_pct: null,
          us10y_yield: 4.5,
          dxy: 105.0,
          vix: 18.0,
          regime_tag: 'RATES_REPRICING',
        },
        regime_amplification: advisoryViolation
          ? 'Investors should buy USD and sell tech stocks immediately.'
          : 'Higher-for-longer front-end yields sustain dollar carry while elevating discount rates on duration equities.',
        causal_chain: ['Sticky core services inflation -> delayed easing -> firmer US10Y and DXY.'],
        selected_analytical_lenses: ['Macro Rates & Discount Rate Lens'],
      },
      where_it_lands: {
        matched_user_baskets: ['US Semis & Nasdaq Tech'],
        heaviest_pressure_exposures: ['Long-duration semiconductor and growth equities'],
        insulated_or_beneficiary_exposures: ['Short-duration floating-rate USD cash balances'],
        counterfactual_two_sided_interpretation: advisoryViolation
          ? 'Trim equity exposure before next CPI release.'
          : 'If upcoming Core PCE cools sharply, real-yield pressure could ease rapidly.',
        recovery_horizon_impact: 'Dependent on upcoming 2-month inflation trajectory.',
      },
      what_remains_unconfirmed: ['Next Core PCE release and dot-plot dispersion.'],
    });

  let stage1Calls = 0;
  const stage1Res = await synthesizeMultiLensDossierForEvent({
    event: wireEvt,
    clusterContext: [],
    marketRegime: baseRegime,
    basketConcentrations: [],
    env: { LLM_PROVIDER: 'bedrock', AWS_BEDROCK_REGION: 'us-east-1' },
    bedrockExecutor: async () => {
      stage1Calls += 1;
      return {
        text: buildMockMultiLens(stage1Calls === 1),
        inputTokens: 420,
        outputTokens: 160,
      };
    },
  });

  assert.equal(stage1Calls, 2, 'Stage-1 must reject advisory output on attempt 1 and regenerate via Bedrock');
  assert.equal(stage1Res.aiStatus, 'active');
  assert.equal(stage1Res.event.processingTier, 'AI-Synthesized');
  assert.ok(!/sell tech|trim equity|buy usd/i.test(stage1Res.event.sections.context));

  // Stage-2 Bedrock synthesis test
  const profile = makeProfile();
  const dist = evaluateDistributionPolicy([stage1Res.event], profile);
  const baseline = buildPortfolioWholePicture({
    profile,
    distribution: dist,
    poolEvents: [stage1Res.event],
  });

  const stage2Whole = await synthesizeTailoredPortfolioBrief({
    baseline,
    env: { LLM_PROVIDER: 'bedrock', AWS_BEDROCK_REGION: 'us-east-1' },
    bedrockExecutor: async () => ({
      text: JSON.stringify({
        executiveWholePicture:
          'Federal Reserve rate hold under elevated inflation pressures both US Semis duration multiples and bank funding dynamics while reinforcing dollar carry across emerging markets.',
        stakeSummaries: [
          {
            slot: 1,
            combinedSummary: 'Higher-for-longer discount rates weigh on long-duration US semiconductor multiples.',
            stabilizingFactors: ['Secular AI infrastructure demand remains intact.'],
            pressureFactors: ['Elevated real yields compress valuation multiples.'],
            watchpoints: ['US10Y yield reaction', 'Upcoming Core PCE release'],
          },
          {
            slot: 2,
            combinedSummary: 'Money-center banks face competing forces between asset yields and deposit beta.',
            stabilizingFactors: ['Higher front-end asset yields support gross interest income.'],
            pressureFactors: ['Deposit repricing and tighter financial conditions weigh on credit quality.'],
            watchpoints: ['2s10s curve slope', 'HY OAS credit spreads'],
          },
          {
            slot: 3,
            combinedSummary: 'Firmer USD carry tightens external liquidity conditions for Pakistan import financing.',
            stabilizingFactors: ['Stable Brent pricing limits immediate landed fuel bill expansion.'],
            pressureFactors: ['Stronger US dollar raises external sovereign debt-service pressure.'],
            watchpoints: ['USD/PKR interbank spread', 'SBP reserves'],
          },
        ],
      }),
      inputTokens: 500,
      outputTokens: 180,
    }),
  });

  assert.equal(stage2Whole.synthesisMode, 'gemini_stage2_projected');
  assert.ok(stage2Whole.modelUsed?.startsWith('bedrock:'));
  assert.ok(stage2Whole.neutralityAudit.passed);
});

test('Phase 3c: FRED curve inversion, breakevens, HY OAS credit stress & signed rate preservation', () => {
  const stressMarket: MarketContextSnapshot = {
    updatedAt: '2026-12-17T14:00:00.000Z',
    fx: [{ pair: 'EUR/USD', rate: 1.06, referenceDate: '2026-12-17', change24hPct: -0.5, source: 'Yahoo Finance' }],
    crypto: [],
    commodities: [
      { symbol: 'BRENT', name: 'Brent', priceUsd: 82.0, change24hPct: 1.1, unit: 'bbl', source: 'Yahoo Finance' },
      { symbol: 'NATGAS', name: 'NatGas', priceUsd: 3.4, change24hPct: 7.2, unit: 'MMBtu', source: 'Yahoo Finance' },
    ],
    equities: [
      { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.55, change24hPct: null, changeBps: 9.5, source: 'Yahoo Finance' },
      { symbol: 'US2S10S', name: '2s10s', priceUsd: -0.35, change24hPct: null, changeBps: -8.0, change3dBps: -14.0, source: 'FRED' },
      { symbol: 'BREAKEVEN10Y', name: '10Y BE', priceUsd: 2.58, change24hPct: null, changeBps: 5.5, source: 'FRED' },
      { symbol: 'HY_OAS', name: 'HY OAS', priceUsd: 5.4, change24hPct: null, changeBps: 28.0, source: 'FRED' },
      { symbol: 'IG_OAS', name: 'IG OAS', priceUsd: 1.45, change24hPct: null, changeBps: 7.0, source: 'FRED' },
      { symbol: 'HYG', name: 'HYG', priceUsd: 74.2, change24hPct: -1.15, source: 'Yahoo Finance' },
      { symbol: 'VIX', name: 'VIX', priceUsd: 26.2, change24hPct: 9.0, source: 'Yahoo Finance' },
    ],
    sentiment: null,
    providerStatus: { fx: 'Live', crypto: 'Idle', equities: 'Live', commodities: 'Live', sentiment: 'Idle' },
  };

  // Negative US2S10S (-0.35) MUST be preserved in extractMarketPricesMap
  const priceMap = extractMarketPricesMap(stressMarket);
  assert.equal(priceMap.US2S10S, -0.35);
  assert.equal(priceMap.HY_OAS, 5.4);
  assert.equal(priceMap.NATGAS, 3.4);

  const regime = deriveMarketRegimeSnapshot(stressMarket);
  assert.equal(regime.curve_2s10s_bps, -35);
  assert.equal(regime.breakeven_10y, 2.58);
  assert.equal(regime.hy_oas_bps, 540);
  assert.equal(regime.credit_stress_signal, 'stress');
  assert.ok(regime.active_regimes?.includes('CURVE_INVERSION'));
  assert.ok(regime.active_regimes?.includes('CREDIT_SPREAD_WIDENING'));

  // Credit spread headline routes directly to HYG/HY_OAS and confirms via >=1.25σ move
  const creditEvt = makeEvent({
    headline: 'US high yield credit spread widens sharply as default wave fears hit leveraged loans',
    keywords: ['credit spread', 'high yield', 'hyg', 'default'],
    timestamp: '2026-12-17T13:00:00.000Z',
  });
  const conf = evaluateMarketConfirmation(creditEvt, stressMarket);
  assert.ok(conf.observedBenchmarks.some((b) => b.symbol === 'HYG' || b.symbol === 'HY_OAS'));
  assert.equal(conf.status, 'CONFIRMED');
});

test('Phase 3d: Signed regime-conditional ripples, StakeExposureRole polarity, and sharedFactorStress', () => {
  const invertedCreditRegime: MarketRegimeSnapshot = {
    nasdaq_1d_pct: -2.1,
    nasdaq_7d_pct: -6.2,
    brent_1d_pct: 1.0,
    brent_7d_pct: 2.0,
    us10y_yield: 4.65,
    us10y_change_bps: 10,
    curve_2s10s_bps: -35,
    breakeven_10y: 2.55,
    hy_oas_bps: 530,
    ig_oas_bps: 145,
    credit_stress_signal: 'stress',
    dxy: 106.4,
    vix: 27.5,
    regime_tag: 'CREDIT_SPREAD_WIDENING',
    active_regimes: ['CREDIT_SPREAD_WIDENING', 'CURVE_INVERSION', 'RATES_REPRICING', 'VOLATILITY_SPIKE'],
    captured_at: '2026-12-17T14:00:00.000Z',
  };

  // Signed ripple check
  const hawkishFedEvt = makeEvent({
    headline: 'Federal Reserve delivers hawkish rate hike warning as credit spreads widen',
    keywords: ['fed', 'fomc', 'rate hike', 'hawkish', 'credit', 'spread', 'inflation', 'yield'],
    canonicalDomain: 'macro_rates',
  });
  const ripples = analyzeRipples(
    hawkishFedEvt,
    [PERSONA_SECTORS.us_tech, PERSONA_SECTORS.us_banks],
    3,
    invertedCreditRegime
  );
  assert.ok(ripples.length > 0);
  assert.ok(ripples.every((r) => Boolean(r.signedImpact)));

  // ExposureRole inversion test: short_asset vs long_asset on the exact same hawkish tech shock
  const longProfile = makeProfile({
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'US Semis & Nasdaq (Long NVDA)',
        keywords: ['nvidia', 'nvda', 'fed', 'hawkish', 'rate hike', 'inflation'],
        exposureContext: 'Long US semiconductor duration exposure.',
        exposureSpec: { exposureRole: 'long_asset' },
      },
      {
        slot: 2,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'US Banks & Credit (JPM)',
        keywords: ['jpm', 'bank', 'credit', 'spread', 'fed', 'hawkish', 'rate hike'],
        exposureContext: 'Money-center bank and HY credit exposure.',
        exposureSpec: { exposureRole: 'rate_receiver' },
      },
      {
        slot: 3,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Short Nasdaq Tech Hedge (Inverse)',
        keywords: ['nvidia', 'nvda', 'fed', 'hawkish', 'rate hike', 'inflation'],
        exposureContext: 'Short US tech hedge position.',
        exposureSpec: { exposureRole: 'short_asset' },
      },
    ],
  });

  assert.equal(resolveStakeExposureSpec(longProfile.priorities[2]).exposureRole, 'short_asset');

  const dist = evaluateDistributionPolicy([hawkishFedEvt], longProfile, undefined, undefined, invertedCreditRegime);
  const wp = buildPortfolioWholePicture({
    profile: longProfile,
    distribution: dist,
    poolEvents: [hawkishFedEvt],
    marketRegime: invertedCreditRegime,
  });

  const stake1Cell = wp.matrixRows[0].cells[0];
  const stake2Cell = wp.matrixRows[1].cells[0];
  const stake3Cell = wp.matrixRows[2].cells[0];
  assert.equal(stake1Cell.force, 'pressure', 'Long US tech faces pressure under inflation-led rates repricing');
  assert.equal(stake2Cell.force, 'pressure', 'Banks flip to outright pressure under CURVE_INVERSION + CREDIT_SPREAD_WIDENING');
  assert.equal(stake3Cell.force, 'supportive', 'Short tech exposure inverts hawkish pressure into supportive');

  // Shared factor concentration must detect that the same shock hit Stake 01 and Stake 02 simultaneously
  assert.ok((wp.sharedFactorStress?.length ?? 0) >= 1);
  assert.ok(wp.sharedFactorStress![0].affectedStakeSlots.includes(1));
  assert.ok(wp.sharedFactorStress![0].affectedStakeSlots.includes(2));
  assert.ok(wp.regimeNote.includes('2s10s -35bps'));
  assert.ok(wp.regimeNote.includes('HY OAS 530bps'));
});

test('Phase 3e: Auto-calibration runs in strict shadow mode (never mutates user keywords) with base-rate & Brier metrics', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-p3-cal-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    db.seedIfEmpty([]);
    const profile = db.getAllUserProfiles()[0];
    const originalKeywordsBefore = JSON.stringify(profile.priorities.map((p) => p.keywords));

    // Seed 4 dispatched hawkish Fed events across 4 distinct days where yields barely moved (<1.25σ -> false_alarm)
    // so calibration would want to demote the keyword if not in shadow mode.
    const events: CentralPoolEvent[] = [];
    for (let i = 1; i <= 4; i++) {
      const day = 12 + i;
      const ev = makeEvent({
        id: `cal-evt-${i}`,
        accessionCode: `GA-2026-12${day}-9${i}`,
        clusterId: `cluster-cal-${i}`,
        headline: `Federal Reserve hawkish rate hike warning update #${i}`,
        timestamp: `2026-12-${day}T0${i}:00:00.000Z`,
        dateKey: `2026-12-${day}`,
        keywords: [...profile.priorities[0].keywords.slice(0, 3), 'fed', 'hawkish', 'rate hike'],
      });
      events.push(ev);
    }
    db.ingestCanonicalBatchAtomic(events);
    db.recordDecisionAuditBatchAtomic(
      events.map((ev, idx) => ({
        auditId: `aud-shadow-${idx}`,
        sweepId: 'swp-shadow',
        accessionId: ev.accessionCode,
        userId: profile.id,
        matchedStakes: [`P01: ${profile.priorities[0].focusTitle}`],
        deliveryLane: 'at_convenience',
        reasonCode: 'AT_CONVENIENCE_DIRECT_STAKE',
        evaluatedAt: ev.timestamp,
      }))
    );

    const history: MarketContextSnapshot[] = [
      {
        updatedAt: '2026-12-13T00:00:00.000Z',
        fx: [],
        crypto: [],
        commodities: [],
        sentiment: null,
        equities: [
          { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.5, change24hPct: null, changeBps: 0, source: 'snapshot' },
          { symbol: 'NDX', name: 'NDX', priceUsd: 20000, change24hPct: 0.1, source: 'snapshot' },
        ],
        providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
      },
      {
        updatedAt: '2026-12-16T10:00:00.000Z',
        fx: [],
        crypto: [],
        commodities: [],
        sentiment: null,
        equities: [
          // Yields moved slightly (<1.25σ) -> false_alarm
          { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.52, change24hPct: null, changeBps: 2.0, source: 'snapshot' },
          { symbol: 'NDX', name: 'NDX', priceUsd: 20040, change24hPct: 0.2, source: 'snapshot' },
        ],
        providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
      },
    ];

    const outcome = await runDailyCalibration(db, history);
    assert.equal(outcome.shadowMode, true);
    assert.equal(outcome.directionalTotalCount, 4);
    assert.equal(outcome.directionalValidatedCount, 0);
    assert.ok(outcome.baseRateHitPct !== null);
    assert.ok(outcome.brierScore !== null && outcome.brierScore > 0);

    // User profile keywords MUST be 100% untouched in shadow mode
    const profileAfter = db.getUserProfile(profile.id)!;
    assert.equal(
      JSON.stringify(profileAfter.priorities.map((p) => p.keywords)),
      originalKeywordsBefore,
      'Shadow mode must NEVER mutate user_profiles.priorities keywords'
    );

    const calLogs = db
      .getDecisionAuditLogs(profile.id, 100)
      .filter((l) => l.reasonCode === 'CALIBRATION_KEYWORD_WEIGHT');
    if (outcome.keywordAdjustments > 0) {
      assert.ok(calLogs.some((l) => l.matchedStakes.some((s) => s.includes('shadow_mode=true'))));
    }
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3f: Entity + Archetype + 12h paraphrase clustering & dated macro schedule lookup', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-p3-cluster-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    const wireA = makeEvent({
      id: 'para-1',
      accessionCode: 'GA-2026-1217-71',
      clusterId: 'cluster-live-para-1',
      headline: 'Federal Reserve holds benchmark rate steady as sticky inflation persists',
      timestamp: '2026-12-17T14:00:00.000Z',
      dateKey: '2026-12-17',
      keywords: ['federal reserve', 'fomc', 'rate decision', 'inflation', 'hawkish'],
      sources: [
        {
          publisher: 'Reuters',
          title: 'Federal Reserve holds benchmark rate steady',
          url: 'https://www.reuters.com/markets/fed-hold-1',
          publishedAt: '2026-12-17T14:00:00.000Z',
          tier: 'Institutional Wire',
        },
      ],
      sourceProviderIds: ['reuters-wire'],
    });
    const wireB = makeEvent({
      id: 'para-2',
      accessionCode: 'GA-2026-1217-72',
      clusterId: 'cluster-live-para-2',
      // Completely paraphrased wording (<62% token overlap), same entity (Powell/Fed) + same archetype within 12h
      headline: 'Powell signals higher-for-longer monetary policy stance on stubborn price pressures',
      timestamp: '2026-12-17T15:30:00.000Z',
      dateKey: '2026-12-17',
      keywords: ['powell', 'fed', 'hawkish', 'higher for longer', 'monetary policy'],
      sources: [
        {
          publisher: 'CNBC',
          title: 'Powell signals higher-for-longer stance',
          url: 'https://www.cnbc.com/2026/12/17/powell-stance',
          publishedAt: '2026-12-17T15:30:00.000Z',
          tier: 'Institutional Wire',
        },
      ],
      sourceProviderIds: ['cnbc-markets'],
    });

    const ingestRes = db.ingestCanonicalBatchAtomic([wireA, wireB]);
    assert.equal(ingestRes.addedCount, 1, 'Paraphrased same-entity same-archetype wires within 12h should cluster');
    assert.equal(ingestRes.deduplicatedCount, 1);

    const stored = db.getAllCanonicalEvents(20).find((e) => e.accessionCode === 'GA-2026-1217-71');
    assert.ok(stored);
    assert.equal(stored!.sources.length, 2);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Dated upcoming macro schedule lookup
  const upcoming = getUpcomingScheduledCatalysts('2026-12-17T00:00:00Z', 10);
  assert.ok(upcoming.length >= 3, 'Should return dated ECB, BoE, BoJ, SBP, and Core PCE releases within 10 days');
  assert.ok(upcoming[0].hoursUntil <= upcoming[upcoming.length - 1].hoursUntil);
});
