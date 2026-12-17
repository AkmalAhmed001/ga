import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import {
  exportBriefingToMarkdown,
  exportWholePictureToMarkdown,
} from '../intelligence/dossierExport';
import type { PortfolioWholePicture } from '../intelligence/compoundAnalysis';
import type {
  MarketContextSnapshot,
  PersonalizedBriefing,
  UserProfile,
} from '../intelligence/types';

interface DossierExportModalProps {
  open: boolean;
  onClose: () => void;
  briefing: PersonalizedBriefing | null;
  wholePicture: PortfolioWholePicture | null;
  profile: UserProfile;
  marketContext?: MarketContextSnapshot | null;
}

export function DossierExportModal({
  open,
  onClose,
  briefing,
  wholePicture,
  profile,
  marketContext,
}: DossierExportModalProps) {
  const [exportScope, setExportScope] = useState<'briefing' | 'wholePicture'>(
    briefing ? 'briefing' : 'wholePicture'
  );
  const [copied, setCopied] = useState(false);

  const markdownContent = useMemo(() => {
    if (exportScope === 'briefing' && briefing) {
      return exportBriefingToMarkdown(briefing, profile, marketContext);
    }
    if (wholePicture) {
      return exportWholePictureToMarkdown(wholePicture, profile);
    }
    if (briefing) {
      return exportBriefingToMarkdown(briefing, profile, marketContext);
    }
    return '# No dossier content available to export.';
  }, [exportScope, briefing, wholePicture, profile, marketContext]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdownContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleDownload = () => {
    const filename =
      exportScope === 'briefing' && briefing
        ? `guardian-angel-dossier-${briefing.event.accessionCode}.md`
        : `guardian-angel-whole-picture-${profile.id}-${new Date().toISOString().slice(0, 10)}.md`;

    const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div
        className="w-full max-w-3xl bg-[#F8F6F1] border border-[#DDD7CD] rounded-lg shadow-xl flex flex-col max-h-[90vh] overflow-hidden"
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
                Export Institutional Dossier
              </h3>
              <p className="text-xs text-[#57534E]">
                Publication-grade Markdown, printable executive briefing, or archival record.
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

        {/* Scope selector */}
        <div className="px-6 py-3 bg-[#FAF9F6] border-b border-[#E2DDD5] flex items-center justify-between gap-4">
          <div className="inline-flex rounded-md p-0.5 bg-[#E8E4DC] text-xs font-medium">
            <button
              type="button"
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
              disabled={!wholePicture}
              onClick={() => setExportScope('wholePicture')}
              className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${
                exportScope === 'wholePicture'
                  ? 'bg-white text-[#181715] shadow-xs'
                  : 'text-[#57534E] hover:text-[#181715] disabled:opacity-40'
              }`}
            >
              Whole Picture Portfolio Report
            </button>
          </div>

          <div className="flex items-center gap-2">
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
                  <span>Copy Markdown</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] text-[#181715] rounded transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .md</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-[#1B3B6F] hover:bg-[#142D57] text-white rounded transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {/* Live Preview Body */}
        <div className="flex-1 overflow-y-auto p-6 font-mono text-xs text-[#292524] bg-white leading-relaxed select-text">
          <pre className="whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed">
            {markdownContent}
          </pre>
        </div>
      </div>
    </div>
  );
}
