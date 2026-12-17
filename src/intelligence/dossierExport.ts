import type { PortfolioWholePicture } from './compoundAnalysis';
import type {
  DistributionResult,
  MarketContextSnapshot,
  PersonalizedBriefing,
  UserProfile,
} from './types';

export type ExportReportScope = 'summary' | 'briefing' | 'wholePicture';

export interface BriefingSummaryExportInput {
  distribution: DistributionResult;
  profile: UserProfile;
  wholePicture?: PortfolioWholePicture | null;
  marketContext?: MarketContextSnapshot | null;
  activeBriefing?: PersonalizedBriefing | null;
  editionDateKey?: string;
}

function formatMarketTapeLines(marketContext?: MarketContextSnapshot | null): string[] {
  if (!marketContext) return [];
  const items: string[] = [];

  for (const eq of (marketContext.equities ?? []).slice(0, 6)) {
    const pct =
      typeof eq.changeBps === 'number'
        ? `${eq.changeBps >= 0 ? '+' : ''}${eq.changeBps} bps`
        : typeof eq.change24hPct === 'number'
          ? `${eq.change24hPct >= 0 ? '+' : ''}${eq.change24hPct.toFixed(2)}%`
          : 'n/a';
    items.push(`- **${eq.symbol} (${eq.name}):** ${eq.priceUsd.toFixed(2)} (${pct})`);
  }

  for (const cmd of (marketContext.commodities ?? []).slice(0, 4)) {
    const pct =
      typeof cmd.change24hPct === 'number'
        ? `${cmd.change24hPct >= 0 ? '+' : ''}${cmd.change24hPct.toFixed(2)}%`
        : 'n/a';
    items.push(`- **${cmd.symbol} (${cmd.name}):** $${cmd.priceUsd.toFixed(2)}/${cmd.unit} (${pct})`);
  }

  for (const fx of (marketContext.fx ?? []).slice(0, 4)) {
    const pct =
      typeof fx.change24hPct === 'number'
        ? ` (${fx.change24hPct >= 0 ? '+' : ''}${fx.change24hPct.toFixed(2)}%)`
        : '';
    items.push(`- **FX ${fx.pair}:** ${fx.rate.toFixed(4)}${pct}`);
  }

  for (const cr of (marketContext.crypto ?? []).slice(0, 3)) {
    const pct =
      typeof cr.change24hPct === 'number'
        ? `${cr.change24hPct >= 0 ? '+' : ''}${cr.change24hPct.toFixed(2)}%`
        : 'n/a';
    items.push(`- **${cr.symbol} (${cr.name}):** $${cr.priceUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} (${pct})`);
  }

  if (items.length === 0) return [];

  return [
    `### Live Cross-Asset Market Tape (${marketContext.updatedAt ? marketContext.updatedAt.slice(0, 16) + ' UTC' : 'Current Session'})`,
    ...items,
    ``,
  ];
}

export function exportBriefingToMarkdown(
  briefing: PersonalizedBriefing,
  profile: UserProfile,
  marketContext?: MarketContextSnapshot | null
): string {
  const ev = briefing.event;
  const sec = ev.sections;

  const lines: string[] = [
    `# Guardian Angel — Institutional Intelligence Dossier`,
    `**Accession Code:** \`${ev.accessionCode}\` | **Date:** ${ev.dateKey} | **Timestamp:** ${ev.timestamp}`,
    `**Evaluated For:** ${profile.displayName ?? profile.id} (${profile.roleSummary ?? 'Institutional Portfolio'})`,
    `**Delivery Lane:** \`${(briefing.deliveryLane ?? 'at_convenience').toUpperCase()}\` | **Track:** \`${briefing.track ?? 'direct_stake'}\` | **Significance:** ${ev.globalSignificance}/100`,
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
    ...(ev.sources.length > 0
      ? ev.sources.map(
          (s) => `- **${s.publisher}** (${s.tier ?? 'Wire'}): [${s.title}](${s.url || '#'})`
        )
      : [`- No external citations attached.`]),
    ``,
    `### 03. Macro Tape & Context`,
    sec.context || 'Macro conditions evaluated against live cross-asset quotes.',
    ``,
    ...formatMarketTapeLines(marketContext),
    `### 04. Portfolio Relevance & Affected Exposures`,
    `**Matched Priority Slot:** Slot ${briefing.matchedPrioritySlot ?? 'N/A'} (${briefing.matchedPriorityTitle ?? 'Independent Monitoring'})`,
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

  if (
    sec.implications.positive.length === 0 &&
    sec.implications.negative.length === 0 &&
    !sec.implications.neutralSummary
  ) {
    lines.push(
      `Direct Verified Wire record — no AI-generated two-sided market implications synthesized; evaluate primary factual release and live cross-asset tape directly.`
    );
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

export function exportBriefingSummaryToMarkdown({
  distribution,
  profile,
  wholePicture,
  marketContext,
  activeBriefing,
  editionDateKey,
}: BriefingSummaryExportInput): string {
  const dateLabel =
    editionDateKey ??
    distribution.todayDispatches[0]?.event.dateKey ??
    new Date().toISOString().slice(0, 10);
  const promptInterrupts = distribution.promptInterrupts ?? [];
  const convenienceDispatches = distribution.atConvenienceDispatches ?? [];
  const blindSpots = distribution.blindSpotDispatches ?? [];

  const lines: string[] = [
    `# Guardian Angel — Daily Intelligence Briefing Summary`,
    `**Edition Date:** ${dateLabel} | **Generated:** ${new Date().toISOString().slice(0, 16)} UTC`,
    `**Profile:** ${profile.displayName ?? profile.id} (${profile.roleSummary ?? 'Isolated Portfolio Vault'})`,
    `**Delivery Window:** ${profile.convenienceWindow ?? '08:00'} ${profile.timezone ?? 'Asia/Karachi'} | **Daily Quota:** ${distribution.dailyQuotaUsed}/${distribution.dailyQuotaCap} | **Held Noise:** ${distribution.heldCount}`,
    `**Two-Speed Split:** ${promptInterrupts.length} Prompt Interrupt(s) · ${convenienceDispatches.length} At Convenience · ${blindSpots.length} Blind Spot(s)`,
    ``,
    `---`,
    ``,
  ];

  // 1. Portfolio Whole-Picture Synthesis
  if (wholePicture && wholePicture.events.length > 0) {
    lines.push(
      `## 01. Executive Whole-Picture Portfolio Summary`,
      `**Active Regime:** \`${wholePicture.activeRegimes.join(' + ') || wholePicture.regimeTag}\` | **Mode:** ${
        wholePicture.synthesisMode === 'gemini_stage2_projected'
          ? `Stage-2 AI (${wholePicture.modelUsed})`
          : 'Deterministic Matrix'
      }`,
      ``,
      wholePicture.executiveWholePicture,
      ``
    );

    if (wholePicture.macroComposite && wholePicture.macroComposite.code !== 'NONE') {
      lines.push(
        `**Macro Composite (${wholePicture.macroComposite.label}):** ${wholePicture.macroComposite.explanation}`,
        ``
      );
    }

    if (wholePicture.matrixRows.length > 0) {
      lines.push(
        `### Stake Exposure Matrix`,
        `| Stake | Pressures | Supportive | Watch | Net Pattern |`,
        `|---|---|---|---|---|`
      );
      for (const row of wholePicture.matrixRows) {
        lines.push(
          `| Slot ${row.slot}: ${row.focusTitle} | ${row.pressureCount} | ${row.supportiveCount} | ${row.watchCount ?? 0} | \`${row.netPattern}\` |`
        );
      }
      lines.push(``);
    }
  } else {
    lines.push(
      `## 01. Monitored Priority Stakes`,
      ...profile.priorities.map(
        (p) => `- **Slot ${p.slot} (${p.domain}):** ${p.focusTitle} — _${p.exposureContext}_`
      ),
      ``
    );
  }

  // 2. Live Cross-Asset Market Tape
  const tapeLines = formatMarketTapeLines(marketContext);
  if (tapeLines.length > 0) {
    lines.push(...tapeLines);
  }

  // 3. Today's Intelligence Dispatches Digest
  lines.push(`## 02. Active Briefing Dispatches (${distribution.todayDispatches.length})`);

  if (distribution.todayDispatches.length === 0) {
    lines.push(
      `No material developments crossed verification and materiality thresholds for today's edition.`,
      ``
    );
  } else {
    const appendDispatchGroup = (heading: string, items: PersonalizedBriefing[]) => {
      if (items.length === 0) return;
      lines.push(`### ${heading} (${items.length})`);
      for (const item of items) {
        const ev = item.event;
        const slotLabel =
          item.track === 'blind_spot'
            ? 'Blind Spot'
            : item.matchedPrioritySlot
              ? `Priority 0${item.matchedPrioritySlot}: ${item.matchedPriorityTitle ?? ''}`
              : 'Global Monitoring';
        lines.push(
          `#### [${ev.accessionCode}] ${ev.headline}`,
          `- **Domain / Region:** ${ev.domain} · ${ev.region} | **Significance:** ${ev.globalSignificance}/100 | **Personal Relevance:** ${item.personalRelevanceScore}/100 (${slotLabel})`,
          `- **Verification:** ${ev.verificationLevel} (${ev.sources[0]?.publisher ?? 'Verified Wire'})`,
          `- **Summary:** ${ev.sections.event}`,
          `- **Portfolio Impact:** ${item.personalizedRelevanceText}`,
          ``
        );
      }
    };

    appendDispatchGroup('Prompt Interrupts (Urgent · Severity >= 90)', promptInterrupts);
    appendDispatchGroup('At Convenience Digest', convenienceDispatches);
  }

  // 4. Ripple & Opportunity Signals if present
  if ((distribution.rippleAlerts?.length ?? 0) > 0) {
    lines.push(`### Secondary Ripple Alerts (${distribution.rippleAlerts.length})`);
    for (const r of distribution.rippleAlerts.slice(0, 5)) {
      lines.push(
        `- **${r.targetSector}** (${r.alertType.toUpperCase()}, lag ~${r.estimatedLagHours}h, ${Math.round(r.confidence * 100)}% conf.): ${r.path.join(' -> ')} — ${r.mechanism}`
      );
    }
    lines.push(``);
  }

  if ((distribution.opportunityAlerts?.length ?? 0) > 0) {
    lines.push(`### Structural Opportunity Signals (${distribution.opportunityAlerts.length})`);
    for (const o of distribution.opportunityAlerts.slice(0, 5)) {
      lines.push(
        `- **${o.sector}** (${o.opportunityType}, ${o.timeHorizon}): ${o.description}`
      );
    }
    lines.push(``);
  }

  // 5. Highlighted Active Dossier
  if (activeBriefing) {
    lines.push(
      `## 03. Selected Dossier Deep-Dive (${activeBriefing.event.accessionCode})`,
      `**Headline:** ${activeBriefing.event.headline}`,
      `**Macro Context:** ${activeBriefing.event.sections.context || 'Evaluated against live cross-asset conditions.'}`,
      `**Net Implications:** ${
        activeBriefing.event.sections.implications.neutralSummary ||
        activeBriefing.event.sections.implications.positive[0] ||
        activeBriefing.event.sections.implications.negative[0] ||
        'Monitoring ongoing transmission.'
      }`,
      `**Uncertainty & Next Catalysts:** ${activeBriefing.event.sections.uncertainty || 'Awaiting subsequent primary disclosures.'}`,
      ``
    );
  }

  lines.push(
    `---`,
    `*Mandatory Boundary Notice: Guardian Angel provides objective factual intelligence and structured portfolio exposure mapping only. It does NOT constitute investment, financial, tax, or legal advice.*`
  );

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Pure TypeScript PDF 1.4 Generator (Zero External Dependencies, Multi-Page)
// ---------------------------------------------------------------------------

function normalizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/[\u2013\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2260/g, '!=')
    .replace(/\u03C3/g, 'sigma')
    .replace(/\u25B2/g, '^')
    .replace(/\u25BC/g, 'v')
    .replace(/\u00A0/g, ' ')
    // Strip characters outside printable WinAnsi/ASCII range safely
    .replace(/[^\x20-\x7E]/g, '');
}

function escapePdfLiteral(text: string): string {
  return normalizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function stripMarkdownFormatting(line: string): string {
  return line
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = normalizePdfText(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = '';
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (chunk.length === maxChars) {
            lines.push(chunk);
          } else {
            current = chunk;
          }
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfLineOp {
  font: 'F1' | 'F2' | 'F3' | 'F4';
  size: number;
  text: string;
  x: number;
  y: number;
  colorRgb?: [number, number, number];
}

interface PdfRuleOp {
  x1: number;
  x2: number;
  y: number;
  width: number;
  colorRgb: [number, number, number];
}

interface PdfPageContent {
  texts: PdfLineOp[];
  rules: PdfRuleOp[];
  hasHeaderBanner?: boolean;
}

export interface PdfBuildOptions {
  title?: string;
  subtitle?: string;
}

/**
 * Compiles Markdown briefing content into a valid, multi-page PDF 1.4 binary Uint8Array.
 */
export function buildPdfFromMarkdown(
  markdown: string,
  options: PdfBuildOptions = {}
): Uint8Array {
  const PAGE_WIDTH = 612; // US Letter
  const PAGE_HEIGHT = 792;
  const MARGIN_LEFT = 50;
  const MARGIN_RIGHT = 50;
  const MARGIN_TOP = 54;
  const MARGIN_BOTTOM = 54;
  const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

  const pages: PdfPageContent[] = [{ texts: [], rules: [], hasHeaderBanner: true }];
  let pageIdx = 0;
  let cursorY = PAGE_HEIGHT - MARGIN_TOP;

  // Institutional Masthead Banner on Page 1
  const reportTitle = options.title ?? 'GUARDIAN ANGEL';
  const reportSubtitle = options.subtitle ?? 'Personal Financial & Geopolitical Intelligence Report';

  pages[0].texts.push({
    font: 'F2',
    size: 9,
    text: reportTitle.toUpperCase(),
    x: MARGIN_LEFT,
    y: cursorY,
    colorRgb: [0.106, 0.231, 0.435], // #1B3B6F
  });
  pages[0].texts.push({
    font: 'F1',
    size: 8.5,
    text: reportSubtitle,
    x: MARGIN_LEFT + 115,
    y: cursorY,
    colorRgb: [0.34, 0.325, 0.305],
  });
  cursorY -= 8;
  pages[0].rules.push({
    x1: MARGIN_LEFT,
    x2: PAGE_WIDTH - MARGIN_RIGHT,
    y: cursorY,
    width: 1.2,
    colorRgb: [0.106, 0.231, 0.435],
  });
  cursorY -= 18;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < MARGIN_BOTTOM) {
      pages.push({ texts: [], rules: [] });
      pageIdx = pages.length - 1;
      cursorY = PAGE_HEIGHT - MARGIN_TOP;
    }
  };

  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      cursorY -= 6;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      ensureSpace(14);
      cursorY -= 4;
      pages[pageIdx].rules.push({
        x1: MARGIN_LEFT,
        x2: PAGE_WIDTH - MARGIN_RIGHT,
        y: cursorY,
        width: 0.6,
        colorRgb: [0.85, 0.82, 0.78],
      });
      cursorY -= 10;
      continue;
    }

    // Markdown table separator row: skip cleanly
    if (/^\|[\s\-:|]+\|$/.test(trimmed)) {
      continue;
    }

    // Markdown table row
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => stripMarkdownFormatting(c.trim()));
      const rowText = cells.join('   |   ');
      const wrapped = wrapText(rowText, 92);
      for (const w of wrapped) {
        ensureSpace(13);
        pages[pageIdx].texts.push({
          font: 'F4',
          size: 8.5,
          text: w,
          x: MARGIN_LEFT + 4,
          y: cursorY,
          colorRgb: [0.16, 0.145, 0.14],
        });
        cursorY -= 12;
      }
      continue;
    }

    // H1 (# )
    if (trimmed.startsWith('# ')) {
      const text = stripMarkdownFormatting(trimmed.slice(2));
      const wrapped = wrapText(text, 56);
      cursorY -= 4;
      for (const w of wrapped) {
        ensureSpace(22);
        pages[pageIdx].texts.push({
          font: 'F2',
          size: 16,
          text: w,
          x: MARGIN_LEFT,
          y: cursorY,
          colorRgb: [0.094, 0.09, 0.082],
        });
        cursorY -= 20;
      }
      cursorY -= 4;
      continue;
    }

    // H2 (## )
    if (trimmed.startsWith('## ')) {
      const text = stripMarkdownFormatting(trimmed.slice(3));
      const wrapped = wrapText(text, 66);
      cursorY -= 6;
      ensureSpace(22);
      for (const w of wrapped) {
        ensureSpace(18);
        pages[pageIdx].texts.push({
          font: 'F2',
          size: 13,
          text: w,
          x: MARGIN_LEFT,
          y: cursorY,
          colorRgb: [0.106, 0.231, 0.435],
        });
        cursorY -= 16;
      }
      pages[pageIdx].rules.push({
        x1: MARGIN_LEFT,
        x2: MARGIN_LEFT + CONTENT_WIDTH,
        y: cursorY + 4,
        width: 0.5,
        colorRgb: [0.87, 0.85, 0.81],
      });
      cursorY -= 6;
      continue;
    }

    // H3 (### )
    if (trimmed.startsWith('### ')) {
      const text = stripMarkdownFormatting(trimmed.slice(4));
      const wrapped = wrapText(text, 76);
      cursorY -= 4;
      for (const w of wrapped) {
        ensureSpace(15);
        pages[pageIdx].texts.push({
          font: 'F2',
          size: 10.5,
          text: w,
          x: MARGIN_LEFT,
          y: cursorY,
          colorRgb: [0.094, 0.09, 0.082],
        });
        cursorY -= 14;
      }
      cursorY -= 2;
      continue;
    }

    // H4 (#### )
    if (trimmed.startsWith('#### ')) {
      const text = stripMarkdownFormatting(trimmed.slice(5));
      const wrapped = wrapText(text, 82);
      cursorY -= 2;
      for (const w of wrapped) {
        ensureSpace(14);
        pages[pageIdx].texts.push({
          font: 'F2',
          size: 9.5,
          text: w,
          x: MARGIN_LEFT,
          y: cursorY,
          colorRgb: [0.16, 0.145, 0.14],
        });
        cursorY -= 13;
      }
      continue;
    }

    // Bullet item (- )
    if (trimmed.startsWith('- ')) {
      const text = stripMarkdownFormatting(trimmed.slice(2));
      const wrapped = wrapText(text, 84);
      wrapped.forEach((w, idx) => {
        ensureSpace(13);
        pages[pageIdx].texts.push({
          font: 'F1',
          size: 9.5,
          text: idx === 0 ? `-  ${w}` : `   ${w}`,
          x: MARGIN_LEFT + 10,
          y: cursorY,
          colorRgb: [0.18, 0.17, 0.16],
        });
        cursorY -= 13;
      });
      continue;
    }

    // Italic notice line (*...*)
    const isItalicNotice =
      trimmed.startsWith('*') && trimmed.endsWith('*') && !trimmed.startsWith('**');
    const isBoldLead = trimmed.startsWith('**');
    const plain = stripMarkdownFormatting(trimmed);
    const wrapped = wrapText(plain, 88);

    for (const w of wrapped) {
      ensureSpace(14);
      pages[pageIdx].texts.push({
        font: isItalicNotice ? 'F3' : isBoldLead ? 'F2' : 'F1',
        size: isItalicNotice ? 8.5 : 9.5,
        text: w,
        x: MARGIN_LEFT,
        y: cursorY,
        colorRgb: isItalicNotice ? [0.42, 0.4, 0.38] : [0.16, 0.15, 0.14],
      });
      cursorY -= 13.5;
    }
  }

  // Add page footers
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.rules.push({
      x1: MARGIN_LEFT,
      x2: PAGE_WIDTH - MARGIN_RIGHT,
      y: MARGIN_BOTTOM - 16,
      width: 0.5,
      colorRgb: [0.85, 0.82, 0.78],
    });
    p.texts.push({
      font: 'F1',
      size: 8,
      text: 'Guardian Angel Intelligence System | Objective only -- No investment recommendations',
      x: MARGIN_LEFT,
      y: MARGIN_BOTTOM - 28,
      colorRgb: [0.47, 0.44, 0.42],
    });
    p.texts.push({
      font: 'F1',
      size: 8,
      text: `Page ${idx + 1} of ${totalPages}`,
      x: PAGE_WIDTH - MARGIN_RIGHT - 55,
      y: MARGIN_BOTTOM - 28,
      colorRgb: [0.47, 0.44, 0.42],
    });
  });

  // Assemble PDF 1.4 objects
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  // Font objects
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const f3Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  const f4Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

  const fontResource = `<< /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R /F4 ${f4Id} 0 R >>`;

  // Reserve Pages object ID placeholder (created after page objects)
  const pagesObjId = objects.length + 1;
  objects.push(''); // placeholder

  const pageObjIds: number[] = [];

  for (const page of pages) {
    const streamCmds: string[] = [];

    for (const rule of page.rules) {
      const [r, g, b] = rule.colorRgb;
      streamCmds.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
      streamCmds.push(`${rule.width.toFixed(2)} w`);
      streamCmds.push(`${rule.x1.toFixed(2)} ${rule.y.toFixed(2)} m ${rule.x2.toFixed(2)} ${rule.y.toFixed(2)} l S`);
    }

    for (const op of page.texts) {
      const [r, g, b] = op.colorRgb ?? [0.1, 0.1, 0.1];
      streamCmds.push('BT');
      streamCmds.push(`/${op.font} ${op.size.toFixed(1)} Tf`);
      streamCmds.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
      streamCmds.push(`1 0 0 1 ${op.x.toFixed(2)} ${op.y.toFixed(2)} Tm`);
      streamCmds.push(`(${escapePdfLiteral(op.text)}) Tj`);
      streamCmds.push('ET');
    }

    const streamBody = streamCmds.join('\n');
    const contentId = addObj(
      `<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font ${fontResource} >> /Contents ${contentId} 0 R >>`
    );
    pageObjIds.push(pageId);
  }

  objects[pagesObjId - 1] = `<< /Type /Pages /Kids [${pageObjIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageObjIds.length} >>`;

  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  // Serialize with exact xref byte offsets
  const chunks: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
  const encoder = new TextEncoder();
  let byteOffset = encoder.encode(chunks[0]).length;
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    const objText = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(objText);
    byteOffset += encoder.encode(objText).length;
  }

  const xrefOffset = byteOffset;
  const xrefLines: string[] = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  xrefLines.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  chunks.push(xrefLines.join(''));
  return encoder.encode(chunks.join(''));
}

export function estimatePdfPageCount(markdown: string): number {
  const lineCount = markdown.split('\n').length;
  return Math.max(1, Math.ceil(lineCount / 42));
}
