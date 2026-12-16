import { CentralPoolEvent } from './types';

export type ArchetypeSpecificity = 'macro' | 'sector' | 'micro';

export interface ArchetypeSectorMapping {
  sectorId: string;
  degree: 1 | 2 | 3;
  typicalLagHours: number;
  assetsToCheck: string[];
}

export interface EventArchetype {
  code: string;
  title: string;
  specificity: ArchetypeSpecificity;
  domain: 'rates' | 'fx' | 'equities' | 'credit' | 'commodities' | 'crypto' | 'geopolitics' | 'shipping' | 'trade' | 'regulatory';
  /** Trigger groups: an event matches if it hits at least `minGroupHits` distinct signal groups. */
  triggerGroups: string[][];
  minGroupHits: number;
  /** Analytical checklist: mechanisms to verify against TODAY's facts (never copy-paste verbatim). */
  channelsToTest: string[];
  /** Conditions under which textbook market behavior reverses or fails to materialize. */
  regimeInversionConditions: string[];
  /** Structured mapping to persona sectors for cross-portfolio awareness. */
  mappedSectors: ArchetypeSectorMapping[];
}

export interface ArchetypeMatch {
  archetype: EventArchetype;
  matchScore: number; // 0..1
  matchedSignals: string[];
}

export interface HistoricalPrecedentRecord {
  outcomeId: string;
  archetypeCode: string;
  accessionId: string;
  headline: string;
  regimeTag: string;
  observedAt: string;
  moves24h: Record<string, number> | null;
  moves72h: Record<string, number> | null;
}

export const EVENT_ARCHETYPES: EventArchetype[] = [
  // === MACRO & CENTRAL BANKS ===
  {
    code: 'MACRO.CB.FED_HAWKISH_SURPRISE',
    title: 'Federal Reserve Hawkish Rate / Balance-Sheet Shift',
    specificity: 'macro',
    domain: 'rates',
    triggerGroups: [
      ['federal reserve', 'fomc', 'powell', 'fed official', 'fed governor'],
      ['hawkish', 'higher for longer', 'rate hike', 'tighten', 'qt', 'quantitative tightening', 'hold rates', 'inflation sticky', 'dot plot'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'US 2Y/10Y nominal & TIPS real-yield repricing vs pre-announcement expectations',
      'Equity duration multiple compression (long-duration AI/Tech vs rate-sensitive banks)',
      'DXY funding pressure and EM sovereign FX pass-through',
    ],
    regimeInversionConditions: [
      'If 10Y yields fall despite hawkish language, markets may be pricing a policy-error growth scare rather than higher terminal rates',
      'If already 90%+ priced in Fed Funds futures, front-end yields may mean-revert ("sell the rumor, buy the fact")',
    ],
    mappedSectors: [
      { sectorId: 'us_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['US10Y', 'US2Y', 'REAL10Y'] },
      { sectorId: 'dxy_funding', degree: 1, typicalLagHours: 1, assetsToCheck: ['DXY', 'EURUSD', 'USDJPY'] },
      { sectorId: 'gold_real_yields', degree: 1, typicalLagHours: 2, assetsToCheck: ['XAU', 'REAL10Y'] },
      { sectorId: 'us_tech', degree: 2, typicalLagHours: 6, assetsToCheck: ['NDX', 'NVDA'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 6, assetsToCheck: ['JPM', 'SPX'] },
      { sectorId: 'em_fx', degree: 2, typicalLagHours: 24, assetsToCheck: ['DXY', 'USDPKR'] },
    ],
  },
  {
    code: 'MACRO.CB.FED_DOVISH_PIVOT',
    title: 'Federal Reserve Dovish Pivot / Liquidity Facility',
    specificity: 'macro',
    domain: 'rates',
    triggerGroups: [
      ['federal reserve', 'fomc', 'powell', 'fed'],
      ['rate cut', 'dovish', 'liquidity facility', 'emergency facility', 'easing', 'balance sheet expansion', 'pause tightening', 'pivot'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish benign disinflation easing from emergency financial-stability liquidity injection',
      'Real yield compression impact on Gold, long-duration tech, and Bitcoin liquidity',
      'Yield curve steepening (2s10s) impact on bank net interest margins vs credit stress',
    ],
    regimeInversionConditions: [
      'Emergency rate cuts during credit/banking stress often trigger initial equity selloffs before liquidity stabilizes risk assets',
    ],
    mappedSectors: [
      { sectorId: 'us_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['US10Y', 'REAL10Y'] },
      { sectorId: 'gold_real_yields', degree: 1, typicalLagHours: 2, assetsToCheck: ['XAU', 'REAL10Y'] },
      { sectorId: 'crypto_majors', degree: 1, typicalLagHours: 4, assetsToCheck: ['BTC', 'DXY'] },
      { sectorId: 'us_tech', degree: 2, typicalLagHours: 6, assetsToCheck: ['NDX', 'NVDA'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 12, assetsToCheck: ['JPM', 'SPX'] },
    ],
  },
  {
    code: 'MACRO.INFLATION.US_CORE_CPI_SURPRISE',
    title: 'US Core Inflation (CPI / PCE) Surprise',
    specificity: 'macro',
    domain: 'rates',
    triggerGroups: [
      ['cpi', 'core cpi', 'pce', 'core pce', 'inflation print', 'consumer price', 'producer price', 'ppi'],
      ['surprise', 'hotter', 'cooler', 'above forecast', 'below forecast', 'accelerates', 'stalls', 'rebounds', 'beats estimates'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Services/shelter stickiness vs goods/energy pass-through',
      'Immediate repricing in US 2Y yield, 10Y TIPS real yield, and DXY',
      'Cross-asset divergence: check whether equities and bonds move together (inflation regime) or opposite (growth regime)',
    ],
    regimeInversionConditions: [
      'Cooler CPI driven by collapsing demand can hurt cyclical equities (Copper, Banks) even as 10Y yields fall',
    ],
    mappedSectors: [
      { sectorId: 'us_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['US10Y', 'REAL10Y'] },
      { sectorId: 'gold_real_yields', degree: 1, typicalLagHours: 1, assetsToCheck: ['XAU', 'DXY'] },
      { sectorId: 'dxy_funding', degree: 1, typicalLagHours: 1, assetsToCheck: ['DXY', 'EURUSD'] },
      { sectorId: 'us_hyperscalers_defense', degree: 2, typicalLagHours: 6, assetsToCheck: ['SPX', 'MSFT'] },
    ],
  },
  {
    code: 'MACRO.LIQUIDITY.SOVEREIGN_STRESS',
    title: 'Sovereign Debt / Auction / Fiscal Liquidity Stress',
    specificity: 'macro',
    domain: 'credit',
    triggerGroups: [
      ['treasury auction', 'sovereign debt', 'gilt', 'bond vigilante', 'fiscal deficit', 'debt ceiling', 'sovereign downgrade', 'tail auction', 'term premium'],
      ['yield spike', 'stress', 'liquidity', 'selloff', 'downgrade', 'warning', 'surge', 'volatility', 'funding'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Term premium widening at the long end (10Y/30Y) vs front-end policy expectations',
      'Safe-haven behavior: whether Gold decouples higher even as real yields rise (fiscal dominance signal)',
      'Contagion to bank HTM bond portfolios and EM sovereign spreads',
    ],
    regimeInversionConditions: [
      'If central bank signals backstop/yield-curve support, long-end yields can snap lower while currency weakens',
    ],
    mappedSectors: [
      { sectorId: 'us_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['US10Y', 'VIX'] },
      { sectorId: 'gold_real_yields', degree: 1, typicalLagHours: 4, assetsToCheck: ['XAU', 'US10Y'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 12, assetsToCheck: ['JPM', 'SPX'] },
      { sectorId: 'em_fx', degree: 2, typicalLagHours: 24, assetsToCheck: ['DXY', 'USDPKR'] },
    ],
  },

  // === FX & CROSS-BORDER RATE SPREADS ===
  {
    code: 'FX.BOJ.CARRY_UNWIND',
    title: 'Bank of Japan Normalization / Yen Carry Unwind',
    specificity: 'sector',
    domain: 'fx',
    triggerGroups: [
      ['bank of japan', 'boj', 'ueda', 'jgb', 'yen', 'usdjpy', 'usd/jpy', 'tokyo'],
      ['hike', 'normalization', 'yield curve', 'intervention', 'carry trade', 'taper', 'balance sheet', 'tightening', 'rate increase'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'USD/JPY spot velocity and JGB–US Treasury yield spread compression',
      'De-leveraging spillover from Yen-funded carry positions into high-beta US AI/Semis and Crypto',
      'VIX term-structure reaction indicating systematic volatility-control selling',
    ],
    regimeInversionConditions: [
      'If BoJ hike is telegraphed and paired with dovish forward guidance, USD/JPY can weaken (yen falls) instead of triggering a carry unwind',
    ],
    mappedSectors: [
      { sectorId: 'usd_jpy_carry', degree: 1, typicalLagHours: 0, assetsToCheck: ['USDJPY', 'VIX'] },
      { sectorId: 'us_tech', degree: 2, typicalLagHours: 6, assetsToCheck: ['NDX', 'NVDA'] },
      { sectorId: 'crypto_majors', degree: 2, typicalLagHours: 6, assetsToCheck: ['BTC', 'VIX'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 12, assetsToCheck: ['US10Y'] },
    ],
  },
  {
    code: 'FX.ECB_FED.RATE_SPREAD_SHIFT',
    title: 'ECB / Eurozone Inflation & Policy Divergence vs Fed',
    specificity: 'sector',
    domain: 'fx',
    triggerGroups: [
      ['ecb', 'european central bank', 'lagarde', 'eurozone', 'bund', 'eurusd', 'eur/usd'],
      ['rate cut', 'rate hike', 'core services', 'inflation', 'divergence', 'hawkish', 'dovish', 'recession', 'pmi'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'US–German 2Y spread movement and EUR/USD response',
      'Multinational US Mega-Cap FX translation effect (large EU revenue share)',
      'DXY mechanical impact (EUR is ~57.6% of DXY basket) cascading into commodities',
    ],
    regimeInversionConditions: [
      'A hawkish ECB during weak Eurozone PMI growth can fail to lift EUR if markets price stagflation risk',
    ],
    mappedSectors: [
      { sectorId: 'eur_usd_spread', degree: 1, typicalLagHours: 0, assetsToCheck: ['EURUSD', 'DXY'] },
      { sectorId: 'dxy_funding', degree: 1, typicalLagHours: 1, assetsToCheck: ['DXY', 'EURUSD'] },
      { sectorId: 'us_hyperscalers_defense', degree: 2, typicalLagHours: 24, assetsToCheck: ['MSFT', 'SPX'] },
    ],
  },
  {
    code: 'FX.DXY.DOLLAR_FUNDING_SQUEEZE',
    title: 'US Dollar Liquidity / Offshore Funding Tightening',
    specificity: 'sector',
    domain: 'fx',
    triggerGroups: [
      ['dollar index', 'dxy', 'dollar funding', 'cross-currency basis', 'eurodollar', 'fx reserves', 'capital outflow', 'greenback'],
      ['surge', 'squeeze', 'shortage', 'tightening', 'intervention', 'strength', 'stress', 'rally'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'DXY momentum vs commodities denominator drag (Copper, Crude, Gold)',
      'EM sovereign USD debt service stress and central bank reserve drawdowns',
      'US multinational revenue headwinds vs domestic US bank funding',
    ],
    regimeInversionConditions: [
      'If DXY rises solely on US growth outperformance rather than funding stress, US equities and Copper may stay resilient',
    ],
    mappedSectors: [
      { sectorId: 'dxy_funding', degree: 1, typicalLagHours: 0, assetsToCheck: ['DXY', 'EURUSD', 'USDJPY'] },
      { sectorId: 'copper_industrials', degree: 2, typicalLagHours: 6, assetsToCheck: ['COPPER', 'DXY'] },
      { sectorId: 'em_fx', degree: 1, typicalLagHours: 12, assetsToCheck: ['DXY', 'USDPKR'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 24, assetsToCheck: ['JPM', 'SPX'] },
    ],
  },

  // === COMMODITIES, ENERGY & SHIPPING ===
  {
    code: 'COMM.ENERGY.HORMUZ_CHOKEPOINT',
    title: 'Middle East / Strait of Hormuz / Red Sea Maritime Disruption',
    specificity: 'sector',
    domain: 'geopolitics',
    triggerGroups: [
      ['hormuz', 'bab el-mandeb', 'red sea', 'persian gulf', 'iran', 'houthi', 'suez'],
      ['tanker', 'shipping', 'war risk', 'insurance', 'seizure', 'strike', 'escort', 'blockade', 'sanctions', 'crude', 'lng'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish rhetoric/threat from confirmed physical transit disruption or war-risk premium repricing',
      'Brent–WTI spread and prompt crude curve backwardation (confirming physical tightness)',
      'Downstream pass-through to Asian/Pakistan import bills, diesel/OGRA pricing, and US defense contractors',
    ],
    regimeInversionConditions: [
      'If Brent remains flat (<1% move) despite dramatic headlines, physical barrels are still flowing and risk premium is fading',
    ],
    mappedSectors: [
      { sectorId: 'crude_oil', degree: 1, typicalLagHours: 0, assetsToCheck: ['BRENT', 'WTI'] },
      { sectorId: 'shipping_logistics', degree: 1, typicalLagHours: 2, assetsToCheck: ['BRENT', 'VIX'] },
      { sectorId: 'us_hyperscalers_defense', degree: 2, typicalLagHours: 6, assetsToCheck: ['SPX', 'BRENT'] },
      { sectorId: 'pk_rates', degree: 2, typicalLagHours: 48, assetsToCheck: ['BRENT', 'USDPKR'] },
      { sectorId: 'pk_logistics', degree: 3, typicalLagHours: 72, assetsToCheck: ['BRENT'] },
    ],
  },
  {
    code: 'COMM.ENERGY.OPEC_SUPPLY_SHOCK',
    title: 'OPEC+ Production Quota / Supply Policy Shift',
    specificity: 'sector',
    domain: 'commodities',
    triggerGroups: [
      ['opec', 'opec+', 'saudi aramco', 'saudi arabia', 'riyadh', 'oil cartel'],
      ['cut', 'output', 'production', 'quota', 'barrels', 'unwind', 'voluntary', 'supply increase', 'compliance'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Actual barrels removed/added vs market consensus and spare-capacity credibility',
      'Headline inflation pass-through to US 10Y breakevens and central bank rate paths',
      'Energy-importing EM external balances (Pakistan, India, Eurozone)',
    ],
    regimeInversionConditions: [
      'An OPEC+ cut motivated by collapsing global demand often fails to sustain a crude rally beyond 24–48h',
    ],
    mappedSectors: [
      { sectorId: 'crude_oil', degree: 1, typicalLagHours: 0, assetsToCheck: ['BRENT', 'WTI'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 24, assetsToCheck: ['US10Y', 'BRENT'] },
      { sectorId: 'eur_usd_spread', degree: 2, typicalLagHours: 24, assetsToCheck: ['EURUSD', 'BRENT'] },
      { sectorId: 'pk_rates', degree: 2, typicalLagHours: 48, assetsToCheck: ['BRENT', 'USDPKR'] },
    ],
  },
  {
    code: 'COMM.GOLD.REAL_YIELD_DIVERGENCE',
    title: 'Gold Macro Driver: Real Yields / Central Bank Reserve Accumulation',
    specificity: 'sector',
    domain: 'commodities',
    triggerGroups: [
      ['gold', 'bullion', 'xau', 'precious metals', 'pboc gold', 'central bank reserves'],
      ['real yield', 'tips', 'reserve', 'central bank buying', 'safe haven', 'record high', 'de-dollarization', 'etf inflow', 'outflow'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Compare Spot Gold (XAU) move against 10Y TIPS real yield and DXY — identify whether classic inverse correlation holds or breaks',
      'Sovereign reserve diversification vs speculative futures positioning',
    ],
    regimeInversionConditions: [
      'During acute margin-call liquidity crashes (VIX spike >30), Gold can briefly sell off alongside equities to raise USD cash before rebounding',
    ],
    mappedSectors: [
      { sectorId: 'gold_real_yields', degree: 1, typicalLagHours: 0, assetsToCheck: ['XAU', 'REAL10Y', 'DXY'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 6, assetsToCheck: ['DXY', 'XAU'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 12, assetsToCheck: ['REAL10Y', 'US10Y'] },
    ],
  },
  {
    code: 'COMM.METALS.CHINA_COPPER_STIMULUS',
    title: 'Copper & Industrial Metals: China Stimulus / Grid & Mine Supply',
    specificity: 'sector',
    domain: 'commodities',
    triggerGroups: [
      ['copper', 'industrial metals', 'lme', 'iron ore', 'smelter', 'china stimulus', 'pboc', 'grid'],
      ['stimulus', 'infrastructure', 'mine disruption', 'strike', 'deficit', 'inventory', 'pmi', 'manufacturing', 'tariff', 'fiscal package'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish verbal stimulus pledges from funded fiscal/credit impulse (TSF, local bond issuance)',
      'Physical supply tightness (mine outages, TC/RC treatment charges) vs global cyclical demand',
      'Cross-check against US bank cyclicals, DXY, and AI data-center power/grid demand narrative',
    ],
    regimeInversionConditions: [
      'If Copper rallies on a mine strike while global PMIs contract, it acts as an input-cost headwind rather than a cyclical growth confirmation',
    ],
    mappedSectors: [
      { sectorId: 'copper_industrials', degree: 1, typicalLagHours: 0, assetsToCheck: ['COPPER', 'DXY'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 24, assetsToCheck: ['JPM', 'SPX'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 12, assetsToCheck: ['DXY', 'COPPER'] },
    ],
  },

  // === ULTRA-SPECIFIC MICRO / US STOCKS ===
  {
    code: 'MICRO.SEMIS.US_EXPORT_CONTROL',
    title: 'US / Allied Semiconductor Export Controls & Entity List Actions',
    specificity: 'micro',
    domain: 'trade',
    triggerGroups: [
      ['semiconductor', 'chip', 'nvidia', 'asml', 'tsmc', 'amd', 'broadcom', 'gpu', 'lithography', 'ai chip'],
      ['export control', 'bis', 'commerce department', 'entity list', 'restriction', 'ban', 'license', 'china', 'waiver', 'tariff'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Verify regulatory stage: rumor/draft rule vs formal BIS Federal Register notice vs narrow exemption/waiver',
      'Revenue-at-risk split across GPU designers (NVDA/AMD), wafer foundry (TSM), and WFE lithography (ASML)',
      'Retaliation channel: Chinese rare-earth/gallium restrictions or domestic substitution acceleration',
    ],
    regimeInversionConditions: [
      'Narrower-than-feared final rules or hyperscaler demand backfilling lost China orders can trigger relief rallies in affected chipmakers',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NVDA', 'NDX'] },
      { sectorId: 'us_hyperscalers_defense', degree: 2, typicalLagHours: 12, assetsToCheck: ['MSFT', 'NDX'] },
      { sectorId: 'china_tech', degree: 1, typicalLagHours: 6, assetsToCheck: ['NDX', 'NVDA'] },
      { sectorId: 'trade_policy', degree: 1, typicalLagHours: 24, assetsToCheck: ['SPX', 'DXY'] },
    ],
  },
  {
    code: 'MICRO.SEMIS.AI_CAPEX_REVISION',
    title: 'Hyperscaler AI Capex / Data-Center GPU Demand Revision',
    specificity: 'micro',
    domain: 'equities',
    triggerGroups: [
      ['nvidia', 'tsmc', 'broadcom', 'microsoft', 'amazon', 'alphabet', 'meta', 'hyperscaler', 'data center', 'data centre'],
      ['capex', 'capital expenditure', 'gpu', 'ai spend', 'order', 'backlog', 'guidance', 'earnings', 'cloud growth', 'power constraint'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Separate capex acceleration (positive for semis/copper/power) from ROI skepticism (potential margin drag for hyperscalers)',
      'Supply-chain bottlenecks: CoWoS packaging, HBM memory, and grid power availability',
      'Secondary spillover into Copper (grid/data-center wiring) and Nasdaq concentration risk',
    ],
    regimeInversionConditions: [
      'Rising hyperscaler capex without matching cloud revenue acceleration can lift semis (NVDA/AVGO) while pressuring hyperscaler multiples (MSFT/AMZN)',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NVDA', 'NDX'] },
      { sectorId: 'us_hyperscalers_defense', degree: 1, typicalLagHours: 0, assetsToCheck: ['MSFT', 'NDX', 'SPX'] },
      { sectorId: 'copper_industrials', degree: 2, typicalLagHours: 24, assetsToCheck: ['COPPER'] },
    ],
  },
  {
    code: 'MICRO.BANKS.CREDIT_STRESS_NIM',
    title: 'US Banking Credit Quality / NIM / Regulatory Capital Shift',
    specificity: 'micro',
    domain: 'credit',
    triggerGroups: [
      ['jpmorgan', 'bank of america', 'goldman sachs', 'citigroup', 'wells fargo', 'regional bank', 'cre', 'commercial real estate', 'basel iii', 'fdic'],
      ['provision', 'credit loss', 'net interest', 'nim', 'deposit', 'capital requirement', 'stress test', 'charge-off', 'default', 'delinquency'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Idiosyncratic single-bank issue vs systemic CRE / consumer credit deterioration',
      'Deposit beta & yield curve shape (2s10s) impact on net interest income',
      'Regulatory relief (Basel III endgame watering down) vs tightening capital buffers',
    ],
    regimeInversionConditions: [
      'Higher loan-loss provisions paired with strong trading/IB fees at money-center banks (JPM/GS) can diverge sharply from regional bank stress (KRE)',
    ],
    mappedSectors: [
      { sectorId: 'us_banks', degree: 1, typicalLagHours: 0, assetsToCheck: ['JPM', 'SPX', 'VIX'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 12, assetsToCheck: ['US10Y', 'US2Y'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 24, assetsToCheck: ['DXY', 'VIX'] },
    ],
  },
  {
    code: 'MICRO.DEFENSE.BUDGET_CONTRACT_SURGE',
    title: 'Defense Procurement / Supplemental Military Budget / Conflict Escalation',
    specificity: 'micro',
    domain: 'geopolitics',
    triggerGroups: [
      ['lockheed', 'raytheon', 'rtx', 'northrop', 'pentagon', 'nato defense', 'defense budget', 'munitions', 'missile defense'],
      ['contract', 'supplemental', 'appropriations', 'order', 'backlog', 'spending', 'escalation', 'procurement', 'billion'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish multi-year appropriations authorization from immediate backlog/margin conversion',
      'Fiscal deficit spillover if funded via incremental sovereign debt issuance',
    ],
    regimeInversionConditions: [
      'Supply-chain cost inflation or fixed-price contract overruns can offset top-line defense order growth',
    ],
    mappedSectors: [
      { sectorId: 'us_hyperscalers_defense', degree: 1, typicalLagHours: 0, assetsToCheck: ['SPX', 'VIX'] },
      { sectorId: 'crude_oil', degree: 2, typicalLagHours: 6, assetsToCheck: ['BRENT', 'WTI'] },
      { sectorId: 'gold_real_yields', degree: 2, typicalLagHours: 6, assetsToCheck: ['XAU'] },
    ],
  },

  // === TRADE, PAKISTAN & CRYPTO ===
  {
    code: 'TRADE.TARIFF.ESCALATION_OR_REVERSAL',
    title: 'Sovereign Tariff Announcement, Retaliation, or Policy Reversal',
    specificity: 'macro',
    domain: 'trade',
    triggerGroups: [
      ['tariff', 'duties', 'trade war', 'ustr', 'import tax', 'retaliatory tariff', 'customs'],
      ['impose', 'announce', 'delay', 'exempt', 'waiver', 'reverse', 'narrow', 'retaliate', 'percent', '%'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Verify legal enforceability and effective date vs negotiating rhetoric or subsequent delay/exemption',
      'First-order inflation impulse vs second-order global growth/capex drag',
      'FX offset: currency depreciation in targeted exporter nations vs DXY strength',
    ],
    regimeInversionConditions: [
      'A tariff reversal or targeted carve-out triggers rapid short-covering in trade-sensitive equities (Semis, Copper, EUR/USD)',
    ],
    mappedSectors: [
      { sectorId: 'trade_policy', degree: 1, typicalLagHours: 0, assetsToCheck: ['SPX', 'DXY'] },
      { sectorId: 'us_tech', degree: 2, typicalLagHours: 6, assetsToCheck: ['NVDA', 'NDX'] },
      { sectorId: 'copper_industrials', degree: 2, typicalLagHours: 12, assetsToCheck: ['COPPER', 'DXY'] },
      { sectorId: 'eur_usd_spread', degree: 2, typicalLagHours: 6, assetsToCheck: ['EURUSD', 'DXY'] },
    ],
  },
  {
    code: 'PK.MACRO.IMF_SBP_POLICY',
    title: 'Pakistan IMF Tranche / SBP Policy Rate / External Account Event',
    specificity: 'sector',
    domain: 'rates',
    triggerGroups: [
      ['pakistan', 'sbp', 'state bank of pakistan', 'islamabad', 'karachi', 'kse-100', 'psx', 'pkr'],
      ['imf', 'tranche', 'eff', 'policy rate', 'mpc', 'fx reserves', 'eurobond', 'fiscal', 'budget', 'tax'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Staff-level agreement vs Executive Board approval vs disbursement conditions (energy tariffs, tax revenue)',
      'SBP real policy rate buffer vs CPI trajectory and PKR interbank stability',
      'Downstream impact on KSE-100 banks/cement/energy and domestic construction/real-estate financing',
    ],
    regimeInversionConditions: [
      'Strict IMF fiscal/energy conditions can stabilize sovereign Eurobonds and PKR while squeezing near-term domestic industrial margins',
    ],
    mappedSectors: [
      { sectorId: 'pk_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['USDPKR'] },
      { sectorId: 'pk_geopolitics', degree: 1, typicalLagHours: 6, assetsToCheck: ['USDPKR'] },
      { sectorId: 'pk_logistics', degree: 2, typicalLagHours: 48, assetsToCheck: ['USDPKR', 'BRENT'] },
      { sectorId: 'em_fx', degree: 2, typicalLagHours: 24, assetsToCheck: ['DXY', 'USDPKR'] },
    ],
  },
  {
    code: 'PK.ENERGY.OGRA_FUEL_TARIFF',
    title: 'Pakistan OGRA Fuel Price / Gas Tariff / Freight Cost Revision',
    specificity: 'micro',
    domain: 'commodities',
    triggerGroups: [
      ['ogra', 'nepra', 'petroleum levy', 'hsd', 'high speed diesel', 'petrol price', 'gas tariff', 'cpec'],
      ['pakistan', 'notify', 'notifies', 'hike', 'cut', 'revision', 'freight', 'highway', 'logistics', 'power tariff'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Direct diesel/freight cost pass-through to Pakistan highway logistics and food/construction CPI',
      'Linkage back to international gasoil/Brent prices and PKR exchange rate',
    ],
    regimeInversionConditions: [
      'Diesel cuts lower logistics operating costs immediately but can signal lower petroleum levy fiscal revenue if not offset',
    ],
    mappedSectors: [
      { sectorId: 'pk_logistics', degree: 1, typicalLagHours: 0, assetsToCheck: ['BRENT', 'USDPKR'] },
      { sectorId: 'pk_rates', degree: 2, typicalLagHours: 24, assetsToCheck: ['USDPKR'] },
    ],
  },
  {
    code: 'CRYPTO.REG.ETF_CUSTODY_LIQUIDITY',
    title: 'Crypto Regulatory Ruling / Spot ETF Flows / Stablecoin Liquidity',
    specificity: 'sector',
    domain: 'crypto',
    triggerGroups: [
      ['bitcoin', 'ethereum', 'crypto', 'stablecoin', 'usdt', 'usdc', 'sec crypto', 'spot etf', 'coinbase', 'binance'],
      ['etf', 'custody', 'enforcement', 'approval', 'depeg', 'inflow', 'outflow', 'regulation', 'mica', 'liquidity', 'liquidation'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Separate structural institutional access (ETF/custody rules) from short-term leverage liquidations',
      'Cross-check BTC correlation against Nasdaq 100 and global USD liquidity (DXY / real yields)',
    ],
    regimeInversionConditions: [
      'Regulatory clarity that increases compliance costs can still be constructive for institutional custody flows over medium horizons',
    ],
    mappedSectors: [
      { sectorId: 'crypto_majors', degree: 1, typicalLagHours: 0, assetsToCheck: ['BTC', 'ETH'] },
      { sectorId: 'us_tech', degree: 3, typicalLagHours: 24, assetsToCheck: ['NDX', 'BTC'] },
    ],
  },

  // === EXPANDED MACRO, LABOR, NON-FED CENTRAL BANKS & FISCAL ===
  {
    code: 'MACRO.LABOR.US_NFP_SURPRISE',
    title: 'US Non-Farm Payrolls / Unemployment / Wage Growth Surprise',
    specificity: 'macro',
    domain: 'rates',
    triggerGroups: [
      ['nonfarm payroll', 'non-farm payroll', 'jobs report', 'unemployment rate', 'jobless claims', 'average hourly earnings', 'labor market'],
      ['surprise', 'beats', 'misses', 'jumps', 'drops', 'revisions', 'cooling', 'hotter', 'recession', 'sahm'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Separate payroll headline from prior-month revisions, unemployment rate, and average hourly earnings',
      'Identify active regime: whether weak jobs trigger a dovish-cut rally or a growth-scare equity selloff',
      'Immediate 2Y/10Y Treasury, DXY, USD/JPY, and US Bank cyclical response',
    ],
    regimeInversionConditions: [
      'Weak payrolls lift Nasdaq/Gold only when unemployment stays contained; a sharp unemployment spike flips equities risk-off while Treasuries rally',
    ],
    mappedSectors: [
      { sectorId: 'us_rates', degree: 1, typicalLagHours: 0, assetsToCheck: ['US10Y', 'REAL10Y'] },
      { sectorId: 'dxy_funding', degree: 1, typicalLagHours: 0, assetsToCheck: ['DXY', 'USDJPY', 'EURUSD'] },
      { sectorId: 'us_banks', degree: 1, typicalLagHours: 2, assetsToCheck: ['JPM', 'SPX'] },
      { sectorId: 'gold_real_yields', degree: 2, typicalLagHours: 2, assetsToCheck: ['XAU', 'REAL10Y'] },
    ],
  },
  {
    code: 'MACRO.GROWTH.US_ISM_PMI_SHOCK',
    title: 'US / Global ISM Manufacturing & Services PMI / GDP Inflection',
    specificity: 'macro',
    domain: 'rates',
    triggerGroups: [
      ['ism manufacturing', 'ism services', 'pmi', 'gdp', 'retail sales', 'industrial production'],
      ['contraction', 'expansion', 'falls below 50', 'beats', 'misses', 'prices paid', 'new orders', 'slowdown', 'stagflation'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Compare New Orders sub-index (growth) against Prices Paid sub-index (inflation)',
      'Cyclical demand pass-through to Copper, Crude, and US Banks vs long-duration Tech',
    ],
    regimeInversionConditions: [
      'Weak PMI paired with rising Prices Paid (stagflation signal) pressures both bonds and equities simultaneously',
    ],
    mappedSectors: [
      { sectorId: 'copper_industrials', degree: 1, typicalLagHours: 2, assetsToCheck: ['COPPER', 'SPX'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 6, assetsToCheck: ['JPM', 'US10Y'] },
      { sectorId: 'crude_oil', degree: 2, typicalLagHours: 6, assetsToCheck: ['BRENT', 'WTI'] },
    ],
  },
  {
    code: 'MACRO.CB.BOE_GILT_SHIFT',
    title: 'Bank of England Policy / UK CPI / Gilt Market Volatility',
    specificity: 'sector',
    domain: 'rates',
    triggerGroups: [
      ['bank of england', 'boe', 'bailey', 'uk inflation', 'uk cpi', 'gilt', 'uk budget', 'sterling', 'gbp'],
      ['rate cut', 'rate hike', 'hold', 'yield', 'fiscal', 'selloff', 'tightening', 'services inflation'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'UK services inflation stickiness vs GBP/USD and 10Y Gilt–Treasury spread',
      'Spillover from Gilt term-premium shocks into US 10Y and European sovereign yields',
    ],
    regimeInversionConditions: [
      'Rising Gilt yields paired with falling GBP signals fiscal-credibility stress rather than healthy growth',
    ],
    mappedSectors: [
      { sectorId: 'eur_usd_spread', degree: 2, typicalLagHours: 2, assetsToCheck: ['EURUSD', 'GBPUSD', 'DXY'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 6, assetsToCheck: ['US10Y'] },
      { sectorId: 'pk_geopolitics', degree: 2, typicalLagHours: 24, assetsToCheck: ['GBPUSD'] },
    ],
  },
  {
    code: 'MACRO.CB.PBOC_CHINA_EASING',
    title: 'PBoC Monetary Easing / China Fiscal Stimulus / Yuan Fixing Shift',
    specificity: 'sector',
    domain: 'fx',
    triggerGroups: [
      ['pboc', 'people\'s bank of china', 'china central bank', 'beijing', 'yuan', 'cny', 'cnh', 'politburo'],
      ['rrr cut', 'lpr', 'stimulus', 'rate cut', 'fixing', 'devaluation', 'liquidity', 'fiscal', 'property support'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Assess whether easing is monetary-only (limited credit traction) or backed by direct central-government fiscal spending',
      'Direct transmission to Copper, Crude demand expectations, USD/CNY fixing, and China AI/Tech equities',
    ],
    regimeInversionConditions: [
      'A weaker CNY fixing alongside stimulus can strengthen DXY and partially offset commodity gains in USD terms',
    ],
    mappedSectors: [
      { sectorId: 'copper_industrials', degree: 1, typicalLagHours: 2, assetsToCheck: ['COPPER', 'USDCNY'] },
      { sectorId: 'china_tech', degree: 1, typicalLagHours: 2, assetsToCheck: ['NDX', 'USDCNY'] },
      { sectorId: 'crude_oil', degree: 2, typicalLagHours: 12, assetsToCheck: ['BRENT'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 6, assetsToCheck: ['DXY', 'USDCNY'] },
    ],
  },

  // === EXPANDED ULTRA-SPECIFIC US EQUITIES, EARNINGS, AI & MARKET STRUCTURE ===
  {
    code: 'MICRO.EQUITY.MEGACAP_EARNINGS_SURPRISE',
    title: 'US Mega-Cap / Semiconductor Earnings & Forward Guidance Shock',
    specificity: 'micro',
    domain: 'equities',
    triggerGroups: [
      ['nvidia', 'nvda', 'microsoft', 'msft', 'amazon', 'amzn', 'alphabet', 'googl', 'apple', 'aapl', 'meta', 'broadcom', 'avgo', 'tsmc', 'asml', 'amd', 'jpmorgan'],
      ['earnings', 'revenue', 'eps', 'guidance', 'gross margin', 'beats', 'misses', 'outlook', 'quarterly results', 'forecast'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Focus on forward-quarter revenue/gross-margin guidance rather than backward-looking EPS beat',
      'Check index-weight spillover into Nasdaq 100 (NDX), S&P 500 (SPX), and supply-chain peers (foundry, memory, cloud)',
      'Verify options-implied move vs realized after-hours/next-day price action',
    ],
    regimeInversionConditions: [
      'A beat-and-raise can still sell off if whisper numbers were higher or gross margin trajectory compresses sequentially',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NVDA', 'NDX'] },
      { sectorId: 'us_hyperscalers_defense', degree: 1, typicalLagHours: 0, assetsToCheck: ['MSFT', 'SPX', 'NDX'] },
      { sectorId: 'us_banks', degree: 2, typicalLagHours: 6, assetsToCheck: ['JPM', 'SPX'] },
    ],
  },
  {
    code: 'MICRO.AI.MODEL_EFFICIENCY_DISRUPTION',
    title: 'AI Model Breakthrough / Compute-Efficiency Paradigm Shift',
    specificity: 'micro',
    domain: 'equities',
    triggerGroups: [
      ['deepseek', 'openai', 'anthropic', 'gemini', 'open-weight', 'open source ai', 'ai model', 'inference cost', 'llm'],
      ['breakthrough', 'cheaper', 'efficiency', 'training cost', 'distillation', 'benchmark', 'disrupt', 'compute'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Evaluate Jevons paradox (cheaper inference expands total AI compute demand) vs near-term GPU/capex repricing',
      'Separate impact on hardware/foundry suppliers (NVDA/TSM/AVGO) vs cloud/application beneficiaries (MSFT/AMZN/GOOGL)',
    ],
    regimeInversionConditions: [
      'Initial hardware selloffs on efficiency news frequently diverge from hyperscaler/software gains if total inference volume accelerates',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NVDA', 'NDX'] },
      { sectorId: 'china_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NDX', 'NVDA'] },
      { sectorId: 'us_hyperscalers_defense', degree: 1, typicalLagHours: 2, assetsToCheck: ['MSFT', 'SPX'] },
    ],
  },
  {
    code: 'MICRO.SEMIS.FOUNDRY_TAIWAN_SUPPLY',
    title: 'Taiwan Strait / Advanced Foundry (TSMC) Supply-Chain Risk',
    specificity: 'micro',
    domain: 'geopolitics',
    triggerGroups: [
      ['tsmc', 'taiwan', 'taiwan strait', 'hsinchu', 'cowos', '3nm', '2nm', 'euv', 'asml', 'wafer fab'],
      ['drill', 'blockade', 'earthquake', 'outage', 'delay', 'expansion', 'arizona fab', 'subsidy', 'chips act', 'military'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish physical fab disruption (earthquake/power/blockade) from routine military signaling or overseas fab capex',
      'Concentration risk across Apple, NVIDIA, AMD, and Broadcom leading-edge node supply',
      'Safe-haven bid in Gold, USD/JPY, and US Treasuries if geopolitical escalation intensifies',
    ],
    regimeInversionConditions: [
      'Routine PLA drills that leave commercial shipping and fab operations untouched typically fade within 24h',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['NVDA', 'NDX', 'VIX'] },
      { sectorId: 'gold_real_yields', degree: 2, typicalLagHours: 2, assetsToCheck: ['XAU', 'VIX'] },
      { sectorId: 'usd_jpy_carry', degree: 2, typicalLagHours: 2, assetsToCheck: ['USDJPY', 'VIX'] },
      { sectorId: 'shipping_logistics', degree: 2, typicalLagHours: 12, assetsToCheck: ['VIX'] },
    ],
  },
  {
    code: 'MICRO.EQUITY.ANTITRUST_REGULATORY_ACTION',
    title: 'DOJ / FTC / EU Antitrust Enforcement Against Mega-Cap Tech',
    specificity: 'micro',
    domain: 'regulatory',
    triggerGroups: [
      ['doj', 'ftc', 'european commission', 'dma', 'antitrust', 'monopoly', 'regulator'],
      ['google', 'alphabet', 'apple', 'microsoft', 'amazon', 'meta', 'nvidia', 'breakup', 'fine', 'lawsuit', 'remedy', 'probe'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Assess structural remedy risk (forced divestiture/default-search loss) vs manageable one-off monetary fine',
      'Multi-year litigation timeline vs near-term multiple overhang on US Mega-Cap Cloud/Tech',
    ],
    regimeInversionConditions: [
      'Behavioral remedies or fines below 1% of annual free cash flow often produce relief rallies once tail-risk breakup fears clear',
    ],
    mappedSectors: [
      { sectorId: 'us_hyperscalers_defense', degree: 1, typicalLagHours: 1, assetsToCheck: ['MSFT', 'NDX', 'SPX'] },
      { sectorId: 'us_tech', degree: 2, typicalLagHours: 6, assetsToCheck: ['NVDA', 'NDX'] },
    ],
  },
  {
    code: 'MICRO.EQUITY.MA_DEAL_OR_BLOCK',
    title: 'Major M&A Acquisition Announcement or Regulatory Deal Block',
    specificity: 'micro',
    domain: 'equities',
    triggerGroups: [
      ['acquire', 'acquisition', 'merger', 'buyout', 'takeover', 'deal blocked', 'antitrust review'],
      ['billion', 'cash and stock', 'shareholders', 'ftc', 'doj', 'sec 8-k', 'definitive agreement', 'terminated'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Strategic consolidation & investment-banking fee pipeline impact for US Money-Center Banks (JPM/GS)',
      'Regulatory clearance probability and sector valuation read-through',
    ],
    regimeInversionConditions: [
      'Acquirer shares frequently dip on dilution/integration risk even when sector M&A activity lifts bank advisory revenue',
    ],
    mappedSectors: [
      { sectorId: 'us_banks', degree: 1, typicalLagHours: 4, assetsToCheck: ['JPM', 'SPX'] },
      { sectorId: 'us_hyperscalers_defense', degree: 2, typicalLagHours: 6, assetsToCheck: ['SPX', 'NDX'] },
    ],
  },
  {
    code: 'MKT.VOL.VIX_SPIKE_GAMMA_UNWIND',
    title: 'Volatility Regime Shift (VIX Spike / Systematic CTA & Vol-Control Unwind)',
    specificity: 'macro',
    domain: 'equities',
    triggerGroups: [
      ['vix', 'volatility', 'gamma', 'cta', 'vol-control', 'margin call', 'de-leveraging', 'liquidation', 'selloff'],
      ['surge', 'spike', 'above 20', 'above 25', 'above 30', 'forced selling', 'unwind', 'crash', 'rout'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Check whether VIX term structure enters backwardation (acute stress) vs orderly hedging',
      'Cross-asset correlation convergence (equities, crypto, and high-beta FX selling together)',
      'Verify whether safe havens (Gold, US Treasuries, JPY) absorb flows or face temporary cash-raising pressure',
    ],
    regimeInversionConditions: [
      'Extreme VIX spikes (>30–35) without a fundamental credit/recession catalyst often mark mechanical positioning exhaustion',
    ],
    mappedSectors: [
      { sectorId: 'us_tech', degree: 1, typicalLagHours: 0, assetsToCheck: ['VIX', 'NDX', 'NVDA'] },
      { sectorId: 'usd_jpy_carry', degree: 1, typicalLagHours: 0, assetsToCheck: ['USDJPY', 'VIX'] },
      { sectorId: 'gold_real_yields', degree: 2, typicalLagHours: 2, assetsToCheck: ['XAU', 'VIX'] },
      { sectorId: 'crypto_majors', degree: 1, typicalLagHours: 1, assetsToCheck: ['BTC', 'VIX'] },
    ],
  },
  {
    code: 'MKT.CREDIT.HY_SPREAD_DEFAULT_WAVE',
    title: 'Corporate Credit / High-Yield Spread Widening & Private Credit Stress',
    specificity: 'sector',
    domain: 'credit',
    triggerGroups: [
      ['high yield', 'junk bond', 'credit spread', 'private credit', 'leveraged loan', 'default rate', 'bankruptcy', 'chapter 11'],
      ['widen', 'surge', 'stress', 'downgrade', 'distressed', 'refinancing wall', 'loss', 'write-down'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish single-issuer idiosyncratic bankruptcy from broad HY OAS spread widening',
      'Direct exposure for US Banks (loan-loss provisions, leveraged-finance pipelines) and refinancing-sensitive equities',
    ],
    regimeInversionConditions: [
      'Credit stress that forces central-bank liquidity backstops can rapidly compress spreads once intervention is credible',
    ],
    mappedSectors: [
      { sectorId: 'us_banks', degree: 1, typicalLagHours: 4, assetsToCheck: ['JPM', 'SPX', 'VIX'] },
      { sectorId: 'us_rates', degree: 2, typicalLagHours: 12, assetsToCheck: ['US10Y', 'VIX'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 12, assetsToCheck: ['DXY'] },
    ],
  },

  // === EXPANDED COMMODITIES, ENERGY, GEOPOLITICS & PAKISTAN ===
  {
    code: 'COMM.ENERGY.EIA_INVENTORY_SURPRISE',
    title: 'US EIA Weekly Crude / Distillate Inventory & Refinery Utilization Surprise',
    specificity: 'micro',
    domain: 'commodities',
    triggerGroups: [
      ['eia', 'energy information administration', 'crude inventories', 'crude stockpiles', 'cushing', 'distillate', 'refinery'],
      ['draw', 'build', 'surplus', 'deficit', 'million barrels', 'surprise', 'unexpected', 'output', 'exports'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Separate crude build/draw from refined product (gasoline/distillate) demand and net export swings',
      'Confirm whether WTI/Brent prompt spread moves in line with physical inventory data',
    ],
    regimeInversionConditions: [
      'A headline crude draw driven solely by lower imports or hurricane timing often fades once refinery runs normalize',
    ],
    mappedSectors: [
      { sectorId: 'crude_oil', degree: 1, typicalLagHours: 0, assetsToCheck: ['WTI', 'BRENT'] },
      { sectorId: 'pk_logistics', degree: 3, typicalLagHours: 72, assetsToCheck: ['BRENT'] },
    ],
  },
  {
    code: 'COMM.ENERGY.LNG_GAS_SUPPLY_SHOCK',
    title: 'Global LNG / European TTF / Natural Gas Supply Outage',
    specificity: 'sector',
    domain: 'commodities',
    triggerGroups: [
      ['lng', 'natural gas', 'ttf', 'henry hub', 'qatar energy', 'pipeline', 'gas storage', 'freeport lng'],
      ['outage', 'halt', 'freeze', 'strike', 'storage low', 'surge', 'diversion', 'sanctions', 'cutoff'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'European industrial cost competitiveness & EUR/USD terms-of-trade hit',
      'Asian spot LNG bidding competition directly affecting Pakistan power/fertilizer import costs',
    ],
    regimeInversionConditions: [
      'High European gas storage (>85%) or mild winter weather forecasts can absorb short-term LNG outages without lasting EUR drag',
    ],
    mappedSectors: [
      { sectorId: 'crude_oil', degree: 1, typicalLagHours: 0, assetsToCheck: ['BRENT', 'WTI'] },
      { sectorId: 'eur_usd_spread', degree: 2, typicalLagHours: 12, assetsToCheck: ['EURUSD'] },
      { sectorId: 'pk_rates', degree: 2, typicalLagHours: 48, assetsToCheck: ['USDPKR', 'BRENT'] },
    ],
  },
  {
    code: 'COMM.METALS.COPPER_MINE_SUPPLY_SHOCK',
    title: 'Copper / Critical Minerals Mine Disruption, Strike, or Export Ban',
    specificity: 'micro',
    domain: 'commodities',
    triggerGroups: [
      ['copper', 'codelco', 'escondida', 'freeport', 'first quantum', 'chile', 'peru', 'panama', 'rare earth', 'gallium', 'lithium'],
      ['strike', 'mine closure', 'suspension', 'export ban', 'force majeure', 'smelter', 'output cut', 'shortage'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Quantify % of global refined/mined supply offline and duration of disruption',
      'Verify LME/COMEX copper price confirmation and input-cost spillover to grid/EV/semiconductor supply chains',
    ],
    regimeInversionConditions: [
      'Supply disruptions during weak global manufacturing PMIs lift spot copper less than demand-led expansions',
    ],
    mappedSectors: [
      { sectorId: 'copper_industrials', degree: 1, typicalLagHours: 0, assetsToCheck: ['COPPER'] },
      { sectorId: 'us_tech', degree: 3, typicalLagHours: 48, assetsToCheck: ['NVDA', 'COPPER'] },
    ],
  },
  {
    code: 'GEO.SANCTIONS.SECONDARY_FINANCIAL',
    title: 'US OFAC / EU Secondary Sanctions on Banks, Shadow Tankers, or Sovereign Entities',
    specificity: 'sector',
    domain: 'geopolitics',
    triggerGroups: [
      ['ofac', 'treasury sanctions', 'secondary sanctions', 'shadow fleet', 'sanctions package', 'asset freeze', 'swift'],
      ['iran', 'russia', 'china bank', 'tanker', 'oil', 'defense', 'designates', 'blacklist', 'enforcement'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Assess enforcement teeth: secondary banking sanctions (blocking USD clearing) carry far higher impact than symbolic designations',
      'Physical crude/freight rerouting lag and maritime insurance premium pass-through',
    ],
    regimeInversionConditions: [
      'Shadow-fleet rerouting or carve-out wind-down periods can delay physical barrel losses by weeks',
    ],
    mappedSectors: [
      { sectorId: 'crude_oil', degree: 1, typicalLagHours: 6, assetsToCheck: ['BRENT', 'WTI'] },
      { sectorId: 'shipping_logistics', degree: 1, typicalLagHours: 6, assetsToCheck: ['BRENT'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 24, assetsToCheck: ['DXY', 'XAU'] },
      { sectorId: 'gold_real_yields', degree: 2, typicalLagHours: 24, assetsToCheck: ['XAU'] },
    ],
  },
  {
    code: 'FX.EM.SOVEREIGN_DEVALUATION_IMF',
    title: 'Emerging Market Currency Shock / Emergency Rate Hike / Sovereign Restructuring',
    specificity: 'sector',
    domain: 'fx',
    triggerGroups: [
      ['emerging market', 'imf', 'sovereign default', 'debt restructuring', 'fx reserves', 'capital controls', 'devaluation'],
      ['emergency hike', 'currency crisis', 'bailout', 'eurobond', 'paris club', 'spread', 'downgrade', 'tranche'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Distinguish isolated domestic policy slippage from broad DXY-driven EM contagion',
      'Check reserve adequacy ratio, external debt maturity wall, and IMF program conditionality',
    ],
    regimeInversionConditions: [
      'Orthodox emergency rate hikes + credible IMF anchor frequently mark local currency stabilization bottoms rather than further collapse',
    ],
    mappedSectors: [
      { sectorId: 'em_fx', degree: 1, typicalLagHours: 0, assetsToCheck: ['DXY', 'USDPKR'] },
      { sectorId: 'pk_rates', degree: 2, typicalLagHours: 24, assetsToCheck: ['USDPKR'] },
      { sectorId: 'dxy_funding', degree: 2, typicalLagHours: 12, assetsToCheck: ['DXY'] },
    ],
  },
  {
    code: 'PK.EQUITY.CPEC_PRIVATIZATION_DEBT',
    title: 'Pakistan CPEC Energy Debt / SOE Privatization / Circular Debt Reform',
    specificity: 'micro',
    domain: 'geopolitics',
    triggerGroups: [
      ['cpec', 'circular debt', 'ipp', 'privatization', 'pia', 'sif', 'sifc', 'reko diq', 'pakistan power'],
      ['china', 'saudi', 'uae', 'reprofiling', 'agreement', 'tariff', 'investment', 'billion', 'renegotiation'],
    ],
    minGroupHits: 2,
    channelsToTest: [
      'Separate binding sovereign/debt-reprofiling signatures from non-binding MoUs',
      'Fiscal relief to Pakistan circular debt, power tariffs, and KSE-100 energy/banking valuations',
    ],
    regimeInversionConditions: [
      'MoU headlines without disbursement dates or IMF sign-off rarely sustain PKR or KSE-100 reratings',
    ],
    mappedSectors: [
      { sectorId: 'pk_rates', degree: 1, typicalLagHours: 6, assetsToCheck: ['USDPKR'] },
      { sectorId: 'pk_logistics', degree: 1, typicalLagHours: 24, assetsToCheck: ['USDPKR'] },
      { sectorId: 'pk_geopolitics', degree: 1, typicalLagHours: 6, assetsToCheck: ['USDPKR'] },
    ],
  },
];

/**
 * Deterministically classifies a Central Pool event against the analytical archetype library.
 * Single-pass and O(A) per event. Returns top 1–2 matched analytical lenses.
 */
export function classifyEventArchetypes(event: CentralPoolEvent): ArchetypeMatch[] {
  const haystack = [
    event.headline,
    event.sections?.event ?? '',
    event.sections?.context ?? '',
    ...(event.keywords ?? []),
    ...(event.entities ?? []),
  ]
    .join(' ')
    .toLowerCase();

  const matches: ArchetypeMatch[] = [];

  const matchesSignal = (signal: string): boolean => {
    const clean = signal.trim().toLowerCase();
    if (!clean) return false;
    if (/^[a-z0-9]/.test(clean) && /[a-z0-9]$/.test(clean)) {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
    }
    return haystack.includes(clean);
  };

  for (const archetype of EVENT_ARCHETYPES) {
    let groupsHit = 0;
    const matchedSignals: string[] = [];

    for (const group of archetype.triggerGroups) {
      const hit = group.find((signal) => matchesSignal(signal));
      if (hit) {
        groupsHit += 1;
        matchedSignals.push(hit);
      }
    }

    if (groupsHit >= archetype.minGroupHits) {
      const baseScore = groupsHit / archetype.triggerGroups.length;
      const specificityBonus =
        archetype.specificity === 'micro' ? 0.08 : archetype.specificity === 'sector' ? 0.04 : 0;
      matches.push({
        archetype,
        matchScore: Math.min(1, Number((baseScore + specificityBonus).toFixed(3))),
        matchedSignals,
      });
    }
  }

  return matches
    .sort((a, b) => b.matchScore - a.matchScore || b.matchedSignals.length - a.matchedSignals.length)
    .slice(0, 2);
}

/**
 * Builds an anti-copy-paste analytical guideline block for Gemini Multi-Lens synthesis.
 * Explicitly instructs the model to treat archetypes and historical precedents ONLY as
 * hypotheses/channels to test against TODAY'S specific facts and live market pricing.
 */
export function buildAnalyticalLensPromptBlock(params: {
  matches: ArchetypeMatch[];
  precedents: HistoricalPrecedentRecord[];
  currentRegimeSummary: string;
}): string {
  const { matches, precedents, currentRegimeSummary } = params;
  if (matches.length === 0) return '';

  const lines: string[] = [
    'ANALYTICAL LENS GUIDELINE (HYPOTHESIS CHECKLIST ONLY — DO NOT COPY OR PARAPHRASE VERBATIM):',
    'Rule: Analyze TODAY\'s specific facts, actors, numbers, and live market pricing first.',
    'Use the archetype checklist below ONLY to verify which transmission channels and potential regime inversions to test.',
    'Explicitly state where TODAY\'s facts or live market reaction CONFIRM or DIVERGE from historical norms. Never emit boilerplate.',
    `Current Market Regime Anchor: ${currentRegimeSummary}`,
  ];

  for (const m of matches) {
    lines.push(
      `- Matched Analytical Lens [${m.archetype.code} | ${m.archetype.specificity} | signals: ${m.matchedSignals.join(', ')}]:`,
      `  Channels to test against today's facts: ${m.archetype.channelsToTest.join(' ; ')}`,
      `  Regime inversion checks (when textbook move fails): ${m.archetype.regimeInversionConditions.join(' ; ')}`,
      `  Mapped sectors & lags: ${m.archetype.mappedSectors.map((s) => `${s.sectorId}(deg${s.degree},~${s.typicalLagHours}h,[${s.assetsToCheck.join('/')}])`).join(', ')}`
    );
  }

  if (precedents.length > 0) {
    lines.push('Empirical Precedents from Local Outcome Ledger (reference only — compare against current regime):');
    for (const p of precedents.slice(0, 3)) {
      const m24 = p.moves24h
        ? Object.entries(p.moves24h)
            .map(([k, v]) => {
              const isYield = k.toUpperCase() === 'US10Y' || k.toUpperCase() === 'REAL10Y';
              return isYield
                ? `${k}:${v >= 0 ? '+' : ''}${v.toFixed(1)}bps`
                : `${k}:${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
            })
            .join(', ')
        : 'pending';
      lines.push(
        `  * [${p.observedAt.slice(0, 10)} | regime=${p.regimeTag}] "${p.headline}" -> T+24h realized: ${m24}`
      );
    }
  }

  return lines.join('\n');
}

/**
 * Returns the canonical direct primary benchmark symbols (`assetsToCheck`) for an archetype
 * (degree-1 prioritized; includes degree-2 if degree-1 has fewer than 2 assets).
 * Prevents unrelated cross-asset moves from falsely counting as empirical "hits".
 */
export function getArchetypePrimaryAssets(archetypeCode: string): string[] {
  const arch = EVENT_ARCHETYPES.find((a) => a.code === archetypeCode);
  if (!arch) return [];
  const norm = (s: string) => s.replace('/', '').toUpperCase();
  const deg1 = new Set<string>();
  const deg2 = new Set<string>();
  for (const m of arch.mappedSectors) {
    for (const raw of m.assetsToCheck) {
      const sym = norm(raw);
      if (m.degree === 1) deg1.add(sym);
      else if (m.degree === 2) deg2.add(sym);
    }
  }
  if (deg1.size >= 2) return Array.from(deg1);
  return Array.from(new Set([...deg1, ...deg2]));
}
