import { parseOGRA as parseOgraPakistan } from '../intelligence/pakistanEnhancements';
import { parseRssOrAtomXml, ParsedFeedItem } from '../intelligence/rssParser';

export interface FeedSpec {
  id: string;
  name: string;
  category: 'official' | 'wire' | 'market' | 'specialist';
  authorityTier: 1 | 2 | 3;
  domain: 'rates' | 'fx' | 'equities' | 'credit' | 'commodities' | 'crypto' | 'geopolitics' | 'shipping' | 'trade' | 'regulatory';
  region: string;
  url: string;
  format: 'rss' | 'atom' | 'json' | 'html';
  schedule: 'realtime' | '5m' | '15m' | 'hourly' | 'daily';
  parser: string;
  filters?: string[];
  weight: number;
  enabled: boolean;
}

export const TIER1_FEEDS: FeedSpec[] = [
  // Live-verified HTTPS official feeds
  { id: 'fed-rss', name: 'Federal Reserve', category: 'official', authorityTier: 1, domain: 'rates', region: 'us', url: 'https://www.federalreserve.gov/feeds/press_all.xml', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.5, enabled: true },
  { id: 'ecb-rss', name: 'ECB', category: 'official', authorityTier: 1, domain: 'rates', region: 'eu', url: 'https://www.ecb.europa.eu/rss/press.html', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.5, enabled: true },
  { id: 'boe-rss', name: 'Bank of England', category: 'official', authorityTier: 1, domain: 'rates', region: 'uk', url: 'https://www.bankofengland.co.uk/rss/news', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.4, enabled: true },
  { id: 'sec-edgar-8k', name: 'SEC 8-K Filings', category: 'official', authorityTier: 1, domain: 'equities', region: 'us', url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&output=atom', format: 'atom', schedule: '5m', parser: 'parseSEC8K', filters: ['material', 'impairment', 'bankruptcy', 'acquisition', 'export control', 'sanctions'], weight: 1.8, enabled: true },
  { id: 'bis-rss', name: 'BIS', category: 'official', authorityTier: 1, domain: 'regulatory', region: 'global', url: 'https://www.bis.org/doclist/all_pressrels.rss', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.3, enabled: true },
  { id: 'un-rss', name: 'UN News', category: 'official', authorityTier: 1, domain: 'geopolitics', region: 'global', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.2, enabled: true },
  { id: 'eia-rss', name: 'US EIA Today in Energy', category: 'official', authorityTier: 1, domain: 'commodities', region: 'us', url: 'https://www.eia.gov/rss/todayinenergy.xml', format: 'rss', schedule: 'daily', parser: 'parseEIA', weight: 1.5, enabled: true },

  // Disabled until verified live HTTPS RSS endpoints are available (prevents false circuit-open alerts)
  { id: 'boj-rss', name: 'Bank of Japan', category: 'official', authorityTier: 1, domain: 'rates', region: 'jp', url: 'https://www.boj.or.jp/en/announcements/release_2024.htm', format: 'html', schedule: 'realtime', parser: 'parseBOJ', weight: 1.5, enabled: false },
  { id: 'pbc-rss', name: 'PBOC', category: 'official', authorityTier: 1, domain: 'rates', region: 'cn', url: 'https://www.pbc.gov.cn/rss.xml', format: 'rss', schedule: 'daily', parser: 'parsePBOC', weight: 1.2, enabled: false },
  { id: 'sbp-rss', name: 'State Bank of Pakistan', category: 'official', authorityTier: 1, domain: 'rates', region: 'pk', url: 'https://www.sbp.org.pk/rss.xml', format: 'rss', schedule: 'realtime', parser: 'parseSBP', weight: 1.3, enabled: false },
  { id: 'fbr-rss', name: 'Federal Board of Revenue', category: 'official', authorityTier: 1, domain: 'regulatory', region: 'pk', url: 'https://www.fbr.gov.pk/rss.xml', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.3, enabled: false },
  { id: 'ogra-rss', name: 'OGRA Pakistan', category: 'official', authorityTier: 1, domain: 'commodities', region: 'pk', url: 'https://www.ogra.org.pk/rss.xml', format: 'rss', schedule: 'daily', parser: 'parseOGRA', weight: 1.4, enabled: false },
  { id: 'psx-rss', name: 'Pakistan Stock Exchange', category: 'official', authorityTier: 1, domain: 'equities', region: 'pk', url: 'https://www.psx.com.pk/rss.xml', format: 'rss', schedule: 'realtime', parser: 'parsePSX', weight: 1.2, enabled: false },
  { id: 'secp-rss', name: 'SECP Pakistan', category: 'official', authorityTier: 1, domain: 'regulatory', region: 'pk', url: 'https://www.secp.gov.pk/rss.xml', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.1, enabled: false },
  { id: 'cftc-cot', name: 'CFTC Commitments of Traders', category: 'official', authorityTier: 1, domain: 'commodities', region: 'us', url: 'https://www.cftc.gov/dea/futures/deacot.htm', format: 'html', schedule: 'daily', parser: 'parseCFTC', weight: 1.4, enabled: false },
  { id: 'imf-rss', name: 'IMF', category: 'official', authorityTier: 1, domain: 'rates', region: 'global', url: 'https://www.imf.org/en/News/All/RSS', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.3, enabled: false },
  { id: 'worldbank-rss', name: 'World Bank', category: 'official', authorityTier: 1, domain: 'rates', region: 'global', url: 'https://www.worldbank.org/en/news/rss', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.1, enabled: false },
  { id: 'wto-rss', name: 'WTO', category: 'official', authorityTier: 1, domain: 'trade', region: 'global', url: 'https://www.wto.org/english/news_e/news_e_rss.xml', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.2, enabled: false },
];

export const TIER2_FEEDS: FeedSpec[] = [
  // Live-verified HTTPS global, US market, energy, shipping & Pakistan wires
  { id: 'bloomberg-markets', name: 'Bloomberg Markets', category: 'wire', authorityTier: 2, domain: 'equities', region: 'global', url: 'https://feeds.bloomberg.com/markets/news.rss', format: 'rss', schedule: 'realtime', parser: 'parseBloomberg', weight: 1.3, enabled: true },
  { id: 'ft-markets', name: 'Financial Times Markets', category: 'wire', authorityTier: 2, domain: 'equities', region: 'global', url: 'https://www.ft.com/markets?format=rss', format: 'rss', schedule: 'realtime', parser: 'parseFT', weight: 1.2, enabled: true },
  { id: 'cnbc-markets', name: 'CNBC Economy & Markets', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.25, enabled: true },
  { id: 'cnbc-top', name: 'CNBC Top News', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.15, enabled: true },
  { id: 'marketwatch-top', name: 'MarketWatch Top Stories', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.2, enabled: true },
  { id: 'oilprice-main', name: 'OilPrice Energy & Commodities', category: 'wire', authorityTier: 2, domain: 'commodities', region: 'global', url: 'https://oilprice.com/rss/main', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.3, enabled: true },
  { id: 'bbc-world', name: 'BBC World', category: 'wire', authorityTier: 2, domain: 'geopolitics', region: 'global', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'aljazeera', name: 'Al Jazeera', category: 'wire', authorityTier: 2, domain: 'geopolitics', region: 'me', url: 'https://www.aljazeera.com/xml/rss/all.xml', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'dawn-pakistan', name: 'Dawn Pakistan', category: 'wire', authorityTier: 2, domain: 'geopolitics', region: 'pk', url: 'https://www.dawn.com/feeds/pakistan', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.2, enabled: true },
  { id: 'dawn-business', name: 'Dawn Business', category: 'wire', authorityTier: 2, domain: 'commodities', region: 'pk', url: 'https://www.dawn.com/feeds/business', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.2, enabled: true },
  { id: 'brecorder', name: 'Business Recorder', category: 'wire', authorityTier: 2, domain: 'commodities', region: 'pk', url: 'https://www.brecorder.com/feeds/latest-news', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.2, enabled: true },
  { id: 'tribune-business', name: 'Express Tribune Business', category: 'wire', authorityTier: 2, domain: 'equities', region: 'pk', url: 'https://tribune.com.pk/feed/business', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'govuk-atom', name: 'GOV.UK / FCDO', category: 'wire', authorityTier: 2, domain: 'trade', region: 'uk', url: 'https://www.gov.uk/search/news-and-communications.atom', format: 'atom', schedule: 'realtime', parser: 'parseGOVUK', weight: 1.2, enabled: true },
  { id: 'arab-news', name: 'Arab News', category: 'wire', authorityTier: 2, domain: 'geopolitics', region: 'me', url: 'https://www.arabnews.com/rss.xml', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.0, enabled: true },
  { id: 'gcaptain', name: 'gCaptain Maritime', category: 'wire', authorityTier: 2, domain: 'shipping', region: 'global', url: 'https://gcaptain.com/feed/', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.2, enabled: true },

  // Single-stock, earnings, AI/semis, banks, and commodity/FX real-time wires (all live-verified HTTP 200)
  { id: 'yahoo-us-megacaps', name: 'Yahoo Finance US Mega-Caps & Semis (NVDA/MSFT/AVGO/TSM/JPM/LMT)', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=NVDA,MSFT,AVGO,TSM,JPM,LMT&region=US&lang=en-US', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.15, enabled: true },
  { id: 'yahoo-commodities-fx', name: 'Yahoo Finance Commodities, Rates & FX (GLD/USO/CPER/UUP/TLT/KRE/ASML/AMD/RTX)', category: 'wire', authorityTier: 2, domain: 'commodities', region: 'us', url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GLD,USO,CPER,UUP,TLT,KRE,ASML,AMD,RTX&region=US&lang=en-US', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'mw-marketpulse', name: 'MarketWatch MarketPulse', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://feeds.content.dowjones.io/public/rss/mw_marketpulse', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'cnbc-tech', name: 'CNBC Tech & AI', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19854910', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.05, enabled: true },
  { id: 'cnbc-earnings', name: 'CNBC Corporate Earnings', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839135', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.1, enabled: true },
  { id: 'cnbc-finance', name: 'CNBC Finance & Wall Street Banks', category: 'wire', authorityTier: 2, domain: 'credit', region: 'us', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664', format: 'rss', schedule: 'realtime', parser: 'parseGenericRSS', weight: 1.05, enabled: true },

  // Disabled paywalled/dead feeds kept for reference
  { id: 'reuters-markets', name: 'Reuters Markets', category: 'wire', authorityTier: 2, domain: 'equities', region: 'global', url: 'https://feeds.reuters.com/reuters/businessNews', format: 'rss', schedule: 'realtime', parser: 'parseReuters', weight: 1.2, enabled: false },
  { id: 'wsj-markets', name: 'WSJ Markets', category: 'wire', authorityTier: 2, domain: 'equities', region: 'us', url: 'https://feeds.wsj.com/wsj/marketspulse', format: 'rss', schedule: 'realtime', parser: 'parseWSJ', weight: 1.2, enabled: false },
  { id: 'lloyds-list', name: "Lloyd's List", category: 'wire', authorityTier: 2, domain: 'shipping', region: 'global', url: 'https://www.lloydslist.com/rss', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.3, enabled: false },
];

export const TIER3_FEEDS: FeedSpec[] = [
  { id: 'frankfurter-fx', name: 'Frankfurter FX', category: 'market', authorityTier: 3, domain: 'fx', region: 'global', url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,CHF,CNY,PKR,INR,AED,SAR', format: 'json', schedule: '5m', parser: 'parseFrankfurterFX', weight: 1.0, enabled: true },
  { id: 'coingecko-crypto', name: 'CoinGecko', category: 'market', authorityTier: 3, domain: 'crypto', region: 'global', url: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,uniswap,aave,usd-coin,tether&vs_currencies=usd&include_24hr_change=true&include_market_cap=true&include_last_updated_at=true', format: 'json', schedule: '5m', parser: 'parseCoinGecko', weight: 1.0, enabled: true },
  { id: 'coinbase-spot', name: 'Coinbase Spot', category: 'market', authorityTier: 3, domain: 'crypto', region: 'us', url: 'https://api.coinbase.com/v2/exchange-rates?currency=USD', format: 'json', schedule: '5m', parser: 'parseCoinbase', weight: 1.0, enabled: true },
  { id: 'fear-greed', name: 'Fear & Greed', category: 'market', authorityTier: 3, domain: 'crypto', region: 'global', url: 'https://api.alternative.me/fng/?limit=7', format: 'json', schedule: 'daily', parser: 'parseFearGreed', weight: 0.8, enabled: true },
  { id: 'alpha-vantage-equities', name: 'Alpha Vantage Equities', category: 'market', authorityTier: 3, domain: 'equities', region: 'us', url: 'https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=NVDA,TSM,AMD,MSFT,AAPL,GOOGL,AMZN,INTC,ASML,AVGO', format: 'json', schedule: '15m', parser: 'parseAlphaVantage', weight: 1.0, enabled: false },
  { id: 'quandl-commodities', name: 'Nasdaq Data Link Commodities', category: 'market', authorityTier: 3, domain: 'commodities', region: 'global', url: 'https://data.nasdaq.com/api/v3/datasets/CHRIS/CME_CL1.json', format: 'json', schedule: 'daily', parser: 'parseQuandl', weight: 1.1, enabled: false },
];

export const TIER4_FEEDS: FeedSpec[] = [
  { id: 'kpler', name: 'Kpler', category: 'specialist', authorityTier: 2, domain: 'commodities', region: 'global', url: 'https://api.kpler.com/v1/rss', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.3, enabled: false },
  { id: 'vortexa', name: 'Vortexa', category: 'specialist', authorityTier: 2, domain: 'shipping', region: 'global', url: 'https://api.vortexa.com/rss', format: 'rss', schedule: 'daily', parser: 'parseGenericRSS', weight: 1.3, enabled: false },
];

export const ALL_FEEDS = [...TIER1_FEEDS, ...TIER2_FEEDS, ...TIER3_FEEDS, ...TIER4_FEEDS].filter((f) => f.enabled);

export function getFeedsByDomain(domain: FeedSpec['domain']): FeedSpec[] {
  return ALL_FEEDS.filter((f) => f.domain === domain);
}

export function getFeedsByRegion(region: FeedSpec['region']): FeedSpec[] {
  return ALL_FEEDS.filter((f) => f.region === region || f.region === 'global');
}

export function getFeedsByTier(tier: 1 | 2 | 3): FeedSpec[] {
  const tiers = { 1: TIER1_FEEDS, 2: TIER2_FEEDS, 3: TIER3_FEEDS };
  return tiers[tier].filter((f) => f.enabled);
}

const HIGH_VOLUME_FEED_IDS = new Set([
  'bloomberg-markets',
  'ft-markets',
  'cnbc-markets',
  'cnbc-top',
  'cnbc-tech',
  'cnbc-earnings',
  'cnbc-finance',
  'marketwatch-top',
  'mw-marketpulse',
  'sec-edgar-8k',
  'yahoo-us-megacaps',
  'yahoo-commodities-fx',
  'dawn-business',
  'brecorder',
]);

/**
 * Dynamically scales per-sweep ingestion caps by feed volume/cadence so busy macro days
 * (FOMC + CPI + mega-cap earnings) never drop stories #3–#6 before Gate-1 SHA-256 dedup.
 */
export function getFeedMaxItemsPerSweep(feed: Pick<FeedSpec, 'id' | 'schedule' | 'authorityTier'>): number {
  if (HIGH_VOLUME_FEED_IDS.has(feed.id)) return 6;
  if (feed.authorityTier === 1) return 4;
  if (feed.schedule === 'realtime' || feed.schedule === '5m') return 4;
  return 3;
}

export const PARSER_REGISTRY: Record<string, (xml: string, feed: FeedSpec) => ParsedFeedItem[]> = {
  parseGenericRSS: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseBOJ: (xml: string) => parseRssOrAtomXml(xml, 22),
  parsePBOC: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseSBP: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseSEC8K: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseCFTC: () => [],
  parseReuters: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseBloomberg: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseFT: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseWSJ: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseGOVUK: (xml: string) => parseRssOrAtomXml(xml, 22),
  parsePSX: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseEIA: (xml: string) => parseRssOrAtomXml(xml, 22),
  parseFrankfurterFX: () => [],
  parseCoinGecko: () => [],
  parseCoinbase: () => [],
  parseFearGreed: () => [],
  parseOGRA: (xml: string) => parseOgraPakistan(xml),
};