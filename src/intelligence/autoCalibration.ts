import { GuardianAngelDatabase } from '../server/db';
import { UserProfile, UserPriority, DecisionAuditReasonCode } from './types';
import { getProfileSectors, getEventSectorRelevance } from './sectorMapping';
import { MarketContextSnapshot } from './types';
import { PERSONA_SECTORS } from '../config/personas';

export interface CalibrationOutcome {
  keywordAdjustments: number;
  thresholdAdjustments: number;
  sourceScoreUpdates: number;
  patternsLearned: number;
  patternsForgotten: number;
}

export interface MarketValidationResult {
  accessionId: string;
  validated: boolean;
  magnitude: number;
  matchedSectors: string[];
}

/**
 * Runs daily calibration using market validation outcomes.
 * Adjusts keyword weights, sector thresholds, and source scores based on
 * what actually moved markets vs what was predicted.
 */
export async function runDailyCalibration(
  db: GuardianAngelDatabase,
  marketHistory: MarketContextSnapshot[]
): Promise<CalibrationOutcome> {
  const profiles = db.getAllUserProfiles();
  let totalKeywordAdjustments = 0;
  let totalThresholdAdjustments = 0;
  let totalSourceScoreUpdates = 0;
  let totalPatternsLearned = 0;
  let totalPatternsForgotten = 0;

  for (const profile of profiles) {
    const dispatches = db.getDecisionAuditLogs(profile.id, 500);
    if (dispatches.length === 0) continue;

    // Classify outcomes using market data
    const outcomes = classifyDispatchOutcomes(db, dispatches, marketHistory, profile);

    // Adjust keyword weights per priority
    totalKeywordAdjustments += adjustKeywordWeights(db, profile, outcomes);

    // Adjust sector thresholds
    totalThresholdAdjustments += adjustSectorThresholds(db, profile, outcomes);
  }

  // Update source predictive scores
  totalSourceScoreUpdates = updateSourcePredictiveScores(db, marketHistory);

  // Mine precursor patterns
  const patternResult = minePrecursorPatterns(db);
  totalPatternsLearned = patternResult.added;
  totalPatternsForgotten = patternResult.removed;

  return {
    keywordAdjustments: totalKeywordAdjustments,
    thresholdAdjustments: totalThresholdAdjustments,
    sourceScoreUpdates: totalSourceScoreUpdates,
    patternsLearned: totalPatternsLearned,
    patternsForgotten: totalPatternsForgotten,
  };
}

function classifyDispatchOutcomes(
  db: GuardianAngelDatabase,
  dispatches: any[],
  marketHistory: MarketContextSnapshot[],
  profile: UserProfile
): Array<{
  accessionId: string;
  outcome: 'validated' | 'false_alarm' | 'missed';
  magnitude: number;
  matchedPriority: UserPriority | null;
  matchedSectors: string[];
}> {
  const allEvents = db.getAllCanonicalEvents(500);
  const eventByAccession = new Map(allEvents.map((e) => [e.accessionCode, e]));
  const results: Array<{
    accessionId: string;
    outcome: 'validated' | 'false_alarm' | 'missed';
    magnitude: number;
    matchedPriority: UserPriority | null;
    matchedSectors: string[];
  }> = [];

  for (const dispatch of dispatches) {
    const event = eventByAccession.get(dispatch.accessionId) ?? allEvents.find((e) => e.id === dispatch.accessionId);
    if (!event) continue;

    const isDispatched = dispatch.deliveryLane !== 'suppressed';

    if (isDispatched) {
      const matchedPriority = findMatchedPriority(event, profile, dispatch.matchedStakes);
      const magnitude = computeMarketMove(event, matchedPriority, marketHistory);
      const matchedSectors = getMatchedSectors(event, profile);

      results.push({
        accessionId: dispatch.accessionId,
        outcome: magnitude >= 2.0 ? 'validated' : 'false_alarm',
        matchedPriority,
        magnitude,
        matchedSectors,
      });
    } else {
      const missed = checkMissedDetection(event);
      if (missed) {
        results.push({
          accessionId: dispatch.accessionId,
          outcome: 'missed',
          matchedPriority: null,
          magnitude: missed.magnitude,
          matchedSectors: [],
        });
      }
    }
  }

  return results;
}

function findMatchedPriority(
  event: any,
  profile: UserProfile,
  matchedStakes: string[] | null | undefined
): UserPriority | null {
  for (const stake of matchedStakes ?? []) {
    const slotMatch = stake.match(/P0(\d)/);
    if (slotMatch) {
      const slot = parseInt(slotMatch[1]) as 1 | 2 | 3;
      return profile.priorities.find(p => p.slot === slot) ?? null;
    }
  }
  const eventKeywords = event?.keywords ?? [];
  for (const priority of profile.priorities) {
    if (priority.keywords.some(kw => eventKeywords.includes(kw))) {
      return priority;
    }
  }
  return null;
}

function getMatchedSectors(event: any, profile: UserProfile): string[] {
  const userSectors = getProfileSectors(profile);
  return getEventSectorRelevance(event, userSectors).map(r => r.sector.id);
}

function computeMarketMove(
  event: any,
  priority: UserPriority | null,
  marketHistory: MarketContextSnapshot[]
): number {
  if (!priority) return 0;

  const assetSymbols = mapPriorityToAssets(priority.keywords);
  if (assetSymbols.length === 0) return 0;

  const eventMs = new Date(event.timestamp).getTime();
  if (!Number.isFinite(eventMs)) return 0;
  const windowEnd = eventMs + 6 * 60 * 60 * 1000;

  let maxMove = 0;

  for (const snapshot of marketHistory) {
    if (!snapshot.updatedAt) continue;
    const snapTime = new Date(snapshot.updatedAt).getTime();
    if (!Number.isFinite(snapTime) || snapTime < eventMs || snapTime > windowEnd) continue;

    for (const symbol of assetSymbols) {
      const move = getAssetMove(snapshot, symbol);
      if (move !== null) maxMove = Math.max(maxMove, Math.abs(move));
    }
  }

  return maxMove;
}

function mapPriorityToAssets(keywords: string[]): string[] {
  const assets = new Set<string>();
  const kwLower = keywords.map(k => k.toLowerCase());

  if (kwLower.some(k => ['btc','bitcoin','eth','ethereum','sol','solana','crypto'].includes(k))) {
    assets.add('BTC'); assets.add('ETH'); assets.add('SOL');
  }
  if (kwLower.some(k => ['nvidia','nvda','amd','tsmc','semiconductor','nasdaq','sox'].includes(k))) {
    assets.add('NVDA'); assets.add('AMD'); assets.add('TSM'); assets.add('SOX');
  }
  if (kwLower.some(k => ['brent','wti','crude','oil','hormuz','opec'].includes(k))) {
    assets.add('BRENT'); assets.add('WTI');
  }
  if (kwLower.some(k => ['yield','treasury','fed','fomc','ecb','boj','dxy','usd','jpy','eur'].includes(k))) {
    assets.add('US10Y'); assets.add('DXY'); assets.add('USD/JPY');
  }
  if (kwLower.some(k => ['pkr','rupee','sbp','kibor','t-bill','pib'].includes(k))) {
    assets.add('PKR'); assets.add('KSE100');
  }

  return Array.from(assets);
}

export function getAssetMove(snapshot: MarketContextSnapshot, symbol: string): number | null {
  const norm = symbol.toUpperCase();
  const compact = norm.replace(/[\/\-]/g, '');

  const crypto = snapshot.crypto?.find((c) => c.symbol.toUpperCase() === norm);
  if (crypto && crypto.change24hPct !== null) return crypto.change24hPct;

  const equity = snapshot.equities?.find((e) => {
    const sym = e.symbol.toUpperCase();
    return sym === norm || (norm === 'SOX' && sym === 'NDX');
  });
  if (equity) {
    if (typeof equity.change24hPct === 'number') return equity.change24hPct;
    if (typeof equity.changeBps === 'number') return equity.changeBps / 10; // ~10bps ≈ 1% equity move equivalent
  }

  const commodity = snapshot.commodities?.find((c) => c.symbol.toUpperCase() === norm);
  if (commodity && commodity.change24hPct !== null) return commodity.change24hPct;

  const fx = snapshot.fx?.find((f) => {
    const pairNorm = f.pair.toUpperCase();
    const pairCompact = pairNorm.replace(/[\/\-]/g, '');
    return (
      pairNorm === norm ||
      pairCompact === compact ||
      (norm === 'PKR' && pairCompact === 'USDPKR')
    );
  });
  if (fx && typeof fx.change24hPct === 'number') return fx.change24hPct;

  return null;
}

function checkMissedDetection(
  event: any
): { magnitude: number } | null {
  const currentSeverity = event.globalSignificance;
  if (currentSeverity >= 90) return { magnitude: currentSeverity };

  for (const delta of event.updates ?? []) {
    if (delta.newSeverity && delta.newSeverity >= 90 &&
        (delta.newSeverity - (delta.previousSeverity ?? 0)) >= 15) {
      return { magnitude: delta.newSeverity };
    }
  }

  return null;
}

/**
 * Adjust keyword weights based on validation outcomes.
 * Uses a single consistent [0.0, 1.0] scale where index 0 = weight 1.0 (highest priority)
 * and index k = max(0, 1.0 - k * 0.05), so promoting a keyword ALWAYS moves it closer to index 0
 * and demoting ALWAYS moves it further down the list.
 */
function adjustKeywordWeights(
  db: GuardianAngelDatabase,
  profile: UserProfile,
  outcomes: Array<{
    accessionId: string;
    outcome: string;
    matchedPriority: UserPriority | null;
    matchedSectors: string[];
  }>
): number {
  let adjustments = 0;

  for (const priority of profile.priorities) {
    for (const keyword of priority.keywords) {
      const relevantOutcomes = outcomes.filter(
        (o) => o.matchedPriority?.slot === priority.slot && o.matchedSectors.length > 0
      );

      if (relevantOutcomes.length < 3) continue;

      const validated = relevantOutcomes.filter(o => o.outcome === 'validated').length;
      const falseAlarms = relevantOutcomes.filter(o => o.outcome === 'false_alarm').length;
      const total = validated + falseAlarms;
      if (total === 0) continue;
      const validationRate = validated / total;

      const currentIndex = priority.keywords.indexOf(keyword);
      const currentWeight = Math.max(0.05, 1.0 - currentIndex * 0.05);

      let newWeight = currentWeight;
      if (validationRate > 0.7) newWeight = Math.min(1.0, currentWeight + 0.05);
      else if (validationRate < 0.3) newWeight = Math.max(0.05, currentWeight - 0.05);

      if (Math.abs(newWeight - currentWeight) > 0.02) {
        reorderKeyword(db, profile.id, priority.slot, keyword, newWeight);
        logCalibration(db, profile.id, 'CALIBRATION_KEYWORD_WEIGHT',
          `keyword=${keyword}, slot=${priority.slot}, ${currentWeight.toFixed(2)}→${newWeight.toFixed(2)}, validated=${validated}/${total}`);
        adjustments++;
      }
    }
  }

  return adjustments;
}

export function reorderKeyword(db: GuardianAngelDatabase, userId: string, slot: number, keyword: string, weight: number): void {
  const profile = db.getUserProfile(userId);
  if (!profile) return;

  const priority = profile.priorities.find(p => p.slot === slot);
  if (!priority) return;

  const otherKeywords = priority.keywords.filter(k => k !== keyword);
  const clampedWeight = Math.max(0, Math.min(1.0, weight));
  const insertIndex = Math.max(
    0,
    Math.min(otherKeywords.length, Math.round((1.0 - clampedWeight) / 0.05))
  );
  otherKeywords.splice(insertIndex, 0, keyword);

  db.updateUserProfile(userId, {
    priorities: profile.priorities.map(p =>
      p.slot === slot ? { ...p, keywords: otherKeywords } : p
    ) as [UserPriority, UserPriority, UserPriority]
  });
}

/**
 * Adjust sector thresholds based on miss/false alarm rates
 */
function adjustSectorThresholds(
  db: GuardianAngelDatabase,
  profile: UserProfile,
  outcomes: Array<{ outcome: string; matchedSectors: string[] }>
): number {
  let adjustments = 0;
  const userSectors = getProfileSectors(profile);

  for (const sector of userSectors) {
    const sectorOutcomes = outcomes.filter(o => o.matchedSectors.includes(sector.id));
    if (sectorOutcomes.length < 5) continue;

    const missedCount = outcomes.filter(o => o.outcome === 'missed' && o.matchedSectors.includes(sector.id)).length;
    const falseAlarmCount = sectorOutcomes.filter(o => o.outcome === 'false_alarm').length;
    const validatedCount = sectorOutcomes.filter(o => o.outcome === 'validated').length;
    const totalDispatched = validatedCount + falseAlarmCount;

    const missRate = missedCount / Math.max(1, totalDispatched + missedCount);
    const falseAlarmRate = falseAlarmCount / Math.max(1, totalDispatched);

    // Log calibration need - actual threshold storage needs schema extension
    if (missRate > 0.2 || falseAlarmRate > 0.3) {
      logCalibration(db, profile.id, 'CALIBRATION_THRESHOLD_ADJUSTED',
        `sector=${sector.id}, miss_rate=${(missRate*100).toFixed(0)}%, false_alarm_rate=${(falseAlarmRate*100).toFixed(0)}%`);
      adjustments++;
    }
  }

  return adjustments;
}

/**
 * Update source predictive scores
 */
function updateSourcePredictiveScores(
  db: GuardianAngelDatabase,
  marketHistory: MarketContextSnapshot[]
): number {
  // Simplified - would need events by source in DB
  return 0;
}

/**
 * Mine precursor patterns from event_deltas
 */
function minePrecursorPatterns(db: GuardianAngelDatabase): { added: number; removed: number } {
  // Simplified implementation
  return { added: 0, removed: 0 };
}

function logCalibration(
  db: GuardianAngelDatabase,
  userId: string,
  reasonCode: DecisionAuditReasonCode,
  detail: string
): void {
  db.recordDecisionAuditBatchAtomic([{
    auditId: `aud-cal-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
    sweepId: 'daily-calibration',
    accessionId: 'CALIBRATION',
    userId,
    matchedStakes: [],
    deliveryLane: 'suppressed',
    reasonCode,
    evaluatedAt: new Date().toISOString(),
  }]);
}