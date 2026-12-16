import { useState } from 'react';
import {
  DEVELOPMENT_ROADMAP,
  INTELLIGENCE_ENGINE_STEPS,
  OPERATIONAL_PHASES,
  PERMANENT_PRODUCT_RULES,
} from '../intelligence/seedData';

export function ArchitectureView() {
  const [selectedPhaseIndex, setSelectedPhaseIndex] = useState(0);
  const activePhase = OPERATIONAL_PHASES[selectedPhaseIndex];

  return (
    <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-8 space-y-12">
      {/* Masthead */}
      <section className="border-b border-[#DDD7CD] pb-8">
        <p className="text-xs font-mono text-[#57534E] tracking-wide mb-2">
          Product Blueprint &amp; System Architecture
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#181715] mb-3">
          Collect globally. Understand intelligently. Match personally. Report selectively.
        </h1>
        <p className="text-base text-[#44403C] max-w-3xl leading-relaxed">
          Guardian Angel delivers intelligence, not advice; information, not opinions; awareness,
          not instructions. Below is the complete eight-phase operational flow, dual monitoring
          architecture, and permanent product rules governing every dispatch.
        </p>
      </section>

      {/* Interactive Operational Flow: Phases 01–08 */}
      <section aria-labelledby="arch-phases-heading" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <h2 id="arch-phases-heading" className="font-editorial text-2xl font-medium text-[#181715]">
            1. Complete Operational Flow
          </h2>
          <span className="text-xs font-mono text-[#57534E]">Phases 01 — 08</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {OPERATIONAL_PHASES.map((phase, idx) => {
            const active = idx === selectedPhaseIndex;
            return (
              <button
                key={phase.phase}
                type="button"
                onClick={() => setSelectedPhaseIndex(idx)}
                aria-pressed={active}
                className={`text-left p-4 rounded-md border cursor-pointer ${
                  active
                    ? 'bg-white border-[#1B3B6F] ring-1 ring-[#1B3B6F]/20 shadow-xs'
                    : 'bg-[#FBF9F5] border-[#E2DDD5] hover:bg-white'
                }`}
              >
                <span className="block text-xs font-mono text-[#78716C] tabular-nums mb-1">
                  Phase {phase.phase}
                </span>
                <span className="block text-sm font-semibold text-[#181715] leading-snug">
                  {phase.title}
                </span>
                <span className="block text-xs text-[#57534E] mt-1">{phase.subtitle}</span>
              </button>
            );
          })}
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-6 sm:p-7">
          <p className="text-xs font-mono text-[#1B3B6F] mb-1.5">
            Phase {activePhase.phase} · {activePhase.subtitle}
          </p>
          <h3 className="font-editorial text-2xl font-medium text-[#181715] mb-2">
            {activePhase.title}
          </h3>
          <p className="text-sm sm:text-base text-[#292524] leading-relaxed max-w-[70ch]">
            {activePhase.detail}
          </p>
        </div>
      </section>

      {/* Dual Independent Monitoring Systems */}
      <section aria-labelledby="arch-dual-heading" className="space-y-5 pt-4 border-t border-[#E2DDD5]">
        <h2 id="arch-dual-heading" className="font-editorial text-2xl font-medium text-[#181715]">
          2. Dual Independent Monitoring Architecture
        </h2>
        <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
          Neither monitoring system operates in isolation. Both read from the same verified Central
          Intelligence Pool while keeping personal user data isolated from shared intelligence.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white border border-[#E2DDD5] rounded-md p-6">
            <p className="text-xs font-mono text-[#1B3B6F] mb-2">Track A</p>
            <h3 className="font-editorial text-xl font-medium text-[#181715] mb-2">
              Personal Monitoring
            </h3>
            <p className="text-sm text-[#44403C] leading-relaxed">
              Continuously evaluates developments against the user&apos;s three calibrated
              priorities, tracked terms, and exposure context to surface direct relevance.
            </p>
          </div>

          <div className="bg-[#FAF9F6] border border-[#DDD7CD] rounded-md p-6">
            <p className="text-xs font-mono text-[#57534E] mb-2">Shared Foundation</p>
            <h3 className="font-editorial text-xl font-medium text-[#181715] mb-2">
              Central Intelligence Pool
            </h3>
            <p className="text-sm text-[#44403C] leading-relaxed">
              Immutable repository storing timestamped, source-verified, deduplicated, and clustered
              developments with full provenance and zero personal user data.
            </p>
          </div>

          <div className="bg-white border border-[#E2DDD5] rounded-md p-6">
            <p className="text-xs font-mono text-[#9B1C1C] mb-2">Track B</p>
            <h3 className="font-editorial text-xl font-medium text-[#181715] mb-2">
              Global Monitoring
            </h3>
            <p className="text-sm text-[#44403C] leading-relaxed">
              Independently detects systemic financial and geopolitical shifts outside the
              user&apos;s three priorities so blind spots never go unreported.
            </p>
          </div>
        </div>
      </section>

      {/* Intelligence Engine Methodology & Permanent Rules */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-4 border-t border-[#E2DDD5]">
        <div className="bg-white border border-[#E2DDD5] rounded-md p-6 sm:p-8">
          <p className="text-xs font-mono text-[#57534E] mb-2">Beyond News Summarization</p>
          <h2 className="font-editorial text-2xl font-medium text-[#181715] mb-5">
            3. Intelligence Engine Investigation Protocol
          </h2>
          <ol className="space-y-3 text-sm text-[#292524]">
            {INTELLIGENCE_ENGINE_STEPS.map((step, index) => (
              <li key={index} className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#78716C] tabular-nums shrink-0">
                  0{index + 1}.
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 pt-4 border-t border-[#EFECE5] text-xs text-[#57534E] leading-relaxed">
            Historical knowledge is used strictly for intelligent interpretation, never to operate
            as a trading-strategy backtesting platform.
          </p>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md p-6 sm:p-8">
          <p className="text-xs font-mono text-[#57534E] mb-2">Non-Negotiable Constraints</p>
          <h2 className="font-editorial text-2xl font-medium text-[#181715] mb-5">
            4. Permanent Product Rules
          </h2>
          <ul className="space-y-3 text-sm text-[#292524]">
            {PERMANENT_PRODUCT_RULES.map((rule, index) => (
              <li key={index} className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#1B3B6F] tabular-nums shrink-0">
                  R{index + 1}
                </span>
                <span className="leading-relaxed">{rule}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 8-Stage Development Roadmap & Technical Architecture */}
      <section aria-labelledby="arch-roadmap-heading" className="pt-4 border-t border-[#E2DDD5]">
        <div className="mb-5">
          <h2 id="arch-roadmap-heading" className="font-editorial text-2xl font-medium text-[#181715]">
            5. Progressive Development Roadmap &amp; Technical Architecture
          </h2>
          <p className="text-sm text-[#57534E] mt-1">
            Staged engineering verification from source collection through accuracy and reliability
            testing.
          </p>
        </div>

        <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2DDD5] bg-[#FAF9F6] text-[11px] font-mono text-[#57534E]">
                  <th className="py-3 px-4 font-medium w-20">Phase</th>
                  <th className="py-3 px-4 font-medium">Development Objective</th>
                  <th className="py-3 px-4 font-medium">Technical Architecture Layer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {DEVELOPMENT_ROADMAP.map((row) => (
                  <tr key={row.stage}>
                    <td className="py-3 px-4 font-mono text-xs text-[#57534E] tabular-nums">
                      0{row.stage}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#181715]">{row.objective}</td>
                    <td className="py-3 px-4 text-[#44403C]">{row.layer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
