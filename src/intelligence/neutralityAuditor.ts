import { detectAdvisoryViolations } from './advisoryFilter';

export interface OverlapBreakdown {
  /** Raw unfiltered 4-gram containment overlap (0..1). */
  rawOverlapScore: number;
  /** Filtered analytical overlap excluding standard financial phrases & factual background (0..1). */
  analyticalOverlapScore: number;
  /** Overlap attributable solely to shared factual background / headline quotes (0..1). */
  factualOverlapScore: number;
  /** Count of 4-grams excluded because they represent standard domain terminology or stopwords. */
  standardFinanceFilteredCount: number;
  /** Up to 5 duplicated analytical 4-grams flagged for diagnostics. */
  flaggedBoilerplateGrams: string[];
}

export interface NeutralityAuditResult {
  passed: boolean;
  advisoryViolations: string[];
  sensationalViolations: string[];
  symmetryIssues: string[];
  overlapScore: number; // 0..1 (filtered analytical 4-gram containment overlap)
  overlapExceeded: boolean;
  neutralityScore: number; // 0..100
  overlapBreakdown?: OverlapBreakdown;
}

const SENSATIONAL_BIAS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'catastrophic', regex: /\b(catastrophic|apocalyptic|armageddon|meltdown guaranteed)\b/i },
  { label: 'skyrocketing', regex: /\b(skyrocket(?:ing|ed|s)?|to the moon|parabolic guarantee|explod(?:ing|ed) higher)\b/i },
  { label: 'doomed', regex: /\b(doomed|obliterat(?:ed|ing)|annihilat(?:ed|ing)|bloodbath|total collapse guaranteed)\b/i },
  { label: 'certainty', regex: /\b(guaranteed win|slam[- ]dunk|no[- ]brainer|free money|unstoppable|sure thing|100% certain)\b/i },
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'under',
  'have', 'has', 'had', 'are', 'was', 'were', 'been', 'being', 'will', 'would',
  'could', 'may', 'might', 'can', 'about', 'after', 'before', 'between', 'through',
  'during', 'while', 'when', 'where', 'which', 'their', 'there', 'than', 'then',
  'also', 'more', 'most', 'only', 'both', 'each', 'other', 'such', 'against',
  'across', 'per', 'via', 'not', 'but', 'its', 'our', 'your',
]);

/** Common multi-word institutional & financial phrases that must NOT be flagged as plagiarism. */
const STANDARD_FINANCE_PHRASES: string[] = [
  'federal reserve',
  'federal open market committee',
  'european central bank',
  'bank of japan',
  'bank of england',
  'state bank of pakistan',
  'international monetary fund',
  'interest rate',
  'interest rates',
  'basis points',
  'year over year',
  'month over month',
  'quarter over quarter',
  'yield curve',
  'treasury yields',
  'real yields',
  'central bank',
  'monetary policy',
  'fiscal policy',
  'balance sheet',
  'net interest margin',
  'export controls',
  'strait of hormuz',
  'brent crude oil',
  'west texas intermediate',
  'crude oil prices',
  'supply chain',
  'data center',
  'data centre',
  'artificial intelligence',
  'consumer price index',
  'nonfarm payrolls',
  'gross domestic product',
  'foreign exchange',
  'current account',
  'risk assets',
  'united states',
  'securities and exchange commission',
  'no offsetting',
  'in today batch',
];

const STANDARD_FINANCE_TOKEN_SET = new Set(
  STANDARD_FINANCE_PHRASES.flatMap((p) => p.split(/\s+/))
);

function extractWordNgrams(text: string, n = 4): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const grams = new Set<string>();
  if (words.length < n) return grams;
  for (let i = 0; i <= words.length - n; i++) {
    grams.add(words.slice(i, i + n).join(' '));
  }
  return grams;
}

/** True when a 4-gram consists purely of stopwords and standard institutional finance terms. */
function isStandardFinanceOrStopwordGram(gram: string): boolean {
  const tokens = gram.split(' ');
  const contentTokens = tokens.filter((t) => !STOPWORDS.has(t));
  if (contentTokens.length <= 1) return true;
  if (STANDARD_FINANCE_PHRASES.some((phrase) => phrase.split(' ').length >= 3 && gram.includes(phrase))) {
    const remainder = contentTokens.filter((t) => !STANDARD_FINANCE_TOKEN_SET.has(t));
    if (remainder.length === 0) return true;
  }
  return contentTokens.every((t) => STANDARD_FINANCE_TOKEN_SET.has(t));
}

/**
 * Computes detailed 4-gram containment overlap separating:
 * - Standard financial terminology / stopwords (excluded)
 * - Repeated factual background / headline evidence (`factualBackgroundTexts`)
 * - Genuine analytical boilerplate duplication (`referenceTexts`)
 */
export function analyzePlaybookOverlap(
  candidateText: string,
  referenceTexts: string[],
  factualBackgroundTexts: string[] = [],
  ngramSize = 4
): OverlapBreakdown {
  const rawCandGrams = extractWordNgrams(candidateText, ngramSize);
  if (rawCandGrams.size === 0) {
    return {
      rawOverlapScore: 0,
      analyticalOverlapScore: 0,
      factualOverlapScore: 0,
      standardFinanceFilteredCount: 0,
      flaggedBoilerplateGrams: [],
    };
  }

  const refGrams = new Set<string>();
  for (const ref of referenceTexts) {
    for (const g of extractWordNgrams(ref, ngramSize)) {
      refGrams.add(g);
    }
  }

  const factualGrams = new Set<string>();
  for (const fact of factualBackgroundTexts) {
    for (const g of extractWordNgrams(fact, ngramSize)) {
      factualGrams.add(g);
    }
  }

  let rawMatched = 0;
  let factualMatched = 0;
  let standardFinanceFilteredCount = 0;
  let analyticalTotal = 0;
  const flaggedBoilerplateGrams: string[] = [];

  for (const g of rawCandGrams) {
    if (refGrams.has(g)) rawMatched += 1;
    if (factualGrams.has(g)) factualMatched += 1;

    if (isStandardFinanceOrStopwordGram(g)) {
      standardFinanceFilteredCount += 1;
      continue;
    }
    // Repeated verified factual background / headline phrases are not analytical copy-paste
    if (factualGrams.has(g)) {
      continue;
    }
    analyticalTotal += 1;
    if (refGrams.has(g)) {
      flaggedBoilerplateGrams.push(g);
    }
  }

  const rawOverlapScore = refGrams.size > 0 ? Number((rawMatched / rawCandGrams.size).toFixed(3)) : 0;
  const factualOverlapScore =
    factualGrams.size > 0 ? Number((factualMatched / rawCandGrams.size).toFixed(3)) : 0;
  const analyticalOverlapScore =
    refGrams.size > 0 && analyticalTotal > 0
      ? Number((flaggedBoilerplateGrams.length / analyticalTotal).toFixed(3))
      : 0;

  return {
    rawOverlapScore,
    analyticalOverlapScore,
    factualOverlapScore,
    standardFinanceFilteredCount,
    flaggedBoilerplateGrams: flaggedBoilerplateGrams.slice(0, 5),
  };
}

/**
 * Measures filtered analytical 4-gram containment overlap between `candidateText` and reference text
 * (such as archetype `channelsToTest` guidelines or recent user briefings) while excluding standard
 * financial terminology and optional verified factual background.
 */
export function measurePlaybookOverlap(
  candidateText: string,
  referenceTexts: string[],
  ngramSize = 4,
  factualBackgroundTexts: string[] = []
): number {
  return analyzePlaybookOverlap(candidateText, referenceTexts, factualBackgroundTexts, ngramSize)
    .analyticalOverlapScore;
}

/**
 * Hard programmatic neutrality, two-sided balance, anti-bias, anti-copy-paste, and zero-advice auditor.
 */
export function auditNeutralityAndBias(params: {
  text: string;
  positiveOrStabilizingCount?: number;
  negativeOrPressureCount?: number;
  requireTwoSidedBalance?: boolean;
  referenceTexts?: string[];
  factualBackgroundTexts?: string[];
  maxOverlapRatio?: number;
}): NeutralityAuditResult {
  const {
    text,
    positiveOrStabilizingCount,
    negativeOrPressureCount,
    requireTwoSidedBalance = false,
    referenceTexts = [],
    factualBackgroundTexts = [],
    maxOverlapRatio = 0.3,
  } = params;

  const advisoryViolations = detectAdvisoryViolations(text);

  const sensationalViolations: string[] = [];
  for (const { label, regex } of SENSATIONAL_BIAS_PATTERNS) {
    if (regex.test(text)) {
      sensationalViolations.push(label);
    }
  }

  const symmetryIssues: string[] = [];
  if (requireTwoSidedBalance) {
    const pos = positiveOrStabilizingCount ?? 0;
    const neg = negativeOrPressureCount ?? 0;
    const acknowledgesNoOpposing =
      /\bno offsetting (?:positive|stabilizing|pressure|negative) (?:catalyst|channel|evidence) verified\b/i.test(
        text
      ) ||
      /\bno opposing (?:channel|catalyst|mechanism) verified\b/i.test(text) ||
      /\bwithout confirmed opposing directional channels\b/i.test(text) ||
      /\bcurrently no verified opposing\b/i.test(text);
    // Only flag forced one-sidedness when directional bullets exist (>1 on one side, 0 on the other)
    // without acknowledging the absence of an opposing catalyst — never penalize unpolarized watch items (0/0).
    if (pos >= 2 && neg === 0 && !acknowledgesNoOpposing) {
      symmetryIssues.push('One-sided bullish/stabilizing framing without noting absent opposing risk channel');
    } else if (neg >= 2 && pos === 0 && !acknowledgesNoOpposing) {
      symmetryIssues.push('One-sided bearish/pressure framing without noting absent stabilizing channel');
    }
  }

  const overlapBreakdown = analyzePlaybookOverlap(text, referenceTexts, factualBackgroundTexts, 4);
  const overlapScore = overlapBreakdown.analyticalOverlapScore;
  const overlapExceeded = overlapScore > maxOverlapRatio;

  let penalty = 0;
  penalty += advisoryViolations.length * 40;
  penalty += sensationalViolations.length * 15;
  penalty += symmetryIssues.length * 15;
  if (overlapExceeded) penalty += 25;

  const neutralityScore = Math.max(0, 100 - penalty);
  const passed =
    advisoryViolations.length === 0 &&
    sensationalViolations.length === 0 &&
    symmetryIssues.length === 0 &&
    !overlapExceeded;

  return {
    passed,
    advisoryViolations,
    sensationalViolations,
    symmetryIssues,
    overlapScore,
    overlapExceeded,
    neutralityScore,
    overlapBreakdown,
  };
}
