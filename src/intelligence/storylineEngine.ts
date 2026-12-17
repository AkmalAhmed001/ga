import { CentralPoolEvent } from './types';
import { classifyEventArchetypes } from './archetypeEngine';

export type StorylineStage =
  | 'early_signal_or_rumor'
  | 'official_statement_or_hearing'
  | 'formal_action_or_filing'
  | 'market_or_operational_impact'
  | 'reversal_or_deescalation';

export interface StorylineThesisEvolution {
  previousInterpretation: string | null;
  currentInterpretation: string;
  newEvidence: string[];
  strengthenedBy: string[];
  weakenedBy: string[];
  invalidatedAssumptions: string[];
  thesisChanged: boolean;
  changeReason: string;
}

export interface PersistedThesisSnapshot {
  storylineKey: string;
  currentStage: StorylineStage;
  currentInterpretation: string;
  updatedAt: string;
}

export interface StorylineThread {
  storylineKey: string;
  title: string;
  archetypeCode: string | null;
  domain: string;
  firstSeenAt: string;
  lastUpdatedAt: string;
  daySpan: number;
  eventCount: number;
  currentStage: StorylineStage;
  accessionIds: string[];
  latestHeadline: string;
  priorHeadline: string | null;
  whatChangedSincePrior: string;
  thesisEvolution: StorylineThesisEvolution;
}

const CORE_ENTITY_REGEX =
  /\b(nvidia|nvda|tsmc|asml|broadcom|microsoft|msft|apple|aapl|amazon|amzn|alphabet|googl|meta|tesla|tsla|amd|intel|intc|qualcomm|qcom|jpmorgan|jpm|lockheed|rtx|federal reserve|fomc|ecb|eurozone|bank of japan|boj|bank of england|boe|pboc|imf|sbp|ogra|cpec|opec\+?|hormuz|bab el-mandeb|red sea|iran|russia|venezuela|north korea|belarus|myanmar|sudan|syria|israel|gaza|yemen|houthi|taiwan|ukraine|china|pakistan|india|saudi|uae|qatar|bitcoin|btc|ethereum|eth|solana|sol|copper|gold|brent|wti|crude|silver|treasury|us10y|dxy)\b/gi;

const STAGE_ORDER: Record<StorylineStage, number> = {
  early_signal_or_rumor: 1,
  official_statement_or_hearing: 2,
  formal_action_or_filing: 3,
  market_or_operational_impact: 4,
  reversal_or_deescalation: 0,
};

function inferStorylinePolarity(event: CentralPoolEvent): 'escalating' | 'deescalating' | 'neutral' {
  const text = `${event.headline} ${event.sections?.event ?? ''}`.toLowerCase();
  if (/\b(revers(?:e|ed|es|ing|al)|delay(?:s|ed|ing)?|exempt(?:s|ed|ing|ion|ions)?|waiver|narrow(?:s|ed|ing)?|remov(?:e|es|ed|ing)|lift(?:s|ed|ing)?|ceasefire|de-escalat\w*|withdraw(?:s|n|ing|al)?|scrap(?:s|ped|ping)?|pause[sd]?|halt expansion)\b/.test(text)) {
    return 'deescalating';
  }
  if (/\b(expand|expands|tighten|tightens|hike|escalat\w*|impose|imposes|strike|seizure|blockade|sanctions|outage|surge|plunge|shortage|ban|bans|restrict|restrictions)\b/.test(text)) {
    return 'escalating';
  }
  return 'neutral';
}

function buildStageInterpretation(title: string, stage: StorylineStage, latest: CentralPoolEvent): string {
  switch (stage) {
    case 'early_signal_or_rumor':
      return `${title}: early unconfirmed signal — awaiting primary official filing or formal action ("${latest.headline.slice(0, 76)}").`;
    case 'official_statement_or_hearing':
      return `${title}: official signaling / verbal guidance phase — policy or legal intent indicated without enacted action yet.`;
    case 'formal_action_or_filing':
      return `${title}: enacted / formal action phase — verified rule, filing, sanction, or policy decision now in force.`;
    case 'market_or_operational_impact':
      return `${title}: physical or market transmission phase — operational disruption or direct repricing observed.`;
    case 'reversal_or_deescalation':
      return `${title}: reversal / de-escalation phase — prior restriction, threat, or pressure is being narrowed, paused, or lifted.`;
  }
}

function buildThesisEvolution(
  title: string,
  sorted: CentralPoolEvent[],
  priorPersisted?: PersistedThesisSnapshot | null
): StorylineThesisEvolution {
  const latest = sorted[sorted.length - 1];
  const prior = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const latestStage = inferStorylineStage(latest);
  const priorStage = prior ? inferStorylineStage(prior) : priorPersisted?.currentStage ?? null;

  const currentInterpretation = buildStageInterpretation(title, latestStage, latest);
  const previousInterpretation =
    priorPersisted?.currentInterpretation ??
    (prior && priorStage ? buildStageInterpretation(title, priorStage, prior) : null);

  const newEvidence = sorted.slice(-Math.min(2, sorted.length)).map(
    (e) => `${e.accessionCode} (${e.sources.length} source${e.sources.length === 1 ? '' : 's'}, sev ${e.globalSignificance}): ${e.headline.slice(0, 88)}`
  );

  const strengthenedBy: string[] = [];
  const weakenedBy: string[] = [];
  const invalidatedAssumptions: string[] = [];

  if (!prior && !priorPersisted) {
    return {
      previousInterpretation: null,
      currentInterpretation,
      newEvidence,
      strengthenedBy: [`Initial verified anchor logged (${latest.accessionCode}, ${latest.verificationLevel}).`],
      weakenedBy: [],
      invalidatedAssumptions: [],
      thesisChanged: false,
      changeReason: 'Initial thesis established; no prior storyline update to compare against.',
    };
  }

  const latestPol = inferStorylinePolarity(latest);
  const earlierPol = prior ? inferStorylinePolarity(prior) : 'neutral';

  if (latestStage === 'reversal_or_deescalation' && priorStage && priorStage !== 'reversal_or_deescalation') {
    weakenedBy.push(`De-escalation / reversal evidence in ${latest.accessionCode}: "${latest.headline.slice(0, 80)}".`);
    invalidatedAssumptions.push(
      `Prior assumption of uninterrupted ${priorStage.replace(/_/g, ' ')} progression is contradicted by reversal/exemption signals.`
    );
  } else if (priorStage === 'reversal_or_deescalation' && latestStage !== 'reversal_or_deescalation') {
    weakenedBy.push(`Re-escalation in ${latest.accessionCode} reversed earlier de-escalation tone.`);
    invalidatedAssumptions.push('Prior assumption that pressure was permanently lifting has been invalidated.');
  } else if (priorStage && STAGE_ORDER[latestStage] > STAGE_ORDER[priorStage]) {
    strengthenedBy.push(
      `Progressed from ${priorStage.replace(/_/g, ' ')} to ${latestStage.replace(/_/g, ' ')} (${latest.accessionCode}).`
    );
  } else if (prior && latestPol === earlierPol && latestPol !== 'neutral') {
    strengthenedBy.push(`Additional ${latestPol} evidence corroborated in ${latest.accessionCode}.`);
  }

  if (prior && latest.sources.length > prior.sources.length) {
    strengthenedBy.push(
      `Independent corroboration expanded (${prior.sources.length} → ${latest.sources.length} sources).`
    );
  }
  if (prior && latest.globalSignificance - prior.globalSignificance >= 8) {
    strengthenedBy.push(
      `Systemic severity stepped up (${prior.globalSignificance} → ${latest.globalSignificance}).`
    );
  } else if (prior && prior.globalSignificance - latest.globalSignificance >= 8) {
    weakenedBy.push(
      `Systemic severity stepped down (${prior.globalSignificance} → ${latest.globalSignificance}).`
    );
  }

  if (prior && earlierPol !== 'neutral' && latestPol !== 'neutral' && earlierPol !== latestPol) {
    weakenedBy.push(
      `Directional tone diverged (${earlierPol} in ${prior.accessionCode} vs ${latestPol} in ${latest.accessionCode}).`
    );
    if (invalidatedAssumptions.length === 0) {
      invalidatedAssumptions.push(`Single-direction ${earlierPol} baseline requires re-evaluation under mixed facts.`);
    }
  }

  const stageChanged = Boolean(priorStage && priorStage !== latestStage);
  const thesisChanged = stageChanged || invalidatedAssumptions.length > 0;
  const changeReason =
    invalidatedAssumptions.length > 0
      ? `Thesis revised: contradicting/reversal evidence (${latest.accessionCode}) challenged prior framing.`
      : stageChanged
        ? `Thesis advanced: stage shifted from ${priorStage!.replace(/_/g, ' ')} to ${latestStage.replace(/_/g, ' ')}.`
        : 'Thesis intact: latest update adds incremental context without altering dominant interpretation.';

  return {
    previousInterpretation,
    currentInterpretation,
    newEvidence,
    strengthenedBy,
    weakenedBy,
    invalidatedAssumptions,
    thesisChanged,
    changeReason,
  };
}

export function inferStorylineStage(event: CentralPoolEvent): StorylineStage {
  const text = `${event.headline} ${event.sections?.event ?? ''}`.toLowerCase();
  if (/\b(revers(?:e|ed|es|ing|al)|delay(?:s|ed|ing)?|exempt(?:s|ed|ing|ion|ions)?|waiver|narrow(?:s|ed|ing)?|remov(?:e|es|ed|ing)|lift(?:s|ed|ing)?|ceasefire|de-escalat\w*|withdraw(?:s|n|ing|al)?|scrap(?:s|ped|ping)?)\b/.test(text)) {
    return 'reversal_or_deescalation';
  }
  if (/\b(8-k|federal register|final rule|notifies|enacted|passed|executive board|approved|imposes|sanctions list|rate hike|rate cut)\b/.test(text)) {
    return 'formal_action_or_filing';
  }
  if (/\b(hearing|vows|signals|testimony|remarks|statement|minutes|press conference|threatens|warns)\b/.test(text)) {
    return 'official_statement_or_hearing';
  }
  if (/\b(surges|plunges|mashed|selloff|drawdown|outage|seizure|halt|disruption|inventory draw|inventory build)\b/.test(text)) {
    return 'market_or_operational_impact';
  }
  return 'early_signal_or_rumor';
}

export function deriveStorylineKey(event: CentralPoolEvent): {
  key: string;
  title: string;
  archetypeCode: string | null;
} {
  const arch = classifyEventArchetypes(event)[0]?.archetype ?? null;
  const text = `${event.headline} ${(event.entities ?? []).join(' ')} ${(event.keywords ?? []).join(' ')}`;
  const rawEntities = Array.from(
    new Set((text.match(CORE_ENTITY_REGEX) ?? []).map((e) => e.toLowerCase().replace(/^nvda$/, 'nvidia')))
  )
    .sort()
    .slice(0, 2);

  const companyRegex =
    /\b(nvidia|nvda|tsmc|asml|broadcom|avgo|amd|intel|microsoft|msft|amazon|amzn|alphabet|google|apple|meta|jpmorgan|jpm|bank of america|goldman sachs|citigroup|wells fargo|lockheed|lmt|raytheon|rtx|northrop)\b/i;

  const geoTargetRegex =
    /\b(iran|russia|venezuela|china|taiwan|ukraine|north korea|belarus|myanmar|sudan|syria|israel|gaza|yemen|houthi|hormuz|red sea|bab el-mandeb|pakistan|india)\b/i;

  if (arch) {
    if (arch.code.startsWith('MICRO.EQUITY.')) {
      const compMatch = event.headline.match(companyRegex);
      if (compMatch?.[0]) {
        const slug = compMatch[0]
          .toLowerCase()
          .replace(/^nvda$/, 'nvidia')
          .replace(/^msft$/, 'microsoft')
          .replace(/^amzn$/, 'amazon')
          .replace(/^google$/, 'alphabet')
          .replace(/^avgo$/, 'broadcom')
          .replace(/^jpm$/, 'jpmorgan')
          .replace(/^lmt$/, 'lockheed')
          .replace(/\s+/g, '_');
        return {
          key: `${arch.code}:${slug}`,
          title: `${arch.title} (${slug.toUpperCase()})`,
          archetypeCode: arch.code,
        };
      }
    }
    // Scope geopolitical / sanctions / trade-tariff storylines by primary target country/theatre
    // so two unrelated sanctions or tariff stories (e.g. Iran vs Venezuela, China vs EU) never merge.
    if (arch.code.startsWith('GEO.') || arch.code.startsWith('TRADE.')) {
      const geoMatch = event.headline.match(geoTargetRegex) ?? text.match(geoTargetRegex);
      if (geoMatch?.[0]) {
        const slug = geoMatch[0].toLowerCase().replace(/\s+/g, '_');
        return {
          key: `${arch.code}:${slug}`,
          title: `${arch.title} (${slug.replace(/_/g, ' ').toUpperCase()})`,
          archetypeCode: arch.code,
        };
      }
    }
    return {
      key: arch.code,
      title: arch.title,
      archetypeCode: arch.code,
    };
  }

  const domainKey = String(event.canonicalDomain ?? event.domain).toLowerCase().replace(/\s+/g, '_');
  const entitySlug = rawEntities.length > 0 ? rawEntities.join('_').replace(/\s+/g, '_') : event.clusterId;
  return {
    key: `THREAD.${domainKey}.${entitySlug}`,
    title:
      rawEntities.length > 0
        ? `${event.domain}: ${rawEntities.map((e) => e.toUpperCase()).join(' / ')}`
        : event.headline.slice(0, 68),
    archetypeCode: null,
  };
}

/**
 * Threads canonical Central Bible events across a rolling 14-day window into multi-day storylines,
 * computing explicit "what changed since prior update" summaries and structured thesis evolution.
 */
export function buildRollingStorylines(
  events: CentralPoolEvent[],
  windowDays = 14,
  nowMs = Date.now(),
  priorTheses?: Map<string, PersistedThesisSnapshot>
): StorylineThread[] {
  const cutoffMs = nowMs - windowDays * 24 * 60 * 60 * 1000;
  const grouped = new Map<
    string,
    { title: string; archetypeCode: string | null; domain: string; items: CentralPoolEvent[] }
  >();

  for (const ev of events) {
    const ts = new Date(ev.timestamp).getTime();
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    const { key, title, archetypeCode } = deriveStorylineKey(ev);
    const existing = grouped.get(key);
    if (existing) {
      existing.items.push(ev);
    } else {
      grouped.set(key, {
        title,
        archetypeCode,
        domain: ev.domain,
        items: [ev],
      });
    }
  }

  const threads: StorylineThread[] = [];
  for (const [key, group] of grouped.entries()) {
    const sorted = [...group.items].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    const prior = sorted.length >= 2 ? sorted[sorted.length - 2] : null;

    const firstMs = new Date(first.timestamp).getTime();
    const lastMs = new Date(latest.timestamp).getTime();
    const daySpan =
      Number.isFinite(firstMs) && Number.isFinite(lastMs)
        ? Math.max(1, Math.floor((lastMs - firstMs) / (1000 * 60 * 60 * 24)) + 1)
        : 1;

    const latestStage = inferStorylineStage(latest);
    const priorStage = prior ? inferStorylineStage(prior) : null;

    const stageLabel = (s: StorylineStage) => s.replace(/_/g, ' ');
    let whatChangedSincePrior: string;
    if (!prior) {
      whatChangedSincePrior = `Initial entry (${stageLabel(latestStage)}): "${latest.headline}"`;
    } else if (priorStage && priorStage !== latestStage) {
      whatChangedSincePrior = `Stage shift [${stageLabel(priorStage)} → ${stageLabel(latestStage)}]. New development: "${latest.headline}" (previous: "${prior.headline.slice(0, 72)}").`;
    } else {
      const latestNums = (latest.headline.match(/\$?\d+(?:\.\d+)?%?/g) ?? []).slice(0, 3);
      const numNote = latestNums.length > 0 ? ` New figures cited: ${latestNums.join(', ')}.` : '';
      whatChangedSincePrior = `Update #${sorted.length} (${stageLabel(latestStage)}): "${latest.headline}".${numNote}`;
    }

    const thesisEvolution = buildThesisEvolution(
      group.title,
      sorted,
      priorTheses?.get(key) ?? null
    );

    threads.push({
      storylineKey: key,
      title: group.title,
      archetypeCode: group.archetypeCode,
      domain: group.domain,
      firstSeenAt: first.timestamp,
      lastUpdatedAt: latest.timestamp,
      daySpan,
      eventCount: sorted.length,
      currentStage: latestStage,
      accessionIds: sorted.map((e) => e.accessionCode),
      latestHeadline: latest.headline,
      priorHeadline: prior?.headline ?? null,
      whatChangedSincePrior,
      thesisEvolution,
    });
  }

  return threads.sort(
    (a, b) =>
      b.eventCount - a.eventCount ||
      new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime()
  );
}
