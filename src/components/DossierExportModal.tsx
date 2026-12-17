import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import {
  buildPdfFromMarkdown,
  estimatePdfPageCount,
  exportBriefingSummaryToMarkdown,
  exportBriefingToMarkdown,
  exportWholePictureToMarkdown,
  type ExportReportScope,
} from '../intelligence/dossierExport';
import type { PortfolioWholePicture } from '../intelligence/compoundAnalysis';
import type {
  DistributionResult,
  MarketContextSnapshot,
  PersonalizedBriefing,
  UserProfile,
} from '../intelligence/types';

interface DossierExportModalProps {
  open: boolean;
  onClose: () => void;
  initialScope?: ExportReportScope;
  distribution?: DistributionResult | null;
  briefing: PersonalizedBriefing | null;
  wholePicture: PortfolioWholePicture | null;
  profile: UserProfile;
  marketContext?: MarketContextSnapshot | null;
  editionDateKey?: string;
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function DossierExportModal({
  open,
  onClose,
  initialScope = 'summary',
  distribution,
  briefing,
  wholePicture,
  profile,
  marketContext,
  editionDateKey,
}: DossierExportModalProps) {
  const resolveDefaultScope = (): ExportReportScope => {
    if (initialScope === 'summary' && distribution) return 'summary';
    if (initialScope === 'briefing' && briefing) return 'briefing';
    if (initialScope === 'wholePicture' && wholePicture) return 'wholePicture';
    if (distribution) return 'summary';
    if (briefing) return 'briefing';
    return 'wholePicture';
  };

  const [exportScope, setExportScope] = useState<ExportReportScope>(resolveDefaultScope);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setExportScope(resolveDefaultScope());
      setCopied(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialScope]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const markdownContent = useMemo(() => {
    if (exportScope === 'summary' && distribution) {
      return exportBriefingSummaryToMarkdown({
        distribution,
        profile,
        wholePicture,
        marketContext,
        activeBriefing: briefing,
        editionDateKey,
      });
    }
    if (exportScope === 'briefing' && briefing) {
      return exportBriefingToMarkdown(briefing, profile, marketContext);
    }
    if (exportScope === 'wholePicture' && wholePicture) {
      return exportWholePictureToMarkdown(wholePicture, profile);
    }
    if (distribution) {
      return exportBriefingSummaryToMarkdown({
        distribution,
        profile,
        wholePicture,
        marketContext,
        activeBriefing: briefing,
        editionDateKey,
      });
    }
    if (briefing) {
      return exportBriefingToMarkdown(briefing, profile, marketContext);
    }
    if (wholePicture) {
      return exportWholePictureToMarkdown(wholePicture, profile);
    }
    return '# No briefing content available to export.';
  }, [exportScope, distribution, briefing, wholePicture, profile, marketContext, editionDateKey]);

  const estimatedPages = useMemo(() => estimatePdfPageCount(markdownContent), [markdownContent]);
  const wordCount = useMemo(
    () => markdownContent.trim().split(/\s+/).filter(Boolean).length,
    [markdownContent]
  );

  if (!open) return null;

  const dateSlug = editionDateKey || new Date().toISOString().slice(0, 10);

  const buildBaseFilename = (): string => {
    if (exportScope === 'briefing' && briefing) {
      return `guardian-angel-dossier-${briefing.event.accessionCode}`;
    }
    if (exportScope === 'wholePicture') {
      return `guardian-angel-whole-picture-${profile.id}-${dateSlug}`;
    }
    return `guardian-angel-briefing-summary-${profile.id}-${dateSlug}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdownContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
    triggerFileDownload(blob, `${buildBaseFilename()}.md`);
  };

  const handleDownloadPdf = () => {
    const subtitleMap: Record<ExportReportScope, string> = {
      summary: `Briefing Summary | ${profile.displayName ?? profile.id} | ${dateSlug}`,
      briefing: `Institutional Dossier | ${briefing?.event.accessionCode ?? ''} | ${dateSlug}`,
      wholePicture: `Whole-Picture Matrix | ${profile.displayName ?? profile.id} | ${dateSlug}`,
    };
    const pdfBytes = buildPdfFromMarkdown(markdownContent, {
      title: 'GUARDIAN ANGEL',
      subtitle: subtitleMap[exportScope],
    });
    const pdfBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
    triggerFileDownload(blob, `${buildBaseFilename()}.pdf`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl bg-[#F8F6F1] border border-[#DDD7CD] rounded-lg shadow-xl flex flex-col max-h-[90vh] overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2DDD5] bg-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[#1B3B6F]" />
            <div>
              <h3 id="export-modal-title" className="font-editorial text-lg font-semibold text-[#181715]">
                Export Briefing Report
              </h3>
              <p className="text-xs text-[#57534E]">
                Downloadable Markdown (.md) or formatted multi-page PDF (.pdf) report.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#78716C] hover:text-[#181715] rounded hover:bg-[#F5F2EB] cursor-pointer"
            aria-label="Close export dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scope selector & Export Actions */}
        <div className="px-6 py-3 bg-[#FAF9F6] border-b border-[#E2DDD5] flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Report export scope"
            className="inline-flex rounded-md p-0.5 bg-[#E8E4DC] text-xs font-medium"
          >
            <button
              type="button"
              role="tab"
              aria-selected={exportScope === 'summary'}
              disabled={!distribution}
              onClick={() => setExportScope('summary')}
              className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${
                exportScope === 'summary'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715] disabled:opacity-40'
              }`}
            >
              Briefing Summary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={exportScope === 'briefing'}
              disabled={!briefing}
              onClick={() => setExportScope('briefing')}
              className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${
                exportScope === 'briefing'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715] disabled:opacity-40'
              }`}
            >
              Active Dossier ({briefing ? briefing.event.accessionCode.slice(-6) : 'None'})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={exportScope === 'wholePicture'}
              disabled={!wholePicture}
              onClick={() => setExportScope('wholePicture')}
              className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${
                exportScope === 'wholePicture'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715] disabled:opacity-40'
              }`}
            >
              Whole Picture Matrix
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] text-[#181715] rounded transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1E6B4B]" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] text-[#181715] rounded transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .md</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium bg-[#1B3B6F] hover:bg-[#142D57] text-white rounded transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Download .pdf</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              title="Print via browser dialog"
              aria-label="Print report"
              className="inline-flex items-center justify-center h-8 w-8 text-xs font-medium bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] text-[#57534E] hover:text-[#181715] rounded transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Preview Body */}
        <div className="flex-1 overflow-y-auto p-6 font-mono text-xs text-[#292524] bg-white leading-relaxed select-text">
          <pre className="whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed">
            {markdownContent}
          </pre>
        </div>

        {/* Footer metadata */}
        <div className="px-6 py-2.5 bg-[#FAF9F6] border-t border-[#E2DDD5] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#57534E] tabular-nums">
          <span>
            {buildBaseFilename()}.[md|pdf] · {wordCount} words · ~{estimatedPages} PDF{' '}
            {estimatedPages === 1 ? 'page' : 'pages'}
          </span>
          <span>Objective intelligence only · Non-advisory notice included</span>
        </div>
      </div>
    </div>
  );
}
