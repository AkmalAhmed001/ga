import { Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../intelligence/types';

export type ActiveTab = 'briefings' | 'pool' | 'priorities' | 'reviews' | 'architecture';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  profiles: UserProfile[];
  activeProfile: UserProfile;
  onSelectProfile: (userId: string) => void;
  onRunSweep: () => void;
  isSweeping: boolean;
  adminUnlocked: boolean;
  adminAuthConfigured: boolean;
  authRole?: 'admin' | 'user' | null;
  onOpenAdminAuth: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'briefings', label: 'Briefings' },
  { id: 'pool', label: 'Central Pool' },
  { id: 'priorities', label: 'Priorities' },
  { id: 'reviews', label: 'Reviews & Benchmarks' },
  { id: 'architecture', label: 'Architecture' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  profiles,
  activeProfile,
  onSelectProfile,
  onRunSweep,
  isSweeping,
  adminUnlocked,
  adminAuthConfigured,
  authRole = null,
  onOpenAdminAuth,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#E2DDD5]">
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('briefings')}
          className="font-editorial text-xl font-semibold tracking-tight text-[#181715] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#1B3B6F] transition-colors"
        >
          Guardian Angel
        </button>

        {/* Zone 2: Four clean single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#181715]'
                    : 'text-[#57534E] hover:text-[#181715]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#1B3B6F]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Isolated profile switcher + auth access + primary Sweep action */}
        <div className="flex items-center gap-2 shrink-0">
          {profiles.length > 0 && (
            <select
              aria-label="Active intelligence profile"
              value={activeProfile.id}
              onChange={(e) => onSelectProfile(e.target.value)}
              className="h-9 max-w-[170px] sm:max-w-[220px] px-2.5 text-xs font-medium text-[#181715] bg-white border border-[#D8D1C6] hover:border-[#1B3B6F] focus:outline-none focus:border-[#1B3B6F] rounded-md transition-colors cursor-pointer truncate"
            >
              {profiles.map((prof) => (
                <option key={prof.id} value={prof.id}>
                  {prof.shortLabel ?? prof.displayName ?? prof.id}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onOpenAdminAuth}
            title={
              authRole === 'admin'
                ? 'Admin token active in memory (click to manage, issue user tokens, or lock)'
                : authRole === 'user'
                  ? 'External user token active in memory (click to switch or lock)'
                  : adminAuthConfigured
                    ? 'Sign in with Master Admin Token or External User Token'
                    : 'Open Authentication & External User Token Portal'
            }
            className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adminUnlocked
                ? 'text-[#1E6B4B] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                : 'text-[#57534E] bg-white border-[#D8D1C6] hover:border-[#1B3B6F] hover:text-[#181715]'
            }`}
          >
            {adminUnlocked ? (
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {authRole === 'admin'
                ? 'Admin'
                : authRole === 'user'
                  ? 'User Auth'
                  : adminAuthConfigured
                    ? 'Sign In'
                    : 'Auth'}
            </span>
          </button>

          <button
            type="button"
            onClick={onRunSweep}
            disabled={isSweeping}
            className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSweeping ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isSweeping ? 'Collecting...' : 'Run Sweep'}</span>
          </button>
        </div>
      </div>

      {/* Compact single-row mobile navigation */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between border-t border-[#E2DDD5] px-4 bg-[#F8F6F1] overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 px-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isActive
                  ? 'text-[#181715] border-[#1B3B6F]'
                  : 'text-[#57534E] border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
