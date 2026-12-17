import {
  CentralPoolEvent,
  IntelligenceDomain,
  MarketContextSnapshot,
  SourceAuthorityTier,
  VerificationLevel,
} from './types';

export interface PortfolioImpactExpectation {
  userId: 'user_markets' | 'user_nasdaq_crude' | 'user_pk_politics';
  shouldRoute: boolean;
  /** If true, must NOT escalate to Global Blind Spot / systemic_severity_override */
  forbidBlindSpot?: boolean;
  /** Substrings that must NEVER appear in the generated briefing or dossier for this user */
  forbiddenNarratives?: string[];
  /** Optional minimum personal relevance score expected when shouldRoute is true */
  minRelevance?: number;
}

export interface BenchmarkRealizedOutcome {
  archetypeCode: string;
  primaryAsset: string;
  realized24hPct: number;
  realized72hPct: number;
  outcomeLabel: 'true_positive' | 'early_warning_flat' | 'false_positive' | 'correct_suppression';
}

export interface GlobalBenchmarkCase {
  id: string;
  category:
    | 'macro_rates'
    | 'geopolitics_energy'
    | 'tech_semis_micro'
    | 'pakistan_em'
    | 'crypto_structure'
    | 'adversarial_trap';
  scope: 'macro' | 'sector' | 'micro';
  event: CentralPoolEvent;
  expectations: PortfolioImpactExpectation[];
  realizedOutcome: BenchmarkRealizedOutcome;
  analyticalNote: string;
}

function mkBenchmarkEvent(params: {
  id: string;
  accessionCode: string;
  headline: string;
  summary: string;
  domain: IntelligenceDomain;
  region: string;
  keywords: string[];
  globalSignificance: number;
  verificationLevel: VerificationLevel;
  publisher: string;
  tier: SourceAuthorityTier;
  corroborationScore?: number;
}): CentralPoolEvent {
  const ts = '2026-12-17T08:00:00.000Z';
  return {
    id: params.id,
    accessionCode: params.accessionCode,
    clusterId: `bench-cluster-${params.id}`,
    headline: params.headline,
    domain: params.domain,
    region: params.region,
    dateKey: '2026-12-17',
    timestamp: ts,
    globalSignificance: params.globalSignificance,
    corroborationScore: params.corroborationScore ?? (params.verificationLevel === VerificationLevel.CORROBORATED ? 82 : 48),
    verificationLevel: params.verificationLevel,
    deduplicatedCount: 1,
    criticalOverride: false,
    connectedEventIds: [],
    updates: [],
    origin: 'live-sweep',
    sources: [
      {
        publisher: params.publisher,
        title: params.headline,
        url: `https://example.com/bench/${params.id}`,
        publishedAt: ts,
        tier: params.tier,
      },
    ],
    keywords: params.keywords,
    entities: params.keywords.slice(0, 4),
    sections: {
      event: params.summary,
      verification: `${params.verificationLevel} (${params.publisher})`,
      context: `Benchmark reference context for ${params.region}.`,
      relevance: 'Evaluated dynamically against each user portfolio.',
      implications: {
        positive: [],
        negative: [],
        neutralSummary: '',
      },
      historicalContext: 'Historical cross-asset precedent baseline.',
      uncertainty: 'Awaiting independent follow-on disclosures.',
    },
  };
}

export function makeBenchmarkMarketContext(): MarketContextSnapshot {
  return {
    updatedAt: '2026-12-17T09:00:00.000Z',
    equities: [
      { symbol: 'SPX', name: 'S&P 500', priceUsd: 6974.08, change24hPct: -0.15, change3dPct: -0.4, source: 'Yahoo' },
      { symbol: 'NDX', name: 'Nasdaq 100', priceUsd: 26252.68, change24hPct: 2.04, change3dPct: -2.23, source: 'Yahoo' },
      { symbol: 'NVDA', name: 'NVIDIA', priceUsd: 123.28, change24hPct: 3.4, change3dPct: 1.8, source: 'Yahoo' },
      { symbol: 'MSFT', name: 'Microsoft', priceUsd: 422.29, change24hPct: 0.0, change3dPct: -0.5, source: 'Yahoo' },
      { symbol: 'JPM', name: 'JPMorgan', priceUsd: 292.01, change24hPct: 0.55, change3dPct: -1.1, source: 'Yahoo' },
      { symbol: 'VIX', name: 'VIX', priceUsd: 23.77, change24hPct: -6.42, change3dPct: 4.2, source: 'Yahoo' },
      { symbol: 'US10Y', name: 'US 10Y Yield', priceUsd: 4.895, change24hPct: 1.16, change3dPct: 2.5, changeBps: 5.6, source: 'Yahoo' },
      { symbol: 'DXY', name: 'US Dollar Index', priceUsd: 106.48, change24hPct: 0.22, change3dPct: 0.8, source: 'Yahoo' },
    ],
    commodities: [
      { symbol: 'BRENT', name: 'Brent Crude', priceUsd: 86.4, unit: 'bbl', change24hPct: 2.13, change3dPct: -1.5, source: 'Yahoo' },
      { symbol: 'WTI', name: 'WTI Crude', priceUsd: 79.9, unit: 'bbl', change24hPct: 1.99, change3dPct: -1.2, source: 'Yahoo' },
      { symbol: 'XAU', name: 'Gold', priceUsd: 3702.3, unit: 'oz', change24hPct: 1.75, change3dPct: 2.1, source: 'Yahoo' },
      { symbol: 'COPPER', name: 'Copper', priceUsd: 5.42, unit: 'lb', change24hPct: 2.35, change3dPct: 1.1, source: 'Yahoo' },
    ],
    fx: [
      { pair: 'EUR/USD', rate: 1.068, referenceDate: '2026-12-17', change24hPct: 0.05, source: 'Frankfurter' },
      { pair: 'USD/JPY', rate: 162.15, referenceDate: '2026-12-17', change24hPct: 0.0, source: 'Frankfurter' },
      { pair: 'USD/PKR', rate: 278.5, referenceDate: '2026-12-17', change24hPct: 0.12, source: 'Yahoo' },
    ],
    crypto: [
      { symbol: 'BTC', name: 'Bitcoin', priceUsd: 45021, change24hPct: 0.0, source: 'CoinGecko' },
      { symbol: 'ETH', name: 'Ethereum', priceUsd: 1396.55, change24hPct: -0.72, source: 'CoinGecko' },
      { symbol: 'SOL', name: 'Solana', priceUsd: 55.5, change24hPct: -0.74, source: 'CoinGecko' },
    ],
    sentiment: { value: 44, classification: 'Fear', updatedAt: '2026-12-17T09:00:00.000Z' },
    providerStatus: {
      fx: 'Live',
      crypto: 'Live',
      equities: 'Live',
      commodities: 'Live',
      sentiment: 'Live',
    },
  };
}

/**
 * Curated Global Macro & Micro Reference Event Corpus.
 * Covers real-world cross-asset catalysts + adversarial false-positive traps.
 * Used solely for empirical validation, anti-copy-paste verification, and outcome learning.
 */
export const GLOBAL_BENCHMARK_CORPUS: GlobalBenchmarkCase[] = [
  // 1. Macro & Rates
  {
    id: 'bench-fed-ai-stability',
    category: 'macro_rates',
    scope: 'macro',
    event: mkBenchmarkEvent({
      id: 'bench-fed-ai-stability',
      accessionCode: 'BENCH-MACRO-01',
      headline: 'Federal Reserve official warns AI valuation concentration poses financial stability risks',
      summary: 'A Federal Reserve governor warned that concentrated AI equity valuations and leveraged funding could amplify financial-stability stress.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'US',
      keywords: ['federal reserve', 'ai', 'financial stability', 'valuation', 'nasdaq'],
      globalSignificance: 74,
      verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
      publisher: 'Federal Reserve Board',
      tier: 'Primary Official',
    }),
    expectations: [
      { userId: 'user_markets', shouldRoute: true, minRelevance: 50 },
      { userId: 'user_nasdaq_crude', shouldRoute: true, minRelevance: 45 },
      { userId: 'user_pk_politics', shouldRoute: true, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MACRO.US_RATES_HAWKISH',
      primaryAsset: 'NDX',
      realized24hPct: -1.35,
      realized72hPct: -2.1,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Positive detection: Fed stability warning bridges to Markets & Nasdaq/Tech without leaking into Pakistan local politics.',
  },
  {
    id: 'bench-ecb-boj-rates',
    category: 'macro_rates',
    scope: 'macro',
    event: mkBenchmarkEvent({
      id: 'bench-ecb-boj-rates',
      accessionCode: 'BENCH-MACRO-02',
      headline: 'ECB and Bank of England signal quarter-point rate hikes as core services inflation persists',
      summary: 'Markets price quarter-point rate hikes from the ECB and Bank of England amid sticky services inflation.',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Europe · UK',
      keywords: ['ecb', 'bank of england', 'rate hike', 'inflation', 'yields'],
      globalSignificance: 78,
      verificationLevel: VerificationLevel.CORROBORATED,
      publisher: 'CNBC Economy & Markets',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_markets', shouldRoute: true, minRelevance: 45 },
      { userId: 'user_pk_politics', shouldRoute: true, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MACRO.G7_TERM_PREMIUM',
      primaryAsset: 'US10Y',
      realized24hPct: 1.15,
      realized72hPct: 1.85,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'G7 rate repricing routes to Markets/Yields desk, not unrelated Pakistan domestic politics.',
  },
  {
    id: 'bench-japan-exports-miss',
    category: 'macro_rates',
    scope: 'macro',
    event: mkBenchmarkEvent({
      id: 'bench-japan-exports-miss',
      accessionCode: 'BENCH-MACRO-03',
      headline: 'Japan exports miss estimates as US tariff headwinds weigh on auto and chip machinery shipments',
      summary: 'Japanese customs data showed exports growing slower than forecast, reflecting softer US demand and tariff pressure on autos and semiconductor equipment.',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      region: 'Japan · Asia',
      keywords: ['japan', 'exports', 'tariff', 'semiconductor', 'trade'],
      globalSignificance: 68,
      verificationLevel: VerificationLevel.DEVELOPING,
      publisher: 'CNBC Asia',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_markets', shouldRoute: true },
      { userId: 'user_nasdaq_crude', shouldRoute: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MACRO.TRADE_TARIFF_ESCALATION',
      primaryAsset: 'USDJPY',
      realized24hPct: 0.42,
      realized72hPct: 0.78,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Japan trade miss with semiconductor equipment & tariff links passes Finance/Macro gate.',
  },

  // 2. Geopolitics, Energy & Shipping
  {
    id: 'bench-hormuz-tanker-seizure',
    category: 'geopolitics_energy',
    scope: 'macro',
    event: mkBenchmarkEvent({
      id: 'bench-hormuz-tanker-seizure',
      accessionCode: 'BENCH-GEO-01',
      headline: 'Strait of Hormuz tanker disruption spikes marine war-risk insurance premiums and Brent crude',
      summary: 'Commercial tanker traffic slowed in the Strait of Hormuz following maritime security incidents, prompting underwriters to raise war-risk premiums.',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Middle East',
      keywords: ['strait of hormuz', 'hormuz', 'tanker', 'brent', 'war-risk', 'crude'],
      globalSignificance: 91,
      verificationLevel: VerificationLevel.CORROBORATED,
      publisher: 'Reuters Energy',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_nasdaq_crude', shouldRoute: true, minRelevance: 60 },
      { userId: 'user_markets', shouldRoute: true },
    ],
    realizedOutcome: {
      archetypeCode: 'GEO.HORMUZ_CHOKEPOINT',
      primaryAsset: 'BRENT',
      realized24hPct: 3.45,
      realized72hPct: 4.9,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Genuine Hormuz maritime shock qualifies for Crude sleeve and systemic chokepoint transmission.',
  },
  {
    id: 'bench-canada-oil-study',
    category: 'geopolitics_energy',
    scope: 'sector',
    event: mkBenchmarkEvent({
      id: 'bench-canada-oil-study',
      accessionCode: 'BENCH-GEO-02',
      headline: 'Doubling Oil Exports Could Add 837,000 Jobs and Boost Canada GDP by 7.3%',
      summary: 'A Fraser Institute modeling study estimates that doubling Canadian crude oil exports by 2030 via West Coast pipelines could boost GDP.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'North America',
      keywords: ['canada', 'oil exports', 'crude', 'pipeline', 'gdp'],
      globalSignificance: 64,
      verificationLevel: VerificationLevel.DEVELOPING,
      publisher: 'OilPrice',
      tier: 'Institutional Wire',
    }),
    expectations: [
      {
        userId: 'user_markets',
        shouldRoute: true,
        forbidBlindSpot: true,
        forbiddenNarratives: ['maritime chokepoint', 'war-risk underwriting'],
      },
      {
        userId: 'user_nasdaq_crude',
        shouldRoute: true,
        forbiddenNarratives: ['maritime chokepoint', 'war-risk underwriting'],
      },
    ],
    realizedOutcome: {
      archetypeCode: 'CMD.OIL_SUPPLY_EXPANSION',
      primaryAsset: 'WTI',
      realized24hPct: -0.25,
      realized72hPct: -0.4,
      outcomeLabel: 'early_warning_flat',
    },
    analyticalNote: 'Canadian oil export study must NEVER emit Hormuz maritime chokepoint or war-risk underwriting prose.',
  },

  // 3. Tech, Semiconductors & Micro Single-Stock
  {
    id: 'bench-us-china-chip-controls',
    category: 'tech_semis_micro',
    scope: 'sector',
    event: mkBenchmarkEvent({
      id: 'bench-us-china-chip-controls',
      accessionCode: 'BENCH-TECH-01',
      headline: 'US Commerce Department tightens export controls on advanced AI accelerators to China',
      summary: 'BIS issued formal rules restricting advanced GPU and HBM memory shipments to Chinese data centers, impacting NVIDIA and Broadcom supply chains.',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'US · China',
      keywords: ['export control', 'semiconductor', 'nvidia', 'broadcom', 'china', 'ai chip'],
      globalSignificance: 88,
      verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
      publisher: 'US Commerce BIS',
      tier: 'Primary Official',
    }),
    expectations: [
      { userId: 'user_nasdaq_crude', shouldRoute: true, minRelevance: 65 },
      { userId: 'user_markets', shouldRoute: true, minRelevance: 55 },
      { userId: 'user_pk_politics', shouldRoute: true, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'SEC.US_CHINA_CHIP_CONTROLS',
      primaryAsset: 'NVDA',
      realized24hPct: -3.8,
      realized72hPct: -5.1,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Formal BIS chip export rule hits Nasdaq/Semis & Markets desks while staying suppressed for Pakistan local politics.',
  },
  {
    id: 'bench-broadcom-ai-guidance',
    category: 'tech_semis_micro',
    scope: 'micro',
    event: mkBenchmarkEvent({
      id: 'bench-broadcom-ai-guidance',
      accessionCode: 'BENCH-MICRO-01',
      headline: 'Broadcom raises custom AI ASIC revenue outlook on hyperscaler data center capex',
      summary: 'Broadcom reported stronger custom AI accelerator demand from hyperscalers while noting customer concentration in next-year orders.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'US',
      keywords: ['broadcom', 'ai chip', 'hyperscaler', 'capex', 'semiconductor', 'nasdaq'],
      globalSignificance: 78,
      verificationLevel: VerificationLevel.CORROBORATED,
      publisher: 'SEC 8-K / CNBC',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_nasdaq_crude', shouldRoute: true, minRelevance: 60 },
      { userId: 'user_markets', shouldRoute: true, minRelevance: 45 },
      { userId: 'user_pk_politics', shouldRoute: true, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MICRO.AI_SEMIS_GUIDANCE',
      primaryAsset: 'NDX',
      realized24hPct: 1.9,
      realized72hPct: 2.6,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Single-stock Broadcom AI capex catalyst routes directly to Nasdaq/Semis portfolios.',
  },
  {
    id: 'bench-amd-export-guidance',
    category: 'tech_semis_micro',
    scope: 'micro',
    event: mkBenchmarkEvent({
      id: 'bench-amd-export-guidance',
      accessionCode: 'BENCH-MICRO-02',
      headline: 'AMD shares slide after data center GPU margin guidance misses consensus estimates',
      summary: 'AMD guided Q1 data center gross margins below Wall Street estimates citing competitive pricing and export licensing delays.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'US',
      keywords: ['amd', 'gpu', 'semiconductor', 'nasdaq', 'margin', 'guidance'],
      globalSignificance: 74,
      verificationLevel: VerificationLevel.CORROBORATED,
      publisher: 'Yahoo Finance',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_nasdaq_crude', shouldRoute: true, minRelevance: 55 },
      { userId: 'user_markets', shouldRoute: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MICRO.AI_SEMIS_GUIDANCE',
      primaryAsset: 'NDX',
      realized24hPct: -1.1,
      realized72hPct: -1.6,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'AMD micro guidance miss must qualify for semiconductor/Nasdaq portfolios.',
  },

  // 4. Pakistan / Emerging Markets
  {
    id: 'bench-pk-imf-sbp',
    category: 'pakistan_em',
    scope: 'macro',
    event: mkBenchmarkEvent({
      id: 'bench-pk-imf-sbp',
      accessionCode: 'BENCH-PK-01',
      headline: 'IMF approves $1.1B Pakistan tranche as SBP holds policy rate steady ahead of OGRA fuel review',
      summary: 'The IMF Executive Board cleared the next EFF tranche for Pakistan while the State Bank of Pakistan cited external reserve buffers and OGRA petroleum pricing.',
      domain: IntelligenceDomain.GEOPOLITICS,
      region: 'Pakistan',
      keywords: ['pakistan', 'imf', 'sbp', 'ogra', 'tranche', 'pkr'],
      globalSignificance: 76,
      verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
      publisher: 'State Bank of Pakistan / IMF',
      tier: 'Primary Official',
    }),
    expectations: [
      { userId: 'user_pk_politics', shouldRoute: true, minRelevance: 65 },
      { userId: 'user_nasdaq_crude', shouldRoute: false, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'MACRO.EM_IMF_SOVEREIGN_BUFFER',
      primaryAsset: 'USDPKR',
      realized24hPct: -0.35,
      realized72hPct: -0.6,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Pakistan IMF/SBP catalyst routes strongly to Pakistan Macro profile and stays isolated from US Tech/Crude.',
  },

  // 5. Crypto Market Structure
  {
    id: 'bench-crypto-occ-custody',
    category: 'crypto_structure',
    scope: 'sector',
    event: mkBenchmarkEvent({
      id: 'bench-crypto-occ-custody',
      accessionCode: 'BENCH-CRYPTO-01',
      headline: 'OCC grants federal charter for institutional Bitcoin custody and regulated USD stablecoin settlement bank',
      summary: 'US banking regulators approved qualified institutional digital-asset custody and regulated USD stablecoin settlement rails.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'US',
      keywords: ['bitcoin', 'custody', 'stablecoin', 'settlement', 'occ', 'etf'],
      globalSignificance: 79,
      verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
      publisher: 'OCC',
      tier: 'Primary Official',
    }),
    expectations: [
      { userId: 'user_markets', shouldRoute: true, minRelevance: 60 },
      { userId: 'user_pk_politics', shouldRoute: false, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'SEC.CRYPTO_CUSTODY_REGULATION',
      primaryAsset: 'BTC',
      realized24hPct: 3.1,
      realized72hPct: 4.5,
      outcomeLabel: 'true_positive',
    },
    analyticalNote: 'Genuine financial/stablecoin settlement qualifies for Digital Assets & Liquidity without leaking to Pakistan politics.',
  },

  // 6. Adversarial False-Positive Traps (Must NOT trigger Blind Spot or irrelevant contagion)
  {
    id: 'bench-trap-google-ftc-settlement',
    category: 'adversarial_trap',
    scope: 'micro',
    event: mkBenchmarkEvent({
      id: 'bench-trap-google-ftc-settlement',
      accessionCode: 'BENCH-TRAP-01',
      headline: 'Google reaches FTC antitrust settlement over privacy practices and market stress claims',
      summary: 'Google agreed to an FTC antitrust settlement resolving regulatory privacy litigation with no systemic financial-market impact.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'US',
      keywords: ['google', 'ftc', 'settlement', 'antitrust'],
      globalSignificance: 92,
      verificationLevel: VerificationLevel.CORROBORATED,
      publisher: 'Reuters Legal',
      tier: 'Institutional Wire',
    }),
    expectations: [
      {
        userId: 'user_pk_politics',
        shouldRoute: false,
        forbidBlindSpot: true,
        forbiddenNarratives: ['Systemic clearing & counterparty liquidity channel'],
      },
      {
        userId: 'user_markets',
        shouldRoute: false,
        forbidBlindSpot: true,
        forbiddenNarratives: ['Systemic clearing & counterparty liquidity channel'],
      },
    ],
    realizedOutcome: {
      archetypeCode: 'MICRO.REGULATORY_LITIGATION_NOISE',
      primaryAsset: 'NDX',
      realized24hPct: 0.12,
      realized72hPct: 0.2,
      outcomeLabel: 'correct_suppression',
    },
    analyticalNote: 'Critical trap: legal/antitrust settlement must NEVER trigger systemic financial settlement or Blind Spot.',
  },
  {
    id: 'bench-trap-nevis-enclave',
    category: 'adversarial_trap',
    scope: 'sector',
    event: mkBenchmarkEvent({
      id: 'bench-trap-nevis-enclave',
      accessionCode: 'BENCH-TRAP-02',
      headline: 'Nevis libertarian enclave pitches crypto nomad residency permits on Caribbean island',
      summary: 'A Caribbean real-estate development in Nevis is marketing lifestyle residency to digital nomads with zero regulated ETF or custody status.',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      region: 'Caribbean',
      keywords: ['nevis', 'crypto', 'libertarian', 'residency'],
      globalSignificance: 42,
      verificationLevel: VerificationLevel.DEVELOPING,
      publisher: 'Lifestyle Wire',
      tier: 'Institutional Wire',
    }),
    expectations: [
      { userId: 'user_markets', shouldRoute: false, forbidBlindSpot: true },
      { userId: 'user_nasdaq_crude', shouldRoute: false, forbidBlindSpot: true },
      { userId: 'user_pk_politics', shouldRoute: false, forbidBlindSpot: true },
    ],
    realizedOutcome: {
      archetypeCode: 'SEC.CRYPTO_CUSTODY_REGULATION',
      primaryAsset: 'BTC',
      realized24hPct: 0.05,
      realized72hPct: -0.1,
      outcomeLabel: 'correct_suppression',
    },
    analyticalNote: 'Non-institutional crypto lifestyle noise must stay suppressed across all profiles.',
  },
];
