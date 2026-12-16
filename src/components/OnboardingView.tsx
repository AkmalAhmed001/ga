import { FormEvent, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  IntelligenceDomain,
  UserPriority,
  UserProfile,
} from '../intelligence/types';

interface OnboardingViewProps {
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile) => void;
}

const DOMAIN_OPTIONS: IntelligenceDomain[] = [
  IntelligenceDomain.FINANCIAL_MARKETS,
  IntelligenceDomain.GLOBAL_ECONOMICS,
  IntelligenceDomain.GEOPOLITICS,
];

const DAILY_CAP_OPTIONS: Array<2 | 3 | 4 | 5> = [2, 3, 4, 5];

export function OnboardingView({ initialProfile, onComplete }: OnboardingViewProps) {
  const [priorities, setPriorities] = useState<[UserPriority, UserPriority, UserPriority]>(
    initialProfile.priorities
  );
  const [keywordInputs, setKeywordInputs] = useState<[string, string, string]>([
    initialProfile.priorities[0].keywords.join(', '),
    initialProfile.priorities[1].keywords.join(', '),
    initialProfile.priorities[2].keywords.join(', '),
  ]);
  const [dailyCap, setDailyCap] = useState<2 | 3 | 4 | 5>(initialProfile.dailyReportCap);
  const [allowCriticalOverride, setAllowCriticalOverride] = useState<boolean>(
    initialProfile.allowCriticalOverride
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const updatePriority = (index: 0 | 1 | 2, patch: Partial<UserPriority>) => {
    setPriorities((prev) => {
      const next = [...prev] as [UserPriority, UserPriority, UserPriority];
      next[index] = { ...next[index], ...patch };
      return next;
    });
    if (validationError) setValidationError(null);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    for (let i = 0; i < 3; i += 1) {
      const idx = i as 0 | 1 | 2;
      if (!priorities[idx].focusTitle.trim()) {
        setValidationError(`Priority 0${idx + 1} requires a specific focus topic before monitoring can begin.`);
        return;
      }
      if (!priorities[idx].exposureContext.trim()) {
        setValidationError(`Priority 0${idx + 1} requires brief context explaining what is being monitored.`);
        return;
      }
    }

    const finalizedPriorities = priorities.map((p, idx) => ({
      ...p,
      focusTitle: p.focusTitle.trim(),
      exposureContext: p.exposureContext.trim(),
      keywords: keywordInputs[idx]
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length >= 2),
    })) as [UserPriority, UserPriority, UserPriority];

    onComplete({
      ...initialProfile,
      initialized: true,
      priorities: finalizedPriorities,
      dailyReportCap: dailyCap,
      allowCriticalOverride,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#181715]">
      <header className="border-b border-[#E2DDD5] bg-[#F8F6F1]">
        <div className="max-w-[1200px] mx-auto px-6 sm:px-10 h-16 flex items-center justify-between gap-8">
          <span className="font-editorial text-xl font-semibold tracking-tight text-[#181715] whitespace-nowrap shrink-0">
            Guardian Angel
          </span>
          <span className="text-xs font-mono text-[#57534E] whitespace-nowrap shrink-0">
            Phase 01 · Priority Calibration
          </span>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-6 sm:px-10 py-8 lg:py-9">
        <div className="max-w-3xl mb-7">
          <p className="text-xs font-mono text-[#57534E] tracking-wide mb-2">
            Personal Financial &amp; Geopolitical Intelligence System
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715] leading-[1.12] mb-3">
            Establish your three monitoring priorities.
          </h1>
          <p className="text-sm sm:text-[15px] text-[#44403C] leading-relaxed max-w-2xl">
            The world moves. Guardian Angel watches continuously across financial markets, global
            economics, and geopolitics—delivering verified, objective briefings strictly limited to{' '}
            <span className="font-mono tabular-nums text-[#181715]">2–5</span> reports per day.
            No conversations. No opinions. No recommendations.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {([0, 1, 2] as const).map((idx) => {
              const priority = priorities[idx];
              return (
                <section
                  key={priority.slot}
                  aria-labelledby={`onboarding-priority-${priority.slot}`}
                  className="bg-white border border-[#E2DDD5] rounded-md p-5 flex flex-col gap-3.5"
                >
                  <div className="flex items-baseline justify-between border-b border-[#EDE9E1] pb-2.5">
                    <h2
                      id={`onboarding-priority-${priority.slot}`}
                      className="font-editorial text-lg font-medium text-[#181715]"
                    >
                      0{priority.slot}. Primary Priority
                    </h2>
                    <span className="text-xs font-mono text-[#78716C] tabular-nums">
                      Slot {priority.slot} / 3
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor={`onboard-domain-${priority.slot}`}
                      className="block text-xs font-medium text-[#44403C] mb-1"
                    >
                      Monitoring Domain
                    </label>
                    <select
                      id={`onboard-domain-${priority.slot}`}
                      value={priority.domain}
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
                      htmlFor={`onboard-focus-${priority.slot}`}
                      className="block text-xs font-medium text-[#44403C] mb-1"
                    >
                      Specific Focus
                    </label>
                    <input
                      id={`onboard-focus-${priority.slot}`}
                      type="text"
                      value={priority.focusTitle}
                      onChange={(e) => updatePriority(idx, { focusTitle: e.target.value })}
                      placeholder="e.g., Sovereign Bond Yields & Central Banks"
                      className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2 text-sm text-[#181715] placeholder:text-[#A8A29E] focus:border-[#1B3B6F]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`onboard-keywords-${priority.slot}`}
                      className="block text-xs font-medium text-[#44403C] mb-1"
                    >
                      Tracked Terms (comma-separated)
                    </label>
                    <input
                      id={`onboard-keywords-${priority.slot}`}
                      type="text"
                      value={keywordInputs[idx]}
                      onChange={(e) => {
                        const next = [...keywordInputs] as [string, string, string];
                        next[idx] = e.target.value;
                        setKeywordInputs(next);
                      }}
                      placeholder="rates, inflation, treasury, yen"
                      className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2 text-xs font-mono text-[#181715] placeholder:text-[#A8A29E] focus:border-[#1B3B6F]"
                    />
                  </div>

                  <div className="mt-auto">
                    <label
                      htmlFor={`onboard-context-${priority.slot}`}
                      className="block text-xs font-medium text-[#44403C] mb-1"
                    >
                      Personal Relevance Context
                    </label>
                    <textarea
                      id={`onboard-context-${priority.slot}`}
                      rows={2}
                      value={priority.exposureContext}
                      onChange={(e) => updatePriority(idx, { exposureContext: e.target.value })}
                      placeholder="Describe the exposure or question this priority informs..."
                      className="w-full bg-[#FAF9F6] border border-[#D6D0C6] rounded-md px-3 py-2 text-sm text-[#181715] placeholder:text-[#A8A29E] focus:border-[#1B3B6F] resize-none"
                    />
                  </div>
                </section>
              );
            })}
          </div>

          <div className="bg-white border border-[#E2DDD5] rounded-md p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#181715]">
                  Daily Report Ceiling (Strict Policy: 2–5 Reports)
                </p>
                <p className="text-xs text-[#57534E] mt-1">
                  If nothing material occurs, fewer reports—or zero—are issued. Related events are
                  consolidated automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <div
                  role="group"
                  aria-label="Maximum daily reports"
                  className="inline-flex items-center p-1 bg-[#F2EFE9] rounded-md border border-[#E2DDD5]"
                >
                  {DAILY_CAP_OPTIONS.map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => setDailyCap(cap)}
                      aria-pressed={dailyCap === cap}
                      className={`px-3.5 py-1.5 text-xs font-mono tabular-nums rounded transition-colors cursor-pointer ${
                        dailyCap === cap
                          ? 'bg-white text-[#181715] font-semibold shadow-xs'
                          : 'text-[#57534E] hover:text-[#181715]'
                      }`}
                    >
                      Max {cap} / day
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2.5 text-sm text-[#292524] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowCriticalOverride}
                    onChange={(e) => setAllowCriticalOverride(e.target.checked)}
                    className="w-4 h-4 rounded border-[#D6D0C6] accent-[#1B3B6F]"
                  />
                  <span>Permit immediate alerts for exceptional global events</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
              <button
                type="submit"
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Activate Monitoring</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="text-xs text-[#78716C]">
                Stored locally, isolated from the shared Central Pool.
              </span>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="border border-[#9B1C1C]/30 bg-[#FEF2F2] text-[#7F1D1D] px-4 py-3 rounded-md text-sm"
            >
              {validationError}
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
