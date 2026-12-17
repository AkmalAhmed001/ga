# Guardian Angel V-2 — Personal Financial, Commodity, FX & Geopolitical Intelligence System

> **The world moves. Guardian Angel watches.**  
> An autonomous, strictly zero-advisory, zero-bias institutional intelligence engine that ingests verified global, regional, and single-stock feeds in a **single central pass**, cross-checks headlines against **22 live cross-asset prices**, links **multi-day storylines**, synthesizes **multi-event "Whole Picture" impacts (`E1 + E2 + E3`)** tailored to each user's exact 3-stake portfolio, and learns empirically from **realized T+24h / T+72h market outcomes**.  
> **No chat. No opinions. No recommendations. No user-feedback bias loops. Just verified intelligence.**

---

## Table of Contents

1. [WHY — The Problem & Design Philosophy](#1-why--the-problem--design-philosophy)
2. [Permanent Non-Negotiable Invariants](#2-permanent-non-negotiable-invariants)
3. [WHAT — End-to-End Capabilities at a Glance](#3-what--end-to-end-capabilities-at-a-glance)
4. [EVENT LIFECYCLE — From Raw Wire to Tailored Portfolio Dossier](#4-event-lifecycle--from-raw-wire-to-tailored-portfolio-dossier)
5. [HOW — Core Intelligence Modules & Efficiency Architecture](#5-how--core-intelligence-modules--efficiency-architecture)
6. [Data Integration Layer (35 Tracked Providers · 22 Live Prices)](#6-data-integration-layer-35-tracked-providers--22-live-prices)
7. [Seeded 14-Persona Matrix (Including Ultra-Specified US Equities + Commodities + FX)](#7-seeded-14-persona-matrix-including-ultra-specified-us-equities--commodities--fx)
8. [36 Anti-Copy-Paste Analytical Archetypes & Empirical Outcome Ledger](#8-36-anti-copy-paste-analytical-archetypes--empirical-outcome-ledger)
9. [SQLite WAL Schema ("The Central Bible" — 12 Tables)](#9-sqlite-wal-schema-the-central-bible--12-tables)
10. [Strict Zero-Advice, Anti-Bias & Anti-Copy-Paste Guardrails](#10-strict-zero-advice-anti-bias--anti-copy-paste-guardrails)
11. [REST API Reference](#11-rest-api-reference)
12. [Frontend Architecture & Views](#12-frontend-architecture--views)
13. [Repository Map](#13-repository-map)
14. [Quick Start, Environment Variables & Scripts](#14-quick-start-environment-variables--scripts)
15. [Verification Suite, Deterministic Replay & Daily Audit](#15-verification-suite-deterministic-replay--daily-audit)
16. [Security, Reliability & Docker / AWS Deployment](#16-security-reliability--docker--aws-deployment)
17. [Optional Follow-On Roadmap](#17-optional-follow-on-roadmap)

---

## 1. WHY — The Problem & Design Philosophy

Modern market & geopolitical news feeds break down in four ways:

1. **Noise & Alert Fatigue**: Hundreds of syndicated, duplicated, or sensational headlines flood investors every hour with zero filtering against real exposure.
2. **Isolated Headlines Instead of the Whole Picture**: Traditional feeds show *Fed hawkishness*, *NVIDIA export controls*, and *Iran maritime risk* as three unrelated stories — hiding whether those forces are **reinforcing**, **offsetting**, or forming a **domino chain** on a specific portfolio.
3. **LLM Cost Explosion & Hallucination**: Polling feeds or running LLM prompts per user per article (`O(Events × Users)`) wastes tokens, creates inconsistent facts across users, and risks fabricated advice or stale copy-paste boilerplate.
4. **Feedback-Loop Echo Chambers**: Apps that train on user likes/clicks amplify confirmation bias instead of real-world accuracy.

**Guardian Angel solves this with strict architectural separation:**
- **The Central Bible (Single-Pass Global Truth)**: Every source is fetched, sanitized, deduplicated, corroborated, classified, and price-checked **once** centrally — whether serving **14** personas or **1,000**.
- **Isolated User Vaults (Portfolio-Specific Projection)**: Every user defines **3 dedicated stakes** (with tickers, commodities, FX pairs, benchmarks, and exposure notes). The engine evaluates the shared Central Bible independently for each user without cross-user leakage.
- **Empirical Learning (Zero User-Feedback Loops)**: The system learns *only* from **realized T+24h and T+72h cross-asset price moves**, never from user clicks or opinions.

---

## 2. Permanent Non-Negotiable Invariants

| Invariant | Implementation |
|---|---|
| **Zero Advisory / Zero Recommendations** | Never outputs `buy`, `sell`, `short`, `long`, `accumulate`, `trim`, `hedge`, `overweight`, `underweight`, `rotate into`, stop-losses, or price targets. Programmatically validated before SQLite persistence and before UI delivery. |
| **Zero Chat / No Conversational AI** | Strictly an autonomous background sweep pipeline and institutional dossier reader. |
| **Zero User-Feedback Bias Loops** | No thumbs-up/down ranking manipulation. Learning comes solely from objective realized market moves (`archetype_outcomes`). |
| **Hard Daily Ceiling (2–5 Reports)** | Each user's daily briefing cap is clamped to `2..5` reports (`daily_ceiling`). Quiet cycles stay quiet — zero filler. |
| **Max 1/Day Cross-Domain Blind Spot** | Can surface at most **1** unmatched systemic event per day (`systemic_severity >= 90`), and **only** with an explicit causal transmission mechanism (score alone is rejected). |
| **Two-Sided Neutrality** | Every briefing and portfolio matrix evaluates **both** stabilizing/supportive and pressure/headwind channels side-by-side. |
| **Anti-Copy-Paste Grounding** | Archetypes act strictly as *hypothesis checklists* to test against **today's** facts and live pricing — enforced by a 4-gram overlap gate (`<= 30%`). |
| **7-Section Institutional Dossier** | Every canonical dossier follows: `01. Event`, `02. Verification`, `03. Context`, `04. Relevance`, `05. Implications` (positive/negative/neutral), `06. Historical Context`, `07. Uncertainty + Mandatory Boundary Notice`. |
| **Graceful Offline / `429` Fallback** | If `GEMINI_API_KEY` is omitted or quota-limited (`429`), the system degrades smoothly to a zero-boilerplate **Direct Verified Wire** record preserving real facts, links, and metrics. |

---

## 3. WHAT — End-to-End Capabilities at a Glance

- **35 Tracked Providers** (`28` live RSS/Atom institutional & single-stock wires + `6` live market-data endpoints + `1` optional tiered Gemini synthesis engine) — **all 34 primary non-AI sources live-verified** (`0` dead/paywalled/`http://` feeds).
- **22 Live Cross-Asset Market Anchors** (free, no API key required):
  - **Equities / Indices / Volatility / Dollar (Yahoo Finance v8)**: `SPX`, `NDX`, `NVDA`, `MSFT`, `JPM`, `VIX`, `DXY`
  - **US Treasury & Real Yields (FRED CSV)**: `US10Y` (`DGS10`), `REAL10Y` (`DFII10`)
  - **Commodities (Yahoo Finance v8)**: `XAU` (Gold), `BRENT`, `WTI`, `COPPER`
  - **FX (Frankfurter / ECB)**: `EUR/USD`, `GBP/USD`, `USD/JPY`, `USD/CHF`, `USD/CNY`, `USD/INR` (+ extended config)
  - **Crypto & Sentiment (CoinGecko + Coinbase fallback + Alternative.me)**: `BTC`, `ETH`, `SOL` + Fear & Greed Index
- **Live Automatic Regime Classification**: `NEUTRAL_RANGE`, `RATES_REPRICING` (`US10Y >= 4.5%`), `VOLATILITY_SPIKE` (`VIX >= 25`), `CRUDE_SUPPLY_SHOCK` (`Brent/WTI 1D >= 3.5%` or `7D >= 6%`), `NASDAQ_STEEP_DRAWDOWN_7D`, `NASDAQ_MOMENTUM_EXTENSION`.
- **14 Isolated Seeded Personas**: Broad multi-asset, interconnected clusters (Energy → Shipping → Pakistan), specialized desks (Crypto, EM FX), and **3 ultra-specified US Stock + Commodity + FX portfolios**.
- **36 Analytical Event Archetypes (`macro` → `sector` → `micro`)**: 100% referentially validated against `PERSONA_SECTORS`, paired with an empirical T+24h / T+72h outcome ledger.
- **Compound Multi-Event "Whole Picture" Matrix (`E1 + E2 + E3`)**: Maps active events jointly across each user's 3 stakes, identifying **Reinforcing**, **Offsetting**, and **Domino** interactions.
- **Live Headline-vs-Market Confirmation & Divergence Detector**: Classifies every event as `CONFIRMED`, `DIVERGENT`, `UNCONFIRMED_FLAT`, or `NO_LIVE_BENCHMARK`.
- **14-Day Multi-Day Storyline Threading**: Tracks incremental stage shifts (`early_signal → official_statement → formal_action → market_impact → reversal_or_deescalation`) and summarizes *what changed since the prior update*.
- **Scheduled Macro & Earnings Calendar**: 12 recurring institutional catalysts distinguishing `scheduled_release` prints from `unscheduled_shock` events.
- **Per-Persona Transmission Map (Ripples & Opportunities)**: Multi-degree causal spillover paths (`geopolitics → trade → equities`, `rates → fx → equities`, etc.) with estimated lag hours and SVG graph visualization.
- **Automated 90-Day SQLite Retention Pruning**: Keeps `ingested_items`, `decision_audit`, and `market_snapshots` bounded while preserving canonical truth and matured empirical outcomes.

---

## 4. EVENT LIFECYCLE — From Raw Wire to Tailored Portfolio Dossier

Every background sweep (`IntelligenceScheduler.executeSweep`, default interval 15 minutes, mutex-protected against overlapping runs) executes the following pipeline in ~2.5 seconds (RSS + market data):

```
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 1 · SINGLE-PASS INGESTION (O(1) network cost regardless of users)    │
│  • 28 allowlisted HTTPS RSS/Atom/RDF feeds fetched in parallel (8s cap)   │
│  • Parsed via safe regex-based parseRssOrAtomXml() (no XXE, CDATA/HTML    │
│    stripped, strict https:// URL sanitization, SEC 8-K materiality gate)  │
│  • 6 live market-data endpoints polled in parallel (Yahoo v8, FRED,       │
│    ECB/Frankfurter FX, CoinGecko + Coinbase fallback, Fear & Greed)       │
│  • 2 MB response size cap + manual redirect allowlist re-check (max 3)    │
│  • 3-strike Circuit Breakers isolate failing hosts automatically          │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 2 · ATOMIC ACID DEDUPLICATION ("The Central Bible" — SQLite WAL)     │
│  • Gate 1: SHA-256 content hash prevents duplicate raw ingestion          │
│  • Gate 2: cluster_fingerprint merges corroborating reports of the same   │
│    story into one canonical_events row and appends immutable event_deltas │
│  • Independent source provenance roles prevent syndicated repetition      │
│    from inflating corroboration_score                                     │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 3 · LIVE REGIME, OUTCOME MATURATION & ARCHETYPE TAGGING              │
│  • deriveMarketRegimeSnapshot() computes live tag (e.g. RATES_REPRICING)  │
│  • recordMarketSnapshot() persists all 22 live cross-asset prices         │
│  • updateMaturedArchetypeOutcomes() closes pending T+24h & T+72h % moves  │
│  • classifyEventArchetypes() tags events against 36 lenses & logs T0 row  │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 4 · STAGE-1 POST-DEDUP GEMINI ENRICHMENT (Optional, Top 3 Clusters)  │
│  • Runs ONLY if GEMINI_API_KEY is set & quota healthy                     │
│  • Enriches top 3 highest-corroborated Direct Verified Wire clusters      │
│  • Tiered routing: gemini-2.5-flash (default) / gemini-2.5-pro (>=88 sig  │
│    or >=3 corroborating sources)                                          │
│  • Injects Anti-Copy-Paste Analytical Lens + matured empirical precedents │
│  • Validates JSON schema + zero-advice gate before SQLite commit          │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 5 · ISOLATED PER-PERSONA ROUTING (Pure in-memory O(N) scoring)       │
│  For each of the 14 isolated user profiles:                               │
│  • Scores Central Pool events against user's 3 stakes + active regime     │
│  • Routes into Two-Speed lanes:                                           │
│      - prompt_interrupt (immediate high-severity / systemic override)     │
│      - at_convenience   (digest / calm reading window)                    │
│      - suppressed / held (below threshold or daily 2–5 quota reached)     │
│  • Enforces anti-fatigue cooldown (re-alerts ONLY on >=15pt escalation    │
│    crossing >=90 severity)                                                │
│  • Enforces max 1/day causal-mechanism-backed Blind Spot                  │
│  • Computes isolated per-persona RippleAlerts & OpportunityAlerts         │
│  • Records immutable decision_audit rows (every event × persona decision) │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ STEP 6 · STAGE-2 HASH-CACHED WHOLE-PICTURE PROJECTION (E1 + E2 + E3)      │
│  For each persona:                                                        │
│  • buildPortfolioWholePicture() builds Stake × Event Matrix, detects      │
│    Reinforcing / Offsetting / Domino interactions, live market            │
│    confirmation/divergence, and 14-day storyline deltas                   │
│  • Computes deterministic queueHash (profile + regime + event states)     │
│  • CACHE HIT  (queueHash unchanged) -> 0 LLM calls                        │
│  • CACHE MISS (queueHash changed + Gemini active) -> 1 compact JSON call  │
│    gated by auditNeutralityAndBias() + 4-gram overlap <= 30%              │
│  • Persists in user_portfolio_syntheses; routes urgent alerts via Notifier│
└───────────────────────────────────────────────────────────────────────────┘
```

---

## 5. HOW — Core Intelligence Modules & Efficiency Architecture

### Two-Stage LLM Cost Efficiency
Instead of `O(Events × Users)` LLM calls (e.g., `54 events × 14 personas = 756 calls/sweep`), Guardian Angel strictly bounds AI calls:
1. **Stage 1 (Central, Post-Dedup)**: Max **3** corroborated high-significance canonical clusters per sweep (`globalSignificance >= 78`), ranked by `sources.length * 10 + globalSignificance`.
2. **Stage 2 (Per-User Whole-Picture, Hash-Cached)**: At most **1** compact JSON projection per persona **only when `queueHash` changes** (new event, new corroboration delta, severity change, or regime flip). Unchanged queues trigger **0** LLM calls.
3. **100% Functional Without an LLM Key**: When `GEMINI_API_KEY` is unset (or hits `429`), all 34 primary non-AI sources (28 RSS feeds + 6 market-data endpoints), 22 prices, market-regime tagging, confirmation/divergence checks, 36 archetypes, T+24h/T+72h outcome learning, 14-day storylines, per-persona ripples/opportunities, and deterministic Whole-Picture Matrices still operate in full.

### Module Breakdown

| Module | Path | Responsibility |
|---|---|---|
| **Core Policy Engine** | `src/intelligence/engine.ts` | Corroboration scoring (independent provenance roles), `deriveMarketRegimeSnapshot`, catalyst atom decomposition, two-speed distribution routing, anti-fatigue cooldowns, multi-lens Gemini schema & prompt builder, Direct Verified Wire fallback, non-advisory sanitizer, cross-profile comparison matrix. |
| **Compound Whole-Picture Engine** | `src/intelligence/compoundAnalysis.ts` | Combines active routed events (`E1..E5`) into a per-user `Stake × Event Matrix`, auto-resolves `StakeExposureSpec`, classifies cell forces (`pressure`, `supportive`, `two_sided`, `indirect_ripple`, `neutral`), detects `reinforcing` / `offsetting` / `domino` interactions, and computes deterministic `queueHash`. |
| **Analytical Archetype Engine** | `src/intelligence/archetypeEngine.ts` | 36 hierarchical lenses (`macro`, `sector`, `micro`) with multi-group triggers, `channelsToTest`, `regimeInversionConditions`, mapped `PERSONA_SECTORS`, and anti-copy-paste prompt builder (`buildAnalyticalLensPromptBlock`). |
| **Neutrality & Anti-Bias Auditor** | `src/intelligence/neutralityAuditor.ts` | Hard programmatic check for prescriptive advisory wording, sensational/emotional bias adjectives, two-sided symmetry balance, and 4-gram containment overlap (`measurePlaybookOverlap <= 0.30`). |
| **Market Confirmation Engine** | `src/intelligence/marketConfirmation.ts` | Cross-checks headlines against mapped live Yahoo/FRED/Crypto/FX 1D deltas to classify `CONFIRMED`, `DIVERGENT`, `UNCONFIRMED_FLAT`, or `NO_LIVE_BENCHMARK`. |
| **14-Day Storyline Engine** | `src/intelligence/storylineEngine.ts` | Threads related events over a rolling 14-day window by archetype/entity, classifies progression stage, and produces incremental `whatChangedSincePrior` summaries. |
| **Ripple & Opportunity Engine** | `src/intelligence/rippleAnalysis.ts` | BFS traversal across a 31-edge cross-domain transmission graph (`rates`, `fx`, `equities`, `credit`, `commodities`, `crypto`, `geopolitics`, `shipping`, `trade`, `regulatory`) up to depth 3, plus 6 positive/opportunity signal pattern detectors. |
| **Sector Mapping** | `src/intelligence/sectorMapping.ts` | Maps any user's 3 natural-language stakes (`UserPriority`) to canonical `PERSONA_SECTORS` (`getProfileSectors`, `mapPriorityToSectors`). |
| **RSS / Atom Parser** | `src/intelligence/rssParser.ts` | Zero-dependency, XXE-safe XML parser handling RSS 2.0 `<item>`, RDF `<item>`, and Atom `<entry>`, CDATA/entity decoding, strict `https://` link validation, and SEC EDGAR 8-K materiality filtering. |
| **Pakistan Specialist Module** | `src/intelligence/pakistanEnhancements.ts` | Dedicated OGRA petroleum notification parser (`parseOGRA`) and regional domain enhancements. |
| **Opt-In Auto-Calibration** | `src/intelligence/autoCalibration.ts` | Daily weight calibration hook, strictly gated behind `ENABLE_AUTO_CALIBRATION=true` + non-empty `marketHistory` (keep disabled until `>= 20` matured empirical outcomes accumulate). |
| **Multi-Source Collector** | `src/server/multiSourceCollector.ts` | SSRF-allowlisted HTTPS fetcher, 3-strike circuit breaker registry, RSS/Atom polling, Yahoo Finance v8 + FRED CSV + Frankfurter FX + CoinGecko + Fear & Greed polling, Stage-1 & Stage-2 Gemini synthesis. |
| **SQLite WAL Persistence** | `src/server/db.ts` | Built-in Node 22 `node:sqlite` (`DatabaseSync`) managing all 12 tables, atomic `BEGIN IMMEDIATE` batches, outcome maturation, empirical scorecard aggregation, synthesis hash cache, and 90-day pruning. |
| **Background Scheduler** | `src/server/scheduler.ts` | Mutex-locked periodic sweep runner, JSONL structured telemetry logger, daily 22–23 UTC housekeeping (90-day retention prune + opt-in calibration). |
| **Delivery Notifier** | `src/server/notifier.ts` | Routes `prompt_interrupt` alerts (including optional HTTPS webhook `PROMPT_INTERRUPT_WEBHOOK_URL`) and tracks recent delivery receipts per user. |

---

## 6. Data Integration Layer (35 Tracked Providers · 22 Live Prices)

All outbound URLs are enforced against an explicit **HTTPS host allowlist** (`isAllowlistedHttpsUrl`). Plain `http://`, private IPs (`169.254.169.254`, etc.), and non-allowlisted domains are blocked at the network helper level.

### Tier 1 — Primary Official RSS / Atom Feeds (7 Live)
`fed-rss` (Federal Reserve) · `ecb-rss` (ECB) · `boe-rss` (Bank of England) · `sec-edgar-8k` (SEC 8-K Filings, materiality-gated) · `bis-rss` (BIS) · `un-rss` (UN News) · `eia-rss` (US EIA Today in Energy)

### Tier 2 — Global, Regional, Maritime & Single-Stock Wires (21 Live)
- **Macro & Multi-Asset**: `bloomberg-markets`, `ft-markets`, `cnbc-markets`, `cnbc-top`, `marketwatch-top`, `oilprice-main`
- **Single-Stock, Earnings, Tech/AI & Banks**:
  - `yahoo-us-megacaps` — Direct ticker wire (`NVDA, MSFT, AVGO, TSM, JPM, LMT`)
  - `yahoo-commodities-fx` — Direct ETF/ticker wire (`GLD, USO, CPER, UUP, TLT, KRE, ASML, AMD, RTX`)
  - `mw-marketpulse` — MarketWatch real-time equity & bond movers
  - `cnbc-tech` — AI, semiconductors, cloud & Big Tech
  - `cnbc-earnings` — Live quarterly earnings & guidance surprises
  - `cnbc-finance` — US money-center & regional banks, credit & Fed
- **Geopolitics & Maritime**: `bbc-world`, `aljazeera`, `govuk-atom` (GOV.UK / FCDO), `arab-news`, `gcaptain` (Maritime)
- **Pakistan Macro & Business**: `dawn-pakistan`, `dawn-business`, `brecorder` (Business Recorder), `tribune-business` (Express Tribune Business)

### Tier 3 — Market Data & AI Synthesis (7 Tracked)
- `frankfurter-fx` — Live ECB FX rates (EUR, GBP, JPY, CHF, CNY, INR)
- `coingecko-crypto` — Live BTC, ETH, SOL prices & 24h deltas (`coinbase-spot` kept as automatic fallback)
- `fear-greed` — Alternative.me Crypto Fear & Greed sentiment
- `yahoo-equities-fred` — Live Yahoo Finance v8 (`SPX`, `NDX`, `NVDA`, `MSFT`, `JPM`, `VIX`, `DXY`) + FRED CSV (`US10Y`, `REAL10Y`)
- `yahoo-commodities` — Live Yahoo Finance v8 (`XAU` Gold, `BRENT`, `WTI`, `COPPER`)
- `gemini-ai` — Tiered Google Gemini synthesis (`gemini-2.5-flash` / `gemini-2.5-pro`; `Idle` when key is unset)

*(Dead, paywalled, or `http://` legacy feeds remain documented with `enabled: false` in `src/config/feeds.ts`.)*

---

## 7. Seeded 14-Persona Matrix (Including Ultra-Specified US Equities + Commodities + FX)

Every persona has **3 isolated stakes**, a clamped daily cap (`2..5`), max `1` blind spot/day, and its own SQLite dispatch vault & cached `wholePicture` matrix:

| Cluster | User ID | 3 Dedicated Stakes |
|---|---|---|
| **Ultra-Specified US Stocks + Commodity + FX** | `user_us_ai_semis_gold_fx` | US AI Semis & Foundry (`NVDA/AVGO/TSM/ASML`) · Spot Gold & US Real Yields (`XAU/TIPS`) · `USD/JPY` Carry & BoJ/Fed Divergence |
| **Ultra-Specified US Stocks + Commodity + FX** | `user_us_megacap_crude_eur` | US Cloud Hyperscalers & Defense (`MSFT/AMZN/GOOGL/LMT/RTX`) · Brent/WTI Crude & OPEC+/Hormuz · `EUR/USD` & ECB–Fed Rate Spread |
| **Ultra-Specified US Stocks + Commodity + FX** | `user_us_banks_copper_dxy` | US Money-Center Banks & Yield Curve (`JPM/BAC/GS/KRE`) · Copper & Industrial Metals (`HG/LME`) · `DXY` Dollar Index & Global USD Funding |
| **Core POC** | `user_markets` | Broad Global Markets, Rates & Liquidity |
| **Core POC** | `user_nasdaq_crude` | Nasdaq/US Tech · China AI · Brent/WTI Crude & ME Spillovers |
| **Core POC** | `user_pk_politics` | Pakistan / US / UK Fiscal, Trade & Sovereign Policy |
| **Interconnected: Energy → Shipping → PK** | `user_energy_commodities` | Crude Oil, Refined Products & Natural Gas/LNG |
| **Interconnected: Energy → Shipping → PK** | `user_shipping_maritime` | Chokepoints (Hormuz/Bab el-Mandeb), War-Risk & Freight |
| **Interconnected: Energy → Shipping → PK** | `user_pk_macro` | SBP Policy Rate, PKR/IMF External Account & KSE-100 |
| **Interconnected: Energy → Shipping → PK** | `user_pk_logistics_re` | OGRA Diesel/Freight, CPEC Corridors & Pakistan Real Estate |
| **Broad Multi-Asset** | `user_global_macro` | G10 Central Banks, Sovereign Yields & Cross-Asset Liquidity |
| **Broad Multi-Asset** | `user_global_geopolitics` | Sanctions, Export Controls, Alliances & Defense |
| **Specialized / Separate** | `user_em_sovereign_fx` | EM Sovereign Debt, IMF Programs & Local-Currency FX |
| **Specialized / Separate** | `user_crypto_digital` | BTC/ETH Liquidity, Stablecoin Flows & Crypto Regulation |

---

## 8. 36 Anti-Copy-Paste Analytical Archetypes & Empirical Outcome Ledger

Defined in `src/intelligence/archetypeEngine.ts` across three specificity tiers (`macro`, `sector`, `micro`):

- **Central Banks, Inflation & Macro Growth (8)**: `FED_HAWKISH_SURPRISE`, `FED_DOVISH_PIVOT`, `US_CORE_CPI_SURPRISE`, `SOVEREIGN_STRESS`, `US_NFP_SURPRISE`, `US_ISM_PMI_SHOCK`, `BOE_GILT_SHIFT`, `PBOC_CHINA_EASING`
- **FX & Sovereign Rate Spreads (4)**: `FX.BOJ.CARRY_UNWIND`, `FX.ECB_FED.RATE_SPREAD_SHIFT`, `FX.DXY.DOLLAR_FUNDING_SQUEEZE`, `FX.EM.SOVEREIGN_DEVALUATION_IMF`
- **Ultra-Specific US Equities, AI, Earnings & Market Structure (11)**: `US_EXPORT_CONTROL`, `AI_CAPEX_REVISION`, `CREDIT_STRESS_NIM`, `BUDGET_CONTRACT_SURGE`, `MEGACAP_EARNINGS_SURPRISE`, `MODEL_EFFICIENCY_DISRUPTION`, `FOUNDRY_TAIWAN_SUPPLY`, `ANTITRUST_REGULATORY_ACTION`, `MA_DEAL_OR_BLOCK`, `VIX_SPIKE_GAMMA_UNWIND`, `HY_SPREAD_DEFAULT_WAVE`
- **Commodities, Energy & Metals (7)**: `HORMUZ_CHOKEPOINT`, `OPEC_SUPPLY_SHOCK`, `GOLD.REAL_YIELD_DIVERGENCE`, `CHINA_COPPER_STIMULUS`, `EIA_INVENTORY_SURPRISE`, `LNG_GAS_SUPPLY_SHOCK`, `COPPER_MINE_SUPPLY_SHOCK`
- **Trade, Sanctions, Pakistan & Crypto (6)**: `TARIFF.ESCALATION_OR_REVERSAL`, `SECONDARY_FINANCIAL` sanctions, `PK.MACRO.IMF_SBP_POLICY`, `PK.ENERGY.OGRA_FUEL_TARIFF`, `PK.EQUITY.CPEC_PRIVATIZATION_DEBT`, `CRYPTO.REG.ETF_CUSTODY_LIQUIDITY`

**How the learning loop works without becoming repetitive:**
1. Every matched event logs a **T0 observation** in `archetype_outcomes` with current `regime_tag` and live baseline prices.
2. Subsequent sweeps automatically compute realized **T+24h and T+72h % moves** once enough time has elapsed.
3. `db.getArchetypeEmpiricalStats()` aggregates `sampleSize (n)`, `medianMoves24h`, `medianMoves72h`, `hitRate150BpsPct`, and explicitly tags `statisticallyMeaningful: n >= 20` so small samples are never overstated.
4. During synthesis, Gemini receives `channelsToTest` + `regimeInversionConditions` + top empirical precedents with an explicit directive: **analyze TODAY's facts first, test where today's live market confirms or diverges from norms, and never repeat boilerplate verbatim**.

---

## 9. SQLite WAL Schema ("The Central Bible" — 12 Tables)

Powered by Node.js 22 built-in `node:sqlite` (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`):

| Table | Purpose | Retention |
|---|---|---|
| `canonical_events` | Deduplicated global canonical truth records + 7-section dossiers + corroboration metadata | Durable |
| `event_deltas` | Immutable history of corroboration upgrades & material severity changes per `accession_id` | Durable |
| `ingested_items` | SHA-256 raw URL/item dedup hashes (`ingested_at`) | Pruned after `RETENTION_DAYS` (90d) |
| `source_health` | Per-provider status, latency, item counts, failure streak & circuit-breaker timestamps | Durable |
| `user_profiles` | Isolated user stake definitions (`stakes_json`), daily ceiling (`2..5`), blind-spot allowance | Durable |
| `user_dispatches` | Delivered per-user Two-Speed briefing receipts & cooldown state | Durable |
| `decision_audit` | Full audit trail of every `(sweep_id, accession_id, user_id, lane, reason_code)` | Pruned after `RETENTION_DAYS` (90d) |
| `event_archetypes` | Synced catalog of the 36 analytical lenses (`channels_json`, `inversion_json`, `mapped_sectors_json`) | Durable |
| `market_snapshots` | Historical time-series of the 22 live cross-asset prices & `regime_tag` | Pruned after `RETENTION_DAYS` (90d) |
| `archetype_outcomes` | Empirical precedent ledger storing baseline prices and matured T+24h / T+72h % moves | Durable |
| `user_portfolio_syntheses` | Hash-cached (`queue_hash`) Stage-2 per-user Whole-Picture JSON payloads | Durable (1 row/user) |
| `macro_calendar` | 12 recurring scheduled institutional catalyst definitions | Durable |

---

## 10. Strict Zero-Advice, Anti-Bias & Anti-Copy-Paste Guardrails

Every synthesized text passes multiple independent layers:
1. **Strict Advisory Validator**: Blocks prescriptive commands (`buy`, `sell`, `short`, `long`, `accumulate`, `trim`, `hedge`, `overweight`, `underweight`, `rotate into`, `take profit`, `stop-loss`, `price target`, `consider entering`, `attractive entry`, `should invest`).
2. **Sensational / Bias Term Filter**: Blocks hyperbole (`catastrophic`, `skyrocketing`, `doomed`, `bloodbath`, `guaranteed win`, `slam-dunk`, `no-brainer`, `free money`, `unstoppable`).
3. **Two-Sided Symmetry Gate**: Verifies both stabilizing/offsetting and pressure/constraint channels are present (or explicitly states when no opposing catalyst is verified yet).
4. **4-Gram Anti-Copy-Paste Overlap Gate**: Computes 4-gram containment overlap between generated output and all archetype guidelines + prior user briefings; rejects anything `> 30%` overlap.
5. **Safe Fallback on Gate Rejection**: Rejected Stage-1 dossiers revert to `Direct Verified Wire`; rejected Stage-2 syntheses revert to the deterministic `PortfolioWholePicture` matrix.

---

## 11. REST API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | AWS healthcheck: DB readiness, table counts, live/total sources, scheduler state & auth mode |
| `GET` | `/api/auth/verify` | **`ADMIN_SWEEP_TOKEN`** | Verify an admin bearer token (used by the in-memory UI Admin Unlock modal) |
| `GET` | `/api/pool` | Public | Shared Central Intelligence Pool (latest 80 canonical events, strictly user-agnostic) |
| `GET` | `/api/market-context` | Public | Live cross-asset FX, Crypto, US Equities/Indices/VIX/DXY, FRED Yields, Commodities & Sentiment (in-flight deduped) |
| `GET` | `/api/sources` | Public | Health telemetry, latency, error strings, and circuit-breaker state for all 35 tracked providers |
| `GET` | `/api/profiles` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | List all seeded/stored user profiles (14 seeded by default) |
| `PUT` | `/api/profiles/:userId` | **`ADMIN_SWEEP_TOKEN`** | Update a user's 3 stakes, daily ceiling (`2..5`), blind-spot allowance, or validated IANA timezone |
| `GET` | `/api/briefings/:userId` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | Isolated Two-Speed briefings (`distribution`), hash-cached multi-event **`wholePicture`**, dispatches & SQLite receipts |
| `GET` | `/api/briefings/:userId/history` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | Versioned permanent portfolio synthesis archive per user |
| `GET` | `/api/replay` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | Point-in-time historical replay for a user profile (zero lookahead leakage) |
| `GET` | `/api/quality-reviews` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | Independent intelligence quality evaluations & candidate missed events |
| `POST` | `/api/quality-reviews` | **`ADMIN_SWEEP_TOKEN`** | Record an analyst or retrospective quality review |
| `GET` | `/api/archetypes` | Public | All 36 analytical archetype lenses, empirical T+24h/T+72h `empiricalStats`, and recent matured precedents |
| `GET` | `/api/storylines?days=14` | Public | Rolling multi-day storyline threads (`1..30` days) with stage shifts & `whatChangedSincePrior` |
| `GET` | `/api/calendar` | Public | 12 scheduled recurring macro, central bank, energy, Pakistan, and mega-cap earnings catalysts |
| `GET` | `/api/audit?userId=&limit=100` | **`ADMIN_SWEEP_TOKEN`** *(prod default)* | Structured `decision_audit` ledger with lane & reason codes |
| `GET` | `/api/scheduler` | Public | Current scheduler status, interval, last run summary & next scheduled ISO timestamp |
| `POST` | `/api/scheduler` | **`ADMIN_SWEEP_TOKEN`** | Enable/pause background polling or adjust interval (`401` when unauthorized) |
| `POST` | `/api/intelligence/sweep` | **`ADMIN_SWEEP_TOKEN`** | Trigger a manual full sweep or single-source probe (`priorities` validated, `sourceId`, `includeGemini`) |

> Pass `ADMIN_SWEEP_TOKEN` via `Authorization: Bearer <token>` or `x-admin-sweep-token: <token>`. In production (`NODE_ENV=production`), startup fails closed if `ADMIN_SWEEP_TOKEN` is unset, and per-user read routes require it by default (set `REQUIRE_PROFILE_READ_AUTH=false` only for an intentional public read-only preview). In local development (`NODE_ENV!==production`), interactive controls work locally without a token.

---

## 12. Frontend Architecture & Views

Swiss editorial React 19 + Vite 8 + Tailwind CSS v4 SPA (`Fraunces`, `Plus Jakarta Sans`, `IBM Plex Mono`):

- **Briefings View (`src/components/BriefingsView.tsx`)**:
  - **Cross-Asset Strip (`MarketContextStrip.tsx`)**: Click-to-filter live FX, Crypto, `SPX`, `NDX`, `NVDA`, `VIX`, `US10Y`, `REAL10Y`, `DXY`, `XAU`, `BRENT`, `COPPER`, and Sentiment.
  - **Whole-Picture Portfolio Matrix (`WholePicturePanel.tsx`)**: Collapsible `Stake × Event` matrix combining `E1..E5` jointly, Reinforcing/Offsetting/Domino cards, Market Confirmation badges (`Price Confirmed` / `Divergent` / `Muted / Flat`), collapsible 14-day Storylines, and Neutrality Verification score (`100/100`).
  - **Two-Speed Dossier Reader**: Filter tabs (`Today`, `Prompt Interrupt`, `At Convenience`, `Blind Spot`, `Ripple Alerts`, `Opportunities`, `Archive`) + full 7-section institutional dossier pane with compliance & provenance badges.
- **Central Pool View (`src/components/CentralPoolView.tsx`)**:
  - Global ledger table, read-only multi-persona **Profile Comparison Panel** (`ProfileComparisonPanel.tsx`), **Source Health Inspector** (`SourceHealthInspector.tsx`), and interactive SVG **Transmission Map** (`TransmissionMap.tsx`) scoped strictly to the active persona's domains.
- **Priorities View (`src/components/PrioritiesView.tsx`)**: Configure a persona's 3 stakes, keywords, exposure context, and daily ceiling (`2..5`).
- **Architecture View (`src/components/ArchitectureView.tsx`)**: Visual reference of Guardian Angel's permanent rules and layered pipeline.

---

## 13. Repository Map

```
guardian-angel-v2/
├── server.ts                         # Express 4 API + Vite dev / static dist server
├── Dockerfile                        # Multi-stage Node 22-slim reproducible container
├── docker-compose.yml                # Persistent volumes, localhost-only bind, optional Caddy HTTPS (`--profile tls`)
├── Caddyfile                         # Automatic HTTPS reverse proxy config (tls profile)
├── .env.example                      # All supported environment variables
├── .github/workflows/ci.yml          # GitHub Actions CI (lint, test, build, replay)
├── AWS_DEPLOYMENT.md                 # Single-instance AWS deployment notes
├── scripts/
│   ├── check-feeds.ts                # Live HTTPS feed availability verifier
│   ├── replay.ts                     # 9-fixture deterministic offline replay suite
│   ├── daily-audit.ts                # 3-check operational & compliance audit script
│   ├── backup-sqlite-s3.sh           # Verified online SQLite backup (+ optional S3 upload)
│   └── restore-sqlite.sh             # Integrity-checked restore from a snapshot
└── src/
    ├── App.tsx                       # Root SPA, state hydration & active-persona scoping
    ├── config/
    │   ├── feeds.ts                  # 32 feed specs + parseRssOrAtomXml registry
    │   ├── personas.ts               # 35 PERSONA_SECTORS + 14 prebuilt persona blueprints
    │   └── macroCalendar.ts          # 12 recurring scheduled institutional catalysts
    ├── intelligence/
    │   ├── types.ts                  # Core domain, event, profile & alert interfaces
    │   ├── engine.ts                 # Corroboration, regime, routing, cooldown & compliance
    │   ├── compoundAnalysis.ts       # Multi-event Whole-Picture matrix & queueHash
    │   ├── archetypeEngine.ts        # 36 anti-copy-paste analytical lenses
    │   ├── neutralityAuditor.ts      # Zero-advice, anti-bias, symmetry & 4-gram overlap
    │   ├── marketConfirmation.ts     # Live headline-vs-market confirmation & divergence
    │   ├── storylineEngine.ts        # 14-day multi-day storyline & stage-shift tracker
    │   ├── rippleAnalysis.ts         # 31-edge cross-domain BFS ripple & opportunity engine
    │   ├── sectorMapping.ts          # Priority-to-sector deterministic mapper
    │   ├── eventTypes.ts             # Event class & urgency classification
    │   ├── rssParser.ts              # Safe RSS/Atom/RDF parser & SEC 8-K gate
    │   ├── pakistanEnhancements.ts   # OGRA notification parser
    │   ├── autoCalibration.ts        # Opt-in daily weight calibration module
    │   ├── seedData.ts               # 14 seeded isolated personas + sample Central Pool
    │   └── *.test.ts                 # 13 automated test files (117 tests total)
    ├── server/
    │   ├── db.ts                     # SQLite WAL persistence (12 tables)
    │   ├── multiSourceCollector.ts   # Allowlisted HTTPS collector, Yahoo/FRED & Gemini
    │   ├── scheduler.ts              # Mutex scheduler, telemetry & 90d pruning
    │   └── notifier.ts               # Urgent alert webhook & receipt tracker
    └── components/                   # Editorial React 19 UI components
```

---

## 14. Quick Start, Environment Variables & Scripts

### Prerequisites
- **Node.js 22+** (required for built-in `node:sqlite`)
- **npm 10+**

### Local Setup
```bash
git clone https://github.com/AkmalAhmed001/guardian-angel-v2.git
cd guardian-angel-v2
npm install
cp .env.example .env
npm run dev        # Starts API + Vite dev server on http://localhost:3000
```

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```

### Environment Variables (`.env`)
| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | Set `production` to serve prebuilt `dist/` |
| `PORT` | `3000` | HTTP listen port (`0.0.0.0`) |
| `DB_PATH` | `./data/guardian-angel.db` | Durable SQLite WAL database path (mount outside repo on AWS) |
| `LOG_PATH` | `./data/sweeps.jsonl` | Structured JSONL sweep telemetry log path |
| `GEMINI_API_KEY` | *(empty)* | Optional Google Gemini API key (falls back to Direct Verified Wire if unset or `429`) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Stage-1 fast & Stage-2 hash-cached portfolio projection model |
| `GEMINI_PRO_MODEL` | `gemini-2.5-pro` | Deep synthesis model for `globalSignificance >= 88` or `>= 3` corroborating sources |
| `ADMIN_SWEEP_TOKEN` | *(empty)* | Bearer token protecting `POST /api/intelligence/sweep` and `POST /api/scheduler` |
| `PROMPT_INTERRUPT_WEBHOOK_URL` | *(empty)* | Optional `https://` webhook for urgent `prompt_interrupt` dispatches |
| `ENABLE_AUTO_CALIBRATION` | `false` | Opt-in daily calibration hook (keep `false` until `>= 20` matured outcomes exist) |
| `RETENTION_DAYS` | `90` | Rolling retention window (days) for `ingested_items`, `decision_audit`, `market_snapshots` |

### npm Scripts
| Command | Purpose |
|---|---|
| `npm run dev` | Run `tsx server.ts` with Vite HMR middleware |
| `npm start` | Run `tsx server.ts` (serves static `dist/` when `NODE_ENV=production`) |
| `npm run build` | Production Vite SPA build to `dist/` |
| `npm run lint` | Strict TypeScript type-check (`tsc --noEmit`) |
| `npm test` | Run all **117** automated unit & integration tests across 13 test files |
| `npm run replay` | Deterministic offline 9-fixture × 14-persona replay (`126` audit entries) |
| `npm run check:feeds` | Live HTTP verification of every enabled RSS/Atom/JSON source |
| `npm run audit:daily` | 3-check operational health, alert restraint & zero-advisory compliance audit |

---

## 15. Verification Suite, Deterministic Replay & Daily Audit

All quality gates run automatically on every push and pull request via `.github/workflows/ci.yml`:

- **`npm run lint`**: `0` TypeScript errors.
- **`npm test`**: **117 / 117 tests passing** across 13 test files (`package.json` is the source of truth), including:
  - `engine.test.ts` — Core scoring, corroboration & compliance
  - `feeds.test.ts` — Feed registry & XML parser hygiene
  - `v2.test.ts` — SQLite WAL persistence, Gate-1 SHA-256 idempotency, cooldown escalation, SSRF allowlist, SEC 8-K gate, Multi-Lens schema, `429` fallback
  - `ga-regression.test.ts` — 9 real-world regression invariants (differentiation, no unsupported sleeve matches, causal blind spot gate, syndicated 0-pt provenance, unavailable benchmark handling)
  - `attention-worthy.test.ts` — Two-speed routing & strictly read-only comparison matrix
  - `real-world-validation.test.ts` — 6 end-to-end macro/geopolitical evolution scenarios
  - `archetypeEngine.test.ts` — 36 archetypes, `PERSONA_SECTORS` referential integrity, live Yahoo/FRED regime snapshot derivation, T+24h outcome maturation, per-persona ripple activation
  - `institutionalIntegrity.test.ts`, `auditFixes.test.ts`, `analyticalQuality.test.ts` — Point-in-time replay without lookahead, daily-cap/timezone/cooldown fixes, analytical-quality gates
  - `dossierExport.test.ts` — Dossier export
  - `src/server/hardening.test.ts` — Auth (admin + per-user tokens, production fail-closed), CORS, SSRF/webhook safety, advisory filter, database export redaction
  - `compoundAnalysis.test.ts` — Neutrality/bias/4-gram copy-paste auditor, `CONFIRMED`/`DIVERGENT`/`UNCONFIRMED_FLAT` market checks, 14-day storyline stage shifts, 14-persona Whole-Picture matrix + `queueHash` caching, empirical scorecard, macro calendar & 90-day pruning
- **`npm run replay`**: Proves idempotent dedup, cooldown suppression, `>= 15pt` escalation into `>= 90`, and exact `9 × 14 = 126` `decision_audit` rows with `0` advisory violations.
- **`npm run audit:daily`**: Inspects the live SQLite DB and JSONL telemetry for source health, missed/over-triggered alerts, and non-advisory compliance across all 14 personas.

---

## 16. Security, Reliability & Docker / AWS Deployment

### Security Controls
- **SSRF Protection**: Every outbound `fetch` checks `isAllowlistedHttpsUrl()` (`https:` protocol + exact allowlisted host).
- **XSS / XML Safety**: External feed text is stripped of all HTML/XML tags and scripts before persistence; zero external XML parser libraries (no XXE entity expansion).
- **Timing-Safe Token Auth**: `ADMIN_SWEEP_TOKEN` is verified with `crypto.timingSafeEqual`.
- **Per-User Access Tokens**: Admins issue `ga-tok-…` tokens via `POST /api/auth/generate-token`; users send them as `x-user-token` or `Authorization: Bearer`, and can read or edit only their own profile. In production, per-user reads require auth by default (`REQUIRE_PROFILE_READ_AUTH`).
- **Rate limiting & CORS**: `/api` is rate limited, and the sweep endpoint has its own stricter limit. Behind a load balancer set `TRUST_PROXY` correctly so limits apply per client IP.
- **Non-Root Container**: `Dockerfile` runs as the unprivileged `node` user with a built-in `/api/health` Docker healthcheck.
- **Note for Public Hosting**: Set a strong `ADMIN_SWEEP_TOKEN` (startup fails closed in production without one) and serve over HTTPS. Profile edits are already scoped to the owner's token or the admin token.

### Docker Compose Deployment
```bash
sudo mkdir -p /var/data/guardian-angel/backups /var/log/guardian-angel
cp .env.example .env   # Configure ADMIN_SWEEP_TOKEN and optional GEMINI_API_KEY
docker compose up -d --build
curl http://127.0.0.1:3000/api/health
```
The app binds to `127.0.0.1:3000` by default; serve it over HTTPS with `docker compose --profile tls up -d` (set `DOMAIN` in `.env`) or your own proxy. Back up SQLite safely online (zero downtime under WAL mode) via `scripts/backup-sqlite-s3.sh` (verifies each snapshot) and restore with `scripts/restore-sqlite.sh`. See [AWS_DEPLOYMENT.md](./AWS_DEPLOYMENT.md) for full host setup, HTTPS, backup and restore steps.

---

## 17. Optional Follow-On Roadmap

- Split `src/intelligence/engine.ts` (`~3,980` LOC) into focused sub-modules (`corroboration.ts`, `regime.ts`, `scoring.ts`, `compliance.ts`, `distribution.ts`).
- Lazy-load `TransmissionMap` and `ArchitectureView` in Vite for smaller initial JS chunks.
- Add per-persona delivery channels (Telegram, Email digest, Slack/Discord) with dead-letter retry queues in `src/server/notifier.ts`.
- Enable `ENABLE_AUTO_CALIBRATION=true` once the production database accumulates `>= 20` matured `archetype_outcomes` per active archetype/regime pair.
