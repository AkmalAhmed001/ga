import { GuardianAngelDatabase } from '../server/db';
import { UserProfile, UserPriority, DecisionAuditReasonCode } from './types';
import { getProfileSectors, getEventSectorRelevance } from './sectorMapping';
import { MarketContextSnapshot } from './types';
import { matchesWholeKeyword } from './textMatch';
import { computeAssetSigma, evaluateMarketConfirmation } from './marketConfirmation';

const VALIDATION_SIGMA_THRESHOLD = 1.25;

export interface CalibrationOptions {
  /**
   * When true (default), logs proposed keyword/threshold changes to `decision_audit`
   * WITHOUT mutating user-authored `user_profiles.priorities` keywords.
   */
  shadowMode?: boolean;
}

export interface CalibrationOutcome {
  shadowMode: boolean;
  keywordAdjustments: number;
  thresholdAdjustments: number;
  sourceScoreUpdates: number;
  patternsLearned: number;
  patternsForgotten: number;
  directionalValidatedCount: number;
  directionalTotalCount: number;
  baseRateHitPct: number | null;
  brierScore: number | null;
}

export interface MarketValidationResult {
  accessionId: string;
  validated: boolean;
  magnitude: number;
  matchedSectors: string[];
}

/**
 * Runs daily calibration using market validation outcomes.
 * Defaults to strict **shadow mode** (`shadowMode: true`) so user-authored stakes/keywords
 * are NEVER silently mutated; proposed changes + directional hit-rate, random-window base rate,
 * and Brier calibration metrics are logged to `decision_audit`.
 */
export async function runDailyCalibration(
  db: GuardianAngelDatabase,
  marketHistory: MarketContextSnapshot[],
  options: CalibrationOptions = {}
): Promise<CalibrationOutcome> {
  const shadowMode = options.shadowMode !== false;
  const profiles = db.getAllUserProfiles();
  let totalKeywordAdjustments = 0;
  let totalThresholdAdjustments = 0;
  let totalSourceScoreUpdates = 0;
  let totalPatternsLearned = 0;
  let totalPatternsForgotten = 0;
  let directionalValidatedCount = 0;
  let directionalTotalCount = 0;
  let brierSum = 0;
  let brierN = 0;

  const baseRateHitPct = computeRandomWindowBaseRatePct(marketHistory);

  for (const profile of profiles) {
    const dispatches = db.getDecisionAuditLogs(profile.id, 500);
    if (dispatches.length === 0) continue;

    // Classify outcomes using σ-normalized, direction-checked market data
    const outcomes = classifyDispatchOutcomes(db, dispatches, marketHistory, profile);
    for (const o of outcomes) {
      if (o.outcome === 'validated' || o.outcome === 'false_alarm') {
        directionalTotalCount += 1;
        const actual = o.outcome === 'validated' ? 1 : 0;
        if (actual === 1) directionalValidatedCount += 1;
        const prob = Math.max(0.05, Math.min(0.95, o.predictedProb));
        brierSum += (prob - actual) ** 2;
        brierN += 1;
      }
    }

    // Propose (or apply only when shadowMode=false) keyword weight adjustments
    totalKeywordAdjustments += adjustKeywordWeights(db, profile, outcomes, shadowMode);

    // Log sector threshold calibration proposals
    totalThresholdAdjustments += adjustSectorThresholds(db, profile, outcomes);
  }

  // Update source predictive scores
  totalSourceScoreUpdates = updateSourcePredictiveScores(db, marketHistory);

  // Mine precursor patterns
  const patternResult = minePrecursorPatterns(db);
  totalPatternsLearned = patternResult.added;
  totalPatternsForgotten = patternResult.removed;

  const brierScore = brierN > 0 ? Number((brierSum / brierN).toFixed(4)) : null;

  return {
    shadowMode,
    keywordAdjustments: totalKeywordAdjustments,
    thresholdAdjustments: totalThresholdAdjustments,
    sourceScoreUpdates: totalSourceScoreUpdates,
    patternsLearned: totalPatternsLearned,
    patternsForgotten: totalPatternsForgotten,
    directionalValidatedCount,
    directionalTotalCount,
    baseRateHitPct,
    brierScore,
  };
}

/**
 * Computes the empirical base rate (% of snapshots where any tracked benchmark moved >= 1.25σ)
 * so calibration hit rates can always be compared against a control-group baseline.
 */
export function computeRandomWindowBaseRatePct(
  marketHistory: MarketContextSnapshot[]
): number | null {
  if (marketHistory.length === 0) return null;
  let evaluated = 0;
  let exceeded = 0;
  for (const snap of marketHistory) {
    let maxSigma = 0;
    let hasAnyDelta = false;
    for (const eq of snap.equities ?? []) {
      const sym = eq.symbol.toUpperCase();
      const delta = YIELD_CALIBRATION_SYMBOLS.has(sym)
        ? (typeof eq.changeBps === 'number' ? eq.changeBps : null)
        : (typeof eq.change24hPct === 'number' ? eq.change24hPct : null);
      if (delta !== null) {
        hasAnyDelta = true;
        maxSigma = Math.max(maxSigma, computeAssetSigma(sym, delta));
      }
    }
    for (const cmd of snap.commodities ?? []) {
      if (typeof cmd.change24hPct === 'number') {
        hasAnyDelta = true;
        maxSigma = Math.max(maxSigma, computeAssetSigma(cmd.symbol.toUpperCase(), cmd.change24hPct));
      }
    }
    for (const fx of snap.fx ?? []) {
      if (typeof fx.change24hPct === 'number') {
        hasAnyDelta = true;
        maxSigma = Math.max(maxSigma, computeAssetSigma(fx.pair.replace('/', '').toUpperCase(), fx.change24hPct));
      }
    }
    if (hasAnyDelta) {
      evaluated += 1;
      if (maxSigma >= VALIDATION_SIGMA_THRESHOLD) exceeded += 1;
    }
  }
  if (evaluated === 0) return null;
  return Number(((exceeded / evaluated) * 100).toFixed(1));
}

function classifyDispatchOutcomes(
  db: GuardianAngelDatabase,
  dispatches: any[],
  marketHistory: MarketContextSnapshot[],
  profile: UserProfile
): Array<{
  accessionId: string;
  eventText: string;
  outcome: 'validated' | 'false_alarm' | 'missed';
  magnitude: number;
  predictedProb: number;
  matchedPriority: UserPriority | null;
  matchedSectors: string[];
}> {
  const allEvents = db.getAllCanonicalEvents(500);
  const eventByAccession = new Map(allEvents.map((e) => [e.accessionCode, e]));
  const results: Array<{
    accessionId: string;
    eventText: string;
    outcome: 'validated' | 'false_alarm' | 'missed';
    magnitude: number;
    predictedProb: number;
    matchedPriority: UserPriority | null;
    matchedSectors: string[];
  }> = [];

  for (const dispatch of dispatches) {
    const event = eventByAccession.get(dispatch.accessionId) ?? allEvents.find((e) => e.id === dispatch.accessionId);
    if (!event) continue;

    const eventText = `${event.headline} ${event.sections?.event ?? ''} ${(event.keywords ?? []).join(' ')}`;
    const isDispatched = dispatch.deliveryLane !== 'suppressed';
    const predictedProb = Math.max(0.1, Math.min(0.95, (event.globalSignificance ?? 60) / 100));

    if (isDispatched) {
      const matchedPriority = findMatchedPriority(event, profile, dispatch.matchedStakes);
      const moveEval = computeSignedMarketMoveSigma(event, matchedPriority, marketHistory);
      const matchedSectors = getMatchedSectors(event, profile);

      results.push({
        accessionId: dispatch.accessionId,
        eventText,
        outcome:
          moveEval.maxSigma >= VALIDATION_SIGMA_THRESHOLD && moveEval.directionAligned
            ? 'validated'
            : 'false_alarm',
        matchedPriority,
        magnitude: moveEval.maxSigma,
        predictedProb,
        matchedSectors,
      });
    } else {
      const missed = checkMissedDetection(event);
      if (missed) {
        results.push({
          accessionId: dispatch.accessionId,
          eventText,
          outcome: 'missed',
          matchedPriority: null,
          magnitude: missed.magnitude,
          predictedProb,
          matchedSectors: getMatchedSectors(event, profile),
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

const YIELD_CALIBRATION_SYMBOLS = new Set([
  'US10Y',
  'REAL10Y',
  'US2S10S',
  'BREAKEVEN10Y',
  'HY_OAS',
  'IG_OAS',
]);
const RISK_OFF_UP_SYMBOLS = new Set(['US10Y', 'REAL10Y', 'HY_OAS', 'IG_OAS', 'DXY', 'VIX']);
const RISK_OFF_DOWN_SYMBOLS = new Set(['SPX', 'NDX', 'NVDA', 'MSFT', 'JPM', 'HYG', 'LQD', 'BTC', 'ETH', 'SOL']);
const COMMODITY_UP_SYMBOLS = new Set(['BRENT', 'WTI', 'NATGAS', 'XAU', 'COPPER']);

function normalizeCalibrationSymbol(symbol: string): string {
  const compact = symbol.toUpperCase().replace(/[\/\-]/g, '');
  if (compact === 'PKR') return 'USDPKR';
  if (compact === 'SOX') return 'NDX';
  return compact;
}

function getAssetPrice(snapshot: MarketContextSnapshot, symbol: string): number | null {
  const norm = symbol.toUpperCase();
  const compact = normalizeCalibrationSymbol(norm);

  const crypto = snapshot.crypto?.find((c) => c.symbol.toUpperCase() === compact);
  if (crypto && typeof crypto.priceUsd === 'number' && crypto.priceUsd > 0) return crypto.priceUsd;

  const equity = snapshot.equities?.find((e) => e.symbol.toUpperCase() === compact);
  if (equity && typeof equity.priceUsd === 'number' && Number.isFinite(equity.priceUsd)) {
    if (equity.priceUsd > 0 || YIELD_CALIBRATION_SYMBOLS.has(compact)) return equity.priceUsd;
  }

  const commodity = snapshot.commodities?.find((c) => c.symbol.toUpperCase() === compact);
  if (commodity && typeof commodity.priceUsd === 'number' && commodity.priceUsd > 0) return commodity.priceUsd;

  const fx = snapshot.fx?.find((f) => f.pair.toUpperCase().replace(/[\/\-]/g, '') === compact);
  if (fx && typeof fx.rate === 'number' && fx.rate > 0) return fx.rate;

  return null;
}

function isMoveSignAligned(
  expectedTone: ReturnType<typeof evaluateMarketConfirmation>['expectedTone'],
  symbol: string,
  signedDelta: number
): boolean {
  if (expectedTone === 'mixed_or_neutral' || signedDelta === 0) return true;
  if (expectedTone === 'supply_tight') {
    if (COMMODITY_UP_SYMBOLS.has(symbol)) return signedDelta > 0;
    return true;
  }
  if (expectedTone === 'tightening_or_risk_off') {
    if (RISK_OFF_UP_SYMBOLS.has(symbol)) return signedDelta > 0;
    if (RISK_OFF_DOWN_SYMBOLS.has(symbol)) return signedDelta < 0;
    return true;
  }
  if (expectedTone === 'easing_or_risk_on') {
    if (RISK_OFF_UP_SYMBOLS.has(symbol)) return signedDelta < 0;
    if (RISK_OFF_DOWN_SYMBOLS.has(symbol)) return signedDelta > 0;
    return true;
  }
  return true;
}

/**
 * Computes peak realized asset move in volatility-normalized σ units across [T0, T0+24h],
 * checking directional sign alignment against the event's expected tone.
 * Uses realized post-event price-to-price returns first (avoiding pre-event trailing bleed),
 * falling back to explicit snapshot deltas only when baseline price is absent.
 */
function computeSignedMarketMoveSigma(
  event: any,
  priority: UserPriority | null,
  marketHistory: MarketContextSnapshot[]
): { maxSigma: number; directionAligned: boolean } {
  if (!priority) return { maxSigma: 0, directionAligned: false };

  const assetSymbols = mapPriorityToAssets(priority);
  if (assetSymbols.length === 0) return { maxSigma: 0, directionAligned: false };

  const eventMs = new Date(event.timestamp).getTime();
  if (!Number.isFinite(eventMs)) return { maxSigma: 0, directionAligned: false };
  const windowEnd = eventMs + 24 * 60 * 60 * 1000;

  const sortedHistory = [...marketHistory]
    .filter((s) => Boolean(s.updatedAt) && Number.isFinite(new Date(s.updatedAt!).getTime()))
    .sort((a, b) => new Date(a.updatedAt!).getTime() - new Date(b.updatedAt!).getTime());

  // Closest baseline snapshot at or slightly before T0 (up to 6h prior), else first in-window snapshot
  let baselineSnap: MarketContextSnapshot | null = null;
  for (const snap of sortedHistory) {
    const snapTime = new Date(snap.updatedAt!).getTime();
    if (snapTime <= eventMs && eventMs - snapTime <= 6 * 60 * 60 * 1000) {
      baselineSnap = snap;
    } else if (snapTime >= eventMs && snapTime <= windowEnd && !baselineSnap) {
      baselineSnap = snap;
      break;
    }
  }

  const expectedTone = evaluateMarketConfirmation(event, baselineSnap).expectedTone;
  let maxSigma = 0;
  let peakSymbol = '';
  let peakSignedDelta = 0;

  for (const snapshot of sortedHistory) {
    const snapTime = new Date(snapshot.updatedAt!).getTime();
    if (snapTime < eventMs || snapTime > windowEnd) continue;

    for (const symbol of assetSymbols) {
      const compact = normalizeCalibrationSymbol(symbol);
      const isYield = YIELD_CALIBRATION_SYMBOLS.has(compact);
      let delta: number | null = null;

      // Prefer realized T0 -> T1 price delta to exclude pre-headline trailing moves
      if (baselineSnap && baselineSnap !== snapshot) {
        const p0 = getAssetPrice(baselineSnap, compact);
        const p1 = getAssetPrice(snapshot, compact);
        if (p0 !== null && p1 !== null && (isYield || p0 > 0)) {
          delta = isYield ? (p1 - p0) * 100 : ((p1 - p0) / p0) * 100;
        }
      }
      if (delta === null) {
        delta = getRawAssetDelta(snapshot, compact);
      }
      if (delta !== null) {
        const z = computeAssetSigma(compact, delta);
        if (z > maxSigma) {
          maxSigma = z;
          peakSymbol = compact;
          peakSignedDelta = delta;
        }
      }
    }
  }

  const directionAligned =
    peakSymbol.length > 0 ? isMoveSignAligned(expectedTone, peakSymbol, peakSignedDelta) : false;

  return {
    maxSigma: Number(maxSigma.toFixed(2)),
    directionAligned,
  };
}

function mapPriorityToAssets(priority: UserPriority): string[] {
  const assets = new Set<string>();
  const kwLower = [
    ...priority.keywords,
    priority.focusTitle,
    priority.exposureContext,
  ].map((k) => k.toLowerCase());
  const combined = kwLower.join(' ');

  for (const b of priority.exposureSpec?.benchmarks ?? []) {
    assets.add(normalizeCalibrationSymbol(b));
  }
  for (const t of priority.exposureSpec?.tickers ?? []) {
    assets.add(normalizeCalibrationSymbol(t));
  }

  if (/\b(btc|bitcoin|eth|ethereum|sol|solana|crypto|stablecoin)\b/.test(combined)) {
    assets.add('BTC'); assets.add('ETH'); assets.add('SOL');
  }
  if (/\b(nvidia|nvda|amd|tsmc|semiconductor|nasdaq|sox|ai chip|hyperscaler|msft|microsoft)\b/.test(combined)) {
    assets.add('NVDA'); assets.add('MSFT'); assets.add('NDX'); assets.add('SPX');
  }
  if (/\b(bank|banks|jpm|jpmorgan|bac|gs|kre|credit|high yield|hyg)\b/.test(combined)) {
    assets.add('JPM'); assets.add('HYG'); assets.add('SPX');
  }
  if (/\b(brent|wti|crude|oil|hormuz|opec|energy|diesel|ogra)\b/.test(combined)) {
    assets.add('BRENT'); assets.add('WTI');
  }
  if (/\b(natural gas|natgas|lng|henry hub|ttf)\b/.test(combined)) {
    assets.add('NATGAS');
  }
  if (/\b(gold|xau|bullion|real yield|tips)\b/.test(combined)) {
    assets.add('XAU'); assets.add('REAL10Y');
  }
  if (/\b(copper|lme|industrial metal|mining)\b/.test(combined)) {
    assets.add('COPPER');
  }
  if (/\b(yield|treasury|fed|fomc|ecb|boj|dxy|usd|jpy|eur|gbp|boe)\b/.test(combined)) {
    assets.add('US10Y'); assets.add('DXY'); assets.add('USDJPY'); assets.add('EURUSD');
  }
  if (/\b(pkr|rupee|sbp|kibor|t-bill|pib|pakistan|imf)\b/.test(combined)) {
    assets.add('USDPKR');
  }

  return Array.from(assets);
}

/** Returns native 1D move (bps for yields, % for all other assets) for σ normalization. */
function getRawAssetDelta(snapshot: MarketContextSnapshot, symbol: string): number | null {
  const norm = symbol.toUpperCase();
  const compact = normalizeCalibrationSymbol(norm);

  const crypto = snapshot.crypto?.find((c) => c.symbol.toUpperCase() === compact);
  if (crypto && typeof crypto.change24hPct === 'number') return crypto.change24hPct;

  const equity = snapshot.equities?.find((e) => e.symbol.toUpperCase() === compact);
  if (equity) {
    if (YIELD_CALIBRATION_SYMBOLS.has(compact)) {
      if (typeof equity.changeBps === 'number') return equity.changeBps;
      return null;
    }
    if (typeof equity.change24hPct === 'number') return equity.change24hPct;
  }

  const commodity = snapshot.commodities?.find((c) => c.symbol.toUpperCase() === compact);
  if (commodity && typeof commodity.change24hPct === 'number') return commodity.change24hPct;

  const fx = snapshot.fx?.find((f) => f.pair.toUpperCase().replace(/[\/\-]/g, '') === compact);
  if (fx && typeof fx.change24hPct === 'number') return fx.change24hPct;

  return null;
}

export function getAssetMove(snapshot: MarketContextSnapshot, symbol: string): number | null {
  const norm = symbol.toUpperCase();
  const compact = normalizeCalibrationSymbol(norm);

  const crypto = snapshot.crypto?.find((c) => c.symbol.toUpperCase() === compact);
  if (crypto && crypto.change24hPct !== null) return crypto.change24hPct;

  const equity = snapshot.equities?.find((e) => {
    const sym = e.symbol.toUpperCase();
    return sym === compact || (norm === 'SOX' && sym === 'NDX');
  });
  if (equity) {
    if (typeof equity.change24hPct === 'number') return equity.change24hPct;
    if (typeof equity.changeBps === 'number') return equity.changeBps / 10; // ~10bps ≈ 1% equity move equivalent
  }

  const commodity = snapshot.commodities?.find((c) => c.symbol.toUpperCase() === compact);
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
 * Evaluates keyword validation rates based on direction-checked σ outcomes.
 * In `shadowMode = true` (default), logs proposals to `decision_audit` ONLY and
 * NEVER mutates user-authored `user_profiles.priorities` keywords.
 */
function adjustKeywordWeights(
  db: GuardianAngelDatabase,
  profile: UserProfile,
  outcomes: Array<{
    accessionId: string;
    eventText: string;
    outcome: string;
    matchedPriority: UserPriority | null;
    matchedSectors: string[];
  }>,
  shadowMode: boolean
): number {
  let adjustments = 0;
  let profileMutated = false;
  const updatedPriorities = profile.priorities.map((p) => ({
    ...p,
    keywords: [...p.keywords],
  })) as [UserPriority, UserPriority, UserPriority];

  for (const priority of updatedPriorities) {
    const snapshotKeywords = [...priority.keywords];
    for (const keyword of snapshotKeywords) {
      const relevantOutcomes = outcomes.filter(
        (o) =>
          o.matchedPriority?.slot === priority.slot &&
          o.matchedSectors.length > 0 &&
          matchesWholeKeyword(o.eventText, keyword, { allowSimplePlural: true })
      );

      if (relevantOutcomes.length < 3) continue;

      const validated = relevantOutcomes.filter(o => o.outcome === 'validated').length;
      const falseAlarms = relevantOutcomes.filter(o => o.outcome === 'false_alarm').length;
      const total = validated + falseAlarms;
      if (total === 0) continue;
      const validationRate = validated / total;

      const currentIndex = priority.keywords.indexOf(keyword);
      if (currentIndex === -1) continue;
      const currentWeight = Math.max(0.05, 1.0 - currentIndex * 0.05);

      let newWeight = currentWeight;
      if (validationRate > 0.7) newWeight = Math.min(1.0, currentWeight + 0.05);
      else if (validationRate < 0.3) newWeight = Math.max(0.05, currentWeight - 0.05);

      if (Math.abs(newWeight - currentWeight) > 0.02) {
        if (!shadowMode) {
          const otherKeywords = priority.keywords.filter((k) => k !== keyword);
          const clampedWeight = Math.max(0, Math.min(1.0, newWeight));
          const insertIndex = Math.max(
            0,
            Math.min(otherKeywords.length, Math.round((1.0 - clampedWeight) / 0.05))
          );
          otherKeywords.splice(insertIndex, 0, keyword);
          priority.keywords = otherKeywords;
          profileMutated = true;
        }

        logCalibration(
          db,
          profile.id,
          'CALIBRATION_KEYWORD_WEIGHT',
          `shadow_mode=${shadowMode}, keyword=${keyword}, slot=${priority.slot}, ${currentWeight.toFixed(2)}→${newWeight.toFixed(2)}, validated=${validated}/${total}`
        );
        adjustments++;
      }
    }
  }

  if (!shadowMode && profileMutated) {
    db.updateUserProfile(profile.id, { priorities: updatedPriorities });
    db.invalidatePortfolioSynthesis(profile.id);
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
 * Update source predictive scores by evaluating each provider's canonical events against
 * subsequent market moves across recorded snapshots.
 */
function updateSourcePredictiveScores(
  db: GuardianAngelDatabase,
  marketHistory: MarketContextSnapshot[]
): number {
  const events = db.getAllCanonicalEvents(200);
  if (events.length === 0 || marketHistory.length === 0) return 0;

  const sortedHistory = [...marketHistory]
    .filter((s) => Boolean(s.updatedAt) && Number.isFinite(new Date(s.updatedAt!).getTime()))
    .sort((a, b) => new Date(a.updatedAt!).getTime() - new Date(b.updatedAt!).getTime());

  const sourceStats = new Map<string, { total: number; validated: number }>();
  for (const ev of events) {
    const providerIds = ev.sourceProviderIds ?? [];
    if (providerIds.length === 0) continue;
    const evMs = new Date(ev.timestamp).getTime();
    if (!Number.isFinite(evMs)) continue;

    // Check if any tracked asset moved >= 1.25σ within [T0, T0+24h]
    let maxSigma = 0;
    for (const snap of sortedHistory) {
      const sMs = new Date(snap.updatedAt!).getTime();
      if (sMs < evMs || sMs > evMs + 24 * 60 * 60 * 1000) continue;
      for (const eq of snap.equities ?? []) {
        const sym = eq.symbol.toUpperCase();
        const delta = YIELD_CALIBRATION_SYMBOLS.has(sym)
          ? (typeof eq.changeBps === 'number' ? eq.changeBps : null)
          : (typeof eq.change24hPct === 'number' ? eq.change24hPct : null);
        if (delta !== null) maxSigma = Math.max(maxSigma, computeAssetSigma(sym, delta));
      }
      for (const cmd of snap.commodities ?? []) {
        if (typeof cmd.change24hPct === 'number') {
          maxSigma = Math.max(maxSigma, computeAssetSigma(cmd.symbol.toUpperCase(), cmd.change24hPct));
        }
      }
      for (const fx of snap.fx ?? []) {
        if (typeof fx.change24hPct === 'number') {
          maxSigma = Math.max(maxSigma, computeAssetSigma(fx.pair.replace('/', '').toUpperCase(), fx.change24hPct));
        }
      }
      for (const coin of snap.crypto ?? []) {
        if (typeof coin.change24hPct === 'number') {
          maxSigma = Math.max(maxSigma, computeAssetSigma(coin.symbol.toUpperCase(), coin.change24hPct));
        }
      }
    }
    const isHit = maxSigma >= VALIDATION_SIGMA_THRESHOLD;
    for (const pid of providerIds) {
      const entry = sourceStats.get(pid) ?? { total: 0, validated: 0 };
      entry.total += 1;
      if (isHit) entry.validated += 1;
      sourceStats.set(pid, entry);
    }
  }

  let updates = 0;
  const profiles = db.getAllUserProfiles();
  const auditUserId = profiles[0]?.id;
  if (!auditUserId) return 0;

  for (const [sourceId, stats] of sourceStats.entries()) {
    if (stats.total < 5) continue;
    const hitRatePct = Math.round((stats.validated / stats.total) * 100);
    logCalibration(
      db,
      auditUserId,
      'CALIBRATION_SOURCE_SCORE_UPDATED',
      `source=${sourceId}, predictive_hit_rate=${hitRatePct}% (${stats.validated}/${stats.total})`
    );
    updates += 1;
  }
  return updates;
}

/**
 * Mine precursor patterns from event_deltas (e.g. corroboration_upgrade -> severity_escalation).
 */
function minePrecursorPatterns(db: GuardianAngelDatabase): { added: number; removed: number } {
  const events = db.getAllCanonicalEvents(200);
  const profiles = db.getAllUserProfiles();
  const auditUserId = profiles[0]?.id;
  if (!auditUserId || events.length === 0) return { added: 0, removed: 0 };

  let escalationSequences = 0;
  for (const ev of events) {
    const deltas = ev.updates ?? [];
    if (deltas.length < 2) continue;
    const hasEscalation = deltas.some(
      (d) =>
        (d.deltaType === 'severity_escalation' || d.deltaType === 'Material Escalation') &&
        typeof d.newSeverity === 'number' &&
        d.newSeverity >= 85
    );
    const hasEarlyCorroboration = deltas.some(
      (d) => d.deltaType === 'corroboration_upgrade' || d.deltaType === 'Corroboration'
    );
    if (hasEscalation && hasEarlyCorroboration) {
      escalationSequences += 1;
    }
  }

  if (escalationSequences >= 2) {
    logCalibration(
      db,
      auditUserId,
      'CALIBRATION_PATTERN_ADDED',
      `pattern=corroboration_upgrade_to_escalation, observed_clusters=${escalationSequences}`
    );
    return { added: 1, removed: 0 };
  }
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
    matchedStakes: detail ? [detail] : [],
    deliveryLane: 'suppressed',
    reasonCode,
    evaluatedAt: new Date().toISOString(),
  }]);
}