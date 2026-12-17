import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfFromMarkdown,
  estimatePdfPageCount,
  exportBriefingSummaryToMarkdown,
  exportBriefingToMarkdown,
  exportWholePictureToMarkdown,
} from './dossierExport';
import { buildPortfolioWholePicture } from './compoundAnalysis';
import { deriveMarketRegimeSnapshot, evaluateDistributionPolicy } from './engine';
import { SEED_CENTRAL_POOL, SEED_USER_PROFILES } from './seedData';

test('exportBriefingSummaryToMarkdown & exportBriefingToMarkdown produce complete non-advisory reports', () => {
  const profile = SEED_USER_PROFILES[0];
  const distribution = evaluateDistributionPolicy(SEED_CENTRAL_POOL, profile);
  const wholePicture = buildPortfolioWholePicture({
    profile,
    distribution,
    poolEvents: SEED_CENTRAL_POOL,
    marketContext: null,
    marketRegime: deriveMarketRegimeSnapshot(null),
  });

  const activeBriefing = distribution.todayDispatches[0] ?? null;
  const summaryMd = exportBriefingSummaryToMarkdown({
    distribution,
    profile,
    wholePicture,
    marketContext: null,
    activeBriefing,
    editionDateKey: '2026-12-04',
  });

  assert.match(summaryMd, /# Guardian Angel — Daily Intelligence Briefing Summary/);
  assert.match(summaryMd, /Mandatory Boundary Notice:/);
  assert.match(summaryMd, /Active Briefing Dispatches/);

  if (activeBriefing) {
    const dossierMd = exportBriefingToMarkdown(activeBriefing, profile, null);
    assert.match(dossierMd, /# Guardian Angel — Institutional Intelligence Dossier/);
    assert.match(dossierMd, /### 01\. Factual Event/);
    assert.match(dossierMd, /### 07\. Uncertainty, Catalyst Timeline & Mandatory Notice/);
  }

  const wholeMd = exportWholePictureToMarkdown(wholePicture, profile);
  assert.match(wholeMd, /# Guardian Angel — Whole Picture Executive Briefing/);
  assert.match(wholeMd, /Stake × Event Matrix Summary:/);
});

test('buildPdfFromMarkdown generates valid multi-page PDF 1.4 binary with normalized WinAnsi text', () => {
  const profile = SEED_USER_PROFILES[0];
  const distribution = evaluateDistributionPolicy(SEED_CENTRAL_POOL, profile);
  const wholePicture = buildPortfolioWholePicture({
    profile,
    distribution,
    poolEvents: SEED_CENTRAL_POOL,
    marketContext: null,
    marketRegime: deriveMarketRegimeSnapshot(null),
  });

  const summaryMd = exportBriefingSummaryToMarkdown({
    distribution,
    profile,
    wholePicture,
    marketContext: null,
    activeBriefing: distribution.todayDispatches[0] ?? null,
    editionDateKey: '2026-12-04',
  });

  // Repeat lines to force multi-page pagination
  const longMd = `${summaryMd}\n\n## Extended Section\n${Array.from(
    { length: 65 },
    (_, i) => `- Entry ${i + 1}: USD/PKR → Brent ≥ $90 · 2.4σ watch threshold`
  ).join('\n')}`;

  const pdfBytes = buildPdfFromMarkdown(longMd, {
    title: 'GUARDIAN ANGEL',
    subtitle: 'Daily Intelligence Summary | Test Profile',
  });
  const pdfText = new TextDecoder('latin1').decode(pdfBytes);

  assert.ok(pdfText.startsWith('%PDF-1.4\n'), 'PDF should begin with %PDF-1.4 header');
  assert.ok(pdfText.includes('/Type /Catalog'), 'PDF should contain Catalog object');
  assert.ok(pdfText.includes('/Type /Pages'), 'PDF should contain Pages object');
  assert.ok(pdfText.includes('/Type /Page'), 'PDF should contain Page objects');
  assert.ok(pdfText.includes('xref\n'), 'PDF should contain xref table');
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'), 'PDF should end with %%EOF');
  assert.ok(pdfText.includes('Page 1 of '), 'PDF should contain page 1 footer');
  assert.ok(pdfText.includes('Page 2 of '), 'PDF should paginate cleanly to page 2');
  assert.ok(pdfText.includes('->') && pdfText.includes('>='), 'Unicode arrows and operators should normalize cleanly');
  assert.ok(estimatePdfPageCount(longMd) >= 2);
});
