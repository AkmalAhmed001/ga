import { RefreshCw } from 'lucide-react';
import {
  SchedulerState,
  SourceHealthStatus,
  SourceProviderStatus,
} from '../intelligence/types';

interface SourceHealthInspectorProps {
  sources: SourceProviderStatus[];
  scheduler: SchedulerState | null;
  pollingSourceId: string | null;
  onPollSource: (sourceId: string) => void;
  onUpdateScheduler: (patch: { enabled?: boolean; intervalMinutes?: number }) => void;
}

const INTERVAL_OPTIONS = [5, 15, 30, 60];

function statusTextClass(status: SourceHealthStatus): string {
  switch (status) {
    case 'Live':
      return 'text-[#1D5B3F] font-medium';
    case 'Quota Limited':
      return 'text-[#9A5B13] font-medium';
    case 'Circuit Open':
      return 'text-[#9B1C1C] font-semibold';
    case 'Degraded':
      return 'text-[#9B1C1C] font-medium';
    default:
      return 'text-[#78716C]';
  }
}

function formatUtc(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toISOString().slice(11, 16)} UTC`;
}

export function SourceHealthInspector({
  sources,
  scheduler,
  pollingSourceId,
  onPollSource,
  onUpdateScheduler,
}: SourceHealthInspectorProps) {
  const liveCount = sources.filter((s) => s.status === 'Live').length;
  const circuitOpenCount = sources.filter((s) => s.status === 'Circuit Open').length;

  return (
    <div className="space-y-6">
      {/* Autonomous Background Polling Governance Bar */}
      <section
        aria-label="Autonomous polling schedule"
        className="bg-white border border-[#E2DDD5] rounded-md p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <h2 className="font-editorial text-lg font-medium text-[#181715]">
              Autonomous Background Polling
            </h2>
            <span className="text-xs font-mono text-[#57534E] tabular-nums">
              {liveCount} of {sources.length} feeds live
              {circuitOpenCount > 0 ? ` · ${circuitOpenCount} circuit open` : ''}
            </span>
          </div>
          <p className="text-xs text-[#57534E]">
            {scheduler?.enabled
              ? `Active · Last sweep ${formatUtc(scheduler.lastRunAt)} · Next automatic poll ${formatUtc(scheduler.nextRunAt)}`
              : `Paused · Last sweep ${formatUtc(scheduler?.lastRunAt ?? null)} · Manual sweeps remain available`}
          </p>
          {scheduler?.lastSummary?.note && (
            <p className="text-xs text-[#78716C] pt-0.5">{scheduler.lastSummary.note}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="Polling interval"
            className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#E2DDD5]"
          >
            {INTERVAL_OPTIONS.map((mins) => {
              const active = (scheduler?.intervalMinutes ?? 15) === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onUpdateScheduler({ intervalMinutes: mins })}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded cursor-pointer ${
                    active
                      ? 'bg-white text-[#181715] font-semibold shadow-xs'
                      : 'text-[#57534E] hover:text-[#181715]'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onUpdateScheduler({ enabled: !(scheduler?.enabled ?? true) })}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#D6D0C6] bg-[#FAF9F6] hover:bg-white text-[#181715] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {scheduler?.enabled ? 'Pause Auto-Poll' : 'Resume Auto-Poll'}
          </button>
        </div>
      </section>

      {/* Multi-Source Provider Health Table */}
      <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2DDD5] bg-[#FAF9F6] text-[11px] font-mono text-[#57534E]">
                <th className="py-3 px-4 font-medium">Source Provider</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Category &amp; Tier</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Latency</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Items</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Last Sync</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-sm">
              {sources.map((src) => {
                const isThisPolling = pollingSourceId === src.id;
                const failures = src.consecutiveFailures ?? 0;
                return (
                  <tr key={src.id} className="hover:bg-[#FAF9F6]">
                    <td className="py-3.5 px-4 min-w-[240px]">
                      <div className="font-medium text-[#181715]">{src.name}</div>
                      {src.status === 'Circuit Open' && src.circuitOpenUntil ? (
                        <div className="text-xs text-[#9B1C1C] mt-0.5 max-w-md font-mono tabular-nums">
                          Backoff until {formatUtc(src.circuitOpenUntil)} · {failures} consecutive
                          failures
                        </div>
                      ) : src.lastError ? (
                        <div className="text-xs text-[#9A5B13] mt-0.5 max-w-md">
                          {src.lastError}
                        </div>
                      ) : (
                        <div className="text-xs text-[#78716C] mt-0.5">{src.domain}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#44403C] whitespace-nowrap">
                      {src.category} · {src.authorityTier}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span className={statusTextClass(src.status)}>{src.status}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums text-[#44403C] whitespace-nowrap">
                      {src.latencyMs !== null ? `${src.latencyMs} ms` : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums text-[#181715] whitespace-nowrap">
                      {src.itemsFetched}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#57534E] whitespace-nowrap">
                      {formatUtc(src.lastSuccessAt ?? src.lastCheckedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={Boolean(pollingSourceId) || Boolean(scheduler?.isRunning)}
                        onClick={() => onPollSource(src.id)}
                        aria-label={`Poll ${src.name} now`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B3B6F] bg-[#FAF9F6] hover:bg-[#F3F5F9] border border-[#D6D0C6] rounded-md disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isThisPolling ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{isThisPolling ? 'Polling' : 'Poll Now'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
