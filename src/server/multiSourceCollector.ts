import { GoogleGenAI, Schema, ThinkingLevel, Type } from '@google/genai';
import {
  buildDirectWireEvent,
  FeedProviderSpec,
  isRelevantIntelligenceItem,
  parseRssOrAtomXml,
} from '../intelligence/rssParser';
import {
  buildDirectVerifiedWireFallback,
  buildMultiLensSynthesisPrompt,
  deduplicateDevelopments,
  deriveMarketRegimeSnapshot,
  deriveUserBasketConcentrations,
  inferEventCoordinates,
  mapMultiLensDossierToSections,
  MULTI_LENS_DOSSIER_RESPONSE_SCHEMA,
  MULTI_LENS_SWEEP_BATCH_RESPONSE_SCHEMA,
  sanitizeAdvisoryLanguage,
  validateMultiLensDossierCompliance,
  validateReportCompliance,
} from '../intelligence/engine';
import {
  CentralPoolEvent,
  CryptoAssetQuote,
  EquityQuote,
  CommodityQuote,
  FxRateItem,
  IntelligenceDomain,
  MarketContextSnapshot,
  MarketRegimeSnapshot,
  MarketSentimentSnapshot,
  MultiLensDossier,
  SchedulerRunSummary,
  SourceEvidence,
  SourceProviderStatus,
  UserBasketConcentration,
  UserPriority,
  UserProfile,
  VerificationLevel,
  PersonaSector,
} from '../intelligence/types';
import { ALL_FEEDS, PARSER_REGISTRY } from '../config/feeds';
import { classifyAndScoreEvent } from '../intelligence/eventTypes';
import { auditNeutralityAndBias } from '../intelligence/neutralityAuditor';
import { detectAdvisoryViolations } from '../intelligence/advisoryFilter';
import { EVENT_ARCHETYPES } from '../intelligence/archetypeEngine';
import type { PortfolioWholePicture } from '../intelligence/compoundAnalysis';
import {
  BedrockConverseExecutor,
  classifyBedrockError,
  generateBedrockJson,
  resolveBedrockConfig,
  resolveLlmProviderMode,
} from './bedrockProvider';

export const FETCH_TIMEOUT_MS = 8000;
export const CIRCUIT_FAILURE_THRESHOLD = 3;
export const CIRCUIT_OPEN_DURATION_MS = 30 * 60_000; // 30 minutes backoff

const DEFAULT_USER_AGENT = 'GuardianAngelIntelligence/2.0 (+institutional-aggregator)';

/**
 * SEC EDGAR Fair-Access policy requires a declared application name and contact address
 * (e.g. "AppName contact@domain.com") to avoid HTTP 403 throttling.
 */
export function resolveSecEdgarUserAgent(
  env: Record<string, string | undefined> = process.env
): string {
  const custom = env.SEC_EDGAR_USER_AGENT?.trim();
  if (custom && custom.toLowerCase() !== 'secret value') {
    return custom;
  }
  return 'GuardianAngelIntelligence/2.0 (ops@guardian-angel.local)';
}

// Use config-driven feeds
export const ALLOWLISTED_RSS_FEEDS: FeedProviderSpec[] = ALL_FEEDS.filter(f => f.format === 'rss' || f.format === 'atom')
  .map(f => ({
    id: f.id,
    name: f.name,
    url: f.url,
    category: f.category === 'official' ? 'Official RSS' : 'Global Wire',
    authorityTier: f.authorityTier === 1 ? 'Primary Official' : f.authorityTier === 2 ? 'Institutional Wire' : 'Market Data',
    defaultDomain: mapConfigDomain(f.domain),
    regionHint: f.region,
    customUserAgent: f.id === 'sec-edgar-8k' ? resolveSecEdgarUserAgent() : undefined,
  }));

function mapConfigDomain(domain: string): IntelligenceDomain {
  switch (domain) {
    case 'rates':
    case 'fx':
    case 'regulatory':
      return IntelligenceDomain.GLOBAL_ECONOMICS;
    case 'equities':
    case 'credit':
    case 'crypto':
      return IntelligenceDomain.FINANCIAL_MARKETS;
    case 'commodities':
    case 'shipping':
    case 'trade':
      return IntelligenceDomain.GLOBAL_ECONOMICS;
    case 'geopolitics':
    default:
      return IntelligenceDomain.GEOPOLITICS;
  }
}

const MARKET_ENDPOINTS = {
  frankfurterFx: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,CHF,CNY,PKR,INR,AED,SAR',
  coingeckoCrypto:
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,uniswap,aave,usd-coin,tether&vs_currencies=usd&include_24hr_change=true&include_market_cap=true&include_last_updated_at=true',
  coinbaseBtcFallback: 'https://api.coinbase.com/v2/exchange-rates?currency=USD',
  fearAndGreed: 'https://api.alternative.me/fng/?limit=7',
  // Free live cross-asset quotes (no API key required)
  yahooChartBase: 'https://query1.finance.yahoo.com/v8/finance/chart/',
  fredCsvBase: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=',
} as const;

const YAHOO_EQUITY_INDEX_SYMBOLS = [
  { yahoo: '^GSPC', key: 'SPX', name: 'S&P 500', isYield: false },
  { yahoo: '^NDX', key: 'NDX', name: 'Nasdaq 100', isYield: false },
  { yahoo: 'NVDA', key: 'NVDA', name: 'NVIDIA', isYield: false },
  { yahoo: 'MSFT', key: 'MSFT', name: 'Microsoft', isYield: false },
  { yahoo: 'JPM', key: 'JPM', name: 'JPMorgan Chase', isYield: false },
  { yahoo: '^VIX', key: 'VIX', name: 'CBOE VIX', isYield: false },
  { yahoo: 'DX-Y.NYB', key: 'DXY', name: 'US Dollar Index (DXY)', isYield: false },
  { yahoo: '^TNX', key: 'US10Y', name: 'US 10Y Treasury Yield (Live)', isYield: true },
  { yahoo: 'HYG', key: 'HYG', name: 'High Yield Corporate Bond ETF (HYG)', isYield: false },
  { yahoo: 'LQD', key: 'LQD', name: 'Investment Grade Corporate Bond ETF (LQD)', isYield: false },
] as const;

const YAHOO_FX_SYMBOLS = [
  { yahoo: 'EURUSD=X', pair: 'EUR/USD', decimals: 4 },
  { yahoo: 'GBPUSD=X', pair: 'GBP/USD', decimals: 4 },
  { yahoo: 'JPY=X', pair: 'USD/JPY', decimals: 2 },
  { yahoo: 'PKR=X', pair: 'USD/PKR', decimals: 2 },
] as const;

const YAHOO_COMMODITY_SYMBOLS = [
  { yahoo: 'GC=F', key: 'XAU', name: 'Gold', unit: 'oz' },
  { yahoo: 'BZ=F', key: 'BRENT', name: 'Brent Crude', unit: 'bbl' },
  { yahoo: 'CL=F', key: 'WTI', name: 'WTI Crude', unit: 'bbl' },
  { yahoo: 'HG=F', key: 'COPPER', name: 'Copper', unit: 'lb' },
  { yahoo: 'NG=F', key: 'NATGAS', name: 'Henry Hub Natural Gas', unit: 'mmbtu' },
] as const;

const FRED_YIELD_SERIES = [
  { seriesId: 'DFII10', key: 'REAL10Y', name: 'US 10Y TIPS Real Yield' },
  { seriesId: 'DGS10', key: 'US10Y_FRED_FALLBACK', name: 'US 10Y Treasury Yield (FRED Close)' },
  { seriesId: 'T10Y2Y', key: 'US2S10S', name: 'US 10Y-2Y Treasury Curve Slope (FRED)' },
  { seriesId: 'T10YIE', key: 'BREAKEVEN10Y', name: 'US 10Y Breakeven Inflation (FRED)' },
  { seriesId: 'BAMLH0A0HYM2', key: 'HY_OAS', name: 'ICE BofA US High Yield OAS (FRED)' },
  { seriesId: 'BAMLC0A0CM', key: 'IG_OAS', name: 'ICE BofA US Investment Grade OAS (FRED)' },
] as const;

export interface MarketQuoteAuditMeta {
  price: number;
  prevClose?: number | null;
  change1dPct: number | null;
  change3dPct?: number | null;
  change3dBps?: number | null;
  change7dPct?: number | null;
  changeBps?: number | null;
  observationDate?: string;
  regularMarketTime?: string | null;
  source?: string;
  isStaleQuote?: boolean;
}

export function parseYahooChartHistory(rawText: string, isYield = false): {
  price: number;
  prevClose: number | null;
  regularMarketTime: string | null;
  change1dPct: number | null;
  change3dPct: number | null;
  change3dBps: number | null;
  change7dPct: number | null;
  changeBps: number | null;
} | null {
  try {
    const parsed = JSON.parse(rawText) as {
      chart?: {
        result?: Array<{
          meta?: {
            symbol?: string;
            regularMarketPrice?: number;
            regularMarketChangePercent?: number;
            regularMarketTime?: number;
            previousClose?: number;
            chartPreviousClose?: number;
          };
          timestamp?: Array<number | null>;
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    };
    const result = parsed.chart?.result?.[0];
    const meta = result?.meta;
    const price = meta?.regularMarketPrice;
    if (typeof price !== 'number' || !Number.isFinite(price)) return null;

    const rawTimestamps = result?.timestamp ?? [];
    const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];
    const regularMarketTimeIso =
      typeof meta?.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime)
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : null;
    const spotDateUtc = regularMarketTimeIso ? regularMarketTimeIso.slice(0, 10) : null;

    // Zip (timestamp, close) BEFORE filtering nulls so an incomplete/null today bar
    // never shifts previous-close indexing backward to T-2.
    const validBars: Array<{ dateUtc: string | null; close: number }> = [];
    for (let i = 0; i < rawCloses.length; i += 1) {
      const c = rawCloses[i];
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const ts = rawTimestamps[i];
        const dateUtc =
          typeof ts === 'number' && Number.isFinite(ts)
            ? new Date(ts * 1000).toISOString().slice(0, 10)
            : null;
        validBars.push({ dateUtc, close: c });
      }
    }

    // Determine last completed PRIOR session close:
    // 1. Prefer the latest valid bar strictly earlier than spotDateUtc (when timestamps exist).
    // 2. Otherwise use validBars[len - 2] when >= 2 bars exist, or explicit meta.previousClose.
    // 3. NEVER fall back to 10-day-old meta.chartPreviousClose on a multi-day range chart.
    let prev1: number | null = null;
    let prev1Idx = -1;
    if (spotDateUtc && validBars.some((b) => b.dateUtc !== null)) {
      for (let i = validBars.length - 1; i >= 0; i -= 1) {
        if (validBars[i].dateUtc && validBars[i].dateUtc! < spotDateUtc) {
          prev1 = validBars[i].close;
          prev1Idx = i;
          break;
        }
      }
    }
    if (prev1 === null && validBars.length >= 2) {
      prev1Idx = validBars.length - 2;
      prev1 = validBars[prev1Idx].close;
    }
    if (
      prev1 === null &&
      typeof meta?.previousClose === 'number' &&
      Number.isFinite(meta.previousClose) &&
      meta.previousClose > 0
    ) {
      prev1 = meta.previousClose;
    }

    const closes = validBars.map((b) => b.close);
    // Prior 3 completed sessions BEFORE today's move so same-day reversals don't erase pre-news run-ups
    const prev3Base =
      prev1Idx >= 3
        ? closes[prev1Idx - 3]
        : closes.length >= 5
          ? closes[closes.length - 5]
          : closes.length >= 3
            ? closes[0]
            : null;
    const prev7 =
      closes.length >= 6 ? closes[closes.length - 6] : closes.length >= 2 ? closes[0] : null;

    const pctBetween = (end: number | null, base: number | null): number | null =>
      end !== null && base !== null && base > 0
        ? Number((((end - base) / base) * 100).toFixed(2))
        : null;

    if (isYield) {
      const changeBps =
        prev1 !== null ? Number(((price - prev1) * 100).toFixed(1)) : null;
      const change3dBps =
        prev1 !== null && prev3Base !== null
          ? Number(((prev1 - prev3Base) * 100).toFixed(1))
          : null;
      return {
        price,
        prevClose: prev1,
        regularMarketTime: regularMarketTimeIso,
        change1dPct: null, // Never express yields as misleading relative %
        change3dPct: null, // Yields track 3D drift explicitly in change3dBps
        change3dBps,
        change7dPct: prev7 !== null ? Number(((price - prev7) * 100).toFixed(1)) : null,
        changeBps,
      };
    }

    const computed1dPct = pctBetween(price, prev1);
    const meta1dPct =
      typeof meta?.regularMarketChangePercent === 'number' &&
      Number.isFinite(meta.regularMarketChangePercent)
        ? Number(meta.regularMarketChangePercent.toFixed(2))
        : null;

    // Cross-check Yahoo's regularMarketChangePercent against verified prior-session close:
    // reject corrupt provider outliers (e.g. VIX -48.2% when actual close move is +7.34%).
    let change1dPct: number | null;
    if (meta1dPct !== null && computed1dPct !== null) {
      if (Math.abs(meta1dPct - computed1dPct) > 15) {
        console.warn(
          `[MARKET_SANITY_WARN] ${meta?.symbol ?? 'YAHOO'} regularMarketChangePercent (${meta1dPct}%) diverged >15pp from verified prior-close move (${computed1dPct}%, price=${price}, prevClose=${prev1}); using prior-close calculation.`
        );
        change1dPct = computed1dPct;
      } else {
        change1dPct = meta1dPct;
      }
    } else {
      change1dPct = computed1dPct ?? meta1dPct;
    }

    return {
      price,
      prevClose: prev1,
      regularMarketTime: regularMarketTimeIso,
      change1dPct,
      change3dPct: pctBetween(prev1, prev3Base),
      change3dBps: null,
      change7dPct: pctBetween(price, prev7),
      changeBps: null,
    };
  } catch {
    return null;
  }
}

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

const GEMINI_PLACEHOLDER_PATTERN =
  /^(my_gemini_api_key|change_me|secret\s*value|your_.*|placeholder.*|replace_me|none|null|undefined)$/i;

function normalizeSecretValue(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function resolveGeminiApiKeyWithSource(
  env: Record<string, string | undefined> = process.env
): { apiKey: string | null; keySource: 'GEMINI_API_KEY' | 'GOOGLE_API_KEY' | 'API_KEY' | null } {
  const candidates: Array<'GEMINI_API_KEY' | 'GOOGLE_API_KEY' | 'API_KEY'> = [
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'API_KEY',
  ];
  for (const name of candidates) {
    const cleaned = normalizeSecretValue(env[name]);
    if (cleaned && !GEMINI_PLACEHOLDER_PATTERN.test(cleaned)) {
      return { apiKey: cleaned, keySource: name };
    }
  }
  return { apiKey: null, keySource: null };
}

export function resolveGeminiApiKey(
  env: Record<string, string | undefined> = process.env
): string | null {
  return resolveGeminiApiKeyWithSource(env).apiKey;
}

function sanitizeGeminiModelName(candidate: string | undefined, fallback: string): string {
  const clean = (candidate ?? '').trim();
  if (!clean) return fallback;
  if (DEPRECATED_GEMINI_MODELS.has(clean.toLowerCase())) return fallback;
  return clean;
}

export function getGeminiModel(
  tier: 'fast' | 'deep' = 'fast',
  env: Record<string, string | undefined> = process.env
): string {
  const fast = sanitizeGeminiModelName(env.GEMINI_MODEL, 'gemini-4-hydrogen');
  if (tier === 'deep') {
    return sanitizeGeminiModelName(env.GEMINI_PRO_MODEL, fast);
  }
  return fast;
}

export function getGeminiIntegrationStatus(
  env: Record<string, string | undefined> = process.env
): {
  configured: boolean;
  keySource: 'GEMINI_API_KEY' | 'GOOGLE_API_KEY' | 'API_KEY' | null;
  fastModel: string;
  deepModel: string;
  sdk: string;
} {
  const resolved = resolveGeminiApiKeyWithSource(env);
  return {
    configured: Boolean(resolved.apiKey),
    keySource: resolved.keySource,
    fastModel: getGeminiModel('fast', env),
    deepModel: getGeminiModel('deep', env),
    sdk: '@google/genai',
  };
}

export function hasConfiguredSynthesisProvider(
  env: Record<string, string | undefined> = process.env
): {
  available: boolean;
  mode: 'bedrock' | 'gemini' | 'auto';
  primary: 'bedrock' | 'gemini' | 'none';
  failover: 'bedrock' | 'gemini' | null;
  bedrockRegion: string;
  bedrockStage1Model: string;
  bedrockStage2Model: string;
} {
  const mode = resolveLlmProviderMode(env);
  const geminiReady = Boolean(resolveGeminiApiKey(env));
  const bedrockCfg = resolveBedrockConfig(env);
  const bedrockReady = bedrockCfg.enabled;

  let primary: 'bedrock' | 'gemini' | 'none' = 'none';
  let failover: 'bedrock' | 'gemini' | null = null;

  if (mode === 'bedrock') {
    primary = bedrockReady ? 'bedrock' : 'none';
  } else if (mode === 'gemini') {
    primary = geminiReady ? 'gemini' : 'none';
  } else {
    // auto: prefer Gemini if key exists (with Bedrock failover when configured), else Bedrock
    if (geminiReady) {
      primary = 'gemini';
      failover = bedrockReady ? 'bedrock' : null;
    } else if (bedrockReady) {
      primary = 'bedrock';
    }
  }

  return {
    available: primary !== 'none',
    mode,
    primary,
    failover,
    bedrockRegion: bedrockCfg.region,
    bedrockStage1Model: bedrockCfg.stage1Model,
    bedrockStage2Model: bedrockCfg.stage2Model,
  };
}

interface StructuredLlmCallResult {
  rawJson: string;
  modelName: string;
  provider: 'bedrock' | 'gemini';
  promptTokens: number;
  outputTokens: number;
  latencyMs: number;
  failedOverFrom?: 'gemini' | 'bedrock';
}

async function runStructuredLlmCall(params: {
  stage: 'stage1' | 'stage2';
  modelTier: 'fast' | 'deep';
  systemInstruction: string;
  prompt: string;
  geminiSchema: Schema;
  bedrockSchemaHint: string;
  env?: Record<string, string | undefined>;
  bedrockExecutor?: BedrockConverseExecutor;
}): Promise<StructuredLlmCallResult> {
  const env = params.env ?? process.env;
  const routing = hasConfiguredSynthesisProvider(env);
  const started = Date.now();

  const callGemini = async (): Promise<StructuredLlmCallResult> => {
    const apiKey = resolveGeminiApiKey(env);
    if (!apiKey) throw new Error('GEMINI_API_KEY not configured');
    const ai = new GoogleGenAI({ apiKey });
    const modelName = getGeminiModel(params.modelTier, env);
    const response = await ai.models.generateContent({
      model: modelName,
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.geminiSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const rawJson = (response.text ?? '').trim();
    const usageMeta = (response as unknown as {
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    }).usageMetadata;
    return {
      rawJson,
      modelName,
      provider: 'gemini',
      promptTokens: usageMeta?.promptTokenCount ?? Math.ceil(params.prompt.length / 4),
      outputTokens: usageMeta?.candidatesTokenCount ?? Math.ceil(rawJson.length / 4),
      latencyMs: Date.now() - started,
    };
  };

  const callBedrock = async (): Promise<StructuredLlmCallResult> => {
    const res = await generateBedrockJson({
      stage: params.stage,
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      schemaHint: params.bedrockSchemaHint,
      env,
      executor: params.bedrockExecutor,
    });
    return {
      rawJson: res.text,
      modelName: res.model,
      provider: 'bedrock',
      promptTokens: res.promptTokens,
      outputTokens: res.outputTokens,
      latencyMs: res.latencyMs,
    };
  };

  if (routing.primary === 'bedrock') {
    return callBedrock();
  }
  if (routing.primary === 'gemini') {
    try {
      return await callGemini();
    } catch (err) {
      if (routing.failover === 'bedrock') {
        console.warn(
          `[LLM_FAILOVER] Gemini ${params.stage} failed (${err instanceof Error ? err.message.slice(0, 100) : String(err)}); failing over to Amazon Bedrock (${routing.bedrockRegion}).`
        );
        const fb = await callBedrock();
        return { ...fb, failedOverFrom: 'gemini' };
      }
      throw err;
    }
  }
  throw new Error('No LLM synthesis provider configured (set LLM_PROVIDER=bedrock on AWS or GEMINI_API_KEY)');
}

export function classifyGeminiApiError(
  err: unknown,
  modelName = getGeminiModel('fast')
): {
  aiStatus: SchedulerRunSummary['aiStatus'];
  overrideStatus?: SourceProviderStatus['status'];
  providerError: string;
  errorNote: string;
} {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const lower = rawMsg.toLowerCase();

  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED') || lower.includes('quota')) {
    return {
      aiStatus: 'quota-limited',
      overrideStatus: 'Quota Limited',
      providerError: 'API quota exceeded (429 RESOURCE_EXHAUSTED) — check billing/quota in Settings > Secrets',
      errorNote:
        'Gemini quota exceeded (429 RESOURCE_EXHAUSTED); direct verified RSS and market feeds operated normally.',
    };
  }

  if (
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('UNAUTHENTICATED') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    /\b(400|401|403)\b/.test(rawMsg)
  ) {
    return {
      aiStatus: 'unavailable',
      overrideStatus: 'Degraded',
      providerError: 'Gemini API key rejected (invalid or lacks permission — check GEMINI_API_KEY in Settings > Secrets)',
      errorNote:
        'Gemini API key rejected by upstream API; verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (rawMsg.includes('NOT_FOUND') || /\b404\b/.test(rawMsg)) {
    return {
      aiStatus: 'unavailable',
      overrideStatus: 'Degraded',
      providerError: `Gemini model '${modelName}' returned 404 NOT_FOUND`,
      errorNote: `Gemini model '${modelName}' was not found; check GEMINI_MODEL configuration.`,
    };
  }

  return {
    aiStatus: 'unavailable',
    providerError: rawMsg.slice(0, 140) || 'Gemini upstream request failed',
    errorNote: 'Gemini synthesis unavailable; direct official RSS and market feeds operated normally.',
  };
}

const SIGNED_RATE_SYMBOLS = new Set(['US2S10S', 'REAL10Y', 'BREAKEVEN10Y']);

export function extractMarketPricesMap(context: MarketContextSnapshot | null | undefined): Record<string, number> {
  const prices: Record<string, number> = {};
  if (!context) return prices;
  for (const fx of context.fx ?? []) {
    if (typeof fx.rate === 'number' && Number.isFinite(fx.rate) && fx.rate > 0) {
      prices[fx.pair.replace('/', '').toUpperCase()] = fx.rate;
    }
  }
  for (const c of context.crypto ?? []) {
    if (typeof c.priceUsd === 'number' && Number.isFinite(c.priceUsd) && c.priceUsd > 0) {
      prices[c.symbol.toUpperCase()] = c.priceUsd;
    }
  }
  for (const eq of context.equities ?? []) {
    const sym = eq.symbol.toUpperCase();
    if (
      typeof eq.priceUsd === 'number' &&
      Number.isFinite(eq.priceUsd) &&
      (eq.priceUsd > 0 || SIGNED_RATE_SYMBOLS.has(sym))
    ) {
      prices[sym] = eq.priceUsd;
    }
  }
  for (const cmd of context.commodities ?? []) {
    if (typeof cmd.priceUsd === 'number' && Number.isFinite(cmd.priceUsd) && cmd.priceUsd > 0) {
      prices[cmd.symbol.toUpperCase()] = cmd.priceUsd;
    }
  }
  return prices;
}

/**
 * Extracts per-benchmark quote provenance metadata (daily %, 3D/7D, bps, observationDate, source)
 * for durable persistence in SQLite `market_snapshots.quote_meta_json`.
 */
export function extractMarketQuoteMetaMap(
  context: MarketContextSnapshot | null | undefined
): Record<string, MarketQuoteAuditMeta> {
  const meta: Record<string, MarketQuoteAuditMeta> = {};
  if (!context) return meta;
  for (const eq of context.equities ?? []) {
    const sym = eq.symbol.toUpperCase();
    if (
      typeof eq.priceUsd === 'number' &&
      Number.isFinite(eq.priceUsd) &&
      (eq.priceUsd > 0 || SIGNED_RATE_SYMBOLS.has(sym))
    ) {
      meta[sym] = {
        price: eq.priceUsd,
        change1dPct: eq.change24hPct ?? null,
        change3dPct: eq.change3dPct ?? null,
        change3dBps: eq.change3dBps ?? null,
        change7dPct: eq.change7dPct ?? null,
        changeBps: eq.changeBps ?? null,
        observationDate: eq.observationDate,
        source: eq.source,
        isStaleQuote: eq.isStaleQuote,
      };
    }
  }
  for (const cmd of context.commodities ?? []) {
    if (typeof cmd.priceUsd === 'number' && Number.isFinite(cmd.priceUsd) && cmd.priceUsd > 0) {
      meta[cmd.symbol.toUpperCase()] = {
        price: cmd.priceUsd,
        change1dPct: cmd.change24hPct ?? null,
        change3dPct: cmd.change3dPct ?? null,
        change7dPct: cmd.change7dPct ?? null,
        source: cmd.source,
      };
    }
  }
  for (const fx of context.fx ?? []) {
    if (typeof fx.rate === 'number' && Number.isFinite(fx.rate) && fx.rate > 0) {
      meta[fx.pair.replace('/', '').toUpperCase()] = {
        price: fx.rate,
        change1dPct: fx.change24hPct ?? null,
        change3dPct: fx.change3dPct ?? null,
        change7dPct: fx.change7dPct ?? null,
        observationDate: fx.referenceDate,
        source: fx.source,
        isStaleQuote: fx.isStaleQuote,
      };
    }
  }
  for (const c of context.crypto ?? []) {
    if (typeof c.priceUsd === 'number' && Number.isFinite(c.priceUsd) && c.priceUsd > 0) {
      meta[c.symbol.toUpperCase()] = {
        price: c.priceUsd,
        change1dPct: c.change24hPct ?? null,
        source: c.source,
      };
    }
  }
  return meta;
}

/** Captures 3-session pre-event drift (% for prices, bps for yields) to track pre-news anticipation. */
export function extractPreDrift3dMap(context: MarketContextSnapshot | null | undefined): Record<string, number> {
  const drift: Record<string, number> = {};
  if (!context) return drift;
  for (const fx of context.fx ?? []) {
    if (typeof fx.change3dPct === 'number' && Number.isFinite(fx.change3dPct)) {
      drift[fx.pair.replace('/', '').toUpperCase()] = fx.change3dPct;
    }
  }
  for (const eq of context.equities ?? []) {
    const val = typeof eq.change3dBps === 'number' && Number.isFinite(eq.change3dBps)
      ? eq.change3dBps
      : eq.change3dPct;
    if (typeof val === 'number' && Number.isFinite(val)) {
      drift[eq.symbol.toUpperCase()] = val;
    }
  }
  for (const cmd of context.commodities ?? []) {
    if (typeof cmd.change3dPct === 'number' && Number.isFinite(cmd.change3dPct)) {
      drift[cmd.symbol.toUpperCase()] = cmd.change3dPct;
    }
  }
  return drift;
}

// Build allowlist from ALL_FEEDS config + market endpoints
const ALLOWED_OUTBOUND_HOSTS = new Set<string>([
  ...ALL_FEEDS.map((f) => new URL(f.url).hostname.toLowerCase()),
  ...Object.values(MARKET_ENDPOINTS).map((u) => new URL(u).hostname.toLowerCase()),
]);

export function isAllowlistedHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_OUTBOUND_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isCircuitOpen(status: SourceProviderStatus | undefined, nowMs = Date.now()): boolean {
  if (!status || status.status !== 'Circuit Open' || !status.circuitOpenUntil) {
    return false;
  }
  const openUntilMs = new Date(status.circuitOpenUntil).getTime();
  return Number.isFinite(openUntilMs) && openUntilMs > nowMs;
}

export function recordProviderSuccess(
  provider: SourceProviderStatus | undefined,
  latencyMs: number,
  itemsFetched: number,
  checkedAt: string
): void {
  if (!provider) return;
  provider.status = 'Live';
  provider.latencyMs = latencyMs;
  provider.itemsFetched = itemsFetched;
  provider.itemsFetchedTotal = (provider.itemsFetchedTotal ?? 0) + itemsFetched;
  provider.consecutiveFailures = 0;
  provider.circuitOpenUntil = null;
  provider.lastCheckedAt = checkedAt;
  provider.lastSuccessAt = checkedAt;
  provider.lastError = null;
}

export function recordProviderFailure(
  provider: SourceProviderStatus | undefined,
  errorMessage: string,
  checkedAt: string,
  latencyMs: number | null = null,
  overrideStatus?: SourceProviderStatus['status']
): void {
  if (!provider) return;
  const nextFailures = (provider.consecutiveFailures ?? 0) + 1;
  provider.consecutiveFailures = nextFailures;
  provider.latencyMs = latencyMs;
  provider.lastCheckedAt = checkedAt;
  provider.lastError = errorMessage.slice(0, 180);

  if (overrideStatus === 'Quota Limited') {
    provider.status = 'Quota Limited';
    provider.circuitOpenUntil = null;
    return;
  }

  if (nextFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    provider.status = 'Circuit Open';
    provider.circuitOpenUntil = new Date(Date.now() + CIRCUIT_OPEN_DURATION_MS).toISOString();
  } else {
    provider.status = 'Degraded';
  }
}

export function createInitialSourceRegistry(): SourceProviderStatus[] {
  const allFeeds = ALL_FEEDS;

  const feedEntries: SourceProviderStatus[] = allFeeds.map((spec) => ({
    id: spec.id,
    name: spec.name,
    category: spec.category === 'official' ? 'Official RSS' : spec.category === 'wire' ? 'Global Wire' : spec.category === 'market' ? 'Market Data' : 'Specialist',
    authorityTier: spec.authorityTier === 1 ? 'Primary Official' : spec.authorityTier === 2 ? 'Institutional Wire' : 'Market Data',
    domain: mapConfigDomain(spec.domain),
    status: 'Idle',
    latencyMs: null,
    itemsFetched: 0,
    itemsFetchedTotal: 0,
    consecutiveFailures: 0,
    circuitOpenUntil: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    lastError: null,
  }));

  feedEntries.push(
    {
      id: 'yahoo-equities-fred',
      name: 'Yahoo Finance US Indices/Stocks & FRED Yields',
      category: 'Market Data',
      authorityTier: 'Market Data',
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      status: 'Idle',
      latencyMs: null,
      itemsFetched: 0,
      itemsFetchedTotal: 0,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastError: null,
    },
    {
      id: 'yahoo-commodities',
      name: 'Yahoo Finance Commodities (Gold/Brent/WTI/Copper)',
      category: 'Market Data',
      authorityTier: 'Market Data',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      status: 'Idle',
      latencyMs: null,
      itemsFetched: 0,
      itemsFetchedTotal: 0,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastError: null,
    },
    {
      id: 'gemini-ai',
      name: 'Gemini Multi-Lens Synthesis Engine',
      category: 'AI Grounding',
      authorityTier: 'Policy Research',
      domain: IntelligenceDomain.GLOBAL_ECONOMICS,
      status: 'Idle',
      latencyMs: null,
      itemsFetched: 0,
      itemsFetchedTotal: 0,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastError: null,
    }
  );

  return feedEntries;
}

/**
 * Appended to a Gemini prompt when the previous draft was rejected for advisory phrasing.
 * The rejected draft is discarded entirely (reject-and-regenerate, never scrub).
 */
export const STRICT_ZERO_ADVICE_REGENERATION_NOTE =
  'COMPLIANCE REGENERATION: Your previous draft was rejected because it contained investment advice. Rewrite from scratch as purely descriptive, third-person, past/present-tense reporting of what happened and which exposures are mechanically affected. Do NOT use imperatives, modal suggestions (should/may want to/could consider), suitability or timing language (wise to, time to, the moment to), ratings (rate a buy), ticker long/short calls, or any buy/sell/short/long/hedge/trim/accumulate/allocate/rotate verbs directed at the reader.';

/** Hard cap on any single outbound feed/market response body (2 MB). */
export const MAX_FETCH_BYTES = 2 * 1024 * 1024;
/** Maximum redirect hops followed manually (each hop is re-checked against the allowlist). */
export const MAX_FETCH_REDIRECTS = 3;

/**
 * Reads a response body as text with a hard byte cap, cancelling the stream as soon as the
 * cap is exceeded (a misbehaving or compromised feed cannot exhaust memory).
 */
export async function readBodyWithCap(response: Response, maxBytes = MAX_FETCH_BYTES): Promise<string> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`Response body exceeds ${maxBytes} byte cap (content-length ${declared})`);
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`Response body exceeds ${maxBytes} byte cap`);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

/**
 * Allowlisted HTTPS fetch with timeout, manual redirect handling (every hop re-validated
 * against the HTTPS allowlist, max 3 hops) and a 2 MB response size cap.
 */
export async function fetchAllowlistedWithTimeout(
  url: string,
  accept: string,
  userAgent = DEFAULT_USER_AGENT,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number; text: string; latencyMs: number }> {
  if (!isAllowlistedHttpsUrl(url)) {
    throw new Error('Blocked outbound request: host is not on the HTTPS allowlist');
  }

  const controller = new AbortController();
  const started = Date.now();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let currentUrl = url;
    for (let hop = 0; hop <= MAX_FETCH_REDIRECTS; hop += 1) {
      const response = await fetchImpl(currentUrl, {
        headers: {
          'User-Agent': userAgent,
          Accept: accept,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        const location = response.headers.get('location');
        if (!location) {
          throw new Error(`Redirect ${response.status} without Location header`);
        }
        const nextUrl = new URL(location, currentUrl).toString();
        if (!isAllowlistedHttpsUrl(nextUrl)) {
          throw new Error('Blocked redirect: target host is not on the HTTPS allowlist');
        }
        currentUrl = nextUrl;
        continue;
      }

      const text = await readBodyWithCap(response);
      return {
        ok: response.ok,
        status: response.status,
        text,
        latencyMs: Date.now() - started,
      };
    }
    throw new Error(`Too many redirects (> ${MAX_FETCH_REDIRECTS})`);
  } finally {
    clearTimeout(timer);
  }
}

export async function pollSingleRssProvider(
  spec: FeedProviderSpec,
  registry: Map<string, SourceProviderStatus>,
  maxItems = 3,
  forceProbe = false,
  marketRegime?: MarketRegimeSnapshot,
  userSectors?: PersonaSector[]
): Promise<CentralPoolEvent[]> {
  const checkedAt = new Date().toISOString();
  const current = registry.get(spec.id);

  if (!forceProbe && isCircuitOpen(current)) {
    return [];
  }

  try {
    const feedConfig = ALL_FEEDS.find(f => f.id === spec.id);
    const accept = feedConfig?.format === 'atom' ? 'application/atom+xml, application/xml, text/xml, */*' : 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*';

    const res = await fetchAllowlistedWithTimeout(
      spec.url,
      accept,
      spec.customUserAgent ?? DEFAULT_USER_AGENT
    );

    if (!res.ok) {
      recordProviderFailure(current, `HTTP ${res.status}`, checkedAt, res.latencyMs);
      return [];
    }

    // Use parser registry
    const parser = feedConfig ? PARSER_REGISTRY[feedConfig.parser] : null;
    const rawItems = parser && feedConfig ? parser(res.text, feedConfig) : parseRssOrAtomXml(res.text, 22);

    // Reject undated items (missing/unreadable pubDate) and stale archive items (>7 days old)
    // so old news can never masquerade as fresh breaking intelligence.
    const nowMs = Date.now();
    const maxItemAgeMs = 7 * 24 * 60 * 60 * 1000;
    const maxFutureSkewMs = 24 * 60 * 60 * 1000;
    const relevantItems = rawItems
      .filter((item) => {
        if (item.dateMissing || !item.publishedAt) return false;
        const pubMs = new Date(item.publishedAt).getTime();
        if (!Number.isFinite(pubMs)) return false;
        if (nowMs - pubMs > maxItemAgeMs) return false;
        if (pubMs - nowMs > maxFutureSkewMs) return false;
        return isRelevantIntelligenceItem(item.title, item.summary, spec);
      })
      .slice(0, maxItems);

    const events = relevantItems.map((item, idx) =>
      buildDirectWireEvent(item, spec, idx, { marketRegime })
    );

    // Apply persona-agnostic event classification metadata; per-persona ripple & opportunity alerts
    // are computed inside evaluateDistributionPolicy to preserve strict user vault isolation.
    const scoredEvents = userSectors
      ? events.map(e => classifyAndScoreEvent(e, userSectors))
      : events;

    recordProviderSuccess(current, res.latencyMs, scoredEvents.length, checkedAt);
    return scoredEvents;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request timed out (8s)';
    recordProviderFailure(current, msg, checkedAt, null);
    return [];
  }
}

export async function pollMarketContext(
  registry: Map<string, SourceProviderStatus>,
  previous: MarketContextSnapshot,
  forceProbe = false
): Promise<MarketContextSnapshot> {
  const checkedAt = new Date().toISOString();
  const next: MarketContextSnapshot = {
    fx: [...previous.fx],
    crypto: [...previous.crypto],
    equities: [...previous.equities],
    commodities: [...previous.commodities],
    sentiment: previous.sentiment ? { ...previous.sentiment } : null,
    updatedAt: previous.updatedAt,
    providerStatus: { ...previous.providerStatus },
  };

  const fxStatus = registry.get('frankfurter-fx');
  const cryptoStatus = registry.get('coingecko-crypto');
  const fngStatus = registry.get('fear-greed');
  const equitiesStatus = registry.get('yahoo-equities-fred');
  const commoditiesStatus = registry.get('yahoo-commodities');

  const skipFx = !forceProbe && isCircuitOpen(fxStatus);
  const skipCrypto = !forceProbe && isCircuitOpen(cryptoStatus);
  const skipFng = !forceProbe && isCircuitOpen(fngStatus);
  const skipEquities = !forceProbe && isCircuitOpen(equitiesStatus);
  const skipCommodities = !forceProbe && isCircuitOpen(commoditiesStatus);

  const [fxRes, cryptoRes, fngRes, yahooFxResults, yahooEqResults, yahooCmdResults, fredYieldResults] = await Promise.all([
    skipFx
      ? Promise.resolve<PromiseSettledResult<Awaited<ReturnType<typeof fetchAllowlistedWithTimeout>>>>({
          status: 'rejected',
          reason: new Error('Circuit Open'),
        })
      : Promise.allSettled([fetchAllowlistedWithTimeout(MARKET_ENDPOINTS.frankfurterFx, 'application/json')]).then((r) => r[0]),
    skipCrypto
      ? Promise.resolve<PromiseSettledResult<Awaited<ReturnType<typeof fetchAllowlistedWithTimeout>>>>({
          status: 'rejected',
          reason: new Error('Circuit Open'),
        })
      : Promise.allSettled([fetchAllowlistedWithTimeout(MARKET_ENDPOINTS.coingeckoCrypto, 'application/json')]).then((r) => r[0]),
    skipFng
      ? Promise.resolve<PromiseSettledResult<Awaited<ReturnType<typeof fetchAllowlistedWithTimeout>>>>({
          status: 'rejected',
          reason: new Error('Circuit Open'),
        })
      : Promise.allSettled([fetchAllowlistedWithTimeout(MARKET_ENDPOINTS.fearAndGreed, 'application/json')]).then((r) => r[0]),
    skipFx
      ? Promise.resolve([])
      : Promise.allSettled(
          YAHOO_FX_SYMBOLS.map((s) =>
            fetchAllowlistedWithTimeout(
              `${MARKET_ENDPOINTS.yahooChartBase}${encodeURIComponent(s.yahoo)}?interval=1d&range=10d`,
              'application/json'
            )
          )
        ),
    skipEquities
      ? Promise.resolve([])
      : Promise.allSettled(
          YAHOO_EQUITY_INDEX_SYMBOLS.map((s) =>
            fetchAllowlistedWithTimeout(
              `${MARKET_ENDPOINTS.yahooChartBase}${encodeURIComponent(s.yahoo)}?interval=1d&range=10d`,
              'application/json'
            )
          )
        ),
    skipCommodities
      ? Promise.resolve([])
      : Promise.allSettled(
          YAHOO_COMMODITY_SYMBOLS.map((s) =>
            fetchAllowlistedWithTimeout(
              `${MARKET_ENDPOINTS.yahooChartBase}${encodeURIComponent(s.yahoo)}?interval=1d&range=10d`,
              'application/json'
            )
          )
        ),
    skipEquities
      ? Promise.resolve([])
      : Promise.allSettled(
          FRED_YIELD_SERIES.map((s) =>
            fetchAllowlistedWithTimeout(
              `${MARKET_ENDPOINTS.fredCsvBase}${encodeURIComponent(s.seriesId)}`,
              'text/csv'
            )
          )
        ),
  ]);

  // 1. Frankfurter / ECB FX rates (extended symbols)
  if (!skipFx) {
    if (fxRes.status === 'fulfilled' && fxRes.value.ok) {
      try {
        const data = JSON.parse(fxRes.value.text) as {
          date?: string;
          rates?: Record<string, number>;
        };
        const rates = data.rates ?? {};
        const refDate = data.date ?? checkedAt.slice(0, 10);
        const fxList: FxRateItem[] = [];

        const pairs: Record<string, string> = {
          EUR: 'EUR/USD',
          GBP: 'GBP/USD',
          JPY: 'USD/JPY',
          CHF: 'USD/CHF',
          CNY: 'USD/CNY',
          PKR: 'USD/PKR',
          INR: 'USD/INR',
          AED: 'USD/AED',
          SAR: 'USD/SAR',
        };

        for (const [symbol, pair] of Object.entries(pairs)) {
          const rate = rates[symbol];
          if (typeof rate === 'number' && rate > 0) {
            const displayRate = pair.startsWith('USD/') ? Number(rate.toFixed(2)) : Number((1 / rate).toFixed(4));
            fxList.push({ pair, rate: displayRate, referenceDate: refDate });
          }
        }

        if (fxList.length > 0) {
          next.fx = fxList;
          next.updatedAt = checkedAt;
          next.providerStatus.fx = 'Live';
          recordProviderSuccess(fxStatus, fxRes.value.latencyMs, fxList.length, checkedAt);
        }
      } catch {
        recordProviderFailure(fxStatus, 'FX payload parse error', checkedAt, fxRes.value.latencyMs);
        next.providerStatus.fx = fxStatus?.status ?? 'Degraded';
      }
    } else {
      const errMsg =
        fxRes.status === 'fulfilled' ? `HTTP ${fxRes.value.status}` : 'FX feed unreachable';
      recordProviderFailure(fxStatus, errMsg, checkedAt);
      next.providerStatus.fx = fxStatus?.status ?? 'Degraded';
    }
  } else {
    next.providerStatus.fx = 'Circuit Open';
  }

  // 2. CoinGecko Crypto (with Coinbase spot fallback if rate-limited)
  if (!skipCrypto) {
    let cryptoLoaded = false;
    if (cryptoRes.status === 'fulfilled' && cryptoRes.value.ok) {
      try {
        const data = JSON.parse(cryptoRes.value.text) as Record<
          string,
          { usd?: number; usd_24h_change?: number }
        >;
        const quotes: CryptoAssetQuote[] = [];
        const mapping: Array<{ id: string; symbol: string; name: string }> = [
          { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
          { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
          { id: 'solana', symbol: 'SOL', name: 'Solana' },
        ];
        for (const item of mapping) {
          const entry = data[item.id];
          if (entry && typeof entry.usd === 'number') {
            quotes.push({
              symbol: item.symbol,
              name: item.name,
              priceUsd: entry.usd,
              change24hPct:
                typeof entry.usd_24h_change === 'number'
                  ? Number(entry.usd_24h_change.toFixed(2))
                  : null,
              source: 'CoinGecko',
            });
          }
        }
        if (quotes.length > 0) {
          next.crypto = quotes;
          next.updatedAt = checkedAt;
          next.providerStatus.crypto = 'Live';
          cryptoLoaded = true;
          recordProviderSuccess(cryptoStatus, cryptoRes.value.latencyMs, quotes.length, checkedAt);
        }
      } catch {
        // fall through to Coinbase fallback
      }
    }

    if (!cryptoLoaded) {
      try {
        const cbRes = await fetchAllowlistedWithTimeout(
          MARKET_ENDPOINTS.coinbaseBtcFallback,
          'application/json'
        );
        if (cbRes.ok) {
          const cbData = JSON.parse(cbRes.text) as { data?: { amount?: string } };
          const btcPrice = Number(cbData?.data?.amount);
          if (Number.isFinite(btcPrice) && btcPrice > 0) {
            next.crypto = [
              {
                symbol: 'BTC',
                name: 'Bitcoin',
                priceUsd: btcPrice,
                change24hPct: null,
                source: 'Coinbase Spot',
              },
            ];
            next.updatedAt = checkedAt;
            next.providerStatus.crypto = 'Live';
            cryptoLoaded = true;
            recordProviderSuccess(cryptoStatus, cbRes.latencyMs, 1, checkedAt);
          }
        }
      } catch {
        // mark failure below
      }
    }

    if (!cryptoLoaded) {
      recordProviderFailure(cryptoStatus, 'Crypto price feed unavailable', checkedAt);
      next.providerStatus.crypto = cryptoStatus?.status ?? 'Degraded';
    }
  } else {
    next.providerStatus.crypto = 'Circuit Open';
  }

  // 3. Crypto Fear & Greed Index
  if (!skipFng) {
    if (fngRes.status === 'fulfilled' && fngRes.value.ok) {
      try {
        const data = JSON.parse(fngRes.value.text) as {
          data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
        };
        const latest = data.data?.[0];
        const numericVal = Number(latest?.value);
        if (latest && Number.isFinite(numericVal)) {
          const sentiment: MarketSentimentSnapshot = {
            value: numericVal,
            classification: latest.value_classification || 'Neutral',
            updatedAt: checkedAt,
          };
          next.sentiment = sentiment;
          next.updatedAt = checkedAt;
          next.providerStatus.sentiment = 'Live';
          recordProviderSuccess(fngStatus, fngRes.value.latencyMs, 1, checkedAt);
        }
      } catch {
        recordProviderFailure(fngStatus, 'Sentiment payload parse error', checkedAt, fngRes.value.latencyMs);
        next.providerStatus.sentiment = fngStatus?.status ?? 'Degraded';
      }
    } else {
      const errMsg =
        fngRes.status === 'fulfilled' ? `HTTP ${fngRes.value.status}` : 'Sentiment feed unreachable';
      recordProviderFailure(fngStatus, errMsg, checkedAt);
      next.providerStatus.sentiment = fngStatus?.status ?? 'Degraded';
    }
  } else {
    next.providerStatus.sentiment = 'Circuit Open';
  }

  // 1b. Overlay live intraday Yahoo FX quotes (EUR/USD, GBP/USD, USD/JPY, USD/PKR) with 1D/3D/7D deltas
  if (!skipFx && yahooFxResults.length > 0) {
    const fxByPair = new Map<string, FxRateItem>(
      next.fx.map((item) => [item.pair, { ...item, source: item.source ?? 'Frankfurter/ECB', isStaleQuote: item.isStaleQuote ?? true }])
    );
    let liveFxHits = 0;
    for (let i = 0; i < YAHOO_FX_SYMBOLS.length; i++) {
      const res = yahooFxResults[i];
      const spec = YAHOO_FX_SYMBOLS[i];
      if (res && res.status === 'fulfilled' && res.value.ok) {
        const hist = parseYahooChartHistory(res.value.text, false);
        if (hist) {
          fxByPair.set(spec.pair, {
            pair: spec.pair,
            rate: Number(hist.price.toFixed(spec.decimals)),
            referenceDate: checkedAt.slice(0, 10),
            change24hPct: hist.change1dPct,
            change3dPct: hist.change3dPct,
            change7dPct: hist.change7dPct,
            source: 'Yahoo Finance',
            isStaleQuote: false,
          });
          liveFxHits += 1;
        }
      }
    }
    if (liveFxHits > 0) {
      next.fx = Array.from(fxByPair.values());
      next.updatedAt = checkedAt;
      next.providerStatus.fx = 'Live';
      if (fxStatus?.status !== 'Live') {
        recordProviderSuccess(fxStatus, 0, next.fx.length, checkedAt);
      }
    }
  }

  // 4. US Equities, Indices, VIX, DXY, Live US10Y (^TNX in bps) + FRED TIPS Real Yield (in bps + staleness flag)
  if (!skipEquities) {
    const equityList: MarketContextSnapshot['equities'] = [];
    let hasLiveUs10y = false;

    for (let i = 0; i < YAHOO_EQUITY_INDEX_SYMBOLS.length; i++) {
      const res = yahooEqResults[i];
      const spec = YAHOO_EQUITY_INDEX_SYMBOLS[i];
      if (res && res.status === 'fulfilled' && res.value.ok) {
        const hist = parseYahooChartHistory(res.value.text, spec.isYield);
        if (hist) {
          if (spec.key === 'US10Y') hasLiveUs10y = true;
          equityList.push({
            symbol: spec.key,
            name: spec.name,
            priceUsd: Number(hist.price.toFixed(spec.isYield ? 3 : 2)),
            change24hPct: hist.change1dPct,
            change3dPct: hist.change3dPct,
            change3dBps: hist.change3dBps,
            change7dPct: hist.change7dPct,
            changeBps: hist.changeBps,
            isStaleQuote: false,
            observationDate: checkedAt.slice(0, 10),
            source: 'Yahoo Finance',
          });
        }
      }
    }

    const nowMs = Date.now();
    for (let i = 0; i < FRED_YIELD_SERIES.length; i++) {
      const res = fredYieldResults[i];
      const spec = FRED_YIELD_SERIES[i];
      if (spec.key === 'US10Y_FRED_FALLBACK' && hasLiveUs10y) continue;
      if (res && res.status === 'fulfilled' && res.value.ok) {
        try {
          const lines = res.value.text
            .trim()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('observation_date') && !l.endsWith(',.'));
          const last = lines[lines.length - 1];
          const prev = lines[lines.length - 2];
          const prev3 = lines[lines.length - 4];
          const obsDate = last ? last.split(',')[0] : undefined;
          const val = last ? Number(last.split(',')[1]) : NaN;
          const prevVal = prev ? Number(prev.split(',')[1]) : NaN;
          const prev3Val = prev3 ? Number(prev3.split(',')[1]) : NaN;
          if (Number.isFinite(val)) {
            const obsMs = obsDate ? new Date(`${obsDate}T21:00:00Z`).getTime() : NaN;
            // Mark FRED lagged close stale when older than 36 hours (avoids comparing Friday close to Monday intraday headlines)
            const isStale = !Number.isFinite(obsMs) || (nowMs - obsMs) > 36 * 60 * 60 * 1000;
            const outSymbol = spec.key === 'US10Y_FRED_FALLBACK' ? 'US10Y' : spec.key;
            equityList.push({
              symbol: outSymbol,
              name: spec.name,
              priceUsd: Number(val.toFixed(2)),
              change24hPct: null, // Yields are always tracked in bps, never misleading relative %
              change3dPct: null,
              change3dBps: Number.isFinite(prevVal) && Number.isFinite(prev3Val)
                ? Number(((prevVal - prev3Val) * 100).toFixed(1))
                : Number.isFinite(prev3Val)
                  ? Number(((val - prev3Val) * 100).toFixed(1))
                  : null,
              changeBps: Number.isFinite(prevVal) ? Number(((val - prevVal) * 100).toFixed(1)) : null,
              isStaleQuote: isStale,
              observationDate: obsDate,
              source: 'FRED',
            });
          }
        } catch {
          // Non-fatal FRED CSV parse error
        }
      }
    }

    if (equityList.length > 0) {
      next.equities = equityList;
      next.updatedAt = checkedAt;
      next.providerStatus.equities = 'Live';
      recordProviderSuccess(equitiesStatus, 0, equityList.length, checkedAt);
    } else {
      recordProviderFailure(equitiesStatus, 'No live Yahoo/FRED equity quotes returned', checkedAt);
      next.providerStatus.equities = equitiesStatus?.status ?? 'Degraded';
    }
  } else {
    next.providerStatus.equities = 'Circuit Open';
  }

  // 5. Commodities: Gold (XAU), Brent, WTI, Copper (Yahoo Finance v8 10d history)
  if (!skipCommodities) {
    const commodityList: MarketContextSnapshot['commodities'] = [];

    for (let i = 0; i < YAHOO_COMMODITY_SYMBOLS.length; i++) {
      const res = yahooCmdResults[i];
      const spec = YAHOO_COMMODITY_SYMBOLS[i];
      if (res && res.status === 'fulfilled' && res.value.ok) {
        const hist = parseYahooChartHistory(res.value.text, false);
        if (hist) {
          commodityList.push({
            symbol: spec.key,
            name: spec.name,
            priceUsd: Number(hist.price.toFixed(3)),
            change24hPct: hist.change1dPct,
            change3dPct: hist.change3dPct,
            change7dPct: hist.change7dPct,
            unit: spec.unit,
            source: 'Yahoo Finance',
          });
        }
      }
    }

    if (commodityList.length > 0) {
      next.commodities = commodityList;
      next.updatedAt = checkedAt;
      next.providerStatus.commodities = 'Live';
      recordProviderSuccess(commoditiesStatus, 0, commodityList.length, checkedAt);
    } else {
      recordProviderFailure(commoditiesStatus, 'No live commodity quotes returned', checkedAt);
      next.providerStatus.commodities = commoditiesStatus?.status ?? 'Degraded';
    }
  } else {
    next.providerStatus.commodities = 'Circuit Open';
  }

  return next;
}

function createGeminiClient(
  env: Record<string, string | undefined> = process.env
): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey(env);
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 35_000,
      retryOptions: {
        attempts: 2,
      },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapDomain(raw: string): IntelligenceDomain {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('geo') || lower.includes('international') || lower.includes('trade') || lower.includes('politic')) {
    return IntelligenceDomain.GEOPOLITICS;
  }
  if (lower.includes('econ') || lower.includes('monetary') || lower.includes('central bank') || lower.includes('logistic')) {
    return IntelligenceDomain.GLOBAL_ECONOMICS;
  }
  return IntelligenceDomain.FINANCIAL_MARKETS;
}

function mapVerificationLevel(raw: string): VerificationLevel {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('primary') || lower.includes('official')) {
    return VerificationLevel.PRIMARY_OFFICIAL;
  }
  if (lower.includes('developing')) {
    return VerificationLevel.DEVELOPING;
  }
  return VerificationLevel.CORROBORATED;
}

/**
 * Enriches an admitted event with Gemini structured JSON synthesis
 * (`MULTI_LENS_DOSSIER_RESPONSE_SCHEMA`), passing the ingested item, recent Central Bible
 * cluster context, active MarketRegimeSnapshot, and monitored basket concentrations.
 * On Gemini 429 / Quota Exhausted or missing key, preserves a zero-boilerplate
 * Direct Verified Wire fallback record without failing the sweep.
 */
export async function synthesizeMultiLensDossierForEvent(params: {
  event: CentralPoolEvent;
  clusterContext: CentralPoolEvent[];
  marketRegime: MarketRegimeSnapshot;
  basketConcentrations: UserBasketConcentration[];
  registry?: Map<string, SourceProviderStatus>;
  analyticalLensBlock?: string;
  env?: Record<string, string | undefined>;
  bedrockExecutor?: BedrockConverseExecutor;
  onUsage?: (usage: {
    model: string;
    promptTokens: number;
    outputTokens: number;
    accepted: boolean;
    rejectionReason?: string | null;
    latencyMs: number;
  }) => void;
}): Promise<{
  event: CentralPoolEvent;
  aiStatus: SchedulerRunSummary['aiStatus'];
  errorNote: string | null;
}> {
  const {
    event,
    clusterContext,
    marketRegime,
    basketConcentrations,
    registry,
    analyticalLensBlock,
    env = process.env,
    bedrockExecutor,
    onUsage,
  } = params;
  const provider = registry?.get('gemini-ai');
  const checkedAt = new Date().toISOString();
  const started = Date.now();

  const buildFallbackEvent = (
    aiStatus: SchedulerRunSummary['aiStatus'],
    errorNote: string
  ): {
    event: CentralPoolEvent;
    aiStatus: SchedulerRunSummary['aiStatus'];
    errorNote: string;
  } => {
    const primarySource = event.sources[0];
    const fallbackSections = buildDirectVerifiedWireFallback({
      headline: event.headline,
      summary: event.sections.event !== event.headline ? event.sections.event : undefined,
      sourceName: primarySource?.publisher ?? 'Verified Institutional Wire',
      sourceUrl: primarySource?.url ?? null,
      authorityTier: primarySource?.tier ?? 'Institutional Wire',
      publishedAt: event.timestamp,
      domain: event.domain,
      region: event.region,
      matchedBasketTags:
        event.sections.directWireFallback?.matched_basket_tags ??
        Array.from(new Set([event.domain, ...event.keywords.slice(0, 6)])),
      marketRegime,
      globalSignificance: event.globalSignificance,
    });

    return {
      event: {
        ...event,
        processingTier: 'Direct Verified Wire',
        sections: fallbackSections,
      },
      aiStatus,
      errorNote,
    };
  };

  const routing = hasConfiguredSynthesisProvider(env);
  if (!routing.available) {
    recordProviderFailure(provider, 'No LLM synthesis provider configured (Bedrock / Gemini)', checkedAt, 0);
    return buildFallbackEvent(
      'unavailable',
      'No LLM provider configured (set LLM_PROVIDER=bedrock on AWS or GEMINI_API_KEY); retained Direct Verified Wire record without canned prose.'
    );
  }

  try {
    const basePrompt = buildMultiLensSynthesisPrompt({
      item: {
        ...event,
        summary: event.sections.event,
      },
      clusterContext,
      marketRegime,
      basketConcentrations,
    });
    const prompt = analyticalLensBlock
      ? `${basePrompt}\n\n${analyticalLensBlock}`
      : basePrompt;

    const modelTier = event.globalSignificance >= 88 || event.sources.length >= 3 ? 'deep' : 'fast';
    const baseSystemInstruction =
      'You are the Guardian Angel Multi-Lens Intelligence Synthesis Engine. Analyze TODAY\'s specific facts, actors, numbers, and live cross-asset regime. If an analytical lens or precedent block is provided, treat it strictly as a checklist of channels and regime-inversion risks to test — NEVER copy-paste or repeat playbook boilerplate; highlight explicitly where today\'s state confirms or diverges from historical norms. Never fabricate facts and never output buy, sell, short, trim, accumulate, allocate, or hedge instructions.';
    const verificationSummary = event.sections.verification || `Verified via ${event.sources[0]?.publisher ?? 'primary institutional wire'}.`;
    const bedrockSchemaHint = JSON.stringify(MULTI_LENS_DOSSIER_RESPONSE_SCHEMA);

    // Reject-and-regenerate: at most 2 attempts. Raw output is validated BEFORE any processing;
    // advisory drafts are discarded, never scrubbed into stored prose.
    let lastRejection = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const llmRes = await runStructuredLlmCall({
        stage: 'stage1',
        modelTier,
        systemInstruction: baseSystemInstruction,
        prompt:
          attempt === 0
            ? prompt
            : `${prompt}\n\n${STRICT_ZERO_ADVICE_REGENERATION_NOTE}${lastRejection}`,
        geminiSchema: MULTI_LENS_DOSSIER_RESPONSE_SCHEMA as unknown as Schema,
        bedrockSchemaHint,
        env,
        bedrockExecutor,
      });

      const { rawJson, modelName, promptTokens, outputTokens, provider: usedProvider } = llmRes;
      if (!rawJson) {
        throw new Error(`Empty JSON payload from ${usedProvider} multi-lens synthesis`);
      }

      const parsed = JSON.parse(rawJson) as MultiLensDossier;
      const rawDossierCheck = validateMultiLensDossierCompliance(parsed);

      if (rawDossierCheck.advisoryViolations.length > 0) {
        onUsage?.({
          model: modelName,
          promptTokens,
          outputTokens,
          accepted: false,
          rejectionReason: `advisory:${rawDossierCheck.advisoryViolations.join(',')}`,
          latencyMs: Date.now() - started,
        });
        lastRejection = ` Previous draft was rejected for: ${rawDossierCheck.advisoryViolations.join(', ')}.`;
        continue;
      }

      const mappedSections = mapMultiLensDossierToSections(parsed, verificationSummary);
      const sanitizedSections = sanitizeAdvisoryLanguage(mappedSections);
      const reportCheck = validateReportCompliance(sanitizedSections);
      if (!rawDossierCheck.valid || !reportCheck.valid) {
        onUsage?.({
          model: modelName,
          promptTokens,
          outputTokens,
          accepted: false,
          rejectionReason: 'post_generation_compliance_failed',
          latencyMs: Date.now() - started,
        });
        return buildFallbackEvent(
          'active',
          'Multi-lens synthesis failed post-generation compliance check; retained Direct Verified Wire record.'
        );
      }

      const latencyMs = Date.now() - started;
      onUsage?.({
        model: modelName,
        promptTokens,
        outputTokens,
        accepted: true,
        rejectionReason: null,
        latencyMs,
      });
      console.log(
        `[${usedProvider === 'bedrock' ? 'BEDROCK_API' : 'GEMINI_API'}] stage=multi_lens_dossier model=${modelName} ok=true latencyMs=${latencyMs} accession=${event.accessionCode}`
      );
      recordProviderSuccess(provider, latencyMs, 1, checkedAt);

      return {
        event: {
          ...event,
          processingTier: 'AI-Synthesized',
          sourceProviderIds: Array.from(
            new Set([...(event.sourceProviderIds ?? []), usedProvider === 'bedrock' ? 'bedrock-ai' : 'gemini-ai'])
          ),
          sections: sanitizedSections,
        },
        aiStatus: 'active',
        errorNote: null,
      };
    }

    return buildFallbackEvent(
      'active',
      'Multi-lens synthesis contained advisory phrasing after regeneration; rejected and retained Direct Verified Wire record.'
    );
  } catch (err) {
    if (routing.primary === 'bedrock') {
      const classified = classifyBedrockError(err);
      const bedrockModel = `bedrock:${routing.bedrockStage1Model}`;
      console.warn(`[BEDROCK_API] stage=multi_lens_dossier model=${bedrockModel} ok=false reason=${classified.summary}`);
      recordProviderFailure(
        provider,
        classified.summary,
        checkedAt,
        Date.now() - started,
        classified.isQuota ? 'Quota Limited' : undefined
      );
      onUsage?.({
        model: bedrockModel,
        promptTokens: 0,
        outputTokens: 0,
        accepted: false,
        rejectionReason: classified.summary,
        latencyMs: Date.now() - started,
      });
      return buildFallbackEvent(classified.isQuota ? 'quota-limited' : 'unavailable', classified.summary);
    }

    const modelTier = event.globalSignificance >= 88 || event.sources.length >= 3 ? 'deep' : 'fast';
    const modelName = getGeminiModel(modelTier, env);
    const classified = classifyGeminiApiError(err, modelName);
    console.warn(
      `[GEMINI_API] stage=multi_lens_dossier model=${modelName} ok=false reason=${classified.providerError}`
    );

    recordProviderFailure(
      provider,
      classified.providerError,
      checkedAt,
      Date.now() - started,
      classified.overrideStatus
    );
    onUsage?.({
      model: modelName,
      promptTokens: 0,
      outputTokens: 0,
      accepted: false,
      rejectionReason: classified.providerError,
      latencyMs: Date.now() - started,
    });

    return buildFallbackEvent(classified.aiStatus, classified.errorNote);
  }
}

export async function pollGeminiIntelligence(
  priorities: UserPriority[],
  registry: Map<string, SourceProviderStatus>,
  context?: {
    recentPoolEvents?: CentralPoolEvent[];
    marketContext?: MarketContextSnapshot | null;
    profiles?: UserProfile[];
  }
): Promise<{
  events: CentralPoolEvent[];
  aiStatus: SchedulerRunSummary['aiStatus'];
  errorNote: string | null;
}> {
  const provider = registry.get('gemini-ai');
  const checkedAt = new Date().toISOString();
  const started = Date.now();

  const ai = createGeminiClient();
  if (!ai) {
    recordProviderFailure(provider, 'GEMINI_API_KEY not configured (Settings > Secrets)', checkedAt, 0);
    return {
      events: [],
      aiStatus: 'unavailable',
      errorNote: 'GEMINI_API_KEY is not configured in Settings > Secrets; direct official feeds operated normally.',
    };
  }

  const marketRegime = deriveMarketRegimeSnapshot(context?.marketContext ?? null);
  const basketConcentrations: UserBasketConcentration[] =
    context?.profiles && context.profiles.length > 0
      ? deriveUserBasketConcentrations(context.profiles)
      : priorities.slice(0, 3).map((p) => ({
          basket_id: `active:slot_${p.slot}`,
          label: p.focusTitle,
          domain: p.domain,
          concentration: p.slot === 1 ? 'high' : 'medium',
          watch_terms: p.keywords.slice(0, 10),
          exposure_context: p.exposureContext,
        }));

  const prioritySummary = basketConcentrations
    .slice(0, 6)
    .map((b) => `- ${b.label} [${b.concentration}, ${b.domain}]: ${b.watch_terms.slice(0, 6).join(', ')}`)
    .join('\n');

  const clusterHistorySummary = (context?.recentPoolEvents ?? [])
    .slice(0, 6)
    .map((e) => `- [${e.accessionCode} · ${e.timestamp.slice(0, 10)} · sev ${e.globalSignificance}] ${e.headline}`)
    .join('\n');

  const todayIso = checkedAt;
  const todayDateKey = todayIso.slice(0, 10);

  try {
    const researchPrompt = `Conduct an objective, institutional intelligence sweep of the most significant verifiable global financial market, macroeconomic/monetary policy, and geopolitical developments occurring right now.
${prioritySummary ? `Monitored basket concentrations (alongside major systemic developments outside them):\n${prioritySummary}` : ''}

Active Market Regime Snapshot:
${JSON.stringify(marketRegime)}

Identify 2 concrete, verified, high-materiality developments from primary official institutions, central banks, regulatory bodies, or major financial wires.
For each development, gather verified facts, cross-institutional corroboration (yields, CPI/PCE, EIA/IEA/OPEC+, official filings), chronological buildup, concrete operational or policy actions by concerned sectors, one historical parallel, market-regime transmission, two-sided basket impact, and unconfirmed gaps. Strictly NO buy, sell, short, trim, accumulate, or hedge advice.`;

    const groundedResponse = await ai.models.generateContent({
      model: getGeminiModel('fast'),
      contents: researchPrompt,
      config: {
        systemInstruction:
          'You are the Guardian Angel Phase 02–04 autonomous intelligence engine. Deliver strictly objective, verifiable, neutral institutional intelligence. Never give buy, sell, short, trim, accumulate, or hedge advice, political endorsements, or emotional language.',
        tools: [{ googleSearch: {} }],
      },
    });

    const groundedText = groundedResponse.text?.trim() ?? '';
    if (!groundedText) {
      throw new Error('Empty response from Gemini Search grounding');
    }

    const rawChunks =
      groundedResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const groundedSources: SourceEvidence[] = [];
    const seenUrls = new Set<string>();

    for (const chunk of rawChunks) {
      const web = (chunk as { web?: { uri?: string; title?: string } }).web;
      if (web?.uri && !seenUrls.has(web.uri)) {
        seenUrls.add(web.uri);
        let publisher = 'Verified Web Source';
        try {
          const parsedUrl = new URL(web.uri);
          if (parsedUrl.protocol !== 'https:') continue;
          publisher = parsedUrl.hostname.replace(/^www\./, '');
        } catch {
          continue;
        }
        groundedSources.push({
          title: web.title || 'Corroborated Intelligence Filing',
          publisher,
          url: web.uri,
          tier: 'Institutional Wire',
          publishedAt: todayIso,
        });
      }
    }

    const synthesisResponse = await ai.models.generateContent({
      model: getGeminiModel('fast'),
      contents: `Convert the following verified research briefing into 1 to 2 structured Central Intelligence Pool entries adhering strictly to Guardian Angel's MULTI_LENS_DOSSIER_RESPONSE_SCHEMA.

Verified Research Findings:
${groundedText.slice(0, 2400)}

Recent Central Bible Cluster Context:
${clusterHistorySummary || 'No prior cluster records supplied; ground buildup strictly in verified release facts.'}

Active Market Regime Snapshot (echo exact numeric values or null and regime_tag):
${JSON.stringify(marketRegime)}

Monitored User Basket Concentrations:
${prioritySummary || 'Broad financial markets, monetary policy, and geopolitical risk.'}

Available Grounded Sources:
${groundedSources.map((s, idx) => `[${idx + 1}] ${s.title} (${s.publisher})`).join('\n') || 'Cite the named primary institutions from the research.'}

Rules: Strictly neutral institutional prose; zero boilerplate; zero buy, sell, short, trim, accumulate, or hedge instructions.`,
      config: {
        systemInstruction:
          'You structure verified financial and geopolitical intelligence into Guardian Angel Multi-Lens Dossier JSON records. Never fabricate facts or sources and never include buy, sell, short, trim, accumulate, or hedge advice.',
        responseMimeType: 'application/json',
        responseSchema: MULTI_LENS_SWEEP_BATCH_RESPONSE_SCHEMA as unknown as Schema,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    const parsedItems = JSON.parse((synthesisResponse.text ?? '[]').trim()) as Array<{
      headline: string;
      domain: string;
      region: string;
      clusterId: string;
      verificationLevel: string;
      globalSignificance: number;
      criticalOverride: boolean;
      keywords: string[];
      verification: string;
      dossier: MultiLensDossier;
    }>;

    const incomingEvents: CentralPoolEvent[] = [];
    const stampSuffix = Date.now().toString().slice(-4);

    parsedItems.slice(0, 2).forEach((item, index) => {
      if (!item?.dossier) return;
      // Reject (never scrub) any batch item whose raw dossier or headline contains advice
      if (
        validateMultiLensDossierCompliance(item.dossier).advisoryViolations.length > 0 ||
        detectAdvisoryViolations(`${item.headline ?? ''} ${item.verification ?? ''}`).length > 0
      ) {
        return;
      }
      const mappedSections = mapMultiLensDossierToSections(
        item.dossier,
        item.verification || 'Corroborated via multi-source institutional grounding.'
      );
      const sanitizedSections = sanitizeAdvisoryLanguage(mappedSections);
      const compliance = validateReportCompliance(sanitizedSections);
      if (!compliance.valid) return;

      const assignedSources: SourceEvidence[] =
        groundedSources.length > 0
          ? groundedSources.slice(index * 2, index * 2 + 3).length > 0
            ? groundedSources.slice(index * 2, index * 2 + 3)
            : groundedSources.slice(0, 3)
          : [
              {
                title: 'Search-Grounded Multi-Source Verification Record',
                publisher: 'Guardian Angel Verification Engine',
                tier: 'Institutional Wire',
                publishedAt: todayIso,
              },
            ];

      const draft: CentralPoolEvent = {
        id: `evt-ai-${stampSuffix}-${index + 1}`,
        accessionCode: `GA-${todayDateKey.replace(/-/g, '')}-AI${stampSuffix.slice(-2)}${index + 1}`,
        clusterId: item.clusterId || `cluster-ai-${stampSuffix}-${index + 1}`,
        headline: item.headline,
        domain: mapDomain(item.domain),
        region: item.region || 'Global',
        timestamp: todayIso,
        dateKey: todayDateKey,
        verificationLevel: mapVerificationLevel(item.verificationLevel),
        sources: assignedSources,
        deduplicatedCount: Math.max(2, assignedSources.length),
        globalSignificance: Math.min(100, Math.max(40, Math.round(item.globalSignificance))),
        criticalOverride: Boolean(item.criticalOverride && item.globalSignificance >= 90),
        keywords: Array.isArray(item.keywords) ? item.keywords.slice(0, 8) : [],
        connectedEventIds: [],
        updates: [
          {
            id: `upd-ai-${stampSuffix}-${index + 1}`,
            timestamp: todayIso,
            deltaType: 'new_filing',
            previousSeverity: null,
            newSeverity: Math.min(100, Math.max(40, Math.round(item.globalSignificance))),
            sourceId: 'gemini-ai',
            summary:
              'Collected, cross-verified via Gemini Search grounding, and synthesized into Multi-Lens JSON Dossier.',
          },
        ],
        origin: 'live-sweep',
        processingTier: 'AI-Synthesized',
        sourceProviderIds: ['gemini-ai'],
        sections: sanitizedSections,
      };

      const coords = inferEventCoordinates(draft);
      incomingEvents.push({
        ...draft,
        canonicalDomain: coords.canonicalDomain,
        eventClass: coords.eventClass,
        crossDomainContagion: coords.crossDomainContagion,
        entities: coords.entities,
      });
    });

    const latencyMs = Date.now() - started;
    console.log(
      `[GEMINI_API] stage=search_poll status=200 model=${getGeminiModel('fast')} events=${incomingEvents.length} latency=${latencyMs}ms`
    );
    recordProviderSuccess(provider, latencyMs, incomingEvents.length, checkedAt);

    return {
      events: incomingEvents,
      aiStatus: 'active',
      errorNote: null,
    };
  } catch (err) {
    const selectedModel = getGeminiModel('fast');
    const classified = classifyGeminiApiError(err, selectedModel);
    console.warn(
      `[GEMINI_API] stage=search_poll status=${classified.aiStatus} model=${selectedModel} detail=${classified.providerError}`
    );

    recordProviderFailure(
      provider,
      classified.providerError,
      checkedAt,
      Date.now() - started,
      classified.overrideStatus
    );

    return {
      events: [],
      aiStatus: classified.aiStatus,
      errorNote: classified.errorNote,
    };
  }
}

export function mergeAndCapPool(
  incoming: CentralPoolEvent[],
  existingPool: CentralPoolEvent[],
  maxPoolSize = 80
): {
  mergedPool: CentralPoolEvent[];
  addedCount: number;
  deduplicatedCount: number;
} {
  const result = deduplicateDevelopments(incoming, existingPool);
  return {
    ...result,
    mergedPool: result.mergedPool.slice(0, maxPoolSize),
  };
}

/**
 * Stage 2 · Ultra-Efficient Per-User Portfolio Whole-Picture Projection.
 * Called ONLY when a persona's `queueHash` changes (0 calls on cache hit).
 * Combines Event 1 + Event 2 + Event 3 jointly against the user's exact 3 stakes,
 * passes strict zero-advice, anti-bias symmetry, and 4-gram anti-copy-paste overlap gates,
 * and gracefully returns the deterministic baseline on 429, missing key, or gate rejection.
 */
export async function synthesizeTailoredPortfolioBrief(params: {
  baseline: PortfolioWholePicture;
  empiricalStatsNote?: string;
  priorDispatchTexts?: string[];
  registry?: Map<string, SourceProviderStatus>;
  env?: Record<string, string | undefined>;
  bedrockExecutor?: BedrockConverseExecutor;
  onUsage?: (usage: {
    model: string;
    promptTokens: number;
    outputTokens: number;
    accepted: boolean;
    rejectionReason?: string | null;
    latencyMs: number;
  }) => void;
}): Promise<PortfolioWholePicture> {
  const {
    baseline,
    empiricalStatsNote,
    priorDispatchTexts = [],
    registry,
    env = process.env,
    bedrockExecutor,
    onUsage,
  } = params;
  if (baseline.events.length === 0) return baseline;

  const routing = hasConfiguredSynthesisProvider(env);
  if (!routing.available) return baseline;

  const provider = registry?.get('gemini-ai');
  const checkedAt = new Date().toISOString();
  const started = Date.now();
  const fallbackModelName =
    routing.primary === 'bedrock'
      ? `bedrock:${routing.bedrockStage2Model}`
      : getGeminiModel('fast', env);

  const compactInput = {
    persona: baseline.profileLabel,
    regime: baseline.regimeNote,
    macroComposite:
      baseline.macroComposite.code !== 'NONE'
        ? {
            code: baseline.macroComposite.code,
            jurisdiction: baseline.macroComposite.jurisdiction ?? 'GLOBAL',
            label: baseline.macroComposite.label,
            isNonCancellingTrap: baseline.macroComposite.isNonCancellingTrap,
            evidenceAccessions: baseline.macroComposite.evidenceAccessions,
          }
        : null,
    stakes: baseline.matrixRows.map((r) => ({
      slot: r.slot,
      title: r.focusTitle,
      exposureRole: r.exposureSpec.exposureRole,
      tickers: r.exposureSpec.tickers,
      benchmarks: r.exposureSpec.benchmarks,
      horizon: r.exposureSpec.horizon,
      netPattern: r.netPattern,
    })),
    sharedFactorStress: (baseline.sharedFactorStress ?? []).slice(0, 4).map((s) => ({
      factor: s.factor,
      affectedStakes: s.affectedStakeSlots,
      triggerAccessions: s.triggerAccessions,
      regimeAmplifier: s.regimeAmplifier,
      summary: s.summary,
    })),
    activeEvents: baseline.events.map((e) => ({
      code: e.shortLabel,
      accession: e.accessionCode,
      headline: e.headline,
      releaseType: e.releaseType,
      releasePhase: e.releasePhase ?? 'unscheduled',
      economicSurprise: e.economicSurprise?.summary ?? null,
      marketConfirmation: e.marketConfirmation.status,
      attributionConfidence: e.fourAxisAssessment.attribution.level,
      concurrentShocks: e.fourAxisAssessment.attribution.concurrentSameSessionCount,
      priceNote: e.marketConfirmation.note,
      archetypes: e.archetypeCodes,
    })),
    connectedEconomicChains: (baseline.connectedEconomicChains ?? []).slice(0, 5).map((l) => ({
      from: l.sourceAccessionCode,
      to: l.targetAccessionCode,
      type: l.linkType,
      path: l.transmissionPath,
      lagHours: l.lagHours,
      confidence: l.confidence,
      bridgeTerms: l.bridgeTerms,
      rationale: l.rationale,
    })),
    interactionsDetected: baseline.interactions.map((i) => ({
      kind: i.kind,
      certainty: i.relationshipCertainty,
      stakeSlot: i.stakeSlot,
      events: i.involvedAccessions,
      headline: i.headline,
    })),
    independentEvents: baseline.independentEvents.map((e) => ({
      code: e.shortLabel,
      accession: e.accessionCode,
      reason: e.reason,
    })),
    activeStorylines: baseline.activeStorylines.slice(0, 3).map((s) => ({
      title: s.title,
      daySpan: s.daySpan,
      eventCount: s.eventCount,
      delta: s.whatChangedSincePrior,
      thesisChanged: s.thesisEvolution.thesisChanged,
      changeReason: s.thesisEvolution.changeReason,
    })),
    empiricalStatsNote: empiricalStatsNote || 'Insufficient matured sample size (n<20); do not overfit.',
  };

  const stage2Schema = {
    type: Type.OBJECT,
    properties: {
      executiveWholePicture: { type: Type.STRING },
      stakeSummaries: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            slot: { type: Type.INTEGER },
            combinedSummary: { type: Type.STRING },
            stabilizingFactors: { type: Type.ARRAY, items: { type: Type.STRING } },
            pressureFactors: { type: Type.ARRAY, items: { type: Type.STRING } },
            watchpoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['slot', 'combinedSummary', 'stabilizingFactors', 'pressureFactors', 'watchpoints'],
        },
      },
    },
    required: ['executiveWholePicture', 'stakeSummaries'],
  };
  const stage2SchemaHint =
    '{"executiveWholePicture":"string","stakeSummaries":[{"slot":1,"combinedSummary":"string","stabilizingFactors":["string"],"pressureFactors":["string"],"watchpoints":["string"]}]}';

  try {
    const promptBody = `Produce a strictly neutral, zero-advice, zero-bias JSON portfolio whole-picture synthesis combining ALL active events jointly for this specific portfolio.

Rules:
1. Synthesize how E1, E2, E3... interact TOGETHER (reinforcing, offsetting, or domino chains) across the user's exact 3 stakes and tickers/benchmarks.
2. NEVER assume independent news events caused each other unless corroborated; keep items in independentEvents explicitly unlinked, and never treat a market price move as proof of causation.
3. For EVERY stake, give BOTH stabilizing/offsetting factors AND pressure/constraint factors (two-sided balance; or state honestly when no offsetting catalyst is verified).
4. Ground every observation in TODAY'S specific headlines, thesis evolution, and live σ-normalized numbers — NEVER repeat generic playbook text.
5. Strictly ZERO advice, recommendations, trade ideas, allocations, or sensational adjectives.

Portfolio Snapshot:
${JSON.stringify(compactInput)}`;

    const stage2SystemInstruction =
      'You are the Guardian Angel Stage-2 Portfolio Projection Engine. Output crisp, institutional, strictly factual, two-sided cross-event intelligence tailored to the user stakes. Never output buy, sell, short, long, accumulate, trim, hedge, overweight, underweight, rotate, or price targets.';

    // Reject-and-regenerate: advisory drafts are discarded; one stricter retry, then baseline.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const llmRes = await runStructuredLlmCall({
        stage: 'stage2',
        modelTier: 'fast',
        systemInstruction: stage2SystemInstruction,
        prompt:
          attempt === 0
            ? promptBody
            : `${promptBody}\n\n${STRICT_ZERO_ADVICE_REGENERATION_NOTE}`,
        geminiSchema: stage2Schema as unknown as Schema,
        bedrockSchemaHint: stage2SchemaHint,
        env,
        bedrockExecutor,
      });

      const latencyMs = Date.now() - started;
      const { rawJson: raw, modelName, promptTokens, outputTokens } = llmRes;

      if (!raw) {
        onUsage?.({ model: modelName, promptTokens, outputTokens: 0, accepted: false, rejectionReason: 'empty_response', latencyMs });
        return baseline;
      }
      const parsed = JSON.parse(raw) as {
        executiveWholePicture?: string;
        stakeSummaries?: Array<{
          slot: number;
          combinedSummary: string;
          stabilizingFactors: string[];
          pressureFactors: string[];
          watchpoints: string[];
        }>;
      };

      if (!parsed.executiveWholePicture || !Array.isArray(parsed.stakeSummaries)) {
        onUsage?.({ model: modelName, promptTokens, outputTokens, accepted: false, rejectionReason: 'invalid_json_shape', latencyMs });
        return baseline;
      }

      const updatedRows = baseline.matrixRows.map((row) => {
        const match = parsed.stakeSummaries?.find((s) => s.slot === row.slot);
        if (!match) return row;
        return {
          ...row,
          combinedSummary: String(match.combinedSummary || row.combinedSummary).slice(0, 420),
          stabilizingFactors:
            Array.isArray(match.stabilizingFactors) && match.stabilizingFactors.length > 0
              ? match.stabilizingFactors.slice(0, 3).map((x) => String(x).slice(0, 220))
              : row.stabilizingFactors,
          pressureFactors:
            Array.isArray(match.pressureFactors) && match.pressureFactors.length > 0
              ? match.pressureFactors.slice(0, 3).map((x) => String(x).slice(0, 220))
              : row.pressureFactors,
          watchpoints:
            Array.isArray(match.watchpoints) && match.watchpoints.length > 0
              ? match.watchpoints.slice(0, 3).map((x) => String(x).slice(0, 220))
              : row.watchpoints,
        };
      });

      const totalStab = updatedRows.reduce((s, r) => s + r.stabilizingFactors.length, 0);
      const totalPress = updatedRows.reduce((s, r) => s + r.pressureFactors.length, 0);
      const combinedText = [
        parsed.executiveWholePicture,
        ...updatedRows.map(
          (r) => `${r.combinedSummary} ${r.stabilizingFactors.join(' ')} ${r.pressureFactors.join(' ')}`
        ),
      ].join(' ');

      const playbookRefs = [
        ...EVENT_ARCHETYPES.flatMap((a) => [...a.channelsToTest, ...a.regimeInversionConditions]),
        ...priorDispatchTexts,
      ];
      const factualBackgroundTexts = baseline.events.map((e) => e.headline);
      const audit = auditNeutralityAndBias({
        text: combinedText,
        positiveOrStabilizingCount: totalStab,
        negativeOrPressureCount: totalPress,
        // Decision B / Invariant 4: do not force artificial positive/negative symmetry when evidence is one-sided or unpolarized watch.
        requireTwoSidedBalance: false,
        referenceTexts: playbookRefs,
        factualBackgroundTexts,
        maxOverlapRatio: 0.3,
      });

      // Hard gate: reject any biased, advisory, or copy-paste synthesis and keep deterministic baseline
      if (!audit.passed) {
        const reasons = [
          audit.advisoryViolations.length > 0 ? `advisory:${audit.advisoryViolations.join(',')}` : null,
          audit.sensationalViolations.length > 0 ? `sensational:${audit.sensationalViolations.join(',')}` : null,
          audit.symmetryIssues.length > 0 ? 'symmetry' : null,
          audit.overlapExceeded ? `overlap:${audit.overlapScore}` : null,
        ].filter(Boolean).join(';');
        onUsage?.({ model: modelName, promptTokens, outputTokens, accepted: false, rejectionReason: reasons || 'neutrality_gate', latencyMs });
        if (attempt === 0 && audit.advisoryViolations.length > 0) continue;
        return baseline;
      }

      onUsage?.({ model: modelName, promptTokens, outputTokens, accepted: true, rejectionReason: null, latencyMs });
      recordProviderSuccess(provider, latencyMs, 1, checkedAt);
      return {
        ...baseline,
        synthesisMode: 'gemini_stage2_projected',
        modelUsed: modelName,
        executiveWholePicture: parsed.executiveWholePicture.slice(0, 520),
        matrixRows: updatedRows,
        neutralityAudit: audit,
      };
    }
    return baseline;
  } catch (err) {
    if (routing.primary === 'bedrock') {
      const classified = classifyBedrockError(err);
      recordProviderFailure(
        provider,
        classified.summary,
        checkedAt,
        Date.now() - started,
        classified.isQuota ? 'Quota Limited' : undefined
      );
      onUsage?.({
        model: fallbackModelName,
        promptTokens: Math.ceil(JSON.stringify(compactInput).length / 4),
        outputTokens: 0,
        accepted: false,
        rejectionReason: classified.summary.slice(0, 120),
        latencyMs: Date.now() - started,
      });
      return baseline;
    }

    const classified = classifyGeminiApiError(err, fallbackModelName);
    recordProviderFailure(
      provider,
      classified.providerError,
      checkedAt,
      Date.now() - started,
      classified.overrideStatus
    );
    onUsage?.({
      model: fallbackModelName,
      promptTokens: Math.ceil(JSON.stringify(compactInput).length / 4),
      outputTokens: 0,
      accepted: false,
      rejectionReason: classified.providerError.slice(0, 120),
      latencyMs: Date.now() - started,
    });
    return baseline;
  }
}
