import type { PortfolioWholePicture } from './compoundAnalysis';
import type {
  MarketContextSnapshot,
  PersonalizedBriefing,
  UserProfile,
} from './types';

export function exportBriefingToMarkdown(
  briefing: PersonalizedBriefing,
  profile: UserProfile,
  marketContext?: MarketContextSnapshot | null
): string {
  const ev = briefing.event;
  const sec = ev.sections;
  const nowIso = new Date().toISOString();

  const lines: string[] = [
    `# Guardian Angel — Institutional Intelligence Dossier`,
    `**Accession Code:** \`${ev.accessionCode}\` | **Date:** ${ev.dateKey} | **Timestamp:** ${ev.timestamp}`,
    `**Evaluated For:** ${profile.displayName ?? profile.id} (${profile.roleSummary ?? 'Institutional Portfolio'})`,
    `**Delivery Lane:** \`${(briefing.deliveryLane ?? 'at_convenience').toUpperCase()}\` | **Track:** \`${briefing.track}\` | **Significance:** ${ev.globalSignificance}/100`,
    `**Authority Tier:** ${ev.sources[0]?.tier ?? 'Institutional Wire'} | **Verification:** \`${ev.verificationLevel}\``,
    ``,
    `---`,
    ``,
    `## ${ev.headline}`,
    ``,
    `### 01. Factual Event`,
    sec.event,
    ``,
    `### 02. Source Verification & Authority Tier`,
    sec.verification || 'Verified through allowlisted primary channels.',
    ``,
    `**Primary Sources:**`,
    ...ev.sources.map(
      (s) => `- **${s.publisher}** (${s.tier ?? 'Wire'}): [${s.title}](${s.url || '#'})`
    ),
    ``,
    `### 03. Macro Tape & Context`,
    sec.context || 'Macro conditions evaluated against live cross-asset quotes.',
    ``,
    `### 04. Portfolio Relevance & Affected Exposures`,
    `**Matched Priority Slot:** Slot ${briefing.matchedPrioritySlot ?? 1} (${briefing.matchedPriorityTitle ?? 'Direct Stake'})`,
    `**Personal Relevance Score:** ${briefing.personalRelevanceScore}/100`,
    `**Analytical Assessment:** ${briefing.personalizedRelevanceText}`,
    ``,
    `### 05. Implications & Two-Sided Market Forces`,
  ];

  if (sec.implications.positive.length > 0) {
    lines.push(`**Stabilizing / Supportive Channels:**`);
    for (const pos of sec.implications.positive) {
      lines.push(`- ${pos}`);
    }
    lines.push(``);
  }

  if (sec.implications.negative.length > 0) {
    lines.push(`**Downside / Constraint Headwinds:**`);
    for (const neg of sec.implications.negative) {
      lines.push(`- ${neg}`);
    }
    lines.push(``);
  }

  if (sec.implications.neutralSummary) {
    lines.push(`**Net Summary:** ${sec.implications.neutralSummary}`);
    lines.push(``);
  }

  lines.push(
    `### 06. Historical Precedents & Analogues`,
    sec.historicalContext || 'Historical market baseline precedent.',
    ``,
    `### 07. Uncertainty, Catalyst Timeline & Mandatory Notice`,
    sec.uncertainty || 'Awaiting secondary independent disclosures.',
    ``,
    `---`,
    `*Mandatory Boundary Notice: This intelligence dossier provides objective factual information and structured impact analysis only. It does NOT constitute investment, financial, tax, or legal advice. Guardian Angel never issues recommendations to buy, sell, hold, or rotate assets.*`
  );

  return lines.join('\n');
}

export function exportWholePictureToMarkdown(
  wholePicture: PortfolioWholePicture,
  profile: UserProfile
): string {
  const lines: string[] = [
    `# Guardian Angel — Whole Picture Executive Briefing`,
    `**Portfolio:** ${profile.displayName ?? profile.id} (${profile.roleSummary ?? 'Institutional Portfolio'})`,
    `**As of:** ${wholePicture.generatedAt} | **Active Regime:** \`${wholePicture.activeRegimes[0] ?? 'NEUTRAL_RANGE'}\``,
    `**Active Dispatches:** ${wholePicture.events.length} events | **Daily Ceiling:** ${profile.dailyReportCap ?? 4}/day`,
    ``,
    `---`,
    ``,
    `## Executive Compound Synthesis`,
    wholePicture.executiveWholePicture,
    ``,
    `### Portfolio Stakes Evaluated:`,
    ...profile.priorities.map(
      (p) => `- **Slot ${p.slot} [${p.domain.toUpperCase()}]:** ${p.focusTitle} — _Exposure: ${p.exposureContext}_`
    ),
    ``,
  ];

  if (wholePicture.interactions.length > 0) {
    lines.push(`### Compound Multi-Event Interactions:`);
    for (const item of wholePicture.interactions) {
      const kindLabel = item.kind.toUpperCase();
      lines.push(`#### [${kindLabel}] ${item.headline}`);
      lines.push(`- **Mechanism:** ${item.mechanism}`);
      lines.push(`- **Involved Events:** ${item.involvedAccessions.join(', ')}`);
      if (item.relationshipCertainty) {
        lines.push(`- **Certainty:** \`${item.relationshipCertainty}\``);
      }
      lines.push(``);
    }
  }

  if (wholePicture.independentEvents && wholePicture.independentEvents.length > 0) {
    lines.push(`### Preserved Independent Events (Zero Forced Couplings):`);
    for (const ie of wholePicture.independentEvents) {
      lines.push(`- **${ie.shortLabel}** (\`${ie.accessionCode}\`): Preserved independently without manufacturing unevidenced cross-event linkages.`);
    }
    lines.push(``);
  }

  lines.push(
    `### Stake × Event Matrix Summary:`,
    `| Stake | Pressures | Supportive | Watch / Neutral | Net Pattern |`,
    `|---|---|---|---|---|`
  );

  for (const row of wholePicture.matrixRows) {
    lines.push(
      `| Slot ${row.slot}: ${row.focusTitle} | ${row.pressureCount} | ${row.supportiveCount} | ${row.watchCount ?? 0} | \`${row.netPattern}\` |`
    );
  }

  lines.push(
    ``,
    `---`,
    `*Mandatory Boundary Notice: Objective intelligence only. No buy, sell, or asset allocation advice.*`
  );

  return lines.join('\n');
}
