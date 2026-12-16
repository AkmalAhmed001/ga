# Guardian Angel V-2 — Architecture & Operations Snapshot

> Aligned with `README.md` and the current production codebase (`server.ts`, `src/intelligence/*`, `src/server/*`).

## Current Deployed Architecture

1. **Allowlisted Ingestion (`src/server/multiSourceCollector.ts`, `src/config/feeds.ts`)**:
   - **35 tracked providers** in `createInitialSourceRegistry()`: **28 active allowlisted RSS/Atom news feeds** + **6 live cross-asset market-data suites** + **1 optional Gemini synthesis engine** (34 non-AI primary providers).
   - Live cross-asset quotes come from **Yahoo Finance** (10-day range for 1D/3D/7D drift, `^TNX` US10Y in bps, `DX-Y.NYB`, `^NDX`, `^GSPC`, `^VIX`, `BZ=F`, `CL=F`, `GC=F`, `HG=F`, `USD/PKR`, `USD/JPY`, `EUR/USD`, `GBP/USD`), **FRED** (fallback/TIPS real yields), **Frankfurter FX**, **CoinGecko** (with Coinbase fallback), and **Fear & Greed** — **not** Alpha Vantage or Quandl demo keys.
   - Outbound fetches enforce a **2 MB response cap** and **manual redirect handling** (max 3 hops, re-checking the HTTPS allowlist on every hop). Undated RSS items and stale archive items (>7 days old) are rejected during live sweeps.
2. **Whole-Word Matching & Zero-Advice Enforcement (`src/intelligence/textMatch.ts`, `src/intelligence/advisoryFilter.ts`, `src/intelligence/neutralityAuditor.ts`)**:
   - Shared whole-word/token-boundary matching across `engine.ts`, `rippleAnalysis.ts`, `sectorMapping.ts`, and `eventTypes.ts`.
   - Unified Stage 1 + Stage 2 Zero-Advice filter with deterministic ticker+verb pass and **reject-and-regenerate** on Gemini outputs (falling back to Direct Verified Wire rather than storing rewritten prose).
3. **Stateful Two-Speed Distribution Governor (`src/intelligence/engine.ts`, `src/server/db.ts`)**:
   - Daily cap (`2–5/day`) and blind-spot cap (`max 1/day`) are stateful across sweeps using `user_dispatches` and bucketed in each user's validated IANA `timezone`.
   - Cluster consolidation prefers already-dispatched and direct-stake events over irrelevant siblings; cooldown applies at both accession and story-cluster (`cluster_id`) granularity unless Material Delta escalation (`>= +15` into `>= 90`) occurs.
4. **Institutional Integrity Suite**:
   - 4-axis assessments, Wilson 95% CI direct-asset empirical hit rates, provenance-verified domino chains, point-in-time historical replay (`GET /api/replay`), intelligence quality reviews (`GET/POST /api/quality-reviews`), persistent storyline theses (`GET /api/storylines`), and objective benchmarks (`GET /api/benchmarks`).
5. **Security & Hardening (`src/server/auth.ts`, `src/server/app.ts`, `server.ts`, `src/server/notifier.ts`)**:
   - Production startup (`NODE_ENV=production`) fails closed if `ADMIN_SWEEP_TOKEN` is missing or placeholder.
   - `PUT /api/profiles/:userId`, `POST /api/intelligence/sweep`, `POST /api/scheduler`, and `POST /api/quality-reviews` require `Authorization: Bearer <ADMIN_SWEEP_TOKEN>` (or `x-admin-sweep-token`).
   - All per-user/stake-derived read routes (`GET /api/profiles`, `GET /api/briefings/:userId`, `GET /api/briefings/:userId/history`, `GET /api/replay`, `GET /api/audit`, `GET /api/quality-reviews`) share one `requireProfileReadAuth` middleware that defaults **ON in production** (opt out only with `REQUIRE_PROFILE_READ_AUTH=false`).
   - Frontend authenticates via an in-memory-only Admin Unlock modal (never stored in `localStorage` or bundled via `VITE_*`).
   - Express runs with `helmet`, `express-rate-limit`, `trust proxy`, explicit CORS policy, graceful `SIGTERM`/`SIGINT` sweep drain, and durable SQLite webhook receipts with IPv6/CGNAT/DNS SSRF checks, retries, and optional HMAC-SHA256 signing.

## Permanent Design Invariants (Do Not Violate)
- Strictly zero buy/sell/short/trim/accumulate/hedge investment advice.
- Strictly 3 stakes per persona, 2–5 normal reports/day, max 1 non-critical blind spot/day.
- Zero user-feedback bias loops and zero chat.
- Every routing decision logged to `decision_audit` with deterministic reason codes.