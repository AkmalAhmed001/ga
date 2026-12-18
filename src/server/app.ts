import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import {
  deriveMarketRegimeSnapshot,
  evaluateDistributionPolicy,
} from '../intelligence/engine';
import { EVENT_ARCHETYPES } from '../intelligence/archetypeEngine';
import { buildPortfolioWholePicture } from '../intelligence/compoundAnalysis';
import { buildRollingStorylines } from '../intelligence/storylineEngine';
import { runPointInTimeReplay } from '../intelligence/pointInTimeReplay';
import { MACRO_CATALYST_CALENDAR } from '../config/macroCalendar';
import { IntelligenceDomain, UserPriority } from '../intelligence/types';
import {
  isAdminTokenConfigured,
  isProfileReadAuthRequired,
  RequestAuthContext,
  requireAdminAuth,
  requireProfileReadAuth,
  requireUserOrAdminAuth,
} from './auth';
import { GuardianAngelDatabase, isValidIanaTimeZone } from './db';
import { getGeminiIntegrationStatus, hasConfiguredSynthesisProvider } from './multiSourceCollector';
import { getDailyLlmCallCap, isAutoLlmSynthesisEnabled } from './bedrockProvider';
import { DeliveryNotifier } from './notifier';
import { IntelligenceScheduler } from './scheduler';

const USER_ID_PATTERN = /^[a-z0-9_-]{3,48}$/i;
const VALID_DOMAINS = new Set<string>(Object.values(IntelligenceDomain));
const VALID_OUTCOME_LABELS = new Set([
  'true_positive',
  'early_warning_flat',
  'false_positive',
  'missed_event',
  'correct_suppression',
]);
const VALID_EXPOSURE_ROLES = new Set([
  'long_asset',
  'short_asset',
  'net_importer',
  'net_exporter',
  'rate_receiver',
  'rate_borrower',
]);

export function validatePrioritiesPayload(
  raw: unknown
): [UserPriority, UserPriority, UserPriority] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const cleaned: UserPriority[] = [];
  for (let idx = 0; idx < 3; idx += 1) {
    const item = raw[idx] as Record<string, unknown>;
    if (!item || typeof item !== 'object') return null;
    const domain = String(item.domain ?? '');
    if (!VALID_DOMAINS.has(domain)) return null;
    const focusTitle = String(item.focusTitle ?? '').trim().slice(0, 120);
    const exposureContext = String(item.exposureContext ?? '').trim().slice(0, 280);
    if (!focusTitle || !exposureContext) return null;
    const keywords = Array.isArray(item.keywords)
      ? item.keywords
          .map((k) => String(k).trim().slice(0, 48))
          .filter((k) => k.length >= 2)
          .slice(0, 20)
      : [];
    let exposureSpec: UserPriority['exposureSpec'] = undefined;
    if (item.exposureSpec && typeof item.exposureSpec === 'object') {
      const rawSpec = item.exposureSpec as Record<string, unknown>;
      const cleanList = (v: unknown, maxLen: number) =>
        Array.isArray(v)
          ? v
              .map((s) => String(s).trim().slice(0, maxLen))
              .filter((s) => s.length >= 1)
              .slice(0, 12)
          : undefined;
      const horizonRaw = String(rawSpec.horizon ?? '').trim();
      const validHorizon =
        horizonRaw === 'intraday' || horizonRaw === 'swing' || horizonRaw === 'multi_quarter'
          ? horizonRaw
          : undefined;
      const roleRaw = String(rawSpec.exposureRole ?? '').trim();
      const validRole = VALID_EXPOSURE_ROLES.has(roleRaw)
        ? (roleRaw as NonNullable<UserPriority['exposureSpec']>['exposureRole'])
        : undefined;
      exposureSpec = {
        tickers: cleanList(rawSpec.tickers, 24),
        benchmarks: cleanList(rawSpec.benchmarks, 24),
        channels: cleanList(rawSpec.channels, 48),
        geography: cleanList(rawSpec.geography, 80),
        horizon: validHorizon,
        ...(validRole ? { exposureRole: validRole } : {}),
      };
    }
    cleaned.push({
      slot: (idx + 1) as 1 | 2 | 3,
      domain: domain as IntelligenceDomain,
      focusTitle,
      keywords,
      exposureContext,
      ...(exposureSpec ? { exposureSpec } : {}),
    });
  }
  return cleaned as [UserPriority, UserPriority, UserPriority];
}

function parseTrustProxy(raw?: string): boolean | number {
  const val = (raw ?? '').trim().toLowerCase();
  if (!val) return 1;
  if (val === 'false' || val === '0') return false;
  if (val === 'true') return true;
  const num = Number(val);
  return Number.isInteger(num) && num >= 0 ? num : 1;
}

export interface CreateAppOptions {
  db: GuardianAngelDatabase;
  notifier: DeliveryNotifier;
  scheduler: IntelligenceScheduler;
  env?: Record<string, string | undefined>;
  disableRateLimit?: boolean;
}

export function createGuardianAngelApp(options: CreateAppOptions): express.Express {
  const { db, notifier, scheduler, env = process.env, disableRateLimit = false } = options;
  const isProd = env.NODE_ENV === 'production';

  const app = express();
  app.set('trust proxy', parseTrustProxy(env.TRUST_PROXY));

  // Security headers (CSP enabled in production without upgrade-insecure-requests so plain HTTP EC2 previews work)
  app.use(
    helmet({
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com'],
              imgSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              upgradeInsecureRequests: null,
            },
          }
        : false,
      strictTransportSecurity: env.ENABLE_HSTS === 'true' ? undefined : false,
      crossOriginOpenerPolicy: env.ENABLE_HSTS === 'true' ? undefined : false,
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  // Explicit CORS policy: same-origin by default; allowlisted origins via CORS_ALLOWED_ORIGINS
  const allowedOrigins = new Set(
    (env.CORS_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin');
    if (origin) {
      const host = req.header('host');
      const isSameOrigin =
        Boolean(host) &&
        (origin === `http://${host}` || origin === `https://${host}`);
      if (isSameOrigin || allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Admin-Sweep-Token, X-User-Token'
        );
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'Origin not permitted by CORS policy.' });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Rate limiting on API routes
  if (!disableRateLimit) {
    app.use(
      '/api',
      rateLimit({
        windowMs: 60_000,
        limit: 240,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many API requests; please retry shortly.' },
      })
    );
    app.use(
      '/api/market-context',
      rateLimit({
        windowMs: 60_000,
        limit: 40,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Market context rate limit exceeded; please retry shortly.' },
      })
    );
    app.use(
      '/api/intelligence/sweep',
      rateLimit({
        windowMs: 5 * 60_000,
        limit: 12,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Sweep rate limit exceeded; please wait before triggering another sweep.' },
      })
    );
    // Credential-guessing lockout: only failed attempts (status >= 400) count toward the limit,
    // so legitimate logins are never blocked, but guessing a token or the admin secret is capped per IP.
    app.use(
      ['/api/auth/user-login', '/api/auth/verify'],
      rateLimit({
        windowMs: 15 * 60_000,
        limit: 10,
        skipSuccessfulRequests: true,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many failed authentication attempts; please try again later.' },
      })
    );
  }

  // Failed-auth lockout for every token-gated route (not just login/verify): only 401/403 responses
  // count, so validation errors and normal traffic never lock out a legitimate caller.
  if (!disableRateLimit) {
    app.use(
      [
        '/api/profiles',
        '/api/briefings',
        '/api/audit',
        '/api/replay',
        '/api/quality-reviews',
        '/api/scheduler',
        '/api/database',
        '/api/intelligence',
        '/api/auth/generate-token',
      ],
      rateLimit({
        windowMs: 15 * 60_000,
        limit: 30,
        skipSuccessfulRequests: true,
        requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many failed authentication attempts; please try again later.' },
      })
    );
  }

  // Single unified auth middlewares
  const adminAuth = requireAdminAuth(env);
  const profileReadAuth = requireProfileReadAuth(db, env);
  const userOrAdminAuth = requireUserOrAdminAuth(db, env);

  // AWS Healthcheck Endpoint (never exposes secrets; advertises auth mode so UI knows when to prompt)
  app.get('/api/health', (_req: Request, res: Response) => {
    const sources = scheduler.getSourceStatusList();
    const synthRouting = hasConfiguredSynthesisProvider(env);
    res.json({
      status: 'ok',
      dbReady: true,
      counts: db.getTableCounts(),
      sourcesLive: sources.filter((s) => s.status === 'Live').length,
      sourcesTotal: sources.length,
      scheduler: scheduler.getState(),
      auth: {
        adminTokenConfigured: isAdminTokenConfigured(env),
        profileReadAuthRequired: isProfileReadAuthRequired(env),
      },
      gemini: getGeminiIntegrationStatus(env),
      llmProvider: {
        mode: synthRouting.mode,
        primary: synthRouting.primary,
        failover: synthRouting.failover,
        available: synthRouting.available,
        bedrockRegion: synthRouting.bedrockRegion,
        bedrockStage1Model: synthRouting.bedrockStage1Model,
        bedrockStage2Model: synthRouting.bedrockStage2Model,
        autoSynthesisEnabled: isAutoLlmSynthesisEnabled(env),
        dailyCallCap: getDailyLlmCallCap(env),
        todayCallCount: db.getTodayLlmCallCount(),
      },
    });
  });

  // Token verification endpoint for the in-memory UI admin unlock modal
  app.get('/api/auth/verify', adminAuth, (_req: Request, res: Response) => {
    res.json({ authenticated: true });
  });

  // Shared Central Intelligence Pool — strictly isolated from personal user profiles
  app.get('/api/pool', (_req: Request, res: Response) => {
    const events = db.getAllCanonicalEvents(80);
    res.json({
      events,
      lastSweepTimestamp: scheduler.getState().lastRunAt,
      totalEvents: events.length,
      counts: db.getTableCounts(),
      scheduler: scheduler.getState(),
    });
  });

  // Live Macro FX, Crypto & Market Sentiment Snapshot (in-flight deduped + cooldown guarded)
  app.get('/api/market-context', async (_req: Request, res: Response) => {
    const snapshot = await scheduler.ensureMarketContext();
    res.json(snapshot);
  });

  // Source Health Registry, Circuit Breakers & Scheduler Telemetry
  app.get('/api/sources', (_req: Request, res: Response) => {
    res.json({
      sources: scheduler.getSourceStatusList(),
      scheduler: scheduler.getState(),
    });
  });

  // Scheduler Configuration (Enable/Pause Autonomous Background Polling & Interval)
  app.get('/api/scheduler', (_req: Request, res: Response) => {
    res.json(scheduler.getState());
  });

  app.post('/api/scheduler', adminAuth, (req: Request, res: Response) => {
    const { enabled, intervalMinutes } = req.body ?? {};
    const updated = scheduler.configure({
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
      intervalMinutes:
        typeof intervalMinutes === 'number' && Number.isFinite(intervalMinutes)
          ? intervalMinutes
          : undefined,
    });
    res.json(updated);
  });

  // Read-only Analytical Archetype Lenses & Empirical Scorecard
  app.get('/api/archetypes', (_req: Request, res: Response) => {
    const archetypes = EVENT_ARCHETYPES.map((a) => ({
      code: a.code,
      title: a.title,
      specificity: a.specificity,
      domain: a.domain,
      channelsToTest: a.channelsToTest,
      regimeInversionConditions: a.regimeInversionConditions,
      mappedSectors: a.mappedSectors,
      empiricalStats: db.getArchetypeEmpiricalStats(a.code),
      recentPrecedents: db.getRecentArchetypePrecedents(a.code, 3),
    }));
    res.json({
      total: archetypes.length,
      selectionBias: db.getSelectionBiasBreakdown(),
      archetypes,
    });
  });

  // Rolling 14-day Multi-Day Storylines with Persistent Thesis Evolution (#11)
  app.get('/api/storylines', (req: Request, res: Response) => {
    const rawDays = Number(req.query.days ?? 14);
    const days = Number.isFinite(rawDays) ? Math.min(30, Math.max(1, Math.round(rawDays))) : 14;
    const events = db.getAllCanonicalEvents(120);
    const priorTheses = db.getPersistedStorylineTheses();
    const storylines = buildRollingStorylines(events, days, Date.now(), priorTheses);
    res.json({ windowDays: days, total: storylines.length, storylines });
  });

  // Scheduled Macro, Central Bank, Energy, Pakistan & Mega-Cap Earnings Catalyst Calendar
  app.get('/api/calendar', (_req: Request, res: Response) => {
    res.json({ total: MACRO_CATALYST_CALENDAR.length, events: MACRO_CATALYST_CALENDAR });
  });

  // Objective Performance Benchmarks: Engineering Reliability vs Intelligence Quality vs Cost (#13)
  app.get('/api/benchmarks', (_req: Request, res: Response) => {
    res.json(db.getPerformanceBenchmarks());
  });

  // ---------------------------------------------------------------------------
  // Private / Per-User Stake-Derived Routes — ALL gated by one profileReadAuth middleware
  // ---------------------------------------------------------------------------

  // Point-in-Time Historical Replay (exposes per-user stake-driven output)
  app.get('/api/replay', profileReadAuth, (req: Request, res: Response) => {
    const authCtx = (req as Request & { authContext?: RequestAuthContext }).authContext;
    const defaultUid = authCtx?.role === 'user' && authCtx.userId ? authCtx.userId : 'user_us_ai_semis_gold_fx';
    const userId = String(req.query.userId ?? defaultUid).trim();
    const asOfRaw = String(req.query.asOf ?? new Date().toISOString()).trim();
    if (!USER_ID_PATTERN.test(userId)) {
      res.status(400).json({ error: 'Invalid userId parameter.' });
      return;
    }
    const asOfDate = new Date(asOfRaw);
    if (Number.isNaN(asOfDate.getTime())) {
      res.status(400).json({ error: 'Invalid asOf ISO-8601 timestamp.' });
      return;
    }
    const profile = db.getUserProfile(userId);
    if (!profile) {
      res.status(404).json({ error: `User profile '${userId}' not found.` });
      return;
    }
    const inputs = db.getPointInTimeReplayInputs(500);
    const result = runPointInTimeReplay({
      asOfIso: asOfDate.toISOString(),
      profile,
      ...inputs,
    });
    res.json(result);
  });

  // Independent Intelligence-Quality Evaluations & Candidate Missed Events (#7)
  app.get('/api/quality-reviews', profileReadAuth, (req: Request, res: Response) => {
    const rawSigma = Number(req.query.minSigma ?? 2.0);
    const minSigma = Number.isFinite(rawSigma) ? Math.max(1.0, Math.min(5.0, rawSigma)) : 2.0;
    res.json({
      summary: db.getIntelligenceQualitySummary(),
      candidateMissedEvents: db.flagPotentialMissedEvents(minSigma),
    });
  });

  app.post('/api/quality-reviews', adminAuth, (req: Request, res: Response) => {
    const b = req.body ?? {};
    const accessionId = typeof b.accessionId === 'string' ? b.accessionId.trim().slice(0, 64) : '';
    const outcomeLabel = typeof b.outcomeLabel === 'string' ? b.outcomeLabel.trim() : '';
    if (!accessionId || !VALID_OUTCOME_LABELS.has(outcomeLabel)) {
      res.status(400).json({
        error:
          'accessionId and valid outcomeLabel (true_positive | early_warning_flat | false_positive | missed_event | correct_suppression) are required.',
      });
      return;
    }
    const reviewId = db.recordQualityReview({
      accessionId,
      userId: typeof b.userId === 'string' && USER_ID_PATTERN.test(b.userId) ? b.userId : null,
      reviewerType:
        b.reviewerType === 'automated_retrospective' ? 'automated_retrospective' : 'analyst_audit',
      relevanceAccurate: typeof b.relevanceAccurate === 'boolean' ? b.relevanceAccurate : null,
      transmissionAccurate:
        typeof b.transmissionAccurate === 'boolean' ? b.transmissionAccurate : null,
      directionalAligned: typeof b.directionalAligned === 'boolean' ? b.directionalAligned : null,
      timingAccurate: typeof b.timingAccurate === 'boolean' ? b.timingAccurate : null,
      attributionConfidence:
        typeof b.attributionConfidence === 'number' && Number.isFinite(b.attributionConfidence)
          ? b.attributionConfidence
          : null,
      outcomeLabel: outcomeLabel as
        | 'true_positive'
        | 'early_warning_flat'
        | 'false_positive'
        | 'missed_event'
        | 'correct_suppression',
      notes: typeof b.notes === 'string' ? b.notes.slice(0, 500) : undefined,
    });
    res.status(201).json({ reviewId, summary: db.getIntelligenceQualitySummary() });
  });

  // External User Authentication & Token Routes
  app.post('/api/auth/user-login', (req: Request, res: Response) => {
    const { userId, userToken } = req.body ?? {};
    const cleanToken = typeof userToken === 'string' ? userToken.trim() : '';
    if (!cleanToken) {
      res.status(400).json({ error: 'userToken is required.' });
      return;
    }
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    if (cleanUserId && !USER_ID_PATTERN.test(cleanUserId)) {
      res.status(400).json({ error: 'Invalid userId format.' });
      return;
    }
    const profile = cleanUserId
      ? db.verifyUserToken(cleanUserId, cleanToken)
      : db.getUserProfileByToken(cleanToken);
    if (!profile) {
      res.status(401).json({ error: 'Invalid user ID or access token.' });
      return;
    }
    res.json({ success: true, profile });
  });

  app.post('/api/auth/generate-token', adminAuth, (req: Request, res: Response) => {
    const cleanUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    if (!cleanUserId || !USER_ID_PATTERN.test(cleanUserId)) {
      res.status(400).json({ error: 'Valid userId is required.' });
      return;
    }
    const newToken = `ga-tok-${crypto.randomBytes(16).toString('hex')}`;
    const updated = db.updateUserToken(cleanUserId, newToken);
    if (!updated) {
      res.status(404).json({ error: `User profile '${cleanUserId}' not found.` });
      return;
    }
    res.json({ success: true, userId: cleanUserId, userToken: newToken, profile: updated });
  });

  // Isolated Multi-User Stake Profiles
  app.get('/api/profiles', profileReadAuth, (req: Request, res: Response) => {
    const authCtx = (req as Request & { authContext?: RequestAuthContext }).authContext;
    if (authCtx?.role === 'user' && authCtx.userId) {
      const single = db.getUserProfile(authCtx.userId);
      res.json({ profiles: single ? [single] : [] });
      return;
    }
    const profiles = db.getAllUserProfiles();
    res.json({ profiles });
  });

  app.put('/api/profiles/:userId', userOrAdminAuth, (req: Request, res: Response) => {
    const userId = String(req.params.userId ?? '').trim();
    if (!USER_ID_PATTERN.test(userId)) {
      res.status(400).json({ error: 'Invalid user profile identifier.' });
      return;
    }

    const body = req.body ?? {};
    const validatedPriorities =
      body.priorities !== undefined ? validatePrioritiesPayload(body.priorities) : undefined;
    if (body.priorities !== undefined && !validatedPriorities) {
      res.status(400).json({
        error: 'Profile must define exactly 3 valid priorities with focus titles and exposure notes.',
      });
      return;
    }

    if (body.timezone !== undefined) {
      if (typeof body.timezone !== 'string' || !isValidIanaTimeZone(body.timezone)) {
        res.status(400).json({
          error:
            'Invalid timezone. Must be a valid IANA timezone identifier (e.g. Asia/Karachi, America/New_York, UTC).',
        });
        return;
      }
    }

    const updated = db.updateUserProfile(userId, {
      displayName: typeof body.displayName === 'string' ? body.displayName.slice(0, 80) : undefined,
      priorities: validatedPriorities ?? undefined,
      dailyReportCap: typeof body.dailyReportCap === 'number' ? body.dailyReportCap : undefined,
      blindSpotAllowance:
        body.blindSpotAllowance === 0 || body.blindSpotAllowance === 1
          ? body.blindSpotAllowance
          : undefined,
      convenienceWindow:
        typeof body.convenienceWindow === 'string' ? body.convenienceWindow : undefined,
      timezone: typeof body.timezone === 'string' ? body.timezone.trim() : undefined,
      allowCriticalOverride:
        typeof body.allowCriticalOverride === 'boolean' ? body.allowCriticalOverride : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: `User profile '${userId}' not found.` });
      return;
    }

    // Immediately invalidate cached Whole-Picture synthesis when stake definitions change (#10)
    if (validatedPriorities) {
      db.invalidatePortfolioSynthesis(userId);
    }

    const events = db.getAllCanonicalEvents(80);
    const dispatchesMap = db.getUserDispatchesMap(userId);
    const marketRegime = deriveMarketRegimeSnapshot(scheduler.getMarketContext());
    const distribution = evaluateDistributionPolicy(
      events,
      updated,
      undefined,
      dispatchesMap,
      marketRegime
    );

    res.json({
      profile: updated,
      distribution,
    });
  });

  // Isolated Two-Speed Briefings Endpoint per User (Prompt Interrupt vs. At Convenience)
  app.get('/api/briefings/:userId', profileReadAuth, (req: Request, res: Response) => {
    const userId = String(req.params.userId ?? '').trim();
    if (!USER_ID_PATTERN.test(userId)) {
      res.status(400).json({ error: 'Invalid user profile identifier.' });
      return;
    }

    const profile = db.getUserProfile(userId);
    if (!profile) {
      res.status(404).json({ error: `User profile '${userId}' not found.` });
      return;
    }

    const events = db.getAllCanonicalEvents(80);
    const dispatchesMap = db.getUserDispatchesMap(userId);
    const marketCtx = scheduler.getMarketContext();
    const marketRegime = deriveMarketRegimeSnapshot(marketCtx);
    const priorTheses = db.getPersistedStorylineTheses();
    const distribution = evaluateDistributionPolicy(
      events,
      profile,
      undefined,
      dispatchesMap,
      marketRegime
    );
    const baselineWhole = buildPortfolioWholePicture({
      profile,
      distribution,
      poolEvents: events,
      marketContext: marketCtx,
      marketRegime,
      priorTheses,
    });
    const wholePicture = db.resolvePortfolioSynthesisWithCache(userId, baselineWhole);

    res.json({
      profile,
      distribution,
      wholePicture,
      dispatches: Array.from(dispatchesMap.values()),
      recentReceipts: notifier.getRecentReceipts(userId, 15),
    });
  });

  // Versioned Permanent Portfolio Synthesis Archive per User (#12) — gated by profileReadAuth
  app.get('/api/briefings/:userId/history', profileReadAuth, (req: Request, res: Response) => {
    const userId = String(req.params.userId ?? '').trim();
    if (!USER_ID_PATTERN.test(userId)) {
      res.status(400).json({ error: 'Invalid user profile identifier.' });
      return;
    }
    if (!db.getUserProfile(userId)) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    const limit = Number(req.query.limit ?? 20);
    res.json({
      userId,
      versions: db.getPortfolioSynthesisHistory(userId, Number.isFinite(limit) ? limit : 20),
    });
  });

  // Structured Decision Audit Trail — gated by profileReadAuth (exposes per-user stake routing)
  app.get('/api/audit', profileReadAuth, (req: Request, res: Response) => {
    const authCtx = (req as Request & { authContext?: RequestAuthContext }).authContext;
    let rawUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : undefined;
    if (rawUserId && !USER_ID_PATTERN.test(rawUserId)) {
      res.status(400).json({ error: 'Invalid userId query parameter.' });
      return;
    }
    if (authCtx?.role === 'user' && authCtx.userId) {
      rawUserId = authCtx.userId;
    }

    const rawLimit = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.round(rawLimit))) : 100;
    const entries = db.getDecisionAuditLogs(rawUserId, limit);

    res.json({
      entries,
      totalReturned: entries.length,
      counts: db.getTableCounts(),
    });
  });

  // Full Database Export — admin-only (cross-user tables; user_token strictly redacted in db.exportAllDatabaseData)
  app.get('/api/database/export', adminAuth, (_req: Request, res: Response) => {
    const payload = db.exportAllDatabaseData();
    const dateSlug = payload.exportedAt.slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="guardian-angel-database-export-${dateSlug}.json"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(JSON.stringify(payload, null, 2));
  });

  // Phase 02–05 Multi-Source Collection & Verification Sweep (Full or Single-Source)
  app.post('/api/intelligence/sweep', adminAuth, async (req: Request, res: Response) => {
    let priorities: UserPriority[] = [];
    if (req.body?.priorities !== undefined) {
      if (Array.isArray(req.body.priorities) && req.body.priorities.length === 0) {
        priorities = [];
      } else {
        const validated = validatePrioritiesPayload(req.body.priorities);
        if (!validated) {
          res.status(400).json({
            error:
              'Invalid priorities payload: when provided, must be empty or exactly 3 valid priorities with focus titles and exposure notes.',
          });
          return;
        }
        priorities = validated;
      }
    }

    const sourceId = typeof req.body?.sourceId === 'string' ? req.body.sourceId.trim() : undefined;
    const includeGemini =
      typeof req.body?.includeGemini === 'boolean' ? req.body.includeGemini : true;

    try {
      const summary = await scheduler.executeSweep({
        trigger: sourceId ? 'single-source' : 'manual',
        priorities,
        sourceId,
        includeGemini,
      });

      const events = db.getAllCanonicalEvents(80);
      res.json({
        events,
        marketContext: scheduler.getMarketContext(),
        sources: scheduler.getSourceStatusList(),
        scheduler: scheduler.getState(),
        summary,
        addedCount: summary.addedCount,
        deduplicatedCount: summary.deduplicatedCount,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected collection sweep error';
      const status = message.includes('already in progress')
        ? 409
        : message.includes('Unknown source')
          ? 400
          : 502;
      res.status(status).json({ error: message });
    }
  });

  // Global Express error handler (keeps stack traces out of HTTP responses)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[EXPRESS_ERROR]', message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}
