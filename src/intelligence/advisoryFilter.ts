/**
 * Unified Zero-Advice Compliance Filter.
 * Shared across Stage 1 (engine.ts) and Stage 2 (neutralityAuditor.ts) so both
 * enforcement gates detect the exact same advisory violations.
 *
 * Design principles (post-audit):
 * 1. DETECT, then REJECT. Callers that own generated prose (Gemini synthesis) must check
 *    raw output with `detectAdvisoryViolations` and reject/regenerate on any hit — never
 *    rewrite advice into "neutral" prose.
 * 2. `scrubAdvisoryText` never rewrites words mid-sentence. It drops whole violating
 *    sentences, so stored text is either the original factual sentence or absent —
 *    never a garbled hybrid like "Fund managers market participants are monitoring...".
 * 3. Third-person factual reporting of market participants ("Hedge funds trim tech
 *    positions", "Buy now pay later firm Klarna...", "Fund managers must allocate to
 *    bonds under new pension rules", "Traders are going long on crude, CFTC data showed")
 *    is NOT advice and must never be flagged.
 *
 * Regex cannot be a mathematical guarantee; this layer is backed by reject-and-regenerate
 * in the Gemini paths and a deterministic ticker/asset + directional-verb second pass.
 */

export interface AdvisoryRule {
  label: string;
  regex: RegExp;
}

const MODAL_SUBJECTS =
  '(?:you|investors?|traders?|portfolios?|holders?|readers?|clients?|allocators?|participants?)';

const MODAL_VERBS =
  '(?:should|must|need\\s+to|ought\\s+to|would\\s+be\\s+wise\\s+to|may\\s+want\\s+to|might\\s+want\\s+to|may\\s+wish\\s+to|might\\s+wish\\s+to|could\\s+consider|should\\s+consider|may\\s+consider|might\\s+consider)';

const ACTION_VERBS_BASE_OR_ING =
  '(?:buy(?:ing)?|sell(?:ing)?|short(?:ing)?|long(?:ing)?|trim(?:ming)?|accumulat(?:e|ing)|allocat(?:e|ing)|hedg(?:e|ing)|dump(?:ing)?|exit(?:ing)?|load(?:ing)?\\s+up\\s+on|go(?:ing)?\\s+(?:long|short)|be\\s+(?:long|short)|get(?:ting)?\\s+out\\s+of|reduc(?:e|ing)\\s+(?:exposure|positions?|duration)|add(?:ing)?\\s+(?:exposure|positions?|duration)|rotat(?:e|ing)\\s+(?:into|out\\s+of)|invest(?:ing)?\\s+in|overweight(?:ing)?|underweight(?:ing)?|rebalanc(?:e|ing)\\s+into|take\\s+profits?|cut\\s+losses?)';

const ACTION_GERUNDS =
  '(?:buying|selling|shorting|going\\s+(?:long|short)|hedging|accumulating|trimming|dumping|loading\\s+up\\s+on|overweighting|underweighting|rotating\\s+into)';

const RECOMMEND_VERBS =
  '(?:(?:we|i|analysts?|strategists?)\\s+)?(?:advise[sd]?|recommend(?:s|ed|ing)?|suggest(?:s|ed|ing)?|urge[sd]?|encourage[sd]?)';

const CLAUSE_START = '(?:^|[.!?;:\\n]\\s*)';

/** Uppercase tokens that look like tickers but are not tradable calls ("Long COVID"). */
const NON_TICKER_UPPERCASE = '(?:COVID|GDP|CPI|PPI|PMI|IMF|ECB|BOJ|SBP|FOMC|OPEC|CEO|CFO|AI|US|UK|EU|UN|NATO)';

/**
 * Core advisory detection rules.
 * Catches: imperative directives ("Buy Nvidia."), modal recommendations ("Investors may want
 * to buy gold"), suitability framing ("wise to sell Brent futures now"), timing calls ("the
 * moment to hedge oil exposure"), evaluative gerund calls ("Going long on crude looks
 * compelling", "Shorting equities makes sense"), ticker pair calls ("Long NVDA, short TLT."),
 * rating calls ("rate this a buy"), second-person portfolio directives, and trade-call phrasing.
 */
export const UNIFIED_ADVISORY_RULES: AdvisoryRule[] = [
  {
    label: 'Modal or recommendation trade directive',
    regex: new RegExp(
      `\\b(?:${MODAL_SUBJECTS}\\s+${MODAL_VERBS}\\s+(?:(?:start|begin|consider|immediately|quickly|aggressively|now|just|also|[a-z]+ly)\\s+)*${ACTION_VERBS_BASE_OR_ING}|${RECOMMEND_VERBS}\\s+(?:(?:investors?|traders?|you|readers?|clients?)\\s+to\\s+|to\\s+)?(?:(?:start|begin)\\s+)?${ACTION_VERBS_BASE_OR_ING})\\b`,
      'gi'
    ),
  },
  {
    label: 'Suitability or timing trade call',
    regex: new RegExp(
      [
        // "wise to sell", "prudent to hedge", "makes sense to buy", "advisable to trim"
        `\\b(?:wise|prudent|smart|sensible|advisable|makes\\s+sense)\\s+to\\s+(?:(?:start|begin|now)\\s+)?${ACTION_VERBS_BASE_OR_ING}\\b`,
        // "the moment to hedge", "now is the time to buy", "a good time for shorting"
        `\\b(?:now\\s+is\\s+|it'?s\\s+|this\\s+is\\s+)?(?:the|a)\\s+(?:right\\s+|good\\s+|great\\s+|ideal\\s+|perfect\\s+|best\\s+)?(?:time|moment)\\s+(?:to|for)\\s+${ACTION_VERBS_BASE_OR_ING}\\b`,
        `\\b(?:good|great|ideal|perfect|best)\\s+time\\s+to\\s+${ACTION_VERBS_BASE_OR_ING}\\b`,
        `\\b(?:good|great|attractive|buying)\\s+opportunity\\s+to\\s+${ACTION_VERBS_BASE_OR_ING}\\b`,
        // clause-initial "Time to dump tech stocks" / "It's time to hedge"
        `${CLAUSE_START}(?:it'?s\\s+)?time\\s+to\\s+${ACTION_VERBS_BASE_OR_ING}\\b`,
        // imperative "Consider buying..." / "worth shorting" / "try shorting"
        `${CLAUSE_START}consider\\s+(?:(?:start|begin)\\s+)?${ACTION_VERBS_BASE_OR_ING}\\b`,
        `\\b(?:worth|try|keep|start|begin)\\s+${ACTION_GERUNDS}\\b`,
        // evaluative gerund call: "Going long on crude looks compelling", "Shorting equities makes sense"
        `\\b${ACTION_GERUNDS}\\b[^.!?\\n]{0,60}?\\b(?:makes\\s+sense|is\\s+the\\s+(?:trade|play|move|call)|looks?\\s+(?:compelling|attractive|smart|wise|prudent)|is\\s+(?:compelling|attractive|warranted|advisable|prudent|wise))\\b`,
        // rating calls stated as the system's own view
        `\\b(?:we\\s+|i\\s+)?rate\\s+(?:this|it|them|these)\\s+(?:as\\s+)?an?\\s+(?:strong\\s+)?(?:buy|sell)\\b`,
        `\\b(?:we|i)\\s+(?:rate|upgrade|downgrade)\\b[^.!?\\n]{0,40}?\\b(?:to\\s+)?(?:a\\s+)?(?:buy|sell|overweight|underweight)\\b`,
      ].join('|'),
      'gi'
    ),
  },
  {
    label: 'Direct trade call or price-target phrasing',
    regex: new RegExp(
      [
        'strong\\s+buy',
        'strong\\s+sell',
        // "Buy now pay later" (BNPL) is a business model, not a call
        'buy\\s+now(?!\\s*,?\\s*pay\\s+later\\b)',
        'sell\\s+now',
        'sell\\s+immediately',
        'buy\\s+the\\s+dip',
        'must[- ](?:own|buy|sell)',
        'sell\\s+into\\s+strength',
        'panic\\s+sell',
        'short\\s+now',
        'open\\s+a\\s+short',
        'go\\s+short(?:\\s+on)?',
        'go\\s+long(?:\\s+on)?',
        'enter\\s+a\\s+long',
        'long\\s+position\\s+now',
        'accumulate\\s+(?:shares?|positions?|exposure)\\s+(?:on\\s+dips?|into\\s+weakness)',
        '(?:or|and)\\s+(?:accumulate|buy|sell|short|trim|hedge)\\s+(?:shares?|stocks?|positions?|exposure)\\s+(?:on\\s+dips?|into\\s+weakness|now)',
        'attractive\\s+entry',
        'stop[- ]loss\\s+at',
        'price\\s+target(?:\\s+of)?\\s*[$€£¥]?\\d',
        'recommended\\s+(?:trade|action|allocation|hedge|position)',
        'guaranteed\\s+(?:return|profit|gains?)',
      ]
        .map((p) => `\\b${p}`)
        .join('|') + `|${CLAUSE_START}(?:load\\s+up\\s+on\\s+[a-z0-9]|allocate\\s+\\d+%?\\s+to\\b|short\\s+the\\s+(?:rally|bounce|nasdaq|index|market|stock|futures)\\b)`,
      'gi'
    ),
  },
  {
    label: 'First-person trade stance',
    regex: /\b(?:i|we)(?:'d|\s+would|'m|\s+am|'re|\s+are|\s+prefer\s+to|\s+like\s+to)\s+(?:be\s+)?(?:get(?:ting)?\s+out\s+of|buy(?:ing)?|sell(?:ing)?|short(?:ing)?|trim(?:ming)?|dump(?:ing)?|add(?:ing)?\s+to|avoid(?:ing)?)\b/gi,
  },
  {
    label: 'Second-person portfolio directive',
    regex: /\b(?:trim|reduce|cut|exit|dump|sell\s+off|hedge|protect|increase|add\s+to|rotate|rebalance)\s+your\s+(?:existing\s+|long\s+|short\s+|tech\s+|equity\s+)?(?:positions?|exposure|holdings?|shares?|stakes?|portfolio|downside|risk|losses?)\b|\b(?:hedge\s+now|hedge\s+immediately|put\s+on\s+a\s+hedge|take\s+profits?\s+now|cut\s+your\s+losses?)\b/gi,
  },
  {
    label: 'Imperative trade directive',
    // Sentence/clause-initial imperative verb followed by any target asset/ticker/exposure.
    // Explicitly excludes factual financial nouns ("Hedge funds", "Short covering/interest/squeeze/sellers",
    // "Exit polls", "Sell off in...", "Buy now pay later", "Buy-side").
    regex: /(^|[.!?;:\n]\s*)(?:(?:buy(?!\s+now\s*,?\s*pay\s+later\b)(?!\s+backs?\b)|sell(?!\s+off\s+(?:in|across|of)\b)|short(?!\s+(?:covering|squeeze|interest|end|dated|duration|term|sellers?|selling|positions?\s+(?:rose|fell|increased|declined|surged|dropped))\b)|trim|accumulate|dump|exit(?!\s+(?:polls?|strategy|multiples?|valuations?)\b)|overweight|underweight|load\s+up\s+on|rotate\s+into|allocate\s+capital\s+to)\s+(?![-–—])(?:your\s+|the\s+|more\s+|existing\s+|any\s+|this\s+|these\s+|into\s+|out\s+of\s+)?[a-z0-9$][a-z0-9$./-]*(?:\s+(?:shares?|stocks?|equities|positions?|exposure|portfolio|futures|options|calls|puts|bonds?|treasuries|crude|oil|gold|silver|copper|tech|semis|semiconductors|bitcoin|crypto|etfs?|index|dip|rallies|downside|holdings?|stakes?))?|hedge\s+(?!funds?\b|fund\s+managers?\b)(?:your\s+|existing\s+|downside\s+|currency\s+|fx\s+|rate\s+|equity\s+|portfolio\s+|oil\s+|crude\s+)?(?:exposure|positions?|portfolio|downside|risk|fx|currency|rates?))\b/gi,
  },
  {
    // Deterministic second pass: ticker/asset + directional verb in call form.
    // Case-sensitive on purpose so uppercase tickers (NVDA, TLT) are distinguished from prose.
    label: 'Ticker or asset directional call',
    regex: new RegExp(
      [
        // Pair call: "Long NVDA, short TLT" / "short SPY / long GLD"
        `\\b[Ll]ong\\s+\\$?(?!${NON_TICKER_UPPERCASE}\\b)[A-Z]{1,5}\\b\\s*[,/;&]\\s*(?:and\\s+)?[Ss]hort\\s+\\$?[A-Z]{1,5}\\b`,
        `\\b[Ss]hort\\s+\\$?(?!${NON_TICKER_UPPERCASE}\\b)[A-Z]{1,5}\\b\\s*[,/;&]\\s*(?:and\\s+)?[Ll]ong\\s+\\$?[A-Z]{1,5}\\b`,
        // Clause-initial single call: "Long NVDA." / "Buy $TSLA" / "Short TLT here"
        `${CLAUSE_START}(?:[Ll]ong|[Ss]hort|[Bb]uy|[Ss]ell|LONG|SHORT|BUY|SELL)\\s+\\$?(?!${NON_TICKER_UPPERCASE}\\b)[A-Z]{1,5}\\b(?![a-z'-])`,
        // Clause-initial "Long/Going long" on a named asset
        `${CLAUSE_START}(?:[Ll]ong|[Gg]oing\\s+(?:long|short)\\s+on)\\s+(?:gold|silver|crude|oil|brent|wti|treasuries|bonds|bitcoin|ether|equities|stocks|semis|the\\s+dollar|the\\s+yen|nasdaq)\\b`,
      ].join('|'),
      'g'
    ),
  },
  {
    label: 'Political endorsement or voting directive',
    regex: /\b(?:you\s+should\s+vote\s+(?:for|against)|vote\s+(?:for|against)\s+(?:this|that|the)\s+(?:candidate|party)|support\s+this\s+candidate|oppose\s+this\s+party)\b/gi,
  },
  {
    label: 'Sensationalist hyperbole',
    regex: /\b(market apocalypse|guaranteed crash|guaranteed gains|skyrocket to the moon|shocking bombshell)\b/gi,
  },
];

/**
 * Detects advisory violations in any text using the unified Zero-Advice ruleset.
 * Returns matched rule labels (empty array when compliant).
 */
export function detectAdvisoryViolations(text: string): string[] {
  if (!text) return [];
  const violations: string[] = [];
  for (const rule of UNIFIED_ADVISORY_RULES) {
    rule.regex.lastIndex = 0;
    if (rule.regex.test(text) && !violations.includes(rule.label)) {
      violations.push(rule.label);
    }
  }
  return violations;
}

/** True when the text contains any advisory phrasing. */
export function hasAdvisoryViolation(text: string): boolean {
  return detectAdvisoryViolations(text).length > 0;
}

/**
 * Splits prose into sentences without breaking decimals ("4.5%") or common abbreviations.
 */
function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'“(\[$])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Removes whole sentences that contain advisory phrasing. NEVER rewrites words inside a
 * sentence, so factual reporting is returned byte-for-byte and advice is simply absent.
 * Returns an empty string when every sentence was advisory (callers treat that as rejection).
 */
export function scrubAdvisoryText(text: string): string {
  const cleaned = (text || '').trim();
  if (!cleaned || !hasAdvisoryViolation(cleaned)) return cleaned;
  return splitSentences(cleaned)
    .filter((sentence) => !hasAdvisoryViolation(sentence))
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
