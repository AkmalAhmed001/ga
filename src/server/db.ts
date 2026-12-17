import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  CentralPoolEvent,
  DecisionAuditReasonCode,
  DecisionAuditRecord,
  DeliveryLane,
  DispatchTrack,
  EconomicEventLink,
  IntelligenceDomain,
  MaterialUpdate,
  NotifierDeliveryReceipt,
  PersonalizedBriefing,
  SourceAuthorityTier,
  SourceEvidence,
  SourceHealthStatus,
  SourceProviderStatus,
  UserDispatchRecord,
  UserPriority,
  UserProfile,
  VerificationLevel,
} from '../intelligence/types';

/** Validates an IANA timezone identifier (e.g. 'Asia/Karachi', 'America/New_York', 'UTC'). */
export function isValidIanaTimeZone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from '../intelligence/seedData';
import {
  classifyEventArchetypes,
  EVENT_ARCHETYPES,
  getArchetypePrimaryAssets,
  HistoricalPrecedentRecord,
} from '../intelligence/archetypeEngine';
import { MACRO_CATALYST_CALENDAR } from '../config/macroCalendar';
import { computeAssetSigma } from '../intelligence/marketConfirmation';
import type { PortfolioWholePicture } from '../intelligence/compoundAnalysis';
import type { PersistedThesisSnapshot, StorylineThread } from '../intelligence/storylineEngine';
import {
  buildDirectVerifiedWireFallback,
  calculateCorroborationScore,
  clampDailyCap,
  deriveMarketRegimeSnapshot,
  deriveVerificationLevel,
  inferEventCoordinates,
  sanitizeAdvisoryLanguage,
  validateReportCompliance,
} from '../intelligence/engine';

export interface IngestedItemMeta {
  sourceId: string;
  sourceUrl: string;
  normalizedTitle: string;
  publishedAt: string;
}

export interface AtomicIngestResult {
  addedCount: number;
  deduplicatedCount: number;
  deltasLogged: number;
  touchedAccessionIds: string[];
}

export interface DispatchCommitResult {
  emitted: Array<{
    briefing: PersonalizedBriefing;
    record: UserDispatchRecord;
    isEscalation: boolean;
  }>;
  suppressedCount: number;
}

function tierToNumber(tier: SourceAuthorityTier): number {
  switch (tier) {
    case 'Primary Official':
      return 1;
    case 'Institutional Wire':
    case 'Policy Research':
      return 2;
    default:
      return 3;
  }
}

function numberToTier(num: number): SourceAuthorityTier {
  if (num === 1) return 'Primary Official';
  if (num === 2) return 'Institutional Wire';
  return 'Market Data';
}

const USER_TOKEN_HASH_PREFIX = 'sha256:';

/** Stored form of a user access token. Tokens are 128-bit random, so an unsalted SHA-256 is sufficient. */
export function hashUserToken(token: string): string {
  return `${USER_TOKEN_HASH_PREFIX}${crypto.createHash('sha256').update(token.trim(), 'utf8').digest('hex')}`;
}

export function computeItemHash(sourceId: string, canonicalUrl: string, title: string): string {
  const normalized = `${sourceId.trim().toLowerCase()}|${canonicalUrl.trim().toLowerCase()}|${title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function computeClusterFingerprint(event: Pick<CentralPoolEvent, 'clusterId' | 'dateKey' | 'domain'>): string {
  const key = `${event.clusterId.trim().toLowerCase()}|${event.dateKey.trim()}|${event.domain.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(key).digest('hex');
}

export class GuardianAngelDatabase {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(customPath?: string) {
    const rawDbPath = process.env.DB_PATH?.trim();
    const resolved =
      customPath ??
      ((rawDbPath && rawDbPath.toLowerCase() !== 'secret value')
        ? rawDbPath
        : path.join(process.cwd(), 'data', 'guardian-angel.db'));

    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(path.resolve(resolved));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(resolved);
    this.configurePragmas();
    this.runMigrations();
  }

  private configurePragmas(): void {
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = FULL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS canonical_events (
        accession_id TEXT PRIMARY KEY,
        cluster_fingerprint TEXT NOT NULL,
        event_id TEXT NOT NULL,
        cluster_id TEXT NOT NULL,
        headline TEXT NOT NULL,
        ui_domain TEXT NOT NULL,
        domain TEXT NOT NULL,
        region TEXT NOT NULL,
        event_class TEXT NOT NULL,
        verification_level TEXT NOT NULL,
        processing_tier TEXT NOT NULL,
        authority_tier INTEGER NOT NULL,
        corroboration_score INTEGER NOT NULL,
        systemic_severity INTEGER NOT NULL,
        cross_domain_contagion INTEGER DEFAULT 0,
        critical_override INTEGER DEFAULT 0,
        deduplicated_count INTEGER DEFAULT 1,
        origin TEXT DEFAULT 'live-sweep',
        keywords_json TEXT NOT NULL,
        entities_json TEXT NOT NULL,
        sources_json TEXT NOT NULL,
        source_providers_json TEXT NOT NULL,
        connected_ids_json TEXT NOT NULL,
        dossier_json TEXT NOT NULL,
        date_key TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_canonical_cluster_fp
        ON canonical_events(cluster_fingerprint);

      CREATE TABLE IF NOT EXISTS event_deltas (
        delta_id TEXT PRIMARY KEY,
        accession_id TEXT NOT NULL REFERENCES canonical_events(accession_id) ON DELETE CASCADE,
        detected_at TEXT NOT NULL,
        delta_type TEXT NOT NULL,
        previous_severity INTEGER,
        new_severity INTEGER,
        summary_text TEXT NOT NULL,
        source_id TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ingested_items (
        item_hash TEXT PRIMARY KEY,
        accession_id TEXT NOT NULL REFERENCES canonical_events(accession_id) ON DELETE CASCADE,
        source_id TEXT NOT NULL,
        source_url TEXT NOT NULL,
        published_at TEXT NOT NULL,
        ingested_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS source_health (
        source_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        authority_tier INTEGER NOT NULL,
        authority_tier_label TEXT NOT NULL,
        domain_label TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        status TEXT NOT NULL,
        consecutive_failures INTEGER DEFAULT 0,
        circuit_open_until TEXT,
        latency_ms INTEGER,
        items_fetched INTEGER DEFAULT 0,
        items_fetched_total INTEGER DEFAULT 0,
        last_checked_at TEXT,
        last_success_at TEXT,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        short_label TEXT NOT NULL,
        role_summary TEXT NOT NULL,
        daily_ceiling INTEGER DEFAULT 4,
        blind_spot_allowance INTEGER DEFAULT 1,
        convenience_window TEXT DEFAULT '08:00',
        timezone TEXT DEFAULT 'Asia/Karachi',
        allow_critical_override INTEGER DEFAULT 1,
        user_token TEXT,
        stakes_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_dispatches (
        dispatch_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
        accession_id TEXT NOT NULL REFERENCES canonical_events(accession_id) ON DELETE CASCADE,
        cluster_id TEXT,
        track TEXT NOT NULL,
        delivery_lane TEXT NOT NULL,
        last_notified_severity INTEGER NOT NULL,
        alert_count INTEGER DEFAULT 1,
        delivered_at TEXT NOT NULL,
        UNIQUE(user_id, accession_id)
      );

      CREATE TABLE IF NOT EXISTS decision_audit (
        audit_id TEXT PRIMARY KEY,
        sweep_id TEXT NOT NULL,
        accession_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
        matched_stakes_json TEXT NOT NULL,
        delivery_lane TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        evaluated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS event_archetypes (
        code TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        specificity TEXT NOT NULL,
        domain TEXT NOT NULL,
        channels_json TEXT NOT NULL,
        inversion_json TEXT NOT NULL,
        mapped_sectors_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_snapshots (
        snapshot_id TEXT PRIMARY KEY,
        captured_at TEXT NOT NULL,
        regime_tag TEXT NOT NULL,
        prices_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS archetype_outcomes (
        outcome_id TEXT PRIMARY KEY,
        archetype_code TEXT NOT NULL,
        accession_id TEXT NOT NULL,
        headline TEXT NOT NULL,
        regime_tag TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        baseline_prices_json TEXT NOT NULL,
        moves_24h_json TEXT,
        moves_72h_json TEXT,
        matured_24h INTEGER NOT NULL DEFAULT 0,
        matured_72h INTEGER NOT NULL DEFAULT 0,
        UNIQUE(archetype_code, accession_id)
      );

      CREATE TABLE IF NOT EXISTS user_portfolio_syntheses (
        user_id TEXT PRIMARY KEY REFERENCES user_profiles(user_id) ON DELETE CASCADE,
        queue_hash TEXT NOT NULL,
        synthesized_at TEXT NOT NULL,
        model_used TEXT,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS macro_calendar (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        institution TEXT NOT NULL,
        cadence TEXT NOT NULL,
        typical_utc_window TEXT NOT NULL,
        impact_level TEXT NOT NULL,
        affected_sectors_json TEXT NOT NULL,
        benchmarks_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_canonical_last_updated ON canonical_events(last_updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_deltas_accession ON event_deltas(accession_id, detected_at DESC);
      CREATE INDEX IF NOT EXISTS idx_dispatches_user ON user_dispatches(user_id, delivered_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_evaluated ON decision_audit(evaluated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_user ON decision_audit(user_id, evaluated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_market_snapshots_time ON market_snapshots(captured_at DESC);
      CREATE INDEX IF NOT EXISTS idx_archetype_outcomes_code ON archetype_outcomes(archetype_code, observed_at DESC);

      -- Permanent Institutional Memory (#12): append-only synthesis history & cold archive tables
      CREATE TABLE IF NOT EXISTS user_portfolio_synthesis_history (
        history_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
        queue_hash TEXT NOT NULL,
        synthesized_at TEXT NOT NULL,
        synthesis_mode TEXT NOT NULL,
        model_used TEXT,
        regime_tag TEXT,
        payload_json TEXT NOT NULL,
        UNIQUE(user_id, queue_hash)
      );
      CREATE INDEX IF NOT EXISTS idx_synth_hist_user_time
        ON user_portfolio_synthesis_history(user_id, synthesized_at DESC);

      CREATE TABLE IF NOT EXISTS ingested_items_archive (
        item_hash TEXT PRIMARY KEY,
        accession_id TEXT NOT NULL,
        source_id TEXT NOT NULL,
        source_url TEXT NOT NULL,
        published_at TEXT NOT NULL,
        ingested_at TEXT NOT NULL,
        archived_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS decision_audit_archive (
        audit_id TEXT PRIMARY KEY,
        sweep_id TEXT NOT NULL,
        accession_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        matched_stakes_json TEXT NOT NULL,
        delivery_lane TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        evaluated_at TEXT NOT NULL,
        archived_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_snapshots_archive (
        snapshot_id TEXT PRIMARY KEY,
        captured_at TEXT NOT NULL,
        regime_tag TEXT NOT NULL,
        prices_json TEXT NOT NULL,
        archived_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_market_snapshots_arch_time
        ON market_snapshots_archive(captured_at DESC);

      CREATE TABLE IF NOT EXISTS institutional_archive_log (
        archive_id TEXT PRIMARY KEY,
        archived_at TEXT NOT NULL,
        cutoff_iso TEXT NOT NULL,
        ingested_archived INTEGER NOT NULL DEFAULT 0,
        audit_archived INTEGER NOT NULL DEFAULT 0,
        snapshots_archived INTEGER NOT NULL DEFAULT 0,
        export_path TEXT
      );

      -- Continuous Multi-Day Thesis Evolution (#11)
      CREATE TABLE IF NOT EXISTS storyline_theses (
        storyline_key TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        archetype_code TEXT,
        domain TEXT NOT NULL,
        current_stage TEXT NOT NULL,
        previous_interpretation TEXT,
        current_interpretation TEXT NOT NULL,
        event_count INTEGER NOT NULL DEFAULT 1,
        thesis_changed INTEGER NOT NULL DEFAULT 0,
        latest_evolution_json TEXT NOT NULL,
        history_json TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      -- Independent Intelligence-Quality Evaluations (#7)
      CREATE TABLE IF NOT EXISTS intelligence_quality_reviews (
        review_id TEXT PRIMARY KEY,
        accession_id TEXT NOT NULL,
        user_id TEXT,
        reviewer_type TEXT NOT NULL,
        relevance_accurate INTEGER,
        transmission_accurate INTEGER,
        directional_aligned INTEGER,
        timing_accurate INTEGER,
        attribution_confidence REAL,
        outcome_label TEXT NOT NULL,
        notes TEXT,
        reviewed_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_quality_reviews_time
        ON intelligence_quality_reviews(reviewed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_quality_reviews_acc
        ON intelligence_quality_reviews(accession_id);

      -- Objective Cost & Operational Benchmark Ledgers (#13)
      CREATE TABLE IF NOT EXISTS llm_usage_ledger (
        usage_id TEXT PRIMARY KEY,
        sweep_id TEXT,
        stage TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        accepted INTEGER NOT NULL DEFAULT 1,
        rejection_reason TEXT,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_llm_usage_time ON llm_usage_ledger(recorded_at DESC);

      CREATE TABLE IF NOT EXISTS sweep_metrics_ledger (
        sweep_id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        feeds_ok INTEGER NOT NULL,
        feeds_failed INTEGER NOT NULL,
        circuit_open INTEGER NOT NULL,
        items_ingested INTEGER NOT NULL,
        items_deduped INTEGER NOT NULL,
        interrupts_fired INTEGER NOT NULL,
        convenience_queued INTEGER NOT NULL,
        suppressed_count INTEGER NOT NULL DEFAULT 0,
        synthesis_cache_hits INTEGER NOT NULL DEFAULT 0,
        synthesis_cache_misses INTEGER NOT NULL DEFAULT 0,
        unconfirmed_interrupts INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sweep_metrics_time ON sweep_metrics_ledger(completed_at DESC);

      CREATE TABLE IF NOT EXISTS delivery_receipts (
        receipt_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        accession_id TEXT NOT NULL,
        delivery_lane TEXT NOT NULL,
        track TEXT NOT NULL,
        channel TEXT NOT NULL,
        status TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        detail TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_delivery_receipts_user_time ON delivery_receipts(user_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_delivery_receipts_time ON delivery_receipts(timestamp DESC);

      CREATE TABLE IF NOT EXISTS verification_level_migration_log (
        migration_id TEXT PRIMARY KEY,
        migration_version TEXT NOT NULL,
        accession_id TEXT NOT NULL,
        previous_value TEXT NOT NULL,
        corrected_value TEXT NOT NULL,
        corroboration_score INTEGER NOT NULL,
        distinct_publishers INTEGER NOT NULL,
        migrated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_verif_mig_accession ON verification_level_migration_log(accession_id);
    `);

    // Safe additive migrations on existing databases (pre-event drift + selection-bias tracking #5)
    const alterStatements = [
      `ALTER TABLE archetype_outcomes ADD COLUMN pre_drift_3d_json TEXT;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN admitted_user_count INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN suppressed_user_count INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN routing_disposition TEXT NOT NULL DEFAULT 'unrouted';`,
      `ALTER TABLE archetype_outcomes ADD COLUMN expected_direction TEXT;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN transmission_status TEXT NOT NULL DEFAULT 'pending';`,
      `ALTER TABLE archetype_outcomes ADD COLUMN initial_significance INTEGER;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN latest_significance INTEGER;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN storyline_key TEXT;`,
      `ALTER TABLE archetype_outcomes ADD COLUMN concurrent_shock_count INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE user_dispatches ADD COLUMN cluster_id TEXT;`,
      `ALTER TABLE market_snapshots ADD COLUMN quote_meta_json TEXT;`,
      `ALTER TABLE market_snapshots_archive ADD COLUMN quote_meta_json TEXT;`,
      `ALTER TABLE canonical_events ADD COLUMN economic_links_json TEXT;`,
    ];
    for (const stmt of alterStatements) {
      try {
        this.db.exec(stmt);
      } catch {
        // Column already exists
      }
    }
    try {
      this.db.exec(
        'CREATE INDEX IF NOT EXISTS idx_dispatches_user_cluster ON user_dispatches(user_id, cluster_id);'
      );
    } catch {
      // Index already exists
    }
  }

  public runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if connection already rolled back
      }
      throw err;
    }
  }

  public seedIfEmpty(initialSources: SourceProviderStatus[]): void {
    this.runInTransaction(() => {
      // 1. Seed 3 isolated proof-of-concept user profiles if empty
      const profileCountRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM user_profiles')
        .get() as { cnt: number };

      try {
        this.db.exec('ALTER TABLE user_profiles ADD COLUMN user_token TEXT;');
      } catch {
        // column already exists
      }

      if ((profileCountRow?.cnt ?? 0) === 0) {
        const insertProfile = this.db.prepare(`
          INSERT INTO user_profiles (
            user_id, display_name, short_label, role_summary,
            daily_ceiling, blind_spot_allowance, convenience_window,
            timezone, allow_critical_override, user_token, stakes_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const p of SEED_USER_PROFILES) {
          insertProfile.run(
            p.id,
            p.displayName ?? p.id,
            p.shortLabel ?? p.displayName ?? p.id,
            p.roleSummary ?? '',
            clampDailyCap(p.dailyReportCap),
            p.blindSpotAllowance ?? 1,
            p.convenienceWindow ?? '08:00',
            p.timezone ?? 'Asia/Karachi',
            p.allowCriticalOverride ? 1 : 0,
            hashUserToken(`ga-tok-${crypto.randomBytes(16).toString('hex')}`),
            JSON.stringify(p.priorities),
            p.updatedAt
          );
        }
      } else {
        // Ensure every profile has a cryptographically random user_token, stored hashed.
        // Legacy predictable tokens are replaced; legacy plaintext tokens are hashed in place so they keep working.
        const existingTokens = this.db
          .prepare('SELECT user_id, user_token FROM user_profiles')
          .all() as Array<{ user_id: string; user_token: string | null }>;
        const setTok = this.db.prepare('UPDATE user_profiles SET user_token = ? WHERE user_id = ?');
        for (const row of existingTokens) {
          const stored = (row.user_token ?? '').trim();
          const legacyToken = `ga-tok-${row.user_id}`;
          if (!stored || stored === legacyToken) {
            setTok.run(hashUserToken(`ga-tok-${crypto.randomBytes(16).toString('hex')}`), row.user_id);
          } else if (!stored.startsWith(USER_TOKEN_HASH_PREFIX)) {
            setTok.run(hashUserToken(stored), row.user_id);
          }
        }
        // Idempotent calibration upgrade for legacy uncalibrated User 03 (partisan politics -> fiscal, trade & macro policy)
        const existingU3 = this.db
          .prepare('SELECT display_name, role_summary FROM user_profiles WHERE user_id = ?')
          .get('user_pk_politics') as { display_name?: string; role_summary?: string } | undefined;
        const calibratedU3 = SEED_USER_PROFILES.find((p) => p.id === 'user_pk_politics');
        const isLegacyU3 =
          existingU3 &&
          (existingU3.display_name === 'PK, US & UK Politics Desk' ||
            existingU3.display_name === 'PK, US & UK Policy Desk' ||
            /\b(ecp|fcdo)\b/i.test(existingU3.role_summary ?? ''));
        if (isLegacyU3 && calibratedU3) {
          this.db
            .prepare(`
              UPDATE user_profiles
              SET display_name = ?,
                  short_label = ?,
                  role_summary = ?,
                  stakes_json = ?,
                  updated_at = ?
              WHERE user_id = ?
            `)
            .run(
              calibratedU3.displayName ?? 'PK, US & UK Fiscal & Trade Policy',
              calibratedU3.shortLabel ?? 'User 03: PK/US/UK Policy',
              calibratedU3.roleSummary ?? '',
              JSON.stringify(calibratedU3.priorities),
              calibratedU3.updatedAt,
              'user_pk_politics'
            );
        }
      }

      // 1b. Sync analytical Event Archetypes (guideline lenses, idempotent)
      const upsertArchetype = this.db.prepare(`
        INSERT OR REPLACE INTO event_archetypes (
          code, title, specificity, domain, channels_json, inversion_json, mapped_sectors_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const nowIso = new Date().toISOString();
      for (const arch of EVENT_ARCHETYPES) {
        upsertArchetype.run(
          arch.code,
          arch.title,
          arch.specificity,
          arch.domain,
          JSON.stringify(arch.channelsToTest),
          JSON.stringify(arch.regimeInversionConditions),
          JSON.stringify(arch.mappedSectors),
          nowIso
        );
      }

      // 1c. Sync scheduled macro & earnings catalyst calendar (idempotent)
      const upsertCal = this.db.prepare(`
        INSERT OR REPLACE INTO macro_calendar (
          id, name, institution, cadence, typical_utc_window, impact_level, affected_sectors_json, benchmarks_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const cal of MACRO_CATALYST_CALENDAR) {
        upsertCal.run(
          cal.id,
          cal.name,
          cal.institution,
          cal.cadence,
          cal.typicalUtcWindow,
          cal.impactLevel,
          JSON.stringify(cal.affectedSectors),
          JSON.stringify(cal.benchmarks)
        );
      }

      // 2. Ensure all allowlisted sources exist in source_health (preserves persisted health on restarts)
      const upsertSource = this.db.prepare(`
        INSERT OR IGNORE INTO source_health (
          source_id, name, category, authority_tier, authority_tier_label, domain_label,
          enabled, status, consecutive_failures, circuit_open_until, latency_ms,
          items_fetched, items_fetched_total, last_checked_at, last_success_at, last_error
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 0, NULL, ?, 0, 0, NULL, NULL, NULL)
      `);

      for (const src of initialSources) {
        upsertSource.run(
          src.id,
          src.name,
          src.category,
          tierToNumber(src.authorityTier),
          src.authorityTier,
          src.domain,
          src.status,
          src.latencyMs
        );
      }

      // 3. Seed baseline canonical events if Bible is empty
      const eventCountRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM canonical_events')
        .get() as { cnt: number };

      if ((eventCountRow?.cnt ?? 0) === 0) {
        for (const seedEvent of SEED_CENTRAL_POOL) {
          this.insertCanonicalEventInternal({
            ...seedEvent,
            processingTier: seedEvent.processingTier ?? 'Archival Seed',
          });
        }
      } else {
        // Idempotent migration: strip legacy canned positive/negative boilerplate from pre-existing Direct Verified Wire rows
        const legacyWireRows = this.db
          .prepare(
            `SELECT accession_id, headline, ui_domain, region, systemic_severity, keywords_json, sources_json, dossier_json, last_updated_at
             FROM canonical_events
             WHERE processing_tier = 'Direct Verified Wire'`
          )
          .all() as Array<Record<string, unknown>>;

        const updateLegacyDossier = this.db.prepare(
          'UPDATE canonical_events SET dossier_json = ? WHERE accession_id = ?'
        );

        for (const row of legacyWireRows) {
          try {
            const parsedSections = JSON.parse(String(row.dossier_json ?? '{}')) as {
              event?: string;
              directWireFallback?: unknown;
              multiLensDossier?: unknown;
              implications?: { positive?: string[] };
            };
            const hasLegacyBoilerplate =
              !parsedSections.directWireFallback &&
              !parsedSections.multiLensDossier &&
              (parsedSections.implications?.positive?.some((p) =>
                /information asymmetry/i.test(p)
              ) ?? false);
            if (!hasLegacyBoilerplate) continue;

            const sources = JSON.parse(String(row.sources_json ?? '[]')) as SourceEvidence[];
            const keywords = JSON.parse(String(row.keywords_json ?? '[]')) as string[];
            const primary = sources[0];
            const domain = String(row.ui_domain ?? IntelligenceDomain.GLOBAL_ECONOMICS) as IntelligenceDomain;
            const headline = String(row.headline ?? '');
            const eventBody = String(parsedSections.event ?? '');
            const summary =
              eventBody && eventBody !== headline
                ? eventBody.replace(headline, '').replace(/^\.\s*/, '').trim()
                : undefined;

            const upgraded = buildDirectVerifiedWireFallback({
              headline,
              summary: summary || undefined,
              sourceName: primary?.publisher ?? 'Verified Institutional Wire',
              sourceUrl: primary?.url ?? null,
              authorityTier: primary?.tier ?? 'Institutional Wire',
              publishedAt: String(row.last_updated_at ?? new Date().toISOString()),
              domain,
              region: String(row.region ?? 'Global'),
              matchedBasketTags: Array.from(new Set([domain, ...keywords.slice(0, 6)])),
              marketRegime: deriveMarketRegimeSnapshot(null),
              globalSignificance: Number(row.systemic_severity ?? 60),
            });

            updateLegacyDossier.run(JSON.stringify(upgraded), String(row.accession_id));
          } catch {
            // Non-fatal if a row has custom formatting
          }
        }

        // Idempotent migration: attach explicit provenance roles to GA-2026-1204-01 and recompute corroboration_score
        const bojSeed = SEED_CENTRAL_POOL.find((e) => e.accessionCode === 'GA-2026-1204-01');
        if (bojSeed) {
          const existingBoj = this.db
            .prepare('SELECT sources_json, deduplicated_count FROM canonical_events WHERE accession_id = ?')
            .get('GA-2026-1204-01') as { sources_json?: string; deduplicated_count?: number } | undefined;
          if (existingBoj && !String(existingBoj.sources_json ?? '').includes('provenanceRole')) {
            const recalc = calculateCorroborationScore(
              bojSeed.sources,
              Number(existingBoj.deduplicated_count ?? bojSeed.deduplicatedCount)
            );
            this.db
              .prepare(
                'UPDATE canonical_events SET sources_json = ?, corroboration_score = ? WHERE accession_id = ?'
              )
              .run(JSON.stringify(bojSeed.sources), recalc.score, 'GA-2026-1204-01');
          }
        }
      }
    });
    // Decision A: transactional, idempotent startup migration reconciling drifted verification_level values
    this.reconcileVerificationLevelsMigration();
  }

  /**
   * Pre-persistence compliance gate (reject, never rewrite):
   * - Direct Verified Wire records (factual publisher text) have any advisory sentence dropped
   *   whole; factual sentences are stored byte-for-byte.
   * - AI-synthesized prose with ANY advisory violation in the raw text, or that becomes
   *   structurally incomplete once advisory sentences are dropped, is rejected outright and
   *   replaced by a zero-boilerplate Direct Verified Wire record. Garbled or partially
   *   rewritten prose is never written to SQLite.
   */
  private prepareCompliantSectionsForPersistence(event: CentralPoolEvent) {
    const rawCompliance = validateReportCompliance(event.sections);
    const sanitized = sanitizeAdvisoryLanguage(event.sections);
    const compliance = validateReportCompliance(sanitized);
    const isWire = Boolean(event.sections.directWireFallback);
    const lostRequiredContent = compliance.missingSections.length > rawCompliance.missingSections.length;
    if (
      compliance.advisoryViolations.length === 0 &&
      (isWire || (rawCompliance.advisoryViolations.length === 0 && !lostRequiredContent))
    ) {
      return sanitized;
    }

    const primarySource = event.sources[0];
    return buildDirectVerifiedWireFallback({
      headline: event.headline,
      sourceName: primarySource?.publisher ?? 'Verified Institutional Source',
      sourceUrl: primarySource?.url ?? null,
      authorityTier: primarySource?.tier ?? 'Institutional Wire',
      publishedAt: event.timestamp,
      domain: event.domain,
      region: event.region,
      matchedBasketTags: Array.from(new Set([event.domain, ...(event.keywords ?? []).slice(0, 6)])),
      marketRegime: deriveMarketRegimeSnapshot(null),
      globalSignificance: event.globalSignificance,
    });
  }

  private insertCanonicalEventInternal(event: CentralPoolEvent): void {
    const sanitizedSections = this.prepareCompliantSectionsForPersistence(event);
    const coords = inferEventCoordinates(event);
    const corroboration = calculateCorroborationScore(event.sources, event.deduplicatedCount);
    const fingerprint = event.clusterFingerprint ?? computeClusterFingerprint(event);
    const highestTier = event.sources.reduce(
      (minTier, src) => Math.min(minTier, tierToNumber(src.tier)),
      3
    );

    const insertResult = this.db
      .prepare(
        `
        INSERT OR IGNORE INTO canonical_events (
          accession_id, cluster_fingerprint, event_id, cluster_id, headline,
          ui_domain, domain, region, event_class, verification_level,
          processing_tier, authority_tier, corroboration_score, systemic_severity,
          cross_domain_contagion, critical_override, deduplicated_count, origin,
          keywords_json, entities_json, sources_json, source_providers_json,
          connected_ids_json, dossier_json, date_key, first_seen_at, last_updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        event.accessionCode,
        fingerprint,
        event.id,
        event.clusterId,
        event.headline,
        event.domain,
        event.canonicalDomain ?? coords.canonicalDomain,
        event.region,
        event.eventClass ?? coords.eventClass,
        event.origin === 'live-sweep' && event.sources.length > 0
          ? deriveVerificationLevel(corroboration)
          : event.verificationLevel,
        event.processingTier ?? 'Direct Verified Wire',
        highestTier,
        event.corroborationScore ?? corroboration.score,
        Math.min(100, Math.max(0, Math.round(event.globalSignificance))),
        (event.crossDomainContagion ?? coords.crossDomainContagion) ? 1 : 0,
        event.criticalOverride ? 1 : 0,
        Math.max(1, event.deduplicatedCount),
        event.origin,
        JSON.stringify(event.keywords ?? []),
        JSON.stringify(event.entities ?? coords.entities),
        JSON.stringify(event.sources ?? []),
        JSON.stringify(event.sourceProviderIds ?? []),
        JSON.stringify(event.connectedEventIds ?? []),
        JSON.stringify(sanitizedSections),
        event.dateKey,
        event.timestamp,
        event.timestamp
      );

    if (Number(insertResult.changes ?? 0) === 0) {
      return;
    }

    const insertDelta = this.db.prepare(`
      INSERT OR IGNORE INTO event_deltas (
        delta_id, accession_id, detected_at, delta_type,
        previous_severity, new_severity, summary_text, source_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const upd of event.updates ?? []) {
      insertDelta.run(
        upd.id,
        event.accessionCode,
        upd.timestamp,
        upd.deltaType,
        upd.previousSeverity ?? null,
        upd.newSeverity ?? event.globalSignificance,
        upd.summary,
        upd.sourceId ?? event.sourceProviderIds?.[0] ?? 'archive'
      );
    }

    const insertIngested = this.db.prepare(`
      INSERT OR IGNORE INTO ingested_items (
        item_hash, accession_id, source_id, source_url, published_at, ingested_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    const sourceId = event.sourceProviderIds?.[0] ?? 'archive';
    const primaryUrl = event.sources[0]?.url ?? `https://guardian-angel.local/${event.accessionCode}`;
    const itemHash = computeItemHash(sourceId, primaryUrl, event.headline);
    insertIngested.run(
      itemHash,
      event.accessionCode,
      sourceId,
      primaryUrl,
      event.timestamp,
      new Date().toISOString()
    );
  }

  /**
   * Atomically ingests a batch of verified incoming events inside a single SQLite transaction:
   * - Gate 1: Rejects exact duplicate item_hash already recorded in ingested_items.
   * - Corroboration Upgrade: Merges cross-source cluster matches, updates corroboration_score
   *   and systemic_severity, and appends an immutable event_deltas record.
   * - Compliance Guardrail: Sanitizes non-advisory language and attaches Section 07 Boundary Notice.
   */
  public ingestCanonicalBatchAtomic(incoming: CentralPoolEvent[]): AtomicIngestResult {
    let addedCount = 0;
    let deduplicatedCount = 0;
    let deltasLogged = 0;
    const touchedAccessionIds: string[] = [];

    if (incoming.length === 0) {
      return { addedCount, deduplicatedCount, deltasLogged, touchedAccessionIds };
    }

    this.runInTransaction(() => {
      const checkItemHash = this.db.prepare(
        'SELECT accession_id FROM ingested_items WHERE item_hash = ?'
      );
      const findByAccessionOrFingerprint = this.db.prepare(
        `SELECT * FROM canonical_events
         WHERE accession_id = ?
            OR cluster_fingerprint = ?
            OR (cluster_id = ? AND cluster_id NOT LIKE 'cluster-live-%')
         LIMIT 1`
      );
      const findRecentSameDate = this.db.prepare(
        'SELECT * FROM canonical_events WHERE date_key = ? ORDER BY last_updated_at DESC LIMIT 40'
      );

      const insertIngested = this.db.prepare(`
        INSERT OR IGNORE INTO ingested_items (
          item_hash, accession_id, source_id, source_url, published_at, ingested_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);

      const insertDelta = this.db.prepare(`
        INSERT INTO event_deltas (
          delta_id, accession_id, detected_at, delta_type,
          previous_severity, new_severity, summary_text, source_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const updateCanonical = this.db.prepare(`
        UPDATE canonical_events
        SET headline = ?,
            ui_domain = ?,
            domain = ?,
            region = ?,
            event_class = ?,
            cross_domain_contagion = ?,
            sources_json = ?,
            source_providers_json = ?,
            deduplicated_count = ?,
            corroboration_score = ?,
            systemic_severity = ?,
            authority_tier = ?,
            verification_level = ?,
            processing_tier = ?,
            critical_override = ?,
            dossier_json = ?,
            keywords_json = ?,
            entities_json = ?,
            last_updated_at = ?
        WHERE accession_id = ?
      `);

      for (const candidate of incoming) {
        const sourceId = candidate.sourceProviderIds?.[0] ?? 'unknown';
        const sourceUrl =
          candidate.sources[0]?.url ?? `https://guardian-angel.local/${candidate.accessionCode}`;
        const itemHash = computeItemHash(sourceId, sourceUrl, candidate.headline);
        const nowIso = new Date().toISOString();

        // Gate 1: Exact idempotent hash check — re-polling same RSS feed 100x produces zero duplicates
        const existingHash = checkItemHash.get(itemHash) as { accession_id: string } | undefined;
        if (existingHash) {
          deduplicatedCount += 1;
          continue;
        }

        const fingerprint = candidate.clusterFingerprint ?? computeClusterFingerprint(candidate);
        let matchRow = findByAccessionOrFingerprint.get(
          candidate.accessionCode,
          fingerprint,
          candidate.clusterId
        ) as Record<string, unknown> | undefined;

        // Secondary headline token similarity check + Entity+Archetype+12h paraphrase clustering
        if (!matchRow) {
          const sameDayRows = findRecentSameDate.all(candidate.dateKey) as Array<
            Record<string, unknown>
          >;
          const candTokens = new Set(
            candidate.headline
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 4)
          );
          if (candTokens.size >= 3) {
            for (const row of sameDayRows) {
              const rowTokens = String(row.headline ?? '')
                .toLowerCase()
                .replace(/[^a-z0-9\s]/g, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 4);
              if (rowTokens.length === 0) continue;
              const overlap = rowTokens.filter((t) => candTokens.has(t)).length;
              if (overlap / Math.max(rowTokens.length, candTokens.size) >= 0.62) {
                matchRow = row;
                break;
              }
            }
          }

          // Tertiary pass: Entity + Top Archetype + 12h window catches wire paraphrases
          // that use different vocabulary for the exact same economic event.
          if (!matchRow && sameDayRows.length > 0) {
            const CANONICAL_ENTITY_PATTERNS: Array<[string, RegExp]> = [
              ['FED', /\b(federal reserve|fomc|powell|fed)\b/i],
              ['ECB', /\b(european central bank|ecb|lagarde)\b/i],
              ['BOJ', /\b(bank of japan|boj|ueda)\b/i],
              ['BOE', /\b(bank of england|boe|bailey)\b/i],
              ['SBP', /\b(state bank of pakistan|sbp|pakistan mpc)\b/i],
              ['OGRA', /\b(ogra|fortnightly petroleum)\b/i],
              ['IMF', /\b(imf|international monetary fund)\b/i],
              ['OPEC', /\b(opec\+?|jmmc)\b/i],
              ['HORMUZ', /\b(strait of hormuz|hormuz)\b/i],
              ['RED_SEA', /\b(red sea|bab el-mandeb|suez)\b/i],
              ['NVDA', /\b(nvidia|nvda)\b/i],
              ['MSFT', /\b(microsoft|msft)\b/i],
              ['TSMC', /\b(tsmc|taiwan semiconductor)\b/i],
              ['JPM', /\b(jpmorgan|jpm|jamie dimon)\b/i],
              ['US_CPI', /\b(us cpi|core cpi|consumer price index)\b/i],
              ['US_NFP', /\b(nonfarm payroll|non-farm payroll|jobs report)\b/i],
              ['BTC', /\b(bitcoin|btc)\b/i],
            ];
            const extractPrimaryEntity = (text: string): string | null => {
              for (const [id, rx] of CANONICAL_ENTITY_PATTERNS) {
                if (rx.test(text)) return id;
              }
              return null;
            };
            const candEntity = extractPrimaryEntity(
              `${candidate.headline} ${(candidate.keywords ?? []).join(' ')}`
            );
            const candTopArch = classifyEventArchetypes(candidate)[0]?.archetype.code ?? null;
            const candMs = new Date(candidate.timestamp).getTime();

            if (
              candEntity &&
              candTopArch &&
              candTopArch !== 'UNCLASSIFIED.GENERAL' &&
              Number.isFinite(candMs)
            ) {
              for (const row of sameDayRows) {
                if (String(row.ui_domain ?? '') !== candidate.domain) continue;
                const rowMs = new Date(String(row.first_detected_at ?? row.last_updated_at ?? '')).getTime();
                if (!Number.isFinite(rowMs) || Math.abs(candMs - rowMs) > 12 * 60 * 60 * 1000) {
                  continue;
                }
                const rowHeadline = String(row.headline ?? '');
                let rowKeywords: string[] = [];
                try {
                  rowKeywords = JSON.parse(String(row.keywords_json ?? '[]'));
                } catch {
                  rowKeywords = [];
                }
                const rowEntity = extractPrimaryEntity(`${rowHeadline} ${rowKeywords.join(' ')}`);
                if (rowEntity !== candEntity) continue;
                const rowTopArch =
                  classifyEventArchetypes({
                    headline: rowHeadline,
                    keywords: rowKeywords,
                  } as CentralPoolEvent)[0]?.archetype.code ?? null;
                if (rowTopArch === candTopArch) {
                  matchRow = row;
                  break;
                }
              }
            }
          }
        }

        if (matchRow) {
          deduplicatedCount += 1;
          const targetAccession = String(matchRow.accession_id);
          const existingSources = JSON.parse(String(matchRow.sources_json ?? '[]')) as SourceEvidence[];
          const existingProviders = JSON.parse(String(matchRow.source_providers_json ?? '[]')) as string[];
          const existingKeywords = JSON.parse(String(matchRow.keywords_json ?? '[]')) as string[];
          const existingEntities = JSON.parse(String(matchRow.entities_json ?? '[]')) as string[];
          const prevSeverity = Number(matchRow.systemic_severity ?? 50);
          const prevDedup = Number(matchRow.deduplicated_count ?? 1);
          const prevAuthority = Number(matchRow.authority_tier ?? 3);
          const prevHeadline = String(matchRow.headline ?? candidate.headline);
          const prevUiDomain = String(matchRow.ui_domain ?? candidate.domain);
          const prevRegion = String(matchRow.region ?? candidate.region);
          const prevUpdatedAt = String(matchRow.last_updated_at ?? candidate.timestamp);
          const prevProcessingTier = String(matchRow.processing_tier ?? 'Direct Verified Wire');

          const mergedSources = [...existingSources];
          const seenSrc = new Set(
            existingSources.map((s) => `${s.publisher.toLowerCase()}::${s.title.toLowerCase()}`)
          );
          let newSourceAdded = false;
          for (const src of candidate.sources) {
            const key = `${src.publisher.toLowerCase()}::${src.title.toLowerCase()}`;
            if (!seenSrc.has(key)) {
              mergedSources.push(src);
              seenSrc.add(key);
              newSourceAdded = true;
            }
          }

          const mergedProviders = Array.from(
            new Set([...existingProviders, ...(candidate.sourceProviderIds ?? [])])
          );
          const newDedupCount = prevDedup + Math.max(1, candidate.deduplicatedCount);
          const corrob = calculateCorroborationScore(mergedSources, newDedupCount);

          // Multi-source corroboration boosts systemic_severity cleanly when distinct publishers confirm
          const corroborationBonus = newSourceAdded ? Math.min(12, mergedProviders.length * 4) : 0;
          const nextSeverity = Math.min(
            98,
            Math.max(prevSeverity + corroborationBonus, candidate.globalSignificance)
          );
          const bestAuthority = mergedSources.reduce(
            (minT, s) => Math.min(minT, tierToNumber(s.tier)),
            prevAuthority
          );
          const nextVerification = deriveVerificationLevel(corrob);

          const isPolicyReversal =
            /\b(suspend|suspends|suspended|suspension|delay|delays|delayed|reverse|reverses|reversed|reversal|narrow|narrows|narrowed|exempt|exempts|exemption|waive|waives|waived|waiver|rescind|rescinds|rescinded|withdraw|withdraws|withdrawn|rollback|roll back|pause|pauses|paused|ease|eases|eased|lift|lifts|lifted)\b/i.test(
              `${candidate.headline} ${candidate.sections.event}`
            );
          const candidateNewer =
            new Date(candidate.timestamp).getTime() >= new Date(prevUpdatedAt).getTime();
          const shouldSupersedeContent =
            isPolicyReversal ||
            candidate.globalSignificance > prevSeverity ||
            bestAuthority < prevAuthority ||
            candidate.processingTier === 'AI-Synthesized' ||
            (candidateNewer &&
              candidate.headline !== prevHeadline &&
              candidate.sources.some((s) => s.tier === 'Primary Official'));

          const nextHeadline = shouldSupersedeContent ? candidate.headline : prevHeadline;
          const nextUiDomain = shouldSupersedeContent ? candidate.domain : (prevUiDomain as IntelligenceDomain);
          const nextRegion = shouldSupersedeContent ? candidate.region : prevRegion;

          const nextDossier =
            candidate.processingTier === 'AI-Synthesized' ||
            (shouldSupersedeContent && (prevProcessingTier !== 'AI-Synthesized' || isPolicyReversal))
              ? this.prepareCompliantSectionsForPersistence(candidate)
              : JSON.parse(String(matchRow.dossier_json));
          const nextProcessingTier =
            candidate.processingTier === 'AI-Synthesized' && !nextDossier.directWireFallback
              ? 'AI-Synthesized'
              : shouldSupersedeContent
                ? candidate.processingTier ?? prevProcessingTier
                : prevProcessingTier;

          const mergedKeywords = Array.from(
            new Set([...existingKeywords, ...(candidate.keywords ?? [])])
          ).slice(0, 12);
          const coords = inferEventCoordinates({
            headline: nextHeadline,
            domain: nextUiDomain,
            region: nextRegion,
            keywords: mergedKeywords,
            globalSignificance: nextSeverity,
            sections: nextDossier,
          });
          const mergedEntities = Array.from(
            new Set([
              ...(shouldSupersedeContent ? coords.entities : existingEntities),
              ...(candidate.entities ?? coords.entities),
            ])
          ).slice(0, 12);

          updateCanonical.run(
            nextHeadline,
            nextUiDomain,
            coords.canonicalDomain,
            nextRegion,
            coords.eventClass,
            coords.crossDomainContagion ? 1 : 0,
            JSON.stringify(mergedSources),
            JSON.stringify(mergedProviders),
            newDedupCount,
            corrob.score,
            nextSeverity,
            bestAuthority,
            nextVerification,
            nextProcessingTier,
            nextSeverity >= 90 || candidate.criticalOverride ? 1 : 0,
            JSON.stringify(nextDossier),
            JSON.stringify(mergedKeywords),
            JSON.stringify(mergedEntities),
            nowIso,
            targetAccession
          );

          insertIngested.run(
            itemHash,
            targetAccession,
            sourceId,
            sourceUrl,
            candidate.timestamp,
            nowIso
          );

          const deltaType = isPolicyReversal
            ? 'Policy Clarification'
            : nextSeverity - prevSeverity >= 10
              ? 'severity_escalation'
              : 'corroboration_upgrade';
          const deltaId = `delta-${crypto.randomBytes(6).toString('hex')}`;
          const deltaSummary = isPolicyReversal
            ? `Policy reversal/modification logged via ${candidate.sources[0]?.publisher ?? sourceId}: ${candidate.headline}`
            : deltaType === 'severity_escalation'
              ? `Severity escalated from ${prevSeverity} to ${nextSeverity} after corroboration by ${candidate.sources[0]?.publisher ?? sourceId}.`
              : `Corroborated across ${mergedSources.length} distinct filings (${corrob.score}/100 weight) via ${candidate.sources[0]?.publisher ?? sourceId}.`;

          insertDelta.run(
            deltaId,
            targetAccession,
            nowIso,
            deltaType,
            prevSeverity,
            nextSeverity,
            deltaSummary,
            sourceId
          );
          deltasLogged += 1;
          touchedAccessionIds.push(targetAccession);
        } else {
          // Brand-new canonical cluster
          this.insertCanonicalEventInternal(candidate);
          addedCount += 1;
          deltasLogged += 1;
          touchedAccessionIds.push(candidate.accessionCode);
        }
      }
    });

    return {
      addedCount,
      deduplicatedCount,
      deltasLogged,
      touchedAccessionIds: Array.from(new Set(touchedAccessionIds)),
    };
  }

  public getAllCanonicalEvents(limit = 80): CentralPoolEvent[] {
    const rows = this.db
      .prepare(
        `
        SELECT * FROM canonical_events
        ORDER BY last_updated_at DESC
        LIMIT ?
      `
      )
      .all(limit) as Array<Record<string, unknown>>;

    if (rows.length === 0) return [];

    const accessionIds = rows.map((r) => String(r.accession_id));
    const placeholders = accessionIds.map(() => '?').join(', ');
    const deltasByAccession = new Map<string, MaterialUpdate[]>();
    const deltaRows = this.db
      .prepare(
        `
        SELECT delta_id, accession_id, detected_at, delta_type,
               previous_severity, new_severity, summary_text, source_id
        FROM event_deltas
        WHERE accession_id IN (${placeholders})
        ORDER BY detected_at DESC
      `
      )
      .all(...accessionIds) as Array<Record<string, unknown>>;

    for (const d of deltaRows) {
      const acc = String(d.accession_id);
      const list = deltasByAccession.get(acc) ?? [];
      list.push({
        id: String(d.delta_id),
        timestamp: String(d.detected_at),
        deltaType: String(d.delta_type) as MaterialUpdate['deltaType'],
        summary: String(d.summary_text),
        previousSeverity:
          d.previous_severity === null || d.previous_severity === undefined
            ? null
            : Number(d.previous_severity),
        newSeverity:
          d.new_severity === null || d.new_severity === undefined
            ? null
            : Number(d.new_severity),
        sourceId: String(d.source_id),
      });
      deltasByAccession.set(acc, list);
    }

    return rows.map((row) => {
      const accessionCode = String(row.accession_id);
      const sources = JSON.parse(String(row.sources_json ?? '[]')) as SourceEvidence[];
      const sections = JSON.parse(String(row.dossier_json));
      return {
        id: String(row.event_id),
        accessionCode,
        clusterId: String(row.cluster_id),
        clusterFingerprint: String(row.cluster_fingerprint),
        headline: String(row.headline),
        domain: String(row.ui_domain) as IntelligenceDomain,
        canonicalDomain: String(row.domain) as CentralPoolEvent['canonicalDomain'],
        eventClass: String(row.event_class) as CentralPoolEvent['eventClass'],
        region: String(row.region),
        timestamp: String(row.last_updated_at),
        dateKey: String(row.date_key),
        verificationLevel: String(row.verification_level) as VerificationLevel,
        sources,
        deduplicatedCount: Number(row.deduplicated_count ?? 1),
        globalSignificance: Number(row.systemic_severity ?? 50),
        corroborationScore: Number(row.corroboration_score ?? 40),
        crossDomainContagion: Number(row.cross_domain_contagion ?? 0) === 1,
        criticalOverride: Number(row.critical_override ?? 0) === 1,
        keywords: JSON.parse(String(row.keywords_json ?? '[]')) as string[],
        entities: JSON.parse(String(row.entities_json ?? '[]')) as string[],
        sections,
        connectedEventIds: JSON.parse(String(row.connected_ids_json ?? '[]')) as string[],
        economicLinks: row.economic_links_json
          ? (JSON.parse(String(row.economic_links_json)) as EconomicEventLink[])
          : undefined,
        updates: deltasByAccession.get(accessionCode) ?? [],
        origin: (String(row.origin ?? 'live-sweep') === 'archive' ? 'archive' : 'live-sweep'),
        processingTier: String(row.processing_tier ?? 'Direct Verified Wire') as CentralPoolEvent['processingTier'],
        sourceProviderIds: JSON.parse(String(row.source_providers_json ?? '[]')) as string[],
      };
    });
  }

  /**
   * Atomically merges post-ingestion cross-event economic links into `canonical_events`
   * without mutating `last_updated_at` (preserving point-in-time replay integrity).
   */
  public updateCanonicalEventConnections(
    updates: Array<{
      eventId: string;
      connectedEventIds: string[];
      economicLinks: EconomicEventLink[];
    }>
  ): number {
    if (updates.length === 0) return 0;
    return this.runInTransaction(() => {
      const selectExisting = this.db.prepare(
        `SELECT accession_id, connected_ids_json FROM canonical_events WHERE event_id = ? LIMIT 1`
      );
      const updateStmt = this.db.prepare(
        `UPDATE canonical_events
         SET connected_ids_json = ?, economic_links_json = ?
         WHERE accession_id = ?`
      );
      let updatedCount = 0;
      for (const item of updates) {
        const row = selectExisting.get(item.eventId) as
          | { accession_id: string; connected_ids_json: string }
          | undefined;
        if (!row) continue;
        let existingIds: string[] = [];
        try {
          existingIds = JSON.parse(String(row.connected_ids_json ?? '[]')) as string[];
        } catch {
          existingIds = [];
        }
        const mergedIds = Array.from(new Set([...existingIds, ...item.connectedEventIds])).slice(0, 12);
        updateStmt.run(
          JSON.stringify(mergedIds),
          JSON.stringify(item.economicLinks.slice(0, 6)),
          row.accession_id
        );
        updatedCount += 1;
      }
      return updatedCount;
    });
  }

  public getSourceHealthList(): SourceProviderStatus[] {
    const rows = this.db
      .prepare('SELECT * FROM source_health ORDER BY authority_tier ASC, name ASC')
      .all() as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.source_id),
      name: String(row.name),
      category: String(row.category) as SourceProviderStatus['category'],
      authorityTier: (row.authority_tier_label
        ? String(row.authority_tier_label)
        : numberToTier(Number(row.authority_tier ?? 2))) as SourceAuthorityTier,
      domain: String(row.domain_label ?? 'Cross-Domain') as SourceProviderStatus['domain'],
      status: String(row.status) as SourceHealthStatus,
      latencyMs:
        row.latency_ms === null || row.latency_ms === undefined ? null : Number(row.latency_ms),
      itemsFetched: Number(row.items_fetched ?? 0),
      itemsFetchedTotal: Number(row.items_fetched_total ?? 0),
      consecutiveFailures: Number(row.consecutive_failures ?? 0),
      circuitOpenUntil: row.circuit_open_until ? String(row.circuit_open_until) : null,
      lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
      lastSuccessAt: row.last_success_at ? String(row.last_success_at) : null,
      lastError: row.last_error ? String(row.last_error) : null,
    }));
  }

  public upsertSourceHealth(status: SourceProviderStatus): void {
    this.db
      .prepare(
        `
        INSERT INTO source_health (
          source_id, name, category, authority_tier, authority_tier_label, domain_label,
          enabled, status, consecutive_failures, circuit_open_until, latency_ms,
          items_fetched, items_fetched_total, last_checked_at, last_success_at, last_error
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(source_id) DO UPDATE SET
          status = excluded.status,
          consecutive_failures = excluded.consecutive_failures,
          circuit_open_until = excluded.circuit_open_until,
          latency_ms = excluded.latency_ms,
          items_fetched = excluded.items_fetched,
          items_fetched_total = excluded.items_fetched_total,
          last_checked_at = excluded.last_checked_at,
          last_success_at = COALESCE(excluded.last_success_at, source_health.last_success_at),
          last_error = excluded.last_error
      `
      )
      .run(
        status.id,
        status.name,
        status.category,
        tierToNumber(status.authorityTier),
        status.authorityTier,
        status.domain,
        status.status,
        status.consecutiveFailures ?? 0,
        status.circuitOpenUntil ?? null,
        status.latencyMs,
        status.itemsFetched,
        status.itemsFetchedTotal ?? status.itemsFetched,
        status.lastCheckedAt,
        status.lastSuccessAt,
        status.lastError
      );
  }

  public getAllUserProfiles(): UserProfile[] {
    const rows = this.db
      .prepare('SELECT * FROM user_profiles ORDER BY user_id ASC')
      .all() as Array<Record<string, unknown>>;

    return rows.map((row) => this.mapProfileRow(row));
  }

  public getUserProfile(userId: string): UserProfile | null {
    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    return row ? this.mapProfileRow(row) : null;
  }

  public getUserProfileByToken(token: string): UserProfile | null {
    const clean = token.trim();
    if (!clean) return null;
    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE user_token = ?')
      .get(hashUserToken(clean)) as Record<string, unknown> | undefined;
    return row ? this.mapProfileRow(row) : null;
  }

  public verifyUserToken(userId: string, token: string): UserProfile | null {
    const clean = token.trim();
    if (!clean) return null;
    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row || !row.user_token) return null;
    const providedBuf = Buffer.from(hashUserToken(clean), 'utf8');
    const storedBuf = Buffer.from(String(row.user_token), 'utf8');
    if (providedBuf.length !== storedBuf.length) return null;
    return crypto.timingSafeEqual(providedBuf, storedBuf) ? this.mapProfileRow(row) : null;
  }

  public updateUserToken(userId: string, token: string): UserProfile | null {
    const existing = this.getUserProfile(userId);
    if (!existing) return null;
    const clean = token.trim();
    if (!clean) return null;
    this.db
      .prepare('UPDATE user_profiles SET user_token = ?, updated_at = ? WHERE user_id = ?')
      .run(hashUserToken(clean), new Date().toISOString(), userId);
    return this.getUserProfile(userId);
  }

  private mapProfileRow(row: Record<string, unknown>): UserProfile {
    const stakes = JSON.parse(String(row.stakes_json)) as [UserPriority, UserPriority, UserPriority];
    return {
      id: String(row.user_id),
      displayName: String(row.display_name),
      shortLabel: String(row.short_label),
      roleSummary: String(row.role_summary ?? ''),
      initialized: true,
      priorities: stakes,
      dailyReportCap: clampDailyCap(Number(row.daily_ceiling ?? 4)),
      blindSpotAllowance: Number(row.blind_spot_allowance ?? 1) === 0 ? 0 : 1,
      convenienceWindow: String(row.convenience_window ?? '08:00'),
      timezone: String(row.timezone ?? 'Asia/Karachi'),
      allowCriticalOverride: Number(row.allow_critical_override ?? 1) === 1,
      updatedAt: String(row.updated_at),
    };
  }

  public updateUserProfile(userId: string, patch: Partial<UserProfile>): UserProfile | null {
    const existing = this.getUserProfile(userId);
    if (!existing) return null;

    const merged: UserProfile = {
      ...existing,
      displayName: patch.displayName?.trim() || existing.displayName,
      shortLabel: patch.shortLabel?.trim() || existing.shortLabel,
      roleSummary: patch.roleSummary?.trim() ?? existing.roleSummary,
      priorities:
        Array.isArray(patch.priorities) && patch.priorities.length === 3
          ? (patch.priorities as [UserPriority, UserPriority, UserPriority])
          : existing.priorities,
      dailyReportCap:
        typeof patch.dailyReportCap === 'number'
          ? clampDailyCap(patch.dailyReportCap)
          : existing.dailyReportCap,
      blindSpotAllowance:
        patch.blindSpotAllowance === 0 || patch.blindSpotAllowance === 1
          ? patch.blindSpotAllowance
          : existing.blindSpotAllowance ?? 1,
      convenienceWindow:
        typeof patch.convenienceWindow === 'string' &&
        /^\d{2}:\d{2}$/.test(patch.convenienceWindow.trim())
          ? patch.convenienceWindow.trim()
          : existing.convenienceWindow ?? '08:00',
      timezone:
        typeof patch.timezone === 'string' && isValidIanaTimeZone(patch.timezone)
          ? patch.timezone.trim()
          : existing.timezone ?? 'Asia/Karachi',
      allowCriticalOverride:
        typeof patch.allowCriticalOverride === 'boolean'
          ? patch.allowCriticalOverride
          : existing.allowCriticalOverride,
      updatedAt: new Date().toISOString(),
    };

    this.db
      .prepare(
        `
        UPDATE user_profiles
        SET display_name = ?,
            short_label = ?,
            role_summary = ?,
            daily_ceiling = ?,
            blind_spot_allowance = ?,
            convenience_window = ?,
            timezone = ?,
            allow_critical_override = ?,
            stakes_json = ?,
            updated_at = ?
        WHERE user_id = ?
      `
      )
      .run(
        merged.displayName ?? userId,
        merged.shortLabel ?? merged.displayName ?? userId,
        merged.roleSummary ?? '',
        merged.dailyReportCap,
        merged.blindSpotAllowance ?? 1,
        merged.convenienceWindow ?? '08:00',
        merged.timezone ?? 'Asia/Karachi',
        merged.allowCriticalOverride ? 1 : 0,
        JSON.stringify(merged.priorities),
        merged.updatedAt,
        userId
      );

    return merged;
  }

  public getUserDispatchesMap(userId: string): Map<string, UserDispatchRecord> {
    const rows = this.db
      .prepare(
        `
        SELECT d.dispatch_id, d.user_id, d.accession_id,
               COALESCE(d.cluster_id, e.cluster_id) AS cluster_id,
               d.track, d.delivery_lane,
               d.last_notified_severity, d.alert_count, d.delivered_at
        FROM user_dispatches d
        LEFT JOIN canonical_events e ON e.accession_id = d.accession_id
        WHERE d.user_id = ?
      `
      )
      .all(userId) as Array<Record<string, unknown>>;

    const map = new Map<string, UserDispatchRecord>();
    for (const row of rows) {
      const rec: UserDispatchRecord = {
        dispatchId: String(row.dispatch_id),
        userId: String(row.user_id),
        accessionId: String(row.accession_id),
        clusterId: row.cluster_id ? String(row.cluster_id) : undefined,
        track: String(row.track) as UserDispatchRecord['track'],
        deliveryLane: String(row.delivery_lane) as UserDispatchRecord['deliveryLane'],
        lastNotifiedSeverity: Number(row.last_notified_severity ?? 0),
        alertCount: Number(row.alert_count ?? 1),
        deliveredAt: String(row.delivered_at),
      };
      map.set(rec.accessionId, rec);
    }
    return map;
  }

  /**
   * Enforces Anti-Fatigue Cooldown & Escalation Rule inside an ACID transaction:
   * - First delivery for (user_id, accession_id) AND (user_id, cluster_id) inserts into user_dispatches and emits.
   * - Subsequent evaluations for the same accession OR a second article in the same story cluster
   *   suppress re-alerts UNLESS severity increased by >= 15 points AND crossed >= 90 into prompt_interrupt.
   */
  public recordUserDispatchesAtomic(
    userId: string,
    briefings: PersonalizedBriefing[]
  ): DispatchCommitResult {
    const emitted: DispatchCommitResult['emitted'] = [];
    let suppressedCount = 0;

    if (briefings.length === 0) {
      return { emitted, suppressedCount };
    }

    this.runInTransaction(() => {
      const existingStmt = this.db.prepare(
        'SELECT dispatch_id, accession_id, cluster_id, track, delivery_lane, last_notified_severity, alert_count, delivered_at FROM user_dispatches WHERE user_id = ? AND accession_id = ?'
      );
      const existingClusterStmt = this.db.prepare(
        `
        SELECT d.dispatch_id, d.accession_id, COALESCE(d.cluster_id, e.cluster_id) AS cluster_id,
               d.track, d.delivery_lane, d.last_notified_severity, d.alert_count, d.delivered_at
        FROM user_dispatches d
        LEFT JOIN canonical_events e ON e.accession_id = d.accession_id
        WHERE d.user_id = ? AND COALESCE(d.cluster_id, e.cluster_id) = ?
        ORDER BY d.last_notified_severity DESC
        LIMIT 1
      `
      );
      const upsertStmt = this.db.prepare(`
        INSERT INTO user_dispatches (
          dispatch_id, user_id, accession_id, cluster_id, track, delivery_lane,
          last_notified_severity, alert_count, delivered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(user_id, accession_id) DO UPDATE SET
          cluster_id = COALESCE(excluded.cluster_id, user_dispatches.cluster_id),
          delivery_lane = excluded.delivery_lane,
          last_notified_severity = excluded.last_notified_severity,
          alert_count = user_dispatches.alert_count + 1,
          delivered_at = excluded.delivered_at
      `);

      const nowIso = new Date().toISOString();

      for (const b of briefings) {
        const accessionId = b.event.accessionCode;
        const clusterId = b.event.clusterId || null;
        const severity = b.event.globalSignificance;
        const track = b.track ?? 'direct_stake';
        const lane = b.deliveryLane ?? 'at_convenience';

        const prevByAccession = existingStmt.get(userId, accessionId) as
          | Record<string, unknown>
          | undefined;
        const prevByCluster =
          !prevByAccession && clusterId
            ? (existingClusterStmt.get(userId, clusterId) as Record<string, unknown> | undefined)
            : undefined;
        const prev = prevByAccession ?? prevByCluster;

        if (!prev) {
          const dispatchId = `dsp-${crypto.randomBytes(6).toString('hex')}`;
          upsertStmt.run(dispatchId, userId, accessionId, clusterId, track, lane, severity, nowIso);
          emitted.push({
            briefing: b,
            isEscalation: false,
            record: {
              dispatchId,
              userId,
              accessionId,
              clusterId: clusterId ?? undefined,
              track,
              deliveryLane: lane,
              lastNotifiedSeverity: severity,
              alertCount: 1,
              deliveredAt: nowIso,
            },
          });
        } else {
          const prevSeverity = Number(prev.last_notified_severity ?? 0);
          const prevAlertCount = Number(prev.alert_count ?? 1);
          const qualifiesForEscalation =
            severity - prevSeverity >= 15 && severity >= 90 && lane === 'prompt_interrupt';

          if (qualifiesForEscalation) {
            const dispatchId = prevByAccession
              ? String(prev.dispatch_id)
              : `dsp-${crypto.randomBytes(6).toString('hex')}`;
            upsertStmt.run(
              dispatchId,
              userId,
              accessionId,
              clusterId,
              track,
              'prompt_interrupt',
              severity,
              nowIso
            );
            emitted.push({
              briefing: { ...b, escalated: true, deliveryLane: 'prompt_interrupt' },
              isEscalation: true,
              record: {
                dispatchId,
                userId,
                accessionId,
                clusterId: clusterId ?? undefined,
                track,
                deliveryLane: 'prompt_interrupt',
                lastNotifiedSeverity: severity,
                alertCount: prevAlertCount + 1,
                deliveredAt: nowIso,
              },
            });
          } else {
            suppressedCount += 1;
          }
        }
      }
    });

    return { emitted, suppressedCount };
  }

  public recordDecisionAuditBatchAtomic(records: DecisionAuditRecord[]): number {
    if (records.length === 0) return 0;

    return this.runInTransaction(() => {
      const insertStmt = this.db.prepare(`
        INSERT OR REPLACE INTO decision_audit (
          audit_id, sweep_id, accession_id, user_id, matched_stakes_json,
          delivery_lane, reason_code, evaluated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const rec of records) {
        insertStmt.run(
          rec.auditId,
          rec.sweepId,
          rec.accessionId,
          rec.userId,
          JSON.stringify(rec.matchedStakes),
          rec.deliveryLane,
          rec.reasonCode,
          rec.evaluatedAt
        );
      }

      // Institutional memory guard (#5/#12): never silently drop routing/suppression history at 5,000 rows;
      // operational rotation is handled by archive-before-prune `pruneHistoricalRecords()`.

      return records.length;
    });
  }

  public getDecisionAuditLogs(userId?: string, limit = 100): DecisionAuditRecord[] {
    const safeLimit = Math.min(200, Math.max(1, Math.round(limit)));
    const rows = userId
      ? (this.db
          .prepare(
            `SELECT audit_id, sweep_id, accession_id, user_id, matched_stakes_json,
                    delivery_lane, reason_code, evaluated_at
             FROM decision_audit
             WHERE user_id = ?
             ORDER BY evaluated_at DESC
             LIMIT ?`
          )
          .all(userId, safeLimit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            `SELECT audit_id, sweep_id, accession_id, user_id, matched_stakes_json,
                    delivery_lane, reason_code, evaluated_at
             FROM decision_audit
             ORDER BY evaluated_at DESC
             LIMIT ?`
          )
          .all(safeLimit) as Array<Record<string, unknown>>);

    return rows.map((row) => {
      let matchedStakes: string[] = [];
      try {
        matchedStakes = JSON.parse(String(row.matched_stakes_json ?? '[]'));
      } catch {
        matchedStakes = [];
      }
      return {
        auditId: String(row.audit_id),
        sweepId: String(row.sweep_id),
        accessionId: String(row.accession_id),
        userId: String(row.user_id),
        matchedStakes,
        deliveryLane: String(row.delivery_lane) as DeliveryLane | 'suppressed',
        reasonCode: String(row.reason_code) as DecisionAuditReasonCode,
        evaluatedAt: String(row.evaluated_at),
      };
    });
  }

  public getTableCounts(): {
    canonicalEvents: number;
    eventDeltas: number;
    ingestedItems: number;
    sourceHealth: number;
    userProfiles: number;
    userDispatches: number;
    decisionAudit: number;
  } {
    const countOf = (table: string) => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
      return Number(row?.cnt ?? 0);
    };
    return {
      canonicalEvents: countOf('canonical_events'),
      eventDeltas: countOf('event_deltas'),
      ingestedItems: countOf('ingested_items'),
      sourceHealth: countOf('source_health'),
      userProfiles: countOf('user_profiles'),
      userDispatches: countOf('user_dispatches'),
      decisionAudit: countOf('decision_audit'),
    };
  }

  public recordMarketSnapshot(
    prices: Record<string, number>,
    regimeTag: string,
    capturedAt: string = new Date().toISOString(),
    quoteMeta?: Record<string, unknown>
  ): string | null {
    if (Object.keys(prices).length === 0) return null;
    const snapshotId = `mkt-${crypto.randomBytes(5).toString('hex')}`;
    this.db
      .prepare(
        `INSERT INTO market_snapshots (snapshot_id, captured_at, regime_tag, prices_json, quote_meta_json)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        snapshotId,
        capturedAt,
        regimeTag,
        JSON.stringify(prices),
        quoteMeta && Object.keys(quoteMeta).length > 0 ? JSON.stringify(quoteMeta) : null
      );
    return snapshotId;
  }

  public getRecentMarketSnapshots(days = 7): Array<{
    snapshotId: string;
    capturedAt: string;
    regimeTag: string;
    prices: Record<string, number>;
    quoteMeta?: Record<string, unknown> | null;
  }> {
    const safeDays = Math.max(1, Math.min(days, 90));
    const cutoffIso = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT snapshot_id, captured_at, regime_tag, prices_json, quote_meta_json
         FROM market_snapshots
         WHERE captured_at >= ?
         ORDER BY captured_at ASC
         LIMIT 1000`
      )
      .all(cutoffIso) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      let prices: Record<string, number> = {};
      let quoteMeta: Record<string, unknown> | null = null;
      try {
        prices = JSON.parse(String(r.prices_json ?? '{}'));
      } catch {
        prices = {};
      }
      if (r.quote_meta_json) {
        try {
          quoteMeta = JSON.parse(String(r.quote_meta_json));
        } catch {
          quoteMeta = null;
        }
      }
      return {
        snapshotId: String(r.snapshot_id),
        capturedAt: String(r.captured_at),
        regimeTag: String(r.regime_tag),
        prices,
        quoteMeta,
      };
    });
  }

  public recordArchetypeObservation(params: {
    archetypeCode: string;
    accessionId: string;
    headline: string;
    regimeTag: string;
    baselinePrices: Record<string, number>;
    preDrift3d?: Record<string, number>;
    observedAt?: string;
    expectedDirection?: 'up' | 'down' | 'two_sided' | 'neutral';
    initialSignificance?: number;
    storylineKey?: string;
    concurrentShockCount?: number;
  }): void {
    const outcomeId = `out-${crypto.randomBytes(5).toString('hex')}`;
    const initSig =
      typeof params.initialSignificance === 'number' && Number.isFinite(params.initialSignificance)
        ? Math.round(params.initialSignificance)
        : null;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO archetype_outcomes (
          outcome_id, archetype_code, accession_id, headline, regime_tag,
          observed_at, baseline_prices_json, pre_drift_3d_json,
          moves_24h_json, moves_72h_json, matured_24h, matured_72h,
          expected_direction, initial_significance, latest_significance,
          storyline_key, concurrent_shock_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, ?, ?, ?, ?, ?)`
      )
      .run(
        outcomeId,
        params.archetypeCode,
        params.accessionId,
        params.headline,
        params.regimeTag,
        params.observedAt ?? new Date().toISOString(),
        JSON.stringify(params.baselinePrices),
        params.preDrift3d && Object.keys(params.preDrift3d).length > 0
          ? JSON.stringify(params.preDrift3d)
          : null,
        params.expectedDirection ?? null,
        initSig,
        initSig,
        params.storylineKey ?? null,
        Math.max(0, Math.round(params.concurrentShockCount ?? 0))
      );
  }

  /**
   * Updates selection-bias disposition metadata on `archetype_outcomes` after per-user routing (#5),
   * preserving whether each event was admitted, mixed, or suppressed across all personas and tracking significance drift.
   */
  public updateOutcomeRoutingDispositions(
    updates: Array<{
      accessionId: string;
      admittedUserCount: number;
      suppressedUserCount: number;
      latestSignificance: number;
    }>
  ): void {
    if (updates.length === 0) return;
    const stmt = this.db.prepare(
      `UPDATE archetype_outcomes
       SET admitted_user_count = MAX(admitted_user_count, ?),
           suppressed_user_count = MAX(suppressed_user_count, ?),
           routing_disposition = ?,
           latest_significance = ?
       WHERE accession_id = ?`
    );
    this.runInTransaction(() => {
      for (const u of updates) {
        const disp =
          u.admittedUserCount > 0 && u.suppressedUserCount > 0
            ? 'mixed'
            : u.admittedUserCount > 0
              ? 'admitted'
              : u.suppressedUserCount > 0
                ? 'suppressed_all'
                : 'unrouted';
        stmt.run(
          u.admittedUserCount,
          u.suppressedUserCount,
          disp,
          Math.round(u.latestSignificance),
          u.accessionId
        );
      }
    });
  }

  /**
   * Matures pending T+24h / T+72h archetype outcomes.
   * - Measures Treasury/TIPS yields (`US10Y`, `REAL10Y`) in basis points (bps), never relative %.
   * - Enforces weekday trading-session hours for equity/bond/commodity assets so Friday-night
   *   shocks do NOT prematurely mature on Saturday with frozen 0.00% closing prices.
   * - Classifies `transmission_status` on the archetype's direct primary assets only (#2/#5).
   */
  public updateMaturedArchetypeOutcomes(
    currentPrices: Record<string, number>,
    nowIso: string = new Date().toISOString()
  ): number {
    if (Object.keys(currentPrices).length === 0) return 0;
    const nowDate = new Date(nowIso);
    const nowMs = nowDate.getTime();
    if (Number.isNaN(nowMs)) return 0;

    // Never mature traditional-market quotes on Saturday or Sunday UTC (markets closed -> frozen 0% closes)
    const nowUtcDay = nowDate.getUTCDay();
    const isWeekendNow = nowUtcDay === 0 || nowUtcDay === 6;

    const countWeekdayHours = (startMs: number, endMs: number): number => {
      if (endMs <= startMs) return 0;
      const stepMs = 60 * 60 * 1000;
      let cursor = startMs;
      let weekdayHrs = 0;
      while (cursor < endMs) {
        const next = Math.min(endMs, cursor + stepMs);
        const day = new Date(cursor).getUTCDay();
        if (day !== 0 && day !== 6) {
          weekdayHrs += (next - cursor) / stepMs;
        }
        cursor = next;
      }
      return weekdayHrs;
    };

    const pending = this.db
      .prepare(
        `SELECT outcome_id, archetype_code, observed_at, baseline_prices_json, expected_direction, matured_24h, matured_72h
         FROM archetype_outcomes
         WHERE matured_24h = 0 OR matured_72h = 0
         ORDER BY observed_at DESC
         LIMIT 250`
      )
      .all() as Array<Record<string, unknown>>;

    let updated = 0;
    const update24 = this.db.prepare(
      `UPDATE archetype_outcomes SET moves_24h_json = ?, matured_24h = 1, transmission_status = ? WHERE outcome_id = ?`
    );
    const update72 = this.db.prepare(
      `UPDATE archetype_outcomes SET moves_72h_json = ?, matured_72h = 1 WHERE outcome_id = ?`
    );

    const CRYPTO_ONLY = new Set(['BTC', 'ETH', 'SOL']);
    const YIELD_KEYS = new Set(['US10Y', 'REAL10Y', 'US2S10S', 'BREAKEVEN10Y', 'HY_OAS', 'IG_OAS']);

    const computeMoves = (baseline: Record<string, number>): Record<string, number> => {
      const moves: Record<string, number> = {};
      for (const [asset, basePrice] of Object.entries(baseline)) {
        const cur = currentPrices[asset];
        if (typeof cur !== 'number' || !Number.isFinite(cur)) continue;
        const upper = asset.toUpperCase();
        if (YIELD_KEYS.has(upper)) {
          moves[asset] = Number(((cur - basePrice) * 100).toFixed(1));
        } else if (basePrice > 0) {
          moves[asset] = Number((((cur - basePrice) / basePrice) * 100).toFixed(2));
        }
      }
      return moves;
    };

    const classifyTransmissionStatus = (
      archetypeCode: string,
      expectedDirection: string | null,
      moves: Record<string, number>
    ): 'aligned' | 'divergent_or_failed' | 'flat_no_reaction' => {
      const primary = getArchetypePrimaryAssets(archetypeCode);
      const entries = Object.entries(moves).filter(([sym]) =>
        primary.length > 0 ? primary.includes(sym.toUpperCase()) : true
      );
      if (entries.length === 0) return 'flat_no_reaction';
      let peakSym = '';
      let peakVal = 0;
      let peakZ = 0;
      for (const [sym, val] of entries) {
        const z = computeAssetSigma(sym, val);
        if (z > peakZ) {
          peakZ = z;
          peakSym = sym;
          peakVal = val;
        }
      }
      if (!peakSym || peakZ < 1.25) return 'flat_no_reaction';
      if (expectedDirection === 'up' && peakVal < 0) return 'divergent_or_failed';
      if (expectedDirection === 'down' && peakVal > 0) return 'divergent_or_failed';
      return 'aligned';
    };

    for (const row of pending) {
      const obsMs = new Date(String(row.observed_at)).getTime();
      if (Number.isNaN(obsMs)) continue;
      let baseline: Record<string, number> = {};
      try {
        baseline = JSON.parse(String(row.baseline_prices_json ?? '{}'));
      } catch {
        baseline = {};
      }
      const baselineKeys = Object.keys(baseline);
      if (baselineKeys.length === 0) continue;

      const isPure24x7Crypto = baselineKeys.every((k) => CRYPTO_ONLY.has(k.toUpperCase()));
      if (!isPure24x7Crypto && isWeekendNow) {
        continue;
      }

      const effectiveHours = isPure24x7Crypto
        ? (nowMs - obsMs) / (1000 * 60 * 60)
        : countWeekdayHours(obsMs, nowMs);

      if (Number(row.matured_24h) === 0 && effectiveHours >= 24) {
        const moves = computeMoves(baseline);
        if (Object.keys(moves).length > 0) {
          const txStatus = classifyTransmissionStatus(
            String(row.archetype_code),
            row.expected_direction ? String(row.expected_direction) : null,
            moves
          );
          update24.run(JSON.stringify(moves), txStatus, String(row.outcome_id));
          updated += 1;
        }
      }
      if (Number(row.matured_72h) === 0 && effectiveHours >= 72) {
        const moves = computeMoves(baseline);
        if (Object.keys(moves).length > 0) {
          update72.run(JSON.stringify(moves), String(row.outcome_id));
          updated += 1;
        }
      }
    }

    return updated;
  }

  public getRecentArchetypePrecedents(
    archetypeCode: string,
    limit = 3
  ): HistoricalPrecedentRecord[] {
    const safeLimit = Math.max(1, Math.min(limit, 10));
    const rows = this.db
      .prepare(
        `SELECT outcome_id, archetype_code, accession_id, headline, regime_tag, observed_at, moves_24h_json, moves_72h_json
         FROM archetype_outcomes
         WHERE archetype_code = ? AND matured_24h = 1
         ORDER BY observed_at DESC
         LIMIT ?`
      )
      .all(archetypeCode, safeLimit) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      outcomeId: String(row.outcome_id),
      archetypeCode: String(row.archetype_code),
      accessionId: String(row.accession_id),
      headline: String(row.headline),
      regimeTag: String(row.regime_tag),
      observedAt: String(row.observed_at),
      moves24h: row.moves_24h_json ? JSON.parse(String(row.moves_24h_json)) : null,
      moves72h: row.moves_72h_json ? JSON.parse(String(row.moves_72h_json)) : null,
    }));
  }

  public getCachedPortfolioSynthesis(
    userId: string,
    expectedQueueHash?: string
  ): PortfolioWholePicture | null {
    const row = this.db
      .prepare(
        `SELECT queue_hash, synthesized_at, payload_json FROM user_portfolio_syntheses WHERE user_id = ?`
      )
      .get(userId) as { queue_hash?: string; synthesized_at?: string; payload_json?: string } | undefined;
    if (!row?.payload_json) return null;
    if (expectedQueueHash && row.queue_hash !== expectedQueueHash) return null;
    try {
      const parsed = JSON.parse(String(row.payload_json)) as PortfolioWholePicture;
      const synthMs = new Date(String(row.synthesized_at ?? parsed.generatedAt)).getTime();
      const ageMin = Number.isFinite(synthMs)
        ? Math.max(0, Math.round((Date.now() - synthMs) / 60000))
        : 0;
      return {
        ...parsed,
        cacheStatus: {
          status: 'cache_hit',
          isStale: false,
          staleReason: null,
          cacheAgeMinutes: ageMin,
          cachedHash: String(row.queue_hash ?? parsed.queueHash),
        },
      };
    } catch {
      return null;
    }
  }

  /**
   * Resolves cached Stage-2 synthesis against fresh `baseline.queueHash` (#10).
   * If a cached entry exists under a superseded hash, returns the fresh deterministic `baseline`
   * explicitly flagged with `staleReason` rather than presenting outdated AI prose as current.
   */
  public resolvePortfolioSynthesisWithCache(
    userId: string,
    baseline: PortfolioWholePicture,
    maxCacheAgeMinutes = 360
  ): PortfolioWholePicture {
    const row = this.db
      .prepare(
        `SELECT queue_hash, synthesized_at, payload_json FROM user_portfolio_syntheses WHERE user_id = ?`
      )
      .get(userId) as { queue_hash?: string; synthesized_at?: string; payload_json?: string } | undefined;
    if (!row?.payload_json) {
      return baseline;
    }
    const synthMs = new Date(String(row.synthesized_at ?? '')).getTime();
    const ageMin = Number.isFinite(synthMs)
      ? Math.max(0, Math.round((Date.now() - synthMs) / 60000))
      : 0;
    if (row.queue_hash !== baseline.queueHash) {
      return {
        ...baseline,
        cacheStatus: {
          status: 'fresh_computed',
          isStale: false,
          staleReason: `Prior cached synthesis (${row.queue_hash}) invalidated due to material input change (stakes, evidence, severity, regime, confirmation, or storyline); serving refreshed deterministic matrix until next sweep.`,
          cacheAgeMinutes: 0,
          cachedHash: String(row.queue_hash ?? ''),
        },
      };
    }
    try {
      const cached = JSON.parse(String(row.payload_json)) as PortfolioWholePicture;
      const expired = ageMin > maxCacheAgeMinutes;
      return {
        ...cached,
        cacheStatus: {
          status: expired ? 'stale_fallback' : 'cache_hit',
          isStale: expired,
          staleReason: expired
            ? `Cached synthesis is ${ageMin}m old (exceeds ${maxCacheAgeMinutes}m freshness threshold).`
            : null,
          cacheAgeMinutes: ageMin,
          cachedHash: String(row.queue_hash),
        },
      };
    } catch {
      return baseline;
    }
  }

  public invalidatePortfolioSynthesis(userId: string): void {
    this.db.prepare(`DELETE FROM user_portfolio_syntheses WHERE user_id = ?`).run(userId);
  }

  public savePortfolioSynthesis(synthesis: PortfolioWholePicture): void {
    const payload = JSON.stringify(synthesis);
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO user_portfolio_syntheses (
            user_id, queue_hash, synthesized_at, model_used, payload_json
          ) VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          synthesis.userId,
          synthesis.queueHash,
          synthesis.generatedAt,
          synthesis.modelUsed,
          payload
        );

      // Permanent append-only synthesis history (#12): never lose prior portfolio assessments on overwrite
      const historyId = `sh-${crypto.randomBytes(5).toString('hex')}`;
      this.db
        .prepare(
          `INSERT OR IGNORE INTO user_portfolio_synthesis_history (
            history_id, user_id, queue_hash, synthesized_at, synthesis_mode, model_used, regime_tag, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          historyId,
          synthesis.userId,
          synthesis.queueHash,
          synthesis.generatedAt,
          synthesis.synthesisMode,
          synthesis.modelUsed,
          synthesis.regimeTag,
          payload
        );
    });
  }

  public getPortfolioSynthesisHistory(
    userId: string,
    limit = 20
  ): Array<{
    historyId: string;
    queueHash: string;
    synthesizedAt: string;
    synthesisMode: string;
    modelUsed: string | null;
    regimeTag: string | null;
  }> {
    const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
    const rows = this.db
      .prepare(
        `SELECT history_id, queue_hash, synthesized_at, synthesis_mode, model_used, regime_tag
         FROM user_portfolio_synthesis_history
         WHERE user_id = ?
         ORDER BY synthesized_at DESC
         LIMIT ?`
      )
      .all(userId, safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      historyId: String(r.history_id),
      queueHash: String(r.queue_hash),
      synthesizedAt: String(r.synthesized_at),
      synthesisMode: String(r.synthesis_mode),
      modelUsed: r.model_used ? String(r.model_used) : null,
      regimeTag: r.regime_tag ? String(r.regime_tag) : null,
    }));
  }

  /**
   * Institutional empirical archetype scorecard (#2 & #4):
   * - Evaluates hit rates ONLY on the archetype's direct primary `assetsToCheck` (zero cross-asset leakage)
   * - Includes Wilson 95% confidence interval, independent event count (storyline/day dedup),
   *   trimmed mean, interquartile range (p25/p75), outlier sensitivity flag, and explicit calibration gate.
   */
  public getArchetypeEmpiricalStats(archetypeCode?: string): Array<{
    archetypeCode: string;
    regimeTag: string;
    primaryAssetsEvaluated: string[];
    sampleSize: number;
    independentEventCount: number;
    statisticallyMeaningful: boolean;
    hitRate1SigmaPct: number;
    hitRate1SigmaCi95: { low: number; high: number };
    hitRate150BpsPct: number;
    outlierSensitive: boolean;
    calibrationGate: { eligible: boolean; reasons: string[] };
    medianMoves24h: Record<string, number>;
    trimmedMeanMoves24h: Record<string, number>;
    iqrMoves24h: Record<string, { p25: number; p75: number }>;
    medianMoves72h: Record<string, number>;
  }> {
    const rows = (
      archetypeCode
        ? this.db
            .prepare(
              `SELECT archetype_code, regime_tag, observed_at, storyline_key, moves_24h_json, moves_72h_json
               FROM archetype_outcomes
               WHERE archetype_code = ? AND matured_24h = 1`
            )
            .all(archetypeCode)
        : this.db
            .prepare(
              `SELECT archetype_code, regime_tag, observed_at, storyline_key, moves_24h_json, moves_72h_json
               FROM archetype_outcomes
               WHERE matured_24h = 1`
            )
            .all()
    ) as Array<Record<string, unknown>>;

    const groups = new Map<
      string,
      {
        code: string;
        regime: string;
        primaryAssets: string[];
        m24: Record<string, number[]>;
        m72: Record<string, number[]>;
        rowMaxSigmas: number[];
        indepKeys: Set<string>;
        total: number;
        hits1Sigma: number;
        hits15: number;
      }
    >();

    for (const r of rows) {
      const code = String(r.archetype_code);
      const regime = String(r.regime_tag);
      const key = `${code}::${regime}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          code,
          regime,
          primaryAssets: getArchetypePrimaryAssets(code),
          m24: {},
          m72: {},
          rowMaxSigmas: [],
          indepKeys: new Set<string>(),
          total: 0,
          hits1Sigma: 0,
          hits15: 0,
        };
        groups.set(key, g);
      }
      g.total += 1;
      const dayKey = String(r.observed_at ?? '').slice(0, 10);
      const story = r.storyline_key ? String(r.storyline_key) : code;
      g.indepKeys.add(`${story}::${dayKey}`);

      let maxAbs = 0;
      let maxSigma = 0;
      if (r.moves_24h_json) {
        try {
          const parsed = JSON.parse(String(r.moves_24h_json)) as Record<string, number>;
          for (const [sym, val] of Object.entries(parsed)) {
            if (typeof val !== 'number' || !Number.isFinite(val)) continue;
            const upper = sym.toUpperCase();
            (g.m24[sym] ??= []).push(val);
            // #2: Restrict hit-rate attribution strictly to the archetype's direct primary assets
            const isDirectPrimary =
              g.primaryAssets.length === 0 || g.primaryAssets.includes(upper);
            if (!isDirectPrimary) continue;
            if (upper !== 'US10Y' && upper !== 'REAL10Y' && Math.abs(val) > maxAbs) {
              maxAbs = Math.abs(val);
            }
            const z = computeAssetSigma(sym, val);
            if (z > maxSigma) maxSigma = z;
          }
        } catch {
          // ignore
        }
      }
      g.rowMaxSigmas.push(maxSigma);
      if (maxSigma >= 1.25) g.hits1Sigma += 1;
      if (maxAbs >= 1.5) g.hits15 += 1;
      if (r.moves_72h_json) {
        try {
          const parsed = JSON.parse(String(r.moves_72h_json)) as Record<string, number>;
          for (const [sym, val] of Object.entries(parsed)) {
            if (typeof val === 'number' && Number.isFinite(val)) {
              (g.m72[sym] ??= []).push(val);
            }
          }
        } catch {
          // ignore
        }
      }
    }

    const percentileOf = (sorted: number[], p: number): number => {
      if (sorted.length === 0) return 0;
      if (sorted.length === 1) return Number(sorted[0].toFixed(2));
      const idx = (sorted.length - 1) * p;
      const lo = Math.floor(idx);
      const hi = Math.ceil(idx);
      const val = sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
      return Number(val.toFixed(2));
    };

    const trimmedMeanOf = (arr: number[]): number => {
      if (arr.length === 0) return 0;
      const s = [...arr].sort((a, b) => a - b);
      const trim = s.length >= 5 ? Math.max(1, Math.floor(s.length * 0.1)) : 0;
      const slice = s.slice(trim, s.length - trim);
      const avg = slice.reduce((acc, v) => acc + v, 0) / slice.length;
      return Number(avg.toFixed(2));
    };

    const wilsonCi95 = (hits: number, n: number): { low: number; high: number } => {
      if (n <= 0) return { low: 0, high: 0 };
      const z = 1.96;
      const p = hits / n;
      const denom = 1 + (z * z) / n;
      const center = (p + (z * z) / (2 * n)) / denom;
      const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
      return {
        low: Math.max(0, Number(((center - margin) * 100).toFixed(1))),
        high: Math.min(100, Number(((center + margin) * 100).toFixed(1))),
      };
    };

    return Array.from(groups.values()).map((g) => {
      const medianMoves24h: Record<string, number> = {};
      const trimmedMeanMoves24h: Record<string, number> = {};
      const iqrMoves24h: Record<string, { p25: number; p75: number }> = {};
      let primaryMeanMedianOutlier = false;

      for (const [sym, vals] of Object.entries(g.m24)) {
        const sorted = [...vals].sort((a, b) => a - b);
        const med = percentileOf(sorted, 0.5);
        medianMoves24h[sym] = med;
        trimmedMeanMoves24h[sym] = trimmedMeanOf(vals);
        iqrMoves24h[sym] = { p25: percentileOf(sorted, 0.25), p75: percentileOf(sorted, 0.75) };

        if (
          vals.length >= 4 &&
          (g.primaryAssets.length === 0 || g.primaryAssets.includes(sym.toUpperCase()))
        ) {
          const rawMean = vals.reduce((a, b) => a + b, 0) / vals.length;
          if (computeAssetSigma(sym, Math.abs(rawMean - med)) >= 1.0) {
            primaryMeanMedianOutlier = true;
          }
        }
      }

      const medianMoves72h: Record<string, number> = {};
      for (const [sym, vals] of Object.entries(g.m72)) {
        const sorted = [...vals].sort((a, b) => a - b);
        medianMoves72h[sym] = percentileOf(sorted, 0.5);
      }

      const hitRate1SigmaPct =
        g.total > 0 ? Number(((g.hits1Sigma / g.total) * 100).toFixed(1)) : 0;
      const ci95 = wilsonCi95(g.hits1Sigma, g.total);
      const independentEventCount = g.indepKeys.size;

      // Leave-one-out max outlier sensitivity on hit rate
      let leaveOneOutShift = false;
      if (g.rowMaxSigmas.length >= 4) {
        const maxVal = Math.max(...g.rowMaxSigmas);
        const dropWasHit = maxVal >= 1.25 ? 1 : 0;
        const looRate = ((g.hits1Sigma - dropWasHit) / (g.total - 1)) * 100;
        if (Math.abs(hitRate1SigmaPct - looRate) >= 15) {
          leaveOneOutShift = true;
        }
      }
      const outlierSensitive = primaryMeanMedianOutlier || leaveOneOutShift;

      const gateReasons: string[] = [];
      if (g.total < 20) gateReasons.push(`sampleSize ${g.total} < 20 minimum`);
      if (independentEventCount < 15) {
        gateReasons.push(`independentEventCount ${independentEventCount} < 15 minimum`);
      }
      const ciWidth = Number((ci95.high - ci95.low).toFixed(1));
      if (g.total >= 20 && ciWidth > 40) {
        gateReasons.push(`Wilson 95% CI width ${ciWidth}pp exceeds 40pp uncertainty ceiling`);
      }
      if (outlierSensitive) {
        gateReasons.push('Distribution sensitive to single outlier observation');
      }

      return {
        archetypeCode: g.code,
        regimeTag: g.regime,
        primaryAssetsEvaluated: g.primaryAssets,
        sampleSize: g.total,
        independentEventCount,
        statisticallyMeaningful: g.total >= 20 && independentEventCount >= 15,
        hitRate1SigmaPct,
        hitRate1SigmaCi95: ci95,
        hitRate150BpsPct: g.total > 0 ? Number(((g.hits15 / g.total) * 100).toFixed(1)) : 0,
        outlierSensitive,
        calibrationGate: {
          eligible: gateReasons.length === 0,
          reasons: gateReasons,
        },
        medianMoves24h,
        trimmedMeanMoves24h,
        iqrMoves24h,
        medianMoves72h,
      };
    });
  }

  /** Stratifies matured outcome records by routing disposition to expose selection/survivorship bias (#5). */
  public getSelectionBiasBreakdown(): {
    byDisposition: Record<
      string,
      { total: number; matured24h: number; aligned: number; divergentOrFailed: number; flatNoReaction: number }
    >;
    significanceChangedCount: number;
    unclassifiedTrackedCount: number;
  } {
    const rows = this.db
      .prepare(
        `SELECT archetype_code, routing_disposition, matured_24h, transmission_status,
                initial_significance, latest_significance
         FROM archetype_outcomes`
      )
      .all() as Array<Record<string, unknown>>;

    const byDisposition: Record<
      string,
      { total: number; matured24h: number; aligned: number; divergentOrFailed: number; flatNoReaction: number }
    > = {};
    let significanceChangedCount = 0;
    let unclassifiedTrackedCount = 0;

    for (const r of rows) {
      const disp = String(r.routing_disposition ?? 'unrouted');
      const bucket = (byDisposition[disp] ??= {
        total: 0,
        matured24h: 0,
        aligned: 0,
        divergentOrFailed: 0,
        flatNoReaction: 0,
      });
      bucket.total += 1;
      if (Number(r.matured_24h) === 1) {
        bucket.matured24h += 1;
        const tx = String(r.transmission_status ?? 'flat_no_reaction');
        if (tx === 'aligned') bucket.aligned += 1;
        else if (tx === 'divergent_or_failed') bucket.divergentOrFailed += 1;
        else bucket.flatNoReaction += 1;
      }
      if (
        r.initial_significance != null &&
        r.latest_significance != null &&
        Number(r.initial_significance) !== Number(r.latest_significance)
      ) {
        significanceChangedCount += 1;
      }
      if (String(r.archetype_code) === 'UNCLASSIFIED.GENERAL') {
        unclassifiedTrackedCount += 1;
      }
    }

    return { byDisposition, significanceChangedCount, unclassifiedTrackedCount };
  }

  /** Persists multi-day storyline thesis evolution snapshots across sweeps (#11). */
  public upsertStorylineTheses(threads: StorylineThread[]): void {
    if (threads.length === 0) return;
    const selectStmt = this.db.prepare(
      `SELECT history_json, current_interpretation FROM storyline_theses WHERE storyline_key = ?`
    );
    const upsertStmt = this.db.prepare(
      `INSERT OR REPLACE INTO storyline_theses (
        storyline_key, title, archetype_code, domain, current_stage,
        previous_interpretation, current_interpretation, event_count,
        thesis_changed, latest_evolution_json, history_json, first_seen_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    this.runInTransaction(() => {
      for (const th of threads) {
        const existing = selectStmt.get(th.storylineKey) as
          | { history_json?: string; current_interpretation?: string }
          | undefined;
        let history: Array<{ updatedAt: string; stage: string; interpretation: string; eventCount: number }> = [];
        if (existing?.history_json) {
          try {
            history = JSON.parse(String(existing.history_json));
          } catch {
            history = [];
          }
        }
        const lastHist = history[history.length - 1];
        if (
          !lastHist ||
          lastHist.stage !== th.currentStage ||
          lastHist.interpretation !== th.thesisEvolution.currentInterpretation ||
          lastHist.eventCount !== th.eventCount
        ) {
          history.push({
            updatedAt: th.lastUpdatedAt,
            stage: th.currentStage,
            interpretation: th.thesisEvolution.currentInterpretation,
            eventCount: th.eventCount,
          });
          if (history.length > 30) history = history.slice(-30);
        }
        upsertStmt.run(
          th.storylineKey,
          th.title,
          th.archetypeCode,
          th.domain,
          th.currentStage,
          th.thesisEvolution.previousInterpretation ?? existing?.current_interpretation ?? null,
          th.thesisEvolution.currentInterpretation,
          th.eventCount,
          th.thesisEvolution.thesisChanged ? 1 : 0,
          JSON.stringify(th.thesisEvolution),
          JSON.stringify(history),
          th.firstSeenAt,
          th.lastUpdatedAt
        );
      }
    });
  }

  public getPersistedStorylineTheses(): Map<string, PersistedThesisSnapshot> {
    const rows = this.db
      .prepare(
        `SELECT storyline_key, current_stage, current_interpretation, updated_at
         FROM storyline_theses`
      )
      .all() as Array<Record<string, unknown>>;
    const map = new Map<string, PersistedThesisSnapshot>();
    for (const r of rows) {
      map.set(String(r.storyline_key), {
        storylineKey: String(r.storyline_key),
        currentStage: String(r.current_stage) as PersistedThesisSnapshot['currentStage'],
        currentInterpretation: String(r.current_interpretation),
        updatedAt: String(r.updated_at),
      });
    }
    return map;
  }

  /** Records an independent intelligence-quality evaluation separate from market moves (#7). */
  public recordQualityReview(params: {
    accessionId: string;
    userId?: string | null;
    reviewerType: 'automated_retrospective' | 'analyst_audit';
    relevanceAccurate?: boolean | null;
    transmissionAccurate?: boolean | null;
    directionalAligned?: boolean | null;
    timingAccurate?: boolean | null;
    attributionConfidence?: number | null;
    outcomeLabel:
      | 'true_positive'
      | 'early_warning_flat'
      | 'false_positive'
      | 'missed_event'
      | 'correct_suppression';
    notes?: string;
    reviewedAt?: string;
  }): string {
    const reviewId = `qr-${crypto.randomBytes(5).toString('hex')}`;
    const toInt = (v: boolean | null | undefined) => (v === true ? 1 : v === false ? 0 : null);
    this.db
      .prepare(
        `INSERT INTO intelligence_quality_reviews (
          review_id, accession_id, user_id, reviewer_type,
          relevance_accurate, transmission_accurate, directional_aligned, timing_accurate,
          attribution_confidence, outcome_label, notes, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        reviewId,
        params.accessionId,
        params.userId ?? null,
        params.reviewerType,
        toInt(params.relevanceAccurate),
        toInt(params.transmissionAccurate),
        toInt(params.directionalAligned),
        toInt(params.timingAccurate),
        typeof params.attributionConfidence === 'number'
          ? Math.max(0, Math.min(1, Number(params.attributionConfidence.toFixed(2))))
          : null,
        params.outcomeLabel,
        params.notes ?? null,
        params.reviewedAt ?? new Date().toISOString()
      );
    return reviewId;
  }

  /**
   * Retrospective audit scanning matured `suppressed_all` events whose direct primary asset
   * moved >= `minSigma` (default 2.0σ) to flag candidate missed events (#5/#7).
   */
  public flagPotentialMissedEvents(minSigma = 2.0): Array<{
    accessionId: string;
    archetypeCode: string;
    headline: string;
    observedAt: string;
    peakSymbol: string;
    peakMove: number;
    peakSigma: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT accession_id, archetype_code, headline, observed_at, moves_24h_json
         FROM archetype_outcomes
         WHERE routing_disposition = 'suppressed_all' AND matured_24h = 1 AND moves_24h_json IS NOT NULL
         ORDER BY observed_at DESC
         LIMIT 200`
      )
      .all() as Array<Record<string, unknown>>;

    const flagged: Array<{
      accessionId: string;
      archetypeCode: string;
      headline: string;
      observedAt: string;
      peakSymbol: string;
      peakMove: number;
      peakSigma: number;
    }> = [];

    for (const r of rows) {
      const code = String(r.archetype_code);
      const primary = getArchetypePrimaryAssets(code);
      try {
        const moves = JSON.parse(String(r.moves_24h_json)) as Record<string, number>;
        let peakSym = '';
        let peakMove = 0;
        let peakSigma = 0;
        for (const [sym, val] of Object.entries(moves)) {
          if (typeof val !== 'number' || !Number.isFinite(val)) continue;
          if (primary.length > 0 && !primary.includes(sym.toUpperCase())) continue;
          const z = computeAssetSigma(sym, val);
          if (z > peakSigma) {
            peakSigma = z;
            peakSym = sym;
            peakMove = val;
          }
        }
        if (peakSym && peakSigma >= minSigma) {
          flagged.push({
            accessionId: String(r.accession_id),
            archetypeCode: code,
            headline: String(r.headline),
            observedAt: String(r.observed_at),
            peakSymbol: peakSym,
            peakMove,
            peakSigma,
          });
        }
      } catch {
        // ignore
      }
    }
    return flagged;
  }

  /** Returns intelligence-quality metrics independently of raw market performance (#7). */
  public getIntelligenceQualitySummary(): {
    reviewedCount: number;
    relevanceAccuracyPct: number | null;
    transmissionAccuracyPct: number | null;
    directionalAlignmentPct: number | null;
    timingAccuracyPct: number | null;
    avgAttributionConfidence: number | null;
    falsePositiveRatePct: number | null;
    missedEventRatePct: number | null;
    earlyWarningFlatCount: number;
    labelCounts: Record<string, number>;
    note: string;
  } {
    const rows = this.db
      .prepare(`SELECT * FROM intelligence_quality_reviews`)
      .all() as Array<Record<string, unknown>>;

    const pct = (vals: number[]): number | null =>
      vals.length > 0
        ? Number(((vals.reduce((a, b) => a + b, 0) / vals.length) * 100).toFixed(1))
        : null;

    const rel: number[] = [];
    const tx: number[] = [];
    const dir: number[] = [];
    const tim: number[] = [];
    const attr: number[] = [];
    const labelCounts: Record<string, number> = {};

    for (const r of rows) {
      if (r.relevance_accurate !== null && r.relevance_accurate !== undefined) rel.push(Number(r.relevance_accurate));
      if (r.transmission_accurate !== null && r.transmission_accurate !== undefined) tx.push(Number(r.transmission_accurate));
      if (r.directional_aligned !== null && r.directional_aligned !== undefined) dir.push(Number(r.directional_aligned));
      if (r.timing_accurate !== null && r.timing_accurate !== undefined) tim.push(Number(r.timing_accurate));
      if (r.attribution_confidence !== null && r.attribution_confidence !== undefined) attr.push(Number(r.attribution_confidence));
      const lbl = String(r.outcome_label);
      labelCounts[lbl] = (labelCounts[lbl] ?? 0) + 1;
    }

    const tp = labelCounts.true_positive ?? 0;
    const earlyFlat = labelCounts.early_warning_flat ?? 0;
    const fp = labelCounts.false_positive ?? 0;
    const missed = labelCounts.missed_event ?? 0;

    // Early warnings with flat immediate markets (`early_warning_flat`) count as valid detections, NOT failures!
    const emittedDenom = tp + earlyFlat + fp;
    const recallDenom = tp + earlyFlat + missed;

    return {
      reviewedCount: rows.length,
      relevanceAccuracyPct: pct(rel),
      transmissionAccuracyPct: pct(tx),
      directionalAlignmentPct: pct(dir),
      timingAccuracyPct: pct(tim),
      avgAttributionConfidence:
        attr.length > 0 ? Number((attr.reduce((a, b) => a + b, 0) / attr.length).toFixed(2)) : null,
      falsePositiveRatePct: emittedDenom > 0 ? Number(((fp / emittedDenom) * 100).toFixed(1)) : null,
      missedEventRatePct: recallDenom > 0 ? Number(((missed / recallDenom) * 100).toFixed(1)) : null,
      earlyWarningFlatCount: earlyFlat,
      labelCounts,
      note: 'Early warnings with muted immediate tape (`early_warning_flat`) are preserved separately and never penalized as false positives.',
    };
  }

  /** Records LLM API call token counts, estimated USD cost, and acceptance/rejection gate status (#13). */
  public recordLlmUsage(params: {
    sweepId?: string | null;
    stage: 'stage1_multilens' | 'stage2_whole_picture' | 'other';
    model: string;
    promptTokens: number;
    outputTokens: number;
    accepted: boolean;
    rejectionReason?: string | null;
    latencyMs: number;
    recordedAt?: string;
  }): void {
    // Approximate published per-1M token USD pricing (Bedrock Nova / Claude vs Gemini)
    const isDeep = /pro|hydrogen|sonnet|opus|nova-pro/i.test(params.model);
    const inPerM = isDeep ? 1.25 : 0.15;
    const outPerM = isDeep ? 10.0 : 0.6;
    const estCost = Number(
      ((params.promptTokens / 1_000_000) * inPerM + (params.outputTokens / 1_000_000) * outPerM).toFixed(6)
    );
    this.db
      .prepare(
        `INSERT INTO llm_usage_ledger (
          usage_id, sweep_id, stage, model, prompt_tokens, output_tokens,
          estimated_cost_usd, accepted, rejection_reason, latency_ms, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `llm-${crypto.randomBytes(5).toString('hex')}`,
        params.sweepId ?? null,
        params.stage,
        params.model,
        Math.max(0, Math.round(params.promptTokens)),
        Math.max(0, Math.round(params.outputTokens)),
        estCost,
        params.accepted ? 1 : 0,
        params.rejectionReason ?? null,
        Math.max(0, Math.round(params.latencyMs)),
        params.recordedAt ?? new Date().toISOString()
      );
  }

  /** Counts LLM calls recorded today (UTC date prefix) so DAILY_LLM_CALL_CAP survives restarts. */
  public getTodayLlmCallCount(utcDateKey: string = new Date().toISOString().slice(0, 10)): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM llm_usage_ledger WHERE recorded_at LIKE ?`)
      .get(`${utcDateKey}%`) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public recordSweepMetrics(params: {
    sweepId: string;
    trigger: string;
    completedAt: string;
    durationMs: number;
    feedsOk: number;
    feedsFailed: number;
    circuitOpen: number;
    itemsIngested: number;
    itemsDeduped: number;
    interruptsFired: number;
    convenienceQueued: number;
    suppressedCount: number;
    synthesisCacheHits: number;
    synthesisCacheMisses: number;
    unconfirmedInterrupts: number;
  }): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO sweep_metrics_ledger (
          sweep_id, trigger, completed_at, duration_ms, feeds_ok, feeds_failed, circuit_open,
          items_ingested, items_deduped, interrupts_fired, convenience_queued, suppressed_count,
          synthesis_cache_hits, synthesis_cache_misses, unconfirmed_interrupts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.sweepId,
        params.trigger,
        params.completedAt,
        Math.round(params.durationMs),
        params.feedsOk,
        params.feedsFailed,
        params.circuitOpen,
        params.itemsIngested,
        params.itemsDeduped,
        params.interruptsFired,
        params.convenienceQueued,
        params.suppressedCount,
        params.synthesisCacheHits,
        params.synthesisCacheMisses,
        params.unconfirmedInterrupts
      );
  }

  /**
   * Objective benchmark scorecard strictly separating Engineering Reliability,
   * Intelligence Quality, and LLM Cost Efficiency (#13).
   */
  public getPerformanceBenchmarks(): {
    engineeringReliability: {
      totalSweepsRecorded: number;
      avgSweepDurationMs: number | null;
      sourceAvailabilityPct: number | null;
      sourcesHealthy: number;
      sourcesTotal: number;
      p50FeedLatencyMs: number | null;
      p95FeedLatencyMs: number | null;
      openCircuits: number;
      deduplicationRatePct: number | null;
    };
    intelligenceQuality: ReturnType<GuardianAngelDatabase['getIntelligenceQualitySummary']> & {
      selectionBias: ReturnType<GuardianAngelDatabase['getSelectionBiasBreakdown']>;
      candidateMissedEvents2Sigma: number;
      suppressionRatePct: number | null;
      unconfirmedInterruptsLogged: number;
    };
    costAndEfficiency: {
      totalLlmCalls: number;
      acceptedLlmCalls: number;
      rejectedByNeutralityGate: number;
      totalPromptTokens: number;
      totalOutputTokens: number;
      totalEstimatedCostUsd: number;
      costPerUsefulAssessmentUsd: number | null;
      stage2CacheHits: number;
      stage2CacheMisses: number;
      stage2CacheHitRatePct: number | null;
    };
    institutionalMemory: {
      canonicalEvents: number;
      eventDeltas: number;
      maturedOutcomes: number;
      synthesisHistoryVersions: number;
      persistedStorylineTheses: number;
      archivedIngestedItems: number;
      archivedDecisionAudits: number;
      archivedMarketSnapshots: number;
    };
  } {
    const countOf = (table: string, where = '') => {
      const row = this.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${table} ${where}`)
        .get() as { cnt: number };
      return Number(row?.cnt ?? 0);
    };

    const srcRows = this.db
      .prepare(`SELECT status, latency_ms, circuit_open_until FROM source_health WHERE enabled = 1`)
      .all() as Array<Record<string, unknown>>;
    const latencies = srcRows
      .map((r) => (r.latency_ms == null ? null : Number(r.latency_ms)))
      .filter((v): v is number => v !== null && Number.isFinite(v))
      .sort((a, b) => a - b);
    const pctLatency = (p: number) =>
      latencies.length > 0
        ? latencies[Math.min(latencies.length - 1, Math.floor((latencies.length - 1) * p))]
        : null;
    const sourcesHealthy = srcRows.filter((r) => String(r.status) === 'Live').length;
    const openCircuits = srcRows.filter((r) => String(r.status) === 'Circuit Open').length;

    const sw = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt, AVG(duration_ms) AS avg_dur,
                SUM(feeds_ok) AS f_ok, SUM(feeds_failed) AS f_fail,
                SUM(items_ingested) AS ing, SUM(items_deduped) AS dedup,
                SUM(interrupts_fired) AS intr, SUM(convenience_queued) AS conv,
                SUM(suppressed_count) AS supp,
                SUM(synthesis_cache_hits) AS ch, SUM(synthesis_cache_misses) AS cm,
                SUM(unconfirmed_interrupts) AS unconf
         FROM sweep_metrics_ledger`
      )
      .get() as Record<string, number | null>;

    const fTotal = Number(sw.f_ok ?? 0) + Number(sw.f_fail ?? 0);
    const itemsTotal = Number(sw.ing ?? 0) + Number(sw.dedup ?? 0);
    const routedTotal = Number(sw.intr ?? 0) + Number(sw.conv ?? 0) + Number(sw.supp ?? 0);
    const cacheTotal = Number(sw.ch ?? 0) + Number(sw.cm ?? 0);

    const llm = this.db
      .prepare(
        `SELECT COUNT(*) AS calls,
                SUM(CASE WHEN accepted = 1 THEN 1 ELSE 0 END) AS ok,
                SUM(CASE WHEN accepted = 0 THEN 1 ELSE 0 END) AS rej,
                SUM(prompt_tokens) AS pt,
                SUM(output_tokens) AS ot,
                SUM(estimated_cost_usd) AS cost
         FROM llm_usage_ledger`
      )
      .get() as Record<string, number | null>;

    const acceptedCalls = Number(llm.ok ?? 0);
    const totalCost = Number((llm.cost ?? 0).toFixed(6));

    return {
      engineeringReliability: {
        totalSweepsRecorded: Number(sw.cnt ?? 0),
        avgSweepDurationMs: sw.avg_dur != null ? Math.round(Number(sw.avg_dur)) : null,
        sourceAvailabilityPct:
          fTotal > 0 ? Number(((Number(sw.f_ok ?? 0) / fTotal) * 100).toFixed(1)) : null,
        sourcesHealthy,
        sourcesTotal: srcRows.length,
        p50FeedLatencyMs: pctLatency(0.5),
        p95FeedLatencyMs: pctLatency(0.95),
        openCircuits,
        deduplicationRatePct:
          itemsTotal > 0 ? Number(((Number(sw.dedup ?? 0) / itemsTotal) * 100).toFixed(1)) : null,
      },
      intelligenceQuality: {
        ...this.getIntelligenceQualitySummary(),
        selectionBias: this.getSelectionBiasBreakdown(),
        candidateMissedEvents2Sigma: this.flagPotentialMissedEvents(2.0).length,
        suppressionRatePct:
          routedTotal > 0 ? Number(((Number(sw.supp ?? 0) / routedTotal) * 100).toFixed(1)) : null,
        unconfirmedInterruptsLogged: Number(sw.unconf ?? 0),
      },
      costAndEfficiency: {
        totalLlmCalls: Number(llm.calls ?? 0),
        acceptedLlmCalls: acceptedCalls,
        rejectedByNeutralityGate: Number(llm.rej ?? 0),
        totalPromptTokens: Number(llm.pt ?? 0),
        totalOutputTokens: Number(llm.ot ?? 0),
        totalEstimatedCostUsd: totalCost,
        costPerUsefulAssessmentUsd:
          acceptedCalls > 0 ? Number((totalCost / acceptedCalls).toFixed(6)) : null,
        stage2CacheHits: Number(sw.ch ?? 0),
        stage2CacheMisses: Number(sw.cm ?? 0),
        stage2CacheHitRatePct:
          cacheTotal > 0 ? Number(((Number(sw.ch ?? 0) / cacheTotal) * 100).toFixed(1)) : null,
      },
      institutionalMemory: {
        canonicalEvents: countOf('canonical_events'),
        eventDeltas: countOf('event_deltas'),
        maturedOutcomes: countOf('archetype_outcomes', 'WHERE matured_24h = 1'),
        synthesisHistoryVersions: countOf('user_portfolio_synthesis_history'),
        persistedStorylineTheses: countOf('storyline_theses'),
        archivedIngestedItems: countOf('ingested_items_archive'),
        archivedDecisionAudits: countOf('decision_audit_archive'),
        archivedMarketSnapshots: countOf('market_snapshots_archive'),
      },
    };
  }

  /**
   * Loads complete hot + archived records required for zero-lookahead point-in-time replay (#6).
   * Unions `market_snapshots` with `market_snapshots_archive` so replay survives 90-day operational pruning.
   */
  public getPointInTimeReplayInputs(limitEvents = 500): {
    allEvents: Array<CentralPoolEvent & { firstSeenAt?: string }>;
    allSnapshots: Array<{ snapshotId: string; capturedAt: string; regimeTag: string; prices: Record<string, number> }>;
    allOutcomes: Array<{ archetypeCode: string; accessionId: string; observedAt: string; matured24h: boolean; matured72h: boolean; regimeTag: string }>;
  } {
    const events = this.getAllCanonicalEvents(limitEvents);
    const firstSeenRows = this.db
      .prepare(`SELECT accession_id, first_seen_at FROM canonical_events`)
      .all() as Array<{ accession_id: string; first_seen_at: string }>;
    const firstSeenMap = new Map(firstSeenRows.map((r) => [r.accession_id, r.first_seen_at]));
    const allEvents = events.map((e) => ({
      ...e,
      firstSeenAt: firstSeenMap.get(e.accessionCode) ?? e.timestamp,
    }));

    const snapRows = this.db
      .prepare(
        `SELECT snapshot_id, captured_at, regime_tag, prices_json FROM market_snapshots
         UNION
         SELECT snapshot_id, captured_at, regime_tag, prices_json FROM market_snapshots_archive
         ORDER BY captured_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const allSnapshots = snapRows.map((r) => {
      let prices: Record<string, number> = {};
      try {
        prices = JSON.parse(String(r.prices_json ?? '{}'));
      } catch {
        prices = {};
      }
      return {
        snapshotId: String(r.snapshot_id),
        capturedAt: String(r.captured_at),
        regimeTag: String(r.regime_tag),
        prices,
      };
    });

    const outRows = this.db
      .prepare(
        `SELECT archetype_code, accession_id, observed_at, matured_24h, matured_72h, regime_tag
         FROM archetype_outcomes`
      )
      .all() as Array<Record<string, unknown>>;
    const allOutcomes = outRows.map((r) => ({
      archetypeCode: String(r.archetype_code),
      accessionId: String(r.accession_id),
      observedAt: String(r.observed_at),
      matured24h: Number(r.matured_24h) === 1,
      matured72h: Number(r.matured_72h) === 1,
      regimeTag: String(r.regime_tag),
    }));

    return { allEvents, allSnapshots, allOutcomes };
  }

  /**
   * Separates operational retention from permanent institutional memory (#12).
   * Copies expiring rows from `ingested_items`, `decision_audit`, and `market_snapshots`
   * into permanent `*_archive` tables (plus optional cold NDJSON export) BEFORE trimming hot tables.
   * Never deletes `canonical_events`, `event_deltas`, `archetype_outcomes`, `user_dispatches`,
   * `user_portfolio_synthesis_history`, `storyline_theses`, or `intelligence_quality_reviews`.
   */
  public pruneHistoricalRecords(
    retentionDays = 90,
    archiveDir?: string
  ): {
    ingestedDeleted: number;
    auditDeleted: number;
    snapshotsDeleted: number;
    ingestedArchived: number;
    auditArchived: number;
    snapshotsArchived: number;
    exportPath: string | null;
  } {
    const safeDays = Math.max(7, Math.round(retentionDays));
    const cutoffIso = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();
    const archivedAt = new Date().toISOString();

    let exportPath: string | null = null;
    if (archiveDir) {
      const oldIngested = this.db
        .prepare('SELECT * FROM ingested_items WHERE ingested_at < ?')
        .all(cutoffIso);
      const oldAudit = this.db
        .prepare('SELECT * FROM decision_audit WHERE evaluated_at < ?')
        .all(cutoffIso);
      const oldSnaps = this.db
        .prepare('SELECT * FROM market_snapshots WHERE captured_at < ?')
        .all(cutoffIso);
      if (oldIngested.length + oldAudit.length + oldSnaps.length > 0) {
        fs.mkdirSync(archiveDir, { recursive: true });
        exportPath = path.join(
          archiveDir,
          `institutional-archive-${archivedAt.slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}.jsonl`
        );
        const lines = [
          ...oldIngested.map((r) => JSON.stringify({ table: 'ingested_items', archivedAt, row: r })),
          ...oldAudit.map((r) => JSON.stringify({ table: 'decision_audit', archivedAt, row: r })),
          ...oldSnaps.map((r) => JSON.stringify({ table: 'market_snapshots', archivedAt, row: r })),
        ];
        fs.writeFileSync(exportPath, `${lines.join('\n')}\n`, 'utf8');
      }
    }

    return this.runInTransaction(() => {
      const a1 = this.db
        .prepare(
          `INSERT OR IGNORE INTO ingested_items_archive
           (item_hash, accession_id, source_id, source_url, published_at, ingested_at, archived_at)
           SELECT item_hash, accession_id, source_id, source_url, published_at, ingested_at, ?
           FROM ingested_items WHERE ingested_at < ?`
        )
        .run(archivedAt, cutoffIso);
      const a2 = this.db
        .prepare(
          `INSERT OR IGNORE INTO decision_audit_archive
           (audit_id, sweep_id, accession_id, user_id, matched_stakes_json, delivery_lane, reason_code, evaluated_at, archived_at)
           SELECT audit_id, sweep_id, accession_id, user_id, matched_stakes_json, delivery_lane, reason_code, evaluated_at, ?
           FROM decision_audit WHERE evaluated_at < ?`
        )
        .run(archivedAt, cutoffIso);
      const a3 = this.db
        .prepare(
          `INSERT OR IGNORE INTO market_snapshots_archive
           (snapshot_id, captured_at, regime_tag, prices_json, archived_at)
           SELECT snapshot_id, captured_at, regime_tag, prices_json, ?
           FROM market_snapshots WHERE captured_at < ?`
        )
        .run(archivedAt, cutoffIso);

      const r1 = this.db
        .prepare('DELETE FROM ingested_items WHERE ingested_at < ?')
        .run(cutoffIso);
      const r2 = this.db
        .prepare('DELETE FROM decision_audit WHERE evaluated_at < ?')
        .run(cutoffIso);
      const r3 = this.db
        .prepare('DELETE FROM market_snapshots WHERE captured_at < ?')
        .run(cutoffIso);

      const ingestedArchived = Number(a1.changes ?? 0);
      const auditArchived = Number(a2.changes ?? 0);
      const snapshotsArchived = Number(a3.changes ?? 0);

      if (ingestedArchived + auditArchived + snapshotsArchived > 0) {
        this.db
          .prepare(
            `INSERT INTO institutional_archive_log
             (archive_id, archived_at, cutoff_iso, ingested_archived, audit_archived, snapshots_archived, export_path)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            `arch-${crypto.randomBytes(4).toString('hex')}`,
            archivedAt,
            cutoffIso,
            ingestedArchived,
            auditArchived,
            snapshotsArchived,
            exportPath
          );
      }

      return {
        ingestedDeleted: Number(r1.changes ?? 0),
        auditDeleted: Number(r2.changes ?? 0),
        snapshotsDeleted: Number(r3.changes ?? 0),
        ingestedArchived,
        auditArchived,
        snapshotsArchived,
        exportPath,
      };
    });
  }

  public recordDeliveryReceipts(receipts: NotifierDeliveryReceipt[], maxPerUser = 200): void {
    if (!receipts.length) return;
    const insert = this.db.prepare(`
      INSERT OR REPLACE INTO delivery_receipts
      (receipt_id, user_id, accession_id, delivery_lane, track, channel, status, timestamp, detail)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const pruneUser = this.db.prepare(`
      DELETE FROM delivery_receipts
      WHERE user_id = ?
        AND receipt_id NOT IN (
          SELECT receipt_id FROM delivery_receipts
          WHERE user_id = ?
          ORDER BY timestamp DESC
          LIMIT ?
        )
    `);
    const touchedUsers = new Set<string>();
    this.runInTransaction(() => {
      for (const r of receipts) {
        insert.run(
          r.receiptId,
          r.userId,
          r.accessionId,
          r.deliveryLane,
          r.track,
          r.channel,
          r.status,
          r.timestamp,
          r.detail
        );
        touchedUsers.add(r.userId);
      }
      for (const uid of touchedUsers) {
        pruneUser.run(uid, uid, maxPerUser);
      }
    });
  }

  public getDeliveryReceipts(userId?: string, limit = 25): NotifierDeliveryReceipt[] {
    const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
    const rows = userId
      ? (this.db
          .prepare(
            `SELECT receipt_id, user_id, accession_id, delivery_lane, track, channel, status, timestamp, detail
             FROM delivery_receipts
             WHERE user_id = ?
             ORDER BY timestamp DESC
             LIMIT ?`
          )
          .all(userId, safeLimit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            `SELECT receipt_id, user_id, accession_id, delivery_lane, track, channel, status, timestamp, detail
             FROM delivery_receipts
             ORDER BY timestamp DESC
             LIMIT ?`
          )
          .all(safeLimit) as Array<Record<string, unknown>>);

    return rows.map((row) => ({
      receiptId: String(row.receipt_id),
      userId: String(row.user_id),
      accessionId: String(row.accession_id),
      deliveryLane: String(row.delivery_lane) as DeliveryLane,
      track: String(row.track) as DispatchTrack,
      channel: String(row.channel) as NotifierDeliveryReceipt['channel'],
      status: String(row.status) as NotifierDeliveryReceipt['status'],
      timestamp: String(row.timestamp),
      detail: String(row.detail),
    }));
  }

  /**
   * Decision A — Transactional, idempotent migration reconciling historical `verification_level`
   * classifications against underlying source provenance & corroboration evidence.
   * - Preserves original headlines, summaries, `sources_json`, `corroboration_score`, and `dossier_json`
   *   (never fabricates or overwrites historical missing ingestion tape).
   * - Records previous value, corrected value, accession_id, migration version, and timestamp in
   *   `verification_level_migration_log`.
   */
  public reconcileVerificationLevelsMigration(
    migrationVersion = 'v2_verification_level_reconcile_1',
    onBeforeCommit?: () => void
  ): {
    scanned: number;
    corrected: number;
    changes: Array<{
      accessionId: string;
      previousValue: string;
      correctedValue: string;
      corroborationScore: number;
      distinctPublishers: number;
    }>;
  } {
    const migratedAt = new Date().toISOString();
    return this.runInTransaction(() => {
      const rows = this.db
        .prepare(
          `SELECT accession_id, verification_level, corroboration_score, deduplicated_count, sources_json
           FROM canonical_events`
        )
        .all() as Array<Record<string, unknown>>;

      const updateVerif = this.db.prepare(
        `UPDATE canonical_events SET verification_level = ? WHERE accession_id = ?`
      );
      const insertLog = this.db.prepare(`
        INSERT INTO verification_level_migration_log
        (migration_id, migration_version, accession_id, previous_value, corrected_value, corroboration_score, distinct_publishers, migrated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const changes: Array<{
        accessionId: string;
        previousValue: string;
        correctedValue: string;
        corroborationScore: number;
        distinctPublishers: number;
      }> = [];

      for (const row of rows) {
        const accessionId = String(row.accession_id);
        const currentLevel = String(row.verification_level ?? '');
        const storedCorrobScore = Number(row.corroboration_score ?? 0);
        const dedupCount = Number(row.deduplicated_count ?? 1);
        let sources: SourceEvidence[] = [];
        try {
          sources = JSON.parse(String(row.sources_json ?? '[]')) as SourceEvidence[];
        } catch {
          continue;
        }
        if (!Array.isArray(sources) || sources.length === 0) continue;

        const computed = calculateCorroborationScore(sources, dedupCount);
        const expectedLevel = deriveVerificationLevel(computed);
        if (currentLevel !== expectedLevel) {
          updateVerif.run(expectedLevel, accessionId);
          insertLog.run(
            `vmig-${crypto.randomBytes(6).toString('hex')}`,
            migrationVersion,
            accessionId,
            currentLevel,
            expectedLevel,
            storedCorrobScore,
            computed.distinctPublishers,
            migratedAt
          );
          changes.push({
            accessionId,
            previousValue: currentLevel,
            correctedValue: expectedLevel,
            corroborationScore: storedCorrobScore,
            distinctPublishers: computed.distinctPublishers,
          });
        }
      }

      if (onBeforeCommit) onBeforeCommit();

      return {
        scanned: rows.length,
        corrected: changes.length,
        changes,
      };
    });
  }

  public getVerificationMigrationLogs(limit = 100): Array<{
    migrationId: string;
    migrationVersion: string;
    accessionId: string;
    previousValue: string;
    correctedValue: string;
    corroborationScore: number;
    distinctPublishers: number;
    migratedAt: string;
  }> {
    const safeLimit = Math.max(1, Math.min(500, Math.round(limit)));
    const rows = this.db
      .prepare(
        `SELECT migration_id, migration_version, accession_id, previous_value, corrected_value, corroboration_score, distinct_publishers, migrated_at
         FROM verification_level_migration_log
         ORDER BY migrated_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      migrationId: String(r.migration_id),
      migrationVersion: String(r.migration_version),
      accessionId: String(r.accession_id),
      previousValue: String(r.previous_value),
      correctedValue: String(r.corrected_value),
      corroborationScore: Number(r.corroboration_score ?? 0),
      distinctPublishers: Number(r.distinct_publishers ?? 0),
      migratedAt: String(r.migrated_at),
    }));
  }

  /**
   * Returns a set of `accessionId::targetSector` keys already logged as `RIPPLE_ALERT_GENERATED`
   * for a user so repeated 15-minute sweeps do not flood decision_audit and bury dispatch records.
   */
  public getRecordedRippleAuditKeys(userId: string): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT accession_id, matched_stakes_json
         FROM decision_audit
         WHERE user_id = ? AND reason_code = 'RIPPLE_ALERT_GENERATED'`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const keys = new Set<string>();
    for (const r of rows) {
      const acc = String(r.accession_id ?? '');
      try {
        const stakes = JSON.parse(String(r.matched_stakes_json ?? '[]')) as string[];
        const target = stakes[0] ?? '';
        if (acc && target) keys.add(`${acc}::${target}`);
      } catch {
        // Ignore malformed row
      }
    }
    return keys;
  }

  public getRecordedOpportunityAuditKeys(userId: string): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT matched_stakes_json
         FROM decision_audit
         WHERE user_id = ? AND reason_code = 'OPPORTUNITY_ALERT_GENERATED'`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const keys = new Set<string>();
    for (const r of rows) {
      try {
        const stakes = JSON.parse(String(r.matched_stakes_json ?? '[]')) as string[];
        const sector = stakes[0] ?? '';
        const oppType = stakes[1] ?? '';
        if (sector && oppType) keys.add(`${sector}::${oppType}`);
      } catch {
        // Ignore malformed row
      }
    }
    return keys;
  }

  public exportAllDatabaseData(): {
    exportedAt: string;
    tableCount: number;
    totalRows: number;
    tableCounts: Record<string, number>;
    tables: Record<
      string,
      {
        rowCount: number;
        columns: string[];
        rows: Array<Record<string, unknown>>;
      }
    >;
  } {
    const tableListRows = this.db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name ASC`
      )
      .all() as Array<{ name: string }>;

    const tableCounts: Record<string, number> = {};
    const tables: Record<
      string,
      {
        rowCount: number;
        columns: string[];
        rows: Array<Record<string, unknown>>;
      }
    > = {};
    let totalRows = 0;

    for (const { name } of tableListRows) {
      if (!/^[a-zA-Z0-9_]+$/.test(name)) continue;

      const pragmaRows = this.db
        .prepare(`PRAGMA table_info("${name}")`)
        .all() as Array<{ name: string }>;

      const rawColumns = pragmaRows.map((c) => String(c.name));
      const columns =
        name === 'user_profiles'
          ? [...rawColumns.filter((c) => c !== 'user_token'), 'has_user_token']
          : rawColumns;

      const rawRows = this.db
        .prepare(`SELECT * FROM "${name}"`)
        .all() as Array<Record<string, unknown>>;

      const rows = rawRows.map((row) => {
        const mapped: Record<string, unknown> = {};
        for (const col of rawColumns) {
          if (name === 'user_profiles' && col === 'user_token') {
            mapped.has_user_token = Boolean(row.user_token);
            continue;
          }
          const val = row[col];
          if (typeof val === 'string' && col.endsWith('_json')) {
            try {
              mapped[col] = JSON.parse(val);
            } catch {
              mapped[col] = val;
            }
          } else {
            mapped[col] = val;
          }
        }
        return mapped;
      });

      tableCounts[name] = rows.length;
      totalRows += rows.length;
      tables[name] = {
        rowCount: rows.length,
        columns,
        rows,
      };
    }

    return {
      exportedAt: new Date().toISOString(),
      tableCount: Object.keys(tables).length,
      totalRows,
      tableCounts,
      tables,
    };
  }

  public close(): void {
    this.db.close();
  }
}
