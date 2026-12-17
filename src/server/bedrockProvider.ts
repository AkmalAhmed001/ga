import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandOutput,
} from '@aws-sdk/client-bedrock-runtime';

export type LlmProviderMode = 'bedrock' | 'gemini' | 'auto';

export interface BedrockConfig {
  enabled: boolean;
  region: string;
  stage1Model: string;
  stage2Model: string;
  maxTokensStage1: number;
  maxTokensStage2: number;
}

export interface LlmTextGenerationResult {
  text: string;
  model: string;
  provider: 'bedrock';
  promptTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export type BedrockConverseExecutor = (params: {
  region: string;
  modelId: string;
  systemInstruction: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
}) => Promise<{
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}>;

const DEFAULT_BEDROCK_REGION = 'us-east-1';
const DEFAULT_BEDROCK_STAGE1_MODEL = 'us.anthropic.claude-3-5-sonnet-20241022-v2:0';
const DEFAULT_BEDROCK_STAGE2_MODEL = 'us.amazon.nova-pro-v1:0';

function cleanEnv(raw: string | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (/^(secret value|your_.*|replace_.*|changeme)$/i.test(v)) return null;
  return v;
}

export function resolveLlmProviderMode(
  env: Record<string, string | undefined> = process.env
): LlmProviderMode {
  const explicit = cleanEnv(env.LLM_PROVIDER)?.toLowerCase();
  if (explicit === 'bedrock' || explicit === 'gemini' || explicit === 'auto') {
    return explicit;
  }
  return 'auto';
}

export function resolveBedrockConfig(
  env: Record<string, string | undefined> = process.env
): BedrockConfig {
  const mode = resolveLlmProviderMode(env);
  const region =
    cleanEnv(env.AWS_BEDROCK_REGION) ??
    cleanEnv(env.AWS_REGION) ??
    cleanEnv(env.AWS_DEFAULT_REGION) ??
    DEFAULT_BEDROCK_REGION;
  const stage1Model =
    cleanEnv(env.BEDROCK_MODEL_STAGE1) ??
    cleanEnv(env.BEDROCK_MODEL_ID) ??
    DEFAULT_BEDROCK_STAGE1_MODEL;
  const stage2Model =
    cleanEnv(env.BEDROCK_MODEL_STAGE2) ??
    cleanEnv(env.BEDROCK_MODEL_ID) ??
    DEFAULT_BEDROCK_STAGE2_MODEL;

  const hasExplicitBedrockSignal = Boolean(
    mode === 'bedrock' ||
      cleanEnv(env.BEDROCK_ENABLED)?.toLowerCase() === 'true' ||
      cleanEnv(env.AWS_BEDROCK_REGION) ||
      cleanEnv(env.BEDROCK_MODEL_ID) ||
      cleanEnv(env.BEDROCK_MODEL_STAGE1) ||
      cleanEnv(env.BEDROCK_MODEL_STAGE2)
  );

  const enabled = mode !== 'gemini' && hasExplicitBedrockSignal;

  return {
    enabled,
    region,
    stage1Model,
    stage2Model,
    maxTokensStage1: 2400,
    maxTokensStage2: 1800,
  };
}

export function isAutoLlmSynthesisEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  const raw =
    cleanEnv(env.ENABLE_AUTO_LLM_SYNTHESIS) ??
    cleanEnv(env.ENABLE_AUTO_GEMINI_SYNTHESIS);
  if (raw) {
    return raw.toLowerCase() === 'true';
  }
  // When Bedrock is explicitly selected as LLM_PROVIDER, enable unattended full-time synthesis by default
  return resolveLlmProviderMode(env) === 'bedrock';
}

export function getDailyLlmCallCap(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = cleanEnv(env.DAILY_LLM_CALL_CAP);
  if (!raw) return 200;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 200;
  return Math.min(5000, Math.max(10, Math.round(num)));
}

/**
 * Extracts raw JSON from model output even when wrapped in markdown code fences or prose preambles.
 */
export function extractJsonObjectString(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

export function classifyBedrockError(err: unknown): {
  isQuota: boolean;
  isAuth: boolean;
  isModelAccess: boolean;
  summary: string;
} {
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown Bedrock error');
  const name = err instanceof Error ? err.name : '';
  const combined = `${name} ${msg}`;

  const isQuota =
    /ThrottlingException|TooManyRequests|ServiceQuotaExceeded|429|rate limit/i.test(combined);
  const isAuth =
    /UnrecognizedClientException|ExpiredToken|InvalidSignature|CredentialsProviderError|Could not load credentials/i.test(
      combined
    );
  const isModelAccess =
    /AccessDeniedException|ValidationException|ResourceNotFoundException|not authorized|model access|use case details/i.test(
      combined
    );

  if (isQuota) {
    return {
      isQuota: true,
      isAuth: false,
      isModelAccess: false,
      summary: `Amazon Bedrock throttled/quota-limited: ${msg.slice(0, 160)}`,
    };
  }
  if (isAuth) {
    return {
      isQuota: false,
      isAuth: true,
      isModelAccess: false,
      summary:
        'Amazon Bedrock AWS credentials missing or expired — attach an IAM instance role with bedrock:InvokeModel or configure AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.',
    };
  }
  if (isModelAccess) {
    return {
      isQuota: false,
      isAuth: false,
      isModelAccess: true,
      summary: `Amazon Bedrock model access or ID error (${msg.slice(0, 160)}). Check Bedrock model access and IAM bedrock:InvokeModel permission in this region.`,
    };
  }
  return {
    isQuota: false,
    isAuth: false,
    isModelAccess: false,
    summary: `Amazon Bedrock error: ${msg.slice(0, 180)}`,
  };
}

const clientCache = new Map<string, BedrockRuntimeClient>();

function getBedrockClient(region: string): BedrockRuntimeClient {
  let client = clientCache.get(region);
  if (!client) {
    client = new BedrockRuntimeClient({ region });
    clientCache.set(region, client);
  }
  return client;
}

async function defaultBedrockConverse(params: {
  region: string;
  modelId: string;
  systemInstruction: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
}): Promise<{ text: string; inputTokens?: number; outputTokens?: number }> {
  const client = getBedrockClient(params.region);
  const command = new ConverseCommand({
    modelId: params.modelId,
    system: [{ text: params.systemInstruction }],
    messages: [
      {
        role: 'user',
        content: [{ text: params.prompt }],
      },
    ],
    inferenceConfig: {
      maxTokens: params.maxTokens,
      temperature: params.temperature,
    },
  });

  const out: ConverseCommandOutput = await client.send(command);
  const contentBlocks = out.output?.message?.content ?? [];
  const text = contentBlocks
    .map((b) => ('text' in b && typeof b.text === 'string' ? b.text : ''))
    .join('\n')
    .trim();

  return {
    text,
    inputTokens: out.usage?.inputTokens,
    outputTokens: out.usage?.outputTokens,
  };
}

/**
 * Generates structured JSON via Amazon Bedrock Converse API (Claude, Nova, Llama, etc.).
 * Uses AWS IAM Instance Role automatically on EC2/ECS/Lightsail — no static API keys required.
 */
export async function generateBedrockJson(params: {
  stage: 'stage1' | 'stage2';
  systemInstruction: string;
  prompt: string;
  schemaHint: string;
  env?: Record<string, string | undefined>;
  executor?: BedrockConverseExecutor;
}): Promise<LlmTextGenerationResult> {
  const cfg = resolveBedrockConfig(params.env ?? process.env);
  const modelId = params.stage === 'stage1' ? cfg.stage1Model : cfg.stage2Model;
  const maxTokens = params.stage === 'stage1' ? cfg.maxTokensStage1 : cfg.maxTokensStage2;
  const started = Date.now();
  const exec = params.executor ?? defaultBedrockConverse;

  const enforcedPrompt = `${params.prompt}\n\nIMPORTANT OUTPUT FORMAT: Return ONLY a single valid JSON object (no markdown fences, no commentary) strictly matching this JSON schema:\n${params.schemaHint}`;

  const res = await exec({
    region: cfg.region,
    modelId,
    systemInstruction: params.systemInstruction,
    prompt: enforcedPrompt,
    maxTokens,
    temperature: 0.1,
  });

  const latencyMs = Date.now() - started;
  const cleaned = extractJsonObjectString(res.text);

  return {
    text: cleaned,
    model: `bedrock:${modelId}`,
    provider: 'bedrock',
    promptTokens: res.inputTokens ?? Math.ceil(enforcedPrompt.length / 4),
    outputTokens: res.outputTokens ?? Math.ceil(cleaned.length / 4),
    latencyMs,
  };
}
