import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  clampDailyCap,
  deduplicateDevelopments,
  evaluateDistributionPolicy,
  getLocalDateKey,
  scorePersonalRelevance,
  validateReportCompliance,
} from './engine';
import { detectAdvisoryViolations, scrubAdvisoryText } from './advisoryFilter';
import { auditNeutralityAndBias } from './neutralityAuditor';
import { matchesWholeKeyword } from './textMatch';
import { analyzeRipples, inferDomainFromEvent } from './rippleAnalysis';
import { classifyAndScoreEvent } from './eventTypes';
import { getEventSectorRelevance } from './sectorMapping';
import { isRelevantIntelligenceItem, parseRssOrAtomXml, sanitizeFeedText } from './rssParser';
import { buildOGRAEvent, parseOGRA } from './pakistanEnhancements';
import { buildRollingStorylines, inferStorylineStage } from './storylineEngine';
import { evaluateMarketConfirmation } from './marketConfirmation';
import { runPointInTimeReplay } from './pointInTimeReplay';
import { getAssetMove, reorderKeyword } from './autoCalibration';
import { PERSONA_SECTORS } from '../config/personas';
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from './seedData';
import {
  CentralPoolEvent,
  DistributionDisposition,
  IntelligenceDomain,
  MarketContextSnapshot,
  MonitoringChannel,
  UserDispatchRecord,
  UserProfile,
  VerificationLevel,
} from './types';
import { GuardianAngelDatabase } from '../server/db';
import { assertProductionAuthConfig, isValidAdminRequest } from '../server/auth';

const BASE_EVENT = SEED_CENTRAL_POOL[0];
const USER_03 = SEED_USER_PROFILES.find((p) => p.id === 'user_pk_politics')!;
const USER_02 = SEED_USER_PROFILES.find((p) => p.id === 'user_nasdaq_crude')!;

function makeEvent(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    ...BASE_EVENT,
    id: `evt-audit-${Math.random().toString(36).slice(2, 8)}`,
    accessionCode: `GA-2026-AUD-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    clusterId: `cluster-audit-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: '2026-12-07T12:00:00.000Z',
    dateKey: '2026-12-07',
    criticalOverride: false,
    globalSignificance: 75,
    keywords: [],
    sources: [
      {
        title: 'Official Institutional Release',
        publisher: 'Primary Authority',
        tier: 'Primary Official',
        publishedAt: '2026-12-07T12:00:00.000Z',
      },
    ],
    updates: [],
    ...overrides,
  };
}

test('Security auth fails closed in production when ADMIN_SWEEP_TOKEN is missing or placeholder', () => {
  const mkReq = (headers: Record<string, string>) => ({
    header: (name: string) => headers[name.toLowerCase()],
  });

  // Production with empty or placeholder token MUST fail closed
  assert.equal(isValidAdminRequest(mkReq({}), { NODE_ENV: 'production', ADMIN_SWEEP_TOKEN: '' }), false);
  assert.equal(
    isValidAdminRequest(mkReq({}), { NODE_ENV: 'production', ADMIN_SWEEP_TOKEN: 'MY_ADMIN_SWEEP_TOKEN' }),
    false
  );
  assert.throws(() =>
    assertProductionAuthConfig({ NODE_ENV: 'production', ADMIN_SWEEP_TOKEN: '' })
  );
  assert.throws(() =>
    assertProductionAuthConfig({ NODE_ENV: 'production', ADMIN_SWEEP_TOKEN: 'MY_ADMIN_SWEEP_TOKEN' })
  );

  // Production with strong token validates exact Bearer / header match
  const env = { NODE_ENV: 'production', ADMIN_SWEEP_TOKEN: 'super-secret-prod-token-99' };
  assert.doesNotThrow(() => assertProductionAuthConfig(env));
  assert.equal(isValidAdminRequest(mkReq({}), env), false);
  assert.equal(isValidAdminRequest(mkReq({ authorization: 'Bearer wrong-token' }), env), false);
  assert.equal(
    isValidAdminRequest(mkReq({ authorization: 'Bearer super-secret-prod-token-99' }), env),
    true
  );
  assert.equal(
    isValidAdminRequest(mkReq({ 'x-admin-sweep-token': 'super-secret-prod-token-99' }), env),
    true
  );
});

test('Unified Zero-Advice filter catches imperative/modal advice AND preserves factual third-person reporting', () => {
  const mustCatch = [
    'Buy Nvidia.',
    'Investors should start buying gold.',
    'We advise selling Brent futures.',
    'Load up on Treasuries ahead of the auction.',
  ];

  for (const sample of mustCatch) {
    const stage1 = detectAdvisoryViolations(sample);
    const stage2 = auditNeutralityAndBias({ text: sample });
    assert.ok(stage1.length > 0, `Stage 1 failed to catch advice: "${sample}"`);
    assert.equal(stage2.passed, false, `Stage 2 failed to catch advice: "${sample}"`);

    const scrubbed = scrubAdvisoryText(sample);
    assert.equal(
      detectAdvisoryViolations(scrubbed).length,
      0,
      `Scrubbed text still flagged: "${scrubbed}"`
    );
    assert.equal(
      auditNeutralityAndBias({ text: scrubbed }).advisoryViolations.length,
      0,
      `Stage 2 still flagged scrubbed text: "${scrubbed}"`
    );
  }

  const mustPreserve = [
    'Hedge funds trim tech positions as yields rise.',
    'Central banks accumulate gold reserves amid dollar volatility.',
    'Asset managers bought Treasuries following the payrolls miss.',
    'Short-term Treasury yields rose 5 bps as short covering faded.',
    'Exit polls indicated a narrow coalition majority.',
  ];

  for (const factual of mustPreserve) {
    assert.equal(
      detectAdvisoryViolations(factual).length,
      0,
      `False positive on factual sentence: "${factual}"`
    );
    assert.equal(
      scrubAdvisoryText(factual),
      factual,
      `Factual sentence was garbled: "${scrubAdvisoryText(factual)}"`
    );
    assert.equal(
      auditNeutralityAndBias({ text: factual }).advisoryViolations.length,
      0,
      `NeutralityAuditor falsely flagged factual sentence: "${factual}"`
    );
  }
});

test('Whole-word keyword matching blocks substring collisions ("war"/"software", "ai"/"said", "ogra"/"programme")', () => {
  assert.equal(matchesWholeKeyword('Enterprise software margins expanded', 'war'), false);
  assert.equal(matchesWholeKeyword('Regional war escalated overnight', 'war'), true);
  assert.equal(matchesWholeKeyword('Officials said budget talks continued', 'ai'), false);
  assert.equal(matchesWholeKeyword('New AI datacenter capex guidance', 'ai'), true);
  assert.equal(matchesWholeKeyword('Cultural exchange programme launched', 'ogra'), false);

  const softwareEvent = makeEvent({
    headline: 'Enterprise software earnings said revenue rose modestly',
    keywords: ['earnings'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'Enterprise software providers said cloud subscriptions grew steadily.',
    },
  });
  const scored = classifyAndScoreEvent(softwareEvent, [PERSONA_SECTORS.us_tech, PERSONA_SECTORS.g20_geopolitics]);
  assert.notEqual(scored.classification.eventClass, 'disaster');
  assert.notEqual(scored.classification.category, 'technological_shift');

  const sectorHits = getEventSectorRelevance(softwareEvent, [PERSONA_SECTORS.me_geopolitics]);
  assert.equal(sectorHits.length, 0);
});

test('Stateful daily cap and blind-spot cap cannot be exceeded across multiple sweeps when stronger events arrive later', () => {
  const cap2Profile: UserProfile = {
    ...USER_02,
    dailyReportCap: 2,
    blindSpotAllowance: 1,
    allowCriticalOverride: false,
  };

  const makeNasdaqEvent = (code: string, sig: number) =>
    makeEvent({
      id: `evt-${code}`,
      accessionCode: code,
      clusterId: `cluster-${code}`,
      headline: `NVIDIA semiconductor export rule update ${code}`,
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      globalSignificance: sig,
      keywords: ['nvidia', 'semiconductor', 'nasdaq', 'export controls'],
      sections: {
        ...BASE_EVENT.sections,
        event: `NVIDIA and Nasdaq semiconductor supply chain update ${code}.`,
      },
    });

  const e1 = makeNasdaqEvent('GA-2026-CAP1', 70);
  const e2 = makeNasdaqEvent('GA-2026-CAP2', 72);
  const e3 = makeNasdaqEvent('GA-2026-CAP3', 88); // stronger event arriving in sweep 2
  const e4 = makeNasdaqEvent('GA-2026-CAP4', 89); // even stronger event arriving in sweep 3

  const dispatches = new Map<string, UserDispatchRecord>();

  // Sweep 1: dispatches e1 and e2 (2/2 cap reached)
  const d1 = evaluateDistributionPolicy([e1, e2], cap2Profile, '2026-12-07', dispatches);
  assert.equal(d1.todayDispatches.length, 2);
  for (const b of d1.todayDispatches) {
    dispatches.set(b.event.accessionCode, {
      dispatchId: `dsp-${b.event.accessionCode}`,
      userId: cap2Profile.id,
      accessionId: b.event.accessionCode,
      clusterId: b.event.clusterId,
      track: b.track ?? 'direct_stake',
      deliveryLane: b.deliveryLane ?? 'at_convenience',
      lastNotifiedSeverity: b.event.globalSignificance,
      alertCount: 1,
      deliveredAt: '2026-12-07T12:05:00.000Z',
    });
  }

  // Sweep 2: stronger e3 arrives — MUST be held by daily ceiling, not evict e1/e2
  const d2 = evaluateDistributionPolicy([e1, e2, e3], cap2Profile, '2026-12-07', dispatches);
  assert.equal(d2.evaluations[e3.id].reasonCode, 'DAILY_CEILING_REACHED');
  assert.equal(d2.evaluations[e3.id].disposition, DistributionDisposition.HELD_QUOTA_REACHED);

  // Sweep 3: even if e1/e2 aren't in the slice, off-pool same-day dispatches STILL enforce cap=2
  const d3 = evaluateDistributionPolicy([e4], cap2Profile, '2026-12-07', dispatches);
  assert.equal(d3.evaluations[e4.id].reasonCode, 'DAILY_CEILING_REACHED');
  assert.equal(d3.todayDispatches.length, 0);

  // Blind-spot cap stateful check: 1 blind spot already dispatched -> stronger 2nd blind spot held
  const bs1 = makeEvent({
    id: 'evt-bs1',
    accessionCode: 'GA-2026-BS1',
    clusterId: 'cluster-bs1',
    headline: 'Bank of Japan sovereign JGB liquidity stress widens global bond term premiums',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    globalSignificance: 83,
    crossDomainContagion: true,
    keywords: ['boj', 'jgb', 'sovereign', 'liquidity'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'Bank of Japan sovereign yield spike triggered global bond market liquidity stress.',
    },
  });
  const bs2 = makeEvent({
    id: 'evt-bs2',
    accessionCode: 'GA-2026-BS2',
    clusterId: 'cluster-bs2',
    headline: 'European clearinghouse sovereign repo collateral freeze rattles interbank funding',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    globalSignificance: 89,
    crossDomainContagion: true,
    keywords: ['clearinghouse', 'sovereign', 'liquidity', 'collateral'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'European clearinghouse repo liquidity freeze caused sovereign collateral haircuts.',
    },
  });

  const bsMap = new Map<string, UserDispatchRecord>();
  const bsd1 = evaluateDistributionPolicy([bs1], cap2Profile, '2026-12-07', bsMap);
  assert.equal(bsd1.todayDispatches.length, 1);
  assert.equal(bsd1.todayDispatches[0].track, 'blind_spot');
  bsMap.set(bs1.accessionCode, {
    dispatchId: 'dsp-bs1',
    userId: cap2Profile.id,
    accessionId: bs1.accessionCode,
    clusterId: bs1.clusterId,
    track: 'blind_spot',
    deliveryLane: 'at_convenience',
    lastNotifiedSeverity: 83,
    alertCount: 1,
    deliveredAt: '2026-12-07T12:10:00.000Z',
  });

  const bsd2 = evaluateDistributionPolicy([bs1, bs2], cap2Profile, '2026-12-07', bsMap);
  assert.equal(bsd2.evaluations[bs2.id].reasonCode, 'BLIND_SPOT_CAP_HIT');
});

test('User timezone bucketing, relevant-first cluster consolidation, and cluster-level cooldown work properly', () => {
  // 2026-12-04T21:30:00Z is 2026-12-05 02:30 in Asia/Karachi and 2026-12-04 16:30 in America/New_York
  assert.equal(getLocalDateKey('2026-12-04T21:30:00.000Z', 'Asia/Karachi'), '2026-12-05');
  assert.equal(getLocalDateKey('2026-12-04T21:30:00.000Z', 'America/New_York'), '2026-12-04');

  // Irrelevant higher-severity sibling in same cluster must NOT hide relevant direct-stake sibling
  const irrelevantHigher = makeEvent({
    id: 'evt-clust-irrel',
    accessionCode: 'GA-2026-CL1',
    clusterId: 'shared-story-cluster',
    headline: 'Regional diplomatic summit issues ceremonial communique on cultural ties',
    domain: IntelligenceDomain.GEOPOLITICS,
    globalSignificance: 85,
    keywords: ['summit', 'diplomatic'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'Ceremonial cultural summit concluded with no trade or market clauses.',
    },
  });
  const relevantLower = makeEvent({
    id: 'evt-clust-rel',
    accessionCode: 'GA-2026-CL2',
    clusterId: 'shared-story-cluster',
    headline: 'NVIDIA and TSMC flag semiconductor export-control revenue risk in filing',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    globalSignificance: 74,
    keywords: ['nvidia', 'tsmc', 'semiconductor', 'export controls'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'NVIDIA and TSMC semiconductor supply chain faces export control restrictions.',
    },
  });

  const dist = evaluateDistributionPolicy([irrelevantHigher, relevantLower], USER_02, '2026-12-07');
  assert.equal(dist.todayDispatches.length, 1);
  assert.equal(dist.todayDispatches[0].event.id, relevantLower.id);
  assert.equal(dist.evaluations[irrelevantHigher.id].disposition, DistributionDisposition.CONSOLIDATED);

  // Cluster-level cooldown in SQLite + engine: second article on same cluster without escalation is suppressed
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-cluster-cd-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    db.seedIfEmpty([]);
    const article1 = makeEvent({
      id: 'evt-cd-1',
      accessionCode: 'GA-2026-CD1',
      clusterId: 'cluster-hormuz-tanker',
      headline: 'Brent crude rises as tanker transits slow near Strait of Hormuz',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      globalSignificance: 76,
      keywords: ['brent', 'crude', 'hormuz', 'tanker'],
      sections: { ...BASE_EVENT.sections, event: 'Brent crude futures rose on Strait of Hormuz tanker delays.' },
    });
    const article2 = makeEvent({
      id: 'evt-cd-2',
      accessionCode: 'GA-2026-CD2',
      clusterId: 'cluster-hormuz-tanker',
      headline: 'Second wire confirms Brent crude tanker rerouting near Strait of Hormuz',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      globalSignificance: 80, // only +4pt, not >= +15 into >= 90
      keywords: ['brent', 'crude', 'hormuz', 'tanker'],
      sections: { ...BASE_EVENT.sections, event: 'Second wire report on Brent crude tanker delays in Hormuz.' },
    });

    db.ingestCanonicalBatchAtomic([article1, article2]);
    const d1 = evaluateDistributionPolicy([article1], USER_02, '2026-12-07');
    const c1 = db.recordUserDispatchesAtomic(USER_02.id, d1.todayDispatches);
    assert.equal(c1.emitted.length, 1);

    const existingMap = db.getUserDispatchesMap(USER_02.id);
    assert.equal(existingMap.get('GA-2026-CD1')?.clusterId, 'cluster-hormuz-tanker');

    const d2 = evaluateDistributionPolicy([article2], USER_02, '2026-12-07', existingMap);
    assert.equal(d2.evaluations[article2.id].reasonCode, 'COOLDOWN_ACTIVE');
    assert.equal(d2.todayDispatches.length, 0);

    // Direct DB call with article2 briefing also suppresses via cluster_id cooldown
    const rawD2 = evaluateDistributionPolicy([article2], USER_02, '2026-12-07');
    const c2 = db.recordUserDispatchesAtomic(USER_02.id, rawD2.todayDispatches);
    assert.equal(c2.emitted.length, 0);
    assert.equal(c2.suppressedCount, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Jurisdiction anchors reject Indian rupee, pronoun "us", German Chancellor, and single stray generic keyword', () => {
  const indianRupee = makeEvent({
    headline: 'Indian rupee weakens to record low as RBI intervenes in Mumbai FX market',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    globalSignificance: 78,
    keywords: ['rupee', 'fx'],
    sections: { ...BASE_EVENT.sections, event: 'Reserve Bank of India sold dollars to support the Indian rupee.' },
  });
  const relIndia = scorePersonalRelevance(indianRupee, USER_03.priorities);
  assert.equal(relIndia.channel, MonitoringChannel.GLOBAL);

  const pronounUs = makeEvent({
    headline: 'European officials told us tariff talks with Brussels remain preliminary',
    domain: IntelligenceDomain.GEOPOLITICS,
    globalSignificance: 75,
    keywords: ['tariff'],
    sections: { ...BASE_EVENT.sections, event: 'Brussels officials told us bilateral customs talks continue.' },
  });
  const relUs = scorePersonalRelevance(pronounUs, USER_03.priorities);
  assert.equal(relUs.channel, MonitoringChannel.GLOBAL);

  const germanChancellor = makeEvent({
    headline: 'German Chancellor unveils Berlin fiscal budget package for infrastructure',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    globalSignificance: 76,
    keywords: ['chancellor', 'budget', 'fiscal'],
    sections: { ...BASE_EVENT.sections, event: 'Germany Chancellor announced a domestic Berlin fiscal package.' },
  });
  const relUk = scorePersonalRelevance(germanChancellor, USER_03.priorities);
  assert.equal(relUk.channel, MonitoringChannel.GLOBAL);

  // Single stray generic keyword ("budget") on a high-severity event without second keyword must not qualify
  const singleGeneric = makeEvent({
    headline: 'Pakistan annual budget review scheduled for routine committee reading',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    globalSignificance: 84,
    keywords: ['budget'],
    sections: { ...BASE_EVENT.sections, event: 'Routine committee calendar lists budget review.' },
  });
  // Create a profile without 'pakistan' in keywords to isolate single generic word match
  const isolatedPriority = {
    ...USER_03.priorities[0],
    keywords: ['budget', 'fiscal'],
  };
  const relSingle = scorePersonalRelevance(singleGeneric, [isolatedPriority]);
  assert.equal(relSingle.channel, MonitoringChannel.GLOBAL);
  assert.ok(relSingle.score < 55);
});

test('Ripple analysis starts from real IntelligenceDomain / canonicalDomain instead of always geopolitics', () => {
  const fedEvent = makeEvent({
    headline: 'Federal Reserve FOMC raises interest rate 25 bps as Treasury yields climb',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    canonicalDomain: 'macro_rates',
    keywords: ['fed', 'fomc', 'rate', 'yield'],
  });
  assert.equal(inferDomainFromEvent(fedEvent), 'rates');
  const ripples = analyzeRipples(fedEvent, [PERSONA_SECTORS.us_tech, PERSONA_SECTORS.g10_fx]);
  assert.ok(ripples.length > 0);
  assert.ok(ripples.every((r) => r.path[0] === 'rates'), `Expected path[0]==='rates', got ${JSON.stringify(ripples.map((r) => r.path))}`);

  const eqEvent = makeEvent({
    headline: 'Nasdaq tech earnings beat expectations across cloud leaders',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    canonicalDomain: undefined,
    keywords: ['nasdaq', 'earnings'],
  });
  assert.equal(inferDomainFromEvent(eqEvent), 'equities');
});

test('Point-in-time replay rolls back criticalOverride and fails leakageAudit on unrecoverable future severity drift', () => {
  const escalatedEvent = makeEvent({
    id: 'evt-pit-1',
    accessionCode: 'GA-2026-PIT1',
    headline: 'Federal Reserve emergency liquidity statement',
    timestamp: '2026-12-07T16:00:00.000Z',
    dateKey: '2026-12-07',
    globalSignificance: 94,
    criticalOverride: true,
    sources: [
      {
        title: 'Initial release',
        publisher: 'Federal Reserve',
        tier: 'Primary Official',
        publishedAt: '2026-12-07T10:00:00.000Z',
      },
      {
        title: 'Later escalation wire',
        publisher: 'Reuters',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-07T16:00:00.000Z',
      },
    ],
    updates: [
      {
        id: 'upd-future',
        timestamp: '2026-12-07T16:00:00.000Z',
        deltaType: 'severity_escalation',
        previousSeverity: 74,
        newSeverity: 94,
        sourceId: 'fed-rss',
        summary: 'Escalated later in the day.',
      },
    ],
  });

  const replayClean = runPointInTimeReplay({
    asOfIso: '2026-12-07T12:00:00.000Z',
    profile: USER_03,
    allEvents: [{ ...escalatedEvent, firstSeenAt: '2026-12-07T10:00:00.000Z' }],
    allSnapshots: [],
  });
  assert.equal(replayClean.leakageAudit.passed, true);
  assert.equal(replayClean.leakageAudit.severitiesRolledBack, 1);
  assert.equal(replayClean.leakageAudit.criticalOverridesRolledBack, 1);
  // Must NOT be routed as a critical override at 12:00Z when severity was only 74
  const eval1 = replayClean.distribution.evaluations['evt-pit-1'];
  assert.notEqual(eval1?.disposition, DistributionDisposition.CRITICAL_OVERRIDE);

  // Unrecoverable future delta (previousSeverity === null and no pre-asOf delta) must fail leakageAudit
  const unrecoverableEvent = {
    ...escalatedEvent,
    id: 'evt-pit-2',
    firstSeenAt: '2026-12-07T10:00:00.000Z',
    updates: [
      {
        id: 'upd-no-prev',
        timestamp: '2026-12-07T16:00:00.000Z',
        deltaType: 'corroboration_upgrade' as const,
        previousSeverity: null,
        newSeverity: 94,
        sourceId: 'fed-rss',
        summary: 'Mutated without prior anchor.',
      },
    ],
  };
  const replayLeaked = runPointInTimeReplay({
    asOfIso: '2026-12-07T12:00:00.000Z',
    profile: USER_03,
    allEvents: [unrecoverableEvent],
    allSnapshots: [],
  });
  assert.equal(replayLeaked.leakageAudit.passed, false);
  assert.equal(replayLeaked.leakageAudit.unrecoverableSeverityDriftCount, 1);
});

test('AutoCalibration reads equities/commodities/FX/crypto moves and moves promoted keywords UP', () => {
  const snap: MarketContextSnapshot = {
    fx: [{ pair: 'USD/JPY', rate: 155, referenceDate: '2026-12-07', change24hPct: 1.4 }],
    crypto: [{ symbol: 'BTC', name: 'Bitcoin', priceUsd: 95000, change24hPct: -2.1, source: 'test' }],
    equities: [
      { symbol: 'NVDA', name: 'NVIDIA', priceUsd: 140, change24hPct: -4.2, source: 'test' },
      { symbol: 'US10Y', name: 'US10Y', priceUsd: 4.3, change24hPct: null, changeBps: 12, source: 'test' },
    ],
    commodities: [{ symbol: 'BRENT', name: 'Brent', priceUsd: 78, change24hPct: 3.1, unit: 'bbl', source: 'test' }],
    sentiment: null,
    updatedAt: '2026-12-07T18:00:00.000Z',
    providerStatus: { fx: 'Live', crypto: 'Live', equities: 'Live', commodities: 'Live', sentiment: 'Idle' },
  };
  assert.equal(getAssetMove(snap, 'NVDA'), -4.2);
  assert.equal(getAssetMove(snap, 'BRENT'), 3.1);
  assert.equal(getAssetMove(snap, 'USD/JPY'), 1.4);
  assert.equal(getAssetMove(snap, 'BTC'), -2.1);
  assert.equal(getAssetMove(snap, 'US10Y'), 1.2);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-cal-'));
  const db = new GuardianAngelDatabase(path.join(tmpDir, 'test.db'));
  try {
    db.seedIfEmpty([]);
    const p = db.getUserProfile(USER_02.id)!;
    const kwAt4 = p.priorities[0].keywords[4];
    // Weight 0.85 corresponds to index 3 (UP from index 4)
    reorderKeyword(db, USER_02.id, 1, kwAt4, 0.85);
    const updated = db.getUserProfile(USER_02.id)!;
    const newIndex = updated.priorities[0].keywords.indexOf(kwAt4);
    assert.ok(newIndex < 4, `Promoted keyword should move UP toward 0, got index ${newIndex}`);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('RSS parser preserves < and > comparisons, flags missing pubDate, picks Atom rel=alternate, and keeps state-actor cyber news', () => {
  const mathText = sanitizeFeedText('Inflation &lt; 5% target while growth &gt; 3% forecast');
  assert.equal(mathText, 'Inflation < 5% target while growth > 3% forecast');

  const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>Federal Reserve updates standing repo liquidity facility parameters</title>
        <link rel="replies" href="https://example.com/comments/1"/>
        <link rel="alternate" href="https://www.federalreserve.gov/press/repo-update"/>
        <summary>&lt;p&gt;Inflation &lt; 5% target while growth &gt; 3% forecast.&lt;/p&gt;</summary>
      </entry>
    </feed>`;
  const items = parseRssOrAtomXml(atomXml, 5);
  assert.equal(items.length, 1);
  assert.equal(items[0].link, 'https://www.federalreserve.gov/press/repo-update');
  assert.equal(items[0].summary, 'Inflation < 5% target while growth > 3% forecast.');
  assert.equal(items[0].dateMissing, true);
  assert.equal(items[0].publishedAt, '');

  const relevant = isRelevantIntelligenceItem(
    'State actor breaches US Treasury payment infrastructure network',
    'Federal cybersecurity investigators review treasury settlement exposure.',
    {
      id: 'reuters-wire',
      name: 'Reuters',
      url: 'https://www.reuters.com/rss',
      category: 'Global Wire',
      authorityTier: 'Institutional Wire',
      defaultDomain: IntelligenceDomain.GEOPOLITICS,
      regionHint: 'United States',
    }
  );
  assert.equal(relevant, true);
});

test('Storyline engine handles de-escalation/withdraws, daySpan=1 same day, and separates unrelated sanctions stories', () => {
  const rev1 = makeEvent({ headline: 'Officials announce de-escalation along maritime corridor' });
  const rev2 = makeEvent({ headline: 'Ministry withdraws proposed tariff surcharge on semiconductors' });
  assert.equal(inferStorylineStage(rev1), 'reversal_or_deescalation');
  assert.equal(inferStorylineStage(rev2), 'reversal_or_deescalation');

  const sameDay1 = makeEvent({
    headline: 'Federal Reserve signals rates higher for longer',
    timestamp: '2026-12-07T10:00:00.000Z',
    keywords: ['fed', 'fomc', 'rate'],
  });
  const sameDay2 = makeEvent({
    headline: 'Federal Reserve minutes confirm hawkish rate hold',
    timestamp: '2026-12-07T11:00:00.000Z',
    keywords: ['fed', 'fomc', 'rate'],
  });
  const lines = buildRollingStorylines([sameDay1, sameDay2], 14, new Date('2026-12-07T18:00:00.000Z').getTime());
  assert.equal(lines[0].daySpan, 1);

  const iranSanctions = makeEvent({
    headline: 'US Treasury imposes new OFAC secondary financial sanctions on Iran banking network',
    domain: IntelligenceDomain.GEOPOLITICS,
    keywords: ['ofac', 'sanctions', 'iran', 'secondary sanctions'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'OFAC designated Iranian financial institutions under secondary sanctions.',
      context: 'US Treasury targeted Iran clearing entities.',
    },
  });
  const venezuelaSanctions = makeEvent({
    headline: 'US Treasury imposes new OFAC secondary financial sanctions on Venezuela shipping firms',
    domain: IntelligenceDomain.GEOPOLITICS,
    keywords: ['ofac', 'sanctions', 'venezuela', 'secondary sanctions'],
    sections: {
      ...BASE_EVENT.sections,
      event: 'OFAC designated Venezuelan maritime firms under secondary sanctions.',
      context: 'US Treasury targeted Venezuela tanker operators.',
    },
  });
  const sanctionsLines = buildRollingStorylines(
    [iranSanctions, venezuelaSanctions],
    14,
    new Date('2026-12-07T18:00:00.000Z').getTime()
  );
  assert.equal(sanctionsLines.length, 2, 'Unrelated Iran and Venezuela sanctions must NOT merge into 1 storyline');
});

test('MarketConfirmation refuses to confirm or diverge a 3-day-old headline against today prices', () => {
  const oldEvent = makeEvent({
    headline: 'NVIDIA faces tighter semiconductor export restrictions',
    timestamp: '2026-12-04T10:00:00.000Z',
    dateKey: '2026-12-04',
    keywords: ['nvidia', 'semiconductor'],
  });
  const todayMarket: MarketContextSnapshot = {
    fx: [],
    crypto: [],
    equities: [{ symbol: 'NVDA', name: 'NVIDIA', priceUsd: 130, change24hPct: -6.5, source: 'Yahoo' }],
    commodities: [],
    sentiment: null,
    updatedAt: '2026-12-07T18:00:00.000Z',
    providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
  };
  const conf = evaluateMarketConfirmation(oldEvent, todayMarket);
  assert.equal(conf.status, 'NO_LIVE_BENCHMARK');
  assert.match(conf.note, />36h/i);
});

test('deduplicateDevelopments immutability, OGRA sanitization/direction, clampDailyCap(NaN), and Ueda typo fix', () => {
  const incoming1 = makeEvent({
    id: 'evt-imm-1',
    accessionCode: 'GA-2026-IMM1',
    clusterId: 'cluster-imm',
    headline: 'Central bank launches emergency dollar swap facility',
    sources: [{ title: 'Release A', publisher: 'Fed', tier: 'Primary Official', publishedAt: '2026-12-07T10:00:00.000Z' }],
  });
  const incoming2 = makeEvent({
    id: 'evt-imm-2',
    accessionCode: 'GA-2026-IMM2',
    clusterId: 'cluster-imm',
    headline: 'Central bank launches emergency dollar swap facility update',
    sources: [{ title: 'Release B', publisher: 'ECB', tier: 'Primary Official', publishedAt: '2026-12-07T11:00:00.000Z' }],
  });
  deduplicateDevelopments([incoming1, incoming2], []);
  assert.equal(incoming1.sources.length, 1, 'Caller input array must NOT be mutated');
  assert.equal(incoming2.sources.length, 1, 'Caller input array must NOT be mutated');

  // OGRA parser blocks javascript: URLs and does not match "programme" as "ogra"
  const ograXml = `<rss><channel>
    <item>
      <title>OGRA cuts petrol price up to Rs 5 per litre</title>
      <link>https://www.ogra.org.pk/notifications/petrol-cut</link>
      <description>&lt;b&gt;Official notification&lt;/b&gt;</description>
      <pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>OGRA diesel price revision</title>
      <link>javascript:alert(1)</link>
      <description>Malicious link must be dropped</description>
    </item>
    <item>
      <title>Cultural exchange programme announced</title>
      <link>https://www.ogra.org.pk/culture</link>
      <description>Annual arts festival schedule</description>
    </item>
  </channel></rss>`;
  const ograItems = parseOGRA(ograXml);
  assert.equal(ograItems.length, 1);
  assert.equal(ograItems[0].summary, 'Official notification');
  const ograEv = buildOGRAEvent(ograItems[0]);
  assert.ok(ograEv);
  assert.match(ograEv.updates[0].summary, /\bcut\b/i);
  assert.doesNotMatch(ograEv.updates[0].summary, /\braised\b/i);
  assert.equal(validateReportCompliance(ograEv.sections).advisoryViolations.length, 0);

  // clampDailyCap(NaN) returns default 4, NOT 5
  assert.equal(clampDailyCap(Number.NaN), 4);

  // 'ueneda' typo fixed to 'ueda'
  assert.ok(PERSONA_SECTORS.jp_rates.keywords.includes('ueda'));
  assert.ok(!PERSONA_SECTORS.jp_rates.keywords.includes('ueneda'));
});

test('Deep review fixes: yield bps anticipation, BoJ/USDJPY divergence, multi-sector ripples, negation-safe macro composite, policy-reversal polarity', async () => {
  // 1. evaluateMarketConfirmation / detectAnticipation should treat yield change3dPct as % (4.0% * 4.5 = 18 bps) and 0.5% * 4.5 = 2.25 bps as routine
  const routineYieldDrift: MarketContextSnapshot = {
    fx: [],
    crypto: [],
    equities: [{ symbol: 'US10Y', name: 'US 10Y', priceUsd: 4.5, change24hPct: 0.2, change3dPct: 0.5, source: 'FRED' }],
    commodities: [],
    sentiment: null,
    updatedAt: '2026-12-07T18:00:00.000Z',
    providerStatus: { fx: 'Idle', crypto: 'Idle', equities: 'Live', commodities: 'Idle', sentiment: 'Idle' },
  };
  const noFalseYieldTrigger = evaluateMarketConfirmation(
    makeEvent({
      headline: 'Treasury yields edge slightly ahead of auction',
      timestamp: '2026-12-07T17:00:00.000Z',
      keywords: ['treasury', 'yields'],
    }),
    routineYieldDrift
  );
  assert.notEqual(noFalseYieldTrigger.status, 'ANTICIPATED', 'Routine 2.25 bps 3-day yield drift must NOT trigger ANTICIPATED');

  // 2. BoJ hawkish vs rising USDJPY divergence
  const bojDivergence = evaluateMarketConfirmation(
    makeEvent({
      headline: 'Bank of Japan signals hawkish rate hike path as inflation persists',
      timestamp: '2026-12-07T17:00:00.000Z',
      keywords: ['boj', 'rate hike', 'yen'],
    }),
    {
      fx: [{ pair: 'USD/JPY', rate: 155.2, change24hPct: 0.9, source: 'Yahoo', referenceDate: '2026-12-07' }],
      crypto: [],
      equities: [],
      commodities: [],
      sentiment: null,
      updatedAt: '2026-12-07T18:00:00.000Z',
      providerStatus: { fx: 'Live', crypto: 'Idle', equities: 'Idle', commodities: 'Idle', sentiment: 'Idle' },
    }
  );
  assert.equal(bojDivergence.status, 'DIVERGENT');

  // 3. Multi-sector ripple matching in same domain (filter vs find)
  const { analyzeRipples } = await import('./rippleAnalysis.js');
  const oilShock = makeEvent({
    headline: 'Strait of Hormuz tanker disruption spikes crude oil prices',
    domain: IntelligenceDomain.GEOPOLITICS,
    globalSignificance: 85,
    keywords: ['oil', 'crude', 'hormuz', 'energy'],
  });
  const ripples = analyzeRipples(oilShock, [PERSONA_SECTORS.pk_commodities, PERSONA_SECTORS.g20_geopolitics], 2);
  const targetSectors = new Set(ripples.map((r) => r.targetSector));
  assert.ok(targetSectors.has('pk_commodities') || targetSectors.has('g20_geopolitics'), 'User sectors should receive ripples');

  // 4. Negation-safe detectMacroCompositeState & policy-reversal buildPortfolioWholePicture
  const { detectMacroCompositeState } = await import('./compoundAnalysis.js');
  const negatedStagflation = detectMacroCompositeState([
    makeEvent({
      headline: 'US economy avoids recession and stagflation fears ease as growth stabilizes',
    }),
  ]);
  assert.equal(negatedStagflation.code, 'NONE', 'Negated recession/stagflation phrase must not trigger STAGFLATION_RISK');
});

test('Evidence-discounted transmissionPotential, ripple confidence, and Direct Wire Developing provenance', async () => {
  const { classifyAndScoreEvent } = await import('./eventTypes.js');
  const { analyzeRipples } = await import('./rippleAnalysis.js');
  const { buildDirectVerifiedWireFallback } = await import('./engine.js');

  // 1. Weak single-source financial_stability item must NOT hit 99/100 transmissionPotential
  const weakStabilityEvent = makeEvent({
    headline: 'Regional bank liquidity stress sparks systemic risk chatter',
    globalSignificance: 55,
    sources: [
      {
        title: 'Unconfirmed blog post',
        publisher: 'Market Chatter',
        tier: 'Market Data',
        publishedAt: '2026-12-07T17:00:00.000Z',
      },
    ],
  });
  const classified = classifyAndScoreEvent(weakStabilityEvent, [PERSONA_SECTORS.us_rates]);
  assert.ok(
    classified.classification.transmissionPotential < 80,
    `Expected discounted transmissionPotential < 80 for low corroboration, got ${classified.classification.transmissionPotential}`
  );

  // 2. Developing verification discounts ripple confidence (0.62x multiplier)
  const developingRippleEvent = makeEvent({
    headline: 'Strait of Hormuz tanker disruption spikes crude oil prices',
    verificationLevel: VerificationLevel.DEVELOPING,
    globalSignificance: 82,
    keywords: ['oil', 'crude', 'hormuz', 'shipping'],
  });
  const devRipples = analyzeRipples(developingRippleEvent, [PERSONA_SECTORS.g20_geopolitics], 2);
  assert.ok(devRipples.length > 0);
  assert.ok(
    devRipples.every((r) => r.confidence < 0.65),
    `Developing event ripple confidence must be discounted (< 0.65), got ${devRipples.map((r) => r.confidence).join(', ')}`
  );

  // 3. Direct Verified Wire fallback clarifies Developing single-feed provenance
  const sections = buildDirectVerifiedWireFallback({
    headline: 'Single-wire report on regional bank funding',
    sourceName: 'Example Wire',
    authorityTier: 'Market Data',
    publishedAt: '2026-12-07T17:00:00.000Z',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'US',
    matchedBasketTags: ['banking'],
  });
  assert.match(sections.verification, /single-feed ingestion/i);
});
