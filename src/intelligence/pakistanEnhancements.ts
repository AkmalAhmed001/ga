import { FeedSpec } from '../config/feeds';
import { ParsedFeedItem, sanitizeFeedText, sanitizeHttpUrl } from './rssParser';
import { CentralPoolEvent, IntelligenceDomain, MarketRegimeSnapshot, SourceAuthorityTier, VerificationLevel } from './types';
import { buildDirectVerifiedWireFallback, inferEventCoordinates } from './engine';

export const PK_FEEDS: FeedSpec[] = [
  // Pakistan Official Sources
  {
    id: 'sbp-rss',
    name: 'State Bank of Pakistan',
    url: 'https://www.sbp.org.pk/rss.xml',
    category: 'official',
    authorityTier: 1,
    domain: 'rates',
    region: 'pk',
    format: 'rss',
    schedule: 'realtime',
    parser: 'parseSBP',
    weight: 1.3,
    enabled: true,
  },
  {
    id: 'fbr-rss',
    name: 'Federal Board of Revenue',
    url: 'https://www.fbr.gov.pk/rss.xml',
    category: 'official',
    authorityTier: 1,
    domain: 'regulatory',
    region: 'pk',
    format: 'rss',
    schedule: 'daily',
    parser: 'parseGenericRSS',
    weight: 1.3,
    enabled: true,
  },
  {
    id: 'ogra-rss',
    name: 'OGRA Pakistan',
    url: 'https://www.ogra.org.pk/rss.xml',
    category: 'official',
    authorityTier: 1,
    domain: 'commodities',
    region: 'pk',
    format: 'rss',
    schedule: 'daily',
    parser: 'parseOGRA',
    weight: 1.4,
    enabled: true,
  },
  {
    id: 'psx-rss',
    name: 'Pakistan Stock Exchange',
    url: 'https://www.psx.com.pk/rss.xml',
    category: 'official',
    authorityTier: 1,
    domain: 'equities',
    region: 'pk',
    format: 'rss',
    schedule: 'realtime',
    parser: 'parsePSX',
    weight: 1.2,
    enabled: true,
  },
  {
    id: 'sep-rss',
    name: 'SECP Pakistan',
    url: 'https://www.secp.gov.pk/rss.xml',
    category: 'official',
    authorityTier: 1,
    domain: 'regulatory',
    region: 'pk',
    format: 'rss',
    schedule: 'daily',
    parser: 'parseGenericRSS',
    weight: 1.1,
    enabled: true,
  },
];

// Pakistan-specific OGRA parser for diesel/petrol price notifications
export function parseOGRA(xml: string): ParsedFeedItem[] {
  const items: ParsedFeedItem[] = [];
  const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match;

  while ((match = itemRegex.exec(xml)) !== null) {
    const content = match[1];
    const rawTitle = extractTag(content, 'title');
    const rawLink = extractTag(content, 'link');
    const rawDesc = extractTag(content, 'description') || extractTag(content, 'summary');
    const rawPubDate = extractTag(content, 'pubDate') || extractTag(content, 'published');

    const title = rawTitle ? sanitizeFeedText(rawTitle, 220) : '';
    const link = rawLink ? sanitizeHttpUrl(rawLink) : undefined;
    const summary = rawDesc ? sanitizeFeedText(rawDesc, 460) : '';

    if (!title || !link) continue;

    const parsedDate = rawPubDate ? new Date(sanitizeFeedText(rawPubDate, 64)) : null;
    const dateValid = parsedDate !== null && !Number.isNaN(parsedDate.getTime());
    const publishedAt = dateValid ? parsedDate.toISOString() : '';

    // Filter for OGRA price notifications using word boundaries (never matches "programme")
    const combined = `${title} ${summary}`;
    const isPriceNotification = /\b(diesel|petrol|hsg|mogas|lng|price|tariff|revision|notification)\b/i.test(combined);

    if (isPriceNotification || /\bogra\b/i.test(combined)) {
      items.push({
        title,
        link,
        summary,
        publishedAt,
        ...(dateValid ? {} : { dateMissing: true }),
      });
    }
  }

  return items;
}

function extractTag(content: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = content.match(regex);
  return match ? match[1].trim() : null;
}

// Pakistan KSE-100 sector indices mapping
export const KSE100_SECTORS = {
  'commercial-banks': ['HBL', 'UBL', 'MCB', 'BAFL', 'JSBL', 'SILK', 'SMBL', 'FABL', 'MEBL', 'NBP'],
  'cement': ['DGKC', 'LUCK', 'MLCF', 'KOHC', 'CHCC', 'PIOC', 'FCCL', 'BWCL', 'FLYNG', 'AICL'],
  'oil-gas-exploration': ['OGDC', 'PPL', 'MARI', 'POL'],
  'oil-gas-marketing': ['PSO', 'SHEL', 'BYCO', 'HASCOL'],
  'fertilizer': ['EFERT', 'FFC', 'FATIMA', 'AGL'],
  'power': ['HUBC', 'KAPCO', 'NCPL', 'GGL', 'PRL'],
  'textile': ['NML', 'ILP', 'GMT', 'BWM'],
  'automobile': ['PSMC', 'HCAR', 'INDU', 'MTL', 'AGHA'],
  'pharma': ['SEARL', 'HINOON', 'ABOT', 'GLAXO'],
  'chemical': ['ICI', 'SITC', 'DCL', 'ENGRO'],
  'engineering': ['MUGHAL', 'ASTL', 'HINOON'],
  'food': ['UNITY', 'NATIONAL', 'SHEZAN'],
  'technology': ['SYSTEMS', 'TRG', 'AVN', 'NETSOL'],
  'insurance': ['EFU', 'IGI', 'JUBILEE', 'PREMIER'],
  'transport': ['PNSC', 'PIA', 'PAKAR'],
  'paper-board': ['PACKAGES', 'CENTURY', 'MERIT'],
  'glass-ceramics': ['GHGL', 'TGL', 'BALOCH'],
  'leather': ['BATA', 'SERVICE', 'LEATHER'],
  'jute': ['JUTE', 'THALL'],
  'vanaspati': ['SHEZAN', 'PUNJAB'],
  'sugar': ['JDWS', 'SHAHMUR', 'CHASHMA'],
  'woolen': ['SAIF', 'KOHC'],
};

export function getKSE100Sector(symbol: string): string | null {
  for (const [sector, symbols] of Object.entries(KSE100_SECTORS)) {
    if (symbols.includes(symbol)) return sector;
  }
  return null;
}

// SBP Policy Rate History tracking
export interface SBPRateHistory {
  date: string;
  policyRate: number;
  change: number; // bps change from previous
  meetingType: 'MPC' | 'Emergency' | 'Unscheduled';
  sourceUrl: string;
}

export async function fetchSBPRateHistory(): Promise<SBPRateHistory[]> {
  // In production, fetch from SBP website or API
  // For now, return empty array - implement when SBP provides structured data
  return [];
}

// OGRA Price Parser - builds event from OGRA notification
export function buildOGRAEvent(
  item: ParsedFeedItem,
  marketRegime?: MarketRegimeSnapshot
): CentralPoolEvent | null {
  const title = sanitizeFeedText(item.title, 220);
  const lowerTitle = title.toLowerCase();

  // Determine fuel type
  let fuelType = 'fuel';
  if (/\b(diesel|hsg)\b/i.test(lowerTitle)) fuelType = 'diesel';
  else if (/\b(petrol|mogas)\b/i.test(lowerTitle)) fuelType = 'petrol';
  else if (/\blng\b/i.test(lowerTitle)) fuelType = 'lng';

  // Determine direction without false positives on "up to Rs 5" inside a price cut headline
  const isDecrease = /\b(decreas(?:e|ed|es|ing)|cut(?:s|ting)?|slash(?:ed|es|ing)?|lower(?:ed|s|ing)?|downward|revis\w*\s+down(?:ward)?|reduc(?:e|ed|es|ing|tion))\b/i.test(lowerTitle);
  const isIncrease =
    !isDecrease &&
    /\b(increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|hik(?:e|ed|es|ing)|upward|revis\w*\s+up(?:ward)?)\b/i.test(lowerTitle);

  // Extract price change if mentioned
  const priceMatch =
    title.match(/(?:rs\.?|pkr)\s*(\d+(?:\.\d+)?)/i) ??
    title.match(/(\d+(?:\.\d+)?)\s*(?:rs\.?|pkr|rupees?)/i);
  const priceChange = priceMatch ? parseFloat(priceMatch[1]) : null;

  const safePublishedAt =
    item.publishedAt && !Number.isNaN(new Date(item.publishedAt).getTime())
      ? item.publishedAt
      : '1970-01-01T00:00:00.000Z';
  const dateKey = safePublishedAt.slice(0, 10);
  const compactDate = dateKey.replace(/-/g, '');
  const hashStub = Math.abs(
    title.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
  )
    .toString(36)
    .slice(0, 5)
    .toUpperCase();

  const safeLink = sanitizeHttpUrl(item.link);
  const safeSummary = item.summary ? sanitizeFeedText(item.summary, 460) : '';

  const sections = buildDirectVerifiedWireFallback({
    headline: title,
    summary: safeSummary && safeSummary !== title ? safeSummary : undefined,
    sourceName: 'OGRA Pakistan',
    sourceUrl: safeLink ?? null,
    authorityTier: 'Primary Official',
    publishedAt: safePublishedAt,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Pakistan · OGRA',
    matchedBasketTags: ['pk_commodities', 'pk_logistics', fuelType],
    marketRegime: marketRegime ?? { regime_tag: 'NEUTRAL_RANGE' } as MarketRegimeSnapshot,
    globalSignificance: fuelType === 'diesel' ? 78 : 65, // Diesel is high impact for logistics
  });

  const event: CentralPoolEvent = {
    id: `evt-ogra-${compactDate}-${hashStub}`,
    accessionCode: `GA-${compactDate}-OGRA${hashStub.slice(0, 2)}`,
    clusterId: `cluster-pk-ogra-${fuelType}`,
    headline: title,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Pakistan · OGRA',
    timestamp: safePublishedAt,
    dateKey,
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    sources: [{
      title,
      publisher: 'OGRA Pakistan',
      url: safeLink,
      tier: 'Primary Official' as SourceAuthorityTier,
      publishedAt: safePublishedAt,
    }],
    deduplicatedCount: 1,
    globalSignificance: fuelType === 'diesel' ? 78 : 65,
    criticalOverride: false,
    keywords: ['ogra', fuelType, 'pakistan', 'price', 'tariff'],
    connectedEventIds: [],
    updates: [{
      id: `upd-ogra-${hashStub}`,
      timestamp: safePublishedAt,
      deltaType: 'new_filing',
      previousSeverity: null,
      newSeverity: fuelType === 'diesel' ? 78 : 65,
      sourceId: 'ogra-rss',
      summary: `OGRA ${isIncrease ? 'raised' : isDecrease ? 'cut' : 'revised'} ${fuelType} price${priceChange ? ` by PKR ${priceChange}` : ''}.`,
    }],
    origin: 'live-sweep',
    processingTier: 'Direct Verified Wire',
    sourceProviderIds: ['ogra-rss'],
    sections,
  };

  const coords = inferEventCoordinates(event);
  return {
    ...event,
    canonicalDomain: coords.canonicalDomain,
    eventClass: coords.eventClass,
    crossDomainContagion: coords.crossDomainContagion,
    entities: coords.entities,
  };
}