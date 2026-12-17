import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketRegimeSnapshot,
  SourceAuthorityTier,
  VerificationLevel,
} from './types';
import {
  buildDirectVerifiedWireFallback,
  deriveMarketRegimeSnapshot,
  inferEventCoordinates,
} from './engine';

export interface ParsedFeedItem {
  title: string;
  summary: string;
  link?: string;
  publishedAt: string;
  /** True when the source feed omitted or provided an unparseable publication date. */
  dateMissing?: boolean;
}

export interface FeedProviderSpec {
  id: string;
  name: string;
  url: string;
  category: 'Official RSS' | 'Global Wire';
  authorityTier: SourceAuthorityTier;
  defaultDomain: IntelligenceDomain;
  regionHint: string;
  customUserAgent?: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
  euro: '€',
  pound: '£',
  yen: '¥',
  bull: '•',
  middot: '·',
  deg: '°',
  plusmn: '±',
  times: '×',
  permil: '‰',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

function stripHtmlTagsOnly(input: string): string {
  return input
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Only strip genuine HTML/XML tags (<tag ...>, </tag>, <br/>), never math inequalities like "< 5% ... > 3%"
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s[^<>]*?)?\/?>/g, ' ');
}

/**
 * Strips all HTML/XML markup and collapses whitespace so external feed content
 * is strictly safe plain text before storage or rendering, while preserving
 * numeric inequalities such as "Inflation < 5% while growth > 3%".
 */
export function sanitizeFeedText(raw: string, maxLength = 420): string {
  const preStripped = stripHtmlTagsOnly(raw || '');
  const decoded = decodeHtmlEntities(preStripped);
  const stripped = stripHtmlTagsOnly(decoded)
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length <= maxLength) return stripped;
  return `${stripped.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Accepts only strict https: URLs and rejects http:, javascript:, data:, file:, or malformed links.
 */
export function sanitizeHttpUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = decodeHtmlEntities(raw).trim();
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractTag(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const match = block.match(regex);
    if (match?.[1]) {
      return match[1];
    }
  }
  return '';
}

function extractAtomLink(block: string): string {
  const linkTags = block.match(/<link\b[^>]*\/?>/gi) ?? [];
  let alternateHref: string | null = null;
  let noRelHref: string | null = null;
  let firstHref: string | null = null;

  for (const tag of linkTags) {
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    const href = hrefMatch[1];
    if (!firstHref) firstHref = href;
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const rel = relMatch?.[1]?.toLowerCase().trim();
    if (rel === 'alternate' && !alternateHref) {
      alternateHref = href;
    } else if (!rel && !noRelHref) {
      noRelHref = href;
    }
  }

  if (alternateHref) return alternateHref;
  if (noRelHref) return noRelHref;
  if (firstHref) return firstHref;
  return extractTag(block, ['link', 'guid']);
}

/**
 * Parses standard RSS 2.0 (<item>), RDF/RSS 1.0 (<item>), and Atom (<entry>) XML documents
 * without external XML parser dependencies or unsafe entity expansion.
 */
export function parseRssOrAtomXml(xml: string, limit = 12): ParsedFeedItem[] {
  if (!xml || typeof xml !== 'string') return [];

  const itemBlocks: string[] = [];
  const itemRegex = /<(?:item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|entry)>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    if (match[1]) {
      itemBlocks.push(match[1]);
    }
    if (itemBlocks.length >= limit * 2) break;
  }

  const parsed: ParsedFeedItem[] = [];
  const seenTitles = new Set<string>();

  for (const block of itemBlocks) {
    const title = sanitizeFeedText(extractTag(block, ['title']), 220);
    if (!title || title.length < 12) continue;

    const key = title.toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    const rawSummary = extractTag(block, ['description', 'summary', 'content:encoded', 'content']);
    const summary = sanitizeFeedText(rawSummary, 460);
    const rawLink = extractAtomLink(block);
    const link = sanitizeHttpUrl(rawLink);
    const rawDate = sanitizeFeedText(
      extractTag(block, ['pubDate', 'published', 'updated', 'dc:date']),
      64
    );

    const parsedDate = rawDate ? new Date(rawDate) : null;
    const dateValid = parsedDate !== null && !Number.isNaN(parsedDate.getTime());
    // Never stamp missing or unreadable dates with "now", which makes stale/undated items look brand new
    const publishedAt = dateValid ? parsedDate.toISOString() : '';

    parsed.push({
      title,
      summary,
      link,
      publishedAt,
      ...(dateValid ? {} : { dateMissing: true }),
    });

    if (parsed.length >= limit) break;
  }

  return parsed;
}

const ECON_TERMS = [
  'central bank', 'federal reserve', 'ecb', 'boj', 'inflation', 'interest rate',
  'monetary policy', 'gdp', 'bond', 'yield', 'treasury', 'liquidity', 'fiscal',
  'recession', 'tariff', 'imf', 'bis', 'banking', 'credit', 'currency', 'sovereign',
  'sbp', 'state bank', 'ogra', 'diesel', 'petroleum', 'fuel', 'fbr', 'tax', 'rupee',
  'pkr', 'tranche', 'policy rate', 'nha', 'motorway', 'cpec', 'freight', 'logistics',
];

const MARKET_TERMS = [
  'bitcoin', 'crypto', 'cryptoasset', 'stablecoin', 'etf', 'equity', 'stock', 'market',
  'custody', 'settlement', 'clearing', 'securities', 'exchange', 'capital', 'token', 'fx',
  'oil', 'crude', 'gold', 'commodity', 'derivatives', 'bank', 'real estate', 'property',
  'housing', 'cda', 'lda', 'dha', 'cement', 'steel', 'valuation', 'construction',
  '8-k', 'sec', 'semiconductor',
];

const GEO_TERMS = [
  'sanctions', 'treaty', 'diplomatic', 'military', 'conflict', 'ceasefire', 'strait',
  'maritime', 'export control', 'semiconductor', 'border', 'security council', 'nato',
  'trade', 'election', 'minister', 'summit', 'defense', 'energy corridor', 'shipping',
  'parliament', 'supreme court', 'ecp', 'fcdo', 'westminster', 'visa', 'congress',
  'state department', 'white house', 'pakistan', 'islamabad', 'united kingdom', 'britain',
];

const NON_INTELLIGENCE_PATTERNS =
  /\b(ufc|fight night|concacaf|fifa|world cup|champions league|premier league|nfl|nba|mlb|nhl|cricket|psl|ipl|tennis|olympics|medal|goalkeeper|striker|coach|box office|oscar|grammy|celebrity|concert|album|tv show|soap opera|win over|loses to|defeated .+ \d+-\d+|crowned .+ champions|mass shooting|anniversary of mass|bondi beach|horoscope|recipe|wedding|actress|(?:film|movie|stage|tv|hollywood|bollywood|soap|award-winning)\s+actor)\b/i;

const SEC_HIGH_MATERIALITY_PATTERN =
  /\b(1\.03|2\.04|4\.02|1\.05|bankruptcy|default|restatement|cybersecurity|nvidia|apple|microsoft|alphabet|amazon|meta|tesla|jpmorgan|goldman|morgan stanley|citigroup|bank of america|blackrock|coinbase|microstrategy|intel|amd|broadcom|qualcomm|boeing|exxon|chevron|semiconductor|bitcoin|crypto)\b/i;

const HIGH_IMPACT_TRIGGERS = [
  'rate decision', 'monetary policy', 'sanctions', 'export control', 'emergency',
  'central bank', 'tariff', 'liquidity', 'sovereign', 'treaty', 'ceasefire',
  'security council', 'financial stability', 'inflation', 'treasury', 'banking',
  'capital requirements', 'nuclear', 'maritime', 'oil', 'crude', 'semiconductor', 'crypto',
  'cryptoasset', 'stablecoin', 'settlement', 'interest rate', 'bond', 'imf', 'bis', 'ecb',
  'federal reserve', 'geopolit', 'diplomatic', 'military', 'strike', 'export',
  'trade', 'economy', 'gdp', 'currency', 'debt', 'energy',
  // Pakistan & UK/US high-impact regulatory/policy signals
  'sbp', 'state bank', 'ogra', 'diesel', 'petroleum', 'nha', 'motorway', 'cpec',
  'fbr', 'property tax', 'valuation', 'cda', 'lda', 'dha', 'cement', 'steel',
  'karachi port', 'parliament', 'supreme court', 'ecp', 'tranche', 'fcdo', 'visa',
  'westminster', 'congress', 'state department', 'bankruptcy', 'default', 'restatement',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasTerm(corpus: string, term: string): boolean {
  if (term === 'bank') {
    const cleaned = corpus.replace(/\bwest\s+bank\b/gi, ' ');
    return /\bbanks?\b/i.test(cleaned);
  }
  const suffix = term === 'geopolit' ? '' : '\\b';
  const pattern = new RegExp(`\\b${escapeRegex(term)}${suffix}`, 'i');
  return pattern.test(corpus);
}

/**
 * Gate 2 Filter: Rejects sports, entertainment, lifestyle, local crime, and routine SEC 8-K
 * noise while admitting Primary Official central bank/UN/GOV.UK releases and genuine
 * financial, macro, logistics, real-estate, and geopolitical wire items.
 */
export function isRelevantIntelligenceItem(
  title: string,
  summary: string,
  spec: FeedProviderSpec
): boolean {
  const corpus = `${title} ${summary}`.toLowerCase();
  if (NON_INTELLIGENCE_PATTERNS.test(corpus)) {
    return false;
  }

  // SEC EDGAR 8-K high-volume gate: only retain systemic/distress/major-issuer filings
  if (spec.id === 'sec-edgar-8k') {
    return SEC_HIGH_MATERIALITY_PATTERN.test(corpus);
  }

  if (spec.authorityTier === 'Primary Official') {
    // Filter purely ceremonial or minor local notices from GOV.UK while keeping policy/trade/visa/finance
    if (spec.id === 'govuk-atom') {
      return (
        ECON_TERMS.some((t) => hasTerm(corpus, t)) ||
        MARKET_TERMS.some((t) => hasTerm(corpus, t)) ||
        GEO_TERMS.some((t) => hasTerm(corpus, t)) ||
        HIGH_IMPACT_TRIGGERS.some((t) => hasTerm(corpus, t))
      );
    }
    return true;
  }

  const hasDomainSignal =
    ECON_TERMS.some((t) => hasTerm(corpus, t)) ||
    MARKET_TERMS.some((t) => hasTerm(corpus, t)) ||
    GEO_TERMS.some((t) => hasTerm(corpus, t)) ||
    HIGH_IMPACT_TRIGGERS.some((t) => hasTerm(corpus, t));
  return hasDomainSignal;
}

export function classifyFeedItem(
  title: string,
  summary: string,
  spec: FeedProviderSpec
): {
  domain: IntelligenceDomain;
  keywords: string[];
  globalSignificance: number;
  criticalOverride: boolean;
} {
  const corpus = `${title} ${summary}`.toLowerCase();

  const econHits = ECON_TERMS.filter((t) => hasTerm(corpus, t));
  const marketHits = MARKET_TERMS.filter((t) => hasTerm(corpus, t));
  const geoHits = GEO_TERMS.filter((t) => hasTerm(corpus, t));

  let domain = spec.defaultDomain;
  if (econHits.length > marketHits.length && econHits.length > geoHits.length) {
    domain = IntelligenceDomain.GLOBAL_ECONOMICS;
  } else if (marketHits.length > econHits.length && marketHits.length > geoHits.length) {
    domain = IntelligenceDomain.FINANCIAL_MARKETS;
  } else if (geoHits.length > econHits.length && geoHits.length > marketHits.length) {
    domain = IntelligenceDomain.GEOPOLITICS;
  }

  const impactHits = HIGH_IMPACT_TRIGGERS.filter((t) => hasTerm(corpus, t));

  // Calibrated severity scoring so high-impact institutional/regional wire releases
  // can realistically reach At Convenience (70-89) and emergency crises reach Prompt Interrupt (90+)
  const baseScore = spec.authorityTier === 'Primary Official' ? 68 : 52;
  const keywordBoost = Math.min(34, impactHits.length * 8);
  const emergencyBoost = /\b(emergency|bankruptcy|default|rate decision|war|blockade|shutdown|imf tranche|diesel hike|interest rate)\b/i.test(
    corpus
  )
    ? 8
    : 0;

  const isNonEnergyCounterNarcotics =
    /\b(drug[- ]trafficking|narcotics|narco|cartel|contraband|smuggling boat|alleged drug boat)\b/i.test(
      corpus
    ) && !/\b(crude oil|brent|wti|petroleum|refinery|pipeline|oil tanker|lng|opec)\b/i.test(corpus);

  const rawSignificance = Math.min(94, baseScore + keywordBoost + emergencyBoost);
  const globalSignificance = isNonEnergyCounterNarcotics
    ? Math.min(58, rawSignificance)
    : rawSignificance;
  const criticalOverride = isNonEnergyCounterNarcotics
    ? false
    : (spec.authorityTier === 'Primary Official' &&
        impactHits.length >= 3 &&
        globalSignificance >= 88) ||
      globalSignificance >= 92;

  const keywords = Array.from(
    new Set([...econHits, ...marketHits, ...geoHits, ...impactHits])
  ).slice(0, 10);

  return {
    domain,
    keywords,
    globalSignificance,
    criticalOverride,
  };
}

function buildClusterSlug(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 4);
  return `cluster-live-${words.join('-') || 'development'}`;
}

/**
 * Converts a live, sanitized RSS/Atom item from an allowlisted official or global wire
 * into a compliant Direct Verified Wire Guardian Angel CentralPoolEvent.
 * Emits ZERO canned "positive/negative consequences" prose — strictly verified facts,
 * source URL, active market direction metrics, and matched basket tags.
 */
export function buildDirectWireEvent(
  item: ParsedFeedItem,
  spec: FeedProviderSpec,
  sequenceIndex: number,
  options?: {
    marketRegime?: MarketRegimeSnapshot;
    matchedBasketTags?: string[];
  }
): CentralPoolEvent {
  const classification = classifyFeedItem(item.title, item.summary, spec);
  const safePublishedAt =
    item.publishedAt && !Number.isNaN(new Date(item.publishedAt).getTime())
      ? item.publishedAt
      : '1970-01-01T00:00:00.000Z';
  const dateMissing = Boolean(item.dateMissing || !item.publishedAt);
  const effectiveSignificance = dateMissing
    ? Math.min(60, classification.globalSignificance)
    : classification.globalSignificance;
  const effectiveCriticalOverride = dateMissing ? false : classification.criticalOverride;
  const dateKey = safePublishedAt.slice(0, 10);
  const compactDate = dateKey.replace(/-/g, '');
  const hashStub = Math.abs(
    item.title.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
  )
    .toString(36)
    .slice(0, 5)
    .toUpperCase();

  const matchedBasketTags =
    options?.matchedBasketTags && options.matchedBasketTags.length > 0
      ? options.matchedBasketTags
      : Array.from(
          new Set([
            classification.domain,
            ...classification.keywords.slice(0, 6),
          ])
        );

  const sections = buildDirectVerifiedWireFallback({
    headline: item.title,
    summary: item.summary && item.summary !== item.title ? item.summary : undefined,
    sourceName: spec.name,
    sourceUrl: item.link ?? null,
    authorityTier: spec.authorityTier,
    publishedAt: safePublishedAt,
    domain: classification.domain,
    region: spec.regionHint,
    matchedBasketTags,
    marketRegime: options?.marketRegime ?? deriveMarketRegimeSnapshot(null),
    globalSignificance: effectiveSignificance,
  });

  const draft: CentralPoolEvent = {
    id: `evt-wire-${spec.id}-${compactDate}-${hashStub}`,
    accessionCode: `GA-${compactDate}-${spec.id.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase()}${hashStub.slice(0, 2)}${sequenceIndex + 1}`,
    clusterId: buildClusterSlug(item.title),
    headline: item.title,
    domain: classification.domain,
    region: spec.regionHint,
    timestamp: safePublishedAt,
    dateKey,
    verificationLevel:
      spec.authorityTier === 'Primary Official'
        ? VerificationLevel.PRIMARY_OFFICIAL
        : VerificationLevel.DEVELOPING,
    sources: [
      {
        title: item.title,
        publisher: spec.name,
        url: item.link,
        tier: spec.authorityTier,
        publishedAt: safePublishedAt,
      },
    ],
    deduplicatedCount: 1,
    globalSignificance: effectiveSignificance,
    criticalOverride: effectiveCriticalOverride,
    keywords:
      classification.keywords.length > 0
        ? classification.keywords
        : [spec.regionHint.toLowerCase()],
    connectedEventIds: [],
    updates: [
      {
        id: `upd-${spec.id}-${hashStub}`,
        timestamp: safePublishedAt,
        deltaType: 'new_filing',
        previousSeverity: null,
        newSeverity: effectiveSignificance,
        sourceId: spec.id,
        summary: `Ingested directly from ${spec.name} (${spec.authorityTier}) during live Phase 02 collection.`,
      },
    ],
    origin: 'live-sweep',
    processingTier: 'Direct Verified Wire',
    sourceProviderIds: [spec.id],
    sections,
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
