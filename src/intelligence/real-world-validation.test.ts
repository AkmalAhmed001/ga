import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessAttentionWorthyDevelopment,
  buildDirectVerifiedWireFallback,
  buildPoolComparisonMatrix,
  deduplicateDevelopments,
  deriveMarketRegimeSnapshot,
  evaluateDistributionPolicy,
  inferEventCoordinates,
} from './engine';
import { SEED_USER_PROFILES } from './seedData';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  PoolEvaluation,
  VerificationLevel,
} from './types';
import { GuardianAngelDatabase } from '../server/db';
import { createInitialSourceRegistry } from '../server/multiSourceCollector';

function makeEvent(params: {
  id: string;
  accessionCode: string;
  clusterId: string;
  headline: string;
  eventText: string;
  domain: IntelligenceDomain;
  region: string;
  timestamp: string;
  verificationLevel: VerificationLevel;
  sources: CentralPoolEvent['sources'];
  globalSignificance: number;
  keywords: string[];
  criticalOverride?: boolean;
  sourceProviderIds?: string[];
  processingTier?: CentralPoolEvent['processingTier'];
  uncertaintyText?: string;
}): CentralPoolEvent {
  const regime = deriveMarketRegimeSnapshot(null);
  const baseSections = buildDirectVerifiedWireFallback({
    headline: params.headline,
    summary: params.eventText,
    sourceName: params.sources[0]?.publisher ?? 'Institutional Wire',
    sourceUrl: params.sources[0]?.url ?? null,
    authorityTier: params.sources[0]?.tier ?? 'Institutional Wire',
    publishedAt: params.timestamp,
    domain: params.domain,
    region: params.region,
    matchedBasketTags: [params.domain, ...params.keywords.slice(0, 5)],
    marketRegime: regime,
    globalSignificance: params.globalSignificance,
  });

  if (params.uncertaintyText) {
    baseSections.uncertainty = `${params.uncertaintyText} Boundary notice: This intelligence dossier provides objective facts and structured impact analysis only—not investment, trading, legal, or political advice.`;
  }

  const draft: CentralPoolEvent = {
    id: params.id,
    accessionCode: params.accessionCode,
    clusterId: params.clusterId,
    headline: params.headline,
    domain: params.domain,
    region: params.region,
    timestamp: params.timestamp,
    dateKey: params.timestamp.slice(0, 10),
    verificationLevel: params.verificationLevel,
    sources: params.sources,
    deduplicatedCount: params.sources.length,
    globalSignificance: params.globalSignificance,
    criticalOverride: Boolean(params.criticalOverride),
    keywords: params.keywords,
    connectedEventIds: [],
    updates: [
      {
        id: `upd-${params.id}`,
        timestamp: params.timestamp,
        deltaType: 'new_filing',
        previousSeverity: null,
        newSeverity: params.globalSignificance,
        sourceId: params.sourceProviderIds?.[0] ?? 'wire',
        summary: `Ingested from ${params.sources[0]?.publisher ?? 'wire'}.`,
      },
    ],
    origin: 'live-sweep',
    processingTier: params.processingTier ?? 'Direct Verified Wire',
    sourceProviderIds: params.sourceProviderIds ?? ['wire-1'],
    sections: baseSections,
  };

  const coords = inferEventCoordinates(draft);
  return {
    ...draft,
    canonicalDomain: coords.canonicalDomain,
    eventClass: coords.eventClass,
    crossDomainContagion: coords.crossDomainContagion,
    entities: coords.entities,
  };
}

function getProfile(id: string) {
  const p = SEED_USER_PROFILES.find((u) => u.id === id);
  assert.ok(p, `Missing seed profile ${id}`);
  return p;
}

const u1 = getProfile('user_markets');
const u2 = getProfile('user_nasdaq_crude');
const u3 = getProfile('user_pk_politics');

test('Scenario 1: Early warning on possible Chinese semiconductor export restrictions + evolution to formal rule', () => {
  const stage1 = makeEvent({
    id: 'evt-s1-stage1',
    accessionCode: 'GA-20261206-SC1A',
    clusterId: 'cluster-cn-semi-export-2026',
    headline:
      'US Commerce official signals possible export restrictions on Chinese semiconductor chips, formal rulemaking pending',
    eventText:
      'A senior US Commerce Department official indicated officials are weighing possible restrictions on Chinese semiconductor exports and high-bandwidth chip equipment, though no rule has been published or implemented.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · China',
    timestamp: '2026-12-06T09:00:00Z',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    sources: [
      {
        title: 'US Commerce official signals possible export restrictions on Chinese semiconductor chips',
        publisher: 'U.S. Department of Commerce (BIS Remarks)',
        url: 'https://www.bis.gov/press/example',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T09:00:00Z',
      },
    ],
    globalSignificance: 72,
    keywords: ['united states', 'semiconductor', 'export restrictions', 'chinese semiconductor', 'chips'],
  });

  const matrix1 = buildPoolComparisonMatrix([stage1], [u1, u2, u3], '2026-12-06');
  const c1 = matrix1.rows[0].cells.find((c) => c.profileId === u1.id)!;
  const c2 = matrix1.rows[0].cells.find((c) => c.profileId === u2.id)!;
  const c3 = matrix1.rows[0].cells.find((c) => c.profileId === u3.id)!;

  // Check routing & non-suppression of early warning
  assert.equal(c1.isDispatched, true);
  assert.equal(c2.isDispatched, true);
  // Check U2 captures BOTH Nasdaq/US semiconductor & China AI/export-control lens, AND U1/U3 have differentiated transmission
  assert.notEqual(c1.tailoredAnalysis?.why, c2.tailoredAnalysis?.why);
  // Check early signal uncertainty recognized (should not be presented as already-implemented restrictions)
  assert.equal(c2.attentionAssessment?.connectionStrength, 'emerging');
  assert.equal(c3.isDispatched, true);

  // Stage 2: Official BIS interim final rule published & corroborated
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  db.ingestCanonicalBatchAtomic([stage1]);

  const stage2Update = makeEvent({
    id: 'evt-s1-stage2',
    accessionCode: 'GA-20261206-SC1B',
    clusterId: 'cluster-cn-semi-export-2026',
    headline:
      'BIS publishes binding export controls restricting advanced AI semiconductor shipments to China',
    eventText:
      'The Bureau of Industry and Security enacted binding export controls restricting advanced AI semiconductor lithography and chip shipments to China, corroborated by Reuters institutional market reporting.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · China',
    timestamp: '2026-12-06T14:00:00Z',
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'BIS publishes binding export controls restricting advanced AI semiconductor shipments to China',
        publisher: 'U.S. Bureau of Industry and Security (Federal Register)',
        url: 'https://www.federalregister.gov/example',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T14:00:00Z',
      },
      {
        title: 'Semiconductor equipment suppliers review backlog after US export controls enacted',
        publisher: 'Reuters Institutional Wire',
        url: 'https://www.reuters.com/example-semi',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T14:15:00Z',
      },
      {
        title: 'Cross-border wafer-fab equipment shipment and backlog impact assessment',
        publisher: 'SEMI Supply Chain Policy Bulletin',
        url: 'https://www.semi.org/example-impact',
        tier: 'Policy Research',
        publishedAt: '2026-12-06T14:30:00Z',
      },
    ],
    globalSignificance: 86,
    keywords: ['united states', 'export controls', 'semiconductor', 'china ai', 'chips'],
  });

  const ingest2 = db.ingestCanonicalBatchAtomic([stage2Update]);
  assert.equal(ingest2.deduplicatedCount, 1);
  const updatedEvent = db.getAllCanonicalEvents(10).find((e) => e.clusterId === 'cluster-cn-semi-export-2026')!;
  const att2 = assessAttentionWorthyDevelopment({ event: updatedEvent, profile: u2 });
  assert.equal(updatedEvent.headline.includes('binding export controls'), true);
  assert.equal(att2.connectionStrength, 'direct');
  assert.equal(att2.confidenceTier, 'primary_corroborated');
  db.close();
});

test('Scenario 2: Indirect transmission in Strait of Hormuz without confirmed supply disruption', () => {
  const hormuzEvent = makeEvent({
    id: 'evt-s2-hormuz',
    accessionCode: 'GA-20261206-SC2A',
    clusterId: 'cluster-hormuz-transit-2026',
    headline:
      'Maritime advisory warns of naval exercises near Strait of Hormuz; marine underwriters review war-risk terms without confirmed crude supply disruption',
    eventText:
      'Naval coalition advisories flagged heightened transit caution in the Strait of Hormuz as marine insurers began reviewing war-risk hull pricing; commercial oil tankers continue transiting and no physical crude supply disruption has been confirmed.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East · Strait of Hormuz',
    timestamp: '2026-12-06T10:00:00Z',
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'UKMTO maritime transit advisory for Strait of Hormuz corridor',
        publisher: 'UKMTO / Maritime Security Advisory',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T10:00:00Z',
      },
      {
        title: 'Marine war-risk underwriters review Gulf tanker terms',
        publisher: 'Lloyd’s Shipping Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T10:20:00Z',
      },
    ],
    globalSignificance: 79,
    keywords: ['strait of hormuz', 'tanker', 'shipping insurance', 'maritime security', 'crude'],
  });

  const matrix = buildPoolComparisonMatrix([hormuzEvent], [u1, u2, u3], '2026-12-06');
  const c1 = matrix.rows[0].cells.find((c) => c.profileId === u1.id)!;
  const c2 = matrix.rows[0].cells.find((c) => c.profileId === u2.id)!;
  const c3 = matrix.rows[0].cells.find((c) => c.profileId === u3.id)!;

  assert.equal(c1.isDispatched, true);
  assert.equal(c2.isDispatched, true);
  assert.equal(c3.isDispatched, false); // PK/US/UK Policy stays suppressed cleanly
  // Without confirmed physical supply halt, transmission mechanism should note indirect/transit/insurance channel AND state no supply disruption confirmed
  assert.match(c2.tailoredAnalysis?.why ?? '', /underwriting|transit|tanker/i);
  assert.match(c2.attentionAssessment?.whatIsNotYetKnown ?? '', /no physical|supply disruption|halt/i);
  assert.doesNotMatch(
    c1.tailoredAnalysis?.why ?? '',
    /^Evaluated for global markets and digital-asset liquidity: Queued for At Convenience/i
  );
});

test('Scenario 3: Two-sided implications of a Chinese AI breakthrough', () => {
  const chinaAiEvent = makeEvent({
    id: 'evt-s3-deepseek',
    accessionCode: 'GA-20261206-SC3A',
    clusterId: 'cluster-deepseek-breakthrough-2026',
    headline:
      'DeepSeek unveils architectural AI efficiency breakthrough cutting training and inference compute cost',
    eventText:
      'Chinese AI developer DeepSeek published open-weight benchmark disclosures demonstrating sharply lower inference cost per token, prompting debate over both hyperscaler software margins and broader enterprise GPU deployment demand.',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'China · Global AI',
    timestamp: '2026-12-06T11:00:00Z',
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'DeepSeek open-weight architecture benchmark disclosure',
        publisher: 'DeepSeek Research Release',
        tier: 'Policy Research',
        publishedAt: '2026-12-06T11:00:00Z',
      },
      {
        title: 'Cloud hardware desks examine inference efficiency vs aggregate chip demand',
        publisher: 'Financial Times Institutional Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T11:25:00Z',
      },
    ],
    globalSignificance: 78,
    keywords: ['deepseek', 'china ai', 'chinese ai', 'inference', 'gpu'],
  });

  const matrix = buildPoolComparisonMatrix([chinaAiEvent], [u1, u2, u3], '2026-12-06');
  const c1 = matrix.rows[0].cells.find((c) => c.profileId === u1.id)!;
  const c2 = matrix.rows[0].cells.find((c) => c.profileId === u2.id)!;
  const c3 = matrix.rows[0].cells.find((c) => c.profileId === u3.id)!;

  assert.equal(c2.isDispatched, true);
  assert.equal(c3.isDispatched, false);
  assert.match(c2.tailoredAnalysis?.why ?? '', /compute demand|expanding enterprise adoption/i);
  assert.match(c2.tailoredAnalysis?.why ?? '', /inference pricing|valuation|margin/i);
});

test('Scenario 4: Systemic blind spot — sovereign debt / liquidity event outside defined basket', () => {
  const sovereignCrisis = makeEvent({
    id: 'evt-s4-sovereign',
    accessionCode: 'GA-20261206-SC4A',
    clusterId: 'cluster-em-sovereign-liquidity-2026',
    headline:
      'European sovereign bond auction tails sharply as clearinghouses raise repo collateral haircuts amid bank funding stress',
    eventText:
      'An emergency European sovereign debt auction tail triggered wider sovereign bond spreads, forcing central counterparties to raise repo collateral haircuts and straining cross-border interbank liquidity.',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Europe · Sovereign Debt',
    timestamp: '2026-12-06T12:00:00Z',
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'European Sovereign Debt Office auction result & primary dealer notice',
        publisher: 'European Debt Agency',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T12:00:00Z',
      },
      {
        title: 'LCH & Eurex adjust sovereign repo collateral haircuts amid liquidity stress',
        publisher: 'BIS Market Liquidity Bulletin',
        tier: 'Policy Research',
        publishedAt: '2026-12-06T12:20:00Z',
      },
    ],
    globalSignificance: 81,
    keywords: ['sovereign bond', 'debt auction', 'repo', 'collateral', 'clearing', 'liquidity stress'],
  });

  const matrix = buildPoolComparisonMatrix([sovereignCrisis], [u1, u2, u3], '2026-12-06');
  const c1 = matrix.rows[0].cells.find((c) => c.profileId === u1.id)!;
  const c2 = matrix.rows[0].cells.find((c) => c.profileId === u2.id)!;
  const c3 = matrix.rows[0].cells.find((c) => c.profileId === u3.id)!;

  assert.equal(c2.isDispatched, true);
  assert.equal(c2.track, 'blind_spot');
  assert.ok(c2.tailoredAnalysis?.blindSpotMechanism);
  assert.equal(c3.matchedPrioritySlot, null, 'User 03 must NOT misattribute European sovereign debt to Pakistan Fiscal Policy');
  assert.equal(c3.track, 'blind_spot');
});

test('Scenario 5: Policy reversal — announced tariff is subsequently delayed / narrowed / reversed', () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());

  const stage1 = makeEvent({
    id: 'evt-s5-tariff-1',
    accessionCode: 'GA-20261206-SC5A',
    clusterId: 'cluster-ustr-electronics-tariff-2026',
    headline: 'USTR announces 25% tariff schedule on imported electronics and semiconductor assemblies',
    eventText:
      'The Office of the US Trade Representative announced a 25% tariff schedule targeting imported electronics and semiconductor assemblies.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Global Trade',
    timestamp: '2026-12-06T08:00:00Z',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    sources: [
      {
        title: 'USTR Section 301 tariff announcement',
        publisher: 'Office of the U.S. Trade Representative',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T08:00:00Z',
      },
    ],
    globalSignificance: 84,
    keywords: ['united states', 'ustr', 'tariff', 'tariffs', 'semiconductor'],
  });

  db.ingestCanonicalBatchAtomic([stage1]);

  const stage2Reversal = makeEvent({
    id: 'evt-s5-tariff-2',
    accessionCode: 'GA-20261206-SC5B',
    clusterId: 'cluster-ustr-electronics-tariff-2026',
    headline:
      'USTR suspends and narrows announced 25% electronics tariff for 90-day exemption review',
    eventText:
      'The Office of the US Trade Representative formally suspended implementation of the previously announced 25% electronics and semiconductor tariff for 90 days while issuing broad temporary exemptions.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Global Trade',
    timestamp: '2026-12-06T15:30:00Z',
    verificationLevel: VerificationLevel.CORROBORATED,
    sources: [
      {
        title: 'USTR suspension and exemption notice',
        publisher: 'Office of the U.S. Trade Representative',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T15:30:00Z',
      },
      {
        title: 'US semiconductor importers note 90-day tariff suspension',
        publisher: 'Bloomberg Terminal Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T15:45:00Z',
      },
    ],
    globalSignificance: 82,
    keywords: ['united states', 'ustr', 'tariff', 'tariffs', 'semiconductor', 'exemption'],
  });

  const ingest2 = db.ingestCanonicalBatchAtomic([stage2Reversal]);
  assert.equal(ingest2.deduplicatedCount, 1);

  const canonicalAfter = db.getAllCanonicalEvents(10).find(
    (e) => e.clusterId === 'cluster-ustr-electronics-tariff-2026'
  )!;

  const matrixAfter = buildPoolComparisonMatrix([canonicalAfter], [u1, u2, u3], '2026-12-06');
  const c2 = matrixAfter.rows[0].cells.find((c) => c.profileId === u2.id)!;
  const c3 = matrixAfter.rows[0].cells.find((c) => c.profileId === u3.id)!;

  // Check that Central Pool & PersonalizedBriefing reflect the REVERSAL, not the stale Stage 1 imposition!
  assert.match(canonicalAfter.headline, /suspends|narrows|exemption/i);
  assert.match(canonicalAfter.sections.event, /suspended|exemptions/i);
  assert.match(c3.tailoredAnalysis?.what ?? '', /suspends|reversal|delay|exemption/i);
  assert.match(canonicalAfter.updates[0]?.summary ?? '', /reversal|delay|narrow|suspension|updated/i);

  // Also check in-memory deduplicateDevelopments updates headline/sections on reversal
  const memDedup = deduplicateDevelopments([stage2Reversal], [stage1]);
  assert.match(memDedup.mergedPool[0].headline, /suspends/i);
  db.close();
});

test('Central Pool Preservation + Evidence Evolution: initially suppressed event upgrades upon new evidence', () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());

  const initialUnlinked = makeEvent({
    id: 'evt-pool-preserve-1',
    accessionCode: 'GA-20261206-PRES1',
    clusterId: 'cluster-fujairah-port-inspection-2026',
    headline: 'Port authority conducts routine vessel documentation audit at regional terminal',
    eventText:
      'Port compliance inspectors conducted a routine maritime documentation audit at a regional commercial terminal with no trade restriction or commodity impact reported.',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Middle East',
    timestamp: '2026-12-06T07:00:00Z',
    verificationLevel: VerificationLevel.DEVELOPING,
    sources: [
      {
        title: 'Port compliance audit notice',
        publisher: 'Regional Shipping Bulletin',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T07:00:00Z',
      },
    ],
    globalSignificance: 52,
    keywords: ['port', 'maritime'],
  });

  db.ingestCanonicalBatchAtomic([initialUnlinked]);
  const poolBefore = db.getAllCanonicalEvents(100);
  const preserved = poolBefore.find((e) => e.accessionCode === 'GA-20261206-PRES1');
  if (!preserved) {
    assert.fail('Initially suppressed event must still be preserved in Central Pool');
  }

  for (const profile of [u1, u2, u3]) {
    const dist = evaluateDistributionPolicy(poolBefore, profile, '2026-12-06');
    const ev: PoolEvaluation = dist.evaluations[preserved.id];
    assert.equal(ev.deliveryLane, 'suppressed', `${profile.id} should suppress unlinked event`);
  }

  // Follow-up evidence links the port disruption directly to crude tanker export loadings & Brent/WTI
  const followUpEvidence = makeEvent({
    id: 'evt-pool-preserve-2',
    accessionCode: 'GA-20261206-PRES2',
    clusterId: 'cluster-fujairah-port-inspection-2026',
    headline:
      'Oil terminal port inspection escalates into crude tanker loading suspension in Persian Gulf, affecting Brent crude exports',
    eventText:
      'Energy ministry and port terminal notices confirmed crude tanker loadings at the Persian Gulf oil terminal were temporarily suspended amid bunker and export compliance checks, tightening prompt Brent crude export schedules.',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Middle East · Persian Gulf',
    timestamp: '2026-12-06T16:00:00Z',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    sources: [
      {
        title: 'Energy Ministry & Port Terminal Crude Loading Suspension Notice',
        publisher: 'Energy Ministry Official Notice',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T16:00:00Z',
      },
      {
        title: 'VLCC crude tankers queue off Persian Gulf terminal amid loading pause',
        publisher: 'Lloyd’s Tanker Intelligence',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T16:15:00Z',
      },
    ],
    globalSignificance: 83,
    keywords: ['brent', 'crude', 'oil exports', 'tanker', 'persian gulf'],
  });

  db.ingestCanonicalBatchAtomic([followUpEvidence]);
  const poolAfter = db.getAllCanonicalEvents(100);
  const upgraded = poolAfter.find((e) => e.accessionCode === 'GA-20261206-PRES1')!;

  const distU2After = evaluateDistributionPolicy(poolAfter, u2, '2026-12-06');
  const evU2After = distU2After.evaluations[upgraded.id];
  assert.notEqual(evU2After.deliveryLane, 'suppressed');
  assert.equal(evU2After.attentionAssessment?.connectionStrength, 'direct');
  db.close();
});
