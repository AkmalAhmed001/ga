export interface PersonaSector {
  id: string;
  label: string;
  domain: 'rates' | 'fx' | 'equities' | 'credit' | 'commodities' | 'crypto' | 'geopolitics' | 'shipping' | 'trade' | 'regulatory';
  assets: string[];
  keywords: string[];
  exposureContext: string;
  rippleDomains: string[];
  alertThreshold: 'low' | 'medium' | 'high';
}

export interface Persona {
  id: string;
  name: string;
  description: string;
  sectors: [PersonaSector, PersonaSector, PersonaSector];
  baseCurrency: string;
  timezone: string;
  convenienceWindow: string;
  dailyReportCap: 2 | 3 | 4 | 5;
  blindSpotAllowance: 0 | 1;
  enableOpportunityAlerts: boolean;
  enableRippleAlerts: boolean;
  rippleDepth: 1 | 2 | 3 | 4 | 5;
}

export const PERSONA_SECTORS: Record<string, PersonaSector> = {
  us_rates: {
    id: 'us_rates', label: 'US Rates & Fed Policy',
    domain: 'rates', assets: ['US10Y', 'US2Y', 'DXY', 'FEDFUNDS'],
    keywords: ['federal reserve', 'fomc', 'fed funds', 'treasury yield', 'cpi', 'pce', 'inflation', 'rate cut', 'rate hike', 'quantitative tightening', 'balance sheet'],
    exposureContext: 'US Treasury duration, dollar funding, rate-sensitive equities',
    rippleDomains: ['fx', 'equities', 'credit', 'em_fx'],
    alertThreshold: 'high',
  },
  eu_rates: {
    id: 'eu_rates', label: 'Eurozone Rates & ECB Policy',
    domain: 'rates', assets: ['BUND10Y', 'EUR/USD', 'ECB_DEPO'],
    keywords: ['ecb', 'european central bank', 'eurozone', 'hicp', 'lagarde', 'deposit facility', 'pepp', 'tltro'],
    exposureContext: 'Euro sovereign duration, EUR funding, European bank equities',
    rippleDomains: ['fx', 'equities', 'credit', 'cee_fx'],
    alertThreshold: 'high',
  },
  jp_rates: {
    id: 'jp_rates', label: 'Japan Rates & BoJ Policy',
    domain: 'rates', assets: ['JGB10Y', 'USD/JPY', 'BOJ_POLICY'],
    keywords: ['bank of japan', 'boj', 'jgb', 'yield curve control', 'yield curve', 'ueda', 'etf buying'],
    exposureContext: 'JGB duration, yen carry trades, Japanese bank equities',
    rippleDomains: ['fx', 'equities', 'credit', 'global_carry'],
    alertThreshold: 'high',
  },
  uk_rates: {
    id: 'uk_rates', label: 'UK Rates & BoE Policy',
    domain: 'rates', assets: ['GILT10Y', 'GBP/USD', 'BOE_BANK_RATE'],
    keywords: ['bank of england', 'boe', 'gilt', 'bailey', 'mps', 'bank rate', 'quantitative tightening'],
    exposureContext: 'Gilt duration, sterling funding, UK mortgage/property exposure',
    rippleDomains: ['fx', 'equities', 'credit', 'property'],
    alertThreshold: 'medium',
  },
  em_rates: {
    id: 'em_rates', label: 'Emerging Market Rates & Central Banks',
    domain: 'rates', assets: ['EMBI', 'CEMBI', 'LOCAL_CURVES'],
    keywords: ['central bank', 'policy rate', 'emerging market', 'capital flow', 'fx reserves', 'sovereign spread'],
    exposureContext: 'EM local currency debt, FX hedging costs, capital flow volatility',
    rippleDomains: ['fx', 'credit', 'commodities', 'geopolitics'],
    alertThreshold: 'medium',
  },
  pk_rates: {
    id: 'pk_rates', label: 'Pakistan Rates & SBP Policy',
    domain: 'rates', assets: ['PKR/USD', 'KSE100', 'SBP_POLICY_RATE', 'T_BILL_3M', 'T_BILL_6M', 'T_BILL_12M', 'PIB_3Y', 'PIB_5Y', 'PIB_10Y', 'KIBOR_1M', 'KIBOR_3M', 'KIBOR_6M', 'KIBOR_12M'],
    keywords: ['state bank of pakistan', 'sbp', 'policy rate', 'kibor', 't-bill', 'pib', 'fx reserves', 'remittances', 'current account', 'circular debt', 'imf tranche', 'eurobond', 'pkr', 'rupee', 'fbr', 'budget', 'fiscal'],
    exposureContext: 'PKR liquidity, T-bill/PIB duration, KIBOR-linked loans, IMF program compliance, sovereign rollover risk',
    rippleDomains: ['commodities', 'equities', 'geopolitics', 'trade'],
    alertThreshold: 'high',
  },

  g10_fx: {
    id: 'g10_fx', label: 'G10 FX & Dollar Dynamics',
    domain: 'fx', assets: ['DXY', 'EUR/USD', 'USD/JPY', 'GBP/USD', 'USD/CHF', 'AUD/USD', 'USD/CAD', 'NZD/USD', 'USD/SEK', 'USD/NOK'],
    keywords: ['dxy', 'dollar index', 'fx intervention', 'carry trade', 'currency war', 'plaza accord', 'swap line'],
    exposureContext: 'Cross-currency funding, dollar liquidity, FX hedge costs',
    rippleDomains: ['rates', 'equities', 'commodities', 'credit'],
    alertThreshold: 'medium',
  },
  em_fx: {
    id: 'em_fx', label: 'EM FX & Capital Flows',
    domain: 'fx', assets: ['PKR/USD', 'INR/USD', 'CNY/USD', 'BRL/USD', 'MXN/USD', 'ZAR/USD', 'TRY/USD', 'IDR/USD'],
    keywords: ['capital outflow', 'fx reserves', 'currency crisis', 'devaluation', 'parallel market', 'black market rate', 'imf program'],
    exposureContext: 'EM revenue conversion, USD debt service, repatriation risk',
    rippleDomains: ['rates', 'credit', 'geopolitics', 'commodities'],
    alertThreshold: 'high',
  },

  us_tech: {
    id: 'us_tech', label: 'US Tech & Semiconductors',
    domain: 'equities', assets: ['NVDA', 'TSM', 'AMD', 'MSFT', 'AAPL', 'GOOGL', 'AMZN', 'META', 'AVGO', 'ASML', 'INTC', 'QCOM', 'MU', 'SMH', 'SOXX', 'SOX'],
    keywords: ['semiconductor', 'ai', 'gpu', 'data center', 'capex', 'nvidia', 'tsmc', 'asm', 'asml', 'lithography', 'chiplet', 'hbm', 'co-packaging', 'export control', 'chips act'],
    exposureContext: 'AI infrastructure capex, semis supply chain, US tech concentration risk',
    rippleDomains: ['rates', 'fx', 'trade', 'geopolitics', 'shipping'],
    alertThreshold: 'high',
  },
  us_banks: {
    id: 'us_banks', label: 'US Banks & Financials',
    domain: 'equities', assets: ['JPM', 'BAC', 'WFC', 'C', 'GS', 'MS', 'KRE', 'XLF'],
    keywords: ['bank', 'basel', 'capital requirement', 'stress test', 'ccar', 'deposit', 'loan loss', 'net interest margin', 'repo', 'treasury', 'fhlb'],
    exposureContext: 'Bank equity, credit exposure, regulatory capital, deposit franchise',
    rippleDomains: ['rates', 'credit', 'regulatory', 'crypto'],
    alertThreshold: 'medium',
  },
  eu_equities: {
    id: 'eu_equities', label: 'European Equities & Industrials',
    domain: 'equities', assets: ['ASML', 'SAP', 'SIE', 'VOW', 'BMW', 'MBG', 'AIR', 'SAN', 'BNP', 'ING', 'STOX50', 'DAX'],
    keywords: ['ecb', 'eurozone', 'german', 'french', 'italian', 'manufacturing', 'pmi', 'ifo', 'zew', 'energy crisis', 'gas', 'russia'],
    exposureContext: 'Eurozone earnings, energy intensity, China exposure, fiscal rules',
    rippleDomains: ['rates', 'fx', 'commodities', 'geopolitics', 'trade'],
    alertThreshold: 'medium',
  },
  pk_equities: {
    id: 'pk_equities', label: 'Pakistan Equities (KSE-100)',
    domain: 'equities', assets: ['KSE100', 'HBL', 'UBL', 'MCB', 'BAFL', 'ENGRO', 'LUCK', 'DGKC', 'PSO', 'OGDC', 'PPL', 'MARI', 'HUBC', 'KAPCO'],
    keywords: ['kse-100', 'kse100', 'pakistan stock', 'psx', 'cement', 'fertilizer', 'oil gas', 'bank', 'textile', 'auto', 'pharma', 'power', 'engineering', 'chemical', 'food', 'tobacco', 'dividend', 'bonus', 'right issue', 'buyback', 'corporate earnings', 'quarterly result', 'profit', 'loss', 'eps'],
    exposureContext: 'KSE-100 beta, sector concentration (banks/cement/fertilizer/oil), foreign flow sensitivity, PKR earnings translation, political risk premium',
    rippleDomains: ['pk_rates', 'commodities', 'geopolitics', 'trade', 'fx'],
    alertThreshold: 'high',
  },
  china_tech: {
    id: 'china_tech', label: 'China Tech & AI',
    domain: 'equities', assets: ['BABA', 'TCEHY', 'JD', 'PDD', 'BIDU', 'NTES', 'KWEB', 'CQQQ', '9988.HK', '0700.HK'],
    keywords: ['alibaba', 'tencent', 'meituan', 'pinduoduo', 'baidu', 'netease', 'deepseek', 'qwen', 'kimi', 'zhipu', 'moonshot', 'china ai', 'chip export', 'us-china tech', 'data security', 'algorithm filing', 'platform economy', 'common prosperity', 'ant group', 'fintech'],
    exposureContext: 'China internet/platform earnings, AI compute demand, regulatory cycles, US listing risk, cross-border capital',
    rippleDomains: ['trade', 'geopolitics', 'rates', 'fx', 'semiconductors'],
    alertThreshold: 'high',
  },

  ig_credit: {
    id: 'ig_credit', label: 'Investment Grade Credit & Spreads',
    domain: 'credit', assets: ['CDX_IG', 'ITRAXX_EUROPE', 'LCDX', 'HYG', 'JNK', 'IG_CORP'],
    keywords: ['credit spread', 'investment grade', 'high yield', 'cds', 'cdx', 'itraxx', 'primary market', 'new issue', 'spread compression', 'spread widening', 'default', 'downgrade', 'upgrade', 'leverage', 'covenant'],
    exposureContext: 'Corporate bond portfolio, credit hedge costs, primary market access, refinancing risk',
    rippleDomains: ['rates', 'equities', 'regulatory', 'geopolitics'],
    alertThreshold: 'medium',
  },
  em_credit: {
    id: 'em_credit', label: 'EM Sovereign & Corporate Credit',
    domain: 'credit', assets: ['EMBI_GLOBAL', 'CEMBI_BROAD', 'EMBI_GD'],
    keywords: ['emerging market', 'sovereign', 'eurobond', 'restructuring', 'default', 'imf', 'paris club', 'china', 'belt road', 'dollar debt', 'local currency'],
    exposureContext: 'EM sovereign bonds, quasi-sovereigns, dollar rollover, China creditor exposure',
    rippleDomains: ['rates', 'fx', 'geopolitics', 'trade', 'commodities'],
    alertThreshold: 'high',
  },

  crude_oil: {
    id: 'crude_oil', label: 'Crude Oil (Brent/WTI) & Energy',
    domain: 'commodities', assets: ['BRENT', 'WTI', 'DUBAI', 'URALS', 'OPEC_OUTPUT', 'EIA_INV', 'API_INV', 'SPR', 'CRACK_SPREAD'],
    keywords: ['brent', 'wti', 'crude', 'opec', 'opec+', 'eia', 'iea', 'api', 'inventory', 'production', 'output', 'spare capacity', 'hormuz', 'strait', 'tanker', 'sanctions', 'iran', 'venezuela', 'russia'],
    exposureContext: 'Energy cost pass-through, petrochemical margins, shipping freight, inflation expectations, fiscal balances of producers',
    rippleDomains: ['fx', 'rates', 'shipping', 'geopolitics', 'equities', 'inflation'],
    alertThreshold: 'high',
  },
  nat_gas: {
    id: 'nat_gas', label: 'Natural Gas & LNG',
    domain: 'commodities', assets: ['HENRY_HUB', 'TTF', 'JKM', 'LNG_SPREAD', 'EU_STORAGE', 'US_STORAGE'],
    keywords: ['lng', 'natural gas', 'henry hub', 'ttf', 'jkm', 'storage', 'pipeline', 'nord stream', 'yamal', 'turkstream'],
    exposureContext: 'Power generation cost, industrial feedstock, LNG shipping, European energy security, US export capacity',
    rippleDomains: ['fx', 'rates', 'shipping', 'geopolitics', 'equities', 'electricity'],
    alertThreshold: 'high',
  },
  metals_mining: {
    id: 'metals_mining', label: 'Industrial Metals & Battery Minerals',
    domain: 'commodities', assets: ['COPPER', 'ALUMINUM', 'ZINC', 'NICKEL', 'LITHIUM', 'COBALT', 'RARE_EARTH', 'IRON_ORE', 'STEEL'],
    keywords: ['copper', 'aluminum', 'nickel', 'lithium', 'cobalt', 'rare earth', 'iron ore', 'steel', 'battery', 'ev', 'solar', 'wind', 'grid', 'transmission', 'electrification', 'mining', 'smelter', 'refinery'],
    exposureContext: 'Energy transition demand, supply concentration (Chile/China/Indonesia/DRC), export restrictions, processing bottlenecks',
    rippleDomains: ['trade', 'geopolitics', 'equities', 'fx', 'shipping'],
    alertThreshold: 'medium',
  },
  agri_softs: {
    id: 'agri_softs', label: 'Agriculture & Soft Commodities',
    domain: 'commodities', assets: ['WHEAT', 'CORN', 'SOYBEAN', 'SUGAR', 'COFFEE', 'COCOA', 'COTTON', 'PALM_OIL', 'RICE', 'DAP', 'UREA', 'POTASH'],
    keywords: ['wheat', 'corn', 'soybean', 'soy', 'sugar', 'coffee', 'cocoa', 'cotton', 'palm oil', 'rice', 'fertilizer', 'urea', 'dap', 'potash', 'crop', 'harvest', 'planting', 'wasde', 'usda', 'fao', 'food security', 'export ban', 'indonesia', 'malaysia', 'brazil', 'argentina', 'ukraine', 'russia', 'black sea', 'grain corridor'],
    exposureContext: 'Food inflation, biofuel demand, fertilizer cost, weather risk, export policy, emerging market fiscal',
    rippleDomains: ['fx', 'rates', 'geopolitics', 'trade', 'inflation', 'em_fx'],
    alertThreshold: 'medium',
  },
  pk_commodities: {
    id: 'pk_commodities', label: 'Pakistan Commodities (Energy, Fertilizer, Cement, Steel)',
    domain: 'commodities', assets: ['HSD_PK', 'MOGAS_PK', 'LNG_PK', 'UREA_PK', 'DAP_PK', 'CEMENT_PK', 'STEEL_PK', 'COAL_PK'],
    keywords: ['ogra', 'diesel', 'hsg', 'moGas', 'lng', 'urea', 'dap', 'fertilizer', 'cement', 'steel', 'coal', 'fuel', 'energy', 'power', 'electricity', 'tariff', 'circular debt', 'capacity payment', 'take-or-pay', 'indus', 'kohat', 'karachi', 'lahore', 'islamabad', 'peshawar', 'quaetta', 'gwadar', 'port qasim', 'bin qasim', 'keamari', 'nh', 'motorway', 'cpec', 'logistics', 'freight', 'trucking', 'haulage'],
    exposureContext: 'HSD/MOGAS/LNG pricing pass-through, fertilizer subsidy/cost, cement/steel input costs, circular debt capacity payments, CPEC logistics corridors',
    rippleDomains: ['pk_rates', 'pk_equities', 'pk_logistics', 'geopolitics', 'fx'],
    alertThreshold: 'high',
  },

  crypto_majors: {
    id: 'crypto_majors', label: 'Major Crypto (BTC/ETH/SOL) & Custody',
    domain: 'crypto', assets: ['BTC', 'ETH', 'SOL', 'BTC_DOM', 'ETH_BTC', 'STABLECOIN_MCAP', 'ETF_FLOWS'],
    keywords: ['bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol', 'etf', 'custody', 'stablecoin', 'tether', 'usdc', 'circle', 'coinbase', 'binance', 'kraken', 'microstrategy', 'miner', 'hashrate', 'difficulty', 'halving', 'ordinals', 'runes', 'layer2', 'rollup', 'eigenlayer', 'restaking', 'defi', 'tvl', 'yield'],
    exposureContext: 'Digital asset custody, ETF flows, stablecoin reserves, miner economics, protocol revenue',
    rippleDomains: ['rates', 'fx', 'regulatory', 'equities', 'credit'],
    alertThreshold: 'high',
  },

  g20_geopolitics: {
    id: 'g20_geopolitics', label: 'G20 Geopolitics, Trade & Sanctions',
    domain: 'geopolitics', assets: ['VIX', 'DXY', 'GOLD', 'SHIPPING_INDEX'],
    keywords: ['g20', 'g7', 'sanctions', 'ofac', 'export control', 'entity list', 'tariff', 'trade war', 'supply chain', 'friendshoring', 'nearshoring', 'decoupling', 'chip', 'semiconductor', 'lithography', 'rare earth', 'critical mineral', 'belt road', 'cpec', 'indopacific', 'quad', 'apec', 'asean', 'eu-china', 'us-china', 'us-eu', 'uk-eu', 'uk-us', 'nato', 'article 5', 'security guarantee', 'defense spending', 'arms transfer'],
    exposureContext: 'Cross-border supply chains, sanction compliance, tariff costs, defense industrial base, critical mineral access',
    rippleDomains: ['trade', 'shipping', 'geopolitics'],
    alertThreshold: 'high',
  },
  me_geopolitics: {
    id: 'me_geopolitics', label: 'Middle East Geopolitics & Energy Security',
    domain: 'geopolitics', assets: ['BRENT', 'WTI', 'GOLD', 'VIX', 'SHIPPING_INDEX', 'INSURANCE_RATE'],
    keywords: ['iran', 'israel', 'saudi', 'uae', 'qatar', 'kuwait', 'bahrain', 'oman', 'yemen', 'houthi', 'hezbollah', 'hamas', 'gaza', 'west bank', 'lebanon', 'syria', 'iraq', 'turkey', 'egypt', 'jordan', 'hormuz', 'bab el-mandeb', 'red sea', 'suez', 'strait', 'tanker', 'shipping', 'insurance', 'war risk', 'premium', 'opec', 'opec+', 'production', 'spare capacity', 'emergency', 'closure'],
    exposureContext: 'Oil supply disruption, shipping rerouting, war-risk insurance, petro-state fiscal, regional capital flight',
    rippleDomains: ['commodities', 'shipping', 'fx', 'rates', 'equities', 'credit'],
    alertThreshold: 'high',
  },
  pk_geopolitics: {
    id: 'pk_geopolitics', label: 'Pakistan Geopolitics (India, Afghanistan, China, US, IMF)',
    domain: 'geopolitics', assets: ['PKR/USD', 'KSE100', 'CDS_PK', 'REMITTANCES'],
    keywords: ['pakistan', 'india', 'kashmir', 'loc', 'afghanistan', 'taliban', 'ttp', 'balochistan', 'cpec', 'china', 'imf', 'world bank', 'adb', 'saudi', 'uae', 'qatar', 'united states', 'aid', 'military', 'f-16', 'drone', 'border', 'trade', 'transit', 'taftan', 'chaman', 'wagah', 'kartarpur', 'indus water', 'water treaty', 'nuclear', 'missile', 'test', 'election', 'parliament', 'supreme court', 'ecp', 'establishment', 'ispr', 'dg ispr', 'corps commander', 'coas', 'dg isi', 'isi', 'intelligence'],
    exposureContext: 'Border tension escalation, IMF program continuity, bilateral aid/rollovers, CPEC security, remittance corridors, nuclear risk premium',
    rippleDomains: ['pk_rates', 'pk_equities', 'pk_commodities', 'fx', 'trade'],
    alertThreshold: 'high',
  },
  shipping_logistics: {
    id: 'shipping_logistics', label: 'Shipping, Logistics & Maritime Chokepoints',
    domain: 'shipping', assets: ['SCFI', 'CCFI', 'BALTIC_DRY', 'CONTAINER_RATE', 'TANKER_RATE', 'LNG_RATE', 'INSURANCE_RATE', 'PORT_CONGESTION'],
    keywords: ['shipping', 'container', 'tanker', 'bulk', 'lng carrier', 'vlcc', 'suezmax', 'aframax', 'panamax', 'capesize', 'handysize', 'freight rate', 'charter rate', 'demurrage', 'port congestion', 'berth', 'terminal', 'crane', 'strike', 'lockout', 'labor', 'union', 'ilot', 'pilotage', 'tug', 'bunker', 'fuel', 'imo', 'imo2020', 'scrubber', 'vlsfo', 'hsfo', 'mgo', 'lng bunker', 'ammonia', 'methanol', 'hydrogen', 'decarbonization', 'eu ets', 'fuel eu', 'corsia', 'cbam'],
    exposureContext: 'Freight cost pass-through, inventory lead times, vessel availability, chokepoint risk, decarbonization compliance cost',
    rippleDomains: ['commodities', 'trade', 'geopolitics', 'equities', 'fx', 'rates'],
    alertThreshold: 'high',
  },
  trade_policy: {
    id: 'trade_policy', label: 'Trade Policy, Tariffs & Supply Chain',
    domain: 'trade', assets: ['CUSTOMS_DATA', 'HS_CODE_FLOWS', 'SUPPLY_CHAIN_INDEX'],
    keywords: ['tariff', 'customs', 'duty', 'anti-dumping', 'countervailing', 'section 301', 'section 232', 'export control', 'ear', 'itar', 'ddtc', 'bis', 'entity list', 'unverified list', 'military end user', 'license', 'eccn', 'usml', 'ccl', 'de minimis', 'rules of origin', 'fta', 'rcep', 'cptpp', 'usmca', 'eu-mercosur', 'afcfta', 'india-uk', 'india-eu', 'india-us', 'uk-cptpp', 'uk-india', 'uk-gcc', 'gcc', 'asean', 'rcep', 'bilateral', 'investment treaty', 'bit', 'isds', 'arbitration', 'investor state', 'forced technology transfer', 'ip theft', 'cyber', 'data localization', 'data flow', 'digital trade', 'services', 'mode 4', 'visa', 'mobility', 'skilled worker', 'talent'],
    exposureContext: 'Tariff cost modeling, supply chain reconfiguration, export license compliance, investment treaty protection, talent mobility',
    rippleDomains: ['geopolitics', 'equities', 'shipping', 'fx', 'rates', 'credit'],
    alertThreshold: 'medium',
  },
  regulatory_policy: {
    id: 'regulatory_policy', label: 'Financial Regulation (Basel, Solvency, MiCA, CFTC, SEC)',
    domain: 'regulatory', assets: ['BANK_CAPITAL', 'INSURANCE_CAPITAL', 'STABLECOIN_RESERVE'],
    keywords: ['basel', 'basel iii', 'basel iv', 'capital requirement', 'rw', 'risk weight', 'output floor', 'cva', 'frtb', 'sa-ccr', 'nsfr', 'lcr', 'leverage ratio', 'tlac', 'mrel', 'sifi', 'g-sib', 'd-sib', 'solvency ii', 'solvency uk', 'mica', 'carf', 'dac8', 'travel rule', 'fatr', 'aml', 'kyc', 'sanctions screening', 'correspondent banking', 'de-risking', 'cryptoasset', 'tokenized', 'stablecoin', 'etf', 'custody', 'settlement', 'clearing', 'ccp', 'csd', 't+1', 't+0', 'atomic settlement', 'dlt', 'permissioned', 'permissionless', 'defi', 'protocol', 'smart contract', 'oracle', 'bridge', 'validator', 'staking', 'slashing'],
    exposureContext: 'Bank/insurance capital allocation, digital asset regulatory perimeter, settlement infrastructure, compliance cost, competitive moat',
    rippleDomains: ['credit', 'crypto', 'equities', 'rates', 'fx', 'geopolitics'],
    alertThreshold: 'medium',
  },
  pk_logistics: {
    id: 'pk_logistics', label: 'Pakistan Logistics (NHA, CPEC, Ports, Trucking)',
    domain: 'shipping', assets: ['NHA_TOLL', 'KPT_THROUGHPUT', 'PQA_THROUGHPUT', 'GWADAR_THROUGHPUT', 'DIESEL_PK', 'TRUCKING_RATE'],
    keywords: ['nha', 'national highway', 'motorway', 'cpec', 'karachi port', 'port qasim', 'gwadar', 'bin qasim', 'keamari', 'trucking', 'haulage', 'freight', 'logistics', 'warehouse', 'cold chain', 'transit', 'taftan', 'chaman', 'wagah', 'kartarpur', 'dry port', 'inland port', 'rail', 'ml-1', 'karachi circular', 'kcr', 'freight corridor', 'cpec western', 'cpec eastern', 'cpec central', 'kashgar', 'khorgos', 'alashankou', 'dostyk', 'aktau', 'baku', 'tbilisi', 'batumi', 'poti', 'constanta', 'odessa', 'novorossiysk', 'tuapse'],
    exposureContext: 'NHA toll revenue, port throughput, diesel cost pass-through, CPEC corridor utilization, transit trade Afghanistan/Central Asia',
    rippleDomains: ['pk_commodities', 'pk_rates', 'pk_equities', 'geopolitics', 'trade'],
    alertThreshold: 'high',
  },
  pk_real_estate: {
    id: 'pk_real_estate', label: 'Pakistan Real Estate (CDA, LDA, DHA, FBR Valuation)',
    domain: 'equities', assets: ['CDA_PLOT', 'LDA_PLOT', 'DHA_PLOT', 'FBR_VALUATION', 'CEMENT_PK', 'STEEL_PK', 'PAINT_PK', 'CABLE_PK', 'TILE_PK'],
    keywords: ['cda', 'capital development', 'islamabad', 'lda', 'lahore development', 'lahore', 'dha', 'defence housing', 'karachi', 'lahore', 'islamabad', 'rawalpindi', 'multan', 'faisalabad', 'gujranwala', 'peshawar', 'quetta', 'fbr', 'valuation', 'property tax', 'capital gains', 'withholding', 'cv', 'dc value', 'fbr value', 'market value', 'stamp duty', 'registration', 'mutation', 'transfer', 'allotment', 'ballot', 'possession', 'development', 'construction', 'cement', 'steel', 'rebar', 'paint', 'cable', 'tile', 'sanitary', 'electric', 'plumbing', 'hvac', 'elevator', 'facade', 'glazing', 'curtain wall'],
    exposureContext: 'Plot price cycles, FBR valuation vs market, construction input costs (cement/steel/paint/cable/tile), regulatory approvals, taxation (CGT/WHT/CV), DHA/CDA/LDA development cycles',
    rippleDomains: ['pk_commodities', 'pk_rates', 'pk_equities', 'geopolitics', 'trade'],
    alertThreshold: 'medium',
  },
  gold_real_yields: {
    id: 'gold_real_yields', label: 'Spot Gold & US Real Yields',
    domain: 'commodities', assets: ['XAU/USD', 'GC1', 'GLD', 'TIPS10Y'],
    keywords: ['gold', 'bullion', 'xau', 'real yield', 'tips', 'central bank gold', 'safe haven', 'comex gold', 'pboc gold'],
    exposureContext: 'Spot gold, central bank bullion accumulation, US real yields, geopolitical safe-haven flows',
    rippleDomains: ['rates', 'fx', 'geopolitics'],
    alertThreshold: 'high',
  },
  usd_jpy_carry: {
    id: 'usd_jpy_carry', label: 'USD/JPY & Yen Carry Unwind',
    domain: 'fx', assets: ['USD/JPY', 'DXY', 'JGB10Y'],
    keywords: ['usd/jpy', 'yen', 'bank of japan', 'boj', 'mof intervention', 'carry trade', 'jgb yield', 'kanda', 'ueda'],
    exposureContext: 'USD/JPY spot, MoF FX intervention risk, BoJ policy normalization, global yen carry-trade unwinds',
    rippleDomains: ['rates', 'equities', 'credit'],
    alertThreshold: 'high',
  },
  us_hyperscalers_defense: {
    id: 'us_hyperscalers_defense', label: 'US Hyperscalers & Defense Primes',
    domain: 'equities', assets: ['MSFT', 'AMZN', 'GOOGL', 'LMT', 'RTX', 'NOC'],
    keywords: ['microsoft', 'amazon', 'aws', 'alphabet', 'google cloud', 'hyperscaler', 'cloud capex', 'antitrust', 'doj', 'lockheed', 'raytheon', 'northrop', 'pentagon', 'defense budget', 'nato'],
    exposureContext: 'US cloud hyperscaler capex/antitrust and Tier-1 US defense prime backlog/procurement',
    rippleDomains: ['geopolitics', 'rates', 'regulatory'],
    alertThreshold: 'high',
  },
  eur_usd_spread: {
    id: 'eur_usd_spread', label: 'EUR/USD & Transatlantic Rate Spread',
    domain: 'fx', assets: ['EUR/USD', 'BUND10Y', 'US10Y'],
    keywords: ['eur/usd', 'euro', 'ecb', 'bund', 'eurozone hicp', 'transatlantic', 'eu tariffs', 'lagarde', 'fed ecb spread'],
    exposureContext: 'EUR/USD FX rate, Fed-ECB rate differential, Eurozone inflation, US-EU trade/tariff shocks',
    rippleDomains: ['rates', 'equities', 'trade'],
    alertThreshold: 'medium',
  },
  copper_industrials: {
    id: 'copper_industrials', label: 'Copper & Industrial Metals',
    domain: 'commodities', assets: ['HG1', 'COPPER', 'FCX', 'SCCO'],
    keywords: ['copper', 'lme copper', 'comex copper', 'freeport', 'china pmi', 'china stimulus', 'electrification', 'grid capex', 'chile mine', 'peru mine', 'smelter'],
    exposureContext: 'Industrial copper futures, LME/COMEX inventories, China industrial stimulus, mine supply disruptions',
    rippleDomains: ['equities', 'fx', 'trade'],
    alertThreshold: 'high',
  },
  dxy_funding: {
    id: 'dxy_funding', label: 'US Dollar Index (DXY) & Funding Stress',
    domain: 'fx', assets: ['DXY', 'SOFR', 'US2Y'],
    keywords: ['dxy', 'dollar index', 'sofr', 'repo rate', 'reverse repo', 'treasury auction', 'fed balance sheet', 'qt', 'dollar funding', 'liquidity stress'],
    exposureContext: 'US Dollar Index strength, SOFR/repo funding spreads, Treasury auction tail risk, Fed QT liquidity drain',
    rippleDomains: ['rates', 'credit', 'equities', 'em_fx'],
    alertThreshold: 'high',
  },
};

export const PREBUILT_PERSONAS: Persona[] = [
  {
    id: 'global_macro',
    name: 'Global Macro Multi-Asset',
    description: 'Rates, FX, Credit across G10 + EM — directional & relative value',
    sectors: [PERSONA_SECTORS.us_rates, PERSONA_SECTORS.g10_fx, PERSONA_SECTORS.ig_credit],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'us_tech_semi',
    name: 'US Tech & Semiconductors',
    description: 'AI infrastructure, semis supply chain, export controls, China competition',
    sectors: [PERSONA_SECTORS.us_tech, PERSONA_SECTORS.china_tech, PERSONA_SECTORS.trade_policy],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 4,
  },
  {
    id: 'energy_commodities',
    name: 'Energy & Commodities',
    description: 'Crude, gas, metals, agri — physical & paper, chokepoints, inventory',
    sectors: [PERSONA_SECTORS.crude_oil, PERSONA_SECTORS.nat_gas, PERSONA_SECTORS.metals_mining],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'em_sovereign_fx',
    name: 'EM Sovereign & FX',
    description: 'EM local rates, dollar debt, currency regimes, IMF programs',
    sectors: [PERSONA_SECTORS.em_rates, PERSONA_SECTORS.em_fx, PERSONA_SECTORS.em_credit],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'pk_macro',
    name: 'Pakistan Macro (Rates + Equities + Commodities)',
    description: 'SBP policy, KSE-100, HSD/urea/cement, IMF, remittances, FX reserves',
    sectors: [PERSONA_SECTORS.pk_rates, PERSONA_SECTORS.pk_equities, PERSONA_SECTORS.pk_commodities],
    baseCurrency: 'PKR', timezone: 'Asia/Karachi', convenienceWindow: '08:00',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 4,
  },
  {
    id: 'pk_logistics_re',
    name: 'Pakistan Logistics & Real Estate',
    description: 'NHA/CPEC/ports, DHA/CDA/LDA plots, cement/steel inputs, diesel',
    sectors: [PERSONA_SECTORS.pk_logistics, PERSONA_SECTORS.pk_real_estate, PERSONA_SECTORS.pk_commodities],
    baseCurrency: 'PKR', timezone: 'Asia/Karachi', convenienceWindow: '08:00',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'pk_geopol_policy',
    name: 'Pakistan Geopolitics & Policy',
    description: 'India/Afghan/China/US/IMF, elections, courts, military, CPEC security',
    sectors: [PERSONA_SECTORS.pk_geopolitics, PERSONA_SECTORS.regulatory_policy, PERSONA_SECTORS.trade_policy],
    baseCurrency: 'PKR', timezone: 'Asia/Karachi', convenienceWindow: '08:00',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'shipping_maritime',
    name: 'Shipping & Maritime Logistics',
    description: 'Container/tanker/LNG rates, chokepoints, insurance, decarbonization',
    sectors: [PERSONA_SECTORS.shipping_logistics, PERSONA_SECTORS.crude_oil, PERSONA_SECTORS.trade_policy],
    baseCurrency: 'USD', timezone: 'Europe/London', convenienceWindow: '08:00',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'crypto_digital',
    name: 'Crypto & Digital Assets',
    description: 'BTC/ETH/SOL custody, ETF flows, stablecoins, regulation, DeFi',
    sectors: [PERSONA_SECTORS.crypto_majors, PERSONA_SECTORS.regulatory_policy, PERSONA_SECTORS.us_rates],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'global_geopolitics',
    name: 'Global Geopolitics & Defense',
    description: 'G20 sanctions, ME energy security, Indo-Pacific, NATO, defense industrial',
    sectors: [PERSONA_SECTORS.g20_geopolitics, PERSONA_SECTORS.me_geopolitics, PERSONA_SECTORS.shipping_logistics],
    baseCurrency: 'USD', timezone: 'Europe/London', convenienceWindow: '08:00',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 4,
  },
  {
    id: 'us_ai_semis_gold_fx',
    name: 'US AI Semis + Gold + USD/JPY',
    description: 'Ultra-specified: NVDA/TSM/ASML/AVGO semis + Spot Gold/real yields + USD/JPY BoJ carry unwind',
    sectors: [PERSONA_SECTORS.us_tech, PERSONA_SECTORS.gold_real_yields, PERSONA_SECTORS.usd_jpy_carry],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'us_megacap_crude_eur',
    name: 'US Cloud/Defense + Crude + EUR/USD',
    description: 'Ultra-specified: MSFT/AMZN/LMT/RTX + Brent/WTI Crude OPEC/Hormuz + EUR/USD Fed-ECB spread',
    sectors: [PERSONA_SECTORS.us_hyperscalers_defense, PERSONA_SECTORS.crude_oil, PERSONA_SECTORS.eur_usd_spread],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
  {
    id: 'us_banks_copper_dxy',
    name: 'US Banks + Copper + DXY Funding',
    description: 'Ultra-specified: JPM/BAC/GS/KRE banks + Copper/LME/China PMI + DXY/SOFR dollar liquidity',
    sectors: [PERSONA_SECTORS.us_banks, PERSONA_SECTORS.copper_industrials, PERSONA_SECTORS.dxy_funding],
    baseCurrency: 'USD', timezone: 'America/New_York', convenienceWindow: '07:30',
    dailyReportCap: 4, blindSpotAllowance: 1,
    enableOpportunityAlerts: true, enableRippleAlerts: true, rippleDepth: 3,
  },
];

export function getPersona(id: string): Persona | undefined {
  return PREBUILT_PERSONAS.find(p => p.id === id);
}

export function getSectorsByDomain(domain: PersonaSector['domain']): PersonaSector[] {
  return Object.values(PERSONA_SECTORS).filter(s => s.domain === domain);
}

export function getAllSectorIds(): string[] {
  return Object.keys(PERSONA_SECTORS);
}