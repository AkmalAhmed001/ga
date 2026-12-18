import crypto from 'crypto';

export interface AuthHeaderLookup {
  header(name: string): string | undefined;
  params?: { userId?: string };
  query?: { userId?: string };
  body?: { userId?: string };
  authContext?: RequestAuthContext;
}

export interface UserTokenLookup {
  getUserProfileByToken?(token: string): { id: string } | null;
}

export interface RequestAuthContext {
  authorized: boolean;
  role: 'admin' | 'user' | 'anonymous';
  userId?: string;
}

/** Minimum admin secret length. `openssl rand -hex 32` (64 chars) is recommended. */
export const MIN_ADMIN_TOKEN_LENGTH = 16;

const PLACEHOLDER_TOKENS = new Set([
  '',
  'MY_ADMIN_SWEEP_TOKEN',
  'CHANGE_ME',
  'changeme',
  'replace-me',
  'secret value',
]);

/**
 * Returns true when a strong, non-placeholder ADMIN_SWEEP_TOKEN is configured.
 */
export function isAdminTokenConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  const configuredToken = (env.ADMIN_SWEEP_TOKEN ?? '').trim();
  return configuredToken.length >= MIN_ADMIN_TOKEN_LENGTH && !PLACEHOLDER_TOKENS.has(configuredToken);
}

function extractProvidedUserToken(req: AuthHeaderLookup): string {
  const explicit = (req.header('x-user-token') ?? '').trim();
  if (explicit) return explicit;
  const authHeader = req.header('authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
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
 * Validates external user access token against user profiles and verifies scope.
 */
export function resolveUserTokenProfile(
  req: AuthHeaderLookup,
  db?: UserTokenLookup | null
): { id: string } | null {
  if (!db || typeof db.getUserProfileByToken !== 'function') return null;
  const provided = extractProvidedUserToken(req);
  if (!provided) return null;
  const profile = db.getUserProfileByToken(provided);
  if (!profile) return null;

  const requestedUserId = req.params?.userId ?? req.query?.userId ?? req.body?.userId;
  if (requestedUserId && requestedUserId !== profile.id) {
    return null;
  }
  return profile;
}

export function isValidUserTokenRequest(
  req: AuthHeaderLookup,
  db?: UserTokenLookup | null
): boolean {
  return resolveUserTokenProfile(req, db) !== null;
}

/**
 * Resolves full authentication role ('admin' | 'user' | 'anonymous') and enforces per-user scope.
 */
export function resolveRequestAuth(
  req: AuthHeaderLookup,
  db?: UserTokenLookup | null,
  env: Record<string, string | undefined> = process.env
): RequestAuthContext {
  // Check explicit user token if present in dev mode when admin token isn't configured,
  // or when admin token check doesn't match an admin secret.
  const hasExplicitUserHeader = Boolean((req.header('x-user-token') ?? '').trim());
  const providedToken = extractProvidedUserToken(req);
  const adminConfigured = isAdminTokenConfigured(env);

  if (!hasExplicitUserHeader && (adminConfigured || env.NODE_ENV === 'production')) {
    if (isValidAdminRequest(req, env)) {
      return { authorized: true, role: 'admin' };
    }
  }

  if (providedToken) {
    const profile = db?.getUserProfileByToken?.(providedToken) ?? null;
    if (profile) {
      const requestedUserId = req.params?.userId ?? req.query?.userId ?? req.body?.userId;
      if (requestedUserId && requestedUserId !== profile.id) {
        return { authorized: false, role: 'anonymous' };
      }
      return { authorized: true, role: 'user', userId: profile.id };
    }
    // If an explicit user token was supplied in dev without admin config, fail closed instead of falling back to open dev admin.
    if (hasExplicitUserHeader || providedToken.startsWith('ga-tok-')) {
      return { authorized: false, role: 'anonymous' };
    }
  }

  if (isValidAdminRequest(req, env)) {
    return { authorized: true, role: 'admin' };
  }

  return { authorized: false, role: 'anonymous' };
}

/**
 * Whether per-user reads (profiles, briefings, history, replay, audit, quality reviews)
 * require authentication.
 * - Production: ON by default; only an explicit `REQUIRE_PROFILE_READ_AUTH=false` opts out.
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
  db?: UserTokenLookup | null,
  env: Record<string, string | undefined> = process.env
): boolean {
  const ctx = resolveRequestAuth(req, db, env);
  req.authContext = ctx;
  if (ctx.authorized) return true;
  if (!isProfileReadAuthRequired(env) && !extractProvidedUserToken(req)) {
    req.authContext = { authorized: true, role: 'admin' };
    return true;
  }
  return false;
}

/** Express middleware: admin bearer token required (system sweeps, scheduler, token issuance). */
export function requireAdminAuth(
  env: Record<string, string | undefined> = process.env
): any {
  return (req: any, res: any, next: any): void => {
    if (!isValidAdminRequest(req, env)) {
      res.status(401).json({ error: 'Unauthorized: admin token required.', authRequired: true });
      return;
    }
    req.authContext = { authorized: true, role: 'admin' };
    next();
  };
}

/** Express middleware: allows admin OR an authenticated external user scoped to their own userId. */
export function requireUserOrAdminAuth(
  db?: UserTokenLookup | null,
  env: Record<string, string | undefined> = process.env
): any {
  return (req: any, res: any, next: any): void => {
    const ctx = resolveRequestAuth(req, db, env);
    req.authContext = ctx;
    if (!ctx.authorized) {
      res.status(401).json({
        error: 'Unauthorized: admin token or matching external user token required.',
        authRequired: true,
      });
      return;
    }
    next();
  };
}

/** Express middleware: gate for every per-user / stake-derived read route. */
export function requireProfileReadAuth(
  db?: UserTokenLookup | null,
  env: Record<string, string | undefined> = process.env
): any {
  return (req: any, res: any, next: any): void => {
    if (!isProfileReadAuthorized(req, db, env)) {
      res.status(401).json({
        error: 'Unauthorized: private per-user data requires admin or valid external user token.',
        authRequired: true,
      });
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
      'FATAL SECURITY CONFIG: ADMIN_SWEEP_TOKEN must be set to a strong non-placeholder secret (>= ' +
        MIN_ADMIN_TOKEN_LENGTH +
        ' chars; generate with `openssl rand -hex 32`) when NODE_ENV=production.'
    );
  }
}
