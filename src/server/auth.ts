import crypto from 'crypto';

export interface AuthHeaderLookup {
  header(name: string): string | undefined;
}

const PLACEHOLDER_TOKENS = new Set([
  '',
  'MY_ADMIN_SWEEP_TOKEN',
  'CHANGE_ME',
  'changeme',
  'replace-me',
]);

/**
 * Returns true when a strong, non-placeholder ADMIN_SWEEP_TOKEN is configured.
 */
export function isAdminTokenConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  const configuredToken = (env.ADMIN_SWEEP_TOKEN ?? '').trim();
  return configuredToken.length >= 8 && !PLACEHOLDER_TOKENS.has(configuredToken);
}

/**
 * Constant-time admin bearer / header token check.
 * - In production (`NODE_ENV === 'production'`), ALWAYS fails closed (returns false)
 *   if ADMIN_SWEEP_TOKEN is missing, empty, or a placeholder.
 * - In local development / test (`NODE_ENV !== 'production'`), permits interactive
 *   requests when ADMIN_SWEEP_TOKEN is unset; if a token IS set, enforces exact match.
 */
export function isValidAdminRequest(
  req: AuthHeaderLookup,
  env: Record<string, string | undefined> = process.env
): boolean {
  const configuredToken = (env.ADMIN_SWEEP_TOKEN ?? '').trim();
  const isProduction = env.NODE_ENV === 'production';

  if (!configuredToken || PLACEHOLDER_TOKENS.has(configuredToken)) {
    return !isProduction;
  }

  const authHeader = req.header('authorization') ?? '';
  const provided = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : (req.header('x-admin-sweep-token') ?? '').trim();

  if (!provided) return false;

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(configuredToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Whether per-user reads (profiles, briefings, history, replay, audit, quality reviews)
 * require the admin bearer token.
 * - Production: ON by default; only an explicit `REQUIRE_PROFILE_READ_AUTH=false` opts out
 *   (public read-only preview mode).
 * - Dev/test: OFF by default; `REQUIRE_PROFILE_READ_AUTH=true` opts in.
 */
export function isProfileReadAuthRequired(
  env: Record<string, string | undefined> = process.env
): boolean {
  const flag = (env.REQUIRE_PROFILE_READ_AUTH ?? '').trim().toLowerCase();
  if (env.NODE_ENV === 'production') return flag !== 'false';
  return flag === 'true';
}

export function isProfileReadAuthorized(
  req: AuthHeaderLookup,
  env: Record<string, string | undefined> = process.env
): boolean {
  return isProfileReadAuthRequired(env) ? isValidAdminRequest(req, env) : true;
}

interface MiddlewareResponse {
  status(code: number): { json(body: unknown): unknown };
}

/** Express middleware: admin bearer token required (all mutations). */
export function requireAdminAuth(
  env: Record<string, string | undefined> = process.env
) {
  return (req: AuthHeaderLookup, res: MiddlewareResponse, next: () => void): void => {
    if (!isValidAdminRequest(req, env)) {
      res.status(401).json({ error: 'Unauthorized: admin token required.', authRequired: true });
      return;
    }
    next();
  };
}

/** Express middleware: gate for every per-user / stake-derived read route. */
export function requireProfileReadAuth(
  env: Record<string, string | undefined> = process.env
) {
  return (req: AuthHeaderLookup, res: MiddlewareResponse, next: () => void): void => {
    if (!isProfileReadAuthorized(req, env)) {
      res.status(401).json({ error: 'Unauthorized: private per-user data requires the admin token.', authRequired: true });
      return;
    }
    next();
  };
}

/**
 * Throws if running in production without a configured non-placeholder ADMIN_SWEEP_TOKEN.
 */
export function assertProductionAuthConfig(
  env: Record<string, string | undefined> = process.env
): void {
  if (env.NODE_ENV === 'production' && !isAdminTokenConfigured(env)) {
    throw new Error(
      'FATAL SECURITY CONFIG: ADMIN_SWEEP_TOKEN must be set to a strong non-placeholder secret (>= 8 chars) when NODE_ENV=production.'
    );
  }
}
