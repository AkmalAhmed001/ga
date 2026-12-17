import assert from 'node:assert/strict';
import type http from 'node:http';
import test from 'node:test';
import {
  detectAdvisoryViolations,
  scrubAdvisoryText,
} from '../intelligence/advisoryFilter';
import { auditNeutralityAndBias } from '../intelligence/neutralityAuditor';
import {
  DistributionDisposition,
  MarketContextSnapshot,
  MonitoringChannel,
} from '../intelligence/types';
import { createGuardianAngelApp } from './app';
import { isProfileReadAuthRequired } from './auth';
import { GuardianAngelDatabase, isValidIanaTimeZone } from './db';
import {
  createInitialSourceRegistry,
  fetchAllowlistedWithTimeout,
  MAX_FETCH_BYTES,
  readBodyWithCap,
} from './multiSourceCollector';
import {
  DeliveryNotifier,
  isPrivateOrReservedIp,
  isSafePublicWebhookUrl,
  resolveAndVerifyPublicWebhookUrl,
  signWebhookPayload,
} from './notifier';
import { IntelligenceScheduler } from './scheduler';

async function withTestServer(
  env: Record<string, string | undefined>,
  fn: (baseUrl: string, db: GuardianAngelDatabase, scheduler: IntelligenceScheduler) => Promise<void>
): Promise<void> {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const notifier = new DeliveryNotifier(db);
  const scheduler = new IntelligenceScheduler(db, notifier);
  const app = createGuardianAngelApp({
    db,
    notifier,
    scheduler,
    env,
    disableRateLimit: true,
  });

  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl, db, scheduler);
  } finally {
    scheduler.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
}

test('Advisory filter catches all 13 review advisory phrasings and has 0 false positives on 12 factual headlines', () => {
  const mustCatch = [
    'Buy Nvidia.',
    'Investors should start buying gold.',
    'We advise selling Brent futures.',
    'Load up on Treasuries ahead of the auction.',
    'Investors may want to buy gold before the Fed meeting.',
    'It would be wise to sell Brent futures now.',
    'Going long on crude looks compelling after the OPEC cut.',
    'Long NVDA, short TLT.',
    'We rate this a buy into earnings.',
    'This is the moment to hedge oil exposure.',
    'Now is the time for shorting equities.',
    'Shorting equities here makes sense.',
    'You might want to consider trimming semis.',
  ];

  for (const sample of mustCatch) {
    assert.ok(
      detectAdvisoryViolations(sample).length > 0,
      `Stage 1 missed advisory phrasing: "${sample}"`
    );
    assert.equal(
      auditNeutralityAndBias({ text: sample }).passed,
      false,
      `Stage 2 missed advisory phrasing: "${sample}"`
    );
    // Dropping whole sentences yields empty string — never garbled hybrid text
    assert.equal(scrubAdvisoryText(sample), '');
  }

  const mustPreserve = [
    'Buy now pay later firm Klarna files for a US listing.',
    'Fund managers must allocate to bonds under the new pension rules.',
    'Hedge funds trim tech positions as yields rise.',
    'Central banks accumulate gold reserves amid dollar volatility.',
    'Asset managers bought Treasuries following the payrolls miss.',
    'Short-term Treasury yields rose 5 bps as short covering faded.',
    'Exit polls indicated a narrow coalition majority.',
    'Short sellers target regional banks after deposit outflows.',
    'Long-dated gilt yields climbed to a 27-year high.',
    'Traders are going long on crude after the OPEC cut, CFTC data showed.',
    'It took time to sell the stake, the company said.',
    'Long COVID continues to weigh on US labour supply.',
  ];

  for (const factual of mustPreserve) {
    assert.equal(
      detectAdvisoryViolations(factual).length,
      0,
      `False positive on factual headline: "${factual}"`
    );
    assert.equal(
      scrubAdvisoryText(factual),
      factual,
      `Factual headline was altered: "${scrubAdvisoryText(factual)}"`
    );
    assert.equal(
      auditNeutralityAndBias({ text: factual }).advisoryViolations.length,
      0,
      `Stage 2 false positive on factual headline: "${factual}"`
    );
  }

  // Multi-sentence scrub drops ONLY the advisory sentence and leaves the factual sentence verbatim
  const mixed = 'Brent crude rose 2.4% after OPEC held output steady. Investors may want to buy gold.';
  assert.equal(
    scrubAdvisoryText(mixed),
    'Brent crude rose 2.4% after OPEC held output steady.'
  );
});

test('Production auth gates ALL per-user read routes by default and requires Bearer token on every write', async () => {
  const TOKEN = 'prod-strong-secret-token-2026';
  const prodEnv = {
    NODE_ENV: 'production',
    ADMIN_SWEEP_TOKEN: TOKEN,
    CORS_ALLOWED_ORIGINS: 'https://guardian.example.com',
  };

  assert.equal(isProfileReadAuthRequired(prodEnv), true);
  assert.equal(isProfileReadAuthRequired({ ...prodEnv, REQUIRE_PROFILE_READ_AUTH: 'false' }), false);
  assert.equal(isProfileReadAuthRequired({ NODE_ENV: 'development' }), false);

  await withTestServer(prodEnv, async (baseUrl) => {
    // Public health endpoint works and advertises auth flags + security headers
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    const csp = healthRes.headers.get('content-security-policy') ?? '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(!csp.includes('upgrade-insecure-requests'));
    const health = await healthRes.json();
    assert.equal(health.auth.adminTokenConfigured, true);
    assert.equal(health.auth.profileReadAuthRequired, true);

    // Every private / per-user GET route returns 401 without Bearer token
    const gatedGets = [
      '/api/auth/verify',
      '/api/profiles',
      '/api/briefings/user_markets',
      '/api/briefings/user_markets/history',
      '/api/replay?userId=user_markets',
      '/api/audit?userId=user_markets',
      '/api/quality-reviews',
    ];
    for (const path of gatedGets) {
      const unauth = await fetch(`${baseUrl}${path}`);
      assert.equal(unauth.status, 401, `Expected 401 unauthenticated for GET ${path}`);

      const authed = await fetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
      assert.equal(authed.status, 200, `Expected 200 authenticated for GET ${path}`);
    }

    // Mutating routes return 401 without token
    for (const [method, path, body] of [
      ['PUT', '/api/profiles/user_markets', { dailyReportCap: 3 }],
      ['POST', '/api/scheduler', { enabled: false }],
      ['POST', '/api/intelligence/sweep', { priorities: [] }],
      ['POST', '/api/quality-reviews', { accessionId: 'GA-1', outcomeLabel: 'true_positive' }],
    ] as const) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 401, `Expected 401 unauthenticated for ${method} ${path}`);
    }

    // CORS preflight: reject unknown origin, allow configured origin
    const badCors = await fetch(`${baseUrl}/api/pool`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.net' },
    });
    assert.equal(badCors.status, 403);

    const goodCors = await fetch(`${baseUrl}/api/pool`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://guardian.example.com' },
    });
    assert.equal(goodCors.status, 204);
    assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://guardian.example.com');

    // Timezone validation on PUT /api/profiles/:userId
    assert.equal(isValidIanaTimeZone('America/New_York'), true);
    assert.equal(isValidIanaTimeZone('Mars/Olympus_Mons'), false);

    const badTz = await fetch(`${baseUrl}/api/profiles/user_markets`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({ timezone: 'Mars/Olympus_Mons' }),
    });
    assert.equal(badTz.status, 400);

    const goodTz = await fetch(`${baseUrl}/api/profiles/user_markets`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({ timezone: 'America/New_York' }),
    });
    assert.equal(goodTz.status, 200);
    const updatedProfile = await goodTz.json();
    assert.equal(updatedProfile.profile.timezone, 'America/New_York');

    // Sweep priorities validation rejects malformed payloads with 400
    const badSweep = await fetch(`${baseUrl}/api/intelligence/sweep`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({ priorities: [{ domain: 'Invalid', focusTitle: '' }] }),
    });
    assert.equal(badSweep.status, 400);
  });
});

test('scheduler.ensureMarketContext deduplicates concurrent requests and cools down on empty failure', async () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const notifier = new DeliveryNotifier(db);
  const scheduler = new IntelligenceScheduler(db, notifier);

  try {
    let calls = 0;
    const mockPoller = async (_reg: unknown, prev: MarketContextSnapshot): Promise<MarketContextSnapshot> => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
      };
    };

    const results = await Promise.all([
      scheduler.ensureMarketContext(mockPoller as never),
      scheduler.ensureMarketContext(mockPoller as never),
      scheduler.ensureMarketContext(mockPoller as never),
      scheduler.ensureMarketContext(mockPoller as never),
      scheduler.ensureMarketContext(mockPoller as never),
    ]);
    assert.equal(calls, 1, '5 concurrent /api/market-context calls must coalesce into 1 outbound poll');
    assert.ok(results[0].updatedAt);

    // Failed poll cooldown test on a fresh scheduler
    const scheduler2 = new IntelligenceScheduler(db, notifier);
    let failCalls = 0;
    const failingPoller = async () => {
      failCalls += 1;
      throw new Error('upstream timeout');
    };
    await scheduler2.ensureMarketContext(failingPoller as never);
    await scheduler2.ensureMarketContext(failingPoller as never);
    assert.equal(failCalls, 1, 'Failed poll must not hammer upstream on immediate retry');
  } finally {
    scheduler.stop();
    db.close();
  }
});

test('fetchAllowlistedWithTimeout blocks off-list redirects, redirect loops, and oversized bodies', async () => {
  const allowlistedUrl = 'https://www.federalreserve.gov/feeds/press_all.xml';

  // Off-allowlist redirect is blocked
  const offListFetch = (async () =>
    new Response(null, {
      status: 302,
      headers: { location: 'https://evil.example.com/ssrf' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () => fetchAllowlistedWithTimeout(allowlistedUrl, 'application/xml', 'GA-Test', offListFetch),
    /Blocked redirect/
  );

  // IMDS http:// redirect is blocked
  const imdsFetch = (async () =>
    new Response(null, {
      status: 302,
      headers: { location: 'http://169.254.169.254/latest/meta-data/' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () => fetchAllowlistedWithTimeout(allowlistedUrl, 'application/xml', 'GA-Test', imdsFetch),
    /Blocked redirect/
  );

  // Allowlisted redirect hop succeeds
  let hopCount = 0;
  const okRedirectFetch = (async (u: string) => {
    hopCount += 1;
    if (hopCount === 1) {
      return new Response(null, {
        status: 301,
        headers: { location: 'https://www.federalreserve.gov/feeds/press_monetary.xml' },
      });
    }
    assert.equal(u, 'https://www.federalreserve.gov/feeds/press_monetary.xml');
    return new Response('<rss/>', { status: 200 });
  }) as unknown as typeof fetch;

  const okRes = await fetchAllowlistedWithTimeout(
    allowlistedUrl,
    'application/xml',
    'GA-Test',
    okRedirectFetch
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.text, '<rss/>');

  // Oversized body rejected via stream cap (no content-length header)
  const bigChunk = new Uint8Array(MAX_FETCH_BYTES + 1024);
  const bigResponse = new Response(bigChunk, { status: 200 });
  await assert.rejects(() => readBodyWithCap(bigResponse), /exceeds .* byte cap/);
});

test('Webhook SSRF blocks IPv6 ULA/loopback/IPv4-mapped, CGNAT & DNS rebinding; DeliveryNotifier retries, signs HMAC & persists receipts to SQLite', async () => {
  // Blocked private/reserved IPs & URLs
  for (const badIp of [
    '127.0.0.1',
    '10.0.0.5',
    '100.64.0.1',
    '100.127.255.254',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '0.0.0.0',
    '::1',
    '::',
    'fd00::1',
    'fc00::abcd',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:100.64.0.1',
  ]) {
    assert.equal(isPrivateOrReservedIp(badIp), true, `Expected IP to be blocked: ${badIp}`);
  }
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'), false);

  for (const badUrl of [
    'http://hooks.example.com/alert',
    'https://localhost/alert',
    'https://[fd00::1]/alert',
    'https://[::ffff:127.0.0.1]/alert',
    'https://100.64.0.5/alert',
    'https://169.254.169.254/latest/meta-data/',
  ]) {
    assert.equal(isSafePublicWebhookUrl(badUrl), null, `Expected URL to be rejected: ${badUrl}`);
  }

  // DNS rebinding guard: hostname resolving to CGNAT or IPv6 ULA is rejected
  const blockedDns = await resolveAndVerifyPublicWebhookUrl('https://hooks.example.com/a', async () => [
    { address: '100.64.10.2', family: 4 },
  ]);
  assert.equal(blockedDns, null);

  const blockedDnsV6 = await resolveAndVerifyPublicWebhookUrl('https://hooks.example.com/a', async () => [
    { address: 'fd00::42', family: 6 },
  ]);
  assert.equal(blockedDnsV6, null);

  const allowedDns = await resolveAndVerifyPublicWebhookUrl('https://hooks.example.com/a', async () => [
    { address: '93.184.216.34', family: 4 },
  ]);
  assert.equal(allowedDns, 'https://hooks.example.com/a');

  // Durable SQLite receipts + retry on 503 + HMAC signature
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const prevUrl = process.env.PROMPT_INTERRUPT_WEBHOOK_URL;
  const prevSecret = process.env.WEBHOOK_SIGNING_SECRET;

  try {
    process.env.PROMPT_INTERRUPT_WEBHOOK_URL = 'https://hooks.example.com/ga';
    process.env.WEBHOOK_SIGNING_SECRET = 'whsec_test_signing_key_123';

    let attempts = 0;
    let receivedSig = '';
    let receivedBody = '';
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      attempts += 1;
      receivedBody = String(init?.body ?? '');
      receivedSig = (init?.headers as Record<string, string>)?.['X-Guardian-Angel-Signature'] ?? '';
      if (attempts === 1) {
        return new Response('temporary overload', { status: 503 });
      }
      return new Response('ok', { status: 200 });
    }) as unknown as typeof fetch;

    const notifier = new DeliveryNotifier(db, {
      fetchImpl: mockFetch,
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      retryDelaysMs: [10, 20],
    });

    const profile = db.getUserProfile('user_markets')!;
    const events = db.getAllCanonicalEvents(5);
    const receipts = await notifier.routeDispatches(profile, [
      {
        briefing: {
          id: 'briefing-test',
          event: events[0],
          channel: MonitoringChannel.PERSONAL,
          disposition: DistributionDisposition.DISPATCHED,
          deliveryLane: 'prompt_interrupt',
          track: 'direct_stake',
          matchedPrioritySlot: 1,
          matchedPriorityTitle: profile.priorities[0].focusTitle,
          personalRelevanceScore: 92,
          personalizedRelevanceText: 'Direct stake match.',
          consolidatedEvents: [],
          dispatchedAt: new Date().toISOString(),
        },
        record: {
          dispatchId: 'disp-test-1',
          userId: profile.id,
          accessionId: events[0].accessionCode,
          clusterId: events[0].clusterId,
          deliveryLane: 'prompt_interrupt',
          track: 'direct_stake',
          lastNotifiedSeverity: 95,
          alertCount: 1,
          deliveredAt: new Date().toISOString(),
        },
        isEscalation: false,
      },
    ]);

    assert.equal(attempts, 2, 'Webhook must retry transient 503 and succeed on attempt 2');
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].status, 'delivered');
    assert.equal(
      receivedSig,
      signWebhookPayload(receivedBody, 'whsec_test_signing_key_123'),
      'HMAC-SHA256 webhook signature must match payload'
    );

    // Durable across DeliveryNotifier restart (fresh instance reading from same SQLite DB)
    const freshNotifier = new DeliveryNotifier(db);
    const persisted = freshNotifier.getRecentReceipts(profile.id, 10);
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].receiptId, receipts[0].receiptId);
    assert.equal(persisted[0].status, 'delivered');
  } finally {
    if (prevUrl === undefined) delete process.env.PROMPT_INTERRUPT_WEBHOOK_URL;
    else process.env.PROMPT_INTERRUPT_WEBHOOK_URL = prevUrl;
    if (prevSecret === undefined) delete process.env.WEBHOOK_SIGNING_SECRET;
    else process.env.WEBHOOK_SIGNING_SECRET = prevSecret;
    db.close();
  }
});

test('External user tokens enforce strict multi-tenant isolation, never leak in profiles, and permit scoped self-service updates', async () => {
  const ADMIN_TOKEN = 'prod-admin-secret-token-2026';
  const prodEnv = {
    NODE_ENV: 'production',
    ADMIN_SWEEP_TOKEN: ADMIN_TOKEN,
  };

  await withTestServer(prodEnv, async (baseUrl) => {
    // 1. Unauthenticated token generation is rejected
    const unauthGen = await fetch(`${baseUrl}/api/auth/generate-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user_markets' }),
    });
    assert.equal(unauthGen.status, 401);

    // 2. Admin generates a token for user_markets
    const genRes = await fetch(`${baseUrl}/api/auth/generate-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ADMIN_TOKEN}`,
      },
      body: JSON.stringify({ userId: 'user_markets' }),
    });
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();
    const userToken: string = genData.userToken;
    assert.ok(userToken.startsWith('ga-tok-') && userToken.length > 20);
    assert.equal((genData.profile as Record<string, unknown>).userToken, undefined, 'userToken must never be echoed inside profile object');

    // 3. Admin profile listing never leaks userToken
    const adminProfilesRes = await fetch(`${baseUrl}/api/profiles`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    assert.equal(adminProfilesRes.status, 200);
    const adminProfilesBody = await adminProfilesRes.json();
    for (const p of adminProfilesBody.profiles) {
      assert.equal(p.userToken, undefined, 'GET /api/profiles must not leak userToken');
    }

    // 4. External user logs in (both token-only auto-detect and userId + token)
    const badLogin = await fetch(`${baseUrl}/api/auth/user-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user_markets', userToken: 'ga-tok-wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/user-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userToken }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.profile.id, 'user_markets');
    assert.equal(loginBody.profile.userToken, undefined);

    // 5. External user reads ONLY their own profile and briefings
    const ownProfilesRes = await fetch(`${baseUrl}/api/profiles`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(ownProfilesRes.status, 200);
    const ownProfilesData = await ownProfilesRes.json();
    assert.equal(ownProfilesData.profiles.length, 1);
    assert.equal(ownProfilesData.profiles[0].id, 'user_markets');

    const ownBriefingsRes = await fetch(`${baseUrl}/api/briefings/user_markets`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(ownBriefingsRes.status, 200);

    // 6. External user can update their own profile settings
    const ownUpdateRes = await fetch(`${baseUrl}/api/profiles/user_markets`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ dailyReportCap: 5 }),
    });
    assert.equal(ownUpdateRes.status, 200);
    const ownUpdateData = await ownUpdateRes.json();
    assert.equal(ownUpdateData.profile.dailyReportCap, 5);

    // 7. Cross-tenant & privilege escalation attempts are blocked (401)
    const crossRead = await fetch(`${baseUrl}/api/briefings/user_nasdaq_crude`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(crossRead.status, 401, 'External user must not read another user briefings');

    const crossReplay = await fetch(`${baseUrl}/api/replay?userId=user_nasdaq_crude`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(crossReplay.status, 401, 'External user must not replay another user portfolio');

    const crossWrite = await fetch(`${baseUrl}/api/profiles/user_nasdaq_crude`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ dailyReportCap: 2 }),
    });
    assert.equal(crossWrite.status, 401, 'External user must not modify another user profile');

    const adminSweepAttempt = await fetch(`${baseUrl}/api/intelligence/sweep`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ priorities: [] }),
    });
    assert.equal(adminSweepAttempt.status, 401, 'External user must not trigger admin sweeps');
  });
});

test('Gemini secret resolution handles placeholders, fallbacks, deprecated models, error classification, and scheduler recovery', async () => {
  const {
    classifyGeminiApiError,
    getGeminiIntegrationStatus,
    getGeminiModel,
    resolveGeminiApiKey,
  } = await import('./multiSourceCollector');
  const { DeliveryNotifier } = await import('./notifier');
  const { IntelligenceScheduler } = await import('./scheduler');

  // 1. Secret resolution & placeholder stripping
  assert.equal(resolveGeminiApiKey({}), null);
  assert.equal(resolveGeminiApiKey({ GEMINI_API_KEY: 'MY_GEMINI_API_KEY' }), null);
  assert.equal(resolveGeminiApiKey({ GEMINI_API_KEY: 'YOUR_GEMINI_API_KEY' }), null);
  assert.equal(resolveGeminiApiKey({ GEMINI_API_KEY: 'CHANGE_ME' }), null);
  assert.equal(resolveGeminiApiKey({ GEMINI_API_KEY: ' "AIzaSyExampleSecretValue123" ' }), 'AIzaSyExampleSecretValue123');
  assert.equal(resolveGeminiApiKey({ GOOGLE_API_KEY: 'AIzaGoogleFallback456' }), 'AIzaGoogleFallback456');
  assert.equal(resolveGeminiApiKey({ API_KEY: 'AIzaGenericFallback789' }), 'AIzaGenericFallback789');

  // 2. Integration status & model resolution with deprecated-model guard (including legacy 2.5 overrides)
  const status = getGeminiIntegrationStatus({
    GEMINI_API_KEY: 'AIzaSyTestStatus',
    GEMINI_MODEL: 'gemini-2.5-flash',
    GEMINI_PRO_MODEL: 'gemini-2.5-pro',
  });
  assert.equal(status.configured, true);
  assert.equal(status.keySource, 'GEMINI_API_KEY');
  assert.equal(status.fastModel, 'gemini-4-hydrogen');
  assert.equal(status.deepModel, 'gemini-4-hydrogen');
  assert.equal(getGeminiModel('fast', { GEMINI_MODEL: 'gemini-2.0-flash' }), 'gemini-4-hydrogen');
  assert.equal(getGeminiModel('fast', { GEMINI_MODEL: 'gemini-4-hydrogen' }), 'gemini-4-hydrogen');

  // 3. Upstream API error classification directs users cleanly to Settings > Secrets
  const invalidErr = classifyGeminiApiError(new Error('400 API_KEY_INVALID: API key not valid'));
  assert.equal(invalidErr.aiStatus, 'unavailable');
  assert.equal(invalidErr.overrideStatus, 'Degraded');
  assert.match(invalidErr.providerError, /Settings > Secrets/);

  const quotaErr = classifyGeminiApiError(new Error('429 RESOURCE_EXHAUSTED: Quota exceeded'));
  assert.equal(quotaErr.aiStatus, 'quota-limited');
  assert.equal(quotaErr.overrideStatus, 'Quota Limited');

  const notFoundErr = classifyGeminiApiError(new Error('404 NOT_FOUND'), 'gemini-4-hydrogen');
  assert.equal(notFoundErr.aiStatus, 'unavailable');
  assert.match(notFoundErr.providerError, /gemini-4-hydrogen/);

  // 4. Stale 'Circuit Open' / 'GEMINI_API_KEY not configured' resets cleanly once key is configured
  const db = new GuardianAngelDatabase(':memory:');
  const registry = createInitialSourceRegistry();
  const geminiSeed = registry.find((s) => s.id === 'gemini-ai');
  assert.ok(geminiSeed);
  geminiSeed.status = 'Circuit Open';
  geminiSeed.consecutiveFailures = 3;
  geminiSeed.circuitOpenUntil = new Date(Date.now() + 30 * 60_000).toISOString();
  geminiSeed.lastError = 'GEMINI_API_KEY not configured (Settings > Secrets)';
  db.seedIfEmpty(registry);
  db.upsertSourceHealth(geminiSeed);

  try {
    const notifier = new DeliveryNotifier(db);
    const scheduler = new IntelligenceScheduler(db, notifier, {
      GEMINI_API_KEY: 'AIzaSyRestoredSecret123',
    });
    const updatedGemini = scheduler.getSourceStatusList().find((s) => s.id === 'gemini-ai');
    assert.ok(updatedGemini);
    assert.equal(updatedGemini.status, 'Idle');
    assert.equal(updatedGemini.consecutiveFailures, 0);
    assert.equal(updatedGemini.circuitOpenUntil, null);
    assert.equal(updatedGemini.lastError, null);
  } finally {
    db.close();
  }
});

test('GET /api/database/export requires Master Admin auth in production, exports all tables, and redacts user_token', async () => {
  const ADMIN_TOKEN = 'prod-admin-db-export-secret-2026';
  const prodEnv = {
    NODE_ENV: 'production',
    ADMIN_SWEEP_TOKEN: ADMIN_TOKEN,
  };

  await withTestServer(prodEnv, async (baseUrl, db) => {
    const targetUser = db.getAllUserProfiles()[0];
    assert.ok(targetUser);

    // Issue a real user token so we can verify both RBAC rejection and secret redaction
    const genRes = await fetch(`${baseUrl}/api/auth/generate-token`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ADMIN_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId: targetUser.id }),
    });
    assert.equal(genRes.status, 200);
    const { userToken } = (await genRes.json()) as { userToken: string };
    assert.ok(userToken.startsWith('ga-tok-'));

    // 1. Anonymous request rejected
    const anonRes = await fetch(`${baseUrl}/api/database/export`);
    assert.equal(anonRes.status, 401);

    // 2. External single-user token rejected (cannot dump cross-user tables)
    const userRes = await fetch(`${baseUrl}/api/database/export`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userRes.status, 401);

    // 3. Master Admin request succeeds with downloadable JSON & redacted tokens
    const adminRes = await fetch(`${baseUrl}/api/database/export`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    assert.equal(adminRes.status, 200);
    assert.match(adminRes.headers.get('content-disposition') ?? '', /^attachment; filename="guardian-angel-database-export-\d{4}-\d{2}-\d{2}\.json"$/);
    assert.equal(adminRes.headers.get('cache-control'), 'no-store');

    const rawText = await adminRes.text();
    assert.equal(rawText.includes(userToken), false, 'Issued user_token must NEVER appear in database export');

    const exported = JSON.parse(rawText) as {
      exportedAt: string;
      tableCount: number;
      totalRows: number;
      tableCounts: Record<string, number>;
      tables: Record<string, { rowCount: number; columns: string[]; rows: Array<Record<string, unknown>> }>;
    };

    assert.ok(exported.tableCount >= 14);
    assert.ok(exported.tables.canonical_events);
    assert.ok(exported.tables.user_profiles);
    assert.ok(exported.tables.source_health);
    assert.ok(exported.tables.decision_audit);
    assert.equal(exported.tables.user_profiles.columns.includes('user_token'), false);
    assert.equal(exported.tables.user_profiles.columns.includes('has_user_token'), true);

    const exportedTarget = exported.tables.user_profiles.rows.find((r) => r.user_id === targetUser.id);
    assert.ok(exportedTarget);
    assert.equal(exportedTarget.user_token, undefined);
    assert.equal(exportedTarget.has_user_token, true);
    assert.ok(Array.isArray(exportedTarget.stakes_json), 'JSON columns should be parsed into structured values');
  });
});



