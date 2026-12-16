import {
  CentralPoolEvent,
  IntelligenceDomain,
  UserPriority,
  UserProfile,
  VerificationLevel,
} from './types';
import { PREBUILT_PERSONAS, Persona, PersonaSector } from '../config/personas';

function mapSectorDomainToIntelligenceDomain(domain: PersonaSector['domain']): IntelligenceDomain {
  switch (domain) {
    case 'equities':
    case 'credit':
    case 'crypto':
      return IntelligenceDomain.FINANCIAL_MARKETS;
    case 'geopolitics':
      return IntelligenceDomain.GEOPOLITICS;
    case 'rates':
    case 'fx':
    case 'commodities':
    case 'shipping':
    case 'trade':
    case 'regulatory':
    default:
      return IntelligenceDomain.GLOBAL_ECONOMICS;
  }
}

function personaToSeedProfile(persona: Persona, index: number): UserProfile {
  return {
    id: `user_${persona.id}`,
    displayName: persona.name,
    shortLabel: `P${String(index + 4).padStart(2, '0')}: ${persona.name.slice(0, 26)}`,
    roleSummary: persona.description,
    initialized: true,
    dailyReportCap: persona.dailyReportCap,
    blindSpotAllowance: persona.blindSpotAllowance,
    convenienceWindow: persona.convenienceWindow,
    timezone: persona.timezone,
    allowCriticalOverride: true,
    updatedAt: '2026-12-07T00:00:00Z',
    priorities: persona.sectors.map((sector, idx) => ({
      slot: (idx + 1) as 1 | 2 | 3,
      domain: mapSectorDomainToIntelligenceDomain(sector.domain),
      focusTitle: sector.label,
      keywords: [...sector.keywords],
      exposureContext: sector.exposureContext,
    })) as [UserPriority, UserPriority, UserPriority],
  };
}

export const DEFAULT_PRIORITIES: [UserPriority, UserPriority, UserPriority] = [
  {
    slot: 1,
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    focusTitle: 'Digital Assets & Institutional Liquidity',
    keywords: [
      'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol', 'etf', 'custody',
      'encryption', 'stablecoin', 'liquidity', 'treasury', 'settlement', 'crypto', 'cryptoasset',
    ],
    exposureContext: 'Long-duration equity holdings and regulated digital asset custody exposure',
  },
  {
    slot: 2,
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    focusTitle: 'US Tech, Central Bank Policy & Sovereign Yields',
    keywords: [
      'federal reserve', 'fomc', 'sec', 'us tech', 'semiconductors', 'ecb', 'boj',
      'yield', 'inflation', 'rates', 'sovereign', 'liquidity', 'dollar',
    ],
    exposureContext: 'Multi-currency cash reserves, US tech equities, and fixed-income duration sensitivity',
  },
  {
    slot: 3,
    domain: IntelligenceDomain.GEOPOLITICS,
    focusTitle: 'G20 Geopolitics, Trade & Shipping Corridors',
    keywords: [
      'g20', 'semiconductor', 'export', 'strait', 'maritime', 'shipping',
      'tariff', 'energy', 'sanctions', 'supply chain',
    ],
    exposureContext: 'Cross-border technology supply chains, G20 sanctions, and maritime shipping stability',
  },
];

export const DEFAULT_USER_PROFILE: UserProfile = {
  id: 'user_markets',
  displayName: 'Markets & Crypto Desk',
  shortLabel: 'User 01: Markets',
  roleSummary: 'Crypto custody, US equities/semiconductors, FOMC, and G20 geopolitics',
  initialized: false,
  priorities: DEFAULT_PRIORITIES,
  dailyReportCap: 4,
  blindSpotAllowance: 1,
  convenienceWindow: '07:30',
  timezone: 'America/New_York',
  allowCriticalOverride: true,
  updatedAt: '2026-12-04T08:00:00Z',
};

export const SEED_USER_PROFILES: UserProfile[] = [
  {
    id: 'user_markets',
    displayName: 'Markets & Crypto Desk',
    shortLabel: 'User 01: Markets',
    roleSummary: 'Crypto (BTC, ETH, SOL, custody, encryption), US Equities/Semiconductors/FOMC/SEC, G20 Geopolitics',
    initialized: true,
    dailyReportCap: 4,
    blindSpotAllowance: 1,
    convenienceWindow: '07:30',
    timezone: 'America/New_York',
    allowCriticalOverride: true,
    updatedAt: '2026-12-04T08:00:00Z',
    priorities: DEFAULT_PRIORITIES,
  },
  {
    id: 'user_nasdaq_crude',
    displayName: 'Nasdaq, China AI & Crude Desk',
    shortLabel: 'User 02: Nasdaq, China AI & Crude',
    roleSummary: 'US equities/Nasdaq, China–US AI competition, Brent/WTI crude & Iran/ME risks, Fed/rates spillovers',
    initialized: true,
    dailyReportCap: 4,
    blindSpotAllowance: 1,
    convenienceWindow: '08:00',
    timezone: 'Asia/Karachi',
    allowCriticalOverride: true,
    updatedAt: '2026-12-06T15:00:00Z',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Nasdaq & Core US Tech',
        keywords: [
          'nasdaq', 'nasdaq 100', 's&p 500', 'us tech', 'us equities', 'nvidia', 'amd',
          'broadcom', 'microsoft', 'amazon', 'alphabet', 'google', 'oracle', 'tsmc',
          'semiconductors', 'ai infrastructure', 'data centres', 'data centers', 'gpu',
          'chips', 'capex', 'valuations', 'liquidity', 'hedge fund', 'options', 'futures',
          'leveraged positioning', 'vix',
        ],
        exposureContext:
          'NASDAQ/Nasdaq 100, S&P 500, core semis & hyperscalers (Nvidia, AMD, Broadcom, Microsoft, Amazon, Alphabet, Oracle, TSMC), AI infra/data centres/GPU demand/capex/valuations, liquidity, institutional/hedge-fund/options/futures/leveraged positioning, and VIX. Require a concrete event + impact link (skip routine commentary), separate facts from speculation and short-term vs. structural moves; zero buy, sell, or hedge advice.',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'China AI & Cross-Border Capital',
        keywords: [
          'alibaba', 'qwen', 'deepseek', 'bytedance', 'doubao', 'baidu', 'huawei',
          'zhipu ai', 'moonshot ai', 'kimi', 'china ai', 'chinese chips',
          'chinese manufacturing', 'us-china tech', 'export controls', 'tech controls',
          'cross-border capital',
        ],
        exposureContext:
          'Alibaba/Qwen and DeepSeek (primary) plus ByteDance/Doubao, Baidu, Huawei, Zhipu AI, Moonshot/Kimi, Chinese AI investment/infra/chips, US–China tech competition, export controls, and US institutional cross-border capital. Do not assume Chinese AI advances automatically hurt US tech; evaluate demand, pricing, compute/capex, and capital-flow transmission neutrally with zero buy, sell, or hedge advice.',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Brent/WTI Crude, Iran/ME & Rates Spillovers',
        keywords: [
          'brent', 'wti', 'crude', 'oil', 'iran', 'iranian oil', 'sanctions', 'china-iran',
          'strait of hormuz', 'persian gulf', 'gulf of oman', 'middle east', 'saudi arabia',
          'uae', 'us-iran', 'maritime security', 'tanker', 'shipping insurance',
          'risk premium', 'inventories', 'opec+', 'opec', 'eia', 'iea', 'dxy',
          'fed', 'fomc', 'treasury yields', 'us inflation', 'chokepoint', 'cable outage',
          'grid outage', 'port outage', 'liquidity stress',
        ],
        exposureContext:
          'Brent & WTI crude futures, Iran/Iranian oil exports/sanctions, China–Iran energy trade, Strait of Hormuz, Persian Gulf/Gulf of Oman, Middle East oil infra, Saudi/UAE, tankers/insurance/risk premiums, OPEC+/EIA/IEA, DXY; plus Fed/FOMC, US Treasury yields, US inflation, and exogenous shocks (shipping chokepoints, cable/grid/port outages, liquidity stress) only when severity >= 85 or linked to Nasdaq, semis, or Brent/WTI. Explain transmission paths, separate facts from speculation and short-term vs. structural shifts; zero buy, sell, or hedge advice.',
      },
    ],
  },
  {
    id: 'user_pk_politics',
    displayName: 'PK, US & UK Fiscal & Trade Policy',
    shortLabel: 'User 03: PK/US/UK Policy',
    roleSummary: 'Pakistan IMF/fiscal/SBP macro policy, US Congress/tariffs/sanctions, UK Treasury/BoE/trade & mobility economics',
    initialized: true,
    dailyReportCap: 4,
    blindSpotAllowance: 1,
    convenienceWindow: '08:00',
    timezone: 'Asia/Karachi',
    allowCriticalOverride: true,
    updatedAt: '2026-12-06T16:00:00Z',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Pakistan Fiscal, IMF & Sovereign Macro Policy',
        keywords: [
          'pakistan', 'imf', 'tranche', 'sbp', 'state bank', 'fbr', 'budget', 'fiscal',
          'sovereign', 'eurobond', 'pkr', 'rupee', 'remittances', 'fx reserves', 'cpec',
          'privatisation', 'banking',
        ],
        exposureContext:
          'Pakistan fiscal reform legislation, IMF disbursement tranches, SBP policy rate and FX reserves, FBR taxation, sovereign debt, and domestic banking stability—excluding partisan political commentary without economic impact.',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.GEOPOLITICS,
        focusTitle: 'United States Fiscal, Tariff & Sanctions Policy',
        keywords: [
          'united states', 'congress', 'tariff', 'tariffs', 'sanctions', 'ofac', 'ustr',
          'export controls', 'us treasury', 'debt ceiling', 'federal reserve', 'customs',
          'trade pact', 'economic aid',
        ],
        exposureContext:
          'U.S. Congressional fiscal appropriations, USTR tariff schedules, Treasury/OFAC sanctions, export controls, and Federal Reserve cross-border macro transmission.',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'United Kingdom Treasury, Trade & Mobility Economics',
        keywords: [
          'uk', 'united kingdom', 'britain', 'uk treasury', 'chancellor', 'bank of england',
          'boe', 'gilt', 'gilts', 'fca', 'trade agreement', 'trade deal', 'tariffs',
          'skilled visa', 'sterling', 'immigration',
        ],
        exposureContext:
          'UK Treasury fiscal budgets, Bank of England and gilt policy, bilateral trade agreements and tariff schedules, FCA financial regulation, and skilled-labour/cross-border mobility economics.',
      },
    ],
  },
  ...PREBUILT_PERSONAS.filter(
    (p) => !['us_tech_semi', 'pk_geopol_policy'].includes(p.id)
  ).map((p, idx) => personaToSeedProfile(p, idx)),
];

export interface ReferenceComparisonProfile {
  id: string;
  label: string;
  summary: string;
  priorities: [UserPriority, UserPriority, UserPriority];
}

export const COMPARISON_PROFILES: ReferenceComparisonProfile[] = [
  {
    id: 'macro-allocator',
    label: 'Sovereign Fixed-Income Allocator',
    summary: 'Monitors central bank balance sheets, G7 yield curves, and currency reserves.',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'G7 Rate Divergence & Bond Auctions',
        keywords: ['yield', 'boj', 'ecb', 'treasury', 'auction', 'currency', 'inflation', 'sovereign'],
        exposureContext: 'Sovereign bond duration and FX hedging corridors',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Credit Spreads & Bank Funding',
        keywords: ['credit', 'liquidity', 'repo', 'banking', 'funding', 'basel', 'capital'],
        exposureContext: 'Investment-grade corporate credit and interbank liquidity',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GEOPOLITICS,
        focusTitle: 'Fiscal Alliances & Debt Negotiations',
        keywords: ['fiscal', 'treaty', 'sanctions', 'tariff', 'eu', 'g7'],
        exposureContext: 'Cross-border sovereign creditworthiness',
      },
    ],
  },
  {
    id: 'supply-chain-operator',
    label: 'Maritime & Industrial Supply Operator',
    summary: 'Monitors shipping chokepoints, export controls, and energy transit.',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.GEOPOLITICS,
        focusTitle: 'Maritime Chokepoints & Freight Insurance',
        keywords: ['maritime', 'strait', 'shipping', 'freight', 'insurance', 'corridor', 'naval'],
        exposureContext: 'Container transit lead times and war-risk marine underwriting',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.GEOPOLITICS,
        focusTitle: 'Advanced Manufacturing Export Controls',
        keywords: ['semiconductor', 'lithography', 'export', 'tariff', 'wafer', 'minerals'],
        exposureContext: 'Industrial hardware sourcing across East Asia and Europe',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Commodity Input Inflation',
        keywords: ['energy', 'crude', 'lng', 'inflation', 'industrial', 'producer'],
        exposureContext: 'Factory input margins and energy procurement contracts',
      },
    ],
  },
  {
    id: 'digital-settlement',
    label: 'Cross-Border Treasury & Digital Assets',
    summary: 'Monitors settlement regulation, stablecoin reserves, and capital controls.',
    priorities: [
      {
        slot: 1,
        domain: IntelligenceDomain.FINANCIAL_MARKETS,
        focusTitle: 'Regulated Digital Settlement & Custody',
        keywords: ['stablecoin', 'custody', 'settlement', 'crypto', 'etf', 'clearing', 'mica', 'basel'],
        exposureContext: 'Institutional digital asset custody and programmable treasury rails',
      },
      {
        slot: 2,
        domain: IntelligenceDomain.GLOBAL_ECONOMICS,
        focusTitle: 'Cross-Border Liquidity & Dollar Funding',
        keywords: ['dollar', 'liquidity', 'treasury', 'bills', 'repo', 'central bank'],
        exposureContext: 'USD short-term reserve backing and FX conversion efficiency',
      },
      {
        slot: 3,
        domain: IntelligenceDomain.GEOPOLITICS,
        focusTitle: 'Cross-Border Payment Sanctions & Frameworks',
        keywords: ['sanctions', 'swift', 'brics', 'payments', 'regulatory', 'compliance'],
        exposureContext: 'Jurisdictional settlement interoperability',
      },
    ],
  },
];

export const SEED_CENTRAL_POOL: CentralPoolEvent[] = [
  {
    id: 'evt-boj-ecb-divergence',
    accessionCode: 'GA-2026-1204-01',
    clusterId: 'cluster-g7-monetary-divergence',
    headline: 'Bank of Japan signals accelerated balance-sheet normalization as Eurozone core services inflation stalls',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Japan · Eurozone · Global FX',
    timestamp: '2026-12-04T13:15:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    deduplicatedCount: 14,
    globalSignificance: 91,
    criticalOverride: false,
    keywords: ['boj', 'ecb', 'yield', 'inflation', 'rates', 'sovereign', 'liquidity', 'dollar', 'yen'],
    connectedEventIds: ['evt-jgb-repo-stress', 'evt-stablecoin-tbill-clearing'],
    origin: 'archive',
    catalysts: [
      {
        id: 'cat-boj-qt',
        label: 'Bank of Japan signals accelerated balance-sheet normalization via steeper quarterly JGB purchase reductions',
        jurisdictionOrEntity: 'Bank of Japan / Japan',
        independentlyVerified: true,
        supportingSources: ['Bank of Japan'],
      },
      {
        id: 'cat-ez-services-cpi',
        label: 'Eurozone flash core services inflation stalls above target for a fourth consecutive reading',
        jurisdictionOrEntity: 'Eurozone / ECB',
        independentlyVerified: true,
        supportingSources: ['Eurostat / European Central Bank'],
      },
    ],
    sources: [
      {
        title: 'Statement on Monetary Policy & JGB Purchase Schedule',
        publisher: 'Bank of Japan',
        url: 'https://www.boj.or.jp/en/mopo/',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T09:00:00Z',
        provenanceRole: 'original_primary_disclosure',
        referencedDisclosureId: 'boj-mopo-2026-1204',
      },
      {
        title: 'Euro Area Flash Inflation & Services Component Release',
        publisher: 'Eurostat / European Central Bank',
        url: 'https://www.ecb.europa.eu/',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T10:30:00Z',
        provenanceRole: 'original_primary_disclosure',
        referencedDisclosureId: 'eurostat-hicp-2026-1204',
      },
      {
        title: 'G7 Sovereign Curve Repricing Accelerates Following Tokyo Guidance',
        publisher: 'Financial Times Markets Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T12:05:00Z',
        provenanceRole: 'independent_reporting_same_disclosure',
        referencedDisclosureId: 'boj-mopo-2026-1204',
      },
      {
        title: 'Cross-Currency Basis Swaps & Carry Position Unwind Monitor',
        publisher: 'Bank for International Settlements (BIS)',
        url: 'https://www.bis.org/',
        tier: 'Policy Research',
        publishedAt: '2026-12-04T12:48:00Z',
        provenanceRole: 'independent_institutional_confirmation',
      },
    ],
    updates: [
      {
        id: 'upd-boj-2',
        timestamp: '2026-12-04T13:15:00Z',
        deltaType: 'Material Escalation',
        summary: '10-year Japanese Government Bond yields crossed an 18-year intraday threshold following afternoon parliamentary remarks, widening USD/JPY implied volatility.',
      },
      {
        id: 'upd-boj-1',
        timestamp: '2026-12-04T09:18:00Z',
        deltaType: 'Initial Filing',
        summary: 'Bank of Japan published revised quarterly JGB purchase reduction brackets alongside Eurostat core services print.',
      },
    ],
    sections: {
      event:
        'The Bank of Japan outlined a steeper quarterly reduction in Japanese Government Bond (JGB) purchases while simultaneously Eurozone flash data showed core services inflation remaining above target for a fourth consecutive reading. Together, the two releases shifted market-implied policy paths across G7 sovereign bond curves, lifting long-dated yields in Tokyo and Frankfurt while tightening yen-funded global carry spreads.',
      verification:
        'Confirmed directly through primary Bank of Japan monetary policy documentation and Eurostat official statistical tables, corroborated by 14 deduplicated institutional wire filings and BIS cross-currency basis data. Market yield figures align across Tokyo, Frankfurt, and London closing feeds with zero material discrepancy.',
      context:
        'Domestic wage negotiations in Japan have sustained services-sector price growth, reducing Tokyo’s tolerance for persistent currency depreciation. Concurrently, European wage-indexed services contracts have slowed disinflation even as industrial manufacturing remains muted, constraining the European Central Bank’s pace of easing.',
      relevance:
        'Shifts in Japanese and European rate trajectories directly alter global sovereign term premiums, cross-currency funding costs, and capital repatriation flows from international equity and fixed-income markets.',
      implications: {
        neutralSummary:
          'Divergent G7 monetary paths tighten cross-border funding elasticity while restoring positive real yield structures in previously zero-bound sovereign markets.',
        positive: [
          'Higher domestic Japanese yields reduce structural pressure on the yen and narrow extreme exchange-rate misalignments.',
          'Normalized sovereign term premiums improve pricing transparency for long-term institutional liability matching.',
        ],
        negative: [
          'Accelerated unwinding of yen-funded carry structures can transmit sudden liquidity contractions across global equities and risk assets.',
          'Sovereign debt servicing costs rise across heavily indebted Eurozone issuers if long-end yields remain elevated.',
        ],
      },
      historicalContext:
        'Comparable cross-border liquidity episodes occurred during the August 2024 yen carry unwind and the 1994 global bond repricing cycle, when unexpected shifts in core sovereign term structures compressed leveraged positioning across unrelated asset classes within days.',
      uncertainty:
        'It is not yet established whether Japanese institutional lifers and pension funds will materially repatriate offshore US Treasury holdings at current FX-hedged yield levels, nor whether Eurozone wage settlements in Q1 will moderate services inflation.',
    },
  },
  {
    id: 'evt-jgb-repo-stress',
    accessionCode: 'GA-2026-1204-02',
    clusterId: 'cluster-g7-monetary-divergence',
    headline: 'Tokyo interbank repo spreads widen 11 bps ahead of quarterly JGB auction calendar',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Japan',
    timestamp: '2026-12-04T11:40:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.CORROBORATED,
    deduplicatedCount: 5,
    globalSignificance: 74,
    criticalOverride: false,
    keywords: ['boj', 'repo', 'jgb', 'liquidity', 'yield', 'rates'],
    connectedEventIds: ['evt-boj-ecb-divergence'],
    origin: 'archive',
    sources: [
      {
        title: 'Tokyo Repo Rate Benchmark Daily Fixing',
        publisher: 'Japan Securities Dealers Association',
        tier: 'Market Data',
        publishedAt: '2026-12-04T08:45:00Z',
      },
      {
        title: 'Primary Dealer Balance Sheet Allocation Ahead of Auction',
        publisher: 'Nikkei Institutional Markets',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T11:10:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-repo-1',
        timestamp: '2026-12-04T11:40:00Z',
        deltaType: 'Initial Filing',
        summary: 'Consolidated into primary G7 monetary divergence cluster to avoid redundant dispatches.',
      },
    ],
    sections: {
      event:
        'Short-term Tokyo general collateral repo rates widened by 11 basis points relative to the policy call rate as primary dealers adjusted inventory ahead of reduced central bank bond purchases.',
      verification:
        'Verified via Japan Securities Dealers Association benchmark fixings and corroborated across five institutional dealer desks.',
      context:
        'Dealer balance sheets face higher duration absorption requirements as the central bank tapers secondary-market purchases.',
      relevance:
        'Short-term repo stress often acts as an early plumbing signal for broader sovereign bond liquidity.',
      implications: {
        neutralSummary: 'Reflects transitional friction in dealer intermediation rather than systemic solvency impairment.',
        positive: ['Encourages private market price discovery in Japanese short-term collateral markets.'],
        negative: ['Temporary collateral scarcity can amplify intraday volatility around scheduled sovereign auctions.'],
      },
      historicalContext:
        'Similar transitional repo widening accompanied the Federal Reserve’s 2019 quantitative tightening phase prior to standing repo facility adjustments.',
      uncertainty:
        'Unclear whether the widening persists beyond month-end settlement dates or requires targeted central bank liquidity operations.',
    },
  },
  {
    id: 'evt-export-controls-lithography',
    accessionCode: 'GA-2026-1204-03',
    clusterId: 'cluster-semiconductor-maritime-controls',
    headline: 'Coordinated trilateral export rules expand licensing to advanced packaging substrates and specialty gases',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'United States · Netherlands · Japan · East Asia',
    timestamp: '2026-12-04T10:20:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    deduplicatedCount: 19,
    globalSignificance: 88,
    criticalOverride: false,
    keywords: ['semiconductor', 'export', 'tariff', 'supply chain', 'lithography', 'sanctions', 'minerals'],
    connectedEventIds: ['evt-red-sea-underwriting'],
    origin: 'archive',
    sources: [
      {
        title: 'Interim Final Rule on Advanced Packaging & Upstream Chemical Controls',
        publisher: 'Bureau of Industry and Security (BIS / US Commerce)',
        url: 'https://www.bis.gov/',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T07:30:00Z',
      },
      {
        title: 'Ministry of Economic Affairs Dual-Use Licensing Annex Update',
        publisher: 'Government of the Netherlands',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T08:15:00Z',
      },
      {
        title: 'METI Export Control Schedule Revision Notice',
        publisher: 'Ministry of Economy, Trade and Industry (Japan)',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T08:40:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-semi-2',
        timestamp: '2026-12-04T10:20:00Z',
        deltaType: 'Policy Clarification',
        summary: 'All three ministries confirmed a 90-day compliance grace period for existing non-military commercial foundry shipments.',
      },
      {
        id: 'upd-semi-1',
        timestamp: '2026-12-04T07:55:00Z',
        deltaType: 'Initial Filing',
        summary: 'Synchronized regulatory texts published across Washington, The Hague, and Tokyo.',
      },
    ],
    sections: {
      event:
        'Trade authorities in the United States, the Netherlands, and Japan issued synchronized licensing updates extending export review requirements beyond front-end lithography tools to high-density chiplet packaging substrates, high-purity photoresists, and specialized etching gases.',
      verification:
        'Verified against official regulatory notices published simultaneously by the U.S. Bureau of Industry and Security, the Dutch Ministry of Economic Affairs, and Japan’s METI, with 19 deduplicated trade and industry reports confirming identical product classification codes.',
      context:
        'Previous controls focused primarily on extreme ultraviolet (EUV) lithography systems, prompting rapid expansion in advanced multi-die packaging as a workaround to increase compute density. Regulators closed that boundary by shifting compliance upstream into consumables and packaging substrates.',
      relevance:
        'Upstream consumables and packaging bottlenecks affect global semiconductor manufacturing lead times, equipment vendor backlogs, and retaliatory critical-mineral trade postures.',
      implications: {
        neutralSummary:
          'Accelerates geographic bifurcation of advanced semiconductor supply chains while raising compliance overhead for multinational materials suppliers.',
        positive: [
          'Incentivizes domestic substrate and specialty chemical capacity investments across North America, Europe, and Japan.',
          'The 90-day licensing window avoids an abrupt mid-quarter halt in contracted consumer electronics shipments.',
        ],
        negative: [
          'Increases risk of reciprocal export restrictions on refined gallium, germanium, and graphite feedstocks.',
          'Narrows near-term addressable revenue for specialized chemical and equipment exporters reliant on East Asian foundry demand.',
        ],
      },
      historicalContext:
        'Parallels the October 2022 and October 2023 semiconductor control expansions, each of which produced multi-quarter supply chain rerouting, elevated inventory buffering, and targeted critical-mineral countermeasures within 30 to 90 days.',
      uncertainty:
        'Enforcement scope for legacy automotive and industrial nodes remains subject to case-by-case licensing guidance, and any reciprocal mineral or customs response from Beijing has not yet been formally announced.',
    },
  },
  {
    id: 'evt-stablecoin-tbill-clearing',
    accessionCode: 'GA-2026-1204-04',
    clusterId: 'cluster-digital-settlement-custody',
    headline: 'Cross-jurisdictional clearing framework standardizes T+0 tokenized Treasury collateral for regulated custodians',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'United States · European Union · Singapore',
    timestamp: '2026-12-04T09:05:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.CORROBORATED,
    deduplicatedCount: 11,
    globalSignificance: 82,
    criticalOverride: false,
    keywords: ['bitcoin', 'etf', 'custody', 'stablecoin', 'liquidity', 'treasury', 'settlement', 'crypto', 'clearing'],
    connectedEventIds: ['evt-boj-ecb-divergence'],
    origin: 'archive',
    sources: [
      {
        title: 'Joint Consultative Report on Tokenized Sovereign Collateral Haircuts',
        publisher: 'IOSCO / Financial Stability Board Working Group',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T06:00:00Z',
      },
      {
        title: 'MAS Project Guardian Institutional Settlement Interoperability Pilot',
        publisher: 'Monetary Authority of Singapore',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T07:12:00Z',
      },
      {
        title: 'Qualified Custodians Align Margining Rules for Tokenized T-Bills',
        publisher: 'Bloomberg Institutional Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T08:45:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-clear-1',
        timestamp: '2026-12-04T09:05:00Z',
        deltaType: 'Initial Filing',
        summary: 'Published harmonized collateral haircut tiers and segregation rules for tokenized short-term government securities.',
      },
    ],
    sections: {
      event:
        'An international regulatory working group spanning European, Singaporean, and U.S. clearing observers published harmonized technical standards allowing qualified custodians to treat regulated tokenized short-term Treasury instruments as eligible margin collateral on a T+0 settlement basis.',
      verification:
        'Confirmed via joint IOSCO/FSB consultation filings and Monetary Authority of Singapore release documentation, corroborated by 11 institutional market-structure reports.',
      context:
        'Institutional adoption of on-chain settlement and regulated digital asset venues has been constrained by fragmented collateral haircuts and weekend liquidity gaps between traditional banking rails and 24/7 digital markets.',
      relevance:
        'Standardizing collateral eligibility directly affects institutional liquidity depth, custody capital efficiency, and reserve architecture for regulated stablecoin and digital asset ETF ecosystems.',
      implications: {
        neutralSummary:
          'Bridges traditional sovereign money-market collateral with programmable settlement infrastructure under stricter prudential reserve oversight.',
        positive: [
          'Reduces intraday settlement friction and weekend margin bottlenecks across regulated institutional trading desks.',
          'Clarifies bankruptcy-remote custody segregation standards for institutional allocators.',
        ],
        negative: [
          'Raises compliance and audit thresholds that smaller unregulated digital asset venues may be unable to satisfy.',
          'Increases structural interdependence between short-term Treasury bill liquidity and 24/7 digital collateral liquidation engines.',
        ],
      },
      historicalContext:
        'Mirrors the post-2008 central clearing transition under EMIR and Dodd-Frank, which concentrated liquidity into highly capitalized, regulated intermediaries while phasing out bilateral uncollateralized venues.',
      uncertainty:
        'Final national rulemaking timelines differ across jurisdictions; U.S. prudential bank capital treatment for permissionless versus permissioned settlement ledgers remains under technical review.',
    },
  },
  {
    id: 'evt-red-sea-underwriting',
    accessionCode: 'GA-2026-1204-05',
    clusterId: 'cluster-maritime-corridor-risk',
    headline: 'Marine war-risk syndicates revise transit premiums across Bab el-Mandeb following naval escort reallocation',
    domain: IntelligenceDomain.GEOPOLITICS,
    region: 'Red Sea · Gulf of Aden · London Insurance Market',
    timestamp: '2026-12-04T07:50:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.CORROBORATED,
    deduplicatedCount: 9,
    globalSignificance: 86,
    criticalOverride: true,
    keywords: ['naval', 'shipping', 'freight', 'insurance', 'hull', 'underwriting', 'bab el-mandeb'],
    connectedEventIds: ['evt-export-controls-lithography'],
    origin: 'archive',
    sources: [
      {
        title: 'Joint War Committee Listed Areas Advisory Bulletin',
        publisher: 'Lloyd’s Market Association',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-04T06:20:00Z',
      },
      {
        title: 'Container Rerouting & Cape of Good Hope Transit Index',
        publisher: 'Drewry Maritime Research',
        tier: 'Market Data',
        publishedAt: '2026-12-04T07:10:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-redsea-1',
        timestamp: '2026-12-04T07:50:00Z',
        deltaType: 'Material Escalation',
        summary: 'Joint War Committee updated underwriting guidance after two coalition destroyers rotated off corridor escort duty.',
      },
    ],
    sections: {
      event:
        'London marine war-risk underwriting syndicates increased hull transit premiums for commercial vessels transiting the Bab el-Mandeb passage following the announced rotation of two multinational naval escort vessels without immediate hull-for-hull replacement.',
      verification:
        'Corroborated across Lloyd’s Market Association underwriting bulletins, Drewry container routing indices, and AIS vessel-tracking aggregations covering 9 independent shipping reports.',
      context:
        'Commercial hull underwriting reacts immediately to perceived changes in naval deterrence density along constrained shipping lanes, even absent a new kinetic incident.',
      relevance:
        'Sustained Cape of Good Hope rerouting extends Asia–Europe voyage times by 10 to 14 days, tightening global container vessel capacity and lifting landed freight costs across industrial trade.',
      implications: {
        neutralSummary:
          'Re-anchors elevated marine freight and hull underwriting costs across Europe-bound container trade lanes.',
        positive: [
          'Higher vessel utilization absorbs excess container ship tonnage delivered during the 2025–2026 shipbuilding wave.',
        ],
        negative: [
          'Prolongs landed-cost pressures for European industrial manufacturers and importers.',
          'Increases working-capital lockup for exporters facing longer voyage cycles.',
        ],
      },
      historicalContext:
        'Follows the sustained 2024 Red Sea rerouting shock, when insurance-driven diversions added roughly 1.5 percentage points to spot goods import costs in Europe over two quarters without triggering a full 2021-style port congestion crisis.',
      uncertainty:
        'Coalition defense ministries have not confirmed the timeline for replacement naval assets, and major liner alliances have not yet finalized Q1 Suez transit schedules.',
    },
  },
  {
    id: 'evt-latam-lithium-accord',
    accessionCode: 'GA-2026-1204-07',
    clusterId: 'cluster-andes-fiscal-pact',
    headline: 'Andean Finance Ministers formalize joint sovereign royalty baseline for critical battery-grade lithium brine concessions',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Chile · Argentina · Bolivia',
    timestamp: '2026-12-04T08:15:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    deduplicatedCount: 8,
    globalSignificance: 81,
    criticalOverride: false,
    keywords: ['lithium', 'royalty', 'mining', 'andean', 'concession', 'battery', 'fiscal'],
    connectedEventIds: ['evt-export-controls-lithography'],
    origin: 'archive',
    sources: [
      {
        title: 'Tri-National Critical Minerals Fiscal Harmonization Communique',
        publisher: 'Ministry of Finance of Chile / Ministry of Economy of Argentina',
        tier: 'Primary Official',
        publishedAt: '2026-12-04T07:05:00Z',
      },
      {
        title: 'Lithium Triangle Extraction Royalty Comparison Briefing',
        publisher: 'International Energy Agency (IEA)',
        tier: 'Policy Research',
        publishedAt: '2026-12-04T07:55:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-lith-1',
        timestamp: '2026-12-04T08:15:00Z',
        deltaType: 'Initial Filing',
        summary: 'Draft fiscal floor ratified by finance delegates ahead of parliamentary submission.',
      },
    ],
    sections: {
      event:
        'Finance delegates from Chile, Argentina, and Bolivia signed a non-binding fiscal harmonization framework establishing a shared progressive royalty floor for new direct-lithium-extraction (DLE) brine concessions, aiming to curb cross-border tax competition among host jurisdictions.',
      verification:
        'Confirmed via official ministerial communiques published in Santiago and Buenos Aires alongside IEA critical minerals policy analysis, consolidating 8 institutional wire reports.',
      context:
        'Lower spot lithium carbonate prices during 2024–2025 compressed provincial fiscal receipts across the Lithium Triangle, prompting host governments to coordinate minimum royalty floors rather than compete through bilateral tax exemptions.',
      relevance:
        'Coordinated upstream extraction royalties establish a higher structural cost floor for global battery-grade lithium inputs affecting grid storage and electric vehicle manufacturing economics worldwide.',
      implications: {
        neutralSummary:
          'Shifts upstream bargaining leverage modestly toward host sovereigns while clarifying long-term fiscal rules for capital-intensive brine projects.',
        positive: [
          'Harmonized regional fiscal schedules reduce abrupt bilateral tax-regime surprises for multi-decade extraction investments.',
        ],
        negative: [
          'Raises breakeven operating costs for marginal brine expansions if battery-metal prices remain subdued.',
        ],
      },
      historicalContext:
        'Echoes regional fiscal coordination efforts among copper and bauxite exporters in the late 1970s, though modern downstream processing diversity limits cartel-like pricing power.',
      uncertainty:
        'Provincial legislatures in Argentina retain autonomous mining royalty authority, leaving uniform domestic ratification uncertain through the first half of 2027.',
    },
  },
  {
    id: 'evt-minor-regional-ipo',
    accessionCode: 'GA-2026-1204-06',
    clusterId: 'cluster-regional-midcap-listing',
    headline: 'Mid-cap European consumer beverage distributor prices secondary share placement in Milan',
    domain: IntelligenceDomain.FINANCIAL_MARKETS,
    region: 'Italy',
    timestamp: '2026-12-04T06:30:00Z',
    dateKey: '2026-12-04',
    verificationLevel: VerificationLevel.CORROBORATED,
    deduplicatedCount: 3,
    globalSignificance: 28,
    criticalOverride: false,
    keywords: ['equity', 'placement', 'consumer', 'milan'],
    connectedEventIds: [],
    origin: 'archive',
    sources: [
      {
        title: 'Secondary Bookbuild Pricing Notice',
        publisher: 'Borsa Italiana Filings',
        tier: 'Market Data',
        publishedAt: '2026-12-04T06:10:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-ipo-1',
        timestamp: '2026-12-04T06:30:00Z',
        deltaType: 'Initial Filing',
        summary: 'Logged in Central Intelligence Pool; held below materiality threshold for standard user distribution.',
      },
    ],
    sections: {
      event:
        'A regional Italian beverage distributor completed an accelerated €140 million secondary share placement at a 3.2% discount to the prior close.',
      verification: 'Confirmed via Borsa Italiana regulatory disclosure.',
      context: 'Routine institutional block sale by a legacy private equity shareholder.',
      relevance: 'Isolated single-issuer liquidity event with negligible cross-market spillover.',
      implications: {
        neutralSummary: 'No systemic macro or cross-asset implications identified.',
        positive: ['Demonstrates functional equity capital markets liquidity for European mid-cap issuers.'],
        negative: ['Temporary share overhang limited strictly to the single issuer.'],
      },
      historicalContext: 'Routine European secondary block placement pattern.',
      uncertainty: 'No material unresolved macroeconomic questions.',
    },
  },
  {
    id: 'evt-archive-sovereign-gold',
    accessionCode: 'GA-2026-1203-01',
    clusterId: 'cluster-central-bank-reserves',
    headline: 'Emerging-market central bank gold reserve accumulation reaches fourth-highest quarterly pace on record',
    domain: IntelligenceDomain.GLOBAL_ECONOMICS,
    region: 'Global · Emerging Markets',
    timestamp: '2026-12-03T16:45:00Z',
    dateKey: '2026-12-03',
    verificationLevel: VerificationLevel.PRIMARY_OFFICIAL,
    deduplicatedCount: 12,
    globalSignificance: 84,
    criticalOverride: false,
    keywords: ['central bank', 'gold', 'reserves', 'dollar', 'sovereign', 'sanctions', 'inflation'],
    connectedEventIds: ['evt-boj-ecb-divergence'],
    origin: 'archive',
    sources: [
      {
        title: 'International Financial Statistics — Official Reserve Assets',
        publisher: 'International Monetary Fund (IMF)',
        url: 'https://data.imf.org/',
        tier: 'Primary Official',
        publishedAt: '2026-12-03T14:00:00Z',
      },
      {
        title: 'Quarterly Central Bank Reserve Diversification Summary',
        publisher: 'World Gold Council',
        tier: 'Policy Research',
        publishedAt: '2026-12-03T15:30:00Z',
      },
    ],
    updates: [
      {
        id: 'upd-gold-1',
        timestamp: '2026-12-03T16:45:00Z',
        deltaType: 'Initial Filing',
        summary: 'IMF IFS monthly reserve disclosures confirmed sustained sovereign bullion allocation across Central Europe and Asia.',
      },
    ],
    sections: {
      event:
        'Updated International Monetary Fund reserve filings indicate that emerging-market central banks added net official gold holdings at the fourth-fastest quarterly rate since 2010, led by reserve managers in Central Europe, the Middle East, and South Asia.',
      verification:
        'Verified through IMF International Financial Statistics official reserve templates and cross-checked with customs bullion transit data across 12 deduplicated institutional notes.',
      context:
        'Official reserve diversification reflects multi-year efforts to reduce concentration in single-jurisdiction sovereign debt instruments and insulate national balance sheets from sanctions and currency volatility.',
      relevance:
        'Persistent sovereign demand alters traditional inverse correlations between real interest rates and non-yielding reserve assets while gradually shifting marginal demand for G7 sovereign bonds.',
      implications: {
        neutralSummary:
          'Reinforces a structural floor under non-sovereign reserve demand independent of short-term retail flows.',
        positive: [
          'Diversifies emerging-market central bank balance sheets against sudden FX reserve valuation shocks.',
        ],
        negative: [
          'Gradually reduces price-insensitive foreign official absorption of long-dated Western sovereign debt issuance.',
        ],
      },
      historicalContext:
        'Continues the post-2022 sovereign reserve reallocation regime, echoing the reserve diversification shifts seen during the late 1970s currency realignments.',
      uncertainty:
        'Unreported sovereign purchases conducted via non-disclosing sovereign wealth vehicles make total global official accumulation difficult to measure precisely in real time.',
    },
  },
];

export const OPERATIONAL_PHASES = [
  {
    phase: '01',
    title: 'User Onboarding',
    subtitle: 'Identify three primary priorities',
    detail:
      'Each user establishes exactly three priorities spanning financial markets, global economics, and geopolitics — kept strictly isolated from the shared intelligence pool.',
  },
  {
    phase: '02',
    title: 'Global Data Collection',
    subtitle: 'Collect information continuously',
    detail:
      'Autonomous ingestion sweeps official central bank filings, regulatory notices, market benchmarks, and verifiable international reporting without waiting for user prompts.',
  },
  {
    phase: '03',
    title: 'Central Intelligence Pool',
    subtitle: 'Shared data repository',
    detail:
      'Every collected development is timestamped, classified by domain, corroborated across independent sources, deduplicated, and linked to related events.',
  },
  {
    phase: '04',
    title: 'AI Intelligence Engine',
    subtitle: 'Investigate and interpret',
    detail:
      'Applies financial principles, macroeconomic transmission mechanisms, historical precedents, and geopolitical context to distinguish structural shifts from routine noise.',
  },
  {
    phase: '05',
    title: 'Significance & Impact Assessment',
    subtitle: 'Identify what genuinely matters',
    detail:
      'Evaluates global materiality, positive and negative consequences, evidence quality, and unresolved uncertainty before any event qualifies for user distribution.',
  },
  {
    phase: '06',
    title: 'Personal Relevance Engine',
    subtitle: 'Match intelligence to users',
    detail:
      'Matches Central Pool developments against the user’s three priorities while an independent Global Monitoring track checks for major developments outside those priorities.',
  },
  {
    phase: '07',
    title: 'Personalised Distribution',
    subtitle: 'Deliver relevant intelligence reports',
    detail:
      'Generates distinct, personalized relevance framing from one shared event while enforcing a strict 2–5 daily report ceiling with zero filler dispatches.',
  },
  {
    phase: '08',
    title: 'Continuous Monitoring',
    subtitle: 'Watch, update and report again',
    detail:
      'Tracks evolving events over time, preserves complete historical archives of collected data and distributed reports, and issues follow-ups only on material new facts.',
  },
];

export const INTELLIGENCE_ENGINE_STEPS = [
  'Establish what actually happened from primary records.',
  'Verify the information through independent, traceable sources.',
  'Investigate the underlying structural and policy circumstances.',
  'Examine relevant historical events and economic transmission relationships.',
  'Connect related developments across regions and asset classes.',
  'Assess possible financial and geopolitical implications objectively.',
  'Identify both potential opportunities and negative consequences without bias.',
  'Explicitly separate what is established, what is possible, and what remains uncertain.',
];

export const PERMANENT_PRODUCT_RULES = [
  'No conversational AI interface or chat prompt.',
  'No replies to users; intelligence flows strictly one way.',
  'No investment, trading, or political recommendations.',
  'No emotional, urgent-clickbait, or sensational language.',
  'No fabricated connections or unsupported causal claims.',
  'Traceable, source-verified reporting with transparent provenance.',
  'Personal user priorities strictly isolated from the shared Central Pool.',
  'Complete historical record of collected intelligence and issued dispatches.',
  'Strict 2–5 maximum daily reports under normal operating conditions.',
];

export const DEVELOPMENT_ROADMAP = [
  { stage: '1', objective: 'Source collection and central database', layer: 'Scheduled multi-source collectors + immutable event store' },
  { stage: '2', objective: 'Event verification and deduplication', layer: 'Canonical clustering, source-tier weighting & hash deduplication' },
  { stage: '3', objective: 'AI financial and geopolitical intelligence', layer: 'Structured 7-section synthesis + historical precedent grounding' },
  { stage: '4', objective: 'Significance and impact assessment', layer: 'Materiality scoring, uncertainty audit & compliance guardrails' },
  { stage: '5', objective: 'User onboarding and personal relevance', layer: 'Isolated 3-priority profile vault + dual Personal/Global matcher' },
  { stage: '6', objective: 'Report generation and distribution', layer: 'Daily 2–5 quota governor, cluster consolidation & critical override' },
  { stage: '7', objective: 'Continuous monitoring and historical records', layer: 'Material-delta change detection & full audit archive' },
  { stage: '8', objective: 'Accuracy, reliability and quality testing', layer: 'Deterministic policy test suite, anti-advisory lint & drift audits' },
];
