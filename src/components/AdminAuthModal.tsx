import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Copy, KeyRound, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { UserProfile } from '../intelligence/types';

interface AdminAuthModalProps {
  open: boolean;
  isUnlocked: boolean;
  authRole?: 'admin' | 'user' | null;
  adminAuthConfigured?: boolean;
  reason?: string | null;
  profiles?: UserProfile[];
  activeUserId?: string;
  onClose: () => void;
  onUnlock: (token: string) => Promise<void>;
  onLock: () => void;
  onUserLogin?: (userId: string, token: string) => Promise<void>;
  onGenerateUserToken?: (userId: string) => Promise<string>;
}

export function AdminAuthModal({
  open,
  isUnlocked,
  authRole = null,
  adminAuthConfigured = false,
  reason,
  profiles = [],
  activeUserId,
  onClose,
  onUnlock,
  onLock,
  onUserLogin,
  onGenerateUserToken,
}: AdminAuthModalProps) {
  const [mode, setMode] = useState<'user' | 'admin' | 'issue'>('user');
  const [draftAdmin, setDraftAdmin] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [draftUserToken, setDraftUserToken] = useState('');
  const [issueUserId, setIssueUserId] = useState(
    activeUserId || profiles[0]?.id || 'user_markets'
  );
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [copiedIssued, setCopiedIssued] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const canIssueTokens = authRole === 'admin' || !adminAuthConfigured;

  useEffect(() => {
    if (open) {
      setError(null);
      setDraftAdmin('');
      setDraftUserToken('');
      setIssuedToken(null);
      setCopiedIssued(false);
      if (activeUserId) {
        setIssueUserId(activeUserId);
      } else if (profiles[0]?.id) {
        setIssueUserId(profiles[0].id);
      }
      if (reason && /admin/i.test(reason)) {
        setMode('admin');
      }
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open, activeUserId, profiles, reason]);

  if (!open) return null;

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draftAdmin.trim();
    if (!cleaned) {
      setError('Enter the server ADMIN_SWEEP_TOKEN to unlock.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onUnlock(cleaned);
      setDraftAdmin('');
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

  const handleUserSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedToken = draftUserToken.trim();
    if (!cleanedToken) {
      setError('Enter your personal user access token.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (onUserLogin) {
        await onUserLogin(selectedUserId, cleanedToken);
      }
      setDraftUserToken('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'User authentication failed. Verify your user access token.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!onGenerateUserToken || !issueUserId) return;
    setSubmitting(true);
    setError(null);
    setIssuedToken(null);
    setCopiedIssued(false);
    try {
      const tok = await onGenerateUserToken(issueUserId);
      setIssuedToken(tok);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to issue user access token. Admin authorization required.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyIssued = async () => {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken);
      setCopiedIssued(true);
      setTimeout(() => setCopiedIssued(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS iframe; token remains selectable in input
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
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
              id="auth-modal-title"
              className="font-editorial text-base font-semibold text-[#181715]"
            >
              Authentication &amp; Access Portal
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

        {/* Mode Switcher Tabs */}
        <div className="flex border-b border-[#E2DDD5] bg-[#F1ECE4] px-5 pt-3 gap-4 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('user');
              setError(null);
            }}
            className={`pb-2.5 border-b-2 cursor-pointer ${
              mode === 'user'
                ? 'border-[#1B3B6F] text-[#1B3B6F]'
                : 'border-transparent text-[#78716C] hover:text-[#181715]'
            }`}
          >
            External User Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setError(null);
            }}
            className={`pb-2.5 border-b-2 cursor-pointer ${
              mode === 'admin'
                ? 'border-[#1B3B6F] text-[#1B3B6F]'
                : 'border-transparent text-[#78716C] hover:text-[#181715]'
            }`}
          >
            Master Admin
          </button>
          {canIssueTokens && onGenerateUserToken && (
            <button
              type="button"
              onClick={() => {
                setMode('issue');
                setError(null);
              }}
              className={`pb-2.5 border-b-2 cursor-pointer ${
                mode === 'issue'
                  ? 'border-[#1B3B6F] text-[#1B3B6F]'
                  : 'border-transparent text-[#78716C] hover:text-[#181715]'
              }`}
            >
              Issue User Token
            </button>
          )}
        </div>

        {mode === 'user' && (
          <form onSubmit={handleUserSubmit} className="px-5 py-4 space-y-4">
            <p className="text-xs leading-relaxed text-[#57534E]">
              External users authenticate with a scoped personal token (
              <code className="font-mono text-[#181715]">ga-tok-…</code>). Access is strictly
              isolated to your own profile, briefings, audit logs, and replay history.
            </p>

            <div>
              <label
                htmlFor="user-profile-select"
                className="block text-xs font-medium text-[#181715] mb-1.5"
              >
                User Profile (optional — auto-detected from token)
              </label>
              <select
                id="user-profile-select"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#D8D1C6] focus:border-[#1B3B6F] focus:outline-none rounded-md text-[#181715]"
              >
                <option value="">Auto-detect profile from token</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName || p.id} ({p.shortLabel || p.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="user-token-input"
                className="block text-xs font-medium text-[#181715] mb-1.5"
              >
                Personal User Access Token
              </label>
              <input
                ref={inputRef}
                id="user-token-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={draftUserToken}
                onChange={(e) => setDraftUserToken(e.target.value)}
                placeholder="Paste ga-tok-…"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#D8D1C6] focus:border-[#1B3B6F] focus:outline-none rounded-md text-[#181715]"
              />
            </div>

            {error && (
              <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {authRole === 'user' ? (
                <button
                  type="button"
                  onClick={() => {
                    onLock();
                    onClose();
                  }}
                  className="h-9 px-3 text-xs font-medium text-[#991B1B] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                >
                  Sign Out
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
                  className="h-9 px-4 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] disabled:opacity-60 rounded-md cursor-pointer flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {submitting ? 'Authenticating…' : 'Sign In as User'}
                </button>
              </div>
            </div>
          </form>
        )}

        {mode === 'admin' && (
          <form onSubmit={handleAdminSubmit} className="px-5 py-4 space-y-4">
            {reason && (
              <p className="text-xs leading-relaxed text-[#44403C] bg-white border border-[#E2DDD5] rounded-md px-3 py-2">
                {reason}
              </p>
            )}

            <p className="text-xs leading-relaxed text-[#57534E]">
              Enter the server&apos;s{' '}
              <code className="font-mono text-[#181715]">ADMIN_SWEEP_TOKEN</code> to unlock
              master control for system sweeps, scheduler configuration, multi-profile management,
              and issuing external user tokens.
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
                value={draftAdmin}
                onChange={(e) => setDraftAdmin(e.target.value)}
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
                  Clear Session (Lock)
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
                  {submitting
                    ? 'Verifying…'
                    : authRole === 'admin'
                      ? 'Update Admin Token'
                      : 'Unlock Admin'}
                </button>
              </div>
            </div>
          </form>
        )}

        {mode === 'issue' && canIssueTokens && onGenerateUserToken && (
          <form onSubmit={handleGenerateToken} className="px-5 py-4 space-y-4">
            <p className="text-xs leading-relaxed text-[#57534E]">
              Generate or rotate a cryptographically random external access token for a user
              profile. Previous tokens for that user are immediately invalidated.
            </p>

            <div>
              <label
                htmlFor="issue-profile-select"
                className="block text-xs font-medium text-[#181715] mb-1.5"
              >
                Target User Profile
              </label>
              <select
                id="issue-profile-select"
                value={issueUserId}
                onChange={(e) => {
                  setIssueUserId(e.target.value);
                  setIssuedToken(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-[#D8D1C6] focus:border-[#1B3B6F] focus:outline-none rounded-md text-[#181715]"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName || p.id} ({p.id})
                  </option>
                ))}
              </select>
            </div>

            {issuedToken && (
              <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] p-3 space-y-1.5">
                <div className="text-[11px] font-medium text-[#1E6B4B]">
                  New token issued (shown once — copy now):
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={issuedToken}
                    onFocus={(e) => e.target.select()}
                    className="flex-1 h-8 px-2 text-xs font-mono bg-white border border-[#A7F3D0] rounded text-[#181715]"
                  />
                  <button
                    type="button"
                    onClick={handleCopyIssued}
                    className="h-8 px-2.5 text-xs font-medium text-[#1E6B4B] bg-white border border-[#A7F3D0] hover:bg-[#D1FAE5] rounded flex items-center gap-1 cursor-pointer"
                  >
                    {copiedIssued ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3 text-xs font-medium text-[#57534E] hover:text-[#181715] rounded-md cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] disabled:opacity-60 rounded-md cursor-pointer flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {submitting ? 'Generating…' : 'Issue / Rotate Token'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
