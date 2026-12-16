/**
 * Shared whole-word & explicit-stem keyword matching utilities.
 * Prevents substring false positives across all intelligence modules
 * (e.g. "war" inside "software", "ai" inside "said", "ogra" inside "programme").
 */

const REGEX_CACHE = new Map<string, RegExp>();

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildWholeWordRegex(rawKeyword: string, allowSimplePlural: boolean): RegExp {
  const cacheKey = `${allowSimplePlural ? 'P:' : 'E:'}${rawKeyword}`;
  const cached = REGEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const isExplicitStem = rawKeyword.endsWith('*') && rawKeyword.length > 1;
  const term = isExplicitStem ? rawKeyword.slice(0, -1) : rawKeyword;

  const startsWord = /^[a-z0-9_]/i.test(term);
  const endsWord = /[a-z0-9_]$/i.test(term);

  const prefix = startsWord ? '(?<![a-z0-9_])' : '(?<![a-z0-9])';
  let body = escapeRegex(term);
  let suffix: string;

  if (isExplicitStem) {
    suffix = '[a-z0-9_]*\\b';
  } else if (
    allowSimplePlural &&
    !term.includes(' ') &&
    endsWord &&
    term.length >= 4 &&
    /^[a-z]+$/i.test(term) &&
    !term.endsWith('ss')
  ) {
    if (term.endsWith('s') && term.length >= 5) {
      body = escapeRegex(term.slice(0, -1));
      suffix = 's?(?![a-z0-9_])';
    } else {
      suffix = 's?(?![a-z0-9_])';
    }
  } else {
    suffix = endsWord ? '(?![a-z0-9_])' : '(?![a-z0-9])';
  }

  const regex = new RegExp(`${prefix}${body}${suffix}`, 'i');
  if (REGEX_CACHE.size < 4000) {
    REGEX_CACHE.set(cacheKey, regex);
  }
  return regex;
}

/**
 * Matches a keyword or phrase on strict word/token boundaries (case-insensitive).
 * Supports trailing `*` for explicit stem prefixes (e.g. `"escalat*"` matches `"escalating"`,
 * never `"de-escalate"` if preceded by a word char — though hyphen is a boundary so check context).
 * Optionally allows simple singular/plural `s` inflection on alphabetic terms of length >= 4.
 */
export function matchesWholeKeyword(
  text: string,
  keyword: string,
  options?: { allowSimplePlural?: boolean }
): boolean {
  const trimmed = (keyword || '').trim();
  if (!trimmed || !text) return false;
  const regex = buildWholeWordRegex(trimmed, options?.allowSimplePlural ?? false);
  return regex.test(text);
}
