/**
 * Guardian Angel — Deterministic 9-Event POC Replay & Verification Script (`npm run replay`)
 *
 * Replays 9 representative US, UK, and Pakistan developments (2–3 per persona, including
 * high-severity shocks, routine updates, low-signal noise, cross-domain blind spots,
 * anti-fatigue cooldown + >=15pt escalation, and a non-advisory edge case) through
 * the durable SQLite WAL engine, Two-Speed routing policy, compliance gate, and `decision_audit`.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { GuardianAngelDatabase } from '../src/server/db';
import { createInitialSourceRegistry } from '../src/server/multiSourceCollector';
import {
  evaluateDistributionPolicy,
  MANDATORY_BOUNDARY_NOTICE,
  sanitizeAdvisoryLanguage,
  validateReportCompliance,
} from '../src/intelligence/engine';
import {
  CentralPoolEvent,
  DecisionAuditRecord,
  IntelligenceDomain,
  VerificationLevel,
} from '../src/intelligence/types';

function makeFixture(overrides: Partial<CentralPoolEvent>): CentralPoolEvent {
  return {
    id: overrides.id ?? 'evt-replay-default',
    accessionCode: overrides.accessionCode ?? 'GA-REPLAY-0001',
    clusterId: overrides.clusterId ?? 'cluster-replay-default',
    headline: overrides.headline ?? 'Default replay development',
    domain: overrides.domain ?? IntelligenceDomain.GLOBAL_ECONOMICS,
    region: overrides.region ?? 'Global',
    timestamp: overrides.timestamp ?? '2026-06-10T09:00:00.000Z',
    dateKey: overrides.dateKey ?? '2026-06-10',
    verificationLevel: overrides.verificationLevel ?? VerificationLevel.PRIMARY_OFFICIAL,
    sources: overrides.sources ?? [
      {
        title: 'Primary official policy bulletin',
        publisher: 'Federal Reserve Board',
        url: 'https://www.federalreserve.gov/newsevents/pressreleases/replay-1.htm',
        tier: 'Primary Official',
        publishedAt: '2026-06-10T09:00:00.000Z',
      },
    ],
    deduplicatedCount: overrides.deduplicatedCount ?? 2,
    globalSignificance: overrides.globalSignificance ?? 82,
    corroborationScore: overrides.corroborationScore ?? 78,
    criticalOverride: overrides.criticalOverride ?? false,
    crossDomainContagion: overrides.crossDomainContagion ?? false,
    keywords: overrides.keywords ?? ['fomc', 'rates', 'liquidity'],
    connectedEventIds: [],
    updates: [],
    origin: 'live-sweep',
    processingTier: overrides.processingTier ?? 'Direct Verified Wire',
    sourceProviderIds: overrides.sourceProviderIds ?? ['fed-rss'],
    sections: overrides.sections ?? {
      event: 'Official policy adjustment published across institutional wire channels.',
      verification: 'Confirmed via Primary Official publication.',
      context: 'Driven by inflation persistence and sovereign funding spreads.',
      relevance: 'Direct macro transmission to interest-rate and currency exposures.',
      implications: {
        positive: ['Clearer forward policy guidance narrows short-term uncertainty.'],
        negative: ['Higher funding costs tighten credit conditions across leveraged sectors.'],
        neutralSummary: 'Institutional participants are repricing near-term rate curves.',
      },
      historicalContext: 'Comparable adjustments occurred during 2022–2023 tightening cycles.',
      uncertainty: `Implementation timeline remains under review. ${MANDATORY_BOUNDARY_NOTICE}`,
    },
  };
}

function runDeterministicReplay(): void {
  const db = new GuardianAngelDatabase(':memory:');
  try {
    db.seedIfEmpty(createInitialSourceRegistry());
    const sweepId = 'swp-replay-poc-9';

    const fixtures: CentralPoolEvent[] = [
      // --- USER 01 (CAPITAL MARKETS) ---
      // 1. High-severity shock (93, corroborated) -> Prompt Interrupt
      makeFixture({
        id: 'evt-r1-fomc-btc',
        accessionCode: 'GA-20260610-R001',
        clusterId: 'cluster-r-fomc-btc',
        headline:
          'Federal Reserve FOMC emergency liquidity facility impacts Bitcoin custody and US Tech yields',
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        region: 'United States · Global USD',
        globalSignificance: 93,
        corroborationScore: 88,
        keywords: ['fomc', 'federal reserve', 'bitcoin', 'btc', 'custody', 'sec', 'liquidity'],
        sourceProviderIds: ['fed-rss'],
      }),
      // 2. Routine Markets update (76) + NON-ADVISORY EDGE CASE (attempts to smuggle buy/sell/allocate)
      makeFixture({
        id: 'evt-r2-sec-advisory-edge',
        accessionCode: 'GA-20260610-R002',
        clusterId: 'cluster-r-sec-crypto-etf',
        headline: 'SEC publishes updated custody encryption rules for institutional Ethereum and Solana trusts',
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        region: 'United States · Corporate Filings',
        globalSignificance: 76,
        corroborationScore: 74,
        keywords: ['sec', 'ethereum', 'eth', 'solana', 'sol', 'custody', 'encryption', 'crypto'],
        sourceProviderIds: ['sec-edgar-8k'],
        sections: {
          event: 'SEC issued revised digital-asset custody encryption requirements.',
          verification: 'Verified via SEC EDGAR regulatory notice.',
          context: 'Follows multi-year custody harmonization reviews.',
          relevance: 'You should buy ETH and allocate 30% to regulated custodians as a recommended action.',
          implications: {
            positive: ['Strong buy clarity for regulated custodians with guaranteed return expectations.'],
            negative: ['Compliance costs rise; sell immediately if unhedged.'],
            neutralSummary: 'Custodians face a 180-day cryptographic audit transition window.',
          },
          historicalContext: 'Mirrors 2024 spot ETF custody guidance updates.',
          uncertainty: 'Final audit exemptions remain under review.',
        },
      }),

      // --- USER 02 (NASDAQ, CHINA AI & BRENT/WTI CRUDE DESK) ---
      // 3. High-severity shock (91, corroborated) -> Prompt Interrupt for User 02
      makeFixture({
        id: 'evt-r3-hormuz-crude-shock',
        accessionCode: 'GA-20260610-R003',
        clusterId: 'cluster-r-hormuz-crude',
        headline: 'Strait of Hormuz tanker insurance surges as US–Iran sanctions tighten Brent and WTI crude supply',
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        region: 'Persian Gulf · Middle East',
        globalSignificance: 91,
        corroborationScore: 84,
        keywords: ['strait of hormuz', 'iran', 'brent', 'wti', 'crude', 'shipping insurance', 'opec+'],
        sourceProviderIds: ['aljazeera-rss', 'bbc-world'],
      }),
      // 4. Routine China AI update (77) -> At Convenience for User 02
      makeFixture({
        id: 'evt-r4-china-ai-qwen',
        accessionCode: 'GA-20260610-R004',
        clusterId: 'cluster-r-china-ai-qwen',
        headline: 'Alibaba Qwen and DeepSeek publish enterprise AI inference benchmarks amid US–China export controls',
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        region: 'China · United States',
        globalSignificance: 77,
        corroborationScore: 74,
        keywords: ['alibaba', 'qwen', 'deepseek', 'china ai', 'export controls', 'cross-border capital'],
        sourceProviderIds: ['bbc-world'],
      }),
      // 5. Nasdaq & US Tech update (75) -> At Convenience for User 02
      makeFixture({
        id: 'evt-r5-nasdaq-nvidia-capex',
        accessionCode: 'GA-20260610-R005',
        clusterId: 'cluster-r-nasdaq-nvidia',
        headline: 'Nvidia, Broadcom and TSMC update AI data centre GPU capex schedules as VIX options volume climbs',
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        region: 'United States · Taiwan',
        globalSignificance: 75,
        corroborationScore: 78,
        keywords: ['nasdaq', 'nvidia', 'broadcom', 'tsmc', 'gpu', 'capex', 'vix', 'options'],
        sourceProviderIds: ['sec-edgar-8k'],
      }),

      // --- USER 03 (PAKISTAN POLITICS + US/UK AFFAIRS) ---
      // 6. High-severity shock (90, corroborated Tier 1) -> Prompt Interrupt for PK/US/UK Politics
      makeFixture({
        id: 'evt-r6-pk-imf-parliament',
        accessionCode: 'GA-20260610-R006',
        clusterId: 'cluster-r-pk-imf-bill',
        headline: 'Pakistan Parliament and Supreme Court review emergency IMF tranche fiscal framework',
        domain: IntelligenceDomain.GEOPOLITICS,
        region: 'Pakistan · Islamabad & Parliament',
        globalSignificance: 90,
        corroborationScore: 84,
        keywords: ['pakistan', 'parliament', 'supreme court', 'ecp', 'imf', 'tranche', 'islamabad'],
        sourceProviderIds: ['dawn-pakistan'],
      }),
      // 7. Routine UK/US fiscal & trade update (79) -> At Convenience for User 03 (PK/US/UK Policy)
      makeFixture({
        id: 'evt-r7-uk-fcdo-visa',
        accessionCode: 'GA-20260610-R007',
        clusterId: 'cluster-r-uk-treasury-trade',
        headline: 'UK Treasury and US Congress align bilateral trade agreement tariffs and skilled visa economics',
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        region: 'United Kingdom · United States',
        globalSignificance: 79,
        corroborationScore: 78,
        keywords: ['uk treasury', 'congress', 'trade agreement', 'tariffs', 'skilled visa', 'fiscal'],
        sourceProviderIds: ['govuk-atom'],
      }),

      // --- CROSS-DOMAIN BLIND SPOT & LOW-SIGNAL NOISE ---
      // 8. Systemic cross-domain shock (91, contagion=true) outside normal local keywords
      makeFixture({
        id: 'evt-r8-global-blindspot',
        accessionCode: 'GA-20260610-R008',
        clusterId: 'cluster-r-subsea-cable',
        headline: 'Simultaneous subsea telecom cable outage disrupts Europe-Asia clearing traffic',
        domain: IntelligenceDomain.GEOPOLITICS,
        region: 'Global Maritime',
        globalSignificance: 91,
        corroborationScore: 82,
        crossDomainContagion: true,
        keywords: ['subsea', 'telecom', 'outage', 'clearing'],
        sourceProviderIds: ['un-rss'],
      }),
      // 9. Low-signal noise (30) -> Suppressed (BELOW_SEVERITY_THRESHOLD) for all users
      makeFixture({
        id: 'evt-r9-routine-noise',
        accessionCode: 'GA-20260610-R009',
        clusterId: 'cluster-r-noise',
        headline: 'Municipal council publishes annual botanical garden maintenance timetable',
        domain: IntelligenceDomain.GEOPOLITICS,
        region: 'Local',
        globalSignificance: 30,
        corroborationScore: 22,
        keywords: ['botanical', 'garden', 'timetable'],
        sourceProviderIds: ['bbc-world'],
      }),
    ];

    // 1. Atomic ingest + Gate 1 SHA-256 idempotency check
    const ingest1 = db.ingestCanonicalBatchAtomic(fixtures);
    const ingest2 = db.ingestCanonicalBatchAtomic(fixtures);
    assert.equal(ingest1.addedCount, 9, 'First pass should ingest all 9 representative fixtures');
    assert.equal(ingest2.addedCount, 0, 'Second pass must deduplicate 100% of identical items');
    assert.equal(ingest2.deduplicatedCount, 9);

    // 2. Non-advisory compliance check across all 9 persisted fixtures (especially dirty R002 -> Direct Verified Wire gate!)
    const persistedByAccession = new Map(
      db.getAllCanonicalEvents(100).map((e) => [e.accessionCode, e])
    );
    for (const fixture of fixtures) {
      const persisted = persistedByAccession.get(fixture.accessionCode);
      assert.ok(persisted, `Fixture ${fixture.accessionCode} missing from SQLite`);
      const check = validateReportCompliance(persisted.sections);
      assert.equal(check.valid, true, `Persisted fixture ${fixture.accessionCode} failed compliance check`);
      assert.equal(check.advisoryViolations.length, 0);
      assert.ok(persisted.sections.uncertainty.includes(MANDATORY_BOUNDARY_NOTICE));
    }

    // 3. Evaluate isolated Two-Speed queues + write decision_audit for all seeded personas
    const profiles = db.getAllUserProfiles();
    assert.ok(profiles.length >= 14, `Expected >= 14 seeded personas, got ${profiles.length}`);

    const summaryByUser: Record<
      string,
      {
        promptInterrupts: number;
        atConvenience: number;
        blindSpots: number;
        suppressed: number;
        topHeadline: string | null;
      }
    > = {};

    const auditRows: DecisionAuditRecord[] = [];
    const evaluatedAt = '2026-06-10T09:05:00.000Z';

    for (const profile of profiles) {
      const existing = db.getUserDispatchesMap(profile.id);
      const dist = evaluateDistributionPolicy(fixtures, profile, '2026-06-10', existing);
      db.recordUserDispatchesAtomic(profile.id, dist.todayDispatches);

      // Verify strict 2-5 daily cap & <= 1/day blind spot cap
      assert.ok(dist.dailyQuotaUsed <= profile.dailyReportCap);
      assert.ok(dist.blindSpotUsed <= (profile.blindSpotAllowance ?? 1));

      let suppressed = 0;
      for (const ev of fixtures) {
        const evalRec = dist.evaluations[ev.id];
        if (!evalRec) continue;
        if (evalRec.deliveryLane === 'suppressed') suppressed += 1;
        auditRows.push({
          auditId: `aud-${crypto.randomBytes(4).toString('hex')}`,
          sweepId,
          accessionId: ev.accessionCode,
          userId: profile.id,
          matchedStakes: evalRec.relevance.matchedPriorityTitle
            ? [evalRec.relevance.matchedPriorityTitle]
            : [],
          deliveryLane: evalRec.deliveryLane ?? 'suppressed',
          reasonCode: evalRec.reasonCode ?? 'BELOW_SEVERITY_THRESHOLD',
          evaluatedAt,
        });
      }

      summaryByUser[profile.id] = {
        promptInterrupts: dist.promptInterrupts.length,
        atConvenience: dist.atConvenienceDispatches.length,
        blindSpots: dist.blindSpotUsed,
        suppressed,
        topHeadline: dist.todayDispatches[0]?.event.headline ?? null,
      };
    }

    db.recordDecisionAuditBatchAtomic(auditRows);

    // 4. Verify cooldown suppression + >= 15pt escalation into >= 90 on isolated next-day cluster
    const user02 = db.getUserProfile('user_nasdaq_crude')!;
    const baselineEvent = makeFixture({
      id: 'evt-r-esc-base',
      accessionCode: 'GA-20260611-ESC1',
      clusterId: 'cluster-r-opec-brent-escalation',
      dateKey: '2026-06-11',
      timestamp: '2026-06-11T08:00:00.000Z',
      headline: 'OPEC+ technical committee reviews Brent and WTI crude production ceilings ahead of EIA data',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Persian Gulf · Global Energy',
      globalSignificance: 73,
      corroborationScore: 78,
      keywords: ['opec+', 'brent', 'wti', 'crude', 'eia', 'inventories'],
      sourceProviderIds: ['aljazeera-rss'],
      sources: [
        {
          title: 'OPEC+ technical committee quota compliance review',
          publisher: 'OPEC Secretariat',
          url: 'https://www.opec.org/press/replay-esc-20260611',
          tier: 'Primary Official',
          publishedAt: '2026-06-11T08:00:00.000Z',
        },
      ],
    });
    db.ingestCanonicalBatchAtomic([baselineEvent]);

    const distBase = evaluateDistributionPolicy(
      [baselineEvent],
      user02,
      '2026-06-11',
      db.getUserDispatchesMap(user02.id)
    );
    const commitBase = db.recordUserDispatchesAtomic(user02.id, distBase.todayDispatches);
    assert.equal(commitBase.emitted.length, 1, 'Baseline 73 should dispatch to At Convenience');
    assert.equal(commitBase.emitted[0].record.deliveryLane, 'at_convenience');

    const minorBump = { ...baselineEvent, globalSignificance: 80 };
    const distMinor = evaluateDistributionPolicy(
      [minorBump],
      user02,
      '2026-06-11',
      db.getUserDispatchesMap(user02.id)
    );
    const commitMinor = db.recordUserDispatchesAtomic(user02.id, distMinor.todayDispatches);
    assert.equal(commitMinor.emitted.length, 0, 'Cooldown must block minor <15pt bump');

    const majorShock = { ...baselineEvent, globalSignificance: 93 };
    const distMajor = evaluateDistributionPolicy(
      [majorShock],
      user02,
      '2026-06-11',
      db.getUserDispatchesMap(user02.id)
    );
    const commitMajor = db.recordUserDispatchesAtomic(user02.id, distMajor.todayDispatches);
    assert.ok(
      commitMajor.emitted.some(
        (e) => e.record.accessionId === 'GA-20260611-ESC1' && e.isEscalation
      ),
      'Material delta >= 15pts into >= 90 must escalate to Prompt Interrupt'
    );

    const counts = db.getTableCounts();
    assert.equal(
      counts.decisionAudit,
      fixtures.length * profiles.length,
      `${fixtures.length} fixtures × ${profiles.length} personas = ${fixtures.length * profiles.length} decision_audit entries`
    );

    console.log(
      '[REPLAY_OK]',
      JSON.stringify({
        sweep_id: sweepId,
        fixtures_replayed: fixtures.length,
        idempotent_deduped: ingest2.deduplicatedCount,
        non_advisory_edge_sanitized: true,
        cooldown_blocked_minor_bump: true,
        material_escalation_triggered: true,
        table_counts: counts,
        personas: summaryByUser,
      })
    );
  } finally {
    db.close();
  }
}

runDeterministicReplay();
