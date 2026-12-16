import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CentralPoolEvent,
  IntelligenceDomain,
  UserPriority,
  UserProfile,
} from '../intelligence/types';
import { evaluateDistributionPolicy } from '../intelligence/engine';

interface PrioritiesViewProps {
  profile: UserProfile;
  profiles: UserProfile[];
  onSelectProfile: (userId: string) => void;
  poolEvents: CentralPoolEvent[];
  onSaveProfile: (updated: UserProfile) => Promise<void> | void;
}

const DOMAIN_OPTIONS: IntelligenceDomain[] = [
  IntelligenceDomain.FINANCIAL_MARKETS,
  IntelligenceDomain.GLOBAL_ECONOMICS,
  IntelligenceDomain.GEOPOLITICS,
];

const DAILY_CAP_OPTIONS: Array<2 | 3 | 4 | 5> = [2, 3, 4, 5];

const TIMEZONE_OPTIONS = [
  'Asia/Karachi',
  'America/New_York',
  'Europe/London',
  'Europe/Zurich',
  'Asia/Singapore',
  'UTC',
];

export function PrioritiesView({
  profile,
  profiles,
  onSelectProfile,
  poolEvents,
  onSaveProfile,
}: PrioritiesViewProps) {
  const [draftPriorities, setDraftPriorities] = useState<
    [UserPriority, UserPriority, UserPriority]
  >(profile.priorities);
  const [keywordInputs, setKeywordInputs] = useState<[string, string, string]>([
    profile.priorities[0].keywords.join(', '),
    profile.priorities[1].keywords.join(', '),
    profile.priorities[2].keywords.join(', '),
  ]);
  const [dailyCap, setDailyCap] = useState<2 | 3 | 4 | 5>(profile.dailyReportCap);
  const [blindSpotAllowance, setBlindSpotAllowance] = useState<0 | 1>(
    profile.blindSpotAllowance ?? 1
  );
  const [convenienceWindow, setConvenienceWindow] = useState<string>(
    profile.convenienceWindow ?? '08:00'
  );
  const [timezone, setTimezone] = useState<string>(profile.timezone ?? 'Asia/Karachi');
  const [allowCriticalOverride, setAllowCriticalOverride] = useState<boolean>(
    profile.allowCriticalOverride
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Sync draft editor cleanly whenever the active isolated SQLite user profile changes
  useEffect(() => {
    setDraftPriorities(profile.priorities);
    setKeywordInputs([
      profile.priorities[0].keywords.join(', '),
      profile.priorities[1].keywords.join(', '),
      profile.priorities[2].keywords.join(', '),
    ]);
    setDailyCap(profile.dailyReportCap);
    setBlindSpotAllowance(profile.blindSpotAllowance ?? 1);
    setConvenienceWindow(profile.convenienceWindow ?? '08:00');
    setTimezone(profile.timezone ?? 'Asia/Karachi');
    setAllowCriticalOverride(profile.allowCriticalOverride);
    setError(null);
    setSavedNotice(null);
  }, [profile]);

  const buildDraftProfile = (): UserProfile => {
    const cleaned = draftPriorities.map((p, idx) => ({
      ...p,
      focusTitle: p.focusTitle.trim(),
      exposureContext: p.exposureContext.trim(),
      keywords: keywordInputs[idx]
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length >= 2),
    })) as [UserPriority, UserPriority, UserPriority];

    return {
      ...profile,
      initialized: true,
      priorities: cleaned,
      dailyReportCap: dailyCap,
      blindSpotAllowance,
      convenienceWindow,
      timezone,
      allowCriticalOverride,
      updatedAt: new Date().toISOString(),
    };
  };

  // Live preview of how the Central Intelligence Pool matches the draft configuration
  const previewDistribution = useMemo(() => {
    return evaluateDistributionPolicy(poolEvents, buildDraftProfile());
  }, [
    poolEvents,
    draftPriorities,
    keywordInputs,
    dailyCap,
    blindSpotAllowance,
    convenienceWindow,
    timezone,
    allowCriticalOverride,
  ]);

  const updatePriority = (index: 0 | 1 | 2, patch: Partial<UserPriority>) => {
    setDraftPriorities((prev) => {
      const next = [...prev] as [UserPriority, UserPriority, UserPriority];
      next[index] = { ...next[index], ...patch };
      return next;
    });
    if (error) setError(null);
    if (savedNotice) setSavedNotice(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    for (let i = 0; i < 3; i += 1) {
      const idx = i as 0 | 1 | 2;
      if (!draftPriorities[idx].focusTitle.trim()) {
        setError(`Priority 0${idx + 1} must specify a focus title.`);
        return;
      }
      if (!draftPriorities[idx].exposureContext.trim()) {
        setError(`Priority 0${idx + 1} must include personal relevance context.`);
        return;
      }
    }

    const updated = buildDraftProfile();
    setIsSaving(true);
    try {
      await onSaveProfile(updated);
      setSavedNotice(
        `Saved ${updated.displayName ?? updated.id} to SQLite vault. Re-evaluated ${poolEvents.length} Central Bible records (${previewDistribution.promptInterrupts.length} Prompt Interrupt · ${previewDistribution.atConvenienceDispatches.length} At Convenience within ${dailyCap}/day cap).`
      );
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to persist profile update to SQLite server. Please retry.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-8">
      {profiles.length > 1 && (
        <div className="mb-6 pb-4 border-b border-[#E2DDD5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-mono text-[#78716C] uppercase tracking-wide">
              Editing SQLite Profile
            </span>
            <div
              role="tablist"
              aria-label="Select profile to configure"
              className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5]"
            >
              {profiles.map((prof) => {
                const isSelected = prof.id === profile.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectProfile(prof.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#181715] shadow-xs'
                        : 'text-[#57534E] hover:text-[#181715]'
                    }`}
                  >
                    {prof.shortLabel ?? prof.displayName ?? prof.id}
                  </button>
                );
              })}
            </div>
          </div>
          <span className="text-xs font-mono text-[#78716C]">ID: {profile.id}</span>
        </div>
      )}

      <section className="border-b border-[#DDD7CD] pb-6 mb-8">
        <p className="text-xs font-mono text-[#57534E] tracking-wide mb-2">
          Phase 01 &amp; 06 · Isolated Personal Stake Vault
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715]">
          {profile.displayName ?? 'Monitoring Priorities'}
        </h1>
        <p className="text-sm text-[#57534E] mt-2 max-w-2xl leading-relaxed">
          Configure the three sheltered stakes, delivery convenience window, and blind-spot
          allowance for this isolated profile. Changes persist directly to SQLite without touching
          the shared Central Bible.
        </p>
      </section>

      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {([0, 1, 2] as const).map((idx) => {
            const p = draftPriorities[idx];
            return (
              <section
                key={p.slot}
                aria-labelledby={`priority-card-${p.slot}`}
                className="bg-white border border-[#E2DDD5] rounded-md p-6 flex flex-col gap-5"
              >
                <div className="flex items-baseline justify-between border-b border-[#EFECE5] pb-3">
                  <h2
                    id={`priority-card-${p.slot}`}
                    className="font-editorial text-xl font-medium text-[#181715]"
                  >
                    0{p.slot}. Sheltered Stake
                  </h2>
                  <span className="text-xs font-mono text-[#78716C] tabular-nums">
                    Slot {p.slot} / 3
                  </span>
                </div>

                <div>
                  <label
                    htmlFor={`pref-domain-${p.slot}`}
                    className="block text-xs font-medium text-[#44403C] mb-1.5"
                  >
                    Domain
                  </label>
                  <select
                    id={`pref-domain-${p.slot}`}
                    value={p.domain}
                    onChange={(e) =>
                      updatePriority(idx, { domain: e.target.value as IntelligenceDomain })
                    }
                    className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-2.5 py-2 text-[13px] text-[#181715] focus:border-[#1B3B6F]"
                  >
                    {DOMAIN_OPTIONS.map((domain) => (
                      <option key={domain} value={domain}>
                        {domain}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`pref-focus-${p.slot}`}
                    className="block text-xs font-medium text-[#44403C] mb-1.5"
                  >
                    Focus Topic
                  </label>
                  <input
                    id={`pref-focus-${p.slot}`}
                    type="text"
                    value={p.focusTitle}
                    onChange={(e) => updatePriority(idx, { focusTitle: e.target.value })}
                    className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2.5 text-sm text-[#181715] focus:border-[#1B3B6F]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`pref-keywords-${p.slot}`}
                    className="block text-xs font-medium text-[#44403C] mb-1.5"
                  >
                    Entities, Corridors &amp; Watch Terms (comma-separated)
                  </label>
                  <textarea
                    id={`pref-keywords-${p.slot}`}
                    rows={3}
                    value={keywordInputs[idx]}
                    onChange={(e) => {
                      const next = [...keywordInputs] as [string, string, string];
                      next[idx] = e.target.value;
                      setKeywordInputs(next);
                      if (savedNotice) setSavedNotice(null);
                    }}
                    className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2 text-xs font-mono text-[#181715] focus:border-[#1B3B6F] leading-relaxed resize-y"
                  />
                </div>

                <div className="mt-auto">
                  <label
                    htmlFor={`pref-context-${p.slot}`}
                    className="block text-xs font-medium text-[#44403C] mb-1.5"
                  >
                    Exposure / Context Note
                  </label>
                  <textarea
                    id={`pref-context-${p.slot}`}
                    rows={4}
                    value={p.exposureContext}
                    onChange={(e) => updatePriority(idx, { exposureContext: e.target.value })}
                    className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2 text-sm text-[#181715] focus:border-[#1B3B6F] leading-relaxed resize-y"
                  />
                </div>
              </section>
            );
          })}
        </div>

        {/* Two-Speed Delivery & Reporting Policy Bar */}
        <section className="bg-white border border-[#E2DDD5] rounded-md p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-4">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#181715]">
                Two-Speed Delivery &amp; Anti-Fatigue Policy
              </h2>
              <p className="text-xs text-[#57534E] mt-1">
                Hard daily ceiling of 2–5 reports, max 1/day cross-domain Blind Spot, and Prompt
                Interrupt escalation strictly reserved for severity &ge; 90.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="Daily report cap"
                className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5]"
              >
                {DAILY_CAP_OPTIONS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => {
                      setDailyCap(cap);
                      setSavedNotice(null);
                    }}
                    aria-pressed={dailyCap === cap}
                    className={`px-3 py-1.5 text-xs font-mono tabular-nums rounded transition-colors cursor-pointer ${
                      dailyCap === cap
                        ? 'bg-white text-[#181715] font-semibold shadow-xs'
                        : 'text-[#57534E] hover:text-[#181715]'
                    }`}
                  >
                    Max {cap}/day
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="convenience-window" className="text-[#44403C] font-medium">
                  Digest Window
                </label>
                <input
                  id="convenience-window"
                  type="time"
                  value={convenienceWindow}
                  onChange={(e) => {
                    setConvenienceWindow(e.target.value);
                    setSavedNotice(null);
                  }}
                  className="bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#181715]"
                />
                <select
                  aria-label="Timezone"
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value);
                    setSavedNotice(null);
                  }}
                  className="bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#181715]"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2.5 text-sm text-[#292524] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCriticalOverride}
                  onChange={(e) => {
                    setAllowCriticalOverride(e.target.checked);
                    setSavedNotice(null);
                  }}
                  className="w-4 h-4 rounded border-[#D6D0C6] accent-[#1B3B6F]"
                />
                <span>Allow immediate Prompt Interrupts (severity &ge; 90)</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-[#292524] cursor-pointer">
                <input
                  type="checkbox"
                  checked={blindSpotAllowance === 1}
                  onChange={(e) => {
                    setBlindSpotAllowance(e.target.checked ? 1 : 0);
                    setSavedNotice(null);
                  }}
                  className="w-4 h-4 rounded border-[#D6D0C6] accent-[#1B3B6F]"
                />
                <span>Allow 1/day Cross-Domain Blind Spot alert</span>
              </label>
            </div>

            <p className="text-xs font-mono text-[#57534E] tabular-nums">
              Live SQLite preview: {previewDistribution.promptInterrupts.length} Prompt Interrupt ·{' '}
              {previewDistribution.atConvenienceDispatches.length} At Convenience ·{' '}
              {previewDistribution.consolidatedCount} consolidated · {previewDistribution.heldCount}{' '}
              held
            </p>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-3 text-sm font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-center"
          >
            {isSaving ? 'Saving…' : 'Save Stake Profile'}
          </button>
        </section>

        {error && (
          <div
            role="alert"
            className="border border-[#9B1C1C]/30 bg-[#FEF2F2] text-[#7F1D1D] px-4 py-3 rounded-md text-sm"
          >
            {error}
          </div>
        )}

        {savedNotice && (
          <div
            role="status"
            className="border border-[#1D5B3F]/30 bg-white text-[#181715] px-4 py-3 rounded-md text-sm"
          >
            {savedNotice}
          </div>
        )}
      </form>
    </div>
  );
}
