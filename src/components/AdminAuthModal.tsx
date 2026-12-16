import { FormEvent, useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';

interface AdminAuthModalProps {
  open: boolean;
  isUnlocked: boolean;
  reason?: string | null;
  onClose: () => void;
  onUnlock: (token: string) => Promise<void>;
  onLock: () => void;
}

export function AdminAuthModal({
  open,
  isUnlocked,
  reason,
  onClose,
  onUnlock,
  onLock,
}: AdminAuthModalProps) {
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setDraft('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) {
      setError('Enter the server ADMIN_SWEEP_TOKEN to unlock.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onUnlock(cleaned);
      setDraft('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Token rejected by server. Verify ADMIN_SWEEP_TOKEN and retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181715]/50 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-[#D8D1C6] bg-[#F8F6F1] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2DDD5] px-5 py-4">
          <div className="flex items-center gap-2">
            {isUnlocked ? (
              <ShieldCheck className="w-4 h-4 text-[#1E6B4B]" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4 text-[#1B3B6F]" aria-hidden="true" />
            )}
            <h2
              id="admin-auth-modal-title"
              className="font-editorial text-base font-semibold text-[#181715]"
            >
              {isUnlocked ? 'Admin Session Unlocked' : 'Admin Token Required'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-[#78716C] hover:text-[#181715] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
          {reason && (
            <p className="text-xs leading-relaxed text-[#44403C] bg-white border border-[#E2DDD5] rounded-md px-3 py-2">
              {reason}
            </p>
          )}

          <p className="text-xs leading-relaxed text-[#57534E]">
            Enter the server&apos;s <code className="font-mono text-[#181715]">ADMIN_SWEEP_TOKEN</code>{' '}
            to authenticate profile saves, manual sweeps, scheduler changes, and private per-user
            briefings. The token is kept strictly in browser memory and is never persisted to disk
            or bundled into the app.
          </p>

          <div>
            <label
              htmlFor="admin-token-input"
              className="block text-xs font-medium text-[#181715] mb-1.5"
            >
              Admin Bearer Token
            </label>
            <input
              ref={inputRef}
              id="admin-token-input"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Paste ADMIN_SWEEP_TOKEN…"
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#D8D1C6] focus:border-[#1B3B6F] focus:outline-none rounded-md text-[#181715]"
            />
          </div>

          {error && (
            <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {isUnlocked ? (
              <button
                type="button"
                onClick={() => {
                  onLock();
                  onClose();
                }}
                className="h-9 px-3 text-xs font-medium text-[#991B1B] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] rounded-md cursor-pointer"
              >
                Clear Token (Lock)
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3 text-xs font-medium text-[#57534E] hover:text-[#181715] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] disabled:opacity-60 rounded-md cursor-pointer"
              >
                {submitting ? 'Verifying…' : isUnlocked ? 'Update Token' : 'Unlock'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
