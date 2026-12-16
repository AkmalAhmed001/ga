/**
 * Guardian Angel — Daily POC Log Review & Rule-Tuning Audit (`npm run audit:daily`)
 *
 * Implements the 3-check daily operational review directly against durable SQLite (DB_PATH)
 * and structured sweep logs (LOG_PATH):
 *   Check 1 — Source & Quota Health (live/degraded/circuit-open + recent sweeps)
 *   Check 2 — Missed or Over-Triggered Alerts (high-severity suppressed vs. prompt_interrupt)
 *   Check 3 — 3-User POC Scoreboard (Timeliness, Relevance, Restraint & Non-Advisory Check)
 */
import 'dotenv/config';
import fs from 'node:fs';
import { GuardianAngelDatabase } from '../src/server/db';
import { validateReportCompliance } from '../src/intelligence/engine';
import { SweepTelemetryLog } from '../src/intelligence/types';

function readRecentSweepLogs(logPath: string | undefined, maxLines = 24): SweepTelemetryLog[] {
  if (!logPath || !fs.existsSync(logPath)) return [];
  try {
    const raw = fs.readFileSync(logPath, 'utf-8').trim();
    if (!raw) return [];
    const lines = raw.split('\n').slice(-maxLines);
    const parsed: SweepTelemetryLog[] = [];
    for (const line of lines) {
      try {
        parsed.push(JSON.parse(line) as SweepTelemetryLog);
      } catch {
        // Ignore malformed line
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

function runDailyAudit(): void {
  const db = new GuardianAngelDatabase();
  try {
    const counts = db.getTableCounts();
    const sources = db.getSourceHealthList();
    const events = db.getAllCanonicalEvents(100);
    const profiles = db.getAllUserProfiles();
    const audits = db.getDecisionAuditLogs(undefined, 200);
    const recentSweeps = readRecentSweepLogs(process.env.LOG_PATH?.trim());

    const eventsByAccession = new Map(events.map((e) => [e.accessionCode, e]));

    // Check 1 — Source & Quota Health
    const liveSources = sources.filter((s) => s.status === 'Live').length;
    const circuitOpen = sources.filter((s) => s.status === 'Circuit Open');
    const degraded = sources.filter((s) => s.status === 'Degraded' || s.status === 'Quota Limited');
    const gemini = sources.find((s) => s.id === 'gemini-ai');

    // Check 2 — Missed (high-severity suppressed) vs. Over-Triggered (prompt_interrupt)
    const highSeveritySuppressed = audits
      .filter((a) => a.deliveryLane === 'suppressed')
      .map((a) => ({
        userId: a.userId,
        accessionId: a.accessionId,
        reasonCode: a.reasonCode,
        severity: eventsByAccession.get(a.accessionId)?.globalSignificance ?? 0,
        headline: eventsByAccession.get(a.accessionId)?.headline ?? '(archived)',
      }))
      .filter((item) => item.severity >= 80)
      .slice(0, 10);

    const promptInterruptAudits = audits
      .filter((a) => a.deliveryLane === 'prompt_interrupt')
      .map((a) => ({
        userId: a.userId,
        accessionId: a.accessionId,
        reasonCode: a.reasonCode,
        severity: eventsByAccession.get(a.accessionId)?.globalSignificance ?? 0,
        headline: eventsByAccession.get(a.accessionId)?.headline ?? '(archived)',
      }))
      .slice(0, 10);

    // Check 3 — 3-User POC Scoreboard + Non-Advisory Compliance Audit
    let complianceViolations = 0;
    for (const ev of events) {
      const check = validateReportCompliance(ev.sections);
      if (!check.valid) complianceViolations += 1;
    }

    const scoreboard = profiles.map((p) => {
      const dispatches = Array.from(db.getUserDispatchesMap(p.id).values());
      const userAudits = audits.filter((a) => a.userId === p.id);
      const interrupts = dispatches.filter((d) => d.deliveryLane === 'prompt_interrupt').length;
      const convenience = dispatches.filter((d) => d.deliveryLane === 'at_convenience').length;
      const blindSpots = dispatches.filter((d) => d.track === 'blind_spot').length;
      const escalations = dispatches.filter((d) => d.alertCount > 1).length;
      const cooldownSuppressed = userAudits.filter((a) => a.reasonCode === 'COOLDOWN_ACTIVE').length;
      const noiseHeld = userAudits.filter((a) => a.reasonCode === 'BELOW_SEVERITY_THRESHOLD').length;

      return {
        userId: p.id,
        label: p.shortLabel ?? p.displayName ?? p.id,
        dailyCeiling: p.dailyReportCap,
        dispatchesTotal: dispatches.length,
        promptInterrupts: interrupts,
        atConvenience: convenience,
        blindSpots,
        materialEscalations: escalations,
        cooldownSuppressed,
        noiseHeld,
      };
    });

    const report = {
      generatedAt: new Date().toISOString(),
      dbPath: db.dbPath,
      tableCounts: counts,
      check1_sourceAndQuotaHealth: {
        sourcesLive: liveSources,
        sourcesTotal: sources.length,
        circuitOpen: circuitOpen.map((s) => ({
          id: s.id,
          failures: s.consecutiveFailures,
          openUntil: s.circuitOpenUntil,
          lastError: s.lastError,
        })),
        degradedOrQuotaLimited: degraded.map((s) => ({
          id: s.id,
          status: s.status,
          lastError: s.lastError,
        })),
        geminiStatus: gemini?.status ?? 'Unknown',
        recentSweepCount: recentSweeps.length,
      },
      check2_alertCalibration: {
        highSeveritySuppressedCount: highSeveritySuppressed.length,
        highSeveritySuppressed,
        promptInterruptCount: promptInterruptAudits.length,
        promptInterrupts: promptInterruptAudits,
      },
      check3_pocScoreboard: {
        nonAdvisoryComplianceViolations: complianceViolations,
        personas: scoreboard,
      },
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
}

runDailyAudit();
