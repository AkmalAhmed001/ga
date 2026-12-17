import { GuardianAngelDatabase } from '../server/db';
import { EVENT_ARCHETYPES } from './archetypeEngine';
import { buildPortfolioWholePicture } from './compoundAnalysis';
import {
  evaluateDistributionPolicy,
  inferEventCoordinates,
  inferSystemicBlindSpotMechanism,
} from './engine';
import {
  GLOBAL_BENCHMARK_CORPUS,
  GlobalBenchmarkCase,
  makeBenchmarkMarketContext,
} from './globalBenchmarkCorpus';
import { measurePlaybookOverlap } from './neutralityAuditor';
import { SEED_USER_PROFILES } from './seedData';
import { MarketContextSnapshot, UserProfile } from './types';

export interface BenchmarkAssertionFailure {
  caseId: string;
  accessionCode: string;
  userId: string;
  reason: string;
}

export interface BenchmarkLearningEntry {
  caseId: string;
  archetypeCode: string;
  primaryAsset: string;
  realized24hPct: number;
  realized72hPct: number;
  outcomeLabel: GlobalBenchmarkCase['realizedOutcome']['outcomeLabel'];
}

export interface BenchmarkReviewReport {
  totalCases: number;
  totalAssertions: number;
  passedAssertions: number;
  failedAssertions: BenchmarkAssertionFailure[];
  precision: number;
  recall: number;
  antiCopyPastePassed: number;
  antiCopyPasteTotal: number;
  maxObservedCopyPasteRatio: number;
  learningEntries: BenchmarkLearningEntry[];
  recordedReviewIds: string[];
}

export function runGlobalBenchmarkReview(params?: {
  cases?: GlobalBenchmarkCase[];
  profiles?: UserProfile[];
  marketContext?: MarketContextSnapshot;
  db?: GuardianAngelDatabase;
}): BenchmarkReviewReport {
  const cases = params?.cases ?? GLOBAL_BENCHMARK_CORPUS;
  const profiles = params?.profiles ?? SEED_USER_PROFILES;
  const marketContext = params?.marketContext ?? makeBenchmarkMarketContext();
  const profileById = new Map(profiles.map((p) => [p.id, p]));

  const playbookRefs = [
    ...EVENT_ARCHETYPES.flatMap((a) => [...a.channelsToTest, ...a.regimeInversionConditions]),
    ...cases.map((c) => c.analyticalNote),
  ];

  let totalAssertions = 0;
  let passedAssertions = 0;
  const failedAssertions: BenchmarkAssertionFailure[] = [];

  let tp = 0;
  let fp = 0;
  let fn = 0;

  let antiCopyPastePassed = 0;
  let antiCopyPasteTotal = 0;
  let maxObservedCopyPasteRatio = 0;

  const learningEntries: BenchmarkLearningEntry[] = [];
  const recordedReviewIds: string[] = [];

  for (const benchCase of cases) {
    const { event, expectations, realizedOutcome } = benchCase;
    const coords = inferEventCoordinates(event);
    const blindSpotMech = inferSystemicBlindSpotMechanism(event);

    for (const exp of expectations) {
      const profile = profileById.get(exp.userId);
      if (!profile) continue;

      totalAssertions += 1;
      const dist = evaluateDistributionPolicy([event], profile, '2026-12-17');

      const evaluation = dist.evaluations[event.id];
      const briefing = dist.todayDispatches.find((b) => b.event.accessionCode === event.accessionCode);
      const routed = Boolean(briefing);
      const isBlindSpot = Boolean(
        briefing?.track === 'blind_spot' ||
          dist.blindSpotDispatches.some((b) => b.event.accessionCode === event.accessionCode)
      );

      let casePassed = true;
      const fail = (reason: string) => {
        casePassed = false;
        failedAssertions.push({
          caseId: benchCase.id,
          accessionCode: event.accessionCode,
          userId: exp.userId,
          reason,
        });
      };

      if (exp.shouldRoute) {
        if (!routed) {
          fn += 1;
          fail(
            `Expected event to route to ${exp.userId}, but disposition was ${evaluation?.disposition ?? 'none'} (rel=${evaluation?.relevance.score ?? 0})`
          );
        } else {
          tp += 1;
        }
      } else {
        if (routed) {
          fp += 1;
          fail(
            `Expected event NOT to route to ${exp.userId}, but it routed via ${briefing?.deliveryLane} (track=${briefing?.track}, rel=${evaluation?.relevance.score ?? 0})`
          );
        }
      }

      if (
        exp.forbidBlindSpot &&
        (isBlindSpot || (coords.crossDomainContagion && blindSpotMech !== null && exp.shouldRoute === false))
      ) {
        if (isBlindSpot) {
          fail(`Forbidden Global Blind Spot triggered for ${exp.userId}`);
        }
      }

      if (
        typeof exp.minRelevance === 'number' &&
        evaluation &&
        evaluation.relevance.score < exp.minRelevance
      ) {
        fail(
          `Expected relevance.score >= ${exp.minRelevance} for ${exp.userId}, got ${evaluation.relevance.score}`
        );
      }

      if (exp.forbiddenNarratives && briefing) {
        const rendered = `${briefing.personalizedRelevanceText} ${briefing.event.sections.event}`.toLowerCase();
        for (const forbidden of exp.forbiddenNarratives) {
          if (rendered.includes(forbidden.toLowerCase())) {
            fail(`Briefing for ${exp.userId} contained forbidden narrative "${forbidden}"`);
          }
        }
      }

      if (routed && briefing) {
        const wp = buildPortfolioWholePicture({
          profile,
          distribution: dist,
          poolEvents: [event],
          marketContext,
          nowMs: Date.parse('2026-12-17T09:00:00.000Z'),
        });
        const synthesizedText = `${briefing.personalizedRelevanceText} ${wp.executiveWholePicture}`;
        const overlapRatio = measurePlaybookOverlap(synthesizedText, playbookRefs);
        antiCopyPasteTotal += 1;
        if (overlapRatio > maxObservedCopyPasteRatio) {
          maxObservedCopyPasteRatio = overlapRatio;
        }
        if (overlapRatio <= 0.3) {
          antiCopyPastePassed += 1;
        } else {
          fail(`Copy-paste 4-gram overlap ${(overlapRatio * 100).toFixed(1)}% exceeded 30% cap`);
        }
      }

      if (casePassed) {
        passedAssertions += 1;
      }

      // Empirical learning: record outcome review in SQLite when db is supplied (no prose copying)
      if (params?.db) {
        const reviewId = params.db.recordQualityReview({
          accessionId: event.accessionCode,
          userId: exp.userId,
          reviewerType: 'automated_retrospective',
          relevanceAccurate: casePassed,
          outcomeLabel: realizedOutcome.outcomeLabel,
          notes: `Empirical ${realizedOutcome.archetypeCode} (${realizedOutcome.primaryAsset}: 24h ${realizedOutcome.realized24hPct >= 0 ? '+' : ''}${realizedOutcome.realized24hPct}%, 72h ${realizedOutcome.realized72hPct >= 0 ? '+' : ''}${realizedOutcome.realized72hPct}%)`,
          reviewedAt: '2026-12-17T09:00:00.000Z',
        });
        recordedReviewIds.push(reviewId);
      }
    }

    learningEntries.push({
      caseId: benchCase.id,
      archetypeCode: realizedOutcome.archetypeCode,
      primaryAsset: realizedOutcome.primaryAsset,
      realized24hPct: realizedOutcome.realized24hPct,
      realized72hPct: realizedOutcome.realized72hPct,
      outcomeLabel: realizedOutcome.outcomeLabel,
    });
  }

  const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 1;
  const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 1;

  return {
    totalCases: cases.length,
    totalAssertions,
    passedAssertions,
    failedAssertions,
    precision,
    recall,
    antiCopyPastePassed,
    antiCopyPasteTotal,
    maxObservedCopyPasteRatio: Number(maxObservedCopyPasteRatio.toFixed(4)),
    learningEntries,
    recordedReviewIds,
  };
}
